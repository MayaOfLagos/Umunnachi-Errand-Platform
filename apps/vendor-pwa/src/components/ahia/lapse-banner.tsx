/**
 * A persistent, honest notice on wallet/payouts/billing when the subscription has
 * lapsed. Server-safe — reads `entitlements` the page already fetched, no client
 * subscription needed. `lapsed` never locks wallet or payouts (only branding,
 * analytics, priority dispatch, featured listing — see 08-FINDINGS), so this is
 * informational with a way back, not a gate.
 *
 * Rendered once by the shell (`app/(vendor)/layout.tsx`) so it follows the vendor
 * across every page, not only the money ones. Built by Femi; lifted into the kit
 * by main when his slice merged (R-2).
 */
import Link from 'next/link';
import type { Route } from 'next';
import { TriangleAlertIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Entitlements } from '@/lib/entitlements';
import { cn } from '@/lib/utils';

export function LapseBanner({
  entitlements,
  className,
}: {
  entitlements: Entitlements | null | undefined;
  className?: string;
}) {
  if (!entitlements?.lapsed) return null;
  return (
    <div
      role="alert"
      data-slot="lapse-banner"
      className={cn(
        'rounded-control bg-danger-soft text-danger-ink flex flex-wrap items-center gap-3 p-4',
        className,
      )}
    >
      <TriangleAlertIcon className="size-5 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-semibold">Your subscription has lapsed</p>
        <p className="text-[13px] opacity-90">
          Branding, charts, priority dispatch and the featured listing are paused until you renew.
          Nothing has been deleted, and orders, wallet and payouts keep working.
        </p>
      </div>
      <Button asChild variant="destructive" size="sm" className="shrink-0">
        <Link href={'/billing' as Route}>Renew subscription</Link>
      </Button>
    </div>
  );
}
