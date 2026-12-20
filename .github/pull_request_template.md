## What and why

<!-- The change, and who notices it. If you are unsure about something, say so here, not at the end. -->

## How it was tested

<!-- Commands run, and what you checked by hand. Say what you did not check. -->

## Checklist

- [ ] `npm run lint`, `npm run typecheck` and `npm test` pass
- [ ] New or changed behaviour has a unit test (Vitest) or an end-to-end test (Playwright)
- [ ] `npm run test:e2e` passes if a page or the API changed
- [ ] No edit to `data/latest.json`, `data/history.json`, `data/changes.json` or `data/disputed.json`
- [ ] Any claim about the outside world cites a source in `src/lib/sources.ts`
