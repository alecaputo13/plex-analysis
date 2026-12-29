import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ExternalLink, Film, Flame, Gauge, HardDrive, HardDriveDownload, Percent, Search, Sparkles, Tv, X } from 'lucide-react';
import { H264TvCandidate, MovieRow, SortDirection, TvShowRow } from '../types';
import { ColumnDef, VirtualTable } from './VirtualTable';
import { RollingNumber } from './RollingNumber';
import { buildPlexUrl } from '../utils/plex';
import { runFilterTransition } from '../utils/transitions';
import { useFlipChips } from '../utils/useFlipChips';

const BASE_COLLATOR = new Intl.Collator(undefined, { sensitivity: 'base' });
import { useIsMobile } from '../utils/useIsMobile';

interface SpaceSaverViewProps {
  tvCandidates: H264TvCandidate[];
  movies: MovieRow[];
  tvShows: TvShowRow[];
  plexServerId: string;
  onOpenShow: (show: TvShowRow) => void;
  notificationBell?: React.ReactNode;
}

type CandidateTab = 'tv' | 'movies';
type SavingsRate = 0.35 | 0.45 | 0.55;

interface H264MovieCandidate {
  movie: MovieRow;
  bitrate_mbps: number;
  est_savings_gb: number;
  tier: 'Top Pick' | 'High' | 'Medium';
  reason: string;
}

interface RankedTvCandidate extends H264TvCandidate {
  est_savings_gb: number;
  tier: 'Top Pick' | 'High' | 'Medium';
  reason: string;
}

