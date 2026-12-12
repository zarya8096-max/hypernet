use std::collections::{HashMap, HashSet};
use std::fs;
use std::net::{Ipv4Addr, Ipv6Addr};
use std::path::Path;
use std::sync::Mutex;

use chrono::Local;

use crate::collector::{classify_app_meta, make_app_id, AppSample, CollectedSample, NetworkCollector};
use crate::models::{ActiveConnection, InterfaceKind, SystemCapabilities};
use crate::storage::AppRecord;

#[derive(Debug, Default)]
struct LinuxState {
    prev_iface_bytes: HashMap<String, (u64, u64)>,
}

pub struct LinuxCollector {
    state: Mutex<LinuxState>,
}

impl LinuxCollector {
    pub fn new() -> Self {
        Self {
            state: Mutex::new(LinuxState::default()),
        }
    }
}

impl Default for LinuxCollector {
    fn default() -> Self {
        Self::new()
    }
}

#[derive(Debug, Clone)]
pub struct RawSocket {
    pub protocol: String,
    pub local_addr: String,
    pub remote_addr: String,
    pub state: String,
    pub inode: u64,
    pub is_established: bool,
}

impl NetworkCollector for LinuxCollector {
    fn capabilities(&self) -> SystemCapabilities {
        let ifaces = read_interface_kinds();
        let active_interfaces: Vec<String> = ifaces
            .keys()
            .filter(|n| *n != "lo")
            .cloned()
            .collect();
        let is_root = is_effective_root();
        let has_proc_net = Path::new("/proc/net/tcp").exists();

        SystemCapabilities {
            os_name: std::env::consts::OS.to_string(),
            firewall_backend: detect_linux_firewall_backend(),
            collector_backend: if has_proc_net {
                "Linux /proc/net + socket-inode mapper".to_string()
            } else {
                "Restricted /proc".to_string()
            },
            has_firewall_privilege: is_root,
            has_packet_privilege: is_root,
            active_interfaces,
            status_message: if is_root {
                "Running with elevated network privileges".to_string()
            } else if has_proc_net {
                "Monitoring active sockets; firewall toggles require root/pkexec".to_string()
            } else {
                "Limited procfs visibility in sandbox; enable Demo Mode to preview full history"
                    .to_string()
            },
        }
    }

