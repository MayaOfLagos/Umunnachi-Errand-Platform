'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createBrowserClient } from '@errand/api-client/browser';
import type { SavedAddress, Village } from '@/lib/addresses';

/**
 * The caller's saved addresses and the villages the picker offers.
 *
 * Read straight from the browser client rather than through a server action,
 * because both are reads: `customer_addresses_list` resolves the caller from
 * the JWT and `customer_villages` is public reference data. A server action for
 * a read would cost a POST round trip and buy nothing — writes still go through
 * `_lib/address-actions.ts`, which is where `revalidatePath` belongs.
 *
 * `location geography(point)` never crosses this boundary: both RPCs split the
 * point into lng/lat server side, because a geography column reaches PostgREST
 * as WKB hex that no UI can use.
 *
 * The failure mode is an empty list, not an error. Checkout renders "add your
 * first address" perfectly well for a customer who has none, and that is also
 * the right thing to show when the network is having a bad moment — the
 * customer's next tap re-reads it.
 */
export function useAddresses() {
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [villages, setVillages] = useState<Village[]>([]);
  const [loading, setLoading] = useState(true);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    const sb = createBrowserClient() as unknown as {
      rpc(name: string): PromiseLike<{ data: unknown; error: unknown }>;
    };
    const [addressRes, villageRes] = await Promise.all([
      sb.rpc('customer_addresses_list'),
      sb.rpc('customer_villages'),
    ]);
    if (!alive.current) return;
    setAddresses(Array.isArray(addressRes.data) ? (addressRes.data as SavedAddress[]) : []);
    setVillages(Array.isArray(villageRes.data) ? (villageRes.data as Village[]) : []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { addresses, villages, loading, setAddresses, refresh };
}
