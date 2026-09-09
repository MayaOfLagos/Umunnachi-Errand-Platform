/**
 * Client-safe Paystack helpers for the runner app, mirroring
 * `apps/vendor-pwa/src/lib/providers/paystack.ts`.
 *
 * No secret ever lives here — `PAYSTACK_SECRET_KEY` stays in `bank-resolve`.
 * This file only formats and validates what the Payouts page needs on the
 * client and server. When the function answers `{ configured: false }` that is
 * the provider's own truthful "not set up yet" state — render it, never fake
 * success.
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

/**
 * A handful of Paystack's bank codes are shared by two listings (some
 * microfinance banks migrated codes) — same value either way when resolving an
 * account, so keep the first and drop the duplicate rather than rendering two
 * identical-value `<option>`s, which React throws on (08-FINDINGS, vendor
 * build; `04-TASKS/Ifeanyi.md`).
 */
export function dedupeBanksByCode(banks: BankOption[]): BankOption[] {
  const seen = new Set<string>();
  return banks.filter((b) => (seen.has(b.code) ? false : (seen.add(b.code), true)));
}

/** Client-side pre-check before spending a call on `bank-resolve` POST. */
export function validateBankSelection(bankCode: string, accountNumber: string): string | null {
  if (!bankCode) return 'Pick a bank.';
  if (!isValidNigerianAccountNumber(accountNumber)) {
    return 'Enter the 10-digit account number.';
  }
  return null;
}
