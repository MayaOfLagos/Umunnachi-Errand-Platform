#!/usr/bin/env node
/**
 * Fix-second build A3 — make the live demo data match what `scripts/seed-demo.mjs`
 * now seeds. Two repairs, through the service role, both idempotent:
 *
 *   node scripts/repair-seed-kyc-files-and-item-names.mjs            # dry run: prints the plan
 *   node scripts/repair-seed-kyc-files-and-item-names.mjs --apply    # writes it
 *   node scripts/repair-seed-kyc-files-and-item-names.mjs --check-seed
 *       # asserts seed-demo.mjs carries every new name and unit and none of the old ones
 *
 * 1. KYC FILES. The seed wrote file answers (`<id>/<requirement key>/nin.jpg`,
 *    `front.jpg`, `licence.jpg`, `bike.jpg`) and uploaded nothing, so every
 *    signed URL for them answered "Object not found": the admin KYC tab's file
 *    links failed and the vendor wizard's preview said it could not show the
 *    file. For each such answer owned by a demo stall or demo rider whose object
 *    is missing, this uploads `scripts/assets/kyc-placeholder.jpg` (an image that
 *    says it is a placeholder) to exactly the recorded path. It never overwrites:
 *    an object that exists is left alone, and the upload itself is sent with
 *    `x-upsert: false`. Only the seed's own file names under the seed's own path
 *    shape are touched, and only for demo-owned rows, so a real person's answer
 *    pointing at a missing upload is never papered over. The answer rows
 *    themselves are not edited.
 *
 * 2. ITEM NAMES. Customer-build finding 5: the seed typed the unit into the name
 *    and then set the unit as well, so a card read "Okro · bunch · per bunch", and
 *    two rows contradicted their unit: "Indomie · carton" priced per crate, and
 *    "Cooking gas · 12.5kg refill" priced per kg (a customer invited to multiply
 *    ₦14,500 by twelve). "Kerosene · 4L" priced per litre is the same shape. The
 *    rule now: a name carries no middle dot; a size that is a real fact about the
 *    thing sold goes in brackets ("Rice (5kg)", per bag); a name never repeats
 *    its unit; where the unit contradicted the name, the unit becomes `piece`
 *    ("each": one carton, one refill). The middle dot also broke the stall card's
 *    "known for" line, which joins item names with that same dot, so the seven
 *    menu items that carried it are renamed by the same rule. A row is changed
 *    only while it still has the seeded name and unit, so a vendor's own edit is
 *    never overwritten.
 *
 * Written 2026-09-16. Exit 0 when everything planned was applied (or, dry run,
 * when the plan was printed), 1 on any failure.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/**
 * Every catalogue row the seed now names differently. `unit` is the unit the seed
 * wrote before; `newUnit` is only set where it changes. Prices are here so the
 * `--check-seed` assertion can find the exact seed line.
 */
