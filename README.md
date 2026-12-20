# pq-tracker

Which organizations accept a post-quantum key exchange on their public websites. Scanned once a day. Every result is a commit in this repo.

## What it does

For each address in [`data/sites.json`](data/sites.json), the scanner opens a TLS 1.3 connection that offers one hybrid post-quantum key exchange method and nothing else. If the server completes the handshake, it accepts that method. It tries three methods: `X25519MLKEM768`, `SecP256r1MLKEM768` and `SecP384r1MLKEM1024`.

It also makes one ordinary connection first, so a server that says no can be told apart from a server that is down.

No web request is sent. The scanner finishes the handshake and hangs up.

## What it does not do

- It tests one address per organization. Their login page, app and API may differ.
- That address is often a content delivery network. What happens behind it is not visible from outside.
- It does not test certificates, email, VPNs or anything internal.
- It runs from one place, GitHub's hosted runners, which sit inside Microsoft's network. A server can answer differently from elsewhere. Check from your own connection before quoting a result.

So this shows who has started moving at the front door. It does not show who is safe, and it should not be quoted as if it did.

## Bigger pictures than this one

This is a short list of named organizations, checked daily. For the view across millions of sites, see [Cloudflare Radar](https://radar.cloudflare.com/post-quantum) and F5 Labs' yearly [State of PQC on the Web](https://www.f5.com/labs/articles/2026-state-of-pqc-on-the-web).

## Where the facts come from

The scan results are this repo's own measurements, and every one is a commit under `data/`. Everything else the site states about the outside world carries a numbered footnote to a source, and the full list lives in one file: [`src/lib/sources.ts`](src/lib/sources.ts). The ones the scanner itself rests on:

- [RFC 10024](https://www.rfc-editor.org/info/rfc10024/) defines the three hybrid key exchange methods the scanner offers.
- [FIPS 203](https://csrc.nist.gov/pubs/fips/203/final) defines ML-KEM, the post-quantum half of each.
- [NIST IR 8547](https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf) sets the transition dates and explains why key exchange moves first.

A test fails if a page cites a source it does not list, or lists one it does not cite.

## Run it

Needs Node 22.20 or newer on the 22 line, or 24.5 or newer. Older versions ship an OpenSSL that cannot speak ML-KEM.

```bash
node scanner/scan.ts --host example.com   # check one address, or several
node scanner/scan.ts --dry                # scan the whole list, write nothing
```

The scanner needs nothing installed. The site does; see below.

## Development

```bash
npm ci                          # install
npm run dev                     # the site, on http://localhost:3000
npm run lint                    # ESLint (next/core-web-vitals)
npm run typecheck               # tsc
npm test                        # unit tests (Vitest): scanner, site code and components
npm run test:watch              # the same, re-run on save
npm run test:coverage           # with a coverage report in coverage/
npx playwright install chromium # once, before the first end-to-end run
npm run test:e2e                # end-to-end tests (Playwright) against a production build
npm run build                   # production build
```

The unit tests need no network: the scanner is tested against TLS servers started on 127.0.0.1, and anything that would go out (DNS, the platform API, `fetch`) is replaced at the boundary. The end-to-end tests build the site, start it with `next start`, and drive every page in a desktop and a phone-sized Chromium. They fail on any console error and on any request to another site.

Every pull request runs five checks in [`.github/workflows/ci.yml`](.github/workflows/ci.yml): Lint, Typecheck, Unit tests, E2E tests and Build. All five must pass before anything merges into `main`. The rules for `main` are in [`.github/rulesets/main.json`](.github/rulesets/main.json).

How the pieces fit together, and which way the imports go, is in [`docs/architecture.md`](docs/architecture.md).

## How the data gets here

[`.github/workflows/scan.yml`](.github/workflows/scan.yml) runs the scanner daily and commits `data/latest.json`, `data/history.json` and `data/changes.json`. A second job then sends the same scan to [platform](https://github.com/mitthoma/platform), which keeps every scan in Postgres. That job is skipped until the repository variable `PLATFORM_URL` is set, and if it fails the committed files are unaffected. Last, [`scanner/report.ts`](scanner/report.ts) tells the platform whether the day's run worked, with a few counts from the scan, so a missed scan shows up there too. Without the secret `PLATFORM_REPORT_TOKEN` it prints the report instead of sending it, and it never fails the run.

The site asks the platform for its numbers when the environment variable `PLATFORM_URL` is set, and re-checks at most once an hour. It uses the committed files instead whenever the platform is not set, does not answer, answers with something that is not a scan, or is behind the files. So the site needs no database to build or to stay up. The rule is in [`src/lib/source.ts`](src/lib/source.ts).

If more than a quarter of the list is unreachable, the scan refuses to write anything. That many failures means the runner had a bad day, not the internet.

## Changing the list

The list is mostly picked by hand and it is not complete, with one exception: all 50 U.S. state governments are in it. Before an address goes in, it is checked to be the one a visitor to that organization ends up on. To add or fix an address, [open an issue](../../issues/new) with the organization and the address people type to reach it.

## Who writes the code

Agents write most of it, through pull requests I review and merge. The rules they work under are in [`AGENTS.md`](AGENTS.md). What they get right and wrong is tracked in [nightshift](https://github.com/mitthoma/nightshift).

Mitchell Thomas
