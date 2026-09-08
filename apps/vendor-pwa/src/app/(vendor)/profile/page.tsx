import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { PageHeader } from '@/components/ahia/display';
import { getVendorContext } from '@/lib/vendor';
import { ProfileForm } from '@/app/(vendor)/profile/_components/profile-form';

export const metadata: Metadata = { title: 'Profile' };

export default async function ProfilePage() {
  const ctx = await getVendorContext();
  if (!ctx?.vendor) redirect('/unauthorized');

  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4">
      <PageHeader title="Profile" description="You, as the owner of the stall." />
      <ProfileForm initialName={ctx.user.name} initialEmail={ctx.user.email ?? ''} />
    </div>
  );
}
