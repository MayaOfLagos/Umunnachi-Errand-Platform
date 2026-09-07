/**
 * `vendorAction` — the one way to write from the vendor app.
 *
 *   // src/app/(vendor)/menu/_lib/actions.ts
 *   'use server';
 *   import { vendorAction, unwrap } from '@/lib/actions';
 *   import { vendorRpc } from '@/lib/rpc';
 *
 *   export const setAvailability = vendorAction(
 *     'menu.availability',
 *     async (sb, input: { id: string; available: boolean }, ctx) =>
 *       unwrap(await sb.rpc('vendor_set_menu_availability', { _id: input.id, _available: input.available })),
 *     { schema, feature: 'menu', revalidate: ['/menu'] },
 *   );
 *
 * In order: validate `input` with `opts.schema` (zod) → cookie-bound client → require a
 * signed-in user who owns a vendor (`ctx.vendorId`) → when `opts.feature` is set, check
 * `vendor_entitlements` → run `fn` → when `opts.audit` is set, write `vendor_audit_log`
 * through `vendor_log_event` (RPCs audit themselves; leave `audit` out for those) →
 * `revalidatePath` → `{ ok: true, data }`. Any throw becomes `{ ok: false, error, code }`
 * in plain English.
 *
 * Server only. Never import the service-role client here or anywhere in app code.
 */
import 'server-only';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { createServerClient } from '@errand/api-client/server';
import type { ActionErrorCode, ActionFailure, ActionResult, PostgrestLike } from '@/lib/actions-types';
import { hasFeature, lockCopy, lockReason, type FeatureKey } from '@/lib/entitlements';
import { isMissingRelation, vendorRpc } from '@/lib/rpc';
import { cleanPgMessage, translateRaise } from '@/lib/raise-translation';
import { FeatureLockedError, getVendorContext, type VendorClient, type VendorSummary } from '@/lib/vendor';

export type { ActionErrorCode, ActionFailure, ActionResult, ActionSuccess } from '@/lib/actions-types';
export type { VendorClient } from '@/lib/vendor';

export type VendorActionFn<TInput, TOutput> = (input: TInput) => Promise<ActionResult<TOutput>>;

export interface VendorActionContext {
  /** `auth.uid()` of the owner running the action. */
  userId: string;
  vendorId: string;
  vendor: VendorSummary;
  /** The action name, for logging and audit. */
  name: string;
}

export type ActionHandler<TInput, TOutput> = (
  sb: VendorClient,
  input: TInput,
  ctx: VendorActionContext,
) => Promise<TOutput>;

/** Throw this from a handler to fail with a message the vendor should read verbatim. */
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
    | { success: false; error: { issues: ReadonlyArray<{ path: PropertyKey[]; message: string }> } };
}

export interface VendorActionAudit<TInput, TOutput> {
  /** Extra detail for the audit row's `meta`. Never put PII you would not show the vendor. */
  meta?: (input: TInput, output: TOutput) => Record<string, unknown>;
}

export interface VendorActionOptions<TInput, TOutput> {
  /** zod schema for the untrusted client input. Failure → `invalid_input`. */
  schema?: InputSchema<TInput>;
  /** Entitlement the action needs; missing → `feature_locked` with the reason spelled out. */
  feature?: FeatureKey;
  /** Paths to `revalidatePath` after success. */
  revalidate?: readonly string[] | ((input: TInput, output: TOutput) => readonly string[]);
  /**
   * Only for actions that do NOT go through a `vendor_*` RPC (those audit themselves).
   * Writes `vendor_audit_log` via `vendor_log_event(name, meta)`.
   */
  audit?: true | VendorActionAudit<TInput, TOutput>;
}

export function vendorAction<TInput = void, TOutput = void>(
  name: string,
  fn: ActionHandler<TInput, TOutput>,
  opts: VendorActionOptions<TInput, TOutput> = {},
): VendorActionFn<TInput, TOutput> {
  return async function runVendorAction(rawInput: TInput): Promise<ActionResult<TOutput>> {
    let input = rawInput;
    if (opts.schema) {
      const parsed = opts.schema.safeParse(rawInput);
      if (!parsed.success) return fail('invalid_input', formatIssues(parsed.error.issues));
      input = parsed.data;
    }

    let sb: VendorClient;
    let vendorCtx: Awaited<ReturnType<typeof getVendorContext>>;
    try {
      [sb, vendorCtx] = await Promise.all([createServerClient(), getVendorContext()]);
    } catch (e) {
      return fail('unknown', describeError(e).message);
    }

    if (!vendorCtx) return fail('unauthenticated', 'Your session has expired. Sign in again.');
    if (!vendorCtx.vendor) {
      return fail('no_vendor', 'This account has no stall yet. Finish onboarding first.');
    }
    if (opts.feature && !hasFeature(vendorCtx.entitlements, opts.feature)) {
      const reason = lockReason(vendorCtx.entitlements, opts.feature) ?? 'plan';
      return fail('feature_locked', lockCopy(reason, opts.feature).title);
    }

    const ctx: VendorActionContext = {
      userId: vendorCtx.user.id,
      vendorId: vendorCtx.vendor.id,
      vendor: vendorCtx.vendor,
      name,
    };

    try {
      const output = await fn(sb, input, ctx);

      if (opts.audit) await writeAudit(sb, name, input, output, opts.audit);

      const paths =
        typeof opts.revalidate === 'function' ? opts.revalidate(input, output) : opts.revalidate;
      for (const path of paths ?? []) revalidatePath(path);

      return { ok: true, data: output };
    } catch (e) {
      const { code, message } = describeError(e);
      // Codes and messages only — never the input, which may hold PII.
      console.error(`[vendorAction] ${name} failed: ${code} — ${message}`);
      return fail(code, message);
    }
  };
}