    fn sample(&self) -> CollectedSample {
        let now = Local::now().timestamp();
        let caps = self.capabilities();
        let iface_kinds = read_interface_kinds();
        let iface_counters = read_proc_net_dev();
        let default_iface = read_default_interface(&iface_kinds);
        let fg_pid = detect_foreground_pid();

        // Compute per-interface byte deltas since last poll
        let mut iface_deltas: HashMap<InterfaceKind, (u64, u64)> = HashMap::new();
        {
            let mut st = self.state.lock().unwrap();
            for (iface, (rx, tx)) in &iface_counters {
                if iface == "lo" {
                    continue;
                }
                let kind = iface_kinds
                    .get(iface)
                    .copied()
                    .unwrap_or_else(|| classify_interface_name(iface));
                if let Some((prev_rx, prev_tx)) = st.prev_iface_bytes.get(iface) {
                    let drx = rx.saturating_sub(*prev_rx);
                    let dtx = tx.saturating_sub(*prev_tx);
                    let entry = iface_deltas.entry(kind).or_insert((0, 0));
                    entry.0 += drx;
                    entry.1 += dtx;
                }
                st.prev_iface_bytes.insert(iface.clone(), (*rx, *tx));
            }
        }

        // Read sockets and map inodes -> PIDs
        let sockets = read_all_sockets();
        let inode_to_pid = map_socket_inodes_to_pids();

        let mut pid_sockets: HashMap<u32, Vec<&RawSocket>> = HashMap::new();
        for sock in &sockets {
            if let Some(&pid) = inode_to_pid.get(&sock.inode) {
                pid_sockets.entry(pid).or_default().push(sock);
            }
        }

        // Group PIDs by app_id (executable path or comm)
        struct AppAccum {
            app: AppRecord,
            pids: Vec<u32>,
            is_foreground: bool,
            connections: Vec<ActiveConnection>,
            active_weight: u64,
        }

        let mut grouped: HashMap<String, AppAccum> = HashMap::new();
        let default_kind = iface_kinds
            .get(&default_iface)
            .copied()
            .unwrap_or(InterfaceKind::Wifi);

        for (pid, socks) in pid_sockets {
            let (name, exe_path) = read_pid_identity(pid);
            let app_id = make_app_id(&exe_path, &name);
            let (category, icon_key) = classify_app_meta(&name, &exe_path);
            let is_fg = fg_pid == Some(pid);

            let entry = grouped.entry(app_id.clone()).or_insert_with(|| AppAccum {
                app: AppRecord {
                    app_id,
                    name,
                    exe_path,
                    version: "1.0".to_string(),
                    category,
                    icon_key,
                },
                pids: Vec::new(),
                is_foreground: false,
                connections: Vec::new(),
                active_weight: 0,
            });
            entry.pids.push(pid);
            if is_fg {
                entry.is_foreground = true;
            }
            for s in socks {
                if s.is_established {
                    entry.active_weight += 3;
                } else {
                    entry.active_weight += 1;
                }
                entry.connections.push(ActiveConnection {
                    protocol: s.protocol.clone(),
                    local_addr: s.local_addr.clone(),
                    remote_addr: s.remote_addr.clone(),
                    state: s.state.clone(),
                    interface_name: default_iface.clone(),
                    interface_kind: default_kind,
                    pid,
                });
            }
        }

        // Distribute interface deltas across active socket-owning apps proportionally
        // (When running unprivileged without AF_PACKET/eBPF, this tracks real system interface deltas
        // across active communicating apps; when privileged, eBPF/INET_DIAG refines this.)
        let total_weight: u64 = grouped.values().map(|a| a.active_weight).sum();
        let apps = grouped
            .into_values()
            .map(|accum| {
                let mut per_iface = HashMap::new();
                if total_weight > 0 && accum.active_weight > 0 {
                    for (kind, (drx, dtx)) in &iface_deltas {
                        let rx = (*drx as u128 * accum.active_weight as u128 / total_weight as u128)
                            as u64;
                        let tx = (*dtx as u128 * accum.active_weight as u128 / total_weight as u128)
                            as u64;
                        if rx > 0 || tx > 0 {
                            per_iface.insert(*kind, (rx, tx));
                        }
                    }
                }
                AppSample {
                    app: accum.app,
                    pids: accum.pids,
                    is_foreground: accum.is_foreground,
                    interface_deltas: per_iface,
                    connections: accum.connections,
                }
            })
            .collect();

        CollectedSample {
            timestamp: now,
            apps,
            capabilities: caps,
        }
    }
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

fn detect_linux_firewall_backend() -> String {
    if which_exists("nft") {
        "Linux nftables (nft)".to_string()
    } else if which_exists("iptables") {
        "Linux iptables".to_string()
    } else {
        "Linux netfilter (unavailable)".to_string()
    }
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

fn classify_interface_name(name: &str) -> InterfaceKind {
    let lower = name.to_lowercase();
    if lower.starts_with("wl") || lower.contains("wifi") || lower.contains("ath") {
        InterfaceKind::Wifi
    } else if lower.starts_with("en") || lower.starts_with("eth") {
        InterfaceKind::Ethernet
    } else if lower.starts_with("ww")
        || lower.starts_with("rmnet")
        || lower.starts_with("ccmni")
        || lower.starts_with("usb")
        || lower.starts_with("ppp")
    {
        InterfaceKind::Cellular
    } else {
        InterfaceKind::Other
    }
}

fn read_interface_kinds() -> HashMap<String, InterfaceKind> {
    let mut map = HashMap::new();
    if let Ok(entries) = fs::read_dir("/sys/class/net") {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            let wireless_dir = entry.path().join("wireless");
            let kind = if wireless_dir.exists() {
                InterfaceKind::Wifi
            } else {
                classify_interface_name(&name)
            };
            map.insert(name, kind);
        }
    }
    map
}

fn read_default_interface(iface_kinds: &HashMap<String, InterfaceKind>) -> String {
    if let Ok(route) = fs::read_to_string("/proc/net/route") {
        for line in route.lines().skip(1) {
            let cols: Vec<&str> = line.split_whitespace().collect();
            if cols.len() >= 2 && cols[1] == "00000000" {
                return cols[0].to_string();
            }
        }
    }
    iface_kinds
        .keys()
        .find(|k| *k != "lo")
        .cloned()
        .unwrap_or_else(|| "wlan0".to_string())
}

pub fn parse_proc_net_dev(contents: &str) -> HashMap<String, (u64, u64)> {
    let mut map = HashMap::new();
    for line in contents.lines().skip(2) {
        if let Some((iface, stats)) = line.split_once(':') {
            let cols: Vec<&str> = stats.split_whitespace().collect();
            if cols.len() >= 9 {
                let rx = cols[0].parse::<u64>().unwrap_or(0);
                let tx = cols[8].parse::<u64>().unwrap_or(0);
                map.insert(iface.trim().to_string(), (rx, tx));
            }
        }
    }
    map
}

fn read_proc_net_dev() -> HashMap<String, (u64, u64)> {
    fs::read_to_string("/proc/net/dev")
        .map(|c| parse_proc_net_dev(&c))
        .unwrap_or_default()
}

fn read_all_sockets() -> Vec<RawSocket> {
    let mut out = Vec::new();
    for (path, proto, is_v6) in [
        ("/proc/net/tcp", "TCP", false),
        ("/proc/net/tcp6", "TCP6", true),
        ("/proc/net/udp", "UDP", false),
        ("/proc/net/udp6", "UDP6", true),
    ] {
        if let Ok(content) = fs::read_to_string(path) {
            out.extend(parse_proc_net_table(&content, proto, is_v6));
        }
    }
    out
}

pub fn parse_proc_net_table(content: &str, proto: &str, is_v6: bool) -> Vec<RawSocket> {
    let mut list = Vec::new();
    for line in content.lines().skip(1) {
        let cols: Vec<&str> = line.split_whitespace().collect();
        if cols.len() < 10 {
            continue;
        }
        let local_addr = format_proc_addr(cols[1], is_v6);
        let remote_addr = format_proc_addr(cols[2], is_v6);
        let state_code = cols[3];
        let state = tcp_state_name(state_code, proto.starts_with("UDP"));
        let inode = cols[9].parse::<u64>().unwrap_or(0);
        if inode == 0 {
            continue;
        }
        let is_established = state_code == "01" || (proto.starts_with("UDP") && !remote_addr.ends_with(":0"));
        list.push(RawSocket {
            protocol: proto.to_string(),
            local_addr,
            remote_addr,
            state: state.to_string(),
            inode,
            is_established,
        });
    }
    list
}

fn tcp_state_name(code: &str, is_udp: bool) -> &'static str {
    if is_udp {
        return match code {
            "01" => "ESTABLISHED",
            "07" => "CLOSE",
            _ => "ACTIVE",
        };
    }
    match code {
        "01" => "ESTABLISHED",
        "02" => "SYN_SENT",
        "03" => "SYN_RECV",
        "04" => "FIN_WAIT1",
        "05" => "FIN_WAIT2",
        "06" => "TIME_WAIT",
        "07" => "CLOSE",
        "08" => "CLOSE_WAIT",
        "09" => "LAST_ACK",
        "0A" => "LISTEN",
        "0B" => "CLOSING",
        _ => "UNKNOWN",
    }
}

