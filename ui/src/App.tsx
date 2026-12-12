import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Languages,
  Lock,
  Moon,
  Search,
  Settings,
  Shield,
  Sparkles,
  Sun,
} from 'lucide-react';
import { api } from './api';
import { AppDetailsView } from './components/AppDetailsView';
import { AppIcon } from './components/AppIcon';
import { OverviewView } from './components/OverviewView';
import { RulesQuotasView } from './components/RulesQuotasView';
import { SettingsView } from './components/SettingsView';
import { formatBytes, formatSpeed, Lang, toLocalizedDigits, translations } from './i18n';
import type {
  AppDetail,
  AppRule,
  AppSettings,
  AppUsageSummary,
  DashboardOverview,
  InterfaceKind,
  QuotaConfig,
  SystemCapabilities,
  TimeRange,
} from './types';

type Tab = 'apps' | 'overview' | 'rules' | 'settings';
type SortMode = 'usage' | 'speed' | 'name';

export function App() {
  const [tab, setTab] = useState<Tab>('apps');
  const [range, setRange] = useState<TimeRange>('today');
  const [iface, setIface] = useState<InterfaceKind>('all');
  const [sortBy, setSortBy] = useState<SortMode>('usage');
  const [search, setSearch] = useState('');

  const [apps, setApps] = useState<AppUsageSummary[]>([]);
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [appDetail, setAppDetail] = useState<AppDetail | null>(null);
  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [settings, setSettings] = useState<AppSettings>({
    language: 'fa',
    theme: 'light',
    persianDigits: true,
    pollIntervalMs: 1500,
    demoMode: false,
    minimizeToTray: true,
    startOnBoot: false,
  });
  const [quota, setQuota] = useState<QuotaConfig>({
    monthlyLimitBytes: 50 * 1024 * 1024 * 1024,
    dailyLimitBytes: 5 * 1024 * 1024 * 1024,
    alertThresholdPct: 80,
    blockBackgroundOnCellular: false,
  });
  const [capabilities, setCapabilities] = useState<SystemCapabilities>({
    osName: 'linux',
    firewallBackend: 'Linux nftables',
    collectorBackend: 'procfs',
    hasFirewallPrivilege: false,
    hasPacketPrivilege: false,
    activeInterfaces: [],
    statusMessage: '',
  });
  const [liveHistory, setLiveHistory] = useState<
    Record<string, { ts: number; rxBps: number; txBps: number }[]>
  >({});
  const [toast, setToast] = useState<string | null>(null);
  const [mobileShowDetail, setMobileShowDetail] = useState(false);

  const lang: Lang = settings.language === 'en' ? 'en' : 'fa';
  const t = translations[lang];
  const isRtl = lang === 'fa';
  const useFaDigits = lang === 'fa' && settings.persianDigits;

  // Apply RTL/LTR & dark theme on document root
  useEffect(() => {
    const html = document.documentElement;
    html.lang = lang;
    html.dir = isRtl ? 'rtl' : 'ltr';
    if (settings.theme === 'dark') {
      html.classList.add('dark');
    } else {
      html.classList.remove('dark');
    }
  }, [lang, isRtl, settings.theme]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  }, []);

  const refreshData = useCallback(async () => {
    try {
      const [appsRes, overviewRes, capsRes] = await Promise.all([
        api.getApps(range, iface),
        api.getOverview(range, iface),
        api.getCapabilities(),
      ]);
      setApps(appsRes);
      setOverview(overviewRes);
      setCapabilities(capsRes);

      const targetId =
        selectedAppId && appsRes.some((a) => a.appId === selectedAppId)
          ? selectedAppId
          : appsRes[0]?.appId ?? null;

      if (targetId && targetId !== selectedAppId) {
        setSelectedAppId(targetId);
      }
      if (targetId) {
        const detailRes = await api.getAppDetail(targetId, range, iface);
        setAppDetail(detailRes);
      } else {
        setAppDetail(null);
      }
    } catch {
      // Handled smoothly on next tick
    }
  }, [range, iface, selectedAppId]);

  useEffect(() => {
    void (async () => {
      try {
        const [s, q] = await Promise.all([api.getSettings(), api.getQuota()]);
        setSettings(s);
        setQuota(q);
      } catch {
        // use defaults
      }
      await refreshData();
    })();
  }, [refreshData]);

  // Live subscription + periodic refresh
  useEffect(() => {
    const unsub = api.subscribeLive((snap) => {
      setCapabilities(snap.capabilities);
      setLiveHistory((prev) => {
        const next = { ...prev };
        for (const a of snap.apps) {
          const hist = next[a.appId] ?? [];
          next[a.appId] = [...hist.slice(-29), { ts: snap.timestamp, rxBps: a.rxBps, txBps: a.txBps }];
        }
        return next;
      });
    });

    const timer = setInterval(() => {
      void refreshData();
    }, Math.max(1500, settings.pollIntervalMs));

    return () => {
      unsub();
      clearInterval(timer);
    };
  }, [refreshData, settings.pollIntervalMs]);

  const filteredApps = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? apps.filter(
          (a) =>
            a.name.toLowerCase().includes(q) ||
            a.exePath.toLowerCase().includes(q) ||
            a.category.toLowerCase().includes(q)
        )
      : [...apps];

    list.sort((a, b) => {
      if (sortBy === 'speed') return b.rxBps + b.txBps - (a.rxBps + a.txBps);
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      return b.totalBytes - a.totalBytes;
    });
    return list;
  }, [apps, search, sortBy]);

  const maxAppBytes = useMemo(
    () => Math.max(...apps.map((a) => a.totalBytes), 1),
    [apps]
  );

  const handleSelectApp = async (appId: string) => {
    setSelectedAppId(appId);
    setTab('apps');
    setMobileShowDetail(true);
    try {
      const detail = await api.getAppDetail(appId, range, iface);
      setAppDetail(detail);
    } catch {
      // ignore
    }
  };

  const handleUpdateRule = async (nextRule: Omit<AppRule, 'updatedAt'>) => {
    const res = await api.updateRule(nextRule);
    showToast(res.message);
    await refreshData();
  };

  const handleSaveSettings = async (next: AppSettings) => {
    const saved = await api.saveSettings(next);
    setSettings(saved);
    showToast(t.savedSuccess);
    await refreshData();
  };

  const handleSaveQuota = async (next: QuotaConfig) => {
    const saved = await api.saveQuota(next);
    setQuota(saved);
    await refreshData();
  };

  const handleSeedDemo = async () => {
    await api.seedDemo();
    setSettings((s) => ({ ...s, demoMode: true }));
    await refreshData();
  };

  const handleResetUsage = async () => {
    await api.resetUsage();
    await refreshData();
  };

  const totalLiveRx = overview?.liveRxBps ?? apps.reduce((s, a) => s + a.rxBps, 0);
  const totalLiveTx = overview?.liveTxBps ?? apps.reduce((s, a) => s + a.txBps, 0);

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] lg:h-screen lg:flex-row lg:overflow-hidden">
      {/* Sidebar / Master Pane */}
      <aside
        className={`flex w-full shrink-0 flex-col border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:w-[340px] lg:border-b-0 lg:border-e ${
          mobileShowDetail && tab === 'apps' ? 'hidden lg:flex' : 'flex'
        }`}
      >
        {/* Brand Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0D6EFF] text-white shadow-sm">
              <Activity size={19} />
            </div>
            <div>
              <div className="text-sm font-bold leading-tight">{t.appName}</div>
              <div className="text-[11px] text-[var(--text-muted)]">{t.appSubtitle}</div>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() =>
                void handleSaveSettings({
                  ...settings,
                  language: lang === 'fa' ? 'en' : 'fa',
                })
              }
              title={t.settingsLanguage}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)] transition hover:bg-[var(--bg-elevated)]"
            >
              <Languages size={16} />
            </button>
            <button
              type="button"
              onClick={() =>
                void handleSaveSettings({
                  ...settings,
                  theme: settings.theme === 'dark' ? 'light' : 'dark',
                })
              }
              title={t.settingsTheme}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)] transition hover:bg-[var(--bg-elevated)]"
            >
              {settings.theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </div>
        </div>

        {/* Live System Speed Pill */}
        <div className="mx-3 mt-3 flex items-center justify-between rounded-2xl bg-[var(--bg-elevated)] px-3.5 py-2 text-xs">
          <span className="font-semibold text-[#0D6EFF]">
            ↓ {formatSpeed(totalLiveRx, lang, settings.persianDigits)}
          </span>
          <span className="font-semibold text-indigo-500">
            ↑ {formatSpeed(totalLiveTx, lang, settings.persianDigits)}
          </span>
        </div>

        {/* Primary Navigation Pills */}
        <nav className="grid grid-cols-4 gap-1 px-3 pt-3">
          {(
            [
              { id: 'apps', label: t.navApps, icon: <Activity size={15} /> },
              { id: 'overview', label: t.navOverview, icon: <BarChart3 size={15} /> },
              { id: 'rules', label: t.navRules, icon: <Shield size={15} /> },
              { id: 'settings', label: t.navSettings, icon: <Settings size={15} /> },
            ] as { id: Tab; label: string; icon: React.ReactNode }[]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setMobileShowDetail(false);
              }}
              className={`flex flex-col items-center gap-1 rounded-2xl px-1.5 py-2 text-[11px] font-medium transition ${
                tab === item.id
                  ? 'bg-[#0D6EFF]/10 text-[#0D6EFF]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
              }`}
            >
              {item.icon}
              <span className="truncate">{item.label}</span>
            </button>
          ))}
        </nav>

        {/* Search & Sort */}
        <div className="space-y-2 border-b border-[var(--border-subtle)] p-3">
          <div className="relative">
            <Search
              size={14}
              className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.searchApps}
              className="w-full rounded-xl bg-[var(--bg-elevated)] py-2 ps-8 pe-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:ring-1 focus:ring-[#0D6EFF]"
            />
          </div>

          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[var(--text-muted)]">
              {toLocalizedDigits(filteredApps.length, useFaDigits)} {t.allAppsCount}
            </span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortMode)}
              className="rounded-lg bg-[var(--bg-elevated)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] outline-none"
            >
              <option value="usage">{t.sortByUsage}</option>
              <option value="speed">{t.sortBySpeed}</option>
              <option value="name">{t.sortByName}</option>
            </select>
          </div>
        </div>

        {/* Scrollable App List */}
        <div className="flex-1 space-y-1 overflow-y-auto p-2.5">
          {filteredApps.length === 0 ? (
            <div className="space-y-3 rounded-2xl bg-[var(--bg-elevated)] p-4 text-center text-xs text-[var(--text-secondary)]">
              <p>{t.enableDemoPrompt}</p>
              <button
                type="button"
                onClick={() => void handleSeedDemo()}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#0D6EFF] px-4 py-2 font-semibold text-white"
              >
                <Sparkles size={14} /> {t.enableDemoBtn}
              </button>
            </div>
          ) : (
            filteredApps.map((app) => {
              const selected = tab === 'apps' && selectedAppId === app.appId;
              const isRestricted =
                !app.rule.allowWifi ||
                !app.rule.allowEthernet ||
                !app.rule.allowCellular ||
                !app.rule.allowBackground;
              const barPct = Math.max(4, Math.round((app.totalBytes / maxAppBytes) * 100));

              return (
                <button
                  key={app.appId}
                  type="button"
                  onClick={() => void handleSelectApp(app.appId)}
                  className={`group flex w-full items-center gap-3 rounded-2xl p-2.5 text-start transition ${
                    selected
                      ? 'bg-[#0D6EFF]/10 ring-1 ring-[#0D6EFF]/30'
                      : 'hover:bg-[var(--bg-elevated)]'
                  }`}
                >
                  <AppIcon iconKey={app.iconKey} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                        {app.name}
                      </span>
                      <span className="shrink-0 text-[11px] font-semibold text-[var(--text-primary)]">
                        {formatBytes(app.totalBytes, lang, settings.persianDigits)}
                      </span>
                    </div>

                    <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                      <div
                        className="h-full rounded-full bg-[#0D6EFF]"
                        style={{ width: `${barPct}%` }}
                      />
                    </div>

                    <div className="mt-1 flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                      <span>
                        {app.rxBps + app.txBps > 0
                          ? `↓ ${formatSpeed(app.rxBps, lang, settings.persianDigits)}`
                          : app.category}
                      </span>
                      {isRestricted && (
                        <span className="inline-flex items-center gap-0.5 text-amber-500">
                          <Lock size={10} /> {t.blocked}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <main
        className={`flex-1 overflow-y-auto px-4 py-6 sm:px-8 ${
          !mobileShowDetail && tab === 'apps' ? 'hidden lg:block' : 'block'
        }`}
      >
        {tab === 'apps' && appDetail && (
          <AppDetailsView
            detail={appDetail}
            range={range}
            iface={iface}
            onChangeRange={setRange}
            onChangeIface={setIface}
            onUpdateRule={handleUpdateRule}
            liveHistory={liveHistory[appDetail.summary.appId] ?? []}
            lang={lang}
            persianDigits={settings.persianDigits}
            hasFirewallPrivilege={capabilities.hasFirewallPrivilege}
            onBackMobile={() => setMobileShowDetail(false)}
          />
        )}

        {tab === 'apps' && !appDetail && (
          <div className="flex h-full min-h-[320px] flex-col items-center justify-center gap-4 text-center">
            <Activity size={40} className="text-[#0D6EFF]/60" />
            <p className="text-sm text-[var(--text-secondary)]">{t.noDataSelected}</p>
            <button
              type="button"
              onClick={() => void handleSeedDemo()}
              className="inline-flex items-center gap-2 rounded-full bg-[#0D6EFF] px-5 py-2.5 text-xs font-semibold text-white shadow-sm"
            >
              <Sparkles size={15} /> {t.enableDemoBtn}
            </button>
          </div>
        )}

        {tab === 'overview' && overview && (
          <OverviewView
            overview={overview}
            lang={lang}
            persianDigits={settings.persianDigits}
            onSelectApp={(id) => void handleSelectApp(id)}
          />
        )}

        {tab === 'rules' && (
          <RulesQuotasView
            quota={quota}
            capabilities={capabilities}
            lang={lang}
            persianDigits={settings.persianDigits}
            onSaveQuota={handleSaveQuota}
          />
        )}

        {tab === 'settings' && (
          <SettingsView
            settings={settings}
            onUpdateSettings={handleSaveSettings}
            onSeedDemo={handleSeedDemo}
            onResetUsage={handleResetUsage}
          />
        )}
      </main>

      {/* Floating Toast */}
      {toast && (
        <div className="fixed bottom-5 end-5 z-50 rounded-2xl bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg dark:bg-white dark:text-slate-900">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
