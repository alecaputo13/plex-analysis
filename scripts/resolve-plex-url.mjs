const token = process.env.PLEX_TOKEN || '';
const fallbackUrl = (process.env.PLEX_FALLBACK_URL || '').replace(/\/+$/, '');

async function resolvePlexUrl() {
  if (!token) {
    throw new Error('PLEX_TOKEN environment variable is required');
  }

  try {
    const res = await fetch(
      'https://plex.tv/api/v2/resources?includeHttps=1&includeRelay=0',
      {
        headers: {
          Accept: 'application/json',
          'X-Plex-Token': token,
          'X-Plex-Client-Identifier': 'plex-analytics-github-actions',
          'X-Plex-Product': 'Plex Analytics',
        },
        signal: AbortSignal.timeout(15_000),
      }
    );

    if (res.ok) {
      const resources = await res.json();
      if (Array.isArray(resources)) {
        const servers = resources.filter(
          (r) =>
            typeof r?.provides === 'string' &&
            r.provides.split(',').includes('server') &&
            r.owned !== false
        );

        for (const srv of servers) {
          const conns = Array.isArray(srv.connections) ? srv.connections : [];
          // Prefer remote (non-local, non-relay) HTTPS plex.direct connection
          const best =
            conns.find((c) => !c.local && !c.relay && c.protocol === 'https' && c.uri) ||
            conns.find((c) => !c.local && c.protocol === 'https' && c.uri) ||
            conns.find((c) => c.protocol === 'https' && c.uri);

          if (best?.uri) {
            process.stdout.write(best.uri.replace(/\/+$/, ''));
            return;
          }
        }
      }
    }
  } catch (err) {
    console.error('Plex resource discovery failed, using fallback URL:', err?.message || err);
  }

  if (fallbackUrl) {
    process.stdout.write(fallbackUrl);
    return;
  }

  throw new Error('Could not resolve a live Plex server URL and no PLEX_FALLBACK_URL is set');
}

resolvePlexUrl().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
