import type { ReactNode } from 'react';
import { AdminUserProvider, type AdminUser } from '@/components/admin-user-provider';
import { AppSidebar } from '@/components/app-sidebar';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { OrderThresholdsProvider } from '@/components/orders/order-thresholds';
import { loadOrderThresholds } from '@/components/orders/queries';
import { readSettings, settingText } from '@/lib/admin-settings';
import { getUser } from '@errand/api-client/server';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  // Middleware already gated this — resolve the user once here and share it
  // with the sidebar footer (props) and the header user menu (context).
  // The sidebar's two bottom links are settings, read here rather than in the
  // sidebar itself, which is a client component (owner decision 3).
  // The ops thresholds `admin_orders` flags an order against are read here, once,
  // and shared: the flag badge appears on four screens and inside a table whose
  // columns are a module constant, and a number written into that constant is a
  // number that goes wrong the day an admin moves the setting.
  const [user, contacts, thresholds] = await Promise.all([
    getUser(),
    readSettings(['admin.support_email', 'admin.feedback_email']),
    loadOrderThresholds(),
  ]);
  const admin: AdminUser = {
    name: user?.user_metadata?.display_name ?? 'Admin',
    phone: user?.phone ?? null,
    email: user?.email ?? null,
  };

  return (
    <AdminUserProvider user={admin}>
      <SidebarProvider>
        <AppSidebar
          user={admin}
          contacts={{
            supportEmail: settingText(contacts['admin.support_email']),
            feedbackEmail: settingText(contacts['admin.feedback_email']),
          }}
        />
        {/* `min-w-0`: the inset is a flex item beside the sidebar, and a flex
            item never shrinks below its content's width by default. A table
            wider than the content column therefore widened the whole page
            (/vendors was 1357px wide at 1280) instead of scrolling inside the
            Table block's own `overflow-x-auto` container, which is what that
            container is for. The block itself is unchanged. */}
        <SidebarInset className="min-w-0">
          <OrderThresholdsProvider value={thresholds}>{children}</OrderThresholdsProvider>
        </SidebarInset>
      </SidebarProvider>
    </AdminUserProvider>
  );
}
