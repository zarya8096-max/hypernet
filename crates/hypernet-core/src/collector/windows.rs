use std::collections::{HashMap, HashSet};
use std::net::Ipv4Addr;
use std::path::Path;
use std::sync::{Mutex, OnceLock};

use chrono::Local;
use windows::core::PWSTR;
use windows::Win32::Foundation::{CloseHandle, HWND};
use windows::Win32::NetworkManagement::IpHelper::{
    FreeMibTable, GetExtendedTcpTable, GetExtendedUdpTable, GetIfTable2, MIB_IF_TABLE2,
    MIB_TCPTABLE_OWNER_PID, MIB_UDPTABLE_OWNER_PID, TCP_TABLE_OWNER_PID_ALL, UDP_TABLE_OWNER_PID,
};
use windows::Win32::Networking::WinSock::AF_INET;
use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};

use crate::collector::{classify_app_meta, make_app_id, AppSample, CollectedSample, NetworkCollector};
use crate::models::{ActiveConnection, InterfaceKind, SystemCapabilities};
use crate::storage::AppRecord;

#[derive(Debug, Default)]
struct WinState {
    prev_iface_bytes: HashMap<String, (u64, u64)>,
    pid_cache: HashMap<u32, (String, String, String, String, String)>,
}

static WIN_ELEVATED_CACHE: OnceLock<bool> = OnceLock::new();

pub struct WindowsCollector {
    state: Mutex<WinState>,
}

impl WindowsCollector {
    pub fn new() -> Self {
        Self {
            state: Mutex::new(WinState::default()),
        }
    }
}

impl Default for WindowsCollector {
    fn default() -> Self {
        Self::new()
    }
}

impl NetworkCollector for WindowsCollector {
    fn capabilities(&self) -> SystemCapabilities {
        let ifaces = read_windows_interfaces();
        let active_interfaces: Vec<String> = ifaces.iter().map(|i| i.name.clone()).collect();
        let elevated = is_windows_elevated();

        SystemCapabilities {
            os_name: "windows".to_string(),
            firewall_backend: "Windows Defender Firewall (netsh advfirewall)".to_string(),
            collector_backend: "Windows IP Helper (iphlpapi + GetExtendedTcpTable)".to_string(),
            has_firewall_privilege: elevated,
            has_packet_privilege: elevated,
            active_interfaces,
            status_message: if elevated {
                "Running with Administrator privileges — per-app firewall active".to_string()
            } else {
                "Monitoring active connections; run as Administrator to enforce firewall toggles"
                    .to_string()
            },
        }
    }

