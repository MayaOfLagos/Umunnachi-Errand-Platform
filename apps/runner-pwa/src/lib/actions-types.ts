/**
 * Client-safe result shapes. `lib/actions.ts` is server-only, so client
 * components — `<ConfirmDrawer>`, forms, anything with an `onConfirm` — import
 * the types from here instead and never pull the server module into a bundle.
 */
export type ActionErrorCode =
  | 'unauthenticated'
  | 'forbidden'
  | 'no_runner'
  | 'suspended'
  | 'invalid_input'
  | 'not_found'
  | 'conflict'
  | 'rpc_missing'
  | 'rejected'
  | 'unknown';

export type ActionFailure = { ok: false; error: string; code: ActionErrorCode };
export type ActionSuccess<T> = { ok: true; data: T };
export type ActionResult<T = void> = ActionSuccess<T> | ActionFailure;

/** The shape of a PostgREST error, without importing the client to say so. */
export interface PostgrestLike {
  message: string;
  code?: string;
  details?: string | null;
  hint?: string | null;
}
