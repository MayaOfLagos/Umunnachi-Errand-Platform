import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ShieldCheckIcon } from 'lucide-react';
import { createServerClient } from '@errand/api-client/server';
import { PageHeader } from '@/components/ahia/display';
import { RelativeTime } from '@/components/ahia/display-client';
import { EmptyState } from '@/components/ahia/states';
import { Card, CardHeader, CardMeta, CardTitle, Rows, Well } from '@/components/ahia/surface';
import { formatPhone } from '@/lib/format';
import { getVendorContext } from '@/lib/vendor';
import { SignOutEverywhereButton } from '@/app/(vendor)/security/_components/security-actions';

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
  const ctx = await getVendorContext();
  if (!ctx?.vendor) redirect('/unauthorized');
  const sb = await createServerClient();

  const { data: events } = await sb
    .from('vendor_audit_log')
    .select('id, action, created_at, ip')
    .eq('vendor_id', ctx.vendor.id)
    .in('action', SECURITY_ACTIONS)
    .order('created_at', { ascending: false })
    .limit(20);

  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4">
      <PageHeader
        title="Security"
        description="How you sign in."
        info="Your recent sign-ins and sign-outs are listed so you can spot anything you do not recognise. Errand support can see this same history."
      />

      <Card as="section" className="flex flex-col gap-4">
        <CardHeader>
          <div>
            <CardTitle>Signing in</CardTitle>
            <CardMeta>Phone one-time codes — no password to remember or leak</CardMeta>
          </div>
        </CardHeader>
        <div className="flex items-center gap-3">
          <span className="rounded-control bg-accent-soft text-accent grid size-10 shrink-0 place-items-center">
            <ShieldCheckIcon className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="text-[14px] font-semibold">{formatPhone(ctx.user.phone)}</p>
            <p className="text-text-muted text-[12.5px]">Your login identity</p>
          </div>
        </div>
        <Well className="text-text-muted text-[13px]">
          Every sign-in sends a fresh 6-digit code to this number by SMS. It expires after a few
          minutes and only works once — there&apos;s nothing to remember and nothing for anyone else
          to steal by watching you type.
        </Well>
      </Card>

      <Card as="section" className="flex flex-col gap-4">
        <CardHeader>
          <div>
            <CardTitle>Sessions</CardTitle>
            <CardMeta>Everywhere you&apos;re signed in</CardMeta>
          </div>
        </CardHeader>
        <p className="text-body text-text-muted">
          If you signed in on a device you no longer use, or think someone else has your code, sign
          out everywhere and sign back in with a fresh code on the devices you keep.
        </p>
        <div>
          <SignOutEverywhereButton />
        </div>
      </Card>

      <Card as="section" className="flex flex-col gap-4">
        <CardHeader>
          <div>
            <CardTitle>Recent security activity</CardTitle>
            <CardMeta>Last 20 events on your stall</CardMeta>
          </div>
        </CardHeader>
        {events && events.length > 0 ? (
          <Rows>
            {events.map((e) => (
              <div key={e.id} className="flex items-center justify-between gap-3">
                <span className="text-[14px] font-medium">
                  {EVENT_LABELS[e.action] ?? e.action}
                </span>
                <span className="text-text-muted shrink-0 text-[12.5px]">
                  <RelativeTime value={e.created_at} />
                </span>
              </div>
            ))}
          </Rows>
        ) : (
          <EmptyState
            variant="inline"
            size="sm"
            icon={ShieldCheckIcon}
            title="Nothing to show yet"
            description="Sign-ins and security changes will show up here."
          />
        )}
      </Card>
    </div>
  );
}
