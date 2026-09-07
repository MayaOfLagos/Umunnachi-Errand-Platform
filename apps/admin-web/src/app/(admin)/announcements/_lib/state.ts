import type { StatusTone } from '@/lib/status';

/**
 * `admin_announcements.state` is computed in SQL from `is_active` + the start/end window —
 * not a Postgres enum, so it gets its own small map here instead of `lib/status.ts`.
 */
export const ANNOUNCEMENT_STATE: Record<string, { label: string; tone: StatusTone }> = {
  inactive: { label: 'Inactive', tone: 'outline' },
  scheduled: { label: 'Scheduled', tone: 'secondary' },
  live: { label: 'Live', tone: 'success' },
  ended: { label: 'Ended', tone: 'outline' },
};

export function announcementStateMeta(state: string | null | undefined) {
  if (!state) return { label: '—', tone: 'outline' as StatusTone };
  return ANNOUNCEMENT_STATE[state] ?? { label: state, tone: 'outline' as StatusTone };
}

export const ANNOUNCEMENT_STATE_OPTIONS = Object.entries(ANNOUNCEMENT_STATE).map(
  ([value, meta]) => ({ value, label: meta.label, tone: meta.tone }),
);
