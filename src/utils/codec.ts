/**
 * Normalize video codec names for consistent UI display:
 * - hevc / h265 / h.265 -> H265
 * - h264 / h.264 / avc -> H264
 * - av1 / vp9 / mpeg4 -> uppercase
 * - mixed -> Mixed
 * Audio/subtitle codecs (aac, ac3, srt, etc.) pass through unchanged.
 */
export function formatCodec(codec: string | null | undefined): string {
  if (!codec) return '—';
  const trimmed = codec.trim();
  if (!trimmed || trimmed === '—') return '—';
  const lower = trimmed.toLowerCase();
  if (lower === 'hevc' || lower === 'h265' || lower === 'h.265') return 'H265';
  if (lower === 'h264' || lower === 'h.264' || lower === 'avc') return 'H264';
  if (lower === 'av1') return 'AV1';
  if (lower === 'vp9') return 'VP9';
  if (lower === 'mpeg4') return 'MPEG4';
  if (lower === 'mixed') return 'Mixed';
  return trimmed;
}

export function codecBadgeClass(codec: string | null | undefined): string {
  switch ((codec || '').toLowerCase()) {
    case 'hevc':
    case 'h265':
    case 'h.265':
      return 'badge-codec c-hevc';
    case 'h264':
    case 'h.264':
    case 'avc':
      return 'badge-codec c-h264';
    case 'vp9':
      return 'badge-codec c-vp9';
    case 'av1':
      return 'badge-codec c-av1';
    case 'mixed':
      return 'badge-codec c-mixed';
    default:
      return 'badge-codec c-other';
  }
}
