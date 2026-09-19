'use client';

import * as React from 'react';
import { ShieldCheckIcon, XIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from '@/components/ui/item';
import { Switch } from '@/components/ui/switch';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { DetailItem, DetailList } from '@/components/admin/detail-list';
import { EmptyState } from '@/components/admin/empty-state';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import {
  featureLabel,
  featureReasonLabel,
  kycStatusMeta,
} from '@/components/vendor-admin/_lib/labels';
import type { BillingFeature } from '@/components/vendor-admin/_lib/features-server';
import { clearVendorFeature, setVendorFeature } from '../_lib/actions';
import type { VendorBillingRow, VendorEntitlements } from '../_lib/queries';
import { FeaturedGrantRow } from './vendor-featured-grant';

interface FeatureOverride {
  feature: string;
  enabled: boolean;
  note: string | null;
  set_by: string | null;
  set_at: string;
}

export interface VendorAccountTabProps {
  vendorId: string;
  vendorName: string;
  billing: VendorBillingRow | null;
  entitlements: VendorEntitlements | null;
  /** The stall feature keys the platform really enforces (`admin_billing_features`). */
  features: readonly BillingFeature[];
  /** `vendors.is_featured` — the admin star, which is one of the two ways a stall is featured. */
  starred: boolean;
}

export function VendorAccountTab({
  vendorId,
  vendorName,
  billing,
  entitlements,
  features,
  starred,
}: VendorAccountTabProps) {
  const overrides = ((billing?.feature_overrides as FeatureOverride[] | null) ?? []).reduce<
    Record<string, FeatureOverride>
  >((acc, o) => {
    acc[o.feature] = o;
    return acc;
  }, {});

  if (!entitlements) {
    return (
      <EmptyState
        icon={ShieldCheckIcon}
        title="Entitlements unavailable"
        description="vendor_entitlements did not return a result for this vendor."
      />
    );
  }

  const kyc = kycStatusMeta(entitlements.kyc_status);

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-medium">Effective entitlements</h3>
        <DetailList columns={3}>
          <DetailItem label="Onboarding">
            {entitlements.onboarding_complete ? (
              <StatusBadge tone="success">Complete</StatusBadge>
            ) : (
              <StatusBadge tone="warning">Incomplete</StatusBadge>
            )}
          </DetailItem>
          <DetailItem label="KYC status">
            <StatusBadge tone={kyc.tone}>{kyc.label}</StatusBadge>
          </DetailItem>
          <DetailItem label="Billing mode">{entitlements.mode}</DetailItem>
          <DetailItem label="Billing status">{entitlements.status}</DetailItem>
          <DetailItem label="Fee">
            {entitlements.fee_pct != null ? `${entitlements.fee_pct}%` : '—'}
            {entitlements.fee_source ? ` · ${entitlements.fee_source}` : ''}
          </DetailItem>
          <DetailItem label="Lapsed / exempt / grace">
            {entitlements.lapsed ? 'Lapsed' : 'Not lapsed'} ·{' '}
            {entitlements.exempt ? 'Exempt' : 'Not exempt'} ·{' '}
            {entitlements.in_grace ? 'In grace' : 'No grace'}
          </DetailItem>
        </DetailList>
      </section>

      <section className="flex flex-col gap-3">
        <div>
          <h3 className="text-sm font-medium">Feature switches</h3>
          <p className="text-muted-foreground text-xs">
            The resolved value comes from the plan or platform default. Forcing a feature here
            creates an admin override that wins over the plan until cleared. The list is what the
            platform really enforces — a feature nothing reads cannot be granted at all.
          </p>
        </div>
        <ItemGroup className="gap-2">
          {/* The star and the featured_listing feature are two ways into the same
              answer, so they are one row: since DB-2's `20260918000031` the
              catalogue reads the star OR the feature (owner decision 4). */}
          <FeaturedGrantRow
            vendorId={vendorId}
            vendorName={vendorName}
            starred={starred}
            entitled={entitlements.features['featured_listing'] ?? false}
            reason={entitlements.reasons['featured_listing']}
            override={overrides['featured_listing']}
          />
          {features
            .filter((f) => f.key !== 'featured_listing')
            .map((feature) => (
              <FeatureRow
                key={feature.key}
                vendorId={vendorId}
                vendorName={vendorName}
                feature={feature.key}
                inUse={feature.in_use}
                resolved={entitlements.features[feature.key] ?? false}
                reason={entitlements.reasons[feature.key]}
                override={overrides[feature.key]}
              />
            ))}
        </ItemGroup>
      </section>
    </div>
  );
}

