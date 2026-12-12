import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronsUpDown,
  Copy,
  ShieldBan,
  ShieldCheck,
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
  const [showSockets, setShowSockets] = useState(false);
  const [copiedPath, setCopiedPath] = useState(false);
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

  const allAllowed =
    summary.rule.allowWifi &&
    summary.rule.allowEthernet &&
    summary.rule.allowCellular &&
    summary.rule.allowBackground;

  const toggleAll = async () => {
    const next = !allAllowed;
    setUpdatingKey('all');
    try {
      await onUpdateRule({
        appId: summary.appId,
        allowWifi: next,
        allowEthernet: next,
        allowCellular: next,
        allowBackground: next,
      });
    } finally {
      setUpdatingKey(null);
    }
  };

  const copyExePath = () => {
    if (!summary.exePath || !navigator.clipboard) return;
    void navigator.clipboard.writeText(summary.exePath);
    setCopiedPath(true);
    setTimeout(() => setCopiedPath(false), 1800);
  };

  const fgPct =
    summary.totalBytes > 0
      ? Math.round((summary.foregroundBytes / summary.totalBytes) * 100)
      : 100;

  return (
    <div className="mx-auto max-w-2xl space-y-6 pb-12">
      {/* Calm Xiaomi-style Top Bar */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          {onBackMobile && (
            <button
              type="button"
              onClick={onBackMobile}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-surface)] text-[var(--text-primary)] ring-1 ring-[var(--border-subtle)] transition hover:bg-[var(--bg-elevated)] lg:hidden"
              aria-label="Back"
            >
              {isRtl ? <ArrowRight size={18} /> : <ArrowLeft size={18} />}
            </button>
          )}
          <h1 className="text-[26px] font-bold tracking-tight text-[var(--text-primary)]">
            {t.detailsTitle}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          {(summary.rxBps > 0 || summary.txBps > 0) && (
            <span className="hidden text-xs font-medium text-[var(--text-secondary)] sm:inline">
              ↓ {formatSpeed(summary.rxBps, lang, persianDigits)} · ↑{' '}
              {formatSpeed(summary.txBps, lang, persianDigits)}
            </span>
          )}
          <button
            type="button"
            disabled={updatingKey === 'all'}
            onClick={() => void toggleAll()}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
              allAllowed
                ? 'bg-[var(--bg-surface)] text-[var(--text-secondary)] ring-1 ring-[var(--border-subtle)] hover:text-rose-500'
                : 'bg-[var(--accent-soft)] text-[var(--accent)]'
            }`}
          >
            {allAllowed ? <ShieldBan size={13} /> : <ShieldCheck size={13} />}
            {allAllowed ? t.blockAll : t.allowAll}
          </button>
        </div>
      </div>

      {/* App Identity — clean, uncrowded */}
      <div className="flex items-center justify-between gap-4 rounded-3xl bg-[var(--bg-surface)] px-6 py-5 ring-1 ring-[var(--border-subtle)]">
        <div className="flex min-w-0 items-center gap-4">
          <AppIcon iconKey={summary.iconKey} size="lg" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-lg font-bold text-[var(--text-primary)]">
                {summary.name}
              </h2>
              {summary.isActive && (
                <span
                  title={t.activeNow}
                  className="inline-block h-2 w-2 shrink-0 rounded-full bg-emerald-500"
                />
              )}
            </div>
            <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
              {t.versionPrefix} {toLocalizedDigits(summary.version, useFaDigits)}
              {summary.pids[0]
                ? ` · PID ${toLocalizedDigits(summary.pids[0], useFaDigits)}`
                : ''}
            </p>
            {summary.exePath && (
              <button
                type="button"
                onClick={copyExePath}
                className="mt-1 inline-flex max-w-xs items-center gap-1.5 truncate font-mono text-[11px] text-[var(--text-muted)] transition hover:text-[var(--text-secondary)]"
                title={t.copyPath}
              >
                <span dir="ltr" className="truncate">
                  {summary.exePath}
                </span>
                {copiedPath ? <Check size={11} className="text-emerald-500" /> : <Copy size={11} />}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Period Filter + Minimal Chart */}
      <div className="rounded-3xl bg-[var(--bg-surface)] px-6 py-5 ring-1 ring-[var(--border-subtle)]">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          {/* Screenshot-faithful selector: امروز (Wi-Fi) ( ۶۵۹٫۹ مگابایت ) ⌄ */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setFilterOpen((o) => !o)}
              className="inline-flex items-center gap-2 rounded-full bg-[var(--bg-elevated)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] transition hover:opacity-90"
            >
              <span>
                {t.ranges[range]} ({t.interfaces[iface]}) ({' '}
                {formatBytes(summary.totalBytes, lang, persianDigits)} )
              </span>
              <ChevronsUpDown size={14} className="text-[var(--text-muted)]" />
            </button>

            {filterOpen && (
              <div className="absolute start-0 top-full z-20 mt-2 w-72 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 shadow-lg">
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
                            ? 'bg-[var(--accent)] text-white'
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
                          ? 'bg-[var(--accent)] text-white'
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

          <div className="inline-flex rounded-full bg-[var(--bg-elevated)] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setChartMode('hourly')}
              className={`rounded-full px-3 py-1 font-medium transition ${
                chartMode === 'hourly'
                  ? 'bg-[var(--bg-surface)] text-[var(--accent)] shadow-xs'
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
                  ? 'bg-[var(--bg-surface)] text-[var(--accent)] shadow-xs'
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

        {/* Quiet inline breakdown by interface */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-secondary)]">
          <span>
            Wi-Fi:{' '}
            <strong className="font-medium text-[var(--text-primary)]">
              {formatBytes(detail.wifiBytes, lang, persianDigits)}
            </strong>
          </span>
          <span>
            Ethernet:{' '}
            <strong className="font-medium text-[var(--text-primary)]">
              {formatBytes(detail.ethernetBytes, lang, persianDigits)}
            </strong>
          </span>
          <span>
            {t.interfaces.cellular}:{' '}
            <strong className="font-medium text-[var(--text-primary)]">
              {formatBytes(detail.cellularBytes, lang, persianDigits)}
            </strong>
          </span>
        </div>
      </div>

      {/* Xiaomi-style "مدیریت اتصال شبکه" */}
      <div className="rounded-3xl bg-[var(--bg-surface)] px-6 py-5 ring-1 ring-[var(--border-subtle)]">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-xs font-semibold text-[var(--text-muted)]">
            {t.networkControlTitle}
          </h3>
          {!hasFirewallPrivilege && (
            <span className="text-[11px] text-amber-600 dark:text-amber-400">
              {t.privilegeWarn}
            </span>
          )}
        </div>

        <div className="divide-y divide-[var(--border-subtle)]">
          <div className="flex items-center justify-between py-4">
            <div>
              <div className="text-[15px] font-medium text-[var(--text-primary)]">
                {t.cellularLabel}
              </div>
              <div className="text-xs text-[var(--text-muted)]">{t.cellularDesc}</div>
            </div>
            <HyperSwitch
              checked={summary.rule.allowCellular}
              disabled={updatingKey === 'allowCellular'}
              onChange={(v) => void toggleRule('allowCellular', v)}
              label={t.cellularLabel}
              isRtl={isRtl}
            />
          </div>

          <div className="flex items-center justify-between py-4">
            <div>
              <div className="text-[15px] font-medium text-[var(--text-primary)]">
                {t.ethernetLabel}
              </div>
              <div className="text-xs text-[var(--text-muted)]">{t.ethernetDesc}</div>
            </div>
            <HyperSwitch
              checked={summary.rule.allowEthernet}
              disabled={updatingKey === 'allowEthernet'}
              onChange={(v) => void toggleRule('allowEthernet', v)}
              label={t.ethernetLabel}
              isRtl={isRtl}
            />
          </div>

          <div className="flex items-center justify-between py-4">
            <div>
              <div className="text-[15px] font-medium text-[var(--text-primary)]">
                {t.wifiLabel}
              </div>
              <div className="text-xs text-[var(--text-muted)]">{t.wifiDesc}</div>
            </div>
            <HyperSwitch
              checked={summary.rule.allowWifi}
              disabled={updatingKey === 'allowWifi'}
              onChange={(v) => void toggleRule('allowWifi', v)}
              label={t.wifiLabel}
              isRtl={isRtl}
            />
          </div>

          <div className="pt-4 pb-1">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[15px] font-medium text-[var(--text-primary)]">
                  {t.backgroundDataLabel}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--text-secondary)]">
                  <span>
                    {t.foreground}{' '}
                    <strong className="font-medium text-[var(--text-primary)]">
                      {formatBytes(summary.foregroundBytes, lang, persianDigits)}
                    </strong>
                  </span>
                  <span>
                    {t.background}{' '}
                    <strong className="font-medium text-[var(--text-primary)]">
                      {formatBytes(summary.backgroundBytes, lang, persianDigits)}
                    </strong>
                  </span>
                </div>
              </div>
              <HyperSwitch
                checked={summary.rule.allowBackground}
                disabled={updatingKey === 'allowBackground'}
                onChange={(v) => void toggleRule('allowBackground', v)}
                label={t.backgroundDataLabel}
                isRtl={isRtl}
              />
            </div>

            <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                style={{ width: `${fgPct}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Collapsible Active Connections Drawer — keeps default view ultra-minimal */}
      <div className="rounded-3xl bg-[var(--bg-surface)] px-6 py-4 ring-1 ring-[var(--border-subtle)]">
        <button
          type="button"
          onClick={() => setShowSockets((s) => !s)}
          className="flex w-full items-center justify-between text-xs font-medium text-[var(--text-secondary)]"
        >
          <span>
            {showSockets ? t.hideConnections : t.showConnections} (
            {toLocalizedDigits(detail.connections.length, useFaDigits)})
          </span>
          <ChevronDown
            size={15}
            className={`transition-transform duration-200 ${showSockets ? 'rotate-180' : ''}`}
          />
        </button>

        {showSockets && (
          <div className="mt-3 border-t border-[var(--border-subtle)] pt-3">
            {detail.connections.length === 0 ? (
              <p className="py-2 text-center text-xs text-[var(--text-muted)]">{t.noConnections}</p>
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
                      <tr key={`${c.localAddr}-${c.remoteAddr}-${i}`}>
                        <td className="py-2 font-mono font-medium text-[var(--accent)]">
                          {c.protocol}
                        </td>
                        <td dir="ltr" className="py-2 font-mono text-[var(--text-secondary)]">
                          {c.localAddr}
                        </td>
                        <td dir="ltr" className="py-2 font-mono text-[var(--text-primary)]">
                          {c.remoteAddr}
                        </td>
                        <td className="py-2 text-[var(--text-secondary)]">{c.interfaceName}</td>
                        <td className="py-2 font-mono text-[11px] text-[var(--text-muted)]">
                          {c.state}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
