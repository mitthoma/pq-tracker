import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPublicAddress, resolvePublic, type Lookup } from './address.ts';

function notPublic(...addresses: string[]) {
  for (const address of addresses) assert.equal(isPublicAddress(address), false, `${address} should not be public`);
}

function isPublic(...addresses: string[]) {
  for (const address of addresses) assert.equal(isPublicAddress(address), true, `${address} should be public`);
}

test('an address inside every reserved IPv4 range is not public', () => {
  notPublic(
    '0.0.0.0', '0.255.255.255', // 0.0.0.0/8
    '10.0.0.0', '10.1.2.3', '10.255.255.255', // 10.0.0.0/8
    '100.64.0.0', '100.100.100.100', '100.127.255.255', // 100.64.0.0/10
    '127.0.0.1', '127.255.255.255', // 127.0.0.0/8
    '169.254.0.1', '169.254.169.254', // 169.254.0.0/16, including cloud metadata
    '172.16.0.0', '172.20.1.1', '172.31.255.255', // 172.16.0.0/12
    '192.0.0.1', // 192.0.0.0/24
    '192.0.2.1', // 192.0.2.0/24
    '192.168.0.0', '192.168.1.1', '192.168.255.255', // 192.168.0.0/16
    '198.18.0.1', '198.19.255.255', // 198.18.0.0/15
    '198.51.100.1', // 198.51.100.0/24
    '203.0.113.1', // 203.0.113.0/24
    '224.0.0.1', '239.255.255.255', // 224.0.0.0/4
    '240.0.0.1', '255.255.255.255', // 240.0.0.0/4
  );
});

test('the first address just outside the private and shared ranges is public', () => {
  isPublic(
    '9.255.255.255', '11.0.0.0', // around 10.0.0.0/8
    '172.15.255.255', '172.32.0.0', // around 172.16.0.0/12
    '192.167.255.255', '192.169.0.0', // around 192.168.0.0/16
    '100.63.255.255', '100.128.0.0', // around 100.64.0.0/10
  );
});

test('an address inside every reserved IPv6 range is not public', () => {
  notPublic(
    '::', // ::/128
    '::1', // ::1/128
    '64:ff9b::808:808', '64:ff9b::7f00:1', // 64:ff9b::/96
    '2001:db8::1', '2001:db8:ffff::1', // 2001:db8::/32
    'fc00::1', 'fd12:3456:789a::1', // fc00::/7
    'fe80::1', 'febf::1', // fe80::/10
    'ff02::1', 'ff00::', // ff00::/8
  );
});

test('an IPv4-mapped IPv6 address is judged by the IPv4 address inside it', () => {
  notPublic('::ffff:127.0.0.1', '::ffff:7f00:1', '::FFFF:7F00:1', '0:0:0:0:0:ffff:7f00:1');
  notPublic('::ffff:10.0.0.1', '::ffff:a00:1', '::ffff:169.254.169.254', '::ffff:a9fe:a9fe', '::ffff:192.168.1.1');
  isPublic('::ffff:8.8.8.8', '::ffff:808:808');
});

test('well-known public resolvers are public', () => {
  isPublic('8.8.8.8', '1.1.1.1', '2606:4700:4700::1111');
});

test('anything that is not an IP address is not public', () => {
  notPublic('', 'example.com', '1.2.3', '999.1.1.1', 'localhost', ' 8.8.8.8', '8.8.8.8 ', '[::1]');
});

function fake(result: Array<{ address: string; family: number }>): Lookup {
  return async () => result;
}

test('resolvePublic: a lookup that throws is not_found', async () => {
  const lookup: Lookup = async () => {
    throw Object.assign(new Error('getaddrinfo ENOTFOUND'), { code: 'ENOTFOUND' });
  };
  assert.deepEqual(await resolvePublic('nowhere.example', lookup), { ok: false, reason: 'not_found' });
});

test('resolvePublic: a lookup that throws synchronously is not_found', async () => {
  const lookup = (() => {
    throw new Error('boom');
  }) as unknown as Lookup;
  assert.deepEqual(await resolvePublic('nowhere.example', lookup), { ok: false, reason: 'not_found' });
});

test('resolvePublic: an empty result is not_found', async () => {
  assert.deepEqual(await resolvePublic('empty.example', fake([])), { ok: false, reason: 'not_found' });
});

test('resolvePublic: one public IPv4 address is returned', async () => {
  assert.deepEqual(await resolvePublic('a.example', fake([{ address: '8.8.8.8', family: 4 }])), {
    ok: true,
    address: '8.8.8.8',
    family: 4,
  });
});

