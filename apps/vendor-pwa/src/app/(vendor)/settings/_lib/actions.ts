'use server';

import { z } from 'zod';
import { unwrap, vendorAction } from '@/lib/actions';
import type { Json } from '@/lib/rpc';

const storeSchema = z.object({
  name: z.string().trim().min(2).max(80),
  tagline: z.string().trim().max(120).nullable(),
  category: z.enum(['food', 'groceries', 'pharmacy', 'other']),
  marketId: z.string().uuid().nullable(),
  villageId: z.string().uuid().nullable(),
  lat: z.number().min(-90).max(90).nullable(),
  lng: z.number().min(-180).max(180).nullable(),
  phone: z.string().trim().max(20).nullable(),
  opensAt: z.string().nullable(),
  closesAt: z.string().nullable(),
  minOrderKobo: z.number().int().min(0),
});

export const updateStore = vendorAction(
  'store.update',
  async (sb, input: z.infer<typeof storeSchema>) => {
    const payload: Record<string, Json> = {
      name: input.name,
      tagline: input.tagline,
      category: input.category,
      market_id: input.marketId,
      village_id: input.villageId,
      phone: input.phone,
      opens_at: input.opensAt,
      closes_at: input.closesAt,
      min_order_kobo: input.minOrderKobo,
    };
    if (input.lat != null && input.lng != null) {
      payload.lat = input.lat;
      payload.lng = input.lng;
    }
    return unwrap(await sb.rpc('vendor_update_store', { _payload: payload }));
  },
  { schema: storeSchema, revalidate: ['/settings', '/'] },
);
