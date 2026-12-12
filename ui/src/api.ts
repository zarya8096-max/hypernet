import type {
  AppDetail,
  AppSettings,
  AppUsageSummary,
  DashboardOverview,
  HourlyPoint,
  InterfaceKind,
  LiveSnapshot,
  QuotaConfig,
  RuleUpdateResult,
  SystemCapabilities,
  TimeRange,
} from './types';

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

function isTauri(): boolean {
  return typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__);
}

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  // Dynamically resolved at runtime inside Tauri v2 webview
  const internals = window.__TAURI_INTERNALS__ as {
    invoke: <R>(c: string, a?: Record<string, unknown>) => Promise<R>;
  };
  return internals.invoke<T>(cmd, args);
}

// Local browser fallback state if neither Tauri nor Daemon API is reachable
const mockState = createBrowserMockState();

function createBrowserMockState() {
  const now = Math.floor(Date.now() / 1000);
  const currentHour = new Date().getHours();
  const makeHourly = (peak: number, fgRatio = 1): HourlyPoint[] =>
    Array.from({ length: 24 }, (_, hour) => {
      const active = hour <= currentHour && hour >= Math.max(0, currentHour - 5);
      const factor = active ? ((hour % 3) + 1) * 0.35 : 0;
      const total = Math.round(peak * factor);
      const rx = Math.round(total * 0.86);
      const tx = total - rx;
      const fg = Math.round(total * fgRatio);
      return {
        hour,
        label: `${hour}:00`,
        rxBytes: rx,
        txBytes: tx,
        foregroundBytes: fg,
        backgroundBytes: total - fg,
        totalBytes: total,
      };
    });

  const apps: AppUsageSummary[] = [
    {
      appId: 'antigravity',
      name: 'آنتی‌گرویتی (Antigravity)',
      exePath: '/opt/antigravity/antigravity',
      version: '1.2.4',
      category: 'Developer Tools',
      iconKey: 'antigravity',
      pids: [4821],
      isActive: true,
      isForeground: true,
      rxBytes: 601_200_000,
      txBytes: 90_750_000,
      totalBytes: 691_950_000, // ~659.9 MiB matching screenshot!
      foregroundBytes: 691_950_000,
      backgroundBytes: 0,
      rxBps: 284_000,
      txBps: 42_000,
      rule: {
        appId: 'antigravity',
        allowWifi: true,
        allowEthernet: true,
        allowCellular: true,
        allowBackground: true,
        updatedAt: now,
      },
    },
    {
      appId: 'google-chrome',
      name: 'Google Chrome',
      exePath: '/usr/bin/google-chrome',
      version: '131.0.6778',
      category: 'Browser',
      iconKey: 'chrome',
      pids: [5120, 5148],
      isActive: true,
      isForeground: false,
      rxBytes: 980_000_000,
      txBytes: 120_000_000,
      totalBytes: 1_100_000_000,
      foregroundBytes: 890_000_000,
      backgroundBytes: 210_000_000,
      rxBps: 420_000,
      txBps: 38_000,
      rule: {
        appId: 'google-chrome',
        allowWifi: true,
        allowEthernet: true,
        allowCellular: false,
        allowBackground: true,
        updatedAt: now,
      },
    },
    {
      appId: 'vscode',
      name: 'Visual Studio Code',
      exePath: '/usr/share/code/code',
      version: '1.96.2',
      category: 'IDE',
      iconKey: 'vscode',
      pids: [3910],
      isActive: true,
      isForeground: false,
      rxBytes: 215_000_000,
      txBytes: 42_000_000,
      totalBytes: 257_000_000,
      foregroundBytes: 220_000_000,
      backgroundBytes: 37_000_000,
      rxBps: 18_500,
      txBps: 4_200,
      rule: {
        appId: 'vscode',
        allowWifi: true,
        allowEthernet: true,
        allowCellular: true,
        allowBackground: true,
        updatedAt: now,
      },
    },
    {
      appId: 'telegram-desktop',
      name: 'Telegram Desktop',
      exePath: '/usr/bin/telegram-desktop',
      version: '5.9.0',
      category: 'Messaging',
      iconKey: 'telegram',
      pids: [6302],
      isActive: true,
      isForeground: false,
      rxBytes: 274_000_000,
      txBytes: 51_000_000,
      totalBytes: 325_000_000,
      foregroundBytes: 180_000_000,
      backgroundBytes: 145_000_000,
      rxBps: 52_000,
      txBps: 9_800,
      rule: {
        appId: 'telegram-desktop',
        allowWifi: true,
        allowEthernet: true,
        allowCellular: true,
        allowBackground: true,
        updatedAt: now,
      },
    },
  ];

  let settings: AppSettings = {
    language: 'fa',
    theme: 'light',
    persianDigits: true,
    pollIntervalMs: 1500,
    demoMode: true,
    minimizeToTray: true,
    startOnBoot: false,
  };

  let quota: QuotaConfig = {
    monthlyLimitBytes: 50 * 1024 * 1024 * 1024,
    dailyLimitBytes: 5 * 1024 * 1024 * 1024,
    alertThresholdPct: 80,
    blockBackgroundOnCellular: false,
  };

  return {
    apps,
    makeHourly,
    getSettings: () => settings,
    setSettings: (s: AppSettings) => {
      settings = s;
      return s;
    },
    getQuota: () => quota,
    setQuota: (q: QuotaConfig) => {
      quota = q;
      return q;
    },
  };
}

