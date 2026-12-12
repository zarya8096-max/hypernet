import React, { useState } from 'react';
import { Check, CheckCircle2, Copy, ShieldAlert, ShieldCheck, Sliders } from 'lucide-react';
import { Lang, toLocalizedDigits, translations } from '../i18n';
import type { QuotaConfig, SystemCapabilities } from '../types';
import { HyperSwitch } from './HyperSwitch';

interface RulesQuotasViewProps {
  quota: QuotaConfig;
  capabilities: SystemCapabilities;
  lang: Lang;
  persianDigits: boolean;
  onSaveQuota: (q: QuotaConfig) => Promise<void>;
}

const GB = 1024 * 1024 * 1024;
const LINUX_CAP_CMD = 'sudo setcap cap_net_admin,cap_net_raw+ep $(which hypernet-daemon)';

export const RulesQuotasView: React.FC<RulesQuotasViewProps> = ({
  quota,
  capabilities,
  lang,
  persianDigits,
  onSaveQuota,
}) => {
  const [dailyGb, setDailyGb] = useState(() => Math.max(1, Math.round(quota.dailyLimitBytes / GB)));
  const [monthlyGb, setMonthlyGb] = useState(() =>
    Math.max(1, Math.round(quota.monthlyLimitBytes / GB))
  );
  const [alertPct, setAlertPct] = useState(quota.alertThresholdPct);
  const [blockBgCell, setBlockBgCell] = useState(quota.blockBackgroundOnCellular);
  const [saved, setSaved] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const t = translations[lang];
  const isRtl = lang === 'fa';
  const useFaDigits = lang === 'fa' && persianDigits;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveQuota({
      dailyLimitBytes: dailyGb * GB,
      monthlyLimitBytes: monthlyGb * GB,
      alertThresholdPct: alertPct,
      blockBackgroundOnCellular: blockBgCell,
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  const copyLinuxCmd = () => {
    if (!navigator.clipboard) return;
    void navigator.clipboard.writeText(LINUX_CAP_CMD);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 1800);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6 pb-12">
      <h1 className="text-[26px] font-bold tracking-tight text-[var(--text-primary)]">
        {t.navRules}
      </h1>

      {/* OS Engine Diagnostics */}
      <div className="rounded-3xl bg-[var(--bg-surface)] px-6 py-5 ring-1 ring-[var(--border-subtle)]">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xs font-semibold text-[var(--text-muted)]">
            {t.systemHealthTitle}
          </h2>
          {capabilities.hasFirewallPrivilege ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
              <ShieldCheck size={14} /> {t.privilegeOk}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-600 dark:text-amber-400">
              <ShieldAlert size={14} /> {t.privilegeWarn}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
          <div className="rounded-2xl bg-[var(--bg-elevated)] px-4 py-3">
            <div className="text-[var(--text-muted)]">Collector</div>
            <div className="mt-1 font-medium text-[var(--text-primary)]">
              {capabilities.collectorBackend}
            </div>
          </div>
          <div className="rounded-2xl bg-[var(--bg-elevated)] px-4 py-3">
            <div className="text-[var(--text-muted)]">Firewall</div>
            <div className="mt-1 font-medium text-[var(--text-primary)]">
              {capabilities.firewallBackend}
            </div>
          </div>
        </div>
        <p className="mt-3 text-xs text-[var(--text-secondary)]">{capabilities.statusMessage}</p>

        {!capabilities.hasFirewallPrivilege && (
          <div className="mt-4 rounded-2xl bg-[var(--bg-elevated)] px-4 py-3 text-xs">
            {capabilities.osName === 'windows' ? (
              <p className="text-[var(--text-secondary)]">{t.elevationHintWin}</p>
            ) : (
              <div className="space-y-1.5">
                <div className="text-[var(--text-secondary)]">{t.elevationHintLinux}</div>
                <div className="flex items-center justify-between gap-2">
                  <code dir="ltr" className="truncate font-mono text-[11px] text-[var(--text-primary)]">
                    {LINUX_CAP_CMD}
                  </code>
                  <button
                    type="button"
                    onClick={copyLinuxCmd}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent)] ring-1 ring-[var(--border-subtle)]"
                  >
                    {copiedCmd ? <Check size={12} /> : <Copy size={12} />}
                    {copiedCmd ? t.copied : t.copyPath}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Quota Policy Form */}
      <form
        onSubmit={handleSave}
        className="space-y-5 rounded-3xl bg-[var(--bg-surface)] px-6 py-5 ring-1 ring-[var(--border-subtle)]"
      >
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-muted)]">
          <Sliders size={14} className="text-[var(--accent)]" />
          {t.quotaTitle}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <label className="block space-y-1.5 text-xs">
            <span className="text-[var(--text-secondary)]">{t.quotaDaily}</span>
            <input
              type="number"
              min={1}
              max={5000}
              value={dailyGb}
              onChange={(e) => setDailyGb(Number(e.target.value) || 1)}
              className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm font-semibold text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
          </label>

          <label className="block space-y-1.5 text-xs">
            <span className="text-[var(--text-secondary)]">{t.quotaMonthly}</span>
            <input
              type="number"
              min={1}
              max={50000}
              value={monthlyGb}
              onChange={(e) => setMonthlyGb(Number(e.target.value) || 1)}
              className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm font-semibold text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
          </label>

          <label className="block space-y-1.5 text-xs">
            <span className="text-[var(--text-secondary)]">
              {t.quotaAlertPct} ({toLocalizedDigits(`${alertPct}%`, useFaDigits)})
            </span>
            <input
              type="range"
              min={50}
              max={95}
              step={5}
              value={alertPct}
              onChange={(e) => setAlertPct(Number(e.target.value))}
              className="mt-3 w-full accent-[var(--accent)]"
            />
          </label>
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-4">
          <span className="text-sm font-medium text-[var(--text-primary)]">
            {t.quotaBlockBgCell}
          </span>
          <HyperSwitch
            checked={blockBgCell}
            onChange={setBlockBgCell}
            label={t.quotaBlockBgCell}
            isRtl={isRtl}
          />
        </div>

        <div className="flex items-center gap-3 pt-1">
          <button
            type="submit"
            className="rounded-full bg-[var(--accent)] px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--accent-hover)]"
          >
            {t.saveQuota}
          </button>
          {saved && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-500">
              <CheckCircle2 size={15} /> {t.savedSuccess}
            </span>
          )}
        </div>
      </form>
    </div>
  );
};
