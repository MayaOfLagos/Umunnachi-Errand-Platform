/**
 * Client-safe Paystack helpers for the vendor app.
 *
 * No secret ever lives here — `PAYSTACK_SECRET_KEY` stays in the Edge Functions
 * (`bank-resolve`, `billing-checkout`, `billing-verify`, `paystack-webhook`); this
 * file only formats and validates what the wallet/payouts/billing pages need on
 * the client and server. When a function answers `{ configured: false }` that is
 * the provider's own truthful "not set up yet" state — render it, never fake success.
 */

/** Nigerian bank account numbers via Paystack are always 10 digits. */
export function isValidNigerianAccountNumber(value: string): boolean {
  return /^\d{10}$/.test(value.trim());
}

export interface BankOption {
  code: string;
  name: string;
  slug: string;
}

/** "Guaranty Trust Bank •••• 4321" — never the full number, even though the row has it. */
export function formatBankAccount(
  bankName: string | null | undefined,
  accountLast4: string | null | undefined,
): string {
  const bank = bankName?.trim() || 'Bank account';
  return accountLast4 ? `${bank} •••• ${accountLast4}` : bank;
}

/** "/month", "/year" — falls back to whatever the plan's `interval` says. */
export function planIntervalLabel(interval: string | null | undefined): string {
  if (!interval) return '';
  if (interval === 'month' || interval === 'monthly') return '/month';
  if (interval === 'year' || interval === 'yearly' || interval === 'annual') return '/year';
  if (interval === 'week' || interval === 'weekly') return '/week';
  return `/${interval}`;
}

export function isFreePlan(priceKobo: number | null | undefined): boolean {
  return (priceKobo ?? 0) === 0;
}

/** Client-side pre-check before spending a call on `bank-resolve` POST. */
export function validateBankSelection(
  bankCode: string,
  accountNumber: string,
): string | null {
  if (!bankCode) return 'Pick a bank.';
  if (!isValidNigerianAccountNumber(accountNumber)) {
    return 'Enter the 10-digit account number.';
  }
  return null;
}
