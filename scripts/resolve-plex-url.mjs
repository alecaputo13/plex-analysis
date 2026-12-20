const token = process.env.PLEX_TOKEN || '';
const fallbackUrl = (process.env.PLEX_FALLBACK_URL || '').replace(/\/+$/, '');

async function isReachable(baseUrl) {
  try {
    const res = await fetch(`${baseUrl}/identity`, {
      headers: { 'X-Plex-Token': token },
      signal: AbortSignal.timeout(8_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function resolvePlexUrl() {
  if (!token) {
    throw new Error('PLEX_TOKEN environment variable is required');
  }

  const candidates = [];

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
          // Sort remote non-relay HTTPS IPv4 connections first
          const ranked = conns
            .filter((c) => !c.local && c.protocol === 'https' && c.uri)
            .sort((a, b) => {
              const aRelay = a.relay ? 1 : 0;
              const bRelay = b.relay ? 1 : 0;
              if (aRelay !== bRelay) return aRelay - bRelay;
              const aV6 = a.IPv6 ? 1 : 0;
              const bV6 = b.IPv6 ? 1 : 0;
              return aV6 - bV6;
            });

          for (const c of ranked) {
            const uri = c.uri.replace(/\/+$/, '');
            if (!candidates.includes(uri)) candidates.push(uri);
          }
        }
      }
    }
  } catch (err) {
    console.error('Plex resource discovery failed, using fallback URL:', err?.message || err);
  }

  if (fallbackUrl && !candidates.includes(fallbackUrl)) {
    candidates.push(fallbackUrl);
  }

  for (const uri of candidates) {
    if (await isReachable(uri)) {
      process.stdout.write(uri);
      return;
    }
  }

  // If none responded to /identity, still output first candidate so curl reports the exact error
  if (candidates.length > 0) {
    process.stdout.write(candidates[0]);
    return;
  }

  throw new Error('Could not resolve a live Plex server URL and no PLEX_FALLBACK_URL is set');
}

resolvePlexUrl().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
