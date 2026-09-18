/**
 * `adminAction` — the one way to write from the admin.
 *
 *   // src/app/(admin)/vendors/_lib/actions.ts
 *   'use server';
 *   import { adminAction, unwrap } from '@/lib/actions';
 *
 *   export const suspendVendor = adminAction(
 *     'vendor.suspend',
 *     async (sb, input: { id: string; reason: string }) =>
 *       unwrap(await sb.rpc('admin_set_vendor_status', { _vendor_id: input.id, _status: 'suspended', _reason: input.reason })),
 *     { schema: suspendSchema, revalidate: (i) => ['/vendors', `/vendors/${i.id}`] },
 *   );
 *
 * What it does, in order: validate `input` with `opts.schema` (optional zod) → build the
 * cookie-bound server client → require a signed-in user with `has_role(uid, 'admin')` →
 * run `fn(sb, input, ctx)` → for non-RPC writes, insert the `audit_log` row described by
 * `opts.audit` (RPCs write their own; leave `audit` out) → `revalidatePath` each path in
 * `opts.revalidate` → return `{ ok: true, data }`. Any throw becomes `{ ok: false, error, code }`
 * with Postgres/PostgREST codes translated into plain English.
 *
 * Server only: the file imports `server-only`; call the returned function from a
 * `'use server'` module or a Server Component.
 */
import 'server-only';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { createServerClient } from '@errand/api-client/server';
import type { Database } from '@errand/db-types';

/** The cookie-bound Supabase client (RLS as the signed-in admin), `SupabaseClient<Database>`. */
export type AdminClient = Awaited<ReturnType<typeof createServerClient>>;

type Json = NonNullable<Database['public']['Tables']['audit_log']['Row']['after']>;

export type ActionErrorCode =
  | 'unauthenticated'
  | 'forbidden'
  | 'invalid_input'
  | 'not_found'
  | 'conflict'
  | 'rpc_missing'
  | 'rejected'
  | 'unknown';

export type ActionFailure = { ok: false; error: string; code: ActionErrorCode };
export type ActionSuccess<T> = { ok: true; data: T };
export type ActionResult<T = void> = ActionSuccess<T> | ActionFailure;

export type AdminActionFn<TInput, TOutput> = (input: TInput) => Promise<ActionResult<TOutput>>;

export interface ActionContext {
  /** `auth.uid()` of the admin running the action. */
  userId: string;
  /** The action name, for logging. */
  name: string;
}

export type ActionHandler<TInput, TOutput> = (
  sb: AdminClient,
  input: TInput,
  ctx: ActionContext,
) => Promise<TOutput>;

/**
 * Throw this from a handler to fail with a message the operator should read verbatim
 * ("Order is already delivered"). Anything else thrown is normalised generically.
 */
export class ActionError extends Error {
  readonly code: ActionErrorCode;
  constructor(message: string, code: ActionErrorCode = 'rejected') {
    super(message);
    this.name = 'ActionError';
    this.code = code;
  }
}

/** Minimal zod-compatible surface so `opts.schema` accepts any `z.ZodType<TInput>`. */
export interface InputSchema<TInput> {
  safeParse(input: unknown):
    | { success: true; data: TInput }
    | {
        success: false;
        error: { issues: ReadonlyArray<{ path: PropertyKey[]; message: string }> };
      };
}

export interface AdminActionAudit<TInput, TOutput> {
  entityType: string;
  entityId?: (input: TInput, output: TOutput) => string | null | undefined;
  before?: (input: TInput) => Json | null;
  after?: (input: TInput, output: TOutput) => Json | null;
}

export interface AdminActionOptions<TInput, TOutput> {
  /** zod schema for the untrusted client input. Failure → `invalid_input`. */
  schema?: InputSchema<TInput>;
  /** Paths to `revalidatePath` after success. */
  revalidate?: readonly string[] | ((input: TInput, output: TOutput) => readonly string[]);
  /**
   * Only for actions that do NOT go through an `admin_*` RPC (those audit themselves).
   * Inserts `audit_log` with `action = name` and the entity described here.
   */
  audit?: AdminActionAudit<TInput, TOutput>;
}

