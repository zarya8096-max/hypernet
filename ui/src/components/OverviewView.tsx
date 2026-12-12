import React from 'react';
import { ArrowDown, ArrowUp, Gauge, ShieldBan, Wifi, Cable, Smartphone } from 'lucide-react';
import { formatBytes, formatSpeed, Lang, toLocalizedDigits, translations } from '../i18n';
import type { DashboardOverview, InterfaceKind } from '../types';
import { AppIcon } from './AppIcon';
import { UsageChart } from './UsageChart';

interface OverviewViewProps {
  overview: DashboardOverview;
  lang: Lang;
  persianDigits: boolean;
  onSelectApp: (appId: string) => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  overview,
  lang,
  persianDigits,
  onSelectApp,
}) => {
  const t = translations[lang];
  const useFaDigits = lang === 'fa' && persianDigits;

  const monthlyPct =
    overview.quota.monthlyLimitBytes > 0
      ? Math.min(100, Math.round((overview.totalBytes / overview.quota.monthlyLimitBytes) * 100))
      : 0;
  const nearQuota = monthlyPct >= overview.quota.alertThresholdPct;

  const ifaceMeta: Record<InterfaceKind, { icon: React.ReactNode; color: string }> = {
    wifi: { icon: <Wifi size={15} />, color: 'bg-[#0D6EFF]' },
    ethernet: { icon: <Cable size={15} />, color: 'bg-emerald-500' },
    cellular: { icon: <Smartphone size={15} />, color: 'bg-amber-500' },
    all: { icon: <Gauge size={15} />, color: 'bg-slate-500' },
    other: { icon: <Gauge size={15} />, color: 'bg-slate-400' },
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-10">
      <h1 className="text-2xl font-bold text-[var(--text-primary)]">{t.navOverview}</h1>

      {/* Stat Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-3xl bg-[var(--bg-surface)] p-4 shadow-xs ring-1 ring-[var(--border-subtle)]">
          <div className="text-xs text-[var(--text-secondary)]">{t.overviewTodayTotal}</div>
          <div className="mt-2 text-2xl font-bold text-[var(--text-primary)]">
            {formatBytes(overview.totalBytes, lang, persianDigits)}
          </div>
          <div className="mt-2 flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
            <span className="flex items-center gap-0.5 text-[#0D6EFF]">
              <ArrowDown size={12} /> {formatBytes(overview.totalRxBytes, lang, persianDigits)}
            </span>
            <span className="flex items-center gap-0.5 text-indigo-500">
              <ArrowUp size={12} /> {formatBytes(overview.totalTxBytes, lang, persianDigits)}
            </span>
          </div>
        </div>

        <div className="rounded-3xl bg-[var(--bg-surface)] p-4 shadow-xs ring-1 ring-[var(--border-subtle)]">
          <div className="text-xs text-[var(--text-secondary)]">{t.overviewLiveSpeed}</div>
          <div className="mt-2 text-xl font-bold text-[#0D6EFF]">
            ↓ {formatSpeed(overview.liveRxBps, lang, persianDigits)}
          </div>
          <div className="mt-1 text-xs font-medium text-indigo-500">
            ↑ {formatSpeed(overview.liveTxBps, lang, persianDigits)}
          </div>
        </div>

        <div className="rounded-3xl bg-[var(--bg-surface)] p-4 shadow-xs ring-1 ring-[var(--border-subtle)]">
          <div className="text-xs text-[var(--text-secondary)]">{t.overviewActiveApps}</div>
          <div className="mt-2 text-2xl font-bold text-emerald-500">
            {toLocalizedDigits(overview.activeAppCount, useFaDigits)}
          </div>
          <div className="mt-1 text-xs text-[var(--text-muted)]">{t.activeNow}</div>
        </div>

        <div className="rounded-3xl bg-[var(--bg-surface)] p-4 shadow-xs ring-1 ring-[var(--border-subtle)]">
          <div className="text-xs text-[var(--text-secondary)]">{t.overviewRestrictedApps}</div>
          <div className="mt-2 flex items-center gap-2 text-2xl font-bold text-amber-500">
            <ShieldBan size={20} />
            {toLocalizedDigits(overview.blockedAppCount, useFaDigits)}
          </div>
          <div className="mt-1 text-xs text-[var(--text-muted)]">{t.blocked}</div>
        </div>
      </div>

      {/* Quota Progress */}
      <div className="rounded-3xl bg-[var(--bg-surface)] p-5 shadow-xs ring-1 ring-[var(--border-subtle)]">
        <div className="mb-2 flex items-center justify-between text-sm">
          <span className="font-semibold text-[var(--text-primary)]">{t.quotaTitle}</span>
          <span className={`font-semibold ${nearQuota ? 'text-amber-500' : 'text-[#0D6EFF]'}`}>
            {formatBytes(overview.totalBytes, lang, persianDigits)} /{' '}
            {formatBytes(overview.quota.monthlyLimitBytes, lang, persianDigits)} (
            {toLocalizedDigits(`${monthlyPct}%`, useFaDigits)})
          </span>
        </div>
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              nearQuota ? 'bg-amber-500' : 'bg-[#0D6EFF]'
            }`}
            style={{ width: `${monthlyPct}%` }}
          />
        </div>
      </div>

      {/* System 24h Chart */}
      <div className="rounded-3xl bg-[var(--bg-surface)] p-5 shadow-xs ring-1 ring-[var(--border-subtle)]">
        <h3 className="mb-3 text-sm font-semibold text-[var(--text-secondary)]">
          {t.hourlyChartMode}
        </h3>
        <UsageChart
          hourly={overview.hourly}
          mode="hourly"
          lang={lang}
          persianDigits={persianDigits}
        />
      </div>

      {/* Interface Share + Top Apps */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-3xl bg-[var(--bg-surface)] p-5 shadow-xs ring-1 ring-[var(--border-subtle)]">
          <h3 className="mb-4 text-sm font-semibold text-[var(--text-secondary)]">
            {t.overviewInterfaceShare}
          </h3>
          <div className="space-y-3.5">
            {overview.byInterface
              .filter((x) => x.interfaceKind !== 'other' || x.totalBytes > 0)
              .map((item) => {
                const pct =
                  overview.totalBytes > 0
                    ? Math.round((item.totalBytes / overview.totalBytes) * 100)
                    : 0;
                const meta = ifaceMeta[item.interfaceKind];
                return (
                  <div key={item.interfaceKind} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2 font-medium text-[var(--text-primary)]">
                        {meta.icon}
                        {t.interfaces[item.interfaceKind]}
                      </span>
                      <span className="text-[var(--text-secondary)]">
                        {formatBytes(item.totalBytes, lang, persianDigits)} (
                        {toLocalizedDigits(`${pct}%`, useFaDigits)})
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                      <div
                        className={`h-full rounded-full ${meta.color}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
          </div>
        </div>

        <div className="rounded-3xl bg-[var(--bg-surface)] p-5 shadow-xs ring-1 ring-[var(--border-subtle)]">
          <h3 className="mb-4 text-sm font-semibold text-[var(--text-secondary)]">
            {t.overviewTopApps}
          </h3>
          <div className="space-y-2">
            {overview.topApps.map((app) => (
              <button
                key={app.appId}
                type="button"
                onClick={() => onSelectApp(app.appId)}
                className="flex w-full items-center justify-between rounded-2xl p-2 text-start transition hover:bg-[var(--bg-elevated)]"
              >
                <div className="flex items-center gap-3">
                  <AppIcon iconKey={app.iconKey} size="sm" />
                  <div>
                    <div className="text-sm font-medium text-[var(--text-primary)]">{app.name}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">{app.category}</div>
                  </div>
                </div>
                <div className="text-end">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    {formatBytes(app.totalBytes, lang, persianDigits)}
                  </div>
                  {app.rxBps + app.txBps > 0 && (
                    <div className="text-[10px] text-[#0D6EFF]">
                      ↓ {formatSpeed(app.rxBps, lang, persianDigits)}
                    </div>
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
