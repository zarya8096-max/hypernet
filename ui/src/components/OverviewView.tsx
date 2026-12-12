import React from 'react';
import { ArrowDown, ArrowUp, Cable, Gauge, ShieldBan, Smartphone, Wifi } from 'lucide-react';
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
    wifi: { icon: <Wifi size={14} />, color: 'bg-[var(--accent)]' },
    ethernet: { icon: <Cable size={14} />, color: 'bg-emerald-500' },
    cellular: { icon: <Smartphone size={14} />, color: 'bg-amber-500' },
    all: { icon: <Gauge size={14} />, color: 'bg-slate-500' },
    other: { icon: <Gauge size={14} />, color: 'bg-slate-400' },
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-12">
      <h1 className="text-[26px] font-bold tracking-tight text-[var(--text-primary)]">
        {t.navOverview}
      </h1>

      {/* Minimal Metric Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-3xl bg-[var(--bg-surface)] p-4 ring-1 ring-[var(--border-subtle)]">
          <div className="text-xs text-[var(--text-muted)]">{t.overviewTodayTotal}</div>
          <div className="mt-1.5 text-xl font-bold text-[var(--text-primary)]">
            {formatBytes(overview.totalBytes, lang, persianDigits)}
          </div>
          <div className="mt-1.5 flex items-center gap-2.5 text-[11px] text-[var(--text-secondary)]">
            <span className="flex items-center gap-0.5 text-[var(--accent)]">
              <ArrowDown size={11} /> {formatBytes(overview.totalRxBytes, lang, persianDigits)}
            </span>
            <span className="flex items-center gap-0.5 text-[var(--accent-secondary)]">
              <ArrowUp size={11} /> {formatBytes(overview.totalTxBytes, lang, persianDigits)}
            </span>
          </div>
        </div>

        <div className="rounded-3xl bg-[var(--bg-surface)] p-4 ring-1 ring-[var(--border-subtle)]">
          <div className="text-xs text-[var(--text-muted)]">{t.overviewLiveSpeed}</div>
          <div className="mt-1.5 text-lg font-bold text-[var(--accent)]">
            ↓ {formatSpeed(overview.liveRxBps, lang, persianDigits)}
          </div>
          <div className="mt-1 text-xs font-medium text-[var(--accent-secondary)]">
            ↑ {formatSpeed(overview.liveTxBps, lang, persianDigits)}
          </div>
        </div>

        <div className="rounded-3xl bg-[var(--bg-surface)] p-4 ring-1 ring-[var(--border-subtle)]">
          <div className="text-xs text-[var(--text-muted)]">{t.overviewActiveApps}</div>
          <div className="mt-1.5 text-2xl font-bold text-emerald-500">
            {toLocalizedDigits(overview.activeAppCount, useFaDigits)}
          </div>
          <div className="mt-1 text-[11px] text-[var(--text-muted)]">{t.activeNow}</div>
        </div>

        <div className="rounded-3xl bg-[var(--bg-surface)] p-4 ring-1 ring-[var(--border-subtle)]">
          <div className="text-xs text-[var(--text-muted)]">{t.overviewRestrictedApps}</div>
          <div className="mt-1.5 flex items-center gap-1.5 text-2xl font-bold text-amber-500">
            <ShieldBan size={18} />
            {toLocalizedDigits(overview.blockedAppCount, useFaDigits)}
          </div>
          <div className="mt-1 text-[11px] text-[var(--text-muted)]">{t.blocked}</div>
        </div>
      </div>

      {/* Quota Progress */}
      <div className="rounded-3xl bg-[var(--bg-surface)] px-6 py-4 ring-1 ring-[var(--border-subtle)]">
        <div className="mb-2 flex items-center justify-between text-xs">
          <span className="font-medium text-[var(--text-secondary)]">{t.quotaTitle}</span>
          <span className={`font-semibold ${nearQuota ? 'text-amber-500' : 'text-[var(--accent)]'}`}>
            {formatBytes(overview.totalBytes, lang, persianDigits)} /{' '}
            {formatBytes(overview.quota.monthlyLimitBytes, lang, persianDigits)} (
            {toLocalizedDigits(`${monthlyPct}%`, useFaDigits)})
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              nearQuota ? 'bg-amber-500' : 'bg-[var(--accent)]'
            }`}
            style={{ width: `${monthlyPct}%` }}
          />
        </div>
      </div>

      {/* System 24h Chart */}
      <div className="rounded-3xl bg-[var(--bg-surface)] px-6 py-5 ring-1 ring-[var(--border-subtle)]">
        <h3 className="mb-3 text-xs font-semibold text-[var(--text-muted)]">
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
        <div className="rounded-3xl bg-[var(--bg-surface)] px-6 py-5 ring-1 ring-[var(--border-subtle)]">
          <h3 className="mb-4 text-xs font-semibold text-[var(--text-muted)]">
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
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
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

        <div className="rounded-3xl bg-[var(--bg-surface)] px-6 py-5 ring-1 ring-[var(--border-subtle)]">
          <h3 className="mb-3 text-xs font-semibold text-[var(--text-muted)]">
            {t.overviewTopApps}
          </h3>
          <div className="divide-y divide-[var(--border-subtle)]">
            {overview.topApps.map((app) => (
              <button
                key={app.appId}
                type="button"
                onClick={() => onSelectApp(app.appId)}
                className="flex w-full items-center justify-between py-2.5 text-start transition hover:opacity-80"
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
                    <div className="text-[10px] text-[var(--accent)]">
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
