/**
 * Ọsọ app icons, drawn from the tokens — no design tool, no binary dependency.
 * Writes a real PNG with Node's own zlib.
 *
 * The mark: a bolt on amber. The same glyph the Today tab uses (lucide Zap),
 * because the icon a rider taps on their home screen should be the one they
 * already read as "am I online".
 *
 *   node apps/runner-pwa/scripts/make-icons.mjs [outDir]
 *
 * Run it when a token changes. Generating rather than drawing them means the
 * icon cannot drift away from `--signal` / `--signal-ink` in globals.css, and it
 * keeps a binary image dependency out of the install for a job that runs perhaps
 * once a year.
 */
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT =
  process.argv[2] ??
  new URL('../public/icons', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

const SIGNAL = [0xf0, 0xa5, 0x00]; // --signal, light
const INK = [0x3a, 0x28, 0x00]; // --signal-ink, light

function crc32(buf) {
  let c,
    table = [];
  for (let n = 0; n < 256; n++) {
    c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  let crc = 0xffffffff;
  for (const b of buf) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0; // filter: none
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Signed distance to a rounded rectangle, for antialiased corners. */
function sdRoundRect(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - (hw - r);
  const qy = Math.abs(py - cy) - (hh - r);
  const ax = Math.max(qx, 0);
  const ay = Math.max(qy, 0);
  return Math.hypot(ax, ay) + Math.min(Math.max(qx, qy), 0) - r;
}

/** Winding-number point-in-polygon. */
function inPoly(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * The bolt, as a polygon in a 0..1 box. Traced to read as a bolt at 48px on a
 * launcher, which means fatter strokes than the lucide original.
 */
const BOLT = [
  [0.6, 0.04],
  [0.16, 0.56],
  [0.44, 0.56],
  [0.4, 0.96],
  [0.84, 0.44],
  [0.56, 0.44],
];

function draw(size, { maskable }) {
  const buf = Buffer.alloc(size * size * 4);
  const SS = 3; // supersample factor, for smooth edges

  // A maskable icon must survive being cropped to a circle of 80% of the
  // canvas, so the plate fills everything and the glyph shrinks into the safe
  // zone. The "any" icon gets a rounded plate with a little breathing room.
  const plateInset = maskable ? 0 : size * 0.06;
  const plateRadius = maskable ? 0 : size * 0.22;
  const glyphSize = maskable ? size * 0.42 : size * 0.56;

  const gx = (size - glyphSize) / 2;
  const gy = (size - glyphSize) / 2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let plate = 0;
      let glyph = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = x + (sx + 0.5) / SS;
          const py = y + (sy + 0.5) / SS;
          if (maskable) {
            plate += 1;
          } else {
            const d = sdRoundRect(
              px,
              py,
              size / 2,
              size / 2,
              size / 2 - plateInset,
              size / 2 - plateInset,
              plateRadius,
            );
            if (d <= 0) plate += 1;
          }
          if (inPoly((px - gx) / glyphSize, (py - gy) / glyphSize, BOLT)) glyph += 1;
        }
      }
      const n = SS * SS;
      const pa = plate / n;
      const ga = (glyph / n) * pa;
      const i = (y * size + x) * 4;
      // Glyph over plate, plate over transparent.
      buf[i] = Math.round(SIGNAL[0] * (1 - ga) + INK[0] * ga);
      buf[i + 1] = Math.round(SIGNAL[1] * (1 - ga) + INK[1] * ga);
      buf[i + 2] = Math.round(SIGNAL[2] * (1 - ga) + INK[2] * ga);
      buf[i + 3] = Math.round(255 * pa);
    }
  }
  return png(size, size, buf);
}

for (const [name, size, maskable] of [
  ['icon-192.png', 192, false],
  ['icon-512.png', 512, false],
  ['maskable-192.png', 192, true],
  ['maskable-512.png', 512, true],
  ['apple-touch-icon.png', 180, true],
]) {
  const file = join(OUT, name);
  writeFileSync(file, draw(size, { maskable }));
  console.log('wrote', file);
}
