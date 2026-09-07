import { z } from 'zod';

export const customerDetailSchema = z.object({ id: z.string().uuid() });
export type CustomerDetailInput = z.infer<typeof customerDetailSchema>;

export const adjustWalletSchema = z.object({
  user_id: z.string().uuid(),
  amount_kobo: z
    .number()
    .int()
    .refine((n) => n !== 0, 'Enter an amount.'),
  reason: z.string().trim().min(3, 'Say why, in a few words.').max(500),
});
export type AdjustWalletInput = z.infer<typeof adjustWalletSchema>;

export const setBannedSchema = z.object({
  user_id: z.string().uuid(),
  banned: z.boolean(),
  reason: z.string().trim().min(3, 'Say why, in a few words.').max(500),
});
export type SetBannedInput = z.infer<typeof setBannedSchema>;
