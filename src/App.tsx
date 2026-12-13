import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  ExternalLink,
  Film,
  HardDrive,
  HeartPulse,
  Link2,
  Search,
  Settings,
  Sparkles,
  Timer,
  Tv,
  X,
} from 'lucide-react';
import {
  BreakdownMode,
  DbMeta,
  EpisodeRow,
  H264TvCandidate,
  MediaStreamRow,
  MovieFilterKey,
  MovieRow,
  PageType,
  SortDirection,
  TvFilterKey,
  TvQualityMode,
  TvSeasonRow,
  TvShowRow,
  TvViewLevel,
} from './types';
import { BreakdownPieChart, CumulativeSizeChart, getDecadeLabel } from './components/Charts';
import { ColumnDef, VirtualTable } from './components/VirtualTable';
import { ShowAnalyticsView } from './components/ShowAnalyticsView';
import { SpaceSaverView } from './components/SpaceSaverView';
import { SettingsView } from './components/SettingsView';
import { buildPlexUrl, extractServerId, formatDurationCompact, formatDurationHours } from './utils/plex';
import { describeEpisodeIssues, describeMovieIssues } from './utils/diagnostics';
import {
  fetchInitialData,
  fetchMediaTracks,
  fetchTvEpisodesSearch,
  isStaticMode,
  savePlexServerId,
} from './utils/dataClient';
import { useIsMobile } from './utils/useIsMobile';
import { getCountryIso, getFlagUrl, isMissingOriginalAudio, shortCountryName } from './utils/flags';

function qualityBadgeClass(res: string): string {
  switch (res) {
    case '4K':
      return 'badge-quality q-4k';
    case 'FHD':
      return 'badge-quality q-fhd';
    case 'HD':
      return 'badge-quality q-hd';
    case 'Mixed':
      return 'badge-quality q-mixed';
    default:
      return 'badge-quality q-sd';
  }
}

function formatIsoDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function App() {
  const isMobile = useIsMobile();
  const [page, setPage] = useState<PageType>('movies');
  const [tvLevel, setTvLevel] = useState<TvViewLevel>('show');
  const [meta, setMeta] = useState<DbMeta | null>(null);
  const [movies, setMovies] = useState<MovieRow[]>([]);
  const [tvShows, setTvShows] = useState<TvShowRow[]>([]);
  const [tvSeasons, setTvSeasons] = useState<TvSeasonRow[]>([]);
  const [h264TvCandidates, setH264TvCandidates] = useState<H264TvCandidate[]>([]);
  const [tvEpisodes, setTvEpisodes] = useState<EpisodeRow[]>([]);
  const [tvEpisodesTotal, setTvEpisodesTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [breakdownMode, setBreakdownMode] = useState<BreakdownMode>('resolution');
  const [selectedSlice, setSelectedSlice] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const [movieFilters, setMovieFilters] = useState<Set<MovieFilterKey>>(new Set());
  const [tvFilters, setTvFilters] = useState<Set<TvFilterKey>>(new Set());

  const [sortKey, setSortKey] = useState<string>('title');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');

  // Inline track inspector (always shows all tracks; video language never triggers alerts)
  const [expandedRowKey, setExpandedRowKey] = useState<string | null>(null);
  const [inlineTracks, setInlineTracks] = useState<MediaStreamRow[]>([]);
  const [loadingTracks, setLoadingTracks] = useState(false);

  // Theme (dark / light) persisted safely
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return window.localStorage.getItem('plexTheme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem('plexTheme', theme);
    } catch {
      // Ignore if localStorage is blocked
    }
  }, [theme]);

  // Ignore Specials (Season 0) for TV Show list-level issue flags (default: true)
  const [ignoreSpecials, setIgnoreSpecials] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('plexIgnoreSpecials');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem('plexIgnoreSpecials', String(ignoreSpecials));
    } catch {
      // Ignore if localStorage is blocked
    }
  }, [ignoreSpecials]);

  // TV Show Quality calculation mode: mixed | min | max (default: mixed)
  const [tvQualityMode, setTvQualityMode] = useState<TvQualityMode>(() => {
    try {
      const saved = window.localStorage.getItem('plexTvQualityMode');
      if (saved === 'min' || saved === 'max' || saved === 'mixed') return saved;
      return 'mixed';
    } catch {
      return 'mixed';
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem('plexTvQualityMode', tvQualityMode);
    } catch {
      // Ignore if localStorage is blocked
    }
  }, [tvQualityMode]);

  function getShowQuality(s: TvShowRow): string {
    const minQ = (ignoreSpecials ? s.main_min_resolution : s.min_resolution) || s.resolution;
    const maxQ = (ignoreSpecials ? s.main_max_resolution : s.max_resolution) || s.resolution;
    if (tvQualityMode === 'min') return minQ;
    if (tvQualityMode === 'max') return maxQ;
    return minQ === maxQ ? maxQ : 'Mixed';
  }

  function getShowIssues(s: TvShowRow) {
    if (ignoreSpecials && s.main_wrong_video_eps !== undefined) {
      return {
        wrong_video: s.main_wrong_video_eps,
        wrong_tracks: s.main_wrong_tracks_eps ?? s.wrong_tracks_eps,
        missing_sub: s.main_missing_sub_eps ?? s.missing_sub_eps,
        en_sub_only: s.main_en_sub_only_eps ?? s.en_sub_only_eps,
        no_it_audio: s.main_no_it_audio_eps ?? s.no_it_audio_eps,
        missing_lang: s.main_missing_lang_eps ?? s.missing_lang_eps,
        unlabeled: s.main_unlabeled_eps ?? s.unlabeled_eps,
      };
    }
    return {
      wrong_video: s.wrong_video_eps,
      wrong_tracks: s.wrong_tracks_eps,
      missing_sub: s.missing_sub_eps,
      en_sub_only: s.en_sub_only_eps,
      no_it_audio: s.no_it_audio_eps,
      missing_lang: s.missing_lang_eps,
      unlabeled: s.unlabeled_eps,
    };
  }

  // Full Show Analytics view
  const [activeShow, setActiveShow] = useState<TvShowRow | null>(null);

  // Plex Server ID persisted server-side (works even if Chrome blocks localStorage)
  const [plexServerId, setPlexServerId] = useState<string>('');
  const [plexDialogOpen, setPlexDialogOpen] = useState(false);
  const [plexInput, setPlexInput] = useState('');

  useEffect(() => {
    setLoading(true);
    fetchInitialData()
      .then((res) => {
        setMeta(res.meta);
        setMovies(res.movies);
        setTvShows(res.tvShows);
        setTvSeasons(res.tvSeasons);
        setH264TvCandidates(res.h264TvCandidates);
        setPlexServerId(res.plexServerId);
      })
      .catch((err) => setError(String(err)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (page !== 'tv' || tvLevel !== 'episode') return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetchTvEpisodesSearch(search, controller.signal)
        .then((res) => {
          setTvEpisodes(res.data || []);
          setTvEpisodesTotal(res.total || 0);
        })
        .catch(() => {});
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [page, tvLevel, search]);

  function savePlexServer() {
    const id = extractServerId(plexInput);
    setPlexServerId(id);
    savePlexServerId(id);
    setPlexDialogOpen(false);
  }

  function switchPage(next: PageType) {
    if (next === page && !activeShow) return;
    setPage(next);
    setActiveShow(null);
    setExpandedRowKey(null);
    setSelectedSlice(null);
    setSearch('');
    setSortKey(next === 'movies' ? 'title' : 'size_gb');
    setSortDir(next === 'movies' ? 'asc' : 'desc');
  }

  function handleSort(key: string) {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(
        ['size_gb', 'avg_ep_gb', 'added_at', 'year', 'episodes', 'seasons'].includes(key) ? 'desc' : 'asc'
      );
    }
  }

  function toggleMovieFilter(k: MovieFilterKey) {
    setMovieFilters((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  }

  function toggleTvFilter(k: TvFilterKey) {
    setTvFilters((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  }

  function clearAllFilters() {
    setSearch('');
    setSelectedSlice(null);
    setMovieFilters(new Set());
    setTvFilters(new Set());
  }

  function handleMovieRowClick(m: MovieRow) {
    const key = `${m.metadata_id}-${m.file}`;
    if (expandedRowKey === key) {
      setExpandedRowKey(null);
      return;
    }
    setExpandedRowKey(key);
    setInlineTracks([]);
    setLoadingTracks(true);
    fetchMediaTracks(m.metadata_id)
      .then((tracks) => setInlineTracks(tracks))
      .finally(() => setLoadingTracks(false));
  }

  function handleEpisodeRowClick(ep: EpisodeRow) {
    const key = `ep-${ep.metadata_id}`;
    if (expandedRowKey === key) {
      setExpandedRowKey(null);
      return;
    }
    setExpandedRowKey(key);
    setInlineTracks([]);
    setLoadingTracks(true);
    fetchMediaTracks(ep.metadata_id)
      .then((tracks) => setInlineTracks(tracks))
      .finally(() => setLoadingTracks(false));
  }

  const movieCounts = useMemo(() => {
    const c = {
      wrong_video: 0,
      wrong_tracks: 0,
      missing_sub: 0,
      en_sub_only: 0,
      no_subs: 0,
      no_it_audio: 0,
      missing_orig_lang: 0,
      missing_lang: 0,
      unlabeled: 0,
      wrong_title: 0,
      wrong_year: 0,
      wrong_collection: 0,
      italian: 0,
      '4k': 0,
      large: 0,
    };
    for (const m of movies) {
      if (m.wrong_video) c.wrong_video++;
      if (m.check_tracks === 'Wrong tracks') c.wrong_tracks++;
      if (m.check_missingsub === 'Missing sub') c.missing_sub++;
      if (m.en_sub_only) c.en_sub_only++;
      if (m.no_subs) c.no_subs++;
      if (m.no_it_audio) c.no_it_audio++;
      if (isMissingOriginalAudio(m.countries, m.audio_langs, m.title, m.original_title)) c.missing_orig_lang++;
      if (m.check_missinglang === 'Missing lang') c.missing_lang++;
      if (m.has_unlabeled) c.unlabeled++;
      if (m.check_title === 'FALSE') c.wrong_title++;
      if (m.check_year === 'FALSE') c.wrong_year++;
      if (m.check_collection === 'FALSE') c.wrong_collection++;
      if (m.is_italian) c.italian++;
      if (m.resolution === '4K') c['4k']++;
      if (m.size_gb >= 15) c.large++;
    }
    return c;
  }, [movies]);

  const tvCounts = useMemo(() => {
    const c = {
      wrong_video: 0,
      wrong_tracks: 0,
      missing_sub: 0,
      en_sub_only: 0,
      no_it_audio: 0,
      missing_lang: 0,
      unlabeled: 0,
      wrong_title: 0,
      '4k': 0,
      multi_season: 0,
    };
    for (const s of tvShows) {
      const iss = getShowIssues(s);
      if (iss.wrong_video > 0) c.wrong_video++;
      if (iss.wrong_tracks > 0) c.wrong_tracks++;
      if (iss.missing_sub > 0) c.missing_sub++;
      if (iss.en_sub_only > 0) c.en_sub_only++;
      if (iss.no_it_audio > 0) c.no_it_audio++;
      if (iss.missing_lang > 0) c.missing_lang++;
      if (iss.unlabeled > 0) c.unlabeled++;
      if (s.wrong_title) c.wrong_title++;
      if (getShowQuality(s) === '4K') c['4k']++;
      if (s.seasons > 1) c.multi_season++;
    }
    return c;
  }, [tvShows, ignoreSpecials, tvQualityMode]);

  const moviesBaseFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return movies.filter((m) => {
      if (movieFilters.has('wrong_video') && !m.wrong_video) return false;
      if (movieFilters.has('wrong_tracks') && m.check_tracks !== 'Wrong tracks') return false;
      if (movieFilters.has('missing_sub') && m.check_missingsub !== 'Missing sub') return false;
      if (movieFilters.has('en_sub_only') && !m.en_sub_only) return false;
      if (movieFilters.has('no_subs') && !m.no_subs) return false;
      if (movieFilters.has('no_it_audio') && !m.no_it_audio) return false;
      if (movieFilters.has('missing_orig_lang') && !isMissingOriginalAudio(m.countries, m.audio_langs, m.title, m.original_title)) return false;
      if (movieFilters.has('missing_lang') && m.check_missinglang !== 'Missing lang') return false;
      if (movieFilters.has('unlabeled') && !m.has_unlabeled) return false;
      if (movieFilters.has('wrong_title') && m.check_title !== 'FALSE') return false;
      if (movieFilters.has('wrong_year') && m.check_year !== 'FALSE') return false;
      if (movieFilters.has('wrong_collection') && m.check_collection !== 'FALSE') return false;
      if (movieFilters.has('italian') && !m.is_italian) return false;
      if (movieFilters.has('4k') && m.resolution !== '4K') return false;
      if (movieFilters.has('large') && m.size_gb < 15) return false;

      if (q) {
        const hay = `${m.title} ${m.collection || ''} ${m.file} ${m.year || ''} ${m.video_codec || ''} ${m.resolution}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [movies, movieFilters, search]);

  const filteredMovies = useMemo(() => {
    const list = selectedSlice
      ? moviesBaseFiltered.filter((m) => {
          const key =
            breakdownMode === 'resolution'
              ? m.resolution
              : breakdownMode === 'codec'
                ? m.video_codec || 'unknown'
                : getDecadeLabel(m.year);
          return key === selectedSlice;
        })
      : moviesBaseFiltered;

    const dir = sortDir === 'asc' ? 1 : -1;
    return list.slice().sort((a, b) => {
      let av: string | number = '';
      let bv: string | number = '';
      switch (sortKey) {
        case 'collection': av = a.collection || ''; bv = b.collection || ''; break;
        case 'year': av = a.year ?? 0; bv = b.year ?? 0; break;
        case 'file': av = a.file || ''; bv = b.file || ''; break;
        case 'size_gb': av = a.size_gb; bv = b.size_gb; break;
        case 'resolution': av = a.resolution; bv = b.resolution; break;
        case 'video_codec': av = a.video_codec || ''; bv = b.video_codec || ''; break;
        case 'added_at': av = a.added_at_ts; bv = b.added_at_ts; break;
        default: av = a.title || ''; bv = b.title || '';
      }
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
      return String(av).localeCompare(String(bv), undefined, { sensitivity: 'base' }) * dir;
    });
  }, [moviesBaseFiltered, selectedSlice, breakdownMode, sortKey, sortDir]);

  const tvBaseFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tvShows.filter((s) => {
      const iss = getShowIssues(s);
      if (tvFilters.has('wrong_video') && iss.wrong_video === 0) return false;
      if (tvFilters.has('wrong_tracks') && iss.wrong_tracks === 0) return false;
      if (tvFilters.has('missing_sub') && iss.missing_sub === 0) return false;
      if (tvFilters.has('en_sub_only') && iss.en_sub_only === 0) return false;
      if (tvFilters.has('no_it_audio') && iss.no_it_audio === 0) return false;
      if (tvFilters.has('missing_lang') && iss.missing_lang === 0) return false;
      if (tvFilters.has('unlabeled') && iss.unlabeled === 0) return false;
      if (tvFilters.has('wrong_title') && !s.wrong_title) return false;
      if (tvFilters.has('4k') && getShowQuality(s) !== '4K') return false;
      if (tvFilters.has('multi_season') && s.seasons <= 1) return false;

      if (q) {
        const hay = `${s.title} ${s.folder || ''} ${s.year || ''} ${s.studio || ''} ${s.video_codec || ''} ${getShowQuality(s)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tvShows, tvFilters, search, ignoreSpecials, tvQualityMode]);

  const filteredTvShows = useMemo(() => {
    const list = selectedSlice
      ? tvBaseFiltered.filter((s) => {
          const key =
            breakdownMode === 'resolution'
              ? getShowQuality(s)
              : breakdownMode === 'codec'
                ? s.video_codec || 'unknown'
                : getDecadeLabel(s.year);
          return key === selectedSlice;
        })
      : tvBaseFiltered;

    const dir = sortDir === 'asc' ? 1 : -1;
    return list.slice().sort((a, b) => {
      let av: string | number = '';
      let bv: string | number = '';
      switch (sortKey) {
        case 'folder': av = a.folder || ''; bv = b.folder || ''; break;
        case 'seasons': av = a.seasons; bv = b.seasons; break;
        case 'episodes': av = a.episodes; bv = b.episodes; break;
        case 'size_gb': av = a.size_gb; bv = b.size_gb; break;
        case 'avg_ep_gb': av = a.avg_ep_gb; bv = b.avg_ep_gb; break;
        case 'resolution': av = getShowQuality(a); bv = getShowQuality(b); break;
        case 'added_at': av = a.added_at_ts; bv = b.added_at_ts; break;
        default: av = a.title || ''; bv = b.title || '';
      }
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
      return String(av).localeCompare(String(bv), undefined, { sensitivity: 'base' }) * dir;
    });
  }, [tvBaseFiltered, selectedSlice, breakdownMode, sortKey, sortDir, ignoreSpecials, tvQualityMode]);

  const filteredTvSeasons = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = tvSeasons.filter((s) => {
      if (selectedSlice && breakdownMode !== 'decade') {
        const key = breakdownMode === 'resolution' ? s.resolution : s.video_codec || 'unknown';
        if (key !== selectedSlice) return false;
      }
      if (q) {
        const hay = `${s.show_title} season ${s.season_num} ${s.video_codec || ''} ${s.resolution}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const dir = sortDir === 'asc' ? 1 : -1;
    return list.slice().sort((a, b) => {
      let av: string | number = a.show_title;
      let bv: string | number = b.show_title;
      if (sortKey === 'season_num') { av = a.season_num; bv = b.season_num; }
      else if (sortKey === 'episodes') { av = a.episodes; bv = b.episodes; }
      else if (sortKey === 'size_gb') { av = a.size_gb; bv = b.size_gb; }
      else if (sortKey === 'avg_ep_gb') { av = a.avg_ep_gb; bv = b.avg_ep_gb; }
      else if (sortKey === 'added_at') { av = a.added_at_ts; bv = b.added_at_ts; }
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
      return String(av).localeCompare(String(bv), undefined, { sensitivity: 'base' }) * dir;
    });
  }, [tvSeasons, search, selectedSlice, breakdownMode, sortKey, sortDir]);

  // Dynamic Stats
  const stats = useMemo(() => {
    if (page === 'movies') {
      const totalGb = Math.round(filteredMovies.reduce((s, m) => s + (m.size_gb || 0), 0));
      const totalMs = filteredMovies.reduce((s, m) => s + (m.length_ms || 0), 0);
      const avgGb = filteredMovies.length ? (totalGb / filteredMovies.length).toFixed(2) : '0.00';
      const clean = filteredMovies.filter(
        (m) => !m.wrong_video && m.check_tracks === 'FALSE' && m.check_missingsub === 'FALSE' && !m.has_unlabeled
      ).length;
      const healthPct = filteredMovies.length ? ((clean / filteredMovies.length) * 100).toFixed(1) : '100.0';
      return {
        totalGb,
        totalMs,
        count: filteredMovies.length,
        subCount: `Avg ${avgGb} GB / film`,
        healthPct,
        flaggedCount: filteredMovies.length - clean,
      };
    } else {
      const totalGb = Math.round(filteredTvShows.reduce((s, sh) => s + (sh.size_gb || 0), 0));
      const totalMs = filteredTvShows.reduce((s, sh) => s + (sh.duration_ms || 0), 0);
      const totalEps = filteredTvShows.reduce((s, sh) => s + sh.episodes, 0);
      const clean = filteredTvShows.filter((sh) => {
        const iss = getShowIssues(sh);
        return iss.wrong_video === 0 && iss.wrong_tracks === 0 && iss.missing_sub === 0 && iss.unlabeled === 0;
      }).length;
      const healthPct = filteredTvShows.length ? ((clean / filteredTvShows.length) * 100).toFixed(1) : '100.0';
      return {
        totalGb,
        totalMs,
        count: filteredTvShows.length,
        subCount: `${totalEps.toLocaleString()} total episodes`,
        healthPct,
        flaggedCount: filteredTvShows.length - clean,
      };
    }
  }, [page, filteredMovies, filteredTvShows, ignoreSpecials]);

  const movieColumns: ColumnDef<MovieRow>[] = useMemo(
    () =>
      isMobile
        ? [
            {
              key: 'title',
              label: 'TITLE',
              width: '56%',
              render: (m) => {
                const hasHardIssue = m.wrong_video || m.check_tracks === 'Wrong tracks';
                const hasSoftIssue =
                  m.check_title === 'FALSE' || m.check_year === 'FALSE' || m.check_missingsub === 'Missing sub';
                return (
                  <span title={m.title}>
                    {hasHardIssue && <span className="issue-dot red" />}
                    {!hasHardIssue && hasSoftIssue && <span className="issue-dot amber" />}
                    {m.title}
                  </span>
                );
              },
            },
            { key: 'size_gb', label: 'SIZE', width: '21%', align: 'right', render: (m) => `${m.size_gb.toFixed(1)} GB` },
            {
              key: 'resolution',
              label: 'QUALITY',
              width: '23%',
              align: 'right',
              render: (m) => <span className={qualityBadgeClass(m.resolution)}>{m.resolution}</span>,
            },
          ]
        : [
            { key: 'collection', label: 'COLLECTION', width: '13%', render: (m) => m.collection || '' },
            {
              key: 'title',
              label: 'TITLE',
              width: '21%',
              render: (m) => {
                const hasHardIssue = m.wrong_video || m.check_tracks === 'Wrong tracks';
                const hasSoftIssue =
                  m.check_title === 'FALSE' || m.check_year === 'FALSE' || m.check_missingsub === 'Missing sub';
                return (
                  <span title={m.title}>
                    {hasHardIssue && <span className="issue-dot red" title="Video/Track issue" />}
                    {!hasHardIssue && hasSoftIssue && <span className="issue-dot amber" title="Subtitle or naming issue" />}
                    {m.title}
                  </span>
                );
              },
            },
            { key: 'year', label: 'YEAR', width: '6%', align: 'right', render: (m) => m.year ?? '—' },
            { key: 'file', label: 'FILENAME', width: '31%', render: (m) => <span style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>{m.file}</span> },
            { key: 'size_gb', label: 'SIZE (GB)', width: '8%', align: 'right', render: (m) => m.size_gb.toFixed(2) },
            { key: 'resolution', label: 'QUALITY', width: '6%', render: (m) => <span className={qualityBadgeClass(m.resolution)}>{m.resolution}</span> },
            { key: 'video_codec', label: 'CODEC', width: '6%', render: (m) => m.video_codec || '—' },
            { key: 'added_at', label: 'ADDED', width: '9%', render: (m) => m.added_at },
          ],
    [isMobile]
  );

  const tvShowColumns: ColumnDef<TvShowRow>[] = useMemo(
    () =>
      isMobile
        ? [
            {
              key: 'title',
              label: 'SHOW',
              width: '58%',
              render: (s) => {
                const iss = getShowIssues(s);
                return (
                  <span title={s.title}>
                    {(iss.wrong_tracks > 0 || iss.wrong_video > 0) && <span className="issue-dot red" />}
                    {iss.wrong_tracks === 0 && iss.wrong_video === 0 && (s.wrong_title || iss.missing_sub > 0) && (
                      <span className="issue-dot amber" />
                    )}
                    {s.title}
                  </span>
                );
              },
            },
            { key: 'episodes', label: 'EPS', width: '17%', align: 'right', render: (s) => s.episodes.toLocaleString() },
            { key: 'size_gb', label: 'SIZE', width: '25%', align: 'right', render: (s) => `${Math.round(s.size_gb).toLocaleString()} GB` },
          ]
        : [
            {
              key: 'title',
              label: 'SHOW',
              width: '24%',
              render: (s) => {
                const iss = getShowIssues(s);
                return (
                  <span title={s.title}>
                    {(iss.wrong_tracks > 0 || iss.wrong_video > 0) && (
                      <span className="issue-dot red" title="Episodes with video/track issues" />
                    )}
                    {iss.wrong_tracks === 0 && iss.wrong_video === 0 && (s.wrong_title || iss.missing_sub > 0) && (
                      <span className="issue-dot amber" title="Title or subtitle issue" />
                    )}
                    {s.title}
                  </span>
                );
              },
            },
            { key: 'folder', label: 'FOLDER', width: '24%', render: (s) => <span style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>{s.folder || '—'}</span> },
            { key: 'seasons', label: '#SEASONS', width: '7%', align: 'right', render: (s) => s.seasons },
            { key: 'episodes', label: '#EPISODES', width: '8%', align: 'right', render: (s) => s.episodes.toLocaleString() },
            { key: 'size_gb', label: 'SIZE (GB)', width: '9%', align: 'right', render: (s) => s.size_gb.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) },
            { key: 'avg_ep_gb', label: 'AVG / EP (GB)', width: '10%', align: 'right', render: (s) => s.avg_ep_gb.toFixed(2) },
            {
              key: 'resolution',
              label: 'QUALITY',
              width: '8%',
              render: (s) => {
                const q = getShowQuality(s);
                return <span className={qualityBadgeClass(q)}>{q}</span>;
              },
            },
            { key: 'added_at', label: 'ADDED', width: '10%', render: (s) => s.added_at },
          ],
    [isMobile, ignoreSpecials, tvQualityMode]
  );

  const tvSeasonColumns: ColumnDef<TvSeasonRow>[] = useMemo(
    () =>
      isMobile
        ? [
            { key: 'show_title', label: 'SHOW', width: '54%', render: (s) => s.show_title },
            { key: 'season_num', label: 'SEASON', width: '22%', align: 'right', render: (s) => `S${s.season_num}` },
            { key: 'size_gb', label: 'SIZE', width: '24%', align: 'right', render: (s) => `${s.size_gb.toFixed(1)} GB` },
          ]
        : [
            { key: 'show_title', label: 'SHOW', width: '28%', render: (s) => s.show_title },
            { key: 'season_num', label: 'SEASON', width: '10%', align: 'right', render: (s) => `Season ${s.season_num}` },
            { key: 'episodes', label: '#EPISODES', width: '10%', align: 'right', render: (s) => s.episodes },
            { key: 'size_gb', label: 'SIZE (GB)', width: '12%', align: 'right', render: (s) => s.size_gb.toFixed(2) },
            { key: 'avg_ep_gb', label: 'AVG / EP (GB)', width: '12%', align: 'right', render: (s) => s.avg_ep_gb.toFixed(2) },
            { key: 'resolution', label: 'QUALITY', width: '9%', render: (s) => <span className={qualityBadgeClass(s.resolution)}>{s.resolution}</span> },
            { key: 'video_codec', label: 'CODEC', width: '9%', render: (s) => s.video_codec || '—' },
            { key: 'added_at', label: 'ADDED', width: '10%', render: (s) => s.added_at },
          ],
    [isMobile]
  );

  const tvEpisodeColumns: ColumnDef<EpisodeRow>[] = useMemo(
    () => [
      { key: 'show_title', label: 'SHOW', width: '20%', render: (e) => e.show_title || '—' },
      { key: 'season_num', label: 'EP', width: '8%', render: (e) => `S${String(e.season_num).padStart(2, '0')}E${String(e.ep_num).padStart(2, '0')}` },
      { key: 'title', label: 'TITLE', width: '22%', render: (e) => e.title },
      { key: 'file', label: 'FILENAME', width: '24%', render: (e) => <span style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>{e.file}</span> },
      { key: 'size_gb', label: 'SIZE (GB)', width: '7%', align: 'right', render: (e) => e.size_gb.toFixed(2) },
      { key: 'resolution', label: 'QUALITY', width: '6%', render: (e) => <span className={qualityBadgeClass(e.resolution)}>{e.resolution}</span> },
      { key: 'video_codec', label: 'CODEC', width: '5%', render: (e) => e.video_codec || '—' },
      { key: 'added_at', label: 'ADDED', width: '8%', render: (e) => e.added_at },
    ],
    []
  );

  const hasActiveFilters =
    search.trim().length > 0 ||
    selectedSlice !== null ||
    (page === 'movies' ? movieFilters.size > 0 : tvFilters.size > 0);

  function renderInlineTracksPanel(item: MovieRow | EpisodeRow, isMovie: boolean) {
    const m = isMovie ? (item as MovieRow) : null;
    const ep = !isMovie ? (item as EpisodeRow) : null;
    const visibleTracks = inlineTracks;

    const diagnostics = m
      ? describeMovieIssues(m, loadingTracks ? undefined : inlineTracks)
      : ep
        ? describeEpisodeIssues(ep, loadingTracks ? undefined : inlineTracks)
        : [];

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {isMobile && m && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 12px', fontSize: 12, color: 'var(--md-sys-color-on-surface-variant)' }}>
            <div><strong style={{ color: 'var(--md-sys-color-on-surface)' }}>Year:</strong> {m.year ?? '—'}</div>
            <div><strong style={{ color: 'var(--md-sys-color-on-surface)' }}>Codec:</strong> {m.video_codec || '—'} ({m.resolution})</div>
            <div><strong style={{ color: 'var(--md-sys-color-on-surface)' }}>Size:</strong> {m.size_gb.toFixed(2)} GB</div>
            <div><strong style={{ color: 'var(--md-sys-color-on-surface)' }}>Added:</strong> {m.added_at}</div>
            {m.collection && (
              <div style={{ gridColumn: '1 / -1' }}>
                <strong style={{ color: 'var(--md-sys-color-on-surface)' }}>Collection:</strong> {m.collection}
              </div>
            )}
            <div style={{ gridColumn: '1 / -1', wordBreak: 'break-all' }}>
              <strong style={{ color: 'var(--md-sys-color-on-surface)' }}>File:</strong> {m.file}
            </div>
          </div>
        )}
        <div className="diagnostic-box">
          {diagnostics.map((d, i) => (
            <div key={i} className={`diagnostic-item ${d.severity}`}>
              <span>{d.severity === 'ok' ? '✓' : '•'}</span>
              <span>{d.text}</span>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <div className="check-grid">
            {m && (
              <>
                {m.countries &&
                  m.countries
                    .split(',')
                    .map((rawCountry) => {
                      const country = rawCountry.trim();
                      const iso = getCountryIso(country);
                      return (
                        <span
                          key={country}
                          className="check-chip"
                          style={{
                            background: 'var(--md-sys-color-surface-container-high)',
                            color: 'var(--md-sys-color-on-surface)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                          }}
                          title={`Origin country: ${country}`}
                        >
                          {iso && (
                            <img
                              src={getFlagUrl(iso)}
                              alt={iso.toUpperCase()}
                              width={16}
                              height={12}
                              style={{ borderRadius: 2, objectFit: 'cover', display: 'block' }}
                            />
                          )}
                          <span>{shortCountryName(country)}</span>
                        </span>
                      );
                    })}
                <span className={`check-chip ${m.wrong_video ? 'bad' : 'ok'}`}>
                  Video: {m.wrong_video ? '≠ 1 track' : '1 track'}
                </span>
                <span className={`check-chip ${m.check_tracks === 'FALSE' ? 'ok' : 'bad'}`}>
                  {m.check_tracks === 'FALSE' ? 'No duplicate tracks' : 'Duplicate tracks'}
                </span>
                <span
                  className={`check-chip ${
                    m.no_it_audio ||
                    m.check_missinglang === 'Missing lang' ||
                    isMissingOriginalAudio(m.countries, m.audio_langs, m.title, m.original_title)
                      ? 'warn'
                      : 'ok'
                  }`}
                >
                  Audio:{' '}
                  {m.is_italian
                    ? m.no_it_audio
                      ? 'Missing Italian'
                      : 'Italian'
                    : m.no_it_audio
                      ? 'Original only (no Italian)'
                      : isMissingOriginalAudio(m.countries, m.audio_langs, m.title, m.original_title)
                        ? 'Missing original language'
                        : m.check_missinglang === 'Missing lang'
                          ? 'Italian only (missing original)'
                          : 'Original + Italian'}
                </span>
                <span
                  className={`check-chip ${
                    m.is_italian
                      ? 'ok'
                      : m.no_subs
                        ? 'warn'
                        : m.check_missingsub === 'FALSE'
                          ? 'ok'
                          : m.en_sub_only
                            ? 'warn'
                            : 'bad'
                  }`}
                >
                  Subtitle:{' '}
                  {m.is_italian
                    ? inlineTracks.some((t) => t.track_type === 'subtitle' && (t.language === 'it' || t.language === 'ita'))
                      ? 'Italian subtitle'
                      : 'Optional'
                    : m.no_subs
                      ? 'None'
                      : m.check_missingsub === 'FALSE'
                        ? 'Italian subtitle'
                        : m.en_sub_only
                          ? 'English only'
                          : 'Missing Italian subtitle'}
                </span>
                {m.has_unlabeled === 1 && <span className="check-chip bad">Unlabeled track</span>}
                {m.check_title === 'FALSE' && <span className="check-chip warn">Title mismatch</span>}
                {m.check_year === 'FALSE' && <span className="check-chip warn">Year mismatch</span>}
                {m.check_collection === 'FALSE' && <span className="check-chip warn">Collection mismatch</span>}
              </>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {m?.tmdb_id && (
              <a
                href={`https://www.themoviedb.org/movie/${m.tmdb_id}`}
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
                href={buildPlexUrl(item.metadata_id, m ? m.title : `${ep?.show_title || ''} ${ep?.title || ''}`, plexServerId)}
                target="_blank"
                rel="noopener noreferrer"
                className="m3-tonal-btn"
                onClick={(e) => e.stopPropagation()}
              >
                <ExternalLink size={14} />
                Open in Plex
              </a>
            )}
          </div>
        </div>

        {loadingTracks ? (
          <div style={{ fontSize: 12.5, color: 'var(--md-sys-color-on-surface-variant)' }}>Loading audio &amp; subtitle streams...</div>
        ) : (
          <div style={{ overflowX: 'auto', width: '100%' }}>
            <table className="mini-table" style={{ maxWidth: 720 }}>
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
                    <td>{t.codec || '—'}</td>
                    <td>{t.forced ? 'True' : 'False'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  const activeItemsForCharts = useMemo(
    () =>
      page === 'movies'
        ? moviesBaseFiltered
        : tvBaseFiltered.map((s) => ({
            resolution: getShowQuality(s),
            video_codec: s.video_codec,
            year: s.year,
          })),
    [page, moviesBaseFiltered, tvBaseFiltered, ignoreSpecials, tvQualityMode]
  );

  if (loading) {
    return (
      <div className="m3-app-shell" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 800, color: 'var(--md-sys-color-primary)', marginBottom: 6 }}>
            Loading Plex Library...
          </div>
          <div style={{ fontSize: 13, color: 'var(--md-sys-color-on-surface-variant)' }}>Analyzing movies, TV shows, durations, and streams</div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="m3-app-shell" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div style={{ color: 'var(--md-sys-color-error)', fontWeight: 600 }}>Failed to load database: {error}</div>
      </div>
    );
  }

  const movieChipDefs: { key: MovieFilterKey; label: string; count: number }[] = [
    { key: 'wrong_video', label: '≠1 Video', count: movieCounts.wrong_video },
    { key: 'wrong_tracks', label: 'Wrong Tracks', count: movieCounts.wrong_tracks },
    { key: 'missing_sub', label: 'No IT Sub', count: movieCounts.missing_sub },
    { key: 'en_sub_only', label: 'EN Sub Only', count: movieCounts.en_sub_only },
    { key: 'no_subs', label: 'No Subs', count: movieCounts.no_subs },
    { key: 'no_it_audio', label: 'No IT Audio', count: movieCounts.no_it_audio },
    { key: 'missing_orig_lang', label: 'Missing Orig. Lang', count: movieCounts.missing_orig_lang },
    { key: 'missing_lang', label: '< 2 Audio', count: movieCounts.missing_lang },
    { key: 'unlabeled', label: 'Unlabeled', count: movieCounts.unlabeled },
    { key: 'wrong_title', label: 'Wrong Title', count: movieCounts.wrong_title },
    { key: 'wrong_year', label: 'Wrong Year', count: movieCounts.wrong_year },
    { key: 'wrong_collection', label: 'Wrong Coll.', count: movieCounts.wrong_collection },
    { key: 'italian', label: 'Italian', count: movieCounts.italian },
    { key: '4k', label: '4K', count: movieCounts['4k'] },
    { key: 'large', label: '>15 GB', count: movieCounts.large },
  ];

  const tvChipDefs: { key: TvFilterKey; label: string; count: number }[] = [
    { key: 'wrong_video', label: '≠1 Video', count: tvCounts.wrong_video },
    { key: 'wrong_tracks', label: 'Wrong Tracks', count: tvCounts.wrong_tracks },
    { key: 'missing_sub', label: 'No IT Sub', count: tvCounts.missing_sub },
    { key: 'en_sub_only', label: 'EN Sub Only', count: tvCounts.en_sub_only },
    { key: 'no_it_audio', label: 'No IT Audio', count: tvCounts.no_it_audio },
    { key: 'missing_lang', label: '< 2 Audio', count: tvCounts.missing_lang },
    { key: 'unlabeled', label: 'Unlabeled', count: tvCounts.unlabeled },
    { key: 'wrong_title', label: 'Wrong Title', count: tvCounts.wrong_title },
    { key: '4k', label: '4K', count: tvCounts['4k'] },
    { key: 'multi_season', label: 'Multi-Season', count: tvCounts.multi_season },
  ];

  return (
    <div className="m3-app-shell">
      {/* Authentic Material Design 3 Navigation Rail */}
      <aside className="m3-nav-rail">
        <div className="m3-rail-brand" title="Plex Analytics">
          <img
            src={`${import.meta.env.BASE_URL}favicon.svg`}
            alt="Plex Analytics"
            width={34}
            height={34}
            style={{ display: 'block' }}
          />
        </div>

        <nav className="m3-rail-items">
          <button
            type="button"
            className={`m3-rail-btn ${page === 'movies' ? 'active' : ''}`}
            onClick={() => switchPage('movies')}
          >
            <span className="m3-rail-indicator">
              <Film size={20} />
            </span>
            <span className="m3-rail-label">Movies</span>
          </button>

          <button
            type="button"
            className={`m3-rail-btn ${page === 'tv' ? 'active' : ''}`}
            onClick={() => switchPage('tv')}
          >
            <span className="m3-rail-indicator">
              <Tv size={20} />
            </span>
            <span className="m3-rail-label">TV Shows</span>
          </button>

          <button
            type="button"
            className={`m3-rail-btn ${page === 'optimizer' ? 'active' : ''}`}
            onClick={() => switchPage('optimizer')}
          >
            <span className="m3-rail-indicator">
              <Sparkles size={20} />
            </span>
            <span className="m3-rail-label">H.265</span>
          </button>
        </nav>

        <button
          type="button"
          className={`m3-rail-btn ${page === 'settings' ? 'active' : ''}`}
          onClick={() => switchPage('settings')}
          title="Settings"
        >
          <span className="m3-rail-indicator">
            <Settings size={19} />
          </span>
          <span className="m3-rail-label">Settings</span>
        </button>

        <button
          type="button"
          className={`m3-rail-btn ${plexServerId ? 'active' : ''}`}
          onClick={() => {
            setPlexInput(plexServerId);
            setPlexDialogOpen(true);
          }}
          title={plexServerId ? `Linked Plex Server: ${plexServerId}` : 'Link your app.plex.tv Server ID'}
        >
          <span className="m3-rail-indicator">
            <Link2 size={19} />
          </span>
          <span className="m3-rail-label">Plex Link</span>
        </button>
      </aside>

      {/* Main Workspace */}
      <main className="m3-main">
        {page === 'settings' ? (
          <SettingsView
            theme={theme}
            onThemeChange={setTheme}
            ignoreSpecials={ignoreSpecials}
            onIgnoreSpecialsChange={setIgnoreSpecials}
            tvQualityMode={tvQualityMode}
            onTvQualityModeChange={setTvQualityMode}
          />
        ) : page === 'optimizer' ? (
          <SpaceSaverView
            tvCandidates={h264TvCandidates}
            movies={movies}
            tvShows={tvShows}
            plexServerId={plexServerId}
            onOpenShow={(sh) => {
              setPage('tv');
              setActiveShow(sh);
            }}
          />
        ) : page === 'tv' && activeShow ? (
          <ShowAnalyticsView
            show={activeShow}
            plexServerId={plexServerId}
            onBack={() => setActiveShow(null)}
          />
        ) : (
          <>
            {/* M3 Top Bar */}
            <header className="m3-top-bar">
              <h1 className="m3-page-title">{page === 'movies' ? 'Movies' : 'TV Shows'}</h1>

              <div className="m3-search-bar">
                <Search size={18} style={{ color: 'var(--md-sys-color-on-surface-variant)', flexShrink: 0 }} />
                <input
                  type="text"
                  placeholder={
                    page === 'movies'
                      ? 'Search title, filename, collection, year...'
                      : 'Search show, folder, season, filename...'
                  }
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                {search && (
                  <button
                    type="button"
                    className="m3-search-clear"
                    onClick={() => setSearch('')}
                    aria-label="Clear search"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>

              <div
                className="m3-meta-badge"
                title={`Database: ${meta?.dbPath || ''}\nLatest item added: ${formatIsoDateTime(meta?.latestAddedAt)}`}
              >
                <Clock size={15} style={{ color: 'var(--md-sys-color-primary)' }} />
                <span>Last updated</span>
                <strong>{formatIsoDateTime(meta?.dbModifiedAt)}</strong>
              </div>
            </header>

            {/* 4 M3 Expressive KPI Cards */}
            <section className="m3-kpi-grid">
              <div className="m3-kpi-card primary-tonal">
                <div className="m3-kpi-label">
                  <HardDrive size={14} /> Total Size
                </div>
                <div className="m3-kpi-value">{stats.totalGb.toLocaleString()} GB</div>
                <div className="m3-kpi-sub">{(stats.totalGb / 1024).toFixed(2)} TB</div>
              </div>

              <div className="m3-kpi-card">
                <div className="m3-kpi-label">
                  {page === 'movies' ? <Film size={14} /> : <Tv size={14} />}
                  {page === 'movies' ? 'Movies' : 'TV Shows'}
                </div>
                <div className="m3-kpi-value">{stats.count.toLocaleString()}</div>
                <div className="m3-kpi-sub">{stats.subCount}</div>
              </div>

              <div className="m3-kpi-card">
                <div className="m3-kpi-label">
                  <Timer size={14} /> Total Duration
                </div>
                <div className="m3-kpi-value">{formatDurationCompact(stats.totalMs)}</div>
                <div className="m3-kpi-sub">{formatDurationHours(stats.totalMs)}</div>
              </div>

              <div className="m3-kpi-card tertiary-tonal">
                <div className="m3-kpi-label">
                  <HeartPulse size={14} /> Library Health
                </div>
                <div className="m3-kpi-value">{stats.healthPct}%</div>
                <div className="m3-kpi-sub">{stats.flaggedCount.toLocaleString()} with track/sub flags</div>
              </div>
            </section>

            {/* Charts Row */}
            <section className="m3-charts-row">
              <BreakdownPieChart
                items={activeItemsForCharts}
                mode={breakdownMode}
                onModeChange={setBreakdownMode}
                selectedSlice={selectedSlice}
                onSelectSlice={setSelectedSlice}
              />
              <CumulativeSizeChart items={page === 'movies' ? filteredMovies : filteredTvShows} />
            </section>

            {/* M3 Filter Chips Row */}
            <section className="m3-chips-bar">
              {page === 'tv' && (
                <div className="m3-segmented" style={{ marginRight: 6 }}>
                  {((isStaticMode ? ['show', 'season'] : ['show', 'season', 'episode']) as TvViewLevel[]).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      className={`m3-seg-btn ${tvLevel === lvl ? 'active' : ''}`}
                      onClick={() => {
                        setTvLevel(lvl);
                        setExpandedRowKey(null);
                        setSortKey(lvl === 'show' ? 'size_gb' : 'show_title');
                        setSortDir(lvl === 'show' ? 'desc' : 'asc');
                      }}
                    >
                      {tvLevel === lvl && <Check size={13} />}
                      <span style={{ textTransform: 'capitalize' }}>{lvl}</span>
                    </button>
                  ))}
                </div>
              )}

              {page === 'movies'
                ? movieChipDefs.map((chip) => {
                    const active = movieFilters.has(chip.key);
                    return (
                      <button
                        key={chip.key}
                        type="button"
                        className={`m3-chip ${active ? 'selected' : ''}`}
                        onClick={() => toggleMovieFilter(chip.key)}
                      >
                        {active && <Check size={14} />}
                        {chip.key === 'italian' && (
                          <img
                            src={getFlagUrl('it')}
                            alt="IT"
                            width={15}
                            height={11}
                            style={{ borderRadius: 2, objectFit: 'cover', display: 'block' }}
                          />
                        )}
                        <span>{chip.label}</span>
                        <span className="m3-chip-count">{chip.count.toLocaleString()}</span>
                      </button>
                    );
                  })
                : tvLevel === 'show' &&
                  tvChipDefs.map((chip) => {
                    const active = tvFilters.has(chip.key);
                    return (
                      <button
                        key={chip.key}
                        type="button"
                        className={`m3-chip ${active ? 'selected' : ''}`}
                        onClick={() => toggleTvFilter(chip.key)}
                      >
                        {active && <Check size={14} />}
                        <span>{chip.label}</span>
                        <span className="m3-chip-count">{chip.count.toLocaleString()}</span>
                      </button>
                    );
                  })}

              {hasActiveFilters && (
                <button type="button" className="m3-text-btn" onClick={clearAllFilters}>
                  <X size={14} />
                  Clear all
                </button>
              )}
            </section>

            {/* Main Data Table */}
            {page === 'movies' ? (
              <VirtualTable
                rows={filteredMovies}
                columns={movieColumns}
                rowKey={(m) => `${m.metadata_id}-${m.file}`}
                sortKey={sortKey}
                sortDir={sortDir}
                onSort={handleSort}
                onRowClick={handleMovieRowClick}
                expandedRowKey={expandedRowKey}
                renderExpandedRow={(m) => renderInlineTracksPanel(m, true)}
                footerLegend={
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                      <span className="issue-dot red" />
                      Video / Duplicate track error
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                      <span className="issue-dot amber" />
                      Subtitle / Naming warning
                    </span>
                  </span>
                }
              />
            ) : tvLevel === 'show' ? (
              <VirtualTable
                rows={filteredTvShows}
                columns={tvShowColumns}
                rowKey={(s) => s.metadata_id}
                sortKey={sortKey}
                sortDir={sortDir}
                onSort={handleSort}
                onRowClick={(s) => setActiveShow(s)}
                footerLegend={
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                      <span className="issue-dot red" />
                      Video / Duplicate track error
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                      <span className="issue-dot amber" />
                      Subtitle / Folder warning
                    </span>
                  </span>
                }
              />
            ) : tvLevel === 'season' ? (
              <VirtualTable
                rows={filteredTvSeasons}
                columns={tvSeasonColumns}
                rowKey={(s) => s.season_id}
                sortKey={sortKey}
                sortDir={sortDir}
                onSort={handleSort}
                onRowClick={(s) => {
                  const found = tvShows.find((sh) => sh.metadata_id === s.show_id);
                  if (found) setActiveShow(found);
                }}
              />
            ) : (
              <VirtualTable
                rows={tvEpisodes}
                columns={tvEpisodeColumns}
                rowKey={(e) => `ep-${e.metadata_id}`}
                sortKey={sortKey}
                sortDir={sortDir}
                onSort={handleSort}
                onRowClick={handleEpisodeRowClick}
                expandedRowKey={expandedRowKey}
                renderExpandedRow={(e) => renderInlineTracksPanel(e, false)}
                emptyMessage={`Showing top 300 of ${tvEpisodesTotal.toLocaleString()} episodes. Use Search to narrow down.`}
              />
            )}
          </>
        )}
      </main>

      {/* M3 Dialog: Link app.plex.tv Server ID */}
      {plexDialogOpen && (
        <div className="m3-dialog-backdrop" onClick={() => setPlexDialogOpen(false)}>
          <div className="m3-dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 700 }}>
              Link your Plex Server (app.plex.tv)
            </h2>
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--md-sys-color-on-surface-variant)', lineHeight: 1.5, overflowWrap: 'anywhere' }}>
              Paste any URL from your Plex Web library (e.g.{' '}
              <code style={{ color: 'var(--md-sys-color-primary)', wordBreak: 'break-all' }}>
                app.plex.tv/desktop/#!/server/abc123.../details?...
              </code>
              ) or your Server Machine Identifier. Once linked, &ldquo;Open in Plex&rdquo; buttons will appear on every
              movie, show, and episode and jump straight to it.
            </p>
            <input
              type="text"
              className="m3-text-field"
              placeholder="Paste app.plex.tv URL or Server ID"
              value={plexInput}
              onChange={(e) => setPlexInput(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="m3-text-btn" onClick={() => setPlexDialogOpen(false)}>
                Cancel
              </button>
              <button type="button" className="m3-tonal-btn" onClick={savePlexServer}>
                Save Server Link
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
