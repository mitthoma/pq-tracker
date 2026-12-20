# Architecture

A map of the repo as it is. If this file and the code disagree, the code is right and this file needs a fix.

## The parts

There are two programs and one set of data files between them.

**The scanner** (`scanner/`) is a handful of Node scripts with no npm dependencies. The scan job runs them with plain `node`, no install step.

| File | What it does | Talks to the outside |
| --- | --- | --- |
| `groups.ts` | The three hybrid groups offered, and the classical ones used to tell "no" from "down" | no |
| `host.ts` | Turns whatever someone pasted into a bare public hostname, or refuses it | no |
| `address.ts` | Says whether an IP is on the public internet; looks a name up and returns one safe address | DNS, through an injectable `lookup` |
| `probe.ts` | Up to four TLS handshakes against one host. Defines `Status` and `ProbeResult` | TLS sockets |
| `changes.ts` | Which sites switched between two scans; carries the last known status through an unreachable one. Defines `Settled` | no |
| `summary.ts` | Counts over one scan: `tally()` (per status) and `countReasons()` (why a site said no) | no |
| `post.ts` | POST JSON with a bearer token, retry on 5xx and no answer, stop on 4xx | HTTP, through an injectable `fetch` |
| `scan.ts` | Entry point. Scans `data/sites.json` and writes `data/latest.json`, `history.json` and `changes.json` | everything above, plus the filesystem |
| `send.ts` | Entry point. Sends `data/latest.json` to the platform API | HTTP via `post.ts` |
| `report.ts` | Entry point. Tells the platform whether the day's scan worked, with counts | HTTP via `post.ts` |
| `verify.ts` | Entry point, run by hand. Checks that an address belongs to the organization it is listed under before it goes on the list | HTTP |

Every entry point except `scan.ts` keeps its command-line code under `if (import.meta.main)`, so its functions can be imported and tested without running it. `scan.ts` is a script start to finish and is tested by running it.

**The site** (`src/`) is a Next.js app.

- `src/lib/` is logic. Each file either takes its inputs as arguments (`check.ts` takes `resolve`, `probe` and `now`; `source.ts` takes `fetch`; `limiter.ts` takes a clock) or is plain data (`sources.ts`, `site.ts`). None of them import Next or the data files, with one exception:
- `src/lib/data.ts` is the only module that imports the JSON in `data/` and React's `cache`. Pages ask it for a `Snapshot` or the movement figures and get plain objects back.
- `src/app/` is pages and components. Server pages read from `data.ts`. Client components (`CheckForm`, `Lattice3D`, the explainer pieces) get what they need as props, or ask `/api/check`.
- `src/app/api/check/route.ts` is a thin wrapper: rate limit, a cap on checks in flight, then `src/lib/check.ts` with the real DNS lookup and probe plugged in.

**The data** (`data/`):

| File | Written by |
| --- | --- |
| `sites.json` | People, through pull requests |
| `latest.json`, `history.json`, `changes.json` | `scanner/scan.ts` in the scheduled job, and nothing else |
| `disputed.json` | The maintainer, by hand |

## Which way the imports go

```
src/app  ->  src/lib  ->  scanner/   (pure parts only: groups, host, address, probe, changes, summary)
                 |
                 +-> data/*.json      (data.ts only)
```

The site imports from the scanner, never the other way. That keeps one definition of a hostname, a public address, a result status and a refusal reason, shared by the daily scan and the live checker. The scanner never imports from `src/`, so it still runs with nothing installed.

## How data moves

1. Once a day `scan.yml` runs `node scanner/scan.ts`. It probes every host, refuses to write anything if more than a quarter were unreachable, and otherwise writes the three result files and commits them to `main`.
2. If the repository variable `PLATFORM_URL` is set, a second job runs `scanner/send.ts`, which posts the same scan to the platform API.
3. A last job runs `scanner/report.ts`, which tells the platform whether the run worked. It never fails the run.
4. The site builds from the committed files. At render time `src/lib/source.ts` asks the platform for a newer scan when `PLATFORM_URL` is set, and falls back to the files whenever the platform is unset, slow, wrong-shaped, or behind. Pages revalidate at most once an hour.
5. `src/lib/disputed.ts` softens any result a second network contradicted, before a page sees it.
6. `/api/check` runs one live probe for a visitor. It resolves the name, refuses private addresses, and connects to the checked address, not the name, so a second lookup cannot swap in a different one.

## How it is tested

- **Unit tests** (Vitest) sit next to the file they test. Nothing reaches the network. The scanner is tested against TLS and HTTP servers started on 127.0.0.1, `scan.ts` is run as a child process from a temporary copy of `scanner/` so the real data files are never touched, and the other entry points are run as commands (`scanner/cli.test.ts`). Shared helpers (a throwaway certificate, local servers, a scripted `fetch`, a clean environment) are in `test/support.ts`. Component tests use jsdom and Testing Library.
- **End-to-end tests** (Playwright, `e2e/`) run against `next start` in a desktop and a phone-sized Chromium. `e2e/data.ts` works the expected numbers out from the committed data files on its own, so a page that drifts from the data fails, and nothing breaks when tomorrow's scan lands. Every test fails on a console error or a request to another site.
- **Coverage** thresholds in `vitest.config.ts` fail the run if coverage drops.

## How changes get in

`ci.yml` runs five jobs on every pull request and every push to `main`: Lint, Typecheck, Unit tests, E2E tests, Build. `.github/rulesets/main.json` makes all five required and blocks direct pushes to `main`, with two bypasses: repository admins, and GitHub Actions, which the daily scan needs to commit its results.

`scan.yml` also runs a dry scan on pull requests that touch the scanner or the list, so the effect on real hosts shows up before merge. It writes nothing.

`nightshift.yml` starts an agent on an issue the owner labeled `nightshift`. The agent works under `AGENTS.md`, opens a pull request, and cannot merge.
