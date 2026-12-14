import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { BreakdownMode } from '../types';

const PIE_COLORS: Record<string, string> = {
  FHD: '#dac4a0',
  HD: '#b4cfab',
  SD: '#8a8275',
  '4K': '#f6bd41',
  Mixed: '#c084fc',
  hevc: '#2dd4bf',
  h264: '#38bdf8',
  vp9: '#818cf8',
  av1: '#fb7185',
  mpeg4: '#fb923c',
  '2020s': '#f6bd41',
  '2010s': '#dac4a0',
  '2000s': '#b4cfab',
  '1990s': '#e09f5a',
  '1980s': '#9a8c7a',
  Classic: '#6e6559',
};

const FALLBACK_COLORS = ['#f6bd41', '#dac4a0', '#b4cfab', '#e09f5a', '#a99f91', '#7d7467'];

export function getDecadeLabel(year: number | null): string {
  if (!year || year < 1900) return 'Unknown';
  if (year >= 2020) return '2020s';
  if (year >= 2010) return '2010s';
  if (year >= 2000) return '2000s';
  if (year >= 1990) return '1990s';
  if (year >= 1980) return '1980s';
  return 'Classic';
}

export function getBreakdownKey(
  item: { resolution: string; video_codec: string | null; year: number | null },
  mode: BreakdownMode
): string {
  if (mode === 'resolution') return item.resolution || 'Unknown';
  if (mode === 'codec') return item.video_codec || 'unknown';
  return getDecadeLabel(item.year);
}

