use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use chrono::Local;

use crate::collector::{create_platform_collector, NetworkCollector};
use crate::error::{CoreError, Result};
use crate::firewall::{create_platform_firewall, FirewallApplyStatus, FirewallController};
use crate::models::{
    ActiveConnection, AppDetail, AppRule, AppSettings, AppUsageSummary, DashboardOverview,
    InterfaceKind, LiveSnapshot, QuotaConfig, RuleUpdateRequest, SystemCapabilities, TimeRange,
};
use crate::storage::{AppRecord, Storage, UsageIncrement};

#[derive(Debug, Default)]
struct LiveCache {
    pids_by_app: HashMap<String, Vec<u32>>,
    fg_by_app: HashMap<String, bool>,
    bps_by_app: HashMap<String, (u64, u64)>,
    conns_by_app: HashMap<String, Vec<ActiveConnection>>,
    last_sample_ts: i64,
    last_flush_ts: i64,
    pending_increments: Vec<UsageIncrement>,
    known_apps: std::collections::HashSet<String>,
    capabilities: Option<SystemCapabilities>,
    cached_settings: Option<AppSettings>,
}

pub struct HyperNetEngine {
    storage: Arc<Storage>,
    collector: Box<dyn NetworkCollector>,
    firewall: Box<dyn FirewallController>,
    live: Mutex<LiveCache>,
}

impl HyperNetEngine {
    pub fn open_default() -> Result<Arc<Self>> {
        let proj = directories::ProjectDirs::from("io", "hypernet", "HyperNet");
        let db_path = proj
            .map(|p| p.data_local_dir().join("hypernet.db"))
            .unwrap_or_else(|| PathBuf::from("hypernet.db"));
        Self::open_at(db_path)
    }

    pub fn open_at(db_path: PathBuf) -> Result<Arc<Self>> {
        let storage = Arc::new(Storage::open(&db_path)?);
        let engine = Arc::new(Self {
            storage,
            collector: create_platform_collector(),
            firewall: create_platform_firewall(),
            live: Mutex::new(LiveCache::default()),
        });
        engine.bootstrap()?;
        Ok(engine)
    }

    pub fn open_in_memory() -> Result<Arc<Self>> {
        let storage = Arc::new(Storage::open_in_memory()?);
        let engine = Arc::new(Self {
            storage,
            collector: create_platform_collector(),
            firewall: create_platform_firewall(),
            live: Mutex::new(LiveCache::default()),
        });
        Ok(engine)
    }

    fn bootstrap(&self) -> Result<()> {
        let existing = self
            .storage
            .query_app_summaries(TimeRange::ThisMonth, InterfaceKind::All)?;
        if existing.is_empty() {
            // Do an immediate real poll first; if sandboxed/empty, user can also toggle demo mode.
            let _ = self.poll_once();
        }
        Ok(())
    }

    pub fn poll_once(&self) -> Result<LiveSnapshot> {
        self.poll_internal(true)
    }

    pub fn poll_background_only(&self) -> Result<()> {
        let _ = self.poll_internal(false)?;
        Ok(())
    }

