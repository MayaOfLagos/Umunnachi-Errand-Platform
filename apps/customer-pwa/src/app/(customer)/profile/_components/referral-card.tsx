'use client';

import { useState } from 'react';
import { Check, Copy, Gift, MessageCircle } from 'lucide-react';
import { IconTile } from '@/components/ui/icon-tile';
import { toast } from '@/components/ui/toast';
import { formatNaira } from '@/lib/format';
import { referralPitch } from '@/lib/referral-copy';
import type { Referral } from '@/lib/referral';

/**
 * The customer's real referral code, with the two things that make a code
 * useful: copy it, or send it on WhatsApp — which is where a code travels in
 * Umunnachi. Rendered only when `getReferral` found a code AND the admin has
 * `referral.enabled` on: a share card for a programme the server will refuse
 * is a promise the app cannot keep.
 *
 * THE PITCH FOLLOWS THE AMOUNTS (defect 10). It used to fall back to "you are
 * both credited when their first order completes" whenever the referrer's
 * reward was missing or zero — a promise of money to two people the admin had
 * set to nothing. `referralPitch` says only what the settings actually pay, and
 * with both at zero it promises nothing.
 */
export function ReferralCard({ referral }: { referral: Referral }) {
  const [copied, setCopied] = useState(false);

  const pitch = referralPitch(referral, formatNaira);

  const message = encodeURIComponent(
    `Order groceries, food and errands in Umunnachi on Errand. Use my code ${referral.code} when you sign up.`,
  );

  async function copy() {
    try {
      await navigator.clipboard.writeText(referral.code);
      setCopied(true);
      toast.success('Code copied', { description: referral.code });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Could not copy', { description: `Your code is ${referral.code}` });
    }
  }

  return (
    <section className="mt-6" aria-label="Invite friends">
      <div className="border-ink/5 rounded-2xl border bg-white p-4">
        <div className="flex items-start gap-3">
          <IconTile icon={Gift} size="md" tint="bg-orange-50" iconClass="text-orange-600" />
          <div className="min-w-0 flex-1">
            <p className="font-display text-display-sm text-ink font-semibold">Invite a friend</p>
            <p className="text-body-sm text-ink-muted mt-0.5">{pitch}</p>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-2">
          <div className="bg-cream-100 flex h-[52px] min-w-0 flex-1 items-center rounded-2xl px-4">
            <span className="eyebrow text-ink-muted mr-3 shrink-0">Code</span>
            <span className="font-display text-display-md text-ink truncate font-bold tracking-[0.12em]">
              {referral.code}
            </span>
          </div>
          <button
            type="button"
            onClick={copy}
            aria-label="Copy code"
            className="border-ink/10 text-ink grid h-[52px] w-[52px] shrink-0 place-items-center rounded-2xl border bg-white transition active:scale-95"
          >
            {copied ? (
              <Check className="h-5 w-5 text-emerald-600" strokeWidth={2.5} />
            ) : (
              <Copy className="h-5 w-5" />
            )}
          </button>
        </div>

        <div className="mt-3 flex items-center justify-between gap-3">
          <p className="text-caption text-ink-faint whitespace-nowrap tabular-nums">
            {referral.invited} invited · {referral.credited} credited
          </p>
          <a
            href={`https://wa.me/?text=${message}`}
            target="_blank"
            rel="noreferrer"
            aria-label="Share your code on WhatsApp"
            className="text-body-sm inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-emerald-500 px-4 font-semibold text-white transition active:scale-95"
          >
            <MessageCircle className="h-4 w-4" strokeWidth={2.25} />
            WhatsApp
          </a>
        </div>
      </div>
    </section>
  );
}
