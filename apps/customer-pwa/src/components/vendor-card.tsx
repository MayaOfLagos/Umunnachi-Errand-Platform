import Link from 'next/link';
import type { Route } from 'next';
import { Clock, MapPin, Star } from 'lucide-react';
import type { Vendor } from '@/data/vendors';
import { formatDistance } from '@/lib/format';
import { cn } from '@/lib/cn';

interface VendorCardProps {
  vendor: Vendor;
  /** compact variant for horizontal scroll rows */
  compact?: boolean;
}

export function VendorCard({ vendor, compact }: VendorCardProps) {
  const href = `/vendor/${vendor.id}` as Route;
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
          vendor.bgGradient,
          compact ? 'h-32' : 'h-36',
        )}
      >
        <span className="text-6xl drop-shadow-sm transition group-hover:scale-110">
          {vendor.emoji}
        </span>
        {!vendor.isOpen && (
          <div className="absolute inset-0 grid place-items-center bg-ink/60 backdrop-blur-[1px]">
            <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-bold uppercase tracking-wider text-white">
              Closed
            </span>
          </div>
        )}
        <div className="absolute right-3 top-3 flex items-center gap-1 rounded-full bg-white/95 px-2 py-1 text-xs font-bold text-ink shadow-soft">
          <Star className="h-3 w-3 fill-orange-500 text-orange-500" />
          {vendor.rating.toFixed(1)}
        </div>
      </div>

      <div className="p-4">
        <h3 className="font-display text-base font-bold text-ink leading-tight">
          {vendor.name}
        </h3>
        <p className="mt-0.5 truncate text-xs text-ink-muted">{vendor.tagline}</p>

        <div className="mt-3 flex items-center gap-3 text-xs text-ink-muted">
          <span className="flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" />
            {vendor.etaMinutes[0]}–{vendor.etaMinutes[1]}m
          </span>
          <span className="flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5" />
            {formatDistance(vendor.distanceMeters)}
          </span>
          <span className="ml-auto text-[11px] font-semibold text-ink-muted">
            {vendor.market}
          </span>
        </div>
      </div>
    </Link>
  );
}
