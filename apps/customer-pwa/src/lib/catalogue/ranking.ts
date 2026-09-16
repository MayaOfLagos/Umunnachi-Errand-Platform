/**
 * The order stalls are listed in, where "featured" is allowed to count.
 *
 * ADR-004 (docs/money-build/01-DESIGN.md): money buys rate and speed,
 * performance buys reach, and nothing crosses a distance band. A paid
 * "featured listing" used to lift a stall above every nearer one on home, so a
 * featured kitchen 2.2 km away sat above a pharmacy 84 m from the customer's
 * village. Now distance decides the band and `is_featured` only breaks a tie
 * inside it (fix-second build A6).
 *
 * THE BAND is the one dispatch already uses for riders, so "nearer" means the
 * same thing on both sides of the platform: under 500 m, 500 m to 1.5 km, 1.5 to
 * 3 km, 3 to 5 km, 5 to 8 km, and beyond (`width_bucket(distance_meters,
 * array[500,1500,3000,5000,8000])` in `find_dispatch_candidates` and the admin
 * money views). Inside one of those a customer cannot tell two stalls apart by
 * how long the food takes: `etaRange` rides at 20 km/h with a three-minute
 * floor, so the ride differs by nothing under 500 m, by at most two minutes from
 * 500 m to 1.5 km and by at most four from 1.5 to 3 km, against a preparation
 * time of eight to fifteen minutes. The bands widen as they go out because the
 * ride does too.
 *
 * Distance is measured from the customer's village centre and is null when we
 * do not know where they live. Then every stall is in the same unknown band, no
 * stall is known to be nearer than another, and featured still goes first.
 */

/** Band edges in metres, lowest first. Matches dispatch (ADR-004 layer 1). */
export const DISTANCE_BAND_EDGES_M = [500, 1500, 3000, 5000, 8000] as const;

/** 0 under 500 m, 1 under 1.5 km … 5 beyond 8 km, 6 when the distance is unknown. */
export function distanceBand(meters: number | null | undefined): number {
  if (meters == null || !Number.isFinite(meters)) return DISTANCE_BAND_EDGES_M.length + 1;
  let band = 0;
  for (const edge of DISTANCE_BAND_EDGES_M) {
    if (meters < edge) break;
    band += 1;
  }
  return band;
}

/**
 * Nearer band first; inside a band, featured first; otherwise the order the
 * stalls came in (the query's nearest-first, best-rated). `Array.prototype.sort`
 * is stable, which is what keeps that last clause true.
 */
export function rankStalls<T extends { distanceMeters: number | null; isFeatured: boolean }>(
  stalls: readonly T[],
): T[] {
  return [...stalls].sort(
    (a, b) =>
      distanceBand(a.distanceMeters) - distanceBand(b.distanceMeters) ||
      Number(b.isFeatured) - Number(a.isFeatured),
  );
}
