import type { Metadata } from 'next';
import Link from 'next/link';
import type { Route } from 'next';
import { redirect } from 'next/navigation';
import { ChevronLeft, Info } from 'lucide-react';
import { getUser } from '@errand/api-client/server';
import { AddressManager } from '@/components/address/address-manager';
import { listAddresses, listVillages } from '@/app/(customer)/_lib/address-actions';

export const metadata: Metadata = { title: 'Saved addresses · Errand' };

export default async function AddressesPage() {
  const user = await getUser();
  if (!user) redirect('/login');

  const [addresses, villages] = await Promise.all([listAddresses(), listVillages()]);

  return (
    <div className="mx-auto max-w-3xl px-5 pb-12 pt-4 md:px-8 md:pt-8">
      <div className="mb-5 flex items-center gap-3">
        <Link
          href={'/profile' as Route}
          aria-label="Back to profile"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-ink/5 bg-white text-ink transition active:scale-95 md:hidden"
        >
          <ChevronLeft className="h-4 w-4" strokeWidth={2.5} />
        </Link>
        <div className="min-w-0">
          <p className="eyebrow text-ink-muted">Account</p>
          <h1 className="font-display text-display-xl font-bold text-ink md:text-display-xl-lg">
            Saved addresses
          </h1>
        </div>
      </div>

      <p className="mb-5 flex items-start gap-2.5 rounded-2xl bg-cream-100 p-3.5 text-body-sm text-ink-soft">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" />
        <span>
          Umunnachi has landmarks, not street numbers. Each address holds the landmark a rider
          reads and a point on the map — the point is what sets your delivery fee, so it is worth
          getting close.
        </span>
      </p>

      <AddressManager addresses={addresses} villages={villages} />
    </div>
  );
}
