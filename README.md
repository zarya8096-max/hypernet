# HyperNet

**Cross-platform Per-App Internet Usage Monitor & Network Firewall for Windows & Linux**, inspired by the clean, intuitive **Xiaomi HyperOS / MIUI Data Usage & Network Connection Management** experience.

[نسخه فارسی پایین‌تر است](#راهنمای-فارسی)

---

## Key Features

- **Xiaomi HyperOS-Inspired App Details (`جزئیات`)**:
  - App identity header with icon, name, executable path, live PID status, and version.
  - Time & interface filter pill (`Today / Yesterday / 7 Days / This Month / Last Month` × `All / Wi-Fi / Ethernet / Cellular`).
  - Interactive **24-hour (`0:00` – `24:00`)** dashed-grid usage chart with hover breakdowns (Total, Download, Upload, Foreground, Background) plus a **Live Throughput Sparkline** mode.
  - **Network Connection Management (`مدیریت اتصال شبکه`)** with smooth HyperOS switches:
    - **Cellular / Hotspot** toggle
    - **Ethernet (Wired LAN)** toggle
    - **Wi-Fi** toggle
    - **Background Data** toggle with Foreground vs. Background byte split bar
- **Cross-Platform Native Collectors & Firewalls**:
  - **Windows**: Uses Windows IP Helper (`iphlpapi`: `GetExtendedTcpTable`, `GetExtendedUdpTable`, `GetIfTable2`), `GetForegroundWindow`, and `Windows Defender Firewall` (`netsh advfirewall firewall` scoped by `interfacetypes=wireless|lan|remoteaccess`).
  - **Linux**: Uses `/proc/net/{tcp,tcp6,udp,udp6}`, `/proc/<pid>/fd` socket-inode mapping, `/sys/class/net` interface classification, X11 active window detection, and `nftables` (`nft`) enforcement.
- **SQLite Persistence**: Stores hourly traffic history, per-app rules, quotas, and preferences locally via bundled SQLite (`rusqlite`).
- **Bilingual RTL/LTR + Light/Dark Themes**: Native **Persian (`فارسی` RTL with Persian numerals)** and **English (`LTR`)**, plus HyperOS Light & Midnight Dark themes.
- **Two Deployment Modes**:
  1. **Tauri v2 Desktop App** (`src-tauri`) with system tray icon.
  2. **Standalone Web/System Daemon** (`hypernet-daemon`) embedding the entire UI at `http://127.0.0.1:7420`.

---

## Architecture

```
hypernet/
├── crates/
│   ├── hypernet-core/     # SQLite storage, Linux & Windows collectors, nftables & netsh firewalls
│   └── hypernet-daemon/   # Axum HTTP + WebSocket API + embedded React UI server
├── src-tauri/             # Tauri v2 native desktop shell & system tray
├── ui/                    # React 18 + TypeScript + Tailwind CSS v4 + Vite
├── deploy/linux/          # systemd service unit
└── .github/workflows/     # CI tests & cross-platform Windows/Linux release builds
```

---

## Quick Start

### 1. Build UI & Run Tests

```bash
cd ui
npm install
npm test
npm run build
```

### 2. Run Rust Core Tests & Standalone Daemon

```bash
cargo test --workspace
cargo run --release -p hypernet-daemon -- --demo
# Open http://127.0.0.1:7420 in your browser
```

> Omit `--demo` to run exclusively with live OS traffic collection.
> For per-app firewall enforcement:
> - **Windows**: Run as Administrator.
> - **Linux**: Run with `sudo` or `CAP_NET_ADMIN` (see `deploy/linux/hypernet-daemon.service`).

### 3. Build Native Desktop Installer (Windows & Linux)

```bash
# Linux prerequisites (Ubuntu/Debian):
sudo apt-get install -y libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf

cargo install tauri-cli --version "^2"
cd src-tauri
cargo tauri build
```

---

## راهنمای فارسی

**HyperNet** یک برنامه سبک و کراس‌پلتفرم برای **ویندوز و لینوکس** است که با الهام از بخش مدیریت مصرف اینترنت و کنترل شبکه در تنظیمات شیائومی (HyperOS / MIUI) طراحی شده است.

### امکانات کلیدی
- نمایش مصرف ساعتی (`۰:۰۰` تا `۲۴:۰۰`) به تفکیک **پیش‌زمینه** و **پس‌زمینه** و نمودار سرعت لحظه‌ای
- فیلتر بازه زمانی (`امروز`، `دیروز`، `۷ روز گذشته`، `این ماه`، `ماه گذشته`) و نوع شبکه (`Wi-Fi`، `Ethernet`، `اینترنت همراه`)
- کلیدهای کنترل دسترسی اینترنت برای هر برنامه (**Wi-Fi**، **کابل شبکه**، **اینترنت همراه**، **داده‌های پس‌زمینه**) متصل به فایروال ویندوز و `nftables` لینوکس
- پشتیبانی کامل از زبان **فارسی (راست‌به‌چپ + ارقام فارسی)** و **انگلیسی** در دو پوسته **روشن** و **تیره**
