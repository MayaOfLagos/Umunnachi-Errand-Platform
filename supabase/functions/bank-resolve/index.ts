/**
 * bank-resolve — Paystack bank list + account verification for vendor AND
 * runner payouts.
 *
 *   GET  /functions/v1/bank-resolve                       → { configured, banks: [{ code, name, slug }], cached_at }
 *   POST /functions/v1/bank-resolve { bank_code, account_number [, subject, vendor_id, runner_id, make_default] }
 *        → { configured: true, subject, id, bank_code, bank_name, account_last4, account_name, verified: true, is_default }
 *
 * `subject` is 'vendor' (default) or 'runner'. Omit it and the caller's own
 * identity decides: someone who owns no vendor but is a runner is resolved as a
 * runner, so the runner app POSTs exactly the body the vendor app does.
 *
 * Auth: the vendor owner's or the runner's JWT, or the service role / an admin
 * with an explicit vendor_id or runner_id. On success the account is saved as
 * verified — vendor_bank_accounts / runner_bank_accounts by upsert — and an
 * audit row is written for the caller. When PAYSTACK_SECRET_KEY is not set both routes answer
 * { configured: false } (HTTP 200) so the app can show a truthful state.
 *
 * Secrets: PAYSTACK_SECRET_KEY (supabase secrets set …). Nothing in the DB.
 */
import { handle, json, readJson, HttpError } from '../_shared/http.ts';
import {
  adminClient,
  type Caller,
  requireCaller,
  requireRunner,
  requireVendor,
  resolveCaller,
  vendorAudit,
} from '../_shared/auth.ts';
import { paystack, paystackConfigured } from '../_shared/paystack.ts';

interface Bank { code: string; name: string; slug: string; type?: string; active?: boolean }

const BANK_TTL_MS = 24 * 60 * 60 * 1000;
let bankCache: { banks: Bank[]; at: number } | null = null;

async function bankList(): Promise<{ banks: Bank[]; cached_at: string }> {
  if (bankCache && Date.now() - bankCache.at < BANK_TTL_MS) {
    return { banks: bankCache.banks, cached_at: new Date(bankCache.at).toISOString() };
  }
  const banks: Bank[] = [];
  let next: string | null = null;
  for (let page = 0; page < 20; page++) {
    const path = `/bank?country=nigeria&currency=NGN&perPage=100&use_cursor=true${next ? `&next=${encodeURIComponent(next)}` : ''}`;
    const res = await paystack<Bank[]>(path);
    if (!res.ok) throw new HttpError(502, 'paystack_error', res.body.message);
    for (const b of res.body.data ?? []) {
      if (b.active === false) continue;
      banks.push({ code: b.code, name: b.name, slug: b.slug, type: b.type });
    }
    next = (res.body.meta?.next as string | null) ?? null;
    if (!next) break;
  }
  banks.sort((a, b) => a.name.localeCompare(b.name));
  bankCache = { banks, at: Date.now() };
  return { banks, cached_at: new Date(bankCache.at).toISOString() };
}

/** Ask Paystack whose account this is, and what the bank is called. */
async function resolveAccount(bankCode: string, accountNumber: string) {
  const [resolved, list] = await Promise.all([
    paystack<{ account_number: string; account_name: string; bank_id: number }>(`/bank/resolve?account_number=${accountNumber}&bank_code=${bankCode}`),
    bankList().catch(() => ({ banks: [] as Bank[], cached_at: null })),
  ]);
  if (!resolved.ok) {
    throw new HttpError(422, 'resolve_failed', resolved.body.message || 'Could not verify that account.', { paystack_status: resolved.status });
  }
  return {
    bankName: list.banks.find((b) => b.code === bankCode)?.name ?? null,
    accountName: resolved.body.data.account_name,
    resolved: resolved.body.data,
  };
}