fn format_proc_addr(hex_addr_port: &str, is_v6: bool) -> String {
    let Some((ip_hex, port_hex)) = hex_addr_port.split_once(':') else {
        return hex_addr_port.to_string();
    };
    let port = u16::from_str_radix(port_hex, 16).unwrap_or(0);
    if !is_v6 {
        if let Ok(raw) = u32::from_str_radix(ip_hex, 16) {
            let ip = Ipv4Addr::from(u32::from_be(raw));
            return format!("{ip}:{port}");
        }
    } else if ip_hex.len() == 32 {
        let mut bytes = [0u8; 16];
        for (i, chunk) in ip_hex.as_bytes().chunks(8).enumerate() {
            if let Ok(s) = std::str::from_utf8(chunk) {
                if let Ok(word) = u32::from_str_radix(s, 16) {
                    let b = word.to_ne_bytes();
                    bytes[i * 4..i * 4 + 4].copy_from_slice(&b);
                }
            }
        }
        let ip = Ipv6Addr::from(bytes);
        return format!("[{ip}]:{port}");
    }
    hex_addr_port.to_string()
}

fn map_socket_inodes_to_pids() -> HashMap<u64, u32> {
    let mut map = HashMap::new();
    let Ok(proc_entries) = fs::read_dir("/proc") else {
        return map;
    };
    for entry in proc_entries.flatten() {
        let fname = entry.file_name();
        let Some(pid_str) = fname.to_str() else {
            continue;
        };
        let Ok(pid) = pid_str.parse::<u32>() else {
            continue;
        };
        let fd_dir = entry.path().join("fd");
        let Ok(fds) = fs::read_dir(fd_dir) else {
            continue;
        };
        let mut seen = HashSet::new();
        for fd in fds.flatten() {
            if let Ok(target) = fs::read_link(fd.path()) {
                let s = target.to_string_lossy();
                if let Some(rest) = s.strip_prefix("socket:[").and_then(|x| x.strip_suffix(']')) {
                    if let Ok(inode) = rest.parse::<u64>() {
                        if seen.insert(inode) {
                            map.insert(inode, pid);
                        }
                    }
                }
            }
        }
    }
    map
}

