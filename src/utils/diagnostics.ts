import { EpisodeRow, MediaStreamRow, MovieRow, ShowSeasonAnalytics, TvShowRow } from '../types';
import { isMissingOriginalAudio, shortCountryName } from './flags';

export interface DiagnosticItem {
  severity: 'error' | 'warn' | 'ok';
  text: string;
}

function inspectStreamAnomalies(tracks: MediaStreamRow[]): DiagnosticItem[] {
  const notes: DiagnosticItem[] = [];
  const videoCount = tracks.filter((t) => t.track_type === 'video').length;
  if (tracks.length > 0 && videoCount !== 1) {
    notes.push({
      severity: 'error',
      text: `Video streams: expected 1, found ${videoCount} (check for duplicate video or embedded cover art).`,
    });
  }

  // Detect duplicate non-forced audio/subtitle streams of the same language
  const counts = new Map<string, number>();
  let unlabeledCount = 0;
  for (const t of tracks) {
    if (t.track_type === 'video') continue;
    if (!t.language) unlabeledCount++;
    if (t.track_type === 'audio' && t.forced === 1) {
      notes.push({
        severity: 'warn',
        text: `Forced audio track: audio #${t.index} ("${t.language || 'unknown'}") has the forced flag set (forced should only apply to subtitles).`,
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
      notes.push({
        severity: 'error',
        text: `Duplicate ${type} track: ${cnt} "${lang}" streams found (one may need to be marked forced or removed).`,
      });
    }
  }
  if (unlabeledCount > 0) {
    notes.push({
      severity: 'warn',
      text: `${unlabeledCount} audio/subtitle track${unlabeledCount > 1 ? 's have' : ' has'} no language tag (null).`,
    });
  }
  return notes;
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
  const items: DiagnosticItem[] = [];

  if (tracks && tracks.length > 0) {
    items.push(...inspectStreamAnomalies(tracks));
  } else {
    if (movie.wrong_video) {
      items.push({ severity: 'error', text: 'Video stream count is not 1.' });
    }
    if (movie.check_tracks === 'Wrong tracks') {
      items.push({ severity: 'error', text: 'Duplicate or imbalanced audio/subtitle tracks.' });
    }
    if (movie.has_unlabeled) {
      items.push({ severity: 'warn', text: 'One or more audio/subtitle tracks are missing a language tag.' });
    }
    if (movie.forced_audio) {
      items.push({ severity: 'warn', text: 'An audio track has the forced flag set (forced should only apply to subtitles).' });
    }
  }

  const missingOrig = isMissingOriginalAudio(
    movie.countries,
    movie.audio_langs,
    movie.title,
    movie.original_title
  );

  if (movie.no_it_audio) {
    items.push({
      severity: 'error',
      text: 'No Italian audio track found (only original/foreign audio present).',
    });
  } else if (missingOrig) {
    const countryList = (movie.countries || '')
      .split(',')
      .map((c) => shortCountryName(c.trim()))
      .join(', ');
    items.push({
      severity: 'warn',
      text: `Missing original language: audio tracks (${movie.audio_langs}) do not match origin countries (${countryList})${
        movie.original_title ? ` — original title "${movie.original_title}"` : ''
      }.`,
    });
  } else if (movie.check_missinglang === 'Missing lang') {
    items.push({
      severity: 'warn',
      text: 'Foreign movie has Italian audio only (missing original language track).',
    });
  }

  if (!movie.is_italian) {
    if (movie.no_subs) {
      items.push({ severity: 'warn', text: 'No subtitle tracks present at all.' });
    } else if (movie.en_sub_only) {
      items.push({
        severity: 'warn',
        text: 'English subtitles are present, but no Italian subtitle track was found.',
      });
    } else if (movie.check_missingsub === 'Missing sub') {
      items.push({
        severity: 'error',
        text: 'Has foreign audio but no Italian subtitle track.',
      });
    }
  }

  const { fileTitle, fileCollection } = parseMovieFileParts(movie);
  if (isMovieWrongTitle(movie)) {
    items.push({
      severity: 'warn',
      text: `Filename title "${fileTitle || '—'}" does not match Plex title "${movie.title}".`,
    });
  }
  if (movie.check_year === 'FALSE') {
    items.push({
      severity: 'warn',
      text: `Filename year "${movie.file_year || '—'}" does not match Plex year "${movie.year ?? '—'}".`,
    });
  }
  if (isMovieWrongCollection(movie)) {
    items.push({
      severity: 'warn',
      text: `Collection folder "${fileCollection || '—'}" does not match Plex collection "${movie.collection || '—'}".`,
    });
  }

  if (items.length === 0) {
    items.push({
      severity: 'ok',
      text: movie.is_italian
        ? 'All checks passed — Italian movie with 1 video stream, Italian audio (subtitles optional), and matching filename.'
        : 'All checks passed — 1 video stream, valid audio & Italian subtitles, and filename matches Plex metadata.',
    });
  }

  return items;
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

export function describeShowIssues(show: TvShowRow): DiagnosticItem[] {
  const items: DiagnosticItem[] = [];
  if (show.wrong_video_eps > 0) {
    items.push({
      severity: 'error',
      text: `${show.wrong_video_eps} episode${show.wrong_video_eps > 1 ? 's do' : ' does'} not have exactly 1 video stream.`,
    });
  }
  if (show.wrong_tracks_eps > 0) {
    items.push({
      severity: 'error',
      text: `${show.wrong_tracks_eps} episode${show.wrong_tracks_eps > 1 ? 's have' : ' has'} duplicate audio or subtitle tracks.`,
    });
  }
  if (show.missing_sub_eps > 0 && show.en_sub_only_eps > 0) {
    const enNote =
      show.missing_sub_eps === show.en_sub_only_eps
        ? 'English-only'
        : `${show.en_sub_only_eps} English-only`;
    items.push({
      severity: 'error',
      text: `${show.missing_sub_eps} episode${show.missing_sub_eps > 1 ? 's are' : ' is'} missing Italian subtitles (${enNote}).`,
    });
  } else if (show.missing_sub_eps > 0) {
    items.push({
      severity: 'error',
      text: `${show.missing_sub_eps} episode${show.missing_sub_eps > 1 ? 's are' : ' is'} missing Italian subtitles.`,
    });
  } else if (show.en_sub_only_eps > 0) {
    items.push({
      severity: 'warn',
      text: `${show.en_sub_only_eps} episode${show.en_sub_only_eps > 1 ? 's have' : ' has'} English-only subtitles (no Italian).`,
    });
  }
  if (show.no_it_audio_eps > 0) {
    items.push({
      severity: 'error',
      text: `${show.no_it_audio_eps} episode${show.no_it_audio_eps > 1 ? 's lack' : ' lacks'} an Italian audio track.`,
    });
  }
  const missingOrig = show.missing_orig_lang_eps || 0;
  if (missingOrig > 0) {
    const countryList = (show.countries || '')
      .split(',')
      .map((c) => shortCountryName(c.trim()))
      .filter(Boolean)
      .join(', ');
    items.push({
      severity: 'error',
      text: `${missingOrig} episode${missingOrig > 1 ? 's are' : ' is'} missing original language audio${countryList ? ` (${countryList})` : ''}.`,
    });
  } else if (show.missing_lang_eps > 0) {
    items.push({
      severity: 'error',
      text: `${show.missing_lang_eps} episode${show.missing_lang_eps > 1 ? 's have' : ' has'} fewer than 2 audio tracks (missing original language).`,
    });
  }
  if (show.unlabeled_eps > 0) {
    items.push({
      severity: 'warn',
      text: `${show.unlabeled_eps} episode${show.unlabeled_eps > 1 ? 's contain' : ' contains'} unlabeled (null language) audio/subtitle tracks.`,
    });
  }
  if ((show.forced_audio_eps || 0) > 0) {
    const cnt = show.forced_audio_eps || 0;
    items.push({
      severity: 'warn',
      text: `${cnt} episode${cnt > 1 ? 's have' : ' has'} an audio track marked as forced (forced should only apply to subtitles).`,
    });
  }
  if (isTvShowWrongTitle(show)) {
    items.push({
      severity: 'warn',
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

export function describeSeasonIssues(season: ShowSeasonAnalytics): { ok: boolean; text: string } {
  const issues: string[] = [];
  let totalVideos = 0;
  for (const st of season.streams) {
    if (st.track_type === 'video') {
      totalVideos += st.count;
      continue;
    }
    if (st.track_type === 'audio' && st.forced === 1) {
      const lang = st.language || 'unlabeled';
      issues.push(`audio "${lang}" is marked forced on ${st.count}/${season.episodes} eps`);
      continue;
    }
    if (st.forced === 0 && st.count !== season.episodes) {
      const lang = st.language || 'unlabeled';
      if (st.count < season.episodes) {
        issues.push(`${st.track_type} "${lang}" only on ${st.count}/${season.episodes} eps`);
      } else {
        issues.push(`${st.track_type} "${lang}" has ${st.count} tracks for ${season.episodes} eps (duplicates)`);
      }
    }
  }
  if (totalVideos !== season.episodes) {
    issues.unshift(`${totalVideos} video streams across ${season.episodes} eps (expected 1 per ep)`);
  }
  if (issues.length === 0) {
    return {
      ok: true,
      text: `Season ${season.season_num}: All ${season.episodes} episodes passed track checks.`,
    };
  }
  return {
    ok: false,
    text: `Season ${season.season_num} issues: ${issues.join(' · ')}.`,
  };
}

export function describeEpisodeIssues(
  ep: EpisodeRow,
  tracks?: MediaStreamRow[],
  show?: Pick<TvShowRow, 'is_italian' | 'countries' | 'title' | 'original_title'>
): DiagnosticItem[] {
  const items: DiagnosticItem[] = [];
  const list = tracks && tracks.length > 0 ? tracks : ep.tracks || [];
  if (list.length > 0) {
    items.push(...inspectStreamAnomalies(list));
  } else {
    if (ep.wrong_video) items.push({ severity: 'error', text: 'Video stream count is not 1.' });
    if (ep.check_tracks === 'Wrong tracks') {
      items.push({ severity: 'error', text: 'Duplicate audio or subtitle tracks.' });
    }
  }

  const audioLangs = list
    .filter((t) => t.track_type === 'audio' && t.language)
    .map((t) => t.language as string)
    .join(',');
  const missingOrig =
    show && show.is_italian !== 1
      ? isMissingOriginalAudio(show.countries, audioLangs, show.title, show.original_title)
      : false;

  if (ep.no_it_audio) {
    items.push({ severity: 'error', text: 'No Italian audio track found (only original/foreign audio present).' });
  } else if (missingOrig) {
    const countryList = (show?.countries || '')
      .split(',')
      .map((c) => shortCountryName(c.trim()))
      .filter(Boolean)
      .join(', ');
    items.push({
      severity: 'error',
      text: `Missing original language: audio tracks (${audioLangs}) do not match origin countries (${countryList}).`,
    });
  } else if (ep.check_missinglang === 'Missing lang') {
    items.push({ severity: 'error', text: 'Foreign episode has Italian audio only (missing original language track).' });
  }

  const isItalianShow = show?.is_italian === 1;
  if (!isItalianShow) {
    const hasAnySub = list.some((t) => t.track_type === 'subtitle');
    if (list.length > 0 && !hasAnySub) {
      items.push({ severity: 'error', text: 'No subtitle tracks present at all (missing Italian subtitle).' });
    } else if (ep.en_sub_only) {
      items.push({ severity: 'error', text: 'Missing Italian subtitle track (English-only subtitles present).' });
    } else if (ep.check_missingsub === 'Missing sub') {
      items.push({ severity: 'error', text: 'Has foreign audio but no Italian subtitle track.' });
    }
  }

  if (items.length === 0) {
    items.push({
      severity: 'ok',
      text: isItalianShow
        ? 'All checks passed — Italian show with 1 video stream and Italian audio (subtitles optional).'
        : 'All checks passed — 1 video stream, valid audio & Italian subtitles.',
    });
  }
  return items;
}
