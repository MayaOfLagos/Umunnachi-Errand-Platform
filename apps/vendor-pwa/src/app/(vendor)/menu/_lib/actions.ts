'use server';

/**
 * Menu actions — the only way `/menu` writes anything. Every mutation goes through
 * `vendorAction` (feature: 'menu') onto the catalogue RPCs (`vendor_upsert_menu_item`,
 * `vendor_set_menu_availability`, `vendor_delete_menu_item`), which audit themselves
 * (see docs/vendor-build/08-FINDINGS.md, Obi 03:20 — vendor_menu unifies menu + inventory,
 * kind = 'menu' here throughout).
 */
import { z } from 'zod';
import { unwrap, vendorAction } from '@/lib/actions';
import type { Json } from '@/lib/rpc';

const sectionSchema = z.enum(['starter', 'main', 'side', 'drink', 'dessert', 'combo', 'other']);

const upsertSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1, 'Give the dish a name').max(80, 'Keep it under 80 characters'),
  description: z.string().trim().max(500).optional(),
  section: sectionSchema,
  price_kobo: z
    .number({ invalid_type_error: 'Enter a price' })
    .int()
    .positive('Enter a price above ₦0'),
  is_available: z.boolean(),
  image_path: z.string().nullable(),
});

export const upsertMenuItem = vendorAction(
  'menu.upsert',
  async (sb, input: z.infer<typeof upsertSchema>) =>
    unwrap(
      await sb.rpc('vendor_upsert_menu_item', {
        _payload: {
          ...(input.id ? { id: input.id } : {}),
          name: input.name,
          description: input.description?.trim() || null,
          section: input.section,
          price_kobo: input.price_kobo,
          is_available: input.is_available,
          image_path: input.image_path,
        } as Json,
      }),
    ),
  { schema: upsertSchema, feature: 'menu', revalidate: ['/menu'] },
);

const availabilitySchema = z.object({ id: z.string().uuid(), available: z.boolean() });

export const setMenuAvailability = vendorAction(
  'menu.availability',
  async (sb, input: z.infer<typeof availabilitySchema>) =>
    unwrap(
      await sb.rpc('vendor_set_menu_availability', {
        _id: input.id,
        _available: input.available,
        _kind: 'menu',
      }),
    ),
  { schema: availabilitySchema, feature: 'menu', revalidate: ['/menu'] },
);

const deleteSchema = z.object({ id: z.string().uuid() });

export const deleteMenuItem = vendorAction(
  'menu.delete',
  async (sb, input: z.infer<typeof deleteSchema>) =>
    unwrap(await sb.rpc('vendor_delete_menu_item', { _id: input.id, _kind: 'menu' })),
  { schema: deleteSchema, feature: 'menu', revalidate: ['/menu'] },
);
