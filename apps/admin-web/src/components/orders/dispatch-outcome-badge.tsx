import { StatusBadge } from '@/components/admin/status-badge';
import { dispatchOutcomeMeta } from './dispatch-outcomes';

/** `dispatch_events.outcome` as a badge, with the explanation in its tooltip. */
export function DispatchOutcomeBadge({ outcome }: { outcome: string | null | undefined }) {
  const meta = dispatchOutcomeMeta(outcome);
  return (
    <StatusBadge tone={meta.tone} title={meta.hint}>
      {meta.label}
    </StatusBadge>
  );
}
