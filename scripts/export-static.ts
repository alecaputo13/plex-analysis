import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  getDbMeta,
  getH264TvCandidates,
  getMovies,
  getShowAnalytics,
  getTvSeasons,
  getTvShows,
  MediaStreamRow,
} from '../server/db.ts';

const DB_PATH = process.env.PLEX_DB_PATH || 'C:\\Users\\Alessandro\\Desktop\\plex';
const OUT_DIR = path.resolve(process.cwd(), 'public', 'data');
const SHOWS_DIR = path.join(OUT_DIR, 'shows');
const BUCKETS = 32;

function ensureDir(dir: string) {
  fs.mkdirSync(dir, { recursive: true });
}

function writeJson(filePath: string, data: unknown) {
  fs.writeFileSync(filePath, JSON.stringify(data));
}

function main() {
  const t0 = Date.now();
  console.log('Exporting Plex analytics to static JSON...');
  ensureDir(SHOWS_DIR);

  const meta = getDbMeta();
  const movies = getMovies();
  const tvShows = getTvShows();
  const tvSeasons = getTvSeasons();
  const h264Tv = getH264TvCandidates();

  writeJson(path.join(OUT_DIR, 'meta.json'), meta);
  writeJson(path.join(OUT_DIR, 'movies.json'), { count: movies.length, data: movies });
  writeJson(path.join(OUT_DIR, 'tv-shows.json'), { count: tvShows.length, data: tvShows });
  writeJson(path.join(OUT_DIR, 'tv-seasons.json'), { count: tvSeasons.length, data: tvSeasons });
  writeJson(path.join(OUT_DIR, 'h264-candidates.json'), { count: h264Tv.length, data: h264Tv });

  // Export all movie tracks in a single fast query, bucketed into 8 files
  const db = new DatabaseSync(DB_PATH, { readOnly: true });
  const movieTrackRows = db
    .prepare(
      `SELECT
         mi.metadata_item_id AS id,
         ms.[index],
         CASE
           WHEN ms.stream_type_id = 1 THEN 'video'
           WHEN ms.stream_type_id = 2 THEN 'audio'
           ELSE 'subtitle'
         END AS track_type,
         ms.codec,
         CASE WHEN ms.language = '' THEN NULL ELSE lower(ms.language) END AS language,
         ms.forced,
         ms.channels
       FROM media_streams ms
       JOIN media_items mi ON ms.media_item_id = mi.id
       JOIN metadata_items mt ON mi.metadata_item_id = mt.id AND mt.metadata_type = 1
       ORDER BY mi.metadata_item_id ASC, ms.[index] ASC`
    )
    .all() as (MediaStreamRow & { id: number })[];

  const movieTrackBuckets: Record<number, MediaStreamRow[]>[] = Array.from({ length: 8 }, () => ({}));
  for (const row of movieTrackRows) {
    const b = row.id % 8;
    if (!movieTrackBuckets[b][row.id]) movieTrackBuckets[b][row.id] = [];
    movieTrackBuckets[b][row.id].push({
      index: row.index,
      track_type: row.track_type,
      codec: row.codec,
      language: row.language,
      forced: row.forced,
      channels: row.channels,
      bitrate: null,
    });
  }
  const tracksDir = path.join(OUT_DIR, 'movie-tracks');
  ensureDir(tracksDir);
  for (let i = 0; i < 8; i++) {
    writeJson(path.join(tracksDir, `bucket-${i}.json`), movieTrackBuckets[i]);
  }

  // Export show analytics (seasons + episodes) into 32 buckets by show_id % 32
  const showBuckets: Record<number, ReturnType<typeof getShowAnalytics>>[] = Array.from(
    { length: BUCKETS },
    () => ({})
  );
  for (const show of tvShows) {
    const b = show.metadata_id % BUCKETS;
    showBuckets[b][show.metadata_id] = getShowAnalytics(show.metadata_id);
  }
  for (let i = 0; i < BUCKETS; i++) {
    writeJson(path.join(SHOWS_DIR, `bucket-${i}.json`), showBuckets[i]);
  }

  // Calculate total size
  let totalBytes = 0;
  let maxFileBytes = 0;
  let maxFileName = '';
  function walk(dir: string) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else {
        const sz = fs.statSync(full).size;
        totalBytes += sz;
        if (sz > maxFileBytes) {
          maxFileBytes = sz;
          maxFileName = path.relative(OUT_DIR, full);
        }
      }
    }
  }
  walk(OUT_DIR);

  console.log(
    `Export complete in ${((Date.now() - t0) / 1000).toFixed(1)}s: ` +
      `${movies.length} movies, ${tvShows.length} shows, ${tvSeasons.length} seasons.`
  );
  console.log(
    `Total size: ${(totalBytes / 1048576).toFixed(2)} MB | Largest file: ${maxFileName} (${(maxFileBytes / 1048576).toFixed(2)} MB)`
  );
}

main();
