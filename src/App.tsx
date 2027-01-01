import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarX,
  CaptionsOff,
  Check,
  Clock,
  ExternalLink,
  FileWarning,
  Film,
  FolderX,
  Globe,
  HardDrive,
  Inbox,
  Layers,
  Library,
  ListVideo,
  MessageSquare,
  MessageSquareOff,
  Search,
  Settings,
  Sparkles,
  Subtitles,
  Timer,
  Tv,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  AccentColor,
  BreakdownMode,
  DbMeta,
  H264TvCandidate,
  MediaRequest,
  MediaStreamRow,
  MovieFilterKey,
  MovieRow,
  PageType,
  SortDirection,
  ThemeMode,
  TvFilterKey,
  TvQualityMode,
  TvShowRow,
} from './types';
import { BreakdownPieChart, CumulativeSizeChart, getDecadeLabel, getTopBreakdownKeys } from './components/Charts';
import { codecBadgeClass, formatCodec } from './utils/codec';
import { RollingNumber } from './components/RollingNumber';
import { ColumnDef, VirtualTable } from './components/VirtualTable';
import { ShowAnalyticsView } from './components/ShowAnalyticsView';
import { SpaceSaverView } from './components/SpaceSaverView';
import { RequestsView } from './components/RequestsView';
import { ScratchpadView } from './components/ScratchpadView';
import { SettingsView } from './components/SettingsView';
import { NotesSection } from './components/NotesSection';
import { NotificationBell } from './components/NotificationBell';
import {
  AppNotification,
  AuthUser,
  checkUserAllowed,
  loadUserSettings,
  MediaNote,
  observeAuth,
  saveUserProfile,
  saveUserSettings,
  signInWithGoogle,
  signOutUser,
  subscribeToAllNotes,
  subscribeToAllRequests,
  subscribeToNotifications,
  subscribeToUserProfiles,
  touchUserPresence,
  UserProfile,
} from './utils/firebase';
import { buildPlexUrl, formatDurationCompact, formatDurationHours } from './utils/plex';
import {
  describeMovieIssues,
  getMovieIssueSeverity,
  getShowIssueSeverity,
  isMovieWrongCollection,
  isMovieWrongTitle,
  isTvShowWrongTitle,
} from './utils/diagnostics';
import {
  fetchInitialData,
  fetchMediaTracks,
  getCachedMediaTracks,
  prefetchMediaTracks,
  savePlexServerId,
} from './utils/dataClient';
import { useIsMobile } from './utils/useIsMobile';
import { getCountryIso, getFlagUrl, isMissingOriginalAudio, shortCountryName } from './utils/flags';
import { runFilterTransition, runShowMorphTransition, runViewTransition } from './utils/transitions';

const BASE_COLLATOR = new Intl.Collator(undefined, { sensitivity: 'base' });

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

