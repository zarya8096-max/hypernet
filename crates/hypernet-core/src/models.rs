use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum InterfaceKind {
    All,
    Wifi,
    Ethernet,
    Cellular,
    Other,
}

impl InterfaceKind {
    pub fn as_db_str(&self) -> &'static str {
        match self {
            InterfaceKind::All => "all",
            InterfaceKind::Wifi => "wifi",
            InterfaceKind::Ethernet => "ethernet",
            InterfaceKind::Cellular => "cellular",
            InterfaceKind::Other => "other",
        }
    }

    pub fn from_db_str(s: &str) -> Self {
        match s {
            "wifi" => InterfaceKind::Wifi,
            "ethernet" => InterfaceKind::Ethernet,
            "cellular" => InterfaceKind::Cellular,
            "other" => InterfaceKind::Other,
            _ => InterfaceKind::All,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TimeRange {
    Today,
    Yesterday,
    Last7Days,
    ThisMonth,
    LastMonth,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppRule {
    pub app_id: String,
    pub allow_wifi: bool,
    pub allow_ethernet: bool,
    pub allow_cellular: bool,
    pub allow_background: bool,
    pub updated_at: i64,
}

impl AppRule {
    pub fn default_for(app_id: &str, now: i64) -> Self {
        Self {
            app_id: app_id.to_string(),
            allow_wifi: true,
            allow_ethernet: true,
            allow_cellular: true,
            allow_background: true,
            updated_at: now,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HourlyPoint {
    pub hour: u8,
    pub label: String,
    pub rx_bytes: u64,
    pub tx_bytes: u64,
    pub foreground_bytes: u64,
    pub background_bytes: u64,
    pub total_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUsageSummary {
    pub app_id: String,
    pub name: String,
    pub exe_path: String,
    pub version: String,
    pub category: String,
    pub icon_key: String,
    pub pids: Vec<u32>,
    pub is_active: bool,
    pub is_foreground: bool,
    pub rx_bytes: u64,
    pub tx_bytes: u64,
    pub total_bytes: u64,
    pub foreground_bytes: u64,
    pub background_bytes: u64,
    pub rx_bps: u64,
    pub tx_bps: u64,
    pub rule: AppRule,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActiveConnection {
    pub protocol: String,
    pub local_addr: String,
    pub remote_addr: String,
    pub state: String,
    pub interface_name: String,
    pub interface_kind: InterfaceKind,
    pub pid: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppDetail {
    pub summary: AppUsageSummary,
    pub hourly: Vec<HourlyPoint>,
    pub connections: Vec<ActiveConnection>,
    pub wifi_bytes: u64,
    pub ethernet_bytes: u64,
    pub cellular_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InterfaceTotal {
    pub interface_kind: InterfaceKind,
    pub rx_bytes: u64,
    pub tx_bytes: u64,
    pub total_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DashboardOverview {
    pub total_rx_bytes: u64,
    pub total_tx_bytes: u64,
    pub total_bytes: u64,
    pub live_rx_bps: u64,
    pub live_tx_bps: u64,
    pub active_app_count: usize,
    pub blocked_app_count: usize,
    pub by_interface: Vec<InterfaceTotal>,
    pub hourly: Vec<HourlyPoint>,
    pub top_apps: Vec<AppUsageSummary>,
    pub quota: QuotaConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuotaConfig {
    pub monthly_limit_bytes: u64,
    pub daily_limit_bytes: u64,
    pub alert_threshold_pct: u8,
    pub block_background_on_cellular: bool,
}

impl Default for QuotaConfig {
    fn default() -> Self {
        Self {
            monthly_limit_bytes: 50 * 1024 * 1024 * 1024, // 50 GiB
            daily_limit_bytes: 5 * 1024 * 1024 * 1024,    // 5 GiB
            alert_threshold_pct: 80,
            block_background_on_cellular: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub language: String,
    pub theme: String,
    pub persian_digits: bool,
    pub poll_interval_ms: u64,
    pub demo_mode: bool,
    pub minimize_to_tray: bool,
    pub start_on_boot: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            language: "fa".to_string(),
            theme: "light".to_string(),
            persian_digits: true,
            poll_interval_ms: 1500,
            demo_mode: false,
            minimize_to_tray: true,
            start_on_boot: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemCapabilities {
    pub os_name: String,
    pub firewall_backend: String,
    pub collector_backend: String,
    pub has_firewall_privilege: bool,
    pub has_packet_privilege: bool,
    pub active_interfaces: Vec<String>,
    pub status_message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveSnapshot {
    pub timestamp: i64,
    pub live_rx_bps: u64,
    pub live_tx_bps: u64,
    pub apps: Vec<AppUsageSummary>,
    pub capabilities: SystemCapabilities,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuleUpdateRequest {
    pub app_id: String,
    pub allow_wifi: bool,
    pub allow_ethernet: bool,
    pub allow_cellular: bool,
    pub allow_background: bool,
}
