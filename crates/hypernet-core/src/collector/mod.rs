pub mod linux;
#[cfg(target_os = "windows")]
pub mod windows;

use std::collections::HashMap;
use std::path::Path;

use sha2::{Digest, Sha256};

use crate::models::{ActiveConnection, InterfaceKind, SystemCapabilities};
use crate::storage::AppRecord;

#[derive(Debug, Clone)]
pub struct AppSample {
    pub app: AppRecord,
    pub pids: Vec<u32>,
    pub is_foreground: bool,
    pub interface_deltas: HashMap<InterfaceKind, (u64, u64)>,
    pub connections: Vec<ActiveConnection>,
}

#[derive(Debug, Clone)]
pub struct CollectedSample {
    pub timestamp: i64,
    pub apps: Vec<AppSample>,
    pub capabilities: SystemCapabilities,
}

pub trait NetworkCollector: Send + Sync {
    fn sample(&self) -> CollectedSample;
    fn capabilities(&self) -> SystemCapabilities;
}

pub fn create_platform_collector() -> Box<dyn NetworkCollector> {
    #[cfg(target_os = "windows")]
    {
        Box::new(windows::WindowsCollector::new())
    }
    #[cfg(not(target_os = "windows"))]
    {
        Box::new(linux::LinuxCollector::new())
    }
}

pub fn make_app_id(exe_path: &str, name: &str) -> String {
    let basis = if !exe_path.is_empty() {
        exe_path
    } else {
        name
    };
    let mut hasher = Sha256::new();
    hasher.update(basis.as_bytes());
    let hex = format!("{:x}", hasher.finalize());
    let slug: String = Path::new(basis)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or(name)
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() {
                c.to_ascii_lowercase()
            } else {
                '-'
            }
        })
        .collect();
    let trimmed = slug.trim_matches('-');
    let prefix = if trimmed.is_empty() { "app" } else { trimmed };
    format!("{prefix}-{}", &hex[..8])
}

pub fn classify_app_meta(name: &str, exe_path: &str) -> (String, String) {
    let lower = format!("{} {}", name.to_lowercase(), exe_path.to_lowercase());
    if lower.contains("antigravity") || lower.contains("agy") {
        ("Developer Tools".into(), "antigravity".into())
    } else if lower.contains("chrome") || lower.contains("chromium") {
        ("Browser".into(), "chrome".into())
    } else if lower.contains("firefox") || lower.contains("librewolf") {
        ("Browser".into(), "firefox".into())
    } else if lower.contains("edge") || lower.contains("msedge") {
        ("Browser".into(), "edge".into())
    } else if lower.contains("code") || lower.contains("vscode") {
        ("IDE".into(), "vscode".into())
    } else if lower.contains("telegram") {
        ("Messaging".into(), "telegram".into())
    } else if lower.contains("discord") {
        ("Messaging".into(), "discord".into())
    } else if lower.contains("spotify") {
        ("Media".into(), "spotify".into())
    } else if lower.contains("vlc") || lower.contains("mpv") {
        ("Media".into(), "media".into())
    } else if lower.contains("steam") {
        ("Gaming".into(), "steam".into())
    } else if lower.contains("python") || lower.contains("node") || lower.contains("cargo") {
        ("Runtime".into(), "terminal".into())
    } else {
        ("Application".into(), "app".into())
    }
}
