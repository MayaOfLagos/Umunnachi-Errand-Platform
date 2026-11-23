import Link from 'next/link';
import { ArrowUpRight, Clock, MapPin } from 'lucide-react';
import { formatPhone, telHref, whatsappHref } from '@/lib/apply-links';

/**
 * The public site's footer. Dark ink with a hairline top glow: brand +
 * coverage, company links, audience links, contact (call + WhatsApp +
 * email + hours, each drawn only when its setting exists). A missing number
 * draws no link, never a dead `tel:` on nothing. Bottom bar: platform-hours
 * line when set, copyright.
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
    <footer className="bg-ink relative overflow-hidden text-white">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-orange-500/60 to-transparent"
      />
      <div className="mx-auto grid max-w-6xl gap-10 px-5 pb-10 pt-14 md:grid-cols-[1.4fr_1fr_1fr_1.3fr] md:px-8 md:pt-16">
        <div>
          <p className="flex items-center gap-2.5">
            <span className="font-display text-ink relative grid size-9 place-items-center rounded-xl bg-white text-[17px] font-bold">
              E
              <span
                aria-hidden
                className="border-ink absolute -right-1 -top-1 size-3 rounded-full border-2 bg-orange-500"
              />
            </span>
            <span className="leading-none">
              <span className="font-display text-display-md block font-bold tracking-tight">
                Errand
              </span>
              <span className="mt-1 block text-[10.5px] font-bold uppercase tracking-[0.1em] text-white/50">
                Umunnachi
              </span>
            </span>
          </p>
          <p className="text-body-sm mt-4 max-w-xs leading-relaxed text-white/60">
            Food, groceries and packages delivered around Umunnachi. Send home from anywhere in the
            world.
          </p>
          <p className="text-body-sm mt-4 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3.5 py-2 text-white/70">
            <MapPin className="size-4 shrink-0 text-orange-400" aria-hidden />
            Umunnachi, Dunukofia · Anambra
          </p>
          {hours && (
            <p className="text-body-sm mt-3 inline-flex items-center gap-1.5 text-white/50">
              <Clock className="size-4 shrink-0" aria-hidden />
              Open {hours}
            </p>
          )}
        </div>
        <nav aria-label="Company">
          <p className="eyebrow text-white/40">Company</p>
          <ul className="text-body-sm mt-4 space-y-1 font-medium">
            {[
              { href: '/#how-it-works', label: 'How it works' },
              { href: '/#coverage', label: 'Where we run' },
              { href: '/#faq', label: 'FAQs' },
              { href: '/referrals', label: 'Referrals' },
            ].map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="group inline-flex min-h-[40px] items-center gap-1 text-white/75 transition hover:text-white"
                >
                  {link.label}
                  <ArrowUpRight className="size-3.5 opacity-0 transition group-hover:opacity-100" />
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label="Audiences">
          <p className="eyebrow text-white/40">Join us</p>
          <ul className="text-body-sm mt-4 space-y-1 font-medium">
            {[
              { href: '/stalls', label: 'Sell on Errand' },
              { href: '/riders', label: 'Ride and earn' },
              { href: '/diaspora', label: 'Diaspora mode' },
            ].map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="group inline-flex min-h-[40px] items-center gap-1 text-white/75 transition hover:text-white"
                >
                  {link.label}
                  <ArrowUpRight className="size-3.5 opacity-0 transition group-hover:opacity-100" />
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div>
          <p className="eyebrow text-white/40">Talk to us</p>
          <ul className="text-body-sm mt-4 space-y-2 font-medium">
            {tel && (
              <li>
                <a
                  href={tel}
                  className="inline-flex min-h-[44px] items-center rounded-xl border border-white/10 bg-white/5 px-4 text-white/85 transition hover:border-white/25 hover:text-white"
                >
                  Call {formatPhone(phone)}
                </a>
              </li>
            )}
            {wa && (
              <li>
                <a
                  href={wa}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[44px] items-center rounded-xl border border-white/10 bg-white/5 px-4 text-white/85 transition hover:border-white/25 hover:text-white"
                >
                  WhatsApp us
                </a>
              </li>
            )}
            {email && (
              <li>
                <a
                  href={`mailto:${email}`}
                  className="inline-flex min-h-[44px] max-w-full items-center break-all rounded-xl border border-white/10 bg-white/5 px-4 text-white/85 transition hover:border-white/25 hover:text-white"
                >
                  {email}
                </a>
              </li>
            )}
          </ul>
          {hours && <p className="text-body-sm mt-3 text-white/50">Support hours: {hours}</p>}
        </div>
      </div>
      <div aria-hidden className="pointer-events-none select-none overflow-hidden px-5">
        <p className="font-display mx-auto max-w-6xl whitespace-nowrap text-[18vw] font-bold leading-[0.8] tracking-tight text-white/[0.04] md:text-[150px]">
          Errand
        </p>
      </div>
      <div className="border-t border-white/10">
        <div className="text-caption mx-auto flex max-w-6xl flex-col gap-1 px-5 py-5 text-white/40 sm:flex-row sm:items-center sm:justify-between md:px-8">
          <p>© {new Date().getFullYear()} Errand · Umunnachi</p>
          {hours && <p>Open {hours}</p>}
        </div>
      </div>
    </footer>
  );
}
