-- Enum additions for the admin console
-- ============================================================================
-- Postgres cannot use a freshly added enum value inside the transaction that
-- added it, so every new value lives in this file, which runs before the
-- admin views/RPC migrations that reference them.
--
--   order_status.cancelled_by_admin      admin force-cancel (admin_cancel_order)
--   order_event_type.cancelled_by_admin  timeline event for the above
--   order_event_type.dispute_resolved    admin_resolve_dispute
--   order_event_type.runner_reassigned   admin_reassign_runner
--   order_event_type.redispatched        admin_redispatch_order
--   tx_type.earning                      vendor / runner credit for a delivered
--                                        order ("payout" is the withdrawal)
-- ============================================================================

alter type public.order_status add value if not exists 'cancelled_by_admin';

alter type public.order_event_type add value if not exists 'cancelled_by_admin';
alter type public.order_event_type add value if not exists 'dispute_resolved';
alter type public.order_event_type add value if not exists 'runner_reassigned';
alter type public.order_event_type add value if not exists 'redispatched';

alter type public.tx_type add value if not exists 'earning';
