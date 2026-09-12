/**
 * The cart.
 *
 * It is localStorage, keyed per vendor, and it is deliberately **not** a table
 * (checkout contract §3.2). A cart table would buy cross-device sync and cost a
 * whole synchronisation problem — merge rules, conflict resolution, a write on
 * every tap of a quantity stepper — that a one-phone-per-customer market does
 * not need.
 *
 * Two rules follow from that, and neither is optional:
 *
 * 1. **It can always come back empty.** A private window, cleared site data, a
 *    different phone, Safari evicting storage, a browser that throws on the
 *    accessor itself. Every read and write here is wrapped, every read
 *    validates the shape it got back, and a cart that fails to parse is treated
 *    as an empty one rather than as an error. The page renders correctly when
 *    it is empty, because that is the normal case, not the sad path.
 *
 * 2. **It never stores a price.** A line is a `menu_item_id`, a quantity and a
 *    note. Names and prices are read from the database when the cart is
 *    rendered, and the *real* price is the one `place_order` gets from
 *    `quote_order_pricing` at checkout. A cart left open overnight while the
 *    vendor raises a price must not be able to buy at yesterday's number, and
 *    the only way to guarantee that is to have nowhere to keep yesterday's
 *    number.
 *
 * Keyed per vendor because an order belongs to one vendor: `orders.vendor_id`
 * is a single column, and `order__validate_cart` refuses items that do not
 * belong to the vendor being ordered from. Two vendors therefore means two
 * carts, not one cart that has to be split at checkout.
 */

const PREFIX = 'errand.cart.v1.';
const MAX_QTY = 40;
const MAX_LINES = 40;

export interface CartLine {
  menuItemId: string;
  qty: number;
  note?: string;
}

export interface Cart {
  vendorId: string;
  lines: CartLine[];
  /** Free text the customer wants the vendor to read. Not a price, not an id. */
  noteForVendor?: string;
  updatedAt: string;
}

export interface CartSummary {
  vendorId: string;
  lineCount: number;
  itemCount: number;
  updatedAt: string;
}

/* -------------------------------------------------------------------------- */
/* storage                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * `window.localStorage` itself can throw — a browser set to block site data
 * raises on the *accessor*, before any method is called — so even reaching for
 * it needs a guard. Returns null rather than throwing, and every caller below
 * treats null as "there is no cart", which is a state the UI already handles.
 */
function storage(): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function keyFor(vendorId: string): string {
  return `${PREFIX}${vendorId}`;
}

/** Anything that is not a cart we recognise is an empty cart, never an error. */
function parse(raw: string | null, vendorId: string): Cart | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object') return null;
    const obj = value as Record<string, unknown>;
    if (!Array.isArray(obj.lines)) return null;

    const lines: CartLine[] = [];
    for (const entry of obj.lines) {
      if (!entry || typeof entry !== 'object') continue;
      const line = entry as Record<string, unknown>;
      const menuItemId = typeof line.menuItemId === 'string' ? line.menuItemId.trim() : '';
      const qty = typeof line.qty === 'number' ? Math.floor(line.qty) : 0;
      if (!menuItemId || qty <= 0) continue;
      const note = typeof line.note === 'string' ? line.note.trim().slice(0, 200) : '';
      lines.push({
        menuItemId,
        qty: Math.min(qty, MAX_QTY),
        ...(note ? { note } : {}),
      });
    }
    if (lines.length === 0) return null;

    const noteForVendor =
      typeof obj.noteForVendor === 'string' ? obj.noteForVendor.trim().slice(0, 500) : '';

    return {
      vendorId,
      lines: lines.slice(0, MAX_LINES),
      ...(noteForVendor ? { noteForVendor } : {}),
      updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date(0).toISOString(),
    };
  } catch {
    return null;
  }
}

function write(cart: Cart): void {
  const store = storage();
  if (!store) return;
  try {
    if (cart.lines.length === 0) {
      store.removeItem(keyFor(cart.vendorId));
    } else {
      store.setItem(keyFor(cart.vendorId), JSON.stringify(cart));
    }
  } catch {
    // Quota, a private window, storage disabled mid-session. The customer keeps
    // the cart they can see in React state for this page view; it simply will
    // not survive a reload. Losing a cart is recoverable. Throwing here, in the
    // middle of a tap on a quantity stepper, is not.
  }
  notify();
}

/* -------------------------------------------------------------------------- */
/* reads                                                                      */
/* -------------------------------------------------------------------------- */

export function readCart(vendorId: string): Cart | null {
  const store = storage();
  if (!store || !vendorId) return null;
  try {
    return parse(store.getItem(keyFor(vendorId)), vendorId);
  } catch {
    return null;
  }
}

/**
 * Every vendor the customer has a cart with, newest first.
 *
 * Read by scanning the keyspace rather than by keeping an index alongside it: an
 * index is a second thing that can be wrong, and there is no repair path for a
 * disagreement between the two. The keys ARE the index.
 */
