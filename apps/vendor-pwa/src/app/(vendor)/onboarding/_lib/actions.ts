'use server';

import { z } from 'zod';
import { unwrap, vendorAction } from '@/lib/actions';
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

const fileUrlSchema = z.object({ path: z.string().min(1) });

/** A short-lived signed URL to view/preview a KYC file (private bucket, owner + admin only). */
export const getKycFileUrl = vendorAction(
  'kyc.file_url',
  async (sb, input: z.infer<typeof fileUrlSchema>) => {
    const { data, error } = await sb.storage.from('vendor-kyc').createSignedUrl(input.path, 300);
    if (error) throw error;
    return data.signedUrl;
  },
  { schema: fileUrlSchema },
);
