'use server';

import { z } from 'zod';
import { ActionError, unwrap, vendorAction } from '@/lib/actions';
import type { Json } from '@/lib/rpc';

const jsonValue = z
  .union([z.string(), z.number(), z.boolean(), z.record(z.string(), z.unknown())])
  .nullable();

const saveSchema = z.object({
  key: z.string().min(1),
  value: jsonValue.optional(),
  filePath: z.string().min(1).max(300).nullable().optional(),
});

/** One answer, any requirement type. The RPC validates by the requirement's `type`. */
export const saveKycAnswer = vendorAction(
  'kyc.save_answer',
  async (sb, input: z.infer<typeof saveSchema>) =>
    unwrap(
      await sb.rpc('vendor_save_kyc_answer', {
        _key: input.key,
        _value: (input.value ?? null) as unknown as Json,
        _file_path: input.filePath ?? undefined,
      }),
    ),
  { schema: saveSchema, revalidate: ['/onboarding'] },
);

/** Submits for review — the RPC itself refuses when a required answer is missing. */
export const submitKyc = vendorAction(
  'kyc.submit',
  async (sb) => unwrap(await sb.rpc('vendor_submit_kyc', {})),
  { revalidate: ['/onboarding', '/'] },
);

// Permissive on purpose: a real upload path is `<vendorId>/<key>/<timestamp>-<name>`,
// two slashes by design (`wizard.tsx`), and the ownership check below is the guard.
const fileUrlSchema = z.object({ path: z.string().min(1).max(300) });

/**
 * A short-lived signed URL to view/preview a KYC file (private bucket, owner + admin only).
 *
 * The path arrives from the browser, so it is refused unless it sits in the caller's
 * own folder — the same check the admin twin makes
 * (`admin-web/.../vendors/[id]/_lib/actions.ts`). Storage RLS (`vendor_owns_folder`)
 * already refuses a cross-vendor read; this is the second lock, on the side the
 * untrusted input comes in, for a bucket that holds every stall owner's ID document.
 */
export const getKycFileUrl = vendorAction(
  'kyc.file_url',
  async (sb, input: z.infer<typeof fileUrlSchema>, ctx) => {
    const segments = input.path.split('/');
    if (!input.path.startsWith(`${ctx.vendorId}/`) || segments.includes('..')) {
      throw new ActionError('That file does not belong to your stall.', 'forbidden');
    }
    const { data, error } = await sb.storage.from('vendor-kyc').createSignedUrl(input.path, 300);
    if (error) throw error;
    return data.signedUrl;
  },
  { schema: fileUrlSchema },
);
