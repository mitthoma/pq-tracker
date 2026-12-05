// GET /api/check?host=example.com. A thin wrapper: the logic is in src/lib/check.ts.
// Hostnames that people check are not logged.

import { resolvePublic } from '../../../../scanner/address.ts';
import { probeHost } from '../../../../scanner/probe.ts';
import { check } from '@/lib/check';
import { createLimiter } from '@/lib/limiter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const limiter = createLimiter({ limit: 10, windowMs: 60_000, maxKeys: 5000 });
const MAX_IN_FLIGHT = 8;
let inFlight = 0;

function respond(status: number, body: unknown, headers: Record<string, string> = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

const slowDown = () => respond(429, { error: 'slow_down' }, { 'Retry-After': '60' });

export async function GET(request: Request) {
  const key = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  if (!limiter.take(key)) return slowDown();
  if (inFlight >= MAX_IN_FLIGHT) return slowDown();

  inFlight++;
  try {
    const outcome = await check(new URL(request.url).searchParams.get('host'), {
      resolve: (host) => resolvePublic(host),
      // Shorter than the scanner's own limit, so a slow server cannot run this past maxDuration.
      probe: (target) => probeHost(target, 4000),
      opensslVersion: process.versions.openssl,
      now: () => new Date(),
    });
    return respond(outcome.status, outcome.body);
  } finally {
    inFlight--;
  }
}
