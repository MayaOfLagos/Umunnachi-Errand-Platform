/**
 * The exact phrase written to `payouts.failure_reason` when `PAYSTACK_SECRET_KEY` is absent.
 * Shared by the server action that writes it and the table that explains it, so the two can
 * never drift apart. Lives outside `actions.ts` because a `'use server'` module may only
 * export async functions.
 */
export const NOT_CONFIGURED_REASON = 'provider not configured';
