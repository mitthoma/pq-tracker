// Turns what people paste (a URL, a hostname with a path, stray spaces or
// capitals) into a bare public hostname, or null if it cannot be one.
//
// Strict on purpose: this is also the input check for anything that takes a
// hostname from a person.

const MAX_LENGTH = 253;
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function normalizeHost(input: string): string | null {
  let host = input.trim().toLowerCase();

  host = host.replace(/^https?:\/\//, '');

  const end = host.search(/[/?#]/);
  if (end !== -1) host = host.slice(0, end);

  // The scanner only connects to 443, so that is the only port that can be dropped.
  // Any other port leaves a ':' behind, which the character check below refuses.
  if (host.endsWith(':443')) host = host.slice(0, -':443'.length);

  if (host.endsWith('.')) host = host.slice(0, -1);

  if (host === '' || host.length > MAX_LENGTH) return null;

  const labels = host.split('.');
  if (labels.length < 2) return null;
  if (!labels.every((label) => LABEL.test(label))) return null;

  // No top-level domain is all digits, so this refuses IPv4 addresses (and
  // shortened forms like 10.1). IPv6 is refused by the character check.
  if (/^[0-9]+$/.test(labels[labels.length - 1])) return null;

  return host;
}
