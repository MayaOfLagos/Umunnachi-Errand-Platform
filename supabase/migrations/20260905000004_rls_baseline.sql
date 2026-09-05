-- RLS baseline
-- ============================================================================
-- Default-deny. Explicit allow policies per table. Additional policies for
-- orders/payments/runner_locations are added in later migrations.
-- ============================================================================

-- profiles: users can read + update their own profile. Admins can see all.
create policy profiles_self_read on public.profiles
  for select using (id = auth.uid());

create policy profiles_self_update on public.profiles
  for update using (id = auth.uid());

create policy profiles_admin_all on public.profiles
  for all using (public.has_role(auth.uid(), 'admin'));

-- user_roles: users can read their own roles; only admins mutate.
create policy user_roles_self_read on public.user_roles
  for select using (user_id = auth.uid());

create policy user_roles_admin_all on public.user_roles
  for all using (public.has_role(auth.uid(), 'admin'));

-- push_subscriptions: user manages their own subscriptions.
create policy push_subs_self_all on public.push_subscriptions
  for all using (user_id = auth.uid());

-- villages: publicly readable (they're just geographic reference data).
create policy villages_public_read on public.villages
  for select using (true);

create policy villages_admin_write on public.villages
  for all using (public.has_role(auth.uid(), 'admin'));

-- markets: publicly readable.
create policy markets_public_read on public.markets
  for select using (true);

create policy markets_admin_write on public.markets
  for all using (public.has_role(auth.uid(), 'admin'));
