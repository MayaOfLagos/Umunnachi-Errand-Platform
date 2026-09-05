import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ChevronLeft, Clock, Info, MapPin, Share2, Star } from 'lucide-react';
import { MenuItemRow } from '@/components/menu-item-row';
import { Badge } from '@/components/ui/badge';
import { getVendor } from '@/data/vendors';
import { menuFor } from '@/data/menu';
import { formatDistance, formatNaira } from '@/lib/format';
import { cn } from '@/lib/cn';

export default async function VendorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const vendor = getVendor(id);
  if (!vendor) notFound();

  const menu = menuFor(vendor.id);
  const sections = Array.from(new Set(menu.map((m) => m.section)));

  return (
    <div className="pb-6">
      {/* Hero */}
      <section
        className={cn(
          'relative overflow-hidden bg-gradient-to-br pb-16 pt-4 md:pt-8',
          vendor.bgGradient,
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
          <button
            className="grid h-10 w-10 place-items-center rounded-full bg-white/15 text-white backdrop-blur transition hover:bg-white/25"
            aria-label="Share vendor"
          >
            <Share2 className="h-4 w-4" />
          </button>
        </div>

        <div className="relative mx-auto mt-6 flex max-w-4xl items-center gap-5 px-5 md:px-8">
          <div className="grid h-24 w-24 shrink-0 place-items-center rounded-3xl bg-white/95 text-5xl shadow-float md:h-28 md:w-28">
            {vendor.emoji}
          </div>
          <div className="text-white">
            <h1 className="font-display text-2xl font-bold leading-tight md:text-3xl">
              {vendor.name}
            </h1>
            <p className="mt-1 text-sm text-white/85">{vendor.tagline}</p>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/90">
              <span className="inline-flex items-center gap-1">
                <Star className="h-3.5 w-3.5 fill-white" />
                <strong>{vendor.rating}</strong> ({vendor.ratingsCount})
              </span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" /> {formatDistance(vendor.distanceMeters)}
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" /> {vendor.etaMinutes[0]}–{vendor.etaMinutes[1]}m
              </span>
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
              Delivery fee
            </p>
            <p className="mt-0.5 font-display text-sm font-bold text-ink md:text-base">
              {formatNaira(vendor.deliveryFeeKobo)}
            </p>
          </div>
          <div className="p-3 text-center md:p-4">
            <p className="text-[10.5px] font-semibold uppercase tracking-wider text-ink-muted">
              Market
            </p>
            <p className="mt-0.5 truncate font-display text-sm font-bold text-ink md:text-base">
              {vendor.market}
            </p>
          </div>
        </div>

        {!vendor.isOpen && (
          <div className="mt-4 flex items-center gap-3 rounded-xl bg-red-50 px-4 py-3 text-red-800">
            <Info className="h-4 w-4 shrink-0" />
            <p className="text-sm">
              This vendor is closed right now. You can still browse the menu.
            </p>
          </div>
        )}
      </div>

      {/* Menu */}
      <div className="mx-auto max-w-4xl px-5 pt-8 md:px-8">
        <div className="mb-2 flex flex-wrap gap-2">
          {vendor.tags.map((t) => (
            <Badge key={t} tone="muted">
              {t}
            </Badge>
          ))}
        </div>

        {sections.map((section) => {
          const items = menu.filter((m) => m.section === section);
          return (
            <section key={section} className="mt-8">
              <div className="mb-3 flex items-baseline justify-between">
                <h2 className="font-display text-lg font-bold text-ink">{section}</h2>
                <span className="text-xs font-semibold text-ink-muted">{items.length}</span>
              </div>
              <div className="space-y-3">
                {items.map((i) => (
                  <MenuItemRow key={i.id} item={i} />
                ))}
              </div>
            </section>
          );
        })}
      </div>

      {/* Sticky checkout bar */}
      <div className="fixed inset-x-0 bottom-16 z-20 mx-auto max-w-lg px-5 md:hidden">
        <Link
          href="/cart"
          className="flex items-center justify-between gap-4 rounded-2xl bg-ink px-4 py-3 text-white shadow-float"
        >
          <span className="grid h-9 w-9 place-items-center rounded-full bg-orange-500 text-sm font-bold">
            3
          </span>
          <span className="text-sm font-semibold">View cart</span>
          <span className="font-display text-base font-bold">
            {formatNaira(820000 + vendor.deliveryFeeKobo)}
          </span>
        </Link>
      </div>
    </div>
  );
}
