export type PageType = 'movies' | 'tv' | 'optimizer' | 'requests' | 'scratchpad' | 'settings';
export type TvViewLevel = 'show' | 'season' | 'episode';
export type TvQualityMode = 'mixed' | 'min' | 'max';
export type BreakdownMode = 'resolution' | 'codec' | 'decade';
export type ThemeMode = 'auto' | 'dark' | 'light';
export type AccentColor =
  | 'amber'
  | 'blue'
  | 'emerald'
  | 'violet'
  | 'rose'
  | 'coral'
  | 'teal'
  | 'indigo'
  | 'fuchsia'
  | 'mono';

export interface DbMeta {
  dbPath: string;
  dbModifiedAt: string;
  latestAddedAt: string | null;
  latestUpdatedAt: string | null;
}

export interface MovieRow {
  metadata_id: number;
  title: string;
  original_title?: string | null;
  year: number | null;
  collection: string | null;
  studio: string | null;
  rating: number | null;
  length: string | null;
  length_ms: number;
  added_at: string;
  added_at_ts: number;
  container: string | null;
  video_codec: string | null;
  width: number | null;
  height: number | null;
  size_gb: number;
  size_b: number;
  file: string;
  file_collection: string | null;
  file_title: string | null;
  file_year: string | null;
  resolution: '4K' | 'FHD' | 'HD' | 'SD';
  check_collection: 'TRUE' | 'FALSE';
  check_title: 'TRUE' | 'FALSE';
  check_year: 'TRUE' | 'FALSE';
  check_tracks: 'Wrong tracks' | 'FALSE';
  check_missinglang: 'Missing lang' | 'FALSE';
  check_missingsub: 'Missing sub' | 'FALSE';
  wrong_video: number;
  no_it_audio: number;
  en_sub_only: number;
  no_subs: number;
  has_unlabeled: number;
  forced_audio?: number;
  is_italian: number;
  countries: string | null;
  audio_langs?: string | null;
  tmdb_id: string | null;
}

export interface TvShowRow {
  metadata_id: number;
  title: string;
  original_title?: string | null;
  year: number | null;
  studio: string | null;
  seasons: number;
  episodes: number;
  size_gb: number;
  avg_ep_gb: number;
  duration_ms: number;
  resolution: '4K' | 'FHD' | 'HD' | 'SD';
  min_resolution?: '4K' | 'FHD' | 'HD' | 'SD';
  max_resolution?: '4K' | 'FHD' | 'HD' | 'SD';
  main_min_resolution?: '4K' | 'FHD' | 'HD' | 'SD';
  main_max_resolution?: '4K' | 'FHD' | 'HD' | 'SD';
  video_codec: string | null;
  main_video_codec?: string | null;
  added_at: string;
  added_at_ts: number;
  folder: string | null;
  wrong_title: number;
  wrong_video_eps: number;
  wrong_tracks_eps: number;
  missing_lang_eps: number;
  no_it_audio_eps: number;
  missing_sub_eps: number;
  en_sub_only_eps: number;
  unlabeled_eps: number;
  forced_audio_eps?: number;
  missing_orig_lang_eps?: number;
  main_wrong_video_eps?: number;
  main_wrong_tracks_eps?: number;
  main_missing_lang_eps?: number;
  main_no_it_audio_eps?: number;
  main_missing_sub_eps?: number;
  main_en_sub_only_eps?: number;
  main_unlabeled_eps?: number;
  main_forced_audio_eps?: number;
  main_missing_orig_lang_eps?: number;
  countries?: string | null;
  is_italian?: number;
  tmdb_id: string | null;
}

export interface TvSeasonRow {
  season_id: number;
  show_id: number;
  show_title: string;
  season_num: number;
  episodes: number;
  size_gb: number;
  avg_ep_gb: number;
  duration_ms: number;
  resolution: '4K' | 'FHD' | 'HD' | 'SD';
  min_resolution?: '4K' | 'FHD' | 'HD' | 'SD';
  max_resolution?: '4K' | 'FHD' | 'HD' | 'SD';
  main_min_resolution?: '4K' | 'FHD' | 'HD' | 'SD';
  main_max_resolution?: '4K' | 'FHD' | 'HD' | 'SD';
  video_codec: string | null;
  main_video_codec?: string | null;
  added_at: string;
  added_at_ts: number;
}

