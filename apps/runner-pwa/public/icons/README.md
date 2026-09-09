# PWA icons — Runner (Ọsọ)

The bolt on `--signal` amber, with the glyph in `--signal-ink`. It is the same
mark as the Today tab, because the icon a rider taps on the home screen should be
the one they already read as "am I online".

| File | Purpose | Notes |
| --- | --- | --- |
| `icon-192.png`, `icon-512.png` | `any` | Rounded plate, 6% inset. What a browser shows in a tab or an install prompt. |
| `maskable-192.png`, `maskable-512.png` | `maskable` | Full-bleed plate, glyph at 42% so it survives Android cropping it to a circle. |
| `apple-touch-icon.png` | iOS home screen | 180px, full bleed — iOS applies its own mask. |

**These are generated, not drawn.** They come from the tokens in `globals.css`
via a small Node script that writes the PNG with `zlib` — no design tool, no
binary dependency, and no chance of the icon drifting away from the palette.
To change the colour, change the token and regenerate; the script is in
Chinelo's report (`docs/runner-build/reports/Chinelo.md`).