Deno.serve(handle(async (req) => {
  const caller = requireCaller(await resolveCaller(req));

  if (req.method === 'GET') {
    if (!paystackConfigured()) return json({ configured: false, banks: [], cached_at: null });
    const list = await bankList();
    return json({ configured: true, ...list });
  }
  if (req.method !== 'POST') throw new HttpError(405, 'method_not_allowed');

  const body = await readJson<{
    bank_code?: string;
    account_number?: string;
    subject?: string;
    vendor_id?: string;
    runner_id?: string;
    make_default?: boolean;
  }>(req);
  const bankCode = String(body.bank_code ?? '').trim();
  const accountNumber = String(body.account_number ?? '').replace(/\s+/g, '');
  if (!/^\d{1,10}$/.test(bankCode)) throw new HttpError(400, 'invalid_bank_code', 'Pick a bank from the list.');
  if (!/^\d{10}$/.test(accountNumber)) throw new HttpError(400, 'invalid_account_number', 'Nigerian account numbers are 10 digits.');

  // An explicit subject wins; otherwise infer it, so neither app has to care.
  let subject = String(body.subject ?? '').trim().toLowerCase();
  if (subject && subject !== 'vendor' && subject !== 'runner') {
    throw new HttpError(400, 'invalid_subject', "subject must be 'vendor' or 'runner'.");
  }
  if (!subject) {
    if (body.runner_id) subject = 'runner';
    else if (body.vendor_id) subject = 'vendor';
    else if (caller.kind === 'user' && !caller.vendorId && caller.runnerId) subject = 'runner';
    else subject = 'vendor';
  }

  if (subject === 'runner') return await resolveForRunner(req, caller, bankCode, accountNumber, body);

  const vendorId = await requireVendor(caller, body.vendor_id ?? null);
  if (!paystackConfigured()) return json({ configured: false });

  const { bankName, accountName, resolved } = await resolveAccount(bankCode, accountNumber);

  const sb = adminClient();
  const { data: existingDefault } = await sb.from('vendor_bank_accounts').select('id').eq('vendor_id', vendorId).eq('is_default', true).maybeSingle();
  const makeDefault = body.make_default === true || !existingDefault;
  if (makeDefault && existingDefault) {
    await sb.from('vendor_bank_accounts').update({ is_default: false }).eq('vendor_id', vendorId).eq('is_default', true);
  }
  const { data: row, error } = await sb
    .from('vendor_bank_accounts')
    .upsert(
      {
        vendor_id: vendorId,
        bank_code: bankCode,
        bank_name: bankName,
        account_number: accountNumber,
        account_name: accountName,
        verified: true,
        verified_at: new Date().toISOString(),
        provider_raw: { provider: 'paystack', resolved, resolved_at: new Date().toISOString() },
        is_default: makeDefault,
      },
      { onConflict: 'vendor_id,account_number' },
    )
    .select('id, bank_code, bank_name, account_last4, account_name, verified, is_default')
    .single();
  if (error || !row) throw new HttpError(500, 'save_failed', error?.message ?? 'Could not save the account.');

  await vendorAudit(vendorId, caller.kind === 'user' ? caller.userId : null, 'bank_account.verified',
    { type: 'bank_account', id: (row as { id: string }).id },
    { bank_name: bankName, bank_code: bankCode, account_last4: accountNumber.slice(-4), account_name: accountName, is_default: makeDefault }, req);

  return json({ configured: true, subject: 'vendor', ...row });
}));

/**
 * The runner half, symmetrical with the vendor path above. The service client
 * writes the row (runner_bank_accounts takes no direct writes from anyone else)
 * and runner_verify_bank_account flips it to verified and writes the
 * runner_audit_log row — it is the only thing allowed to assert that Paystack
 * confirmed the name, and it accepts a service-role caller for exactly this.
 * runner_add_bank_account is the rider's own tier-2 path for recording an
 * account while Paystack is not configured; it resolves the caller from the
 * JWT, so it is deliberately not what this uses.
 */
async function resolveForRunner(
  req: Request,
  caller: Caller,
  bankCode: string,
  accountNumber: string,
  body: { runner_id?: string; make_default?: boolean },
): Promise<Response> {
  const runnerId = await requireRunner(caller, body.runner_id ?? null);
  if (!paystackConfigured()) return json({ configured: false });

  const { bankName, accountName, resolved } = await resolveAccount(bankCode, accountNumber);
  const sb = adminClient();

  const { data: existingDefault } = await sb
    .from('runner_bank_accounts')
    .select('id')
    .eq('runner_id', runnerId)
    .eq('is_default', true)
    .maybeSingle();
  const makeDefault = body.make_default === true || !existingDefault;
  if (makeDefault && existingDefault) {
    await sb.from('runner_bank_accounts').update({ is_default: false }).eq('runner_id', runnerId).eq('is_default', true);
  }

  const { data: saved, error } = await sb
    .from('runner_bank_accounts')
    .upsert(
      {
        runner_id: runnerId,
        bank_code: bankCode,
        bank_name: bankName,
        account_number: accountNumber,
        account_name: accountName,
        is_default: makeDefault,
      },
      { onConflict: 'runner_id,account_number' },
    )
    .select('id')
    .single();
  if (error || !saved) throw new HttpError(500, 'save_failed', error?.message ?? 'Could not save the account.');

  const { data: row, error: verifyError } = await sb.rpc('runner_verify_bank_account', {
    _id: (saved as { id: string }).id,
    _account_name: accountName,
    _bank_name: bankName,
    _provider_raw: { provider: 'paystack', resolved, resolved_at: new Date().toISOString(), by: caller.kind === 'user' ? caller.userId : 'service' },
  });
  if (verifyError) throw new HttpError(500, 'save_failed', verifyError.message);

  return json({ configured: true, subject: 'runner', ...(row as Record<string, unknown>) });
}
