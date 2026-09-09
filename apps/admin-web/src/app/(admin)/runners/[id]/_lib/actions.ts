'use server';

import { z } from 'zod';
import { ActionError, adminAction, unwrap } from '@/lib/actions';

const revalidateRunner = (runnerId: string) => ['/runners', `/runners/${runnerId}`, '/kyc'];

// ---------------------------------------------------------------------------
// KYC tab
// ---------------------------------------------------------------------------

const reviewKycSchema = z.object({
  runnerId: z.string().uuid(),
  decision: z.enum(['approved', 'rejected', 'changes_requested']),
  note: z.string().trim().max(500).optional(),
});

export const reviewRunnerKyc = adminAction(
  'runner.kyc.review',
  async (sb, input: z.infer<typeof reviewKycSchema>) =>
    unwrap(
      await sb.rpc('admin_review_runner_kyc', {
        _runner_id: input.runnerId,
        _decision: input.decision,
        _note: input.note || undefined,
      }),
    ),
  { schema: reviewKycSchema, revalidate: (i) => revalidateRunner(i.runnerId) },
);

const kycFileUrlSchema = z.object({
  runnerId: z.string().uuid(),
  path: z.string().min(1),
});

/** Signed URL (60s) for a private `runner-kyc` object — admins may read any runner's files. */
export const getRunnerKycFileUrl = adminAction(
  'runner.kyc.file_url',
  async (sb, input: z.infer<typeof kycFileUrlSchema>) => {
    if (!input.path.startsWith(`${input.runnerId}/`)) {
      throw new ActionError('That file does not belong to this runner.');
    }
    const { data, error } = await sb.storage.from('runner-kyc').createSignedUrl(input.path, 60);
    if (error || !data) throw new ActionError(error?.message ?? "Couldn't sign that file.");
    return data.signedUrl;
  },
  { schema: kycFileUrlSchema },
);

// ---------------------------------------------------------------------------
// Trips tab — proof-of-delivery photo
// ---------------------------------------------------------------------------

const mediaUrlSchema = z.object({
  runnerId: z.string().uuid(),
  path: z.string().min(1),
});

/** Signed URL (60s) for a private `runner-media` object (proof-of-delivery photo). */
export const getRunnerMediaUrl = adminAction(
  'runner.media.file_url',
  async (sb, input: z.infer<typeof mediaUrlSchema>) => {
    if (!input.path.startsWith(`${input.runnerId}/`)) {
      throw new ActionError('That file does not belong to this runner.');
    }
    const { data, error } = await sb.storage.from('runner-media').createSignedUrl(input.path, 60);
    if (error || !data) throw new ActionError(error?.message ?? "Couldn't sign that file.");
    return data.signedUrl;
  },
  { schema: mediaUrlSchema },
);