export function readAllCarts(): Cart[] {
  const store = storage();
  if (!store) return [];
  const carts: Cart[] = [];
  try {
    for (let i = 0; i < store.length; i += 1) {
      const key = store.key(i);
      if (!key || !key.startsWith(PREFIX)) continue;
      const vendorId = key.slice(PREFIX.length);
      const cart = parse(store.getItem(key), vendorId);
      if (cart) carts.push(cart);
    }
  } catch {
    return carts;
  }
  return carts.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function summarise(cart: Cart): CartSummary {
  return {
    vendorId: cart.vendorId,
    lineCount: cart.lines.length,
    itemCount: cart.lines.reduce((n, l) => n + l.qty, 0),
    updatedAt: cart.updatedAt,
  };
}

/** Total items across every vendor — the number on the cart tab. */
export function totalItemCount(): number {
  return readAllCarts().reduce((n, c) => n + c.lines.reduce((m, l) => m + l.qty, 0), 0);
}

/* -------------------------------------------------------------------------- */
/* writes                                                                     */
/* -------------------------------------------------------------------------- */

function touch(vendorId: string, lines: CartLine[], noteForVendor?: string): Cart {
  return {
    vendorId,
    lines,
    ...(noteForVendor ? { noteForVendor } : {}),
    updatedAt: new Date().toISOString(),
  };
}

/** Add to the vendor's cart, or bump the quantity if the item is already in it. */
export function addItem(vendorId: string, menuItemId: string, qty = 1, note?: string): Cart {
  const current = readCart(vendorId);
  const lines = current ? [...current.lines] : [];
  const at = lines.findIndex((l) => l.menuItemId === menuItemId);
  if (at >= 0) {
    const existing = lines[at]!;
    lines[at] = {
      ...existing,
      qty: Math.min(existing.qty + qty, MAX_QTY),
      ...(note !== undefined ? { note } : {}),
    };
  } else if (lines.length < MAX_LINES) {
    lines.push({ menuItemId, qty: Math.min(Math.max(1, qty), MAX_QTY), ...(note ? { note } : {}) });
  }
  const next = touch(vendorId, lines, current?.noteForVendor);
  write(next);
  return next;
}

/** Set an exact quantity. `0` removes the line; the last line removes the cart. */
export function setQty(vendorId: string, menuItemId: string, qty: number): Cart | null {
  const current = readCart(vendorId);
  if (!current) return null;
  const lines =
    qty <= 0
      ? current.lines.filter((l) => l.menuItemId !== menuItemId)
      : current.lines.map((l) =>
          l.menuItemId === menuItemId ? { ...l, qty: Math.min(Math.floor(qty), MAX_QTY) } : l,
        );
  const next = touch(vendorId, lines, current.noteForVendor);
  write(next);
  return next.lines.length ? next : null;
}

export function setNoteForVendor(vendorId: string, note: string): Cart | null {
  const current = readCart(vendorId);
  if (!current) return null;
  const next = touch(vendorId, current.lines, note.trim().slice(0, 500));
  write(next);
  return next;
}

/**
 * Drop the whole cart. Called after `place_order` succeeds — and only then,
 * because a cart cleared before the order is real is a cart the customer cannot
 * get back if payment fails.
 */
export function clearCart(vendorId: string): void {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(keyFor(vendorId));
  } catch {
    // nothing to do; see write()
  }
  notify();
}

/**
 * Remove lines the database no longer has, and return what was dropped so the
 * page can say so. An item pulled from a menu overnight would otherwise sit in
 * the cart as a line that `order__validate_cart` will refuse at checkout, and
 * the customer would meet it as "something went wrong" on the Place order
 * button rather than as a sentence on the cart page.
 */
export function reconcile(vendorId: string, availableIds: readonly string[]): CartLine[] {
  const current = readCart(vendorId);
  if (!current) return [];
  const available = new Set(availableIds);
  const kept = current.lines.filter((l) => available.has(l.menuItemId));
  const dropped = current.lines.filter((l) => !available.has(l.menuItemId));
  if (dropped.length === 0) return [];
  write(touch(vendorId, kept, current.noteForVendor));
  return dropped;
}

/* -------------------------------------------------------------------------- */
/* subscription — so two tabs and the cart badge agree                        */
/* -------------------------------------------------------------------------- */

type Listener = () => void;
const listeners = new Set<Listener>();

function notify(): void {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // one bad subscriber must not stop the others
    }
  }
}

/**
 * `useSyncExternalStore`'s subscribe. Listens to this tab's own writes and to
 * the browser's `storage` event, which is how the *other* tab's writes arrive —
 * the same customer with the cart open twice should not see two different
 * carts.
 */
export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (!e.key || e.key.startsWith(PREFIX)) listener();
  };
  try {
    window.addEventListener('storage', onStorage);
  } catch {
    // no window (or a browser that refuses the listener) — this tab's own
    // writes still notify through `listeners`.
  }
  return () => {
    listeners.delete(listener);
    try {
      window.removeEventListener('storage', onStorage);
    } catch {
      // nothing to remove
    }
  };
}