export interface MediaStreamRow {
  index: number;
  track_type: 'video' | 'audio' | 'subtitle';
  codec: string | null;
  language: string | null;
  forced: number;
  channels: number | null;
  bitrate: number | null;
}

export interface EpisodeRow {
  metadata_id: number;
  show_id?: number;
  show_title?: string;
  season_num: number;
  ep_num: number;
  title: string;
  file: string;
  size_gb: number;
  duration_ms: number;
  resolution: '4K' | 'FHD' | 'HD' | 'SD';
  min_resolution?: '4K' | 'FHD' | 'HD' | 'SD';
  max_resolution?: '4K' | 'FHD' | 'HD' | 'SD';
  main_min_resolution?: '4K' | 'FHD' | 'HD' | 'SD';
  main_max_resolution?: '4K' | 'FHD' | 'HD' | 'SD';
  video_codec: string | null;
  main_video_codec?: string | null;
  added_at: string;
  added_at_ts: number;
  check_tracks: 'Wrong tracks' | 'FALSE';
  check_missinglang: 'Missing lang' | 'FALSE';
  check_missingsub: 'Missing sub' | 'FALSE';
  wrong_video: number;
  no_it_audio: number;
  en_sub_only: number;
  tracks?: MediaStreamRow[];
}

export interface ShowSeasonAnalytics {
  season_num: number;
  episodes: number;
  size_gb: number;
  avg_ep_gb: number;
  duration_ms: number;
  codecs: Record<string, number>;
  streams: {
    track_type: 'video' | 'audio' | 'subtitle';
    language: string | null;
    forced: number;
    count: number;
  }[];
}

export interface H264TvCandidate {
  show_id: number;
  title: string;
  year: number | null;
  folder: string | null;
  total_eps: number;
  h264_eps: number;
  h264_pct: number;
  h264_gb: number;
  avg_ep_gb: number;
  avg_mbps: number;
  max_resolution: '4K' | 'FHD' | 'HD' | 'SD';
}

export type SortDirection = 'asc' | 'desc';

export type MovieFilterKey =
  | 'wrong_tracks'
  | 'missing_sub'
  | 'en_sub_only'
  | 'no_subs'
  | 'no_it_audio'
  | 'missing_orig_lang'
  | 'forced_audio'
  | 'wrong_title'
  | 'wrong_year'
  | 'wrong_collection'
  | 'italian'
  | 'has_notes';

export type TvFilterKey =
  | 'wrong_tracks'
  | 'missing_sub'
  | 'en_sub_only'
  | 'no_it_audio'
  | 'missing_orig_lang'
  | 'forced_audio'
  | 'wrong_title'
  | 'has_notes';

export type RequestMediaType = 'movie' | 'show';
export type StreamingPlatform = 'netflix' | 'prime' | 'apple' | 'disney' | 'nowtv' | 'raiplay' | 'none';
export type RequestPriority = 'low' | 'medium' | 'high';
export type RequestAction = 'new' | 'replace';
export type RequestStatus = 'OPEN' | 'IN_PROGRESS' | 'DONE' | 'ARCHIVED';

export interface MediaRequest {
  id: string;
  mediaType: RequestMediaType;
  title: string;
  platform: StreamingPlatform;
  platformUrl: string;
  tmdbUrl: string;
  tmdbId: string;
  priority: RequestPriority;
  languages: string[];
  action: RequestAction;
  seasons: number[];
  status: RequestStatus;
  authorUid: string;
  authorEmail: string;
  authorName: string;
  authorPhoto: string;
  assigneeEmail: string;
  assigneeName: string;
  assigneePhoto: string;
  createdAt: Date | null;
  updatedAt: Date | null;
  completedAt: Date | null;
}

export type ScratchpadColor = 'default' | 'amber' | 'blue' | 'emerald' | 'rose' | 'violet';

export interface ScratchpadItem {
  id: string;
  type: 'text' | 'image';
  x: number;
  y: number;
  width: number;
  height?: number;
  text?: string;
  color?: ScratchpadColor;
  fontSize?: number;
  imageId?: string;
  naturalWidth?: number;
  naturalHeight?: number;
  zIndex: number;
}
