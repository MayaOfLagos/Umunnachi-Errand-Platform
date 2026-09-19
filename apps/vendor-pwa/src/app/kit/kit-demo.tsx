'use client';

import type { Route } from 'next';
import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTheme } from 'next-themes';
import {
  ClipboardListIcon,
  MonitorIcon,
  MoonIcon,
  StarIcon,
  SunIcon,
  TimerIcon,
  Trash2Icon,
  WalletIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { BarsChart, TrendChart } from '@/components/ahia/chart';
import { ConfirmDialog } from '@/components/ahia/confirm-dialog';
import {
  DataTable,
  DataTableColumnHeader,
  DataTableFacetedFilter,
  DataTableToolbar,
  createAhiaColumnHelper,
} from '@/components/ahia/data-table';
import { KeyValue, KeyValueList, Money, PageHeader } from '@/components/ahia/display';
import { CopyButton, RelativeTime, UserChip } from '@/components/ahia/display-client';
import {
  InputField,
  MoneyField,
  MoneyInput,
  OtpInput,
  PhoneField,
  SelectField,
  SwitchField,
  TextareaField,
} from '@/components/ahia/fields';
import { Gate, LockedState } from '@/components/ahia/gate';
import { MarketDayHero } from '@/components/ahia/market-day-hero';
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogClose,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
  ResponsiveDialogTrigger,
} from '@/components/ahia/responsive-dialog';
import { StatCard } from '@/components/ahia/stat-card';
import {
  CardSkeleton,
  EmptyState,
  ErrorState,
  ListSkeleton,
  StatCardSkeleton,
} from '@/components/ahia/states';
import { StatusBadge } from '@/components/ahia/status-badge';
import {
  Card,
  CardActions,
  CardFooter,
  CardHeader,
  CardMeta,
  CardTitle,
  Rows,
  Well,
} from '@/components/ahia/surface';
import { toast } from '@/components/ahia/toast';
import { compactNaira, formatNaira } from '@/lib/format';
import { ACCENTS, ACCENT_META, type Accent } from '@/lib/preferences';
import { STATUS_MAPS, type OrderStatus, type StatusKind, statusOptions } from '@/lib/status';
import { cn } from '@/lib/utils';

// ---------------------------------------------------------------------------
// Page chrome
// ---------------------------------------------------------------------------

function Section({
  id,
  title,
  note,
  children,
}: {
  id: string;
  title: string;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-20">
      <h2 className="text-page-title">{title}</h2>
      {note && <p className="text-body text-text-muted mb-4 mt-1">{note}</p>}
      {!note && <div className="mb-4" />}
      {children}
    </section>
  );
}

function AccentSwitcher() {
  const [accent, setAccent] = React.useState<Accent>('indigo');
  React.useEffect(() => {
    const current = document.documentElement.dataset.accent;
    if (current && (ACCENTS as readonly string[]).includes(current)) setAccent(current as Accent);
  }, []);
  const pick = (a: Accent) => {
    setAccent(a);
    document.documentElement.dataset.accent = a;
    document.documentElement.style.setProperty('--accent-h', String(ACCENT_META[a].hue));
  };
  return (
    <div
      role="radiogroup"
      aria-label="Accent"
      className="rounded-pill bg-surface shadow-card flex items-center gap-1 p-1"
    >
      {ACCENTS.map((a) => (
        <button
          key={a}
          type="button"
          role="radio"
          aria-checked={accent === a}
          title={`${ACCENT_META[a].label} — ${ACCENT_META[a].note}`}
          onClick={() => pick(a)}
          className={cn(
            'rounded-pill grid size-8 place-items-center transition-transform',
            accent === a && 'ring-accent ring-offset-surface scale-105 ring-2 ring-offset-2',
          )}
        >
          <span
            className="rounded-pill size-5"
            style={{ background: `oklch(0.55 0.13 ${ACCENT_META[a].hue})` }}
          />
          <span className="sr-only">{ACCENT_META[a].label}</span>
        </button>
      ))}
    </div>
  );
}

