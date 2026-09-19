'use client';

/**
 * "Got a code from a friend?" — the other half of the referral card.
 *
 * SHOWN ONLY BEFORE THE FIRST ORDER, because that is when it can still work:
 * `customer_apply_referral_code` refuses `not_a_new_customer` once anything has
 * been ordered, since the reward is attached to the first delivered order
 * (`01-CONTRACT.md` §5b). Offering the row to somebody with eleven orders
 * behind them is an invitation to be told no.
 *
 * QUIET. The profile's one loud thing is the person's own name at the top; a
 * row and a drawer are enough for something a customer does once, and the
 * orange lands on the drawer's Apply button where it belongs.
 *
 * The numbers in the "what happens next" line come back from the RPC rather
 * than from this component: they are the public `referral.*` settings as the
 * server read them at the moment the row was written, so what the drawer
 * promises is what `settle__referral` will pay.
 */
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Ticket } from 'lucide-react';
import { Drawer } from '@/components/drawer';
import { Button } from '@/components/ui/button';
import { IconTile } from '@/components/ui/icon-tile';
import { toast } from '@/components/ui/toast';
import { applyReferralCode, type ApplyCodeResult } from '@/lib/referral-actions';
import type { ReferralTerms } from '@/lib/referral-copy';
import { formatNaira } from '@/lib/format';

export function ReferralEntry({ terms }: { terms: ReferralTerms }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<ApplyCodeResult | null>(null);
  const [pending, start] = useTransition();

  function submit() {
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    start(async () => {
      const res = await applyReferralCode(clean);
      if (!res.ok) {
        setError(res.error ?? 'That did not go through.');
        return;
      }
      setError(null);
      setDone(res);
      toast.success('Code applied', { description: 'It lands after your first order.' });
      router.refresh();
    });
  }

  function close() {
    setOpen(false);
    // Let the sheet finish sliding out before the contents change under it.
    setTimeout(() => {
      setDone(null);
      setError(null);
      setCode('');
    }, 250);
  }

  return (
    <>
      <section className="mt-6" aria-label="Use a friend's code">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="border-ink/5 flex w-full items-center gap-3 rounded-2xl border bg-white px-4 py-3 text-left transition active:scale-[0.99]"
        >
          <IconTile icon={Ticket} size="sm" tint="bg-orange-50" iconClass="text-orange-600" />
          <span className="min-w-0 flex-1">
            <span className="text-body text-ink block font-semibold">
              Got a friend&apos;s code?
            </span>
            <span className="text-caption text-ink-muted block">{rowHint(terms)}</span>
          </span>
          <span className="border-ink/10 text-body-sm text-ink shrink-0 rounded-full border px-3 py-1.5 font-bold">
            Enter
          </span>
        </button>
      </section>

      <Drawer
        open={open}
        onOpenChange={(v) => (v ? setOpen(true) : close())}
        title={done ? 'You are in' : "A friend's code"}
        description={
          done
            ? undefined
            : 'Enter it now — it has to go on before your first order, because that is the order it pays out on.'
        }
      >
        {done ? (
          <div className="space-y-5 pb-2">
            <div className="rounded-xl2 flex items-start gap-3.5 bg-emerald-50 p-5">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white text-emerald-600">
                <Check className="h-6 w-6" strokeWidth={2.5} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-display text-display-md font-bold text-emerald-700">
                  {done.referrerName ? `${done.referrerName} invited you` : 'Code accepted'}
                </p>
                <p className="text-body-sm mt-1 tabular-nums text-emerald-700">{nextLine(done)}</p>
              </div>
            </div>
            <Button size="lg" className="w-full" onClick={close}>
              Start ordering
            </Button>
          </div>
        ) : (
          <div className="space-y-5 pb-2">
            <div>
              <label
                htmlFor="referral-code"
                className="text-body-sm text-ink mb-2 block font-semibold"
              >
                Their code
              </label>
              <input
                id="referral-code"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.toUpperCase());
                  setError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') submit();
                }}
                autoComplete="off"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                maxLength={16}
                placeholder="IFEOMA42"
                aria-invalid={error ? true : undefined}
                className="border-ink/10 bg-cream-50 text-ink placeholder:text-ink-faint font-display text-display-lg h-[52px] w-full rounded-2xl border px-4 text-center font-bold uppercase tracking-[0.18em] focus:border-orange-500 focus:outline-none focus:ring-4 focus:ring-orange-500/10"
              />
              {error && (
                <p className="text-body-sm mt-2 font-semibold text-red-600" role="alert">
                  {error}
                </p>
              )}
            </div>

            <p className="bg-cream-100 text-caption text-ink-muted rounded-xl p-3">
              {termsLine(terms)} Nothing is charged for entering a code.
            </p>

            <div className="space-y-2">
              <Button
                size="lg"
                className="w-full"
                loading={pending}
                disabled={code.trim().length === 0}
                onClick={submit}
              >
                Apply
              </Button>
              <Button
                variant="ghost"
                size="lg"
                className="w-full"
                disabled={pending}
                onClick={close}
              >
                I don&apos;t have one
              </Button>
            </div>
          </div>
        )}
      </Drawer>
    </>
  );
}

/**
 * The row's one line of copy, from the settings rather than from a sentence
 * typed here. The old one said "you both get paid" whatever the admin had set
 * the two rewards to.
 */
function rowHint(terms: ReferralTerms): string {
  const mine = terms.rewardInviteeKobo ?? 0;
  const theirs = terms.rewardReferrerKobo ?? 0;
  if (mine > 0 && theirs > 0) return 'Enter it before your first order and you both get paid';
  if (mine > 0) return `Enter it before your first order and ${formatNaira(mine)} is yours`;
  if (theirs > 0) return 'Enter it before your first order and your friend gets paid';
  return 'Enter it before your first order';
}

/** The same rule as the drawer's next line, before a code has been typed. */
function termsLine(terms: ReferralTerms): string {
  const mine = terms.rewardInviteeKobo ?? 0;
  const theirs = terms.rewardReferrerKobo ?? 0;
  const min = terms.minOrderKobo ?? 0;
  const qualifier = min > 0 ? ` of ${formatNaira(min)} or more` : '';
  if (mine > 0 && theirs > 0) {
    return `You get ${formatNaira(mine)} and your friend gets ${formatNaira(theirs)} when your first order${qualifier} is delivered.`;
  }
  if (mine > 0) {
    return `${formatNaira(mine)} lands in your wallet when your first order${qualifier} is delivered.`;
  }
  if (theirs > 0) {
    return `Your friend gets ${formatNaira(theirs)} when your first order${qualifier} is delivered.`;
  }
  return `Your first order${qualifier} completes the referral.`;
}

/**
 * The contract's own words, with the amounts the server just quoted — the
 * public `referral.*` settings as they stood when the row was written, so what
 * this promises is what `settle__referral` will pay. The friend's half is
 * mentioned only when the friend is actually paid something.
 */
function nextLine(res: ApplyCodeResult): string {
  const mine = res.rewardInviteeKobo ?? 0;
  const theirs = res.rewardReferrerKobo ?? 0;
  const min = res.minOrderKobo ?? 0;
  const qualifier = min > 0 ? ` of ${formatNaira(min)} or more` : '';
  const friend = theirs > 0 ? ' Your friend is credited too.' : '';
  if (mine > 0) {
    return `${formatNaira(mine)} lands in your wallet after your first order${qualifier} is delivered.${friend}`;
  }
  return `Your first order${qualifier} completes the referral.${friend}`;
}
