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
  FEATURE_KEYS,
  featureLabel,
  featureReasonLabel,
  kycStatusMeta,
} from '@/components/vendor-admin/_lib/labels';
import { clearVendorFeature, setVendorFeature } from '../_lib/actions';
import type { VendorBillingRow, VendorEntitlements } from '../_lib/queries';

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
}

export function VendorAccountTab({
  vendorId,
  vendorName,
  billing,
  entitlements,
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
            creates an admin override that wins over the plan until cleared.
          </p>
        </div>
        <ItemGroup className="gap-2">
          {FEATURE_KEYS.map((key) => (
            <FeatureRow
              key={key}
              vendorId={vendorId}
              vendorName={vendorName}
              feature={key}
              resolved={entitlements.features[key] ?? false}
              reason={entitlements.reasons[key]}
              override={overrides[key]}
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
  resolved,
  reason,
  override,
}: {
  vendorId: string;
  vendorName: string;
  feature: string;
  resolved: boolean;
  reason?: string;
  override?: FeatureOverride;
}) {
  const [confirming, setConfirming] = React.useState<boolean | null>(null);
  const [clearing, setClearing] = React.useState(false);
  const label = featureLabel(feature);
  const hasOverride = Boolean(override);
  const switchChecked = override ? override.enabled : resolved;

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
