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
  duplicateAudioErrors: DiagnosticItem[];
  duplicateSubErrors: DiagnosticItem[];
  unlabeledAudioErrors: DiagnosticItem[];
  unlabeledSubErrors: DiagnosticItem[];
  audioWarnings: DiagnosticItem[];
} {
  const videoErrors: DiagnosticItem[] = [];
  const duplicateAudioErrors: DiagnosticItem[] = [];
  const duplicateSubErrors: DiagnosticItem[] = [];
  const unlabeledAudioErrors: DiagnosticItem[] = [];
  const unlabeledSubErrors: DiagnosticItem[] = [];
  const audioWarnings: DiagnosticItem[] = [];

  const videoCount = tracks.filter((t) => t.track_type === 'video').length;
  if (tracks.length > 0 && videoCount > 1) {
    videoErrors.push({
      severity: 'error',
      text: `Has duplicate video tracks (${videoCount} found).`,
    });
  } else if (tracks.length > 0 && videoCount === 0) {
    videoErrors.push({
      severity: 'error',
      text: 'Missing video track.',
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
    const k = `${t.track_type}|${t.language || 'unknown'}|${t.forced}`;
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  for (const [key, cnt] of counts.entries()) {
    if (cnt > 1) {
      const [type, lang, forced] = key.split('|');
      const label = forced === '1' ? `${lang} (forced)` : lang;
      const target = type === 'audio' ? duplicateAudioErrors : duplicateSubErrors;
      target.push({
        severity: 'error',
        text: `Duplicate ${type} track: ${cnt} "${label}" streams found.`,
      });
    }
  }
  if (unlabeledAudioCount > 0) {
    unlabeledAudioErrors.push({
      severity: 'error',
      text: `${unlabeledAudioCount} unlabeled audio track${unlabeledAudioCount > 1 ? 's' : ''} (null language).`,
    });
  }
  if (unlabeledSubCount > 0) {
    unlabeledSubErrors.push({
      severity: 'error',
      text: `${unlabeledSubCount} unlabeled subtitle track${unlabeledSubCount > 1 ? 's' : ''} (null language).`,
    });
  }

  return {
    videoErrors,
    duplicateAudioErrors,
    duplicateSubErrors,
    unlabeledAudioErrors,
    unlabeledSubErrors,
    audioWarnings,
  };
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
    items.push({ severity: 'error', text: 'Has duplicate video tracks.' });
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
    items.push(...stream.duplicateAudioErrors);
    items.push(...stream.unlabeledAudioErrors);
  } else if (input.duplicateTracks) {
    items.push({ severity: 'error', text: 'Has duplicate tracks.' });
  }

  if (!input.isItalian && input.hasForeignAudio) {
    if (input.noSubs) {
      items.push({ severity: 'error', text: 'Missing subtitles.' });
    } else if (!input.enSubOnly && input.missingItaSub) {
      items.push({ severity: 'error', text: 'Missing subtitles.' });
    }
  }

  if (stream) {
    items.push(...stream.duplicateSubErrors);
    items.push(...stream.unlabeledSubErrors);
  } else if (input.hasUnlabeled) {
    items.push({ severity: 'error', text: 'Has an unlabeled track (null language).' });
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

interface EpisodeIssueCounts {
  duplicateVideo: number;
  missingVideo: number;
  duplicateAudio: number;
  duplicateSub: number;
  noSub: number;
  enSubOnly: number;
  noItAudio: number;
  missingOrigLang: number;
  unlabeledAudio: number;
  unlabeledSub: number;
  forcedAudio: number;
}

type IssueCountKey = keyof EpisodeIssueCounts;

function countEpisodeIssues(
  eps: EpisodeRow[],
  show: Pick<TvShowRow, 'is_italian' | 'countries' | 'title' | 'original_title'>
): EpisodeIssueCounts {
  const isItalianShow = show.is_italian === 1;
  const counts: EpisodeIssueCounts = {
    duplicateVideo: 0,
    missingVideo: 0,
    duplicateAudio: 0,
    duplicateSub: 0,
    noSub: 0,
    enSubOnly: 0,
    noItAudio: 0,
    missingOrigLang: 0,
    unlabeledAudio: 0,
    unlabeledSub: 0,
    forcedAudio: 0,
  };

  for (const ep of eps) {
    const tracks = ep.tracks || [];
    if (tracks.length > 0) {
      const videoCount = tracks.filter((t) => t.track_type === 'video').length;
      if (videoCount > 1) counts.duplicateVideo++;
      else if (videoCount === 0) counts.missingVideo++;

      const audioKeys = new Map<string, number>();
      const subKeys = new Map<string, number>();
      for (const t of tracks) {
        if (t.track_type === 'audio') {
          const k = `${t.language || 'unknown'}|${t.forced}`;
          audioKeys.set(k, (audioKeys.get(k) || 0) + 1);
        } else if (t.track_type === 'subtitle') {
          const k = `${t.language || 'unknown'}|${t.forced}`;
          subKeys.set(k, (subKeys.get(k) || 0) + 1);
        }
      }
      if (Array.from(audioKeys.values()).some((c) => c > 1)) counts.duplicateAudio++;
      if (Array.from(subKeys.values()).some((c) => c > 1)) counts.duplicateSub++;
    } else if (ep.wrong_video) {
      counts.duplicateVideo++;
    }

    if (ep.no_it_audio) counts.noItAudio++;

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
              ? tracks.some((t) => t.track_type === 'subtitle' && (t.language === 'en' || t.language === 'eng') && !t.forced)
              : Boolean(ep.en_sub_only);
          if (hasEnSub) counts.enSubOnly++;
          else counts.noSub++;
        }
      }

      const audioLangs = tracks
        .filter((t) => t.track_type === 'audio' && t.language)
        .map((t) => t.language as string)
        .join(',');
      if (show.countries && audioLangs) {
        if (isMissingOriginalAudio(show.countries, audioLangs, show.title, show.original_title)) {
          counts.missingOrigLang++;
        }
      } else if (ep.check_missinglang === 'Missing lang' && !ep.no_it_audio) {
        counts.missingOrigLang++;
      }
    }

    if (tracks.some((t) => t.track_type === 'audio' && !t.language)) counts.unlabeledAudio++;
    if (tracks.some((t) => t.track_type === 'subtitle' && !t.language)) counts.unlabeledSub++;
    if (tracks.some((t) => t.track_type === 'audio' && t.forced === 1)) counts.forcedAudio++;
  }

  return counts;
}

export function describeShowIssues(show: TvShowRow, episodes?: EpisodeRow[]): DiagnosticItem[] {
  const items: DiagnosticItem[] = [];
  const hasEpisodes = Boolean(episodes && episodes.length > 0);
  const totalEps = hasEpisodes ? episodes!.length : show.episodes;

  const seasonSummaries: { seasonNum: number; total: number; counts: EpisodeIssueCounts }[] = [];
  let epTotals: EpisodeIssueCounts | null = null;

  if (hasEpisodes && episodes) {
    const bySeason = new Map<number, EpisodeRow[]>();
    for (const ep of episodes) {
      let arr = bySeason.get(ep.season_num);
      if (!arr) {
        arr = [];
        bySeason.set(ep.season_num, arr);
      }
      arr.push(ep);
    }
    const sortedSeasonNums = Array.from(bySeason.keys()).sort((a, b) => a - b);
    epTotals = {
      duplicateVideo: 0,
      missingVideo: 0,
      duplicateAudio: 0,
      duplicateSub: 0,
      noSub: 0,
      enSubOnly: 0,
      noItAudio: 0,
      missingOrigLang: 0,
      unlabeledAudio: 0,
      unlabeledSub: 0,
      forcedAudio: 0,
    };
    for (const sNum of sortedSeasonNums) {
      const sEps = bySeason.get(sNum)!;
      const sc = countEpisodeIssues(sEps, show);
      seasonSummaries.push({ seasonNum: sNum, total: sEps.length, counts: sc });
      (Object.keys(epTotals) as IssueCountKey[]).forEach((k) => {
        epTotals![k] += sc[k];
      });
    }
  }

  const getWholeSeasons = (key: IssueCountKey): number[] | null => {
    if (seasonSummaries.length <= 1) return null;
    const matched: number[] = [];
    for (const s of seasonSummaries) {
      const c = s.counts[key];
      if (c === 0) continue;
      if (c < s.total) return null; // partial season — use episode count instead
      matched.push(s.seasonNum);
    }
    if (matched.length === 0 || matched.length === seasonSummaries.length) return null;
    return matched;
  };

  const formatWholeSeasons = (seasons: number[], pluralVerb: string, singularVerb: string): string => {
    if (seasons.length === 1) return `Season ${seasons[0]} ${singularVerb}`;
    // Group contiguous runs (e.g. [1..15] -> ["1 to 15"], [1,2,3,7] -> ["1 to 3", "7"])
    const segments: string[] = [];
    let start = seasons[0];
    let prev = seasons[0];
    const flushRun = () => {
      const len = prev - start + 1;
      if (len >= 3) {
        segments.push(`${start} to ${prev}`);
      } else if (len === 2) {
        segments.push(String(start), String(prev));
      } else {
        segments.push(String(start));
      }
    };
    for (let i = 1; i < seasons.length; i++) {
      if (seasons[i] === prev + 1) {
        prev = seasons[i];
      } else {
        flushRun();
        start = seasons[i];
        prev = seasons[i];
      }
    }
    flushRun();

    if (segments.length > 5) {
      return `${seasons.length} seasons ${pluralVerb}`;
    }
    if (segments.length === 1) {
      return `Seasons ${segments[0]} ${pluralVerb}`;
    }
    if (segments.length === 2) {
      return `Seasons ${segments[0]} and ${segments[1]} ${pluralVerb}`;
    }
    return `Seasons ${segments.slice(0, -1).join(', ')} and ${segments[segments.length - 1]} ${pluralVerb}`;
  };

  const epCount = (cnt: number, pluralVerb: string, singularVerb: string, key?: IssueCountKey) => {
    if (totalEps > 1 && cnt >= totalEps) return `All episodes ${pluralVerb}`;
    const wholeSeasons = key ? getWholeSeasons(key) : null;
    if (wholeSeasons && wholeSeasons.length > 0) {
      return formatWholeSeasons(wholeSeasons, pluralVerb, singularVerb);
    }
    return `${cnt} episode${cnt > 1 ? `s ${pluralVerb}` : ` ${singularVerb}`}`;
  };

  const duplicateVideoEps = epTotals ? epTotals.duplicateVideo : show.wrong_video_eps;
  const missingVideoEps = epTotals ? epTotals.missingVideo : 0;
  const noItAudioEps = epTotals ? epTotals.noItAudio : show.no_it_audio_eps;
  const missingOrigEps = epTotals
    ? epTotals.missingOrigLang
    : show.missing_orig_lang_eps !== undefined
      ? show.missing_orig_lang_eps
      : Math.max(0, show.missing_lang_eps - show.no_it_audio_eps);
  const duplicateAudioEps = epTotals ? epTotals.duplicateAudio : 0;
  const unlabeledAudioEps = epTotals ? epTotals.unlabeledAudio : 0;
  const noSubEps = epTotals ? epTotals.noSub : Math.max(0, show.missing_sub_eps - show.en_sub_only_eps);
  const duplicateSubEps = epTotals ? epTotals.duplicateSub : 0;
  const enSubOnlyEps = epTotals ? epTotals.enSubOnly : show.en_sub_only_eps;
  const unlabeledSubEps = epTotals ? epTotals.unlabeledSub : 0;
  const forcedAudioEps = epTotals ? epTotals.forcedAudio : show.forced_audio_eps || 0;

  // Red errors first: Video -> Audio -> Subtitles
  if (duplicateVideoEps > 0) {
    items.push({
      severity: 'error',
      text: `${epCount(duplicateVideoEps, 'have', 'has', 'duplicateVideo')} duplicate video tracks.`,
    });
  }
  if (missingVideoEps > 0) {
    items.push({
      severity: 'error',
      text: `${epCount(missingVideoEps, 'are', 'is', 'missingVideo')} missing video.`,
    });
  }
  if (noItAudioEps > 0) {
    items.push({
      severity: 'error',
      text: `${epCount(noItAudioEps, 'are', 'is', 'noItAudio')} missing Italian audio.`,
    });
  }
  if (missingOrigEps > 0) {
    const langNames = getExpectedLanguageNames(show.countries, show.title, show.original_title);
    items.push({
      severity: 'error',
      text: `${epCount(missingOrigEps, 'are', 'is', 'missingOrigLang')} missing original language${langNames ? ` (${langNames})` : ''}.`,
    });
  }
  if (duplicateAudioEps > 0) {
    items.push({
      severity: 'error',
      text: `${epCount(duplicateAudioEps, 'have', 'has', 'duplicateAudio')} duplicate audio tracks.`,
    });
  }
  if (unlabeledAudioEps > 0) {
    items.push({
      severity: 'error',
      text: `${epCount(unlabeledAudioEps, 'have', 'has', 'unlabeledAudio')} unlabeled audio (null language).`,
    });
  }
  if (noSubEps > 0) {
    items.push({
      severity: 'error',
      text: `${epCount(noSubEps, 'are', 'is', 'noSub')} missing subtitles.`,
    });
  }
  if (duplicateSubEps > 0) {
    items.push({
      severity: 'error',
      text: `${epCount(duplicateSubEps, 'have', 'has', 'duplicateSub')} duplicate subtitle tracks.`,
    });
  }
  if (!hasEpisodes && show.wrong_tracks_eps > 0) {
    items.push({
      severity: 'error',
      text: `${epCount(show.wrong_tracks_eps, 'have', 'has')} duplicate tracks.`,
    });
  }
  if (unlabeledSubEps > 0) {
    items.push({
      severity: 'error',
      text: `${epCount(unlabeledSubEps, 'have', 'has', 'unlabeledSub')} unlabeled subtitles (null language).`,
    });
  } else if (!hasEpisodes && show.unlabeled_eps > 0) {
    items.push({
      severity: 'error',
      text: `${epCount(show.unlabeled_eps, 'have', 'has')} an unlabeled track (null language).`,
    });
  }

  // Orange warnings next: Audio -> Subtitles -> Naming
  if (forcedAudioEps > 0) {
    items.push({
      severity: 'warn',
      text: `${epCount(forcedAudioEps, 'have', 'has', 'forcedAudio')} an audio track marked as forced.`,
    });
  }
  if (enSubOnlyEps > 0) {
    items.push({
      severity: 'warn',
      text: `${epCount(enSubOnlyEps, 'have', 'has', 'enSubOnly')} only English subtitles.`,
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
  const epCount = (cnt: number, pluralVerb: string, singularVerb: string) =>
    total > 1 && cnt >= total
      ? `All episodes ${pluralVerb}`
      : `${cnt} episode${cnt > 1 ? `s ${pluralVerb}` : ` ${singularVerb}`}`;

  const {
    duplicateVideo,
    missingVideo,
    duplicateAudio,
    duplicateSub,
    noSub,
    enSubOnly,
    noItAudio,
    missingOrigLang,
    unlabeledAudio,
    unlabeledSub,
    forcedAudio,
  } = countEpisodeIssues(seasonEps, show);

  const items: DiagnosticItem[] = [];
  // Red errors first: Video -> Audio -> Subtitles
  if (duplicateVideo > 0) {
    items.push({
      severity: 'error',
      text: `${epCount(duplicateVideo, 'have', 'has')} duplicate video tracks.`,
    });
  }
  if (missingVideo > 0) {
    items.push({
      severity: 'error',
      text: `${epCount(missingVideo, 'are', 'is')} missing video.`,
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
  if (duplicateAudio > 0) {
    items.push({
      severity: 'error',
      text: `${epCount(duplicateAudio, 'have', 'has')} duplicate audio tracks.`,
    });
  }
  if (unlabeledAudio > 0) {
    items.push({
      severity: 'error',
      text: `${epCount(unlabeledAudio, 'have', 'has')} unlabeled audio (null language).`,
    });
  }
  if (noSub > 0) {
    items.push({
      severity: 'error',
      text: `${epCount(noSub, 'are', 'is')} missing subtitles.`,
    });
  }
  if (duplicateSub > 0) {
    items.push({
      severity: 'error',
      text: `${epCount(duplicateSub, 'have', 'has')} duplicate subtitle tracks.`,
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
      ? list.some((t) => t.track_type === 'subtitle' && (t.language === 'en' || t.language === 'eng') && !t.forced)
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
