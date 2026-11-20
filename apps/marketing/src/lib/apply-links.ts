/**
 * WhatsApp + tel links for the public site. The numbers belong to ops
 * (`support.phone`, `support.whatsapp`) and are still the `+2348012345678`
 * placeholders until the owner gets the real SIMs (F28) — so a missing or
 * too-short number draws *nothing*, never a dead `tel:` or `wa.me` link.
 * Same rule as the support pages in the three PWAs.
 */

function digits(raw: string | null): string | null {
  if (!raw) return null;
  let d = raw.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0') && d.length === 11) d = `234${d.slice(1)}`;
  if (d.length < 7) return null;
  return d;
}

export function telHref(raw: string | null): string | null {
  const d = digits(raw);
  return d ? `tel:+${d}` : null;
}

export function whatsappHref(raw: string | null, message: string): string | null {
  const d = digits(raw);
  return d ? `https://wa.me/${d}?text=${encodeURIComponent(message)}` : null;
}

export function formatPhone(raw: string | null): string | null {
  const d = digits(raw);
  return d ? `+${d}` : null;
}

export const VENDOR_APPLY_MESSAGE = 'Hello Errand, I would like to register my stall on Errand.';
export const RUNNER_APPLY_MESSAGE = 'Hello Errand, I would like to ride for Errand.';
