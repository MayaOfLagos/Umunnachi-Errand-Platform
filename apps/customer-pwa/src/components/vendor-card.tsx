import Link from 'next/link';
import Image from 'next/image';
import type { Route } from 'next';
import { Star } from 'lucide-react';
import type { CatalogueVendor } from '@/lib/catalogue/types';
import {
  CATEGORY_META,
  etaRange,
  formatHours,
  isMarketDayToday,
  vendorIcon,
} from '@/lib/catalogue/presentation';
import { formatDistance } from '@/lib/format';
import { Stage } from '@/components/ui/stage';
import { Pill } from '@/components/ui/pill';
import { IconTile } from '@/components/ui/icon-tile';

interface VendorCardProps {
  vendor: CatalogueVendor;
  /** Today's Igbo market day, so a stall at today's market can say so. */
  marketDay?: string | null;
}

/**
 * A stall, as one cell of the grid.
 *
 * Designed for a 154px cell — what two columns leave at 360px — and grown from
 * there. The first version of this card spent 144px on a gradient and a
 * category icon and never rendered `tags`, the three real item names the
 * view already returns for every stall; with no photos in the database those
 * names are the most honest picture of a shop we have, so they are the second
 * line. The name gets two lines because at 154px most stall names do not fit
 * one, and the name is the identity.
 *
 * One pill in the top-left, by priority: closed beats today beats featured.
 */
export function VendorCard({ vendor, marketDay }: VendorCardProps) {
  const href = `/vendor/${vendor.id}` as Route;
  const meta = CATEGORY_META[vendor.category];
  const Icon = vendorIcon(vendor);
  const eta = etaRange(vendor.distanceMeters, vendor.category);
  const onToday = isMarketDayToday(vendor.marketName, marketDay ?? null);

  const knownFor =
    vendor.tags.length > 0
      ? vendor.tags.join(' · ')
      : (vendor.tagline ?? `${vendor.itemsCount} ${vendor.itemsCount === 1 ? 'item' : 'items'}`);

  const metaLine = vendor.isOpen
    ? [
        eta && `${eta[0]}–${eta[1]} min`,
        vendor.distanceMeters != null && formatDistance(vendor.distanceMeters),
        !eta && vendor.distanceMeters == null && vendor.marketName,
      ]
        .filter(Boolean)
        .join(' · ')
    : (formatHours(vendor.opensAt, vendor.closesAt) ?? 'Closed today');

  return (
    <Link
      href={href}
      className="border-ink/5 group block overflow-hidden rounded-2xl border bg-white transition active:scale-[0.98]"
    >
      <Stage
        ratio="4/3"
        tint={meta.accent}
        imageUrl={vendor.coverUrl}
        alt=""
        muted={!vendor.isOpen}
      >
        {!vendor.isOpen ? (
          <Pill className="absolute left-2 top-2">Closed</Pill>
        ) : onToday ? (
          <Pill tone="orange" className="absolute left-2 top-2">
            Today
          </Pill>
        ) : vendor.isFeatured ? (
          <Pill className="absolute left-2 top-2">Featured</Pill>
        ) : null}

        {/* Bottom-right, opposite the icon tile: top-right collided with the
            "Featured" pill once a cell dropped under 160px. */}
        {vendor.ratingsCount > 0 && (
          <Pill className="absolute bottom-2 right-2">
            <Star className="h-3 w-3 fill-orange-500 text-orange-500" />
            {vendor.rating.toFixed(1)}
          </Pill>
        )}

        {vendor.logoUrl ? (
          <span className="border-ink/5 shadow-soft absolute -bottom-3 left-2.5 h-11 w-11 overflow-hidden rounded-xl border bg-white">
            <Image src={vendor.logoUrl} alt="" fill sizes="44px" className="object-cover" />
          </span>
        ) : (
          <IconTile
            icon={Icon}
            size="md"
            iconClass={meta.ink}
            className="border-ink/5 shadow-soft absolute -bottom-3 left-2.5 border"
          />
        )}
      </Stage>

      <div className="px-3 pb-3 pt-5">
        <h3 className="font-display text-display-sm text-ink line-clamp-2 font-semibold">
          {vendor.displayName}
        </h3>
        <p className="text-body-sm text-ink-muted mt-0.5 truncate">{knownFor}</p>
        <p className="text-caption text-ink-faint mt-1.5 truncate tabular-nums">{metaLine}</p>
      </div>
    </Link>
  );
}
