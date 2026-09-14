import { ChevronDown } from 'lucide-react';
import type { CatalogueVendor } from '@/lib/catalogue/types';
import { VendorCard } from '@/components/vendor-card';

/**
 * The stalls that are not trading, folded away under one line.
 *
 * They used to be left out of "Open near you" entirely and then shown again in
 * a second full list. One honest line — "3 stalls closed today" — that opens in
 * place is shorter than either. A native `<details>` so it needs no JavaScript
 * and the keyboard gets it for free.
 */
export function ClosedStalls({
  vendors,
  marketDay,
}: {
  vendors: CatalogueVendor[];
  marketDay: string | null;
}) {
  if (vendors.length === 0) return null;
  return (
    <details className="group mt-3">
      {/* `min-h-11`: the row was 34px tall, and it is a control a thumb has to
          find between a grid of 226px cards and the diaspora row. */}
      <summary className="text-body-sm text-ink-muted flex min-h-11 cursor-pointer list-none items-center gap-1.5 py-2 font-medium [&::-webkit-details-marker]:hidden">
        {vendors.length} {vendors.length === 1 ? 'stall' : 'stalls'} closed today
        <ChevronDown className="h-4 w-4 transition group-open:rotate-180" strokeWidth={2.5} />
      </summary>
      <div className="mt-1 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {vendors.map((v) => (
          <VendorCard key={v.id} vendor={v} marketDay={marketDay} />
        ))}
      </div>
    </details>
  );
}
