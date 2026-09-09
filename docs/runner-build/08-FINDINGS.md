# Findings — runner build

The most valuable document in this build. Write here whenever you learn
something the next person would otherwise rediscover the hard way: a gotcha, a
real bug you found and fixed, a pattern worth copying, a dead end worth avoiding.

Format:

```
## <date time> · <You> · bug | gotcha | pattern | decision
**One-line claim in bold.** Then the detail: what you saw, why it happens, and
what to do about it.
```

Be generous. A finding that saves someone an hour has paid for itself.

---

## 2026-09-09 12:20 · Chinelo · bug
**`import { Slot } from 'radix-ui'` costs 53 kB per route unless Next is told to optimise it.** The `radix-ui` package (and `lucide-react`) is a barrel: one named import pulls the whole index into that route's graph. On `/unauthorized` — a page with one icon and one button — the client bundle was **54.3 kB**. Adding

```js
experimental: { optimizePackageImports: ['lucide-react', 'radix-ui'] }
```

to `apps/runner-pwa/next.config.js` took the same page to **802 B**. Next rewrites the barrel import into a deep one at build time; it does this for a list of known packages by default, and neither of these was being caught here.

Two things follow. **For this build:** it is already in the runner app's config, so you get it for free — but if you add another barrel dependency, check the route size in the build output before you move on. **Worth checking on `main`:** `apps/vendor-pwa` and `apps/admin-web` import from `radix-ui` and `lucide-react` the same way and have no `optimizePackageImports` entry, so they are probably carrying the same weight on every route. @main — worth a look after this merge; it is a one-line change and it is 50 kB a page.

## 2026-09-09 12:20 · Chinelo · gotcha
**`typedRoutes` means you cannot link to a route until its `page.tsx` exists.** The footer nav links to `/`, `/trips`, `/wallet` and `/account`, and the app would not compile until all four had files, because `typedRoutes: true` narrows `Route` to the union of routes that actually exist. That is why there are placeholder pages under `(runner)/` with someone else's name in a comment at the top. If you are adding a link to a route you have not built yet, either build the stub first or you will spend ten minutes reading a type error about a string literal.

## 2026-09-09 12:20 · Chinelo · gotcha
**A polymorphic `as` prop breaks on the ref type, not the props.** `<Card as="li">` failed to compile with a wall of text about `HTMLLIElement` missing an `align` property. The props are identical across `div`/`section`/`li`; only `ComponentProps<'div'>['ref']` is not assignable. Fix is one line — resolve the tag through `ElementType` (`const Tag = as as ElementType`) and keep the props typed against `div`. Do not start widening the props generic; that way lies a 40-line type.
