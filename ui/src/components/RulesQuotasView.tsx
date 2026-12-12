import React, { useState } from 'react';
import { CheckCircle2, ShieldAlert, ShieldCheck, Sliders } from 'lucide-react';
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

  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-10">
      <h1 className="text-2xl font-bold text-[var(--text-primary)]">{t.navRules}</h1>

      {/* OS Engine Diagnostics */}
      <div className="rounded-3xl bg-[var(--bg-surface)] p-5 shadow-xs ring-1 ring-[var(--border-subtle)]">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--text-secondary)]">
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
          <div className="rounded-2xl bg-[var(--bg-elevated)] p-3">
            <div className="text-[var(--text-muted)]">Collector</div>
            <div className="mt-1 font-medium text-[var(--text-primary)]">
              {capabilities.collectorBackend}
            </div>
          </div>
          <div className="rounded-2xl bg-[var(--bg-elevated)] p-3">
            <div className="text-[var(--text-muted)]">Firewall</div>
            <div className="mt-1 font-medium text-[var(--text-primary)]">
              {capabilities.firewallBackend}
            </div>
          </div>
        </div>
        <p className="mt-3 text-xs text-[var(--text-secondary)]">{capabilities.statusMessage}</p>
      </div>

      {/* Quota Policy Form */}
      <form
        onSubmit={handleSave}
        className="space-y-5 rounded-3xl bg-[var(--bg-surface)] p-5 shadow-xs ring-1 ring-[var(--border-subtle)]"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-secondary)]">
          <Sliders size={16} className="text-[#0D6EFF]" />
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
              className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm font-semibold text-[var(--text-primary)] outline-none focus:border-[#0D6EFF]"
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
              className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm font-semibold text-[var(--text-primary)] outline-none focus:border-[#0D6EFF]"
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
              className="mt-3 w-full accent-[#0D6EFF]"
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
            className="rounded-full bg-[#0D6EFF] px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#0B5ED7]"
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
