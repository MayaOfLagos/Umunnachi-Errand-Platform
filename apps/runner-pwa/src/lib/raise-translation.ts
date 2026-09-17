/**
 * Machine code → a sentence a rider can act on.
 *
 * Every `runner_*` RPC raises `P0001` with a snake_case code as the message and,
 * for some, `details` carrying the specific value (the amount available, the
 * current status). This file turns those into English. It is the front half of
 * the contract Obiora's RPCs are the back half of.
 *
 * The rules for writing copy in here:
 *
 * - Say what to do, not what failed. "That code is wrong. Check the slip the
 *   stall gave you." beats "Invalid pickup code."
 * - Never blame the rider for something the system did. An offer taken by
 *   someone else is not a mistake they made.
 * - No jargon and no identifiers. A rider does not know what an `order_id` is
 *   and should never be shown one.
 *
 * **This file is Chinelo's.** Adding a code means filing a request in
 * `07-REQUESTS.md` or asking in `06-LOG.md` — but note the fallback at the
 * bottom: an unknown code is humanised rather than leaked raw, so a new RPC
 * shipping ahead of its copy degrades to "Offer expired." instead of a blank
 * screen or a Postgres string. Nothing is blocked on me; it just reads better
 * once the line lands.
 *
 * Client-safe: no server imports.
 */
import type { ActionErrorCode, PostgrestLike } from '@/lib/actions-types';
import { formatNaira, humanize } from '@/lib/format';

/** A naira amount arrives in `details` as integer kobo; show it as money. */
function money(details: string | null | undefined): string | null {
  if (!details) return null;
  const kobo = Number(details);
  return Number.isFinite(kobo) ? formatNaira(kobo) : details;
}

