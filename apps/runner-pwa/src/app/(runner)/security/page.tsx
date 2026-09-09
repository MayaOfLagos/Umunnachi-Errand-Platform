import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ShieldCheckIcon } from 'lucide-react';
import { createServerClient } from '@errand/api-client/server';
import { PageHeader } from '@/components/oso/page-header';
import { RelativeTime } from '@/components/oso/display';
import { EmptyState } from '@/components/oso/states';
import { Card, CardHeader, CardMeta, CardTitle, Rows, Well } from '@/components/oso/surface';
import { formatPhone } from '@/lib/format';
import { getRunnerContext } from '@/lib/runner';
import {
  PhoneChangeCard,
  SignOutButton,
} from '@/app/(runner)/security/_components/security-actions';

export const metadata: Metadata = { title: 'Security' };

const SECURITY_ACTIONS = [
  'auth.login',
  'auth.logout',
  'auth.otp_requested',
  'security.phone_change_requested',
  'security.phone_changed',
  'security.sessions_revoked',
];

const EVENT_LABELS: Record<string, string> = {
  'auth.login': 'Signed in',
  'auth.logout': 'Signed out',
  'auth.otp_requested': 'Requested a sign-in code',
  'security.phone_change_requested': 'Requested a phone number change',
  'security.phone_changed': 'Phone number changed',
  'security.sessions_revoked': 'Signed out everywhere',
};

export default async function SecurityPage() {
  const ctx = await getRunnerContext();
  if (!ctx?.runner) redirect('/unauthorized');
  const sb = await createServerClient();

  const { data: events } = await sb
    .from('runner_audit_log')
    .select('id, action, created_at')
    .eq('runner_id', ctx.runner.id)
    .in('action', SECURITY_ACTIONS)
    .order('created_at', { ascending: false })
    .limit(20);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Security"
        description="How you sign in."
        info="Your recent sign-ins and account changes are listed so you can spot anything you do not recognise. Errand support can see this same history."
      />

      <Card as="section" className="flex flex-col gap-4">
        <CardHeader>
          <div>
            <CardTitle>Signing in</CardTitle>
            <CardMeta>Phone one-time codes — no password to remember or leak</CardMeta>
          </div>
        </CardHeader>
        <div className="flex items-center gap-3">
          <span className="bg-panel-2 text-ink-2 rounded-control grid size-10 shrink-0 place-items-center">
            <ShieldCheckIcon className="size-[18px]" strokeWidth={2} />
          </span>
          <div className="min-w-0">
            <p className="text-ink text-[14.5px] font-semibold tabular-nums">
              {formatPhone(ctx.user.phone)}
            </p>
            <p className="text-ink-2 text-[12.5px]">Your login identity</p>
          </div>
        </div>
        <Well className="text-ink-2 text-[13.5px] leading-relaxed">
          Every sign-in sends a fresh 6-digit code to this number by SMS. It expires after a few
          minutes and only works once — nothing to remember, and nothing for anyone else to steal by
          watching you type.
        </Well>
      </Card>

      <PhoneChangeCard currentPhone={ctx.user.phone ?? null} />

      <Card as="section" className="flex flex-col gap-4">
        <CardHeader>
          <div>
            <CardTitle>Sessions</CardTitle>
            <CardMeta>Everywhere you&apos;re signed in</CardMeta>
          </div>
        </CardHeader>
        <p className="text-ink-2 text-[15px] leading-relaxed">
          If you signed in on a phone you no longer use, or think someone else has your code, sign
          out everywhere and sign back in with a fresh code on the phone you keep.
        </p>
        <SignOutButton />
      </Card>

      <Card as="section" className="flex flex-col gap-4">
        <CardHeader>
          <div>
            <CardTitle>Recent activity</CardTitle>
            <CardMeta>Last 20 sign-in and security events</CardMeta>
          </div>
        </CardHeader>
        {events && events.length > 0 ? (
          <Rows>
            {events.map((e) => (
              <div key={e.id} className="flex items-center justify-between gap-3">
                <span className="text-ink text-[14.5px] font-medium">
                  {EVENT_LABELS[e.action] ?? e.action}
                </span>
                <span className="text-ink-3 shrink-0 text-[12.5px]">
                  <RelativeTime value={e.created_at} />
                </span>
              </div>
            ))}
          </Rows>
        ) : (
          <EmptyState
            variant="inline"
            icon={ShieldCheckIcon}
            title="Nothing to show yet"
            description="Sign-ins and security changes will show up here."
          />
        )}
      </Card>
    </div>
  );
}
