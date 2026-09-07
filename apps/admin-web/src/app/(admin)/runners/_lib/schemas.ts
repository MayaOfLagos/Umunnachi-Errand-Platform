import { z } from 'zod';

export const forceOfflineSchema = z.object({ user_id: z.string().uuid() });
export type ForceOfflineInput = z.infer<typeof forceOfflineSchema>;

export const setSuspendedSchema = z.object({
  user_id: z.string().uuid(),
  suspended: z.boolean(),
  reason: z.string().trim().min(3, 'Say why, in a few words.').max(500),
});
export type SetSuspendedInput = z.infer<typeof setSuspendedSchema>;

export const adjustWalletSchema = z.object({
  user_id: z.string().uuid(),
  amount_kobo: z
    .number()
    .int()
    .refine((n) => n !== 0, 'Enter an amount.'),
  reason: z.string().trim().min(3, 'Say why, in a few words.').max(500),
});
export type AdjustWalletInput = z.infer<typeof adjustWalletSchema>;

export const runnerRoleSchema = z.object({ user_id: z.string().uuid() });
export type RunnerRoleInput = z.infer<typeof runnerRoleSchema>;
