'use client';

import { useState } from 'react';
import {
  Bell,
  ChevronRight,
  CircleHelp,
  Copy,
  Gift,
  Globe,
  LogOut,
  MapPin,
  Shield,
  ShieldCheck,
  Sparkles,
  Star,
  User as UserIcon,
} from 'lucide-react';
import Link from 'next/link';
import type { Route } from 'next';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Drawer } from '@/components/drawer';
import { Button } from '@/components/ui/button';
import { user } from '@/data/user';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/cn';

export default function ProfilePage() {
  const [referralOpen, setReferralOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  function copyCode() {
    navigator.clipboard.writeText(user.referralCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="mx-auto max-w-3xl px-5 pt-4 md:px-8 md:pt-8">
      {/* Header card */}
      <div className="relative overflow-hidden rounded-xl2 bg-gradient-to-br from-orange-500 via-orange-600 to-red-500 p-5 text-white shadow-float md:p-6">
        <div className="pointer-events-none absolute -right-8 -top-8 h-40 w-40 rounded-full bg-white/10 blur-2xl" />

        <div className="relative flex items-center gap-4">
          <Avatar name={user.name} size="xl" className="ring-4 ring-white/25" />
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-2xl font-bold">{user.name}</h1>
            <p className="mt-0.5 text-sm text-white/85">{user.phone}</p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <Badge tone="ink" className="bg-white/15 text-white">
                <ShieldCheck className="h-3 w-3" /> Verified
              </Badge>
              <Badge tone="ink" className="bg-white/15 text-white">
                <Star className="h-3 w-3 fill-white" /> 4.9
              </Badge>
            </div>
          </div>
        </div>

        <div className="relative mt-4 grid grid-cols-3 gap-2 border-t border-white/20 pt-4 text-center">
          <div>
            <p className="font-display text-lg font-bold">{user.ordersCompleted}</p>
            <p className="text-[10.5px] font-semibold uppercase tracking-wider text-white/70">
              Errands
            </p>
          </div>
          <div>
            <p className="font-display text-lg font-bold">4.9</p>
            <p className="text-[10.5px] font-semibold uppercase tracking-wider text-white/70">
              Rating
            </p>
          </div>
          <div>
            <p className="font-display text-lg font-bold">
              {new Date(user.memberSince).getFullYear()}
            </p>
            <p className="text-[10.5px] font-semibold uppercase tracking-wider text-white/70">
              Member since
            </p>
          </div>
        </div>
      </div>

      {/* Referral card */}
      <button
        onClick={() => setReferralOpen(true)}
        className="mt-4 flex w-full items-center gap-4 rounded-xl2 bg-gradient-to-br from-diaspora-from to-diaspora-to p-5 text-left text-white shadow-pop transition hover:-translate-y-0.5"
      >
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/15 backdrop-blur">
          <Gift className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-base font-bold">Invite friends, earn ₦500</p>
          <p className="mt-0.5 text-xs text-white/80">
            Share your code and both earn on first order
          </p>
        </div>
        <ChevronRight className="h-5 w-5" />
      </button>

      {/* Sections */}
      <section className="mt-6 space-y-3">
        <SectionTitle>Account</SectionTitle>
        <MenuGroup>
          <MenuItem icon={UserIcon} label="Personal info" hint={user.email} />
          <MenuItem
            icon={MapPin}
            label="Saved addresses"
            hint="Where your errands are delivered"
            href="/profile/addresses"
          />
          <MenuItem icon={ShieldCheck} label="Verification" hint="Verified" tone="emerald" />
          <MenuItem icon={Globe} label="Language" hint="English (Igbo coming soon)" />
        </MenuGroup>

        <SectionTitle>Preferences</SectionTitle>
        <MenuGroup>
          <MenuItem icon={Bell} label="Notifications" hint="Push · SMS · Email" />
          <MenuItem icon={Sparkles} label="Diaspora Mode" hint="Send home in GBP · USD" />
        </MenuGroup>

        <SectionTitle>Support</SectionTitle>
        <MenuGroup>
          <MenuItem icon={CircleHelp} label="Help center" hint="FAQ + articles" />
          <MenuItem icon={Shield} label="Privacy" hint="NDPR compliant" />
        </MenuGroup>

        <div className="pt-4">
          <form action="/logout" method="POST">
            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-xl2 bg-white p-4 text-sm font-bold text-red-600 shadow-soft transition hover:bg-red-50"
            >
              <LogOut className="h-4 w-4" /> Sign out
            </button>
          </form>
        </div>

        <p className="pb-2 pt-4 text-center text-xs text-ink-faint">
          Errand · v0.1.0 · Member since {formatDate(user.memberSince)}
        </p>
      </section>

      {/* Referral drawer */}
      <Drawer
        open={referralOpen}
        onOpenChange={setReferralOpen}
        title="Invite & Earn"
        description="You + your friend both get ₦500"
      >
        <div className="space-y-6 pt-2">
          <div className="rounded-xl2 bg-gradient-to-br from-diaspora-from to-diaspora-to p-6 text-center text-white shadow-pop">
            <p className="text-xs font-semibold uppercase tracking-wider text-white/70">
              Your referral code
            </p>
            <div className="mt-2 flex items-center justify-center gap-2">
              <span className="font-display text-3xl font-black tracking-widest">
                {user.referralCode}
              </span>
              <button
                onClick={copyCode}
                className="grid h-9 w-9 place-items-center rounded-full bg-white/15 text-white backdrop-blur transition hover:bg-white/25"
                aria-label="Copy code"
              >
                <Copy className="h-4 w-4" />
              </button>
            </div>
            {copied && (
              <p className="mt-2 animate-fade-in text-xs font-bold text-white">Copied!</p>
            )}
          </div>

          <div className="rounded-xl2 bg-cream-100 p-4 text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Total earned
            </p>
            <p className="mt-1 font-display text-3xl font-bold text-ink">₦1,500</p>
            <p className="mt-1 text-xs text-ink-muted">3 friends joined this month</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Button className="w-full" variant="secondary">
              WhatsApp
            </Button>
            <Button className="w-full" variant="outline">
              Copy link
            </Button>
          </div>

          <ol className="space-y-3">
            <Step n={1} title="Share your code" body="Send it to friends and neighbors" />
            <Step
              n={2}
              title="They sign up + complete first errand"
              body="Minimum order ₦500"
            />
            <Step
              n={3}
              title="Both wallets credited"
              body="Instant ₦500 each — no waiting"
            />
          </ol>
        </div>
      </Drawer>
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mt-6 px-1 text-[11px] font-semibold uppercase tracking-wider text-ink-muted first:mt-0">
      {children}
    </h2>
  );
}

function MenuGroup({ children }: { children: React.ReactNode }) {
  return (
    <div className="divide-y divide-ink/5 overflow-hidden rounded-xl2 bg-white shadow-soft">
      {children}
    </div>
  );
}

interface MenuItemProps {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  hint?: string;
  tone?: 'default' | 'emerald';
  /** Rows that lead somewhere render as a link; the rest stay inert buttons. */
  href?: Route;
}

function MenuItem({ icon: Icon, label, hint, tone, href }: MenuItemProps) {
  const body = (
    <>
      <span
        className={cn(
          'grid h-10 w-10 place-items-center rounded-xl',
          tone === 'emerald' ? 'bg-emerald-50 text-emerald-600' : 'bg-cream-100 text-ink-soft',
        )}
      >
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-ink">{label}</p>
        {hint && <p className="mt-0.5 truncate text-xs text-ink-muted">{hint}</p>}
      </div>
      <ChevronRight className="h-4 w-4 text-ink-faint" />
    </>
  );
  const className =
    'flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-cream-100';

  // A row that leads somewhere is a link; the rest are still inert buttons
  // waiting for the slice that gives them a destination.
  return href ? (
    <Link href={href} className={className}>
      {body}
    </Link>
  ) : (
    <button type="button" className={className}>
      {body}
    </button>
  );
}

function Step({ n, title, body }: { n: number; title: string; body: string }) {
  return (
    <li className="flex items-start gap-3">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-diaspora-from/10 font-display text-sm font-bold text-diaspora-from">
        {n}
      </span>
      <div>
        <p className="font-display text-sm font-bold text-ink">{title}</p>
        <p className="text-xs text-ink-muted">{body}</p>
      </div>
    </li>
  );
}
