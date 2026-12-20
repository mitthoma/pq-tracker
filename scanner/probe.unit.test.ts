// The probe's decisions, with node:tls replaced by a script. probe.test.ts
// runs the same code against real TLS servers on this machine; this file
// covers what a real server cannot be made to do on cue: time out, fail once
// and then answer, or close in the middle of a handshake.

import { EventEmitter } from 'node:events';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { CLASSICAL_GROUPS, HYBRID_GROUPS } from './groups.ts';

const { connect } = vi.hoisted(() => ({ connect: vi.fn() }));
vi.mock('node:tls', () => ({ default: { connect } }));

const { handshake, probeHost } = await import('./probe.ts');

/** What one connection attempt does. */
type Outcome =
  | { secure: string | null } // completes the handshake; getProtocol() returns this
  | { code: string } // emits an error with this code
  | { message: string } // emits an error with no code
  | 'timeout' // the socket's idle timer fires
  | 'secure-then-error'; // completes, then errors (only the first may count)

class FakeSocket extends EventEmitter {
  protocol: string | null = null;
  timeoutMs: number | null = null;
  destroyed = 0;
  private onTimeout: (() => void) | null = null;

  setTimeout(ms: number, callback: () => void) {
    this.timeoutMs = ms;
    this.onTimeout = callback;
    return this;
  }
  getProtocol() {
    return this.protocol;
  }
  destroy() {
    this.destroyed += 1;
    return this;
  }
  fireTimeout() {
    this.onTimeout?.();
  }
}

interface Call {
  options: Record<string, unknown>;
  socket: FakeSocket;
}

/** Each connection takes the next outcome; the last one repeats. Returns the record of calls. */
function script(...outcomes: Outcome[]): Call[] {
  const calls: Call[] = [];
  connect.mockImplementation((options: Record<string, unknown>) => {
    const outcome = outcomes[Math.min(calls.length, outcomes.length - 1)];
    const socket = new FakeSocket();
    calls.push({ options, socket });
    // The probe attaches its listeners after connect() returns.
    queueMicrotask(() => {
      if (outcome === 'timeout') socket.fireTimeout();
      else if (outcome === 'secure-then-error') {
        socket.protocol = 'TLSv1.3';
        socket.emit('secureConnect');
        socket.emit('error', Object.assign(new Error('late'), { code: 'ECONNRESET' }));
      } else if ('secure' in outcome) {
        socket.protocol = outcome.secure;
        socket.emit('secureConnect');
      } else if ('code' in outcome) socket.emit('error', Object.assign(new Error(outcome.code), { code: outcome.code }));
      else socket.emit('error', new Error(outcome.message));
    });
    return socket;
  });
  return calls;
}

const ALERT = 'ERR_SSL_SSLV3_ALERT_HANDSHAKE_FAILURE';
const target = { host: 'example.com' };

beforeEach(() => {
  connect.mockReset();
});

describe('handshake', () => {
  test('connects to port 443 with the host as the name, the groups and version asked for, and no certificate check', async () => {
    const calls = script({ secure: 'TLSv1.3' });
    await expect(handshake(target, 'X25519MLKEM768', 'TLSv1.3', 1234)).resolves.toEqual({ ok: true, protocol: 'TLSv1.3' });
    expect(calls).toHaveLength(1);
    expect(calls[0].options).toEqual({
      host: 'example.com',
      port: 443,
      servername: 'example.com',
      ecdhCurve: 'X25519MLKEM768',
      minVersion: 'TLSv1.3',
      rejectUnauthorized: false,
    });
    expect(calls[0].socket.timeoutMs).toBe(1234);
    expect(calls[0].socket.destroyed).toBe(1);
  });

  test('a port and a name given in the target are used', async () => {
    const calls = script({ secure: 'TLSv1.2' });
    await handshake({ host: '127.0.0.1', port: 8443, servername: 'localhost' }, CLASSICAL_GROUPS, 'TLSv1.2');
    expect(calls[0].options).toMatchObject({ host: '127.0.0.1', port: 8443, servername: 'localhost', minVersion: 'TLSv1.2' });
  });

  test('the default timeout is 8 seconds', async () => {
    const calls = script({ secure: 'TLSv1.3' });
    await handshake(target, 'X25519', 'TLSv1.2');
    expect(calls[0].socket.timeoutMs).toBe(8000);
  });

  test('an idle connection is reported as TIMEOUT and closed', async () => {
    const calls = script('timeout');
    await expect(handshake(target, 'X25519', 'TLSv1.2', 50)).resolves.toEqual({ ok: false, error: 'TIMEOUT' });
    expect(calls[0].socket.destroyed).toBe(1);
  });

  test('an error is reported by its code', async () => {
    script({ code: 'ECONNRESET' });
    await expect(handshake(target, 'X25519', 'TLSv1.2')).resolves.toEqual({ ok: false, error: 'ECONNRESET' });
  });

  test('an error with no code is reported by its message', async () => {
    script({ message: 'socket hang up' });
    await expect(handshake(target, 'X25519', 'TLSv1.2')).resolves.toEqual({ ok: false, error: 'socket hang up' });
  });

  test('a protocol that cannot be read is "unknown"', async () => {
    script({ secure: null });
    await expect(handshake(target, 'X25519', 'TLSv1.2')).resolves.toEqual({ ok: true, protocol: 'unknown' });
  });

  test('only the first outcome counts, and the socket is closed once', async () => {
    const calls = script('secure-then-error');
    await expect(handshake(target, 'X25519', 'TLSv1.2')).resolves.toEqual({ ok: true, protocol: 'TLSv1.3' });
    expect(calls[0].socket.destroyed).toBe(1);
  });
});

