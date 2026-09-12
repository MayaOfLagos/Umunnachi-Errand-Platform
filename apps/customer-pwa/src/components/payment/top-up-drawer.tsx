'use client';

/**
 * Add money to the Errand wallet.
 *
 * Before this existed there was no way for a customer to put money in their own
 * wallet at all — only an admin adjustment or a refund could, so "Pay with
 * Errand wallet" worked for somebody who already had a balance and for nobody
 * else.
 *
 * The amount is typed in naira and sent in kobo; the minimum is checked here
 * for the customer's sake and again by `customer_start_topup` for Errand's,
 * because a check that only exists in the browser is not a check.
 *
 * The card is typed on Paystack's hosted page. This drawer collects an amount
 * and a destination and nothing else — there is no card field here, and that is
 * deliberate rather than unfinished.
 */
import { useEffect, useState } from 'react';
import { ArrowUpRight, CreditCard, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Drawer } from '@/components/drawer';
import { formatNaira } from '@/lib/format';
import { cn } from '@/lib/cn';
import { newIdempotencyKey, startTopUp } from '@/app/(customer)/_lib/payment-actions';

const QUICK_KOBO = [100000, 200000, 500000, 1000000];

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  minTopUpKobo: number;
  /** Pre-fill the amount — the checkout uses it to offer exactly the shortfall. */
  suggestedKobo?: number;
}

export function TopUpDrawer({ open, onOpenChange, minTopUpKobo, suggestedKobo }: Props) {
  const [naira, setNaira] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setBusy(false);
    setNaira(suggestedKobo && suggestedKobo > 0 ? String(Math.ceil(suggestedKobo / 100)) : '');
  }, [open, suggestedKobo]);

  const kobo = naira ? Number(naira) * 100 : 0;
  const belowMin = kobo > 0 && kobo < minTopUpKobo;

  async function submit() {
    if (kobo <= 0 || belowMin || busy) return;
    setBusy(true);
    setError(null);
    // One key per attempt, resent on every retry: the RPC returns the first
    // attempt rather than starting a second charge.
    const key = await newIdempotencyKey();
    const result = await startTopUp(kobo, key);
    if (!result.ok) {
      setError(result.message);
      setBusy(false);
      return;
    }
    if (result.data.authorization_url) {
      window.location.assign(result.data.authorization_url);
      return;
    }
    setError('Paystack did not give us a payment page. Nothing has been charged — try again.');
    setBusy(false);
  }

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      title="Add money"
      description="Fund your Errand wallet through Paystack"
    >
      <div className="pt-2">
        <div className="rounded-xl2 bg-cream-100 p-5 text-center">
          <p className="text-ink-muted text-xs font-semibold uppercase tracking-wider">How much?</p>
          <div className="mt-1 flex items-baseline justify-center gap-1">
            <span className="font-display text-ink-faint text-2xl font-bold">₦</span>
            <input
              value={naira}
              onChange={(e) => setNaira(e.target.value.replace(/[^\d]/g, '').slice(0, 8))}
              placeholder="0"
              inputMode="numeric"
              aria-label="Amount in naira"
              autoFocus
              className="font-display text-ink placeholder:text-ink-faint w-40 min-w-0 bg-transparent text-center text-4xl font-bold focus:outline-none"
            />
          </div>
          <p
            className={cn(
              'mt-2 text-xs font-semibold',
              belowMin ? 'text-orange-600' : 'text-ink-muted',
            )}
          >
            {belowMin
              ? `The smallest top-up is ${formatNaira(minTopUpKobo)}`
              : `Minimum ${formatNaira(minTopUpKobo)}`}
          </p>
        </div>

        <div className="mt-4 grid grid-cols-4 gap-2">
          {QUICK_KOBO.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setNaira(String(n / 100))}
              className="text-ink shadow-soft hover:bg-cream-100 rounded-xl bg-white py-2.5 text-sm font-bold transition active:scale-[0.98]"
            >
              {formatNaira(n)}
            </button>
          ))}
        </div>

        <div className="border-ink/5 mt-4 flex items-start gap-3 rounded-xl border-2 bg-white p-3">
          <span className="bg-cream-100 text-ink-muted grid h-9 w-9 shrink-0 place-items-center rounded-lg">
            <CreditCard className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-ink text-sm font-bold">Card or bank transfer</p>
            <p className="text-ink-muted text-xs">
              You will finish on Paystack’s page and come straight back.
            </p>
          </div>
        </div>

        <p className="text-ink-muted mt-3 flex items-start gap-2 text-xs">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
          Errand never sees your card number. Paystack takes the card and tells us only that it
          worked.
        </p>

        {error && (
          <p
            role="alert"
            className="mt-4 rounded-xl bg-orange-50 px-4 py-3 text-sm font-semibold text-orange-700"
          >
            {error}
          </p>
        )}

        <Button
          className="mt-5 w-full"
          size="lg"
          loading={busy}
          disabled={kobo <= 0 || belowMin}
          onClick={() => void submit()}
        >
          <ArrowUpRight className="h-4 w-4" />
          {kobo > 0 ? `Continue to Paystack · ${formatNaira(kobo)}` : 'Continue to Paystack'}
        </Button>
      </div>
    </Drawer>
  );
}
