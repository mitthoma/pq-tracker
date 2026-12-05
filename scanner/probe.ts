// One host, up to four TLS handshakes. No HTTP request is ever sent.
//
// The question for each host: will it complete a TLS 1.3 handshake when the
// only key exchange on offer is a hybrid post-quantum group?
//
// We do not read the negotiated group back. We offer exactly one group per
// attempt, so a completed handshake can only have used that group.

import tls from 'node:tls';
import { CLASSICAL_GROUPS, HYBRID_GROUPS } from './groups.ts';

export type Status = 'pq' | 'classical' | 'unreachable';

export interface Target {
  host: string;
  port?: number;
  /** Name sent in the handshake. Defaults to host. Tests use it for 127.0.0.1. */
  servername?: string;
}

export interface ProbeResult {
  status: Status;
  /** Hybrid groups the host completed a handshake with. Empty unless status is "pq". */
  groups: string[];
  /** Highest TLS version seen, or null if nothing connected. */
  protocol: string | null;
  /** How the first hybrid attempt failed. Null unless status is "classical". */
  refusal: string | null;
  /** Why it could not connect. Null unless status is "unreachable". */
  error: string | null;
}

type Handshake = { ok: true; protocol: string } | { ok: false; error: string };

const TIMEOUT_MS = 8000;

export function handshake(
  target: Target,
  groups: string,
  minVersion: 'TLSv1.2' | 'TLSv1.3',
  timeoutMs: number = TIMEOUT_MS,
): Promise<Handshake> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: Handshake) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(result);
    };

    const socket = tls.connect({
      host: target.host,
      port: target.port ?? 443,
      servername: target.servername ?? target.host,
      ecdhCurve: groups,
      minVersion,
      // This measures key exchange, not certificates. A host with an expired
      // or oddly-chained certificate should still get a result.
      rejectUnauthorized: false,
    });

    socket.setTimeout(timeoutMs, () => finish({ ok: false, error: 'TIMEOUT' }));
    socket.once('secureConnect', () => finish({ ok: true, protocol: socket.getProtocol() ?? 'unknown' }));
    socket.once('error', (err: NodeJS.ErrnoException) => finish({ ok: false, error: err.code ?? err.message }));
  });
}

/** True when the server itself said no, as opposed to the network losing the question. */
const isTlsAlert = (code: string) => code.startsWith('ERR_SSL_') && code.includes('ALERT');

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function probeHost(target: Target, timeoutMs: number = TIMEOUT_MS): Promise<ProbeResult> {
  // 1. Can we reach it at all, the ordinary way? One retry, because a single
  //    dropped connection should not put an organization in the wrong column.
  let classical = await handshake(target, CLASSICAL_GROUPS, 'TLSv1.2', timeoutMs);
  if (!classical.ok) {
    await sleep(500);
    classical = await handshake(target, CLASSICAL_GROUPS, 'TLSv1.2', timeoutMs);
  }

  // A name that does not resolve will not resolve three more times.
  if (!classical.ok && (classical.error === 'ENOTFOUND' || classical.error === 'EAI_AGAIN')) {
    return { status: 'unreachable', groups: [], protocol: null, refusal: null, error: classical.error };
  }

  // 2. One hybrid group at a time. A TLS alert is the server answering "no".
  //    Anything else (a timeout, a reset) gets one more try, because a dropped
  //    packet should not decide which column an organization lands in.
  const accepted: string[] = [];
  const refusals: string[] = [];
  for (const group of HYBRID_GROUPS) {
    let attempt = await handshake(target, group, 'TLSv1.3', timeoutMs);
    if (!attempt.ok && classical.ok && !isTlsAlert(attempt.error)) {
      await sleep(500);
      attempt = await handshake(target, group, 'TLSv1.3', timeoutMs);
    }
    if (attempt.ok) accepted.push(group);
    else refusals.push(attempt.error);
  }

  if (accepted.length > 0) {
    return { status: 'pq', groups: accepted, protocol: 'TLSv1.3', refusal: null, error: null };
  }
  if (classical.ok) {
    return { status: 'classical', groups: [], protocol: classical.protocol, refusal: refusals[0] ?? null, error: null };
  }
  return { status: 'unreachable', groups: [], protocol: null, refusal: null, error: classical.error };
}
