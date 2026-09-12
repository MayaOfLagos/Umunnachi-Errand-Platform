import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ChevronLeft, Info } from 'lucide-react';
import { getUser } from '@errand/api-client/server';
import { AddressManager } from '@/components/address/address-manager';
import { listAddresses, listVillages } from '@/app/(customer)/_lib/address-actions';

export const metadata: Metadata = { title: 'Saved addresses — Errand' };

export default async function AddressesPage() {
  const user = await getUser();
  if (!user) redirect('/login');

  const [addresses, villages] = await Promise.all([listAddresses(), listVillages()]);

  return (
    <div className="mx-auto max-w-3xl px-5 pb-12 pt-4 md:px-8 md:pt-8">
      <div className="mb-5 flex items-center gap-3">
        <Link
          href="/profile"
          className="grid h-10 w-10 place-items-center rounded-full bg-white text-ink shadow-soft md:hidden"
          aria-label="Back to profile"
        >
          <ChevronLeft className="h-4 w-4" />
        </Link>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Account</p>
          <h1 className="font-display text-2xl font-bold text-ink md:text-3xl">Saved addresses</h1>
        </div>
      </div>

      <p className="mb-5 flex items-start gap-2 rounded-xl bg-orange-50 p-3.5 text-xs text-orange-800">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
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
