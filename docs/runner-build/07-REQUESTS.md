# Requests — runner build

You need a change in a file you do not own. Append a block. The owner edits only
`Status` and `Answer`.

Statuses: `open` · `in progress` · `done (<migration|commit>)` · `declined (<why>)`

```
### R-<n> · <from> → <to> · <short title>
Need:
Why:
Blocking: yes | no
Status: open
Answer:
```

If it is not blocking, say what you are shipping against meanwhile and carry on.

---

### R-1 · Chinelo → @main · Two edits to the frozen `apps/runner-pwa/src/middleware.ts` for the PWA
Need: the file is frozen for me, so please apply both of these. They are the two
traps `03-CONTRACT.md` §7 names, and they are the difference between the service
worker registering and silently failing.

1. Exclude the worker from the matcher, so `/sw.js` is served as a file and not
   as a 307 to `/login`. A worker served as a redirect fails registration outright
   and the browser reports nothing useful:

   ```diff
   -  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.json|icons/).*)'],
   +  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.json|sw.js|icons/).*)'],
   ```

2. Add `/offline` to `publicPaths`, so the precached offline screen is reachable
   without a session. `updateSession` defaults to `['/login', '/auth']`, so today
   `/offline` is gated and the fetch that precaches it at install time stores a
   redirect to `/login` instead of the page:

   ```diff
   -  return updateSession(request, { requireRole: 'runner' });
   +  return updateSession(request, {
   +    requireRole: 'runner',
   +    publicPaths: ['/login', '/auth', '/offline'],
   +  });
   ```

Why: without (1) the worker never installs in production; without (2) a rider who
loses signal sees the sign-in page from cache instead of our offline screen — and
because the worker precaches at install time, the wrong bytes get stored durably.

Blocking: no. Everything else — manifest, `sw.js`, the offline route, the
registration component — ships without them, and the app is fully functional with
the worker inert. I am shipping against the current middleware and have verified
the offline screen renders on its own; I cannot verify the registered-worker path
end to end until these two lines land. Please re-verify after applying.

Status: open
Answer:
