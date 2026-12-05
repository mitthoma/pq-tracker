// Checks one hostname a visitor supplies. Every dependency is passed in, so
// this can be tested without a network; the route wires in the real ones.

import type { Resolved } from '../../scanner/address.ts';
import { normalizeHost } from '../../scanner/host.ts';
import type { ProbeResult, Target } from '../../scanner/probe.ts';

export interface CheckDeps {
  resolve: (host: string) => Promise<Resolved>;
  probe: (target: Target) => Promise<ProbeResult>;
  opensslVersion: string;
  now: () => Date;
}

export type CheckOutcome =
  | {
      status: 200;
      body: {
        host: string;
        result: 'pq' | 'classical' | 'unreachable';
        groups: string[];
        protocol: string | null;
        refusal: string | null;
        checkedAt: string;
      };
    }
  | { status: 400; body: { error: 'invalid_host' | 'cannot_check' } }
  | { status: 503; body: { error: 'scanner_unavailable' } };

/** True only for a version string that is clearly 3.5.0 or later. Anything unparseable is false. */
function hasMlKem(version: string): boolean {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(typeof version === 'string' ? version : '');
  if (!match) return false;
  const [major, minor] = [Number(match[1]), Number(match[2])];
  return major > 3 || (major === 3 && minor >= 5);
}

export async function check(input: string | null, deps: CheckDeps): Promise<CheckOutcome> {
  // An OpenSSL without ML-KEM would report every site as classical.
  if (!hasMlKem(deps.opensslVersion)) {
    return { status: 503, body: { error: 'scanner_unavailable' } };
  }

  const host = typeof input === 'string' ? normalizeHost(input) : null;
  if (host === null) {
    return { status: 400, body: { error: 'invalid_host' } };
  }

  // The reason is not passed on: the caller is not told whether a name
  // resolved to a private address.
  const resolved = await deps.resolve(host);
  if (!resolved.ok) {
    return { status: 400, body: { error: 'cannot_check' } };
  }

  // Connect to the checked address, never to the name, so a second lookup
  // cannot hand back a different (private) address.
  const result = await deps.probe({ host: resolved.address, servername: host });

  // The probe's error string is deliberately left out.
  return {
    status: 200,
    body: {
      host,
      result: result.status,
      groups: result.groups,
      protocol: result.protocol,
      refusal: result.refusal,
      checkedAt: deps.now().toISOString(),
    },
  };
}
