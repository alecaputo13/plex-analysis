import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  ArrowDown,
  BarChart2,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleDot,
  Clock,
  Copy,
  ExternalLink,
  Film,
  Flame,
  GripVertical,
  Inbox,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Tv,
  Upload,
  UserX,
  X,
  Zap,
} from 'lucide-react';
import {
  EpisodeRow,
  MediaRequest,
  MediaStreamRow,
  MovieRow,
  RequestAction,
  RequestMediaType,
  RequestPriority,
  RequestStatus,
  ShowSeasonAnalytics,
  StreamingPlatform,
  TvShowRow,
} from '../types';
import { ColumnDef } from './VirtualTable';
import { NotesSection } from './NotesSection';
import { NotificationBell } from './NotificationBell';
import {
  addMediaNote,
  AppNotification,
  AuthUser,
  createMediaRequest,
  deleteMediaRequest,
  dispatchNoteNotifications,
  getProfileHandle,
  MediaNote,
  MediaRequestInput,
  resolveUserDisplayName,
  updateMediaRequest,
  updateMediaRequestAssignee,
  updateMediaRequestStatus,
  UserProfile,
} from '../utils/firebase';
import {
  getLanguageFlagUrl,
  getLanguageIso2,
  getLanguageLabel,
  LIBRARY_LANGUAGES,
} from '../utils/languages';
import { fetchMediaTracks, fetchShowAnalytics } from '../utils/dataClient';
import { describeMovieIssues, describeShowIssues, isMovieWrongCollection, isMovieWrongTitle } from '../utils/diagnostics';
import { getCountryIso, getFlagUrl, isMissingOriginalAudio, shortCountryName } from '../utils/flags';
import { buildPlexUrl } from '../utils/plex';
import { codecBadgeClass, formatCodec } from '../utils/codec';
import { runFilterTransition, toVtRowName } from '../utils/transitions';
import { useIsMobile } from '../utils/useIsMobile';

const PLATFORM_LABELS: Record<StreamingPlatform, string> = {
  netflix: 'Netflix',
  prime: 'Prime',
  apple: 'Apple TV',
  disney: 'Disney+',
  nowtv: 'NOW TV',
  raiplay: 'RaiPlay',
  none: '—',
};

function detectPlatformFromUrl(rawUrl: string): StreamingPlatform {
  const trimmed = rawUrl.trim();
  if (!trimmed) return 'none';
  let host = '';
  try {
    const parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    host = parsed.hostname.toLowerCase();
  } catch {
    host = trimmed.toLowerCase();
  }
  if (host.includes('netflix.')) return 'netflix';
  if (host.includes('primevideo.') || host.includes('amazon.')) return 'prime';
  if (host.includes('tv.apple.com') || host.includes('apple.com')) return 'apple';
  if (host.includes('disneyplus.') || host.includes('disney.') || host.includes('hotstar.')) return 'disney';
  if (host.includes('nowtv.') || host.includes('now.sky.')) return 'nowtv';
  if (host.includes('raiplay.')) return 'raiplay';
  return 'none';
}

function extractDomainLabel(rawUrl: string): string {
  try {
    const host = new URL(rawUrl).hostname.replace(/^www\./i, '');
    return host || 'Link';
  } catch {
    return 'Link';
  }
}

function extractStreamingId(platform: StreamingPlatform, rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (platform === 'disney') {
    const entityMatch = trimmed.match(/(entity-[a-zA-Z0-9-]+)/i);
    if (entityMatch) return entityMatch[1];
    try {
      const segs = new URL(trimmed).pathname.split('/').filter(Boolean);
      const last = segs[segs.length - 1];
      return last || null;
    } catch {
      return null;
    }
  }
  if (platform === 'netflix') {
    const nfMatch = trimmed.match(/(?:title|watch)\/(\d+)/i);
    if (nfMatch) return nfMatch[1];
    return null;
  }
  return null;
}

function formatUnshackleSeasons(seasons: number[]): string {
  if (seasons.length === 0) return '';
  const sorted = Array.from(new Set(seasons)).toSorted((a, b) => a - b);
  const pad = (n: number) => `S${String(n).padStart(2, '0')}`;
  const parts: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === prev + 1) {
      prev = sorted[i];
    } else {
      parts.push(start === prev ? pad(start) : `${pad(start)}-${pad(prev)}`);
      start = sorted[i];
      prev = sorted[i];
    }
  }
  parts.push(start === prev ? pad(start) : `${pad(start)}-${pad(prev)}`);
  return parts.join(',');
}

function buildNetflixCommand(req: MediaRequest, streamId: string): string {
  const langs = Array.from(new Set(req.languages.map((l) => getLanguageIso2(l))));
  const hasIta = langs.includes('it');
  const otherLang = langs.find((l) => l !== 'it');

  let langFlags: string;
  if (hasIta && otherLang) {
    langFlags = `-vl "${otherLang}" -al "${otherLang},it" -sl "it"`;
  } else if (hasIta || langs.length === 0) {
    langFlags = `-vl "it" -al "it"`;
  } else {
    langFlags = `-vl "${langs[0]}" -al "${langs.join(',')}" -sl "it"`;
  }

  const seasonArg = req.mediaType === 'show' ? formatUnshackleSeasons(req.seasons) : '';
  const seasonFlag = seasonArg ? `-w ${seasonArg} ` : '';

  return `uv run unshackle dl ${langFlags} -fs --sub-format srt -nc -v h.264 -q 1080 -a aac --vaults-only ${seasonFlag}NF ${streamId} -fc it`;
}

function buildDisneyCommand(req: MediaRequest, streamId: string): string {
  const langs = Array.from(new Set(req.languages.map((l) => getLanguageIso2(l))));
  const hasIta = langs.includes('it');
  const otherLang = langs.find((l) => l !== 'it');

  let audioLangs: string;
  if (hasIta && otherLang) {
    audioLangs = `${otherLang},it`;
  } else if (hasIta || langs.length === 0) {
    audioLangs = 'it';
  } else {
    audioLangs = langs.join(',');
  }

  const seasonArg = req.mediaType === 'show' ? formatUnshackleSeasons(req.seasons) : '';
  const seasonFlag = seasonArg ? `-w ${seasonArg} ` : '';
  const movieFlag = req.mediaType === 'movie' ? '-m ' : '';

  return `poetry run vt dl -al ${audioLangs} -sl it -nc -ab 256 ${seasonFlag}DisneyPlus ${movieFlag}${streamId}`;
}

function buildDownloadCommand(req: MediaRequest, streamId: string): string | null {
  if (req.platform === 'netflix') return buildNetflixCommand(req, streamId);
  if (req.platform === 'disney') return buildDisneyCommand(req, streamId);
  return null;
}

const ALL_SEASONS = Array.from({ length: 30 }, (_, i) => i + 1);

function parseTmdbInput(raw: string, mediaType: RequestMediaType): { tmdbId: string; tmdbUrl: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { tmdbId: '', tmdbUrl: '' };
  const urlMatch = trimmed.match(/themoviedb\.org\/(?:movie|tv)\/(\d+)/i);
  if (urlMatch) {
    const id = urlMatch[1];
    const url = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://www.themoviedb.org/${mediaType === 'movie' ? 'movie' : 'tv'}/${id}`;
    return { tmdbId: id, tmdbUrl: url };
  }
  const bareId = trimmed.match(/^(?:tmdb[:\s]+)?(\d+)$/i);
  if (bareId) {
    const id = bareId[1];
    return {
      tmdbId: id,
      tmdbUrl: `https://www.themoviedb.org/${mediaType === 'movie' ? 'movie' : 'tv'}/${id}`,
    };
  }
  return { tmdbId: '', tmdbUrl: /^https?:\/\//i.test(trimmed) ? trimmed : '' };
}

function formatSeasonsCompact(seasons: number[]): string {
  if (!seasons || seasons.length === 0) return '—';
  const sorted = seasons.toSorted((a, b) => a - b);
  const ranges: string[] = [];
  const hasSpecials = sorted[0] === 0;
  if (hasSpecials) {
    ranges.push('S0');
  }
  const regular = hasSpecials ? sorted.slice(1) : sorted;
  if (regular.length > 0) {
    let start = regular[0];
    let prev = regular[0];
    for (let i = 1; i < regular.length; i++) {
      if (regular[i] === prev + 1) {
        prev = regular[i];
      } else {
        ranges.push(start === prev ? `S${start}` : `S${start}–S${prev}`);
        start = regular[i];
        prev = regular[i];
      }
    }
    ranges.push(start === prev ? `S${start}` : `S${start}–S${prev}`);
  }
  return ranges.join(', ');
}

function renderPriorityIcon(p: RequestPriority, size = 11): React.ReactNode {
  if (p === 'high') return <Flame size={size} />;
  if (p === 'medium') return <Zap size={size} />;
  return <ArrowDown size={size} />;
}

const STATUS_SECTIONS: { status: RequestStatus; label: string; emptyText: string }[] = [
  { status: 'OPEN', label: 'Open', emptyText: 'No open requests.' },
  { status: 'IN_PROGRESS', label: 'In Progress', emptyText: 'No requests in progress.' },
  { status: 'DONE', label: 'Done', emptyText: 'No completed requests.' },
  { status: 'ARCHIVED', label: 'Archived', emptyText: 'No archived requests.' },
];

function renderStatusIcon(st: RequestStatus, size = 13): React.ReactNode {
  if (st === 'OPEN') return <CircleDot size={size} />;
  if (st === 'IN_PROGRESS') return <Clock size={size} />;
  if (st === 'DONE') return <CheckCircle2 size={size} />;
  return <Archive size={size} />;
}

function getCompletedDate(r: MediaRequest): Date | null {
  return r.completedAt ?? r.updatedAt ?? r.createdAt;
}

function formatCompletionDuration(opened: Date | null, completed: Date | null): string | null {
  if (!opened || !completed) return null;
  const diffMs = Math.max(0, completed.getTime() - opened.getTime());
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays === 0) {
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    if (diffHours < 1) return 'same day';
    return `${diffHours}h`;
  }
  return `${diffDays} ${diffDays === 1 ? 'day' : 'days'}`;
}

function statusBadgeClass(st: RequestStatus): string {
  if (st === 'OPEN') return 'req-status-badge open';
  if (st === 'DONE') return 'req-status-badge done';
  if (st === 'ARCHIVED') return 'req-status-badge archived';
  return 'req-status-badge in-progress';
}

function statusLabel(st: RequestStatus): string {
  if (st === 'OPEN') return 'OPEN';
  if (st === 'IN_PROGRESS') return 'IN PROGRESS';
  return st;
}

const PLATFORM_FILTER_OPTIONS: { value: Exclude<StreamingPlatform, 'none'>; label: string; dotColor: string }[] = [
  { value: 'netflix', label: 'Netflix', dotColor: 'linear-gradient(135deg, #e60813, #b20710)' },
  { value: 'prime', label: 'Prime', dotColor: '#0578ff' },
  { value: 'apple', label: 'Apple TV', dotColor: 'linear-gradient(180deg, #3f3f3f, #161616)' },
  { value: 'disney', label: 'Disney+', dotColor: 'linear-gradient(215deg, #032538, #2ec4d4)' },
  { value: 'nowtv', label: 'NOW TV', dotColor: 'linear-gradient(135deg, #0d7a82, #062f33)' },
  { value: 'raiplay', label: 'RaiPlay', dotColor: 'linear-gradient(215deg, #00e0d9, #0c6cff)' },
];

const PRIORITY_FILTER_OPTIONS: { value: RequestPriority; label: string }[] = [
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];

type RequestExtraFilter = 'movies' | 'shows' | 'new_upload' | 'replace';

// Persist Requests tab filters, sorting, and section open/close state across tab switches
const persistedRequestsState: {
  search: string;
  expandedSections: RequestStatus[];
  extraFilters: RequestExtraFilter[];
  priorityFilters: RequestPriority[];
  platformFilters: StreamingPlatform[];
  assigneeFilters: string[];
  sortKey: string;
  sortDir: 'asc' | 'desc';
} = {
  search: '',
  expandedSections: ['OPEN', 'IN_PROGRESS'],
  extraFilters: [],
  priorityFilters: [],
  platformFilters: [],
  assigneeFilters: [],
  sortKey: 'createdAt',
  sortDir: 'asc',
};

interface RequestsViewProps {
  requests: MediaRequest[];
  movies: MovieRow[];
  tvShows: TvShowRow[];
  notesByKey: Map<string, MediaNote[]>;
  user: AuthUser | null;
  canWrite: boolean;
  allProfiles: UserProfile[];
  plexServerId: string;
  notifications: AppNotification[];
  onSelectNotification: (notif: AppNotification) => void;
  onOpenShow: (show: TvShowRow, requestId?: string) => void;
  focusedRequestId: string | null;
  onClearFocusedRequest: () => void;
  initialExpandedRequestId?: string | null;
  restoreScrollTop?: number | null;
  onExpandedRequestChange?: (req: { id: string; title: string } | null) => void;
}

const PLATFORM_LOGO_URLS: Partial<Record<StreamingPlatform, string>> = {
  disney: 'https://store-images.s-microsoft.com/image/apps.55921.14495311847124170.7646206e-bd82-4cf0-8b8c-d06a67bc302c.f939755d-cf85-415a-80dc-b98e3ccacd22',
  netflix: 'https://yt3.googleusercontent.com/3b73AYEMMfa3SX5KJMeygio9smTPvrPrpicuQZbfQ_2DN7dV_ApiRM4CdYjSprEy1YYvt_9b=s900-c-k-c0x00ffffff-no-rj',
  prime: 'https://m.media-amazon.com/images/I/31W9hs7w0JL.png',
  apple: 'https://m.media-amazon.com/images/I/61jw9jE9EhL.png',
  nowtv: 'https://yt3.googleusercontent.com/vN77TUCNXdx3byx-9IBhdVsc0tDMQVU3tcjTzJDNoT4EnNTmMpUZjVknjq6lfbNm6Q8aSemc=s900-c-k-c0x00ffffff-no-rj',
  raiplay: 'https://play-lh.googleusercontent.com/Lb_FBks2dK6PrdoeWLqfUiJ6TAP3yKf-eGz0STTWS3nctEYTgKV4ixBVAyCigZMCE-QJveHGFuE69-HBJ0Cyig',
};

