// resolvePublic with its default lookup, which asks the system resolver.
// The resolver is replaced at the boundary, so nothing goes out.

import { promises as dns } from 'node:dns';
import { expect, test, vi } from 'vitest';
import { isPublicAddress, resolvePublic } from './address.ts';

test('with no lookup given, the system resolver is asked for every address of the name', async () => {
  const lookup = vi.spyOn(dns, 'lookup').mockResolvedValue([{ address: '93.184.215.14', family: 4 }] as never);
  await expect(resolvePublic('example.com')).resolves.toEqual({ ok: true, address: '93.184.215.14', family: 4 });
  expect(lookup).toHaveBeenCalledWith('example.com', { all: true });
});

test('a name the system resolver cannot find is not_found', async () => {
  vi.spyOn(dns, 'lookup').mockRejectedValue(Object.assign(new Error('getaddrinfo ENOTFOUND nowhere.invalid'), { code: 'ENOTFOUND' }));
  await expect(resolvePublic('nowhere.invalid')).resolves.toEqual({ ok: false, reason: 'not_found' });
});

test('a name the system resolver points at loopback is not_public', async () => {
  vi.spyOn(dns, 'lookup').mockResolvedValue([{ address: '127.0.0.1', family: 4 }, { address: '::1', family: 6 }] as never);
  await expect(resolvePublic('localhost.example')).resolves.toEqual({ ok: false, reason: 'not_public' });
});

test('an answer with a missing or empty entry refuses the whole name', async () => {
  const odd = [[null], [{}], [{ address: 42, family: 4 }], [{ address: '8.8.8.8', family: 4 }, undefined]];
  for (const answer of odd) {
    await expect(resolvePublic('odd.example', async () => answer as never)).resolves.toEqual({ ok: false, reason: 'not_public' });
  }
});

test('isPublicAddress refuses anything that is not a string', () => {
  for (const value of [undefined, null, 8, {}, ['8.8.8.8']]) {
    expect(isPublicAddress(value as unknown as string)).toBe(false);
  }
});
