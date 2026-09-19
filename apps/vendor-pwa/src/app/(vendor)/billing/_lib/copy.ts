/**
 * Plain-words copy for `vendor_billing_state` (see `vendor_billing_resolve`,
 * supabase/migrations/20260908000007_billing_mode_follows_subscription.sql).
 *
 *   mode = override.mode ?? 'subscription' (any subscription row exists) ?? default_mode
 *   fee_pct/fee_source: exempt → 0 · custom_pct override → override rate · a live plan's own
 *     commission_pct while trialing/active/past_due → 'plan' · vendors.commission_pct → 'vendor'
 *     · else the platform default.
 *   status is EFFECTIVE, already accounting for the grace window: `past_due` = within grace
 *   (not lapsed, nothing locked yet), `expired` = grace has passed (lapsed = true, branding /
 *   analytics / priority dispatch / featured listing lock).
 */
import type { Database } from '@errand/db-types';
import { featureListSentence } from '@/lib/entitlements';

export type BillingStateRow = Database['public']['Views']['vendor_billing_state']['Row'];

export function trimPct(n: number | null | undefined): string {
  if (n == null) return '—';
  const rounded = Math.round(n * 100) / 100;
  return `${rounded}`;
}

export interface ModeCopy {
  title: string;
  body: string;
}

/** The headline explanation of how this stall is billed today. */
export function describeBillingMode(b: BillingStateRow): ModeCopy {
  const fee = b.fee_pct != null ? `${trimPct(b.fee_pct)}%` : null;

  if (b.mode === 'exempt' || b.exempt) {
    return {
      title: 'No commission — exempt',
      body: 'Errand support has waived the per-order commission for your stall. Every order delivered from now on pays you the full amount, minus nothing.',
    };
  }
  if (b.mode === 'custom_pct') {
    return {
      title: `Custom rate — ${fee ?? '—'} per order`,
      body: 'Errand support arranged this rate for your stall instead of the standard platform percentage. It is the rate charged on every order delivered from now on.',
    };
  }
  if (b.mode === 'subscription') {
    return {
      title: b.plan_name ? `${b.plan_name} plan` : 'Subscription plan',
      body: fee
        ? `Plus ${fee} commission on each order delivered from now on, on top of your subscription.`
        : 'No extra commission on top of your subscription.',
    };
  }
  // platform_pct — the default when a stall has no plan and no override.
  return {
    title: `Platform percentage — ${fee ?? '—'} per order`,
    body: 'No monthly subscription. Errand takes this percentage from each order it delivers for you; the rest is paid into your wallet as soon as it is delivered.',
  };
}

export interface LockLists {
  /** `billing.locked_features_when_lapsed`. */
  whenLapsed: readonly string[];
  /** `billing.locked_features_on_platform_pct`. */
  onPlatformPct: readonly string[];
}

/**
 * What the status badge + a short sentence about period end / grace / renewal
 * say. The two lists of paused features are the admin's settings, passed in by
 * the page (W4) — never the four words this file used to carry.
 */
export function describeStatus(b: BillingStateRow, locked: LockLists): { sentence: string | null } {
  if (b.mode !== 'subscription' || !b.status || b.status === 'none') return { sentence: null };
  switch (b.status) {
    case 'trialing':
      return {
        sentence: b.current_period_end
          ? `Your trial ends and billing starts on ${new Date(b.current_period_end).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })}.`
          : 'Your trial is active.',
      };
    case 'active': {
      if (!b.current_period_end) return { sentence: 'Active.' };
      const day = new Date(b.current_period_end).toLocaleDateString('en-NG', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
      // A scheduled cancel keeps every feature until the paid period ends,
      // so say when it ends rather than that it renews.
      return {
        sentence: b.cancel_at_period_end
          ? `Ends on ${day} — it will not renew. You keep every feature until then.`
          : `Renews on ${day}.`,
      };
    }
    case 'past_due':
      return {
        sentence: b.grace_ends_at
          ? `Your last payment did not go through. You have until ${new Date(b.grace_ends_at).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })} to fix it before features pause.`
          : 'Your last payment did not go through.',
      };
    case 'expired': {
      const paused = featureListSentence(locked.whenLapsed);
      return {
        sentence: paused
          ? `Your subscription has lapsed. ${paused} are paused until you renew — nothing has been deleted.`
          : 'Your subscription has lapsed. Nothing has been deleted.',
      };
    }
    case 'cancelled':
      // By the time the resolver says `cancelled` the plan is over either way:
      // an immediate cancel ends it at once, and a scheduled one only reads as
      // cancelled once the paid period has passed. So `current_period_end` is
      // not a date the vendor still has — never promise it here.
      const locked_now = featureListSentence(locked.onPlatformPct);
      return {
        sentence: locked_now
          ? `Cancelled. ${locked_now} are locked, and your stall is on the platform percentage. Pick a plan below to unlock them again.`
          : 'Cancelled. Your stall is on the platform percentage. Pick a plan below.',
      };
    case 'suspended':
      return { sentence: 'Suspended by Errand support. Contact support to find out why.' };
    default:
      return { sentence: null };
  }
}

export interface PaymentStatusMeta {
  label: string;
  tone: 'good' | 'warn' | 'danger' | 'neutral';
}

/** `subscription_payments.status` is a plain check constraint, not a generated enum. */
export function paymentStatusMeta(status: string | null): PaymentStatusMeta {
  switch (status) {
    case 'paid':
      return { label: 'Paid', tone: 'good' };
    case 'pending':
      return { label: 'Pending', tone: 'warn' };
    case 'failed':
      return { label: 'Failed', tone: 'danger' };
    default:
      return { label: status ?? '—', tone: 'neutral' };
  }
}