function FeatureRow({
  vendorId,
  vendorName,
  feature,
  inUse,
  resolved,
  reason,
  override,
}: {
  vendorId: string;
  vendorName: string;
  feature: string;
  /** False when nothing in the platform reads the key: the grant would be refused. */
  inUse?: boolean;
  resolved: boolean;
  reason?: string;
  override?: FeatureOverride;
}) {
  const [confirming, setConfirming] = React.useState<boolean | null>(null);
  const [clearing, setClearing] = React.useState(false);
  const label = featureLabel(feature);
  const hasOverride = Boolean(override);
  const switchChecked = override ? override.enabled : resolved;
  // `admin_set_vendor_feature` answers `feature_not_in_use` for a key nothing
  // reads, so do not offer a switch that is guaranteed to fail.
  const unread = inUse === false;

  return (
    <>
      <Item variant="outline" className="flex-col items-stretch gap-3 sm:flex-row sm:items-center">
        <ItemContent className="min-w-0">
          <ItemTitle className="flex flex-wrap items-center gap-1.5">
            {label}
            <StatusBadge tone={resolved ? 'success' : 'secondary'}>
              {resolved ? 'On' : 'Off'}
            </StatusBadge>
            {reason && (
              <StatusBadge tone="outline" className="font-normal">
                {featureReasonLabel(reason)}
              </StatusBadge>
            )}
            {hasOverride && (
              <StatusBadge tone="warning" className="font-normal">
                Override: forced {override?.enabled ? 'on' : 'off'}
              </StatusBadge>
            )}
          </ItemTitle>
          {unread && (
            <ItemDescription className="text-xs">
              Nothing in the platform reads this key yet, so it cannot be granted or withdrawn for
              one stall.
            </ItemDescription>
          )}
          {hasOverride && (
            <ItemDescription className="flex flex-col gap-0.5 text-xs">
              {override?.note && <span>“{override.note}”</span>}
              <span className="text-muted-foreground">
                Set <RelativeTime value={override?.set_at} />
              </span>
            </ItemDescription>
          )}
        </ItemContent>
        <ItemActions className="shrink-0 items-center gap-2 self-start sm:self-center">
          {hasOverride && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Clear ${label} override`}
              onClick={() => setClearing(true)}
            >
              <XIcon />
            </Button>
          )}
          <Switch
            checked={switchChecked}
            disabled={unread && !hasOverride}
            aria-label={`${label} — currently ${switchChecked ? 'on' : 'off'}`}
            onCheckedChange={(next) => setConfirming(next)}
          />
        </ItemActions>
      </Item>

      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(o) => !o && setConfirming(null)}
        title={`Force ${label} ${confirming ? 'on' : 'off'} for ${vendorName}?`}
        description="This creates an admin override that wins over the plan-derived value until cleared."
        confirmLabel={confirming ? 'Force on' : 'Force off'}
        requireReason={{ label: 'Note (optional)', minLength: 0, placeholder: 'Why the override?' }}
        onConfirm={(reason) =>
          setVendorFeature({
            vendorId,
            feature,
            enabled: confirming ?? false,
            note: reason || undefined,
          })
        }
        successToast={{ title: `${label} override set` }}
      />

      <ConfirmDialog
        open={clearing}
        onOpenChange={setClearing}
        title={`Clear the ${label} override?`}
        description="The feature reverts to whatever the plan or platform default resolves to."
        confirmLabel="Clear override"
        onConfirm={() => clearVendorFeature({ vendorId, feature })}
        successToast={{ title: `${label} override cleared` }}
      />
    </>
  );
}
