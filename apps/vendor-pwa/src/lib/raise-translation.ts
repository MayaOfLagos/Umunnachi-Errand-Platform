/**
 * Vendor RPCs raise `P0001` with a snake_case code as the message and, for some,
 * `details` (current status, suspension reason, lock reason) and `hint` (feature key)
 * — see Obi's FINDINGS entry. Translate to sentences the vendor can act on; unknown
 * codes are humanised rather than leaked raw. Client-safe (no server imports).
 */
import type { ActionErrorCode, PostgrestLike } from '@/lib/actions-types';
import { FEATURE_KEYS, lockCopy, type FeatureKey, type LockReason } from '@/lib/entitlements';
import { humanize } from '@/lib/status';

const RAISE_MESSAGES: Record<string, string | ((e: PostgrestLike) => string)> = {
  wrong_state: (e) =>
    e.details
      ? `That can't be done while it is ${humanize(e.details).toLowerCase()}.`
      : "That can't be done from its current state.",
  reason_required: 'Add a reason first.',
  note_required: 'Add a note first.',
  vendor_suspended: (e) =>
    e.details
      ? `Your stall is suspended (${e.details}). Talk to Errand support.`
      : 'Your stall is suspended. Talk to Errand support.',
  // `vendor_set_open` refuses a stall at `pending_review` before it looks at
  // KYC at all, so this sentence has to be true whether the documents are
  // approved or not: either way the stall is not visible yet, and only Errand
  // can make it so (F2).
  vendor_pending_review:
    'Errand has not made your stall visible to customers yet. You can open it as soon as they do.',
  // `vendor_set_open(true)` and `admin_set_vendor_status('open')`: the stall is
  // visible but its Know Your Vendor details are not approved (F1). `details`
  // carries that KYC status.
  kyc_not_approved: (e) =>
    e.details === 'changes_requested'
      ? 'Errand sent your details back for a change. Update them in Onboarding and send them again; you can open the stall once they are approved.'
      : e.details === 'rejected'
        ? 'Your details were not approved, so the stall cannot open. Open Onboarding to see the note, or talk to Errand support.'
        : e.details === 'submitted'
          ? 'Errand is still checking your details. You can open your stall as soon as they are approved.'
          : 'Send your Know Your Vendor details in first. You can open your stall once Errand approves them.',
  action_not_allowed: "That action isn't allowed.",
  order_not_found: 'That order no longer exists.',
  // `vendor_reject_order` (care build §3). Its `hint` is already a sentence
  // written for a stall owner — "The rider already has this one…", "This order
  // has not been paid for…" — so it is shown as written rather than replaced by
  // a worse one here; `details` carries the status for the fallback.
  order_not_rejectable: (e) =>
    typeof e.hint === 'string' && e.hint.trim()
      ? e.hint
      : e.details
        ? `You can no longer turn this one down — it is ${humanize(e.details).toLowerCase()}.`
        : 'You can no longer turn this one down.',
  bad_reason: 'Pick one of the reasons on the sheet.',
  market_not_found: 'Pick a market from the list.',
  village_not_found: 'Pick a village from the list.',
  location_incomplete: 'Set the stall location on the map first.',
  invalid_location: "That location isn't valid.",
  invalid_phone: 'Enter a valid phone number.',
  invalid_min_order: "That minimum order isn't valid.",
  invalid_name: "That name isn't allowed.",
  invalid_tagline: "That tagline isn't allowed.",
  invalid_category: 'Pick a category from the list.',
  invalid_accent: 'Pick one of the five accents.',
  invalid_theme: 'Pick light, dark or system.',
  invalid_logo_path: "That logo can't be used.",
  invalid_display_name: "That display name isn't allowed.",
  invalid_preference_key: "That preference isn't recognised.",
  // Payouts (vendor_request_payout / vendor_cancel_payout / bank accounts)
  payout_too_small: (e) =>
    e.details ? `Payouts start at ${e.details}.` : 'That is below the smallest payout allowed.',
  insufficient_funds: (e) =>
    e.details
      ? `You have ${e.details} available right now.`
      : 'There is not enough in your wallet.',
  payout_already_open:
    'You already have a payout on the way. Wait for it to finish or cancel it first.',
  payout_not_cancellable: 'That payout has already been sent, so it cannot be cancelled.',
  bank_account_not_found: 'Pick one of your saved accounts.',
  bank_account_unverified:
    'Verify that account first — enter the number again and we will check the name.',
  bank_account_in_use: 'That account has a payout on the way, so it cannot be removed yet.',
  last_bank_account: 'Add another account before removing this one.',
  // Subscriptions
  plan_not_found: 'That plan is no longer offered.',
  plan_inactive: 'That plan is no longer offered. Pick another one.',
  already_on_plan: 'You are already on that plan.',
  no_active_subscription: 'You do not have a subscription to cancel.',
  subscription_managed_by_admin: 'Errand support manages your billing. Talk to them to change it.',
  // Know-Your-Vendor (vendor_save_kyc_answer / vendor_submit_kyc)
  requirement_not_found: "Errand no longer asks for that. Reload the page to see what's left.",
  kyc_approved_locked:
    'Your details are already approved, so they cannot be changed here. Ask Errand support if something is wrong.',
  kyc_under_review:
    'Errand is reviewing your details. You can change them again if any are sent back to you.',
  invalid_answer: (e) =>
    e.details
      ? `That answer isn't valid: ${cleanPgMessage(e.details)}`
      : "That answer isn't valid.",
  kyc_incomplete: (e) =>
    e.details
      ? `Answer the rest before sending: ${cleanPgMessage(e.details)}`
      : 'Answer every required question before sending your details.',
  // `vendor_save_kyc_answer` refuses a file path outside `<vendor_id>/` — in practice an
  // upload that did not land where the wizard put it. Same sentence as the runner app.
  invalid_file_path: 'That file did not upload properly. Try again.',
};

function isLockReason(v: unknown): v is LockReason {
  return v === 'onboarding' || v === 'plan' || v === 'lapsed' || v === 'admin';
}

function isFeatureKey(v: unknown): v is FeatureKey {
  return typeof v === 'string' && (FEATURE_KEYS as readonly string[]).includes(v);
}

export function cleanPgMessage(message: string): string {
  return message.replace(/^(ERROR:\s*)?(P000\d:\s*)?/i, '').trim();
}

export function translateRaise(e: PostgrestLike): { code: ActionErrorCode; message: string } {
  const key = cleanPgMessage(e.message).toLowerCase();
  if (key === 'feature_locked') {
    const message =
      isLockReason(e.details) && isFeatureKey(e.hint)
        ? lockCopy(e.details, e.hint).title
        : 'This feature is locked for your stall.';
    return { code: 'feature_locked', message };
  }
  if (key === 'no_vendor') {
    return {
      code: 'no_vendor',
      message: 'This account has no stall yet. Finish onboarding first.',
    };
  }
  if (key === 'forbidden') {
    return { code: 'forbidden', message: "You don't have permission to do that." };
  }
  const known = RAISE_MESSAGES[key];
  if (known) return { code: 'rejected', message: typeof known === 'function' ? known(e) : known };
  // A sentence written for the vendor passes through; a bare code is humanised.
  const text = cleanPgMessage(e.message);
  return { code: 'rejected', message: /^[a-z0-9_]+$/.test(text) ? `${humanize(text)}.` : text };
}