    fn poll_internal(&self, include_apps: bool) -> Result<LiveSnapshot> {
        let settings = self.get_settings()?;
        let sample = self.collector.sample();
        let now = sample.timestamp;

        let (prev_ts, known_apps) = {
            let live = self.live.lock().unwrap();
            (live.last_sample_ts, live.known_apps.clone())
        };
        let elapsed_secs = if prev_ts > 0 && now > prev_ts {
            (now - prev_ts) as u64
        } else {
            (settings.poll_interval_ms / 1000).max(1)
        };

        let mut increments = Vec::new();
        let mut new_pids = HashMap::new();
        let mut new_fg = HashMap::new();
        let mut new_bps = HashMap::new();
        let mut new_conns = HashMap::new();
        let mut new_known = known_apps;
        let mut total_rx_bps = 0u64;
        let mut total_tx_bps = 0u64;

        for app_sample in sample.apps {
            let app_id = app_sample.app.app_id.clone();
            let mut app_rx = 0u64;
            let mut app_tx = 0u64;

            for (iface, (rx, tx)) in &app_sample.interface_deltas {
                app_rx += *rx;
                app_tx += *tx;
                increments.push(UsageIncrement {
                    app: app_sample.app.clone(),
                    interface_kind: *iface,
                    rx_bytes: *rx,
                    tx_bytes: *tx,
                    is_foreground: app_sample.is_foreground,
                    timestamp: now,
                });
            }

            if app_sample.interface_deltas.is_empty() && !new_known.contains(&app_id) {
                self.storage.upsert_app(&app_sample.app, now)?;
                new_known.insert(app_id.clone());
            } else if !app_sample.interface_deltas.is_empty() {
                new_known.insert(app_id.clone());
            }

            let rx_bps = app_rx / elapsed_secs;
            let tx_bps = app_tx / elapsed_secs;
            total_rx_bps += rx_bps;
            total_tx_bps += tx_bps;

            new_pids.insert(app_id.clone(), app_sample.pids);
            new_fg.insert(app_id.clone(), app_sample.is_foreground);
            new_bps.insert(app_id.clone(), (rx_bps, tx_bps));
            new_conns.insert(app_id, app_sample.connections);
        }

        if settings.demo_mode {
            let sim = self.simulate_tick(now, elapsed_secs);
            for (aid, rx_bps, tx_bps) in sim.bps {
                total_rx_bps += rx_bps;
                total_tx_bps += tx_bps;
                new_bps.insert(aid, (rx_bps, tx_bps));
            }
            for (aid, conns) in sim.conns {
                new_conns.entry(aid).or_insert(conns);
            }
            for (aid, pids) in sim.pids {
                new_pids.entry(aid).or_insert(pids);
            }
            for (aid, fg) in sim.fg {
                new_fg.entry(aid).or_insert(fg);
            }
            increments.extend(sim.increments);
        }

        // Check if any app with allow_background == false changed foreground state
        let fg_transitions: Vec<(String, bool)> = {
            let live = self.live.lock().unwrap();
            new_fg
                .iter()
                .filter_map(|(aid, &is_fg)| {
                    if live.fg_by_app.get(aid).copied() != Some(is_fg) {
                        Some((aid.clone(), is_fg))
                    } else {
                        None
                    }
                })
                .collect()
        };
        if !fg_transitions.is_empty() {
            if let Ok(rules) = self.storage.get_all_rules() {
                for (aid, is_fg) in fg_transitions {
                    if let Some(rule) = rules.get(&aid) {
                        if !rule.allow_background {
                            let exe_path = self
                                .storage
                                .get_app(&aid)
                                .ok()
                                .flatten()
                                .map(|a| a.exe_path)
                                .unwrap_or_default();
                            let _ = self.firewall.apply_rule(&exe_path, rule, is_fg);
                        }
                    }
                }
            }
        }

        let to_flush: Option<Vec<UsageIncrement>> = {
            let mut live = self.live.lock().unwrap();
            live.pids_by_app = new_pids;
            live.fg_by_app = new_fg;
            live.bps_by_app = new_bps;
            live.conns_by_app = new_conns;
            live.known_apps = new_known;
            live.last_sample_ts = now;
            live.capabilities = Some(sample.capabilities.clone());
            live.pending_increments.extend(increments);

            if !live.pending_increments.is_empty()
                && (now - live.last_flush_ts >= 8 || live.pending_increments.len() >= 64)
            {
                live.last_flush_ts = now;
                Some(std::mem::take(&mut live.pending_increments))
            } else {
                None
            }
        };

        if let Some(batch) = to_flush {
            self.storage.record_increments(&batch)?;
        }

        let apps = if include_apps {
            self.get_apps(TimeRange::Today, InterfaceKind::All)?
        } else {
            Vec::new()
        };
        Ok(LiveSnapshot {
            timestamp: now,
            live_rx_bps: total_rx_bps,
            live_tx_bps: total_tx_bps,
            apps,
            capabilities: sample.capabilities,
        })
    }