describe('probeHost', () => {
  test('offers the classical groups first over TLS 1.2 or later, then each hybrid group alone over TLS 1.3', async () => {
    const calls = script({ secure: 'TLSv1.3' });
    const result = await probeHost(target, 100);
    expect(calls.map((c) => [c.options.ecdhCurve, c.options.minVersion])).toEqual([
      [CLASSICAL_GROUPS, 'TLSv1.2'],
      ...HYBRID_GROUPS.map((group) => [group, 'TLSv1.3']),
    ]);
    expect(result).toEqual({ status: 'pq', groups: HYBRID_GROUPS, protocol: 'TLSv1.3', refusal: null, error: null });
  });

  test('only the hybrid groups that completed are listed', async () => {
    script({ secure: 'TLSv1.3' }, { code: ALERT }, { secure: 'TLSv1.3' }, { code: ALERT });
    const result = await probeHost(target, 100);
    expect(result).toEqual({ status: 'pq', groups: ['SecP256r1MLKEM768'], protocol: 'TLSv1.3', refusal: null, error: null });
  });

  test('a TLS alert is the server saying no: it is not retried, and the first one is kept as the refusal', async () => {
    const calls = script({ secure: 'TLSv1.3' }, { code: ALERT }, { code: 'ERR_SSL_TLSV1_ALERT_PROTOCOL_VERSION' }, { code: ALERT });
    const result = await probeHost(target, 100);
    expect(calls).toHaveLength(4);
    expect(result).toEqual({ status: 'classical', groups: [], protocol: 'TLSv1.3', refusal: ALERT, error: null });
  });

  test('a dropped hybrid attempt is tried once more, and a second answer counts', async () => {
    const calls = script({ secure: 'TLSv1.3' }, { code: 'ECONNRESET' }, { secure: 'TLSv1.3' }, { code: ALERT });
    const result = await probeHost(target, 100);
    // classical, X25519MLKEM768 (dropped), X25519MLKEM768 again (accepted), then the other two
    expect(calls.map((c) => c.options.ecdhCurve)).toEqual([CLASSICAL_GROUPS, 'X25519MLKEM768', 'X25519MLKEM768', 'SecP256r1MLKEM768', 'SecP384r1MLKEM1024']);
    expect(result.status).toBe('pq');
    expect(result.groups).toEqual(['X25519MLKEM768']);
  });

  test('hybrid attempts that time out twice each leave the site classical, with TIMEOUT as the refusal', async () => {
    const calls = script({ secure: 'TLSv1.3' }, 'timeout');
    const result = await probeHost(target, 100);
    expect(calls).toHaveLength(1 + HYBRID_GROUPS.length * 2);
    expect(result).toEqual({ status: 'classical', groups: [], protocol: 'TLSv1.3', refusal: 'TIMEOUT', error: null });
  });

  test('an error without ALERT in its code, such as a wrong version number, is retried', async () => {
    const calls = script({ secure: 'TLSv1.2' }, { code: 'ERR_SSL_WRONG_VERSION_NUMBER' });
    const result = await probeHost(target, 100);
    expect(calls).toHaveLength(7);
    expect(result).toEqual({ status: 'classical', groups: [], protocol: 'TLSv1.2', refusal: 'ERR_SSL_WRONG_VERSION_NUMBER', error: null });
  });

  test('one failed ordinary attempt is retried before anything else', async () => {
    const calls = script({ code: 'ECONNRESET' }, { secure: 'TLSv1.2' }, { code: ALERT });
    const result = await probeHost(target, 100);
    expect(calls.map((c) => c.options.ecdhCurve).slice(0, 2)).toEqual([CLASSICAL_GROUPS, CLASSICAL_GROUPS]);
    expect(calls).toHaveLength(5);
    expect(result).toEqual({ status: 'classical', groups: [], protocol: 'TLSv1.2', refusal: ALERT, error: null });
  });

  test.each(['ENOTFOUND', 'EAI_AGAIN'])('a name that does not resolve (%s) is unreachable after two tries, with no hybrid attempt', async (code) => {
    const calls = script({ code });
    const result = await probeHost(target, 100);
    expect(calls).toHaveLength(2);
    expect(result).toEqual({ status: 'unreachable', groups: [], protocol: null, refusal: null, error: code });
  });

  test('a host that refuses every ordinary connection is unreachable; its hybrid attempts are made once each and not retried', async () => {
    const calls = script({ code: 'ECONNREFUSED' });
    const result = await probeHost(target, 100);
    expect(calls).toHaveLength(2 + HYBRID_GROUPS.length);
    expect(result).toEqual({ status: 'unreachable', groups: [], protocol: null, refusal: null, error: 'ECONNREFUSED' });
  });

  test('a host that fails the ordinary attempt but completes a hybrid one is counted as accepting it', async () => {
    script({ code: 'ECONNRESET' }, { code: 'ECONNRESET' }, { secure: 'TLSv1.3' });
    const result = await probeHost(target, 100);
    expect(result).toEqual({ status: 'pq', groups: HYBRID_GROUPS, protocol: 'TLSv1.3', refusal: null, error: null });
  });

  test('the timeout given is used for every attempt', async () => {
    const calls = script({ secure: 'TLSv1.3' });
    await probeHost(target, 321);
    expect(calls.every((c) => c.socket.timeoutMs === 321)).toBe(true);
  });
});
