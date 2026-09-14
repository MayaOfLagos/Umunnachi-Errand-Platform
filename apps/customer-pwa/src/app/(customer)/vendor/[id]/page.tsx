import { Fragment } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { BadgeCheck, ChevronLeft, Info, Star } from 'lucide-react';
import { ProductCard } from '@/components/product-card';
import { IconTile } from '@/components/ui/icon-tile';
import { SectionTabs, type SectionTab } from './_components/section-tabs';
import {
  CATEGORY_META,
  etaRange,
  formatHours,
  isMarketDayToday,
  sectionLabel,
  sectionRank,
  vendorIcon,
} from '@/lib/catalogue/presentation';
import {
  getMarketDay,
  getPublicSettings,
  getVendor,
  getVendorItems,
} from '@/lib/catalogue/queries';
import { formatNaira } from '@/lib/format';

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
  if (!vendor) return { title: 'Stall not found · Errand' };
  return {
    title: `${vendor.displayName} · Errand`,
    description:
      vendor.tagline ??
      `${vendor.itemsCount} things to order from ${vendor.displayName} in Umunnachi.`,
  };
}

/** A section name becomes an element id the chips can jump to. */
const sectionId = (section: string) =>
  `sec-${section
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}`;

/**
 * A stall. The header is compact and on the cream — the first build spent a
 * full-bleed gradient, a 96px white box and a three-panel bordered strip on
 * five facts, and then the shelf started below the fold. Those five facts are
 * now the open pill and one quiet line under the name, and the shelf starts
 * where the customer is already looking.
 */
