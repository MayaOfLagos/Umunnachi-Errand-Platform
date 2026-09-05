import type { ReactNode } from 'react';
import { AppSidebar } from '@/components/app-sidebar';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { getUser } from '@errand/api-client/server';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  // Middleware already gated this — but pull the user for the sidebar footer.
  const user = await getUser();
  return (
    <SidebarProvider>
      <AppSidebar
        user={{
          name: user?.user_metadata?.display_name ?? 'Admin',
          phone: user?.phone ?? null,
          email: user?.email ?? null,
        }}
      />
      <SidebarInset>{children}</SidebarInset>
    </SidebarProvider>
  );
}
