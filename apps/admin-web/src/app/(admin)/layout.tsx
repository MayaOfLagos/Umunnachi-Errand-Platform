import type { ReactNode } from 'react';
import { AdminUserProvider, type AdminUser } from '@/components/admin-user-provider';
import { AppSidebar } from '@/components/app-sidebar';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { getUser } from '@errand/api-client/server';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  // Middleware already gated this — resolve the user once here and share it
  // with the sidebar footer (props) and the header user menu (context).
  const user = await getUser();
  const admin: AdminUser = {
    name: user?.user_metadata?.display_name ?? 'Admin',
    phone: user?.phone ?? null,
    email: user?.email ?? null,
  };

  return (
    <AdminUserProvider user={admin}>
      <SidebarProvider>
        <AppSidebar user={admin} />
        <SidebarInset>{children}</SidebarInset>
      </SidebarProvider>
    </AdminUserProvider>
  );
}