function fail(code: ActionErrorCode, error: string): ActionFailure {
  return { ok: false, error, code };
}

/**
 * `unwrap(await sb.rpc(...))` / `unwrap(await sb.from(...).select().single())` — throws the
 * PostgREST error so `vendorAction` can translate it, otherwise returns `data`.
 */
export function unwrap<T>(result: { data: T | null; error: PostgrestLike | null }): T {
  if (result.error) throw result.error;
  return result.data as T;
}

// ---------------------------------------------------------------------------
// Error normalisation
// ---------------------------------------------------------------------------

function isPostgrestLike(e: unknown): e is PostgrestLike {
  return typeof e === 'object' && e !== null && typeof (e as PostgrestLike).message === 'string';
}

/** Map a thrown value to `{ code, message }` a vendor can act on. */
export function describeError(e: unknown): { code: ActionErrorCode; message: string } {
  if (e instanceof ActionError) return { code: e.code, message: e.message };
  if (e instanceof FeatureLockedError) return { code: 'feature_locked', message: e.message };

  if (isPostgrestLike(e)) {
    const code = e.code ?? '';
    switch (code) {
      case '42501':
        return { code: 'forbidden', message: "You don't have permission to do that." };
      case '23505':
        return { code: 'conflict', message: 'That already exists. Check for a duplicate first.' };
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
          message: e.details ? `That value isn't allowed: ${e.details}` : "That value isn't allowed.",
        };
      case 'PGRST116':
        return { code: 'not_found', message: 'That record no longer exists.' };
      case 'PGRST202':
      case 'PGRST205':
      case '42883':
      case '42P01':
        return {
          code: 'rpc_missing',
          message: "This isn't available yet — the database update behind it has not been deployed.",
        };
      case 'PGRST301':
      case '401':
        return { code: 'unauthenticated', message: 'Your session has expired. Sign in again.' };
      case 'P0001':
      case 'P0002':
      case 'P0003':
      case 'P0004':
        // `raise exception '<snake_code>'` inside a vendor_* RPC (Obi's convention).
        return translateRaise(e);
      default:
        if (isMissingRelation(e)) {
          return {
            code: 'rpc_missing',
            message: "This isn't available yet — the database update behind it has not been deployed.",
          };
        }
        return { code: 'unknown', message: cleanPgMessage(e.message) || 'Something went wrong.' };
    }
  }

  if (e instanceof Error) return { code: 'unknown', message: e.message || 'Something went wrong.' };
  return { code: 'unknown', message: 'Something went wrong.' };
}


function formatIssues(issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>): string {
  if (!issues.length) return 'Check the form and try again.';
  return issues
    .slice(0, 3)
    .map((i) => (i.path.length ? `${i.path.map(String).join('.')}: ${i.message}` : i.message))
    .join(' · ');
}

// ---------------------------------------------------------------------------
// Audit for non-RPC writes — through the whitelisted `vendor_log_event`
// ---------------------------------------------------------------------------

async function writeAudit<TInput, TOutput>(
  sb: VendorClient,
  name: string,
  input: TInput,
  output: TOutput,
  audit: true | VendorActionAudit<TInput, TOutput>,
): Promise<void> {
  const meta = audit === true ? {} : (audit.meta?.(input, output) ?? {});
  try {
    await vendorRpc(sb, 'vendor_log_event', {
      _action: name,
      _meta: { ...meta, ...(await requestMeta()) },
    });
  } catch (e) {
    if (isMissingRelation(e as PostgrestLike)) {
      console.warn(`[vendorAction] ${name}: vendor_log_event not deployed — audit skipped.`);
      return;
    }
    // The write itself succeeded; surface the audit gap loudly rather than fail the vendor.
    throw new ActionError(
      'The change was saved but could not be recorded in your activity log. Tell support.',
      'unknown',
    );
  }
}

/** Browser IP + UA for audit rows (`vendor__audit` lifts them out of `_meta` into columns). */
export async function requestMeta(): Promise<{ ip: string | null; user_agent: string | null }> {
  try {
    const h = await headers();
    const forwarded = h.get('x-forwarded-for');
    return {
      user_agent: h.get('user-agent'),
      ip: forwarded ? (forwarded.split(',')[0]?.trim() ?? null) : (h.get('x-real-ip') ?? null),
    };
  } catch {
    return { ip: null, user_agent: null };
  }
}
