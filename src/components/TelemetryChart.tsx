import React, { useMemo, useState } from 'react';
import { formatShortTime } from '../lib/telemetry';
import type { HistoryPoint, Thresholds } from '../lib/types';

interface TelemetryChartProps {
  points: HistoryPoint[];
  thresholds: Thresholds;
  activeHumMin: number;
  activeHumMax: number;
  rangeHours: number;
  onRangeChange: (hours: number) => void;
}

const WIDTH = 820;
const HEIGHT = 270;
const PAD = { top: 22, right: 54, bottom: 34, left: 54 };

export const TelemetryChart: React.FC<TelemetryChartProps> = ({
  points,
  thresholds,
  activeHumMin,
  activeHumMax,
  rangeHours,
  onRangeChange,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const chart = useMemo(() => {
    const innerW = WIDTH - PAD.left - PAD.right;
    const innerH = HEIGHT - PAD.top - PAD.bottom;

    if (points.length === 0) {
      return null;
    }

    const temps = points.filter((p) => p.sensorOk).map((p) => p.temp);
    const minT = Math.min(thresholds.tempMin - 0.8, ...(temps.length ? temps : [36.5]));
    const maxT = Math.max(thresholds.tempMax + 0.9, ...(temps.length ? temps : [38.8]));

    const minH = Math.max(0, Math.min(activeHumMin - 12, ...points.map((p) => p.hum)));
    const maxH = Math.min(100, Math.max(activeHumMax + 12, ...points.map((p) => p.hum)));

    const tStart = points[0].ts;
    const tEnd = Math.max(tStart + 1, points[points.length - 1].ts);

    const xOf = (ts: number) => PAD.left + ((ts - tStart) / (tEnd - tStart)) * innerW;
    const yTemp = (v: number) => PAD.top + (1 - (v - minT) / Math.max(0.1, maxT - minT)) * innerH;
    const yHum = (v: number) => PAD.top + (1 - (v - minH) / Math.max(1, maxH - minH)) * innerH;

    const tempPath = points
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${xOf(p.ts).toFixed(1)} ${yTemp(p.sensorOk ? p.temp : thresholds.tempTarget).toFixed(1)}`)
      .join(' ');

    const humPath = points
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${xOf(p.ts).toFixed(1)} ${yHum(p.hum).toFixed(1)}`)
      .join(' ');

    const tempArea = `${tempPath} L ${xOf(points[points.length - 1].ts).toFixed(1)} ${(PAD.top + innerH).toFixed(1)} L ${xOf(points[0].ts).toFixed(1)} ${(PAD.top + innerH).toFixed(1)} Z`;

    const tickCount = 5;
    const xTicks = Array.from({ length: tickCount }, (_, i) => {
      const idx = Math.min(points.length - 1, Math.round((i / (tickCount - 1)) * (points.length - 1)));
      return { x: xOf(points[idx].ts), label: formatShortTime(points[idx].ts) };
    });

    const yTempTicks = [minT, thresholds.tempMin, thresholds.tempTarget, thresholds.tempMax, maxT];
    const yHumTicks = [minH, activeHumMin, activeHumMax, maxH];

    return {
      innerW,
      innerH,
      minT,
      maxT,
      minH,
      maxH,
      xOf,
      yTemp,
      yHum,
      tempPath,
      humPath,
      tempArea,
      xTicks,
      yTempTicks,
      yHumTicks,
    };
  }, [points, thresholds, activeHumMin, activeHumMax]);

  const activePoint = hoverIdx !== null && points[hoverIdx] ? points[hoverIdx] : null;

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!chart || points.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * WIDTH;
    const clamped = Math.max(PAD.left, Math.min(WIDTH - PAD.right, relX));
    const ratio = (clamped - PAD.left) / chart.innerW;
    const idx = Math.max(0, Math.min(points.length - 1, Math.round(ratio * (points.length - 1))));
    setHoverIdx(idx);
  };

  return (
    <section
      aria-label="منحنى الحرارة والرطوبة"
      className="rounded-lg border border-[#8C5A32]/50 bg-[#0F2E22] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#8C5A32]/30 pb-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#D4AF37]">
            منحنى الحرارة والرطوبة
          </h2>
          <p className="mt-1 text-xs text-[#B6C5BC]">
            خطوط مرجعية متقطعة للحدود المثالية{' '}
            <span className="font-mono text-[#E5C86B]" dir="ltr">
              ({thresholds.tempMin.toFixed(1)}–{thresholds.tempMax.toFixed(1)}°C · {activeHumMin}–{activeHumMax}%)
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-4 text-xs text-[#B6C5BC]">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="h-0.5 w-4 bg-[#D4AF37]" aria-hidden="true" />
              الحرارة (°C)
            </span>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="h-0.5 w-4 bg-[#4CC38A]" aria-hidden="true" />
              الرطوبة (%)
            </span>
          </div>

          <div
            className="inline-flex items-center rounded-md border border-[#8C5A32]/50 bg-[#0B1D16] p-1"
            role="tablist"
            aria-label="النطاق الزمني للمنحنى"
          >
            {[
              { hours: 6, label: '6 ساعات' },
              { hours: 24, label: '24 ساعة' },
              { hours: 48, label: '48 ساعة' },
            ].map((opt) => (
              <button
                key={opt.hours}
                type="button"
                role="tab"
                aria-selected={rangeHours === opt.hours}
                onClick={() => onRangeChange(opt.hours)}
                className={`rounded px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  rangeHours === opt.hours
                    ? 'bg-[#D4AF37] text-[#0B1D16]'
                    : 'text-[#B6C5BC] hover:text-[#F3EFE6]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {!chart ? (
        <div className="flex h-60 items-center justify-center text-sm text-[#B6C5BC]">
          لا توجد نقاط تاريخية مسجّلة ضمن هذا النطاق بعد.
        </div>
      ) : (
        <div className="relative mt-4" dir="ltr">
          <svg
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            className="h-auto w-full cursor-crosshair select-none"
            role="img"
            aria-label={`رسم بياني للحرارة والرطوبة خلال آخر ${rangeHours} ساعة`}
            onMouseMove={handleMouseMove}
            onMouseLeave={() => setHoverIdx(null)}
          >
            <defs>
              <linearGradient id="tempGoldFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#D4AF37" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#D4AF37" stopOpacity="0" />
              </linearGradient>
            </defs>

            {/* Ideal temperature reference band */}
            <rect
              x={PAD.left}
              y={chart.yTemp(thresholds.tempMax)}
              width={chart.innerW}
              height={Math.max(2, chart.yTemp(thresholds.tempMin) - chart.yTemp(thresholds.tempMax))}
              fill="#D4AF37"
              fillOpacity="0.06"
            />

            {/* Reference threshold dashed lines */}
            <line
              x1={PAD.left}
              y1={chart.yTemp(thresholds.tempMax)}
              x2={WIDTH - PAD.right}
              y2={chart.yTemp(thresholds.tempMax)}
              stroke="#D4AF37"
              strokeOpacity="0.5"
              strokeDasharray="4 4"
            />
            <line
              x1={PAD.left}
              y1={chart.yTemp(thresholds.tempMin)}
              x2={WIDTH - PAD.right}
              y2={chart.yTemp(thresholds.tempMin)}
              stroke="#D4AF37"
              strokeOpacity="0.5"
              strokeDasharray="4 4"
            />

            {/* Subtle horizontal grid */}
            {chart.yTempTicks.map((t, idx) => (
              <line
                key={idx}
                x1={PAD.left}
                y1={chart.yTemp(t)}
                x2={WIDTH - PAD.right}
                y2={chart.yTemp(t)}
                stroke="#8C5A32"
                strokeOpacity="0.16"
              />
            ))}

            {/* Curves */}
            <path d={chart.tempArea} fill="url(#tempGoldFill)" />
            <path
              d={chart.humPath}
              fill="none"
              stroke="#4CC38A"
              strokeWidth="2"
              strokeLinejoin="round"
              strokeOpacity="0.9"
            />
            <path
              d={chart.tempPath}
              fill="none"
              stroke="#D4AF37"
              strokeWidth="2.4"
              strokeLinejoin="round"
            />

            {/* Left Y-axis: Temperature */}
            {chart.yTempTicks.map((t, idx) => (
              <text
                key={`tl-${idx}`}
                x={PAD.left - 8}
                y={chart.yTemp(t) + 4}
                textAnchor="end"
                className="fill-[#D4AF37] font-mono text-[10px]"
              >
                {t.toFixed(1)}°
              </text>
            ))}

            {/* Right Y-axis: Humidity */}
            {chart.yHumTicks.map((h, idx) => (
              <text
                key={`hr-${idx}`}
                x={WIDTH - PAD.right + 8}
                y={chart.yHum(h) + 4}
                textAnchor="start"
                className="fill-[#4CC38A] font-mono text-[10px]"
              >
                {Math.round(h)}%
              </text>
            ))}

            {/* X-axis timestamps */}
            {chart.xTicks.map((tk, idx) => (
              <text
                key={`xt-${idx}`}
                x={tk.x}
                y={HEIGHT - 10}
                textAnchor="middle"
                className="fill-[#8CA094] font-mono text-[10px]"
              >
                {tk.label}
              </text>
            ))}

            {/* Hover crosshair */}
            {activePoint && (
              <g>
                <line
                  x1={chart.xOf(activePoint.ts)}
                  y1={PAD.top}
                  x2={chart.xOf(activePoint.ts)}
                  y2={HEIGHT - PAD.bottom}
                  stroke="#F3EFE6"
                  strokeOpacity="0.35"
                  strokeDasharray="3 3"
                />
                <circle
                  cx={chart.xOf(activePoint.ts)}
                  cy={chart.yTemp(activePoint.sensorOk ? activePoint.temp : thresholds.tempTarget)}
                  r="4.5"
                  fill="#D4AF37"
                  stroke="#0B1D16"
                  strokeWidth="2"
                />
                <circle
                  cx={chart.xOf(activePoint.ts)}
                  cy={chart.yHum(activePoint.hum)}
                  r="4"
                  fill="#4CC38A"
                  stroke="#0B1D16"
                  strokeWidth="2"
                />
              </g>
            )}
          </svg>

          {activePoint && (
            <div
              dir="rtl"
              className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#8C5A32]/50 bg-[#0B1D16] px-4 py-2 text-xs text-[#F3EFE6]"
            >
              <span className="font-mono tabular-nums text-[#B6C5BC]" dir="ltr">
                {new Date(activePoint.ts).toLocaleString('en-GB', {
                  day: '2-digit',
                  month: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: false,
                })}
              </span>
              <div className="flex flex-wrap items-center gap-4 tabular-nums">
                <span className="text-[#D4AF37]">
                  الحرارة: <strong className="font-mono" dir="ltr">{activePoint.sensorOk ? `${activePoint.temp.toFixed(2)} °C` : 'عطل'}</strong>
                </span>
                <span className="text-[#4CC38A]">
                  الرطوبة: <strong className="font-mono" dir="ltr">{activePoint.hum.toFixed(1)} %</strong>
                </span>
                <span className="text-[#B6C5BC]">
                  السخان: {activePoint.heaterOn ? 'يعمل' : 'متوقف'} · التقليب: {activePoint.turnerOn ? 'نشط' : 'متوقف'}
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
