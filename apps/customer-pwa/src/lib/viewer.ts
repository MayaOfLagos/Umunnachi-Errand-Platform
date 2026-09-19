/**
 * The signed-in customer, resolved once per request.
 *
 * The shop measures distance from where the customer actually lives — the
 * village on their profile — so the greeting and the "delivery to" label have
 * to come from the same row, or the header says Ozzuh while the cards are
 * measured from Umueze. `src/data/user.ts` said Ozzuh for everybody.
 *
 * Server only. `cache()` collapses the layout's call and the home page's call
 * into one query per request, matching `getUser` in `@errand/api-client/server`.
 */
import { cache } from 'react';
import { businessTimeZone } from '@/lib/time-zone';
import { createServerClient, getUser } from '@errand/api-client/server';

export interface Viewer {
  id: string;
  name: string;
  firstName: string;
  phone: string | null;
  villageId: string | null;
  /** Where deliveries go by default until Nneka's saved addresses land. */
  villageName: string | null;
  /** When the profile was created, ISO. The profile page's "member since". */
  createdAt: string | null;
}

export const getViewer = cache(async function getViewer(): Promise<Viewer | null> {
  const user = await getUser();
  if (!user) return null;

  const sb = await createServerClient();
  const { data } = await sb
    .from('profiles')
    .select('id, display_name, phone, village_id, created_at, villages(name)')
    .eq('id', user.id)
    .maybeSingle();

  const name = data?.display_name?.trim() || 'there';
  const village = data?.villages as { name: string | null } | null | undefined;

  return {
    id: user.id,
    name,
    firstName: name.split(' ')[0] ?? name,
    phone: data?.phone ?? null,
    villageId: data?.village_id ?? null,
    villageName: village?.name ?? null,
    createdAt: data?.created_at ?? null,
  };
});

export function greetingFor(date: Date = new Date()): string {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      hour: 'numeric',
      hour12: false,
      timeZone: businessTimeZone(),
    }).format(date),
  );
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}
