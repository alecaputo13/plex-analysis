import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { isMissingOriginalAudio } from '../src/utils/flags';

const DB_PATH = process.env.PLEX_DB_PATH || 'C:\\Users\\Alessandro\\Desktop\\plex';

export interface DbMeta {
  dbPath: string;
  dbModifiedAt: string;
  latestAddedAt: string | null;
  latestUpdatedAt: string | null;
}

export interface MovieRow {
  metadata_id: number;
  title: string;
  original_title: string | null;
  year: number | null;
  collection: string | null;
  studio: string | null;
  rating: number | null;
  length: string | null;
  length_ms: number | null;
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
  forced_audio: number;
  is_italian: number;
  countries: string | null;
  audio_langs: string | null;
  tmdb_id: string | null;
}

export interface TvShowRow {
  metadata_id: number;
  title: string;
  original_title: string | null;
  year: number | null;
  studio: string | null;
  seasons: number;
  episodes: number;
  size_gb: number;
  avg_ep_gb: number;
  duration_ms: number;
  resolution: '4K' | 'FHD' | 'HD' | 'SD';
  min_resolution: '4K' | 'FHD' | 'HD' | 'SD';
  max_resolution: '4K' | 'FHD' | 'HD' | 'SD';
  main_min_resolution: '4K' | 'FHD' | 'HD' | 'SD';
  main_max_resolution: '4K' | 'FHD' | 'HD' | 'SD';
  video_codec: string | null;
  main_video_codec: string | null;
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
  forced_audio_eps: number;
  missing_orig_lang_eps?: number;
  main_wrong_video_eps: number;
  main_wrong_tracks_eps: number;
  main_missing_lang_eps: number;
  main_no_it_audio_eps: number;
  main_missing_sub_eps: number;
  main_en_sub_only_eps: number;
  main_unlabeled_eps: number;
  main_forced_audio_eps: number;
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
  min_resolution: '4K' | 'FHD' | 'HD' | 'SD';
  max_resolution: '4K' | 'FHD' | 'HD' | 'SD';
  main_min_resolution: '4K' | 'FHD' | 'HD' | 'SD';
  main_max_resolution: '4K' | 'FHD' | 'HD' | 'SD';
  video_codec: string | null;
  main_video_codec: string | null;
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
  min_resolution: '4K' | 'FHD' | 'HD' | 'SD';
  max_resolution: '4K' | 'FHD' | 'HD' | 'SD';
  main_min_resolution: '4K' | 'FHD' | 'HD' | 'SD';
  main_max_resolution: '4K' | 'FHD' | 'HD' | 'SD';
  video_codec: string | null;
  main_video_codec: string | null;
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

let dbInstance: DatabaseSync | null = null;
let cachedMovies: MovieRow[] | null = null;
let cachedTvShows: TvShowRow[] | null = null;
let cachedTvSeasons: TvSeasonRow[] | null = null;
let cachedH264Tv: H264TvCandidate[] | null = null;

function getDb(): DatabaseSync {
  if (!dbInstance) {
    dbInstance = new DatabaseSync(DB_PATH, { readOnly: true });
  }
  return dbInstance;
}

export function getDbMeta(): DbMeta {
  const stat = fs.statSync(DB_PATH);
  const db = getDb();
  const row = db
    .prepare(
      `SELECT max(added_at) as max_added, max(updated_at) as max_updated
       FROM metadata_items WHERE metadata_type IN (1, 4)`
    )
    .get() as { max_added: number | null; max_updated: number | null };

  return {
    dbPath: DB_PATH,
    dbModifiedAt: stat.mtime.toISOString(),
    latestAddedAt: row?.max_added ? new Date(row.max_added * 1000).toISOString() : null,
    latestUpdatedAt: row?.max_updated ? new Date(row.max_updated * 1000).toISOString() : null,
  };
}

const MOVIES_SQL = `
with collection as (
  select
    mi.id,
    tags.tag as collection
  from
    metadata_items as mi
    join taggings as tgs on mi.id = tgs.metadata_item_id
    join tags as tags on tgs.tag_id = tags.id and tags.tag_type = 2
),
movies as (
  select
    mi.id as metadata_id,
    mi.title,
    case when mi.original_title = '' then NULL else mi.original_title end as original_title,
    mi.year,
    co.collection as collection,
    mi.studio,
    mi.rating,
    strftime('%H:%M:%S', pa.duration / 1000, 'unixepoch') as length,
    coalesce(pa.duration, it.duration, 0) as length_ms,
    strftime('%d/%m/%Y', mi.added_at, 'unixepoch') as added_at,
    mi.added_at as added_at_ts,
    it.container,
    it.video_codec,
    it.width,
    it.height,
    round(it.size / 1073741824.0, 2) as size_gb,
    it.size as size_b,
    REPLACE(pa.file, '/home/ale/Media/#Movies/', '') as file
  from
    metadata_items as mi
    join media_items it on mi.id = it.metadata_item_id
    join media_parts pa on it.id = pa.media_item_id
    left join collection co on mi.id = co.id
  where mi.metadata_type = 1
),
movies2 as (
  select
    m.*,
    CASE
      WHEN instr(file, '/') = 0 THEN NULL
      ELSE substr(file, 1, instr(file, '/') - 1)
    END AS file_collection,
    CASE
      WHEN COLLECTION IS NULL THEN substr(file, 1, length(file) - 11)
      ELSE substr(substr(file, 1, length(file) - 11), instr(substr(file, 1, length(file) - 11), '/') + 1)
    END AS file_title,
    substr(file, -9, 4) as file_year
  FROM
    movies as m
),
movies3 as (
  select
    m.*,
    CASE
      WHEN width * height > 2073600 THEN '4K'
      WHEN width * height > 921600 THEN 'FHD'
      WHEN width * height > 518400 THEN 'HD'
      ELSE 'SD'
    END AS resolution,
    CASE
      WHEN file_collection <> REPLACE(REPLACE(REPLACE(REPLACE(collection, ':', ''), '?', ''), '/', ' '), '*', '') THEN 'FALSE'
      ELSE 'TRUE'
    END AS check_collection,
    CASE
      WHEN file_title <> REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(title, ':', ''), '?', ''), '/', ' '), '*', ''), '<', ''), '>', '') THEN 'FALSE'
      ELSE 'TRUE'
    END AS check_title,
    CASE
      WHEN file_year <> year THEN 'FALSE'
      ELSE 'TRUE'
    END AS check_year
  from movies2 as m
),
tracks as (
  select
    mt.id as metadata_id,
    ms.[index],
    CASE
      WHEN stream_type_id = 1 THEN 'video'
      WHEN stream_type_id = 2 THEN 'audio'
      ELSE 'subtitle'
    END AS track_type,
    ms.codec,
    case when ms.language = '' then NULL else lower(ms.language) end as language,
    ms.forced
  from
    media_streams as ms
    join media_items as mi on ms.media_item_id = mi.id
    join metadata_items as mt on mi.metadata_item_id = mt.id and mt.metadata_type = 1
  where ms.[index] is not null
),
-- Video track count check (expect exactly 1 video stream; ignore video language)
video_counts as (
  select metadata_id, count(*) as v_cnt
  from tracks where track_type = 'video'
  group by metadata_id
),
wrong_video as (
  select m.metadata_id
  from movies3 m
  left join video_counts vc on m.metadata_id = vc.metadata_id
  where coalesce(vc.v_cnt, 0) <> 1
),
-- Duplicate/imbalanced non-forced audio & subtitle tracks (ignore video!)
check_tracks as (
  select m.metadata_id, track_type, language, count(*) as num_tracks
  from movies3 as m
  join tracks t on m.metadata_id = t.metadata_id and t.forced = 0 and t.track_type in ('audio', 'subtitle')
  group by m.metadata_id, track_type, language
),
wrong_tracks as (
  select metadata_id
  from check_tracks
  group by metadata_id
  having max(num_tracks) > 1
),
-- Unlabeled audio or subtitle tracks (ignore video language!)
unlabeled as (
  select distinct metadata_id
  from tracks
  where track_type in ('audio', 'subtitle') and language is null
),
forced_audio as (
  select distinct metadata_id
  from tracks
  where track_type = 'audio' and forced = 1
),
one_language as (
  select m.metadata_id
  from movies3 as m join tracks t on m.metadata_id = t.metadata_id and t.track_type = 'audio'
  group by m.metadata_id
  having count(*) < 2
),
has_it_audio as (
  select distinct metadata_id
  from tracks
  where track_type = 'audio' and language in ('it', 'ita')
),
movie_audio_langs as (
  select metadata_id, group_concat(distinct language) as audio_langs
  from tracks
  where track_type = 'audio' and language is not null
  group by metadata_id
),
foreigncountry1 as (
  select
    mi.id,
    case when tags.tag = 'Italy' then '1Italy' else tags.tag end as country
  from
    metadata_items as mi
    join taggings as tgs on mi.id = tgs.metadata_item_id
    join tags as tags on tgs.tag_id = tags.id and tags.tag_type = 8
),
foreigncountry2 as (
  select
    id, min(country) as country
  from foreigncountry1
  group by id
  having min(country) <> '1Italy'
),
italian_movies as (
  select distinct mi.id
  from metadata_items as mi
  join taggings as tgs on mi.id = tgs.metadata_item_id
  join tags as tags on tgs.tag_id = tags.id and tags.tag_type = 8
  where tags.tag = 'Italy'
),
movie_countries as (
  select
    mi.id,
    group_concat(distinct tags.tag) as countries
  from metadata_items as mi
  join taggings as tgs on mi.id = tgs.metadata_item_id
  join tags as tags on tgs.tag_id = tags.id and tags.tag_type = 8
  where mi.metadata_type = 1
  group by mi.id
),
foreignlanguage as (
  select distinct metadata_id
  from tracks
  where language not in ('it', 'ita') and track_type = 'audio'
),
subita as (
  select distinct metadata_id
  from tracks
  where language in ('it', 'ita') and track_type = 'subtitle' and forced = 0
),
subita_any as (
  select distinct metadata_id
  from tracks
  where language in ('it', 'ita') and track_type = 'subtitle'
),
suben as (
  select distinct metadata_id
  from tracks
  where language in ('en', 'eng') and track_type = 'subtitle' and forced = 0
),
has_any_sub as (
  select distinct metadata_id
  from tracks
  where track_type = 'subtitle'
),
missingsubs as (
  select metadata_id
  from foreignlanguage
  where metadata_id not in (select metadata_id from subita)
),
tmdb_ids as (
  select tg.metadata_item_id as id, min(substr(t.tag, 8)) as tmdb_id
  from taggings tg
  join tags t on tg.tag_id = t.id
  where t.tag like 'tmdb://%'
  group by tg.metadata_item_id
),
movies4 as (
  select m.*,
    case when t.metadata_id is not null then 'Wrong tracks' else 'FALSE' end as check_tracks,
    case when ol.metadata_id is not null and fc.id is not null then 'Missing lang' else 'FALSE' end as check_missinglang,
    case when ms.metadata_id is not null then 'Missing sub' else 'FALSE' end as check_missingsub,
    case when wv.metadata_id is not null then 1 else 0 end as wrong_video,
    case when ita.metadata_id is null then 1 else 0 end as no_it_audio,
    case when se.metadata_id is not null and si.metadata_id is null then 1 else 0 end as en_sub_only,
    case when hasub.metadata_id is null and fc.id is not null then 1 else 0 end as no_subs,
    case when ul.metadata_id is not null then 1 else 0 end as has_unlabeled,
    case when fa2.metadata_id is not null then 1 else 0 end as forced_audio,
    case when itm.id is not null then 1 else 0 end as is_italian,
    mc.countries,
    mal.audio_langs,
    tm.tmdb_id
  from movies3 m
  left join wrong_tracks t on m.metadata_id = t.metadata_id
  left join wrong_video wv on m.metadata_id = wv.metadata_id
  left join one_language ol on m.metadata_id = ol.metadata_id
  left join foreigncountry2 fc on m.metadata_id = fc.id
  left join italian_movies itm on m.metadata_id = itm.id
  left join movie_countries mc on m.metadata_id = mc.id
  left join movie_audio_langs mal on m.metadata_id = mal.metadata_id
  left join has_it_audio ita on m.metadata_id = ita.metadata_id
  left join missingsubs ms on m.metadata_id = ms.metadata_id
  left join suben se on m.metadata_id = se.metadata_id
  left join subita si on m.metadata_id = si.metadata_id
  left join has_any_sub hasub on m.metadata_id = hasub.metadata_id
  left join unlabeled ul on m.metadata_id = ul.metadata_id
  left join forced_audio fa2 on m.metadata_id = fa2.metadata_id
  left join tmdb_ids tm on m.metadata_id = tm.id
)
select * from movies4
`;

const TV_SHOWS_SQL = `
WITH show_countries AS (
  SELECT
    mi.id AS show_id,
    group_concat(DISTINCT tags.tag) AS countries,
    max(CASE WHEN tags.tag = 'Italy' THEN 1 ELSE 0 END) AS has_italy
  FROM metadata_items mi
  JOIN taggings tgs ON mi.id = tgs.metadata_item_id
  JOIN tags ON tgs.tag_id = tags.id AND tags.tag_type = 8
  WHERE mi.metadata_type = 2
  GROUP BY mi.id
),
ep_base AS (
  SELECT
    show.id AS show_id,
    season.[index] AS season_num,
    ep.id AS ep_id,
    ep.added_at,
    it.id AS media_item_id,
    it.size,
    coalesce(it.duration, 0) AS duration_ms,
    it.video_codec,
    pa.file,
    CASE
      WHEN it.width * it.height > 2073600 THEN 4
      WHEN it.width * it.height > 921600 THEN 3
      WHEN it.width * it.height > 518400 THEN 2
      ELSE 1
    END AS res_rank,
    CASE
      WHEN it.width * it.height > 2073600 THEN '4K'
      WHEN it.width * it.height > 921600 THEN 'FHD'
      WHEN it.width * it.height > 518400 THEN 'HD'
      ELSE 'SD'
    END AS resolution
  FROM metadata_items ep
  JOIN metadata_items season ON ep.parent_id = season.id AND season.metadata_type = 3
  JOIN metadata_items show ON season.parent_id = show.id AND show.metadata_type = 2
  JOIN media_items it ON ep.id = it.metadata_item_id
  LEFT JOIN media_parts pa ON it.id = pa.media_item_id
  WHERE ep.metadata_type = 4
),
ep_tracks AS (
  SELECT
    eb.ep_id,
    eb.show_id,
    CASE
      WHEN ms.stream_type_id = 1 THEN 'video'
      WHEN ms.stream_type_id = 2 THEN 'audio'
      ELSE 'subtitle'
    END AS track_type,
    CASE WHEN ms.language = '' THEN NULL ELSE lower(ms.language) END AS language,
    ms.forced
  FROM media_streams ms
  JOIN ep_base eb ON ms.media_item_id = eb.media_item_id
  WHERE ms.[index] IS NOT NULL
),
ep_video_cnt AS (
  SELECT ep_id, count(*) AS v_cnt FROM ep_tracks WHERE track_type = 'video' GROUP BY ep_id
),
ep_wrong_video AS (
  SELECT eb.ep_id FROM ep_base eb LEFT JOIN ep_video_cnt vc ON eb.ep_id = vc.ep_id WHERE coalesce(vc.v_cnt, 0) <> 1
),
ep_track_counts AS (
  SELECT ep_id, track_type, language, count(*) AS num_tracks
  FROM ep_tracks
  WHERE forced = 0 AND track_type IN ('audio', 'subtitle')
  GROUP BY ep_id, track_type, language
),
ep_wrong_tracks AS (
  SELECT ep_id
  FROM ep_track_counts
  GROUP BY ep_id
  HAVING max(num_tracks) > 1
),
ep_unlabeled AS (
  SELECT DISTINCT ep_id FROM ep_tracks WHERE track_type IN ('audio', 'subtitle') AND language IS NULL
),
ep_forced_audio AS (
  SELECT DISTINCT ep_id FROM ep_tracks WHERE track_type = 'audio' AND forced = 1
),
ep_one_audio AS (
  SELECT ep_id FROM ep_tracks WHERE track_type = 'audio' GROUP BY ep_id HAVING count(*) < 2
),
ep_it_audio AS (
  SELECT DISTINCT ep_id FROM ep_tracks WHERE track_type = 'audio' AND language IN ('it', 'ita')
),
ep_foreign_audio AS (
  SELECT DISTINCT ep_id FROM ep_tracks WHERE track_type = 'audio' AND language NOT IN ('it', 'ita')
),
ep_sub_ita AS (
  SELECT DISTINCT ep_id FROM ep_tracks WHERE track_type = 'subtitle' AND language IN ('it', 'ita') AND forced = 0
),
ep_sub_ita_any AS (
  SELECT DISTINCT ep_id FROM ep_tracks WHERE track_type = 'subtitle' AND language IN ('it', 'ita')
),
ep_sub_en AS (
  SELECT DISTINCT ep_id FROM ep_tracks WHERE track_type = 'subtitle' AND language IN ('en', 'eng') AND forced = 0
),
ep_missing_sub AS (
  SELECT fa.ep_id
  FROM ep_foreign_audio fa
  JOIN ep_base eb ON fa.ep_id = eb.ep_id
  LEFT JOIN show_countries sc2 ON eb.show_id = sc2.show_id
  WHERE coalesce(sc2.has_italy, 0) = 0
    AND fa.ep_id NOT IN (SELECT ep_id FROM ep_sub_ita)
),
show_flags AS (
  SELECT
    eb.show_id,
    count(DISTINCT wv.ep_id) AS wrong_video_eps,
    count(DISTINCT wt.ep_id) AS wrong_tracks_eps,
    count(DISTINCT CASE WHEN oa.ep_id IS NOT NULL AND ita.ep_id IS NOT NULL AND coalesce(sc2.has_italy, 0) = 0 THEN oa.ep_id END) AS missing_lang_eps,
    count(DISTINCT CASE WHEN ita.ep_id IS NULL THEN eb.ep_id END) AS no_it_audio_eps,
    count(DISTINCT ms.ep_id) AS missing_sub_eps,
    count(DISTINCT CASE WHEN coalesce(sc2.has_italy, 0) = 0 AND se.ep_id IS NOT NULL AND si.ep_id IS NULL THEN eb.ep_id END) AS en_sub_only_eps,
    count(DISTINCT ul.ep_id) AS unlabeled_eps,
    count(DISTINCT fa2.ep_id) AS forced_audio_eps,
    count(DISTINCT CASE WHEN eb.season_num <> 0 THEN wv.ep_id END) AS main_wrong_video_eps,
    count(DISTINCT CASE WHEN eb.season_num <> 0 THEN wt.ep_id END) AS main_wrong_tracks_eps,
    count(DISTINCT CASE WHEN eb.season_num <> 0 AND oa.ep_id IS NOT NULL AND ita.ep_id IS NOT NULL AND coalesce(sc2.has_italy, 0) = 0 THEN oa.ep_id END) AS main_missing_lang_eps,
    count(DISTINCT CASE WHEN eb.season_num <> 0 AND ita.ep_id IS NULL THEN eb.ep_id END) AS main_no_it_audio_eps,
    count(DISTINCT CASE WHEN eb.season_num <> 0 THEN ms.ep_id END) AS main_missing_sub_eps,
    count(DISTINCT CASE WHEN eb.season_num <> 0 AND coalesce(sc2.has_italy, 0) = 0 AND se.ep_id IS NOT NULL AND si.ep_id IS NULL THEN eb.ep_id END) AS main_en_sub_only_eps,
    count(DISTINCT CASE WHEN eb.season_num <> 0 THEN ul.ep_id END) AS main_unlabeled_eps,
    count(DISTINCT CASE WHEN eb.season_num <> 0 THEN fa2.ep_id END) AS main_forced_audio_eps
  FROM ep_base eb
  LEFT JOIN show_countries sc2 ON eb.show_id = sc2.show_id
  LEFT JOIN ep_wrong_video wv ON eb.ep_id = wv.ep_id
  LEFT JOIN ep_wrong_tracks wt ON eb.ep_id = wt.ep_id
  LEFT JOIN ep_one_audio oa ON eb.ep_id = oa.ep_id
  LEFT JOIN ep_it_audio ita ON eb.ep_id = ita.ep_id
  LEFT JOIN ep_missing_sub ms ON eb.ep_id = ms.ep_id
  LEFT JOIN ep_sub_en se ON eb.ep_id = se.ep_id
  LEFT JOIN ep_sub_ita si ON eb.ep_id = si.ep_id
  LEFT JOIN ep_unlabeled ul ON eb.ep_id = ul.ep_id
  LEFT JOIN ep_forced_audio fa2 ON eb.ep_id = fa2.ep_id
  GROUP BY eb.show_id
),
ep_agg AS (
  SELECT
    show_id,
    count(DISTINCT ep_id) AS episodes,
    round(sum(size) / 1073741824.0, 2) AS size_gb,
    round((sum(size) / 1073741824.0) / max(count(DISTINCT ep_id), 1), 2) AS avg_ep_gb,
    sum(duration_ms) AS duration_ms,
    max(added_at) AS latest_added_ts,
    min(res_rank) AS min_res_rank,
    max(res_rank) AS max_res_rank,
    min(CASE WHEN season_num <> 0 THEN res_rank END) AS main_min_res_rank,
    max(CASE WHEN season_num <> 0 THEN res_rank END) AS main_max_res_rank,
    CASE
      WHEN count(DISTINCT lower(video_codec)) > 1 THEN 'Mixed'
      ELSE max(lower(video_codec))
    END AS video_codec,
    CASE
      WHEN count(DISTINCT CASE WHEN season_num <> 0 THEN lower(video_codec) END) > 1 THEN 'Mixed'
      ELSE max(CASE WHEN season_num <> 0 THEN lower(video_codec) END)
    END AS main_video_codec,
    min(REPLACE(file, '/home/ale/Media/#TV Shows/', '')) AS sample_file
  FROM ep_base
  GROUP BY show_id
),
season_counts AS (
  SELECT parent_id AS show_id, count(*) AS seasons
  FROM metadata_items
  WHERE metadata_type = 3
  GROUP BY parent_id
),
show_tmdb AS (
  SELECT tg.metadata_item_id AS show_id, min(substr(t.tag, 8)) AS tmdb_id
  FROM taggings tg
  JOIN tags t ON tg.tag_id = t.id
  WHERE t.tag LIKE 'tmdb://%'
  GROUP BY tg.metadata_item_id
)
SELECT
  show.id AS metadata_id,
  show.title,
  show.original_title,
  show.year,
  show.studio,
  coalesce(sc.seasons, 0) AS seasons,
  coalesce(ea.episodes, 0) AS episodes,
  coalesce(ea.size_gb, 0) AS size_gb,
  coalesce(ea.avg_ep_gb, 0) AS avg_ep_gb,
  coalesce(ea.duration_ms, 0) AS duration_ms,
  CASE coalesce(ea.max_res_rank, 1) WHEN 4 THEN '4K' WHEN 3 THEN 'FHD' WHEN 2 THEN 'HD' ELSE 'SD' END AS resolution,
  CASE coalesce(ea.min_res_rank, 1) WHEN 4 THEN '4K' WHEN 3 THEN 'FHD' WHEN 2 THEN 'HD' ELSE 'SD' END AS min_resolution,
  CASE coalesce(ea.max_res_rank, 1) WHEN 4 THEN '4K' WHEN 3 THEN 'FHD' WHEN 2 THEN 'HD' ELSE 'SD' END AS max_resolution,
  CASE coalesce(ea.main_min_res_rank, ea.min_res_rank, 1) WHEN 4 THEN '4K' WHEN 3 THEN 'FHD' WHEN 2 THEN 'HD' ELSE 'SD' END AS main_min_resolution,
  CASE coalesce(ea.main_max_res_rank, ea.max_res_rank, 1) WHEN 4 THEN '4K' WHEN 3 THEN 'FHD' WHEN 2 THEN 'HD' ELSE 'SD' END AS main_max_resolution,
  ea.video_codec,
  coalesce(ea.main_video_codec, ea.video_codec) AS main_video_codec,
  strftime('%d/%m/%Y', coalesce(ea.latest_added_ts, show.added_at), 'unixepoch') AS added_at,
  coalesce(ea.latest_added_ts, show.added_at) AS added_at_ts,
  CASE
    WHEN ea.sample_file IS NOT NULL AND instr(ea.sample_file, '/') > 0
    THEN substr(ea.sample_file, 1, instr(ea.sample_file, '/') - 1)
    ELSE NULL
  END AS folder,
  CASE
    WHEN ea.sample_file IS NOT NULL AND instr(ea.sample_file, '/') > 0
      AND instr(substr(ea.sample_file, 1, instr(ea.sample_file, '/') - 1),
        REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(show.title, ':', ''), '?', ''), '/', ' '), '*', ''), '<', ''), '>', '')) = 0
    THEN 1 ELSE 0
  END AS wrong_title,
  coalesce(sf2.wrong_video_eps, 0) AS wrong_video_eps,
  coalesce(sf2.wrong_tracks_eps, 0) AS wrong_tracks_eps,
  coalesce(sf2.missing_lang_eps, 0) AS missing_lang_eps,
  coalesce(sf2.no_it_audio_eps, 0) AS no_it_audio_eps,
  coalesce(sf2.missing_sub_eps, 0) AS missing_sub_eps,
  coalesce(sf2.en_sub_only_eps, 0) AS en_sub_only_eps,
  coalesce(sf2.unlabeled_eps, 0) AS unlabeled_eps,
  coalesce(sf2.forced_audio_eps, 0) AS forced_audio_eps,
  coalesce(sf2.main_wrong_video_eps, 0) AS main_wrong_video_eps,
  coalesce(sf2.main_wrong_tracks_eps, 0) AS main_wrong_tracks_eps,
  coalesce(sf2.main_missing_lang_eps, 0) AS main_missing_lang_eps,
  coalesce(sf2.main_no_it_audio_eps, 0) AS main_no_it_audio_eps,
  coalesce(sf2.main_missing_sub_eps, 0) AS main_missing_sub_eps,
  coalesce(sf2.main_en_sub_only_eps, 0) AS main_en_sub_only_eps,
  coalesce(sf2.main_unlabeled_eps, 0) AS main_unlabeled_eps,
  coalesce(sf2.main_forced_audio_eps, 0) AS main_forced_audio_eps,
  sc2.countries,
  CASE WHEN coalesce(sc2.has_italy, 0) = 1 THEN 1 ELSE 0 END AS is_italian,
  stm.tmdb_id
FROM metadata_items show
LEFT JOIN season_counts sc ON show.id = sc.show_id
LEFT JOIN show_countries sc2 ON show.id = sc2.show_id
LEFT JOIN ep_agg ea ON show.id = ea.show_id
LEFT JOIN show_flags sf2 ON show.id = sf2.show_id
LEFT JOIN show_tmdb stm ON show.id = stm.show_id
WHERE show.metadata_type = 2
ORDER BY show.title ASC
`;

const TV_SEASONS_SQL = `
SELECT
  season.id AS season_id,
  show.id AS show_id,
  show.title AS show_title,
  season.[index] AS season_num,
  count(DISTINCT ep.id) AS episodes,
  round(coalesce(sum(it.size), 0) / 1073741824.0, 2) AS size_gb,
  round((coalesce(sum(it.size), 0) / 1073741824.0) / max(count(DISTINCT ep.id), 1), 2) AS avg_ep_gb,
  coalesce(sum(it.duration), 0) AS duration_ms,
  coalesce(max(
    CASE
      WHEN it.width * it.height > 2073600 THEN '4K'
      WHEN it.width * it.height > 921600 THEN 'FHD'
      WHEN it.width * it.height > 518400 THEN 'HD'
      ELSE 'SD'
    END
  ), 'SD') AS resolution,
  max(it.video_codec) AS video_codec,
  strftime('%d/%m/%Y', coalesce(max(ep.added_at), season.added_at), 'unixepoch') AS added_at,
  coalesce(max(ep.added_at), season.added_at) AS added_at_ts
FROM metadata_items season
JOIN metadata_items show ON season.parent_id = show.id AND show.metadata_type = 2
LEFT JOIN metadata_items ep ON ep.parent_id = season.id AND ep.metadata_type = 4
LEFT JOIN media_items it ON ep.id = it.metadata_item_id
WHERE season.metadata_type = 3
GROUP BY season.id
ORDER BY show.title ASC, season.[index] ASC
`;

export function getMovies(): MovieRow[] {
  if (!cachedMovies) {
    const db = getDb();
    const rows = db.prepare(MOVIES_SQL).all() as unknown as MovieRow[];
    for (const m of rows) {
      if (m.check_title === 'FALSE') {
        const cleanPlex = m.title
          .replace(/[:?*<>]/g, '')
          .replace(/\//g, ' ')
          .trim();
        const cleanFile = (m.file_title || '').trim();
        if (cleanFile === cleanPlex) {
          m.check_title = 'TRUE';
        }
      }
    }
    cachedMovies = rows;
  }
  return cachedMovies;
}

export function getTvShows(): TvShowRow[] {
  if (!cachedTvShows) {
    const db = getDb();
    const rows = db.prepare(TV_SHOWS_SQL).all() as unknown as TvShowRow[];
    const showById = new Map<number, TvShowRow>();
    for (const s of rows) {
      s.missing_orig_lang_eps = 0;
      s.main_missing_orig_lang_eps = 0;
      showById.set(s.metadata_id, s);
      if (s.wrong_title && s.folder) {
        const sanitized = s.title
          .replace(/[:?*<>]/g, '')
          .replace(/\//g, ' ')
          .replace(/\s*\(\d{4}\)/g, '')
          .trim();
        const folderNoYear = s.folder.replace(/\s*\(\d{4}\)/g, '');
        if (!sanitized || folderNoYear.includes(sanitized)) {
          s.wrong_title = 0;
        }
      }
    }

    // Check per-episode original audio language against each show's origin countries
    const epAudioRows = db
      .prepare(
        `
        SELECT
          season.parent_id AS show_id,
          season.[index] AS season_num,
          group_concat(DISTINCT lower(ms.language)) AS audio_langs
        FROM metadata_items ep
        JOIN metadata_items season ON ep.parent_id = season.id AND season.metadata_type = 3
        JOIN media_items it ON ep.id = it.metadata_item_id
        JOIN media_streams ms ON ms.media_item_id = it.id AND ms.stream_type_id = 2 AND ms.language <> '' AND ms.[index] IS NOT NULL
        WHERE ep.metadata_type = 4
        GROUP BY ep.id
      `
      )
      .all() as unknown as { show_id: number; season_num: number; audio_langs: string | null }[];

    for (const row of epAudioRows) {
      const show = showById.get(row.show_id);
      if (!show || !show.countries || show.is_italian === 1) continue;
      if (isMissingOriginalAudio(show.countries, row.audio_langs, show.title, show.original_title)) {
        show.missing_orig_lang_eps = (show.missing_orig_lang_eps || 0) + 1;
        if (row.season_num !== 0) {
          show.main_missing_orig_lang_eps = (show.main_missing_orig_lang_eps || 0) + 1;
        }
      }
    }

    cachedTvShows = rows;
  }
  return cachedTvShows;
}

export function getTvSeasons(): TvSeasonRow[] {
  if (!cachedTvSeasons) {
    const db = getDb();
    cachedTvSeasons = db.prepare(TV_SEASONS_SQL).all() as unknown as TvSeasonRow[];
  }
  return cachedTvSeasons;
}

const H264_TV_SQL = `
WITH all_eps AS (
  SELECT
    show.id AS show_id,
    count(DISTINCT ep.id) AS total_eps
  FROM metadata_items ep
  JOIN metadata_items season ON ep.parent_id = season.id AND season.metadata_type = 3
  JOIN metadata_items show ON season.parent_id = show.id AND show.metadata_type = 2
  WHERE ep.metadata_type = 4
  GROUP BY show.id
),
h264_eps AS (
  SELECT
    show.id AS show_id,
    show.title,
    show.year,
    count(DISTINCT ep.id) AS h264_eps,
    round(sum(it.size) / 1073741824.0, 2) AS h264_gb,
    round((sum(it.size) / 1073741824.0) / max(count(DISTINCT ep.id), 1), 2) AS avg_ep_gb,
    round((sum(it.size) * 8.0) / max(sum(coalesce(it.duration, 0)) / 1000.0, 1) / 1000000.0, 2) AS avg_mbps,
    max(
      CASE
        WHEN it.width * it.height > 2073600 THEN '4K'
        WHEN it.width * it.height > 921600 THEN 'FHD'
        WHEN it.width * it.height > 518400 THEN 'HD'
        ELSE 'SD'
      END
    ) AS max_resolution,
    min(REPLACE(pa.file, '/home/ale/Media/#TV Shows/', '')) AS sample_file
  FROM metadata_items ep
  JOIN metadata_items season ON ep.parent_id = season.id AND season.metadata_type = 3
  JOIN metadata_items show ON season.parent_id = show.id AND show.metadata_type = 2
  JOIN media_items it ON ep.id = it.metadata_item_id
  LEFT JOIN media_parts pa ON it.id = pa.media_item_id
  WHERE ep.metadata_type = 4 AND lower(it.video_codec) = 'h264'
  GROUP BY show.id
)
SELECT
  h.show_id,
  h.title,
  h.year,
  CASE
    WHEN h.sample_file IS NOT NULL AND instr(h.sample_file, '/') > 0
    THEN substr(h.sample_file, 1, instr(h.sample_file, '/') - 1)
    ELSE NULL
  END AS folder,
  coalesce(a.total_eps, h.h264_eps) AS total_eps,
  h.h264_eps,
  round((h.h264_eps * 100.0) / max(coalesce(a.total_eps, h.h264_eps), 1), 1) AS h264_pct,
  h.h264_gb,
  h.avg_ep_gb,
  h.avg_mbps,
  h.max_resolution
FROM h264_eps h
LEFT JOIN all_eps a ON h.show_id = a.show_id
ORDER BY h.h264_gb DESC
`;

export function getH264TvCandidates(): H264TvCandidate[] {
  if (!cachedH264Tv) {
    const db = getDb();
    cachedH264Tv = db.prepare(H264_TV_SQL).all() as unknown as H264TvCandidate[];
  }
  return cachedH264Tv;
}

export function searchTvEpisodes(opts: {
  q?: string;
  limit?: number;
  offset?: number;
}): { total: number; data: EpisodeRow[] } {
  const db = getDb();
  const q = (opts.q || '').trim().toLowerCase();
  const limit = Math.min(opts.limit || 250, 1000);
  const offset = Math.max(opts.offset || 0, 0);

  const whereClause = q
    ? `AND (lower(show.title) LIKE ? OR lower(ep.title) LIKE ? OR lower(pa.file) LIKE ?)`
    : '';
  const params = q ? [`%${q}%`, `%${q}%`, `%${q}%`] : [];

  const totalRow = db
    .prepare(
      `SELECT count(*) AS cnt
       FROM metadata_items ep
       JOIN metadata_items season ON ep.parent_id = season.id AND season.metadata_type = 3
       JOIN metadata_items show ON season.parent_id = show.id AND show.metadata_type = 2
       JOIN media_items it ON ep.id = it.metadata_item_id
       JOIN media_parts pa ON it.id = pa.media_item_id
       WHERE ep.metadata_type = 4 ${whereClause}`
    )
    .get(...params) as { cnt: number };

  const rows = db
    .prepare(
      `SELECT
         ep.id AS metadata_id,
         show.id AS show_id,
         show.title AS show_title,
         season.[index] AS season_num,
         ep.[index] AS ep_num,
         ep.title,
         REPLACE(pa.file, '/home/ale/Media/#TV Shows/', '') AS file,
         round(it.size / 1073741824.0, 2) AS size_gb,
         coalesce(it.duration, 0) AS duration_ms,
         CASE
           WHEN it.width * it.height > 2073600 THEN '4K'
           WHEN it.width * it.height > 921600 THEN 'FHD'
           WHEN it.width * it.height > 518400 THEN 'HD'
           ELSE 'SD'
         END AS resolution,
         it.video_codec,
         strftime('%d/%m/%Y', ep.added_at, 'unixepoch') AS added_at,
         ep.added_at AS added_at_ts,
         'FALSE' AS check_tracks,
         'FALSE' AS check_missinglang,
         'FALSE' AS check_missingsub,
         0 AS wrong_video,
         0 AS no_it_audio,
         0 AS en_sub_only
       FROM metadata_items ep
       JOIN metadata_items season ON ep.parent_id = season.id AND season.metadata_type = 3
       JOIN metadata_items show ON season.parent_id = show.id AND show.metadata_type = 2
       JOIN media_items it ON ep.id = it.metadata_item_id
       JOIN media_parts pa ON it.id = pa.media_item_id
       WHERE ep.metadata_type = 4 ${whereClause}
       ORDER BY show.title ASC, season.[index] ASC, ep.[index] ASC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset) as unknown as EpisodeRow[];

  return { total: totalRow?.cnt || 0, data: rows };
}

export function getMediaTracks(metadataId: number): MediaStreamRow[] {
  const db = getDb();
  return db
    .prepare(
      `
      SELECT
        ms.[index],
        CASE
          WHEN ms.stream_type_id = 1 THEN 'video'
          WHEN ms.stream_type_id = 2 THEN 'audio'
          ELSE 'subtitle'
        END AS track_type,
        ms.codec,
        CASE WHEN ms.language = '' THEN NULL ELSE lower(ms.language) END AS language,
        ms.forced,
        ms.channels,
        ms.bitrate
      FROM media_streams ms
      JOIN media_items mi ON ms.media_item_id = mi.id
      WHERE mi.metadata_item_id = ? AND ms.[index] IS NOT NULL
      ORDER BY ms.[index] ASC
    `
    )
    .all(metadataId) as unknown as MediaStreamRow[];
}

export function getShowEpisodes(showId: number): EpisodeRow[] {
  const db = getDb();
  return db
    .prepare(
      `
      WITH show_italy AS (
        SELECT max(CASE WHEN tags.tag = 'Italy' THEN 1 ELSE 0 END) AS has_italy
        FROM metadata_items mi
        LEFT JOIN taggings tgs ON mi.id = tgs.metadata_item_id
        LEFT JOIN tags ON tgs.tag_id = tags.id AND tags.tag_type = 8
        WHERE mi.id = ?
      ),
      is_foreign AS (
        SELECT 1 AS foreign_flag FROM show_italy WHERE coalesce(has_italy, 0) = 0
      ),
      ep_base AS (
        SELECT
          ep.id AS metadata_id,
          season.[index] AS season_num,
          ep.[index] AS ep_num,
          ep.title,
          REPLACE(pa.file, '/home/ale/Media/#TV Shows/', '') AS file,
          round(it.size / 1073741824.0, 2) AS size_gb,
          coalesce(it.duration, 0) AS duration_ms,
          CASE
            WHEN it.width * it.height > 2073600 THEN '4K'
            WHEN it.width * it.height > 921600 THEN 'FHD'
            WHEN it.width * it.height > 518400 THEN 'HD'
            ELSE 'SD'
          END AS resolution,
          it.video_codec,
          strftime('%d/%m/%Y', ep.added_at, 'unixepoch') AS added_at,
          ep.added_at AS added_at_ts,
          it.id AS media_item_id
        FROM metadata_items ep
        JOIN metadata_items season ON ep.parent_id = season.id AND season.metadata_type = 3
        JOIN media_items it ON ep.id = it.metadata_item_id
        JOIN media_parts pa ON it.id = pa.media_item_id
        WHERE season.parent_id = ? AND ep.metadata_type = 4
      ),
      ep_tracks AS (
        SELECT
          eb.metadata_id,
          CASE
            WHEN ms.stream_type_id = 1 THEN 'video'
            WHEN ms.stream_type_id = 2 THEN 'audio'
            ELSE 'subtitle'
          END AS track_type,
          CASE WHEN ms.language = '' THEN NULL ELSE lower(ms.language) END AS language,
          ms.forced
        FROM media_streams ms
        JOIN ep_base eb ON ms.media_item_id = eb.media_item_id
        WHERE ms.[index] IS NOT NULL
      ),
      vc AS (
        SELECT metadata_id, count(*) AS v_cnt FROM ep_tracks WHERE track_type = 'video' GROUP BY metadata_id
      ),
      wv AS (
        SELECT eb.metadata_id FROM ep_base eb LEFT JOIN vc ON eb.metadata_id = vc.metadata_id WHERE coalesce(vc.v_cnt, 0) <> 1
      ),
      ep_tc AS (
        SELECT metadata_id, track_type, language, count(*) AS num_tracks
        FROM ep_tracks WHERE forced = 0 AND track_type IN ('audio', 'subtitle')
        GROUP BY metadata_id, track_type, language
      ),
      wt AS (
        SELECT metadata_id FROM ep_tc GROUP BY metadata_id HAVING max(num_tracks) > 1
      ),
      oa AS (
        SELECT metadata_id FROM ep_tracks WHERE track_type = 'audio' GROUP BY metadata_id HAVING count(*) < 2
      ),
      ita AS (
        SELECT DISTINCT metadata_id FROM ep_tracks WHERE track_type = 'audio' AND language IN ('it', 'ita')
      ),
      fa AS (
        SELECT DISTINCT metadata_id FROM ep_tracks WHERE track_type = 'audio' AND language NOT IN ('it', 'ita')
      ),
      si AS (
        SELECT DISTINCT metadata_id FROM ep_tracks WHERE track_type = 'subtitle' AND language IN ('it', 'ita') AND forced = 0
      ),
      sia AS (
        SELECT DISTINCT metadata_id FROM ep_tracks WHERE track_type = 'subtitle' AND language IN ('it', 'ita')
      ),
      se AS (
        SELECT DISTINCT metadata_id FROM ep_tracks WHERE track_type = 'subtitle' AND language IN ('en', 'eng') AND forced = 0
      ),
      ms AS (
        SELECT fa.metadata_id
        FROM fa
        WHERE EXISTS (SELECT 1 FROM is_foreign)
          AND fa.metadata_id NOT IN (SELECT metadata_id FROM si)
      )
      SELECT
        eb.metadata_id,
        eb.season_num,
        eb.ep_num,
        eb.title,
        eb.file,
        eb.size_gb,
        eb.duration_ms,
        eb.resolution,
        eb.video_codec,
        eb.added_at,
        eb.added_at_ts,
        CASE WHEN wt.metadata_id IS NOT NULL THEN 'Wrong tracks' ELSE 'FALSE' END AS check_tracks,
        CASE WHEN oa.metadata_id IS NOT NULL AND EXISTS (SELECT 1 FROM is_foreign) THEN 'Missing lang' ELSE 'FALSE' END AS check_missinglang,
        CASE WHEN ms.metadata_id IS NOT NULL THEN 'Missing sub' ELSE 'FALSE' END AS check_missingsub,
        CASE WHEN wv.metadata_id IS NOT NULL THEN 1 ELSE 0 END AS wrong_video,
        CASE WHEN ita.metadata_id IS NULL THEN 1 ELSE 0 END AS no_it_audio,
        CASE WHEN EXISTS (SELECT 1 FROM is_foreign) AND se.metadata_id IS NOT NULL AND si.metadata_id IS NULL THEN 1 ELSE 0 END AS en_sub_only
      FROM ep_base eb
      LEFT JOIN wv ON eb.metadata_id = wv.metadata_id
      LEFT JOIN wt ON eb.metadata_id = wt.metadata_id
      LEFT JOIN oa ON eb.metadata_id = oa.metadata_id
      LEFT JOIN ita ON eb.metadata_id = ita.metadata_id
      LEFT JOIN ms ON eb.metadata_id = ms.metadata_id
      LEFT JOIN se ON eb.metadata_id = se.metadata_id
      LEFT JOIN si ON eb.metadata_id = si.metadata_id
      ORDER BY eb.season_num ASC, eb.ep_num ASC
    `
    )
    .all(showId, showId) as unknown as EpisodeRow[];
}

export function getShowAnalytics(showId: number): {
  seasons: ShowSeasonAnalytics[];
  languages: string[];
  episodes: EpisodeRow[];
} {
  const db = getDb();
  const episodes = getShowEpisodes(showId);

  // Attach individual stream tracks to each episode in one fast query
  const epStreamRows = db
    .prepare(
      `SELECT
         ep.id AS ep_id,
         ms.[index],
         CASE
           WHEN ms.stream_type_id = 1 THEN 'video'
           WHEN ms.stream_type_id = 2 THEN 'audio'
           ELSE 'subtitle'
         END AS track_type,
         ms.codec,
         CASE WHEN ms.language = '' THEN NULL ELSE lower(ms.language) END AS language,
         ms.forced
       FROM media_streams ms
       JOIN media_items it ON ms.media_item_id = it.id
       JOIN metadata_items ep ON it.metadata_item_id = ep.id AND ep.metadata_type = 4
       JOIN metadata_items season ON ep.parent_id = season.id AND season.metadata_type = 3
       WHERE season.parent_id = ? AND ms.[index] IS NOT NULL
       ORDER BY ep.id ASC, ms.[index] ASC`
    )
    .all(showId) as unknown as (MediaStreamRow & { ep_id: number })[];

  const tracksByEp = new Map<number, MediaStreamRow[]>();
  for (const r of epStreamRows) {
    let arr = tracksByEp.get(r.ep_id);
    if (!arr) {
      arr = [];
      tracksByEp.set(r.ep_id, arr);
    }
    arr.push({
      index: r.index,
      track_type: r.track_type,
      codec: r.codec,
      language: r.language,
      forced: r.forced,
      channels: null,
      bitrate: null,
    });
  }
  for (const ep of episodes) {
    ep.tracks = tracksByEp.get(ep.metadata_id) || [];
  }

  const codecRows = db
    .prepare(
      `SELECT
         season.[index] AS season_num,
         coalesce(it.video_codec, 'unknown') AS codec,
         count(DISTINCT ep.id) AS cnt
       FROM metadata_items ep
       JOIN metadata_items season ON ep.parent_id = season.id AND season.metadata_type = 3
       JOIN media_items it ON ep.id = it.metadata_item_id
       WHERE season.parent_id = ? AND ep.metadata_type = 4
       GROUP BY season.[index], coalesce(it.video_codec, 'unknown')
       ORDER BY season.[index] ASC`
    )
    .all(showId) as { season_num: number; codec: string; cnt: number }[];

  const streamRows = db
    .prepare(
      `SELECT
         season_num,
         track_type,
         lang_norm AS language,
         forced_norm AS forced,
         count(*) AS cnt
       FROM (
         SELECT
           season.[index] AS season_num,
           CASE
             WHEN ms.stream_type_id = 1 THEN 'video'
             WHEN ms.stream_type_id = 2 THEN 'audio'
             ELSE 'subtitle'
           END AS track_type,
           CASE
             WHEN ms.stream_type_id = 1 THEN NULL
             WHEN ms.language = '' THEN NULL
             ELSE lower(ms.language)
           END AS lang_norm,
           CASE WHEN ms.stream_type_id = 1 THEN 0 ELSE ms.forced END AS forced_norm
         FROM media_streams ms
         JOIN media_items it ON ms.media_item_id = it.id
         JOIN metadata_items ep ON it.metadata_item_id = ep.id AND ep.metadata_type = 4
         JOIN metadata_items season ON ep.parent_id = season.id AND season.metadata_type = 3
         WHERE season.parent_id = ? AND ms.[index] IS NOT NULL
       )
       GROUP BY season_num, track_type, lang_norm, forced_norm
       ORDER BY season_num ASC`
    )
    .all(showId) as {
      season_num: number;
      track_type: 'video' | 'audio' | 'subtitle';
      language: string | null;
      forced: number;
      cnt: number;
    }[];

  const seasonMap = new Map<number, ShowSeasonAnalytics>();
  for (const ep of episodes) {
    let s = seasonMap.get(ep.season_num);
    if (!s) {
      s = {
        season_num: ep.season_num,
        episodes: 0,
        size_gb: 0,
        avg_ep_gb: 0,
        duration_ms: 0,
        codecs: {},
        streams: [],
      };
      seasonMap.set(ep.season_num, s);
    }
    s.episodes += 1;
    s.size_gb = Math.round((s.size_gb + ep.size_gb) * 100) / 100;
    s.duration_ms += ep.duration_ms || 0;
  }

  for (const s of seasonMap.values()) {
    s.avg_ep_gb = s.episodes > 0 ? Math.round((s.size_gb / s.episodes) * 100) / 100 : 0;
  }

  for (const c of codecRows) {
    const s = seasonMap.get(c.season_num);
    if (s) s.codecs[c.codec] = c.cnt;
  }

  const langSet = new Set<string>();
  for (const st of streamRows) {
    if (st.track_type !== 'video' && st.language) langSet.add(st.language);
    const s = seasonMap.get(st.season_num);
    if (s) {
      s.streams.push({
        track_type: st.track_type,
        language: st.language,
        forced: st.forced,
        count: st.cnt,
      });
    }
  }

  return {
    seasons: Array.from(seasonMap.values()).sort((a, b) => a.season_num - b.season_num),
    languages: Array.from(langSet).sort(),
    episodes,
  };
}
