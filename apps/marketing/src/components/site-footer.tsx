import { formatPhone, telHref, whatsappHref } from '@/lib/apply-links';

/**
 * The public site's footer. Support hours, call + WhatsApp, support email —
 * each drawn only when its setting exists. A missing number draws no link,
 * never a dead `tel:` on nothing (same rule as the PWA support pages).
 */
export function SiteFooter({
  phone,
  whatsapp,
  hours,
  email,
}: {
  phone: string | null;
  whatsapp: string | null;
  hours: string | null;
  email: string | null;
}) {
  const tel = telHref(phone);
  const wa = whatsappHref(whatsapp ?? '', 'Hello Errand, I need some help.');
  return (
    <footer className="border-ink/5 border-t bg-white py-10 text-sm text-ink-muted">
      <div className="mx-auto flex max-w-5xl flex-col items-start justify-between gap-4 px-5 sm:flex-row sm:items-center md:px-8">
        <div>
          <p className="font-display font-bold text-ink">Errand · Umunnachi</p>
          {hours && <p className="mt-0.5 text-xs text-ink-faint">Support hours: {hours}</p>}
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {tel && (
            <a href={tel} className="hover:underline">
              Call {formatPhone(phone)}
            </a>
          )}
          {wa && (
            <a href={wa} target="_blank" rel="noreferrer" className="hover:underline">
              WhatsApp
            </a>
          )}
          {email && (
            <a href={`mailto:${email}`} className="hover:underline">
              {email}
            </a>
          )}
        </div>
      </div>
    </footer>
  );
}
