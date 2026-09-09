import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { createServerClient } from '@errand/api-client/server';
import { PageHeader } from '@/components/oso/page-header';
import { getRunnerContext } from '@/lib/runner';
import { ProfileForm } from '@/app/(runner)/profile/_components/profile-form';

export const metadata: Metadata = { title: 'Profile' };

export default async function ProfilePage() {
  const ctx = await getRunnerContext();
  if (!ctx?.runner) redirect('/unauthorized');

  const sb = await createServerClient();
  const { data: profile } = await sb
    .from('profiles')
    .select('display_name')
    .eq('id', ctx.runner.id)
    .maybeSingle();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Profile" description="You, as a rider on Errand." />
      <ProfileForm
        initialName={profile?.display_name ?? ''}
        phone={ctx.user.phone ?? null}
        initialVehicleType={ctx.runner.vehicleType ?? 'motorcycle'}
        initialPlateNumber={ctx.runner.plateNumber ?? ''}
      />
    </div>
  );
}
