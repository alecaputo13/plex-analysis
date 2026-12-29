import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, Check, ChevronRight, ExternalLink, EyeOff, Gauge, HardDrive, Layers, ListVideo } from 'lucide-react';
import { EpisodeRow, MediaStreamRow, ShowSeasonAnalytics, TvShowRow } from '../types';
import { buildPlexUrl } from '../utils/plex';
import { formatCodec } from '../utils/codec';
import { describeEpisodeIssues, describeSeasonDiagnostics, describeShowIssues } from '../utils/diagnostics';
import { fetchMediaTracks, fetchShowAnalytics } from '../utils/dataClient';
import { AuthUser, MediaNote, UserProfile } from '../utils/firebase';
import { NotesSection } from './NotesSection';

interface ShowAnalyticsViewProps {
  show: TvShowRow;
  plexServerId: string;
  hideEpisodeNames: boolean;
  onHideEpisodeNamesChange: (value: boolean) => void;
  onBack: () => void;
  backMode?: 'close' | 'back';
  notes: MediaNote[];
  user: AuthUser | null;
  canWriteNotes: boolean;
  allProfiles: UserProfile[];
  notificationBell?: React.ReactNode;
}

const CODEC_COLORS: Record<string, string> = {
  hevc: '#ff8a4c',
  av1: '#e8683c',
  vp9: '#f4b254',
  h264: '#5ea8ff',
  mpeg4: '#8e95a2',
};

const QUALITY_COLORS: Record<string, string> = {
  '4K': '#ff8a4c',
  FHD: '#b78bfa',
  HD: '#5ea8ff',
  SD: '#8e95a2',
};
const QUALITY_ORDER = ['SD', 'HD', 'FHD', '4K'];

function formatSizeGb(gb: number): string {
  if (gb < 1) return `${Math.round(gb * 1024)} MB`;
  return `${gb.toFixed(2)} GB`;
}

function makeNiceTicks(maxVal: number, count = 4): { ticks: number[]; niceMax: number } {
  if (maxVal <= 0) return { ticks: [0], niceMax: 1 };
  const rawStep = maxVal / (count - 1);
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  const niceNorm = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  const step = niceNorm * mag;
  const niceMax = Math.ceil(maxVal / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= niceMax + step * 0.001; v += step) {
    ticks.push(Math.round(v * 100) / 100);
  }
  return { ticks, niceMax };
}

