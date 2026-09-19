'use client';

/**
 * The active-delivery step machine (`01-DESIGN.md` §9). One card, one action,
 * one step at a time — the button label *is* the instruction, walking through
 * `Ride to the stall → I've arrived → Confirm pickup → Ride to the customer →
 * I've arrived → Confirm delivery` without ever showing a later step while an
 * earlier one is still open.
 *
 * THE PHOTO IS THE SERVER'S RULE, not this file's. It used to be demanded on
 * every delivery whatever `runner.delivery_photo_required` said (defect 14), so
 * an admin switching it off changed nothing and a rider whose camera would not
 * open could not hand over an order the server would have accepted.
 * `runner_active_delivery.delivery_photo_required` carries the live setting
 * (admin-control P3) and decides both the field and the check below. It is
 * still offered when it is not required — proof of delivery is worth having
 * whether or not it is compulsory — and a photo already taken is still sent.
 *
 * "Ride to X" and "I've arrived" are local acknowledgements — there is
 * nothing in the schema for them, on purpose (`runner_active_delivery` only
 * knows the order's real status). Only the last tap of each leg calls an RPC:
 * `runner_confirm_pickup` or `runner_confirm_delivery`. A successful call
 * changes `orders.status`, which flips `runner_active_delivery.step`, which
 * `router.refresh()` picks up — so the local phase resets to the first leg of
 * the new step via the effect below rather than being told directly.
 */
import * as React from 'react';
import { useRouter } from 'next/navigation';
import type { Database } from '@errand/db-types';
import {
  Card,
  CardActions,
  CardHeader,
  CardMeta,
  CardTitle,
  Row,
  Rows,
} from '@/components/oso/surface';
import { PrimaryAction } from '@/components/oso/primary-action';
import { StatusPill } from '@/components/oso/status-pill';
import { Money, PhoneLink } from '@/components/oso/display';
import { Field, FieldError, Input, Label } from '@/components/ui/input';
import { toast } from '@/components/oso/toast';
import { CommissionBreakdown } from '@/components/money/commission-breakdown';
import { formatNaira } from '@/lib/format';
import type { CommissionColumns } from '@/lib/money';
import { confirmDelivery, confirmPickup } from '../../_lib/actions';
import { PhotoCapture } from './photo-capture';
import { ReportProblemDrawer } from './report-problem-drawer';
import { ErrandSpendCard } from './errand-spend-card';

/** The generated row plus the ten columns `20260911000003` appended to it. */
type ActiveDelivery = Database['public']['Views']['runner_active_delivery']['Row'] &
  Partial<CommissionColumns>;

type Phase = 'go' | 'arrived' | 'confirm';

const LEG_COPY = {
  to_pickup: { go: 'Ride to the stall', arrived: "I've arrived", confirm: 'Confirm pickup' },
  to_dropoff: { go: 'Ride to the customer', arrived: "I've arrived", confirm: 'Confirm delivery' },
} as const;

