import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import {
  getDbMeta,
  getMovies,
  getTvShows,
  getTvSeasons,
  searchTvEpisodes,
  getMediaTracks,
  getShowEpisodes,
  getShowAnalytics,
  getH264TvCandidates,
} from './db.ts';

const app = express();
const PORT = Number(process.env.PORT || 3001);
const PLEX_LINK_FILE = path.resolve(process.cwd(), 'plex-server.json');

app.use(cors());
app.use(express.json());

app.get('/api/plex-link', (_req, res) => {
  try {
    if (fs.existsSync(PLEX_LINK_FILE)) {
      const raw = JSON.parse(fs.readFileSync(PLEX_LINK_FILE, 'utf8'));
      res.json({ serverId: typeof raw.serverId === 'string' ? raw.serverId : '' });
      return;
    }
    res.json({ serverId: '' });
  } catch {
    res.json({ serverId: '' });
  }
});

app.post('/api/plex-link', (req, res) => {
  try {
    const serverId = typeof req.body?.serverId === 'string' ? req.body.serverId.trim() : '';
    fs.writeFileSync(PLEX_LINK_FILE, JSON.stringify({ serverId }, null, 2), 'utf8');
    res.json({ serverId });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

app.get('/api/meta', (_req, res) => {
  try {
    res.json(getDbMeta());
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

app.get('/api/movies', (_req, res) => {
  try {
    const movies = getMovies();
    res.json({ count: movies.length, data: movies });
  } catch (err) {
    console.error('Error fetching movies:', err);
    res.status(500).json({ error: String(err) });
  }
});

app.get('/api/tv-shows', (_req, res) => {
  try {
    const shows = getTvShows();
    res.json({ count: shows.length, data: shows });
  } catch (err) {
    console.error('Error fetching TV shows:', err);
    res.status(500).json({ error: String(err) });
  }
});

app.get('/api/tv-seasons', (_req, res) => {
  try {
    const seasons = getTvSeasons();
    res.json({ count: seasons.length, data: seasons });
  } catch (err) {
    console.error('Error fetching TV seasons:', err);
    res.status(500).json({ error: String(err) });
  }
});

app.get('/api/tv-episodes', (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const limit = Number(req.query.limit || 250);
    const offset = Number(req.query.offset || 0);
    res.json(searchTvEpisodes({ q, limit, offset }));
  } catch (err) {
    console.error('Error searching TV episodes:', err);
    res.status(500).json({ error: String(err) });
  }
});

app.get('/api/media/:id/tracks', (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid media ID' });
      return;
    }
    const tracks = getMediaTracks(id);
    res.json({ data: tracks });
  } catch (err) {
    console.error('Error fetching tracks:', err);
    res.status(500).json({ error: String(err) });
  }
});

app.get('/api/tv-shows/:id/episodes', (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid show ID' });
      return;
    }
    const episodes = getShowEpisodes(id);
    res.json({ data: episodes });
  } catch (err) {
    console.error('Error fetching episodes:', err);
    res.status(500).json({ error: String(err) });
  }
});

app.get('/api/tv-shows/:id/analytics', (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid show ID' });
      return;
    }
    res.json(getShowAnalytics(id));
  } catch (err) {
    console.error('Error fetching show analytics:', err);
    res.status(500).json({ error: String(err) });
  }
});

app.get('/api/h264-candidates', (_req, res) => {
  try {
    const tv = getH264TvCandidates();
    res.json({ count: tv.length, data: tv });
  } catch (err) {
    console.error('Error fetching H.264 candidates:', err);
    res.status(500).json({ error: String(err) });
  }
});

const distDir = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(
    '/assets',
    express.static(path.join(distDir, 'assets'), {
      maxAge: '1y',
      immutable: true,
      fallthrough: false,
    })
  );
  app.use(
    express.static(distDir, {
      index: false,
    })
  );
  app.get('/{*splat}', (req, res) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/assets/')) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`Plex Analytics API listening on http://localhost:${PORT}`);
  setTimeout(() => {
    const t0 = Date.now();
    const m = getMovies();
    const t = getTvShows();
    const s = getTvSeasons();
    console.log(`Warmed cache: ${m.length} movies, ${t.length} TV shows, ${s.length} seasons in ${Date.now() - t0}ms`);
  }, 50);
});
