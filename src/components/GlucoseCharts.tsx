import React, { useMemo, useState } from 'react';
import { formatGlucose, formatGlucoseRange, glucoseAxisTicks, glucoseUnitLabel } from '../utils/units';
import { HYPO_LEVEL_2_MMOL, MARKED_HYPER_MMOL } from '../utils/glucoseThresholds';
import type { AgpHourBucket, ClinicalMetrics } from '../utils/ukClinical';
import type { DiabetesEntry, PatientProfile } from '../types/diabetes';
import { formatDateTime, getMealContextLabel } from '../utils/ukClinical';

interface AgpChartProps {
  buckets: AgpHourBucket[];
  entries: DiabetesEntry[];
  profile: PatientProfile;
  height?: number;
  showScatter?: boolean;
  interactive?: boolean;
}

export const AgpModalDayChart: React.FC<AgpChartProps> = ({
  buckets,
  entries,
  profile,
  height = 280,
  showScatter = true,
  interactive = true,
}) => {
  const [hoverHour, setHoverHour] = useState<number | null>(null);

  const width = 720;
  const pad = { top: 18, right: 20, bottom: 30, left: 42 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const yMax = 20;

  const xForHour = (h: number) => pad.left + (h / 24) * plotW;
  const yForMmol = (m: number) => pad.top + plotH - (Math.min(yMax, Math.max(0, m)) / yMax) * plotH;

  const validMedianPts = buckets.filter((b) => b.median !== null);
  const validIqrPts = buckets.filter((b) => b.p25 !== null && b.p75 !== null);
  const validOuterPts = buckets.filter((b) => b.p10 !== null && b.p90 !== null);

  const buildAreaPath = (
    pts: AgpHourBucket[],
    lowKey: 'p10' | 'p25',
    highKey: 'p90' | 'p75'
  ): string => {
    if (pts.length < 2) return '';
    const top = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xForHour(p.hour + 0.5).toFixed(1)} ${yForMmol(p[highKey]!).toFixed(1)}`)
      .join(' ');
    const bottom = [...pts]
      .reverse()
      .map((p) => `L ${xForHour(p.hour + 0.5).toFixed(1)} ${yForMmol(p[lowKey]!).toFixed(1)}`)
      .join(' ');
    return `${top} ${bottom} Z`;
  };

  const medianLinePath = validMedianPts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xForHour(p.hour + 0.5).toFixed(1)} ${yForMmol(p.median!).toFixed(1)}`)
    .join(' ');

  const glucosePoints = useMemo(
    () =>
      entries
        .filter((e) => typeof e.glucoseMmol === 'number')
        .slice(0, 260)
        .map((e) => {
          const d = new Date(e.timestamp);
          const hourFloat = d.getHours() + d.getMinutes() / 60;
          return {
            id: e.id,
            hourFloat,
            mmol: e.glucoseMmol!,
          };
        }),
    [entries]
  );

  const hoveredBucket = hoverHour !== null ? buckets[hoverHour] : null;
  const yTicks = glucoseAxisTicks();

  return (
    <div className="relative w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto select-none"
        role="img"
        aria-label="24-hour Ambulatory Glucose Profile"
        onMouseLeave={() => interactive && setHoverHour(null)}
        onMouseMove={(e) => {
          if (!interactive) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * width;
          const hour = Math.floor(((relX - pad.left) / plotW) * 24);
          if (hour >= 0 && hour <= 23) setHoverHour(hour);
          else setHoverHour(null);
        }}
      >
        {/* Target range band */}
        <rect
          x={pad.left}
          y={yForMmol(profile.targetHighMmol)}
          width={plotW}
          height={yForMmol(profile.targetLowMmol) - yForMmol(profile.targetHighMmol)}
          fill="var(--chart-target-band)"
        />

        {/* Horizontal gridlines */}
        {yTicks.map((tick) => {
          const y = yForMmol(tick);
          const isTarget =
            Math.abs(tick - profile.targetLowMmol) < 0.05 || Math.abs(tick - profile.targetHighMmol) < 0.05;
          return (
            <g key={tick}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={y}
                y2={y}
                stroke={isTarget ? 'var(--chart-target-stroke)' : 'var(--chart-grid)'}
                strokeWidth={isTarget ? 1 : 0.75}
                strokeDasharray={isTarget ? '4 3' : undefined}
              />
              <text
                x={pad.left - 8}
                y={y + 3.5}
                textAnchor="end"
                className="fill-slate-500 font-mono text-[10px]"
              >
                {formatGlucose(tick)}
              </text>
            </g>
          );
        })}

        {/* Hour axis */}
        {[0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => (
          <g key={h}>
            <line
              x1={xForHour(h)}
              x2={xForHour(h)}
              y1={pad.top}
              y2={pad.top + plotH}
              stroke="var(--chart-subgrid)"
              strokeWidth={0.75}
            />
            <text
              x={xForHour(h)}
              y={height - 8}
              textAnchor="middle"
              className="fill-slate-500 font-mono text-[10px]"
            >
              {String(h).padStart(2, '0')}:00
            </text>
          </g>
        ))}

        {/* 10th-90th percentile band */}
        {validOuterPts.length >= 2 && (
          <path d={buildAreaPath(validOuterPts, 'p10', 'p90')} fill="var(--chart-iqr)" fillOpacity={0.1} />
        )}

        {/* 25th-75th IQR band */}
        {validIqrPts.length >= 2 && (
          <path d={buildAreaPath(validIqrPts, 'p25', 'p75')} fill="var(--chart-iqr)" fillOpacity={0.22} />
        )}

        {/* Scatter readings */}
        {showScatter &&
          glucosePoints.map((pt) => {
            const color =
              pt.mmol < profile.targetLowMmol
                ? 'var(--chart-low)'
                : pt.mmol > profile.targetHighMmol
                  ? 'var(--chart-high)'
                  : 'var(--chart-in-range)';
            return (
              <circle
                key={pt.id}
                cx={xForHour(pt.hourFloat)}
                cy={yForMmol(pt.mmol)}
                r={2.1}
                fill={color}
                fillOpacity={0.55}
              />
            );
          })}

        {/* Median line */}
        {medianLinePath && (
          <path
            d={medianLinePath}
            fill="none"
            stroke="var(--chart-median)"
            strokeWidth={2.25}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}

        {/* Interactive hover guide */}
        {hoveredBucket && (
          <g>
            <line
              x1={xForHour(hoveredBucket.hour + 0.5)}
              x2={xForHour(hoveredBucket.hour + 0.5)}
              y1={pad.top}
              y2={pad.top + plotH}
              stroke="var(--chart-crosshair)"
              strokeWidth={1}
              strokeDasharray="2 2"
            />
            {hoveredBucket.median !== null && (
              <circle
                cx={xForHour(hoveredBucket.hour + 0.5)}
                cy={yForMmol(hoveredBucket.median)}
                r={4}
                fill="var(--chart-median)"
                stroke="var(--chart-point-stroke)"
                strokeWidth={1.5}
              />
            )}
          </g>
        )}
      </svg>

      {interactive && hoveredBucket && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs text-slate-600 font-mono tabular-nums">
          <span>
            Window: {String(hoveredBucket.hour).padStart(2, '0')}:00–
            {String(hoveredBucket.hour).padStart(2, '0')}:59
          </span>
          <span>Readings: {hoveredBucket.count}</span>
          <span>
            Median: {hoveredBucket.median !== null ? formatGlucose(hoveredBucket.median, true) : '—'}
          </span>
          <span>
            IQR (25th–75th):{' '}
            {hoveredBucket.p25 !== null && hoveredBucket.p75 !== null
              ? formatGlucoseRange(hoveredBucket.p25, hoveredBucket.p75)
              : '—'}
          </span>
        </div>
      )}
    </div>
  );
};