export function adminAction<TInput = void, TOutput = void>(
  name: string,
  fn: ActionHandler<TInput, TOutput>,
  opts: AdminActionOptions<TInput, TOutput> = {},
): AdminActionFn<TInput, TOutput> {
  return async function runAdminAction(rawInput: TInput): Promise<ActionResult<TOutput>> {
    let input = rawInput;
    if (opts.schema) {
      const parsed = opts.schema.safeParse(rawInput);
      if (!parsed.success) {
        return fail('invalid_input', formatIssues(parsed.error.issues));
      }
      input = parsed.data;
    }

    let sb: AdminClient;
    try {
      sb = await createServerClient();
    } catch (e) {
      return fail('unknown', describeError(e).message);
    }

    const {
      data: { user },
    } = await sb.auth.getUser();
    if (!user) return fail('unauthenticated', 'Your session has expired. Sign in again.');

    const { data: isAdmin, error: roleError } = await sb.rpc('has_role', {
      _user_id: user.id,
      _role: 'admin',
    });
    if (roleError || !isAdmin) {
      return fail('forbidden', "You don't have permission to do that.");
    }

    const ctx: ActionContext = { userId: user.id, name };

    try {
      const output = await fn(sb, input, ctx);

      if (opts.audit) await writeAudit(sb, name, user.id, input, output, opts.audit);

      const paths =
        typeof opts.revalidate === 'function' ? opts.revalidate(input, output) : opts.revalidate;
      for (const path of paths ?? []) revalidatePath(path);

      return { ok: true, data: output };
    } catch (e) {
      const { code, message } = describeError(e);
      // Codes and messages only — never the input, which may hold PII.
      console.error(`[adminAction] ${name} failed: ${code} — ${message}`);
      return fail(code, message);
    }
  };
}

function fail(code: ActionErrorCode, error: string): ActionFailure {
  return { ok: false, error, code };
}

/**
 * `unwrap(await sb.rpc(...))` / `unwrap(await sb.from(...).select().single())` — throws the
 * PostgREST error so `adminAction` can translate it, otherwise returns `data`.
 */
export function unwrap<T>(result: { data: T | null; error: PostgrestLike | null }): T {
  if (result.error) throw result.error;
  // PostgREST types `data` as `T | null` even when the call cannot return null (void RPCs
  // return null, which is the correct `T` for them).
  return result.data as T;
}

// ---------------------------------------------------------------------------
// Error normalisation
// ---------------------------------------------------------------------------

export interface PostgrestLike {
  message: string;
  code?: string;
  details?: string | null;
  hint?: string | null;
}

function isPostgrestLike(e: unknown): e is PostgrestLike {
  return typeof e === 'object' && e !== null && typeof (e as PostgrestLike).message === 'string';
}

/** Map a thrown value to `{ code, message }` an operator can act on. */
export function describeError(e: unknown): { code: ActionErrorCode; message: string } {
  if (e instanceof ActionError) return { code: e.code, message: e.message };

  if (isPostgrestLike(e)) {
    const code = e.code ?? '';
    switch (code) {
      case '42501':
        return { code: 'forbidden', message: "You don't have permission to do that." };
      case '23505':
        return {
          code: 'conflict',
          message: 'That already exists. Check for a duplicate before trying again.',
        };
      case '23503':
        return {
          code: 'conflict',
          message: "That can't be changed because other records still depend on it.",
        };
      case '23514':
      case '22P02':
      case '22023':
      case '22001':
        return {
          code: 'invalid_input',
          message: e.details
            ? `That value isn't allowed: ${e.details}`
            : "That value isn't allowed.",
        };
      case 'PGRST116':
        return { code: 'not_found', message: 'That record no longer exists.' };
      case 'PGRST202':
      case '42883':
        return {
          code: 'rpc_missing',
          message: "This action isn't available yet — its database function has not been deployed.",
        };
      case 'PGRST301':
      case '401':
        return { code: 'unauthenticated', message: 'Your session has expired. Sign in again.' };
      case 'P0001':
      case 'P0002':
      case 'P0003':
      case 'P0004': {
        // `raise exception '…'` inside an admin_* RPC — the text is written for operators.
        // A few named codes are bare snake_case and get a sentence here instead.
        const text = cleanPgMessage(e.message);
        const named = ADMIN_RAISE_MESSAGES[text];
        return { code: 'rejected', message: named ? named(e) : text };
      }
      default:
        return { code: 'unknown', message: cleanPgMessage(e.message) || 'Something went wrong.' };
    }
  }

  if (e instanceof Error) return { code: 'unknown', message: e.message || 'Something went wrong.' };
  return { code: 'unknown', message: 'Something went wrong.' };
}

