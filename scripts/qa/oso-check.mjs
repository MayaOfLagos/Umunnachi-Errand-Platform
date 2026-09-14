#!/usr/bin/env node
/**
 * QA harness — asserts the hard numbers in `docs/runner-build/01-DESIGN.md`
 * against a running runner-pwa, in both themes, at 360px.
 *
 *   pnpm --filter @errand/runner-pwa dev -p 3402     # in one terminal
 *   node scripts/qa/oso-check.mjs --base http://localhost:3402
 *
 * Why this exists rather than `shot.mjs`: that one needs `.qa/state.json` from an
 * admin sign-in, and it takes pictures. This takes *measurements* — a screenshot
 * cannot tell you a tap target is 46px instead of 48px, and that is precisely
 * the kind of drift that accumulates across five people editing one design
 * system. Run it before you say a screen is done.
 *
 * It reads `/kit`, which is development-only, so run it against a dev server.
 *
 * Exit codes: 0 all assertions passed · 2 one or more failed · 1 harness failure.
 */
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const { values: args } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://localhost:3402' },
    width: { type: 'string', default: '360' },
    // A Playwright storage state from scripts/qa/runner-login.mjs, so `/` is
    // the signed-in home with its footer nav rather than /login without one.
    state: { type: 'string' },
  },
  strict: true,
});

const WIDTH = Number(args.width);
const GUTTER = 32; // the content column's 16px each side
const failures = [];

function assert(condition, message) {
  console.log(`${condition ? '✓' : '✗'} ${message}`);
  if (!condition) failures.push(message);
}

const browser = await chromium.launch();

