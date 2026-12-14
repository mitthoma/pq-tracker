// Sends the latest scan to the platform API, which keeps every scan in a database.
//
//   PLATFORM_URL=https://... INGEST_TOKEN=... node scanner/send.ts [file]
//
// The scan job runs this after the results are committed. The files in data/
// stay the source the site reads, so a failure here loses nothing: the next
// run, or platform's send-history, fills the gap. Sending the same scan twice
// is safe. The API answers 201 for a new scan and 200 for one it already has.

import fs from 'node:fs';

export interface SendOptions {
  base: string;
  token: string;
  body: string;
  /** Tries in total. The database sleeps when idle, so the first request can time out. */
  attempts?: number;
  wait?: (ms: number) => Promise<void>;
  fetch?: typeof fetch;
}

export type Sent = 'saved' | 'already there';

export async function sendScan(options: SendOptions): Promise<Sent> {
  const { base, token, body, attempts = 4 } = options;
  const wait = options.wait ?? ((ms: number) => new Promise((done) => setTimeout(done, ms)));
  const send = options.fetch ?? fetch;
  const url = `${base.replace(/\/+$/, '')}/v1/checks/pq-key-exchange/runs`;
  let last = '';
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await send(url, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body,
        signal: AbortSignal.timeout(30_000),
      });
      if (response.status === 201) return 'saved';
      if (response.status === 200) return 'already there';
      last = `the API answered ${response.status} ${(await response.text()).slice(0, 200)}`;
      // A 4xx will not get better by asking again: the token is wrong or the file was refused.
      if (response.status >= 400 && response.status < 500) break;
    } catch (error) {
      last = `no answer (${error instanceof Error ? error.message : String(error)})`;
    }
    if (attempt < attempts) await wait(attempt * 5_000);
  }
  throw new Error(`The scan was not saved: ${last}`);
}

if (import.meta.main) {
  const file = process.argv[2] ?? 'data/latest.json';
  const base = process.env.PLATFORM_URL ?? '';
  const token = process.env.INGEST_TOKEN ?? '';
  if (!base || !token) {
    console.error('Set PLATFORM_URL and INGEST_TOKEN.');
    process.exit(2);
  }
  const body = fs.readFileSync(file, 'utf8');
  const scannedAt: unknown = JSON.parse(body).scannedAt;
  try {
    console.log(`${scannedAt}: ${await sendScan({ base, token, body })}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
