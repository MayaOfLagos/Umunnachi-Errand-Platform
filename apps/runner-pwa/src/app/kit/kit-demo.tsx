'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useTheme } from 'next-themes';
import {
  BanknoteIcon,
  BikeIcon,
  CircleUserIcon,
  MoonIcon,
  PackageIcon,
  RouteIcon,
  StarIcon,
  SunIcon,
  TrashIcon,
  WalletIcon,
  ZapIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldHint, Input, Label, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ConfirmDrawer } from '@/components/oso/confirm-drawer';
import { FooterNav } from '@/components/oso/footer-nav';
import { Figure, Money, PhoneLink, RelativeTime } from '@/components/oso/display';
import { InfoHint } from '@/components/oso/info-hint';
import { PageHeader } from '@/components/oso/page-header';
import { PrimaryAction } from '@/components/oso/primary-action';
import { StatCard, StatGrid } from '@/components/oso/stat-card';
import { StatusPill } from '@/components/oso/status-pill';
import {
  Card,
  CardActions,
  CardFooter,
  CardHeader,
  CardMeta,
  CardTitle,
  Row,
  Rows,
  SectionLabel,
  Well,
} from '@/components/oso/surface';
import {
  CardSkeleton,
  EmptyState,
  ErrorState,
  HeroSkeleton,
  ListSkeleton,
  PageHeaderSkeleton,
  StatCardSkeleton,
} from '@/components/oso/states';
import { toast } from '@/components/oso/toast';
import { formatDistance, formatRating } from '@/lib/format';

const HOUR = 3_600_000;

/** Fixed instants, so the page looks the same on every reload and in a screenshot. */
const NOW = Date.now();

