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
 *
 * THE QUICK AMOUNTS ARE THE ADMIN'S (`payments.topup_presets_kobo`, W7). They
 * used to be four numbers in this file, unfiltered, so raising
 * `payments.min_topup_kobo` above ₦1,000 left a chip on screen that the drawer
 * itself then refused. They are read from `admin_settings_public` when the
 * drawer opens — the checkout is a client component and has no server pass to
 * carry them — and nothing here substitutes a list of its own: an admin who
 * sets `[]` gets no chips, and a read that has not finished shows none yet.
 */
import { useCallback, useEffect, useState } from 'react';
import { CreditCard, ExternalLink, ShieldCheck } from 'lucide-react';
import { createBrowserClient } from '@errand/api-client/browser';
import { Button } from '@/components/ui/button';
import { Drawer } from '@/components/drawer';
import { formatNaira } from '@/lib/format';
import { cn } from '@/lib/cn';
import { newIdempotencyKey, startTopUp } from '@/app/(customer)/_lib/payment-actions';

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
  /** Null until the setting has been read; never a list this file invented. */
  const [presetsKobo, setPresetsKobo] = useState<number[] | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setBusy(false);
    setNaira(suggestedKobo && suggestedKobo > 0 ? String(Math.ceil(suggestedKobo / 100)) : '');
  }, [open, suggestedKobo]);

  const loadPresets = useCallback(async () => {
    try {
      const sb = createBrowserClient();
      const { data, error: readError } = await sb
        .from('admin_settings_public')
        .select('value')
        .eq('key', 'payments.topup_presets_kobo')
        .maybeSingle();
      if (readError) throw readError;
      const raw = data?.value;
      setPresetsKobo(
        Array.isArray(raw) ? raw.filter((n): n is number => typeof n === 'number' && n > 0) : [],
      );
    } catch {
      // A settings read that failed costs the customer a shortcut, not the
      // top-up: the amount field and the minimum are already on screen.
      setPresetsKobo([]);
    }
  }, []);

  useEffect(() => {
    if (!open || presetsKobo !== null) return;
    void loadPresets();
  }, [open, presetsKobo, loadPresets]);

  // Filtered by the minimum the same drawer enforces below, so a chip is never
  // offered that the Continue button would then refuse.
  const quickKobo = (presetsKobo ?? []).filter((n) => n >= minTopUpKobo);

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
          <p className="eyebrow text-ink-muted">How much?</p>
          {/* The field is sized by what is typed, in `ch` against a tabular
              face, so the amount stays one centred object. Fixed at `w-40` the
              digits centred inside their own box and the naira sign sat alone
              seventy pixels to the left of the number it belonged to. */}
          <div className="mt-1 flex items-baseline justify-center gap-1">
            <span className="font-display text-display-xl text-ink-faint font-bold">₦</span>
            <input
              value={naira}
              onChange={(e) => setNaira(e.target.value.replace(/[^\d]/g, '').slice(0, 8))}
              placeholder="0"
              inputMode="numeric"
              aria-label="Amount in naira"
              autoFocus
              style={{ width: `${Math.max(naira.length, 1)}ch` }}
              className="font-display text-display-xl text-ink placeholder:text-ink-faint min-w-0 bg-transparent font-bold tabular-nums focus:outline-none"
            />
          </div>
          <p
            className={cn(
              'text-caption mt-2 font-semibold tabular-nums',
              belowMin ? 'text-orange-600' : 'text-ink-muted',
            )}
          >
            {belowMin
              ? `The smallest top-up is ${formatNaira(minTopUpKobo)}`
              : `Minimum ${formatNaira(minTopUpKobo)}`}
          </p>
        </div>

        {/* Chips, not a four-column grid: at 320px a cell was 62px and
            "₦10,000" is 62px of type, so the last one touched both its edges.
            Wrapping chips are also the object the rest of the app uses for a
            row of quick choices. Nothing is drawn when ops have set none. */}
        {quickKobo.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {quickKobo.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setNaira(String(n / 100))}
                className="text-body-sm border-ink/10 text-ink hover:bg-cream-100 inline-flex h-10 items-center rounded-full border bg-white px-3.5 font-semibold tabular-nums transition active:scale-95"
              >
                {formatNaira(n)}
              </button>
            ))}
          </div>
        )}

        <div className="border-ink/5 mt-4 flex items-start gap-3 rounded-xl border bg-white p-3">
          <span className="bg-cream-100 text-ink-muted grid h-9 w-9 shrink-0 place-items-center rounded-lg">
            <CreditCard className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-body-sm text-ink font-bold">Card or bank transfer</p>
            <p className="text-caption text-ink-muted">
              You will finish on Paystack’s page and come straight back.
            </p>
          </div>
        </div>

        <p className="text-caption text-ink-muted mt-3 flex items-start gap-2">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
          Errand never sees your card number. Paystack takes the card and tells us only that it
          worked.
        </p>

        {error && (
          <p
            role="alert"
            className="text-body-sm mt-4 rounded-xl bg-orange-50 px-4 py-3 font-semibold text-orange-700"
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
          <ExternalLink className="h-4 w-4" />
          {kobo > 0 ? `Continue to Paystack · ${formatNaira(kobo)}` : 'Continue to Paystack'}
        </Button>
      </div>
    </Drawer>
  );
}
