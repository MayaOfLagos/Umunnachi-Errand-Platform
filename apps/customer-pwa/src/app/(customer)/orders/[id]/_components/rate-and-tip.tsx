'use client';

/**
 * Rate the rider, and thank them with a tip.
 *
 * Two separate server calls behind one sheet, deliberately: a rating is free
 * and a tip is money, and folding them into one button would mean a customer
 * who wanted to say "five stars" discovering they had also spent ₦500. So the
 * stars submit on their own, and the tip is a second, explicit tap — with the
 * amount and the destination on the button itself.
 *
 * NO TIP IS PRESELECTED. The approved mockup starts on ₦200; that is a charge
 * the customer did not choose, sitting one tap from being taken, and this is
 * real money out of a real wallet. Five stars IS preselected, as the mockup
 * has it, because a rating costs nobody anything.
 *
 * "100% goes to your rider" is stated wherever the tip is offered, and it is
 * not marketing: `settle__runner_commission` is handed a delivery fee and
 * cannot reach `orders.tip_kobo`, no `platform_ledger` row is written for a
 * tip, and `runner__auto_apply_debt` exits on its first line for one — so even
 * a rider who owes Errand money keeps every kobo.
 */
import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import type { Route } from 'next';
import { Check, HandCoins, Star } from 'lucide-react';
import { Drawer } from '@/components/drawer';
import { toast } from '@/components/ui/toast';
import { Button } from '@/components/ui/button';
import { rateOrder, tipOrder } from '@/lib/order-actions';
import { RUNNER_TAGS, TAG_LABELS } from '@/lib/order-display';
import { formatNaira } from '@/lib/format';
import { cn } from '@/lib/cn';

interface Props {
  orderId: string;
  runnerName: string | null;
  vendorName: string | null;
  canRate: boolean;
  canTip: boolean;
  ratingStars: number | null;
  ratingTags: string[] | null;
  ratingComment: string | null;
  tipPaidKobo: number | null;
  presetsKobo: number[];
  maxTipKobo: number;
  defaultTipKobo?: number;
}

export function RateAndTip(props: Props) {
  const { runnerName, canRate, canTip, ratingStars, tipPaidKobo } = props;
  const rider = runnerName ?? 'your rider';

  const [rateOpen, setRateOpen] = useState(false);
  const [tipOpen, setTipOpen] = useState(false);

  // Nothing left to ask for and nothing to report.
  if (!canRate && !canTip && ratingStars == null && !tipPaidKobo) return null;

  return (
    <>
      {canRate ? (
        <button
          onClick={() => setRateOpen(true)}
          className="rounded-xl2 shadow-glow relative w-full overflow-hidden bg-gradient-to-br from-orange-400 to-orange-600 p-5 text-left text-white transition active:scale-[0.99]"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-8 -top-10 h-36 w-36 rounded-full bg-white/10 blur-2xl"
          />
          <p className="eyebrow relative text-white/85">How was your delivery?</p>
          <p className="font-display text-display-md relative mt-0.5 font-bold">Rate {rider}</p>
          <p className="text-body-sm relative mt-1 text-white/90">
            It takes a second, and it is how riders here get more work.
          </p>
          <div className="pointer-events-none relative mt-3 flex gap-1" aria-hidden="true">
            {[1, 2, 3, 4, 5].map((n) => (
              <span key={n} className="rounded-full bg-white/15 p-2 backdrop-blur">
                <Star className="h-5 w-5 fill-white" />
              </span>
            ))}
          </div>
        </button>
      ) : (
        ratingStars != null && (
          <div className="rounded-xl2 border-ink/5 border bg-white p-5">
            <p className="eyebrow text-ink-muted">You rated this delivery</p>
            <div className="mt-1.5 flex items-center gap-2">
              <span className="flex shrink-0 gap-0.5">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star
                    key={n}
                    className={cn(
                      'h-5 w-5',
                      n <= ratingStars ? 'fill-orange-500 text-orange-500' : 'text-cream-200',
                    )}
                  />
                ))}
              </span>
              <span className="font-display text-display-md text-ink font-bold tabular-nums">
                {ratingStars} of 5
              </span>
            </div>
            <p className="text-body-sm text-ink-muted mt-0.5">for {rider}</p>
            {props.ratingTags && props.ratingTags.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {props.ratingTags.map((t) => (
                  <span
                    key={t}
                    className="bg-cream-100 text-caption text-ink-soft rounded-full px-2.5 py-1 font-semibold"
                  >
                    {TAG_LABELS[t] ?? t}
                  </span>
                ))}
              </div>
            )}
            {props.ratingComment && (
              <p className="text-body-sm text-ink-muted mt-3 italic">“{props.ratingComment}”</p>
            )}
          </div>
        )
      )}

      {canTip ? (
        <button
          onClick={() => setTipOpen(true)}
          className="rounded-xl2 border-ink/5 mt-4 flex w-full items-center gap-3.5 border bg-white p-5 text-left transition active:scale-[0.99]"
        >
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-emerald-50 text-emerald-600">
            <HandCoins className="h-6 w-6" strokeWidth={1.75} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="font-display text-display-md text-ink block font-bold">
              Add a tip for {rider}
            </span>
            <span className="text-body-sm text-ink-muted mt-0.5 block">
              100% of it goes to them — Errand takes nothing.
            </span>
          </span>
        </button>
      ) : (
        tipPaidKobo != null &&
        tipPaidKobo > 0 && (
          <div className="rounded-xl2 mt-4 flex items-center gap-3.5 bg-emerald-50 p-5">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white text-emerald-600">
              <Check className="h-6 w-6" strokeWidth={2.25} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="font-display text-display-md block font-bold tabular-nums text-emerald-700">
                You tipped {formatNaira(tipPaidKobo)}
              </span>
              <span className="text-body-sm mt-0.5 block text-emerald-700">
                All of it reached {rider}.
              </span>
            </span>
          </div>
        )
      )}

      <RateSheet {...props} open={rateOpen} onOpenChange={setRateOpen} rider={rider} />
      <TipSheet {...props} open={tipOpen} onOpenChange={setTipOpen} rider={rider} />
    </>
  );
}

