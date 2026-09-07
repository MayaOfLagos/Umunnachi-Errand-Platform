const ROLE_LABEL: Record<string, string> = {
  admin: 'Admin',
  vendor_owner: 'Vendor',
  runner: 'Runner',
  customer: 'Customer',
};

/** `admin_wallet_recon.role` is the single highest role the wallet's owner holds. */
export function roleLabel(role: string | null | undefined): string {
  if (!role) return 'Customer';
  return ROLE_LABEL[role] ?? role;
}