    fn sample(&self) -> CollectedSample {
        let now = Local::now().timestamp();
        let caps = self.capabilities();
        let ifaces = read_windows_interfaces();
        let fg_pid = detect_foreground_pid();

        let mut iface_deltas: HashMap<InterfaceKind, (u64, u64)> = HashMap::new();
        {
            let mut st = self.state.lock().unwrap();
            for iface in &ifaces {
                if let Some((prev_rx, prev_tx)) = st.prev_iface_bytes.get(&iface.name) {
                    let drx = iface.rx_bytes.saturating_sub(*prev_rx);
                    let dtx = iface.tx_bytes.saturating_sub(*prev_tx);
                    let entry = iface_deltas.entry(iface.kind).or_insert((0, 0));
                    entry.0 += drx;
                    entry.1 += dtx;
                }
                st.prev_iface_bytes
                    .insert(iface.name.clone(), (iface.rx_bytes, iface.tx_bytes));
            }
        }

        let default_iface = ifaces
            .first()
            .map(|i| (i.name.clone(), i.kind))
            .unwrap_or_else(|| ("Wi-Fi".to_string(), InterfaceKind::Wifi));

        let tcp_conns = read_tcp_connections(&default_iface.0, default_iface.1);
        let udp_conns = read_udp_connections(&default_iface.0, default_iface.1);

        struct AppAccum {
            app: AppRecord,
            pids: Vec<u32>,
            is_foreground: bool,
            connections: Vec<ActiveConnection>,
            active_weight: u64,
        }

        let mut grouped: HashMap<String, AppAccum> = HashMap::new();
        let all_conns: Vec<ActiveConnection> =
            tcp_conns.into_iter().chain(udp_conns.into_iter()).collect();
        let active_pids: HashSet<u32> = all_conns.iter().map(|c| c.pid).filter(|&p| p > 0).collect();

        let pid_map = {
            let mut st = self.state.lock().unwrap();
            st.pid_cache.retain(|pid, _| active_pids.contains(pid));
            for pid in active_pids {
                st.pid_cache.entry(pid).or_insert_with(|| {
                    let (name, exe_path) = read_process_identity(pid);
                    let app_id = make_app_id(&exe_path, &name);
                    let (category, icon_key) = classify_app_meta(&name, &exe_path);
                    (app_id, name, exe_path, category, icon_key)
                });
            }
            st.pid_cache.clone()
        };

        for conn in all_conns {
            if conn.pid == 0 {
                continue;
            }
            let Some((app_id, name, exe_path, category, icon_key)) = pid_map.get(&conn.pid) else {
                continue;
            };
            let is_fg = fg_pid == Some(conn.pid);

            let entry = grouped.entry(app_id.clone()).or_insert_with(|| AppAccum {
                app: AppRecord {
                    app_id: app_id.clone(),
                    name: name.clone(),
                    exe_path: exe_path.clone(),
                    version: "1.0".to_string(),
                    category: category.clone(),
                    icon_key: icon_key.clone(),
                },
                pids: Vec::new(),
                is_foreground: false,
                connections: Vec::new(),
                active_weight: 0,
            });
            if !entry.pids.contains(&conn.pid) {
                entry.pids.push(conn.pid);
            }
            if is_fg {
                entry.is_foreground = true;
            }
            entry.active_weight += if conn.state == "ESTABLISHED" { 3 } else { 1 };
            entry.connections.push(conn);
        }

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

struct WinInterface {
    name: String,
    kind: InterfaceKind,
    rx_bytes: u64,
    tx_bytes: u64,
}

fn read_windows_interfaces() -> Vec<WinInterface> {
    let mut out = Vec::new();
    unsafe {
        let mut table: *mut MIB_IF_TABLE2 = std::ptr::null_mut();
        if GetIfTable2(&mut table).is_err() || table.is_null() {
            return out;
        }
        let num = (*table).NumEntries as usize;
        let rows = std::slice::from_raw_parts((*table).Table.as_ptr(), num);
        for row in rows {
            // Skip software loopback (IfType == 24) and down interfaces (OperStatus != 1)
            if row.Type == 24 || row.OperStatus.0 != 1 {
                continue;
            }
            let end = row
                .Alias
                .iter()
                .position(|&c| c == 0)
                .unwrap_or(row.Alias.len());
            let name = String::from_utf16_lossy(&row.Alias[..end]);
            let kind = match row.Type {
                71 => InterfaceKind::Wifi,
                6 => InterfaceKind::Ethernet,
                243 | 244 => InterfaceKind::Cellular,
                _ => InterfaceKind::Other,
            };
            out.push(WinInterface {
                name,
                kind,
                rx_bytes: row.InOctets,
                tx_bytes: row.OutOctets,
            });
        }
        FreeMibTable(table as *const _);
    }
    out
}

fn read_tcp_connections(iface_name: &str, iface_kind: InterfaceKind) -> Vec<ActiveConnection> {
    let mut out = Vec::new();
    unsafe {
        let mut size: u32 = 0;
        let _ = GetExtendedTcpTable(
            None,
            &mut size,
            false,
            AF_INET.0 as u32,
            TCP_TABLE_OWNER_PID_ALL,
            0,
        );
        if size == 0 {
            return out;
        }
        let mut buf = vec![0u8; size as usize];
        let res = GetExtendedTcpTable(
            Some(buf.as_mut_ptr() as *mut _),
            &mut size,
            false,
            AF_INET.0 as u32,
            TCP_TABLE_OWNER_PID_ALL,
            0,
        );
        if res != 0 {
            return out;
        }
        let table = &*(buf.as_ptr() as *const MIB_TCPTABLE_OWNER_PID);
        let rows = std::slice::from_raw_parts(table.table.as_ptr(), table.dwNumEntries as usize);
        for row in rows {
            let local_ip = Ipv4Addr::from(u32::from_be(row.dwLocalAddr));
            let local_port = u16::from_be(row.dwLocalPort as u16);
            let remote_ip = Ipv4Addr::from(u32::from_be(row.dwRemoteAddr));
            let remote_port = u16::from_be(row.dwRemotePort as u16);
            let state = match row.dwState {
                2 => "LISTEN",
                5 => "ESTABLISHED",
                8 => "CLOSE_WAIT",
                11 => "TIME_WAIT",
                _ => "ACTIVE",
            };
            out.push(ActiveConnection {
                protocol: "TCP".to_string(),
                local_addr: format!("{local_ip}:{local_port}"),
                remote_addr: format!("{remote_ip}:{remote_port}"),
                state: state.to_string(),
                interface_name: iface_name.to_string(),
                interface_kind: iface_kind,
                pid: row.dwOwningPid,
            });
        }
    }
    out
}

fn read_udp_connections(iface_name: &str, iface_kind: InterfaceKind) -> Vec<ActiveConnection> {
    let mut out = Vec::new();
    unsafe {
        let mut size: u32 = 0;
        let _ = GetExtendedUdpTable(
            None,
            &mut size,
            false,
            AF_INET.0 as u32,
            UDP_TABLE_OWNER_PID,
            0,
        );
        if size == 0 {
            return out;
        }
        let mut buf = vec![0u8; size as usize];
        let res = GetExtendedUdpTable(
            Some(buf.as_mut_ptr() as *mut _),
            &mut size,
            false,
            AF_INET.0 as u32,
            UDP_TABLE_OWNER_PID,
            0,
        );
        if res != 0 {
            return out;
        }
        let table = &*(buf.as_ptr() as *const MIB_UDPTABLE_OWNER_PID);
        let rows = std::slice::from_raw_parts(table.table.as_ptr(), table.dwNumEntries as usize);
        for row in rows {
            let local_ip = Ipv4Addr::from(u32::from_be(row.dwLocalAddr));
            let local_port = u16::from_be(row.dwLocalPort as u16);
            out.push(ActiveConnection {
                protocol: "UDP".to_string(),
                local_addr: format!("{local_ip}:{local_port}"),
                remote_addr: "*:*".to_string(),
                state: "ACTIVE".to_string(),
                interface_name: iface_name.to_string(),
                interface_kind: iface_kind,
                pid: row.dwOwningPid,
            });
        }
    }
    out
}

fn read_process_identity(pid: u32) -> (String, String) {
    unsafe {
        let Ok(handle) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else {
            return (format!("pid-{pid}"), String::new());
        };
        let mut buf = vec![0u16; 1024];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(
            handle,
            PROCESS_NAME_WIN32,
            PWSTR(buf.as_mut_ptr()),
            &mut len,
        )
        .is_ok();
        let _ = CloseHandle(handle);
        if ok && len > 0 {
            let path = String::from_utf16_lossy(&buf[..len as usize]);
            let name = Path::new(&path)
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("app")
                .to_string();
            return (name, path);
        }
    }
    (format!("pid-{pid}"), String::new())
}

fn detect_foreground_pid() -> Option<u32> {
    unsafe {
        let hwnd: HWND = GetForegroundWindow();
        if hwnd.0.is_null() {
            return None;
        }
        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid > 0 {
            Some(pid)
        } else {
            None
        }
    }
}

fn is_windows_elevated() -> bool {
    *WIN_ELEVATED_CACHE.get_or_init(|| {
        std::process::Command::new("net")
            .arg("session")
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false)
    })
}