export function KitDemo() {
  return (
    <div className="oso-column pb-nav space-y-8 py-6">
      <header>
        <p className="text-label">Design system</p>
        <h1 className="text-status text-ink mt-1">Rider kit</h1>
        <p className="text-ink-2 mt-2 text-[15px] leading-relaxed">
          Every export in <code className="text-ink font-semibold">03-CONTRACT.md §6</code>, with
          real props. Development only. Check it at 360, 390 and 1440, in both themes.
        </p>
        <ThemeSwitch />
      </header>

      <Section title="Tokens" note="The only place these values are written is globals.css.">
        <Swatches />
      </Section>

      <Section title="Type" note="Nothing below 13px. Inputs at 16px or iOS zooms on focus.">
        <Card className="space-y-3">
          <p className="text-status text-ink">You are online</p>
          <p className="text-figure text-ink">₦18,450</p>
          <p className="text-value text-ink">4.8</p>
          <p className="text-label">Section label</p>
          <p className="text-body text-ink">
            Body copy at 15px, which is what a rider reads a stall address in.
          </p>
          <p className="text-meta">Meta and timestamps, 13px — the floor.</p>
          <p className="text-button text-ink">Button label, 17px</p>
        </Card>
      </Section>

      <Section
        title="PageHeader"
        note="Short description; the long explanation goes behind the icon."
      >
        <Card>
          <PageHeader
            title="Wallet"
            description="Your balance and payouts."
            info="Money lands in your wallet the moment a delivery is confirmed. Payouts to your bank are sent once a day, on working days."
            badge={<StatusPill kind="payout" value="processing" />}
            actions={<Button>Request payout</Button>}
            className="mb-0"
          />
        </Card>
      </Section>

      <Section title="Card, Rows, Well" note="A list is one card with rows — not twelve cards.">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Order #4821</CardTitle>
              <CardMeta>Mama Nkechi&rsquo;s · Umuchu village</CardMeta>
            </div>
            <CardActions>
              <StatusPill kind="order" value="en_route" />
            </CardActions>
          </CardHeader>
          <Rows>
            <Row label="Your fee" value={<Money kobo={125000} />} />
            <Row label="Tip" value={<Money kobo={20000} tone="credit" />} />
            <Row label="Distance" value={formatDistance(2400)} />
          </Rows>
          <CardFooter>
            <div className="text-ink-2 flex items-center justify-between">
              <span>Collected</span>
              <RelativeTime value={new Date(NOW - 22 * 60_000).toISOString()} />
            </div>
          </CardFooter>
        </Card>

        <Card>
          <SectionLabel>Well</SectionLabel>
          <Well>
            <p className="text-ink text-[15px]">
              The only nested surface allowed: recessed, no shadow, inside a card.
            </p>
          </Well>
        </Card>
      </Section>

      <Section
        title="StatCard"
        note="Full width below sm, always — the guard is in the component, not the caller."
      >
        <StatGrid>
          <StatCard
            title="Earnings today"
            value={<Money kobo={1845000} size="value" />}
            hint="6 trips, 2 with tips"
            icon={BanknoteIcon}
            tone="go"
          />
          <StatCard
            title="Trips today"
            value={<Figure>6</Figure>}
            hint="2 more than yesterday"
            icon={PackageIcon}
          />
          <StatCard
            title="Rating"
            value={<Figure>{formatRating(4.8)}</Figure>}
            hint="From 214 deliveries"
            icon={StarIcon}
          />
          <StatCard
            title="Wallet"
            value={<Money kobo={4120000} size="value" />}
            hint="Tap to request a payout"
            icon={WalletIcon}
            href="/wallet"
          />
        </StatGrid>
        <p className="text-meta">
          Below is the misuse case: four cards forced into <code>grid-cols-2</code>. On a phone they
          still take one row each.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <StatCard title="Forced into" value={<Figure>2</Figure>} icon={BikeIcon} />
          <StatCard title="Columns" value={<Figure>2</Figure>} icon={RouteIcon} />
        </div>
      </Section>

      <Section title="PrimaryAction" note="64px, full width, one per screen. Never two.">
        <div className="space-y-3">
          <PrimaryAction icon={ZapIcon} sub="Waiting for a job…">
            You are online
          </PrimaryAction>
          <PrimaryAction tone="outline" sub="Go online to receive jobs.">
            You are offline
          </PrimaryAction>
          <PrimaryAction tone="danger">Yes, cancel this delivery</PrimaryAction>
          <PrimaryAction pending pendingLabel="Confirming…">
            Confirm delivery
          </PrimaryAction>
        </div>
      </Section>

      <Section title="Button" note="Every size is at least 48px tall. There is no small button.">
        <Card className="flex flex-wrap gap-2">
          <Button variant="default">Primary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="destructive">Destructive</Button>
          <Button variant="destructive-ghost">Decline</Button>
          <Button variant="outline" size="icon" aria-label="Call">
            <CircleUserIcon />
          </Button>
          <Button disabled>Disabled</Button>
        </Card>
      </Section>

      <Section title="StatusPill" note="Three tones, and none of them is amber.">
        <Card className="flex flex-wrap gap-2">
          <StatusPill kind="order" value="ready_for_pickup" />
          <StatusPill kind="order" value="en_route" />
          <StatusPill kind="order" value="delivered" />
          <StatusPill kind="order" value="cancelled_by_vendor" />
          <StatusPill kind="payout" value="processing" />
          <StatusPill kind="payout" value="paid" />
          <StatusPill kind="offer" value="expired" />
          <StatusPill kind="kyc" value="changes_requested" />
          <StatusPill kind="order" value="some_new_status" />
        </Card>
      </Section>

      <Section
        title="Money, RelativeTime, PhoneLink"
        note="Tabular, both time directions, tap to call."
      >
        <Card>
          <Rows>
            <Row label="Fee (inline)" value={<Money kobo={125000} />} />
            <Row label="Credit" value={<Money kobo={125000} tone="auto" />} />
            <Row label="Debit" value={<Money kobo={-45000} tone="auto" />} />
            <Row label="Exact" value={<Money kobo={123456} exact />} />
            <Row label="Nothing" value={<Money kobo={null} />} />
            <Row
              label="Past"
              value={<RelativeTime value={new Date(NOW - 5 * 60_000).toISOString()} />}
            />
            <Row
              label="Future"
              value={<RelativeTime value={new Date(NOW + 9 * 24 * HOUR).toISOString()} />}
            />
            <Row label="Customer" value={<PhoneLink phone="+2348012345678" />} />
          </Rows>
          <div className="mt-4">
            <Money kobo={1845000} size="figure" />
          </div>
        </Card>
      </Section>

      <Section title="InfoHint" note="Hover on a mouse, tap on a thumb, focus on a keyboard.">
        <Card>
          <div className="flex items-center gap-1.5">
            <CardTitle>Available balance</CardTitle>
            <InfoHint label="About your available balance">
              Money from a delivery is available as soon as the customer confirms it. A payout you
              have already requested is held back until it is paid or cancelled.
            </InfoHint>
          </div>
        </Card>
      </Section>

      <Section title="Fields" note="52px tall, 16px text — anything smaller and iOS zooms.">
        <Card className="space-y-4">
          <Field>
            <Label htmlFor="k-code">Pickup code</Label>
            <Input id="k-code" inputMode="numeric" placeholder="4 digits from the stall" />
            <FieldHint>The stall reads this out when you collect.</FieldHint>
          </Field>
          <Field>
            <Label htmlFor="k-note">Note</Label>
            <Textarea id="k-note" placeholder="Anything Errand should know." />
            <FieldError>That code does not match. Ask the stall to read it again.</FieldError>
          </Field>
        </Card>
      </Section>

      <Section
        title="ConfirmDrawer"
        note="Replaces window.confirm entirely. Drawer, never a dialog."
      >
        <ConfirmDemo />
      </Section>

      <Section title="Toasts" note="Bottom-centre, clear of the nav.">
        <Card className="flex flex-wrap gap-2">
          <Button
            onClick={() => toast.success('You are online', { description: 'Waiting for a job…' })}
          >
            Success
          </Button>
          <Button
            onClick={() =>
              toast.error('Could not go online', {
                description: 'Another runner took that job first.',
              })
            }
          >
            Error
          </Button>
          <Button onClick={() => toast.info('Code sent')}>Info</Button>
          <Button onClick={() => toast.warn('Your licence expires in 9 days')}>Warn</Button>
          <Button
            onClick={() =>
              toast.success('Payout requested', {
                description: '₦41,200 to GTBank ····4471',
                action: { label: 'Undo', onClick: () => toast.info('Payout cancelled') },
              })
            }
          >
            With action
          </Button>
        </Card>
      </Section>

      <Section
        title="Empty and error states"
        note="Designed, not an afterthought. Real icons, never emoji."
      >
        <EmptyState
          icon={RouteIcon}
          title="No trips yet"
          description="Go online on Today and your first job will show up here once it is delivered."
          action={<Button block>Go to Today</Button>}
        />
        <ErrorState />
        <ErrorState
          variant="inline"
          title="Location is off"
          message="Turn on GPS so stalls can be matched to you."
        />
      </Section>

      <Section title="Skeletons" note="Same blocks, same gaps as the real thing. Never a spinner.">
        <PageHeaderSkeleton />
        <HeroSkeleton />
        <StatGrid>
          <StatCardSkeleton />
          <StatCardSkeleton />
        </StatGrid>
        <CardSkeleton lines={3} />
        <ListSkeleton rows={3} />
        <Card>
          <Skeleton className="h-4 w-32" />
        </Card>
      </Section>

      <Section title="FooterNav" note="The real one is fixed at the bottom of this page.">
        <Card>
          <p className="text-ink-2 text-[15px] leading-relaxed">
            Four tabs, 64px plus the safe area, rounded top corners at 22px, no top border. The
            active tab takes the amber indicator on its top edge. It hides itself on{' '}
            <code className="text-ink font-semibold">/offer</code> and{' '}
            <code className="text-ink font-semibold">/delivery</code>, and nowhere else.
          </p>
        </Card>
      </Section>

      {/* The real component, not a picture of one. It highlights no tab here
          because /kit is not one of the four destinations. */}
      <FooterNav />
    </div>
  );
}