function extractTmdbIdFromQuery(q: string): string | null {
  const urlMatch = q.match(/themoviedb\.org\/(?:movie|tv)\/(\d+)/i);
  if (urlMatch) return urlMatch[1];
  const prefixMatch = q.match(/^tmdb[:\s]+(\d+)$/i);
  if (prefixMatch) return prefixMatch[1];
  return null;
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

function NavRailIcon({ kind, active }: { kind: PageType; active: boolean }) {
  if (!active) {
    if (kind === 'movies') return <Film size={20} />;
    if (kind === 'tv') return <Tv size={20} />;
    if (kind === 'optimizer') return <Sparkles size={20} />;
    if (kind === 'requests') return <Inbox size={20} />;
    if (kind === 'scratchpad') {
      return (
        <svg width={20} height={20} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M4,21V16.75L17.18,3.6q0.3-0.3 0.68-0.45T18.6,3Q19,3 19.36,3.15T20,3.6L21.4,5q0.3,0.27 0.45,0.64T22,6.4q0,0.38-0.15,0.75T21.4,7.82L8.25,21H4Zm2-2H7.4l9.83-9.8l-0.7-0.72L15.8,7.77L6,17.6V19ZM20,6.43L18.58,5L20,6.43ZM16.53,8.48L15.8,7.77L17.23,9.2l-0.7-0.72ZM14,21q1.85,0 3.43-0.93T19,17.5q0-0.9-0.47-1.55t-1.28-1.13L15.78,16.3q0.58,0.25 0.9,0.55T17,17.5q0,0.57-0.91,1.04T14,19q-0.42,0-0.71,0.29T13,20t0.29,0.71T14,21ZM4.58,13.35l1.5-1.5q-0.5-0.2-0.79-0.41T5,11q0-0.3 0.45-0.6t1.9-0.92q2.2-0.95 2.93-1.72Q11,6.97 11,6q0-1.38-1.1-2.19T7,3Q5.88,3 4.99,3.4T3.63,4.38Q3.35,4.7 3.4,5.1T3.78,5.75Q4.1,6.02 4.5,5.97Q4.9,5.93 5.18,5.65Q5.53,5.3 5.95,5.15T7,5Q8.03,5 8.51,5.3T9,6Q9,6.35 8.56,6.64T6.55,7.65q-2,0.88-2.78,1.59T3,11q0,0.8 0.43,1.36t1.15,0.99Z" />
        </svg>
      );
    }
    return <Settings size={19} />;
  }

  // Material Design 3 filled icons when active
  if (kind === 'tv') {
    return (
      <svg width={20} height={20} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="2" y="7" width="20" height="15" rx="2" ry="2" fill="currentColor" stroke="currentColor" strokeWidth="2" />
        <polyline
          points="17 2 12 7 7 2"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (kind === 'optimizer') {
    return <Sparkles size={20} fill="currentColor" strokeWidth={1.8} />;
  }
  if (kind === 'movies') {
    return (
      <svg width={20} height={20} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="2.5" fill="currentColor" />
        <rect x="5" y="5.5" width="2.2" height="2.2" rx="0.5" fill="var(--md-sys-color-primary-container)" />
        <rect x="5" y="10.9" width="2.2" height="2.2" rx="0.5" fill="var(--md-sys-color-primary-container)" />
        <rect x="5" y="16.3" width="2.2" height="2.2" rx="0.5" fill="var(--md-sys-color-primary-container)" />
        <rect x="16.8" y="5.5" width="2.2" height="2.2" rx="0.5" fill="var(--md-sys-color-primary-container)" />
        <rect x="16.8" y="10.9" width="2.2" height="2.2" rx="0.5" fill="var(--md-sys-color-primary-container)" />
        <rect x="16.8" y="16.3" width="2.2" height="2.2" rx="0.5" fill="var(--md-sys-color-primary-container)" />
        <line x1="8.8" y1="12" x2="15.2" y2="12" stroke="var(--md-sys-color-primary-container)" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === 'requests') {
    return (
      <svg width={20} height={20} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M2 12h6l2 3h4l2-3h6v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z"
          fill="currentColor"
        />
      </svg>
    );
  }
  if (kind === 'scratchpad') {
    return (
      <svg width={20} height={20} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M4,21V16.75L17.18,3.6q0.3-0.3 0.68-0.45T18.6,3Q19,3 19.36,3.15T20,3.6L21.4,5q0.3,0.27 0.45,0.64T22,6.4q0,0.38-0.15,0.75T21.4,7.82L8.25,21H4Zm10,0q1.85,0 3.43-0.93T19,17.5q0-0.9-0.47-1.55t-1.28-1.13L15.78,16.3q0.58,0.25 0.9,0.55T17,17.5q0,0.57-0.91,1.04T14,19q-0.42,0-0.71,0.29T13,20t0.29,0.71T14,21ZM4.58,13.35l1.5-1.5q-0.5-0.2-0.79-0.41T5,11q0-0.3 0.45-0.6t1.9-0.92q2.2-0.95 2.93-1.72Q11,6.97 11,6q0-1.38-1.1-2.19T7,3Q5.88,3 4.99,3.4T3.63,4.38Q3.35,4.7 3.4,5.1T3.78,5.75Q4.1,6.02 4.5,5.97Q4.9,5.93 5.18,5.65Q5.53,5.3 5.95,5.15T7,5Q8.03,5 8.51,5.3T9,6Q9,6.35 8.56,6.64T6.55,7.65q-2,0.88-2.78,1.59T3,11q0,0.8 0.43,1.36t1.15,0.99Z" />
      </svg>
    );
  }
  return (
    <svg width={19} height={19} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"
        fill="currentColor"
      />
      <circle cx="12" cy="12" r="3.2" fill="var(--md-sys-color-primary-container)" />
    </svg>
  );
}

export default function App() {
  const isMobile = useIsMobile();
  const mainRef = useRef<HTMLElement>(null);
  const [mainWidth, setMainWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? Math.max(320, window.innerWidth - 130) : 1320
  );
  const tvMainScrollTopRef = useRef(0);
  const tvTableScrollTopRef = useRef(0);
  const restoreTvScrollRef = useRef(false);
  const requestsMainScrollTopRef = useRef(0);
  const restoreRequestsScrollRef = useRef(false);
  const restoredRequestIdRef = useRef<string | null>(null);
  const [morphShowId, setMorphShowId] = useState<number | null>(null);
  const [page, setPage] = useState<PageType>('movies');
  const [navBounce, setNavBounce] = useState<{ kind: PageType; seq: number } | null>(null);
  const [meta, setMeta] = useState<DbMeta | null>(null);
  const [movies, setMovies] = useState<MovieRow[]>([]);
  const [tvShows, setTvShows] = useState<TvShowRow[]>([]);
  const [h264TvCandidates, setH264TvCandidates] = useState<H264TvCandidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 0) setMainWidth(w);
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [loading, error]);

  const [breakdownMode, setBreakdownMode] = useState<BreakdownMode>('resolution');
  const [selectedSlice, setSelectedSlice] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');

  useEffect(() => {
    if (search === appliedSearch) return;
    const timer = window.setTimeout(() => {
      runFilterTransition(() => setAppliedSearch(search));
    }, 100);
    return () => window.clearTimeout(timer);
  }, [search, appliedSearch]);

  const [movieFilters, setMovieFilters] = useState<Set<MovieFilterKey>>(new Set());
  const [tvFilters, setTvFilters] = useState<Set<TvFilterKey>>(new Set());

  const [movieSortKey, setMovieSortKey] = useState<string>('added_at');
  const [movieSortDir, setMovieSortDir] = useState<SortDirection>('desc');
  const [tvSortKey, setTvSortKey] = useState<string>('added_at');
  const [tvSortDir, setTvSortDir] = useState<SortDirection>('desc');

  // Inline track inspector (always shows all tracks; video language never triggers alerts)
  const [expandedRowKey, setExpandedRowKey] = useState<string | null>(null);
  const [activeShow, setActiveShow] = useState<TvShowRow | null>(null);
  const [inlineTracks, setInlineTracks] = useState<MediaStreamRow[]>([]);
  const [loadingTracks, setLoadingTracks] = useState(false);
  const trackReqSeqRef = useRef(0);

  // Firebase Auth & Notes
  const [user, setUser] = useState<AuthUser | null>(null);
  const [canWriteNotes, setCanWriteNotes] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [allNotes, setAllNotes] = useState<MediaNote[]>([]);
  const [allRequests, setAllRequests] = useState<MediaRequest[]>([]);
  const [focusedRequestId, setFocusedRequestId] = useState<string | null>(null);
  const [returnToRequestId, setReturnToRequestId] = useState<string | null>(null);
  const [returnToPage, setReturnToPage] = useState<PageType | null>(null);
  const [allProfiles, setAllProfiles] = useState<UserProfile[]>([]);
  const [presenceNow, setPresenceNow] = useState(() => Date.now());
  const [expandedRequestActivity, setExpandedRequestActivity] = useState<{ id: string; title: string } | null>(null);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [profileSyncedUid, setProfileSyncedUid] = useState<string | null>(null);

  useEffect(() => {
    const unsubAuth = observeAuth((u) => {
      setUser(u);
      setAuthError(null);
      if (u) {
        checkUserAllowed(u).then(setCanWriteNotes);
        loadUserSettings(u.uid).then((saved) => {
          if (saved) {
            if (saved.themeMode) setThemeMode(saved.themeMode);
            if (saved.accent) setAccent(saved.accent);
            if (typeof saved.ignoreSpecials === 'boolean') setIgnoreSpecials(saved.ignoreSpecials);
            if (typeof saved.animationsEnabled === 'boolean') setAnimationsEnabled(saved.animationsEnabled);
            if (typeof saved.hideEpisodeNames === 'boolean') setHideEpisodeNames(saved.hideEpisodeNames);
            if (saved.tvQualityMode) setTvQualityMode(saved.tvQualityMode);
            if (typeof saved.plexServerId === 'string') {
              setPlexServerId(saved.plexServerId);
              savePlexServerId(saved.plexServerId).catch(() => {});
            }
          }
          setProfileSyncedUid(u.uid);
        });
      } else {
        setCanWriteNotes(false);
        setProfileSyncedUid(null);
      }
    });
    const unsubNotes = subscribeToAllNotes((notes) => setAllNotes(notes));
    const unsubRequests = subscribeToAllRequests((reqs) => setAllRequests(reqs));
    return () => {
      unsubAuth();
      unsubNotes();
      unsubRequests();
    };
  }, []);

  // If user signs out while on Scratchpad, redirect back to Movies
  useEffect(() => {
    if (page === 'scratchpad' && (!user || !canWriteNotes)) {
      setPage('movies');
    }
  }, [page, user, canWriteNotes]);

  const notesByKey = useMemo(() => {
    const map = new Map<string, MediaNote[]>();
    for (const n of allNotes) {
      const k = n.itemType === 'request' && n.requestId ? `request:${n.requestId}` : `${n.itemType}:${n.itemId}`;
      const arr = map.get(k);
      if (arr) arr.push(n);
      else map.set(k, [n]);
    }
    return map;
  }, [allNotes]);

  useEffect(() => {
    if (!user || !canWriteNotes) {
      setAllProfiles([]);
      setNotifications([]);
      return;
    }
    const unsubProfiles = subscribeToUserProfiles(setAllProfiles);
    const unsubNotifs = user.email
      ? subscribeToNotifications(user.email, setNotifications)
      : () => {};
    return () => {
      unsubProfiles();
      unsubNotifs();
    };
  }, [user, canWriteNotes]);

  const currentPresenceActivity = useMemo(() => {
    if (page === 'tv' && activeShow) {
      return { type: 'show' as const, id: String(activeShow.metadata_id), title: activeShow.title };
    }
    if (page === 'movies' && expandedRowKey) {
      const m = movies.find((row) => `${row.metadata_id}-${row.file}` === expandedRowKey);
      if (m) {
        return { type: 'movie' as const, id: String(m.metadata_id), title: m.title };
      }
    }
    if (page === 'requests' && expandedRequestActivity) {
      return { type: 'request' as const, id: expandedRequestActivity.id, title: expandedRequestActivity.title };
    }
    return { type: '' as const, id: '', title: '' };
  }, [page, activeShow, expandedRowKey, movies, expandedRequestActivity]);

  const presenceActivityRef = useRef(currentPresenceActivity);
  presenceActivityRef.current = currentPresenceActivity;
  const lastSentActivityKeyRef = useRef<string | null>(null);

  // Presence heartbeat for logged-in allowlisted members (every 2.5 min while visible + on visibility change)
  useEffect(() => {
    if (!user || !canWriteNotes) {
      lastSentActivityKeyRef.current = null;
      return;
    }
    const act = presenceActivityRef.current;
    lastSentActivityKeyRef.current = `${act.type}:${act.id}:${act.title}`;
    touchUserPresence(user, act);
    const heartbeatId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        const cur = presenceActivityRef.current;
        lastSentActivityKeyRef.current = `${cur.type}:${cur.id}:${cur.title}`;
        touchUserPresence(user, cur);
      }
    }, 150_000);
    const clockId = window.setInterval(() => {
      setPresenceNow(Date.now());
    }, 60_000);
    const onVisChange = () => {
      const cur = presenceActivityRef.current;
      lastSentActivityKeyRef.current = `${cur.type}:${cur.id}:${cur.title}`;
      touchUserPresence(user, cur);
      setPresenceNow(Date.now());
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.clearInterval(heartbeatId);
      window.clearInterval(clockId);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [user, canWriteNotes]);

  // Debounced activity sync when switching active movie / TV show / request
  useEffect(() => {
    if (!user || !canWriteNotes) return;
    const key = `${currentPresenceActivity.type}:${currentPresenceActivity.id}:${currentPresenceActivity.title}`;
    if (key === lastSentActivityKeyRef.current) return;
    const timer = window.setTimeout(() => {
      lastSentActivityKeyRef.current = key;
      touchUserPresence(user, currentPresenceActivity);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [user, canWriteNotes, currentPresenceActivity]);

  const myUsername = useMemo(() => {
    const email = (user?.email || '').toLowerCase();
    if (!email) return '';
    return allProfiles.find((p) => p.email === email)?.username || '';
  }, [allProfiles, user]);

  async function handleSaveUsername(username: string) {
    if (!user) return;
    await saveUserProfile(user, username);
  }

  function handleOpenPresenceActivity(prof: UserProfile) {
    if (!prof.activityType || !prof.activityId) return;
    if (prof.activityType === 'request') {
      runViewTransition(() => {
        setPage('requests');
        setActiveShow(null);
        setFocusedRequestId(prof.activityId!);
      }, 'tab');
      return;
    }
    if (prof.activityType === 'movie') {
      const idNum = Number(prof.activityId);
      const m = movies.find((row) => row.metadata_id === idNum);
      runViewTransition(() => {
        setReturnToRequestId(null);
        setReturnToPage(null);
        setPage('movies');
        setActiveShow(null);
        setSelectedSlice(null);
        setMovieFilters(new Set());
        if (m) {
          const q = m.tmdb_id || m.title;
          setSearch(q);
          setAppliedSearch(q);
          setExpandedRowKey(`${m.metadata_id}-${m.file}`);
          setInlineTracks([]);
          setLoadingTracks(true);
        } else if (prof.activityTitle) {
          setSearch(prof.activityTitle);
          setAppliedSearch(prof.activityTitle);
        }
      }, 'forward');
      if (m) {
        fetchMediaTracks(m.metadata_id)
          .then((tracks) => setInlineTracks(tracks))
          .finally(() => setLoadingTracks(false));
      }
      return;
    }
    if (prof.activityType === 'show') {
      const idNum = Number(prof.activityId);
      const sh = tvShows.find((row) => row.metadata_id === idNum);
      runViewTransition(
        () => {
          setReturnToRequestId(null);
          setReturnToPage(null);
          setPage('tv');
          if (sh) {
            setActiveShow(sh);
          } else {
            setActiveShow(null);
            if (prof.activityTitle) setSearch(prof.activityTitle);
          }
        },
        sh ? 'forward' : 'tab'
      );
    }
  }

  function handleSelectNotification(notif: AppNotification) {
    if (notif.itemType === 'request') {
      setPage('requests');
      setActiveShow(null);
      if (notif.requestId) {
        setFocusedRequestId(notif.requestId);
      }
      return;
    }
    if (notif.itemType === 'movie') {
      const m = movies.find((row) => row.metadata_id === notif.itemId);
      runViewTransition(() => {
        setPage('movies');
        setActiveShow(null);
        setSelectedSlice(null);
        setMovieFilters(new Set());
        if (m) {
          const q = m.tmdb_id || m.title;
          setSearch(q);
          setAppliedSearch(q);
          const key = `${m.metadata_id}-${m.file}`;
          setExpandedRowKey(key);
          setInlineTracks([]);
          setLoadingTracks(true);
        } else {
          setSearch(notif.itemTitle);
          setAppliedSearch(notif.itemTitle);
        }
      });
      if (m) {
        fetchMediaTracks(m.metadata_id)
          .then((tracks) => setInlineTracks(tracks))
          .finally(() => setLoadingTracks(false));
      }
    } else {
      const sh = tvShows.find((row) => row.metadata_id === notif.itemId);
      runViewTransition(
        () => {
          setPage('tv');
          if (sh) {
            setActiveShow(sh);
          } else {
            setActiveShow(null);
            setSearch(notif.itemTitle);
          }
        },
        sh ? 'forward' : 'tab'
      );
    }
  }

  async function handleSignIn() {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return;
      if (code === 'auth/unauthorized-domain') {
        setAuthError('This domain is not yet in Firebase Authorized Domains (Authentication → Settings → Authorized domains).');
      } else {
        setAuthError(err instanceof Error ? err.message : 'Sign-in failed');
      }
    }
  }

  async function handleSignOut() {
    setAuthError(null);
    await signOutUser();
  }

  // Theme (auto / dark / light) persisted safely
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    try {
      const saved = window.localStorage.getItem('plexTheme');
      if (saved === 'light' || saved === 'dark' || saved === 'auto') return saved;
      return 'auto';
    } catch {
      return 'auto';
    }
  });

  const [systemTheme, setSystemTheme] = useState<'dark' | 'light'>(() => {
    try {
      return window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = (e: MediaQueryListEvent) => setSystemTheme(e.matches ? 'light' : 'dark');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const resolvedTheme: 'dark' | 'light' = themeMode === 'auto' ? systemTheme : themeMode;

  useEffect(() => {
    const metaColorScheme = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
    if (metaColorScheme) {
      metaColorScheme.content = themeMode === 'auto' ? 'light dark' : themeMode;
    }
    try {
      if (themeMode === 'auto') {
        window.localStorage.removeItem('plexTheme');
      } else {
        window.localStorage.setItem('plexTheme', themeMode);
      }
    } catch {
      // Ignore if localStorage is blocked
    }
  }, [themeMode]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'plexTheme') {
        setThemeMode(e.newValue === 'light' || e.newValue === 'dark' ? e.newValue : 'auto');
      } else if (e.key === 'plexAccent') {
        const valid: AccentColor[] = [
          'amber',
          'blue',
          'emerald',
          'violet',
          'rose',
          'coral',
          'teal',
          'indigo',
          'fuchsia',
          'mono',
        ];
        if (e.newValue && valid.includes(e.newValue as AccentColor)) {
          setAccent(e.newValue as AccentColor);
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Accent color persisted safely
  const [accent, setAccent] = useState<AccentColor>(() => {
    try {
      const saved = window.localStorage.getItem('plexAccent') as AccentColor | null;
      const valid: AccentColor[] = [
        'amber',
        'blue',
        'emerald',
        'violet',
        'rose',
        'coral',
        'teal',
        'indigo',
        'fuchsia',
        'mono',
      ];
      return saved && valid.includes(saved) ? saved : 'amber';
    } catch {
      return 'amber';
    }
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', resolvedTheme);
    document.documentElement.setAttribute('data-accent', accent);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      const bg = getComputedStyle(document.documentElement).getPropertyValue('--md-sys-color-background').trim();
      metaTheme.setAttribute('content', bg || (resolvedTheme === 'light' ? '#fcf8f3' : '#141310'));
    }
  }, [resolvedTheme, accent]);

  useEffect(() => {
    try {
      window.localStorage.setItem('plexAccent', accent);
    } catch {
      // Ignore if localStorage is blocked
    }
  }, [accent]);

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

  // Smooth UI animations toggle (default: enabled)
  const [animationsEnabled, setAnimationsEnabled] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('plexAnimationsEnabled');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    document.documentElement.setAttribute(
      'data-animations',
      animationsEnabled && !isMobile ? 'on' : 'off'
    );
  }, [animationsEnabled, isMobile]);

  useEffect(() => {
    try {
      window.localStorage.setItem('plexAnimationsEnabled', String(animationsEnabled));
    } catch {
      // Ignore if localStorage is blocked
    }
  }, [animationsEnabled]);

  // Hide episode names in TV show detail (spoiler-free mode, default: off)
  const [hideEpisodeNames, setHideEpisodeNames] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('plexHideEpisodeNames') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem('plexHideEpisodeNames', String(hideEpisodeNames));
    } catch {
      // Ignore if localStorage is blocked
    }
  }, [hideEpisodeNames]);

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

  function getShowCodec(s: TvShowRow): string {
    return (ignoreSpecials ? s.main_video_codec : s.video_codec) || s.video_codec || '—';
  }

  function getShowIssues(s: TvShowRow) {
    if (ignoreSpecials && s.main_wrong_video_eps !== undefined) {
      return {
        wrong_video: s.main_wrong_video_eps,
        wrong_tracks: s.main_wrong_tracks_eps ?? s.wrong_tracks_eps,
        missing_sub: s.main_missing_sub_eps ?? s.missing_sub_eps,
        en_sub_only: s.main_en_sub_only_eps ?? s.en_sub_only_eps,
        no_it_audio: s.main_no_it_audio_eps ?? s.no_it_audio_eps,
        missing_orig_lang: s.main_missing_orig_lang_eps ?? s.missing_orig_lang_eps ?? 0,
        missing_lang: s.main_missing_lang_eps ?? s.missing_lang_eps,
        unlabeled: s.main_unlabeled_eps ?? s.unlabeled_eps,
        forced_audio: s.main_forced_audio_eps ?? s.forced_audio_eps ?? 0,
      };
    }
    return {
      wrong_video: s.wrong_video_eps,
      wrong_tracks: s.wrong_tracks_eps,
      missing_sub: s.missing_sub_eps,
      en_sub_only: s.en_sub_only_eps,
      no_it_audio: s.no_it_audio_eps,
      missing_orig_lang: s.missing_orig_lang_eps ?? 0,
      missing_lang: s.missing_lang_eps,
      unlabeled: s.unlabeled_eps,
      forced_audio: s.forced_audio_eps ?? 0,
    };
  }

  // Plex Server ID persisted via dataClient (configured in Settings)
  const [plexServerId, setPlexServerId] = useState<string>('');

  useEffect(() => {
    if (!user || profileSyncedUid !== user.uid) return;
    saveUserSettings(user.uid, {
      themeMode,
      accent,
      ignoreSpecials,
      tvQualityMode,
      plexServerId,
      animationsEnabled,
      hideEpisodeNames,
    });
  }, [user, profileSyncedUid, themeMode, accent, ignoreSpecials, tvQualityMode, plexServerId, animationsEnabled, hideEpisodeNames]);

  useEffect(() => {
    setLoading(true);
    fetchInitialData()
      .then((res) => {
        setMeta(res.meta);
        setMovies(res.movies);
        setTvShows(res.tvShows);
        setH264TvCandidates(res.h264TvCandidates);
        setPlexServerId(res.plexServerId);
      })
      .catch((err) => setError(String(err)))
      .finally(() => setLoading(false));
  }, []);

  function handleSavePlexServer(id: string) {
    setPlexServerId(id);
    savePlexServerId(id);
  }

  function switchPage(next: PageType) {
    setNavBounce((prev) => ({ kind: next, seq: (prev?.seq ?? 0) + 1 }));
    if (next === page && !activeShow) {
      mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    runViewTransition(() => {
      restoreTvScrollRef.current = false;
      tvMainScrollTopRef.current = 0;
      tvTableScrollTopRef.current = 0;
      restoreRequestsScrollRef.current = false;
      requestsMainScrollTopRef.current = 0;
      restoredRequestIdRef.current = null;
      setReturnToRequestId(null);
      setReturnToPage(null);
      setPage(next);
      setActiveShow(null);
      setExpandedRowKey(null);
      setSelectedSlice(null);
      setSearch('');
      setAppliedSearch('');
      if (mainRef.current) mainRef.current.scrollTop = 0;
    });
  }

  useLayoutEffect(() => {
    if (focusedRequestId) return;
    if (restoreTvScrollRef.current && page === 'tv' && !activeShow) {
      restoreTvScrollRef.current = false;
      if (mainRef.current) mainRef.current.scrollTop = tvMainScrollTopRef.current;
      return;
    }
    if (restoreRequestsScrollRef.current && page === 'requests') {
      restoreRequestsScrollRef.current = false;
      if (mainRef.current) mainRef.current.scrollTop = requestsMainScrollTopRef.current;
      return;
    }
    if (mainRef.current) mainRef.current.scrollTop = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, activeShow]);

  function handleMovieSort(key: string) {
    runFilterTransition(() => {
      if (movieSortKey === key) {
        setMovieSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
      } else {
        setMovieSortKey(key);
        setMovieSortDir(['size_gb', 'added_at', 'year'].includes(key) ? 'desc' : 'asc');
      }
    });
  }

  function handleTvSort(key: string) {
    runFilterTransition(() => {
      if (tvSortKey === key) {
        setTvSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
      } else {
        setTvSortKey(key);
        setTvSortDir(
          ['size_gb', 'avg_ep_gb', 'added_at', 'year', 'episodes', 'seasons'].includes(key) ? 'desc' : 'asc'
        );
      }
    });
  }

  function toggleMovieFilter(k: MovieFilterKey) {
    runFilterTransition(() => {
      setMovieFilters((prev) => {
        const next = new Set(prev);
        if (next.has(k)) next.delete(k);
        else next.add(k);
        return next;
      });
    });
  }

  function toggleTvFilter(k: TvFilterKey) {
    runFilterTransition(() => {
      setTvFilters((prev) => {
        const next = new Set(prev);
        if (next.has(k)) next.delete(k);
        else next.add(k);
        return next;
      });
    });
  }

  function clearAllFilters() {
    runFilterTransition(() => {
      setSearch('');
      setAppliedSearch('');
      setSelectedSlice(null);
      setMovieFilters(new Set());
      setTvFilters(new Set());
    });
  }

  async function handleMovieRowClick(m: MovieRow) {
    const key = `${m.metadata_id}-${m.file}`;
    if (expandedRowKey === key) {
      trackReqSeqRef.current++;
      setExpandedRowKey(null);
      return;
    }
    const reqSeq = ++trackReqSeqRef.current;
    const cached = getCachedMediaTracks(m.metadata_id);
    if (cached) {
      setInlineTracks(cached);
      setLoadingTracks(false);
      setExpandedRowKey(key);
      return;
    }
    try {
      const tracks = await fetchMediaTracks(m.metadata_id);
      if (trackReqSeqRef.current !== reqSeq) return;
      setInlineTracks(tracks);
      setLoadingTracks(false);
      setExpandedRowKey(key);
    } catch {
      if (trackReqSeqRef.current !== reqSeq) return;
      setInlineTracks([]);
      setLoadingTracks(false);
      setExpandedRowKey(key);
    }
  }

  const movieCounts = useMemo(() => {
    const c = {
      wrong_tracks: 0,
      missing_sub: 0,
      en_sub_only: 0,
      no_subs: 0,
      no_it_audio: 0,
      missing_orig_lang: 0,
      forced_audio: 0,
      wrong_title: 0,
      wrong_year: 0,
      wrong_collection: 0,
      italian: 0,
      has_notes: 0,
    };
    for (const m of movies) {
      if (m.wrong_video || m.check_tracks === 'Wrong tracks' || m.has_unlabeled) c.wrong_tracks++;
      if (m.check_missingsub === 'Missing sub') c.missing_sub++;
      if (m.en_sub_only) c.en_sub_only++;
      if (m.no_subs) c.no_subs++;
      if (m.no_it_audio) c.no_it_audio++;
      if (
        isMissingOriginalAudio(m.countries, m.audio_langs, m.title, m.original_title) ||
        (!m.is_italian && !m.no_it_audio && m.check_missinglang === 'Missing lang')
      ) {
        c.missing_orig_lang++;
      }
      if (m.forced_audio) c.forced_audio++;
      if (isMovieWrongTitle(m)) c.wrong_title++;
      if (m.check_year === 'FALSE') c.wrong_year++;
      if (isMovieWrongCollection(m)) c.wrong_collection++;
      if (m.is_italian) c.italian++;
      if (notesByKey.has(`movie:${m.metadata_id}`)) c.has_notes++;
    }
    return c;
  }, [movies, notesByKey]);

  const tvCounts = useMemo(() => {
    const c = {
      wrong_tracks: 0,
      missing_sub: 0,
      en_sub_only: 0,
      no_it_audio: 0,
      missing_orig_lang: 0,
      forced_audio: 0,
      wrong_title: 0,
      has_notes: 0,
    };
    for (const s of tvShows) {
      const iss = getShowIssues(s);
      if (iss.wrong_video > 0 || iss.wrong_tracks > 0 || iss.unlabeled > 0) c.wrong_tracks++;
      if (iss.missing_sub > 0) c.missing_sub++;
      if (iss.en_sub_only > 0) c.en_sub_only++;
      if (iss.no_it_audio > 0) c.no_it_audio++;
      if (iss.missing_orig_lang > 0) c.missing_orig_lang++;
      if (iss.forced_audio > 0) c.forced_audio++;
      if (isTvShowWrongTitle(s)) c.wrong_title++;
      if (notesByKey.has(`show:${s.metadata_id}`)) c.has_notes++;
    }
    return c;
  }, [tvShows, ignoreSpecials, tvQualityMode, notesByKey]);

  const moviesBaseFiltered = useMemo(() => {
    const q = appliedSearch.trim().toLowerCase();
    return movies.filter((m) => {
      if (movieFilters.has('wrong_tracks') && !m.wrong_video && m.check_tracks !== 'Wrong tracks' && !m.has_unlabeled) return false;
      if (movieFilters.has('missing_sub') && m.check_missingsub !== 'Missing sub') return false;
      if (movieFilters.has('en_sub_only') && !m.en_sub_only) return false;
      if (movieFilters.has('no_subs') && !m.no_subs) return false;
      if (movieFilters.has('no_it_audio') && !m.no_it_audio) return false;
      if (
        movieFilters.has('missing_orig_lang') &&
        !isMissingOriginalAudio(m.countries, m.audio_langs, m.title, m.original_title) &&
        !( !m.is_italian && !m.no_it_audio && m.check_missinglang === 'Missing lang' )
      ) return false;
      if (movieFilters.has('forced_audio') && !m.forced_audio) return false;
      if (movieFilters.has('wrong_title') && !isMovieWrongTitle(m)) return false;
      if (movieFilters.has('wrong_year') && m.check_year !== 'FALSE') return false;
      if (movieFilters.has('wrong_collection') && !isMovieWrongCollection(m)) return false;
      if (movieFilters.has('italian') && !m.is_italian) return false;
      if (movieFilters.has('has_notes') && !notesByKey.has(`movie:${m.metadata_id}`)) return false;

      if (q) {
        const tmdbFromUrl = extractTmdbIdFromQuery(q);
        if (tmdbFromUrl) {
          if (m.tmdb_id !== tmdbFromUrl) return false;
        } else {
          const hay = `${m.title} ${m.original_title || ''} ${m.collection || ''} ${m.file} ${m.tmdb_id || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
      }
      return true;
    });
  }, [movies, movieFilters, appliedSearch, notesByKey]);

  const movieTopSliceKeys = useMemo(
    () => getTopBreakdownKeys(moviesBaseFiltered, breakdownMode),
    [moviesBaseFiltered, breakdownMode]
  );

  const moviesSliceFiltered = useMemo(() => {
    if (!selectedSlice) return moviesBaseFiltered;
    return moviesBaseFiltered.filter((m) => {
      const key =
        breakdownMode === 'resolution'
          ? m.resolution
          : breakdownMode === 'codec'
            ? m.video_codec ? formatCodec(m.video_codec) : 'unknown'
            : getDecadeLabel(m.year);
      return selectedSlice === 'other' ? !movieTopSliceKeys.has(key) : key === selectedSlice;
    });
  }, [moviesBaseFiltered, selectedSlice, breakdownMode, movieTopSliceKeys]);

  const filteredMovies = useMemo(() => {
    const dir = movieSortDir === 'asc' ? 1 : -1;
    return moviesSliceFiltered.toSorted((a, b) => {
      let av: string | number = '';
      let bv: string | number = '';
      switch (movieSortKey) {
        case 'collection': av = a.collection || ''; bv = b.collection || ''; break;
        case 'year': av = a.year ?? 0; bv = b.year ?? 0; break;
        case 'file': av = a.file || ''; bv = b.file || ''; break;
        case 'size_gb': av = a.size_gb; bv = b.size_gb; break;
        case 'resolution': av = a.resolution; bv = b.resolution; break;
        case 'video_codec': av = formatCodec(a.video_codec); bv = formatCodec(b.video_codec); break;
        case 'added_at': av = a.added_at_ts; bv = b.added_at_ts; break;
        default: av = a.title || ''; bv = b.title || '';
      }
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
      return BASE_COLLATOR.compare(String(av), String(bv)) * dir;
    });
  }, [moviesSliceFiltered, movieSortKey, movieSortDir]);

  const tvBaseFiltered = useMemo(() => {
    const q = appliedSearch.trim().toLowerCase();
    return tvShows.filter((s) => {
      const iss = getShowIssues(s);
      if (tvFilters.has('wrong_tracks') && iss.wrong_video === 0 && iss.wrong_tracks === 0 && iss.unlabeled === 0) return false;
      if (tvFilters.has('missing_sub') && iss.missing_sub === 0) return false;
      if (tvFilters.has('en_sub_only') && iss.en_sub_only === 0) return false;
      if (tvFilters.has('no_it_audio') && iss.no_it_audio === 0) return false;
      if (tvFilters.has('missing_orig_lang') && iss.missing_orig_lang === 0) return false;
      if (tvFilters.has('forced_audio') && iss.forced_audio === 0) return false;
      if (tvFilters.has('wrong_title') && !isTvShowWrongTitle(s)) return false;
      if (tvFilters.has('has_notes') && !notesByKey.has(`show:${s.metadata_id}`)) return false;

      if (q) {
        const tmdbFromUrl = extractTmdbIdFromQuery(q);
        if (tmdbFromUrl) {
          if (s.tmdb_id !== tmdbFromUrl) return false;
        } else {
          const hay = `${s.title} ${s.original_title || ''} ${s.folder || ''} ${s.tmdb_id || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
      }
      return true;
    });
  }, [tvShows, tvFilters, appliedSearch, ignoreSpecials, tvQualityMode, notesByKey]);

  const tvTopSliceKeys = useMemo(
    () =>
      getTopBreakdownKeys(
        tvBaseFiltered.map((s) => ({
          resolution: getShowQuality(s),
          video_codec: getShowCodec(s),
          year: s.year,
        })),
        breakdownMode
      ),
    [tvBaseFiltered, breakdownMode, ignoreSpecials, tvQualityMode]
  );

  const tvSliceFiltered = useMemo(() => {
    if (!selectedSlice) return tvBaseFiltered;
    return tvBaseFiltered.filter((s) => {
      const key =
        breakdownMode === 'resolution'
          ? getShowQuality(s)
          : breakdownMode === 'codec'
            ? formatCodec(getShowCodec(s))
            : getDecadeLabel(s.year);
      return selectedSlice === 'other' ? !tvTopSliceKeys.has(key) : key === selectedSlice;
    });
  }, [tvBaseFiltered, selectedSlice, breakdownMode, tvTopSliceKeys, ignoreSpecials, tvQualityMode]);

  const filteredTvShows = useMemo(() => {
    const dir = tvSortDir === 'asc' ? 1 : -1;
    return tvSliceFiltered.toSorted((a, b) => {
      let av: string | number = '';
      let bv: string | number = '';
      switch (tvSortKey) {
        case 'folder': av = a.folder || ''; bv = b.folder || ''; break;
        case 'seasons': av = a.seasons; bv = b.seasons; break;
        case 'episodes': av = a.episodes; bv = b.episodes; break;
        case 'size_gb': av = a.size_gb; bv = b.size_gb; break;
        case 'avg_ep_gb': av = a.avg_ep_gb; bv = b.avg_ep_gb; break;
        case 'resolution': av = getShowQuality(a); bv = getShowQuality(b); break;
        case 'video_codec': av = formatCodec(getShowCodec(a)); bv = formatCodec(getShowCodec(b)); break;
        case 'added_at': av = a.added_at_ts; bv = b.added_at_ts; break;
        default: av = a.title || ''; bv = b.title || '';
      }
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
      return BASE_COLLATOR.compare(String(av), String(bv)) * dir;
    });
  }, [tvSliceFiltered, tvSortKey, tvSortDir, ignoreSpecials, tvQualityMode]);

  // Dynamic Stats
  const stats = useMemo(() => {
    if (page === 'movies') {
      const totalGb = Math.round(moviesSliceFiltered.reduce((s, m) => s + (m.size_gb || 0), 0));
      const totalMs = moviesSliceFiltered.reduce((s, m) => s + (m.length_ms || 0), 0);
      const collections = new Set<string>();
      for (const m of moviesSliceFiltered) {
        if (m.collection) collections.add(m.collection);
      }
      return {
        totalGb,
        totalMs,
        count: moviesSliceFiltered.length,
        secondaryCount: collections.size,
      };
    } else {
      const totalGb = Math.round(tvSliceFiltered.reduce((s, sh) => s + (sh.size_gb || 0), 0));
      const totalMs = tvSliceFiltered.reduce((s, sh) => s + (sh.duration_ms || 0), 0);
      const totalEps = tvSliceFiltered.reduce((s, sh) => s + sh.episodes, 0);
      return {
        totalGb,
        totalMs,
        count: tvSliceFiltered.length,
        secondaryCount: totalEps,
      };
    }
  }, [page, moviesSliceFiltered, tvSliceFiltered]);

  const movieColumns: ColumnDef<MovieRow>[] = useMemo(
    () =>
      isMobile
        ? [
            {
              key: 'title',
              label: 'TITLE',
              width: '56%',
              render: (m) => {
                const sev = getMovieIssueSeverity(m, getCachedMediaTracks(m.metadata_id) ?? undefined);
                return (
                  <span title={m.title}>
                    {sev === 'error' && <span className="issue-dot red" />}
                    {sev === 'warn' && <span className="issue-dot amber" />}
                    {sev === 'info' && <span className="issue-dot info" />}
                    {m.title}
                  </span>
                );
              },
            },
            { key: 'size_gb', label: 'SIZE', width: '21%', align: 'right', render: (m) => `${m.size_gb.toFixed(1)} GB` },
            {
              key: 'resolution',
              label: 'RESOLUTION',
              width: '25%',
              align: 'right',
              render: (m) => <span className={qualityBadgeClass(m.resolution)}>{m.resolution}</span>,
            },
          ]
        : (() => {
            const wide = mainWidth >= 1240;
            const showAdded = mainWidth >= 1240;
            const showCollection = mainWidth >= 1100;
            const showFilename = mainWidth >= 960;
            const showYear = mainWidth >= 850;
            const cols: ColumnDef<MovieRow>[] = [];
            if (showCollection) {
              cols.push({
                key: 'collection',
                label: 'COLLECTION',
                width: wide ? '12%' : '15%',
                render: (m) => m.collection || '',
              });
            }
            cols.push({
              key: 'title',
              label: 'TITLE',
              width: wide ? '22%' : showFilename ? '28%' : 'auto',
              render: (m) => {
                const sev = getMovieIssueSeverity(m, getCachedMediaTracks(m.metadata_id) ?? undefined);
                const noteCnt = notesByKey.get(`movie:${m.metadata_id}`)?.length || 0;
                return (
                  <span title={m.title}>
                    {sev === 'error' && <span className="issue-dot red" title="Video, audio, missing subtitles, or unlabeled error" />}
                    {sev === 'warn' && <span className="issue-dot amber" title="Warning (forced audio or English-only subtitles)" />}
                    {sev === 'info' && <span className="issue-dot info" title="Metadata mismatch (title, year, or collection)" />}
                    {m.title}
                    {noteCnt > 0 && (
                      <span className="note-badge-icon" title={`${noteCnt} note${noteCnt > 1 ? 's' : ''}`}>
                        <MessageSquare size={10} />
                        {noteCnt}
                      </span>
                    )}
                  </span>
                );
              },
            });
            if (showYear) {
              cols.push({
                key: 'year',
                label: 'YEAR',
                width: wide ? '6%' : '64px',
                align: 'right',
                render: (m) => m.year ?? '—',
              });
            }
            if (showFilename) {
              cols.push({
                key: 'file',
                label: 'FILENAME',
                width: wide ? '27%' : 'auto',
                render: (m) => <span style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>{m.file}</span>,
              });
            }
            cols.push(
              {
                key: 'size_gb',
                label: 'SIZE (GB)',
                width: wide ? '8%' : '90px',
                align: 'right',
                render: (m) => m.size_gb.toFixed(2),
              },
              {
                key: 'resolution',
                label: 'RESOLUTION',
                width: wide ? '9%' : '104px',
                render: (m) => <span className={qualityBadgeClass(m.resolution)}>{m.resolution}</span>,
              },
              {
                key: 'video_codec',
                label: 'CODEC',
                width: wide ? '7%' : '78px',
                render: (m) =>
                  m.video_codec ? <span className={codecBadgeClass(m.video_codec)}>{formatCodec(m.video_codec)}</span> : '—',
              }
            );
            if (showAdded) {
              cols.push({
                key: 'added_at',
                label: 'ADDED',
                width: '9%',
                render: (m) => m.added_at,
              });
            }
            return cols;
          })(),
    [isMobile, mainWidth, notesByKey]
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
                const sev = getShowIssueSeverity(s, getShowIssues(s));
                return (
                  <span title={s.title}>
                    {sev === 'error' && <span className="issue-dot red" />}
                    {sev === 'warn' && <span className="issue-dot amber" />}
                    {sev === 'info' && <span className="issue-dot info" />}
                    {s.title}
                  </span>
                );
              },
            },
            { key: 'episodes', label: 'EPS', width: '17%', align: 'right', render: (s) => s.episodes.toLocaleString() },
            { key: 'size_gb', label: 'SIZE', width: '25%', align: 'right', render: (s) => `${Math.round(s.size_gb).toLocaleString()} GB` },
          ]
        : (() => {
            const wide = mainWidth >= 1280;
            const showAdded = mainWidth >= 1280;
            const showAvg = mainWidth >= 1140;
            const showFolder = mainWidth >= 1020;
            const showSeasons = mainWidth >= 880;
            const cols: ColumnDef<TvShowRow>[] = [
              {
                key: 'title',
                label: 'SHOW',
                width: wide ? '24%' : showFolder ? '28%' : 'auto',
                render: (s) => {
                  const sev = getShowIssueSeverity(s, getShowIssues(s));
                  const noteCnt = notesByKey.get(`show:${s.metadata_id}`)?.length || 0;
                  return (
                    <span title={s.title}>
                      {sev === 'error' && (
                        <span className="issue-dot red" title="Episodes with video, audio, missing subtitle, or unlabeled errors" />
                      )}
                      {sev === 'warn' && (
                        <span className="issue-dot amber" title="Episodes with warnings (forced audio or English-only subtitles)" />
                      )}
                      {sev === 'info' && (
                        <span className="issue-dot info" title="Folder name does not match show title" />
                      )}
                      {s.title}
                      {noteCnt > 0 && (
                        <span className="note-badge-icon" title={`${noteCnt} note${noteCnt > 1 ? 's' : ''}`}>
                          <MessageSquare size={10} />
                          {noteCnt}
                        </span>
                      )}
                    </span>
                  );
                },
              },
            ];
            if (showFolder) {
              cols.push({
                key: 'folder',
                label: 'FOLDER',
                width: wide ? '19%' : 'auto',
                render: (s) => <span style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>{s.folder || '—'}</span>,
              });
            }
            if (showSeasons) {
              cols.push({
                key: 'seasons',
                label: '#SEASONS',
                width: wide ? '7%' : '86px',
                align: 'right',
                render: (s) => s.seasons,
              });
            }
            cols.push(
              {
                key: 'episodes',
                label: '#EPISODES',
                width: wide ? '8%' : '92px',
                align: 'right',
                render: (s) => s.episodes.toLocaleString(),
              },
              {
                key: 'size_gb',
                label: 'SIZE (GB)',
                width: wide ? '9%' : '94px',
                align: 'right',
                render: (s) => s.size_gb.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
              }
            );
            if (showAvg) {
              cols.push({
                key: 'avg_ep_gb',
                label: 'AVG / EP (GB)',
                width: wide ? '9%' : '108px',
                align: 'right',
                render: (s) => s.avg_ep_gb.toFixed(2),
              });
            }
            cols.push(
              {
                key: 'resolution',
                label: 'RESOLUTION',
                width: wide ? '9%' : '104px',
                render: (s) => {
                  const q = getShowQuality(s);
                  return <span className={qualityBadgeClass(q)}>{q}</span>;
                },
              },
              {
                key: 'video_codec',
                label: 'CODEC',
                width: wide ? '7%' : '78px',
                render: (s) => {
                  const c = getShowCodec(s);
                  return c !== '—' ? <span className={codecBadgeClass(c)}>{formatCodec(c)}</span> : '—';
                },
              }
            );
            if (showAdded) {
              cols.push({
                key: 'added_at',
                label: 'ADDED',
                width: '8%',
                render: (s) => s.added_at,
              });
            }
            return cols;
          })(),
    [isMobile, mainWidth, ignoreSpecials, tvQualityMode, notesByKey]
  );

  const hasActiveFilters =
    search.trim().length > 0 ||
    selectedSlice !== null ||
    (page === 'movies' ? movieFilters.size > 0 : tvFilters.size > 0);

  function renderInlineTracksPanel(m: MovieRow) {
    const visibleTracks = inlineTracks;
    const diagnostics = describeMovieIssues(m, loadingTracks ? undefined : inlineTracks);

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {isMobile && m && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 12px', fontSize: 12, color: 'var(--md-sys-color-on-surface-variant)' }}>
            <div><strong style={{ color: 'var(--md-sys-color-on-surface)' }}>Year:</strong> {m.year ?? '—'}</div>
            <div><strong style={{ color: 'var(--md-sys-color-on-surface)' }}>Codec:</strong> {formatCodec(m.video_codec)} ({m.resolution})</div>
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
            {m && m.countries &&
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
                href={buildPlexUrl(m.metadata_id, m.title, plexServerId)}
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

        {loadingTracks ? (
          <div style={{ fontSize: 12.5, color: 'var(--md-sys-color-on-surface-variant)' }}>Loading audio &amp; subtitle streams...</div>
        ) : (
          <div className="mini-table-card">
            <table className="mini-table">
              <thead>
                <tr>
                  <th style={{ width: 56 }}>ID</th>
                  <th>TYPE</th>
                  <th>LANGUAGE</th>
                  <th>CODEC</th>
                  <th>FORCED</th>
                </tr>
              </thead>
              <tbody>
                {visibleTracks.map((t) => (
                  <tr key={`${t.index}-${t.track_type}`}>
                    <td className="mini-table-id">{t.index}</td>
                    <td>
                      <span className={`track-type-pill ${t.track_type}`}>
                        {t.track_type}
                      </span>
                    </td>
                    <td>
                      {t.track_type === 'video' ? (
                        <span style={{ color: t.language ? 'var(--md-sys-color-on-surface)' : 'var(--md-sys-color-on-surface-variant)' }}>
                          {t.language || '—'}
                        </span>
                      ) : t.language ? (
                        <span className="track-lang-code">{t.language}</span>
                      ) : (
                        <span className="track-null-pill">null</span>
                      )}
                    </td>
                    <td>
                      <span className="track-codec-pill">{formatCodec(t.codec)}</span>
                    </td>
                    <td>
                      {t.forced ? (
                        <span className={`track-forced-pill${t.track_type === 'audio' ? ' warn' : ''}`}>
                          Forced
                        </span>
                      ) : (
                        <span style={{ color: 'var(--md-sys-color-on-surface-variant)', opacity: 0.6 }}>—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <NotesSection
          itemType="movie"
          itemId={m.metadata_id}
          itemTitle={m.title}
          notes={notesByKey.get(`movie:${m.metadata_id}`) || []}
          user={user}
          canWrite={canWriteNotes}
          allProfiles={allProfiles}
        />
      </div>
    );
  }

  const activeItemsForCharts = useMemo(
    () =>
      page === 'movies'
        ? moviesBaseFiltered
        : tvBaseFiltered.map((s) => ({
            resolution: getShowQuality(s),
            video_codec: getShowCodec(s),
            year: s.year,
          })),
    [page, moviesBaseFiltered, tvBaseFiltered, ignoreSpecials, tvQualityMode]
  );

  const latestScanIso = useMemo(() => {
    if (page === 'movies') {
      let maxTs = 0;
      for (const m of movies) {
        if (m.added_at_ts > maxTs) maxTs = m.added_at_ts;
      }
      return maxTs > 0 ? new Date(maxTs * 1000).toISOString() : null;
    } else {
      let maxTs = 0;
      for (const s of tvShows) {
        if (s.added_at_ts > maxTs) maxTs = s.added_at_ts;
      }
      return maxTs > 0 ? new Date(maxTs * 1000).toISOString() : null;
    }
  }, [page, movies, tvShows]);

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

  const movieChipDefs: { key: MovieFilterKey; label: string; count: number; icon: React.ReactNode }[] = [
    { key: 'wrong_tracks', label: 'Wrong Tracks', count: movieCounts.wrong_tracks, icon: <Layers size={13} /> },
    { key: 'missing_sub', label: 'No Italian Subtitle', count: movieCounts.missing_sub, icon: <CaptionsOff size={13} /> },
    { key: 'en_sub_only', label: 'English Subtitle Only', count: movieCounts.en_sub_only, icon: <Subtitles size={13} /> },
    { key: 'no_subs', label: 'No Subtitles', count: movieCounts.no_subs, icon: <MessageSquareOff size={13} /> },
    { key: 'no_it_audio', label: 'No Italian Audio', count: movieCounts.no_it_audio, icon: <VolumeX size={13} /> },
    { key: 'missing_orig_lang', label: 'No Original Language', count: movieCounts.missing_orig_lang, icon: <Globe size={13} /> },
    { key: 'forced_audio', label: 'Forced Audio', count: movieCounts.forced_audio, icon: <Volume2 size={13} /> },
    { key: 'wrong_title', label: 'Wrong Title', count: movieCounts.wrong_title, icon: <FileWarning size={13} /> },
    { key: 'wrong_year', label: 'Wrong Year', count: movieCounts.wrong_year, icon: <CalendarX size={13} /> },
    { key: 'wrong_collection', label: 'Wrong Collection', count: movieCounts.wrong_collection, icon: <FolderX size={13} /> },
    {
      key: 'italian',
      label: 'Italian',
      count: movieCounts.italian,
      icon: (
        <img
          src={getFlagUrl('it')}
          alt="IT"
          width={14}
          height={10}
          style={{ borderRadius: 2, objectFit: 'cover', display: 'block' }}
        />
      ),
    },
    { key: 'has_notes', label: 'Has Notes', count: movieCounts.has_notes, icon: <MessageSquare size={13} /> },
  ];

  const tvChipDefs: { key: TvFilterKey; label: string; count: number; icon: React.ReactNode }[] = [
    { key: 'wrong_tracks', label: 'Wrong Tracks', count: tvCounts.wrong_tracks, icon: <Layers size={13} /> },
    { key: 'missing_sub', label: 'No Italian Subtitle', count: tvCounts.missing_sub, icon: <CaptionsOff size={13} /> },
    { key: 'en_sub_only', label: 'English Subtitle Only', count: tvCounts.en_sub_only, icon: <Subtitles size={13} /> },
    { key: 'no_it_audio', label: 'No Italian Audio', count: tvCounts.no_it_audio, icon: <VolumeX size={13} /> },
    { key: 'missing_orig_lang', label: 'No Original Language', count: tvCounts.missing_orig_lang, icon: <Globe size={13} /> },
    { key: 'forced_audio', label: 'Forced Audio', count: tvCounts.forced_audio, icon: <Volume2 size={13} /> },
    { key: 'wrong_title', label: 'Wrong Title', count: tvCounts.wrong_title, icon: <FileWarning size={13} /> },
    { key: 'has_notes', label: 'Has Notes', count: tvCounts.has_notes, icon: <MessageSquare size={13} /> },
  ];

  return (
    <div className="m3-app-shell">
      {/* Authentic Material Design 3 Navigation Rail */}
      <aside className="m3-nav-rail">
        <nav className="m3-rail-items">
          <button
            type="button"
            className={`m3-rail-btn ${page === 'movies' ? 'active' : ''}`}
            onClick={() => switchPage('movies')}
          >
            <span className="m3-rail-indicator">
              <span
                key={navBounce?.kind === 'movies' ? `movies-${navBounce.seq}` : 'movies'}
                className={`m3-rail-icon-wrap ${navBounce?.kind === 'movies' ? 'anim-movies' : ''}`}
              >
                <NavRailIcon kind="movies" active={page === 'movies'} />
              </span>
            </span>
            <span className="m3-rail-label">Movies</span>
          </button>

          <button
            type="button"
            className={`m3-rail-btn ${page === 'tv' ? 'active' : ''}`}
            onClick={() => switchPage('tv')}
          >
            <span className="m3-rail-indicator">
              <span
                key={navBounce?.kind === 'tv' ? `tv-${navBounce.seq}` : 'tv'}
                className={`m3-rail-icon-wrap ${navBounce?.kind === 'tv' ? 'anim-tv' : ''}`}
              >
                <NavRailIcon kind="tv" active={page === 'tv'} />
              </span>
            </span>
            <span className="m3-rail-label">TV Shows</span>
          </button>

          <button
            type="button"
            className={`m3-rail-btn ${page === 'optimizer' ? 'active' : ''}`}
            onClick={() => switchPage('optimizer')}
          >
            <span className="m3-rail-indicator">
              <span
                key={navBounce?.kind === 'optimizer' ? `optimizer-${navBounce.seq}` : 'optimizer'}
                className={`m3-rail-icon-wrap ${navBounce?.kind === 'optimizer' ? 'anim-optimizer' : ''}`}
              >
                <NavRailIcon kind="optimizer" active={page === 'optimizer'} />
              </span>
            </span>
            <span className="m3-rail-label">H265</span>
          </button>

          <button
            type="button"
            className={`m3-rail-btn ${page === 'requests' ? 'active' : ''}`}
            onClick={() => switchPage('requests')}
          >
            <span className="m3-rail-indicator">
              <span
                key={navBounce?.kind === 'requests' ? `requests-${navBounce.seq}` : 'requests'}
                className={`m3-rail-icon-wrap ${navBounce?.kind === 'requests' ? 'anim-requests' : ''}`}
              >
                <NavRailIcon kind="requests" active={page === 'requests'} />
              </span>
            </span>
            <span className="m3-rail-label">Requests</span>
          </button>

          {user && canWriteNotes && (
            <button
              type="button"
              className={`m3-rail-btn ${page === 'scratchpad' ? 'active' : ''}`}
              onClick={() => switchPage('scratchpad')}
            >
              <span className="m3-rail-indicator">
                <span
                  key={navBounce?.kind === 'scratchpad' ? `scratchpad-${navBounce.seq}` : 'scratchpad'}
                  className={`m3-rail-icon-wrap ${navBounce?.kind === 'scratchpad' ? 'anim-requests' : ''}`}
                >
                  <NavRailIcon kind="scratchpad" active={page === 'scratchpad'} />
                </span>
              </span>
              <span className="m3-rail-label">Scratchpad</span>
            </button>
          )}
        </nav>

        {!isMobile && user && canWriteNotes && (() => {
          const selfEmail = (user.email || '').toLowerCase();
          const otherProfiles = allProfiles.filter((prof) => prof.email.toLowerCase() !== selfEmail);
          if (otherProfiles.length === 0) return null;
          return (
            <div className="rail-presence-stack" aria-label="Member online status">
              {otherProfiles.map((prof) => {
                const name = prof.username || prof.displayName || prof.email.split('@')[0];
                const lastSeenMs = prof.lastSeen ? prof.lastSeen.getTime() : 0;
                const isOnline = lastSeenMs > 0 && presenceNow - lastSeenMs <= 240_000;
                const hasActivity = Boolean(isOnline && prof.activityType && prof.activityId && prof.activityTitle);
                const activityKindLabel =
                  prof.activityType === 'request'
                    ? 'the request'
                    : prof.activityType === 'movie'
                      ? 'the movie'
                      : prof.activityType === 'show'
                        ? 'the TV show'
                        : '';
                const lastSeenLabel = hasActivity
                  ? `Checking ${activityKindLabel} ${prof.activityTitle}`
                  : isOnline
                    ? 'Online'
                    : prof.lastSeen
                      ? `Last online ${prof.lastSeen.toLocaleString('en-GB', {
                          day: '2-digit',
                          month: '2-digit',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}`
                      : 'Offline';
                return (
                  <div
                    key={prof.email}
                    className={`rail-presence-item${hasActivity ? ' clickable' : ''}`}
                    tabIndex={0}
                    role={hasActivity ? 'button' : undefined}
                    aria-label={hasActivity ? `${name} — ${lastSeenLabel}. Click to open.` : `${name} — ${lastSeenLabel}`}
                    onClick={hasActivity ? () => handleOpenPresenceActivity(prof) : undefined}
                    onKeyDown={
                      hasActivity
                        ? (e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleOpenPresenceActivity(prof);
                            }
                          }
                        : undefined
                    }
                  >
                    <div className="rail-presence-avatar-wrap">
                      {prof.photoURL ? (
                        <img
                          src={prof.photoURL}
                          alt={name}
                          width={26}
                          height={26}
                          referrerPolicy="no-referrer"
                          className={`rail-presence-avatar${isOnline ? '' : ' offline'}`}
                        />
                      ) : (
                        <span
                          className={`note-avatar-fallback rail-presence-avatar${isOnline ? '' : ' offline'}`}
                          style={{ fontSize: 11 }}
                        >
                          {(name[0] || 'U').toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div className="rail-presence-tooltip" role="tooltip">
                      <span className="rail-presence-name">{name}</span>
                      <span className={`rail-presence-status ${isOnline ? 'online' : ''}`}>
                        {hasActivity ? (
                          <>
                            Checking {activityKindLabel}{' '}
                            <strong className="rail-presence-activity-title">{prof.activityTitle}</strong>
                          </>
                        ) : (
                          lastSeenLabel
                        )}
                      </span>
                      {hasActivity && <span className="rail-presence-hint">Click to open</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()}

        <button
          type="button"
          className={`m3-rail-btn ${page === 'settings' ? 'active' : ''}`}
          onClick={() => switchPage('settings')}
          title={user ? `Settings (${user.displayName || user.email})` : 'Settings'}
        >
          <span className="m3-rail-indicator">
            <span
              key={navBounce?.kind === 'settings' ? `settings-${navBounce.seq}` : 'settings'}
              className={`m3-rail-icon-wrap ${navBounce?.kind === 'settings' ? (user ? 'anim-avatar' : 'anim-settings') : ''}`}
            >
              {user ? (
                user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Profile'}
                    width={22}
                    height={22}
                    referrerPolicy="no-referrer"
                    style={{
                      borderRadius: '50%',
                      objectFit: 'cover',
                      display: 'block',
                      boxShadow: page === 'settings' ? '0 0 0 1.5px var(--md-sys-color-primary)' : undefined,
                    }}
                  />
                ) : (
                  <span className="note-avatar-fallback" style={{ width: 22, height: 22, fontSize: 11 }}>
                    {(user.displayName?.[0] || user.email?.[0] || 'U').toUpperCase()}
                  </span>
                )
              ) : (
                <NavRailIcon kind="settings" active={page === 'settings'} />
              )}
            </span>
          </span>
          <span className="m3-rail-label">Settings</span>
        </button>
      </aside>

      {/* Main Workspace */}
      <main className="m3-main" ref={mainRef}>
        <div className="m3-main-stage">
        {page === 'settings' ? (
          <SettingsView
            theme={themeMode}
            resolvedTheme={resolvedTheme}
            onThemeChange={setThemeMode}
            accent={accent}
            onAccentChange={setAccent}
            ignoreSpecials={ignoreSpecials}
            onIgnoreSpecialsChange={setIgnoreSpecials}
            hideEpisodeNames={hideEpisodeNames}
            onHideEpisodeNamesChange={setHideEpisodeNames}
            animationsEnabled={animationsEnabled}
            onAnimationsEnabledChange={setAnimationsEnabled}
            tvQualityMode={tvQualityMode}
            onTvQualityModeChange={setTvQualityMode}
            plexServerId={plexServerId}
            onSavePlexServer={handleSavePlexServer}
            user={user}
            canWriteNotes={canWriteNotes}
            authError={authError}
            username={myUsername}
            allProfiles={allProfiles}
            onSaveUsername={handleSaveUsername}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
          />
        ) : page === 'requests' ? (
          <RequestsView
            requests={allRequests}
            movies={movies}
            tvShows={tvShows}
            notesByKey={notesByKey}
            user={user}
            canWrite={canWriteNotes}
            allProfiles={allProfiles}
            plexServerId={plexServerId}
            notifications={notifications}
            onSelectNotification={handleSelectNotification}
            onOpenShow={(sh, reqId) => {
              requestsMainScrollTopRef.current = mainRef.current?.scrollTop ?? 0;
              restoredRequestIdRef.current = null;
              runViewTransition(() => {
                setReturnToRequestId(reqId || null);
                setReturnToPage('requests');
                setPage('tv');
                setActiveShow(sh);
              }, 'forward');
            }}
            focusedRequestId={focusedRequestId}
            onClearFocusedRequest={() => setFocusedRequestId(null)}
            initialExpandedRequestId={restoredRequestIdRef.current}
            restoreScrollTop={restoreRequestsScrollRef.current ? requestsMainScrollTopRef.current : null}
            onExpandedRequestChange={setExpandedRequestActivity}
          />
        ) : page === 'scratchpad' && user && canWriteNotes ? (
          <ScratchpadView
            user={user}
            movies={movies}
            tvShows={tvShows}
            onOpenMovie={(m) => {
              runViewTransition(() => {
                setReturnToRequestId(null);
                setReturnToPage(null);
                setPage('movies');
                setActiveShow(null);
                setSelectedSlice(null);
                setMovieFilters(new Set());
                const q = m.tmdb_id || m.title;
                setSearch(q);
                setAppliedSearch(q);
                setExpandedRowKey(`${m.metadata_id}-${m.file}`);
                setInlineTracks([]);
                setLoadingTracks(true);
              }, 'forward');
              fetchMediaTracks(m.metadata_id)
                .then((tracks) => setInlineTracks(tracks))
                .finally(() => setLoadingTracks(false));
            }}
            onOpenShow={(sh) => {
              runViewTransition(() => {
                setReturnToRequestId(null);
                setReturnToPage('scratchpad');
                setPage('tv');
                setActiveShow(sh);
              }, 'forward');
            }}
            notificationBell={
              <NotificationBell
                notifications={notifications}
                allProfiles={allProfiles}
                onSelectNotification={handleSelectNotification}
              />
            }
          />
        ) : page === 'optimizer' ? (
          <SpaceSaverView
            tvCandidates={h264TvCandidates}
            movies={movies}
            tvShows={tvShows}
            plexServerId={plexServerId}
            onOpenShow={(sh) => {
              runViewTransition(() => {
                setReturnToRequestId(null);
                setReturnToPage('optimizer');
                setPage('tv');
                setActiveShow(sh);
              }, 'forward');
            }}
            notificationBell={
              user && canWriteNotes ? (
                <NotificationBell
                  notifications={notifications}
                  allProfiles={allProfiles}
                  onSelectNotification={handleSelectNotification}
                />
              ) : null
            }
          />
        ) : page === 'tv' && activeShow ? (
          <ShowAnalyticsView
            show={activeShow}
            plexServerId={plexServerId}
            hideEpisodeNames={hideEpisodeNames}
            onHideEpisodeNamesChange={setHideEpisodeNames}
            backMode={returnToRequestId || returnToPage ? 'back' : 'close'}
            onBack={() => {
              if (returnToRequestId) {
                restoredRequestIdRef.current = returnToRequestId;
                restoreRequestsScrollRef.current = true;
                runViewTransition(() => {
                  setReturnToRequestId(null);
                  setReturnToPage(null);
                  setActiveShow(null);
                  setPage('requests');
                }, 'backward');
              } else if (returnToPage) {
                const dest = returnToPage;
                runViewTransition(() => {
                  setReturnToPage(null);
                  setActiveShow(null);
                  setPage(dest);
                }, 'backward');
              } else {
                const closingId = activeShow.metadata_id;
                runShowMorphTransition(
                  'collapse',
                  () => setMorphShowId(closingId),
                  () => {
                    restoreTvScrollRef.current = true;
                    setActiveShow(null);
                  },
                  () => setMorphShowId(null)
                );
              }
            }}
            notes={notesByKey.get(`show:${activeShow.metadata_id}`) || []}
            user={user}
            canWriteNotes={canWriteNotes}
            allProfiles={allProfiles}
            notificationBell={
              user && canWriteNotes ? (
                <NotificationBell
                  notifications={notifications}
                  allProfiles={allProfiles}
                  onSelectNotification={handleSelectNotification}
                />
              ) : null
            }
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
                      ? 'Search title, original title, collection, filename, TMDB...'
                      : 'Search show, original title, folder, TMDB...'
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

              <div style={{ display: 'flex', alignItems: 'center', gap: 10, justifySelf: 'end' }}>
                <div
                  className={`m3-meta-badge${!isMobile && mainWidth < 1100 ? ' icon-only' : ''}`}
                  title={`Last Plex scan: ${formatIsoDateTime(latestScanIso)} · DB synced: ${formatIsoDateTime(meta?.dbModifiedAt)}`}
                >
                  <Clock size={!isMobile && mainWidth < 1100 ? 16 : 15} style={{ color: 'var(--md-sys-color-primary)', flexShrink: 0 }} />
                  {(isMobile || mainWidth >= 1100) && (
                    <>
                      <span>Last Plex scan at</span>
                      <strong>{formatIsoDateTime(latestScanIso)}</strong>
                    </>
                  )}
                </div>
                {user && canWriteNotes && (
                  <NotificationBell
                    notifications={notifications}
                    allProfiles={allProfiles}
                    onSelectNotification={handleSelectNotification}
                  />
                )}
              </div>
            </header>

            {/* 4 M3 Expressive KPI Cards */}
            <section className="m3-kpi-grid" key={`kpi-${page}`}>
              <div className="m3-kpi-card primary-tonal">
                <div className="m3-kpi-label">
                  <HardDrive size={14} /> Total Size
                </div>
                <div className="m3-kpi-value">
                  <RollingNumber value={`${stats.totalGb.toLocaleString()} GB`} />
                </div>
                <div className="m3-kpi-sub">{(stats.totalGb / 1024).toFixed(2)} TB</div>
              </div>

              <div className="m3-kpi-card">
                <div className="m3-kpi-label">
                  {page === 'movies' ? <Film size={14} /> : <Tv size={14} />}
                  {page === 'movies' ? 'Movies' : 'TV Shows'}
                </div>
                <div className="m3-kpi-value">
                  <RollingNumber value={stats.count.toLocaleString()} />
                </div>
              </div>

              <div className="m3-kpi-card">
                <div className="m3-kpi-label">
                  {page === 'movies' ? <Library size={14} /> : <ListVideo size={14} />}
                  {page === 'movies' ? 'Collections' : 'Episodes'}
                </div>
                <div className="m3-kpi-value">
                  <RollingNumber value={stats.secondaryCount.toLocaleString()} />
                </div>
              </div>

              <div className="m3-kpi-card tertiary-tonal">
                <div className="m3-kpi-label">
                  <Timer size={14} /> Total Duration
                </div>
                <div className="m3-kpi-value">
                  <RollingNumber value={formatDurationCompact(stats.totalMs)} />
                </div>
                <div className="m3-kpi-sub">{formatDurationHours(stats.totalMs)}</div>
              </div>
            </section>

            {/* Charts Row */}
            <section className="m3-charts-row" key={`charts-${page}`}>
              <BreakdownPieChart
                items={activeItemsForCharts}
                mode={breakdownMode}
                onModeChange={setBreakdownMode}
                selectedSlice={selectedSlice}
                onSelectSlice={(slice) => runFilterTransition(() => setSelectedSlice(slice))}
              />
              <CumulativeSizeChart items={page === 'movies' ? moviesSliceFiltered : tvSliceFiltered} />
            </section>

            {/* M3 Filter Chips Row */}
            <section className="m3-chips-bar">
              {page === 'movies'
                ? movieChipDefs.map((chip) => {
                    const active = movieFilters.has(chip.key);
                    return (
                      <button
                        key={chip.key}
                        data-flip-key={`m-${chip.key}`}
                        type="button"
                        className={`m3-chip ${active ? 'selected' : ''}`}
                        onClick={() => toggleMovieFilter(chip.key)}
                      >
                        <span className="m3-chip-icon" aria-hidden="true">
                          {active ? <Check size={13} /> : chip.icon}
                        </span>
                        <span>{chip.label}</span>
                        <span className="m3-chip-count">{chip.count.toLocaleString()}</span>
                      </button>
                    );
                  })
                : tvChipDefs.map((chip) => {
                    const active = tvFilters.has(chip.key);
                    return (
                      <button
                        key={chip.key}
                        data-flip-key={`t-${chip.key}`}
                        type="button"
                        className={`m3-chip ${active ? 'selected' : ''}`}
                        onClick={() => toggleTvFilter(chip.key)}
                      >
                        <span className="m3-chip-icon" aria-hidden="true">
                          {active ? <Check size={13} /> : chip.icon}
                        </span>
                        <span>{chip.label}</span>
                        <span className="m3-chip-count">{chip.count.toLocaleString()}</span>
                      </button>
                    );
                  })}

              {hasActiveFilters && (
                <button data-flip-key="clear-all" type="button" className="m3-text-btn" onClick={clearAllFilters}>
                  <X size={14} />
                  Clear all
                </button>
              )}
            </section>

            {/* Main Data Table */}
            {page === 'movies' ? (
              <VirtualTable
                key="movies-table"
                rows={filteredMovies}
                columns={movieColumns}
                rowKey={(m) => `${m.metadata_id}-${m.file}`}
                sortKey={movieSortKey}
                sortDir={movieSortDir}
                onSort={handleMovieSort}
                onRowClick={handleMovieRowClick}
                onRowHover={(m) => prefetchMediaTracks(m.metadata_id)}
                expandedRowKey={expandedRowKey}
                renderExpandedRow={(m) => renderInlineTracksPanel(m)}
                footerLegend={
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                      <span className="issue-dot red" />
                      Error (video, audio, missing subtitles, or unlabeled)
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                      <span className="issue-dot amber" />
                      Warning (forced audio or English-only subs)
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                      <span className="issue-dot info" />
                      Metadata (title, year, or collection)
                    </span>
                  </span>
                }
              />
            ) : (
              <VirtualTable
                key="tv-table"
                rows={filteredTvShows}
                columns={tvShowColumns}
                rowKey={(s) => s.metadata_id}
                sortKey={tvSortKey}
                sortDir={tvSortDir}
                onSort={handleTvSort}
                initialScrollTop={tvTableScrollTopRef.current}
                morphRowKey={morphShowId}
                onScrollTopChange={(top) => {
                  tvTableScrollTopRef.current = top;
                }}
                onRowClick={(s) => {
                  tvMainScrollTopRef.current = mainRef.current?.scrollTop ?? 0;
                  runShowMorphTransition(
                    'expand',
                    () => setMorphShowId(s.metadata_id),
                    () => setActiveShow(s),
                    () => setMorphShowId(null)
                  );
                }}
                footerLegend={
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                      <span className="issue-dot red" />
                      Error (video, audio, missing subtitles, or unlabeled)
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                      <span className="issue-dot amber" />
                      Warning (forced audio or English-only subs)
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                      <span className="issue-dot info" />
                      Metadata (folder name)
                    </span>
                  </span>
                }
              />
            )}
          </>
        )}
        </div>
      </main>
    </div>
  );
}
