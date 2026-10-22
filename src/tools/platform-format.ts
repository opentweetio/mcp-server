import type {
  PlatformId,
  PlatformsStatus,
  PostResult,
  RawPlatformsStatus,
} from '../types.js';

export const PLATFORM_LABELS: Record<PlatformId, string> = { x: 'X', bluesky: 'Bluesky', linkedin: 'LinkedIn' };

export function platformLabel(id: string): string {
  return PLATFORM_LABELS[id as PlatformId] ?? id;
}

/**
 * Renders the per-network outcome so an agent can tell a partial success from a
 * clean one without a follow-up read.
 */
export function formatResults(results?: PostResult[]): string {
  if (!results?.length) return '';
  const lines = results.map((r) => {
    const label = platformLabel(r.platform);
    if (r.status === 'published') return `  ${label}: published${r.url ? ` (${r.url})` : ''}`;
    if (r.status === 'skipped') {
      const reason = r.skipReason ?? r.skip_reason;
      return `  ${label}: skipped${reason ? ` (${reason})` : ''}`;
    }
    return `  ${label}: failed${r.error ? ` (${r.error})` : ''}`;
  });
  return `\n\nPer network:\n${lines.join('\n')}`;
}

/**
 * Folds the wire response into the canonical snake_case shape, reading every
 * key under both casings. A missing `usable` falls back to `connected` rather
 * than to false, so an older server that does not send it still reports a
 * working network as working.
 */
export function normalizePlatforms(raw: RawPlatformsStatus): PlatformsStatus {
  return {
    auto_cross_post: raw.auto_cross_post ?? raw.autoCrossPost ?? false,
    default_targets: raw.default_targets ?? raw.defaultTargets ?? [],
    deliverable_targets: raw.deliverable_targets ?? raw.deliverableTargets ?? [],
    platforms: (raw.platforms ?? []).map((p) => {
      const connected = p.connected ?? false;
      const l = p.limits;
      return {
        platform: p.platform,
        label: p.label,
        connected,
        usable: p.usable ?? connected,
        needs_reconnect: p.needs_reconnect ?? p.needsReconnect ?? false,
        accounts: (p.accounts ?? []).map((a) => ({
          account_id: a.account_id ?? a.accountId ?? '',
          handle: a.handle ?? '',
          display_name: a.display_name ?? a.displayName,
          is_primary: a.is_primary ?? a.isPrimary ?? false,
          disconnected: a.disconnected ?? false,
        })),
        limits: l
          ? {
              max_text_length: l.max_text_length ?? l.maxTextLength,
              text_unit: l.text_unit ?? l.textUnit,
              max_images: l.max_images ?? l.maxImages,
              max_videos: l.max_videos ?? l.maxVideos,
              max_thread_parts: l.max_thread_parts ?? l.maxThreadParts,
            }
          : undefined,
      };
    }),
  };
}