export const RENAMES = [
  // Mama Chika's Store
  {
    vendor: "Mama Chika's Store",
    table: 'inventory_items',
    from: 'Garri · 1 paint',
    to: 'Garri',
    price: 1800,
    unit: 'paint',
  },
  {
    vendor: "Mama Chika's Store",
    table: 'inventory_items',
    from: 'Palm oil · 1 bottle',
    to: 'Palm oil',
    price: 2500,
    unit: 'bottle',
  },
  {
    vendor: "Mama Chika's Store",
    table: 'inventory_items',
    from: 'Fresh tomatoes · basket',
    to: 'Fresh tomatoes',
    price: 3500,
    unit: 'basket',
  },
  {
    vendor: "Mama Chika's Store",
    table: 'inventory_items',
    from: 'Rice · 5kg bag',
    to: 'Rice (5kg)',
    price: 9500,
    unit: 'bag',
  },
  {
    vendor: "Mama Chika's Store",
    table: 'inventory_items',
    from: 'Yam · tuber',
    to: 'Yam',
    price: 2200,
    unit: 'tuber',
  },
  {
    vendor: "Mama Chika's Store",
    table: 'inventory_items',
    from: 'Beans · custard',
    to: 'Beans',
    price: 4000,
    unit: 'custard',
  },
  {
    vendor: "Mama Chika's Store",
    table: 'inventory_items',
    from: 'Onions · bag',
    to: 'Onions',
    price: 6000,
    unit: 'bag',
  },
  {
    vendor: "Mama Chika's Store",
    table: 'inventory_items',
    from: 'Crayfish · cup',
    to: 'Crayfish',
    price: 1500,
    unit: 'custard',
  },
  // Eke Market Fresh
  {
    vendor: 'Eke Market Fresh',
    table: 'inventory_items',
    from: 'Ugu leaves · bunch',
    to: 'Ugu leaves',
    price: 500,
    unit: 'bunch',
  },
  {
    vendor: 'Eke Market Fresh',
    table: 'inventory_items',
    from: 'Okro · bunch',
    to: 'Okro',
    price: 800,
    unit: 'bunch',
  },
  {
    vendor: 'Eke Market Fresh',
    table: 'inventory_items',
    from: 'Pepper · basket',
    to: 'Pepper',
    price: 3000,
    unit: 'basket',
  },
  {
    vendor: 'Eke Market Fresh',
    table: 'inventory_items',
    from: 'Plantain · bunch',
    to: 'Plantain',
    price: 3500,
    unit: 'bunch',
  },
  {
    vendor: 'Eke Market Fresh',
    table: 'inventory_items',
    from: 'Egusi · cup',
    to: 'Egusi',
    price: 1800,
    unit: 'custard',
  },
  {
    vendor: 'Eke Market Fresh',
    table: 'inventory_items',
    from: 'Stockfish · piece',
    to: 'Stockfish',
    price: 2500,
    unit: 'piece',
  },
  {
    vendor: 'Eke Market Fresh',
    table: 'inventory_items',
    from: 'Dry fish · piece',
    to: 'Dry fish',
    price: 1200,
    unit: 'piece',
  },
  {
    vendor: 'Eke Market Fresh',
    table: 'inventory_items',
    from: 'Vegetable oil · 1L',
    to: 'Vegetable oil',
    price: 2800,
    unit: 'litre',
  },
  // Oyeagu Provisions
  {
    vendor: 'Oyeagu Provisions',
    table: 'inventory_items',
    from: 'Indomie · carton',
    to: 'Indomie (carton of 40)',
    price: 7500,
    unit: 'crate',
    newUnit: 'piece',
  },
  {
    vendor: 'Oyeagu Provisions',
    table: 'inventory_items',
    from: 'Peak milk · tin',
    to: 'Peak milk',
    price: 1800,
    unit: 'tin',
  },
  {
    vendor: 'Oyeagu Provisions',
    table: 'inventory_items',
    from: 'Milo · 400g tin',
    to: 'Milo (400g)',
    price: 3200,
    unit: 'tin',
  },
  {
    vendor: 'Oyeagu Provisions',
    table: 'inventory_items',
    from: 'Sugar · 1kg',
    to: 'Sugar (1kg)',
    price: 1500,
    unit: 'pack',
  },
  {
    vendor: 'Oyeagu Provisions',
    table: 'inventory_items',
    from: 'Semovita · 1kg',
    to: 'Semovita (1kg)',
    price: 1400,
    unit: 'pack',
  },
  {
    vendor: 'Oyeagu Provisions',
    table: 'inventory_items',
    from: 'Bread · loaf',
    to: 'Loaf of bread',
    price: 1000,
    unit: 'piece',
  },
  {
    vendor: 'Oyeagu Provisions',
    table: 'inventory_items',
    from: 'Eggs · crate',
    to: 'Eggs',
    price: 4500,
    unit: 'crate',
  },
  {
    vendor: 'Oyeagu Provisions',
    table: 'inventory_items',
    from: 'Detergent · 1kg',
    to: 'Detergent (1kg)',
    price: 2200,
    unit: 'pack',
  },
  // Nkwo Farm Produce
  {
    vendor: 'Nkwo Farm Produce',
    table: 'inventory_items',
    from: 'Cassava · basket',
    to: 'Cassava',
    price: 2500,
    unit: 'basket',
  },
  {
    vendor: 'Nkwo Farm Produce',
    table: 'inventory_items',
    from: 'Cocoyam · tuber',
    to: 'Cocoyam',
    price: 900,
    unit: 'tuber',
  },
  {
    vendor: 'Nkwo Farm Produce',
    table: 'inventory_items',
    from: 'Sweet potato · bag',
    to: 'Sweet potato',
    price: 4500,
    unit: 'bag',
  },
  {
    vendor: 'Nkwo Farm Produce',
    table: 'inventory_items',
    from: 'Fresh corn · 6 pcs',
    to: 'Fresh corn (6 cobs)',
    price: 1500,
    unit: 'pack',
  },
  {
    vendor: 'Nkwo Farm Produce',
    table: 'inventory_items',
    from: 'Groundnut · cup',
    to: 'Groundnut',
    price: 700,
    unit: 'custard',
  },
  {
    vendor: 'Nkwo Farm Produce',
    table: 'inventory_items',
    from: 'Palm fruit · basket',
    to: 'Palm fruit',
    price: 3000,
    unit: 'basket',
  },
  {
    vendor: 'Nkwo Farm Produce',
    table: 'inventory_items',
    from: 'Bitter leaf · bunch',
    to: 'Bitter leaf',
    price: 400,
    unit: 'bunch',
  },
  // Chidera Pharmacy
  {
    vendor: 'Chidera Pharmacy',
    table: 'inventory_items',
    from: 'Paracetamol 500mg · pack',
    to: 'Paracetamol 500mg',
    price: 400,
    unit: 'pack',
  },
  {
    vendor: 'Chidera Pharmacy',
    table: 'inventory_items',
    from: 'Amoxicillin 500mg · pack',
    to: 'Amoxicillin 500mg',
    price: 1500,
    unit: 'pack',
  },
  {
    vendor: 'Chidera Pharmacy',
    table: 'inventory_items',
    from: 'Vitamin C · 100 tabs',
    to: 'Vitamin C (100 tablets)',
    price: 1200,
    unit: 'pack',
  },
  {
    vendor: 'Chidera Pharmacy',
    table: 'inventory_items',
    from: 'ORS sachets · 5 pack',
    to: 'ORS (5 sachets)',
    price: 600,
    unit: 'pack',
  },
  {
    vendor: 'Chidera Pharmacy',
    table: 'inventory_items',
    from: 'Glucose strips · 50',
    to: 'Glucose test strips (50)',
    price: 4500,
    unit: 'pack',
  },
  {
    vendor: 'Chidera Pharmacy',
    table: 'inventory_items',
    from: 'Hand sanitizer · 250ml',
    to: 'Hand sanitizer (250ml)',
    price: 1500,
    unit: 'bottle',
  },
  {
    vendor: 'Chidera Pharmacy',
    table: 'inventory_items',
    from: 'Face masks · 50 pack',
    to: 'Face masks (50)',
    price: 2500,
    unit: 'pack',
  },
  // Ozzuh HealthPlus
  {
    vendor: 'Ozzuh HealthPlus',
    table: 'inventory_items',
    from: 'Ibuprofen 400mg · pack',
    to: 'Ibuprofen 400mg',
    price: 600,
    unit: 'pack',
  },
  {
    vendor: 'Ozzuh HealthPlus',
    table: 'inventory_items',
    from: 'Cough syrup · bottle',
    to: 'Cough syrup',
    price: 1800,
    unit: 'bottle',
  },
  {
    vendor: 'Ozzuh HealthPlus',
    table: 'inventory_items',
    from: 'Multivitamin · 30 tabs',
    to: 'Multivitamin (30 tablets)',
    price: 2500,
    unit: 'pack',
  },
  {
    vendor: 'Ozzuh HealthPlus',
    table: 'inventory_items',
    from: 'Plaster · roll',
    to: 'Plaster',
    price: 500,
    unit: 'roll',
  },
  {
    vendor: 'Ozzuh HealthPlus',
    table: 'inventory_items',
    from: 'Antiseptic · 500ml',
    to: 'Antiseptic (500ml)',
    price: 2200,
    unit: 'bottle',
  },
  // Ikenna Gas & Household
  {
    vendor: 'Ikenna Gas & Household',
    table: 'inventory_items',
    from: 'Cooking gas · 12.5kg refill',
    to: 'Cooking gas refill (12.5kg)',
    price: 14500,
    unit: 'kg',
    newUnit: 'piece',
  },
  {
    vendor: 'Ikenna Gas & Household',
    table: 'inventory_items',
    from: 'Kerosene · 4L',
    to: 'Kerosene (4L)',
    price: 6000,
    unit: 'litre',
    newUnit: 'piece',
  },
  {
    vendor: 'Ikenna Gas & Household',
    table: 'inventory_items',
    from: 'Candles · pack',
    to: 'Candles',
    price: 800,
    unit: 'pack',
  },
  {
    vendor: 'Ikenna Gas & Household',
    table: 'inventory_items',
    from: 'Matches · roll',
    to: 'Matches',
    price: 300,
    unit: 'roll',
  },
  {
    vendor: 'Ikenna Gas & Household',
    table: 'inventory_items',
    from: 'Mosquito coil · pack',
    to: 'Mosquito coil',
    price: 700,
    unit: 'pack',
  },
  {
    vendor: 'Ikenna Gas & Household',
    table: 'inventory_items',
    from: 'Bucket · 20L',
    to: 'Bucket (20L)',
    price: 3500,
    unit: 'piece',
  },
  // Menu items: no unit column, but the same middle dot in the name.
  {
    vendor: 'Mama Ngozi Kitchen',
    table: 'menu_items',
    from: 'Zobo · 1L',
    to: 'Zobo (1L)',
    price: 1200,
  },
  {
    vendor: 'Iya Basira Amala',
    table: 'menu_items',
    from: 'Fanta · 50cl',
    to: 'Fanta (50cl)',
    price: 500,
  },
  {
    vendor: 'Iya Basira Amala',
    table: 'menu_items',
    from: 'Pure water · bag',
    to: 'Pure water (bag)',
    price: 300,
  },
  {
    vendor: "Nkechi's Pot",
    table: 'menu_items',
    from: 'Palm wine · 1L',
    to: 'Palm wine (1L)',
    price: 1200,
  },
  {
    vendor: 'Uche Suya Spot',
    table: 'menu_items',
    from: 'Kilishi · 100g',
    to: 'Kilishi (100g)',
    price: 3000,
  },
  {
    vendor: 'Uche Suya Spot',
    table: 'menu_items',
    from: 'Masa · 6 pcs',
    to: 'Masa (6 pieces)',
    price: 1200,
  },
  {
    vendor: 'Uche Suya Spot',
    table: 'menu_items',
    from: 'Coke · 50cl',
    to: 'Coke (50cl)',
    price: 500,
  },
];

