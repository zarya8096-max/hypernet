import React from 'react';
import { Database, Languages, Palette, Trash2 } from 'lucide-react';
import { Lang, translations } from '../i18n';
import type { AppSettings, ThemeId } from '../types';
import { HyperSwitch } from './HyperSwitch';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => Promise<void>;
  onSeedDemo: () => Promise<void>;
  onResetUsage: () => Promise<void>;
}

const THEMES: { id: ThemeId; swatch: string; bg: string }[] = [
  { id: 'light', swatch: '#0D6EFF', bg: '#FFFFFF' },
  { id: 'dark', swatch: '#3B82F6', bg: '#13161E' },
  { id: 'paper', swatch: '#1D4ED8', bg: '#F8F5EE' },
  { id: 'nordic', swatch: '#0F766E', bg: '#F1F5F6' },
];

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

  const themeLabels: Record<ThemeId, string> = {
    light: t.themeLight,
    dark: t.themeDark,
    paper: t.themePaper,
    nordic: t.themeNordic,
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6 pb-12">
      <h1 className="text-[26px] font-bold tracking-tight text-[var(--text-primary)]">
        {t.navSettings}
      </h1>

      <div className="divide-y divide-[var(--border-subtle)] rounded-3xl bg-[var(--bg-surface)] px-6 ring-1 ring-[var(--border-subtle)]">
        {/* Language */}
        <div className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div className="flex items-center gap-2.5">
            <Languages size={17} className="text-[var(--accent)]" />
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
                  ? 'bg-[var(--accent)] text-white'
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
                  ? 'bg-[var(--accent)] text-white'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              English (LTR)
            </button>
          </div>
        </div>

        {/* 4 Curated Themes */}
        <div className="py-4">
          <div className="mb-3 flex items-center gap-2.5">
            <Palette size={17} className="text-[var(--accent)]" />
            <span className="text-sm font-medium text-[var(--text-primary)]">
              {t.settingsTheme}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {THEMES.map((item) => {
              const active = settings.theme === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => patch({ theme: item.id })}
                  className={`flex items-center gap-2.5 rounded-2xl px-3 py-2.5 text-start text-xs font-medium transition ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent)]'
                      : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-black/10"
                    style={{ backgroundColor: item.bg }}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: item.swatch }}
                    />
                  </span>
                  <span className="truncate">{themeLabels[item.id]}</span>
                </button>
              );
            })}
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

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => void onSeedDemo()}
          className="inline-flex items-center gap-2 rounded-full bg-[var(--accent-soft)] px-4 py-2 text-xs font-semibold text-[var(--accent)] transition hover:opacity-85"
        >
          <Database size={14} /> {t.enableDemoBtn}
        </button>

        <button
          type="button"
          onClick={() => void onResetUsage()}
          className="inline-flex items-center gap-2 rounded-full bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-500 transition hover:bg-rose-500/20"
        >
          <Trash2 size={14} /> {t.settingsResetUsage}
        </button>
      </div>
    </div>
  );
};
