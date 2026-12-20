// Sends the latest scan to the platform API, which keeps every scan in a database.
//
//   PLATFORM_URL=https://... INGEST_TOKEN=... node scanner/send.ts [file]
//
// The scan job runs this after the results are committed. The files in data/
// stay the source the site reads, so a failure here loses nothing: the next
// run, or platform's send-history, fills the gap. Sending the same scan twice
// is safe. The API answers 201 for a new scan and 200 for one it already has.

import fs from 'node:fs';
import { postJson } from './post.ts';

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
  const { base, token, body, attempts = 4, wait, fetch } = options;
  const posted = await postJson({
    url: `${base.replace(/\/+$/, '')}/v1/checks/pq-key-exchange/runs`,
    token,
    body,
    attempts,
    timeoutMs: 30_000,
    answerer: 'the API',
    wait,
    fetch,
  });
  if (posted.ok) return posted.status === 201 ? 'saved' : 'already there';
  throw new Error(`The scan was not saved: ${posted.failure}`);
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
