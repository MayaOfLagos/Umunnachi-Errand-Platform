'use client';

/**
 * Issue a refund against an order.
 *
 * The cap is the honest part. `remaining = order total − everything already refunded` is
 * fetched with the order, shown as a running figure, and enforced before Save enables — and
 * `admin_issue_refund` re-checks it inside the transaction, so a page left open overnight
 * cannot over-refund.
 *
 * The order picker is an inline search box + result list rather than a `Combobox`, which the
 * task file suggested. A Combobox renders its list in a portal attached to `document.body`;
 * inside a Dialog that portal ends up outside the dialog's own portal, where Base UI's dialog
 * makes it inert — the options are visible but cannot be clicked. Verified with
 * `document.elementFromPoint` on the option's centre: it returns the dialog body, not the
 * option. Filed for the kit as R-Ngozi-1. An inline list also behaves better in the mobile
 * Drawer, where a floating popup has nowhere to go.
 */

import * as React from 'react';
import { InfoIcon, SearchIcon, WalletIcon } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/toast';
import { Money } from '@/components/admin/money';
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogClose,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
  ResponsiveDialogTrigger,
} from '@/components/admin/responsive-dialog';
import { StatusBadge } from '@/components/admin/status-badge';
import { formatNaira } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  issueRefund,
  refundToSource,
  searchRefundableOrders,
  type RefundableOrder,
} from '../_lib/actions';

