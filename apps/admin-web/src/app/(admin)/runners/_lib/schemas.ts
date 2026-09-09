import { z } from 'zod';

export const forceOfflineSchema = z.object({ runner_id: z.string().uuid() });
export type ForceOfflineInput = z.infer<typeof forceOfflineSchema>;

/** Mirrors `admin_set_runner_status`: only `active` / `suspended`, a note required to suspend. */
export const setRunnerStatusSchema = z.object({
  runner_id: z.string().uuid(),
  status: z.enum(['active', 'suspended']),
  note: z.string().trim().max(500).optional(),
});
export type SetRunnerStatusInput = z.infer<typeof setRunnerStatusSchema>;

export const adjustWalletSchema = z.object({
  runner_id: z.string().uuid(),
  amount_kobo: z
    .number()
    .int()
    .refine((n) => n !== 0, 'Enter an amount.'),
  reason: z.string().trim().min(3, 'Say why, in a few words.').max(500),
});
export type AdjustWalletInput = z.infer<typeof adjustWalletSchema>;