async function httpJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const api = {
  async getApps(range: TimeRange, iface: InterfaceKind): Promise<AppUsageSummary[]> {
    if (isTauri()) {
      return tauriInvoke('get_apps', { range, interface: iface });
    }
    try {
      return await httpJson<AppUsageSummary[]>(
        `/api/apps?range=${encodeURIComponent(range)}&interface=${encodeURIComponent(iface)}`
      );
    } catch {
      return mockState.apps;
    }
  },

  async getAppDetail(appId: string, range: TimeRange, iface: InterfaceKind): Promise<AppDetail> {
    if (isTauri()) {
      return tauriInvoke('get_app_detail', { appId, range, interface: iface });
    }
    try {
      return await httpJson<AppDetail>(
        `/api/apps/${encodeURIComponent(appId)}?range=${encodeURIComponent(range)}&interface=${encodeURIComponent(iface)}`
      );
    } catch {
      const summary = mockState.apps.find((a) => a.appId === appId) ?? mockState.apps[0];
      const fgRatio =
        summary.totalBytes > 0 ? summary.foregroundBytes / summary.totalBytes : 1;
      return {
        summary,
        hourly: mockState.makeHourly(summary.totalBytes / 4, fgRatio),
        connections: [
          {
            protocol: 'TCP',
            localAddr: '192.168.1.42:52410',
            remoteAddr: '142.250.185.78:443',
            state: 'ESTABLISHED',
            interfaceName: 'wlan0',
            interfaceKind: 'wifi',
            pid: summary.pids[0] ?? 4821,
          },
        ],
        wifiBytes: summary.totalBytes,
        ethernetBytes: 0,
        cellularBytes: 0,
      };
    }
  },

  async getOverview(range: TimeRange, iface: InterfaceKind): Promise<DashboardOverview> {
    if (isTauri()) {
      return tauriInvoke('get_overview', { range, interface: iface });
    }
    try {
      return await httpJson<DashboardOverview>(
        `/api/overview?range=${encodeURIComponent(range)}&interface=${encodeURIComponent(iface)}`
      );
    } catch {
      const totalRx = mockState.apps.reduce((s, a) => s + a.rxBytes, 0);
      const totalTx = mockState.apps.reduce((s, a) => s + a.txBytes, 0);
      return {
        totalRxBytes: totalRx,
        totalTxBytes: totalTx,
        totalBytes: totalRx + totalTx,
        liveRxBps: mockState.apps.reduce((s, a) => s + a.rxBps, 0),
        liveTxBps: mockState.apps.reduce((s, a) => s + a.txBps, 0),
        activeAppCount: mockState.apps.filter((a) => a.isActive).length,
        blockedAppCount: mockState.apps.filter(
          (a) =>
            !a.rule.allowWifi ||
            !a.rule.allowEthernet ||
            !a.rule.allowCellular ||
            !a.rule.allowBackground
        ).length,
        byInterface: [
          { interfaceKind: 'wifi', rxBytes: totalRx, txBytes: totalTx, totalBytes: totalRx + totalTx },
          { interfaceKind: 'ethernet', rxBytes: 0, txBytes: 0, totalBytes: 0 },
          { interfaceKind: 'cellular', rxBytes: 0, txBytes: 0, totalBytes: 0 },
        ],
        hourly: mockState.makeHourly((totalRx + totalTx) / 5, 0.82),
        topApps: mockState.apps,
        quota: mockState.getQuota(),
      };
    }
  },

  async updateRule(req: {
    appId: string;
    allowWifi: boolean;
    allowEthernet: boolean;
    allowCellular: boolean;
    allowBackground: boolean;
  }): Promise<RuleUpdateResult> {
    if (isTauri()) {
      return tauriInvoke('update_rule', { req });
    }
    try {
      return await httpJson<RuleUpdateResult>('/api/rules', {
        method: 'PUT',
        body: JSON.stringify(req),
      });
    } catch {
      const app = mockState.apps.find((a) => a.appId === req.appId);
      if (app) {
        app.rule = { ...req, updatedAt: Math.floor(Date.now() / 1000) };
      }
      return {
        rule: { ...req, updatedAt: Math.floor(Date.now() / 1000) },
        enforced: false,
        message: 'Preview mode — rule updated locally',
      };
    }
  },

  async getCapabilities(): Promise<SystemCapabilities> {
    if (isTauri()) {
      return tauriInvoke('get_capabilities');
    }
    try {
      return await httpJson<SystemCapabilities>('/api/capabilities');
    } catch {
      return {
        osName: 'preview',
        firewallBackend: 'Browser Preview',
        collectorBackend: 'Standalone Demo Collector',
        hasFirewallPrivilege: false,
        hasPacketPrivilege: false,
        activeInterfaces: ['wlan0'],
        statusMessage: 'Standalone UI preview — run hypernet-daemon or Tauri desktop build for live OS monitoring',
      };
    }
  },

  async getSettings(): Promise<AppSettings> {
    if (isTauri()) {
      return tauriInvoke('get_settings');
    }
    try {
      return await httpJson<AppSettings>('/api/settings');
    } catch {
      return mockState.getSettings();
    }
  },

  async saveSettings(settings: AppSettings): Promise<AppSettings> {
    if (isTauri()) {
      return tauriInvoke('save_settings', { settings });
    }
    try {
      return await httpJson<AppSettings>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
    } catch {
      return mockState.setSettings(settings);
    }
  },

  async getQuota(): Promise<QuotaConfig> {
    if (isTauri()) {
      return tauriInvoke('get_quota');
    }
    try {
      return await httpJson<QuotaConfig>('/api/quota');
    } catch {
      return mockState.getQuota();
    }
  },

  async saveQuota(quota: QuotaConfig): Promise<QuotaConfig> {
    if (isTauri()) {
      return tauriInvoke('save_quota', { quota });
    }
    try {
      return await httpJson<QuotaConfig>('/api/quota', {
        method: 'PUT',
        body: JSON.stringify(quota),
      });
    } catch {
      return mockState.setQuota(quota);
    }
  },

  async seedDemo(): Promise<void> {
    if (isTauri()) {
      return tauriInvoke('seed_demo');
    }
    await httpJson<void>('/api/demo/seed', { method: 'POST' });
  },

  async resetUsage(): Promise<void> {
    if (isTauri()) {
      return tauriInvoke('reset_usage');
    }
    await httpJson<void>('/api/usage/reset', { method: 'POST' });
  },

  subscribeLive(onSnapshot: (snap: LiveSnapshot) => void): () => void {
    if (isTauri() || typeof WebSocket === 'undefined') {
      return () => {};
    }
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/api/ws`);
    ws.onmessage = (ev) => {
      try {
        const snap = JSON.parse(ev.data) as LiveSnapshot;
        onSnapshot(snap);
      } catch {
        // ignore malformed frames
      }
    };
    return () => {
      ws.close();
    };
  },
};