/**
 * Named refusals an operator reads as a sentence rather than a code.
 *
 * `kyc_not_approved` (fix-first build F1, 20260915000010): raised by
 * `admin_set_vendor_status(…, 'open')` and `admin_create_vendor` when the stall's
 * KYC is not approved and it is not grandfathered by `is_verified`. `details`
 * carries the KYC status. No admin screen asks for `open` any more: Reinstate
 * and Make visible ask for `closed` (or `pending_review` for an unapproved
 * stall), so the owner performs the act of opening (fix-second build A1).
 */
const ADMIN_RAISE_MESSAGES: Record<string, (e: PostgrestLike) => string> = {
  kyc_not_approved: (e) =>
    `This stall's KYC is ${e.details ? e.details.replace(/_/g, ' ') : 'not approved'}, so it cannot be opened. Approve it on the vendor's KYC tab first; closing or suspending a stall needs no approval.`,
  // Fix-second R3 (20260916000010): `admin_issue_refund` on an order nothing was paid
  // for through Errand (wallet or card). `details` is the order ref.
  order_not_paid: (e) =>
    `Nothing was paid for ${e.details ? `order ${e.details}` : 'this order'} through Errand, so there is nothing to refund. For goodwill, adjust the customer's wallet instead.`,
  // Fix-second R3: the refund seam's own lock. Every admin path caps before it gets
  // here, so seeing this means a path was missed; `details` names the amounts.
  refund_exceeds_paid: (e) =>
    `That refund is more than the customer paid through Errand${e.details ? ` (${e.details})` : ''}. Refund less.`,
};

function cleanPgMessage(message: string): string {
  return message.replace(/^(ERROR:\s*)?(P0001:\s*)?/i, '').trim();
}

function formatIssues(issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>): string {
  if (!issues.length) return 'Check the form and try again.';
  return issues
    .slice(0, 3)
    .map((i) => (i.path.length ? `${i.path.map(String).join('.')}: ${i.message}` : i.message))
    .join(' · ');
}

// ---------------------------------------------------------------------------
// Audit for non-RPC writes
// ---------------------------------------------------------------------------

async function writeAudit<TInput, TOutput>(
  sb: AdminClient,
  name: string,
  actorId: string,
  input: TInput,
  output: TOutput,
  audit: AdminActionAudit<TInput, TOutput>,
): Promise<void> {
  const h = await safeHeaders();
  const { error } = await sb.from('audit_log').insert({
    actor_id: actorId,
    action: name,
    entity_type: audit.entityType,
    entity_id: audit.entityId?.(input, output) ?? null,
    before: audit.before?.(input) ?? null,
    after: audit.after?.(input, output) ?? null,
    user_agent: h.userAgent,
    ip_address: h.ip,
  });
  if (error) {
    // The write itself succeeded; surface the audit gap loudly rather than fail the operator.
    throw new ActionError(
      `The change was saved but could not be audited (${error.code ?? 'audit_log insert failed'}). Tell the supervisor.`,
      'unknown',
    );
  }
}

async function safeHeaders(): Promise<{ userAgent: string | null; ip: string | null }> {
  try {
    const h = await headers();
    const forwarded = h.get('x-forwarded-for');
    return {
      userAgent: h.get('user-agent'),
      ip: forwarded ? (forwarded.split(',')[0]?.trim() ?? null) : (h.get('x-real-ip') ?? null),
    };
  } catch {
    return { userAgent: null, ip: null };
  }
}
