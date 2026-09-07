'use server';

/**
 * Menu/inventory item mutations, shared by `/menu` (cross-vendor) and the Menu tab on
 * `/vendors/[id]` — a genuine cross-route piece, so it lives here rather than forking
 * into one route's `_lib/actions.ts`.
 */
import { z } from 'zod';
import { adminAction, unwrap } from '@/lib/actions';
import type { MenuItemRow } from './types';
import { menuItemFormSchema, toMenuItemPayload } from './menu-item-schemas';

export const upsertMenuItem = adminAction(
  'menu_item.upsert',
  async (sb, input: z.infer<typeof menuItemFormSchema>) => {
    const payload = toMenuItemPayload(input);
    return unwrap(await sb.rpc('admin_upsert_menu_item', { _payload: payload })) as MenuItemRow;
  },
  {
    schema: menuItemFormSchema,
    revalidate: (i) => ['/menu', `/vendors/${i.vendor_id}`],
  },
);

const availabilitySchema = z.object({
  kind: z.enum(['menu', 'inventory']),
  id: z.string().uuid(),
  available: z.boolean(),
  /** Only used to revalidate the vendor detail page too; not sent to the RPC. */
  vendorId: z.string().uuid().optional(),
});

export const setMenuItemAvailability = adminAction(
  'menu_item.set_availability',
  async (sb, input: z.infer<typeof availabilitySchema>) =>
    unwrap(
      await sb.rpc('admin_set_menu_item_availability', {
        _kind: input.kind,
        _id: input.id,
        _available: input.available,
      }),
    ) as MenuItemRow,
  {
    schema: availabilitySchema,
    revalidate: (i) => (i.vendorId ? ['/menu', `/vendors/${i.vendorId}`] : ['/menu']),
  },
);

const bulkAvailabilitySchema = z.object({
  items: z.array(z.object({ kind: z.enum(['menu', 'inventory']), id: z.string().uuid() })).min(1),
  available: z.boolean(),
  vendorId: z.string().uuid().optional(),
});

export const bulkSetMenuAvailability = adminAction(
  'menu_item.bulk_set_availability',
  async (sb, input: z.infer<typeof bulkAvailabilitySchema>) =>
    unwrap(
      await sb.rpc('admin_bulk_set_menu_availability', {
        _items: input.items,
        _available: input.available,
      }),
    ),
  {
    schema: bulkAvailabilitySchema,
    revalidate: (i) => (i.vendorId ? ['/menu', `/vendors/${i.vendorId}`] : ['/menu']),
  },
);

const deleteSchema = z.object({
  kind: z.enum(['menu', 'inventory']),
  id: z.string().uuid(),
  vendorId: z.string().uuid().optional(),
});

export const deleteMenuItem = adminAction(
  'menu_item.delete',
  async (sb, input: z.infer<typeof deleteSchema>) => {
    unwrap(await sb.rpc('admin_delete_menu_item', { _kind: input.kind, _id: input.id }));
  },
  {
    schema: deleteSchema,
    revalidate: (i) => (i.vendorId ? ['/menu', `/vendors/${i.vendorId}`] : ['/menu']),
  },
);
