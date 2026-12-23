import {
  DbMeta,
  EpisodeRow,
  H264TvCandidate,
  MediaStreamRow,
  MovieRow,
  ShowSeasonAnalytics,
  TvShowRow,
} from '../types';

const IS_STATIC = import.meta.env.VITE_STATIC_MODE === '1';
const BASE = import.meta.env.BASE_URL || './';

const movieTrackBucketCache = new Map<number, Record<number, MediaStreamRow[]>>();
const movieTrackBucketInflight = new Map<number, Promise<Record<number, MediaStreamRow[]> | undefined>>();
const showBucketCache = new Map<
  number,
  Record<number, { seasons: ShowSeasonAnalytics[]; languages: string[]; episodes: EpisodeRow[] }>
>();

function dataUrl(rel: string): string {
  const prefix = BASE.endsWith('/') ? BASE : `${BASE}/`;
  return `${prefix}data/${rel}?v=${__BUILD_ID__}`;
}

export async function fetchInitialData(): Promise<{
  meta: DbMeta;
  movies: MovieRow[];
  tvShows: TvShowRow[];
  h264TvCandidates: H264TvCandidate[];
  plexServerId: string;
}> {
  if (IS_STATIC) {
    const [meta, mRes, tRes, hRes] = await Promise.all([
      fetch(dataUrl('meta.json')).then((r) => r.json()),
      fetch(dataUrl('movies.json')).then((r) => r.json()),
      fetch(dataUrl('tv-shows.json')).then((r) => r.json()),
      fetch(dataUrl('h264-candidates.json')).then((r) => r.json()),
    ]);
    let savedId = '';
    try {
      savedId = window.localStorage.getItem('plexServerId') || '';
    } catch {
      savedId = '';
    }
    return {
      meta,
      movies: mRes.data || [],
      tvShows: tRes.data || [],
      h264TvCandidates: hRes.data || [],
      plexServerId: savedId,
    };
  }

  const [meta, mRes, tRes, hRes, pRes] = await Promise.all([
    fetch('/api/meta').then((r) => r.json()),
    fetch('/api/movies').then((r) => r.json()),
    fetch('/api/tv-shows').then((r) => r.json()),
    fetch('/api/h264-candidates').then((r) => r.json()),
    fetch('/api/plex-link').then((r) => r.json()),
  ]);

  return {
    meta,
    movies: mRes.data || [],
    tvShows: tRes.data || [],
    h264TvCandidates: hRes.data || [],
    plexServerId: pRes?.serverId || '',
  };
}

export async function savePlexServerId(serverId: string): Promise<void> {
  if (IS_STATIC) {
    try {
      if (serverId) window.localStorage.setItem('plexServerId', serverId);
      else window.localStorage.removeItem('plexServerId');
    } catch {
      // Ignore if browser blocks localStorage
    }
    return;
  }
  await fetch('/api/plex-link', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ serverId }),
  }).catch(() => {});
}

export function getCachedMediaTracks(metadataId: number): MediaStreamRow[] | null {
  if (!IS_STATIC) return null;
  const b = metadataId % 8;
  const bucket = movieTrackBucketCache.get(b);
  if (!bucket) return null;
  return bucket[metadataId] || [];
}

function loadMovieTrackBucket(b: number): Promise<Record<number, MediaStreamRow[]> | undefined> {
  const cached = movieTrackBucketCache.get(b);
  if (cached) return Promise.resolve(cached);
  let inflight = movieTrackBucketInflight.get(b);
  if (!inflight) {
    inflight = fetch(dataUrl(`movie-tracks/bucket-${b}.json`))
      .then((r) => r.json() as Promise<Record<number, MediaStreamRow[]>>)
      .then((bucket) => {
        if (bucket) movieTrackBucketCache.set(b, bucket);
        movieTrackBucketInflight.delete(b);
        return bucket;
      })
      .catch(() => {
        movieTrackBucketInflight.delete(b);
        return undefined;
      });
    movieTrackBucketInflight.set(b, inflight);
  }
  return inflight;
}

export function prefetchMediaTracks(metadataId: number): void {
  if (!IS_STATIC) return;
  const b = metadataId % 8;
  if (movieTrackBucketCache.has(b) || movieTrackBucketInflight.has(b)) return;
  void loadMovieTrackBucket(b);
}

export async function fetchMediaTracks(metadataId: number): Promise<MediaStreamRow[]> {
  if (IS_STATIC) {
    const b = metadataId % 8;
    const bucket = await loadMovieTrackBucket(b);
    return bucket?.[metadataId] || [];
  }
  const res = await fetch(`/api/media/${metadataId}/tracks`).then((r) => r.json());
  return res.data || [];
}

export async function fetchShowAnalytics(showId: number): Promise<{
  seasons: ShowSeasonAnalytics[];
  languages: string[];
  episodes: EpisodeRow[];
}> {
  if (IS_STATIC) {
    const b = showId % 32;
    let bucket = showBucketCache.get(b);
    if (!bucket) {
      bucket = await fetch(dataUrl(`shows/bucket-${b}.json`)).then((r) => r.json());
      if (bucket) showBucketCache.set(b, bucket);
    }
    return bucket?.[showId] || { seasons: [], languages: [], episodes: [] };
  }
  return fetch(`/api/tv-shows/${showId}/analytics`).then((r) => r.json());
}

export async function fetchTvEpisodesSearch(
  q: string,
  signal?: AbortSignal
): Promise<{ total: number; data: EpisodeRow[] }> {
  if (IS_STATIC) {
    // In static mode, episodes are inspected by clicking any TV Show or Season
    return { total: 0, data: [] };
  }
  return fetch(`/api/tv-episodes?q=${encodeURIComponent(q)}&limit=300`, { signal }).then((r) => r.json());
}

export const isStaticMode = IS_STATIC;
