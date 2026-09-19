import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  AwardIcon,
  BikeIcon,
  HandCoinsIcon,
  LifeBuoyIcon,
  LockIcon,
  PercentIcon,
  RouteIcon,
  ShieldCheckIcon,
  SlidersHorizontalIcon,
  StarIcon,
  UserIcon,
} from 'lucide-react';
import { createServerClient } from '@errand/api-client/server';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/oso/page-header';
import { Card, CardHeader, CardMeta, CardTitle } from '@/components/oso/surface';
import { StatCard, StatGrid } from '@/components/oso/stat-card';
import { statusLabel, StatusPill } from '@/components/oso/status-pill';
import { formatNaira, formatNumber, formatPercent, formatPhone, formatRating } from '@/lib/format';
import { n, pick, s as str } from '@/lib/money';
import { getRunnerContext } from '@/lib/runner';
import { getPlatformSettings, getSupportLinks } from '@/lib/settings';
import { hasSupportLinks } from '@/lib/support';
import { SupportChannels } from '@/components/oso/support-channels';
import { NavRow } from '@/app/(runner)/account/_components/nav-row';

export const metadata: Metadata = { title: 'Account' };

const VEHICLE_LABEL: Record<string, string> = {
  motorcycle: 'Motorcycle',
  bicycle: 'Bicycle',
  car: 'Car',
  foot: 'On foot',
};

/** Two letters from a name, for the avatar circle — "Chidinma Okafor" → "CO". */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

