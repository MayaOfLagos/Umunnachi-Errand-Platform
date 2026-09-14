import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { BadgeCheck, ChevronLeft, Clock, Info, MapPin, Star } from 'lucide-react';
import { ProductCard } from '@/components/product-card';
import { Badge } from '@/components/ui/badge';
import {
  etaRange,
  formatHours,
  isMarketDayToday,
  sectionLabel,
  sectionRank,
  vendorGradient,
  vendorIcon,
} from '@/lib/catalogue/presentation';
import {
  getMarketDay,
  getPublicSettings,
  getVendor,
  getVendorItems,
} from '@/lib/catalogue/queries';
import { formatDistance, formatNaira } from '@/lib/format';
import { cn } from '@/lib/cn';

/**
 * A vendor link gets shared on WhatsApp more than it gets tapped in the app, so
 * the title is the stall and not "Errand — Customer". `getVendor` is memoised
 * per request, so this costs no extra query.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const vendor = await getVendor(id);
  if (!vendor) return { title: 'Vendor not found' };
  return {
    title: `${vendor.displayName} — Errand`,
    description:
      vendor.tagline ??
      `${vendor.itemsCount} things to order from ${vendor.displayName} in Umunnachi.`,
  };
}

export default async function VendorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const vendor = await getVendor(id);
  if (!vendor) notFound();

  const [items, marketDay, settings] = await Promise.all([
    getVendorItems(vendor.id),
    getMarketDay(),
    getPublicSettings(),
  ]);

  const Icon = vendorIcon(vendor);
  const eta = etaRange(vendor.distanceMeters, vendor.category);
  const hours = formatHours(vendor.opensAt, vendor.closesAt);
  const onToday = isMarketDayToday(vendor.marketName, marketDay);

  // The floor a delivery can cost, straight off `admin_settings`. The actual fee
  // is distance- and time-dependent and is priced by `quote_order_pricing` at
  // checkout — a customer app that worked it out itself would eventually
  // disagree with the server, and the server is the one that charges.
  const minDeliveryKobo = Number(settings['pricing.min_delivery_fee_kobo'] ?? 0);

  const sections = [...new Set(items.map((i) => i.section))].sort(
    (a, b) => sectionRank(a) - sectionRank(b) || a.localeCompare(b),
  );

  return (
    <div className="pb-6">
      {/* Hero */}
      <section
        className={cn(
          'relative overflow-hidden bg-gradient-to-br pb-16 pt-4 md:pt-8',
          vendorGradient(vendor),
        )}
      >
        <div className="grid-lines pointer-events-none absolute inset-0 opacity-30" />
        <div className="pointer-events-none absolute -right-8 -top-8 h-48 w-48 rounded-full bg-white/10 blur-2xl" />

        <div className="relative mx-auto flex max-w-4xl items-start justify-between gap-4 px-5 md:px-8">
          <Link
            href="/"
            className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1.5 text-sm font-semibold text-white/90 backdrop-blur transition hover:bg-white/25"
          >
            <ChevronLeft className="h-4 w-4" />
            Back
          </Link>
          {!vendor.isOpen && (
            <span className="rounded-full bg-ink/40 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-white backdrop-blur">
              Closed
            </span>
          )}
        </div>

        <div className="relative mx-auto mt-6 flex max-w-4xl items-center gap-5 px-5 md:px-8">
          <div className="grid h-24 w-24 shrink-0 place-items-center rounded-3xl bg-white/95 shadow-float md:h-28 md:w-28">
            <Icon className="h-11 w-11 text-ink md:h-12 md:w-12" strokeWidth={1.5} />
          </div>
          <div className="min-w-0 text-white">
            {/* The name wraps rather than truncating: at 360px "Oyeagu
                Provisions" and "Mama Ngozi Kitchen" both lose their last word
                to an ellipsis, and the stall's name is the one thing on this
                page a customer came for. */}
            <h1 className="font-display text-2xl font-bold leading-tight md:text-3xl">
              <span className="[overflow-wrap:anywhere]">{vendor.displayName}</span>
              {vendor.isVerified && (
                <BadgeCheck
                  className="ml-1.5 inline h-5 w-5 shrink-0 align-[-2px]"
                  aria-label="Verified vendor"
                />
              )}
            </h1>
            {vendor.tagline && <p className="mt-1 text-sm text-white/85">{vendor.tagline}</p>}
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/90">
              {vendor.ratingsCount > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Star className="h-3.5 w-3.5 fill-white" />
                  <strong>{vendor.rating.toFixed(1)}</strong> ({vendor.ratingsCount})
                </span>
              )}
              {vendor.distanceMeters != null && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" /> {formatDistance(vendor.distanceMeters)}
                </span>
              )}
              {eta && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" /> {eta[0]}–{eta[1]}m
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Info strip */}
      <div className="relative mx-auto -mt-10 max-w-4xl px-5 md:px-8">
        <div className="grid grid-cols-3 divide-x divide-ink/5 overflow-hidden rounded-xl2 bg-white shadow-float">
          <div className="p-3 text-center md:p-4">
            <p className="text-[10.5px] font-semibold uppercase tracking-wider text-ink-muted">
              Min order
            </p>
            <p className="mt-0.5 font-display text-sm font-bold text-ink md:text-base">
              {formatNaira(vendor.minOrderKobo)}
            </p>
          </div>
          <div className="p-3 text-center md:p-4">
            <p className="text-[10.5px] font-semibold uppercase tracking-wider text-ink-muted">
              {hours ? 'Hours' : 'Delivery'}
            </p>
            <p className="mt-0.5 font-display text-sm font-bold text-ink md:text-base">
              {hours ?? (minDeliveryKobo > 0 ? `from ${formatNaira(minDeliveryKobo)}` : '—')}
            </p>
          </div>
          <div className="p-3 text-center md:p-4">
            <p className="text-[10.5px] font-semibold uppercase tracking-wider text-ink-muted">
              Market
            </p>
            <p
              className={cn(
                'mt-0.5 truncate font-display text-sm font-bold md:text-base',
                onToday ? 'text-orange-600' : 'text-ink',
              )}
            >
              {vendor.marketName ?? vendor.villageName ?? '—'}
            </p>
          </div>
        </div>

        {!vendor.isOpen && (
          <div className="mt-4 flex items-center gap-3 rounded-xl bg-red-50 px-4 py-3 text-red-800">
            <Info className="h-4 w-4 shrink-0" />
            <p className="text-sm">
              {vendor.displayName} is closed right now, so nothing here can be added to a cart.
              You can still look through the {vendor.category === 'food' ? 'menu' : 'shelf'}.
            </p>
          </div>
        )}

        {vendor.isOpen && onToday && (
          <div className="mt-4 flex items-center gap-3 rounded-xl bg-orange-50 px-4 py-3 text-orange-800">
            <Info className="h-4 w-4 shrink-0" />
            <p className="text-sm">
              It is {marketDay} day — {vendor.marketName} is on, so the stall is at its busiest.
            </p>
          </div>
        )}
      </div>

      {/* Menu */}
      <div className="mx-auto max-w-4xl px-5 pt-8 md:px-8">
        {vendor.tags.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {vendor.tags.map((t) => (
              <Badge key={t} tone="muted">
                {t}
              </Badge>
            ))}
          </div>
        )}

        {items.length === 0 ? (
          <div className="mt-8 rounded-xl2 bg-white p-10 text-center shadow-soft">
            <p className="font-display text-lg font-bold text-ink">Nothing listed yet</p>
            <p className="mt-1 text-sm text-ink-muted">
              This stall has not put anything up for sale. Send a runner instead and say what you
              need.
            </p>
          </div>
        ) : (
          sections.map((section) => {
            const group = items.filter((i) => i.section === section);
            return (
              <section key={section} className="mt-8">
                <div className="mb-3 flex items-baseline justify-between">
                  <h2 className="font-display text-lg font-bold text-ink">
                    {sectionLabel(section)}
                  </h2>
                  <span className="text-xs font-semibold text-ink-muted">{group.length}</span>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  {group.map((i) => (
                    <ProductCard key={i.id} item={i} />
                  ))}
                </div>
              </section>
            );
          })
        )}
      </div>
    </div>
  );
}