test('resolvePublic: IPv4 is returned even when IPv6 is listed first', async () => {
  const lookup = fake([
    { address: '2606:4700:4700::1111', family: 6 },
    { address: '1.1.1.1', family: 4 },
    { address: '1.0.0.1', family: 4 },
  ]);
  assert.deepEqual(await resolvePublic('a.example', lookup), { ok: true, address: '1.1.1.1', family: 4 });
});

test('resolvePublic: IPv6 only returns the first IPv6 address', async () => {
  const lookup = fake([
    { address: '2606:4700:4700::1111', family: 6 },
    { address: '2606:4700:4700::1001', family: 6 },
  ]);
  assert.deepEqual(await resolvePublic('a.example', lookup), {
    ok: true,
    address: '2606:4700:4700::1111',
    family: 6,
  });
});

test('resolvePublic: one private address among public ones refuses the whole name', async () => {
  const lookup = fake([
    { address: '8.8.8.8', family: 4 },
    { address: '10.0.0.5', family: 4 },
    { address: '2606:4700:4700::1111', family: 6 },
  ]);
  assert.deepEqual(await resolvePublic('mixed.example', lookup), { ok: false, reason: 'not_public' });
});

test('resolvePublic: an IPv4-mapped loopback address is refused', async () => {
  const lookup = fake([
    { address: '1.1.1.1', family: 4 },
    { address: '::ffff:127.0.0.1', family: 6 },
  ]);
  assert.deepEqual(await resolvePublic('mapped.example', lookup), { ok: false, reason: 'not_public' });
  assert.deepEqual(await resolvePublic('mapped.example', fake([{ address: '::ffff:7f00:1', family: 6 }])), {
    ok: false,
    reason: 'not_public',
  });
});

test('resolvePublic: an answer that is not an IP address is refused', async () => {
  assert.deepEqual(await resolvePublic('odd.example', fake([{ address: 'localhost', family: 4 }])), {
    ok: false,
    reason: 'not_public',
  });
});

// The tests below were added in review. Each one was chosen because a mutation
// of address.ts that it now catches passed every test above.

test('the upper half of the NAT64 and multicast ranges is not public', () => {
  // Pins the full prefix length: 64:ff9b::/97 and ff00::/9 would pass the range tests above.
  notPublic('64:ff9b::8000:0', '64:ff9b::ffff:ffff', 'ff80::1', 'ffff::1', 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff');
});

test('the first address just outside the NAT64, multicast and documentation ranges is public', () => {
  isPublic('64:ff9b::1:0:0', '64:ff9b:1::', 'feff:ffff::1', '2001:db7:ffff::1', '2001:db9::1');
});

test('a zone suffix does not hide a loopback or link-local address', async () => {
  // BlockList judges the address and ignores the %zone, so fe80::1%eth0 is fe80::1.
  notPublic('::1%lo0', 'fe80::1%eth0', 'fe80::1%0', '::ffff:127.0.0.1%lo0');
  assert.deepEqual(await resolvePublic('zoned.example', fake([{ address: 'fe80::1%eth0', family: 6 }])), {
    ok: false,
    reason: 'not_public',
  });
});

test('resolvePublic: a lookup that resolves to something other than an array is not_found, and does not throw', async () => {
  for (const odd of [undefined, null, {}, 'string', 42]) {
    const lookup = (async () => odd) as unknown as Lookup;
    assert.deepEqual(await resolvePublic('odd.example', lookup), { ok: false, reason: 'not_found' }, `lookup resolved to ${String(odd)}`);
  }
});

test('resolvePublic: the family comes from the address, not from what the lookup claimed', async () => {
  const lying = fake([
    { address: '2606:4700:4700::1111', family: 4 },
    { address: '1.1.1.1', family: 6 },
  ]);
  assert.deepEqual(await resolvePublic('lying.example', lying), { ok: true, address: '1.1.1.1', family: 4 });
  assert.deepEqual(await resolvePublic('lying6.example', fake([{ address: '2606:4700:4700::1111', family: 4 }])), {
    ok: true,
    address: '2606:4700:4700::1111',
    family: 6,
  });
});

test('isPublicAddress: obsolete IPv4-compatible addresses are not public', () => {
  for (const ip of ['::127.0.0.1', '::7f00:1', '::10.0.0.1', '::8.8.8.8']) {
    assert.equal(isPublicAddress(ip), false, ip);
  }
});