export const RAISE_MESSAGES: Record<string, string | ((e: PostgrestLike) => string)> = {
  // -- Going online / offline (runner_set_status) ---------------------------
  active_order:
    'You have a delivery in progress, so you cannot go offline yet. Finish it or cancel it first.',
  not_a_runner: 'This account is not set up as a runner yet. Talk to Errand to finish onboarding.',
  runner_suspended: (e) =>
    e.details
      ? `Your account is suspended (${e.details}). Talk to Errand support.`
      : 'Your account is suspended. Talk to Errand support.',
  runner_not_verified:
    'Errand has not approved your documents yet. You can go online once they are approved.',
  invalid_status: 'That is not a status you can set.',

  // -- Location (runner_ping_location) --------------------------------------
  not_online: 'You went offline, so your location is no longer being shared.',
  invalid_location: 'Your phone reported a location we cannot use. Check that GPS is on.',

  // -- Offers (runner_respond_to_offer) -------------------------------------
  // These three are the most important sentences in the app: they are what a
  // rider reads in the two seconds after a job slips away.
  offer_not_found: 'That job is no longer on offer.',
  offer_expired: 'That job timed out before you answered. Another one will come.',
  offer_taken: 'Another runner took that job first.',
  already_on_delivery: 'Finish the delivery you are on before taking another job.',
  invalid_action: 'That is not something you can do to an offer.',
  // The rider never types a reason — it comes from the picker — so this only
  // fires if the app and the database have drifted apart.
  bad_reason: 'That is not a reason we recognise. Decline without one and tell support.',

  // -- Pickup (runner_confirm_pickup) ---------------------------------------
  wrong_pickup_code: 'That code does not match. Ask the stall to read it out again.',
  not_your_order: 'That delivery is not assigned to you any more.',
  bad_status: (e) =>
    e.details
      ? `You cannot do that while the order is ${humanize(e.details).toLowerCase()}.`
      : 'You cannot do that at this point in the delivery.',

  // -- Delivery (runner_confirm_delivery) -----------------------------------
  wrong_otp: 'That code does not match. Ask the customer to read it out again.',
  photo_required: 'Take a photo of the delivery before you confirm it.',
  otp_required: 'This one needs the code from the customer before you can confirm it.',

  // -- The delivery guard ---------------------------------------------------
  too_many_attempts: (e) => {
    const n = Number(e.details);
    return Number.isFinite(n) && n > 0
      ? `Too many wrong tries. Wait ${n} seconds and try again.`
      : 'Too many wrong tries. Wait a moment and try again.';
  },
  invalid_photo_path: 'That photo did not upload properly. Take it again.',
  bad_action: 'That is not something you can do to this offer.',
  action_not_allowed: 'That is not something you can do right now.',

  // -- Profile and preferences ----------------------------------------------
  payload_required: 'Nothing was sent. Fill something in first.',
  nothing_to_update: 'Nothing changed, so there was nothing to save.',
  invalid_plate_number: 'Check the plate number — it does not look right.',
  phone_change_unsupported:
    'Your phone number is how you sign in, so it cannot be changed here. Contact Errand support.',
  village_not_found: 'Pick your village from the list.',
  invalid_language: 'Pick a language from the list.',
  invalid_preference_value: 'That setting cannot be set to that.',
  not_available: 'That setting is not available yet.',
  invalid_file_path: 'That file did not upload properly. Try again.',
  note_required: 'Add a short note saying what happened.',
  note_too_long: 'That note is too long — keep it short.',

  // -- Wallet and payouts ---------------------------------------------------
  payout_too_small: (e) => {
    const m = money(e.details);
    return m ? `Payouts start at ${m}.` : 'That is below the smallest payout allowed.';
  },
  insufficient_funds: (e) => {
    const m = money(e.details);
    return m ? `You have ${m} available right now.` : 'There is not enough in your wallet.';
  },
  // `runner_request_payout`, fix-second build P1. `details` is the free balance
  // in kobo: the wallet less what the rider owes Errand from cash orders.
  payout_exceeds_free_balance: (e) => {
    const m = money(e.details);
    return m
      ? `You owe Errand cash from cash orders, so you can withdraw up to ${m} right now.`
      : 'You owe Errand cash from cash orders, so you cannot withdraw all of your wallet yet.';
  },
  payout_already_open:
    'You already have a payout on the way. Wait for it to arrive, or cancel it first.',
  payout_not_cancellable: 'That payout has already been sent, so it cannot be cancelled.',
  payout_not_found: 'That payout no longer exists.',

  // The codes `20260909000003_runner_money.sql` actually raises. The three
  // above them are the names the copy was written against before the migration
  // landed; both spellings are kept so neither side has to move.
  amount_below_minimum: (e) => {
    const m = money(e.details);
    return m ? `Payouts start at ${m}.` : 'That is below the smallest payout allowed.';
  },
  payout_in_progress: (e) => {
    const n = Number(e.details);
    return Number.isFinite(n) && n > 1
      ? `You have ${n} payouts already on the way. Wait for them, or cancel one first.`
      : 'You already have a payout on the way. Wait for it to arrive, or cancel it first.';
  },
  wrong_state: (e) =>
    e.details
      ? `That payout is already ${String(e.details)}, so it cannot be cancelled now.`
      : 'That payout has moved on and can no longer be cancelled.',

  // -- Bank accounts --------------------------------------------------------
  bank_account_exists: 'You have already saved that account.',
  too_many_bank_accounts: (e) => {
    const n = Number(e.details);
    return Number.isFinite(n)
      ? `You can save up to ${n} accounts. Remove one before adding another.`
      : 'You have saved as many accounts as you can. Remove one before adding another.';
  },
  invalid_bank_code: 'Pick your bank from the list.',
  invalid_account_name: 'That account name is too long.',
  bank_account_not_found: 'Pick one of your saved accounts.',
  bank_account_unverified:
    'Verify that account first — enter the number again and we will check the name on it.',
  bank_account_in_use: 'That account has a payout on the way, so it cannot be removed yet.',
  last_bank_account: 'Add another account before you remove this one.',
  invalid_account_number: 'A Nigerian account number is 10 digits. Check it and try again.',
  invalid_bank: 'Pick your bank from the list.',

  // -- Documents (runner_save_kyc_answer / runner_submit_kyc) ---------------
  kyc_approved_locked:
    'Your documents are already approved, so they cannot be changed here. Ask Errand support if something is wrong.',
  kyc_under_review:
    'Errand is checking your documents. You can change them again if any are sent back to you.',
  kyc_incomplete: (e) =>
    e.details
      ? `Finish these before sending: ${e.details}`
      : 'Answer every required question before you send your documents.',
  requirement_not_found: 'Errand no longer asks for that. Reload the page to see what is left.',
  invalid_answer: (e) =>
    e.details
      ? `That answer is not valid: ${cleanPgMessage(e.details)}`
      : 'That answer is not valid.',

  // -- What you owe Errand (20260911000005) ---------------------------------
  //
  // Tone, and it is not decoration: this is Errand's cash the rider is holding
  // after a cash delivery, not a fine. Nothing in here scolds, and nothing in
  // here uses the word "debt" at a rider — they say "what you owe", which is
  // what it is.
  no_debt: 'You do not owe Errand anything.',
  bad_amount: 'Enter how much you want to pay back.',
  amount_exceeds_debt: (e) => {
    const m = money(e.details);
    return m ? `You only owe ${m}.` : 'That is more than you owe.';
  },
  debt_ceiling: (e) => {
    const m = money(e.details);
    return m
      ? `You are holding ${m} of Errand's money from cash orders, which is the limit. Pay some of it in from your wallet to go back online.`
      : 'You are holding as much of Errand’s money as the limit allows. Pay some of it in from your wallet to go back online.';
  },
  cash_disabled: 'Cash orders are switched off right now.',
  cash_not_allowed: 'This account cannot take cash orders at the moment.',

  // -- Plans (20260911000004) -----------------------------------------------
  already_on_plan: (e) =>
    e.details ? `You are already on ${e.details}.` : 'You are already on that plan.',
  no_subscription: 'You are not on a plan, so there is nothing to cancel.',
  plan_not_found: 'That plan is no longer available. Reload to see the current ones.',
  plan_not_available: 'That plan is not open to riders right now.',
  wrong_audience: 'That plan is not a rider plan.',

  // -- Instant payout (20260911000008) --------------------------------------
  instant_not_available: (e) =>
    e.details === 'needs_plan'
      ? 'Instant payout comes with Runner Plus and Runner Pro. Your normal payout is still free.'
      : 'Instant payout is switched off right now. Your normal payout is still free and unaffected.',
  bad_payout_speed: 'Pick one of the payout speeds shown.',

  // -- Profile and preferences ----------------------------------------------
  invalid_phone: 'Enter a valid phone number.',
  invalid_plate: 'Enter your plate number as it appears on the bike.',
  invalid_vehicle_type: 'Pick your vehicle from the list.',
  invalid_display_name: 'That name cannot be used.',
  invalid_theme: 'Pick light, dark or system.',
  invalid_preference_key: 'That setting is not one we recognise.',
};

