import { BlockList, isIP } from 'node:net';
import { promises as dns } from 'node:dns';

const IPV4_NOT_PUBLIC: Array<[string, number]> = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
];

const IPV6_NOT_PUBLIC: Array<[string, number]> = [
  ['::', 128],
  ['::1', 128],
  // IPv4-compatible addresses (::a.b.c.d), long obsolete. Nothing public lives here.
  ['::', 96],
  ['64:ff9b::', 96],
  ['2001:db8::', 32],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
];

const notPublic = new BlockList();
for (const [network, prefix] of IPV4_NOT_PUBLIC) {
  notPublic.addSubnet(network, prefix, 'ipv4');
  // The same range inside an IPv4-mapped IPv6 address (::ffff:0:0/96), so that
  // ::ffff:127.0.0.1 and ::ffff:7f00:1 are judged by the IPv4 address they carry.
  notPublic.addSubnet(`::ffff:${network}`, 96 + prefix, 'ipv6');
}
for (const [network, prefix] of IPV6_NOT_PUBLIC) {
  notPublic.addSubnet(network, prefix, 'ipv6');
}

/** True only for an IPv4 or IPv6 address on the public internet. Anything that is not an IP address is false. */
export function isPublicAddress(ip: string): boolean {
  if (typeof ip !== 'string') return false;
  const version = isIP(ip);
  if (version !== 4 && version !== 6) return false;
  try {
    return !notPublic.check(ip, version === 4 ? 'ipv4' : 'ipv6');
  } catch {
    // A backstop only. BlockList.check does not throw on a string it cannot
    // parse: it returns false, which would read here as public. The isIP check
    // above is what keeps such strings out; on Node 24 and 26 every string isIP
    // accepts also parses as a SocketAddress, so this branch is not reached.
    return false;
  }
}

export type Lookup = (host: string) => Promise<Array<{ address: string; family: number }>>;

export type Resolved =
  | { ok: true; address: string; family: 4 | 6 }
  | { ok: false; reason: 'not_found' | 'not_public' };

const defaultLookup: Lookup = (host) => dns.lookup(host, { all: true });

/** Looks a hostname up and returns one address that is safe to connect to, or says why not. */
export async function resolvePublic(host: string, lookup: Lookup = defaultLookup): Promise<Resolved> {
  let results: Array<{ address: string; family: number }>;
  try {
    results = await lookup(host);
  } catch {
    return { ok: false, reason: 'not_found' };
  }
  if (!Array.isArray(results) || results.length === 0) {
    return { ok: false, reason: 'not_found' };
  }

  const addresses: string[] = [];
  for (const result of results) {
    const address = result?.address;
    if (typeof address !== 'string' || !isPublicAddress(address)) {
      return { ok: false, reason: 'not_public' };
    }
    addresses.push(address);
  }

  // The family is taken from the address itself, not from what the lookup claimed.
  const v4 = addresses.find((address) => isIP(address) === 4);
  if (v4 !== undefined) return { ok: true, address: v4, family: 4 };
  const v6 = addresses.find((address) => isIP(address) === 6);
  if (v6 !== undefined) return { ok: true, address: v6, family: 6 };
  return { ok: false, reason: 'not_public' };
}
