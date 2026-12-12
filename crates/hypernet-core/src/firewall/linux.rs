use std::fs;
use std::path::Path;
use std::process::Command;

use crate::error::Result;
use crate::firewall::{short_rule_id, FirewallApplyStatus, FirewallController};
use crate::models::AppRule;

pub struct LinuxFirewall;

impl LinuxFirewall {
    pub fn new() -> Self {
        Self
    }
}

impl Default for LinuxFirewall {
    fn default() -> Self {
        Self::new()
    }
}

impl FirewallController for LinuxFirewall {
    fn apply_rule(
        &self,
        exe_path: &str,
        rule: &AppRule,
        is_foreground: bool,
    ) -> Result<FirewallApplyStatus> {
        let is_root = is_effective_root();
        let needs_block = !rule.allow_wifi
            || !rule.allow_ethernet
            || !rule.allow_cellular
            || (!rule.allow_background && !is_foreground);

        if !is_root {
            return Ok(FirewallApplyStatus {
                enforced: false,
                message: if needs_block {
                    "Rule saved locally; run hypernet-daemon with root/CAP_NET_ADMIN to enforce via nftables"
                        .to_string()
                } else {
                    "All connections allowed".to_string()
                },
            });
        }

        let tag = short_rule_id(&rule.app_id);
        let script = build_nft_script(&tag, exe_path, rule, is_foreground);
        if which_exists("nft") {
            let output = Command::new("nft").arg("-f").arg("-").stdin(std::process::Stdio::piped()).spawn();
            if let Ok(mut child) = output {
                use std::io::Write;
                if let Some(mut stdin) = child.stdin.take() {
                    let _ = stdin.write_all(script.as_bytes());
                }
                if let Ok(status) = child.wait() {
                    if status.success() {
                        return Ok(FirewallApplyStatus {
                            enforced: true,
                            message: "Enforced via Linux nftables".to_string(),
                        });
                    }
                }
            }
        }

        Ok(FirewallApplyStatus {
            enforced: false,
            message: "Rule saved; nftables unavailable on host".to_string(),
        })
    }

    fn clear_app_rules(&self, app_id: &str) -> Result<()> {
        if !is_effective_root() || !which_exists("nft") {
            return Ok(());
        }
        let tag = short_rule_id(app_id);
        let _ = Command::new("nft")
            .args(["delete", "table", "inet", &format!("hypernet_{tag}")])
            .output();
        Ok(())
    }
}

pub fn build_nft_script(
    tag: &str,
    exe_path: &str,
    rule: &AppRule,
    is_foreground: bool,
) -> String {
    let table = format!("hypernet_{tag}");
    let mut lines = vec![
        format!("add table inet {table}"),
        format!("flush table inet {table}"),
        format!("add chain inet {table} output {{ type filter hook output priority 0; policy accept; }}"),
    ];

    let uid_match = detect_exe_owner_uid(exe_path)
        .filter(|&u| u > 0)
        .map(|u| format!("meta skuid {u} "))
        .unwrap_or_default();

    let bg_blocked = !rule.allow_background && !is_foreground;
    if bg_blocked {
        lines.push(format!("add rule inet {table} output {uid_match}counter drop"));
        return lines.join("\n");
    }

    if !rule.allow_wifi {
        lines.push(format!(
            "add rule inet {table} output {uid_match}oifname {{ \"wlan*\", \"wlp*\" }} counter drop"
        ));
    }
    if !rule.allow_ethernet {
        lines.push(format!(
            "add rule inet {table} output {uid_match}oifname {{ \"eth*\", \"en*\" }} counter drop"
        ));
    }
    if !rule.allow_cellular {
        lines.push(format!(
            "add rule inet {table} output {uid_match}oifname {{ \"wwan*\", \"rmnet*\", \"usb*\", \"ppp*\" }} counter drop"
        ));
    }
    lines.join("\n")
}

fn detect_exe_owner_uid(exe_path: &str) -> Option<u32> {
    if exe_path.is_empty() {
        return None;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        if let Ok(meta) = fs::metadata(exe_path) {
            return Some(meta.uid());
        }
    }
    None
}

fn is_effective_root() -> bool {
    if let Ok(status) = fs::read_to_string("/proc/self/status") {
        for line in status.lines() {
            if let Some(rest) = line.strip_prefix("Uid:") {
                let parts: Vec<&str> = rest.split_whitespace().collect();
                if parts.get(1) == Some(&"0") {
                    return true;
                }
            }
        }
    }
    false
}

fn which_exists(bin: &str) -> bool {
    if let Ok(path) = std::env::var("PATH") {
        for dir in path.split(':') {
            if Path::new(dir).join(bin).exists() {
                return true;
            }
        }
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generates_expected_nft_rules_for_disabled_interfaces() {
        let rule = AppRule {
            app_id: "chrome".into(),
            allow_wifi: false,
            allow_ethernet: true,
            allow_cellular: false,
            allow_background: true,
            updated_at: 1,
        };
        let script = build_nft_script("abc123", "", &rule, true);
        assert!(script.contains("wlan*"));
        assert!(!script.contains("eth*"));
        assert!(script.contains("wwan*"));
    }

    #[test]
    fn generates_background_drop_when_not_foreground() {
        let rule = AppRule {
            app_id: "chrome".into(),
            allow_wifi: true,
            allow_ethernet: true,
            allow_cellular: true,
            allow_background: false,
            updated_at: 1,
        };
        let fg_script = build_nft_script("abc123", "", &rule, true);
        assert!(!fg_script.contains("counter drop"));

        let bg_script = build_nft_script("abc123", "", &rule, false);
        assert!(bg_script.contains("output counter drop"));
    }
}
