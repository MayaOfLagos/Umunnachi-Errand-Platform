'use server';

/**
 * The six order mutations, plus the two reads their dialogs need. Shared by `/orders`
 * (row menu + Sheet), `/orders/[id]`, `/orders-all` and `/dispatch`, so they live here
 * rather than in one route's `_lib/actions.ts`.
 *
 * Every mutation goes through `adminAction` → an `admin_*` RPC, which writes its own
 * `audit_log` row. The RPCs raise snake_case codes (`order_not_cancellable`, …); they are
 * translated here into sentences an operator can act on.
 */
import { ActionError, adminAction, unwrap, type PostgrestLike } from '@/lib/actions';
import { EdgeFunctionError, invokeEdgeFunction } from '@/lib/edge';
import { parseTableSearchParams } from '@/lib/table-search-params';
import { loadOrders, ORDER_FACET_KEYS, ORDER_SORTABLE } from './queries';
import {
  parseAdminCancelPreview,
  parseAdminDisputePreview,
  type AdminCancelPreview,
  type AdminDisputePreview,
  type OrderItemRow,
  type OrderRow,
  type OrderTimelineRow,
} from './types';
import {
  addOrderNoteSchema,
  cancelOrderSchema,
  cancelPreviewSchema,
  disputePreviewSchema,
  exportAllOrdersSchema,
  markDisputedSchema,
  orderIdSchema,
  reassignRunnerSchema,
  redispatchOrderSchema,
  resolveDisputeSchema,
  EXPORT_ROW_CAP,
  type AddOrderNoteInput,
  type CancelOrderInput,
  type CancelPreviewInput,
  type DisputePreviewInput,
  type ExportAllOrdersInput,
  type MarkDisputedInput,
  type ReassignRunnerInput,
  type RedispatchOrderInput,
  type ResolveDisputeInput,
} from './order-schemas';

/** Paths that show an order and therefore go stale after any of these actions. */
function orderPaths(orderId: string): string[] {
  return ['/orders', '/orders-all', '/dispatch', `/orders/${orderId}`];
}

const RPC_MESSAGES: Record<string, string> = {
  order_not_found: 'That order no longer exists.',
  order_not_cancellable:
    'This order has already finished — delivered, cancelled or failed — so it cannot be cancelled.',
  already_disputed: 'This order is already marked as disputed.',
  not_disputed: 'This order is not disputed, so there is nothing to resolve.',
  bad_outcome: 'Choose whether the order counts as delivered or cancelled.',
  dispute_never_settled:
    'This order never went through delivery settlement, so marking it delivered would leave money unaccounted for. Resolve it as cancelled, with a refund if the customer is owed one.',
  runner_not_found: 'That runner is no longer on the fleet. Pick someone else.',
  runner_suspended: 'That runner is suspended. Pick someone else.',
  wrong_state: 'The order moved on since this page loaded. Refresh and try again.',
  // Fix-second R1 (20260916000011): a failed dispatch refunds the customer in full, so
  // the order cannot be sent out again.
  order_refunded:
    'The customer was refunded in full when no rider could be found, so this order cannot be sent out again. Ask them to place it again.',
  // Cancel-split build: a custom errand whose rider has already bought the goods.
  errand_already_bought:
    'The rider has already bought the goods with their own money, so this errand cannot be cancelled: a cancel would refund the customer and repay the rider nothing. Let the delivery finish, or settle it with the rider first.',
  note_required: 'Write the note before saving.',
  insufficient_funds: 'The wallet does not hold enough to cover that. Check the balance first.',
};

/**
 * `unwrap` with the RPC's own vocabulary translated. Anything unrecognised falls through
 * to `adminAction`'s generic Postgres handling.
 */
function unwrapOrder<T>(result: { data: T | null; error: PostgrestLike | null }): T {
  const code = result.error?.message?.trim();
  const friendly = code ? RPC_MESSAGES[code] : undefined;
  if (friendly) {
    throw new ActionError(friendly, code === 'order_not_found' ? 'not_found' : 'rejected');
  }
  return unwrap(result);
}

/**
 * Cancel with a refund. The percentage comes from `admin_settings.cancellation.refund_pct`
 * keyed by the pre-cancel stage unless the operator overrides it. Refunds only ever land
 * for an order that was actually paid.
 */
export const cancelOrder = adminAction(
  'order.cancel',
  async (sb, input: CancelOrderInput) =>
    unwrapOrder(
      await sb.rpc('admin_cancel_order', {
        _order_id: input.order_id,
        _reason: input.reason,
        ...(input.refund_pct == null ? {} : { _refund_pct: input.refund_pct }),
      }),
    ) as unknown as OrderRow,
  { schema: cancelOrderSchema, revalidate: (i) => orderPaths(i.order_id) },
);

/**
 * What `admin_cancel_order` would do to this order now, with this override — the same
 * shape as the customer's preview, from the same `order__cancel_split` the cancel pays
 * with (cancel-split build, `20260917000010`). The dialog renders this; nothing is
 * worked out in TypeScript. A read: no audit row, nothing revalidated.
 */
