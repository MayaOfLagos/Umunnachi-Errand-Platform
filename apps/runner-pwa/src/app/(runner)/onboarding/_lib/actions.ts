'use server';

import { z } from 'zod';
import type { Database } from '@errand/db-types';
import { ActionError, runnerAction, unwrap } from '@/lib/actions';

// `Database` has no exported `Json` alias, so it is pulled off a real jsonb
// column instead of duplicating the recursive type by hand.
type Json = Database['public']['Tables']['runners']['Row']['preferences'];

const jsonValue = z
  .union([z.string(), z.number(), z.boolean(), z.record(z.string(), z.unknown())])
  .nullable();

const saveSchema = z.object({
  key: z.string().min(1),
  value: jsonValue.optional(),
  filePath: z.string().min(1).max(300).nullable().optional(),
});

/**
 * One answer, any requirement type. The RPC validates by the requirement's
 * `type` and refuses once `approved` or `submitted` — see `kyc_approved_locked`
 * / `kyc_under_review` in `RAISE_MESSAGES`.
 *
 * `allowSuspended: true` — completing Know-Your-Rider is exactly what an
 * account on hold for an incomplete profile needs to be able to do. Suspension
 * blocks going online and taking jobs (`runner_set_status`), not filling in a
 * form. The seed pairs its `suspended` rider with its `not_started` KYC on
 * purpose (rider #9 is both), so this is a real path, not a hypothetical one.
 */
export const saveKycAnswer = runnerAction(
  'kyc.save_answer',
  async (sb, input: z.infer<typeof saveSchema>) =>
    unwrap(
      await sb.rpc('runner_save_kyc_answer', {
        _key: input.key,
        _value: (input.value ?? null) as unknown as Json,
        _file_path: input.filePath ?? undefined,
      }),
    ),
  { schema: saveSchema, revalidate: ['/onboarding', '/account'], allowSuspended: true },
);

/** Submits for review — the RPC itself refuses when a required answer is missing. */
export const submitKyc = runnerAction(
  'kyc.submit',
  async (sb) => unwrap(await sb.rpc('runner_submit_kyc')),
  { revalidate: ['/onboarding', '/account'], allowSuspended: true },
);

// Permissive on purpose: a real upload path is `<runnerId>/<key>/<timestamp>-<name>`,
// two slashes by design (`wizard.tsx`), and the ownership check below is the guard.
const fileUrlSchema = z.object({ path: z.string().min(1).max(300) });

/**
 * A short-lived signed URL to view/preview a KYC file (private bucket, owner + admin only).
 *
 * The path arrives from the browser, so it is refused unless it sits in the caller's
 * own folder — the guard F13 put on the vendor's twin
 * (`apps/vendor-pwa/src/app/(vendor)/onboarding/_lib/actions.ts`), fix-second build P4.
 * Storage RLS on `runner-kyc` already refuses another rider's object; this is the second
 * lock, on the side the untrusted input comes in, for a bucket that holds every rider's
 * ID document and licence.
 */
export const getKycFileUrl = runnerAction(
  'kyc.file_url',
  async (sb, input: z.infer<typeof fileUrlSchema>, ctx) => {
    const segments = input.path.split('/');
    if (!input.path.startsWith(`${ctx.runnerId}/`) || segments.includes('..')) {
      throw new ActionError('That file does not belong to you.', 'forbidden');
    }
    const { data, error } = await sb.storage.from('runner-kyc').createSignedUrl(input.path, 300);
    if (error) throw error;
    return data.signedUrl;
  },
  { schema: fileUrlSchema, allowSuspended: true },
);