export const SpaceSaverView: React.FC<SpaceSaverViewProps> = ({
  tvCandidates,
  movies,
  tvShows,
  plexServerId,
  onOpenShow,
  notificationBell,
}) => {
  const isMobile = useIsMobile();
  const chipsBarRef = useRef<HTMLElement>(null);
  const [tab, setTab] = useState<CandidateTab>('tv');
  const [tabSwitched, setTabSwitched] = useState(false);
  const [savingsRate, setSavingsRate] = useState<SavingsRate>(0.45);
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');

  useEffect(() => {
    if (search === appliedSearch) return;
    const timer = window.setTimeout(() => {
      runFilterTransition(() => setAppliedSearch(search));
    }, 100);
    return () => window.clearTimeout(timer);
  }, [search, appliedSearch]);
  const [sortKey, setSortKey] = useState<string>('est_savings_gb');
  const [sortDir, setSortDir] = useState<SortDirection>('desc');

  // Filters
  const [onlyTopPicks, setOnlyTopPicks] = useState(false);
  const [onlyHeavyEps, setOnlyHeavyEps] = useState(false);
  const [onlyAllH264, setOnlyAllH264] = useState(false);
  const [onlyHighBitrate, setOnlyHighBitrate] = useState(false);
  const [expandedMovieKey, setExpandedMovieKey] = useState<string | null>(null);

  useFlipChips(chipsBarRef, [onlyTopPicks, onlyHeavyEps, onlyAllH264, onlyHighBitrate, tab], tab);

  const rankedTv: RankedTvCandidate[] = useMemo(() => {
    return tvCandidates.map((c) => {
      const est = Math.round(c.h264_gb * savingsRate * 100) / 100;
      const tier: 'Top Pick' | 'High' | 'Medium' =
        (est >= 100 && c.avg_ep_gb >= 2.0) || (c.avg_ep_gb >= 3.0 && c.h264_eps >= 20)
          ? 'Top Pick'
          : est >= 35 || c.avg_mbps >= 8
            ? 'High'
            : 'Medium';
      const reason = `${c.h264_eps} H264 eps (${c.h264_pct}%) averaging ${c.avg_ep_gb.toFixed(2)} GB/ep at ${c.avg_mbps.toFixed(1)} Mbps → save ~${est.toFixed(0)} GB.`;
      return { ...c, est_savings_gb: est, tier, reason };
    });
  }, [tvCandidates, savingsRate]);

  const rankedMovies: H264MovieCandidate[] = useMemo(() => {
    return movies
      .filter((m) => (m.video_codec || '').toLowerCase() === 'h264')
      .map((m) => {
        const secs = Math.max((m.length_ms || 0) / 1000, 1);
        const bitrate = Math.round(((m.size_b * 8) / secs / 1_000_000) * 10) / 10;
        const est = Math.round(m.size_gb * savingsRate * 100) / 100;
        const tier: 'Top Pick' | 'High' | 'Medium' =
          m.size_gb >= 12 || bitrate >= 14 ? 'Top Pick' : m.size_gb >= 6 || bitrate >= 9 ? 'High' : 'Medium';
        const reason = `${m.size_gb.toFixed(2)} GB ${m.resolution} H264 (${bitrate.toFixed(1)} Mbps) → save ~${est.toFixed(2)} GB.`;
        return { movie: m, bitrate_mbps: bitrate, est_savings_gb: est, tier, reason };
      });
  }, [movies, savingsRate]);

  const totals = useMemo(() => {
    const tvGb = tvCandidates.reduce((s, c) => s + c.h264_gb, 0);
    const tvEps = tvCandidates.reduce((s, c) => s + c.h264_eps, 0);
    const movGb = rankedMovies.reduce((s, c) => s + c.movie.size_gb, 0);
    const totalH264Gb = Math.round(tvGb + movGb);
    const totalEstSavings = Math.round(totalH264Gb * savingsRate);
    return {
      totalH264Gb,
      totalEstSavings,
      tvCount: tvCandidates.length,
      tvEps,
      movCount: rankedMovies.length,
      movGb: Math.round(movGb),
      tvGb: Math.round(tvGb),
    };
  }, [tvCandidates, rankedMovies, savingsRate]);

  const filteredTv = useMemo(() => {
    const q = appliedSearch.trim().toLowerCase();
    const list = rankedTv.filter((c) => {
      if (onlyTopPicks && c.tier !== 'Top Pick') return false;
      if (onlyHeavyEps && c.avg_ep_gb < 2.5) return false;
      if (onlyAllH264 && c.h264_pct < 100) return false;
      if (onlyHighBitrate && c.avg_mbps < 8) return false;
      if (q) {
        const hay = `${c.title} ${c.folder || ''} ${c.year || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const dir = sortDir === 'asc' ? 1 : -1;
    return list.toSorted((a, b) => {
      if (sortKey === 'title') return BASE_COLLATOR.compare(a.title, b.title) * dir;
      if (sortKey === 'h264_eps') return (a.h264_eps - b.h264_eps) * dir;
      if (sortKey === 'h264_gb') return (a.h264_gb - b.h264_gb) * dir;
      if (sortKey === 'avg_ep_gb') return (a.avg_ep_gb - b.avg_ep_gb) * dir;
      if (sortKey === 'avg_mbps') return (a.avg_mbps - b.avg_mbps) * dir;
      return (a.est_savings_gb - b.est_savings_gb) * dir;
    });
  }, [rankedTv, appliedSearch, onlyTopPicks, onlyHeavyEps, onlyAllH264, onlyHighBitrate, sortKey, sortDir]);

  const filteredMovies = useMemo(() => {
    const q = appliedSearch.trim().toLowerCase();
    const list = rankedMovies.filter((c) => {
      if (onlyTopPicks && c.tier !== 'Top Pick') return false;
      if (onlyHeavyEps && c.movie.size_gb < 12) return false;
      if (onlyHighBitrate && c.bitrate_mbps < 10) return false;
      if (q) {
        const hay = `${c.movie.title} ${c.movie.file} ${c.movie.collection || ''} ${c.movie.year || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const dir = sortDir === 'asc' ? 1 : -1;
    return list.toSorted((a, b) => {
      if (sortKey === 'title') return BASE_COLLATOR.compare(a.movie.title, b.movie.title) * dir;
      if (sortKey === 'size_gb') return (a.movie.size_gb - b.movie.size_gb) * dir;
      if (sortKey === 'bitrate_mbps') return (a.bitrate_mbps - b.bitrate_mbps) * dir;
      return (a.est_savings_gb - b.est_savings_gb) * dir;
    });
  }, [rankedMovies, appliedSearch, onlyTopPicks, onlyHeavyEps, onlyHighBitrate, sortKey, sortDir]);

  function handleSort(key: string) {
    runFilterTransition(() => {
      if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
      else {
        setSortKey(key);
        setSortDir(key === 'title' ? 'asc' : 'desc');
      }
    });
  }

  const tvCols: ColumnDef<RankedTvCandidate>[] = useMemo(
    () =>
      isMobile
        ? [
            { key: 'title', label: 'TV SHOW', width: '54%', render: (c) => c.title },
            { key: 'h264_eps', label: 'EPS', width: '18%', align: 'right', render: (c) => `${c.h264_eps}` },
            {
              key: 'est_savings_gb',
              label: 'SAVINGS',
              width: '28%',
              align: 'right',
              render: (c) => <strong style={{ color: 'var(--md-sys-color-primary)' }}>~{Math.round(c.est_savings_gb)} GB</strong>,
            },
          ]
        : [
            {
              key: 'tier',
              label: 'IMPACT',
              width: '9%',
              render: (c) => (
                <span className={`priority-badge ${c.tier === 'Top Pick' ? 'top' : c.tier === 'High' ? 'high' : 'med'}`}>
                  {c.tier}
                </span>
              ),
            },
            { key: 'title', label: 'TV SHOW', width: '21%', render: (c) => c.title },
            { key: 'h264_eps', label: 'H264 EPS', width: '9%', align: 'right', render: (c) => `${c.h264_eps} / ${c.total_eps}` },
            { key: 'avg_ep_gb', label: 'AVG / EP', width: '9%', align: 'right', render: (c) => `${c.avg_ep_gb.toFixed(2)} GB` },
            { key: 'avg_mbps', label: 'BITRATE', width: '8%', align: 'right', render: (c) => `${c.avg_mbps.toFixed(1)} Mbps` },
            { key: 'h264_gb', label: 'H264 SIZE', width: '10%', align: 'right', render: (c) => `${c.h264_gb.toLocaleString()} GB` },
            {
              key: 'est_savings_gb',
              label: 'EST. SAVINGS',
              width: '11%',
              align: 'right',
              render: (c) => <strong style={{ color: 'var(--md-sys-color-primary)' }}>~{c.est_savings_gb.toLocaleString()} GB</strong>,
            },
            { key: 'reason', label: 'WHY CONVERT', width: '23%', render: (c) => <span title={c.reason} style={{ color: 'var(--md-sys-color-on-surface-variant)', fontSize: 12 }}>{c.reason}</span> },
          ],
    [isMobile]
  );

  const movieCols: ColumnDef<H264MovieCandidate>[] = useMemo(
    () =>
      isMobile
        ? [
            { key: 'title', label: 'MOVIE', width: '56%', render: (c) => c.movie.title },
            { key: 'size_gb', label: 'SIZE', width: '20%', align: 'right', render: (c) => `${c.movie.size_gb.toFixed(1)} GB` },
            {
              key: 'est_savings_gb',
              label: 'SAVINGS',
              width: '24%',
              align: 'right',
              render: (c) => <strong style={{ color: 'var(--md-sys-color-primary)' }}>~{c.est_savings_gb.toFixed(1)} GB</strong>,
            },
          ]
        : [
            {
              key: 'tier',
              label: 'IMPACT',
              width: '9%',
              render: (c) => (
                <span className={`priority-badge ${c.tier === 'Top Pick' ? 'top' : c.tier === 'High' ? 'high' : 'med'}`}>
                  {c.tier}
                </span>
              ),
            },
            { key: 'title', label: 'MOVIE', width: '24%', render: (c) => `${c.movie.title} ${c.movie.year ? `(${c.movie.year})` : ''}` },
            { key: 'file', label: 'FILENAME', width: '28%', render: (c) => <span style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>{c.movie.file}</span> },
            { key: 'bitrate_mbps', label: 'BITRATE', width: '9%', align: 'right', render: (c) => `${c.bitrate_mbps.toFixed(1)} Mbps` },
            { key: 'size_gb', label: 'H264 SIZE', width: '10%', align: 'right', render: (c) => `${c.movie.size_gb.toFixed(2)} GB` },
            {
              key: 'est_savings_gb',
              label: 'EST. SAVINGS',
              width: '11%',
              align: 'right',
              render: (c) => <strong style={{ color: 'var(--md-sys-color-primary)' }}>~{c.est_savings_gb.toFixed(2)} GB</strong>,
            },
            {
              key: 'resolution',
              label: 'RESOLUTION',
              width: '9%',
              render: (c) => {
                const cls =
                  c.movie.resolution === '4K'
                    ? 'badge-quality q-4k'
                    : c.movie.resolution === 'FHD'
                      ? 'badge-quality q-fhd'
                      : c.movie.resolution === 'HD'
                        ? 'badge-quality q-hd'
                        : 'badge-quality q-sd';
                return <span className={cls}>{c.movie.resolution}</span>;
              },
            },
          ],
    [isMobile]
  );

  return (
    <>
      <header className="m3-top-bar">
        <h1 className="m3-page-title">
          <span className="h265-title-prefix">H264 → </span>H265<span className="h265-title-suffix"> Space Saver</span>
        </h1>

        <div className="m3-search-bar">
          <Search size={18} style={{ color: 'var(--md-sys-color-on-surface-variant)', flexShrink: 0 }} />
          <input
            type="text"
            placeholder={tab === 'tv' ? 'Search H264 TV shows or folders...' : 'Search H264 movies or filenames...'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button type="button" className="m3-search-clear" onClick={() => setSearch('')} aria-label="Clear search">
              <X size={16} />
            </button>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'nowrap' }}>
          <span className="h265-savings-label">Est. H265 savings:</span>
          <div className="m3-segmented" title="Estimated H265 space savings">
            {([0.35, 0.45, 0.55] as SavingsRate[]).map((r) => (
              <button
                key={r}
                type="button"
                className={`m3-seg-btn ${savingsRate === r ? 'active' : ''}`}
                onClick={() => setSavingsRate(r)}
              >
                <span className="m3-seg-check" aria-hidden="true"><Check size={13} /></span>
                {Math.round(r * 100)}%
              </button>
            ))}
          </div>
          {notificationBell}
        </div>
      </header>

      {/* 4 M3 Expressive KPI Cards */}
      <section className="m3-kpi-grid">
        <div className="m3-kpi-card primary-tonal">
          <div className="m3-kpi-label">
            <Sparkles size={14} /> Est. Reclaimable Space
          </div>
          <div className="m3-kpi-value">
            <RollingNumber value={`${totals.totalEstSavings.toLocaleString()} GB`} />
          </div>
          <div className="m3-kpi-sub">{(totals.totalEstSavings / 1024).toFixed(2)} TB at {Math.round(savingsRate * 100)}% reduction</div>
        </div>

        <div className="m3-kpi-card">
          <div className="m3-kpi-label">
            <HardDriveDownload size={14} /> Total H264 Footprint
          </div>
          <div className="m3-kpi-value">
            <RollingNumber value={`${totals.totalH264Gb.toLocaleString()} GB`} />
          </div>
          <div className="m3-kpi-sub">{(totals.totalH264Gb / 1024).toFixed(2)} TB currently in H264</div>
        </div>

        <div className="m3-kpi-card">
          <div className="m3-kpi-label">
            <Tv size={14} /> H264 TV Shows
          </div>
          <div className="m3-kpi-value">
            <RollingNumber value={totals.tvCount.toLocaleString()} />
          </div>
          <div className="m3-kpi-sub">{totals.tvEps.toLocaleString()} eps · {totals.tvGb.toLocaleString()} GB</div>
        </div>

        <div className="m3-kpi-card">
          <div className="m3-kpi-label">
            <Film size={14} /> H264 Movies
          </div>
          <div className="m3-kpi-value">
            <RollingNumber value={totals.movCount.toLocaleString()} />
          </div>
          <div className="m3-kpi-sub">{totals.movGb.toLocaleString()} GB across H264 films</div>
        </div>
      </section>

      {/* Controls & Filters */}
      <section className="m3-chips-bar" ref={chipsBarRef}>
        <div className="m3-segmented" style={{ marginRight: 6 }}>
          <button
            type="button"
            className={`m3-seg-btn ${tab === 'tv' ? 'active' : ''}`}
            onClick={() => {
              if (tab !== 'tv') setTabSwitched(true);
              setTab('tv');
              setSortKey('est_savings_gb');
              setSortDir('desc');
            }}
          >
            <span className="m3-seg-check" aria-hidden="true"><Check size={13} /></span>
            TV Shows ({totals.tvCount.toLocaleString()})
          </button>
          <button
            type="button"
            className={`m3-seg-btn ${tab === 'movies' ? 'active' : ''}`}
            onClick={() => {
              if (tab !== 'movies') setTabSwitched(true);
              setTab('movies');
              setSortKey('est_savings_gb');
              setSortDir('desc');
            }}
          >
            <span className="m3-seg-check" aria-hidden="true"><Check size={13} /></span>
            Movies ({totals.movCount.toLocaleString()})
          </button>
        </div>

        <button data-flip-key="h-top" type="button" className={`m3-chip ${onlyTopPicks ? 'selected' : ''}`} onClick={() => runFilterTransition(() => setOnlyTopPicks((v) => !v))}>
          <span className="m3-chip-icon" aria-hidden="true">{onlyTopPicks ? <Check size={13} /> : <Flame size={13} />}</span>
          Top Picks Only
        </button>

        <button data-flip-key="h-heavy" type="button" className={`m3-chip ${onlyHeavyEps ? 'selected' : ''}`} onClick={() => runFilterTransition(() => setOnlyHeavyEps((v) => !v))}>
          <span className="m3-chip-icon" aria-hidden="true">{onlyHeavyEps ? <Check size={13} /> : <HardDrive size={13} />}</span>
          <span key={`heavy-${tab}`} className={tabSwitched ? 'h265-label-swap' : undefined}>
            {tab === 'tv' ? 'Heavy Eps (≥2.5 GB/ep)' : 'Large Films (≥12 GB)'}
          </span>
        </button>

        <span data-flip-key="h-all264" className={`h265-chip-collapse ${tab === 'tv' ? '' : 'hidden'}`} aria-hidden={tab !== 'tv'}>
          <span className="h265-chip-collapse-inner">
            <button
              type="button"
              tabIndex={tab === 'tv' ? 0 : -1}
              className={`m3-chip ${onlyAllH264 ? 'selected' : ''}`}
              onClick={() => runFilterTransition(() => setOnlyAllH264((v) => !v))}
            >
              <span className="m3-chip-icon" aria-hidden="true">{onlyAllH264 ? <Check size={13} /> : <Percent size={13} />}</span>
              100% H264
            </button>
          </span>
        </span>

        <button data-flip-key="h-br" type="button" className={`m3-chip ${onlyHighBitrate ? 'selected' : ''}`} onClick={() => runFilterTransition(() => setOnlyHighBitrate((v) => !v))}>
          <span className="m3-chip-icon" aria-hidden="true">{onlyHighBitrate ? <Check size={13} /> : <Gauge size={13} />}</span>
          <span key={`br-${tab}`} className={tabSwitched ? 'h265-label-swap' : undefined}>
            {tab === 'tv' ? 'High Bitrate (≥8 Mbps)' : 'High Bitrate (≥10 Mbps)'}
          </span>
        </button>
      </section>

      <div
        key={tab}
        className={`h265-table-stage ${tabSwitched ? (tab === 'movies' ? 'slide-from-right' : 'slide-from-left') : ''}`}
      >
        {tab === 'tv' ? (
          <VirtualTable
            rows={filteredTv}
            columns={tvCols}
            rowKey={(c) => c.show_id}
            sortKey={sortKey}
            sortDir={sortDir}
            onSort={handleSort}
            onRowClick={(c) => {
              const found = tvShows.find((s) => s.metadata_id === c.show_id);
              if (found) onOpenShow(found);
            }}
          />
        ) : (
          <VirtualTable
            rows={filteredMovies}
            columns={movieCols}
            rowKey={(c) => `${c.movie.metadata_id}-${c.movie.file}`}
            sortKey={sortKey}
            sortDir={sortDir}
            onSort={handleSort}
            onRowClick={(c) => {
              const k = `${c.movie.metadata_id}-${c.movie.file}`;
              setExpandedMovieKey((prev) => (prev === k ? null : k));
            }}
            expandedRowKey={expandedMovieKey}
            renderExpandedRow={(c) => (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="diagnostic-box">
                  <div className="diagnostic-item warn">
                    <span>•</span>
                    <span>{c.reason}</span>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '6px 12px', fontSize: 12, color: 'var(--md-sys-color-on-surface-variant)' }}>
                  <div><strong style={{ color: 'var(--md-sys-color-on-surface)' }}>Year:</strong> {c.movie.year ?? '—'}</div>
                  <div><strong style={{ color: 'var(--md-sys-color-on-surface)' }}>Quality:</strong> {c.movie.resolution}</div>
                  <div><strong style={{ color: 'var(--md-sys-color-on-surface)' }}>Bitrate:</strong> {c.bitrate_mbps.toFixed(1)} Mbps</div>
                  <div><strong style={{ color: 'var(--md-sys-color-on-surface)' }}>Impact:</strong> {c.tier}</div>
                  <div style={{ gridColumn: '1 / -1', wordBreak: 'break-all' }}>
                    <strong style={{ color: 'var(--md-sys-color-on-surface)' }}>File:</strong> {c.movie.file}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {c.movie.tmdb_id && (
                    <a
                      href={`https://www.themoviedb.org/movie/${c.movie.tmdb_id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="m3-tmdb-btn"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <ExternalLink size={14} />
                      Open in TMDB
                    </a>
                  )}
                  {plexServerId && (
                    <a
                      href={buildPlexUrl(c.movie.metadata_id, c.movie.title, plexServerId)}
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
              </div>
            )}
          />
        )}
      </div>
    </>
  );
};