export const previewCancelOrder = adminAction(
  'order.cancel_preview',
  async (sb, input: CancelPreviewInput): Promise<AdminCancelPreview> => {
    const { data, error } = await sb.rpc('admin_cancel_preview', {
      _order_id: input.order_id,
      ...(input.refund_pct == null ? {} : { _refund_pct: input.refund_pct }),
    });
    if (error) throw error;
    return parseAdminCancelPreview(data);
  },
  { schema: cancelPreviewSchema },
);

/**
 * What resolving this dispute as cancelled would pay (admin-control K6). On an
 * order that never went through delivery settlement it runs the same
 * `order__cancel_split` that `admin_resolve_dispute` pays with, at the stage the
 * order was disputed from, with the admin's own figure applied — so the dialog
 * shows what will happen rather than recomputing it.
 */
export const previewResolveDispute = adminAction(
  'order.dispute_preview',
  async (sb, input: DisputePreviewInput): Promise<AdminDisputePreview> => {
    const { data, error } = await sb.rpc('admin_dispute_preview', {
      _order_id: input.order_id,
      _refund_kobo: input.refund_kobo,
    });
    if (error) throw error;
    return parseAdminDisputePreview(data);
  },
  { schema: disputePreviewSchema },
);

/** Park an order in `disputed` until someone resolves it. */
export const markOrderDisputed = adminAction(
  'order.mark_disputed',
  async (sb, input: MarkDisputedInput) =>
    unwrapOrder(
      await sb.rpc('admin_mark_disputed', { _order_id: input.order_id, _reason: input.reason }),
    ) as unknown as OrderRow,
  { schema: markDisputedSchema, revalidate: (i) => orderPaths(i.order_id) },
);

/** Close a dispute as delivered or cancelled, optionally refunding part of the total. */
export const resolveOrderDispute = adminAction(
  'order.resolve_dispute',
  async (sb, input: ResolveDisputeInput) =>
    unwrapOrder(
      await sb.rpc('admin_resolve_dispute', {
        _order_id: input.order_id,
        _outcome: input.outcome,
        _resolution: input.resolution,
        _refund_kobo: input.refund_kobo,
      }),
    ) as unknown as OrderRow,
  { schema: resolveDisputeSchema, revalidate: (i) => orderPaths(i.order_id) },
);

/** Append an admin note to the timeline (`order_events.note_added`). */
export const addOrderNote = adminAction(
  'order.add_note',
  async (sb, input: AddOrderNoteInput) =>
    unwrapOrder(
      await sb.rpc('admin_add_order_note', { _order_id: input.order_id, _note: input.note }),
    ) as unknown as OrderTimelineRow,
  { schema: addOrderNoteSchema, revalidate: (i) => orderPaths(i.order_id) },
);

/** Hand the order to a specific runner without going through dispatch. */
export const reassignRunner = adminAction(
  'order.reassign_runner',
  async (sb, input: ReassignRunnerInput) =>
    unwrapOrder(
      await sb.rpc('admin_reassign_runner', {
        _order_id: input.order_id,
        _runner_id: input.runner_id,
      }),
    ) as unknown as OrderRow,
  {
    schema: reassignRunnerSchema,
    revalidate: (i) => [...orderPaths(i.order_id), '/runners'],
  },
);

// ---------------------------------------------------------------------------
// Re-dispatch: RPC, then the edge function that actually offers the order out
// ---------------------------------------------------------------------------

export type DispatchState =
  'accepted' | 'no_runner' | 'running' | 'not_configured' | 'unreachable' | 'failed';

export interface RedispatchResult {
  order: OrderRow;
  /** What the `dispatch-order` edge function did after the order was reset. */
  state: DispatchState;
  /** One sentence for the toast. */
  message: string;
  runnerId: string | null;
}

interface DispatchFnResponse {
  ok?: boolean;
  runner_id?: string;
  attempt?: number;
  reason?: string;
  attempts?: number;
}

/**
 * The search can run for the offer TTL × every candidate × every radius, which is longer
 * than a page should wait. We give it this long, then tell the operator it is still
 * running — the order is already reset either way, and the monitor shows the attempts.
 */
const DISPATCH_TIMEOUT_MS = 25_000;