export function getTopBreakdownKeys(
  items: { resolution: string; video_codec: string | null; year: number | null }[],
  mode: BreakdownMode
): Set<string> {
  const counts = new Map<string, number>();
  for (const item of items) {
    const key = getBreakdownKey(item, mode);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  return new Set(sorted.slice(0, 5).map(([k]) => k));
}

interface BreakdownPieProps {
  items: { resolution: string; video_codec: string | null; year: number | null }[];
  mode: BreakdownMode;
  onModeChange: (mode: BreakdownMode) => void;
  selectedSlice: string | null;
  onSelectSlice: (slice: string | null) => void;
}

export const BreakdownPieChart: React.FC<BreakdownPieProps> = ({
  items,
  mode,
  onModeChange,
  selectedSlice,
  onSelectSlice,
}) => {
  const [hovered, setHovered] = useState<string | null>(null);

  const slices = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      const key = getBreakdownKey(item, mode);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
    const top = sorted.slice(0, 5);
    const rest = sorted.slice(5);
    if (rest.length > 0) {
      top.push(['other', rest.reduce((acc, [, v]) => acc + v, 0)]);
    }
    const total = items.length || 1;
    let currentAngle = -Math.PI / 2;
    return top.map(([label, count], idx) => {
      const pct = count / total;
      const angle = pct * Math.PI * 2;
      const startAngle = currentAngle;
      const endAngle = currentAngle + angle;
      currentAngle = endAngle;
      return {
        label,
        count,
        pct,
        startAngle,
        endAngle,
        color: PIE_COLORS[label] || FALLBACK_COLORS[idx % FALLBACK_COLORS.length],
      };
    });
  }, [items, mode]);

  const cx = 68;
  const cy = 68;
  const outerR = 58;
  const innerR = 36;

  function donutPath(start: number, end: number, rOut: number, rIn: number): string {
    if (end - start >= Math.PI * 2 - 0.0001) {
      return [
        `M ${cx} ${cy - rOut}`,
        `A ${rOut} ${rOut} 0 1 1 ${cx} ${cy + rOut}`,
        `A ${rOut} ${rOut} 0 1 1 ${cx} ${cy - rOut}`,
        'Z',
        `M ${cx} ${cy - rIn}`,
        `A ${rIn} ${rIn} 0 1 0 ${cx} ${cy + rIn}`,
        `A ${rIn} ${rIn} 0 1 0 ${cx} ${cy - rIn}`,
        'Z',
      ].join(' ');
    }
    const x1 = cx + rOut * Math.cos(start);
    const y1 = cy + rOut * Math.sin(start);
    const x2 = cx + rOut * Math.cos(end);
    const y2 = cy + rOut * Math.sin(end);
    const x3 = cx + rIn * Math.cos(end);
    const y3 = cy + rIn * Math.sin(end);
    const x4 = cx + rIn * Math.cos(start);
    const y4 = cy + rIn * Math.sin(start);
    const largeArc = end - start > Math.PI ? 1 : 0;
    return `M ${x1} ${y1} A ${rOut} ${rOut} 0 ${largeArc} 1 ${x2} ${y2} L ${x3} ${y3} A ${rIn} ${rIn} 0 ${largeArc} 0 ${x4} ${y4} Z`;
  }

  const activeSlice = slices.find((s) => s.label === (hovered || selectedSlice));

  return (
    <div className="m3-card">
      <div className="m3-card-header">
        <span className="m3-card-title">Library Distribution</span>
        <div className="m3-segmented">
          {(['resolution', 'codec', 'decade'] as BreakdownMode[]).map((m) => (
            <button
              key={m}
              type="button"
              className={`m3-seg-btn ${mode === m ? 'active' : ''}`}
              onClick={() => {
                onModeChange(m);
                onSelectSlice(null);
              }}
            >
              {mode === m && <Check size={13} />}
              <span style={{ textTransform: 'capitalize' }}>{m}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="pie-body">
        <svg width="136" height="136" viewBox="0 0 136 136" style={{ flexShrink: 0 }}>
          {slices.map((s) => {
            const isSelected = selectedSlice === s.label;
            const isHovered = hovered === s.label;
            const dimmed = selectedSlice !== null && !isSelected;
            const r = isSelected || isHovered ? outerR + 3 : outerR;
            return (
              <path
                key={s.label}
                d={donutPath(s.startAngle, s.endAngle, r, innerR)}
                fill={s.color}
                fillRule="evenodd"
                stroke="var(--chart-donut-stroke)"
                strokeWidth="1.5"
                style={{ cursor: 'pointer', opacity: dimmed ? 0.3 : 1, transition: 'opacity 0.15s' }}
                onMouseEnter={() => setHovered(s.label)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => onSelectSlice(selectedSlice === s.label ? null : s.label)}
              >
                <title>{`${s.label}: ${s.count.toLocaleString()} (${(s.pct * 100).toFixed(1)}%)`}</title>
              </path>
            );
          })}
          <text x={cx} y={cy - 2} textAnchor="middle" fontSize="14" fontWeight="800" fill="var(--md-sys-color-on-surface)">
            {activeSlice ? `${(activeSlice.pct * 100).toFixed(1)}%` : items.length.toLocaleString()}
          </text>
          <text x={cx} y={cy + 14} textAnchor="middle" fontSize="10" fontWeight="600" fill="var(--md-sys-color-on-surface-variant)">
            {activeSlice ? activeSlice.label : 'ITEMS'}
          </text>
        </svg>

        <div className="pie-legend">
          {slices.map((s) => (
            <div
              key={s.label}
              className={`legend-item ${selectedSlice === s.label ? 'selected' : ''}`}
              onClick={() => onSelectSlice(selectedSlice === s.label ? null : s.label)}
            >
              <span className="legend-left">
                <span className="legend-dot" style={{ background: s.color }} />
                <span>{s.label}</span>
              </span>
              <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                {s.count.toLocaleString()} ({(s.pct * 100).toFixed(1)}%)
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

interface AreaChartProps {
  items: { added_at_ts: number; size_gb: number }[];
}

export const CumulativeSizeChart: React.FC<AreaChartProps> = ({ items }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [boxWidth, setBoxWidth] = useState(520);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const series = useMemo(() => {
    const valid = items
      .filter((i) => i.added_at_ts > 0 && i.size_gb > 0)
      .slice()
      .sort((a, b) => a.added_at_ts - b.added_at_ts);

    if (valid.length === 0) return [];

    const monthly = new Map<string, { ts: number; size: number }>();
    for (const item of valid) {
      const d = new Date(item.added_at_ts * 1000);
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      const existing = monthly.get(key);
      if (existing) {
        existing.size += item.size_gb;
      } else {
        monthly.set(key, {
          ts: Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 15) / 1000,
          size: item.size_gb,
        });
      }
    }

    let running = 0;
    return Array.from(monthly.entries()).map(([label, val]) => {
      running += val.size;
      return { label, ts: val.ts, totalGb: Math.round(running) };
    });
  }, [items]);

  const hasData = series.length > 0;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      if (el.clientWidth > 0) {
        setBoxWidth(Math.max(300, Math.floor(el.clientWidth)));
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasData]);

  const width = boxWidth;
  const height = 148;
  const padL = 52;
  const padR = 16;
  const padT = 10;
  const padB = 24;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  if (series.length === 0) {
    return (
      <div className="m3-card" style={{ justifyContent: 'center', alignItems: 'center', color: '#998f80', fontSize: 12 }}>
        No timeline data for current filter
      </div>
    );
  }

  const maxGb = Math.max(...series.map((s) => s.totalGb), 1);
  const niceStep =
    maxGb > 80000 ? 30000 : maxGb > 40000 ? 20000 : maxGb > 15000 ? 10000 : maxGb > 4000 ? 2000 : Math.ceil(maxGb / 3);
  const yMax = Math.ceil(maxGb / niceStep) * niceStep;
  const yTicks = [0, niceStep, niceStep * 2, niceStep * 3, niceStep * 4].filter((v) => v <= yMax + niceStep * 0.1);

  const minTs = series[0].ts;
  const maxTs = series[series.length - 1].ts || minTs + 1;
  const tsSpan = maxTs - minTs || 1;

  const points = series.map((s) => ({
    ...s,
    x: padL + ((s.ts - minTs) / tsSpan) * plotW,
    y: padT + plotH - (s.totalGb / yMax) * plotH,
  }));

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${padT + plotH} L ${points[0].x.toFixed(1)} ${padT + plotH} Z`;

  const minYear = new Date(minTs * 1000).getUTCFullYear();
  const maxYear = new Date(maxTs * 1000).getUTCFullYear();
  const yearTicks: { year: number; x: number }[] = [];
  for (let y = minYear; y <= maxYear; y++) {
    const yTs = Date.UTC(y, 0, 1) / 1000;
    if (yTs >= minTs && yTs <= maxTs) {
      yearTicks.push({ year: y, x: padL + ((yTs - minTs) / tsSpan) * plotW });
    }
  }

  const activePoint = hoverIdx !== null ? points[hoverIdx] : null;

  return (
    <div className="m3-card">
      <div className="m3-card-header">
        <span className="m3-card-title">Storage Growth (GB)</span>
        {activePoint && (
          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--md-sys-color-primary)' }}>
            {activePoint.label}: {activePoint.totalGb.toLocaleString()} GB
          </span>
        )}
      </div>

      <div ref={containerRef} style={{ width: '100%', flex: 1 }}>
        <svg
          width={width}
          height={height}
          style={{ display: 'block' }}
          onMouseLeave={() => setHoverIdx(null)}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = e.clientX - rect.left;
            let best = 0;
            let bestDist = Infinity;
            for (let i = 0; i < points.length; i++) {
              const d = Math.abs(points[i].x - relX);
              if (d < bestDist) {
                bestDist = d;
                best = i;
              }
            }
            setHoverIdx(best);
          }}
        >
          <defs>
            <linearGradient id="plexM3AmberGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--md-sys-color-primary)" stopOpacity="0.42" />
              <stop offset="100%" stopColor="var(--md-sys-color-primary)" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {yTicks.map((val) => {
            const y = padT + plotH - (val / yMax) * plotH;
            return (
              <g key={val}>
                <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="var(--chart-grid)" strokeDasharray="3 3" />
                <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="11" fill="var(--md-sys-color-on-surface-variant)">
                  {val >= 1000 ? `${Math.round(val / 1000)}K` : val}
                </text>
              </g>
            );
          })}

          {yearTicks.map((yt) => (
            <g key={yt.year}>
              <line x1={yt.x} y1={padT} x2={yt.x} y2={padT + plotH} stroke="var(--chart-grid)" strokeDasharray="3 3" />
              <text x={yt.x} y={height - 5} textAnchor="middle" fontSize="11" fill="var(--md-sys-color-on-surface-variant)">
                {yt.year}
              </text>
            </g>
          ))}

          <path d={areaPath} fill="url(#plexM3AmberGrad)" />
          <path d={linePath} fill="none" stroke="var(--md-sys-color-primary)" strokeWidth="2.2" />

          {activePoint && (
            <g>
              <line
                x1={activePoint.x}
                y1={padT}
                x2={activePoint.x}
                y2={padT + plotH}
                stroke="var(--md-sys-color-primary)"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
              <circle cx={activePoint.x} cy={activePoint.y} r="4.5" fill="var(--md-sys-color-primary)" stroke="var(--chart-stroke-bg)" strokeWidth="1.5" />
            </g>
          )}
        </svg>
      </div>
    </div>
  );
};
