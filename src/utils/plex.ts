export function formatDurationCompact(ms: number): string {
  if (!ms || ms <= 0) return '0h';
  const totalMinutes = Math.floor(ms / 60000);
  const totalHours = Math.floor(totalMinutes / 60);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  if (days >= 1) {
    return `${days.toLocaleString()}d ${hours}h`;
  }
  const mins = totalMinutes % 60;
  return `${totalHours}h ${mins}m`;
}

export function formatDurationHours(ms: number): string {
  if (!ms || ms <= 0) return '0 hrs';
  const hours = Math.round(ms / 3600000);
  const years = (hours / 8760).toFixed(2);
  if (hours >= 8760) {
    return `${hours.toLocaleString()} hrs (${years} yrs)`;
  }
  return `${hours.toLocaleString()} hrs`;
}

export function extractServerId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/server\/([a-f0-9]{16,64})/i);
  if (match) return match[1];
  return trimmed;
}

export function buildPlexUrl(metadataId: number, title: string, serverId: string): string {
  const cleanId = serverId.trim();
  if (cleanId) {
    return `https://app.plex.tv/desktop/#!/server/${encodeURIComponent(cleanId)}/details?key=${encodeURIComponent(`/library/metadata/${metadataId}`)}`;
  }
  return `https://app.plex.tv/desktop/#!/search?query=${encodeURIComponent(title)}`;
}
