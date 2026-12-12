use std::collections::HashMap;
use std::path::Path;
use std::sync::Mutex;

use chrono::{Datelike, Duration, Local, TimeZone, Timelike};
use rusqlite::{params, Connection, OptionalExtension};

use crate::error::Result;
use crate::models::{
    AppRule, AppSettings, AppUsageSummary, HourlyPoint, InterfaceKind, InterfaceTotal, QuotaConfig,
    TimeRange,
};

pub struct Storage {
    conn: Mutex<Connection>,
}

#[derive(Debug, Clone)]
pub struct AppRecord {
    pub app_id: String,
    pub name: String,
    pub exe_path: String,
    pub version: String,
    pub category: String,
    pub icon_key: String,
}

#[derive(Debug, Clone)]
pub struct UsageIncrement {
    pub app: AppRecord,
    pub interface_kind: InterfaceKind,
    pub rx_bytes: u64,
    pub tx_bytes: u64,
    pub is_foreground: bool,
    pub timestamp: i64,
}

impl Storage {
    pub fn open(path: &Path) -> Result<Self> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(path)?;
        let storage = Self {
            conn: Mutex::new(conn),
        };
        storage.init_schema()?;
        Ok(storage)
    }

    pub fn open_in_memory() -> Result<Self> {
        let conn = Connection::open_in_memory()?;
        let storage = Self {
            conn: Mutex::new(conn),
        };
        storage.init_schema()?;
        Ok(storage)
    }

    fn init_schema(&self) -> Result<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute_batch(
            r#"
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;
            PRAGMA temp_store = MEMORY;
            PRAGMA cache_size = -2000;
            PRAGMA foreign_keys = ON;

            CREATE TABLE IF NOT EXISTS apps (
                app_id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                exe_path TEXT NOT NULL,
                version TEXT NOT NULL DEFAULT '1.0.0',
                category TEXT NOT NULL DEFAULT 'Application',
                icon_key TEXT NOT NULL DEFAULT 'app',
                updated_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS hourly_usage (
                app_id TEXT NOT NULL,
                hour_epoch INTEGER NOT NULL,
                interface_kind TEXT NOT NULL,
                rx_bytes INTEGER NOT NULL DEFAULT 0,
                tx_bytes INTEGER NOT NULL DEFAULT 0,
                fg_bytes INTEGER NOT NULL DEFAULT 0,
                bg_bytes INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY (app_id, hour_epoch, interface_kind),
                FOREIGN KEY (app_id) REFERENCES apps(app_id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_hourly_usage_hour
                ON hourly_usage (hour_epoch);

            CREATE TABLE IF NOT EXISTS app_rules (
                app_id TEXT PRIMARY KEY,
                allow_wifi INTEGER NOT NULL DEFAULT 1,
                allow_ethernet INTEGER NOT NULL DEFAULT 1,
                allow_cellular INTEGER NOT NULL DEFAULT 1,
                allow_background INTEGER NOT NULL DEFAULT 1,
                updated_at INTEGER NOT NULL,
                FOREIGN KEY (app_id) REFERENCES apps(app_id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS kv_config (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            "#,
        )?;
        Ok(())
    }

    pub fn upsert_app(&self, app: &AppRecord, now: i64) -> Result<()> {
        let conn = self.conn.lock().unwrap();
        Self::upsert_app_tx(&conn, app, now)
    }

    fn upsert_app_tx(conn: &Connection, app: &AppRecord, now: i64) -> Result<()> {
        conn.execute(
            r#"
            INSERT INTO apps (app_id, name, exe_path, version, category, icon_key, updated_at)
            VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
            ON CONFLICT(app_id) DO UPDATE SET
                name = excluded.name,
                exe_path = CASE WHEN excluded.exe_path != '' THEN excluded.exe_path ELSE apps.exe_path END,
                version = CASE WHEN excluded.version != '' THEN excluded.version ELSE apps.version END,
                category = CASE WHEN excluded.category != '' THEN excluded.category ELSE apps.category END,
                icon_key = CASE WHEN excluded.icon_key != '' THEN excluded.icon_key ELSE apps.icon_key END,
                updated_at = excluded.updated_at
            "#,
            params![
                app.app_id,
                app.name,
                app.exe_path,
                app.version,
                app.category,
                app.icon_key,
                now
            ],
        )?;
        Ok(())
    }

    pub fn record_increments(&self, increments: &[UsageIncrement]) -> Result<()> {
        if increments.is_empty() {
            return Ok(());
        }
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction()?;

        for inc in increments {
            Self::upsert_app_tx(&tx, &inc.app, inc.timestamp)?;
            let hour_epoch = (inc.timestamp / 3600) * 3600;
            let total = inc.rx_bytes + inc.tx_bytes;
            let (fg, bg) = if inc.is_foreground {
                (total, 0)
            } else {
                (0, total)
            };

            tx.execute(
                r#"
                INSERT INTO hourly_usage (
                    app_id, hour_epoch, interface_kind, rx_bytes, tx_bytes, fg_bytes, bg_bytes
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                ON CONFLICT(app_id, hour_epoch, interface_kind) DO UPDATE SET
                    rx_bytes = rx_bytes + excluded.rx_bytes,
                    tx_bytes = tx_bytes + excluded.tx_bytes,
                    fg_bytes = fg_bytes + excluded.fg_bytes,
                    bg_bytes = bg_bytes + excluded.bg_bytes
                "#,
                params![
                    inc.app.app_id,
                    hour_epoch,
                    inc.interface_kind.as_db_str(),
                    inc.rx_bytes as i64,
                    inc.tx_bytes as i64,
                    fg as i64,
                    bg as i64,
                ],
            )?;
        }

        tx.commit()?;
        Ok(())
    }

    pub fn get_rule(&self, app_id: &str) -> Result<AppRule> {
        let conn = self.conn.lock().unwrap();
        let now = Local::now().timestamp();
        let row = conn
            .query_row(
                "SELECT allow_wifi, allow_ethernet, allow_cellular, allow_background, updated_at FROM app_rules WHERE app_id = ?1",
                params![app_id],
                |r| {
                    Ok(AppRule {
                        app_id: app_id.to_string(),
                        allow_wifi: r.get::<_, i64>(0)? != 0,
                        allow_ethernet: r.get::<_, i64>(1)? != 0,
                        allow_cellular: r.get::<_, i64>(2)? != 0,
                        allow_background: r.get::<_, i64>(3)? != 0,
                        updated_at: r.get(4)?,
                    })
                },
            )
            .optional()?;
        Ok(row.unwrap_or_else(|| AppRule::default_for(app_id, now)))
    }

    pub fn get_all_rules(&self) -> Result<HashMap<String, AppRule>> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT app_id, allow_wifi, allow_ethernet, allow_cellular, allow_background, updated_at FROM app_rules",
        )?;
        let rows = stmt.query_map([], |r| {
            let app_id: String = r.get(0)?;
            Ok((
                app_id.clone(),
                AppRule {
                    app_id,
                    allow_wifi: r.get::<_, i64>(1)? != 0,
                    allow_ethernet: r.get::<_, i64>(2)? != 0,
                    allow_cellular: r.get::<_, i64>(3)? != 0,
                    allow_background: r.get::<_, i64>(4)? != 0,
                    updated_at: r.get(5)?,
                },
            ))
        })?;
        let mut map = HashMap::new();
        for item in rows {
            let (k, v) = item?;
            map.insert(k, v);
        }
        Ok(map)
    }

    pub fn set_rule(&self, rule: &AppRule) -> Result<()> {
        let conn = self.conn.lock().unwrap();
        // Ensure app exists before inserting rule
        let exists: Option<String> = conn
            .query_row(
                "SELECT app_id FROM apps WHERE app_id = ?1",
                params![rule.app_id],
                |r| r.get(0),
            )
            .optional()?;
        if exists.is_none() {
            Self::upsert_app_tx(
                &conn,
                &AppRecord {
                    app_id: rule.app_id.clone(),
                    name: rule.app_id.clone(),
                    exe_path: String::new(),
                    version: "1.0.0".to_string(),
                    category: "Application".to_string(),
                    icon_key: "app".to_string(),
                },
                rule.updated_at,
            )?;
        }

        conn.execute(
            r#"
            INSERT INTO app_rules (app_id, allow_wifi, allow_ethernet, allow_cellular, allow_background, updated_at)
            VALUES (?1, ?2, ?3, ?4, ?5, ?6)
            ON CONFLICT(app_id) DO UPDATE SET
                allow_wifi = excluded.allow_wifi,
                allow_ethernet = excluded.allow_ethernet,
                allow_cellular = excluded.allow_cellular,
                allow_background = excluded.allow_background,
                updated_at = excluded.updated_at
            "#,
            params![
                rule.app_id,
                i64::from(rule.allow_wifi),
                i64::from(rule.allow_ethernet),
                i64::from(rule.allow_cellular),
                i64::from(rule.allow_background),
                rule.updated_at
            ],
        )?;
        Ok(())
    }

    pub fn get_app(&self, app_id: &str) -> Result<Option<AppRecord>> {
        let conn = self.conn.lock().unwrap();
        let row = conn
            .query_row(
                "SELECT app_id, name, exe_path, version, category, icon_key FROM apps WHERE app_id = ?1",
                params![app_id],
                |r| {
                    Ok(AppRecord {
                        app_id: r.get(0)?,
                        name: r.get(1)?,
                        exe_path: r.get(2)?,
                        version: r.get(3)?,
                        category: r.get(4)?,
                        icon_key: r.get(5)?,
                    })
                },
            )
            .optional()?;
        Ok(row)
    }

    pub fn query_app_summaries(
        &self,
        range: TimeRange,
        interface_filter: InterfaceKind,
    ) -> Result<Vec<AppUsageSummary>> {
        let (start_epoch, end_epoch) = range_bounds(range);
        let rules = self.get_all_rules()?;
        let now = Local::now().timestamp();
        let conn = self.conn.lock().unwrap();

        let iface_clause = if interface_filter == InterfaceKind::All {
            ""
        } else {
            "AND u.interface_kind = ?3"
        };

        let sql = format!(
            r#"
            SELECT
                a.app_id, a.name, a.exe_path, a.version, a.category, a.icon_key,
                COALESCE(SUM(u.rx_bytes), 0) AS rx,
                COALESCE(SUM(u.tx_bytes), 0) AS tx,
                COALESCE(SUM(u.fg_bytes), 0) AS fg,
                COALESCE(SUM(u.bg_bytes), 0) AS bg
            FROM apps a
            LEFT JOIN hourly_usage u
                ON a.app_id = u.app_id
                AND u.hour_epoch >= ?1
                AND u.hour_epoch < ?2
                {iface_clause}
            GROUP BY a.app_id
            ORDER BY (COALESCE(SUM(u.rx_bytes), 0) + COALESCE(SUM(u.tx_bytes), 0)) DESC, a.name ASC
            "#
        );

        let mut stmt = conn.prepare(&sql)?;
        let map_row = |r: &rusqlite::Row<'_>| -> rusqlite::Result<AppUsageSummary> {
            let app_id: String = r.get(0)?;
            let rx: u64 = r.get::<_, i64>(6)?.max(0) as u64;
            let tx: u64 = r.get::<_, i64>(7)?.max(0) as u64;
            let fg: u64 = r.get::<_, i64>(8)?.max(0) as u64;
            let bg: u64 = r.get::<_, i64>(9)?.max(0) as u64;
            let rule = rules
                .get(&app_id)
                .cloned()
                .unwrap_or_else(|| AppRule::default_for(&app_id, now));
            Ok(AppUsageSummary {
                app_id,
                name: r.get(1)?,
                exe_path: r.get(2)?,
                version: r.get(3)?,
                category: r.get(4)?,
                icon_key: r.get(5)?,
                pids: Vec::new(),
                is_active: false,
                is_foreground: false,
                rx_bytes: rx,
                tx_bytes: tx,
                total_bytes: rx + tx,
                foreground_bytes: fg,
                background_bytes: bg,
                rx_bps: 0,
                tx_bps: 0,
                rule,
            })
        };

        let mut out = Vec::new();
        if interface_filter == InterfaceKind::All {
            let rows = stmt.query_map(params![start_epoch, end_epoch], map_row)?;
            for item in rows {
                out.push(item?);
            }
        } else {
            let rows = stmt.query_map(
                params![start_epoch, end_epoch, interface_filter.as_db_str()],
                map_row,
            )?;
            for item in rows {
                out.push(item?);
            }
        }
        Ok(out)
    }

    pub fn query_hourly(
        &self,
        app_id: Option<&str>,
        range: TimeRange,
        interface_filter: InterfaceKind,
    ) -> Result<Vec<HourlyPoint>> {
        let (start_epoch, end_epoch) = range_bounds(range);
        let conn = self.conn.lock().unwrap();

        let mut buckets: HashMap<u8, (u64, u64, u64, u64)> = HashMap::new();
        for h in 0..24u8 {
            buckets.insert(h, (0, 0, 0, 0));
        }

        let mut conditions = vec!["hour_epoch >= ?1".to_string(), "hour_epoch < ?2".to_string()];
        if app_id.is_some() {
            conditions.push("app_id = ?3".to_string());
        }
        if interface_filter != InterfaceKind::All {
            let idx = if app_id.is_some() { 4 } else { 3 };
            conditions.push(format!("interface_kind = ?{idx}"));
        }

        let sql = format!(
            "SELECT hour_epoch, rx_bytes, tx_bytes, fg_bytes, bg_bytes FROM hourly_usage WHERE {}",
            conditions.join(" AND ")
        );

        let mut stmt = conn.prepare(&sql)?;
        let mut handle_row = |epoch: i64, rx: i64, tx: i64, fg: i64, bg: i64| {
            let dt = Local
                .timestamp_opt(epoch, 0)
                .single()
                .unwrap_or_else(Local::now);
            let hour = dt.hour() as u8;
            let entry = buckets.entry(hour).or_insert((0, 0, 0, 0));
            entry.0 += rx.max(0) as u64;
            entry.1 += tx.max(0) as u64;
            entry.2 += fg.max(0) as u64;
            entry.3 += bg.max(0) as u64;
        };

        match (app_id, interface_filter) {
            (Some(aid), iface) if iface != InterfaceKind::All => {
                let mut rows = stmt.query(params![start_epoch, end_epoch, aid, iface.as_db_str()])?;
                while let Some(r) = rows.next()? {
                    handle_row(r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?);
                }
            }
            (Some(aid), _) => {
                let mut rows = stmt.query(params![start_epoch, end_epoch, aid])?;
                while let Some(r) = rows.next()? {
                    handle_row(r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?);
                }
            }
            (None, iface) if iface != InterfaceKind::All => {
                let mut rows = stmt.query(params![start_epoch, end_epoch, iface.as_db_str()])?;
                while let Some(r) = rows.next()? {
                    handle_row(r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?);
                }
            }
            (None, _) => {
                let mut rows = stmt.query(params![start_epoch, end_epoch])?;
                while let Some(r) = rows.next()? {
                    handle_row(r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?);
                }
            }
        }

        let mut points = Vec::with_capacity(24);
        for hour in 0..24u8 {
            let (rx, tx, fg, bg) = buckets[&hour];
            points.push(HourlyPoint {
                hour,
                label: format!("{hour}:00"),
                rx_bytes: rx,
                tx_bytes: tx,
                foreground_bytes: fg,
                background_bytes: bg,
                total_bytes: rx + tx,
            });
        }
        Ok(points)
    }

    pub fn query_interface_totals(
        &self,
        app_id: Option<&str>,
        range: TimeRange,
    ) -> Result<Vec<InterfaceTotal>> {
        let (start_epoch, end_epoch) = range_bounds(range);
        let conn = self.conn.lock().unwrap();
        let sql = if app_id.is_some() {
            "SELECT interface_kind, COALESCE(SUM(rx_bytes),0), COALESCE(SUM(tx_bytes),0) FROM hourly_usage WHERE hour_epoch >= ?1 AND hour_epoch < ?2 AND app_id = ?3 GROUP BY interface_kind"
        } else {
            "SELECT interface_kind, COALESCE(SUM(rx_bytes),0), COALESCE(SUM(tx_bytes),0) FROM hourly_usage WHERE hour_epoch >= ?1 AND hour_epoch < ?2 GROUP BY interface_kind"
        };
        let mut stmt = conn.prepare(sql)?;
        let mut map: HashMap<InterfaceKind, (u64, u64)> = HashMap::new();
        if let Some(aid) = app_id {
            let mut rows = stmt.query(params![start_epoch, end_epoch, aid])?;
            while let Some(r) = rows.next()? {
                let kind = InterfaceKind::from_db_str(&r.get::<_, String>(0)?);
                let rx = r.get::<_, i64>(1)?.max(0) as u64;
                let tx = r.get::<_, i64>(2)?.max(0) as u64;
                map.insert(kind, (rx, tx));
            }
        } else {
            let mut rows = stmt.query(params![start_epoch, end_epoch])?;
            while let Some(r) = rows.next()? {
                let kind = InterfaceKind::from_db_str(&r.get::<_, String>(0)?);
                let rx = r.get::<_, i64>(1)?.max(0) as u64;
                let tx = r.get::<_, i64>(2)?.max(0) as u64;
                map.insert(kind, (rx, tx));
            }
        }

        let kinds = [
            InterfaceKind::Wifi,
            InterfaceKind::Ethernet,
            InterfaceKind::Cellular,
            InterfaceKind::Other,
        ];
        Ok(kinds
            .into_iter()
            .map(|k| {
                let (rx, tx) = map.get(&k).copied().unwrap_or((0, 0));
                InterfaceTotal {
                    interface_kind: k,
                    rx_bytes: rx,
                    tx_bytes: tx,
                    total_bytes: rx + tx,
                }
            })
            .collect())
    }

    pub fn get_settings(&self) -> Result<AppSettings> {
        let conn = self.conn.lock().unwrap();
        let val: Option<String> = conn
            .query_row(
                "SELECT value FROM kv_config WHERE key = 'settings'",
                [],
                |r| r.get(0),
            )
            .optional()?;
        Ok(val
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default())
    }

    pub fn save_settings(&self, settings: &AppSettings) -> Result<()> {
        let conn = self.conn.lock().unwrap();
        let json = serde_json::to_string(settings).unwrap_or_default();
        conn.execute(
            "INSERT INTO kv_config (key, value) VALUES ('settings', ?1) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![json],
        )?;
        Ok(())
    }

    pub fn get_quota(&self) -> Result<QuotaConfig> {
        let conn = self.conn.lock().unwrap();
        let val: Option<String> = conn
            .query_row(
                "SELECT value FROM kv_config WHERE key = 'quota'",
                [],
                |r| r.get(0),
            )
            .optional()?;
        Ok(val
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default())
    }

    pub fn save_quota(&self, quota: &QuotaConfig) -> Result<()> {
        let conn = self.conn.lock().unwrap();
        let json = serde_json::to_string(quota).unwrap_or_default();
        conn.execute(
            "INSERT INTO kv_config (key, value) VALUES ('quota', ?1) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![json],
        )?;
        Ok(())
    }

    pub fn clear_usage(&self) -> Result<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute("DELETE FROM hourly_usage", [])?;
        Ok(())
    }

    /// Seeds realistic sample data if the database has zero apps, or when explicitly requested for demo preview.
    pub fn seed_demo_data(&self) -> Result<()> {
        let now = Local::now();
        let today_start = Local
            .with_ymd_and_hms(now.year(), now.month(), now.day(), 0, 0, 0)
            .single()
            .unwrap_or(now);

        let demo_apps = vec![
            (
                AppRecord {
                    app_id: "antigravity".into(),
                    name: "آنتی‌گرویتی (Antigravity)".into(),
                    exe_path: "/opt/antigravity/antigravity".into(),
                    version: "1.2.4".into(),
                    category: "Developer Tools".into(),
                    icon_key: "antigravity".into(),
                },
                vec![
                    (0, InterfaceKind::Wifi, 18 * 1024 * 1024, 3 * 1024 * 1024, true),
                    (8, InterfaceKind::Wifi, 92 * 1024 * 1024, 14 * 1024 * 1024, true),
                    (9, InterfaceKind::Wifi, 145 * 1024 * 1024, 21 * 1024 * 1024, true),
                    (10, InterfaceKind::Wifi, 188 * 1024 * 1024, 29 * 1024 * 1024, true),
                    (11, InterfaceKind::Wifi, 129 * 1024 * 1024, 20 * 1024 * 1024, true),
                ],
            ),
            (
                AppRecord {
                    app_id: "google-chrome".into(),
                    name: "Google Chrome".into(),
                    exe_path: "/usr/bin/google-chrome".into(),
                    version: "131.0.6778".into(),
                    category: "Browser".into(),
                    icon_key: "chrome".into(),
                },
                vec![
                    (7, InterfaceKind::Wifi, 64 * 1024 * 1024, 8 * 1024 * 1024, true),
                    (9, InterfaceKind::Wifi, 310 * 1024 * 1024, 42 * 1024 * 1024, true),
                    (10, InterfaceKind::Wifi, 420 * 1024 * 1024, 51 * 1024 * 1024, true),
                    (11, InterfaceKind::Ethernet, 210 * 1024 * 1024, 19 * 1024 * 1024, false),
                ],
            ),
            (
                AppRecord {
                    app_id: "vscode".into(),
                    name: "Visual Studio Code".into(),
                    exe_path: "/usr/share/code/code".into(),
                    version: "1.96.2".into(),
                    category: "IDE".into(),
                    icon_key: "vscode".into(),
                },
                vec![
                    (8, InterfaceKind::Ethernet, 112 * 1024 * 1024, 24 * 1024 * 1024, true),
                    (10, InterfaceKind::Wifi, 85 * 1024 * 1024, 16 * 1024 * 1024, true),
                    (11, InterfaceKind::Wifi, 24 * 1024 * 1024, 4 * 1024 * 1024, false),
                ],
            ),
            (
                AppRecord {
                    app_id: "telegram-desktop".into(),
                    name: "Telegram Desktop".into(),
                    exe_path: "/usr/bin/telegram-desktop".into(),
                    version: "5.9.0".into(),
                    category: "Messaging".into(),
                    icon_key: "telegram".into(),
                },
                vec![
                    (6, InterfaceKind::Cellular, 48 * 1024 * 1024, 9 * 1024 * 1024, false),
                    (9, InterfaceKind::Wifi, 134 * 1024 * 1024, 27 * 1024 * 1024, true),
                    (11, InterfaceKind::Wifi, 76 * 1024 * 1024, 15 * 1024 * 1024, false),
                ],
            ),
            (
                AppRecord {
                    app_id: "spotify".into(),
                    name: "Spotify".into(),
                    exe_path: "/usr/bin/spotify".into(),
                    version: "1.2.50".into(),
                    category: "Media".into(),
                    icon_key: "spotify".into(),
                },
                vec![
                    (8, InterfaceKind::Wifi, 72 * 1024 * 1024, 3 * 1024 * 1024, false),
                    (9, InterfaceKind::Wifi, 95 * 1024 * 1024, 4 * 1024 * 1024, false),
                    (10, InterfaceKind::Cellular, 44 * 1024 * 1024, 2 * 1024 * 1024, false),
                ],
            ),
        ];

        let mut increments = Vec::new();
        let current_hour = now.hour() as i64;
        for (app, slices) in demo_apps {
            for (h, iface, rx, tx, fg) in slices {
                let effective_hour = (h as i64).min(current_hour);
                let ts = (today_start + Duration::hours(effective_hour)).timestamp() + 120;
                increments.push(UsageIncrement {
                    app: app.clone(),
                    interface_kind: iface,
                    rx_bytes: rx,
                    tx_bytes: tx,
                    is_foreground: fg,
                    timestamp: ts,
                });
            }
        }
        self.record_increments(&increments)?;
        Ok(())
    }
}

pub fn range_bounds(range: TimeRange) -> (i64, i64) {
    let now = Local::now();
    let today_start = Local
        .with_ymd_and_hms(now.year(), now.month(), now.day(), 0, 0, 0)
        .single()
        .unwrap_or(now);
    let tomorrow_start = today_start + Duration::days(1);

    match range {
        TimeRange::Today => (today_start.timestamp(), tomorrow_start.timestamp()),
        TimeRange::Yesterday => {
            let yest = today_start - Duration::days(1);
            (yest.timestamp(), today_start.timestamp())
        }
        TimeRange::Last7Days => {
            let start = today_start - Duration::days(6);
            (start.timestamp(), tomorrow_start.timestamp())
        }
        TimeRange::ThisMonth => {
            let start = Local
                .with_ymd_and_hms(now.year(), now.month(), 1, 0, 0, 0)
                .single()
                .unwrap_or(today_start);
            (start.timestamp(), tomorrow_start.timestamp())
        }
        TimeRange::LastMonth => {
            let this_month_start = Local
                .with_ymd_and_hms(now.year(), now.month(), 1, 0, 0, 0)
                .single()
                .unwrap_or(today_start);
            let prev_month_end = this_month_start;
            let (py, pm) = if now.month() == 1 {
                (now.year() - 1, 12)
            } else {
                (now.year(), now.month() - 1)
            };
            let prev_month_start = Local
                .with_ymd_and_hms(py, pm, 1, 0, 0, 0)
                .single()
                .unwrap_or(this_month_start - Duration::days(30));
            (prev_month_start.timestamp(), prev_month_end.timestamp())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn records_and_queries_hourly_and_fg_bg() {
        let storage = Storage::open_in_memory().unwrap();
        let now = Local::now().timestamp();
        storage
            .record_increments(&[
                UsageIncrement {
                    app: AppRecord {
                        app_id: "firefox".into(),
                        name: "Firefox".into(),
                        exe_path: "/usr/bin/firefox".into(),
                        version: "133.0".into(),
                        category: "Browser".into(),
                        icon_key: "firefox".into(),
                    },
                    interface_kind: InterfaceKind::Wifi,
                    rx_bytes: 1_000_000,
                    tx_bytes: 250_000,
                    is_foreground: true,
                    timestamp: now,
                },
                UsageIncrement {
                    app: AppRecord {
                        app_id: "firefox".into(),
                        name: "Firefox".into(),
                        exe_path: "/usr/bin/firefox".into(),
                        version: "133.0".into(),
                        category: "Browser".into(),
                        icon_key: "firefox".into(),
                    },
                    interface_kind: InterfaceKind::Ethernet,
                    rx_bytes: 500_000,
                    tx_bytes: 100_000,
                    is_foreground: false,
                    timestamp: now,
                },
            ])
            .unwrap();

        let all = storage
            .query_app_summaries(TimeRange::Today, InterfaceKind::All)
            .unwrap();
        assert_eq!(all.len(), 1);
        assert_eq!(all[0].total_bytes, 1_850_000);
        assert_eq!(all[0].foreground_bytes, 1_250_000);
        assert_eq!(all[0].background_bytes, 600_000);

        let wifi_only = storage
            .query_app_summaries(TimeRange::Today, InterfaceKind::Wifi)
            .unwrap();
        assert_eq!(wifi_only[0].total_bytes, 1_250_000);

        let hourly = storage
            .query_hourly(Some("firefox"), TimeRange::Today, InterfaceKind::All)
            .unwrap();
        assert_eq!(hourly.len(), 24);
        assert_eq!(hourly.iter().map(|h| h.total_bytes).sum::<u64>(), 1_850_000);
    }

    #[test]
    fn persists_app_rules_and_settings() {
        let storage = Storage::open_in_memory().unwrap();
        let rule = AppRule {
            app_id: "chrome".into(),
            allow_wifi: true,
            allow_ethernet: false,
            allow_cellular: false,
            allow_background: false,
            updated_at: 100,
        };
        storage.set_rule(&rule).unwrap();
        let loaded = storage.get_rule("chrome").unwrap();
        assert!(loaded.allow_wifi);
        assert!(!loaded.allow_ethernet);
        assert!(!loaded.allow_cellular);
        assert!(!loaded.allow_background);

        let mut settings = AppSettings::default();
        settings.language = "en".into();
        settings.theme = "dark".into();
        storage.save_settings(&settings).unwrap();
        let loaded_s = storage.get_settings().unwrap();
        assert_eq!(loaded_s.language, "en");
        assert_eq!(loaded_s.theme, "dark");
    }
}
