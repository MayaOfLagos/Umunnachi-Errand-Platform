/**
 * Saved addresses — the shapes and the copy.
 *
 * Client-safe: no server imports, so a drawer can import the types and the
 * error sentences without dragging a Supabase server client into the bundle.
 */

export interface SavedAddress {
  id: string;
  label: string;
  line1: string;
  line2: string | null;
  village_id: string | null;
  village_name: string | null;
  lng: number;
  lat: number;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export interface Village {
  id: string;
  name: string;
  lng: number;
  lat: number;
}

export type AddressResult<T> = { ok: true; data: T } | { ok: false; error: string };

/**
 * Machine code → a sentence a customer can act on.
 *
 * `20260912000003` raises `P0001` with a snake_case code as the message and the
 * specific value in `details`. The rules are the runner app's: say what to do,
 * never blame the customer for something the system did, and never show an
 * identifier. `point_outside_service_area` is the one that matters — its
 * `details` already names the village and the distance, so it is worth using.
 */
export function addressError(message: string, details?: string | null): string {
  switch (message) {
    case 'forbidden':
      return 'Sign in to save an address.';
    case 'no_profile':
      return 'This account is not set up yet. Sign out and back in.';
    case 'payload_required':
      return 'Something went wrong sending that. Try again.';
    case 'label_required':
      return 'Give the address a name, like Home or Mama’s compound.';
    case 'line1_required':
      return 'Describe the place a rider will look for — "behind the primary school", not a street number.';
    case 'point_required':
      return 'Errand needs to know where this is on the map. Use your current location, or pick the village.';
    case 'invalid_point':
      return 'That location did not come through properly. Try picking it again.';
    case 'point_outside_service_area':
      return details
        ? `That is outside the area Errand covers — ${details}.`
        : 'That is outside the area Errand covers.';
    case 'too_many_addresses':
      return 'You have 20 saved addresses already. Delete one to add another.';
    case 'address_not_found':
      return 'That address is not there any more.';
    case 'nothing_to_update':
      return 'Nothing was changed.';
    default:
      return 'That did not save. Try again in a moment.';
  }
}

/** "Behind the school · Umueze" — the one line a rider actually reads. */
export function addressSubtitle(address: SavedAddress): string {
  return [address.line2, address.village_name].filter(Boolean).join(' · ');
}

/**
 * Metres between two points, good enough to tell a customer how far their pin
 * sits from the village they picked. Haversine, matching the seed script's own
 * `distanceM` — the authoritative number is PostGIS's, measured server-side.
 */
export function metresBetween(
  a: { lng: number; lat: number },
  b: { lng: number; lat: number },
): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}
