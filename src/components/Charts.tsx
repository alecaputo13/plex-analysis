import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { BreakdownMode } from '../types';
import { formatCodec } from '../utils/codec';
import { RollingNumber } from './RollingNumber';

const PIE_COLORS: Record<string, string> = {
  // Modern RPG tiers: SD (Pewter) -> Mixed (Jade) -> HD (Cerulean) -> FHD (Orchid) -> 4K (Sunset Tangerine)
  '4K': '#ff8a4c',
  FHD: '#b78bfa',
  HD: '#5ea8ff',
  Mixed: '#4fd18b',
  SD: '#8e95a2',
  // Codec tiers: MPEG4/other (Pewter) -> Mixed (Jade) -> H264 (Cerulean) -> H265/AV1/VP9 (Sunset/Ember/Honey Orange)
  H265: '#ff8a4c',
  hevc: '#ff8a4c',
  AV1: '#e8683c',
  av1: '#e8683c',
  VP9: '#f4b254',
  vp9: '#f4b254',
  H264: '#5ea8ff',
  h264: '#5ea8ff',
  mixed: '#4fd18b',
  MPEG4: '#8e95a2',
  mpeg4: '#8e95a2',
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
  if (mode === 'codec') return item.video_codec ? formatCodec(item.video_codec) : 'unknown';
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
  const donutR = 47;
  const donutStroke = 22;
  const circumference = 2 * Math.PI * donutR;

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
              <span className="m3-seg-check" aria-hidden="true">
                <Check size={13} />
              </span>
              <span style={{ textTransform: 'capitalize' }}>{m}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="pie-body">
        <div className="pie-svg-wrap">
          <svg width="136" height="136" viewBox="0 0 136 136" style={{ flexShrink: 0, overflow: 'visible' }}>
            <g transform={`rotate(-90 ${cx} ${cy})`}>
              {Array.from({ length: 6 }, (_, idx) => {
                const s = slices[idx];
                if (!s) {
                  return (
                    <circle
                      key={idx}
                      className="pie-slice-arc"
                      cx={cx}
                      cy={cy}
                      r={donutR}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={donutStroke}
                      strokeDasharray={`0 ${circumference.toFixed(2)}`}
                      strokeDashoffset={(-circumference).toFixed(2)}
                      style={{ pointerEvents: 'none', opacity: 0 }}
                    />
                  );
                }
                const isSelected = selectedSlice === s.label;
                const isHovered = hovered === s.label;
                const dimmed = selectedSlice !== null && !isSelected;
                const rawLen = s.pct * circumference;
                const halfGap = slices.length > 1 ? Math.min(0.8, rawLen * 0.25) : 0;
                const segLen = Math.max(0.8, rawLen - halfGap * 2);
                const startFrac = (s.startAngle + Math.PI / 2) / (Math.PI * 2);
                const dashOffset = -(startFrac * circumference + halfGap);
                return (
                  <circle
                    key={idx}
                    className="pie-slice-arc"
                    cx={cx}
                    cy={cy}
                    r={donutR}
                    fill="none"
                    stroke={s.color}
                    strokeWidth={isSelected || isHovered ? donutStroke + 4 : donutStroke}
                    strokeDasharray={`${segLen.toFixed(2)} ${circumference.toFixed(2)}`}
                    strokeDashoffset={dashOffset.toFixed(2)}
                    style={{ cursor: 'pointer', opacity: dimmed ? 0.3 : 1 }}
                    onMouseEnter={() => setHovered(s.label)}
                    onMouseLeave={() => setHovered(null)}
                    onClick={() => onSelectSlice(selectedSlice === s.label ? null : s.label)}
                  >
                    <title>{`${s.label}: ${s.count.toLocaleString()} (${(s.pct * 100).toFixed(1)}%)`}</title>
                  </circle>
                );
              })}
            </g>
          </svg>
          <div className="pie-center-label">
            <div className="pie-center-value">
              <RollingNumber value={activeSlice ? `${(activeSlice.pct * 100).toFixed(1)}%` : items.length.toLocaleString()} />
            </div>
            <div className="pie-center-sub">{activeSlice ? activeSlice.label : 'ITEMS'}</div>
          </div>
        </div>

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
  const [wasHovering, setWasHovering] = useState(false);
  const lastCoordsRef = useRef<{ x: number; y: number }>({ x: 52, y: 124 });

  const series = useMemo(() => {
    const monthly = new Map<number, number>();
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.added_at_ts <= 0 || item.size_gb <= 0) continue;
      const d = new Date(item.added_at_ts * 1000);
      const ym = d.getUTCFullYear() * 12 + d.getUTCMonth();
      monthly.set(ym, (monthly.get(ym) || 0) + item.size_gb);
    }

    if (monthly.size === 0) return [];

    const sortedMonths = Array.from(monthly.entries()).sort((a, b) => a[0] - b[0]);
    let running = 0;
    return sortedMonths.map(([ym, size]) => {
      const year = Math.floor(ym / 12);
      const month = ym % 12;
      running += size;
      return {
        label: `${year}-${String(month + 1).padStart(2, '0')}`,
        ts: Date.UTC(year, month, 15) / 1000,
        totalGb: Math.round(running),
      };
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

  const maxGb = series.length ? Math.max(...series.map((s) => s.totalGb), 1) : 1;
  const niceStep =
    maxGb > 80000 ? 30000 : maxGb > 40000 ? 20000 : maxGb > 15000 ? 10000 : maxGb > 4000 ? 2000 : Math.ceil(maxGb / 3);
  const yMax = Math.ceil(maxGb / niceStep) * niceStep;
  const yTicks = [0, niceStep, niceStep * 2, niceStep * 3, niceStep * 4].filter((v) => v <= yMax + niceStep * 0.1);

  const minTs = series[0]?.ts ?? 0;
  const maxTs = (series[series.length - 1]?.ts ?? 0) || minTs + 1;
  const tsSpan = maxTs - minTs || 1;

  const points = useMemo(
    () =>
      series.map((s) => ({
        ...s,
        x: padL + ((s.ts - minTs) / tsSpan) * plotW,
        y: padT + plotH - (s.totalGb / yMax) * plotH,
      })),
    [series, minTs, tsSpan, plotW, yMax, plotH]
  );

  // Resample to fixed 48 control points so the area & line morph smoothly when filtering
  const SAMPLES = 48;
  const targetYs = useMemo(() => {
    const baseY = padT + plotH;
    if (points.length === 0) return Array(SAMPLES).fill(baseY);
    if (points.length === 1) return Array(SAMPLES).fill(points[0].y);
    const out: number[] = [];
    for (let i = 0; i < SAMPLES; i++) {
      const targetX = padL + (i / (SAMPLES - 1)) * plotW;
      let j = 0;
      while (j < points.length - 2 && points[j + 1].x < targetX) j++;
      const p0 = points[j];
      const p1 = points[j + 1];
      const segDx = p1.x - p0.x || 1;
      const t = Math.max(0, Math.min(1, (targetX - p0.x) / segDx));
      out.push(p0.y + (p1.y - p0.y) * t);
    }
    return out;
  }, [points, plotW, plotH]);

  const [renderedYs, setRenderedYs] = useState<number[]>(targetYs);
  const renderedYsRef = useRef<number[]>(targetYs);

  useEffect(() => {
    const animOff =
      typeof document !== 'undefined' &&
      (document.documentElement.getAttribute('data-animations') === 'off' ||
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    if (animOff || renderedYsRef.current.length !== targetYs.length) {
      renderedYsRef.current = targetYs;
      setRenderedYs(targetYs);
      return;
    }
    const startYs = renderedYsRef.current.slice();
    const startTime = performance.now();
    // M3 Expressive Default Spatial spring (damping = 0.8, stiffness = 380)
    const duration = 380;
    const zeta = 0.8;
    const w0 = Math.sqrt(380);
    const wd = w0 * Math.sqrt(1 - zeta * zeta);
    const ratio = zeta / Math.sqrt(1 - zeta * zeta);
    let rafId = 0;

    const tick = (now: number) => {
      const elapsedMs = now - startTime;
      const done = elapsedMs >= duration;
      const t = Math.min(elapsedMs, duration) / 1000;
      const spring = done
        ? 1
        : 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + ratio * Math.sin(wd * t));
      const next = new Array<number>(targetYs.length);
      for (let i = 0; i < targetYs.length; i++) {
        next[i] = startYs[i] + (targetYs[i] - startYs[i]) * spring;
      }
      renderedYsRef.current = next;
      setRenderedYs(next);
      if (!done) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [targetYs]);

  if (series.length === 0) {
    return (
      <div className="m3-card" style={{ justifyContent: 'center', alignItems: 'center', color: '#998f80', fontSize: 12 }}>
        No timeline data for current filter
      </div>
    );
  }

  const sampledCoords = renderedYs.map((y, i) => ({
    x: padL + (i / (SAMPLES - 1)) * plotW,
    y,
  }));

  const linePath = sampledCoords.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${(padL + plotW).toFixed(1)} ${padT + plotH} L ${padL.toFixed(1)} ${padT + plotH} Z`;

  const minYear = new Date(minTs * 1000).getUTCFullYear();
  const maxYear = new Date(maxTs * 1000).getUTCFullYear();
  const yearTicks: { year: number; x: number }[] = [];
  for (let y = minYear; y <= maxYear; y++) {
    const yTs = Date.UTC(y, 0, 1) / 1000;
    if (yTs >= minTs && yTs <= maxTs) {
      yearTicks.push({ year: y, x: padL + ((yTs - minTs) / tsSpan) * plotW });
    }
  }

  const activePoint = hoverIdx !== null ? points[hoverIdx] ?? null : null;
  if (activePoint) {
    lastCoordsRef.current = { x: activePoint.x, y: activePoint.y };
  }
  const crosshairX = activePoint ? activePoint.x : lastCoordsRef.current.x;
  const crosshairY = activePoint ? activePoint.y : lastCoordsRef.current.y;

  return (
    <div className="m3-card">
      <div className="m3-card-header">
        <span className="m3-card-title">Storage Growth (GB)</span>
        {activePoint && (
          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--md-sys-color-primary)', fontVariantNumeric: 'tabular-nums' }}>
            {activePoint.label}: {activePoint.totalGb.toLocaleString()} GB
          </span>
        )}
      </div>

      <div ref={containerRef} style={{ width: '100%', flex: 1 }}>
        <svg
          width={width}
          height={height}
          style={{ display: 'block' }}
          onMouseLeave={() => {
            setHoverIdx(null);
            setWasHovering(false);
          }}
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
            if (hoverIdx !== best) {
              if (hoverIdx !== null && !wasHovering) setWasHovering(true);
              setHoverIdx(best);
            }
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

          <g
            className={`chart-crosshair ${activePoint ? 'visible' : ''} ${wasHovering ? 'glide' : ''}`}
            style={{ pointerEvents: 'none' }}
          >
            <g className="chart-crosshair-line" style={{ transform: `translateX(${crosshairX.toFixed(1)}px)` }}>
              <line
                x1={0}
                y1={padT}
                x2={0}
                y2={padT + plotH}
                stroke="var(--md-sys-color-primary)"
                strokeWidth="1.2"
                strokeDasharray="2 2"
              />
            </g>
            <g
              className="chart-crosshair-dot"
              style={{ transform: `translate(${crosshairX.toFixed(1)}px, ${crosshairY.toFixed(1)}px)` }}
            >
              <circle
                cx={0}
                cy={0}
                r="4.5"
                fill="var(--md-sys-color-primary)"
                stroke="var(--chart-stroke-bg)"
                strokeWidth="1.5"
              />
            </g>
          </g>
        </svg>
      </div>
    </div>
  );
};
