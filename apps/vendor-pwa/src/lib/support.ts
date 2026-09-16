/**
 * The ways to reach Errand support that a screen may offer, already turned into links.
 *
 * Client-safe. Resolved on the server from the public `support.*` settings that ops
 * edit in admin (`getSupportLinks` in `lib/settings.ts`) and handed down as a prop, so
 * a client component never fetches settings and never holds a number of its own.
 *
 * A channel ops have not set is null, and a null channel is never drawn. There is no
 * literal fallback anywhere in this app (fix-first F15): a number that no longer rings
 * is worse than no number, and a stall owner locked out of the app has nothing else.
 */
export interface SupportLinks {
  /** `https://wa.me/<digits>?text=…` with the message already typed, or null. */
  whatsapp: string | null;
  /** `tel:+234…`, or null. */
  tel: string | null;
  /** The phone line as it is read aloud, "+234 801 234 5678"; null exactly when `tel` is. */
  phoneLabel: string | null;
}

/** No channel at all — the `/kit` demo, and what a screen gets when ops cleared both keys. */
export const NO_SUPPORT_LINKS: SupportLinks = { whatsapp: null, tel: null, phoneLabel: null };

/** True when at least one channel can be drawn. */
export function hasSupportLinks(support: SupportLinks | null | undefined): support is SupportLinks {
  return Boolean(support && (support.whatsapp || support.tel));
}