export function DeliveryStepMachine({
  delivery,
  runnerId,
}: {
  delivery: ActiveDelivery;
  runnerId: string;
}) {
  const router = useRouter();
  const leg = delivery.step === 'to_dropoff' ? 'to_dropoff' : 'to_pickup';

  // An errand has no stall: the rider buys the goods themselves and is paid
  // back at delivery from whatever they record. So the spend has to exist
  // before delivery can be confirmed — otherwise the rider hands over the
  // goods and gets nothing back, which is the bug this whole slice fixed.
  // `runner.delivery_photo_required`, as the server exposes it on the rider's
  // own row. Null means the column could not be read — never a guess in either
  // direction: the confirm below asks for a photo only when the server said to.
  const photoRequired = delivery.delivery_photo_required === true;
  const isErrand = delivery.order_type === 'custom_errand';
  const errandBudget = delivery.errand_budget_kobo ?? null;
  const errandSpent = delivery.errand_spent_kobo ?? null;
  const spendOutstanding = isErrand && errandBudget !== null && errandSpent === null;
  const [phase, setPhase] = React.useState<Phase>('go');
  const [pending, startTransition] = React.useTransition();

  const [code, setCode] = React.useState('');
  const [codeError, setCodeError] = React.useState<string | null>(null);

  const [otp, setOtp] = React.useState('');
  const [otpError, setOtpError] = React.useState<string | null>(null);
  const [photoPath, setPhotoPath] = React.useState<string | null>(null);

  // A fresh leg is a fresh set of fields: nothing typed for "the stall" should
  // survive into "the customer".
  React.useEffect(() => {
    setPhase('go');
    setCode('');
    setCodeError(null);
    setOtp('');
    setOtpError(null);
    setPhotoPath(null);
  }, [leg, delivery.order_id]);

  if (!delivery.order_id) return null;
  const orderId = delivery.order_id;
  const copy = LEG_COPY[leg];

  const destination =
    leg === 'to_pickup'
      ? {
          heading: delivery.pickup_name ?? 'the stall',
          address: delivery.pickup_address,
          contactName: delivery.vendor_name,
          contactPhone: delivery.vendor_phone,
        }
      : {
          heading: delivery.dropoff_label ?? 'the customer',
          address: delivery.dropoff_address,
          contactName: delivery.customer_name,
          contactPhone: delivery.customer_phone,
        };

  function handlePrimary() {
    if (pending) return;

    if (phase === 'go') {
      setPhase('arrived');
      return;
    }
    if (phase === 'arrived') {
      setPhase('confirm');
      return;
    }

    // phase === 'confirm'
    if (leg === 'to_pickup') {
      const trimmed = code.trim();
      if (!trimmed) {
        setCodeError('Enter the code the stall gave you.');
        return;
      }
      setCodeError(null);
      startTransition(async () => {
        const result = await confirmPickup({ orderId, code: trimmed });
        if (!result.ok) {
          setCodeError(result.error);
          return;
        }
        toast.success('Pickup confirmed', { description: 'Riding to the customer now.' });
        router.refresh();
      });
      return;
    }

    // to_dropoff
    const trimmedOtp = otp.trim();
    if (delivery.requires_otp && !trimmedOtp) {
      setOtpError('Ask the customer for the code on their phone.');
      return;
    }
    if (photoRequired && !photoPath) {
      toast.error('Take the delivery photo first.');
      return;
    }
    setOtpError(null);
    startTransition(async () => {
      const result = await confirmDelivery({
        orderId,
        otp: trimmedOtp || undefined,
        // Sent when there is one, required or not. `_photo_path` is optional on
        // `runner_confirm_delivery`, so a delivery with no photo is a delivery
        // with no photo, not a delivery with an empty string.
        photoPath: photoPath ?? undefined,
      });
      if (!result.ok) {
        setOtpError(result.error);
        return;
      }
      const data = result.data as { earnings_kobo?: number } | undefined;
      toast.success('Delivered', {
        description:
          data?.earnings_kobo != null
            ? `${formatNaira(data.earnings_kobo)} added to your wallet.`
            : 'Added to your wallet.',
      });
      router.push('/');
    });
  }

  return (
    <div className="flex min-h-[calc(100svh-104px)] flex-col gap-5 py-2">
      {/* The action stays pinned low where the thumb is; the step's own card
          centres in the space above it. A single step shows little — stranding
          it at the top of a tall screen leaves a void where a rider glancing
          down mid-ride expects the content. */}
      <div className="flex flex-1 flex-col justify-center gap-4">
        <Card>
          <CardHeader>
            <div className="min-w-0">
              <CardTitle className="truncate">{destination.heading}</CardTitle>
              <CardMeta>Order {delivery.ref}</CardMeta>
            </div>
            <CardActions>
              <StatusPill kind="order" value={delivery.status} />
            </CardActions>
          </CardHeader>
          <Rows>
            {/* Not a `<Row>`: its value is `shrink-0` and does not wrap, which is
                right for a figure and wrong for "9 Afor Igwe Road, Beside Eke
                market gate" — at 360px the address rode straight over its own
                label. An address is a block, not a right-aligned value. */}
            {destination.address && (
              <div className="flex flex-col gap-0.5">
                <span className="text-ink-2 text-[15px]">Address</span>
                <span className="text-ink text-[15px] font-semibold leading-snug">
                  {destination.address}
                </span>
              </div>
            )}
            {destination.contactName && (
              <Row
                label={leg === 'to_pickup' ? 'Stall' : 'Customer'}
                value={
                  <PhoneLink phone={destination.contactPhone} label={destination.contactName} />
                }
              />
            )}
            {/* `payout_kobo`, not `earnings_kobo`: the second is the gross fee
                plus the tip, and a rider reading it here would be told ₦900 on
                the ride and credited ₦810 at the door. */}
            <Row
              label="You'll earn"
              value={
                <Money
                  kobo={delivery.payout_kobo ?? delivery.earnings_kobo}
                  tone="credit"
                  sign={false}
                />
              }
            />
          </Rows>

          <CommissionBreakdown
            className="mt-3"
            feeKobo={delivery.runner_fee_kobo ?? delivery.delivery_fee_kobo}
            commissionKobo={delivery.commission_kobo}
            payoutKobo={delivery.payout_kobo}
            ratePct={delivery.commission_rate_pct}
            show={delivery.show_commission}
            capKobo={delivery.commission_cap_kobo}
            capped={delivery.commission_capped}
            tipKobo={delivery.tip_kobo}
            showTotal={false}
          />
        </Card>

        {/* Never render the pickup form on the dropoff leg or vice versa —
            "never show step 4 while they are on step 2" (04-TASKS/Ekene.md). */}
        {phase === 'confirm' && leg === 'to_pickup' && (
          <Card>
            <Field>
              <Label htmlFor="pickup-code">Pickup code</Label>
              <Input
                id="pickup-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={8}
                placeholder="4 digits from the stall"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.replace(/[^0-9]/g, ''));
                  setCodeError(null);
                }}
                aria-invalid={codeError ? true : undefined}
                disabled={pending}
              />
              {codeError && <FieldError>{codeError}</FieldError>}
            </Field>
          </Card>
        )}

        {phase === 'confirm' && leg === 'to_dropoff' && (
          <Card className="flex flex-col gap-4">
            {delivery.requires_otp && (
              <Field>
                <Label htmlFor="delivery-otp">Delivery code</Label>
                <Input
                  id="delivery-otp"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={8}
                  placeholder="4 digits from the customer"
                  value={otp}
                  onChange={(e) => {
                    setOtp(e.target.value.replace(/[^0-9]/g, ''));
                    setOtpError(null);
                  }}
                  aria-invalid={otpError ? true : undefined}
                  disabled={pending}
                />
              </Field>
            )}
            <Field>
              <Label>{photoRequired ? 'Delivery photo' : 'Delivery photo (optional)'}</Label>
              <PhotoCapture
                runnerId={runnerId}
                orderId={orderId}
                path={photoPath}
                onChange={setPhotoPath}
                required={photoRequired}
              />
              {!photoRequired && (
                <p className="text-ink-2 text-[13px] leading-snug">
                  Errand is not asking for one on this delivery. Take it anyway if there is anything
                  worth showing.
                </p>
              )}
            </Field>
            {otpError && <FieldError>{otpError}</FieldError>}
          </Card>
        )}

        {isErrand && leg === 'to_dropoff' && errandBudget !== null && (
          <ErrandSpendCard
            orderId={orderId}
            runnerId={runnerId}
            budgetKobo={errandBudget}
            spentKobo={errandSpent}
            description={delivery.errand_description ?? null}
            className="mt-3"
          />
        )}
      </div>

      <div className="flex flex-col gap-3">
        <PrimaryAction
          onClick={handlePrimary}
          pending={pending}
          disabled={spendOutstanding}
          pendingLabel={leg === 'to_pickup' ? 'Confirming pickup…' : 'Confirming delivery…'}
        >
          {spendOutstanding ? 'Record what you spent first' : copy[phase]}
        </PrimaryAction>
        <ReportProblemDrawer orderId={orderId} />
      </div>
    </div>
  );
}
