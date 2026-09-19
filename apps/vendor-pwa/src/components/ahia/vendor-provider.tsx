'use client';

/**
 * Shell context: the signed-in owner, their stall, entitlements and the few counts
 * the chrome shows. Resolved once in `app/(vendor)/layout.tsx` and read anywhere with
 * `useVendorShell()`. The stall's open state lives here so the top-bar pill and the
 * market-day hero flip together (optimistically) when the vendor opens or closes.
 */
import * as React from 'react';
import type { Entitlements } from '@/lib/entitlements';
import type { SupportLinks } from '@/lib/support';
import type { PlatformSettings } from '@/lib/settings-shape';

export interface ShellUser {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
}

export interface ShellVendor {
  id: string;
  name: string;
  displayName: string;
  status: 'open' | 'closed' | 'suspended' | 'pending_review';
  isOpen: boolean;
  isVerified: boolean;
  category: string;
  logoUrl: string | null;
}

export interface ShellAttendance {
  action: 'open' | 'close';
  at: string;
  actorName: string | null;
}

export interface VendorShellInput {
  user: ShellUser;
  vendor: ShellVendor;
  entitlements: Entitlements | null;
  counts: { pendingOrders: number; unreadNotifications: number };
  lastAttendance: ShellAttendance | null;
  /** Errand support's channels from the `support.*` settings; a null channel is not drawn. */
  support: SupportLinks;
  /**
   * The admin's own settings this app's copy depends on — the KYC turnaround
   * promise, the feature universe and the two lock lists. Read once in the
   * layout so no component reaches for a key of its own (W4, W6).
   */
  platform: PlatformSettings;
  /** The `/kit` demo: shell actions act locally instead of calling the server. */
  mock?: boolean;
}

export interface VendorShellValue extends VendorShellInput {
  setIsOpen: (open: boolean) => void;
  setLastAttendance: (a: ShellAttendance | null) => void;
}

const VendorShellContext = React.createContext<VendorShellValue | null>(null);

export function VendorProvider({
  value,
  children,
}: {
  value: VendorShellInput;
  children: React.ReactNode;
}) {
  const [isOpen, setIsOpen] = React.useState(value.vendor.isOpen);
  const [lastAttendance, setLastAttendance] = React.useState(value.lastAttendance);

  // Adopt the server's truth after a refresh (router.refresh() re-renders the layout).
  const serverOpen = value.vendor.isOpen;
  React.useEffect(() => setIsOpen(serverOpen), [serverOpen]);
  const serverAttendance = value.lastAttendance;
  React.useEffect(() => setLastAttendance(serverAttendance), [serverAttendance]);

  const ctx = React.useMemo<VendorShellValue>(
    () => ({
      ...value,
      vendor: { ...value.vendor, isOpen },
      lastAttendance,
      setIsOpen,
      setLastAttendance,
    }),
    [value, isOpen, lastAttendance],
  );

  return <VendorShellContext.Provider value={ctx}>{children}</VendorShellContext.Provider>;
}

export function useVendorShell(): VendorShellValue {
  const ctx = React.useContext(VendorShellContext);
  if (!ctx) {
    throw new Error(
      'useVendorShell() must be rendered inside <VendorProvider> — see app/(vendor)/layout.tsx',
    );
  }
  return ctx;
}

/** Same as `useVendorShell` but null outside the shell (login, unauthorized). */
export function useOptionalVendorShell(): VendorShellValue | null {
  return React.useContext(VendorShellContext);
}
