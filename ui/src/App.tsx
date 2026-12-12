import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Languages,
  Lock,
  Palette,
  Search,
  Settings,
  Shield,
  Sparkles,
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
  ThemeId,
  TimeRange,
} from './types';

type Tab = 'apps' | 'overview' | 'rules' | 'settings';
type SortMode = 'usage' | 'speed' | 'name';

const THEME_ORDER: ThemeId[] = ['light', 'dark', 'paper', 'nordic'];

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

  const searchRef = useRef<HTMLInputElement>(null);

  const lang: Lang = settings.language === 'en' ? 'en' : 'fa';
  const t = translations[lang];
  const isRtl = lang === 'fa';
  const useFaDigits = lang === 'fa' && settings.persianDigits;

  useEffect(() => {
    const html = document.documentElement;
    html.lang = lang;
    html.dir = isRtl ? 'rtl' : 'ltr';
    html.setAttribute('data-theme', settings.theme);
    if (settings.theme === 'dark') {
      html.classList.add('dark');
    } else {
      html.classList.remove('dark');
    }
  }, [lang, isRtl, settings.theme]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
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
        // defaults
      }
      await refreshData();
    })();
  }, [refreshData]);

  // Smart WebSocket + visibility-aware fallback polling
  useEffect(() => {
    const unsub = api.subscribeLive((snap) => {
      if (document.hidden) return;
      setCapabilities(snap.capabilities);
      if (range === 'today' && iface === 'all') {
        setApps(snap.apps);
      }
      setLiveHistory((prev) => {
        const next = { ...prev };
        for (const a of snap.apps) {
          const hist = next[a.appId] ?? [];
          next[a.appId] = [...hist.slice(-29), { ts: snap.timestamp, rxBps: a.rxBps, txBps: a.txBps }];
        }
        return next;
      });
    });

    const refreshInterval = Math.max(4000, settings.pollIntervalMs * 2);
    const timer = setInterval(() => {
      if (!document.hidden) {
        void refreshData();
      }
    }, refreshInterval);

    return () => {
      unsub();
      clearInterval(timer);
    };
  }, [refreshData, settings.pollIntervalMs, range, iface]);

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

  const handleSelectApp = useCallback(
    async (appId: string) => {
      setSelectedAppId(appId);
      setTab('apps');
      setMobileShowDetail(true);
      try {
        const detail = await api.getAppDetail(appId, range, iface);
        setAppDetail(detail);
      } catch {
        // ignore
      }
    },
    [range, iface]
  );

  // Keyboard shortcuts: '/' focuses search, Up/Down navigates apps
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = target?.tagName === 'INPUT' || target?.tagName === 'SELECT';
      if (e.key === '/' && !inInput) {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !inInput && filteredApps.length > 0) {
        e.preventDefault();
        const idx = filteredApps.findIndex((a) => a.appId === selectedAppId);
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        const nextIdx = (idx + delta + filteredApps.length) % filteredApps.length;
        void handleSelectApp(filteredApps[nextIdx].appId);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [filteredApps, selectedAppId, handleSelectApp]);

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

  const cycleTheme = () => {
    const idx = THEME_ORDER.indexOf(settings.theme);
    const nextTheme = THEME_ORDER[(idx + 1) % THEME_ORDER.length];
    void handleSaveSettings({ ...settings, theme: nextTheme });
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
      {/* Minimal Sidebar / App Rail */}
      <aside
        className={`flex w-full shrink-0 flex-col border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:w-[310px] lg:border-b-0 lg:border-e ${
          mobileShowDetail && tab === 'apps' ? 'hidden lg:flex' : 'flex'
        }`}
      >
        {/* Clean Brand Header */}
        <div className="flex items-center justify-between px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent)] text-white">
              <Activity size={17} />
            </div>
            <div>
              <div className="text-sm font-bold leading-tight">{t.appName}</div>
              <div className="text-[11px] text-[var(--text-muted)]">
                ↓ {formatSpeed(totalLiveRx, lang, settings.persianDigits)} · ↑{' '}
                {formatSpeed(totalLiveTx, lang, settings.persianDigits)}
              </div>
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
              <Languages size={15} />
            </button>
            <button
              type="button"
              onClick={cycleTheme}
              title={t.settingsTheme}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)] transition hover:bg-[var(--bg-elevated)]"
            >
              <Palette size={15} />
            </button>
          </div>
        </div>

        {/* Minimal Segmented Nav */}
        <nav className="mx-3 grid grid-cols-4 gap-1 rounded-2xl bg-[var(--bg-elevated)] p-1">
          {(
            [
              { id: 'apps', label: t.navApps, icon: <Activity size={14} /> },
              { id: 'overview', label: t.navOverview, icon: <BarChart3 size={14} /> },
              { id: 'rules', label: t.navRules, icon: <Shield size={14} /> },
              { id: 'settings', label: t.navSettings, icon: <Settings size={14} /> },
            ] as { id: Tab; label: string; icon: React.ReactNode }[]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setMobileShowDetail(false);
              }}
              className={`flex flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 text-[10px] font-medium transition ${
                tab === item.id
                  ? 'bg-[var(--bg-surface)] text-[var(--accent)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.icon}
              <span className="truncate">{item.label}</span>
            </button>
          ))}
        </nav>

        {/* Quiet Search & Sort */}
        <div className="space-y-2 border-b border-[var(--border-subtle)] p-3">
          <div className="relative">
            <Search
              size={13}
              className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
            />
            <input
              ref={searchRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.searchApps}
              className="w-full rounded-xl bg-[var(--bg-elevated)] py-1.5 ps-8 pe-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:ring-1 focus:ring-[var(--accent)]"
            />
          </div>

          <div className="flex items-center justify-between px-0.5 text-[11px]">
            <span className="text-[var(--text-muted)]">
              {toLocalizedDigits(filteredApps.length, useFaDigits)} {t.allAppsCount}
            </span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortMode)}
              className="bg-transparent text-[11px] font-medium text-[var(--text-secondary)] outline-none"
            >
              <option value="usage">{t.sortByUsage}</option>
              <option value="speed">{t.sortBySpeed}</option>
              <option value="name">{t.sortByName}</option>
            </select>
          </div>
        </div>

        {/* Clean App List — zero visual clutter */}
        <div className="flex-1 divide-y divide-[var(--border-subtle)]/60 overflow-y-auto px-2 py-1">
          {filteredApps.length === 0 ? (
            <div className="m-2 space-y-3 rounded-2xl bg-[var(--bg-elevated)] p-4 text-center text-xs text-[var(--text-secondary)]">
              <p>{t.enableDemoPrompt}</p>
              <button
                type="button"
                onClick={() => void handleSeedDemo()}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 font-semibold text-white"
              >
                <Sparkles size={13} /> {t.enableDemoBtn}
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

              return (
                <button
                  key={app.appId}
                  type="button"
                  onClick={() => void handleSelectApp(app.appId)}
                  className={`flex w-full items-center gap-3 rounded-2xl px-2.5 py-2.5 text-start transition ${
                    selected ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--bg-elevated)]/60'
                  }`}
                >
                  <AppIcon iconKey={app.iconKey} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`truncate text-[13px] font-medium ${
                          selected ? 'text-[var(--accent)] font-semibold' : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {app.name}
                      </span>
                      <span className="shrink-0 text-xs font-medium text-[var(--text-secondary)]">
                        {formatBytes(app.totalBytes, lang, settings.persianDigits)}
                      </span>
                    </div>

                    <div className="mt-0.5 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                      <span className="flex items-center gap-1.5">
                        {app.isActive && (
                          <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        )}
                        {app.rxBps + app.txBps > 0
                          ? `↓ ${formatSpeed(app.rxBps, lang, settings.persianDigits)}`
                          : app.category}
                      </span>
                      {isRestricted && <Lock size={11} className="text-amber-500" />}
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
        className={`flex-1 overflow-y-auto px-4 py-7 sm:px-10 ${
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
            <Activity size={36} className="text-[var(--accent)] opacity-70" />
            <p className="text-sm text-[var(--text-secondary)]">{t.noDataSelected}</p>
            <button
              type="button"
              onClick={() => void handleSeedDemo()}
              className="inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold text-white"
            >
              <Sparkles size={14} /> {t.enableDemoBtn}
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

      {toast && (
        <div className="fixed bottom-5 end-5 z-50 rounded-full bg-[var(--text-primary)] px-4 py-2 text-xs font-medium text-[var(--bg-surface)] shadow-md">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
