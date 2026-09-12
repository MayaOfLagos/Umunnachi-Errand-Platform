'use server';

import { revalidatePath } from 'next/cache';
import { createServerClient, getUser } from '@errand/api-client/server';
import { addressError, type AddressResult, type SavedAddress, type Village } from '@/lib/addresses';

/**
 * Saved addresses, server side.
 *
 * Every write goes through one of the four audited RPCs in `20260912000003`.
 * None of them takes a customer id — they resolve the caller from the JWT — so
 * there is no "whose address is this?" decision for this file to get wrong, and
 * nothing here ever touches the service-role key.
 *
 * The `rpc` call is cast once, in `rpcClient()` below, because
 * `packages/db-types` does not know about these functions until
 * `pnpm db:types` is regenerated against the applied migration. That cast is
 * the only untyped seam in this slice and it disappears the moment the types
 * are regenerated.
 */

type RpcName =
  | 'customer_addresses_list'
  | 'customer_villages'
  | 'customer_add_address'
  | 'customer_update_address'
  | 'customer_set_default_address'
  | 'customer_delete_address';

interface RpcClient {
  rpc(name: RpcName, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: PgError | null }>;
}

interface PgError {
  message: string;
  details?: string | null;
  code?: string;
}

async function rpcClient() {
  const sb = await createServerClient();
  // See the note above: one cast, one place, removed when db:types catches up.
  return sb as unknown as RpcClient;
}

function fail(error: PgError): { ok: false; error: string } {
  return { ok: false, error: addressError(error.message, error.details) };
}

/* -------------------------------------------------------------------------- */
/* reads                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * The caller's saved addresses, default first. Returns `[]` for a signed-out
 * visitor rather than throwing: checkout and the address list both render a
 * perfectly good empty state, and a redirect belongs to the page, not here.
 */
export async function listAddresses(): Promise<SavedAddress[]> {
  const user = await getUser();
  if (!user) return [];
  const sb = await rpcClient();
  const { data, error } = await sb.rpc('customer_addresses_list');
  if (error || !Array.isArray(data)) return [];
  return data as SavedAddress[];
}

/**
 * The villages the picker offers, with their centre points.
 *
 * `customer_villages()` rather than a select on `villages`, because a geography
 * column reaches PostgREST as WKB hex and the centre point is the whole reason
 * this list exists. Every centre is inside the service area by definition, so
 * an address anchored on one always has a usable point — which is what makes
 * "I would rather not share my location" a supported answer instead of a dead
 * end.
 */
export async function listVillages(): Promise<Village[]> {
  const sb = await rpcClient();
  const { data, error } = await sb.rpc('customer_villages');
  if (error || !Array.isArray(data)) return [];
  return data as Village[];
}

/* -------------------------------------------------------------------------- */
/* writes                                                                     */
/* -------------------------------------------------------------------------- */

export interface AddressInput {
  label: string;
  line1: string;
  line2?: string;
  lng: number;
  lat: number;
  isDefault?: boolean;
}

function revalidate(): void {
  revalidatePath('/checkout');
  revalidatePath('/profile/addresses');
  revalidatePath('/profile');
}

export async function addAddress(input: AddressInput): Promise<AddressResult<SavedAddress>> {
  const sb = await rpcClient();
  const { data, error } = await sb.rpc('customer_add_address', {
    _payload: {
      label: input.label,
      line1: input.line1,
      line2: input.line2 ?? null,
      lng: input.lng,
      lat: input.lat,
      is_default: input.isDefault ?? false,
    },
  });
  if (error) return fail(error);
  revalidate();
  return { ok: true, data: data as SavedAddress };
}

export async function updateAddress(
  id: string,
  input: Partial<AddressInput>,
): Promise<AddressResult<SavedAddress>> {
  const payload: Record<string, unknown> = {};
  if (input.label !== undefined) payload.label = input.label;
  if (input.line1 !== undefined) payload.line1 = input.line1;
  if (input.line2 !== undefined) payload.line2 = input.line2 || null;
  // lng and lat move together or not at all: the RPC re-derives the village
  // from the pin, and half a pin is a bug in this file, not a request to guess.
  if (input.lng !== undefined && input.lat !== undefined) {
    payload.lng = input.lng;
    payload.lat = input.lat;
  }

  const sb = await rpcClient();
  const { data, error } = await sb.rpc('customer_update_address', {
    _address_id: id,
    _payload: payload,
  });
  if (error) return fail(error);
  revalidate();
  return { ok: true, data: data as SavedAddress };
}

export async function setDefaultAddress(id: string): Promise<AddressResult<SavedAddress>> {
  const sb = await rpcClient();
  const { data, error } = await sb.rpc('customer_set_default_address', { _address_id: id });
  if (error) return fail(error);
  revalidate();
  return { ok: true, data: data as SavedAddress };
}

export async function deleteAddress(id: string): Promise<AddressResult<{ id: string }>> {
  const sb = await rpcClient();
  const { error } = await sb.rpc('customer_delete_address', { _address_id: id });
  if (error) return fail(error);
  revalidate();
  return { ok: true, data: { id } };
}