export const redispatchOrder = adminAction(
  'order.redispatch',
  async (sb, input: RedispatchOrderInput): Promise<RedispatchResult> => {
    const order = unwrapOrder(
      await sb.rpc('admin_redispatch_order', { _order_id: input.order_id }),
    ) as unknown as OrderRow;

    try {
      const response = await invokeEdgeFunction<DispatchFnResponse>(
        'dispatch-order',
        { order_id: input.order_id },
        { timeoutMs: DISPATCH_TIMEOUT_MS },
      );
      if (response?.ok) {
        return {
          order,
          state: 'accepted',
          message: 'A runner accepted the order.',
          runnerId: response.runner_id ?? null,
        };
      }
      return {
        order,
        state: 'no_runner',
        message: `Dispatch widened the search ${
          response?.attempts != null ? `${response.attempts} times` : 'as far as it goes'
        } and nobody accepted. The order is marked "No runner found".`,
        runnerId: null,
      };
    } catch (e) {
      if (e instanceof EdgeFunctionError) {
        if (e.code === 'not_configured') {
          return {
            order,
            state: 'not_configured',
            message:
              'The order is queued for pickup, but dispatch could not be started: this server has no Supabase service key configured.',
            runnerId: null,
          };
        }
        if (e.code === 'timeout') {
          return {
            order,
            state: 'running',
            message: 'Dispatch is still searching. Watch the dispatch monitor for the attempts.',
            runnerId: null,
          };
        }
        if (e.code === 'http' && e.status === 404) {
          return {
            order,
            state: 'unreachable',
            message:
              'The order is queued for pickup, but the dispatch-order function is not deployed on this project.',
            runnerId: null,
          };
        }
        return {
          order,
          state: e.code === 'network' ? 'unreachable' : 'failed',
          message: `The order is queued for pickup, but dispatch could not be started: ${e.message}`,
          runnerId: null,
        };
      }
      throw e;
    }
  },
  { schema: redispatchOrderSchema, revalidate: (i) => orderPaths(i.order_id) },
);

// ---------------------------------------------------------------------------
// Reads the dialogs need
// ---------------------------------------------------------------------------

export interface RunnerOption {
  /** `runners.user_id` — what `admin_reassign_runner` expects. */
  value: string;
  name: string | null;
  phone: string | null;
  status: string | null;
  rating: number | null;
  tripsToday: number | null;
  activeOrderRef: string | null;
  villageName: string | null;
}

/**
 * Runners the reassign dialog can offer. Suspended runners are left out — the RPC refuses
 * them — and anyone already on a delivery is kept but flagged, because an admin
 * reassigning a stuck order sometimes has to take a runner off another job.
 */
export const loadRunnerOptions = adminAction(
  'order.runner_options',
  async (sb): Promise<RunnerOption[]> => {
    const { data, error } = await sb
      .from('admin_runner_fleet')
      .select(
        'user_id, name, phone, status, rating_avg, trips_today, active_order_ref, village_name, is_suspended',
      )
      .neq('status', 'suspended')
      .order('status', { ascending: true })
      .order('name', { ascending: true })
      .limit(200);
    if (error) throw error;

    return (data ?? [])
      .filter((r) => r.user_id && !r.is_suspended)
      .map((r) => ({
        value: r.user_id as string,
        name: r.name,
        phone: r.phone,
        status: r.status,
        rating: r.rating_avg,
        tripsToday: r.trips_today,
        activeOrderRef: r.active_order_ref,
        villageName: r.village_name,
      }))
      .sort((a, b) => rank(a.status) - rank(b.status));
  },
);

function rank(status: string | null): number {
  if (status === 'online') return 0;
  if (status === 'on_delivery') return 1;
  if (status === 'break') return 2;
  return 3;
}

/**
 * Every order matching the current filters, not just the page on screen. Capped, because a
 * browser download of the whole 45-day history is not what anyone actually wants.
 */
export const exportAllOrders = adminAction(
  'order.export_all',
  async (_sb, input: ExportAllOrdersInput): Promise<OrderRow[]> => {
    const params = parseTableSearchParams(new URLSearchParams(input.query), {
      defaultSort: 'placed_at',
      defaultDir: 'desc',
      sortable: ORDER_SORTABLE,
      facetKeys: ORDER_FACET_KEYS,
    });
    const { rows, error } = await loadOrders(params, {
      activeOnly: input.activeOnly,
      limit: EXPORT_ROW_CAP,
    });
    if (error) throw new ActionError(error);
    return rows;
  },
  { schema: exportAllOrdersSchema },
);

export interface OrderSheetDetail {
  items: OrderItemRow[];
  /** Newest first, at most five — the row Sheet is a peek, not the timeline. */
  events: OrderTimelineRow[];
}

/**
 * Items and the last few events for one order, loaded when its row Sheet opens rather than
 * for all twenty rows behind it.
 */
export const loadOrderSheetDetail = adminAction(
  'order.sheet_detail',
  async (sb, input: { id: string }): Promise<OrderSheetDetail> => {
    const [itemsRes, eventsRes] = await Promise.all([
      sb
        .from('order_items')
        .select('*')
        .eq('order_id', input.id)
        .order('created_at', { ascending: true })
        .limit(20),
      sb
        .from('admin_order_timeline')
        .select('*')
        .eq('order_id', input.id)
        .order('created_at', { ascending: false })
        .limit(5),
    ]);
    if (itemsRes.error) throw itemsRes.error;
    if (eventsRes.error) throw eventsRes.error;
    return {
      items: (itemsRes.data ?? []) as OrderItemRow[],
      events: (eventsRes.data ?? []) as OrderTimelineRow[],
    };
  },
  { schema: orderIdSchema },
);
