import Link from 'next/link';
import type { Route } from 'next';
import { Clock, MapPin, Star } from 'lucide-react';
import type { CatalogueVendor } from '@/lib/catalogue/types';
import {
  etaRange,
  isMarketDayToday,
  vendorGradient,
  vendorIcon,
} from '@/lib/catalogue/presentation';
import { formatDistance } from '@/lib/format';
import { cn } from '@/lib/cn';

interface VendorCardProps {
  vendor: CatalogueVendor;
  /** compact variant for horizontal scroll rows */
  compact?: boolean;
  /** Today's Igbo market day, so a stall at today's market can say so. */
  marketDay?: string | null;
}

export function VendorCard({ vendor, compact, marketDay }: VendorCardProps) {
  const href = `/vendor/${vendor.id}` as Route;
  const Icon = vendorIcon(vendor);
  const eta = etaRange(vendor.distanceMeters, vendor.category);
  const onToday = isMarketDayToday(vendor.marketName, marketDay ?? null);

  return (
    <Link
      href={href}
      className={cn(
        'group relative block overflow-hidden rounded-xl2 bg-white shadow-soft transition',
        'hover:-translate-y-0.5 hover:shadow-pop active:translate-y-0 active:shadow-soft',
        compact ? 'w-64 shrink-0 snap-start' : 'w-full',
      )}
    >
      <div
        className={cn(
          'relative flex items-center justify-center overflow-hidden',
          'bg-gradient-to-br',
          vendorGradient(vendor),
          compact ? 'h-32' : 'h-36',
        )}
      >
        <span className="grid h-20 w-20 place-items-center rounded-2xl bg-white/15 text-white backdrop-blur-sm transition group-hover:scale-105">
          <Icon className="h-9 w-9" strokeWidth={1.5} />
        </span>

        {!vendor.isOpen && (
          <div className="absolute inset-0 grid place-items-center bg-ink/60 backdrop-blur-[1px]">
            <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-bold uppercase tracking-wider text-white">
              Closed
            </span>
          </div>
        )}

        {vendor.ratingsCount > 0 && (
          <div className="absolute right-3 top-3 flex items-center gap-1 rounded-full bg-white/95 px-2 py-1 text-xs font-bold text-ink shadow-soft">
            <Star className="h-3 w-3 fill-orange-500 text-orange-500" />
            {vendor.rating.toFixed(1)}
          </div>
        )}
      </div>

      <div className="p-4">
        <h3 className="font-display text-base font-bold leading-tight text-ink">
          {vendor.displayName}
        </h3>
        <p className="mt-0.5 truncate text-xs text-ink-muted">
          {vendor.tagline ?? `${vendor.itemsCount} items`}
        </p>

        <div className="mt-3 flex items-center gap-3 text-xs text-ink-muted">
          {eta && (
            <span className="flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              {eta[0]}–{eta[1]}m
            </span>
          )}
          {vendor.distanceMeters != null && (
            <span className="flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" />
              {formatDistance(vendor.distanceMeters)}
            </span>
          )}
          {vendor.marketName && (
            <span
              className={cn(
                'ml-auto truncate text-[11px] font-semibold',
                onToday ? 'text-orange-600' : 'text-ink-muted',
              )}
            >
              {vendor.marketName}
              {onToday && ' · today'}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}
