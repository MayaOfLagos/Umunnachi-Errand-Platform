import type { Route } from 'next';

/**
 * Where an `audit_log` (or referral/notification) entity points, when we know a page for
 * it. Some target routes are owned by other agents and may not exist yet — every href is
 * cast to `Route` per the typedRoutes convention.
 */
export function entityHref(
  entityType: string | null | undefined,
  entityId: string | null | undefined,
): Route | null {
  if (!entityType) return null;
  switch (entityType) {
    case 'order':
      return entityId ? (`/orders/${entityId}` as Route) : null;
    case 'vendor':
      return entityId ? (`/vendors/${entityId}` as Route) : null;
    case 'runner':
      return entityId ? (`/runners/${entityId}` as Route) : null;
    // `admin_set_user_banned` audits entity_type 'user' — the closest page today is
    // /customers; the affected user may in fact be a runner or vendor too.
    case 'user':
      return entityId ? (`/customers/${entityId}` as Route) : null;
    case 'category':
      return '/categories' as Route;
    case 'menu_item':
      return '/menu' as Route;
    case 'announcement':
      return '/announcements' as Route;
    case 'referral':
      return '/referrals' as Route;
    case 'notification':
      return '/notifications' as Route;
    case 'admin_settings':
    case 'admin_settings_pending':
    case 'feature_flag':
      return '/settings' as Route;
    case 'payout':
      return '/payouts' as Route;
    case 'wallet':
    case 'wallet_recon_run':
      return '/wallet-recon' as Route;
    default:
      return null;
  }
}

/** Short id for a mono badge: `a1b2c3d4…`. */
export function shortId(id: string | null | undefined): string {
  if (!id) return '—';
  return id.length > 8 ? `${id.slice(0, 8)}…` : id;
}
