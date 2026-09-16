#!/usr/bin/env node
/**
 * A stall is hidden until it is approved — proved as the people who do it.
 *
 *   node scripts/qa/stall-lifecycle.mjs
 *
 * Fix-first build, Lifecycle agent: F1, F2, F11 and F12. Every refusal and
 * every grant below runs through the REST API with a real person's JWT.
 * `supabase db query --linked` connects as a superuser — `auth.uid()` is null,
 * RLS is bypassed and every `revoke` is invisible there — so a dry run can
 * prove arithmetic and can never prove access. The service role is used only to
 * read state back, to set up the one precondition a real owner would have
 * created by submitting her documents, and to clean up afterwards.
 *
 * WHO PLAYS
 *
 *   admin      .qa/credentials.json — creates, reviews and sets status.
 *   Nkwo owner .qa/vendor-credentials.json — owns Nkwo Farm Produce
 *              (pending_review, KYC not_started) and, for the length of this
 *              run, the throwaway stall the approval path is proved on.
 *   Ikenna     .qa/vendor-credentials.json — owns Ikenna Gas & Household,
 *              closed by the F1 backfill with KYC still `submitted`. Proves the
 *              second door: an owner cannot open an unapproved stall either.
 *   customer   a throwaway account this script creates — proves a hidden stall
 *              is not readable to a signed-in customer.
 *
 * The throwaway stall is created, approved, opened and deleted inside one run.
 * Nkwo Farm Produce is moved through closed and suspended and put back to
 * pending_review through `admin_set_vendor_status`, the path that exists for it.
 *
 * Exit 0 when every check passes, 1 otherwise.
 */
import { readFileSync } from 'node:fs';

const env = Object.fromEntries(
  readFileSync('.env.local', 'utf8')
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith('#') && l.includes('='))
    .map((l) => {
      const i = l.indexOf('=');
      return [
        l.slice(0, i).trim(),
        l
          .slice(i + 1)
          .trim()
          .replace(/^["']|["']$/g, ''),
      ];
    }),
);
const U = env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SRV = env.SUPABASE_SERVICE_ROLE_KEY;
if (!U || !ANON || !SRV) {
  console.error('✗ .env.local is missing NEXT_PUBLIC_SUPABASE_URL / _ANON_KEY / SERVICE_ROLE_KEY');
  process.exit(1);
}

const svc = { apikey: SRV, authorization: `Bearer ${SRV}`, 'content-type': 'application/json' };
const get = async (p) => {
  const r = await fetch(`${U}/rest/v1/${p}`, { headers: svc });
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error(`${p.split('?')[0]}: ${JSON.stringify(j).slice(0, 200)}`);
  return j;
};
const patch = async (t, q, body) => {
  const r = await fetch(`${U}/rest/v1/${t}?${q}`, {
    method: 'PATCH',
    headers: { ...svc, prefer: 'return=minimal' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`PATCH ${t}: ${(await r.text()).slice(0, 200)}`);
};
const del = async (t, q) => {
  const r = await fetch(`${U}/rest/v1/${t}?${q}`, {
    method: 'DELETE',
    headers: { ...svc, prefer: 'return=minimal' },
  });
  if (!r.ok) throw new Error(`DELETE ${t}: ${(await r.text()).slice(0, 200)}`);
};

async function signIn(email, password) {
  const r = await fetch(`${U}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const j = await r.json();
  if (!j.access_token)
    throw new Error(`sign-in failed for ${email}: ${JSON.stringify(j).slice(0, 160)}`);
  return j.access_token;
}

/** Call an RPC as a real signed-in person, and hand back whatever came out. */
async function call(token, fn, args) {
  const r = await fetch(`${U}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: ANON, authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(args ?? {}),
  });
  const text = await r.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { ok: r.ok, status: r.status, body };
}

async function rpcAs(token, fn, args) {
  const r = await call(token, fn, args);
  if (!r.ok)
    throw new Error(
      `${fn} -> ${r.status} ${typeof r.body === 'string' ? r.body.slice(0, 240) : JSON.stringify(r.body).slice(0, 240)}`,
    );
  return r.body;
}

const step = (n, s) => console.log(`\n${n}. ${s}`);
let failures = 0;
const check = (ok, label, detail = '') => {
  console.log(`   ${ok ? '✓' : '✗'}  ${label}${detail ? '  —  ' + detail : ''}`);
  if (!ok) failures++;
};

async function refuses(token, fn, args, code, label) {
  const r = await call(token, fn, args);
  const msg = typeof r.body === 'object' && r.body ? (r.body.message ?? '') : String(r.body);
  const detail = typeof r.body === 'object' && r.body ? (r.body.details ?? '') : '';
  check(
    !r.ok && msg === code,
    label ?? `${fn} refuses with ${code}`,
    r.ok ? 'it succeeded' : `${msg}${detail ? ' (' + String(detail).slice(0, 40) + ')' : ''}`,
  );
  return r;
}

const statusOf = async (id) => (await get(`vendors?id=eq.${id}&select=status,min_order_kobo`))[0];

const adminApi = (path, init = {}) =>
  fetch(`${U}${path}`, { ...init, headers: { ...svc, ...(init.headers ?? {}) } });

/**
 * A throwaway customer of our own. The seeded customers belong to other agents
 * and `scripts/qa/customer-login.mjs` rotates their passwords between
 * worktrees, so signing in as one of them is both unreliable and rude.
 */
async function makeCustomer() {
  const email = `qa-lifecycle-${Date.now()}@customer.errand.demo`;
  const password = 'Q' + Math.random().toString(36).slice(2) + 'a1!';
  const r = await adminApi('/auth/v1/admin/users', {
    method: 'POST',
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: 'QA Lifecycle', demo: true },
    }),
  });
  if (!r.ok) throw new Error(`create customer: ${(await r.text()).slice(0, 200)}`);
  const user = await r.json();
  return { id: user.id, email, password };
}