export default async function AccountPage() {
  const ctx = await getRunnerContext();
  if (!ctx?.runner) redirect('/unauthorized');
  const { runner, user } = ctx;

  const sb = await createServerClient();
  const [{ data: profile }, { data: kyc }, { data: planJson }, { data: debt }, platform] =
    await Promise.all([
      sb.from('profiles').select('display_name').eq('id', user.id).maybeSingle(),
      sb
        .from('runner_kyc')
        .select('status, review_note, submitted_at')
        .eq('runner_id', runner.id)
        .maybeSingle(),
      sb.rpc('runner_plan_state'),
      // The debt row decides whether that entry exists at all. At zero there is
      // no row in this menu, because most riders will never take a cash order and
      // a permanent reminder of a ledger they have never used is a warning about
      // something that has not happened.
      sb.from('runner_debt_summary').select('debt_kobo').eq('runner_id', runner.id).maybeSingle(),
      // `kyc.review_turnaround_text` — the promise this screen repeats (W6).
      getPlatformSettings(),
    ]);

  const planName = str(pick(planJson, 'plan', 'name'));
  const ratePct = n(pick(planJson, 'fee_pct'));
  const owed = debt?.debt_kobo ?? 0;
  const planMeta =
    ratePct != null && ratePct > 0
      ? `${planName ?? 'Standard rate'} · Errand takes ${formatPercent(ratePct)}`
      : (planName ?? 'You keep the whole fee');

  const name = profile?.display_name?.trim() || 'Rider';
  // Only a suspended rider is offered support's channels here; the settings read is
  // `cache()`d, and the WhatsApp message arrives already saying who is asking and why.
  const support = runner.isSuspended
    ? await getSupportLinks(
        name === 'Rider'
          ? 'Hello Errand, I am a rider and my account is on hold. '
          : `Hello Errand, this is ${name}, a rider. My account is on hold. `,
      )
    : null;
  const vehicleLabel = VEHICLE_LABEL[runner.vehicleType ?? ''] ?? 'Vehicle not set';
  const kycStatus = kyc?.status ?? 'not_started';
  const kycMeta = statusLabel('kyc', kycStatus);
  const kycNeedsAttention = kycStatus === 'changes_requested';

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Account"
        description="Your profile, vehicle, documents and app settings."
      />

      <Card className="flex items-center gap-4">
        <span className="bg-panel-2 text-ink grid size-14 shrink-0 place-items-center rounded-full text-[18px] font-bold">
          {initials(name)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-ink truncate text-[17px] font-semibold">{name}</p>
          <p className="text-ink-2 truncate text-[14px] tabular-nums">{formatPhone(user.phone)}</p>
          <p className="text-ink-2 truncate text-[13px]">
            {vehicleLabel}
            {runner.plateNumber ? ` · ${runner.plateNumber}` : ''}
          </p>
        </div>
      </Card>

      <StatGrid>
        <StatCard
          title="Rating"
          value={formatRating(runner.ratingAvg)}
          hint={`${formatNumber(runner.ratingsCount)} rating${runner.ratingsCount === 1 ? '' : 's'}`}
          icon={StarIcon}
        />
        <StatCard
          title="Trips completed"
          value={formatNumber(runner.tripsCount)}
          icon={RouteIcon}
        />
      </StatGrid>

      <Card className="flex flex-col gap-3.5">
        <CardHeader>
          <div>
            <CardTitle>Verification</CardTitle>
            <CardMeta>
              {runner.isVerified
                ? 'You can go online and take jobs'
                : 'Required before you can go online'}
            </CardMeta>
          </div>
          <StatusPill kind="kyc" value={kycStatus} />
        </CardHeader>

        {runner.isSuspended && (
          <div className="bg-stop-wash text-stop-ink rounded-control p-3.5 text-[14px] leading-snug">
            <p className="font-semibold">Your account is on hold</p>
            <p className="mt-0.5 opacity-90">
              {runner.suspendedReason
                ? `${runner.suspendedReason}.`
                : 'Errand support has paused your account.'}
              {hasSupportLinks(support) && ' Talk to support if you think this is a mistake.'}
            </p>
            {/* The channels ops set in admin (`support.*`), never a number of our
                own. With neither set there is nothing to offer, so nothing is
                drawn — a "call support" with no number is the dead end this
                replaced (fix-second build P5). */}
            {hasSupportLinks(support) && (
              <p className="mt-1.5 text-[14px]">
                <SupportChannels support={support} linkClassName="font-semibold underline" />
              </p>
            )}
          </div>
        )}

        {kycNeedsAttention && kyc?.review_note && (
          <div className="bg-stop-wash text-stop-ink rounded-control p-3.5 text-[14px] leading-snug">
            <p className="font-semibold">Errand asked for a few changes</p>
            <p className="mt-0.5 opacity-90">{kyc.review_note}</p>
          </div>
        )}

        {!runner.isVerified && !kycNeedsAttention && !runner.isSuspended && (
          <p className="text-ink-2 text-[15px] leading-relaxed">
            {kycStatus === 'submitted'
              ? // `kyc.review_turnaround_text` (W6); cleared, the sentence stops at
                // "we're checking" rather than promising a day nobody set.
                `We're checking your documents${
                  platform.kycTurnaround ? ` — this usually takes ${platform.kycTurnaround}` : ''
                }.`
              : 'Finish Know Your Rider so Errand can start sending you jobs.'}
          </p>
        )}

        <Button asChild variant="outline" size="lg" block>
          <Link href="/onboarding">
            {kycStatus === 'approved' ? 'View your documents' : 'Continue Know Your Rider'}
          </Link>
        </Button>
      </Card>

      <Card padded={false} className="divide-edge divide-y overflow-hidden">
        <NavRow href="/plan" icon={PercentIcon} label="Plan and rate" meta={planMeta} />
        <NavRow
          href="/score"
          icon={AwardIcon}
          label="Your score"
          meta="What decides how early jobs reach you"
        />
        {owed > 0 && (
          <NavRow
            href="/debt"
            icon={HandCoinsIcon}
            label="What you owe"
            meta={`${formatNaira(owed)} of Errand's cash`}
          />
        )}
        <NavRow
          href="/onboarding"
          icon={ShieldCheckIcon}
          label="Know Your Rider"
          meta={kycMeta}
          tone={kycNeedsAttention ? 'stop' : 'quiet'}
        />
        <NavRow
          href="/profile"
          icon={UserIcon}
          label="Profile"
          meta="Name, vehicle, plate number"
        />
        <NavRow href="/security" icon={LockIcon} label="Security" meta="Sign-in and activity" />
        <NavRow
          href="/preferences"
          icon={SlidersHorizontalIcon}
          label="Preferences"
          meta="Light, dark or system"
        />
        {/* The footer nav has four tabs and no more (§7), so the way to a fifth
            screen is from here — which is also where a rider already comes
            looking when something has gone wrong. */}
        <NavRow
          href="/support"
          icon={LifeBuoyIcon}
          label="Support"
          meta="Talk to Errand, or find the answer"
        />
      </Card>

      <p className="text-ink-3 flex items-center justify-center gap-1.5 pt-1 text-[13px]">
        <BikeIcon className="size-3.5" strokeWidth={2} aria-hidden /> Ọsọ · Errand for riders
      </p>
    </div>
  );
}