    pub fn flush_pending(&self) -> Result<()> {
        let batch = {
            let mut live = self.live.lock().unwrap();
            if live.pending_increments.is_empty() {
                return Ok(());
            }
            live.last_flush_ts = Local::now().timestamp();
            std::mem::take(&mut live.pending_increments)
        };
        self.storage.record_increments(&batch)
    }

    fn simulate_tick(&self, now: i64, elapsed_secs: u64) -> SimTick {
        let mut out = SimTick::default();
        let phase = (now % 17) as u64;
        let specs = [
            (
                "antigravity",
                "آنتی‌گرویتی (Antigravity)",
                "/opt/antigravity/antigravity",
                "1.2.4",
                "Developer Tools",
                "antigravity",
                InterfaceKind::Wifi,
                140_000 + phase * 18_000,
                22_000 + phase * 2_400,
                true,
                4821u32,
                "142.250.185.78:443",
            ),
            (
                "google-chrome",
                "Google Chrome",
                "/usr/bin/google-chrome",
                "131.0.6778",
                "Browser",
                "chrome",
                InterfaceKind::Wifi,
                320_000 + phase * 24_000,
                35_000 + phase * 4_000,
                false,
                5120u32,
                "104.26.10.228:443",
            ),
            (
                "telegram-desktop",
                "Telegram Desktop",
                "/usr/bin/telegram-desktop",
                "5.9.0",
                "Messaging",
                "telegram",
                InterfaceKind::Wifi,
                45_000 + phase * 5_000,
                9_000 + phase * 1_100,
                false,
                6302u32,
                "149.154.167.91:443",
            ),
        ];

        let rules = self.storage.get_all_rules().unwrap_or_default();
        for (id, name, exe, ver, cat, icon, iface, rx_s, tx_s, fg, pid, remote) in specs {
            if let Some(rule) = rules.get(id) {
                let allowed_iface = match iface {
                    InterfaceKind::Wifi => rule.allow_wifi,
                    InterfaceKind::Ethernet => rule.allow_ethernet,
                    InterfaceKind::Cellular => rule.allow_cellular,
                    _ => true,
                };
                if !allowed_iface || (!rule.allow_background && !fg) {
                    out.bps.push((id.to_string(), 0, 0));
                    out.pids.push((id.to_string(), vec![pid]));
                    out.fg.push((id.to_string(), fg));
                    continue;
                }
            }

            let rx = rx_s * elapsed_secs;
            let tx = tx_s * elapsed_secs;
            out.increments.push(UsageIncrement {
                app: AppRecord {
                    app_id: id.to_string(),
                    name: name.to_string(),
                    exe_path: exe.to_string(),
                    version: ver.to_string(),
                    category: cat.to_string(),
                    icon_key: icon.to_string(),
                },
                interface_kind: iface,
                rx_bytes: rx,
                tx_bytes: tx,
                is_foreground: fg,
                timestamp: now,
            });
            out.bps.push((id.to_string(), rx_s, tx_s));
            out.pids.push((id.to_string(), vec![pid]));
            out.fg.push((id.to_string(), fg));
            out.conns.push((
                id.to_string(),
                vec![ActiveConnection {
                    protocol: "TCP".into(),
                    local_addr: format!("192.168.1.42:{}", 52000 + (pid % 1000)),
                    remote_addr: remote.into(),
                    state: "ESTABLISHED".into(),
                    interface_name: "wlan0".into(),
                    interface_kind: iface,
                    pid,
                }],
            ));
        }
        out
    }

