import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Gate } from '@/components/ahia/gate';
import { PageHeader } from '@/components/ahia/display';
import { getVendorContext } from '@/lib/vendor';
import { BrandingCard, ThemeCard } from '@/app/(vendor)/preferences/_components/preferences-form';

export const metadata: Metadata = { title: 'Preferences' };

export default async function PreferencesPage() {
  const ctx = await getVendorContext();
  if (!ctx?.vendor) redirect('/unauthorized');

  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4">
      <PageHeader
        title="Preferences"
        description="Make Errand look and feel like your stall."
      />
      <ThemeCard initialTheme={ctx.prefs.theme} />
      <Gate feature="branding">
        <BrandingCard
          vendorId={ctx.vendor.id}
          initialAccent={ctx.prefs.accent}
          initialLogoUrl={ctx.vendor.logoUrl}
          initialLogoPath={ctx.prefs.logo_path}
          initialDisplayName={ctx.prefs.shop_display_name ?? ''}
          initialCompactTables={ctx.prefs.compact_tables}
        />
      </Gate>
    </div>
  );
}
