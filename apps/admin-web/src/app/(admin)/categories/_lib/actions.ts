'use server';

import { z } from 'zod';
import { adminAction, unwrap } from '@/lib/actions';
import type { CategoryRow } from '@/components/commerce/types';
import { categoryFormSchema, toCategoryPayload } from './schemas';

export const upsertCategory = adminAction(
  'category.upsert',
  async (sb, input: z.infer<typeof categoryFormSchema>) => {
    const payload = toCategoryPayload(input);
    return unwrap(await sb.rpc('admin_upsert_category', { _payload: payload })) as CategoryRow;
  },
  { schema: categoryFormSchema, revalidate: () => ['/categories'] },
);

/** Partial upsert for the inline "enabled" switch — only sends `id` + `is_enabled`. */
const enabledSchema = z.object({ id: z.string().uuid(), is_enabled: z.boolean() });

export const setCategoryEnabled = adminAction(
  'category.set_enabled',
  async (sb, input: z.infer<typeof enabledSchema>) =>
    unwrap(
      await sb.rpc('admin_upsert_category', {
        _payload: { id: input.id, is_enabled: input.is_enabled },
      }),
    ) as CategoryRow,
  { schema: enabledSchema, revalidate: () => ['/categories'] },
);

const deleteSchema = z.object({ id: z.string().uuid() });

export const deleteCategory = adminAction(
  'category.delete',
  async (sb, input: z.infer<typeof deleteSchema>) => {
    unwrap(await sb.rpc('admin_delete_category', { _id: input.id }));
  },
  { schema: deleteSchema, revalidate: () => ['/categories'] },
);

const reorderSchema = z.object({ ids: z.array(z.string().uuid()).min(1) });

export const reorderCategories = adminAction(
  'category.reorder',
  async (sb, input: z.infer<typeof reorderSchema>) => {
    unwrap(await sb.rpc('admin_reorder_categories', { _ids: input.ids }));
  },
  { schema: reorderSchema, revalidate: () => ['/categories'] },
);