    pub fn get_apps(
        &self,
        range: TimeRange,
        interface_filter: InterfaceKind,
    ) -> Result<Vec<AppUsageSummary>> {
        self.flush_pending()?;
        let mut summaries = self.storage.query_app_summaries(range, interface_filter)?;
        let live = self.live.lock().unwrap();
        for item in &mut summaries {
            if let Some(pids) = live.pids_by_app.get(&item.app_id) {
                item.pids = pids.clone();
                item.is_active = !pids.is_empty();
            }
            if let Some(&fg) = live.fg_by_app.get(&item.app_id) {
                item.is_foreground = fg;
            }
            if let Some(&(rx_bps, tx_bps)) = live.bps_by_app.get(&item.app_id) {
                item.rx_bps = rx_bps;
                item.tx_bps = tx_bps;
            }
        }
        Ok(summaries)
    }

    pub fn get_app_detail(
        &self,
        app_id: &str,
        range: TimeRange,
        interface_filter: InterfaceKind,
    ) -> Result<AppDetail> {
        let apps = self.get_apps(range, interface_filter)?;
        let summary = apps
            .into_iter()
            .find(|a| a.app_id == app_id)
            .ok_or_else(|| CoreError::NotFound(format!("App '{app_id}' not found")))?;

        let hourly = self
            .storage
            .query_hourly(Some(app_id), range, interface_filter)?;
        let iface_totals = self.storage.query_interface_totals(Some(app_id), range)?;

        let mut wifi_bytes = 0;
        let mut ethernet_bytes = 0;
        let mut cellular_bytes = 0;
        for t in iface_totals {
            match t.interface_kind {
                InterfaceKind::Wifi => wifi_bytes = t.total_bytes,
                InterfaceKind::Ethernet => ethernet_bytes = t.total_bytes,
                InterfaceKind::Cellular => cellular_bytes = t.total_bytes,
                _ => {}
            }
        }

        let connections = {
            let live = self.live.lock().unwrap();
            live.conns_by_app.get(app_id).cloned().unwrap_or_default()
        };

        Ok(AppDetail {
            summary,
            hourly,
            connections,
            wifi_bytes,
            ethernet_bytes,
            cellular_bytes,
        })
    }

    pub fn get_overview(
        &self,
        range: TimeRange,
        interface_filter: InterfaceKind,
    ) -> Result<DashboardOverview> {
        let apps = self.get_apps(range, interface_filter)?;
        let hourly = self.storage.query_hourly(None, range, interface_filter)?;
        let by_interface = self.storage.query_interface_totals(None, range)?;
        let quota = self.storage.get_quota()?;

        let total_rx_bytes: u64 = apps.iter().map(|a| a.rx_bytes).sum();
        let total_tx_bytes: u64 = apps.iter().map(|a| a.tx_bytes).sum();
        let live_rx_bps: u64 = apps.iter().map(|a| a.rx_bps).sum();
        let live_tx_bps: u64 = apps.iter().map(|a| a.tx_bps).sum();
        let active_app_count = apps.iter().filter(|a| a.is_active).count();
        let blocked_app_count = apps
            .iter()
            .filter(|a| {
                !a.rule.allow_wifi
                    || !a.rule.allow_ethernet
                    || !a.rule.allow_cellular
                    || !a.rule.allow_background
            })
            .count();

        let top_apps = apps.into_iter().take(6).collect();

        Ok(DashboardOverview {
            total_rx_bytes,
            total_tx_bytes,
            total_bytes: total_rx_bytes + total_tx_bytes,
            live_rx_bps,
            live_tx_bps,
            active_app_count,
            blocked_app_count,
            by_interface,
            hourly,
            top_apps,
            quota,
        })
    }

