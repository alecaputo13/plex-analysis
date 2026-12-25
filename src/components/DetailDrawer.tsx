import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { EpisodeRow, MediaStreamRow, MovieRow, TvShowRow } from '../types';
import { formatCodec } from '../utils/codec';
import { isMovieWrongCollection, isMovieWrongTitle, parseMovieFileParts } from '../utils/diagnostics';

interface MovieDrawerProps {
  movie: MovieRow;
  onClose: () => void;
}

export const MovieDetailDrawer: React.FC<MovieDrawerProps> = ({ movie, onClose }) => {
  const [tracks, setTracks] = useState<MediaStreamRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`/api/media/${movie.metadata_id}/tracks`)
      .then((r) => r.json())
      .then((res) => {
        if (active) setTracks(res.data || []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [movie.metadata_id]);

  const checks = [
    { label: 'Tracks', ok: movie.check_tracks === 'FALSE', badText: 'Wrong tracks' },
    { label: 'Language', ok: movie.check_missinglang === 'FALSE', badText: 'Missing lang' },
    { label: 'Italian Sub', ok: movie.check_missingsub === 'FALSE', badText: 'Missing sub' },
    { label: 'Filename Title', ok: !isMovieWrongTitle(movie), badText: `Mismatch (${parseMovieFileParts(movie).fileTitle || '—'})` },
    { label: 'Filename Year', ok: movie.check_year === 'TRUE', badText: `Mismatch (${movie.file_year ?? '—'})` },
    {
      label: 'Collection Folder',
      ok: !isMovieWrongCollection(movie),
      badText: `Mismatch (${parseMovieFileParts(movie).fileCollection ?? '—'})`,
    },
  ];

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div>
            <h2 className="drawer-title">
              {movie.title} {movie.year ? `(${movie.year})` : ''}
            </h2>
            <p className="drawer-subtitle">{movie.file}</p>
          </div>
          <button type="button" className="drawer-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="drawer-body">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, fontSize: 12.5 }}>
            <div>
              <strong style={{ color: '#6b7280', display: 'block', fontSize: 11 }}>COLLECTION</strong>
              {movie.collection || '—'}
            </div>
            <div>
              <strong style={{ color: '#6b7280', display: 'block', fontSize: 11 }}>QUALITY / CODEC</strong>
              {movie.resolution} · {formatCodec(movie.video_codec)} ({movie.container || '—'})
            </div>
            <div>
              <strong style={{ color: '#6b7280', display: 'block', fontSize: 11 }}>SIZE / LENGTH</strong>
              {movie.size_gb.toFixed(2)} GB · {movie.length || '—'}
            </div>
          </div>

          <div>
            <h3 className="drawer-section-title">Validation Checks</h3>
            <div className="check-grid">
              {checks.map((c) => (
                <span key={c.label} className={`check-chip ${c.ok ? 'ok' : 'bad'}`}>
                  {c.label}: {c.ok ? 'OK' : c.badText}
                </span>
              ))}
            </div>
          </div>

          <div>
            <h3 className="drawer-section-title">Media Streams ({tracks.length})</h3>
            {loading ? (
              <p style={{ fontSize: 13, color: '#6b7280' }}>Loading streams...</p>
            ) : (
              <table className="mini-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Type</th>
                    <th>Codec</th>
                    <th>Language</th>
                    <th>Forced</th>
                    <th>Channels</th>
                  </tr>
                </thead>
                <tbody>
                  {tracks.map((t) => (
                    <tr key={`${t.index}-${t.track_type}`}>
                      <td>{t.index}</td>
                      <td style={{ textTransform: 'capitalize', fontWeight: 600 }}>{t.track_type}</td>
                      <td>{formatCodec(t.codec)}</td>
                      <td>{t.language || <span style={{ color: '#9ca3af' }}>null</span>}</td>
                      <td>{t.forced ? 'Yes' : 'No'}</td>
                      <td style={{ color: '#6b7280' }}>{t.channels ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

interface ShowDrawerProps {
  show: TvShowRow;
  onClose: () => void;
}

export const TvShowDetailDrawer: React.FC<ShowDrawerProps> = ({ show, onClose }) => {
  const [episodes, setEpisodes] = useState<EpisodeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [expandedEpId, setExpandedEpId] = useState<number | null>(null);
  const [epTracks, setEpTracks] = useState<MediaStreamRow[]>([]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`/api/tv-shows/${show.metadata_id}/episodes`)
      .then((r) => r.json())
      .then((res) => {
        if (active) setEpisodes(res.data || []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [show.metadata_id]);

  function toggleEpisodeTracks(epId: number) {
    if (expandedEpId === epId) {
      setExpandedEpId(null);
      return;
    }
    setExpandedEpId(epId);
    setEpTracks([]);
    fetch(`/api/media/${epId}/tracks`)
      .then((r) => r.json())
      .then((res) => setEpTracks(res.data || []));
  }

  const displayed = onlyIssues
    ? episodes.filter(
        (e) =>
          e.check_tracks !== 'FALSE' ||
          e.check_missinglang !== 'FALSE' ||
          e.check_missingsub !== 'FALSE'
      )
    : episodes;

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div>
            <h2 className="drawer-title">
              {show.title} {show.year ? `(${show.year})` : ''}
            </h2>
            <p className="drawer-subtitle">
              {show.seasons} Seasons · {show.episodes} Episodes · {show.size_gb.toFixed(2)} GB
              {show.folder ? ` · ${show.folder}` : ''}
            </p>
          </div>
          <button type="button" className="drawer-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="drawer-body">
          <div className="check-grid">
            <span className={`check-chip ${show.wrong_tracks_eps === 0 ? 'ok' : 'bad'}`}>
              Wrong tracks: {show.wrong_tracks_eps} eps
            </span>
            <span className={`check-chip ${show.missing_lang_eps === 0 ? 'ok' : 'bad'}`}>
              Missing lang: {show.missing_lang_eps} eps
            </span>
            <span className={`check-chip ${show.missing_sub_eps === 0 ? 'ok' : 'bad'}`}>
              Missing sub: {show.missing_sub_eps} eps
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <h3 className="drawer-section-title" style={{ margin: 0 }}>
              Episodes ({displayed.length})
            </h3>
            <label style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={onlyIssues}
                onChange={(e) => setOnlyIssues(e.target.checked)}
              />
              Only show episodes with track issues
            </label>
          </div>

          {loading ? (
            <p style={{ fontSize: 13, color: '#6b7280' }}>Loading episodes...</p>
          ) : (
            <table className="mini-table">
              <thead>
                <tr>
                  <th>Ep</th>
                  <th>Title</th>
                  <th>Size</th>
                  <th>Quality</th>
                  <th>Issues</th>
                </tr>
              </thead>
              <tbody>
                {displayed.map((ep) => {
                  const issues = [
                    ep.check_tracks !== 'FALSE' ? 'Wrong tracks' : null,
                    ep.check_missinglang !== 'FALSE' ? 'Missing lang' : null,
                    ep.check_missingsub !== 'FALSE' ? 'Missing sub' : null,
                  ].filter(Boolean);
                  const isExpanded = expandedEpId === ep.metadata_id;

                  return (
                    <React.Fragment key={ep.metadata_id}>
                      <tr
                        style={{ cursor: 'pointer', background: isExpanded ? '#f5f7ff' : undefined }}
                        onClick={() => toggleEpisodeTracks(ep.metadata_id)}
                      >
                        <td style={{ fontWeight: 600 }}>
                          S{String(ep.season_num).padStart(2, '0')}E{String(ep.ep_num).padStart(2, '0')}
                        </td>
                        <td>{ep.title}</td>
                        <td>{ep.size_gb.toFixed(2)} GB</td>
                        <td>
                          {ep.resolution} · {formatCodec(ep.video_codec)}
                        </td>
                        <td style={{ color: issues.length ? '#dc2626' : '#059669', fontWeight: 600 }}>
                          {issues.length ? issues.join(', ') : 'OK'}
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr>
                          <td colSpan={5} style={{ background: '#f8fafc', padding: '8px 12px' }}>
                            <div style={{ fontSize: 11, color: '#64748b', marginBottom: 6 }}>{ep.file}</div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                              {epTracks.map((t) => (
                                <span
                                  key={`${t.index}-${t.track_type}`}
                                  style={{
                                    fontSize: 11,
                                    padding: '2px 7px',
                                    borderRadius: 4,
                                    background: '#e2e8f0',
                                    color: '#1e293b',
                                  }}
                                >
                                  #{t.index} {t.track_type}: {formatCodec(t.codec)} ({t.language || 'null'}
                                  {t.forced ? ', forced' : ''})
                                </span>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