export function IssueRefundDialog() {
  const fieldId = React.useId();
  const [open, setOpen] = React.useState(false);
  const [destination, setDestination] = React.useState<'wallet' | 'source'>('wallet');
  const [query, setQuery] = React.useState('');
  const [options, setOptions] = React.useState<RefundableOrder[]>([]);
  const [searching, setSearching] = React.useState(false);
  const [order, setOrder] = React.useState<RefundableOrder | null>(null);
  const [nairaText, setNairaText] = React.useState('');
  const [reason, setReason] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();

  React.useEffect(() => {
    if (!open) return;
    setDestination('wallet');
    setQuery('');
    setOptions([]);
    setOrder(null);
    setNairaText('');
    setReason('');
    setError(null);
  }, [open]);

  // Debounced server search: the order book is not something to ship to the browser.
  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(() => {
      searchRefundableOrders({ q: query }).then((result) => {
        if (cancelled) return;
        if (result.ok) setOptions(result.data);
        setSearching(false);
      });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, open]);

  const remaining = order?.remaining_kobo ?? 0;
  const naira = Number(nairaText);
  const amountKobo =
    nairaText.trim() !== '' && Number.isFinite(naira) && naira > 0 ? Math.round(naira * 100) : 0;
  const overCap = amountKobo > remaining;
  const amountValid = amountKobo > 0 && !overCap;
  const reasonValid = reason.trim().length >= 3;
  const canSubmit = !!order && amountValid && reasonValid;

  const canRefundToSource = order?.paid_with === 'paystack';

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit || !order || isPending) return;
    setError(null);
    startTransition(async () => {
      if (destination === 'source') {
        const result = await refundToSource({
          order_id: order.id,
          amount_kobo: amountKobo,
          reason: reason.trim(),
        });
        if (!result.ok) {
          setError(result.error);
          toast.add({ title: 'Refund to card failed', description: result.error, type: 'error' });
          return;
        }
        toast.add({
          title: 'Refund to card recorded',
          description: `${formatNaira(result.data.amount_kobo)} reversal recorded for order #${order.ref}. Release the money in the Paystack dashboard against reference ${result.data.provider_reference}.`,
          type: 'success',
        });
        setOpen(false);
        return;
      }

      const result = await issueRefund({
        order_id: order.id,
        amount_kobo: amountKobo,
        reason: reason.trim(),
      });
      if (!result.ok) {
        setError(result.error);
        toast.add({ title: 'Refund not issued', description: result.error, type: 'error' });
        return;
      }
      toast.add({
        title: 'Refund issued',
        description: `${formatNaira(result.data.amount_kobo)} credited to ${
          result.data.user_name ?? order.customer_name ?? 'the customer'
        }’s wallet for order #${result.data.order_ref ?? order.ref}.`,
        type: 'success',
      });
      setOpen(false);
    });
  };

  return (
    <ResponsiveDialog open={open} onOpenChange={setOpen}>
      <ResponsiveDialogTrigger asChild>
        <Button>
          <WalletIcon />
          Issue refund
        </Button>
      </ResponsiveDialogTrigger>
      <ResponsiveDialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="contents">
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle>Issue a refund</ResponsiveDialogTitle>
            <ResponsiveDialogDescription>
              Find the order, decide how much comes back, and say why.
            </ResponsiveDialogDescription>
          </ResponsiveDialogHeader>

          <ResponsiveDialogBody>
            {destination === 'source' ? (
              <Alert variant="destructive">
                <InfoIcon />
                <AlertDescription>
                  This records a card reversal calling <code>admin_refund_to_source</code>. The
                  money is marked as returned to the card. Releasing the actual payout to the
                  customer is an operations step in the Paystack dashboard.
                </AlertDescription>
              </Alert>
            ) : (
              <Alert>
                <InfoIcon />
                <AlertDescription>
                  The money is credited to the customer&rsquo;s <strong>wallet</strong>, instant and
                  spend-only.
                </AlertDescription>
              </Alert>
            )}

            <Field>
              <FieldLabel htmlFor={`${fieldId}-order`}>Order</FieldLabel>
              <InputGroup>
                <InputGroupAddon>
                  <SearchIcon className="size-4" />
                </InputGroupAddon>
                <InputGroupInput
                  id={`${fieldId}-order`}
                  placeholder="Search by order ref or customer…"
                  value={query}
                  disabled={isPending}
                  autoComplete="off"
                  onChange={(e) => setQuery(e.target.value)}
                />
              </InputGroup>

              {order ? (
                <div className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                  <span className="font-mono text-xs">#{order.ref}</span>
                  <StatusBadge kind="order" value={order.status} />
                  <span className="text-muted-foreground truncate text-xs">
                    {order.customer_name ?? 'Customer'}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    className="ml-auto"
                    disabled={isPending}
                    onClick={() => {
                      setOrder(null);
                      setNairaText('');
                    }}
                  >
                    Change
                  </Button>
                </div>
              ) : (
                <div
                  role="listbox"
                  aria-label="Matching orders"
                  className="max-h-52 overflow-y-auto rounded-lg border"
                >
                  {searching && options.length === 0 ? (
                    <p className="text-muted-foreground px-3 py-2 text-sm">Searching…</p>
                  ) : options.length === 0 ? (
                    <p className="text-muted-foreground px-3 py-2 text-sm">
                      {query.trim() ? 'No order matches that.' : 'No orders to show.'}
                    </p>
                  ) : (
                    options.map((item, index) => (
                      <button
                        key={item.id}
                        type="button"
                        role="option"
                        aria-selected={false}
                        disabled={isPending}
                        onClick={() => {
                          setOrder(item);
                          setNairaText('');
                        }}
                        className={cn(
                          'hover:bg-accent focus-visible:bg-accent flex w-full flex-col items-start gap-0.5 px-3 py-2 text-left outline-none',
                          index > 0 && 'border-t',
                        )}
                      >
                        <span className="flex items-center gap-2">
                          <span className="font-mono text-xs">#{item.ref}</span>
                          <StatusBadge kind="order" value={item.status} />
                        </span>
                        <span className="text-muted-foreground truncate text-xs">
                          {item.customer_name ?? 'Customer'} · {formatNaira(item.remaining_kobo)}{' '}
                          refundable
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
              <FieldDescription>
                Any order can be refunded — the amount is what is capped.
              </FieldDescription>
            </Field>

            {order && (
              <dl className="bg-muted/40 grid grid-cols-3 gap-2 rounded-lg border px-3 py-2 text-sm">
                <div className="flex flex-col">
                  <dt className="text-muted-foreground text-xs">Order total</dt>
                  <dd>
                    <Money kobo={order.total_kobo} />
                  </dd>
                </div>
                <div className="flex flex-col">
                  <dt className="text-muted-foreground text-xs">Already refunded</dt>
                  <dd>
                    <Money kobo={order.refunded_kobo} />
                  </dd>
                </div>
                <div className="flex flex-col">
                  <dt className="text-muted-foreground text-xs">Remaining</dt>
                  <dd className="font-medium">
                    <Money kobo={order.remaining_kobo} />
                  </dd>
                </div>
              </dl>
            )}

            {order && (
              <Field>
                <FieldLabel>Destination</FieldLabel>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDestination('wallet')}
                    className={cn(
                      'flex flex-col items-start gap-1 rounded-lg border p-2.5 text-left text-xs transition-colors',
                      destination === 'wallet'
                        ? 'border-primary bg-primary/5 text-primary font-semibold'
                        : 'hover:bg-muted/40 text-muted-foreground',
                    )}
                  >
                    <span>Errand wallet</span>
                    <span className="text-[11px] font-normal opacity-80">
                      Instant credit · Spend-only
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={!canRefundToSource}
                    onClick={() => setDestination('source')}
                    className={cn(
                      'flex flex-col items-start gap-1 rounded-lg border p-2.5 text-left text-xs transition-colors',
                      destination === 'source'
                        ? 'border-destructive bg-destructive/5 text-destructive font-semibold'
                        : !canRefundToSource
                          ? 'bg-muted/20 cursor-not-allowed opacity-40'
                          : 'hover:bg-muted/40 text-muted-foreground',
                    )}
                  >
                    <span>Refund to card</span>
                    <span className="text-[11px] font-normal opacity-80">
                      {canRefundToSource ? 'Paystack card reversal' : 'Not paid by card'}
                    </span>
                  </button>
                </div>
              </Field>
            )}

            <Field>
              <FieldLabel htmlFor={`${fieldId}-amount`}>Amount</FieldLabel>
              <InputGroup>
                <InputGroupAddon>₦</InputGroupAddon>
                <InputGroupInput
                  id={`${fieldId}-amount`}
                  inputMode="decimal"
                  placeholder="0.00"
                  value={nairaText}
                  disabled={isPending || !order}
                  aria-invalid={nairaText.length > 0 && !amountValid ? true : undefined}
                  onChange={(e) => setNairaText(e.target.value)}
                />
              </InputGroup>
              {order && (
                <FieldDescription>
                  {overCap ? (
                    <span className="text-destructive">
                      That is more than the {formatNaira(remaining)} still refundable on this order.
                    </span>
                  ) : remaining === 0 ? (
                    <span className="text-destructive">
                      This order has already been refunded in full.
                    </span>
                  ) : (
                    <>
                      Up to {formatNaira(remaining)}.{' '}
                      <button
                        type="button"
                        className="text-primary underline underline-offset-2"
                        onClick={() => setNairaText(String(remaining / 100))}
                      >
                        Refund it all
                      </button>
                    </>
                  )}
                </FieldDescription>
              )}
            </Field>

            <Field>
              <FieldLabel htmlFor={`${fieldId}-reason`}>Reason</FieldLabel>
              <Textarea
                id={`${fieldId}-reason`}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Vendor sent the wrong items"
                rows={2}
                maxLength={500}
                disabled={isPending}
                aria-invalid={reason.length > 0 && !reasonValid ? true : undefined}
              />
              <FieldDescription>
                The customer sees this on their wallet history, and it goes in the audit log.
              </FieldDescription>
            </Field>

            {error && (
              <p role="alert" className="text-destructive text-sm">
                {error}
              </p>
            )}
          </ResponsiveDialogBody>

          <ResponsiveDialogFooter>
            <ResponsiveDialogClose asChild>
              <Button type="button" variant="outline" disabled={isPending}>
                Cancel
              </Button>
            </ResponsiveDialogClose>
            <Button
              type="submit"
              variant={destination === 'source' ? 'destructive' : 'default'}
              disabled={isPending || !canSubmit}
            >
              {isPending && <Spinner />}
              <WalletIcon />
              {/* Only name the amount when it is one we would actually send — a disabled
                  button reading "Refund ₦999,999" states a number that is being refused. */}
              {destination === 'source'
                ? `Refund ${amountValid ? formatNaira(amountKobo) : ''} to card`
                : `Refund ${amountValid ? formatNaira(amountKobo) : ''}`}
            </Button>
          </ResponsiveDialogFooter>
        </form>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