try {
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({
      ...(args.state ? { storageState: args.state } : {}),
      viewport: { width: WIDTH, height: 780 },
      isMobile: true,
      hasTouch: true,
      colorScheme: theme,
    });
    // next-themes reads localStorage before first paint.
    await context.addInitScript((t) => {
      try {
        localStorage.setItem('theme', t);
      } catch {}
    }, theme);
    const page = await context.newPage();

    console.log(`\n--- ${theme} @ ${WIDTH}px ---`);

    // ---- §7 Footer nav -----------------------------------------------------
    await page.goto(`${args.base}/`, { waitUntil: 'networkidle', timeout: 90_000 });
    await page.waitForTimeout(400);

    const nav = await page.evaluate(() => {
      const n = document.querySelector('[data-slot="footer-nav"]');
      if (!n) return null;
      const cs = getComputedStyle(n);
      const links = [...n.querySelectorAll('a')].map((a) => {
        const r = a.getBoundingClientRect();
        const label = a.querySelector('span:last-child');
        const bar = a.querySelector('span[aria-hidden]');
        const br = bar.getBoundingClientRect();
        return {
          w: Math.round(r.width),
          h: Math.round(r.height),
          labelSize: getComputedStyle(label).fontSize,
          labelWeight: getComputedStyle(label).fontWeight,
          barW: Math.round(br.width),
          barH: Math.round(br.height),
          barTop: Math.round(br.top - r.top),
          barOpacity: getComputedStyle(bar).opacity,
        };
      });
      return {
        ulHeight: Math.round(n.querySelector('ul').getBoundingClientRect().height),
        radius: `${cs.borderTopLeftRadius}/${cs.borderTopRightRadius}`,
        borderTop: cs.borderTopWidth,
        hasShadow: cs.boxShadow !== 'none',
        links,
        mainPad: getComputedStyle(document.querySelector('main')).paddingBottom,
      };
    });

    assert(nav !== null, 'footer nav is rendered');
    if (nav) {
      assert(nav.ulHeight === 64, `nav is 64px tall (got ${nav.ulHeight})`);
      assert(nav.radius === '22px/22px', `nav top corners are 22px (got ${nav.radius})`);
      assert(parseFloat(nav.borderTop) === 0, `nav has no top border (got ${nav.borderTop})`);
      assert(nav.hasShadow, 'nav is separated by a shadow, not a border');
      assert(nav.links.length === 4, `exactly four tabs (got ${nav.links.length})`);
      assert(
        nav.links.every((l) => l.w >= 56 && l.h === 64),
        `every tab is a full-height target >= 56px wide (${nav.links.map((l) => `${l.w}x${l.h}`)})`,
      );
      assert(
        nav.links.every((l) => l.labelSize === '12px' && l.labelWeight === '600'),
        'tab labels are 12px / 600 and always visible',
      );
      const active = nav.links.find((l) => l.barOpacity === '1');
      assert(
        active && active.barW === 28 && active.barH === 3 && active.barTop === 0,
        `the active tab's indicator is 28x3 on its top edge (${active ? `${active.barW}x${active.barH} @${active.barTop}` : 'none'})`,
      );
      assert(
        nav.links.filter((l) => l.barOpacity === '1').length === 1,
        'exactly one tab shows an indicator',
      );
      assert(
        parseFloat(nav.mainPad) >= 84,
        `page bottom padding clears the nav (got ${nav.mainPad})`,
      );
    }

    // ---- §3 §5 §6 §8 §11, measured across the whole kit --------------------
    await page.goto(`${args.base}/kit`, { waitUntil: 'networkidle', timeout: 90_000 });
    await page.waitForTimeout(600);

    const kit = await page.evaluate(() => {
      const statCards = [...document.querySelectorAll('[data-slot="stat-card"]')];
      const forcedGrid = [...document.querySelectorAll('div')].find(
        (d) => d.classList.contains('grid-cols-2') && d.querySelector('[data-slot="stat-card"]'),
      );
      const targets = [...document.querySelectorAll('button, a[href], [role="button"]')]
        .filter((e) => e.offsetParent !== null)
        .map((e) => {
          const r = e.getBoundingClientRect();
          return {
            label: (e.textContent || e.getAttribute('aria-label') || '?').trim().slice(0, 28),
            w: Math.round(r.width),
            h: Math.round(r.height),
          };
        })
        .filter((e) => e.w > 0 && e.h > 0);

      const sizes = new Set();
      document.querySelectorAll('*').forEach((e) => {
        if (e.children.length === 0 && e.textContent.trim()) {
          sizes.add(getComputedStyle(e).fontSize);
        }
      });

      const card = document.querySelector('[data-slot="card"]');
      return {
        statWidths: statCards.map((c) => Math.round(c.getBoundingClientRect().width)),
        forcedWidths: forcedGrid
          ? [...forcedGrid.querySelectorAll('[data-slot="stat-card"]')].map((c) =>
              Math.round(c.getBoundingClientRect().width),
            )
          : [],
        actionHeights: [...document.querySelectorAll('[data-slot="primary-action"]')].map((a) =>
          Math.round(a.getBoundingClientRect().height),
        ),
        tooSmall: targets.filter((t) => t.h < 48),
        sizes: [...sizes].sort((a, b) => parseFloat(a) - parseFloat(b)),
        inputs: [...document.querySelectorAll('input, textarea')].map((e) => ({
          size: getComputedStyle(e).fontSize,
          h: Math.round(e.getBoundingClientRect().height),
        })),
        cardRadius: getComputedStyle(card).borderRadius,
        cardBorder: getComputedStyle(card).borderTopWidth,
        cardShadow: getComputedStyle(card).boxShadow,
        bodyBg: getComputedStyle(document.body).backgroundColor,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });

    const column = WIDTH - GUTTER;
    assert(
      kit.statWidths.length > 0 && kit.statWidths.every((w) => w === column),
      `every StatCard is full width below sm (${[...new Set(kit.statWidths)]})`,
    );
    assert(
      kit.forcedWidths.length >= 2 && kit.forcedWidths.every((w) => w === column),
      `a StatCard forced into grid-cols-2 is still full width (${kit.forcedWidths})`,
    );
    assert(
      kit.actionHeights.length > 0 && kit.actionHeights.every((h) => h >= 56),
      `every PrimaryAction is at least 56px (${[...new Set(kit.actionHeights)]})`,
    );
    assert(
      kit.tooSmall.length === 0,
      `every tap target is at least 48px tall${kit.tooSmall.length ? `: ${JSON.stringify(kit.tooSmall)}` : ''}`,
    );
    assert(
      kit.sizes.filter((s) => parseFloat(s) < 13).every((s) => s === '11px' || s === '12px'),
      `the only type under 13px is the 11px section label and the 12px nav label (found ${kit.sizes.filter((s) => parseFloat(s) < 13)})`,
    );
    assert(
      kit.inputs.every((i) => parseFloat(i.size) >= 16),
      `every input is at least 16px, so iOS does not zoom (${[...new Set(kit.inputs.map((i) => i.size))]})`,
    );
    assert(
      kit.inputs.every((i) => i.h >= 52),
      `every input is at least 52px tall (${[...new Set(kit.inputs.map((i) => i.h))]})`,
    );
    assert(kit.cardRadius === '16px', `card radius is 16px (got ${kit.cardRadius})`);
    assert(kit.overflow <= 0, `no horizontal scroll (overflow ${kit.overflow}px)`);

    // Oso v3, §5 and §7b: DEFINITION, NOT WEIGHT. A card is a crisp 1px ring
    // AND a tight shadow, in BOTH themes -- that is the whole third pass. The
    // ring is `inset 0 0 0 1px var(--edge)` in the same box-shadow as the
    // shadow, so it reads as `inset` in the computed style rather than as a
    // border width.
    //
    // These assertions used to encode v2: an 18px radius, no border in light,
    // and --road #f2f3f5. That was the version the platform owner rejected as
    // "too heavy", and a gate asserting it would push the app back to it.
    // Updated after the money build, against globals.css as shipped.
    assert(
      kit.cardShadow.includes('inset'),
      `${theme}: cards carry the 1px ring (got ${kit.cardShadow || 'no shadow'})`,
    );
    assert(
      kit.cardShadow.replace(/inset[^,]*/g, '').includes('px'),
      `${theme}: cards carry a tight drop shadow alongside the ring`,
    );
    if (theme === 'light') {
      assert(
        kit.bodyBg === 'rgb(247, 249, 251)',
        `light body is --road #f7f9fb (got ${kit.bodyBg})`,
      );
    } else {
      assert(kit.bodyBg === 'rgb(12, 16, 22)', `dark body is --road #0c1016 (got ${kit.bodyBg})`);
    }

    await context.close();
  }
} catch (err) {
  console.error(`\nharness failure: ${err.message}`);
  await browser.close();
  process.exit(1);
}

await browser.close();
console.log(
  failures.length ? `\n✗ ${failures.length} assertion(s) failed` : '\n✓ all assertions passed',
);
process.exit(failures.length ? 2 : 0);