interface LongitudinalChartProps {
  entries: DiabetesEntry[];
  profile: PatientProfile;
  windowDays: number | 'all';
  interactive?: boolean;
}

export const LongitudinalTrendChart: React.FC<LongitudinalChartProps> = ({
  entries,
  profile,
  windowDays,
  interactive = true,
}) => {
  const [hoveredEntry, setHoveredEntry] = useState<DiabetesEntry | null>(null);

  const filtered = useMemo(() => {
    const sorted = [...entries].sort(
      (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );
    if (sorted.length === 0) return [];
    const latest = new Date(sorted[sorted.length - 1].timestamp).getTime();
    const cutoff = windowDays === 'all' ? 0 : latest - windowDays * 86400000;
    return sorted.filter((e) => new Date(e.timestamp).getTime() >= cutoff);
  }, [entries, windowDays]);

  if (filtered.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center border border-dashed border-slate-200 bg-slate-50/60 text-sm text-slate-500">
        No readings in this date range. Sync a meter, import a mobile CSV, or add an entry.
      </div>
    );
  }

  const width = 920;
  const height = 310;
  const pad = { top: 18, right: 20, bottom: 30, left: 44 };
  const plotW = width - pad.left - pad.right;
  const glucosePaneH = 190;
  const insulinTop = pad.top + glucosePaneH + 18;
  const insulinPaneH = 54;
  const yMaxMmol = 20;

  const minTs = new Date(filtered[0].timestamp).getTime();
  const maxTs = Math.max(minTs + 3600000, new Date(filtered[filtered.length - 1].timestamp).getTime());

  const xForTs = (ts: number) => pad.left + ((ts - minTs) / (maxTs - minTs)) * plotW;
  const yForMmol = (m: number) =>
    pad.top + glucosePaneH - (Math.min(yMaxMmol, Math.max(0, m)) / yMaxMmol) * glucosePaneH;

  const glucoseEntries = filtered.filter((e) => typeof e.glucoseMmol === 'number');
  const insulinEntries = filtered.filter(
    (e) => (e.bolusUnits ?? 0) > 0 || (e.basalUnits ?? 0) > 0
  );
  const maxInsulin = Math.max(
    20,
    ...insulinEntries.map((e) => (e.bolusUnits ?? 0) + (e.basalUnits ?? 0))
  );

  const glucoseLine = glucoseEntries
    .map((e, idx) => `${idx === 0 ? 'M' : 'L'} ${xForTs(new Date(e.timestamp).getTime()).toFixed(1)} ${yForMmol(e.glucoseMmol!).toFixed(1)}`)
    .join(' ');

  // 5 evenly spaced date ticks
  const dateTicks = Array.from({ length: 5 }, (_, i) => {
    const ts = minTs + ((maxTs - minTs) * i) / 4;
    const d = new Date(ts);
    const label = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
    return { ts, label };
  });

  return (
    <div className="w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className={`w-full h-auto select-none ${interactive ? 'cursor-crosshair' : ''}`}
        role="img"
        aria-label="Longitudinal Blood Glucose and Insulin Trend"
        onMouseLeave={() => interactive && setHoveredEntry(null)}
        onMouseMove={(e) => {
          if (!interactive) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * width;
          const targetTs = minTs + ((relX - pad.left) / plotW) * (maxTs - minTs);
          let closest: DiabetesEntry | null = null;
          let bestDist = Infinity;
          for (const item of filtered) {
            const dist = Math.abs(new Date(item.timestamp).getTime() - targetTs);
            if (dist < bestDist) {
              bestDist = dist;
              closest = item;
            }
          }
          setHoveredEntry(closest);
        }}
      >
        {/* Target range band */}
        <rect
          x={pad.left}
          y={yForMmol(profile.targetHighMmol)}
          width={plotW}
          height={yForMmol(profile.targetLowMmol) - yForMmol(profile.targetHighMmol)}
          fill="var(--chart-target-band)"
        />

        {/* Glucose Y-axis lines */}
        {glucoseAxisTicks().map((tick) => {
          const y = yForMmol(tick);
          const isTarget =
            Math.abs(tick - profile.targetLowMmol) < 0.05 || Math.abs(tick - profile.targetHighMmol) < 0.05;
          return (
            <g key={tick}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={y}
                y2={y}
                stroke={isTarget ? 'var(--chart-target-stroke)' : 'var(--chart-grid)'}
                strokeWidth={isTarget ? 1 : 0.75}
                strokeDasharray={isTarget ? '4 3' : undefined}
              />
              <text
                x={pad.left - 8}
                y={y + 3.5}
                textAnchor="end"
                className="fill-slate-500 font-mono text-[10px]"
              >
                {formatGlucose(tick)}
              </text>
            </g>
          );
        })}

        {/* Glucose trace */}
        {glucoseEntries.length > 1 && (
          <path
            d={glucoseLine}
            fill="none"
            stroke="var(--chart-trace)"
            strokeWidth={1.25}
          />
        )}

        {/* Glucose points */}
        {glucoseEntries.map((e) => {
          const val = e.glucoseMmol!;
          const fill =
            val < profile.targetLowMmol
              ? 'var(--chart-low)'
              : val > profile.targetHighMmol
                ? 'var(--chart-high)'
                : 'var(--chart-in-range)';
          const isHovered = hoveredEntry?.id === e.id;
          return (
            <circle
              key={e.id}
              cx={xForTs(new Date(e.timestamp).getTime())}
              cy={yForMmol(val)}
              r={isHovered ? 5 : 2.8}
              fill={fill}
              stroke={isHovered ? 'var(--chart-crosshair)' : 'var(--chart-point-stroke)'}
              strokeWidth={isHovered ? 1.5 : 0.7}
            />
          );
        })}

        {/* Insulin pane separator & baseline */}
        <line
          x1={pad.left}
          x2={width - pad.right}
          y1={insulinTop + insulinPaneH}
          y2={insulinTop + insulinPaneH}
          stroke="var(--chart-grid)"
          strokeWidth={1}
        />
        <text
          x={pad.left - 8}
          y={insulinTop + 10}
          textAnchor="end"
          className="fill-slate-400 font-mono text-[9px]"
        >
          {Math.round(maxInsulin)}U
        </text>
        <text
          x={pad.left - 8}
          y={insulinTop + insulinPaneH}
          textAnchor="end"
          className="fill-slate-400 font-mono text-[9px]"
        >
          0U
        </text>

        {/* Insulin stems (Bolus indigo, Basal teal) */}
        {insulinEntries.map((e) => {
          const x = xForTs(new Date(e.timestamp).getTime());
          const bolusH = ((e.bolusUnits ?? 0) / maxInsulin) * insulinPaneH;
          const basalH = ((e.basalUnits ?? 0) / maxInsulin) * insulinPaneH;
          return (
            <g key={`ins-${e.id}`}>
              {basalH > 0 && (
                <rect
                  x={x - 2}
                  y={insulinTop + insulinPaneH - basalH}
                  width={4}
                  height={basalH}
                  fill="var(--chart-basal)"
                  rx={1}
                />
              )}
              {bolusH > 0 && (
                <rect
                  x={x - 1.5}
                  y={insulinTop + insulinPaneH - basalH - bolusH}
                  width={3}
                  height={bolusH}
                  fill="var(--chart-bolus)"
                  rx={1}
                />
              )}
            </g>
          );
        })}

        {/* X axis date labels */}
        {dateTicks.map((t, idx) => (
          <text
            key={idx}
            x={xForTs(t.ts)}
            y={height - 8}
            textAnchor="middle"
            className="fill-slate-500 font-mono text-[10px]"
          >
            {t.label}
          </text>
        ))}

        {/* Crosshair */}
        {hoveredEntry && (
          <line
            x1={xForTs(new Date(hoveredEntry.timestamp).getTime())}
            x2={xForTs(new Date(hoveredEntry.timestamp).getTime())}
            y1={pad.top}
            y2={insulinTop + insulinPaneH}
            stroke="var(--chart-crosshair)"
            strokeWidth={1}
            strokeDasharray="2 2"
          />
        )}
      </svg>

      {/* Crosshair Readout Bar */}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
        {hoveredEntry ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums text-slate-800">
            <span className="font-semibold">{formatDateTime(hoveredEntry.timestamp)}</span>
            <span>
              BG:{' '}
              {typeof hoveredEntry.glucoseMmol === 'number'
                ? formatGlucose(hoveredEntry.glucoseMmol, true)
                : '—'}
            </span>
            <span>
              Bolus: {hoveredEntry.bolusUnits ? `${hoveredEntry.bolusUnits}U` : '—'}
            </span>
            <span>
              Basal: {hoveredEntry.basalUnits ? `${hoveredEntry.basalUnits}U` : '—'}
            </span>
            <span className="font-sans text-slate-500">
              {getMealContextLabel(hoveredEntry.mealContext)}
              {hoveredEntry.deviceName ? ` · ${hoveredEntry.deviceName}` : ''}
            </span>
          </div>
        ) : interactive ? (
          <span className="text-slate-500">
            Hover over the timeline to inspect individual glucose readings and insulin doses.
          </span>
        ) : (
          <span className="text-slate-500">
            Combined blood glucose ({glucoseUnitLabel()}) &amp; insulin doses (U)
          </span>
        )}
        <div className="flex items-center gap-4 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-xs bg-emerald-600" />
            In Range ({formatGlucoseRange(profile.targetLowMmol, profile.targetHighMmol)})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-xs bg-indigo-600" />
            Bolus (U)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-xs bg-teal-600" />
            Basal (U)
          </span>
        </div>
      </div>
    </div>
  );
};

