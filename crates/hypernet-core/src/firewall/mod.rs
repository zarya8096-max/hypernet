pub mod linux;
#[cfg(target_os = "windows")]
pub mod windows;

use sha2::{Digest, Sha256};

use crate::error::Result;
use crate::models::AppRule;

pub trait FirewallController: Send + Sync {
    fn apply_rule(&self, exe_path: &str, rule: &AppRule, is_foreground: bool) -> Result<FirewallApplyStatus>;
    fn clear_app_rules(&self, app_id: &str) -> Result<()>;
}

#[derive(Debug, Clone)]
pub struct FirewallApplyStatus {
    pub enforced: bool,
    pub message: String,
}

pub fn create_platform_firewall() -> Box<dyn FirewallController> {
    #[cfg(target_os = "windows")]
    {
        Box::new(windows::WindowsFirewall::new())
    }
    #[cfg(not(target_os = "windows"))]
    {
        Box::new(linux::LinuxFirewall::new())
    }
}

pub fn short_rule_id(app_id: &str) -> String {
    let mut h = Sha256::new();
    h.update(app_id.as_bytes());
    let hex = format!("{:x}", h.finalize());
    hex[..12].to_string()
}