/** The file names the seed gives its KYC file answers, per bucket. */
export const SEEDED_KYC_FILES = {
  'vendor-kyc': ['nin.jpg', 'front.jpg'],
  'runner-kyc': ['nin.jpg', 'licence.jpg', 'bike.jpg'],
};

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const PLACEHOLDER_PATH = resolve(root, 'scripts/assets/kyc-placeholder.jpg');

// ---------------------------------------------------------------------------

function seedCall(r, name, unit) {
  // The exact call text the seed uses: I('name', price, 'unit', …) or M('name', price, …).
  const q = (s) => `'${s.replace(/'/g, "\\'")}'`;
  const alt = (s) => `"${s}"`;
  const nameForms = [q(name), alt(name)];
  return r.table === 'inventory_items'
    ? nameForms.map((n) => `I(${n}, ${r.price}, '${unit}',`)
    : nameForms.map((n) => `M(${n}, ${r.price}, `);
}

function checkSeed() {
  const text = readFileSync(resolve(root, 'scripts/seed-demo.mjs'), 'utf8');
  let bad = 0;
  for (const r of RENAMES) {
    const hasNew = seedCall(r, r.to, r.newUnit ?? r.unit).some((s) => text.includes(s));
    const hasOld = seedCall(r, r.from, r.unit).some((s) => text.includes(s));
    if (!hasNew || hasOld) {
      bad++;
      console.log(
        `   FAIL  ${r.vendor}: seed ${hasNew ? 'has' : 'lacks'} "${r.to}", ${hasOld ? 'still has' : 'no longer has'} "${r.from}"`,
      );
    }
  }
  const dotted = [...text.matchAll(/^\s*[IM]\('([^']*·[^']*)'/gm)].map((m) => m[1]);
  if (dotted.length) {
    bad++;
    console.log(`   FAIL  seed item names still carrying a middle dot: ${dotted.join(', ')}`);
  }
  console.log(
    bad
      ? `\n${bad} seed check(s) failed`
      : `   PASS  seed-demo.mjs carries all ${RENAMES.length} new names and units, none of the old, and no item name with a middle dot`,
  );
  return bad === 0;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  if (args.has('--check-seed')) process.exit(checkSeed() ? 0 : 1);
  const APPLY = args.has('--apply');

  const env = Object.fromEntries(
    readFileSync(resolve(root, '.env.local'), 'utf8')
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
  const SB = env.NEXT_PUBLIC_SUPABASE_URL;
  const KEY = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!SB || !KEY)
    throw new Error('.env.local needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
  const H = { apikey: KEY, Authorization: `Bearer ${KEY}` };
  const J = { ...H, 'Content-Type': 'application/json' };

  const get = async (path) => {
    const r = await fetch(`${SB}/rest/v1/${path}`, { headers: H });
    const body = await r.json();
    if (!r.ok || !Array.isArray(body))
      throw new Error(
        `GET ${path.split('?')[0]} -> ${r.status} ${JSON.stringify(body).slice(0, 200)}`,
      );
    return body;
  };
  const encPath = (p) => p.split('/').map(encodeURIComponent).join('/');

  console.log(
    `${APPLY ? 'APPLY' : 'DRY RUN (pass --apply to write)'} - ${new Date().toISOString()}`,
  );

  // --- who is demo ----------------------------------------------------------
  const demo = new Set();
  for (let page = 1; page <= 10; page++) {
    const r = await fetch(`${SB}/auth/v1/admin/users?page=${page}&per_page=200`, { headers: H });
    const batch = (await r.json()).users ?? [];
    for (const u of batch) if (u.user_metadata?.demo === true) demo.add(u.id);
    if (batch.length < 200) break;
  }
  const vendors = (await get('vendors?select=id,name,owner_id')).filter((v) =>
    demo.has(v.owner_id),
  );
  const vendorById = new Map(vendors.map((v) => [v.id, v]));
  const vendorByName = new Map(vendors.map((v) => [v.name, v]));
  console.log(`demo users ${demo.size}, demo stalls ${vendors.length}`);

  let failures = 0;

  // --- 1. KYC files ---------------------------------------------------------
  const placeholder = readFileSync(PLACEHOLDER_PATH);
  const answers = [
    ...(
      await get(
        'vendor_kyc_answers?file_path=not.is.null&select=vendor_id,requirement_key,file_path',
      )
    )
      .filter((a) => vendorById.has(a.vendor_id))
      .map((a) => ({
        bucket: 'vendor-kyc',
        owner: vendorById.get(a.vendor_id).name,
        subject: a.vendor_id,
        key: a.requirement_key,
        path: a.file_path,
      })),
    ...(
      await get(
        'runner_kyc_answers?file_path=not.is.null&select=runner_id,requirement_key,file_path',
      )
    )
      .filter((a) => demo.has(a.runner_id))
      .map((a) => ({
        bucket: 'runner-kyc',
        owner: `rider ${a.runner_id.slice(0, 8)}`,
        subject: a.runner_id,
        key: a.requirement_key,
        path: a.file_path,
      })),
  ];
  const riders = await get(
    `profiles?id=in.(${[...new Set(answers.filter((a) => a.bucket === 'runner-kyc').map((a) => a.subject))].join(',')})&select=id,display_name`,
  ).catch(() => []);
  const riderName = new Map(riders.map((p) => [p.id, p.display_name]));

  console.log(`\n1. KYC file answers owned by demo stalls and riders: ${answers.length}`);
  const kycRows = [];
  for (const a of answers) {
    if (a.bucket === 'runner-kyc') a.owner = riderName.get(a.subject) ?? a.owner;
    const name = a.path.split('/').pop();
    const seededShape =
      a.path === `${a.subject}/${a.key}/${name}` && SEEDED_KYC_FILES[a.bucket].includes(name);
    if (!seededShape) {
      kycRows.push({ ...a, result: 'skipped: not a seeded path' });
      continue;
    }
    const info = await fetch(
      `${SB}/storage/v1/object/info/authenticated/${a.bucket}/${encPath(a.path)}`,
      { headers: H },
    );
    if (info.ok) {
      kycRows.push({ ...a, result: 'present, left alone' });
      continue;
    }
    const why = await info.text();
    if (!/not_found|NoSuchKey|Object not found/i.test(why)) {
      failures++;
      kycRows.push({ ...a, result: `FAILED to check: ${info.status} ${why.slice(0, 80)}` });
      continue;
    }
    if (!APPLY) {
      kycRows.push({ ...a, result: 'missing: would upload the placeholder' });
      continue;
    }
    const up = await fetch(`${SB}/storage/v1/object/${a.bucket}/${encPath(a.path)}`, {
      method: 'POST',
      headers: {
        ...H,
        'Content-Type': 'image/jpeg',
        'x-upsert': 'false',
        'cache-control': 'no-cache',
      },
      body: placeholder,
    });
    if (up.ok) kycRows.push({ ...a, result: `uploaded placeholder (${placeholder.length} bytes)` });
    else {
      const t = await up.text();
      if (/already exists|Duplicate/i.test(t))
        kycRows.push({ ...a, result: 'present (raced), left alone' });
      else {
        failures++;
        kycRows.push({ ...a, result: `FAILED upload: ${up.status} ${t.slice(0, 120)}` });
      }
    }
  }
  for (const r of kycRows)
    console.log(
      `   ${r.bucket.padEnd(10)} ${String(r.owner).padEnd(24)} ${r.path}  ->  ${r.result}`,
    );

  // --- 2. item names ----------------------------------------------------------
  console.log(`\n2. Catalogue names (${RENAMES.length} planned)`);
  const itemCache = new Map();
  for (const r of RENAMES) {
    const v = vendorByName.get(r.vendor);
    if (!v) {
      failures++;
      console.log(`   FAIL  no demo stall named ${r.vendor}`);
      continue;
    }
    const cacheKey = `${r.table}:${v.id}`;
    if (!itemCache.has(cacheKey)) {
      const select =
        r.table === 'inventory_items' ? 'id,name,unit,price_kobo' : 'id,name,price_kobo';
      itemCache.set(cacheKey, await get(`${r.table}?vendor_id=eq.${v.id}&select=${select}`));
    }
    const rows = itemCache.get(cacheKey);
    const current = rows.find(
      (x) => x.name === r.from && (r.table !== 'inventory_items' || x.unit === r.unit),
    );
    const done = rows.find(
      (x) => x.name === r.to && (r.table !== 'inventory_items' || x.unit === (r.newUnit ?? r.unit)),
    );
    const unitNote = r.newUnit ? `, unit ${r.unit} -> ${r.newUnit}` : '';
    if (!current) {
      if (done)
        console.log(
          `   ok    ${r.vendor} / ${r.table} ${done.id}: already "${r.to}"${r.newUnit ? ` (${r.newUnit})` : ''}`,
        );
      else {
        failures++;
        console.log(
          `   FAIL  ${r.vendor} / ${r.table}: neither "${r.from}" (${r.unit ?? '-'}) nor "${r.to}" found; left alone`,
        );
      }
      continue;
    }
    if (!APPLY) {
      console.log(
        `   plan  ${r.vendor} / ${r.table} ${current.id}: "${r.from}" -> "${r.to}"${unitNote}`,
      );
      continue;
    }
    const body = r.newUnit ? { name: r.to, unit: r.newUnit } : { name: r.to };
    // Guarded by the old name (and unit): a row a vendor has renamed is not ours to touch.
    const guard = `id=eq.${current.id}&name=eq.${encodeURIComponent(r.from)}${r.table === 'inventory_items' ? `&unit=eq.${r.unit}` : ''}`;
    const res = await fetch(`${SB}/rest/v1/${r.table}?${guard}`, {
      method: 'PATCH',
      headers: { ...J, Prefer: 'return=representation' },
      body: JSON.stringify(body),
    });
    const out = await res.json().catch(() => null);
    if (res.ok && Array.isArray(out) && out.length === 1) {
      console.log(
        `   done  ${r.vendor} / ${r.table} ${current.id}: "${r.from}" -> "${out[0].name}"${unitNote}`,
      );
    } else {
      failures++;
      console.log(
        `   FAIL  ${r.vendor} / ${r.table} ${current.id}: ${res.status} ${JSON.stringify(out).slice(0, 160)}`,
      );
    }
  }

  console.log(failures ? `\n${failures} failure(s)` : `\nno failures`);
  process.exit(failures ? 1 : 0);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
