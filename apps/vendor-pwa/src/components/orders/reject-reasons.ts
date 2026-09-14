/**
 * The five reasons `vendor_reject_order` accepts (care build, contract §3),
 * with the words a stall owner reads beside each one.
 *
 * This lives in its own client-safe module rather than beside the action that
 * uses it. A `'use server'` file may only export async functions: Next replaces
 * every other export with a server reference, so a plain array exported from
 * `orders/_lib/actions.ts` reaches the browser as something whose `.map` is not
 * a function, and the drawer throws on first render. It typechecks either way,
 * which is what makes it worth a file of its own — see
 * `docs/care-build/04-FINDINGS.md`.
 *
 * The RPC validates the same five and raises `bad_reason` for anything else, so
 * this list and the sheet the vendor taps have to stay in step.
 */
export const REJECT_REASONS = [
  'out_of_stock',
  'closed',
  'too_busy',
  'cannot_deliver_there',
  'other',
] as const;

export type RejectReason = (typeof REJECT_REASONS)[number];

export const REJECT_REASON_COPY: Record<RejectReason, { label: string; hint: string }> = {
  out_of_stock: {
    label: 'I have run out',
    hint: 'An item on this order has finished for today.',
  },
  closed: {
    label: 'I am closing',
    hint: 'The stall is shutting before this order could be ready.',
  },
  too_busy: {
    label: 'Too busy to cook it',
    hint: 'There is more work here than can be finished in time.',
  },
  cannot_deliver_there: {
    label: 'I cannot serve that place',
    hint: 'The drop-off is too far, or somewhere you do not send orders.',
  },
  other: {
    label: 'Something else',
    hint: 'A reason that is not on this list. Tell Errand support afterwards.',
  },
};

/**
 * Whether this order can still be turned down. Mirrors the RPC's own guard:
 * the stall has accepted it, it is paid, and the runner has not collected it.
 *
 * `picked_up` is absent rather than excluded because no order ever holds it —
 * `runner_confirm_pickup` writes `en_route` directly (`04-FINDINGS.md`, DB
 * agent, point 4) — and both are outside this list either way.
 */
const REJECTABLE: ReadonlySet<string> = new Set([
  'vendor_accepted',
  'preparing',
  'ready_for_pickup',
  'runner_offered',
  'runner_accepted',
]);

export function canReject(status: string | null | undefined): boolean {
  return REJECTABLE.has(status ?? '');
}
