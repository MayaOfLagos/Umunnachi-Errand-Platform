/**
 * `runnerAction` — the one way this app writes anything.
 *
 *   // src/app/(runner)/_lib/actions.ts
 *   'use server';
 *   import { runnerAction, unwrap } from '@/lib/actions';
 *   import { z } from 'zod';
 *
 *   const schema = z.object({ status: z.enum(['online', 'offline']) });
 *
 *   export const setStatus = runnerAction(
 *     'runner.status',
 *     async (sb, input) => unwrap(await sb.rpc('runner_set_status', { _status: input.status })),
 *     { schema, revalidate: ['/'] },
 *   );
 *
 * In order: parse `input` with the zod schema → get the cookie-bound client and
 * the runner context → require a signed-in user who *is* a runner → refuse if
 * the account is suspended → run the handler → `revalidatePath` → return
 * `{ ok: true, data }`. Anything thrown becomes `{ ok: false, error, code }`
 * with the error already in plain English.
 *
 * Two things it deliberately does not do:
 *
 * - **It does not write audit rows.** Every mutation on this app goes through a
 *   `runner_*` RPC, and those audit themselves (`02-GUIDELINES.md` §4). A
 *   wrapper writing a second row would double-count every action. If you find
 *   yourself wanting an audit here, what you actually want is an RPC.
 * - **It never touches the service-role key.** Not here, not anywhere in app
 *   code. Every write runs as the rider, under RLS.
 *
 * Server only.
 */
import 'server-only';

import { revalidatePath } from 'next/cache';
import type {
  ActionErrorCode,
  ActionFailure,
  ActionResult,
  PostgrestLike,
} from '@/lib/actions-types';
import { cleanPgMessage, translateRaise } from '@/lib/raise-translation';
import { getRunnerContext, type RunnerClient, type RunnerSummary } from '@/lib/runner';
import { createServerClient } from '@errand/api-client/server';

export type {
  ActionErrorCode,
  ActionFailure,
  ActionResult,
  ActionSuccess,
} from '@/lib/actions-types';
export type { RunnerClient } from '@/lib/runner';

export interface RunnerActionContext {
  /** `auth.uid()` of the rider running the action. */
  userId: string;
  /** Same value — `runners.user_id` is the primary key — named for readability. */
  runnerId: string;
  runner: RunnerSummary;
  /** The action name, for the server log. */
  name: string;
}

export type ActionHandler<TInput, TOutput> = (
  sb: RunnerClient,
  input: TInput,
  ctx: RunnerActionContext,
) => Promise<TOutput>;

export type RunnerActionFn<TInput, TOutput> = (input: TInput) => Promise<ActionResult<TOutput>>;

/** Throw this to fail with a message the rider should read exactly as written. */
export class ActionError extends Error {
  readonly code: ActionErrorCode;
  constructor(message: string, code: ActionErrorCode = 'rejected') {
    super(message);
    this.name = 'ActionError';
    this.code = code;
  }
}

/** Minimal zod-compatible surface, so `schema` accepts any `z.ZodType<TInput>`. */
export interface InputSchema<TInput> {
  safeParse(input: unknown):
    | { success: true; data: TInput }
    | {
        success: false;
        error: { issues: ReadonlyArray<{ path: PropertyKey[]; message: string }> };
      };
}

export interface RunnerActionOptions<TInput, TOutput> {
  /** zod schema for the untrusted client input. Failure → `invalid_input`. */
  schema?: InputSchema<TInput>;
  /** Paths to revalidate after success. */
  revalidate?: readonly string[] | ((input: TInput, output: TOutput) => readonly string[]);
  /**
   * Let a suspended rider run this anyway. Almost nothing should: a suspended
   * account cannot go online or take a job. Reading their own wallet is fine.
   */
  allowSuspended?: boolean;
}

