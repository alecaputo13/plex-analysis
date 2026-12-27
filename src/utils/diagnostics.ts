import { EpisodeRow, MediaStreamRow, MovieRow, ShowSeasonAnalytics, TvShowRow } from '../types';
import { getExpectedLanguageNames, isMissingOriginalAudio } from './flags';

export type IssueSeverity = 'error' | 'warn' | 'info' | 'ok';

export interface DiagnosticItem {
  severity: IssueSeverity;
  text: string;
}

export interface ShowIssueCounts {
  wrong_video: number;
  wrong_tracks: number;
  missing_sub: number;
  en_sub_only: number;
  no_it_audio: number;
  missing_orig_lang: number;
  missing_lang: number;
  unlabeled: number;
  forced_audio: number;
}

interface MediaItemDiagnosticInput {
  kind: 'movie' | 'episode';
  isItalian: boolean;
  hasForeignAudio: boolean;
  tracks?: MediaStreamRow[];
  wrongVideo: boolean;
  duplicateTracks: boolean;
  hasUnlabeled: boolean;
  forcedAudio: boolean;
  noItAudio: boolean;
  missingOrigAudio: boolean;
  missingLangFallback: boolean;
  expectedLanguages: string;
  noSubs: boolean;
  enSubOnly: boolean;
  missingItaSub: boolean;
  extraWarnings?: string[];
}

function inspectStreamIssues(tracks: MediaStreamRow[]): {
  videoErrors: DiagnosticItem[];
  duplicateErrors: DiagnosticItem[];
  unlabeledErrors: DiagnosticItem[];
  audioWarnings: DiagnosticItem[];
} {
  const videoErrors: DiagnosticItem[] = [];
  const duplicateErrors: DiagnosticItem[] = [];
  const unlabeledErrors: DiagnosticItem[] = [];
  const audioWarnings: DiagnosticItem[] = [];

  const videoCount = tracks.filter((t) => t.track_type === 'video').length;
  if (tracks.length > 0 && videoCount !== 1) {
    videoErrors.push({
      severity: 'error',
      text: `Video streams: expected 1, found ${videoCount} (check for duplicate video or embedded cover art).`,
    });
  }

  const counts = new Map<string, number>();
  let unlabeledAudioCount = 0;
  let unlabeledSubCount = 0;
  for (const t of tracks) {
    if (t.track_type === 'video') continue;
    if (!t.language) {
      if (t.track_type === 'audio') unlabeledAudioCount++;
      else unlabeledSubCount++;
    }
    if (t.track_type === 'audio' && t.forced === 1) {
      audioWarnings.push({
        severity: 'warn',
        text: `Forced audio: audio #${t.index} ("${t.language || 'unknown'}") has the forced flag set.`,
      });
    }
    if (t.forced === 0) {
      const k = `${t.track_type}|${t.language || 'unknown'}`;
      counts.set(k, (counts.get(k) || 0) + 1);
    }
  }
  for (const [key, cnt] of counts.entries()) {
    if (cnt > 1) {
      const [type, lang] = key.split('|');
      duplicateErrors.push({
        severity: 'error',
        text: `Duplicate ${type} track: ${cnt} "${lang}" streams found (one may need to be marked forced or removed).`,
      });
    }
  }
  if (unlabeledAudioCount > 0) {
    unlabeledErrors.push({
      severity: 'error',
      text: `${unlabeledAudioCount} unlabeled audio track${unlabeledAudioCount > 1 ? 's' : ''} (null language).`,
    });
  }
  if (unlabeledSubCount > 0) {
    unlabeledErrors.push({
      severity: 'error',
      text: `${unlabeledSubCount} unlabeled subtitle track${unlabeledSubCount > 1 ? 's' : ''} (null language).`,
    });
  }

  return { videoErrors, duplicateErrors, unlabeledErrors, audioWarnings };
}

/**
 * Single shared diagnostic engine for both Movies and Episodes.
 * Ordering: Red errors first (Video -> Audio -> Subtitles), then Orange warnings (Audio -> Subtitles -> Naming).
 */