export const ShowAnalyticsView: React.FC<ShowAnalyticsViewProps> = ({
  show,
  plexServerId,
  hideEpisodeNames,
  onHideEpisodeNamesChange,
  onBack,
  backMode = 'close',
  notes,
  user,
  canWriteNotes,
  allProfiles,
  notificationBell,
}) => {
  const [seasons, setSeasons] = useState<ShowSeasonAnalytics[]>([]);
  const [episodes, setEpisodes] = useState<EpisodeRow[]>([]);
  const [expandedSeason, setExpandedSeason] = useState<number | null>(null);
  const [renderedSeasons, setRenderedSeasons] = useState<Set<number>>(() => new Set());
  const [expandedEpId, setExpandedEpId] = useState<number | null>(null);
  const [renderedEpId, setRenderedEpId] = useState<number | null>(null);
  const matrixHeadRef = useRef<HTMLTableSectionElement>(null);
  const [matrixHeadH, setMatrixHeadH] = useState(46);

  if (expandedSeason !== null && !renderedSeasons.has(expandedSeason)) {
    const next = new Set(renderedSeasons);
    next.add(expandedSeason);
    setRenderedSeasons(next);
  }
  if (expandedEpId !== null && renderedEpId !== expandedEpId) {
    setRenderedEpId(expandedEpId);
  }

  useEffect(() => {
    const closing: number[] = [];
    for (const sNum of renderedSeasons) {
      if (sNum !== expandedSeason) closing.push(sNum);
    }
    if (closing.length === 0) return;
    const animOff =
      document.documentElement.getAttribute('data-animations') === 'off' ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (animOff) {
      setRenderedSeasons(expandedSeason !== null ? new Set([expandedSeason]) : new Set());
      return;
    }
    const timer = window.setTimeout(() => {
      setRenderedSeasons((prev) => {
        const next = new Set(prev);
        for (const sNum of closing) {
          if (sNum !== expandedSeason) next.delete(sNum);
        }
        return next;
      });
    }, 260);
    return () => window.clearTimeout(timer);
  }, [expandedSeason, renderedSeasons]);

  useEffect(() => {
    if (expandedEpId === null && renderedEpId !== null) {
      const animOff =
        document.documentElement.getAttribute('data-animations') === 'off' ||
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (animOff) {
        setRenderedEpId(null);
        return;
      }
      const timer = window.setTimeout(() => {
        setRenderedEpId(null);
      }, 200);
      return () => window.clearTimeout(timer);
    }
  }, [expandedEpId, renderedEpId]);
  const [epTracks, setEpTracks] = useState<MediaStreamRow[]>([]);
  const [hoveredSeason, setHoveredSeason] = useState<ShowSeasonAnalytics | null>(null);
  const [barMode, setBarMode] = useState<'codec' | 'quality'>('codec');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const el = matrixHeadRef.current;
    if (!el) return;
    const measure = () => {
      const h = el.getBoundingClientRect().height;
      if (h > 0) setMatrixHeadH(Math.floor(h));
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
  }, [loading, seasons.length]);
  const chartBodyRef = useRef<HTMLDivElement>(null);
  const [chartHeight, setChartHeight] = useState(210);
  const [chartWidth, setChartWidth] = useState(520);

  useEffect(() => {
    const el = chartBodyRef.current;
    if (!el) return;
    const update = () => {
      const h = Math.max(180, Math.floor(el.clientHeight) - 2);
      const w = Math.max(360, Math.floor(el.clientWidth));
      setChartHeight((prev) => (Math.abs(prev - h) >= 2 ? h : prev));
      setChartWidth((prev) => (Math.abs(prev - w) >= 2 ? w : prev));
    };
    update();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [loading]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchShowAnalytics(show.metadata_id)
      .then((res) => {
        if (!active) return;
        setSeasons(res.seasons || []);
        setEpisodes(res.episodes || []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [show.metadata_id]);

  function toggleEpTracks(ep: EpisodeRow) {
    if (expandedEpId === ep.metadata_id) {
      setExpandedEpId(null);
      return;
    }
    setExpandedEpId(ep.metadata_id);
    if (ep.tracks && ep.tracks.length > 0) {
      setEpTracks(ep.tracks);
      return;
    }
    setEpTracks([]);
    fetchMediaTracks(ep.metadata_id).then((tracks) => setEpTracks(tracks));
  }

  const matrixCols = useMemo(() => {
    const colMap = new Map<string, { track_type: 'video' | 'audio' | 'subtitle'; language: string | null; forced: number }>();
    for (const s of seasons) {
      for (const st of s.streams) {
        if (st.track_type === 'video') {
          const key = 'video|null|0';
          if (!colMap.has(key)) {
            colMap.set(key, { track_type: 'video', language: null, forced: 0 });
          }
          continue;
        }
        const key = `${st.track_type}|${st.language || 'null'}|${st.forced}`;
        if (!colMap.has(key)) {
          colMap.set(key, { track_type: st.track_type, language: st.language, forced: st.forced });
        }
      }
    }
    const order = { video: 0, audio: 1, subtitle: 2 };
    return Array.from(colMap.entries())
      .sort((a, b) => {
        const typeDiff = order[a[1].track_type] - order[b[1].track_type];
        if (typeDiff !== 0) return typeDiff;
        const langDiff = (a[1].language || '').localeCompare(b[1].language || '');
        if (langDiff !== 0) return langDiff;
        return a[1].forced - b[1].forced;
      })
      .map(([key, val]) => ({ key, ...val }));
  }, [seasons]);

  const allCodecs = useMemo(() => {
    const set = new Set<string>();
    for (const s of seasons) {
      Object.keys(s.codecs).forEach((c) => set.add(c));
    }
    return Array.from(set);
  }, [seasons]);

  const { seasonQualityCounts, allQualities } = useMemo(() => {
    const bySeason = new Map<number, Record<string, number>>();
    const present = new Set<string>();
    for (const ep of episodes) {
      const q = ep.resolution || 'SD';
      present.add(q);
      let rec = bySeason.get(ep.season_num);
      if (!rec) {
        rec = {};
        bySeason.set(ep.season_num, rec);
      }
      rec[q] = (rec[q] || 0) + 1;
    }
    const ordered = QUALITY_ORDER.filter((q) => present.has(q));
    for (const q of present) {
      if (!ordered.includes(q)) ordered.push(q);
    }
    return { seasonQualityCounts: bySeason, allQualities: ordered };
  }, [episodes]);

  const { episodesBySeason, seasonDiagnosticsMap } = useMemo(() => {
    const bySeason = new Map<number, EpisodeRow[]>();
    for (const ep of episodes) {
      let arr = bySeason.get(ep.season_num);
      if (!arr) {
        arr = [];
        bySeason.set(ep.season_num, arr);
      }
      arr.push(ep);
    }
    const diagMap = new Map<number, ReturnType<typeof describeSeasonDiagnostics>>();
    for (const s of seasons) {
      diagMap.set(s.season_num, describeSeasonDiagnostics(s, bySeason.get(s.season_num) || [], show));
    }
    return { episodesBySeason: bySeason, seasonDiagnosticsMap: diagMap };
  }, [seasons, episodes, show]);

  const epsScale = useMemo(() => makeNiceTicks(Math.max(...seasons.map((s) => s.episodes), 1), 4), [seasons]);
  const sizeScale = useMemo(() => makeNiceTicks(Math.max(...seasons.map((s) => s.size_gb), 1), 4), [seasons]);
  const avgScale = useMemo(() => makeNiceTicks(Math.max(...seasons.map((s) => s.avg_ep_gb), 0.5), 4), [seasons]);

  // Stretch slots evenly across full chart width when seasons fit; scroll horizontally for many seasons
  const padL = 56;
  const padR = 58;
  const padT = 14;
  const padB = 30;
  const minSlotW = 40;
  const seasonCount = Math.max(1, seasons.length);
  const plotH = Math.max(80, chartHeight - padT - padB);
  const naturalWidth = padL + padR + seasonCount * minSlotW;
  const svgWidth = Math.max(chartWidth, naturalWidth);
  const slotW = (svgWidth - padL - padR) / seasonCount;
  const barW = Math.min(36, Math.max(20, Math.floor(slotW * 0.58)));
  const maxTitleChars = useMemo(
    () => episodes.reduce((max, ep) => Math.max(max, (ep.title || '').length), 14),
    [episodes]
  );
  const titleColWidth = hideEpisodeNames
    ? 220
    : Math.min(460, Math.max(320, Math.ceil(maxTitleChars * 6.8 + 175)));
  const matrixMinWidth = titleColWidth + matrixCols.length * 84;
  // Keep an even 50/50 split when both sides have plenty of room; expand the matrix only when
  // needed for many tracks or long episode titles, while keeping at least 560px for the right charts
  const matrixColWidth = `minmax(0, max(50%, min(${matrixMinWidth + 24}px, calc(100% - 560px))))`;

  return (
    <div className="show-analytics-view">
      <div className="show-header-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <button type="button" className="m3-tonal-btn" onClick={onBack}>
            {backMode === 'back' ? (
              <>
                <ArrowLeft size={16} />
                Back
              </>
            ) : (
              <>
                <ArrowDown size={16} />
                Close
              </>
            )}
          </button>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1 className="m3-page-title" style={{ fontSize: 24 }}>
                {show.title}
              </h1>
              {show.year && (
                <span
                  style={{
                    fontSize: 13,
                    fontWeight: 600,
                    color: 'var(--md-sys-color-on-surface-variant)',
                    background: 'var(--md-sys-color-surface-container-high)',
                    border: '1px solid var(--md-sys-color-outline-variant)',
                    borderRadius: 999,
                    padding: '2px 10px',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {show.year}
                </span>
              )}
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--md-sys-color-on-surface-variant)', marginTop: 2 }}>
              {show.folder || 'No folder'} · Added {show.added_at}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              cursor: 'pointer',
              userSelect: 'none',
            }}
            title="Hide episode titles to avoid spoilers (synced with Settings)"
            onClick={() => onHideEpisodeNamesChange(!hideEpisodeNames)}
          >
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12.5,
                fontWeight: 600,
                color: 'var(--md-sys-color-on-surface-variant)',
              }}
            >
              <EyeOff size={14} style={{ color: hideEpisodeNames ? 'var(--md-sys-color-primary)' : 'currentColor' }} />
              <span>Hide Episode Names</span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={hideEpisodeNames}
              aria-label="Hide Episode Names"
              onClick={(e) => {
                e.stopPropagation();
                onHideEpisodeNamesChange(!hideEpisodeNames);
              }}
              style={{
                width: 44,
                height: 26,
                borderRadius: 999,
                border: hideEpisodeNames
                  ? '2px solid var(--md-sys-color-primary)'
                  : '2px solid var(--md-sys-color-outline)',
                background: hideEpisodeNames
                  ? 'var(--md-sys-color-primary)'
                  : 'var(--md-sys-color-surface-container-highest)',
                padding: 2,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: hideEpisodeNames ? 'flex-end' : 'flex-start',
                transition: 'background 0.18s ease, border-color 0.18s ease',
                flexShrink: 0,
              }}
            >
              <span
                style={{
                  width: hideEpisodeNames ? 18 : 12,
                  height: hideEpisodeNames ? 18 : 12,
                  borderRadius: '50%',
                  background: hideEpisodeNames
                    ? 'var(--md-sys-color-on-primary)'
                    : 'var(--md-sys-color-outline)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--md-sys-color-primary)',
                  margin: hideEpisodeNames ? 0 : '0 2px',
                  transition: 'all 0.18s ease',
                }}
              >
                {hideEpisodeNames && <Check size={11} strokeWidth={3} />}
              </span>
            </button>
          </div>
          {show.tmdb_id && (
            <a
              href={`https://www.themoviedb.org/tv/${show.tmdb_id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="m3-tmdb-btn"
            >
              <ExternalLink size={14} />
              Open in TMDB
            </a>
          )}
          {plexServerId && (
            <a
              href={buildPlexUrl(show.metadata_id, show.title, plexServerId)}
              target="_blank"
              rel="noopener noreferrer"
              className="m3-plex-btn"
            >
              <ExternalLink size={14} />
              Open in Plex
            </a>
          )}
          {notificationBell}
        </div>
      </div>

      {/* 4 M3 Expressive KPIs */}
      <div className="m3-kpi-grid">
        <div className="m3-kpi-card primary-tonal">
          <div className="m3-kpi-label">
            <HardDrive size={14} /> Total Size
          </div>
          <div className="m3-kpi-value">{show.size_gb.toLocaleString(undefined, { maximumFractionDigits: 1 })} GB</div>
        </div>
        <div className="m3-kpi-card">
          <div className="m3-kpi-label">
            <Layers size={14} /> Seasons
          </div>
          <div className="m3-kpi-value">{show.seasons.toLocaleString()}</div>
        </div>
        <div className="m3-kpi-card">
          <div className="m3-kpi-label">
            <ListVideo size={14} /> Episodes
          </div>
          <div className="m3-kpi-value">{show.episodes.toLocaleString()}</div>
        </div>
        <div className="m3-kpi-card tertiary-tonal">
          <div className="m3-kpi-label">
            <Gauge size={14} /> Avg Episode Size
          </div>
          <div className="m3-kpi-value">{formatSizeGb(show.avg_ep_gb)}</div>
        </div>
      </div>

      {/* Plain-English Show Diagnostic Summary */}
      <div className="diagnostic-box">
        {describeShowIssues(show, episodes).map((d, i) => (
          <div key={i} className={`diagnostic-item ${d.severity}`}>
            <span>{d.severity === 'ok' ? '✓' : '•'}</span>
            <span>{d.text}</span>
          </div>
        ))}
      </div>

      {/* Show Notes */}
      <NotesSection
        itemType="show"
        itemId={show.metadata_id}
        itemTitle={show.title}
        notes={notes}
        user={user}
        canWrite={canWriteNotes}
        allProfiles={allProfiles}
      />

      {loading ? (
        <div style={{ padding: 40, textAlign: 'center', color: 'var(--md-sys-color-on-surface-variant)' }}>Loading show track matrix...</div>
      ) : (
        <div
          className="show-split"
          style={{ '--show-matrix-width': matrixColWidth } as React.CSSProperties}
        >
          {/* Left: Season Track Matrix */}
          <div
            className="matrix-card"
            style={{ '--matrix-head-h': `${matrixHeadH}px` } as React.CSSProperties}
          >
            <div className="matrix-scroll">
              <table
                className="matrix-table"
                style={{ tableLayout: 'fixed', minWidth: matrixMinWidth }}
              >
                <colgroup>
                  <col />
                  {matrixCols.map((c) => (
                    <col key={c.key} style={{ width: 84 }} />
                  ))}
                </colgroup>
                <thead ref={matrixHeadRef}>
                  <tr>
                    <th>Season</th>
                    {matrixCols.map((c) => (
                      <th key={c.key}>
                        <div style={{ fontSize: 10, color: 'var(--md-sys-color-primary)', textTransform: 'uppercase' }}>{c.track_type}</div>
                        <div style={{ fontSize: 11, color: 'var(--md-sys-color-on-surface)' }}>
                          {c.track_type === 'video' ? 'count' : c.language || 'null'} {c.forced ? '(forced)' : ''}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {seasons.map((s) => {
                    const isOpen = expandedSeason === s.season_num;
                    const isSeasonRendered = renderedSeasons.has(s.season_num);
                    const isSeasonClosing = isSeasonRendered && !isOpen;
                    const seasonEps = episodesBySeason.get(s.season_num) || [];
                    const seasonDiagnostics = seasonDiagnosticsMap.get(s.season_num) || [];
                    const hasSeasonError = seasonDiagnostics.some((d) => d.severity === 'error');
                    const hasSeasonWarn = !hasSeasonError && seasonDiagnostics.some((d) => d.severity === 'warn');
                    const seasonIssueTooltip = seasonDiagnostics
                      .filter((d) => d.severity !== 'ok')
                      .map((d) => d.text)
                      .join('\n');
                    const seasonColTotals = new Map<string, number>();
                    for (const c of matrixCols) {
                      const total = s.streams
                        .filter((st) =>
                          c.track_type === 'video'
                            ? st.track_type === 'video'
                            : st.track_type === c.track_type &&
                              (st.language || null) === (c.language || null) &&
                              st.forced === c.forced
                        )
                        .reduce((sum, st) => sum + st.count, 0);
                      seasonColTotals.set(c.key, total);
                    }
                    return (
                      <React.Fragment key={s.season_num}>
                        <tr
                          className={`matrix-season-row ${isOpen ? 'open' : ''}`}
                          onClick={() => setExpandedSeason(isOpen ? null : s.season_num)}
                        >
                          <td>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                              <ChevronRight size={14} className={`req-section-chevron ${isOpen ? 'open' : ''}`} />
                              {hasSeasonError && (
                                <span
                                  className="issue-dot red"
                                  style={{ marginRight: 0 }}
                                  title={seasonIssueTooltip}
                                />
                              )}
                              {hasSeasonWarn && (
                                <span
                                  className="issue-dot amber"
                                  style={{ marginRight: 0 }}
                                  title={seasonIssueTooltip}
                                />
                              )}
                              <span>Season {s.season_num} ({s.episodes})</span>
                            </span>
                          </td>
                          {matrixCols.map((c) => {
                            const totalCount = seasonColTotals.get(c.key) || 0;
                            const isForcedAudio = c.track_type === 'audio' && c.forced === 1 && totalCount > 0;
                            const isUnlabeledCol = c.track_type !== 'video' && !c.language && totalCount > 0;
                            const isOptionalSub =
                              c.track_type === 'subtitle' &&
                              (c.forced === 1 || show.is_italian === 1 || (c.language !== 'it' && c.language !== 'ita'));
                            const isFallbackEnSubMissing =
                              c.track_type === 'subtitle' &&
                              c.forced === 0 &&
                              (c.language === 'en' || c.language === 'eng') &&
                              show.is_italian !== 1 &&
                              totalCount > 0 &&
                              totalCount < s.episodes &&
                              seasonDiagnostics.some((d) => d.severity === 'error' && d.text.includes('missing subtitles'));
                            const mismatch =
                              totalCount > 0 &&
                              !isForcedAudio &&
                              (isUnlabeledCol ||
                                isFallbackEnSubMissing ||
                                (c.track_type === 'video'
                                  ? totalCount !== s.episodes
                                  : isOptionalSub
                                    ? totalCount > s.episodes
                                    : c.forced === 0
                                      ? totalCount !== s.episodes
                                      : totalCount > s.episodes));
                            return (
                              <td
                                key={c.key}
                                style={{
                                  color:
                                    totalCount === 0
                                      ? 'var(--md-sys-color-outline-variant)'
                                      : mismatch
                                        ? 'var(--md-sys-color-error)'
                                        : isForcedAudio
                                          ? 'var(--status-dot-amber)'
                                          : 'var(--md-sys-color-on-surface)',
                                  fontWeight: mismatch || isForcedAudio ? 700 : 400,
                                }}
                                title={
                                  isUnlabeledCol
                                    ? 'Unlabeled (null language) track'
                                    : isForcedAudio
                                      ? 'Audio track is marked as forced'
                                      : mismatch
                                        ? `${totalCount} tracks vs ${s.episodes} episodes`
                                        : undefined
                                }
                              >
                                {totalCount > 0 ? totalCount : '—'}
                              </td>
                            );
                          })}
                        </tr>
                        {isSeasonRendered && seasonDiagnostics && (
                          <tr className={`season-expand-row ${isSeasonClosing ? 'closing' : ''}`}>
                            <td colSpan={matrixCols.length + 1} style={{ padding: 0, border: 'none' }}>
                              <div className="row-expand-collapse">
                                <div className="row-expand-inner">
                                  <div
                                    style={{
                                      background: 'var(--season-note-bg)',
                                      textAlign: 'left',
                                      padding: '8px 26px',
                                      display: 'flex',
                                      flexDirection: 'column',
                                      gap: 3,
                                      whiteSpace: 'normal',
                                      borderBottom: '1px solid var(--md-sys-color-outline-variant)',
                                    }}
                                  >
                                    {seasonDiagnostics.map((d, i) => (
                                      <div key={i} className={`diagnostic-item ${d.severity}`} style={{ fontSize: 12 }}>
                                        <span>{d.severity === 'ok' ? '✓' : '•'}</span>
                                        <span>{d.text}</span>
                                      </div>
                                    ))}
                                  </div>
                                  <table className="matrix-ep-table" style={{ tableLayout: 'fixed', width: '100%' }}>
                                    <colgroup>
                                      <col />
                                      {matrixCols.map((c) => (
                                        <col key={c.key} style={{ width: 84 }} />
                                      ))}
                                    </colgroup>
                                    <tbody>
                                      {seasonEps.map((ep) => {
                                        const epOpen = expandedEpId === ep.metadata_id;
                                        const epRendered = renderedEpId === ep.metadata_id;
                                        const epClosing = epRendered && !epOpen;
                                        const visibleTracks = ep.tracks && ep.tracks.length > 0 ? ep.tracks : epOpen ? epTracks : [];
                                        const hasTracksData = Boolean(ep.tracks && ep.tracks.length > 0);
                                        const hasAnySub = visibleTracks.some((t) => t.track_type === 'subtitle');
                                        const epDiagnostics = describeEpisodeIssues(ep, visibleTracks, show);
                                        const hasEpError = epDiagnostics.some((d) => d.severity === 'error');
                                        const hasEpWarn = !hasEpError && epDiagnostics.some((d) => d.severity === 'warn');
                                        const epIssueTooltip = epDiagnostics
                                          .filter((d) => d.severity !== 'ok')
                                          .map((d) => d.text)
                                          .join('\n');

                                        return (
                                          <React.Fragment key={ep.metadata_id}>
                                            <tr
                                              className={`matrix-ep-row${epOpen ? ' open' : ''}`}
                                              onClick={() => toggleEpTracks(ep)}
                                            >
                                              <td
                                                className="matrix-ep-title-cell"
                                                title={
                                                  hideEpisodeNames
                                                    ? `E${String(ep.ep_num).padStart(2, '0')} · ${formatSizeGb(ep.size_gb)} · ${ep.resolution} · ${formatCodec(ep.video_codec)}`
                                                    : `E${String(ep.ep_num).padStart(2, '0')} ${ep.title} · ${formatSizeGb(ep.size_gb)} · ${ep.resolution} · ${formatCodec(ep.video_codec)}`
                                                }
                                              >
                                                {hasEpError && (
                                                  <span className="issue-dot red" title={epIssueTooltip} />
                                                )}
                                                {hasEpWarn && (
                                                  <span className="issue-dot amber" title={epIssueTooltip} />
                                                )}
                                                <span style={{ color: 'var(--md-sys-color-primary)', fontWeight: 700, marginRight: 8 }}>
                                                  E{String(ep.ep_num).padStart(2, '0')}
                                                </span>
                                                {!hideEpisodeNames && <span>{ep.title}</span>}
                                                <span
                                                  style={{
                                                    color: 'var(--md-sys-color-on-surface-variant)',
                                                    marginLeft: hideEpisodeNames ? 0 : 10,
                                                    fontSize: 11,
                                                  }}
                                                >
                                                  {formatSizeGb(ep.size_gb)} · {ep.resolution} · {formatCodec(ep.video_codec)}
                                                </span>
                                              </td>
                                              {matrixCols.map((c) => {
                                                if (!hasTracksData) {
                                                  return (
                                                    <td key={c.key} style={{ color: 'var(--md-sys-color-outline-variant)' }}>
                                                      —
                                                    </td>
                                                  );
                                                }
                                                const epCount = ep.tracks!.filter((t) =>
                                                  c.track_type === 'video'
                                                    ? t.track_type === 'video'
                                                    : t.track_type === c.track_type &&
                                                      (t.language || null) === (c.language || null) &&
                                                      t.forced === c.forced
                                                ).length;
                                                const seasonHasCol = (seasonColTotals.get(c.key) || 0) > 0;
                                                const isForcedAudio = c.track_type === 'audio' && c.forced === 1 && epCount > 0;
                                                const isUnlabeledEp = c.track_type !== 'video' && !c.language && epCount > 0;
                                                const isOptionalSub =
                                                  c.track_type === 'subtitle' &&
                                                  (c.forced === 1 || show.is_italian === 1 || (c.language !== 'it' && c.language !== 'ita'));
                                                const epMissingFallbackEnSub =
                                                  epCount === 0 &&
                                                  c.track_type === 'subtitle' &&
                                                  c.forced === 0 &&
                                                  (c.language === 'en' || c.language === 'eng') &&
                                                  show.is_italian !== 1 &&
                                                  seasonHasCol &&
                                                  ep.tracks!.some(
                                                    (t) =>
                                                      t.track_type === 'audio' &&
                                                      t.language &&
                                                      t.language !== 'it' &&
                                                      t.language !== 'ita'
                                                  ) &&
                                                  !ep.tracks!.some(
                                                    (t) =>
                                                      t.track_type === 'subtitle' &&
                                                      (t.language === 'it' || t.language === 'ita') &&
                                                      !t.forced
                                                  );
                                                const isMissing =
                                                  epMissingFallbackEnSub ||
                                                  (epCount === 0 &&
                                                    !isOptionalSub &&
                                                    (c.track_type === 'video' || (c.forced === 0 && seasonHasCol)));
                                                const isDuplicate =
                                                  c.track_type === 'video' ? epCount > 1 : !isForcedAudio && epCount > 1;

                                                let content: string = '—';
                                                let color = 'var(--md-sys-color-outline-variant)';
                                                let fontWeight = 400;
                                                let cellTitle: string | undefined;

                                                if (isUnlabeledEp) {
                                                  content = String(epCount);
                                                  color = 'var(--md-sys-color-error)';
                                                  fontWeight = 700;
                                                  cellTitle = 'Unlabeled (null language) track';
                                                } else if (isForcedAudio) {
                                                  content = String(epCount);
                                                  color = 'var(--status-dot-amber)';
                                                  fontWeight = 700;
                                                  cellTitle = 'Audio track is marked forced';
                                                } else if (isMissing) {
                                                  content = '✗';
                                                  color = 'var(--md-sys-color-error)';
                                                  fontWeight = 700;
                                                  cellTitle =
                                                    c.track_type === 'video'
                                                      ? 'Missing video track'
                                                      : `Missing ${c.track_type} (${c.language || 'null'})`;
                                                } else if (isDuplicate) {
                                                  content = String(epCount);
                                                  color = 'var(--md-sys-color-error)';
                                                  fontWeight = 700;
                                                  cellTitle = `${epCount} duplicate tracks`;
                                                } else if (epCount === 1) {
                                                  content = c.track_type === 'video' ? '1' : '✓';
                                                  color = 'var(--md-sys-color-on-surface-variant)';
                                                }

                                                return (
                                                  <td key={c.key} style={{ color, fontWeight }} title={cellTitle}>
                                                    {content}
                                                  </td>
                                                );
                                              })}
                                            </tr>
                                            {epRendered && (
                                              <tr className={`ep-expand-row ${epClosing ? 'closing' : ''}`}>
                                                <td
                                                  colSpan={matrixCols.length + 1}
                                                  style={{
                                                    padding: 0,
                                                    border: 'none',
                                                    position: 'static',
                                                    left: 'auto',
                                                    background: 'var(--ep-detail-bg)',
                                                  }}
                                                >
                                                  <div className="row-expand-collapse">
                                                    <div className="row-expand-inner">
                                                      <div
                                                        style={{
                                                          textAlign: 'left',
                                                          padding: '12px 16px',
                                                          whiteSpace: 'normal',
                                                          position: 'sticky',
                                                          left: 0,
                                                          borderBottom: '1px solid var(--md-sys-color-outline-variant)',
                                                        }}
                                                      >
                                                  <div style={{ maxWidth: 'min(640px, calc(100vw - 56px))', display: 'flex', flexDirection: 'column', gap: 10 }}>
                                                    <div className="diagnostic-box">
                                                      {epDiagnostics.map((d, i) => (
                                                        <div key={i} className={`diagnostic-item ${d.severity}`}>
                                                          <span>{d.severity === 'ok' ? '✓' : '•'}</span>
                                                          <span>{d.text}</span>
                                                        </div>
                                                      ))}
                                                    </div>

                                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                                                      <div className="check-grid">
                                                        <span className={`check-chip ${ep.wrong_video ? 'bad' : 'ok'}`}>
                                                          Video: {ep.wrong_video ? '≠ 1 track' : '1 track'}
                                                        </span>
                                                        <span className={`check-chip ${ep.check_tracks === 'FALSE' ? 'ok' : 'bad'}`}>
                                                          {ep.check_tracks === 'FALSE' ? 'No duplicate tracks' : 'Duplicate tracks'}
                                                        </span>
                                                        <span className={`check-chip ${ep.no_it_audio || ep.check_missinglang === 'Missing lang' ? 'warn' : 'ok'}`}>
                                                          Audio:{' '}
                                                          {ep.no_it_audio
                                                            ? 'Original only (no Italian)'
                                                            : ep.check_missinglang === 'Missing lang'
                                                              ? 'Italian only (missing original)'
                                                              : 'Original + Italian'}
                                                        </span>
                                                        <span
                                                          className={`check-chip ${
                                                            !hasAnySub && visibleTracks.length > 0
                                                              ? 'warn'
                                                              : ep.check_missingsub === 'FALSE'
                                                                ? 'ok'
                                                                : ep.en_sub_only
                                                                  ? 'warn'
                                                                  : 'bad'
                                                          }`}
                                                        >
                                                          Subtitle:{' '}
                                                          {!hasAnySub && visibleTracks.length > 0
                                                            ? 'None'
                                                            : ep.check_missingsub === 'FALSE'
                                                              ? 'Italian subtitle'
                                                              : ep.en_sub_only
                                                                ? 'English only'
                                                                : 'Missing Italian subtitle'}
                                                        </span>
                                                      </div>

                                                      {plexServerId && (
                                                        <a
                                                          href={buildPlexUrl(ep.metadata_id, `${show.title} ${ep.title}`, plexServerId)}
                                                          target="_blank"
                                                          rel="noopener noreferrer"
                                                          className="m3-plex-btn"
                                                          onClick={(e) => e.stopPropagation()}
                                                        >
                                                          <ExternalLink size={14} />
                                                          Open in Plex
                                                        </a>
                                                      )}
                                                    </div>

                                                    <div style={{ fontSize: 11.5, color: 'var(--md-sys-color-on-surface-variant)', wordBreak: 'break-all' }}>
                                                      {ep.file}
                                                    </div>

                                                    {visibleTracks.length > 0 && (
                                                      <div style={{ overflowX: 'auto', width: '100%' }}>
                                                        <table className="mini-table">
                                                          <thead>
                                                            <tr>
                                                              <th>ID</th>
                                                              <th>TYPE</th>
                                                              <th>LANGUAGE</th>
                                                              <th>CODEC</th>
                                                              <th>FORCED</th>
                                                            </tr>
                                                          </thead>
                                                          <tbody>
                                                            {visibleTracks.map((t) => (
                                                              <tr key={`${t.index}-${t.track_type}`}>
                                                                <td>{t.index}</td>
                                                                <td style={{ textTransform: 'capitalize', fontWeight: 600 }}>{t.track_type}</td>
                                                                <td>
                                                                  {t.track_type === 'video' ? (
                                                                    <span>{t.language || '—'}</span>
                                                                  ) : (
                                                                    t.language || <span style={{ color: 'var(--md-sys-color-error)' }}>null</span>
                                                                  )}
                                                                </td>
                                                                <td>{formatCodec(t.codec)}</td>
                                                                <td>{t.forced ? 'True' : 'False'}</td>
                                                              </tr>
                                                            ))}
                                                          </tbody>
                                                        </table>
                                                      </div>
                                                    )}
                                                  </div>
                                                      </div>
                                                    </div>
                                                  </div>
                                                </td>
                                              </tr>
                                            )}
                                          </React.Fragment>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right: Horizontally Scrollable Season Charts with Clear Labeled Axes */}
          <div className="show-charts-col">
            <div className="m3-card" style={{ height: 'auto', minHeight: 200 }}>
              <div className="m3-card-header" style={{ flexWrap: 'wrap', gap: 8 }}>
                <span className="m3-card-title">
                  Episodes per Season by {barMode === 'codec' ? 'Codec' : 'Resolution'}
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', gap: 10, fontSize: 11.5 }}>
                    {(barMode === 'codec' ? allCodecs : allQualities).map((key) => (
                      <span key={key} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--md-sys-color-on-surface-variant)' }}>
                        <span
                          className="legend-dot"
                          style={{
                            background:
                              barMode === 'codec'
                                ? CODEC_COLORS[key] || '#9a8c7a'
                                : QUALITY_COLORS[key] || '#9a8c7a',
                          }}
                        />
                        {barMode === 'codec' ? formatCodec(key) : key}
                      </span>
                    ))}
                  </div>
                  <div className="m3-segmented" role="group" aria-label="Season bar chart grouping">
                    <button
                      type="button"
                      className={`m3-seg-btn ${barMode === 'codec' ? 'active' : ''}`}
                      onClick={() => setBarMode('codec')}
                    >
                      <span className="m3-seg-check" aria-hidden="true"><Check size={13} /></span>
                      <span>Codec</span>
                    </button>
                    <button
                      type="button"
                      className={`m3-seg-btn ${barMode === 'quality' ? 'active' : ''}`}
                      onClick={() => setBarMode('quality')}
                    >
                      <span className="m3-seg-check" aria-hidden="true"><Check size={13} /></span>
                      <span>Resolution</span>
                    </button>
                  </div>
                </div>
              </div>
              <div ref={chartBodyRef} style={{ overflowX: 'auto', overflowY: 'hidden', flex: 1, minHeight: 0 }}>
                <svg width={svgWidth} height={chartHeight} style={{ display: 'block' }}>
                  {epsScale.ticks.map((tick) => {
                    const y = padT + plotH - (tick / epsScale.niceMax) * plotH;
                    return (
                      <g key={tick}>
                        <line x1={padL} y1={y} x2={svgWidth - 16} y2={y} stroke="var(--chart-grid)" strokeDasharray="3 3" />
                        <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="11" fill="var(--md-sys-color-on-surface-variant)">
                          {tick} eps
                        </text>
                      </g>
                    );
                  })}
                  {seasons.map((s, idx) => {
                    const x = padL + idx * slotW + (slotW - barW) / 2;
                    let yOffset = padT + plotH;
                    const seriesKeys = barMode === 'codec' ? allCodecs : allQualities;
                    const countsMap = barMode === 'codec' ? s.codecs : seasonQualityCounts.get(s.season_num) || {};
                    const colorMap = barMode === 'codec' ? CODEC_COLORS : QUALITY_COLORS;
                    return (
                      <g key={s.season_num}>
                        {seriesKeys.map((seriesKey) => {
                          const cnt = countsMap[seriesKey] || 0;
                          if (!cnt) return null;
                          const h = (cnt / epsScale.niceMax) * plotH;
                          yOffset -= h;
                          return (
                            <rect
                              key={seriesKey}
                              x={x}
                              y={yOffset}
                              width={barW}
                              height={h}
                              rx="3"
                              fill={colorMap[seriesKey] || '#9a8c7a'}
                            >
                              <title>{`Season ${s.season_num} (${barMode === 'codec' ? formatCodec(seriesKey) : seriesKey}): ${cnt} episodes`}</title>
                            </rect>
                          );
                        })}
                        <text x={x + barW / 2} y={chartHeight - 8} textAnchor="middle" fontSize="11" fill="var(--md-sys-color-on-surface-variant)">
                          S{s.season_num}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>

            <div className="m3-card" style={{ height: 'auto', minHeight: 200 }}>
              <div className="m3-card-header">
                <span className="m3-card-title">
                  Season Total Size (Left: GB) &amp; Avg per Ep (Right: GB/ep)
                </span>
                <div style={{ display: 'flex', gap: 12, fontSize: 11.5, color: 'var(--md-sys-color-on-surface-variant)' }}>
                  {hoveredSeason ? (
                    <span style={{ color: 'var(--md-sys-color-primary)', fontWeight: 700 }}>
                      S{hoveredSeason.season_num}: {hoveredSeason.size_gb.toFixed(1)} GB total · {formatSizeGb(hoveredSeason.avg_ep_gb)}/ep
                    </span>
                  ) : (
                    <>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' }}>
                        <span className="legend-dot" style={{ background: 'var(--md-sys-color-primary)' }} />
                        Total GB
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' }}>
                        <span className="legend-dot" style={{ background: '#b4cfab' }} />
                        GB / ep
                      </span>
                    </>
                  )}
                </div>
              </div>
              <div style={{ overflowX: 'auto', overflowY: 'hidden', flex: 1, minHeight: 0 }}>
                <svg
                  width={svgWidth}
                  height={chartHeight}
                  style={{ display: 'block' }}
                  onMouseLeave={() => setHoveredSeason(null)}
                >
                  {/* Left Y-Axis: Total Size (GB) */}
                  {sizeScale.ticks.map((tick) => {
                    const y = padT + plotH - (tick / sizeScale.niceMax) * plotH;
                    return (
                      <g key={`l-${tick}`}>
                        <line x1={padL} y1={y} x2={svgWidth - padR} y2={y} stroke="var(--chart-grid)" strokeDasharray="3 3" />
                        <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="11" fill="var(--md-sys-color-primary)">
                          {tick} GB
                        </text>
                      </g>
                    );
                  })}

                  {/* Right Y-Axis: Avg Size per Episode (GB/ep) */}
                  {avgScale.ticks.map((tick) => {
                    const y = padT + plotH - (tick / avgScale.niceMax) * plotH;
                    return (
                      <text key={`r-${tick}`} x={svgWidth - padR + 8} y={y + 4} textAnchor="start" fontSize="11" fill="var(--md-sys-color-tertiary)">
                        {tick.toFixed(1)}/ep
                      </text>
                    );
                  })}

                  {seasons.map((s, idx) => {
                    const x = padL + idx * slotW + (slotW - barW) / 2;
                    const h = (s.size_gb / sizeScale.niceMax) * plotH;
                    const dotY = padT + plotH - (s.avg_ep_gb / avgScale.niceMax) * plotH;
                    return (
                      <g key={s.season_num} onMouseEnter={() => setHoveredSeason(s)}>
                        <rect
                          x={x}
                          y={padT + plotH - h}
                          width={barW}
                          height={h}
                          rx="3"
                          fill="rgba(var(--md-sys-color-primary-rgb), 0.72)"
                        >
                          <title>{`Season ${s.season_num}: ${s.size_gb.toFixed(1)} GB total · ${formatSizeGb(s.avg_ep_gb)}/ep`}</title>
                        </rect>
                        <circle cx={x + barW / 2} cy={dotY} r="4.5" fill="var(--md-sys-color-tertiary)" stroke="var(--chart-stroke-bg)" strokeWidth="1.5">
                          <title>{`Avg ${formatSizeGb(s.avg_ep_gb)}/ep`}</title>
                        </circle>
                        <text x={x + barW / 2} y={chartHeight - 8} textAnchor="middle" fontSize="11" fill="var(--md-sys-color-on-surface-variant)">
                          S{s.season_num}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