/** Strip the `ERROR:` / `P0001:` prefix Postgres puts in front of the message. */
export function cleanPgMessage(message: string): string {
  return message.replace(/^(ERROR:\s*)?(P000\d:\s*)?/i, '').trim();
}

/** Codes that are not "the RPC said no" but a state the UI treats differently. */
const STRUCTURAL: Record<string, ActionErrorCode> = {
  no_runner: 'no_runner',
  not_a_runner: 'no_runner',
  forbidden: 'forbidden',
  runner_suspended: 'suspended',
};

export function translateRaise(e: PostgrestLike): { code: ActionErrorCode; message: string } {
  const key = cleanPgMessage(e.message).toLowerCase();
  const known = RAISE_MESSAGES[key];
  const structural = STRUCTURAL[key];

  if (known) {
    return {
      code: structural ?? 'rejected',
      message: typeof known === 'function' ? known(e) : known,
    };
  }

  // Unknown code. A sentence someone wrote for the rider passes through as is;
  // a bare snake_case code is humanised, so the worst case is terse English
  // rather than a Postgres string on a rider's screen.
  const text = cleanPgMessage(e.message);
  return {
    code: structural ?? 'rejected',
    message: /^[a-z0-9_]+$/.test(text) ? `${humanize(text)}.` : text,
  };
}
