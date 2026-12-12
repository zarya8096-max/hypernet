import React, { useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  ChevronsUpDown,
  Network,
  ShieldAlert,
  Smartphone,
  Wifi,
  Cable,
} from 'lucide-react';
import { formatBytes, formatSpeed, Lang, toLocalizedDigits, translations } from '../i18n';
import type { AppDetail, AppRule, InterfaceKind, TimeRange } from '../types';
import { AppIcon } from './AppIcon';
import { HyperSwitch } from './HyperSwitch';
import { UsageChart } from './UsageChart';

interface AppDetailsViewProps {
  detail: AppDetail;
  range: TimeRange;
  iface: InterfaceKind;
  onChangeRange: (r: TimeRange) => void;
  onChangeIface: (i: InterfaceKind) => void;
  onUpdateRule: (next: Omit<AppRule, 'updatedAt'>) => Promise<void>;
  liveHistory: { ts: number; rxBps: number; txBps: number }[];
  lang: Lang;
  persianDigits: boolean;
  hasFirewallPrivilege: boolean;
  onBackMobile?: () => void;
}

export const AppDetailsView: React.FC<AppDetailsViewProps> = ({
  detail,
  range,
  iface,
  onChangeRange,
  onChangeIface,
  onUpdateRule,
  liveHistory,
  lang,
  persianDigits,
  hasFirewallPrivilege,
  onBackMobile,
}) => {
  const [filterOpen, setFilterOpen] = useState(false);
  const [chartMode, setChartMode] = useState<'hourly' | 'live'>('hourly');
  const [updatingKey, setUpdatingKey] = useState<string | null>(null);

  const t = translations[lang];
  const isRtl = lang === 'fa';
  const useFaDigits = lang === 'fa' && persianDigits;
  const { summary } = detail;

  const toggleRule = async (
    key: 'allowWifi' | 'allowEthernet' | 'allowCellular' | 'allowBackground',
    value: boolean
  ) => {
    setUpdatingKey(key);
    try {
      await onUpdateRule({
        appId: summary.appId,
        allowWifi: key === 'allowWifi' ? value : summary.rule.allowWifi,
        allowEthernet: key === 'allowEthernet' ? value : summary.rule.allowEthernet,
        allowCellular: key === 'allowCellular' ? value : summary.rule.allowCellular,
        allowBackground: key === 'allowBackground' ? value : summary.rule.allowBackground,
      });
    } finally {
      setUpdatingKey(null);
    }
  };

  const fgPct =
    summary.totalBytes > 0
      ? Math.round((summary.foregroundBytes / summary.totalBytes) * 100)
      : 100;

  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-10">
      {/* Top Bar matching Xiaomi "جزئیات" header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          {onBackMobile && (
            <button
              type="button"
              onClick={onBackMobile}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs ring-1 ring-[var(--border-subtle)] transition hover:bg-[var(--bg-elevated)] lg:hidden"
              aria-label="Back"
            >
              {isRtl ? <ArrowRight size={18} /> : <ArrowLeft size={18} />}
            </button>
          )}
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {t.detailsTitle}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          {summary.isActive ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
              {t.activeNow}
              {summary.pids[0] ? ` · PID ${toLocalizedDigits(summary.pids[0], useFaDigits)}` : ''}
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full bg-[var(--bg-elevated)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)]">
              {t.idle}
            </span>
          )}
        </div>
      </div>

      {/* App Identity Card */}
      <div className="rounded-3xl bg-[var(--bg-surface)] p-5 shadow-xs ring-1 ring-[var(--border-subtle)]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <AppIcon iconKey={summary.iconKey} size="lg" />
            <div>
              <h2 className="text-lg font-bold text-[var(--text-primary)]">{summary.name}</h2>
              <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
                {t.versionPrefix} {toLocalizedDigits(summary.version, useFaDigits)}
              </p>
              {summary.exePath && (
                <p
                  dir="ltr"
                  className="mt-1 max-w-md truncate font-mono text-[11px] text-[var(--text-muted)]"
                >
                  {summary.exePath}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-2xl bg-[var(--bg-elevated)] px-4 py-2.5">
            <div className="text-center">
              <div className="text-[11px] text-[var(--text-muted)]">{t.download}</div>
              <div className="text-xs font-semibold text-[#0D6EFF]">
                ↓ {formatSpeed(summary.rxBps, lang, persianDigits)}
              </div>
            </div>
            <div className="h-6 w-px bg-[var(--border-subtle)]" />
            <div className="text-center">
              <div className="text-[11px] text-[var(--text-muted)]">{t.upload}</div>
              <div className="text-xs font-semibold text-indigo-500">
                ↑ {formatSpeed(summary.txBps, lang, persianDigits)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Period & Interface Filter Pill + Chart Card */}
      <div className="rounded-3xl bg-[var(--bg-surface)] p-5 shadow-xs ring-1 ring-[var(--border-subtle)]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {/* Xiaomi-style Dropdown Summary Pill: امروز (Wi-Fi) ( ۶۵۹٫۹ مگابایت ) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setFilterOpen((o) => !o)}
              className="inline-flex items-center gap-2 rounded-full bg-[var(--bg-elevated)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] transition hover:ring-1 hover:ring-[#0D6EFF]/40"
            >
              <span>
                {t.ranges[range]} ({t.interfaces[iface]}) (
                {formatBytes(summary.totalBytes, lang, persianDigits)})
              </span>
              <ChevronsUpDown size={15} className="text-[var(--text-muted)]" />
            </button>

            {filterOpen && (
              <div className="absolute start-0 top-full z-20 mt-2 w-72 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 shadow-xl">
                <div className="mb-2 text-[11px] font-semibold text-[var(--text-muted)]">
                  {lang === 'fa' ? 'بازه زمانی' : 'Time Range'}
                </div>
                <div className="mb-3 grid grid-cols-2 gap-1.5">
                  {(['today', 'yesterday', 'last7Days', 'thisMonth', 'lastMonth'] as TimeRange[]).map(
                    (r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => {
                          onChangeRange(r);
                          setFilterOpen(false);
                        }}
                        className={`rounded-xl px-2.5 py-1.5 text-start text-xs font-medium transition ${
                          range === r
                            ? 'bg-[#0D6EFF] text-white'
                            : 'bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:opacity-80'
                        }`}
                      >
                        {t.ranges[r]}
                      </button>
                    )
                  )}
                </div>

                <div className="mb-2 text-[11px] font-semibold text-[var(--text-muted)]">
                  {lang === 'fa' ? 'رابط شبکه' : 'Network Interface'}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['all', 'wifi', 'ethernet', 'cellular'] as InterfaceKind[]).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => {
                        onChangeIface(kind);
                        setFilterOpen(false);
                      }}
                      className={`rounded-xl px-2.5 py-1.5 text-start text-xs font-medium transition ${
                        iface === kind
                          ? 'bg-[#0D6EFF] text-white'
                          : 'bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:opacity-80'
                      }`}
                    >
                      {t.interfaces[kind]}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Chart Mode Switcher */}
          <div className="inline-flex rounded-full bg-[var(--bg-elevated)] p-1 text-xs">
            <button
              type="button"
              onClick={() => setChartMode('hourly')}
              className={`rounded-full px-3 py-1 font-medium transition ${
                chartMode === 'hourly'
                  ? 'bg-[var(--bg-surface)] text-[#0D6EFF] shadow-xs'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {t.hourlyChartMode}
            </button>
            <button
              type="button"
              onClick={() => setChartMode('live')}
              className={`rounded-full px-3 py-1 font-medium transition ${
                chartMode === 'live'
                  ? 'bg-[var(--bg-surface)] text-[#0D6EFF] shadow-xs'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {t.liveSpeedMode}
            </button>
          </div>
        </div>

        <UsageChart
          hourly={detail.hourly}
          liveHistory={liveHistory}
          mode={chartMode}
          lang={lang}
          persianDigits={persianDigits}
        />

        {/* Mini interface split pills */}
        <div className="mt-4 grid grid-cols-3 gap-2 border-t border-[var(--border-subtle)] pt-3 text-xs">
          <div className="flex items-center justify-between rounded-xl bg-[var(--bg-elevated)] px-3 py-2">
            <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
              <Wifi size={13} className="text-[#0D6EFF]" /> Wi-Fi
            </span>
            <span className="font-semibold">
              {formatBytes(detail.wifiBytes, lang, persianDigits)}
            </span>
          </div>
          <div className="flex items-center justify-between rounded-xl bg-[var(--bg-elevated)] px-3 py-2">
            <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
              <Cable size={13} className="text-emerald-500" /> Ethernet
            </span>
            <span className="font-semibold">
              {formatBytes(detail.ethernetBytes, lang, persianDigits)}
            </span>
          </div>
          <div className="flex items-center justify-between rounded-xl bg-[var(--bg-elevated)] px-3 py-2">
            <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
              <Smartphone size={13} className="text-amber-500" /> {t.interfaces.cellular}
            </span>
            <span className="font-semibold">
              {formatBytes(detail.cellularBytes, lang, persianDigits)}
            </span>
          </div>
        </div>
      </div>

      {/* Xiaomi-style "مدیریت اتصال شبکه" (Network Connection Management) */}
      <div className="rounded-3xl bg-[var(--bg-surface)] p-5 shadow-xs ring-1 ring-[var(--border-subtle)]">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[var(--text-secondary)]">
            {t.networkControlTitle}
          </h3>
          {!hasFirewallPrivilege && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
              <ShieldAlert size={12} />
              {t.privilegeWarn}
            </span>
          )}
        </div>

        <div className="divide-y divide-[var(--border-subtle)]">
          {/* Cellular / Mobile Data */}
          <div className="flex items-center justify-between py-3.5">
            <div>
              <div className="text-[15px] font-medium text-[var(--text-primary)]">
                {t.cellularLabel}
              </div>
              <div className="text-xs text-[var(--text-muted)]">{t.cellularDesc}</div>
            </div>
            <HyperSwitch
              checked={summary.rule.allowCellular}
              disabled={updatingKey === 'allowCellular'}
              onChange={(v) => toggleRule('allowCellular', v)}
              label={t.cellularLabel}
              isRtl={isRtl}
            />
          </div>

          {/* Ethernet (Desktop Wired) */}
          <div className="flex items-center justify-between py-3.5">
            <div>
              <div className="text-[15px] font-medium text-[var(--text-primary)]">
                {t.ethernetLabel}
              </div>
              <div className="text-xs text-[var(--text-muted)]">{t.ethernetDesc}</div>
            </div>
            <HyperSwitch
              checked={summary.rule.allowEthernet}
              disabled={updatingKey === 'allowEthernet'}
              onChange={(v) => toggleRule('allowEthernet', v)}
              label={t.ethernetLabel}
              isRtl={isRtl}
            />
          </div>

          {/* Wi-Fi */}
          <div className="flex items-center justify-between py-3.5">
            <div>
              <div className="text-[15px] font-medium text-[var(--text-primary)]">
                {t.wifiLabel}
              </div>
              <div className="text-xs text-[var(--text-muted)]">{t.wifiDesc}</div>
            </div>
            <HyperSwitch
              checked={summary.rule.allowWifi}
              disabled={updatingKey === 'allowWifi'}
              onChange={(v) => toggleRule('allowWifi', v)}
              label={t.wifiLabel}
              isRtl={isRtl}
            />
          </div>

          {/* Background Data + Foreground / Background breakdown */}
          <div className="py-3.5">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[15px] font-medium text-[var(--text-primary)]">
                  {t.backgroundDataLabel}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--text-secondary)]">
                  <span>
                    {t.foreground}{' '}
                    <strong className="font-semibold text-[var(--text-primary)]">
                      {formatBytes(summary.foregroundBytes, lang, persianDigits)}
                    </strong>
                  </span>
                  <span>
                    {t.background}{' '}
                    <strong className="font-semibold text-[var(--text-primary)]">
                      {formatBytes(summary.backgroundBytes, lang, persianDigits)}
                    </strong>
                  </span>
                </div>
              </div>
              <HyperSwitch
                checked={summary.rule.allowBackground}
                disabled={updatingKey === 'allowBackground'}
                onChange={(v) => toggleRule('allowBackground', v)}
                label={t.backgroundDataLabel}
                isRtl={isRtl}
              />
            </div>

            {/* Proportional Foreground / Background Bar */}
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
              <div
                className="h-full rounded-full bg-[#0D6EFF] transition-all duration-300"
                style={{ width: `${fgPct}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Active Connections Inspector */}
      <div className="rounded-3xl bg-[var(--bg-surface)] p-5 shadow-xs ring-1 ring-[var(--border-subtle)]">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-secondary)]">
            <Network size={16} className="text-[#0D6EFF]" />
            {t.activeConnections} ({toLocalizedDigits(detail.connections.length, useFaDigits)})
          </h3>
          <Activity size={15} className="text-[var(--text-muted)]" />
        </div>

        {detail.connections.length === 0 ? (
          <p className="py-4 text-center text-xs text-[var(--text-muted)]">{t.noConnections}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                  <th className="py-2 text-start font-medium">{t.protocol}</th>
                  <th className="py-2 text-start font-medium">{t.localAddr}</th>
                  <th className="py-2 text-start font-medium">{t.remoteAddr}</th>
                  <th className="py-2 text-start font-medium">{t.interfaceCol}</th>
                  <th className="py-2 text-start font-medium">{t.state}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {detail.connections.slice(0, 15).map((c, i) => (
                  <tr key={`${c.localAddr}-${c.remoteAddr}-${i}`} className="hover:bg-[var(--bg-elevated)]/60">
                    <td className="py-2 font-mono font-semibold text-[#0D6EFF]">{c.protocol}</td>
                    <td dir="ltr" className="py-2 font-mono text-[var(--text-secondary)]">
                      {c.localAddr}
                    </td>
                    <td dir="ltr" className="py-2 font-mono text-[var(--text-primary)]">
                      {c.remoteAddr}
                    </td>
                    <td className="py-2 text-[var(--text-secondary)]">{c.interfaceName}</td>
                    <td className="py-2">
                      <span className="rounded-md bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[10px]">
                        {c.state}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