    pub fn update_rule(&self, req: RuleUpdateRequest) -> Result<(AppRule, FirewallApplyStatus)> {
        let now = Local::now().timestamp();
        let rule = AppRule {
            app_id: req.app_id.clone(),
            allow_wifi: req.allow_wifi,
            allow_ethernet: req.allow_ethernet,
            allow_cellular: req.allow_cellular,
            allow_background: req.allow_background,
            updated_at: now,
        };
        self.storage.set_rule(&rule)?;

        let exe_path = self
            .storage
            .get_app(&req.app_id)?
            .map(|a| a.exe_path)
            .unwrap_or_default();
        let is_fg = {
            let live = self.live.lock().unwrap();
            live.fg_by_app.get(&req.app_id).copied().unwrap_or(true)
        };
        let status = self.firewall.apply_rule(&exe_path, &rule, is_fg)?;
        Ok((rule, status))
    }

    pub fn get_capabilities(&self) -> SystemCapabilities {
        let cached = {
            let live = self.live.lock().unwrap();
            live.capabilities.clone()
        };
        cached.unwrap_or_else(|| self.collector.capabilities())
    }

    pub fn get_settings(&self) -> Result<AppSettings> {
        {
            let live = self.live.lock().unwrap();
            if let Some(ref s) = live.cached_settings {
                return Ok(s.clone());
            }
        }
        let s = self.storage.get_settings()?;
        let mut live = self.live.lock().unwrap();
        live.cached_settings = Some(s.clone());
        Ok(s)
    }

    pub fn save_settings(&self, settings: AppSettings) -> Result<AppSettings> {
        self.storage.save_settings(&settings)?;
        {
            let mut live = self.live.lock().unwrap();
            live.cached_settings = Some(settings.clone());
        }
        if settings.demo_mode {
            let apps = self
                .storage
                .query_app_summaries(TimeRange::ThisMonth, InterfaceKind::All)?;
            if !apps.iter().any(|a| a.app_id == "antigravity") {
                self.storage.seed_demo_data()?;
            }
        }
        Ok(settings)
    }

    pub fn enable_demo_seed(&self) -> Result<()> {
        let mut s = self.get_settings()?;
        s.demo_mode = true;
        self.save_settings(s)?;
        self.storage.seed_demo_data()?;
        Ok(())
    }

    pub fn reset_usage(&self) -> Result<()> {
        {
            let mut live = self.live.lock().unwrap();
            live.pending_increments.clear();
        }
        self.storage.clear_usage()
    }

    pub fn get_quota(&self) -> Result<QuotaConfig> {
        self.storage.get_quota()
    }

    pub fn save_quota(&self, quota: QuotaConfig) -> Result<QuotaConfig> {
        self.storage.save_quota(&quota)?;
        Ok(quota)
    }
}

#[derive(Default)]
struct SimTick {
    increments: Vec<UsageIncrement>,
    bps: Vec<(String, u64, u64)>,
    conns: Vec<(String, Vec<ActiveConnection>)>,
    pids: Vec<(String, Vec<u32>)>,
    fg: Vec<(String, bool)>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn engine_demo_seed_and_rule_toggle_work() {
        let engine = HyperNetEngine::open_in_memory().unwrap();
        engine.enable_demo_seed().unwrap();

        let overview = engine
            .get_overview(TimeRange::Today, InterfaceKind::All)
            .unwrap();
        assert!(overview.total_bytes > 0);
        assert!(!overview.top_apps.is_empty());

        let detail = engine
            .get_app_detail("antigravity", TimeRange::Today, InterfaceKind::Wifi)
            .unwrap();
        assert_eq!(detail.summary.version, "1.2.4");
        assert!(detail.summary.foreground_bytes > 0);

        let (rule, _status) = engine
            .update_rule(RuleUpdateRequest {
                app_id: "antigravity".into(),
                allow_wifi: false,
                allow_ethernet: true,
                allow_cellular: false,
                allow_background: false,
            })
            .unwrap();
        assert!(!rule.allow_wifi);
        assert!(!rule.allow_background);
    }
}
