-- Fix RLS recursion between orders and diaspora_orders
-- ============================================================================
-- orders.orders_diaspora_payer_read subqueries diaspora_orders, and
-- diaspora_orders.diaspora_visible subqueried orders back:
--
--   orders policy → diaspora_orders → diaspora_orders policy → orders → ...
--
-- Postgres refuses at plan time: "infinite recursion detected in policy for
-- relation orders". It was masked while the admin views ran as owner
-- (bypassing RLS); 20260906000001 switched them to security_invoker and
-- surfaced it. It would equally have hit the first authenticated client
-- query on orders.
--
-- Break the cycle on the diaspora side. The payer IS the order's customer in
-- that flow, the recipient has no account, and vendors/runners see the order
-- through `orders`, not `diaspora_orders` — so payer-only loses nothing.
-- ============================================================================

drop policy if exists diaspora_visible on public.diaspora_orders;

create policy diaspora_visible on public.diaspora_orders
  for select using (payer_id = auth.uid());

-- diaspora_admin (for all using has_role(...,'admin')) is unchanged.
