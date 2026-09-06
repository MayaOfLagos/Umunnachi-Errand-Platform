'use client';

import { createContext, useContext, type ReactNode } from 'react';

export interface AdminUser {
  name: string;
  email: string | null;
  phone: string | null;
}

const AdminUserContext = createContext<AdminUser | null>(null);

// The (admin) layout resolves the signed-in admin once (it already does, for
// the sidebar footer) and publishes it here, so header widgets that need the
// user don't each re-hit Supabase auth on every page render.
export function AdminUserProvider({ user, children }: { user: AdminUser; children: ReactNode }) {
  return <AdminUserContext.Provider value={user}>{children}</AdminUserContext.Provider>;
}

export function useAdminUser(): AdminUser {
  const user = useContext(AdminUserContext);
  if (!user) {
    throw new Error(
      'useAdminUser() must be rendered inside <AdminUserProvider> — see app/(admin)/layout.tsx',
    );
  }
  return user;
}
