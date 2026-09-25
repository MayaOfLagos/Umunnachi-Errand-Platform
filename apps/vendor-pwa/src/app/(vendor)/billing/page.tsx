import type { Metadata } from 'next';
import { createServerClient } from '@errand/api-client/server';
import { KeyValue, KeyValueList, PageHeader } from '@/components/ahia/display';
import { ErrorState } from '@/components/ahia/states';
import { StatusBadge } from '@/components/ahia/status-badge';
import { Card, CardActions, CardHeader, CardMeta, CardTitle } from '@/components/ahia/surface';
import { invokeEdgeFunction } from '@/lib/edge';
import { formatDateTime } from '@/lib/format';
import { getPlatformSettings, getSupportLinks } from '@/lib/settings';
import { getVendorContext } from '@/lib/vendor';
import { CancelSubscriptionButton } from './_components/cancel-subscription-button';
import { PaymentHistory } from './_components/payment-history';
import { PlanCards } from './_components/plan-cards';
import { describeBillingMode, describeStatus, trimPct } from './_lib/copy';

export const metadata: Metadata = { title: 'Billing' };

async function checkPaystackConfigured(): Promise<boolean> {
  try {
    const r = await invokeEdgeFunction<{ configured: boolean }>('bank-resolve', undefined, {
      method: 'GET',
    });
    return r.configured === true;
  } catch {
    return false;
  }
}

export default async function BillingPage() {
  const ctx = await getVendorContext();
  const vendorId = ctx?.vendor?.id ?? '';
  const sb = await createServerClient();

  const [
    { data: billing, error: billingError },
    { data: plans },
    { data: payments },
    paystackConfigured,
    support,
    platform,
  ] = await Promise.all([
    sb.from('vendor_billing_state').select('*').eq('vendor_id', vendorId).maybeSingle(),
    sb
      .from('subscription_plans')
      .select('*')
      // Plans are sold to one audience or the other (subscription_plans.audience,
      // 20260911000004). Without this filter the runner plans would appear on a
      // vendor's billing page, priced for a rider.
      .eq('audience', 'vendor')
      .eq('is_active', true)
      .order('sort_order', { ascending: true }),
    sb
      .from('vendor_subscription_history')
      .select('*')
      .eq('vendor_id', vendorId)
      .order('created_at', { ascending: false })
      .limit(50),
    checkPaystackConfigured(),
    getSupportLinks(
      `Hello Errand, this is ${ctx?.vendor?.displayName ?? 'a stall'}. I would like to arrange a plan. `,
    ),
    getPlatformSettings(),
  ]);

  if (billingError || !billing) {
    return (
      <div className="flex flex-col gap-6 pt-2 md:pt-4">
        <PageHeader title="Billing" description="How your stall is charged." />
        <ErrorState message="Could not load your billing details. Refresh to try again." />
      </div>
    );
  }

  const mode = describeBillingMode(billing);
  const status = describeStatus(billing, {
    whenLapsed: platform.lockedWhenLapsed,
    onPlatformPct: platform.lockedOnPlatformPct,
  });
  const isSubscriptionMode = billing.mode === 'subscription';
  const hasOverride = Boolean(billing.override_mode);
  const canCancel =
    isSubscriptionMode &&
    (billing.status === 'active' ||
      billing.status === 'trialing' ||
      billing.status === 'past_due') &&
    !billing.cancel_at_period_end;

  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4">
      <PageHeader
        title="Billing"
        description="How your stall is charged."
        info="Your plan sets the commission taken from each delivered order, and that is the rate charged when the order is delivered. Switching takes effect right away — a paid plan starts billing immediately and the free plan applies at once. Priority dispatch reaches nearby riders faster when prepared; it never ranks your stall higher in customer search or browse (ADR-004)."
      />

      <Card as="section">
        <CardHeader>
          <div>
            <CardTitle>{mode.title}</CardTitle>
            {isSubscriptionMode && billing.status && billing.status !== 'none' && (
              <CardMeta>
                <StatusBadge kind="subscription" value={billing.status} dot />
              </CardMeta>
            )}
          </div>
          {canCancel && (
            <CardActions>
              <CancelSubscriptionButton
                periodEndLabel={
                  billing.current_period_end ? formatDateTime(billing.current_period_end) : null
                }
                lockedOnPlatformPct={platform.lockedOnPlatformPct}
              />
            </CardActions>
          )}
        </CardHeader>
        <p className="text-body text-text-muted">{mode.body}</p>
        {status.sentence && <p className="text-body mt-2">{status.sentence}</p>}
        {hasOverride && (
          <p className="text-meta mt-3">
            Set by Errand support
            {billing.override_set_at ? ` on ${formatDateTime(billing.override_set_at)}` : ''}
            {billing.override_note ? ` — “${billing.override_note}”` : ''}.
          </p>
        )}
        <KeyValueList columns={3} className="mt-5">
          <KeyValue label="Commission per order">
            {billing.fee_pct != null ? `${trimPct(billing.fee_pct)}%` : '—'}
          </KeyValue>
          {isSubscriptionMode && billing.plan_price_kobo != null && (
            <KeyValue label="Subscription">
              {billing.plan_price_kobo === 0
                ? 'Free'
                : `₦${(billing.plan_price_kobo / 100).toLocaleString('en-NG')}/${billing.plan_interval ?? 'month'}`}
            </KeyValue>
          )}
          {/* A cancelled or suspended plan is already over, so its stored period
              end is not a date the vendor still has — don't show it. */}
          {billing.current_period_end &&
            billing.status !== 'cancelled' &&
            billing.status !== 'suspended' && (
              <KeyValue label={billing.status === 'past_due' ? 'Grace ends' : 'Period ends'}>
                {formatDateTime(
                  billing.status === 'past_due'
                    ? billing.grace_ends_at
                    : billing.current_period_end,
                )}
              </KeyValue>
            )}
        </KeyValueList>
      </Card>

      <div>
        <PageHeader title="Plans" description="Switch any time." className="mb-3" />
        <PlanCards
          plans={plans ?? []}
          currentPlanId={billing.plan_id}
          isSubscriptionMode={isSubscriptionMode}
          paystackConfigured={paystackConfigured}
          support={support}
        />
      </div>

      <PaymentHistory payments={payments ?? []} />
    </div>
  );
}