export default async function VendorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const vendor = await getVendor(id);
  if (!vendor) notFound();

  const [items, marketDay, settings] = await Promise.all([
    getVendorItems(vendor.id),
    getMarketDay(),
    getPublicSettings(),
  ]);

  const meta = CATEGORY_META[vendor.category];
  const Icon = vendorIcon(vendor);
  const eta = etaRange(vendor.distanceMeters, vendor.category);
  const hours = formatHours(vendor.opensAt, vendor.closesAt);
  const onToday = isMarketDayToday(vendor.marketName, marketDay);

  // The floor a delivery can cost, straight off `admin_settings`. The actual fee
  // is distance- and time-dependent and is priced by `quote_order_pricing` at
  // checkout — a customer app that worked it out itself would eventually
  // disagree with the server, and the server is the one that charges. Shown
  // only when we do not know where the customer lives and so cannot say a time.
  const minDeliveryKobo = Number(settings['pricing.min_delivery_fee_kobo'] ?? 0);

  const facts: string[] = [];
  // The ETA is derived from the distance, so the distance itself is not a
  // second fact — the stall's own card already carried both and this line has
  // four other things to fit at 360px. A shut stall gets no delivery time at
  // all: nothing is leaving it, and the pill beside this says when it opens.
  if (vendor.isOpen && eta) facts.push(`${eta[0]}–${eta[1]} min`);
  else if (vendor.isOpen && minDeliveryKobo > 0) {
    facts.push(`delivery from ${formatNaira(minDeliveryKobo)}`);
  }
  if (vendor.minOrderKobo > 0) facts.push(`${formatNaira(vendor.minOrderKobo)} min`);
  const place = vendor.marketName ?? vendor.villageName;
  if (place) facts.push(place);

  // The name, split so the verified tick can be glued to its last word.
  const nameWords = vendor.displayName.trim().split(/\s+/);
  const nameTail = nameWords.pop() ?? vendor.displayName;
  const nameHead = nameWords.length > 0 ? `${nameWords.join(' ')} ` : '';

  const sections = [...new Set(items.map((i) => i.section))].sort(
    (a, b) => sectionRank(a) - sectionRank(b) || a.localeCompare(b),
  );
  const tabs: SectionTab[] = sections.map((section) => ({
    id: sectionId(section),
    label: sectionLabel(section),
    count: items.filter((i) => i.section === section).length,
  }));

  return (
    <div className="mx-auto max-w-4xl px-5 pb-6 md:px-8">
      <header className="safe-top pt-3 md:pt-6">
        <Link
          href="/"
          className="border-ink/10 text-body-sm text-ink-soft inline-flex h-10 items-center gap-1 rounded-full border bg-white pl-2 pr-3.5 font-semibold transition active:scale-95"
        >
          <ChevronLeft className="h-4 w-4" strokeWidth={2.5} />
          Home
        </Link>

        <div className="mt-4 flex items-center gap-3.5">
          {vendor.logoUrl ? (
            <span className="border-ink/5 relative h-14 w-14 shrink-0 overflow-hidden rounded-2xl border bg-white">
              <Image src={vendor.logoUrl} alt="" fill sizes="56px" className="object-cover" />
            </span>
          ) : (
            <IconTile
              icon={Icon}
              size="lg"
              tint={meta.accent}
              iconClass={meta.ink}
              strokeWidth={1.75}
            />
          )}
          {/* The name wraps rather than truncating: at 360px "Oyeagu
              Provisions" and "Mama Ngozi Kitchen" both lose their last word to
              an ellipsis, and the stall's name is the one thing on this page a
              customer came for.

              The verified tick is glued to the last word rather than left to
              find its own line: at 768 "Mama Ngozi Kitchen" fills the line to
              within four pixels and the tick dropped underneath, a lone green
              mark beside the logo tile with nothing to verify. */}
          <h1 className="font-display text-display-xl text-ink md:text-display-xl-lg min-w-0 font-bold">
            <span className="[overflow-wrap:anywhere]">
              {nameHead}
              <span className="whitespace-nowrap">
                {nameTail}
                {vendor.isVerified && (
                  <BadgeCheck
                    className="ml-1.5 inline h-5 w-5 align-[-3px] text-emerald-500"
                    aria-label="Verified stall"
                  />
                )}
              </span>
            </span>
          </h1>
        </div>

        {vendor.tagline && <p className="text-body-sm text-ink-muted mt-2.5">{vendor.tagline}</p>}

        <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-2">
          {vendor.isOpen ? (
            <span className="text-caption inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 font-bold text-emerald-600">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Open{hours ? ` · ${hours}` : ''}
            </span>
          ) : (
            <span className="bg-cream-200 text-caption text-ink-muted inline-flex items-center rounded-full px-2.5 py-1 font-bold">
              Closed{hours ? ` · ${hours}` : ''}
            </span>
          )}

          <p className="text-body-sm text-ink-muted tabular-nums">
            {vendor.ratingsCount > 0 && (
              <span className="inline-flex items-center gap-1 align-[-1px]">
                <Star className="h-3.5 w-3.5 fill-orange-500 text-orange-500" />
                {vendor.rating.toFixed(1)} ({vendor.ratingsCount})
              </span>
            )}
            {facts.map((fact, i) => (
              <Fragment key={fact}>
                {(i > 0 || vendor.ratingsCount > 0) && ' · '}
                {fact}
              </Fragment>
            ))}
          </p>
        </div>

        {/* What the stall is known for, as a line and not as chips: the section
            tabs below are chips you can tap, and two rows of pills where only
            one row is tappable reads as one broken row. */}
        {vendor.tags.length > 0 && (
          <p className="text-body-sm text-ink-faint mt-2 truncate">{vendor.tags.join(' · ')}</p>
        )}

        {!vendor.isOpen && (
          <div className="border-ink/5 bg-cream-100 mt-4 flex items-start gap-2.5 rounded-2xl border px-4 py-3">
            <Info className="text-ink-muted mt-0.5 h-4 w-4 shrink-0" />
            <p className="text-body-sm text-ink">
              {vendor.displayName} is closed right now, so nothing here can be added to a cart. You
              can still look through the {vendor.category === 'food' ? 'menu' : 'shelf'}.
            </p>
          </div>
        )}

        {vendor.isOpen && onToday && (
          <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-orange-100 bg-orange-50 px-4 py-3">
            <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-orange-500" />
            <p className="text-body-sm text-ink">
              It is {marketDay} day — {vendor.marketName} is on, so the stall is at its busiest.
            </p>
          </div>
        )}
      </header>

      {items.length === 0 ? (
        <div className="rounded-xl2 border-ink/5 mt-8 border bg-white p-10 text-center">
          <p className="font-display text-display-md text-ink font-bold">Nothing listed yet</p>
          <p className="text-body-sm text-ink-muted mx-auto mt-1.5 max-w-xs">
            This stall has not put anything up for sale. Send a runner instead and say what you
            need.
          </p>
        </div>
      ) : (
        <>
          <div className="mt-5">
            <SectionTabs tabs={tabs} />
          </div>

          {sections.map((section) => {
            const group = items.filter((i) => i.section === section);
            return (
              <section key={section} id={sectionId(section)} className="scroll-mt-20 pt-7">
                <div className="mb-3 flex items-baseline justify-between gap-3">
                  <h2 className="font-display text-display-lg text-ink font-bold">
                    {sectionLabel(section)}
                  </h2>
                  <span className="text-caption text-ink-faint font-semibold tabular-nums">
                    {group.length}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  {group.map((i) => (
                    <ProductCard key={i.id} item={i} />
                  ))}
                </div>
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
