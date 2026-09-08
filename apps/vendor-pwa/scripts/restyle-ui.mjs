// Restyle freshly added shadcn primitives to the Ahịa preset (idempotent).
// Run after any `npx shadcn@latest add -o <name>`:  node scripts/restyle-ui.mjs src/components/ui
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
const files = readdirSync(dir).filter((f) => f.endsWith('.tsx'));

/** @type {Array<[string | RegExp, string, string[]?]>} [from, to, onlyFiles?] */
const rules = [
  // Floating surfaces: a shadow, never a ring/border.
  ['shadow-md ring-1 ring-foreground/10', 'shadow-pop'],
  ['shadow-lg ring-1 ring-foreground/10', 'shadow-pop'],
  ['ring-1 ring-foreground/10', 'shadow-pop'],
  // Menu hover = accent-soft tint + normal text (shadcn's "accent" semantic).
  ['focus:bg-accent focus:text-accent-foreground', 'focus:bg-accent-soft focus:text-foreground'],
  [
    'not-data-[variant=destructive]:focus:**:text-accent-foreground',
    'not-data-[variant=destructive]:focus:**:text-foreground',
  ],
  ['focus:**:text-accent-foreground', 'focus:**:text-foreground'],
  [
    'data-open:bg-accent data-open:text-accent-foreground',
    'data-open:bg-accent-soft data-open:text-foreground',
  ],
  [
    'group-focus/dropdown-menu-item:text-accent-foreground',
    'group-focus/dropdown-menu-item:text-foreground',
  ],
  [
    'data-highlighted:bg-accent data-highlighted:text-accent-foreground',
    'data-highlighted:bg-accent-soft data-highlighted:text-foreground',
  ],
  [
    'not-data-[variant=destructive]:data-highlighted:**:text-accent-foreground',
    'not-data-[variant=destructive]:data-highlighted:**:text-foreground',
  ],
  // Menu items: control radius, a touch more padding.
  [
    'rounded-md px-1.5 py-1 text-sm',
    'rounded-lg px-2 py-1.5 text-sm',
    ['dropdown-menu.tsx', 'select.tsx'],
  ],
  [
    'rounded-md py-1 pr-8 pl-1.5 text-sm',
    'rounded-lg py-1.5 pr-8 pl-2 text-sm',
    ['dropdown-menu.tsx', 'select.tsx'],
  ],
  // Footers are wells (surface-2), not bordered strips.
  ['border-t bg-muted/50', 'bg-surface-2'],
  // Drawers / sheets: shadow, radius-card, no borders.
  [' data-[vaul-drawer-direction=bottom]:border-t', ''],
  [' data-[vaul-drawer-direction=left]:border-r', ''],
  [' data-[vaul-drawer-direction=right]:border-l', ''],
  [' data-[vaul-drawer-direction=top]:border-b', ''],
  [
    'data-[vaul-drawer-direction=bottom]:rounded-t-xl',
    'data-[vaul-drawer-direction=bottom]:rounded-t-card',
  ],
  [
    'data-[vaul-drawer-direction=left]:rounded-r-xl',
    'data-[vaul-drawer-direction=left]:rounded-r-card',
  ],
  [
    'data-[vaul-drawer-direction=right]:rounded-l-xl',
    'data-[vaul-drawer-direction=right]:rounded-l-card',
  ],
  [
    'data-[vaul-drawer-direction=top]:rounded-b-xl',
    'data-[vaul-drawer-direction=top]:rounded-b-card',
  ],
  [
    'fixed z-50 flex h-auto flex-col bg-popover text-sm',
    'fixed z-50 flex h-auto flex-col bg-popover shadow-pop text-sm',
  ],
  [' data-[side=bottom]:border-t', ''],
  [' data-[side=left]:border-r', ''],
  [' data-[side=right]:border-l', ''],
  [' data-[side=top]:border-b', ''],
  ['text-popover-foreground shadow-lg transition', 'text-popover-foreground shadow-pop transition'],
  // Inputs are surfaces with a hairline; no dark: tints.
  ['border border-input bg-transparent', 'border border-input bg-surface'],
  [' dark:bg-input/30', ''],
  [' dark:hover:bg-input/50', ''],
  [' dark:disabled:bg-input/80', ''],
  [' dark:border-input', ''],
  // Buttons.
  [
    'border-border bg-background hover:bg-muted hover:text-foreground',
    'border-border bg-surface hover:bg-surface-2 hover:text-foreground',
  ],
  [' dark:hover:bg-muted/50', ''],
  [
    '"bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40"',
    '"bg-destructive text-destructive-foreground hover:bg-destructive/90 focus-visible:border-destructive/40 focus-visible:ring-destructive/30"',
    ['button.tsx'],
  ],
  // Cards: radius-card + shadow-card.
  ['shadow-pop', 'shadow-card', ['card.tsx']],
  ['rounded-xl bg-card', 'rounded-card bg-card', ['card.tsx']],
  ['rounded-t-xl', 'rounded-t-card', ['card.tsx']],
  ['rounded-b-xl', 'rounded-b-card', ['card.tsx']],
  // Tabs.
  [
    'data-active:bg-background data-active:text-foreground dark:data-active:border-input dark:data-active:bg-input/30 dark:data-active:text-foreground',
    'data-active:bg-surface data-active:text-foreground',
  ],
  // Switch track/thumb.
  ['data-unchecked:bg-input dark:data-unchecked:bg-input/80', 'data-unchecked:bg-text-faint/45'],
  ['bg-background ring-0 transition-transform', 'bg-surface ring-0 transition-transform'],
  [' dark:data-checked:bg-primary-foreground', ''],
  [' dark:data-unchecked:bg-foreground', ' dark:bg-foreground'],
  // Sidebar: transparent, no rail border; mobile drawer is a floating surface.
  [' group-data-[side=left]:border-r group-data-[side=right]:border-l', ''],
  [
    'bg-sidebar p-0 text-sidebar-foreground [&>button]:hidden',
    'bg-sidebar p-0 text-sidebar-foreground rounded-r-card shadow-pop [&>button]:hidden',
  ],
];

let total = 0;
for (const f of files) {
  const p = join(dir, f);
  let src = readFileSync(p, 'utf8');
  const before = src;
  for (const [from, to, only] of rules) {
    if (only && !only.includes(f)) continue;
    src = src.split(from).join(to);
  }
  if (src !== before) {
    writeFileSync(p, src);
    total++;
    console.log('patched', f);
  }
}
console.log(`${total} files patched`);
