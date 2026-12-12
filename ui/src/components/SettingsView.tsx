import React from 'react';
import { Database, Languages, Moon, Sun, Trash2 } from 'lucide-react';
import { Lang, translations } from '../i18n';
import type { AppSettings } from '../types';
import { HyperSwitch } from './HyperSwitch';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => Promise<void>;
  onSeedDemo: () => Promise<void>;
  onResetUsage: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdateSettings,
  onSeedDemo,
  onResetUsage,
}) => {
  const lang: Lang = settings.language;
  const t = translations[lang];
  const isRtl = lang === 'fa';

  const patch = (partial: Partial<AppSettings>) => {
    void onUpdateSettings({ ...settings, ...partial });
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-10">
      <h1 className="text-2xl font-bold text-[var(--text-primary)]">{t.navSettings}</h1>

      <div className="divide-y divide-[var(--border-subtle)] rounded-3xl bg-[var(--bg-surface)] px-5 shadow-xs ring-1 ring-[var(--border-subtle)]">
        {/* Language */}
        <div className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div className="flex items-center gap-2.5">
            <Languages size={18} className="text-[#0D6EFF]" />
            <span className="text-sm font-medium text-[var(--text-primary)]">
              {t.settingsLanguage}
            </span>
          </div>
          <div className="inline-flex rounded-full bg-[var(--bg-elevated)] p-1 text-xs">
            <button
              type="button"
              onClick={() => patch({ language: 'fa' })}
              className={`rounded-full px-3.5 py-1.5 font-medium transition ${
                settings.language === 'fa'
                  ? 'bg-[#0D6EFF] text-white'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              فارسی (RTL)
            </button>
            <button
              type="button"
              onClick={() => patch({ language: 'en' })}
              className={`rounded-full px-3.5 py-1.5 font-medium transition ${
                settings.language === 'en'
                  ? 'bg-[#0D6EFF] text-white'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              English (LTR)
            </button>
          </div>
        </div>

        {/* Theme */}
        <div className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div className="flex items-center gap-2.5">
            {settings.theme === 'dark' ? (
              <Moon size={18} className="text-[#0D6EFF]" />
            ) : (
              <Sun size={18} className="text-[#0D6EFF]" />
            )}
            <span className="text-sm font-medium text-[var(--text-primary)]">
              {t.settingsTheme}
            </span>
          </div>
          <div className="inline-flex rounded-full bg-[var(--bg-elevated)] p-1 text-xs">
            <button
              type="button"
              onClick={() => patch({ theme: 'light' })}
              className={`rounded-full px-3.5 py-1.5 font-medium transition ${
                settings.theme === 'light'
                  ? 'bg-[#0D6EFF] text-white'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {t.themeLight}
            </button>
            <button
              type="button"
              onClick={() => patch({ theme: 'dark' })}
              className={`rounded-full px-3.5 py-1.5 font-medium transition ${
                settings.theme === 'dark'
                  ? 'bg-[#0D6EFF] text-white'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {t.themeDark}
            </button>
          </div>
        </div>

        {/* Persian Digits */}
        <div className="flex items-center justify-between py-4">
          <span className="text-sm font-medium text-[var(--text-primary)]">
            {t.settingsPersianDigits}
          </span>
          <HyperSwitch
            checked={settings.persianDigits}
            onChange={(v) => patch({ persianDigits: v })}
            label={t.settingsPersianDigits}
            isRtl={isRtl}
          />
        </div>

        {/* Poll Interval */}
        <div className="flex items-center justify-between py-4">
          <span className="text-sm font-medium text-[var(--text-primary)]">
            {t.settingsPollInterval}
          </span>
          <select
            value={settings.pollIntervalMs}
            onChange={(e) => patch({ pollIntervalMs: Number(e.target.value) })}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]"
          >
            <option value={1000}>1000 ms</option>
            <option value={1500}>1500 ms</option>
            <option value={3000}>3000 ms</option>
            <option value={5000}>5000 ms</option>
          </select>
        </div>

        {/* Demo Mode */}
        <div className="flex items-center justify-between py-4">
          <span className="text-sm font-medium text-[var(--text-primary)]">
            {t.settingsDemoMode}
          </span>
          <HyperSwitch
            checked={settings.demoMode}
            onChange={(v) => patch({ demoMode: v })}
            label={t.settingsDemoMode}
            isRtl={isRtl}
          />
        </div>
      </div>

      {/* Data actions */}
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => void onSeedDemo()}
          className="inline-flex items-center gap-2 rounded-full bg-[#0D6EFF]/10 px-4 py-2.5 text-xs font-semibold text-[#0D6EFF] transition hover:bg-[#0D6EFF]/20"
        >
          <Database size={15} /> {t.enableDemoBtn}
        </button>

        <button
          type="button"
          onClick={() => void onResetUsage()}
          className="inline-flex items-center gap-2 rounded-full bg-rose-500/10 px-4 py-2.5 text-xs font-semibold text-rose-500 transition hover:bg-rose-500/20"
        >
          <Trash2 size={15} /> {t.settingsResetUsage}
        </button>
      </div>
    </div>
  );
};
