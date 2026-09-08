/**
 * Client-safe types for the action pattern. `lib/actions.ts` is server-only, so
 * client components (ConfirmDialog, forms) import the result shapes from here.
 */
export type ActionErrorCode =
  | 'unauthenticated'
  | 'forbidden'
  | 'no_vendor'
  | 'feature_locked'
  | 'invalid_input'
  | 'not_found'
  | 'conflict'
  | 'rpc_missing'
  | 'rejected'
  | 'unknown';

export type ActionFailure = { ok: false; error: string; code: ActionErrorCode };
export type ActionSuccess<T> = { ok: true; data: T };
export type ActionResult<T = void> = ActionSuccess<T> | ActionFailure;

export interface PostgrestLike {
  message: string;
  code?: string;
  details?: string | null;
  hint?: string | null;
}
