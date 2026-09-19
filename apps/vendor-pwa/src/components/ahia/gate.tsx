'use client';

import * as React from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { LockIcon, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Surface } from '@/components/ahia/surface';
import { useOptionalVendorShell, useVendorShell } from '@/components/ahia/vendor-provider';
import { lockCopy, lockReason, type FeatureKey, type LockReason } from '@/lib/entitlements';
import { cn } from '@/lib/utils';

export interface GateProps {
  feature: FeatureKey;
  children: React.ReactNode;
  /** Replace the default locked surface. */
  fallback?: React.ReactNode;
  /** Small inline lock instead of the full surface (inside a card). */
  compact?: boolean;
  className?: string;
}

/**
 * Renders `children` when the stall has `feature`; otherwise the locked state with
 * the reason and the way back. Server actions must ALSO pass `feature` to
 * `vendorAction` / call `requireFeature` — the gate is UX, not security.
 *
 *   <Gate feature="analytics"><RevenueChart … /></Gate>
 */
export function Gate({ feature, children, fallback, compact, className }: GateProps) {
  const { entitlements } = useVendorShell();
  const reason = lockReason(entitlements, feature);
  if (!reason) return <>{children}</>;
  if (fallback !== undefined) return <>{fallback}</>;
  return <LockedState feature={feature} reason={reason} compact={compact} className={className} />;
}

export interface LockedStateProps {
  feature: FeatureKey;
  reason: LockReason;
  compact?: boolean;
  icon?: LucideIcon;
  className?: string;
}

/**
 * The locked surface on its own — for pages that decide server-side (`featureLock`).
 * Support's channels come from the shell (the `support.*` settings); when an admin
 * lock has no channel to offer, the surface explains and draws no button.
 */
export function LockedState({
  feature,
  reason,
  compact,
  icon: Icon = LockIcon,
  className,
}: LockedStateProps) {
  const shell = useOptionalVendorShell();
  const copy = lockCopy(
    reason,
    feature,
    shell?.support ?? null,
    shell?.platform.kycTurnaround ?? null,
  );

  const action = !copy.action ? null : copy.action.external ? (
    <Button asChild size={compact ? 'sm' : 'default'}>
      <a
        href={copy.action.href}
        {...(copy.action.href.startsWith('https:') ? { target: '_blank', rel: 'noreferrer' } : {})}
      >
        {copy.action.label}
      </a>
    </Button>
  ) : (
    <Button asChild size={compact ? 'sm' : 'default'}>
      <Link href={copy.action.href as Route}>{copy.action.label}</Link>
    </Button>
  );

  if (compact) {
    return (
      <div
        data-slot="locked-state"
        data-reason={reason}
        className={cn(
          'rounded-control bg-surface-2 flex flex-wrap items-center gap-3 p-4',
          className,
        )}
      >
        <span className="rounded-control bg-accent-soft text-accent grid size-9 shrink-0 place-items-center">
          <Icon className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold">{copy.title}</p>
          <p className="text-text-muted text-[13px]">{copy.description}</p>
        </div>
        {action}
      </div>
    );
  }

  return (
    <Surface
      data-slot="locked-state"
      data-reason={reason}
      className={cn('flex flex-col items-center gap-4 py-10 text-center', className)}
    >
      <span className="rounded-card bg-accent-soft text-accent grid size-12 place-items-center">
        <Icon className="size-5" />
      </span>
      <div className="max-w-sm">
        <p className="text-[17px] font-semibold">{copy.title}</p>
        <p className="text-body text-text-muted mt-1">{copy.description}</p>
      </div>
      {action}
    </Surface>
  );
}