function ThemeSegment() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  const opts = [
    { v: 'light', I: SunIcon },
    { v: 'dark', I: MoonIcon },
    { v: 'system', I: MonitorIcon },
  ] as const;
  return (
    <div
      role="radiogroup"
      aria-label="Theme"
      className="rounded-pill bg-surface shadow-card flex items-center gap-1 p-1"
    >
      {opts.map(({ v, I }) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={mounted && theme === v}
          aria-label={v}
          onClick={() => setTheme(v)}
          className={cn(
            'rounded-pill text-text-muted grid size-8 place-items-center',
            mounted && theme === v && 'bg-accent text-on-accent shadow-glow-accent',
          )}
        >
          <I className="size-4" />
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tokens + type
// ---------------------------------------------------------------------------

const SWATCHES = [
  ['canvas', 'bg-canvas'],
  ['surface', 'bg-surface'],
  ['surface-2', 'bg-surface-2'],
  ['hairline', 'bg-hairline'],
  ['text', 'bg-text'],
  ['text-muted', 'bg-text-muted'],
  ['text-faint', 'bg-text-faint'],
  ['accent', 'bg-accent'],
  ['accent-soft', 'bg-accent-soft'],
  ['on-accent', 'bg-on-accent'],
  ['good', 'bg-good'],
  ['good-soft', 'bg-good-soft'],
  ['warn', 'bg-warn'],
  ['warn-soft', 'bg-warn-soft'],
  ['danger', 'bg-danger'],
  ['danger-soft', 'bg-danger-soft'],
] as const;

function Tokens() {
  return (
    <Card>
      <div className="grid grid-cols-4 gap-3 sm:grid-cols-8">
        {SWATCHES.map(([name, cls]) => (
          <div key={name} className="flex flex-col gap-1.5">
            <span className={cn('rounded-control ring-hairline h-12 ring-1 ring-inset', cls)} />
            <span className="text-text-muted text-[11.5px] font-medium">{name}</span>
          </div>
        ))}
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <div className="rounded-card bg-surface shadow-card p-4">shadow-card · radius-card</div>
        <div className="rounded-control bg-surface shadow-pop p-4">shadow-pop · radius-control</div>
        <div className="rounded-pill bg-accent text-on-accent shadow-glow-accent px-4 py-3 text-center font-semibold">
          glow-accent · pill
        </div>
      </div>
    </Card>
  );
}

function TypeScale() {
  return (
    <Card className="flex flex-col gap-4">
      <p className="text-hero">Nkwọ · your stall is open</p>
      <p className="text-page-title">Page title 22 / 700</p>
      <p className="text-card-title">Card title 15 / 600</p>
      <p className="text-body max-w-prose">
        Body copy — 15px on phones, 14px from tablet, line-height 1.5. Plain English, the
        vendor&apos;s own words: stall, kitchen, customers, runners, market day.
      </p>
      <p className="text-meta">Meta 12.5 / 500 faint</p>
      <p className="text-eyebrow">Group heading</p>
      <p className="text-[28px] font-bold tabular-nums tracking-[-0.02em]">₦184,600</p>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Fields form
// ---------------------------------------------------------------------------

const itemSchema = z.object({
  name: z.string().trim().min(2, 'Give the item a name'),
  tagline: z.string().trim().max(80).optional(),
  category: z.string().min(1, 'Pick a category'),
  price_kobo: z.number({ invalid_type_error: 'Enter a price' }).int().min(5000, 'At least ₦50'),
  phone: z.string().regex(/^\+234\d{10}$/, 'Enter the full number'),
  available: z.boolean(),
});
type ItemValues = z.infer<typeof itemSchema>;

function FieldsDemo() {
  const form = useForm<ItemValues>({
    resolver: zodResolver(itemSchema),
    defaultValues: {
      name: '',
      tagline: '',
      category: '',
      price_kobo: 250000,
      phone: '+234',
      available: true,
    },
  });
  const [otp, setOtp] = React.useState('');
  const [money, setMoney] = React.useState<number | null>(120000);
  const onSubmit = form.handleSubmit((values) => {
    toast.success('Item saved', {
      description: `${values.name} · ${formatNaira(values.price_kobo)}`,
    });
  });
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card as="section">
        <CardHeader>
          <div>
            <CardTitle>react-hook-form + zod</CardTitle>
            <CardMeta>
              InputField · TextareaField · SelectField · MoneyField · PhoneField · SwitchField
            </CardMeta>
          </div>
        </CardHeader>
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          <InputField
            control={form.control}
            name="name"
            label="Item name"
            placeholder="Jollof rice"
            help="As customers see it"
          />
          <TextareaField
            control={form.control}
            name="tagline"
            label="Short description"
            placeholder="Smoky, with fried plantain"
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              control={form.control}
              name="category"
              label="Category"
              placeholder="Pick one"
              options={[
                { value: 'rice', label: 'Rice dishes' },
                { value: 'soup', label: 'Soups' },
                { value: 'grill', label: 'Grill' },
              ]}
            />
            <MoneyField control={form.control} name="price_kobo" label="Price" help="Whole naira" />
          </div>
          <PhoneField
            control={form.control}
            name="phone"
            label="Phone"
            help="Where the runner calls"
          />
          <SwitchField
            control={form.control}
            name="available"
            label="Available today"
            help="Customers can order it right now"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => form.reset()}>
              Reset
            </Button>
            <Button type="submit">Save item</Button>
          </div>
        </form>
      </Card>
      <div className="flex flex-col gap-4">
        <Card as="section">
          <CardHeader>
            <div>
              <CardTitle>Standalone inputs</CardTitle>
              <CardMeta>16px on phones so iOS never zooms</CardMeta>
            </div>
          </CardHeader>
          <div className="flex flex-col gap-4">
            <Input
              placeholder="Plain input"
              className="rounded-control h-11 text-base md:h-10 md:text-sm"
            />
            <Textarea
              placeholder="Plain textarea"
              className="rounded-control text-base md:text-sm"
            />
            <div className="flex items-center gap-3">
              <Switch defaultChecked id="sw" />
              <label htmlFor="sw" className="text-[14px]">
                Switch
              </label>
            </div>
            <div>
              <p className="text-meta mb-1.5">
                MoneyInput — {money == null ? 'empty' : `${money} kobo`}
              </p>
              <MoneyInput value={money} onChange={setMoney} />
            </div>
            <div>
              <p className="text-meta mb-1.5">OtpInput — {otp || '…'}</p>
              <OtpInput
                value={otp}
                onChange={setOtp}
                onComplete={(c) => toast.info('Code complete', { description: c })}
              />
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Dialogs + toasts
// ---------------------------------------------------------------------------

function DialogsDemo() {
  const [open, setOpen] = React.useState(false);
  const [confirm, setConfirm] = React.useState(false);
  const slow = () => new Promise<string>((res) => setTimeout(() => res('done'), 1400));
  return (
    <Card>
      <div className="flex flex-wrap gap-2">
        <ResponsiveDialog open={open} onOpenChange={setOpen}>
          <ResponsiveDialogTrigger asChild>
            <Button>ResponsiveDialog</Button>
          </ResponsiveDialogTrigger>
          <ResponsiveDialogContent>
            <ResponsiveDialogHeader>
              <ResponsiveDialogTitle>Add a menu item</ResponsiveDialogTitle>
              <ResponsiveDialogDescription>
                Dialog on desktop, bottom drawer on phones — same code.
              </ResponsiveDialogDescription>
            </ResponsiveDialogHeader>
            <ResponsiveDialogBody>
              <Input
                placeholder="Item name"
                className="rounded-control h-11 text-base md:h-10 md:text-sm"
              />
              <Textarea
                placeholder="Description"
                className="rounded-control text-base md:text-sm"
              />
            </ResponsiveDialogBody>
            <ResponsiveDialogFooter>
              <ResponsiveDialogClose asChild>
                <Button variant="outline">Cancel</Button>
              </ResponsiveDialogClose>
              <Button
                onClick={() => {
                  setOpen(false);
                  toast.success('Item added');
                }}
              >
                Add item
              </Button>
            </ResponsiveDialogFooter>
          </ResponsiveDialogContent>
        </ResponsiveDialog>

        <ConfirmDialog
          trigger={<Button variant="destructive">Delete item (reason)</Button>}
          variant="destructive"
          icon={<Trash2Icon />}
          title="Delete Jollof rice?"
          description="Customers stop seeing it immediately. Past orders keep their history."
          confirmLabel="Delete item"
          requireReason
          onConfirm={async () => {
            await slow();
          }}
          successToast={{ title: 'Item deleted', description: 'Jollof rice is off the menu.' }}
        />

        <Button variant="outline" onClick={() => setConfirm(true)}>
          Typed confirmation
        </Button>
        <ConfirmDialog
          open={confirm}
          onOpenChange={setConfirm}
          variant="destructive"
          title="Cancel your subscription?"
          description="Charts, branding and priority dispatch lock at the end of the period."
          confirmLabel="Cancel subscription"
          typedConfirmation="CANCEL"
          onConfirm={() => ({
            ok: false as const,
            error: 'Demo: the server said no.',
            code: 'rejected' as const,
          })}
        />

        <Button
          variant="outline"
          onClick={() => toast.success('Stall open', { description: 'Customers can see you now.' })}
        >
          toast.success
        </Button>
        <Button
          variant="outline"
          onClick={() =>
            toast.error('Could not open the stall', { description: 'Your stall is under review.' })
          }
        >
          toast.error
        </Button>
        <Button
          variant="outline"
          onClick={() => toast.info('Code sent', { description: 'We texted +234 813 331 0568.' })}
        >
          toast.info
        </Button>
        <Button
          variant="outline"
          onClick={() =>
            toast.warn('Low stock', {
              description: '3 items are nearly out.',
              action: { label: 'See inventory', onClick: () => undefined },
            })
          }
        >
          toast.warn + action
        </Button>
        <Button
          variant="outline"
          onClick={() =>
            void toast.promise(slow(), {
              loading: 'Saving…',
              success: 'Saved',
              error: 'Could not save',
            })
          }
        >
          toast.promise
        </Button>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Table
// ---------------------------------------------------------------------------

interface DemoOrder {
  id: string;
  ref: string;
  customer: string;
  phone: string;
  status: OrderStatus;
  total_kobo: number;
  placed_at: string;
}

const ago = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const DEMO_ORDERS: DemoOrder[] = [
  {
    id: '1',
    ref: 'A1B2C3',
    customer: 'Amaka Eze',
    phone: '+2348011112222',
    status: 'vendor_pending',
    total_kobo: 640000,
    placed_at: ago(4),
  },
  {
    id: '2',
    ref: 'D4E5F6',
    customer: 'Chidi Nwosu',
    phone: '+2348033334444',
    status: 'preparing',
    total_kobo: 1250000,
    placed_at: ago(18),
  },
  {
    id: '3',
    ref: 'G7H8I9',
    customer: 'Ifeoma Obi',
    phone: '+2348055556666',
    status: 'ready_for_pickup',
    total_kobo: 320000,
    placed_at: ago(41),
  },
  {
    id: '4',
    ref: 'J1K2L3',
    customer: 'Emeka Okoro',
    phone: '+2348077778888',
    status: 'delivered',
    total_kobo: 890000,
    placed_at: ago(130),
  },
  {
    id: '5',
    ref: 'M4N5O6',
    customer: 'Nneka Udo',
    phone: '+2348099990000',
    status: 'cancelled_by_customer',
    total_kobo: 150000,
    placed_at: ago(260),
  },
];

const col = createAhiaColumnHelper<DemoOrder>();
const DEMO_COLUMNS = col.columns([
  col.accessor('ref', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Order" />,
    cell: ({ getValue }) => <span className="font-semibold">#{getValue()}</span>,
    enableHiding: false,
  }),
  col.accessor('customer', {
    header: 'Customer',
    enableSorting: false,
    cell: ({ row }) => (
      <UserChip name={row.original.customer} phone={row.original.phone} size="sm" />
    ),
  }),
  col.accessor('status', {
    header: 'Status',
    enableSorting: false,
    cell: ({ getValue }) => <StatusBadge kind="order" value={getValue()} dot />,
  }),
  col.accessor('placed_at', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Placed" />,
    cell: ({ getValue }) => <RelativeTime value={getValue()} />,
    meta: { sortDescFirst: true, label: 'Placed' },
  }),
  col.accessor('total_kobo', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Total" />,
    cell: ({ getValue }) => <Money kobo={getValue()} className="font-semibold" />,
    meta: { align: 'right', sortDescFirst: true, label: 'Total' },
  }),
]);

function TableDemo() {
  return (
    <DataTable
      columns={DEMO_COLUMNS}
      data={DEMO_ORDERS}
      total={DEMO_ORDERS.length}
      page={1}
      size={20}
      caption="Demo orders"
      rowActions={(o) => (
        <>
          <DropdownMenuItem onSelect={() => toast.info(`Open #${o.ref}`)}>
            View order
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onSelect={() => toast.warn(`Decline #${o.ref}`)}>
            Decline
          </DropdownMenuItem>
        </>
      )}
      rowActionsLabel={(o) => `Actions for order ${o.ref}`}
    >
      <DataTableToolbar searchPlaceholder="Search orders…">
        <DataTableFacetedFilter paramKey="status" title="Status" options={statusOptions('order')} />
      </DataTableToolbar>
    </DataTable>
  );
}

// ---------------------------------------------------------------------------
// Charts + states
// ---------------------------------------------------------------------------

const TREND = ['Eke', 'Orie', 'Afọ', 'Nkwọ', 'Eke', 'Orie', 'Afọ'].map((label, i) => ({
  label,
  value: [64000, 82000, 121000, 98000, 143000, 132000, 168000][i] ?? 0,
}));
const HOURS = Array.from({ length: 14 }, (_, i) => ({
  label: `${7 + i}h`,
  value: [1, 2, 4, 7, 9, 12, 14, 9, 6, 8, 11, 10, 5, 2][i] ?? 0,
}));

function StatesDemo() {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <EmptyState
        icon={ClipboardListIcon}
        title="No orders yet today"
        description="They land here the moment a customer places one."
        action={<Button>Share your stall link</Button>}
      />
      <ErrorState
        message="We could not reach the market. Check your connection and refresh."
        action={<Button variant="outline">Refresh</Button>}
      />
      <ErrorState
        variant="inline"
        title="Some items did not save"
        message="Two prices were below ₦50."
        className="lg:col-span-2"
      />
      <div className="grid grid-cols-2 gap-4">
        <StatCardSkeleton />
        <StatCardSkeleton />
      </div>
      <ListSkeleton rows={3} />
      <CardSkeleton className="lg:col-span-2" />
    </div>
  );
}

function GateDemo() {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Gate feature="analytics">
        <Card>Never shown: analytics is locked in the demo context.</Card>
      </Gate>
      <Gate feature="orders">
        <Card>
          <CardTitle>Orders — allowed</CardTitle>
          <CardMeta>Children render when the entitlement is on.</CardMeta>
        </Card>
      </Gate>
      <LockedState feature="branding" reason="lapsed" compact />
      <LockedState feature="payouts" reason="admin" compact />
      <LockedState feature="menu" reason="onboarding" compact className="lg:col-span-2" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------

const KINDS: StatusKind[] = ['order', 'payout', 'subscription', 'kyc', 'vendor', 'transactionType'];

export function KitDemo() {
  return (
    <div className="flex flex-col gap-10 pt-2 md:pt-4">
      <PageHeader
        title="Stall kit"
        description="Every piece the vendor app is built from, on the live tokens. Switch the accent and the theme to see the whole page follow."
        actions={
          <>
            <AccentSwitcher />
            <ThemeSegment />
          </>
        }
      />

      <Section
        id="hero"
        title="Market-day hero"
        note="The one loud line. On phones the stall control sits under it as a full-width pill."
      >
        <MarketDayHero attention="3 orders waiting for you — the oldest is getting cold." />
      </Section>

      <Section id="tokens" title="Tokens">
        <Tokens />
      </Section>

      <Section id="type" title="Type">
        <TypeScale />
      </Section>

      <Section id="buttons" title="Buttons">
        <Card className="flex flex-wrap items-center gap-2">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="destructive">Destructive</Button>
          <Button variant="link">Link</Button>
          <Button size="sm">Small</Button>
          <Button size="lg">Large</Button>
          <Button size="icon" aria-label="Star">
            <StarIcon />
          </Button>
          <Button disabled>Disabled</Button>
          <CopyButton value="ORD-A1B2C3" label="Copy order ref" toastLabel="Order ref">
            Copy ref
          </CopyButton>
        </Card>
      </Section>

      <Section
        id="surfaces"
        title="Surfaces"
        note="A surface has a shadow or a hairline, never both. Nothing is boxed twice."
      >
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <div>
                <CardTitle>Today&apos;s orders</CardTitle>
                <CardMeta>Since 06:00 · Nkwọ</CardMeta>
              </div>
              <CardActions>
                <Button variant="outline" size="sm">
                  See all
                </Button>
              </CardActions>
            </CardHeader>
            <Rows>
              {DEMO_ORDERS.slice(0, 3).map((o) => (
                <div key={o.id} className="flex items-center gap-3">
                  <UserChip name={o.customer} phone={o.phone} size="sm" className="flex-1" />
                  <StatusBadge kind="order" value={o.status} size="sm" />
                  <Money kobo={o.total_kobo} className="font-semibold" />
                </div>
              ))}
            </Rows>
            <CardFooter className="flex items-center justify-between">
              <span className="text-text-muted">3 of 14 today</span>
              <Money kobo={2210000} className="font-semibold" />
            </CardFooter>
          </Card>
          <Card>
            <CardTitle>Stall facts</CardTitle>
            <KeyValueList className="mt-4">
              <KeyValue label="Market">Nkwọ market, Umunnachi</KeyValue>
              <KeyValue label="Opens">07:00 – 19:00</KeyValue>
              <KeyValue label="Minimum order">
                <Money kobo={100000} />
              </KeyValue>
            </KeyValueList>
            <Well className="text-text-muted mt-4 text-[13px]">
              A well: surface-2 inside a surface, no shadow. Totals and quiet notes live here.
            </Well>
          </Card>
        </div>
      </Section>

      <Section id="stats" title="Stat cards">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard
            title="Orders today"
            value="14"
            hint="9 yesterday"
            trend="up"
            icon={ClipboardListIcon}
            sparkline={[6, 9, 7, 12, 10, 14]}
            href={'/orders' as Route}
            hrefLabel="Open orders"
          />
          <StatCard
            title="Sales today"
            value={formatNaira(1846000)}
            hint="+₦12,400 vs yesterday"
            trend="up"
            icon={WalletIcon}
            tone="good"
            sparkline={[64, 82, 121, 98, 143, 168]}
          />
          <StatCard
            title="Waiting for you"
            value="3"
            hint="You answer in 2m 10s on average"
            icon={TimerIcon}
            tone="warn"
          />
          <StatCard
            title="Rating"
            value="4.8"
            hint="126 ratings"
            icon={StarIcon}
            href={'/ratings' as Route}
            hrefLabel="See ratings"
          />
        </div>
      </Section>

      <Section
        id="badges"
        title="Status badges"
        note="Keyed to the enums; text on the -ink tokens so 12px passes AA."
      >
        <Card className="flex flex-col gap-4">
          {KINDS.map((kind) => (
            <div key={kind} className="flex flex-wrap items-center gap-2">
              <span className="text-eyebrow w-28">{kind}</span>
              {Object.keys(STATUS_MAPS[kind]).map((v) => (
                <StatusBadge key={v} kind={kind} value={v} dot />
              ))}
            </div>
          ))}
        </Card>
      </Section>

      <Section id="fields" title="Fields">
        <FieldsDemo />
      </Section>

      <Section
        id="dialogs"
        title="Dialogs and toasts"
        note="ResponsiveDialog for forms, ConfirmDialog for anything destructive, react-hot-toast under our renderer. No browser dialogs anywhere."
      >
        <DialogsDemo />
      </Section>

      <Section
        id="table"
        title="DataTable"
        note="URL state, surface-2 header, hairline rows, stacked rows under 480px. Resize to see it."
      >
        <React.Suspense fallback={<ListSkeleton rows={5} />}>
          <TableDemo />
        </React.Suspense>
      </Section>

      <Section id="charts" title="Charts">
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Sales, last 7 market days</CardTitle>
                <CardMeta>Delivered orders</CardMeta>
              </div>
            </CardHeader>
            <TrendChart
              data={TREND}
              name="Sales"
              format={compactNaira}
              tooltipFormat={formatNaira}
            />
          </Card>
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Orders by hour</CardTitle>
                <CardMeta>Today</CardMeta>
              </div>
            </CardHeader>
            <BarsChart data={HOURS} name="Orders" tickInterval={2} />
          </Card>
        </div>
      </Section>

      <Section id="states" title="Empty, error, loading">
        <StatesDemo />
      </Section>

      <Section
        id="gate"
        title="Gate"
        note="The locked state names the reason and the way back. The server refuses the action too."
      >
        <GateDemo />
      </Section>
    </div>
  );
}