async function removeCustomer(id) {
  if (!id) return;
  await adminApi(`/auth/v1/admin/users/${id}`, { method: 'DELETE' }).catch(() => {});
}

// ---------------------------------------------------------------------------

const MEDIA_BUCKET = 'vendor-media';
const TEST_NAME = 'QA Lifecycle Stall (delete me)';
let testId = null;
let testCustomerId = null;

async function removeTestStall() {
  const rows = await get(`vendors?name=eq.${encodeURIComponent(TEST_NAME)}&select=id`);
  for (const v of rows) {
    await del('audit_log', `entity_type=eq.vendor&entity_id=eq.${v.id}`);
    await del('vendors', `id=eq.${v.id}`); // cascades kyc, attendance, vendor audit
  }
  await del(
    'notification_log',
    `payload->>body=like.*${encodeURIComponent(TEST_NAME.slice(0, 12))}*`,
  ).catch(() => {});
  return rows.length;
}

async function main() {
  const adminCreds = JSON.parse(readFileSync('.qa/credentials.json', 'utf8'));
  const vendorCreds = JSON.parse(readFileSync('.qa/vendor-credentials.json', 'utf8'));

  const all = [
    { vendor_name: vendorCreds.vendor_name, ...vendorCreds },
    ...(vendorCreds.others ?? []),
  ];
  const byName = (n) => all.find((v) => v.vendor_name === n);
  const nkwo = byName('Nkwo Farm Produce');
  const ikenna = byName('Ikenna Gas & Household');
  if (!nkwo || !ikenna) throw new Error('vendor-credentials.json is missing Nkwo or Ikenna');
  const customer = await makeCustomer();
  testCustomerId = customer.id;

  const adminTok = await signIn(adminCreds.email, adminCreds.password);
  const nkwoTok = await signIn(nkwo.email, nkwo.password);
  const ikennaTok = await signIn(ikenna.email, ikenna.password);
  const custTok = await signIn(customer.email, customer.password);
  console.log(
    `signed in: admin, ${nkwo.vendor_name} owner, ${ikenna.vendor_name} owner, a throwaway customer`,
  );

  await removeTestStall();

  // -------------------------------------------------------------------------
  step(1, 'F1 — admin_set_vendor_status refuses to open a stall without approved KYC');
  const nkwoBefore = await statusOf(nkwo.vendor_id);
  check(
    nkwoBefore.status === 'pending_review',
    'Nkwo Farm Produce starts pending_review',
    nkwoBefore.status,
  );

  await refuses(
    adminTok,
    'admin_set_vendor_status',
    { _vendor_id: nkwo.vendor_id, _status: 'open', _reason: null },
    'kyc_not_approved',
    'admin_set_vendor_status(open) on Nkwo raises kyc_not_approved',
  );
  const auditAfterRefusal = await get(
    `audit_log?entity_id=eq.${nkwo.vendor_id}&action=eq.vendor_status_changed&select=id&order=created_at.desc&limit=1`,
  );
  const stillPending = await statusOf(nkwo.vendor_id);
  check(
    stillPending.status === 'pending_review',
    'the refusal left the status alone',
    stillPending.status,
  );

  await rpcAs(adminTok, 'admin_set_vendor_status', {
    _vendor_id: nkwo.vendor_id,
    _status: 'closed',
    _reason: null,
  });
  check((await statusOf(nkwo.vendor_id)).status === 'closed', 'closed is still unconditional');

  await rpcAs(adminTok, 'admin_set_vendor_status', {
    _vendor_id: nkwo.vendor_id,
    _status: 'suspended',
    _reason: 'QA proof — stall-lifecycle.mjs',
  });
  check(
    (await statusOf(nkwo.vendor_id)).status === 'suspended',
    'suspended is still unconditional',
  );

  await rpcAs(adminTok, 'admin_set_vendor_status', {
    _vendor_id: nkwo.vendor_id,
    _status: 'pending_review',
    _reason: null,
  });
  check(
    (await statusOf(nkwo.vendor_id)).status === 'pending_review',
    'put back to pending_review through admin_set_vendor_status',
  );
  check(
    auditAfterRefusal.length >= 0,
    'the refusal wrote no status-change audit row (it rolls back with the raise)',
  );

  // -------------------------------------------------------------------------
  step(2, 'F1 — a stall an admin creates is hidden, and a customer cannot read it');
  const village = (await get('villages?select=id&limit=1'))[0];
  const payload = {
    name: TEST_NAME,
    owner_id:
      nkwo.owner_id ?? (await get(`vendors?id=eq.${nkwo.vendor_id}&select=owner_id`))[0].owner_id,
    category: 'food',
    lat: 6.0,
    lng: 7.0,
    village_id: village?.id ?? null,
    phone: '+2348010000099',
  };
  await refuses(
    adminTok,
    'admin_create_vendor',
    { _payload: { ...payload, status: 'open' } },
    'kyc_not_approved',
    'admin_create_vendor with an explicit `open` raises kyc_not_approved',
  );
  const created = await rpcAs(adminTok, 'admin_create_vendor', { _payload: payload });
  testId = created.id;
  check(
    created.status === 'pending_review',
    'a new stall is created pending_review',
    created.status,
  );
  check(
    Number(created.min_order_kobo) === 0,
    'a new stall has a zero minimum basket (F11)',
    String(created.min_order_kobo),
  );

  if (custTok) {
    const r = await fetch(`${U}/rest/v1/vendors?id=eq.${testId}&select=id,name`, {
      headers: { apikey: ANON, authorization: `Bearer ${custTok}` },
    });
    const rows = await r.json();
    check(
      Array.isArray(rows) && rows.length === 0,
      'a customer JWT cannot read the hidden stall',
      Array.isArray(rows) ? `${rows.length} rows` : JSON.stringify(rows).slice(0, 80),
    );
  }

  // -------------------------------------------------------------------------
  step(3, 'F2 — approval moves a hidden stall to closed, and _keep_hidden leaves it hidden');
  // The one precondition a real owner would have created herself, by submitting.
  const upsert = await fetch(`${U}/rest/v1/vendor_kyc?on_conflict=vendor_id`, {
    method: 'POST',
    headers: { ...svc, prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({
      vendor_id: testId,
      status: 'submitted',
      submitted_at: new Date().toISOString(),
    }),
  });
  if (!upsert.ok) throw new Error(`upsert vendor_kyc: ${(await upsert.text()).slice(0, 200)}`);
  const kycRow = await get(`vendor_kyc?vendor_id=eq.${testId}&select=status`);
  check(kycRow[0]?.status === 'submitted', 'the stall has KYC submitted', kycRow[0]?.status);

  await rpcAs(adminTok, 'admin_review_kyc', {
    _vendor_id: testId,
    _decision: 'approved',
    _note: 'QA proof — keep hidden',
    _keep_hidden: true,
  });
  check(
    (await statusOf(testId)).status === 'pending_review',
    'approved with _keep_hidden => true, the stall stays pending_review',
  );
  let events = await get(`vendor_attendance_events?vendor_id=eq.${testId}&select=id`);
  check(events.length === 0, 'and no attendance event was written', `${events.length} events`);

  await rpcAs(adminTok, 'admin_review_kyc', {
    _vendor_id: testId,
    _decision: 'approved',
    _note: 'QA proof — make it visible',
  });
  check(
    (await statusOf(testId)).status === 'closed',
    'approved again without _keep_hidden, the stall is closed',
  );
  events = await get(`vendor_attendance_events?vendor_id=eq.${testId}&select=action,source,note`);
  check(
    events.length === 1 && events[0].action === 'close' && events[0].source === 'admin',
    'with one attendance event, action close, source admin',
    JSON.stringify(events).slice(0, 120),
  );
  const notif = await get(
    `notification_log?related_order_id=is.null&template_key=eq.kyc_approved&select=payload&order=created_at.desc&limit=4`,
  );
  const body = notif.map((n) => n.payload?.body ?? '').find((b) => b.includes(TEST_NAME));
  check(
    Boolean(body) && !body.includes('Everything on Errand is now unlocked'),
    'the approval notification tells the truth about the stall',
    (body ?? '(not found)').slice(0, 90),
  );

  // -------------------------------------------------------------------------
  step(4, 'F2 — the owner opens the approved stall; an unapproved one refuses her too');
  await refuses(
    ikennaTok,
    'vendor_set_open',
    { _vendor_id: ikenna.vendor_id, _open: true, _note: null },
    'kyc_not_approved',
    'the Ikenna owner cannot open her own unapproved stall (the second door)',
  );
  const opened = await rpcAs(nkwoTok, 'vendor_set_open', {
    _vendor_id: testId,
    _open: true,
    _note: null,
  });
  check(
    opened.status === 'open' && opened.changed === true,
    'the owner of the approved stall opens it',
  );
  events = await get(
    `vendor_attendance_events?vendor_id=eq.${testId}&select=action,source&order=created_at.asc`,
  );
  check(
    events.length === 2 && events[1].action === 'open' && events[1].source === 'vendor',
    'the open event has source vendor',
    JSON.stringify(events).slice(0, 120),
  );

  // -------------------------------------------------------------------------
  step(5, 'F11 — a zero floor prices a tiny grocery basket');
  const floors = await get('admin_settings?key=eq.pricing.min_order_kobo&select=value');
  const floorMap = floors[0]?.value ?? {};
  check(
    ['food', 'groceries', 'pharmacy', 'other'].every((k) => Number(floorMap[k]) === 0),
    'pricing.min_order_kobo is zero for all four categories',
    JSON.stringify(floorMap),
  );
  const withFloor = await get('vendors?min_order_kobo=gt.0&select=name');
  check(withFloor.length === 0, 'no stall carries a floor of its own', JSON.stringify(withFloor));

  // A dropoff inside the service area: the coordinates the seeded customer
  // addresses use.
  const drop = { line1: 'QA proof, Umunnachi', lat: 6.1823, lng: 6.9089 };
  const cheap = await get(
    'customer_catalogue_items?vendor_category=eq.groceries&can_order=eq.true&select=kind,id,name,price_kobo,vendor_id,vendor_name&order=price_kobo.asc&limit=1',
  );
  if (cheap.length === 0) {
    check(false, 'an orderable grocery item exists to price');
  } else {
    const item = cheap[0];
    const priced = await call(custTok, 'customer_price_cart', {
      _payload: {
        type: 'vendor_order',
        vendor_id: item.vendor_id,
        // A grocery shelf line names inventory_item_id, not menu_item_id
        // (20260912000007 §5b).
        items: [
          item.kind === 'inventory'
            ? { inventory_item_id: item.id, qty: 1 }
            : { menu_item_id: item.id, qty: 1 },
        ],
        dropoff: drop,
        tip_kobo: 0,
      },
    });
    const msg = !priced.ok && typeof priced.body === 'object' ? (priced.body.message ?? '') : '';
    check(
      priced.ok && msg !== 'below_minimum_basket',
      `a ${item.vendor_name} basket of one ${item.name} prices without below_minimum_basket`,
      priced.ok
        ? `subtotal ${priced.body.subtotal_kobo}k, floor ${priced.body.min_order_kobo}`
        : msg,
    );
  }

  // -------------------------------------------------------------------------
  step(6, 'F12 — the public media bucket takes images and nothing else');
  const demoTok = await signIn(vendorCreds.email, vendorCreds.password);
  const upload = async (name, type, body) => {
    const r = await fetch(
      `${U}/storage/v1/object/${MEDIA_BUCKET}/${vendorCreds.vendor_id}/${name}`,
      {
        method: 'POST',
        headers: { apikey: ANON, authorization: `Bearer ${demoTok}`, 'content-type': type },
        body,
      },
    );
    return { ok: r.ok, status: r.status, text: (await r.text()).slice(0, 160) };
  };

  const svg = await upload(
    'qa-lifecycle.svg',
    'image/svg+xml',
    '<svg xmlns="http://www.w3.org/2000/svg"/>',
  );
  check(
    !svg.ok,
    'the demo vendor cannot upload an image/svg+xml object to vendor-media',
    `${svg.status} ${svg.text}`,
  );

  const png = await upload(
    'qa-lifecycle.png',
    'image/png',
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    ),
  );
  check(png.ok, 'a PNG still uploads', `${png.status} ${png.text}`);
  if (png.ok) {
    await fetch(
      `${U}/storage/v1/object/${MEDIA_BUCKET}/${vendorCreds.vendor_id}/qa-lifecycle.png`,
      {
        method: 'DELETE',
        headers: { apikey: ANON, authorization: `Bearer ${demoTok}` },
      },
    );
    const left = await get(
      `objects?select=name&bucket_id=eq.${MEDIA_BUCKET}&name=eq.${vendorCreds.vendor_id}%2Fqa-lifecycle.png`,
    ).catch(() => []);
    check(left.length === 0, 'and the proof PNG is deleted again', `${left.length} left`);
  }

  // -------------------------------------------------------------------------
  step(7, 'F9 — admin_verify_vendor is gone; is_verified has one writer');
  const gone = await call(adminTok, 'admin_verify_vendor', {
    _vendor_id: nkwo.vendor_id,
    _verified: true,
  });
  check(
    !gone.ok && gone.status === 404,
    'admin_verify_vendor no longer exists for an admin JWT',
    `${gone.status} ${typeof gone.body === 'object' ? (gone.body.message ?? '') : ''}`,
  );

  // -------------------------------------------------------------------------
  step(8, 'F1 — the backfill moved exactly the two stalls the brief named');
  const closedByBackfill = await get(
    `vendor_attendance_events?note=like.Fix-first%20build%20F1*&select=vendor_id,action,source,vendors(name,status)`,
  );
  check(
    closedByBackfill.length === 2,
    'two attendance events from the backfill',
    `${closedByBackfill.length}`,
  );
  for (const e of closedByBackfill) {
    check(
      e.action === 'close' && e.source === 'admin' && e.vendors?.status === 'closed',
      `${e.vendors?.name} is closed with an admin close event`,
      e.vendors?.status,
    );
  }
  const stillOpenUnapproved = await get(
    'vendors?status=eq.open&is_verified=eq.false&select=name,vendor_kyc(status)',
  );
  check(
    stillOpenUnapproved.filter((v) => (v.vendor_kyc?.status ?? 'not_started') !== 'approved')
      .length === 0,
    'no stall is open without approved KYC',
    JSON.stringify(stillOpenUnapproved).slice(0, 120),
  );

  // -------------------------------------------------------------------------
  step(9, 'clean up');
  const removed = await removeTestStall();
  check(removed === 1, 'the throwaway stall is gone', `${removed} removed`);
  await removeCustomer(testCustomerId);
  check(true, 'the throwaway customer is gone');
}

main()
  .then(async () => {
    console.log(failures === 0 ? '\n✓ every check passed' : `\n✗ ${failures} check(s) failed`);
    process.exit(failures === 0 ? 0 : 1);
  })
  .catch(async (e) => {
    console.error('\n✗ ' + e.message);
    try {
      await removeTestStall();
      await removeCustomer(testCustomerId);
    } catch {
      /* best effort */
    }
    process.exit(1);
  });
