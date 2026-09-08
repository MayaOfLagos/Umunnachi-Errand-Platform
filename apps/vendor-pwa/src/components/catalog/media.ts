/**
 * `vendor-media` is a public bucket (Obi, 08-FINDINGS §Uploads): the object URL is a pure
 * function of the stored path, so no client/auth round-trip is needed to render one.
 * Client-safe.
 */
export const MEDIA_BUCKET = 'vendor-media';
export const MEDIA_MAX_BYTES = 5 * 1024 * 1024;
export const MEDIA_ACCEPT = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml'];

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
