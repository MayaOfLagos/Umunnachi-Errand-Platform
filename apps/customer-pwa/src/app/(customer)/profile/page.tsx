import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { Bell, ChevronRight, Globe, LifeBuoy, LogOut, MapPin, type LucideIcon } from 'lucide-react';
import { requireUser } from '@errand/api-client/server';
import { Avatar } from '@/components/ui/avatar';
import { IconTile } from '@/components/ui/icon-tile';
import { getViewer } from '@/lib/viewer';
import { getOrders } from '@/lib/orders';
import { getInvitedBy, getReferral, getReferralTerms } from '@/lib/referral';
import { featureOn, getPublicSettings } from '@/lib/catalogue/queries';
import { formatDate } from '@/lib/format';
import { ReferralCard } from './_components/referral-card';
import { ReferralEntry } from './_components/referral-entry';
import { InvitedBy } from './_components/invited-by';

export const metadata: Metadata = { title: 'Profile · Errand' };

/**
 * The customer's own profile.
 *
 * Every number on this page used to come from `src/data/user.ts`: every
 * customer was "Nzube Okeke", rated 4.9, with 24 errands, a referral code
 * NZUBE2027 and ₦1,500 earned from three friends. Now it is the viewer's own
 * profile row, their own orders, and their own referral code if they hold one.
 *
 * Rows that led nowhere ("Personal info", "Verification", "Help center",
 * "Privacy") are gone rather than restyled — a row with a chevron that does
 * nothing on tap is a promise the app breaks. The name, phone and village are
 * the header; the rest are real links.
 */
export default async function ProfilePage() {
  await requireUser('/login');
  const [viewer, orders, referral, invited, terms, settings] = await Promise.all([
    getViewer(),
    getOrders().catch(() => []),
    getReferral().catch(() => null),
    getInvitedBy().catch(() => null),
    getReferralTerms().catch(() => null),
    getPublicSettings().catch(() => ({}) as Record<string, unknown>),
  ]);

  // `referral.enabled` off means Errand is not running the offer: the share
  // card and the code entry go, because `customer_apply_referral_code` refuses
  // `programme_off` before it looks at anything else. The invitation somebody
  // already holds stays on the page either way — a referral applied while the
  // programme was on is still paid (K2), and a promise the app stops mentioning
  // is a promise a customer stops believing.
  const programmeOn = terms?.enabled === true;
  // `features.diaspora_mode` was read by no app while four surfaces sold
  // diaspora mode (defect 5). Switched off, the row goes rather than leading to
  // an errand form that prices in Naira like any other.
  const diasporaOn = featureOn(settings, 'features.diaspora_mode');

  const completed = orders.filter((o) => o.stage === 'delivered').length;
  const since = viewer?.createdAt ? formatDate(viewer.createdAt) : null;

  return (
    <div className="mx-auto max-w-3xl px-5 pt-4 md:px-8 md:pt-8">
      <div className="mb-6 hidden md:block">
        <h1 className="font-display text-display-xl-lg text-ink font-bold">Profile</h1>
      </div>

      <div className="rounded-xl2 border-ink/5 flex items-center gap-4 border bg-white p-5">
        <Avatar name={viewer?.name ?? 'You'} size="xl" />
        <div className="min-w-0 flex-1">
          {/* Two lines, never an ellipsis: the name is the identity, and at
              360px next to an 80px avatar most Igbo names do not fit one. */}
          <p className="font-display text-display-lg text-ink line-clamp-2 font-bold">
            {viewer?.name ?? 'Your account'}
          </p>
          <p className="text-body-sm text-ink-muted mt-0.5 tabular-nums">
            {viewer?.phone ?? 'No phone on file'}
          </p>
          {viewer?.villageName && (
            <p className="text-body-sm text-ink-soft mt-1 inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5 text-orange-500" strokeWidth={2.5} />
              {viewer.villageName}
            </p>
          )}
        </div>
      </div>

      <div className="divide-ink/5 border-ink/5 mt-3 grid grid-cols-2 divide-x rounded-2xl border bg-white">
        <Stat label="Errands completed" value={String(completed)} />
        <Stat label="Member since" value={since ?? '—'} />
      </div>

      {programmeOn && referral && <ReferralCard referral={referral} />}

      {/* The other side of the code: one row while it can still be used, one
          quiet line once it has been. `customer_apply_referral_code` refuses
          after the first order, so the row goes when the first order does — and
          refuses `programme_off` when the admin has switched the offer off, so
          the row goes then too. */}
      {invited ? (
        <InvitedBy invited={invited} />
      ) : (
        programmeOn && orders.length === 0 && terms && <ReferralEntry terms={terms} />
      )}

      <Group title="Account">
        <Row
          icon={MapPin}
          label="Saved addresses"
          hint="Where your errands are delivered"
          href={'/profile/addresses' as Route}
        />
        <Row
          icon={Bell}
          label="Notifications"
          hint="Riders on the way, order updates, wallet"
          href={'/notifications' as Route}
        />
      </Group>

      {diasporaOn && (
        <Group title="Errands">
          <Row
            icon={Globe}
            label="Send an errand home"
            hint="Diaspora mode · pay in GBP, USD or EUR"
            href={'/errand/new?mode=diaspora' as Route}
          />
        </Group>
      )}

      {/* Until now the only link to /support in the whole app was a card on the
          desktop home rail, which a customer on a phone never sees. Support is
          the row somebody looks for on this screen. */}
      <Group title="Help">
        <Row
          icon={LifeBuoy}
          label="Support"
          hint="Message or call us about an order"
          href={'/support' as Route}
        />
      </Group>

      <form action="/logout" method="POST" className="mt-6">
        <button
          type="submit"
          className="border-ink/5 text-body flex h-[52px] w-full items-center justify-center gap-2 rounded-2xl border bg-white font-semibold text-red-600 transition active:scale-[0.99]"
        >
          <LogOut className="h-4 w-4" strokeWidth={2.25} /> Sign out
        </button>
      </form>

      <p className="text-caption text-ink-faint pb-2 pt-5 text-center">Errand · Umunnachi</p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-3 py-3 text-center">
      <p className="eyebrow text-ink-muted">{label}</p>
      <p className="font-display text-display-md text-ink mt-1 font-bold tabular-nums">{value}</p>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="eyebrow text-ink-muted mb-2 px-1">{title}</h2>
      <div className="divide-ink/5 border-ink/5 divide-y overflow-hidden rounded-2xl border bg-white">
        {children}
      </div>
    </section>
  );
}

function Row({
  icon,
  label,
  hint,
  href,
}: {
  icon: LucideIcon;
  label: string;
  hint?: string;
  href: Route;
}) {
  return (
    <Link
      href={href}
      className="active:bg-cream-100 flex w-full items-center gap-3 px-4 py-3 text-left transition"
    >
      <IconTile icon={icon} size="sm" tint="bg-cream-100" iconClass="text-ink-soft" />
      <span className="min-w-0 flex-1">
        <span className="text-body text-ink block font-semibold">{label}</span>
        {hint && <span className="text-caption text-ink-muted block truncate">{hint}</span>}
      </span>
      <ChevronRight className="text-ink-faint h-4 w-4 shrink-0" />
    </Link>
  );
}