// ---------------------------------------------------------------------------

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-page-title text-ink">{title}</h2>
        {note && <p className="text-meta mt-0.5">{note}</p>}
      </div>
      {children}
    </section>
  );
}

/**
 * Both themes get equal care, so both are one tap away while reviewing.
 *
 * The mount guard is not optional: `resolvedTheme` is undefined on the server
 * and known on the client, so rendering an icon off it directly is a guaranteed
 * hydration mismatch — which is exactly what the console sweep caught. Render
 * neutral until mounted, then swap.
 */
function ThemeSwitch() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const isDark = mounted && resolvedTheme === 'dark';
  return (
    <Button
      className="mt-4"
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
      aria-label={mounted ? (isDark ? 'Switch to light' : 'Switch to dark') : 'Switch theme'}
    >
      {isDark ? <SunIcon /> : <MoonIcon />}
      {mounted ? (isDark ? 'Light' : 'Dark') : 'Theme'}
    </Button>
  );
}

const SWATCHES: { name: string; className: string; text?: string }[] = [
  { name: '--road', className: 'bg-road' },
  { name: '--panel', className: 'bg-panel' },
  { name: '--panel-2', className: 'bg-panel-2' },
  { name: '--edge', className: 'bg-edge' },
  { name: '--signal', className: 'bg-signal', text: 'text-signal-ink' },
  { name: '--go', className: 'bg-go', text: 'text-white' },
  { name: '--stop', className: 'bg-stop', text: 'text-white' },
];

