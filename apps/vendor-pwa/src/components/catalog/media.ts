/**
 * `vendor-media` is a public bucket (Obi, 08-FINDINGS §Uploads): the object URL is a pure
 * function of the stored path, so no client/auth round-trip is needed to render one.
 * Client-safe.
 */
export const MEDIA_BUCKET = 'vendor-media';
export const MEDIA_MAX_BYTES = 5 * 1024 * 1024;
/**
 * Exactly what the bucket allows (F12, 20260915000014). `vendor-media` is public
 * and any vendor can write to their own folder, so it no longer accepts SVG (a
 * document that runs script, served from our storage origin) or GIF. Keep this
 * list and the bucket's `allowed_mime_types` equal: a wider list here turns the
 * refusal into a silent failure at the end of a 3G upload.
 */
export const MEDIA_ACCEPT = ['image/jpeg', 'image/png', 'image/webp'];

/** `image_path` (storage object path) wins over a legacy `image_url`. */
export function mediaUrl(path: string | null | undefined, url?: string | null): string | null {
  if (path) {
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, '') ?? '';
    return `${base}/storage/v1/object/public/${MEDIA_BUCKET}/${path}`;
  }
  return url ?? null;
}

export function isImageFile(file: File): boolean {
  return MEDIA_ACCEPT.includes(file.type);
}