const PLEX_LOGO_URL = 'https://m.media-amazon.com/images/I/21hopceMfJL.png';
const TMDB_LOGO_URL = 'https://play-lh.googleusercontent.com/HqnJHPBfX2FU_NLkb5gEBCNdO8lzx0ZTWM2QmwTQENkrcGAIVhzjbrzGzipfX8cEt6pHC1BTcVed3lGa_ApL';

function renderPlatformLogo(platform: StreamingPlatform): React.ReactNode {
  const logoUrl = PLATFORM_LOGO_URLS[platform];
  if (logoUrl) {
    return <img src={logoUrl} alt="" className="req-link-circle-img" referrerPolicy="no-referrer" />;
  }
  return <ExternalLink size={15} />;
}

export const RequestsView: React.FC<RequestsViewProps> = ({
  requests,
  movies,
  tvShows,
  notesByKey,
  user,
  canWrite,
  allProfiles,
  plexServerId,
  notifications,
  onSelectNotification,
  onOpenShow,
  focusedRequestId,
  onClearFocusedRequest,
  initialExpandedRequestId = null,
  restoreScrollTop = null,
  onExpandedRequestChange,
}) => {
  const isMobile = useIsMobile();
  const topBarRef = useRef<HTMLElement>(null);
  const [contentWidth, setContentWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? Math.max(320, window.innerWidth - 140) : 1200
  );

  useEffect(() => {
    const el = topBarRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 0) setContentWidth(w);
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  const dialogId = useId();
  const dialogTitleId = `${dialogId}-title`;
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [search, setSearch] = useState(() => persistedRequestsState.search);
  const [appliedSearch, setAppliedSearch] = useState(() => persistedRequestsState.search);

  useEffect(() => {
    if (search === appliedSearch) return;
    const timer = window.setTimeout(() => {
      runFilterTransition(() => setAppliedSearch(search));
    }, 100);
    return () => window.clearTimeout(timer);
  }, [search, appliedSearch]);
  // Default: Open and In Progress expanded; Done and Archived collapsed
  const [expandedSections, setExpandedSections] = useState<Set<RequestStatus>>(
    () => new Set<RequestStatus>(persistedRequestsState.expandedSections)
  );
  const [renderedSections, setRenderedSections] = useState<Set<RequestStatus>>(
    () => new Set<RequestStatus>(persistedRequestsState.expandedSections)
  );

  // Sync renderedSections immediately when a section opens (zero flash)
  let needsSyncOpen = false;
  for (const st of expandedSections) {
    if (!renderedSections.has(st)) {
      needsSyncOpen = true;
      break;
    }
  }
  if (needsSyncOpen) {
    const merged = new Set(renderedSections);
    for (const st of expandedSections) merged.add(st);
    setRenderedSections(merged);
  }

  useEffect(() => {
    const closing: RequestStatus[] = [];
    for (const st of renderedSections) {
      if (!expandedSections.has(st)) closing.push(st);
    }
    if (closing.length === 0) return;
    const animOff =
      document.documentElement.getAttribute('data-animations') === 'off' ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (animOff) {
      setRenderedSections(new Set(expandedSections));
      return;
    }
    const timer = window.setTimeout(() => {
      setRenderedSections((prev) => {
        const next = new Set(prev);
        for (const st of closing) {
          if (!expandedSections.has(st)) next.delete(st);
        }
        return next;
      });
    }, 230);
    return () => window.clearTimeout(timer);
  }, [expandedSections, renderedSections]);
  const [extraFilters, setExtraFilters] = useState<Set<RequestExtraFilter>>(
    () => new Set<RequestExtraFilter>(persistedRequestsState.extraFilters)
  );
  const [priorityFilters, setPriorityFilters] = useState<Set<RequestPriority>>(
    () => new Set<RequestPriority>(persistedRequestsState.priorityFilters)
  );
  const [platformFilters, setPlatformFilters] = useState<Set<StreamingPlatform>>(
    () => new Set<StreamingPlatform>(persistedRequestsState.platformFilters)
  );
  const [assigneeFilters, setAssigneeFilters] = useState<Set<string>>(
    () => new Set<string>(persistedRequestsState.assigneeFilters)
  );
  const [sortKey, setSortKey] = useState<string>(() => persistedRequestsState.sortKey);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(() => persistedRequestsState.sortDir);

  useEffect(() => {
    persistedRequestsState.search = search;
    persistedRequestsState.expandedSections = Array.from(expandedSections);
    persistedRequestsState.extraFilters = Array.from(extraFilters);
    persistedRequestsState.priorityFilters = Array.from(priorityFilters);
    persistedRequestsState.platformFilters = Array.from(platformFilters);
    persistedRequestsState.assigneeFilters = Array.from(assigneeFilters);
    persistedRequestsState.sortKey = sortKey;
    persistedRequestsState.sortDir = sortDir;
  }, [search, expandedSections, extraFilters, priorityFilters, platformFilters, assigneeFilters, sortKey, sortDir]);
  const [expandedReqId, setExpandedReqId] = useState<string | null>(() => initialExpandedRequestId ?? null);
  const [renderedReqId, setRenderedReqId] = useState<string | null>(() => initialExpandedRequestId ?? null);

  useEffect(() => {
    if (!onExpandedRequestChange) return;
    if (!expandedReqId) {
      onExpandedRequestChange(null);
      return;
    }
    const found = requests.find((r) => r.id === expandedReqId);
    onExpandedRequestChange(found ? { id: found.id, title: found.title } : null);
  }, [expandedReqId, requests, onExpandedRequestChange]);

  useEffect(() => {
    return () => {
      onExpandedRequestChange?.(null);
    };
  }, [onExpandedRequestChange]);

  if (expandedReqId !== null && renderedReqId !== expandedReqId) {
    setRenderedReqId(expandedReqId);
  }

  useEffect(() => {
    if (expandedReqId === null && renderedReqId !== null) {
      const animOff =
        document.documentElement.getAttribute('data-animations') === 'off' ||
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (animOff) {
        setRenderedReqId(null);
        return;
      }
      const timer = window.setTimeout(() => {
        setRenderedReqId(null);
      }, 200);
      return () => window.clearTimeout(timer);
    }
  }, [expandedReqId, renderedReqId]);
  const [copiedStreamReqId, setCopiedStreamReqId] = useState<string | null>(null);
  const [confirmDeleteReq, setConfirmDeleteReq] = useState<MediaRequest | null>(null);
  const deleteDialogRef = useRef<HTMLDialogElement>(null);
  const [draggingReqId, setDraggingReqId] = useState<string | null>(null);

  useEffect(() => {
    const dlg = deleteDialogRef.current;
    if (!dlg) return;
    if (confirmDeleteReq) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [confirmDeleteReq]);
  const [dragOverStatus, setDragOverStatus] = useState<RequestStatus | null>(null);

  // Loaded tracks/seasons for live library comparison on expanded request
  const [compareMovieTracks, setCompareMovieTracks] = useState<MediaStreamRow[]>([]);
  const [compareShowSeasons, setCompareShowSeasons] = useState<ShowSeasonAnalytics[]>([]);
  const [compareShowEpisodes, setCompareShowEpisodes] = useState<EpisodeRow[]>([]);
  const [loadingCompare, setLoadingCompare] = useState(false);

  // Modal Form State
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingRequest, setEditingRequest] = useState<MediaRequest | null>(null);
  const [formMediaType, setFormMediaType] = useState<RequestMediaType>('movie');
  const [formTitle, setFormTitle] = useState('');
  const [formPlatformUrl, setFormPlatformUrl] = useState('');
  const [formTmdbRaw, setFormTmdbRaw] = useState('');
  const [formPriority, setFormPriority] = useState<RequestPriority>('medium');
  const [formLanguages, setFormLanguages] = useState<string[]>(['ITA']);
  const [formAction, setFormAction] = useState<RequestAction>('new');
  const [formSeasons, setFormSeasons] = useState<number[]>([1]);
  const [seasonPage, setSeasonPage] = useState<0 | 1 | 2>(0);
  const [seasonSearch, setSeasonSearch] = useState('');
  const [formInitialNote, setFormInitialNote] = useState('');
  const [noteMentionQuery, setNoteMentionQuery] = useState<string | null>(null);
  const [noteMentionStart, setNoteMentionStart] = useState<number>(-1);
  const [noteMentionIdx, setNoteMentionIdx] = useState<number>(0);
  const noteInputRef = useRef<HTMLInputElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const pendingScrollReqRef = useRef<{ id: string; smooth: boolean } | null>(null);
  const [instantExpandReqId, setInstantExpandReqId] = useState<string | null>(() => initialExpandedRequestId ?? null);
  const [isInitialMount, setIsInitialMount] = useState(true);
  const [scrollTrigger, setScrollTrigger] = useState(0);
  const mountedOnRequestsRef = useRef(false);
  const pendingRestoreScrollRef = useRef<number | null>(restoreScrollTop);

  // Clear initial mount instant-expand flag after first paint so subsequent open/close animations work normally
  useEffect(() => {
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setIsInitialMount(false));
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, []);

  // Re-lock saved scroll position after async comparison box finishes loading (unless user scrolled manually)
  useEffect(() => {
    if (pendingRestoreScrollRef.current === null) return;
    const scroller = topBarRef.current?.closest('.m3-main') as HTMLElement | null;
    if (!scroller) return;
    const cancelRestore = () => {
      pendingRestoreScrollRef.current = null;
    };
    scroller.addEventListener('wheel', cancelRestore, { passive: true, once: true });
    scroller.addEventListener('touchstart', cancelRestore, { passive: true, once: true });
    scroller.addEventListener('pointerdown', cancelRestore, { passive: true, once: true });
    return () => {
      scroller.removeEventListener('wheel', cancelRestore);
      scroller.removeEventListener('touchstart', cancelRestore);
      scroller.removeEventListener('pointerdown', cancelRestore);
    };
  }, []);

  useEffect(() => {
    const targetTop = pendingRestoreScrollRef.current;
    if (targetTop === null || loadingCompare) return;
    const scroller = topBarRef.current?.closest('.m3-main') as HTMLElement | null;
    if (!scroller) return;
    const raf = requestAnimationFrame(() => {
      if (pendingRestoreScrollRef.current === targetTop) {
        scroller.scrollTop = targetTop;
        pendingRestoreScrollRef.current = null;
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [loadingCompare]);

  // Clear initial instant-expand flag after first paint so subsequent open/close animations work normally
  useEffect(() => {
    if (!instantExpandReqId || pendingScrollReqRef.current) return;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setInstantExpandReqId(null));
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [instantExpandReqId]);

  useEffect(() => {
    mountedOnRequestsRef.current = true;
    return () => {
      mountedOnRequestsRef.current = false;
    };
  }, []);
  const [formError, setFormError] = useState<string | null>(null);
  const [savedAnotherMsg, setSavedAnotherMsg] = useState<string | null>(null);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [langSearch, setLangSearch] = useState('');

  // Fast TMDB lookup maps into existing Plex library
  const moviesByTmdb = useMemo(() => {
    const map = new Map<string, MovieRow[]>();
    for (const m of movies) {
      if (!m.tmdb_id) continue;
      const arr = map.get(m.tmdb_id);
      if (arr) arr.push(m);
      else map.set(m.tmdb_id, [m]);
    }
    return map;
  }, [movies]);

  const showsByTmdb = useMemo(() => {
    const map = new Map<string, TvShowRow>();
    for (const s of tvShows) {
      if (s.tmdb_id) map.set(s.tmdb_id, s);
    }
    return map;
  }, [tvShows]);

  function focusAndScrollToRequest(target: MediaRequest, smooth: boolean) {
    setExpandedSections((prev) => {
      if (prev.has(target.status)) return prev;
      const next = new Set(prev);
      next.add(target.status);
      return next;
    });
    // Only clear filters that would actually hide the target request
    const hiddenByType =
      (extraFilters.has('movies') && !extraFilters.has('shows') && target.mediaType !== 'movie') ||
      (extraFilters.has('shows') && !extraFilters.has('movies') && target.mediaType !== 'show');
    const hiddenByAction =
      (extraFilters.has('new_upload') && !extraFilters.has('replace') && target.action !== 'new') ||
      (extraFilters.has('replace') && !extraFilters.has('new_upload') && target.action !== 'replace');
    if (hiddenByType || hiddenByAction) {
      setExtraFilters(new Set());
    }
    if (priorityFilters.size > 0 && !priorityFilters.has(target.priority)) {
      setPriorityFilters(new Set());
    }
    if (platformFilters.size > 0 && !platformFilters.has(target.platform)) {
      setPlatformFilters(new Set());
    }
    const targetAssigneeKey = target.assigneeEmail ? target.assigneeEmail.toLowerCase() : 'unassigned';
    if (assigneeFilters.size > 0 && !assigneeFilters.has(targetAssigneeKey)) {
      setAssigneeFilters(new Set());
    }
    const q = search.trim().toLowerCase();
    if (q) {
      const displayAuthor = resolveUserDisplayName(target.authorEmail, target.authorName, allProfiles);
      const hay = `${target.title} ${PLATFORM_LABELS[target.platform]} ${target.languages.join(' ')} ${displayAuthor} ${target.authorName} ${target.tmdbId}`.toLowerCase();
      if (!hay.includes(q)) {
        setSearch('');
        setAppliedSearch('');
      }
    }
    pendingScrollReqRef.current = { id: target.id, smooth };
    setInstantExpandReqId(target.id);
    setExpandedReqId(target.id);
    setScrollTrigger((n) => n + 1);
  }

  // Handle jumping to a specific request from a Notification click or Back from Show Analytics
  useEffect(() => {
    if (!focusedRequestId) return;
    const target = requests.find((r) => r.id === focusedRequestId);
    if (!target) return;
    // Coming from another page: snap straight to the fully-expanded request in one frame.
    // Already on Requests page: expand immediately (no height-shift jump) and smoothly scroll once.
    const alreadyOnPage = mountedOnRequestsRef.current;
    focusAndScrollToRequest(target, alreadyOnPage);
    onClearFocusedRequest();
  }, [focusedRequestId, requests, onClearFocusedRequest, extraFilters, priorityFilters, platformFilters, assigneeFilters, search, allProfiles]);

  // Single clean scroll once the instantly-expanded section & row are in the DOM
  useEffect(() => {
    const pending = pendingScrollReqRef.current;
    if (!pending || expandedReqId !== pending.id) return;
    let cancelled = false;

    const raf = requestAnimationFrame(() => {
      if (cancelled) return;
      const el = document.getElementById(`req-row-${pending.id}`);
      if (!el) return;
      const scroller = el.closest('.m3-main') as HTMLElement | null;
      const animOff =
        document.documentElement.getAttribute('data-animations') === 'off' ||
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const behavior: ScrollBehavior = pending.smooth && !animOff ? 'smooth' : 'instant';
      if (scroller) {
        const elRect = el.getBoundingClientRect();
        const scrollerRect = scroller.getBoundingClientRect();
        const targetTop = Math.max(0, scroller.scrollTop + (elRect.top - scrollerRect.top) - 16);
        scroller.scrollTo({ top: targetTop, behavior });
      } else {
        el.scrollIntoView({ behavior, block: 'start' });
      }
      pendingScrollReqRef.current = null;
      // Clear instant-expand flag on the next frame so normal closing animates smoothly
      requestAnimationFrame(() => {
        if (!cancelled) setInstantExpandReqId(null);
      });
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [expandedReqId, expandedSections, requests, scrollTrigger]);

  // Load detailed stream/season analytics when expanding a request that matches Plex
  useEffect(() => {
    if (!expandedReqId) return;
    const req = requests.find((r) => r.id === expandedReqId);
    if (!req || !req.tmdbId) {
      setCompareMovieTracks([]);
      setCompareShowSeasons([]);
      setCompareShowEpisodes([]);
      return;
    }
    if (req.mediaType === 'movie') {
      const matched = moviesByTmdb.get(req.tmdbId)?.[0];
      if (!matched) {
        setCompareMovieTracks([]);
        return;
      }
      let active = true;
      setLoadingCompare(true);
      fetchMediaTracks(matched.metadata_id)
        .then((tr) => {
          if (active) setCompareMovieTracks(tr);
        })
        .finally(() => {
          if (active) setLoadingCompare(false);
        });
      return () => {
        active = false;
      };
    } else {
      const matched = showsByTmdb.get(req.tmdbId);
      if (!matched) {
        setCompareShowSeasons([]);
        setCompareShowEpisodes([]);
        return;
      }
      let active = true;
      setLoadingCompare(true);
      fetchShowAnalytics(matched.metadata_id)
        .then((res) => {
          if (active) {
            setCompareShowSeasons(res.seasons || []);
            setCompareShowEpisodes(res.episodes || []);
          }
        })
        .finally(() => {
          if (active) setLoadingCompare(false);
        });
      return () => {
        active = false;
      };
    }
  }, [expandedReqId, requests, moviesByTmdb, showsByTmdb]);

  // Fallback for <dialog closedby="any"> on browsers lacking closedBy (e.g. Safari)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const onClose = () => {
      setDialogOpen(false);
    };
    dialog.addEventListener('close', onClose);

    let cleanupClick: (() => void) | undefined;
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const onBackdropClick = (event: MouseEvent) => {
        if (event.target !== dialog) return;
        const rect = dialog.getBoundingClientRect();
        const inside =
          rect.top <= event.clientY &&
          event.clientY <= rect.top + rect.height &&
          rect.left <= event.clientX &&
          event.clientX <= rect.left + rect.width;
        if (!inside) closeDialog();
      };
      dialog.addEventListener('click', onBackdropClick);
      cleanupClick = () => dialog.removeEventListener('click', onBackdropClick);
    }
    return () => {
      dialog.removeEventListener('close', onClose);
      cleanupClick?.();
    };
  }, []);

  const formDetectedPlatform = useMemo(
    () => detectPlatformFromUrl(formPlatformUrl),
    [formPlatformUrl]
  );

  // Live TMDB check inside the modal form
  const formParsedTmdb = useMemo(
    () => parseTmdbInput(formTmdbRaw, formMediaType),
    [formTmdbRaw, formMediaType]
  );

  const formMatchedMovie = useMemo(
    () => (formMediaType === 'movie' && formParsedTmdb.tmdbId ? moviesByTmdb.get(formParsedTmdb.tmdbId)?.[0] || null : null),
    [formMediaType, formParsedTmdb.tmdbId, moviesByTmdb]
  );

  const formMatchedShow = useMemo(
    () => (formMediaType === 'show' && formParsedTmdb.tmdbId ? showsByTmdb.get(formParsedTmdb.tmdbId) || null : null),
    [formMediaType, formParsedTmdb.tmdbId, showsByTmdb]
  );

  // Block duplicate incomplete requests for the same item (or overlapping seasons for TV shows)
  const conflictingRequest = useMemo(() => {
    const tmdbId = formParsedTmdb.tmdbId;
    if (!tmdbId) return null;
    for (const r of requests) {
      if (editingRequest && r.id === editingRequest.id) continue;
      if (r.status === 'DONE') continue;
      if (r.mediaType !== formMediaType) continue;
      if (r.tmdbId !== tmdbId) continue;
      if (formMediaType === 'show') {
        const overlaps =
          r.seasons.length === 0 ||
          formSeasons.length === 0 ||
          r.seasons.some((s) => formSeasons.includes(s));
        if (!overlaps) continue;
      }
      return r;
    }
    return null;
  }, [requests, editingRequest, formParsedTmdb.tmdbId, formMediaType, formSeasons]);

  const skipAutoActionRef = useRef(false);

  // Auto-suggest action = 'replace' and pre-fill title if blank when TMDB matches an existing Plex item
  useEffect(() => {
    if (!dialogOpen || editingRequest) return;
    if (skipAutoActionRef.current) {
      skipAutoActionRef.current = false;
      return;
    }
    const match = formMatchedMovie || formMatchedShow;
    if (match) {
      setFormAction('replace');
      if (!formTitle.trim()) {
        setFormTitle(match.title);
      }
    }
  }, [formMatchedMovie, formMatchedShow, dialogOpen, editingRequest]);

  function openNewDialog(mediaType: RequestMediaType) {
    if (!user || !canWrite) return;
    setEditingRequest(null);
    setFormMediaType(mediaType);
    setFormTitle('');
    setFormPlatformUrl('');
    setFormTmdbRaw('');
    setFormPriority('medium');
    setFormLanguages(['ITA']);
    setFormAction('new');
    setFormSeasons([1]);
    setSeasonPage(0);
    setSeasonSearch('');
    setFormInitialNote('');
    setNoteMentionQuery(null);
    setFormError(null);
    setSavedAnotherMsg(null);
    setLangSearch('');
    setDialogOpen(true);
    dialogRef.current?.showModal();
  }

  function openEditDialog(req: MediaRequest) {
    setEditingRequest(req);
    setFormMediaType(req.mediaType);
    setFormTitle(req.title);
    setFormPlatformUrl(req.platformUrl);
    setFormTmdbRaw(req.tmdbUrl || req.tmdbId);
    setFormPriority(req.priority);
    setFormLanguages(req.languages.length > 0 ? req.languages : ['ITA']);
    setFormAction(req.action);
    setFormSeasons(req.seasons.length > 0 ? req.seasons : [1]);
    setSeasonPage(0);
    setSeasonSearch('');
    setFormInitialNote('');
    setNoteMentionQuery(null);
    setFormError(null);
    setSavedAnotherMsg(null);
    setLangSearch('');
    setDialogOpen(true);
    dialogRef.current?.showModal();
  }

  function openDuplicateDialog(req: MediaRequest) {
    if (!user || !canWrite) return;
    skipAutoActionRef.current = true;
    setEditingRequest(null);
    setFormMediaType(req.mediaType);
    setFormTitle(req.title);
    setFormPlatformUrl(req.platformUrl);
    setFormTmdbRaw(req.tmdbUrl || req.tmdbId);
    setFormPriority(req.priority);
    setFormLanguages(req.languages.length > 0 ? req.languages : ['ITA']);
    setFormAction(req.action);
    if (req.mediaType === 'show') {
      const maxSeason = req.seasons.length > 0 ? Math.max(...req.seasons) : 0;
      const nextSeason = maxSeason > 0 && maxSeason < 30 ? maxSeason + 1 : 1;
      setFormSeasons([nextSeason]);
      setSeasonPage(Math.min(2, Math.floor((nextSeason - 1) / 10)) as 0 | 1 | 2);
    } else {
      setFormSeasons([1]);
      setSeasonPage(0);
    }
    setSeasonSearch('');
    setFormInitialNote('');
    setNoteMentionQuery(null);
    setFormError(null);
    setSavedAnotherMsg(null);
    setLangSearch('');
    setDialogOpen(true);
    dialogRef.current?.showModal();
  }

  function closeDialog() {
    const dialog = dialogRef.current;
    if (!dialog || !dialog.open) return;
    dialog.close();
  }

  function toggleLanguage(iso3: string) {
    setFormError(null);
    setFormLanguages((prev) => {
      if (prev.includes(iso3)) {
        return prev.filter((l) => l !== iso3);
      }
      if (prev.length >= 2) return prev;
      return [...prev, iso3];
    });
  }

  function toggleSeason(num: number) {
    setFormError(null);
    setFormSeasons((prev) =>
      prev.includes(num) ? prev.filter((n) => n !== num) : [...prev, num].toSorted((a, b) => a - b)
    );
  }

  async function submitRequest(keepOpenForAnother: boolean) {
    if (!user || !canWrite || formSubmitting) return;

    const cleanTitle = formTitle.trim();
    if (!cleanTitle) {
      setFormError('Title is required.');
      return;
    }

    const cleanPlatformUrl = formPlatformUrl.trim();
    if (cleanPlatformUrl && !/^https?:\/\/.+/i.test(cleanPlatformUrl)) {
      setFormError('Enter a valid http:// or https:// streaming URL, or leave it blank.');
      return;
    }

    if (!formTmdbRaw.trim() || !formParsedTmdb.tmdbUrl) {
      setFormError('A valid TMDB URL (https://www.themoviedb.org/...) or numeric TMDB ID is required.');
      return;
    }

    if (formLanguages.length < 1 || formLanguages.length > 2) {
      setFormError('Select 1 or 2 languages.');
      return;
    }

    if (formMediaType === 'show' && formSeasons.length === 0) {
      setFormError('Select at least 1 season for a TV show request.');
      return;
    }

    if (conflictingRequest) {
      return;
    }

    const payload: MediaRequestInput = {
      mediaType: formMediaType,
      title: cleanTitle,
      platform: cleanPlatformUrl ? detectPlatformFromUrl(cleanPlatformUrl) : 'none',
      platformUrl: cleanPlatformUrl,
      tmdbUrl: formParsedTmdb.tmdbUrl,
      tmdbId: formParsedTmdb.tmdbId,
      priority: formPriority,
      languages: formLanguages,
      action: formAction,
      seasons: formMediaType === 'show' ? formSeasons : [],
    };

    setFormSubmitting(true);
    setFormError(null);
    setSavedAnotherMsg(null);
    try {
      if (editingRequest) {
        await updateMediaRequest(editingRequest, payload, allProfiles, user);
        closeDialog();
      } else {
        const newId = await createMediaRequest(payload, allProfiles, user);
        const cleanNote = formInitialNote.trim();
        if (cleanNote) {
          await addMediaNote('request', 0, cleanNote, user, newId);
          await dispatchNoteNotifications({
            itemType: 'request',
            itemId: 0,
            requestId: newId,
            ownerEmail: user.email || undefined,
            itemTitle: cleanTitle,
            noteText: cleanNote,
            existingNotes: [],
            allProfiles,
            user,
          });
        }
        setExpandedSections((prev) => new Set(prev).add('OPEN'));

        if (keepOpenForAnother) {
          setFormTitle('');
          setFormTmdbRaw('');
          setFormPlatformUrl('');
          setFormLanguages(['ITA']);
          setFormAction('new');
          setFormSeasons([1]);
          setSeasonPage(0);
          setSeasonSearch('');
          setFormInitialNote('');
          setNoteMentionQuery(null);
          setSavedAnotherMsg(`✓ "${cleanTitle}" submitted`);
          setTimeout(() => setSavedAnotherMsg(null), 3000);
          requestAnimationFrame(() => titleInputRef.current?.focus());
        } else {
          setExpandedReqId(newId);
          closeDialog();
        }
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save request.');
    } finally {
      setFormSubmitting(false);
    }
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    await submitRequest(false);
  }

  const counts = useMemo(() => {
    const byPlatform: Record<Exclude<StreamingPlatform, 'none'>, number> = {
      netflix: 0,
      prime: 0,
      apple: 0,
      disney: 0,
      nowtv: 0,
      raiplay: 0,
    };
    const byPriority: Record<RequestPriority, number> = {
      high: 0,
      medium: 0,
      low: 0,
    };
    const byAssignee: Record<string, number> = {};
    let unassigned = 0;
    const c = {
      open: 0,
      inProgress: 0,
      done: 0,
      archived: 0,
      highActive: 0,
      replaceActive: 0,
      newActive: 0,
      movies: 0,
      shows: 0,
      newUploadAll: 0,
      replaceAll: 0,
      byPlatform,
      byPriority,
      byAssignee,
      unassigned: 0,
    };
    for (const r of requests) {
      if (r.status === 'OPEN' || r.status === 'IN_PROGRESS') {
        if (r.status === 'OPEN') c.open++;
        else c.inProgress++;
        if (r.priority === 'high') c.highActive++;
        if (r.action === 'replace') c.replaceActive++;
        else c.newActive++;
      } else if (r.status === 'DONE') {
        c.done++;
      } else if (r.status === 'ARCHIVED') {
        c.archived++;
      }
      if (r.mediaType === 'movie') c.movies++;
      else c.shows++;
      if (r.action === 'replace') c.replaceAll++;
      else c.newUploadAll++;
      c.byPriority[r.priority]++;
      if (r.platform !== 'none') {
        c.byPlatform[r.platform]++;
      }
      if (r.assigneeEmail) {
        const ae = r.assigneeEmail.toLowerCase();
        byAssignee[ae] = (byAssignee[ae] || 0) + 1;
      } else {
        unassigned++;
      }
    }
    c.unassigned = unassigned;
    return c;
  }, [requests]);

  const requestsByStatus = useMemo(() => {
    const q = appliedSearch.trim().toLowerCase();
    const prioRank: Record<RequestPriority, number> = { high: 3, medium: 2, low: 1 };

    const list = requests.filter((r) => {
      if (extraFilters.has('movies') && !extraFilters.has('shows') && r.mediaType !== 'movie') return false;
      if (extraFilters.has('shows') && !extraFilters.has('movies') && r.mediaType !== 'show') return false;
      if (extraFilters.has('new_upload') && !extraFilters.has('replace') && r.action !== 'new') return false;
      if (extraFilters.has('replace') && !extraFilters.has('new_upload') && r.action !== 'replace') return false;
      if (priorityFilters.size > 0 && !priorityFilters.has(r.priority)) return false;
      if (platformFilters.size > 0 && !platformFilters.has(r.platform)) return false;
      if (assigneeFilters.size > 0) {
        const aKey = r.assigneeEmail ? r.assigneeEmail.toLowerCase() : 'unassigned';
        if (!assigneeFilters.has(aKey)) return false;
      }

      if (q) {
        const displayAuthor = resolveUserDisplayName(r.authorEmail, r.authorName, allProfiles);
        const displayAssignee = r.assigneeEmail
          ? resolveUserDisplayName(r.assigneeEmail, r.assigneeName, allProfiles)
          : '';
        const hay = `${r.title} ${PLATFORM_LABELS[r.platform]} ${r.languages.join(' ')} ${displayAuthor} ${r.authorName} ${displayAssignee} ${r.tmdbId}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const dir = sortDir === 'asc' ? 1 : -1;
    const sorted = list.toSorted((a, b) => {
      switch (sortKey) {
        case 'title':
          return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }) * dir;
        case 'mediaType':
          return a.mediaType.localeCompare(b.mediaType) * dir;
        case 'platform':
          return PLATFORM_LABELS[a.platform].localeCompare(PLATFORM_LABELS[b.platform]) * dir;
        case 'priority':
          return (prioRank[a.priority] - prioRank[b.priority]) * dir;
        case 'action':
          return a.action.localeCompare(b.action) * dir;
        case 'authorName': {
          const na = resolveUserDisplayName(a.authorEmail, a.authorName, allProfiles);
          const nb = resolveUserDisplayName(b.authorEmail, b.authorName, allProfiles);
          return na.localeCompare(nb, undefined, { sensitivity: 'base' }) * dir;
        }
        case 'assignee': {
          const aa = a.assigneeEmail
            ? resolveUserDisplayName(a.assigneeEmail, a.assigneeName, allProfiles)
            : '';
          const ab = b.assigneeEmail
            ? resolveUserDisplayName(b.assigneeEmail, b.assigneeName, allProfiles)
            : '';
          return aa.localeCompare(ab, undefined, { sensitivity: 'base' }) * dir;
        }
        default: {
          const ta = (a.status === 'DONE' ? getCompletedDate(a) : a.createdAt)?.getTime() ?? 0;
          const tb = (b.status === 'DONE' ? getCompletedDate(b) : b.createdAt)?.getTime() ?? 0;
          return (ta - tb) * dir;
        }
      }
    });

    const grouped: Record<RequestStatus, MediaRequest[]> = {
      OPEN: [],
      IN_PROGRESS: [],
      DONE: [],
      ARCHIVED: [],
    };
    for (const r of sorted) {
      grouped[r.status].push(r);
    }
    return grouped;
  }, [requests, extraFilters, priorityFilters, platformFilters, assigneeFilters, appliedSearch, sortKey, sortDir, allProfiles]);

  function toggleAssigneeFilter(key: string) {
    runFilterTransition(() => {
      setAssigneeFilters((prev) => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      });
    });
  }

  function togglePriorityFilter(p: RequestPriority) {
    runFilterTransition(() => {
      setPriorityFilters((prev) => {
        const next = new Set(prev);
        if (next.has(p)) next.delete(p);
        else next.add(p);
        return next;
      });
    });
  }

  function togglePlatformFilter(p: StreamingPlatform) {
    runFilterTransition(() => {
      setPlatformFilters((prev) => {
        const next = new Set(prev);
        if (next.has(p)) next.delete(p);
        else next.add(p);
        return next;
      });
    });
  }

  function toggleSection(st: RequestStatus) {
    setExpandedSections((prev) => {
      const next = new Set(prev);
      if (next.has(st)) next.delete(st);
      else next.add(st);
      return next;
    });
  }

  function toggleExtraFilter(k: RequestExtraFilter) {
    const exclusivePartner: Record<RequestExtraFilter, RequestExtraFilter> = {
      movies: 'shows',
      shows: 'movies',
      new_upload: 'replace',
      replace: 'new_upload',
    };
    runFilterTransition(() => {
      setExtraFilters((prev) => {
        const next = new Set(prev);
        if (next.has(k)) {
          next.delete(k);
        } else {
          next.delete(exclusivePartner[k]);
          next.add(k);
        }
        return next;
      });
    });
  }

  function handleSort(key: string) {
    runFilterTransition(() => {
      if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
      else {
        setSortKey(key);
        setSortDir(key === 'title' ? 'asc' : 'desc');
      }
    });
  }

  const columns: ColumnDef<MediaRequest>[] = useMemo(
    () =>
      isMobile
        ? [
            {
              key: 'title',
              label: 'REQUEST',
              width: '74%',
              render: (r) => {
                const noteCnt = notesByKey.get(`request:${r.id}`)?.length || 0;
                const titleCopyKey = `title:${r.id}`;
                const titleCopied = copiedStreamReqId === titleCopyKey;
                return (
                  <span
                    title={r.title}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      minWidth: 0,
                      maxWidth: '100%',
                    }}
                  >
                    {r.mediaType === 'movie' ? (
                      <Film size={13} style={{ color: 'var(--md-sys-color-primary)', flexShrink: 0 }} />
                    ) : (
                      <Tv size={13} style={{ color: 'var(--md-sys-color-primary)', flexShrink: 0 }} />
                    )}
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
                      {r.title}
                    </span>
                    {noteCnt > 0 && (
                      <span className="note-badge-icon" style={{ flexShrink: 0 }}>
                        <MessageSquare size={10} />
                        {noteCnt}
                      </span>
                    )}
                    <button
                      type="button"
                      className={`req-copy-title-btn${titleCopied ? ' copied' : ''}`}
                      title={titleCopied ? 'Title copied!' : `Copy "${r.title}"`}
                      aria-label={`Copy title ${r.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        navigator.clipboard?.writeText(r.title).catch(() => {});
                        setCopiedStreamReqId(titleCopyKey);
                        setTimeout(() => {
                          setCopiedStreamReqId((cur) => (cur === titleCopyKey ? null : cur));
                        }, 1600);
                      }}
                    >
                      <span className="req-copy-icon req-copy-icon-copy" aria-hidden={titleCopied}>
                        <Copy size={12} />
                      </span>
                      <span className="req-copy-icon req-copy-icon-check" aria-hidden={!titleCopied}>
                        <Check size={12} />
                      </span>
                    </button>
                  </span>
                );
              },
            },
            {
              key: 'priority',
              label: 'PRIO',
              width: '26%',
              align: 'right',
              render: (r) => (
                <span className={`req-prio-badge ${r.priority}`}>
                  {renderPriorityIcon(r.priority, 10)}
                  {r.priority}
                </span>
              ),
            },
          ]
        : (() => {
            const compactIcons = contentWidth < 1180;
            const compactPlatform = contentWidth < 980;
            const showOpened = contentWidth >= 900;
            const showAssignee = contentWidth >= 820;
            const showLangs = contentWidth >= 740;
            const showAction = contentWidth >= 660;

            const cols: {
              key: string;
              label: string;
              width: string;
              align?: 'left' | 'right';
              render: (r: MediaRequest) => React.ReactNode;
            }[] = [
              {
                key: 'mediaType',
                label: 'TYPE',
                width: user && canWrite ? '64px' : '48px',
                render: (r) => (
                  <span
                    className="req-icon-cell"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}
                    title={r.mediaType === 'movie' ? 'Movie' : 'TV Show'}
                  >
                    {user && canWrite && (
                      <span className="req-drag-handle" title="Drag to change status" aria-hidden="true">
                        <GripVertical size={14} />
                      </span>
                    )}
                    {r.mediaType === 'movie' ? (
                      <Film size={15} style={{ color: 'var(--md-sys-color-primary)' }} />
                    ) : (
                      <Tv size={15} style={{ color: 'var(--md-sys-color-primary)' }} />
                    )}
                  </span>
                ),
              },
              {
                key: 'title',
                label: 'TITLE',
                width: compactIcons ? 'auto' : '34%',
                render: (r) => {
                  const noteCnt = notesByKey.get(`request:${r.id}`)?.length || 0;
                  const titleCopyKey = `title:${r.id}`;
                  const titleCopied = copiedStreamReqId === titleCopyKey;
                  return (
                    <span className="req-title-cell" title={r.title}>
                      <span className="req-title-text">
                        {r.title}
                        {r.mediaType === 'show' && r.seasons.length > 0 && (
                          <span style={{ marginLeft: 7, fontSize: 11.5, color: 'var(--md-sys-color-on-surface-variant)' }}>
                            ({formatSeasonsCompact(r.seasons)})
                          </span>
                        )}
                      </span>
                      {noteCnt > 0 && (
                        <span className="note-badge-icon" style={{ flexShrink: 0 }} title={`${noteCnt} note${noteCnt > 1 ? 's' : ''}`}>
                          <MessageSquare size={10} />
                          {noteCnt}
                        </span>
                      )}
                      <button
                        type="button"
                        className={`req-copy-title-btn${titleCopied ? ' copied' : ''}`}
                        title={titleCopied ? 'Title copied!' : `Copy "${r.title}"`}
                        aria-label={`Copy title ${r.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          navigator.clipboard?.writeText(r.title).catch(() => {});
                          setCopiedStreamReqId(titleCopyKey);
                          setTimeout(() => {
                            setCopiedStreamReqId((cur) => (cur === titleCopyKey ? null : cur));
                          }, 1600);
                        }}
                      >
                        <span className="req-copy-icon req-copy-icon-copy" aria-hidden={titleCopied}>
                          <Copy size={12} />
                        </span>
                        <span className="req-copy-icon req-copy-icon-check" aria-hidden={!titleCopied}>
                          <Check size={12} />
                        </span>
                      </button>
                    </span>
                  );
                },
              },
              {
                key: 'platform',
                label: compactPlatform ? 'SRC' : 'PLATFORM',
                width: compactPlatform ? '54px' : compactIcons ? '116px' : '12%',
                render: (r) => {
                  const streamId = r.platformUrl ? extractStreamingId(r.platform, r.platformUrl) : null;
                  const isCopied = copiedStreamReqId === r.id;
                  const logoUrl = PLATFORM_LOGO_URLS[r.platform];

                  if (compactPlatform && logoUrl) {
                    if (streamId && r.platform !== 'none') {
                      return (
                        <button
                          type="button"
                          className="req-platform-mini-logo clickable"
                          title={isCopied ? 'ID Copied!' : `${PLATFORM_LABELS[r.platform]} — Click to copy ID: ${streamId}`}
                          aria-label={`Copy ${PLATFORM_LABELS[r.platform]} ID`}
                          onClick={(e) => {
                            e.stopPropagation();
                            navigator.clipboard?.writeText(streamId).catch(() => {});
                            setCopiedStreamReqId(r.id);
                            setTimeout(() => {
                              setCopiedStreamReqId((cur) => (cur === r.id ? null : cur));
                            }, 1800);
                          }}
                        >
                          {isCopied ? (
                            <Check size={13} style={{ color: 'var(--md-sys-color-primary)' }} />
                          ) : (
                            <img src={logoUrl} alt={PLATFORM_LABELS[r.platform]} className="req-link-circle-img" referrerPolicy="no-referrer" />
                          )}
                        </button>
                      );
                    }
                    return (
                      <span className="req-platform-mini-logo" title={PLATFORM_LABELS[r.platform]}>
                        <img src={logoUrl} alt={PLATFORM_LABELS[r.platform]} className="req-link-circle-img" referrerPolicy="no-referrer" />
                      </span>
                    );
                  }

                  if (streamId && r.platform !== 'none') {
                    return (
                      <button
                        type="button"
                        className={`platform-badge ${r.platform} clickable`}
                        title={isCopied ? 'ID Copied!' : `Click to copy ID: ${streamId}`}
                        aria-label={`Copy ${PLATFORM_LABELS[r.platform]} ID`}
                        onClick={(e) => {
                          e.stopPropagation();
                          navigator.clipboard?.writeText(streamId).catch(() => {});
                          setCopiedStreamReqId(r.id);
                          setTimeout(() => {
                            setCopiedStreamReqId((cur) => (cur === r.id ? null : cur));
                          }, 1800);
                        }}
                      >
                        {isCopied ? (
                          <>
                            <Check size={11} />
                            <span>ID Copied</span>
                          </>
                        ) : (
                          <span>{PLATFORM_LABELS[r.platform]}</span>
                        )}
                      </button>
                    );
                  }
                  return r.platform !== 'none' ? (
                    <span className={`platform-badge ${r.platform}`}>{PLATFORM_LABELS[r.platform]}</span>
                  ) : r.platformUrl ? (
                    <span className="platform-badge none" title={r.platformUrl}>
                      {compactPlatform ? <ExternalLink size={13} /> : extractDomainLabel(r.platformUrl)}
                    </span>
                  ) : (
                    <span className="platform-badge none">—</span>
                  );
                },
              },
            ];

            if (showLangs) {
              cols.push({
                key: 'languages',
                label: 'LANGS',
                width: compactIcons ? '68px' : '14%',
                render: (r) => (
                  <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                    {r.languages.map((l) => {
                      const flag = getLanguageFlagUrl(l);
                      return (
                        <span
                          key={l}
                          className="badge-codec c-h264"
                          title={getLanguageLabel(l)}
                          style={{
                            padding: compactIcons ? '3px 5px' : '1px 7px',
                            fontSize: 11,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                        >
                          {flag && <img src={flag} alt={l} className="lang-flag-img" />}
                          {!compactIcons && l}
                        </span>
                      );
                    })}
                  </span>
                ),
              });
            }

            if (showAction) {
              cols.push({
                key: 'action',
                label: compactIcons ? 'ACT' : 'ACTION',
                width: compactIcons ? '56px' : '12%',
                render: (r) => (
                  <span
                    className={`check-chip req-action-badge ${r.action === 'replace' ? 'warn' : 'ok'}${compactIcons ? ' icon-only' : ''}`}
                    title={r.action === 'replace' ? 'Replace' : 'New Upload'}
                    style={{ padding: compactIcons ? 0 : '2px 8px', fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  >
                    {r.action === 'replace' ? <RefreshCw size={compactIcons ? 12 : 11} /> : <Upload size={compactIcons ? 12 : 11} />}
                    {!compactIcons && (r.action === 'replace' ? 'Replace' : 'New Upload')}
                  </span>
                ),
              });
            }

            cols.push({
              key: 'priority',
              label: compactIcons ? 'PRIO' : 'PRIORITY',
              width: compactIcons ? '58px' : '10%',
              render: (r) => (
                <span
                  className={`req-prio-badge ${r.priority}${compactIcons ? ' icon-only' : ''}`}
                  title={`Priority: ${r.priority}`}
                >
                  {renderPriorityIcon(r.priority, compactIcons ? 12 : 11)}
                  {!compactIcons && r.priority}
                </span>
              ),
            });

            if (showAssignee) {
              cols.push({
                key: 'assignee',
                label: compactIcons ? 'USER' : 'ASSIGNEE',
                width: compactIcons ? '58px' : '6%',
                render: (r) => {
                  if (!r.assigneeEmail) {
                    return (
                      <span
                        style={{ color: 'var(--md-sys-color-on-surface-variant)', opacity: 0.45, fontSize: 12 }}
                        title="Unassigned"
                      >
                        —
                      </span>
                    );
                  }
                  const prof = allProfiles.find((p) => p.email === r.assigneeEmail.toLowerCase());
                  const photo = prof?.photoURL || r.assigneePhoto;
                  const displayName = resolveUserDisplayName(r.assigneeEmail, r.assigneeName || r.assigneeEmail, allProfiles);
                  return photo ? (
                    <img
                      src={photo}
                      alt={displayName}
                      title={`Assigned to ${displayName}`}
                      referrerPolicy="no-referrer"
                      className="req-assignee-avatar"
                    />
                  ) : (
                    <span className="req-assignee-fallback" title={`Assigned to ${displayName}`}>
                      {(displayName[0] || 'U').toUpperCase()}
                    </span>
                  );
                },
              });
            }

            if (showOpened) {
              cols.push({
                key: 'createdAt',
                label: 'OPENED',
                width: compactIcons ? '98px' : '8%',
                align: 'right',
                render: (r) => {
                  const dateVal = r.status === 'DONE' ? getCompletedDate(r) : r.createdAt;
                  return (
                    <span
                      style={{ color: 'var(--md-sys-color-on-surface-variant)', fontSize: 12.5 }}
                      title={
                        dateVal
                          ? dateVal.toLocaleString('en-GB', {
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : 'Just now'
                      }
                    >
                      {dateVal
                        ? dateVal.toLocaleDateString('en-GB', {
                            day: '2-digit',
                            month: '2-digit',
                            year: 'numeric',
                          })
                        : 'Just now'}
                    </span>
                  );
                },
              });
            }

            return cols;
          })(),
    [isMobile, contentWidth, notesByKey, moviesByTmdb, showsByTmdb, copiedStreamReqId, user, canWrite, allProfiles]
  );

  function renderComparisonSection(req: MediaRequest) {
    if (!req.tmdbId) return null;

    if (req.mediaType === 'movie') {
      const matched = moviesByTmdb.get(req.tmdbId)?.[0];
      if (!matched) {
        if (req.action !== 'replace') return null;
        return (
          <div className="req-compare-card">
            <div style={{ fontSize: 12.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
              <AlertTriangle size={14} style={{ color: 'var(--status-dot-amber)' }} />
              <span>Plex Library Check (TMDB #{req.tmdbId})</span>
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--md-sys-color-on-surface-variant)' }}>
              Not currently in your Plex library — this Replace request may need to be a New Upload.
            </div>
          </div>
        );
      }

      const isLowRes = matched.resolution === 'SD' || matched.resolution === 'HD';
      const codecLower = (matched.video_codec || '').toLowerCase();
      const isModernCodec =
        codecLower === 'hevc' || codecLower === 'h265' || codecLower === 'vp9' || codecLower === 'av1';
      const diagnostics = describeMovieIssues(matched, loadingCompare ? undefined : compareMovieTracks);
      const hasUpgradeReason =
        isLowRes || !isModernCodec || diagnostics.some((d) => d.severity !== 'ok');
      const showGreenIcon = req.action === 'replace' && hasUpgradeReason;

      return (
        <div className="req-compare-card">
          <div className="req-card-header">
            <div className="req-card-title">
              {showGreenIcon ? (
                <CheckCircle2 size={15} style={{ color: '#22c55e' }} />
              ) : (
                <AlertTriangle size={15} style={{ color: 'var(--status-dot-amber)' }} />
              )}
              <span>
                Already in Plex: <strong>{matched.title}</strong> {matched.year ? `(${matched.year})` : ''}
              </span>
            </div>
            <span style={{ fontSize: 12, color: 'var(--md-sys-color-on-surface-variant)' }}>
              {matched.file}
            </span>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
            {matched.countries &&
              matched.countries
                .split(',')
                .map((c) => c.trim())
                .filter(Boolean)
                .map((country) => {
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
            <span className={`check-chip ${matched.wrong_video ? 'bad' : 'ok'}`}>
              Video: {matched.wrong_video ? '≠ 1 track' : '1 track'}
            </span>
            <span className={`check-chip ${matched.check_tracks === 'FALSE' ? 'ok' : 'bad'}`}>
              {matched.check_tracks === 'FALSE' ? 'No duplicate tracks' : 'Duplicate tracks'}
            </span>
            <span
              className={`check-chip ${
                matched.no_it_audio ||
                matched.check_missinglang === 'Missing lang' ||
                isMissingOriginalAudio(matched.countries, matched.audio_langs, matched.title, matched.original_title)
                  ? 'warn'
                  : 'ok'
              }`}
            >
              Audio:{' '}
              {matched.is_italian
                ? matched.no_it_audio
                  ? 'Missing Italian'
                  : 'Italian'
                : matched.no_it_audio
                  ? 'Original only (no Italian)'
                  : isMissingOriginalAudio(matched.countries, matched.audio_langs, matched.title, matched.original_title)
                    ? 'Missing original language'
                    : matched.check_missinglang === 'Missing lang'
                      ? 'Italian only (missing original)'
                      : 'Original + Italian'}
            </span>
            <span
              className={`check-chip ${
                matched.is_italian
                  ? 'ok'
                  : matched.no_subs
                    ? 'warn'
                    : matched.check_missingsub === 'FALSE'
                      ? 'ok'
                      : matched.en_sub_only
                        ? 'warn'
                        : 'bad'
              }`}
            >
              Subtitle:{' '}
              {matched.is_italian
                ? compareMovieTracks.some((t) => t.track_type === 'subtitle' && (t.language === 'it' || t.language === 'ita'))
                  ? 'Italian subtitle'
                  : 'Optional'
                : matched.no_subs
                  ? 'None'
                  : matched.check_missingsub === 'FALSE'
                    ? 'Italian subtitle'
                    : matched.en_sub_only
                      ? 'English only'
                      : 'Missing Italian subtitle'}
            </span>
            {matched.has_unlabeled === 1 && <span className="check-chip bad">Unlabeled track</span>}
            {isMovieWrongTitle(matched) && <span className="check-chip warn">Title mismatch</span>}
            {matched.check_year === 'FALSE' && <span className="check-chip warn">Year mismatch</span>}
            {isMovieWrongCollection(matched) && <span className="check-chip warn">Collection mismatch</span>}
            <span className={`badge-quality q-${matched.resolution.toLowerCase()}`}>
              {isLowRes ? `${matched.resolution} · upgrade candidate` : matched.resolution}
            </span>
            <span className={codecBadgeClass(matched.video_codec)}>
              {isModernCodec
                ? formatCodec(matched.video_codec || 'hevc')
                : `${formatCodec(matched.video_codec) !== '—' ? formatCodec(matched.video_codec) : 'unknown'} · H265 upgrade candidate`}
            </span>
            <span
              className="check-chip"
              style={{
                background: 'var(--md-sys-color-surface-container-high)',
                color: 'var(--md-sys-color-on-surface)',
              }}
            >
              {matched.size_gb.toFixed(2)} GB
            </span>
          </div>

          <div className="diagnostic-box" style={{ margin: 0 }}>
            {diagnostics.map((d, idx) => (
              <div key={idx} className={`diagnostic-item ${d.severity}`}>
                <span>{d.severity === 'ok' ? '✓' : '•'}</span>
                <span>{d.text}</span>
              </div>
            ))}
          </div>
        </div>
      );
    }

    // TV Show comparison
    const matchedShow = showsByTmdb.get(req.tmdbId);
    if (!matchedShow) {
      if (req.action !== 'replace') return null;
      return (
        <div className="req-compare-card">
          <div style={{ fontSize: 12.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
            <AlertTriangle size={14} style={{ color: 'var(--status-dot-amber)' }} />
            <span>Plex Library Check (TMDB #{req.tmdbId})</span>
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--md-sys-color-on-surface-variant)' }}>
            Not currently in your Plex library — this Replace request may need to be a New Upload.
          </div>
        </div>
      );
    }

    const seasonMap = new Map<number, ShowSeasonAnalytics>();
    for (const s of compareShowSeasons) {
      seasonMap.set(s.season_num, s);
    }
    const missingSeasons = loadingCompare ? [] : req.seasons.filter((sNum) => !seasonMap.has(sNum));
    const presentSeasons = loadingCompare ? [] : req.seasons.filter((sNum) => seasonMap.has(sNum));
    const isLowResShow = matchedShow.resolution === 'SD' || matchedShow.resolution === 'HD' || matchedShow.min_resolution === 'SD' || matchedShow.min_resolution === 'HD';
    const showCodec = matchedShow.main_video_codec || matchedShow.video_codec || '';
    const showCodecLower = showCodec.toLowerCase();
    const isModernShowCodec =
      showCodecLower === 'hevc' || showCodecLower === 'h265' || showCodecLower === 'vp9' || showCodecLower === 'av1';
    const showDiagnostics = describeShowIssues(
      matchedShow,
      loadingCompare ? undefined : compareShowEpisodes
    );
    const hasShowUpgradeReason =
      isLowResShow ||
      !isModernShowCodec ||
      missingSeasons.length > 0 ||
      showDiagnostics.some((d) => d.severity !== 'ok');
    const showGreenShowIcon = req.action === 'replace' && hasShowUpgradeReason;

    return (
      <div className="req-compare-card">
        <div className="req-card-header">
          <div className="req-card-title">
            {showGreenShowIcon ? (
              <CheckCircle2 size={15} style={{ color: '#22c55e' }} />
            ) : (
              <AlertTriangle size={15} style={{ color: 'var(--status-dot-amber)' }} />
            )}
            <span>
              Already in Plex: <strong>{matchedShow.title}</strong> ({matchedShow.seasons}S · {matchedShow.episodes}E · {matchedShow.size_gb.toFixed(1)} GB)
            </span>
          </div>
          <button
            type="button"
            className="m3-text-btn"
            style={{ height: 32, padding: '0 10px', fontSize: 12 }}
            onClick={() => onOpenShow(matchedShow, req.id)}
          >
            <BarChart2 size={14} />
            Inspect Show in Plex Analytics
          </button>
        </div>

        {!loadingCompare && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {missingSeasons.length > 0 && (
              <span className="check-chip bad">
                Missing in Plex: {formatSeasonsCompact(missingSeasons)}
              </span>
            )}
            {presentSeasons.length > 0 && (
              <span className="check-chip ok">
                In Plex: {formatSeasonsCompact(presentSeasons)}
              </span>
            )}
            <span className={`badge-quality q-${(matchedShow.min_resolution || matchedShow.resolution).toLowerCase()}`}>
              {isLowResShow
                ? `${matchedShow.min_resolution || matchedShow.resolution} · upgrade candidate`
                : matchedShow.resolution}
            </span>
            <span className={codecBadgeClass(showCodec)}>
              {isModernShowCodec
                ? formatCodec(showCodec || 'hevc')
                : `${formatCodec(showCodec) !== '—' ? formatCodec(showCodec) : 'unknown'} · H265 upgrade candidate`}
            </span>
          </div>
        )}

        <div className="diagnostic-box" style={{ margin: 0 }}>
          {showDiagnostics.map((d, idx) => (
            <div key={idx} className={`diagnostic-item ${d.severity}`}>
              <span>{d.severity === 'ok' ? '✓' : '•'}</span>
              <span>{d.text}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  function renderExpandedRequest(req: MediaRequest) {
    const isOwner = Boolean(user && canWrite && req.authorUid === user.uid);
    const matchedMovie = req.mediaType === 'movie' && req.tmdbId ? moviesByTmdb.get(req.tmdbId)?.[0] : undefined;
    const matchedShow = req.mediaType === 'show' && req.tmdbId ? showsByTmdb.get(req.tmdbId) : undefined;
    const matchedPlexId = matchedMovie?.metadata_id ?? matchedShow?.metadata_id;
    const streamId = req.platformUrl ? extractStreamingId(req.platform, req.platformUrl) : null;
    const downloadCommand = streamId ? buildDownloadCommand(req, streamId) : null;
    const copyKey = downloadCommand ? `cmd:${req.id}` : req.id;
    const isCopied = copiedStreamReqId === copyKey;

    const hasLinks = Boolean(req.platformUrl || req.tmdbUrl || (plexServerId && matchedPlexId));
    const comparisonCard = renderComparisonSection(req);

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }} onClick={(e) => e.stopPropagation()}>
        <div className={comparisonCard ? 'req-expanded-top-grid' : undefined}>
        {/* Section 1: Request Details Card (matches Already in Plex & Notes cards) */}
        <div className="req-details-card">
          {/* Tier 1: Header — Title & metadata on left, CRUD actions on top-right */}
          <div className="req-card-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 }}>
              <span className="req-card-title">
                <Inbox size={15} style={{ color: 'var(--md-sys-color-primary)' }} />
                <span>Request Details</span>
              </span>
              <span style={{ fontSize: 12, color: 'var(--md-sys-color-on-surface-variant)' }}>
                · Requested by{' '}
                <strong style={{ color: 'var(--md-sys-color-on-surface)' }}>
                  {resolveUserDisplayName(req.authorEmail, req.authorName, allProfiles)}
                </strong>
                {req.createdAt
                  ? ` on ${req.createdAt.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })}`
                  : ''}
              </span>
              {req.status === 'DONE' && (() => {
                const completedDate = getCompletedDate(req);
                if (!completedDate) return null;
                const dur = formatCompletionDuration(req.createdAt, completedDate);
                return (
                  <span style={{ fontSize: 12, color: 'var(--md-sys-color-on-surface-variant)' }}>
                    · Completed on{' '}
                    <strong style={{ color: 'var(--md-sys-color-on-surface)' }}>
                      {completedDate.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                    </strong>
                    {dur ? ` (${dur === 'same day' ? 'same day' : `in ${dur}`})` : ''}
                  </span>
                );
              })()}
            </div>

            {(streamId || (user && canWrite)) && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                {streamId && (
                  <button
                    type="button"
                    className="m3-text-btn copy-btn-stack"
                    style={{ height: 32, padding: '0 10px', fontSize: 12 }}
                    title={downloadCommand ? `Copy Command: ${downloadCommand}` : `Copy ID: ${streamId}`}
                    onClick={() => {
                      navigator.clipboard?.writeText(downloadCommand ?? streamId).catch(() => {});
                      setCopiedStreamReqId(copyKey);
                      setTimeout(() => {
                        setCopiedStreamReqId((cur) => (cur === copyKey ? null : cur));
                      }, 2000);
                    }}
                  >
                    <span className={`copy-btn-layer${isCopied ? ' hidden' : ''}`} aria-hidden={isCopied}>
                      <svg width={15} height={15} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M20,10V6H16V4h4q0.83,0 1.41,0.59Q22,5.18 22,6v4H20ZM2,10V6Q2,5.18 2.59,4.59T4,4H8V6H4v4H2ZM4,20q-0.82,0-1.41-0.59T2,18V14H4v4H8v2H4Zm5.5-3.5v-9l7,4.5l-7,4.5ZM15,23.98v-2h8v2H15ZM19,21l-4-4l1.4-1.4L18,17.15V13h2v4.15l1.6-1.55L23,17l-4,4Z" />
                      </svg>
                      <span>{downloadCommand ? 'Copy Command' : 'Copy ID'}</span>
                    </span>
                    <span className={`copy-btn-layer${isCopied ? '' : ' hidden'}`} aria-hidden={!isCopied}>
                      <Check size={14} />
                      <span>{downloadCommand ? 'Copied' : 'ID Copied'}</span>
                    </span>
                  </button>
                )}
                {user && canWrite && (
                  <>
                    <button
                      type="button"
                      className="m3-text-btn"
                      style={{ height: 32, padding: '0 10px', fontSize: 12 }}
                      onClick={() => openDuplicateDialog(req)}
                    >
                      <svg width={14} height={14} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M14,16h2V13h3V11H16V8H14v3H11v2h3v3ZM6,20.5q-2.72-0.95-4.36-3.29Q0,14.88 0,12T1.64,6.79T6,3.5V5.7Q4.15,6.57 3.08,8.27Q2,9.98 2,12q0,2.02 1.08,3.72T6,18.3v2.2Zm5.49-0.21q-1.64-0.71-2.85-1.93T6.71,15.51T6,12T6.71,8.49T8.64,5.64q1.21-1.21 2.85-1.93T15,3t3.51,0.71t2.85,1.93t1.93,2.85T24,12t-0.71,3.51t-1.93,2.85t-2.85,1.93Q16.88,21 15,21t-3.51-0.71ZM15,12Zm0,7q2.93,0 4.96-2.04Q22,14.93 22,12q0-2.93-2.04-4.96T15,5T10.04,7.04T8,12t2.04,4.96T15,19Z" />
                      </svg>
                      Duplicate
                    </button>
                    {isOwner && (
                      <>
                        <button type="button" className="m3-text-btn" style={{ height: 32, padding: '0 10px', fontSize: 12 }} onClick={() => openEditDialog(req)}>
                          <Pencil size={13} />
                          Edit
                        </button>
                        <button
                          type="button"
                          className="m3-text-btn danger"
                          style={{ height: 32, padding: '0 10px', fontSize: 12 }}
                          onClick={() => setConfirmDeleteReq(req)}
                        >
                          <Trash2 size={13} />
                          Delete
                        </button>
                      </>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          {/* Mobile-only details hidden from the compact 2-column mobile table */}
          {isMobile && (
            <div className="req-mobile-meta-row">
              <span
                className={`check-chip req-action-badge ${req.action === 'replace' ? 'warn' : 'ok'}`}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                {req.action === 'replace' ? <RefreshCw size={11} /> : <Upload size={11} />}
                {req.action === 'replace' ? 'Replace' : 'New Upload'}
              </span>
              {req.platform !== 'none' && (
                <span className={`platform-badge ${req.platform}`}>
                  {PLATFORM_LABELS[req.platform]}
                </span>
              )}
              <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--md-sys-color-on-surface-variant)' }}>
                {req.mediaType === 'movie' ? 'Movie' : 'TV Show'}
              </span>
              {req.mediaType === 'show' && req.seasons.length > 0 && (
                <span className="check-chip ok">Seasons: {formatSeasonsCompact(req.seasons)}</span>
              )}
              {req.languages.map((l) => {
                const flag = getLanguageFlagUrl(l);
                return (
                  <span key={l} className="check-chip ok" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    {flag && <img src={flag} alt="" className="lang-flag-img" />}
                    {getLanguageLabel(l)}
                  </span>
                );
              })}
            </div>
          )}

          {/* Tier 2: Quick External Links */}
          {hasLinks && (
            <div className="req-details-links">
              {req.platformUrl && (() => {
                const openLabel =
                  req.platform !== 'none'
                    ? `Open on ${PLATFORM_LABELS[req.platform]}`
                    : `Open on ${extractDomainLabel(req.platformUrl)}`;
                const hasLogoImg = Boolean(PLATFORM_LOGO_URLS[req.platform]);
                return (
                  <a
                    href={req.platformUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${req.platform !== 'none' ? `platform-btn ${req.platform}` : 'm3-tonal-btn'} req-link-circle${hasLogoImg ? ' has-logo-img' : ''}`}
                    title={openLabel}
                    aria-label={openLabel}
                  >
                    {renderPlatformLogo(req.platform)}
                  </a>
                );
              })()}

              {req.tmdbUrl && (
                <a
                  href={req.tmdbUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="m3-tmdb-btn req-link-circle has-logo-img"
                  title="Open in TMDB"
                  aria-label="Open in TMDB"
                >
                  <img src={TMDB_LOGO_URL} alt="" className="req-link-circle-img" referrerPolicy="no-referrer" />
                </a>
              )}

              {plexServerId && matchedPlexId && (
                <a
                  href={buildPlexUrl(matchedPlexId, req.title, plexServerId)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="m3-plex-btn req-link-circle has-logo-img"
                  title="Open in Plex"
                  aria-label="Open in Plex"
                >
                  <img src={PLEX_LOGO_URL} alt="" className="req-link-circle-img" referrerPolicy="no-referrer" />
                </a>
              )}
            </div>
          )}

          {/* Tier 3: Workflow Box — Status + Assignee grouped together */}
          {((user && canWrite) || req.assigneeEmail) && (
            <div className="req-details-strip">
              {user && canWrite && (
                <div className="req-workflow-group">
                  <span className="req-workflow-label">Status</span>
                  <div className="req-assignee-picker" role="group" aria-label="Change request status">
                    {(['OPEN', 'IN_PROGRESS', 'DONE', 'ARCHIVED'] as RequestStatus[]).map((st) => {
                      const cls = st.toLowerCase().replace('_', '-');
                      const active = req.status === st;
                      return (
                        <button
                          key={st}
                          type="button"
                          aria-pressed={active}
                          className={`req-assignee-pill req-status-pill ${cls}${active ? ' active' : ''}`}
                          onClick={() => {
                            if (req.status !== st) {
                              updateMediaRequestStatus({
                                request: req,
                                nextStatus: st,
                                allProfiles,
                                user,
                              });
                            }
                          }}
                        >
                          <span className={`req-status-dot ${cls}`} />
                          <span>{statusLabel(st)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {user && canWrite && <span className="req-workflow-sep" aria-hidden="true" />}

              <div className="req-workflow-group">
                <span className="req-workflow-label">Assignee</span>
                {user && canWrite ? (
                  <div className="req-assignee-picker" role="group" aria-label="Assign request">
                    <button
                      type="button"
                      className={`req-assignee-pill ${!req.assigneeEmail ? 'active' : ''}`}
                      onClick={() => updateMediaRequestAssignee(req.id, null)}
                    >
                      <UserX size={12} />
                      <span>None</span>
                    </button>
                    {allProfiles.map((prof) => {
                      const active = req.assigneeEmail.toLowerCase() === prof.email.toLowerCase();
                      const label = prof.username || prof.displayName || prof.email.split('@')[0];
                      return (
                        <button
                          key={prof.email}
                          type="button"
                          className={`req-assignee-pill ${active ? 'active' : ''}`}
                          onClick={() => updateMediaRequestAssignee(req.id, prof)}
                        >
                          {prof.photoURL ? (
                            <img
                              src={prof.photoURL}
                              alt=""
                              width={15}
                              height={15}
                              referrerPolicy="no-referrer"
                              style={{ borderRadius: '50%', objectFit: 'cover' }}
                            />
                          ) : (
                            <span className="note-avatar-fallback" style={{ width: 15, height: 15, fontSize: 9 }}>
                              {(label[0] || 'U').toUpperCase()}
                            </span>
                          )}
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : req.assigneeEmail ? (
                  <span
                    className="check-chip"
                    style={{
                      background: 'var(--md-sys-color-surface-container-high)',
                      color: 'var(--md-sys-color-on-surface)',
                    }}
                  >
                    {resolveUserDisplayName(req.assigneeEmail, req.assigneeName || req.assigneeEmail, allProfiles)}
                  </span>
                ) : null}
              </div>
            </div>
          )}
        </div>

        {/* Section 2: Live Library Comparison if TMDB ID was provided */}
        {comparisonCard}
        </div>

        {/* Section 3: Request Conversation / Notes */}
        <NotesSection
          itemType="request"
          itemId={0}
          requestId={req.id}
          ownerEmail={req.authorEmail}
          itemTitle={req.title}
          notes={notesByKey.get(`request:${req.id}`) || []}
          user={user}
          canWrite={canWrite}
          allProfiles={allProfiles}
        />
      </div>
    );
  }

  const visibleLanguageTags = useMemo(() => {
    const q = langSearch.trim().toLowerCase();
    if (!q) return LIBRARY_LANGUAGES.slice(0, 15);
    return LIBRARY_LANGUAGES.filter(
      (l) =>
        l.iso3.toLowerCase().includes(q) ||
        l.name.toLowerCase().includes(q) ||
        l.dbCodes.some((c) => c.includes(q))
    ).slice(0, 15);
  }, [langSearch]);

  const visibleSeasons = useMemo(() => {
    const raw = seasonSearch.trim().toLowerCase();
    const q = raw.replace(/^s/, '');
    if (!raw) {
      if (seasonPage === 0) {
        return [0, ...ALL_SEASONS.slice(0, 10)];
      }
      const start = seasonPage * 10;
      return ALL_SEASONS.slice(start, start + 10);
    }
    const matches: number[] = [];
    if ('specials'.includes(raw) || raw === 's0' || q === '0') {
      matches.push(0);
    }
    for (const n of ALL_SEASONS) {
      if (q && String(n).includes(q)) {
        matches.push(n);
      }
    }
    return matches.slice(0, 10);
  }, [seasonPage, seasonSearch]);

  const otherProfiles = useMemo(() => {
    const myEmail = (user?.email || '').toLowerCase();
    return allProfiles.filter((p) => p.email !== myEmail);
  }, [allProfiles, user]);

  const filteredNoteMentions = useMemo(() => {
    if (noteMentionQuery === null) return [];
    const q = noteMentionQuery.toLowerCase();
    return otherProfiles.filter((p) => {
      if (!q) return true;
      return (
        p.username.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        p.displayName.toLowerCase().includes(q)
      );
    });
  }, [otherProfiles, noteMentionQuery]);

  function updateInitialNoteMention(val: string, cursorPos: number) {
    const before = val.slice(0, cursorPos);
    const m = before.match(/(^|\s)@([^\s]*)$/);
    if (m) {
      setNoteMentionQuery(m[2]);
      setNoteMentionStart(before.length - m[2].length - 1);
      setNoteMentionIdx(0);
    } else {
      setNoteMentionQuery(null);
      setNoteMentionStart(-1);
    }
  }

  function insertInitialNoteMention(prof: UserProfile) {
    const handle = getProfileHandle(prof);
    const input = noteInputRef.current;
    const cursorPos = input?.selectionStart ?? formInitialNote.length;
    if (noteMentionStart < 0) return;
    const before = formInitialNote.slice(0, noteMentionStart);
    const after = formInitialNote.slice(cursorPos);
    const next = `${before}@${handle} ${after.replace(/^\s+/, '')}`;
    setFormInitialNote(next);
    setNoteMentionQuery(null);
    setNoteMentionStart(-1);
    requestAnimationFrame(() => {
      if (input) {
        const nextPos = before.length + handle.length + 2;
        input.focus();
        input.setSelectionRange(nextPos, nextPos);
      }
    });
  }

  const hasNonDefaultFilters =
    search.trim().length > 0 ||
    extraFilters.size > 0 ||
    priorityFilters.size > 0 ||
    platformFilters.size > 0 ||
    assigneeFilters.size > 0;

  return (
    <>
      <header className="m3-top-bar" ref={topBarRef}>
        <h1 className="m3-page-title">Requests</h1>

        <div className="m3-search-bar">
          <Search size={18} style={{ color: 'var(--md-sys-color-on-surface-variant)', flexShrink: 0 }} />
          <input
            type="text"
            placeholder={
              isMobile
                ? 'Search requests, platform, TMDB...'
                : 'Search requested title, platform, language, author, TMDB...'
            }
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button type="button" className="m3-search-clear" onClick={() => setSearch('')} aria-label="Clear search">
              <X size={16} />
            </button>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, justifySelf: 'end', flexWrap: 'wrap' }}>
          {user && canWrite && (
            <NotificationBell
              notifications={notifications}
              allProfiles={allProfiles}
              onSelectNotification={onSelectNotification}
            />
          )}
        </div>
      </header>

      {/* Attribute, Priority & Streaming Platform Filter Chips */}
      <section className="m3-chips-bar">
        <div className="m3-segmented req-filter-seg" role="group" aria-label="Filter by media type">
          {(
            [
              { key: 'movies', label: 'Movies', count: counts.movies, icon: <Film size={13} /> },
              { key: 'shows', label: 'TV Shows', count: counts.shows, icon: <Tv size={13} /> },
            ] as { key: RequestExtraFilter; label: string; count: number; icon: React.ReactNode }[]
          ).map((chip) => {
            const active = extraFilters.has(chip.key);
            return (
              <button
                key={chip.key}
                type="button"
                className={`m3-seg-btn ${active ? 'active' : ''}`}
                aria-pressed={active}
                onClick={() => toggleExtraFilter(chip.key)}
              >
                <span className="m3-chip-icon">{active ? <Check size={13} /> : chip.icon}</span>
                <span>{chip.label}</span>
                <span className="m3-chip-count">{chip.count}</span>
              </button>
            );
          })}
        </div>

        <div className="m3-segmented req-filter-seg" role="group" aria-label="Filter by action">
          {(
            [
              { key: 'new_upload', label: 'New Upload', count: counts.newUploadAll, icon: <Upload size={13} /> },
              { key: 'replace', label: 'Replace', count: counts.replaceAll, icon: <RefreshCw size={13} /> },
            ] as { key: RequestExtraFilter; label: string; count: number; icon: React.ReactNode }[]
          ).map((chip) => {
            const active = extraFilters.has(chip.key);
            return (
              <button
                key={chip.key}
                type="button"
                className={`m3-seg-btn ${active ? 'active' : ''}`}
                aria-pressed={active}
                onClick={() => toggleExtraFilter(chip.key)}
              >
                <span className="m3-chip-icon">{active ? <Check size={13} /> : chip.icon}</span>
                <span>{chip.label}</span>
                <span className="m3-chip-count">{chip.count}</span>
              </button>
            );
          })}
        </div>

        <span style={{ width: 1, height: 20, background: 'var(--md-sys-color-outline-variant)', margin: '0 4px', flexShrink: 0 }} />

        {PRIORITY_FILTER_OPTIONS.map((opt) => {
          const active = priorityFilters.has(opt.value);
          return (
            <button
              key={opt.value}
              type="button"
              className={`m3-chip ${active ? 'selected' : ''}`}
              onClick={() => togglePriorityFilter(opt.value)}
            >
              <span className="m3-chip-icon">{active ? <Check size={13} /> : renderPriorityIcon(opt.value, 13)}</span>
              <span>{opt.label}</span>
              <span className="m3-chip-count">{counts.byPriority[opt.value]}</span>
            </button>
          );
        })}

        <span style={{ width: 1, height: 20, background: 'var(--md-sys-color-outline-variant)', margin: '0 4px', flexShrink: 0 }} />

        {PLATFORM_FILTER_OPTIONS.map((opt) => {
          const active = platformFilters.has(opt.value);
          return (
            <button
              key={opt.value}
              type="button"
              className={`m3-chip ${active ? 'selected' : ''}`}
              onClick={() => togglePlatformFilter(opt.value)}
            >
              <span className="m3-chip-icon">
                {active ? (
                  <Check size={13} />
                ) : (
                  <span className="platform-dot" style={{ background: opt.dotColor }} />
                )}
              </span>
              <span>{opt.label}</span>
              <span className="m3-chip-count">{counts.byPlatform[opt.value]}</span>
            </button>
          );
        })}

        <span style={{ width: 1, height: 20, background: 'var(--md-sys-color-outline-variant)', margin: '0 4px', flexShrink: 0 }} />

        <button
          type="button"
          className={`m3-chip ${assigneeFilters.has('unassigned') ? 'selected' : ''}`}
          onClick={() => toggleAssigneeFilter('unassigned')}
        >
          <span className="m3-chip-icon">
            {assigneeFilters.has('unassigned') ? <Check size={13} /> : <UserX size={13} />}
          </span>
          <span>Unassigned</span>
          <span className="m3-chip-count">{counts.unassigned}</span>
        </button>

        {allProfiles.map((prof) => {
          const emailKey = prof.email.toLowerCase();
          const active = assigneeFilters.has(emailKey);
          const label = prof.username || prof.displayName || prof.email.split('@')[0];
          return (
            <button
              key={emailKey}
              type="button"
              className={`m3-chip ${active ? 'selected' : ''}`}
              onClick={() => toggleAssigneeFilter(emailKey)}
            >
              <span className="m3-chip-icon">
                {active ? (
                  <Check size={13} />
                ) : prof.photoURL ? (
                  <img
                    src={prof.photoURL}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="m3-chip-avatar"
                  />
                ) : (
                  <span className="note-avatar-fallback" style={{ width: 14, height: 14, fontSize: 8.5 }}>
                    {(label[0] || 'U').toUpperCase()}
                  </span>
                )}
              </span>
              <span>{label}</span>
              <span className="m3-chip-count">{counts.byAssignee[emailKey] || 0}</span>
            </button>
          );
        })}

        {hasNonDefaultFilters && (
          <button
            type="button"
            className="m3-text-btn"
            onClick={() => {
              runFilterTransition(() => {
                setSearch('');
                setAppliedSearch('');
                setExtraFilters(new Set());
                setPriorityFilters(new Set());
                setPlatformFilters(new Set());
                setAssigneeFilters(new Set());
              });
            }}
          >
            <X size={14} /> Reset filters
          </button>
        )}
      </section>

      {/* Collapsible Status Sections (Open & In Progress open by default; Done & Archived collapsed) */}
      <div className="req-sections-stack">
        {STATUS_SECTIONS.map((sec) => {
          const rows = requestsByStatus[sec.status];
          const isOpen = expandedSections.has(sec.status);
          const draggedReq = draggingReqId ? requests.find((x) => x.id === draggingReqId) : null;
          const isDropTarget = Boolean(
            user && canWrite && draggedReq && draggedReq.status !== sec.status && dragOverStatus === sec.status
          );
          return (
            <section
              key={sec.status}
              className={`req-status-section ${isDropTarget ? 'drag-over' : ''}`}
              onDragOver={(e) => {
                if (!user || !canWrite || !draggingReqId) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dragOverStatus !== sec.status) setDragOverStatus(sec.status);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  if (dragOverStatus === sec.status) setDragOverStatus(null);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (!user || !canWrite) return;
                const reqId = draggingReqId || e.dataTransfer.getData('text/plain');
                setDraggingReqId(null);
                setDragOverStatus(null);
                if (!reqId) return;
                const targetReq = requests.find((x) => x.id === reqId);
                if (!targetReq || targetReq.status === sec.status) return;
                updateMediaRequestStatus({
                  request: targetReq,
                  nextStatus: sec.status,
                  allProfiles,
                  user,
                });
              }}
            >
              <button
                type="button"
                className="req-section-header"
                aria-expanded={isOpen}
                onClick={() => toggleSection(sec.status)}
              >
                <span className="req-section-header-left">
                  <ChevronRight size={16} className={`req-section-chevron ${isOpen ? 'open' : ''}`} />
                  <span className={statusBadgeClass(sec.status)}>
                    {renderStatusIcon(sec.status, 12)}
                    {sec.label.toUpperCase()}
                  </span>
                  <span className="req-section-count">{rows.length}</span>
                </span>
                {isDropTarget && (
                  <span className="req-drop-hint">Drop to move to {sec.label}</span>
                )}
              </button>

              {renderedSections.has(sec.status) && (
                <div className={`req-section-collapse ${!isOpen ? 'closing' : ''} ${isInitialMount || (instantExpandReqId && rows.some((x) => x.id === instantExpandReqId)) ? 'instant-expand' : ''}`}>
                  <div className="req-section-inner">
                    <div className="req-section-body">
                      {rows.length === 0 ? (
                        <div className="req-section-empty">{sec.emptyText}</div>
                      ) : (
                        <div className="req-table-wrap">
                          <table className="req-table">
                            <thead>
                              <tr>
                                {columns.map((col) => (
                                  <th
                                    key={col.key}
                                    style={{
                                      width: col.width,
                                      paddingLeft:
                                        !isMobile && user && canWrite && col.key === 'mediaType'
                                          ? 30
                                          : undefined,
                                    }}
                                    className={col.align === 'right' ? 'align-right' : undefined}
                                    onClick={() => handleSort(col.key)}
                                  >
                                    {col.key === 'createdAt' && sec.status === 'DONE' ? 'COMPLETED' : col.label}
                                    {sortKey === col.key ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ''}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {rows.map((r) => {
                                const isRowExpanded = expandedReqId === r.id;
                                const isRowRendered = renderedReqId === r.id;
                                const isRowClosing = isRowRendered && !isRowExpanded;
                                const isDragging = draggingReqId === r.id;
                                return (
                                  <React.Fragment key={r.id}>
                                    <tr
                                      id={`req-row-${r.id}`}
                                      className={`req-row vt-row ${isRowExpanded ? 'expanded' : ''} ${isDragging ? 'dragging' : ''}`}
                                      style={{ '--vt-name': toVtRowName('vt-req', r.id) } as React.CSSProperties}
                                      draggable={Boolean(!isMobile && user && canWrite)}
                                      onDragStart={(e) => {
                                        if (!user || !canWrite) return;
                                        setDraggingReqId(r.id);
                                        e.dataTransfer.setData('text/plain', r.id);
                                        e.dataTransfer.effectAllowed = 'move';
                                      }}
                                      onDragEnd={() => {
                                        setDraggingReqId(null);
                                        setDragOverStatus(null);
                                      }}
                                      onClick={() => setExpandedReqId((prev) => (prev === r.id ? null : r.id))}
                                    >
                                      {columns.map((col) => (
                                        <td
                                          key={col.key}
                                          className={col.align === 'right' ? 'align-right' : undefined}
                                        >
                                          {col.render(r)}
                                        </td>
                                      ))}
                                    </tr>
                                    {isRowRendered && (
                                      <tr className={`req-expanded-row ${isRowClosing ? 'closing' : ''} ${instantExpandReqId === r.id ? 'instant-expand' : ''}`}>
                                        <td colSpan={columns.length}>
                                          <div className="row-expand-collapse">
                                            <div className="row-expand-inner">
                                              <div className="row-expand-pad">{renderExpandedRequest(r)}</div>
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
                      )}
                    </div>
                  </div>
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Center-bottom Floating Action Dock */}
      {user && canWrite && (
        <div className="req-fab-dock" role="region" aria-label="Create request">
          <button
            type="button"
            className="m3-primary-btn req-fab-btn"
            onClick={() => openNewDialog('movie')}
          >
            <Film size={15} />
            <span>Request Movie</span>
          </button>
          <button
            type="button"
            className="m3-primary-btn req-fab-btn"
            onClick={() => openNewDialog('show')}
          >
            <Tv size={15} />
            <span>Request TV Show</span>
          </button>
        </div>
      )}

      {/* Native Top-Layer Modal Dialog for Creating / Editing a Request */}
      <dialog
        ref={dialogRef}
        className="m3-native-dialog"
        aria-labelledby={dialogTitleId}
        {...({ closedby: 'any' } as Record<string, unknown>)}
      >
        <div className="m3-dialog-header">
          <h1 id={dialogTitleId} className="m3-dialog-title">
            {formMediaType === 'movie' ? (
              <Film size={20} style={{ color: 'var(--md-sys-color-primary)' }} />
            ) : (
              <Tv size={20} style={{ color: 'var(--md-sys-color-primary)' }} />
            )}
            <span>
              {editingRequest
                ? `Edit ${formMediaType === 'movie' ? 'Movie' : 'TV Show'} Request`
                : `Request ${formMediaType === 'movie' ? 'Movie' : 'TV Show'}`}
            </span>
          </h1>
        </div>

        <form onSubmit={handleFormSubmit} style={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 }}>
          <div className="m3-dialog-body">
            {/* 1. Action to Do — right at the very top */}
            <div className="m3-field">
              <div className="m3-segmented" style={{ width: '100%', height: 36 }} role="group" aria-label="Action to do">
                <button
                  type="button"
                  className={`m3-seg-btn ${formAction === 'new' ? 'active' : ''}`}
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => setFormAction('new')}
                >
                  {formAction === 'new' ? <Check size={14} /> : <Upload size={14} />}
                  <span>New Upload</span>
                </button>
                <button
                  type="button"
                  className={`m3-seg-btn ${formAction === 'replace' ? 'active' : ''}`}
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => setFormAction('replace')}
                >
                  {formAction === 'replace' ? <Check size={14} /> : <RefreshCw size={14} />}
                  <span>Replace</span>
                </button>
              </div>
            </div>

            {/* 2 & 3. Title & TMDB Link side-by-side on wide modal */}
            <div className="m3-form-grid">
              <div className="m3-field">
                <input
                  ref={titleInputRef}
                  id={`${dialogId}-title-input`}
                  name="title"
                  type="text"
                  className="m3-text-field"
                  aria-label="Title"
                  required
                  maxLength={200}
                  placeholder="Title *"
                  value={formTitle}
                  onChange={(e) => {
                    setFormTitle(e.target.value);
                    setFormError(null);
                  }}
                />
              </div>

              <div className="m3-field">
                <div className="tmdb-input-wrap">
                  <input
                    id={`${dialogId}-tmdb`}
                    name="tmdb"
                    type="text"
                    className="m3-text-field"
                    aria-label="TMDB Link or ID"
                    style={{ width: '100%', paddingRight: 36 }}
                    required
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="TMDB Link or ID *"
                    value={formTmdbRaw}
                    onChange={(e) => {
                      setFormTmdbRaw(e.target.value);
                      setFormError(null);
                    }}
                  />
                  {formTmdbRaw.trim() && (() => {
                    if (conflictingRequest) {
                      const seasonInfo =
                        conflictingRequest.mediaType === 'show' && conflictingRequest.seasons.length > 0
                          ? `${formatSeasonsCompact(conflictingRequest.seasons)} · `
                          : '';
                      const dupTooltip = `Already requested (${seasonInfo}${statusLabel(conflictingRequest.status)}) — click to open`;
                      return (
                        <button
                          type="button"
                          className="tmdb-status-badge found clickable"
                          aria-label={dupTooltip}
                          onClick={() => {
                            const target = conflictingRequest;
                            closeDialog();
                            focusAndScrollToRequest(target, true);
                          }}
                        >
                          <AlertTriangle size={15} />
                          <span className="tmdb-status-tooltip" role="tooltip">
                            {dupTooltip}
                          </span>
                        </button>
                      );
                    }
                    const isMatch = Boolean(formParsedTmdb.tmdbId && (formMatchedMovie || formMatchedShow));
                    const isNotFound = Boolean(formParsedTmdb.tmdbId && !formMatchedMovie && !formMatchedShow);
                    const isOk =
                      (formAction === 'replace' && isMatch) || (formAction === 'new' && isNotFound);
                    const isWarn =
                      (formAction === 'replace' && isNotFound) || (formAction === 'new' && isMatch);
                    const statusClass = isOk ? 'not-found' : isWarn ? 'found' : 'invalid';
                    const matchedDetails = formMatchedMovie
                      ? `"${formMatchedMovie.title}" (${formMatchedMovie.resolution} · ${formatCodec(formMatchedMovie.video_codec)} · ${formMatchedMovie.size_gb.toFixed(2)} GB)`
                      : formMatchedShow
                        ? `"${formMatchedShow.title}" (${formMatchedShow.seasons}S · ${formMatchedShow.episodes}E · ${formMatchedShow.resolution})`
                        : '';
                    const tooltipText = isMatch
                      ? formAction === 'replace'
                        ? `Found in Plex — ready to replace: ${matchedDetails}`
                        : `Already in Plex: ${matchedDetails} (consider Replace)`
                      : isNotFound
                        ? formAction === 'replace'
                          ? `Not found in Plex — TMDB #${formParsedTmdb.tmdbId} is not in your library (consider New Upload)`
                          : `Not in Plex — TMDB #${formParsedTmdb.tmdbId} is ready for a new upload`
                        : 'Invalid TMDB link or numeric ID';
                    return (
                      <span
                        className={`tmdb-status-badge ${statusClass}`}
                        tabIndex={0}
                        aria-label={tooltipText}
                      >
                        {isOk ? (
                          <CheckCircle2 size={15} />
                        ) : isWarn ? (
                          <AlertTriangle size={15} />
                        ) : (
                          <AlertCircle size={15} />
                        )}
                        <span className="tmdb-status-tooltip" role="tooltip">
                          {tooltipText}
                        </span>
                      </span>
                    );
                  })()}
                </div>
              </div>
            </div>

            {/* 4. Optional Streaming URL — platform is auto-detected from the URL */}
            <div className="m3-field">
              <div className="tmdb-input-wrap">
                <input
                  id={`${dialogId}-platform-url`}
                  name="platformUrl"
                  type="url"
                  className="m3-text-field"
                  aria-label="Streaming URL"
                  style={{ width: '100%', paddingRight: formPlatformUrl.trim() ? 116 : 12 }}
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="Streaming URL"
                  value={formPlatformUrl}
                  onChange={(e) => {
                    setFormPlatformUrl(e.target.value);
                    setFormError(null);
                  }}
                />
                {formPlatformUrl.trim() && (
                  <span
                    className={`platform-badge ${formDetectedPlatform} url-detected-badge`}
                    title={
                      formDetectedPlatform !== 'none'
                        ? `Detected platform: ${PLATFORM_LABELS[formDetectedPlatform]}`
                        : 'Custom streaming link'
                    }
                  >
                    {formDetectedPlatform !== 'none'
                      ? PLATFORM_LABELS[formDetectedPlatform]
                      : extractDomainLabel(formPlatformUrl.trim())}
                  </span>
                )}
              </div>
            </div>

            {/* 5. Languages — Unified fixed-height 5x3 grid of top 15 DB languages + inline search */}
            <div className="m3-field">
              <div className="lang-selector-box">
                <div className="lang-selector-top">
                  <div className="lang-search-inline">
                    <Search size={13} style={{ color: 'var(--md-sys-color-on-surface-variant)', flexShrink: 0 }} />
                    <input
                      type="text"
                      placeholder="Filter languages or ISO code..."
                      value={langSearch}
                      onChange={(e) => setLangSearch(e.target.value)}
                    />
                    {langSearch && (
                      <button
                        type="button"
                        onClick={() => setLangSearch('')}
                        aria-label="Clear language search"
                        style={{
                          border: 'none',
                          background: 'transparent',
                          color: 'var(--md-sys-color-on-surface-variant)',
                          cursor: 'pointer',
                          padding: 2,
                          display: 'flex',
                        }}
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0, height: 24 }}>
                    {formLanguages.map((iso) => {
                      const flag = getLanguageFlagUrl(iso);
                      return (
                        <button
                          key={iso}
                          type="button"
                          className="lang-selected-pill"
                          title={`Remove ${iso}`}
                          onClick={() => toggleLanguage(iso)}
                        >
                          {flag && <img src={flag} alt="" className="lang-flag-img" />}
                          <span>{iso}</span>
                          <X size={11} />
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="lang-tags-grid" role="group" aria-label="Select languages">
                  {visibleLanguageTags.map((opt) => {
                    const selected = formLanguages.includes(opt.iso3);
                    const disabled = !selected && formLanguages.length >= 2;
                    return (
                      <button
                        key={opt.iso3}
                        type="button"
                        aria-pressed={selected}
                        disabled={disabled}
                        title={`${opt.iso3} — ${opt.name}`}
                        className={`lang-tag-chip ${selected ? 'selected' : ''}`}
                        onClick={() => toggleLanguage(opt.iso3)}
                      >
                        <img
                          src={`https://flagcdn.com/w40/${opt.flagIso}.png`}
                          alt=""
                          className="lang-flag-img"
                        />
                        <span style={{ flexShrink: 0 }}>{opt.iso3}</span>
                        <span className="lang-tag-sub">{opt.name}</span>
                      </button>
                    );
                  })}
                  {visibleLanguageTags.length === 0 && (
                    <span style={{ gridColumn: '1 / -1', fontSize: 12, color: 'var(--md-sys-color-on-surface-variant)', alignSelf: 'center' }}>
                      No matching language in your Plex library.
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* 6. TV Show Seasons — Single fixed-height 10-season row with range tabs & quick search */}
            {formMediaType === 'show' && (
              <div className="m3-field">
                <div className="lang-selector-box">
                  <div className="lang-selector-top" style={{ flexWrap: 'wrap' }}>
                    <div className="lang-search-inline" style={{ maxWidth: 170 }}>
                      <Search size={13} style={{ color: 'var(--md-sys-color-on-surface-variant)', flexShrink: 0 }} />
                      <input
                        type="text"
                        placeholder="Search season (e.g. 14)..."
                        value={seasonSearch}
                        onChange={(e) => setSeasonSearch(e.target.value)}
                      />
                      {seasonSearch && (
                        <button
                          type="button"
                          onClick={() => setSeasonSearch('')}
                          aria-label="Clear season search"
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: 'var(--md-sys-color-on-surface-variant)',
                            cursor: 'pointer',
                            padding: 2,
                            display: 'flex',
                          }}
                        >
                          <X size={12} />
                        </button>
                      )}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      {([0, 1, 2] as const).map((pg) => {
                        const label = pg === 0 ? '0–10' : pg === 1 ? '11–20' : '21–30';
                        const isActive = !seasonSearch.trim() && seasonPage === pg;
                        return (
                          <button
                            key={pg}
                            type="button"
                            className={`season-range-pill ${isActive ? 'active' : ''}`}
                            onClick={() => {
                              setSeasonSearch('');
                              setSeasonPage(pg);
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 'auto' }}>
                      {formSeasons.length > 0 && (
                        <>
                          <span className="lang-selected-pill" style={{ cursor: 'default' }}>
                            {formatSeasonsCompact(formSeasons)}
                          </span>
                          <button
                            type="button"
                            className="m3-text-btn"
                            style={{ height: 22, fontSize: 11, padding: '0 6px' }}
                            onClick={() => setFormSeasons([])}
                          >
                            Clear
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div
                    className={`seasons-inline-grid ${visibleSeasons.length === 11 ? 'cols-11' : ''}`}
                    role="group"
                    aria-label="Select seasons"
                  >
                    {visibleSeasons.map((num) => {
                      const selected = formSeasons.includes(num);
                      return (
                        <button
                          key={num}
                          type="button"
                          aria-pressed={selected}
                          title={num === 0 ? 'Season 0 (Specials)' : `Season ${num}`}
                          className={`m3-season-chip ${selected ? 'selected' : ''}`}
                          onClick={() => toggleSeason(num)}
                        >
                          {num === 0 ? 'S0' : `S${num}`}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* 7. Priority */}
            <div className="m3-field">
              <div className="req-prio-picker" role="radiogroup" aria-label="Priority">
                {(['low', 'medium', 'high'] as RequestPriority[]).map((p) => {
                  const active = formPriority === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`req-prio-option ${p} ${active ? 'active' : ''}`}
                      onClick={() => setFormPriority(p)}
                    >
                      {active ? <Check size={13} strokeWidth={3} /> : renderPriorityIcon(p, 13)}
                      <span>{p}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 8. Optional Initial Note (attached immediately on creation, supports @mentions) */}
            {!editingRequest && (
              <div className="m3-field">
                <div className="note-input-wrap">
                  {noteMentionQuery !== null && filteredNoteMentions.length > 0 && (
                    <div className="mention-dropdown" role="listbox" aria-label="Mention user">
                      {filteredNoteMentions.map((prof, idx) => {
                        const handle = getProfileHandle(prof);
                        return (
                          <button
                            key={prof.email}
                            type="button"
                            role="option"
                            aria-selected={idx === noteMentionIdx}
                            className={`mention-option ${idx === noteMentionIdx ? 'active' : ''}`}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              insertInitialNoteMention(prof);
                            }}
                          >
                            {prof.photoURL ? (
                              <img
                                src={prof.photoURL}
                                alt=""
                                width={20}
                                height={20}
                                referrerPolicy="no-referrer"
                                style={{ borderRadius: '50%', flexShrink: 0 }}
                              />
                            ) : (
                              <span className="note-avatar-fallback" style={{ width: 20, height: 20, fontSize: 10 }}>
                                {(handle[0] || 'U').toUpperCase()}
                              </span>
                            )}
                            <div style={{ minWidth: 0, overflow: 'hidden' }}>
                              <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                @{handle}
                              </div>
                              {prof.username && (
                                <div style={{ fontSize: 11, opacity: 0.78, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {prof.email}
                                </div>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <input
                    ref={noteInputRef}
                    id={`${dialogId}-initial-note`}
                    name="initialNote"
                    type="text"
                    className="m3-text-field"
                    aria-label="Note"
                    maxLength={1000}
                    placeholder="Note"
                    value={formInitialNote}
                    onChange={(e) => {
                      setFormInitialNote(e.target.value);
                      updateInitialNoteMention(e.target.value, e.target.selectionStart ?? e.target.value.length);
                    }}
                    onClick={(e) => {
                      const el = e.currentTarget;
                      updateInitialNoteMention(el.value, el.selectionStart ?? el.value.length);
                    }}
                    onKeyDown={(e) => {
                      if (noteMentionQuery !== null && filteredNoteMentions.length > 0) {
                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          setNoteMentionIdx((i) => (i + 1) % filteredNoteMentions.length);
                        } else if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          setNoteMentionIdx((i) => (i - 1 + filteredNoteMentions.length) % filteredNoteMentions.length);
                        } else if (e.key === 'Enter' || e.key === 'Tab') {
                          e.preventDefault();
                          insertInitialNoteMention(filteredNoteMentions[noteMentionIdx] || filteredNoteMentions[0]);
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          e.stopPropagation();
                          setNoteMentionQuery(null);
                        }
                      }
                    }}
                  />
                </div>
              </div>
            )}

          </div>

          <div className="m3-dialog-footer" style={{ flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginRight: 'auto', minWidth: 0, flex: '1 1 120px' }}>
              <button type="button" className="m3-text-btn" style={{ flexShrink: 0 }} onClick={closeDialog}>
                Cancel
              </button>
              {formError ? (
                <span
                  role="alert"
                  title={formError}
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: 'var(--md-sys-color-error)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    minWidth: 0,
                  }}
                >
                  {formError}
                </span>
              ) : savedAnotherMsg ? (
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: 'var(--md-sys-color-tertiary)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    minWidth: 0,
                  }}
                >
                  {savedAnotherMsg}
                </span>
              ) : null}
            </div>
            {!editingRequest && (
              <button
                type="button"
                className="m3-tonal-btn"
                style={{ height: 36 }}
                disabled={formSubmitting || Boolean(conflictingRequest)}
                onClick={() => submitRequest(true)}
              >
                <Plus size={14} />
                <span>Submit &amp; Add Another</span>
              </button>
            )}
            <button
              type="submit"
              className="m3-primary-btn"
              disabled={formSubmitting || Boolean(conflictingRequest)}
            >
              <Inbox size={14} />
              <span>{formSubmitting ? 'Saving...' : editingRequest ? 'Save Changes' : 'Submit Request'}</span>
            </button>
          </div>
        </form>
      </dialog>

      {/* Delete Request Confirmation Dialog */}
      <dialog
        ref={deleteDialogRef}
        className="m3-native-dialog"
        {...({ closedby: 'any' } as Record<string, unknown>)}
        onClose={() => setConfirmDeleteReq(null)}
        onClick={(e) => {
          if (e.target === deleteDialogRef.current) setConfirmDeleteReq(null);
        }}
      >
        <div className="m3-dialog" style={{ maxWidth: 420, width: 'min(420px, calc(100vw - 32px))' }}>
          <div className="m3-dialog-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Trash2 size={17} style={{ color: 'var(--md-sys-color-error)' }} />
              <h2 className="m3-dialog-title">Delete Request?</h2>
            </div>
            <button
              type="button"
              className="m3-icon-btn"
              aria-label="Close"
              onClick={() => setConfirmDeleteReq(null)}
            >
              <X size={16} />
            </button>
          </div>
          <div className="m3-dialog-body" style={{ paddingTop: 4, paddingBottom: 14 }}>
            <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5, color: 'var(--md-sys-color-on-surface-variant)' }}>
              Are you sure you want to delete{' '}
              <strong style={{ color: 'var(--md-sys-color-on-surface)' }}>
                {confirmDeleteReq?.title || 'this request'}
              </strong>
              ? This action cannot be undone.
            </p>
          </div>
          <div className="m3-dialog-footer">
            <button
              type="button"
              className="m3-text-btn"
              onClick={() => setConfirmDeleteReq(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="m3-primary-btn"
              style={{
                background: 'var(--md-sys-color-error)',
                color: 'var(--md-sys-color-on-error, #fff)',
              }}
              onClick={() => {
                if (!confirmDeleteReq) return;
                const id = confirmDeleteReq.id;
                setConfirmDeleteReq(null);
                deleteMediaRequest(id);
                if (expandedReqId === id) setExpandedReqId(null);
              }}
            >
              <Trash2 size={14} />
              <span>Delete</span>
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
};
