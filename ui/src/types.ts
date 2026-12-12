export type InterfaceKind = 'all' | 'wifi' | 'ethernet' | 'cellular' | 'other';

export type TimeRange = 'today' | 'yesterday' | 'last7Days' | 'thisMonth' | 'lastMonth';

export interface AppRule {
  appId: string;
  allowWifi: boolean;
  allowEthernet: boolean;
  allowCellular: boolean;
  allowBackground: boolean;
  updatedAt: number;
}

export interface HourlyPoint {
  hour: number;
  label: string;
  rxBytes: number;
  txBytes: number;
  foregroundBytes: number;
  backgroundBytes: number;
  totalBytes: number;
}

export interface AppUsageSummary {
  appId: string;
  name: string;
  exePath: string;
  version: string;
  category: string;
  iconKey: string;
  pids: number[];
  isActive: boolean;
  isForeground: boolean;
  rxBytes: number;
  txBytes: number;
  totalBytes: number;
  foregroundBytes: number;
  backgroundBytes: number;
  rxBps: number;
  txBps: number;
  rule: AppRule;
}

export interface ActiveConnection {
  protocol: string;
  localAddr: string;
  remoteAddr: string;
  state: string;
  interfaceName: string;
  interfaceKind: InterfaceKind;
  pid: number;
}

export interface AppDetail {
  summary: AppUsageSummary;
  hourly: HourlyPoint[];
  connections: ActiveConnection[];
  wifiBytes: number;
  ethernetBytes: number;
  cellularBytes: number;
}

export interface InterfaceTotal {
  interfaceKind: InterfaceKind;
  rxBytes: number;
  txBytes: number;
  totalBytes: number;
}

export interface QuotaConfig {
  monthlyLimitBytes: number;
  dailyLimitBytes: number;
  alertThresholdPct: number;
  blockBackgroundOnCellular: boolean;
}

export interface DashboardOverview {
  totalRxBytes: number;
  totalTxBytes: number;
  totalBytes: number;
  liveRxBps: number;
  liveTxBps: number;
  activeAppCount: number;
  blockedAppCount: number;
  byInterface: InterfaceTotal[];
  hourly: HourlyPoint[];
  topApps: AppUsageSummary[];
  quota: QuotaConfig;
}

export type ThemeId = 'light' | 'dark' | 'paper' | 'nordic';

export interface AppSettings {
  language: 'fa' | 'en';
  theme: ThemeId;
  persianDigits: boolean;
  pollIntervalMs: number;
  demoMode: boolean;
  minimizeToTray: boolean;
  startOnBoot: boolean;
}

export interface SystemCapabilities {
  osName: string;
  firewallBackend: string;
  collectorBackend: string;
  hasFirewallPrivilege: boolean;
  hasPacketPrivilege: boolean;
  activeInterfaces: string[];
  statusMessage: string;
}

export interface LiveSnapshot {
  timestamp: number;
  liveRxBps: number;
  liveTxBps: number;
  apps: AppUsageSummary[];
  capabilities: SystemCapabilities;
}

export interface RuleUpdateResult {
  rule: AppRule;
  enforced: boolean;
  message: string;
}