function describeMediaItemIssues(input: MediaItemDiagnosticInput): DiagnosticItem[] {
  const items: DiagnosticItem[] = [];
  const hasTracks = Boolean(input.tracks && input.tracks.length > 0);
  const stream = hasTracks ? inspectStreamIssues(input.tracks!) : null;

  // === RED ERRORS: Video -> Audio -> Subtitles ===
  if (stream) {
    items.push(...stream.videoErrors);
  } else if (input.wrongVideo) {
    items.push({ severity: 'error', text: 'Video stream count is not 1.' });
  }

  if (input.noItAudio) {
    items.push({ severity: 'error', text: 'Missing Italian audio.' });
  } else if (input.missingOrigAudio) {
    items.push({
      severity: 'error',
      text: `Missing original language${input.expectedLanguages ? ` (${input.expectedLanguages})` : ''}.`,
    });
  } else if (!input.isItalian && input.missingLangFallback) {
    items.push({
      severity: 'error',
      text: `Missing original language${input.expectedLanguages ? ` (${input.expectedLanguages})` : ''}.`,
    });
  }

  if (stream) {
    items.push(...stream.duplicateErrors);
  } else if (input.duplicateTracks) {
    items.push({ severity: 'error', text: 'Duplicate audio or subtitle tracks.' });
  }

  if (!input.isItalian && input.hasForeignAudio) {
    if (input.noSubs) {
      items.push({ severity: 'error', text: 'Missing subtitles.' });
    } else if (!input.enSubOnly && input.missingItaSub) {
      items.push({ severity: 'error', text: 'Missing subtitles.' });
    }
  }

  if (stream) {
    items.push(...stream.unlabeledErrors);
  } else if (input.hasUnlabeled) {
    items.push({ severity: 'error', text: 'One or more audio/subtitle tracks are missing a language tag.' });
  }

  // === ORANGE WARNINGS: Audio -> Subtitles -> Naming ===
  if (stream) {
    items.push(...stream.audioWarnings);
  } else if (input.forcedAudio) {
    items.push({ severity: 'warn', text: 'Audio is marked as forced.' });
  }

  if (!input.isItalian && input.hasForeignAudio && input.enSubOnly) {
    items.push({ severity: 'warn', text: 'Has only English subtitles.' });
  }

  for (const w of input.extraWarnings || []) {
    items.push({ severity: 'info', text: w });
  }

  if (items.length === 0) {
    const label = input.kind === 'movie' ? 'Italian movie' : 'Italian episode';
    items.push({
      severity: 'ok',
      text: input.isItalian
        ? `All checks passed — ${label} with 1 video stream and Italian audio (subtitles optional).`
        : 'All checks passed — 1 video stream, valid audio & Italian subtitles.',
    });
  }

  return items;
}

export function parseMovieFileParts(
  movie: Pick<MovieRow, 'file_title' | 'file_collection'>
): { fileTitle: string; fileCollection: string | null } {
  const rawTitle = (movie.file_title || '').trim();
  const slashIdx = rawTitle.lastIndexOf('/');
  if (slashIdx !== -1) {
    const folderPart = rawTitle.slice(0, slashIdx).trim();
    const titlePart = rawTitle.slice(slashIdx + 1).trim();
    return {
      fileTitle: titlePart,
      fileCollection: movie.file_collection || folderPart || null,
    };
  }
  return {
    fileTitle: rawTitle,
    fileCollection: movie.file_collection || null,
  };
}

