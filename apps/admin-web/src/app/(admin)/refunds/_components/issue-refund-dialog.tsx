'use client';

/**
 * Issue a refund against an order.
 *
 * The cap is the honest part. `remaining = order total − everything already refunded` is
 * fetched with the order, shown as a running figure, and enforced before Save enables — and
 * `admin_issue_refund` re-checks it inside the transaction, so a page left open overnight
 * cannot over-refund.
 */

import * as React from 'react';
import { InfoIcon, WalletIcon } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox';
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
import { issueRefund, searchRefundableOrders, type RefundableOrder } from '../_lib/actions';

const isSameOrder = (a: RefundableOrder, b: RefundableOrder) => a.id === b.id;

export function IssueRefundDialog() {
  const fieldId = React.useId();
  const [open, setOpen] = React.useState(false);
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

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit || !order || isPending) return;
    setError(null);
    startTransition(async () => {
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
            <Alert>
              <InfoIcon />
              <AlertDescription>
                The money is credited to the customer&rsquo;s <strong>wallet</strong>, not back to
                their card. They can spend it on their next order straight away. Sending money back
                to a card goes through the provider and happens when an order is cancelled.
              </AlertDescription>
            </Alert>

            <Field>
              <FieldLabel htmlFor={`${fieldId}-order`}>Order</FieldLabel>
              <Combobox<RefundableOrder>
                items={options}
                // Filtering happens on the server (by ref *and* customer name), so the
                // built-in label filter must not throw those matches away again.
                filter={null}
                inputValue={query}
                onInputValueChange={setQuery}
                value={order}
                onValueChange={(value) => {
                  setOrder(value);
                  setNairaText('');
                }}
                isItemEqualToValue={isSameOrder}
                itemToStringLabel={(item) => (item ? `#${item.ref}` : '')}
                disabled={isPending}
              >
                <ComboboxInput
                  id={`${fieldId}-order`}
                  placeholder="Search by order ref or customer…"
                  showClear
                  className="w-full"
                />
                <ComboboxContent>
                  <ComboboxEmpty>
                    {searching ? 'Searching…' : 'No order matches that.'}
                  </ComboboxEmpty>
                  <ComboboxList>
                    {(item: RefundableOrder) => (
                      <ComboboxItem key={item.id} value={item}>
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="flex items-center gap-2">
                            <span className="font-mono text-xs">#{item.ref}</span>
                            <StatusBadge kind="order" value={item.status} />
                          </span>
                          <span className="text-muted-foreground truncate text-xs">
                            {item.customer_name ?? 'Customer'} · {formatNaira(item.remaining_kobo)}{' '}
                            refundable
                          </span>
                        </span>
                      </ComboboxItem>
                    )}
                  </ComboboxList>
                </ComboboxContent>
              </Combobox>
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
            <Button type="submit" disabled={isPending || !canSubmit}>
              {isPending && <Spinner />}
              <WalletIcon />
              Refund {amountKobo > 0 ? formatNaira(amountKobo) : ''}
            </Button>
          </ResponsiveDialogFooter>
        </form>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