// ---------------------------------------------------------------------------

function RateSheet({
  orderId,
  vendorName,
  rider,
  open,
  onOpenChange,
}: Props & { rider: string; open: boolean; onOpenChange: (v: boolean) => void }) {
  const router = useRouter();
  const [stars, setStars] = useState(5);
  const [vendorStars, setVendorStars] = useState<number | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const [pending, start] = useTransition();

  function submit() {
    start(async () => {
      const res = await rateOrder({
        orderId,
        runnerStars: stars,
        tags,
        comment: comment.trim() || null,
        vendorStars,
      });
      if (!res.ok) {
        toast.error(res.error ?? 'That did not go through.');
        return;
      }
      onOpenChange(false);
      toast.success(stars >= 4 ? `Thank you — ${rider} will see that.` : 'Thank you, that helps.');
      router.refresh();
    });
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange} title={`How was ${rider}?`}>
      <div className="space-y-6 pb-2">
        <Stars value={stars} onChange={setStars} label={`Rate ${rider}`} />

        <div>
          <p className="text-body-sm text-ink mb-2 font-semibold">What did you like?</p>
          <div className="flex flex-wrap gap-2">
            {RUNNER_TAGS.map((t) => {
              const on = tags.includes(t.value);
              return (
                <button
                  key={t.value}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    setTags((prev) =>
                      prev.includes(t.value)
                        ? prev.filter((x) => x !== t.value)
                        : [...prev, t.value],
                    )
                  }
                  className={cn(
                    'text-body-sm inline-flex h-10 items-center rounded-full px-3.5 font-semibold transition active:scale-95',
                    on
                      ? 'bg-orange-50 text-orange-700 ring-1 ring-orange-200'
                      : 'bg-cream-100 text-ink-soft hover:bg-cream-200',
                  )}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        {vendorName && (
          <div className="bg-cream-100 rounded-xl p-4">
            <p className="text-body-sm text-ink mb-2 font-semibold">And {vendorName}?</p>
            <Stars
              value={vendorStars ?? 0}
              onChange={setVendorStars}
              label={`Rate ${vendorName}`}
              size="sm"
            />
            <p className="text-caption text-ink-muted mt-2">Optional — leave it blank to skip.</p>
          </div>
        )}

        <div>
          <label
            htmlFor="rating-comment"
            className="text-body-sm text-ink mb-2 block font-semibold"
          >
            Anything to add?
          </label>
          <textarea
            id="rating-comment"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={3}
            maxLength={1000}
            placeholder={`Leave a comment for ${rider}… optional`}
            className="border-ink/10 bg-cream-50 text-ink placeholder:text-ink-faint w-full resize-none rounded-xl border p-3 focus:border-orange-400 focus:outline-none focus:ring-2 focus:ring-orange-100"
          />
        </div>

        <div className="space-y-2">
          <Button size="lg" className="w-full" loading={pending} onClick={submit}>
            Submit rating
          </Button>
          <Button
            variant="ghost"
            size="lg"
            className="w-full"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            Skip for now
          </Button>
        </div>
      </div>
    </Drawer>
  );
}

// ---------------------------------------------------------------------------

function TipSheet({
  orderId,
  rider,
  presetsKobo,
  defaultTipKobo = 0,
  maxTipKobo,
  open,
  onOpenChange,
}: Props & { rider: string; open: boolean; onOpenChange: (v: boolean) => void }) {
  const router = useRouter();
  const [amount, setAmount] = useState<number | null>(defaultTipKobo > 0 ? defaultTipKobo : null);
  const [custom, setCustom] = useState('');
  const [pending, start] = useTransition();

  const customKobo = useMemo(() => {
    const naira = Number(custom.replace(/[^\d]/g, ''));
    return Number.isFinite(naira) && naira > 0 ? naira * 100 : null;
  }, [custom]);

  const chosen = customKobo ?? amount;
  const tooBig = chosen != null && chosen > maxTipKobo;

  function submit() {
    if (chosen == null || tooBig) return;
    start(async () => {
      const res = await tipOrder({ orderId, amountKobo: chosen });
      if (!res.ok) {
        toast.error(res.error ?? 'That did not go through.');
        return;
      }
      onOpenChange(false);
      toast.success(`${formatNaira(chosen)} sent to ${rider}. All of it.`);
      router.refresh();
    });
  }

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      title={`Thank ${rider}`}
      description="Every kobo of a tip goes to your rider. Errand takes nothing from one, and it cannot be used to settle anything they owe us."
    >
      <div className="space-y-5 pb-2">
        <div className="grid grid-cols-3 gap-2">
          {presetsKobo.map((kobo) => {
            const on = chosen === kobo;
            return (
              <button
                key={kobo}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  setAmount(kobo);
                  setCustom('');
                }}
                className={cn(
                  'font-display text-display-md rounded-xl px-3 py-3.5 font-bold tabular-nums transition active:scale-95',
                  on
                    ? 'shadow-pop bg-emerald-600 text-white'
                    : 'bg-cream-100 text-ink hover:bg-cream-200',
                )}
              >
                {formatNaira(kobo)}
              </button>
            );
          })}
        </div>

        <div>
          <label htmlFor="tip-custom" className="text-body-sm text-ink mb-2 block font-semibold">
            Or another amount
          </label>
          <div className="border-ink/10 bg-cream-50 flex items-center gap-2 rounded-xl border px-3">
            <span className="font-display text-display-md text-ink-faint font-bold">₦</span>
            <input
              id="tip-custom"
              inputMode="numeric"
              value={custom}
              onChange={(e) => {
                setCustom(e.target.value);
                setAmount(null);
              }}
              placeholder="0"
              className="text-ink placeholder:text-ink-faint w-full bg-transparent py-3 tabular-nums focus:outline-none"
            />
          </div>
          {tooBig && (
            <p className="text-caption mt-1.5 font-semibold tabular-nums text-orange-700">
              The most you can tip on one order is {formatNaira(maxTipKobo)}.
            </p>
          )}
        </div>

        <p className="bg-cream-100 text-caption text-ink-muted rounded-xl p-3">
          Paid from your Errand wallet.{' '}
          <Link href={'/wallet' as Route} className="text-ink font-semibold underline">
            Check your balance
          </Link>
          .
        </p>

        <div className="space-y-2">
          <Button
            size="lg"
            variant="secondary"
            className="w-full"
            loading={pending}
            disabled={chosen == null || tooBig}
            onClick={submit}
          >
            {chosen == null ? 'Pick an amount' : `Send ${formatNaira(chosen)} to ${rider}`}
          </Button>
          <Button
            variant="ghost"
            size="lg"
            className="w-full"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            Not this time
          </Button>
        </div>
      </div>
    </Drawer>
  );
}

// ---------------------------------------------------------------------------

function Stars({
  value,
  onChange,
  label,
  size = 'lg',
}: {
  value: number;
  onChange: (n: number) => void;
  label: string;
  size?: 'sm' | 'lg';
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} star${n === 1 ? '' : 's'}`}
          onClick={() => onChange(n)}
          className="rounded-full p-1 transition active:scale-90"
        >
          <Star
            className={cn(
              size === 'lg' ? 'h-9 w-9' : 'h-7 w-7',
              n <= value ? 'fill-orange-500 text-orange-500' : 'text-ink-faint fill-white',
            )}
          />
        </button>
      ))}
    </div>
  );
}
