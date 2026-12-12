import React, { useMemo, useState } from 'react';
import { formatBytes, formatSpeed, Lang, toLocalizedDigits, translations } from '../i18n';
import type { HourlyPoint } from '../types';

interface UsageChartProps {
  hourly: HourlyPoint[];
  liveHistory?: { ts: number; rxBps: number; txBps: number }[];
  mode: 'hourly' | 'live';
  lang: Lang;
  persianDigits: boolean;
}

export const UsageChart: React.FC<UsageChartProps> = ({
  hourly,
  liveHistory = [],
  mode,
  lang,
  persianDigits,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const t = translations[lang];
  const useFaDigits = lang === 'fa' && persianDigits;

  const chartStats = useMemo(() => {
    const maxVal = Math.max(...hourly.map((h) => h.totalBytes), 0);
    return {
      maxVal,
      hasData: maxVal > 0,
    };
  }, [hourly]);

  if (mode === 'live') {
    const points = liveHistory.length > 0 ? liveHistory : [{ ts: 0, rxBps: 0, txBps: 0 }];
    const maxBps = Math.max(...points.map((p) => p.rxBps + p.txBps), 1024);
    const width = 640;
    const height = 210;
    const padLeft = 18;
    const padRight = 18;
    const padTop = 16;
    const padBottom = 28;
    const innerW = width - padLeft - padRight;
    const innerH = height - padTop - padBottom;

    const toPath = (getter: (p: { rxBps: number; txBps: number }) => number) => {
      if (points.length === 1) {
        const y = padTop + innerH - (getter(points[0]) / maxBps) * innerH;
        return `M ${padLeft} ${y} L ${width - padRight} ${y}`;
      }
      return points
        .map((p, idx) => {
          const x = padLeft + (idx / (points.length - 1)) * innerW;
          const y = padTop + innerH - (getter(p) / maxBps) * innerH;
          return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
        })
        .join(' ');
    };

    const rxPath = toPath((p) => p.rxBps);
    const txPath = toPath((p) => p.txBps);
    const latest = points[points.length - 1];

    return (
      <div className="relative select-none" dir="ltr">
        <div className="mb-2 flex items-center justify-between px-1 text-xs text-[var(--text-secondary)]">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full bg-[var(--accent)]" />
            {t.download}: {formatSpeed(latest.rxBps, lang, persianDigits)}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full bg-[var(--accent-secondary)]" />
            {t.upload}: {formatSpeed(latest.txBps, lang, persianDigits)}
          </span>
        </div>
        <svg viewBox={`0 0 ${width} ${height}`} className="h-[210px] w-full overflow-visible">
          {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
            const y = padTop + innerH * ratio;
            return (
              <line
                key={idx}
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke="var(--grid-dashed)"
                strokeDasharray="4 4"
                strokeWidth="1"
              />
            );
          })}
          <path d={rxPath} fill="none" stroke="var(--accent)" strokeWidth="2.2" strokeLinecap="round" />
          <path d={txPath} fill="none" stroke="var(--accent-secondary)" strokeWidth="1.8" strokeLinecap="round" strokeDasharray="5 3" />
        </svg>
      </div>
    );
  }

  // Xiaomi-style 24-hour bar chart with dashed horizontal gridlines
  const width = 640;
  const height = 230;
  const padLeft = 64;
  const padRight = 14;
  const padTop = 18;
  const padBottom = 30;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;
  const gridRows = 6;

  const hovered = hoverIdx !== null ? hourly[hoverIdx] : null;

  return (
    <div className="relative select-none" dir="ltr">
      {hovered && (
        <div
          dir={lang === 'fa' ? 'rtl' : 'ltr'}
          className="pointer-events-none absolute top-0 left-1/2 z-10 -translate-x-1/2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 px-3.5 py-2 text-xs shadow-lg backdrop-blur-md"
        >
          <div className="mb-1 font-semibold text-[var(--text-primary)]">
            {toLocalizedDigits(`${hovered.hour}:00 – ${hovered.hour + 1}:00`, useFaDigits)}
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-[11px] text-[var(--text-secondary)]">
            <span>
              {t.total}:{' '}
              <strong className="text-[var(--accent)]">
                {formatBytes(hovered.totalBytes, lang, persianDigits)}
              </strong>
            </span>
            <span>
              {t.download}: {formatBytes(hovered.rxBytes, lang, persianDigits)}
            </span>
            <span>
              {t.foreground}: {formatBytes(hovered.foregroundBytes, lang, persianDigits)}
            </span>
            <span>
              {t.background}: {formatBytes(hovered.backgroundBytes, lang, persianDigits)}
            </span>
          </div>
        </div>
      )}

      <svg viewBox={`0 0 ${width} ${height}`} className="h-[230px] w-full overflow-visible">
        {Array.from({ length: gridRows }, (_, idx) => {
          const ratio = idx / (gridRows - 1);
          const y = padTop + innerH * ratio;
          const tickBytes = Math.round(chartStats.maxVal * (1 - ratio));
          const tickLabel = chartStats.hasData
            ? formatBytes(tickBytes, lang, persianDigits)
            : '-/-';

          return (
            <g key={idx}>
              <text
                x={padLeft - 10}
                y={y + 4}
                textAnchor="end"
                className="fill-[var(--text-muted)] text-[10px]"
              >
                {tickLabel}
              </text>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke="var(--grid-dashed)"
                strokeDasharray="3 4"
                strokeWidth="1"
              />
            </g>
          );
        })}

        {hourly.map((point, idx) => {
          const slotW = innerW / 24;
          const barW = Math.max(8, slotW * 0.56);
          const x = padLeft + idx * slotW + (slotW - barW) / 2;
          const totalH = chartStats.hasData
            ? Math.max(point.totalBytes > 0 ? 4 : 0, (point.totalBytes / chartStats.maxVal) * innerH)
            : 0;
          const bgH =
            point.totalBytes > 0 ? (point.backgroundBytes / point.totalBytes) * totalH : 0;
          const fgH = totalH - bgH;
          const yTop = padTop + innerH - totalH;
          const isHovered = hoverIdx === idx;

          return (
            <g
              key={point.hour}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
              className="cursor-pointer"
            >
              {/* Invisible full-column hit target */}
              <rect
                x={padLeft + idx * slotW}
                y={padTop}
                width={slotW}
                height={innerH}
                fill={isHovered ? 'var(--accent-soft)' : 'transparent'}
                rx="4"
              />
              {totalH > 0 && (
                <>
                  {fgH > 0 && (
                    <rect
                      x={x}
                      y={yTop}
                      width={barW}
                      height={fgH}
                      rx={bgH > 0 ? 3 : 4}
                      fill={isHovered ? 'var(--accent-hover)' : 'var(--accent)'}
                    />
                  )}
                  {bgH > 0 && (
                    <rect
                      x={x}
                      y={yTop + fgH}
                      width={barW}
                      height={bgH}
                      rx={fgH > 0 ? 2 : 4}
                      fill="var(--accent-secondary)"
                      fillOpacity="0.45"
                    />
                  )}
                </>
              )}
            </g>
          );
        })}

        {/* X-Axis 0:00 and 24:00 anchors matching screenshot */}
        <text
          x={padLeft}
          y={height - 6}
          textAnchor="start"
          className="fill-[var(--text-muted)] text-[11px]"
        >
          {toLocalizedDigits('0:00', useFaDigits)}
        </text>
        <text
          x={padLeft + innerW / 2}
          y={height - 6}
          textAnchor="middle"
          className="fill-[var(--text-muted)] text-[10px]"
        >
          {toLocalizedDigits('12:00', useFaDigits)}
        </text>
        <text
          x={width - padRight}
          y={height - 6}
          textAnchor="end"
          className="fill-[var(--text-muted)] text-[11px]"
        >
          {toLocalizedDigits('24:00', useFaDigits)}
        </text>
      </svg>
    </div>
  );
};