fn read_pid_identity(pid: u32) -> (String, String) {
    let comm = fs::read_to_string(format!("/proc/{pid}/comm"))
        .map(|s| s.trim().to_string())
        .unwrap_or_else(|_| format!("pid-{pid}"));
    let exe = fs::read_link(format!("/proc/{pid}/exe"))
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();
    let display = if !exe.is_empty() {
        Path::new(&exe)
            .file_name()
            .and_then(|n| n.to_str())
            .map(|s| s.to_string())
            .unwrap_or(comm)
    } else {
        comm
    };
    (display, exe)
}

fn detect_foreground_pid() -> Option<u32> {
    // Only query X11 if DISPLAY is set; never fail or block
    if std::env::var_os("DISPLAY").is_none() {
        return None;
    }
    let out = std::process::Command::new("xprop")
        .args(["-root", "_NET_ACTIVE_WINDOW"])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    let win_id = text.split_whitespace().last()?;
    if win_id == "0x0" {
        return None;
    }
    let pid_out = std::process::Command::new("xprop")
        .args(["-id", win_id, "_NET_WM_PID"])
        .output()
        .ok()?;
    let pid_text = String::from_utf8_lossy(&pid_out.stdout);
    pid_text.split_whitespace().last()?.parse::<u32>().ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_proc_net_dev_correctly() {
        let sample = "\
Inter-|   Receive                                                |  Transmit
 face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed
    lo:   12345      10    0    0    0     0          0         0    12345      10    0    0    0     0       0          0
 wlan0: 9876543    1200    0    0    0     0          0         0  1234567     800    0    0    0     0       0          0
";
        let parsed = parse_proc_net_dev(sample);
        assert_eq!(parsed.get("wlan0"), Some(&(9_876_543, 1_234_567)));
        assert_eq!(parsed.get("lo"), Some(&(12_345, 12_345)));
    }

    #[test]
    fn parses_proc_net_tcp_correctly() {
        let sample = "\
  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode
   0: 0100007F:1F90 00000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 55123 1 00000000 100 0 0 10 0
   1: 0A00000A:C350 01010101:01BB 01 00000000:00000000 00:00000000 00000000  1000        0 99881 1 00000000 100 0 0 10 0
";
        let rows = parse_proc_net_table(sample, "TCP", false);
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0].state, "LISTEN");
        assert_eq!(rows[1].state, "ESTABLISHED");
        assert_eq!(rows[1].inode, 99881);
        assert_eq!(rows[1].remote_addr, "1.1.1.1:443");
    }
}
