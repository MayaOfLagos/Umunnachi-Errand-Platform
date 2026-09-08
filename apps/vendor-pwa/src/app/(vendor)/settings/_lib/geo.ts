/**
 * PostgREST returns PostGIS `geography`/`geometry` columns as raw hex EWKB, not
 * GeoJSON (confirmed against `markets.location` on the hosted project — there is no
 * `markets` view with plain `lat`/`lng` columns the way `vendor_store` has). Decoding
 * a 2D point ourselves avoids asking Obi for a new view just for "use market
 * location": every market row's `location` is `ST_MakePoint(lng, lat)`, so this only
 * needs to handle the little-endian Point-with-SRID case Postgres actually emits.
 */
export interface LatLng {
  lat: number;
  lng: number;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.substr(i * 2, 2), 16);
  return out;
}

/** Little-endian EWKB Point (with or without an SRID flag) → `{ lat, lng }`, else `null`. */
export function decodeEwkbPoint(hex: string | null | undefined): LatLng | null {
  if (!hex || hex.length < 18) return null;
  try {
    const bytes = hexToBytes(hex);
    const view = new DataView(bytes.buffer);
    const littleEndian = view.getUint8(0) === 1;
    const typeCode = view.getUint32(1, littleEndian);
    const hasSrid = (typeCode & 0x20000000) !== 0;
    const geomType = typeCode & 0xff;
    if (geomType !== 1) return null; // not a Point
    const xOffset = hasSrid ? 9 : 5;
    const lng = view.getFloat64(xOffset, littleEndian);
    const lat = view.getFloat64(xOffset + 8, littleEndian);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return { lat, lng };
  } catch {
    return null;
  }
}