export const TimeInRangeBreakdown: React.FC<{
  metrics: ClinicalMetrics;
  profile: PatientProfile;
}> = ({ metrics, profile }) => {
  const { tir } = metrics;
  const rows = [
    {
      label: `Very High (>${formatGlucose(MARKED_HYPER_MMOL, true)})`,
      pct: tir.veryHighPct,
      count: tir.veryHighCount,
      target: 'Target < 5%',
      colorClass: 'bg-orange-600',
    },
    {
      label: `High (above ${formatGlucose(profile.targetHighMmol)}–${formatGlucose(MARKED_HYPER_MMOL, true)})`,
      pct: tir.highPct,
      count: tir.highCount,
      target: 'Target < 25%',
      colorClass: 'bg-amber-500',
    },
    {
      label: `In Target (${formatGlucoseRange(profile.targetLowMmol, profile.targetHighMmol, true)})`,
      pct: tir.inRangePct,
      count: tir.inRangeCount,
      target: 'Target > 70%',
      colorClass: 'bg-emerald-600',
    },
    {
      label: `Low (${formatGlucose(HYPO_LEVEL_2_MMOL)}–below ${formatGlucose(profile.targetLowMmol, true)})`,
      pct: tir.lowPct,
      count: tir.lowCount,
      target: 'Target < 4%',
      colorClass: 'bg-rose-500',
    },
    {
      label: `Very Low (<${formatGlucose(HYPO_LEVEL_2_MMOL, true)})`,
      pct: tir.veryLowPct,
      count: tir.veryLowCount,
      target: 'Target < 1%',
      colorClass: 'bg-red-700',
    },
  ];

  return (
    <div className="space-y-4">
      {/* Stacked horizontal bar */}
      <div className="flex h-6 w-full overflow-hidden rounded border border-slate-200 bg-slate-100">
        {tir.veryLowPct > 0 && (
          <div
            className="bg-red-700"
            style={{ width: `${tir.veryLowPct}%` }}
            title={`Very Low: ${tir.veryLowPct}%`}
          />
        )}
        {tir.lowPct > 0 && (
          <div
            className="bg-rose-500"
            style={{ width: `${tir.lowPct}%` }}
            title={`Low: ${tir.lowPct}%`}
          />
        )}
        {tir.inRangePct > 0 && (
          <div
            className="bg-emerald-600"
            style={{ width: `${tir.inRangePct}%` }}
            title={`In Target: ${tir.inRangePct}%`}
          />
        )}
        {tir.highPct > 0 && (
          <div
            className="bg-amber-500"
            style={{ width: `${tir.highPct}%` }}
            title={`High: ${tir.highPct}%`}
          />
        )}
        {tir.veryHighPct > 0 && (
          <div
            className="bg-orange-600"
            style={{ width: `${tir.veryHighPct}%` }}
            title={`Very High: ${tir.veryHighPct}%`}
          />
        )}
      </div>

      {/* Breakdown Table */}
      <div className="divide-y divide-slate-100 text-xs">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between py-2">
            <div className="flex items-center gap-2.5 text-slate-700">
              <span className={`inline-block h-2.5 w-2.5 shrink-0 rounded-xs ${row.colorClass}`} />
              <span className="font-medium">{row.label}</span>
            </div>
            <div className="flex items-center gap-4 font-mono tabular-nums">
              <span className="text-slate-400">{row.target}</span>
              <span className="w-10 text-right text-slate-500">{row.count}</span>
              <span className="w-12 text-right font-semibold text-slate-900">
                {row.pct.toFixed(1)}%
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