export function isMovieWrongTitle(
  movie: Pick<MovieRow, 'title' | 'file_title' | 'file_collection' | 'check_title'>
): boolean {
  if (!movie.file_title) return movie.check_title === 'FALSE';
  const { fileTitle } = parseMovieFileParts(movie);
  const cleanPlex = movie.title
    .replace(/[:?*<>]/g, '')
    .replace(/\//g, ' ')
    .trim();
  const cleanFile = fileTitle.trim();
  return cleanFile !== cleanPlex;
}

export function isMovieWrongCollection(
  movie: Pick<MovieRow, 'collection' | 'file_title' | 'file_collection' | 'check_collection'>
): boolean {
  if (movie.check_collection === 'FALSE') return true;
  const rawTitle = (movie.file_title || '').trim();
  if (!rawTitle.includes('/')) return false;
  const { fileCollection } = parseMovieFileParts(movie);
  const cleanPlexCol = (movie.collection || '')
    .replace(/[:?*]/g, '')
    .replace(/\//g, ' ')
    .trim();
  return (fileCollection || '').trim() !== cleanPlexCol;
}

export function describeMovieIssues(movie: MovieRow, tracks?: MediaStreamRow[]): DiagnosticItem[] {
  const { fileTitle, fileCollection } = parseMovieFileParts(movie);
  const extraWarnings: string[] = [];
  if (isMovieWrongTitle(movie)) {
    extraWarnings.push(`Filename title "${fileTitle || '—'}" does not match Plex title "${movie.title}".`);
  }
  if (movie.check_year === 'FALSE') {
    extraWarnings.push(`Filename year "${movie.file_year || '—'}" does not match Plex year "${movie.year ?? '—'}".`);
  }
  if (isMovieWrongCollection(movie)) {
    extraWarnings.push(`Collection folder "${fileCollection || '—'}" does not match Plex collection "${movie.collection || '—'}".`);
  }

  const missingOrig = isMissingOriginalAudio(
    movie.countries,
    movie.audio_langs,
    movie.title,
    movie.original_title
  );

  const hasForeignAudio =
    tracks && tracks.length > 0
      ? tracks.some((t) => t.track_type === 'audio' && t.language && t.language !== 'it' && t.language !== 'ita')
      : (movie.audio_langs || '')
          .split(',')
          .map((l) => l.trim().toLowerCase())
          .some((l) => l !== '' && l !== 'it' && l !== 'ita');

  const hasTracks = Boolean(tracks && tracks.length > 0);
  const hasItaSub = hasTracks
    ? tracks!.some((t) => t.track_type === 'subtitle' && (t.language === 'it' || t.language === 'ita') && !t.forced)
    : movie.check_missingsub === 'FALSE' && !movie.no_subs;
  const hasEnSub = hasTracks
    ? tracks!.some((t) => t.track_type === 'subtitle' && (t.language === 'en' || t.language === 'eng') && !t.forced)
    : Boolean(movie.en_sub_only);
  const enSubOnly = hasTracks ? !hasItaSub && hasEnSub : Boolean(movie.en_sub_only);
  const noSubs = hasTracks ? !hasItaSub && !hasEnSub : Boolean(movie.no_subs);
  const missingItaSub = hasTracks ? !hasItaSub : movie.check_missingsub === 'Missing sub';

  return describeMediaItemIssues({
    kind: 'movie',
    isItalian: Boolean(movie.is_italian),
    hasForeignAudio,
    tracks,
    wrongVideo: Boolean(movie.wrong_video),
    duplicateTracks: movie.check_tracks === 'Wrong tracks',
    hasUnlabeled: Boolean(movie.has_unlabeled),
    forcedAudio: Boolean(movie.forced_audio),
    noItAudio: Boolean(movie.no_it_audio),
    missingOrigAudio: missingOrig,
    missingLangFallback: movie.check_missinglang === 'Missing lang',
    expectedLanguages: getExpectedLanguageNames(movie.countries, movie.title, movie.original_title),
    noSubs,
    enSubOnly,
    missingItaSub,
    extraWarnings,
  });
}

export function getMovieIssueSeverity(movie: MovieRow, tracks?: MediaStreamRow[]): IssueSeverity {
  const items = describeMovieIssues(movie, tracks);
  if (items.some((d) => d.severity === 'error')) return 'error';
  if (items.some((d) => d.severity === 'warn')) return 'warn';
  if (items.some((d) => d.severity === 'info')) return 'info';
  return 'ok';
}

export function getShowIssueSeverity(show: TvShowRow, iss: ShowIssueCounts): IssueSeverity {
  const hasMissingOrig =
    show.missing_orig_lang_eps !== undefined
      ? iss.missing_orig_lang > 0
      : Math.max(0, iss.missing_lang - iss.no_it_audio) > 0;
  const hasNoSub = Math.max(0, iss.missing_sub - iss.en_sub_only) > 0;

  if (
    iss.wrong_video > 0 ||
    iss.no_it_audio > 0 ||
    hasMissingOrig ||
    iss.wrong_tracks > 0 ||
    hasNoSub ||
    iss.unlabeled > 0
  ) {
    return 'error';
  }
  if (iss.forced_audio > 0 || iss.en_sub_only > 0) {
    return 'warn';
  }
  if (isTvShowWrongTitle(show)) {
    return 'info';
  }
  return 'ok';
}

export function isTvShowWrongTitle(show: Pick<TvShowRow, 'title' | 'folder' | 'wrong_title'>): boolean {
  if (!show.wrong_title || !show.folder) return false;
  const sanitized = show.title
    .replace(/[:?*<>]/g, '')
    .replace(/\//g, ' ')
    .replace(/\s*\(\d{4}\)/g, '')
    .trim();
  if (!sanitized) return false;
  const folderNoYear = show.folder.replace(/\s*\(\d{4}\)/g, '');
  return !folderNoYear.includes(sanitized);
}

export function describeShowIssues(show: TvShowRow, episodes?: EpisodeRow[]): DiagnosticItem[] {
  const items: DiagnosticItem[] = [];
  const epCount = (cnt: number, pluralVerb: string, singularVerb: string) =>
    show.episodes > 1 && cnt >= show.episodes
      ? `All episodes ${pluralVerb}`
      : `${cnt} episode${cnt > 1 ? `s ${pluralVerb}` : ` ${singularVerb}`}`;

  let unlabeledAudioEps = 0;
  let unlabeledSubEps = 0;
  let computedNoSubEps = 0;
  let computedEnSubOnlyEps = 0;
  const isItalianShow = show.is_italian === 1;
  const hasEpisodeTracks = Boolean(episodes && episodes.some((e) => e.tracks && e.tracks.length > 0));
  if (hasEpisodeTracks && episodes) {
    for (const ep of episodes) {
      const tracks = ep.tracks || [];
      if (tracks.some((t) => t.track_type === 'audio' && !t.language)) unlabeledAudioEps++;
      if (tracks.some((t) => t.track_type === 'subtitle' && !t.language)) unlabeledSubEps++;
      if (!isItalianShow) {
        const hasForeignAudio = tracks.some(
          (t) => t.track_type === 'audio' && t.language && t.language !== 'it' && t.language !== 'ita'
        );
        if (hasForeignAudio) {
          const hasItaSub = tracks.some(
            (t) => t.track_type === 'subtitle' && (t.language === 'it' || t.language === 'ita') && !t.forced
          );
          if (!hasItaSub) {
            const hasEnSub = tracks.some(
              (t) => t.track_type === 'subtitle' && (t.language === 'en' || t.language === 'eng')
            );
            if (hasEnSub) computedEnSubOnlyEps++;
            else computedNoSubEps++;
          }
        }
      }
    }
  }

  // Red errors first: Video -> Audio -> Subtitles
  if (show.wrong_video_eps > 0) {
    items.push({
      severity: 'error',
      text: `${epCount(show.wrong_video_eps, 'do', 'does')} not have exactly 1 video stream.`,
    });
  }
  if (show.no_it_audio_eps > 0) {
    items.push({
      severity: 'error',
      text: `${epCount(show.no_it_audio_eps, 'are', 'is')} missing Italian audio.`,
    });
  }
  const missingOrig = show.missing_orig_lang_eps;
  if (missingOrig !== undefined) {
    if (missingOrig > 0) {
      const langNames = getExpectedLanguageNames(show.countries, show.title, show.original_title);
      items.push({
        severity: 'error',
        text: `${epCount(missingOrig, 'are', 'is')} missing original language${langNames ? ` (${langNames})` : ''}.`,
      });
    }
  } else {
    // Fallback before next DB export: < 2 audio tracks means missing original language only on episodes that HAVE Italian audio
    const onlyItaEps = Math.max(0, show.missing_lang_eps - show.no_it_audio_eps);
    if (onlyItaEps > 0) {
      const langNames = getExpectedLanguageNames(show.countries, show.title, show.original_title);
      items.push({
        severity: 'error',
        text: `${epCount(onlyItaEps, 'are', 'is')} missing original language${langNames ? ` (${langNames})` : ''}.`,
      });
    }
  }
  if (unlabeledAudioEps > 0) {
    items.push({
      severity: 'error',
      text: `${epCount(unlabeledAudioEps, 'have', 'has')} unlabeled audio (null language).`,
    });
  }
  if (show.wrong_tracks_eps > 0) {
    items.push({
      severity: 'error',
      text: `${epCount(show.wrong_tracks_eps, 'have', 'has')} duplicate audio or subtitle tracks.`,
    });
  }
  const noSubEps = hasEpisodeTracks ? computedNoSubEps : Math.max(0, show.missing_sub_eps - show.en_sub_only_eps);
  const enSubOnlyEps = hasEpisodeTracks ? computedEnSubOnlyEps : show.en_sub_only_eps;
  if (noSubEps > 0) {
    items.push({
      severity: 'error',
      text: `${epCount(noSubEps, 'are', 'is')} missing subtitles.`,
    });
  }
  if (unlabeledSubEps > 0) {
    items.push({
      severity: 'error',
      text: `${epCount(unlabeledSubEps, 'have', 'has')} unlabeled subtitles (null language).`,
    });
  } else if (!hasEpisodeTracks && show.unlabeled_eps > 0) {
    items.push({
      severity: 'error',
      text: `${epCount(show.unlabeled_eps, 'have', 'has')} an unlabeled track (null language).`,
    });
  }

  // Orange warnings next: Audio -> Subtitles -> Naming
  if ((show.forced_audio_eps || 0) > 0) {
    const cnt = show.forced_audio_eps || 0;
    items.push({
      severity: 'warn',
      text: `${epCount(cnt, 'have', 'has')} an audio track marked as forced.`,
    });
  }
  if (enSubOnlyEps > 0) {
    items.push({
      severity: 'warn',
      text: `${epCount(enSubOnlyEps, 'have', 'has')} only English subtitles.`,
    });
  }
  if (isTvShowWrongTitle(show)) {
    items.push({
      severity: 'info',
      text: `Folder name "${show.folder || '—'}" does not contain the show title "${show.title}".`,
    });
  }

  if (items.length === 0) {
    items.push({
      severity: 'ok',
      text: `All ${show.episodes.toLocaleString()} episodes across ${show.seasons} seasons passed video, audio, subtitle, and folder checks.`,
    });
  }
  return items;
}

/**
 * Season-scoped diagnostics matching the exact style, severity colors, and wording
 * of `describeShowIssues`, computed over just the episodes in this season.
 */
export function describeSeasonDiagnostics(
  season: ShowSeasonAnalytics,
  seasonEps: EpisodeRow[],
  show: Pick<TvShowRow, 'is_italian' | 'countries' | 'title' | 'original_title'>
): DiagnosticItem[] {
  const total = seasonEps.length || season.episodes;
  const isItalianShow = show.is_italian === 1;
  const epCount = (cnt: number, pluralVerb: string, singularVerb: string) =>
    total > 1 && cnt >= total
      ? `All episodes ${pluralVerb}`
      : `${cnt} episode${cnt > 1 ? `s ${pluralVerb}` : ` ${singularVerb}`}`;

  let wrongVideo = 0;
  let wrongTracks = 0;
  let noSub = 0;
  let enSubOnly = 0;
  let noItAudio = 0;
  let missingOrigLang = 0;
  let unlabeledAudio = 0;
  let unlabeledSub = 0;
  let forcedAudio = 0;

  for (const ep of seasonEps) {
    const tracks = ep.tracks || [];
    if (ep.wrong_video) wrongVideo++;
    if (ep.check_tracks !== 'FALSE') wrongTracks++;
    if (ep.no_it_audio) noItAudio++;

    if (!isItalianShow) {
      const hasForeignAudio =
        tracks.length > 0
          ? tracks.some((t) => t.track_type === 'audio' && t.language && t.language !== 'it' && t.language !== 'ita')
          : ep.no_it_audio
            ? true
            : ep.check_missinglang !== 'Missing lang';
      if (hasForeignAudio) {
        const hasItaSub =
          tracks.length > 0
            ? tracks.some((t) => t.track_type === 'subtitle' && (t.language === 'it' || t.language === 'ita') && !t.forced)
            : ep.check_missingsub === 'FALSE';
        if (!hasItaSub) {
          const hasEnSub =
            tracks.length > 0
              ? tracks.some((t) => t.track_type === 'subtitle' && (t.language === 'en' || t.language === 'eng'))
              : Boolean(ep.en_sub_only);
          if (hasEnSub) enSubOnly++;
          else noSub++;
        }
      }

      const audioLangs = tracks
        .filter((t) => t.track_type === 'audio' && t.language)
        .map((t) => t.language as string)
        .join(',');
      if (show.countries && audioLangs) {
        if (isMissingOriginalAudio(show.countries, audioLangs, show.title, show.original_title)) {
          missingOrigLang++;
        }
      } else if (ep.check_missinglang === 'Missing lang' && !ep.no_it_audio) {
        missingOrigLang++;
      }
    }

    if (tracks.some((t) => t.track_type === 'audio' && !t.language)) unlabeledAudio++;
    if (tracks.some((t) => t.track_type === 'subtitle' && !t.language)) unlabeledSub++;
    if (tracks.some((t) => t.track_type === 'audio' && t.forced === 1)) forcedAudio++;
  }

  const items: DiagnosticItem[] = [];
  // Red errors first: Video -> Audio -> Subtitles
  if (wrongVideo > 0) {
    items.push({
      severity: 'error',
      text: `${epCount(wrongVideo, 'do', 'does')} not have exactly 1 video stream.`,
    });
  }
  if (noItAudio > 0) {
    items.push({
      severity: 'error',
      text: `${epCount(noItAudio, 'are', 'is')} missing Italian audio.`,
    });
  }
  if (missingOrigLang > 0) {
    const langNames = getExpectedLanguageNames(show.countries, show.title, show.original_title);
    items.push({
      severity: 'error',
      text: `${epCount(missingOrigLang, 'are', 'is')} missing original language${langNames ? ` (${langNames})` : ''}.`,
    });
  }
  if (unlabeledAudio > 0) {
    items.push({
      severity: 'error',
      text: `${epCount(unlabeledAudio, 'have', 'has')} unlabeled audio (null language).`,
    });
  }
  if (wrongTracks > 0) {
    items.push({
      severity: 'error',
      text: `${epCount(wrongTracks, 'have', 'has')} duplicate audio or subtitle tracks.`,
    });
  }
  if (noSub > 0) {
    items.push({
      severity: 'error',
      text: `${epCount(noSub, 'are', 'is')} missing subtitles.`,
    });
  }
  if (unlabeledSub > 0) {
    items.push({
      severity: 'error',
      text: `${epCount(unlabeledSub, 'have', 'has')} unlabeled subtitles (null language).`,
    });
  }

  // Orange warnings next: Audio -> Subtitles
  if (forcedAudio > 0) {
    items.push({
      severity: 'warn',
      text: `${epCount(forcedAudio, 'have', 'has')} an audio track marked as forced.`,
    });
  }
  if (enSubOnly > 0) {
    items.push({
      severity: 'warn',
      text: `${epCount(enSubOnly, 'have', 'has')} only English subtitles.`,
    });
  }

  if (items.length === 0) {
    items.push({
      severity: 'ok',
      text: `All ${total} episode${total === 1 ? '' : 's'} passed video, audio, and subtitle checks.`,
    });
  }
  return items;
}

export function describeSeasonIssues(
  season: ShowSeasonAnalytics,
  isItalianShow = false
): { ok: boolean; text: string } {
  const items: string[] = [];
  let totalVideos = 0;
  for (const st of season.streams) {
    if (st.track_type === 'video') {
      totalVideos += st.count;
      continue;
    }
    if (st.track_type === 'audio' && st.forced === 1) {
      const lang = st.language || 'unlabeled';
      items.push(`audio "${lang}" is marked forced on ${st.count}/${season.episodes} eps`);
      continue;
    }
    if (st.forced === 0 && st.count !== season.episodes) {
      const lang = st.language || 'unlabeled';
      const isItaSub = st.track_type === 'subtitle' && (st.language === 'it' || st.language === 'ita');
      const isRequiredSub = isItaSub && !isItalianShow;
      if (st.count < season.episodes) {
        // Non-Italian subtitles (e.g. en) and subtitles on Italian shows are optional
        if (st.track_type === 'audio' || isRequiredSub) {
          items.push(`${st.track_type} "${lang}" only on ${st.count}/${season.episodes} eps`);
        }
      } else {
        items.push(`${st.track_type} "${lang}" has ${st.count} tracks for ${season.episodes} eps (duplicates)`);
      }
    }
  }
  if (totalVideos !== season.episodes) {
    items.unshift(`${totalVideos} video streams across ${season.episodes} eps (expected 1 per ep)`);
  }
  if (items.length === 0) {
    return {
      ok: true,
      text: `Season ${season.season_num}: All ${season.episodes} episodes passed track checks.`,
    };
  }
  return {
    ok: false,
    text: `Season ${season.season_num} issues: ${items.join(' · ')}.`,
  };
}

export function describeEpisodeIssues(
  ep: EpisodeRow,
  tracks?: MediaStreamRow[],
  show?: Pick<TvShowRow, 'is_italian' | 'countries' | 'title' | 'original_title'>
): DiagnosticItem[] {
  const list = tracks && tracks.length > 0 ? tracks : ep.tracks || [];
  const isItalianShow = show?.is_italian === 1;

  const audioLangs = list
    .filter((t) => t.track_type === 'audio' && t.language)
    .map((t) => t.language as string)
    .join(',');
  const missingOrig =
    show && !isItalianShow
      ? isMissingOriginalAudio(show.countries, audioLangs, show.title, show.original_title)
      : false;

  const hasItaSub =
    list.length > 0
      ? list.some((t) => t.track_type === 'subtitle' && (t.language === 'it' || t.language === 'ita') && !t.forced)
      : ep.check_missingsub === 'FALSE';
  const hasEnSub =
    list.length > 0
      ? list.some((t) => t.track_type === 'subtitle' && (t.language === 'en' || t.language === 'eng'))
      : Boolean(ep.en_sub_only);
  const enSubOnly = !hasItaSub && hasEnSub;
  const noSubs = !hasItaSub && !hasEnSub;

  const hasForeignAudio =
    list.length > 0
      ? list.some((t) => t.track_type === 'audio' && t.language && t.language !== 'it' && t.language !== 'ita')
      : ep.no_it_audio
        ? true
        : ep.check_missinglang !== 'Missing lang';

  return describeMediaItemIssues({
    kind: 'episode',
    isItalian: isItalianShow,
    hasForeignAudio,
    tracks: list,
    wrongVideo: Boolean(ep.wrong_video),
    duplicateTracks: ep.check_tracks === 'Wrong tracks',
    hasUnlabeled: list.some((t) => t.track_type !== 'video' && !t.language),
    forcedAudio: list.some((t) => t.track_type === 'audio' && t.forced === 1),
    noItAudio: Boolean(ep.no_it_audio),
    missingOrigAudio: missingOrig,
    missingLangFallback: ep.check_missinglang === 'Missing lang',
    expectedLanguages: getExpectedLanguageNames(show?.countries, show?.title, show?.original_title),
    noSubs,
    enSubOnly,
    missingItaSub: !hasItaSub,
  });
}