function Swatches() {
  return (
    <Card className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {SWATCHES.map((s) => (
          <div key={s.name} className="min-w-0">
            <div
              className={`rounded-control border-edge grid h-14 place-items-center border ${s.className} ${s.text ?? ''}`}
            >
              {s.text && <span className="text-[13px] font-semibold">Aa</span>}
            </div>
            <p className="text-meta mt-1 truncate">{s.name}</p>
          </div>
        ))}
      </div>
      <Rows>
        <Row label={<span className="text-ink">--ink, primary text</span>} value="Aa" />
        <Row label={<span className="text-ink-2">--ink-2, secondary</span>} value="Aa" />
        <Row label={<span className="text-ink-3">--ink-3, meta</span>} value="Aa" />
      </Rows>
    </Card>
  );
}

function ConfirmDemo() {
  const [lastResult, setLastResult] = useState<string | null>(null);
  return (
    <Card className="space-y-3">
      <ConfirmDrawer
        trigger={
          <Button variant="destructive-ghost" block>
            <TrashIcon />
            Cancel this delivery
          </Button>
        }
        title="Cancel this delivery?"
        description="The customer is told straight away and the job goes back out to other runners. It will count against your acceptance rate."
        confirmLabel="Yes, cancel this delivery"
        cancelLabel="No, keep delivering"
        requireReason={{ label: 'Why are you cancelling?', minLength: 4 }}
        onConfirm={async (reason) => {
          await new Promise((r) => setTimeout(r, 700));
          setLastResult(reason ?? '(no reason)');
        }}
        successToast={{
          title: 'Delivery cancelled',
          description: 'The job is back with dispatch.',
        }}
      />

      <ConfirmDrawer
        trigger={<Button block>A confirm that fails</Button>}
        variant="default"
        title="Request a payout?"
        description="₦41,200 to GTBank ····4471. It usually lands the same working day."
        confirmLabel="Request ₦41,200"
        onConfirm={async () => {
          await new Promise((r) => setTimeout(r, 600));
          return {
            ok: false as const,
            error: 'You have ₦12,000 available right now.',
            code: 'rejected' as const,
          };
        }}
      />

      {lastResult && <p className="text-meta">Last reason given: {lastResult}</p>}
    </Card>
  );
}
