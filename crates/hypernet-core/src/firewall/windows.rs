use std::process::Command;

use crate::error::Result;
use crate::firewall::{short_rule_id, FirewallApplyStatus, FirewallController};
use crate::models::AppRule;

pub struct WindowsFirewall;

impl WindowsFirewall {
    pub fn new() -> Self {
        Self
    }
}

impl Default for WindowsFirewall {
    fn default() -> Self {
        Self::new()
    }
}

impl FirewallController for WindowsFirewall {
    fn apply_rule(
        &self,
        exe_path: &str,
        rule: &AppRule,
        is_foreground: bool,
    ) -> Result<FirewallApplyStatus> {
        if exe_path.is_empty() {
            return Ok(FirewallApplyStatus {
                enforced: false,
                message: "Rule saved; executable path unavailable for Windows Firewall".to_string(),
            });
        }

        let tag = short_rule_id(&rule.app_id);
        let wifi_name = format!("HyperNet_Block_{tag}_Wifi");
        let lan_name = format!("HyperNet_Block_{tag}_Lan");
        let cell_name = format!("HyperNet_Block_{tag}_Cellular");
        let bg_name = format!("HyperNet_Block_{tag}_Background");

        let mut ok_all = true;
        ok_all &= sync_netsh_rule(&wifi_name, exe_path, "wireless", !rule.allow_wifi);
        ok_all &= sync_netsh_rule(&lan_name, exe_path, "lan", !rule.allow_ethernet);
        ok_all &= sync_netsh_rule(&cell_name, exe_path, "remoteaccess", !rule.allow_cellular);

        let block_bg_now = !rule.allow_background && !is_foreground;
        ok_all &= sync_netsh_rule(&bg_name, exe_path, "any", block_bg_now);

        Ok(FirewallApplyStatus {
            enforced: ok_all,
            message: if ok_all {
                "Enforced via Windows Defender Firewall".to_string()
            } else {
                "Rule saved; run as Administrator to apply Windows Firewall rules".to_string()
            },
        })
    }

    fn clear_app_rules(&self, app_id: &str) -> Result<()> {
        let tag = short_rule_id(app_id);
        for suffix in ["Wifi", "Lan", "Cellular", "Background"] {
            let name = format!("HyperNet_Block_{tag}_{suffix}");
            let _ = Command::new("netsh")
                .args(["advfirewall", "firewall", "delete", "rule", &format!("name={name}")])
                .output();
        }
        Ok(())
    }
}

fn sync_netsh_rule(rule_name: &str, exe_path: &str, iface_type: &str, block: bool) -> bool {
    let _ = Command::new("netsh")
        .args([
            "advfirewall",
            "firewall",
            "delete",
            "rule",
            &format!("name={rule_name}"),
        ])
        .output();

    if !block {
        return true;
    }

    Command::new("netsh")
        .args([
            "advfirewall",
            "firewall",
            "add",
            "rule",
            &format!("name={rule_name}"),
            "dir=out",
            "action=block",
            &format!("program={exe_path}"),
            &format!("interfacetypes={iface_type}"),
            "enable=yes",
        ])
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}