export function runnerAction<TInput = void, TOutput = void>(
  name: string,
  fn: ActionHandler<TInput, TOutput>,
  opts: RunnerActionOptions<TInput, TOutput> = {},
): RunnerActionFn<TInput, TOutput> {
  return async function run(rawInput: TInput): Promise<ActionResult<TOutput>> {
    let input = rawInput;
    if (opts.schema) {
      const parsed = opts.schema.safeParse(rawInput);
      if (!parsed.success) return fail('invalid_input', formatIssues(parsed.error.issues));
      input = parsed.data;
    }

    let sb: RunnerClient;
    let ctx: Awaited<ReturnType<typeof getRunnerContext>>;
    try {
      [sb, ctx] = await Promise.all([createServerClient(), getRunnerContext()]);
    } catch (e) {
      return fail('unknown', describeError(e).message);
    }

    if (!ctx) return fail('unauthenticated', 'Your session has expired. Sign in again.');
    if (!ctx.runner) {
      return fail('no_runner', 'This account is not set up as a runner yet. Talk to Errand.');
    }
    if (ctx.runner.isSuspended && !opts.allowSuspended) {
      return fail(
        'suspended',
        ctx.runner.suspendedReason
          ? `Your account is suspended (${ctx.runner.suspendedReason}). Talk to Errand support.`
          : 'Your account is suspended. Talk to Errand support.',
      );
    }

    try {
      const output = await fn(sb, input, {
        userId: ctx.user.id,
        runnerId: ctx.runner.id,
        runner: ctx.runner,
        name,
      });

      const paths =
        typeof opts.revalidate === 'function' ? opts.revalidate(input, output) : opts.revalidate;
      for (const path of paths ?? []) revalidatePath(path);

      return { ok: true, data: output };
    } catch (e) {
      const { code, message } = describeError(e);
      // Code and message only. `input` can hold a pickup code, an OTP or a phone
      // number, and none of those belong in a server log.
      console.error(`[runnerAction] ${name} failed: ${code} — ${message}`);
      return fail(code, message);
    }
  };
}

function fail(code: ActionErrorCode, error: string): ActionFailure {
  return { ok: false, error, code };
}

/**
 * `unwrap(await sb.rpc(...))` — throws the PostgREST error so `runnerAction` can
 * translate it, and returns the data otherwise.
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

/** Map anything thrown to a `{ code, message }` a rider can act on. */
export function describeError(e: unknown): { code: ActionErrorCode; message: string } {
  if (e instanceof ActionError) return { code: e.code, message: e.message };

  if (isPostgrestLike(e)) {
    switch (e.code ?? '') {
      case '42501':
        return { code: 'forbidden', message: 'You do not have permission to do that.' };
      case '23505':
        return { code: 'conflict', message: 'That already exists.' };
      case '23503':
        return {
          code: 'conflict',
          message: 'That cannot be changed because something else still depends on it.',
        };
      case '23514':
      case '22P02':
      case '22023':
      case '22001':
        return {
          code: 'invalid_input',
          message: e.details
            ? `That value is not allowed: ${e.details}`
            : 'That value is not allowed.',
        };
      case 'PGRST116':
        return { code: 'not_found', message: 'That no longer exists.' };
      // The function or view is not deployed yet — Obiora's migration has not
      // landed. Say so plainly rather than pretending the rider did something.
      case 'PGRST202':
      case 'PGRST205':
      case '42883':
      case '42P01':
        return { code: 'rpc_missing', message: 'This is not switched on yet. Try again later.' };
      case 'PGRST301':
      case '401':
        return { code: 'unauthenticated', message: 'Your session has expired. Sign in again.' };
      case 'P0001':
      case 'P0002':
      case 'P0003':
      case 'P0004':
        return translateRaise(e);
      default:
        if (isMissingRelation(e)) {
          return { code: 'rpc_missing', message: 'This is not switched on yet. Try again later.' };
        }
        return { code: 'unknown', message: cleanPgMessage(e.message) || 'Something went wrong.' };
    }
  }

  if (e instanceof Error) return { code: 'unknown', message: e.message || 'Something went wrong.' };
  return { code: 'unknown', message: 'Something went wrong.' };
}

/** PostgREST "relation/function does not exist" — the migration is not on main yet. */
export function isMissingRelation(error: PostgrestLike | null | undefined): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  return (
    code === '42P01' ||
    code === '42883' ||
    code === 'PGRST202' ||
    code === 'PGRST205' ||
    /does not exist|Could not find the (function|table)/i.test(error.message)
  );
}

function formatIssues(issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>): string {
  if (!issues.length) return 'Check what you entered and try again.';
  return issues
    .slice(0, 2)
    .map((i) => (i.path.length ? `${i.path.map(String).join('.')}: ${i.message}` : i.message))
    .join(' · ');
}
