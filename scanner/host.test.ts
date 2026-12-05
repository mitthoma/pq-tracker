import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeHost } from './host.ts';

test('a full URL becomes its bare hostname', () => {
  assert.equal(normalizeHost('https://Example.com/path?q=1'), 'example.com');
  assert.equal(normalizeHost('http://example.com'), 'example.com');
  assert.equal(normalizeHost('HTTPS://WWW.EXAMPLE.COM/'), 'www.example.com');
});

test('whitespace is trimmed and capitals are lowercased', () => {
  assert.equal(normalizeHost('  Example.COM\t'), 'example.com');
});

test('a path, query or fragment is dropped', () => {
  assert.equal(normalizeHost('example.com/a/b'), 'example.com');
  assert.equal(normalizeHost('example.com?x=1'), 'example.com');
  assert.equal(normalizeHost('example.com#top'), 'example.com');
  assert.equal(normalizeHost('https://example.com:443/a?b#c'), 'example.com');
});

test('a trailing dot is dropped', () => {
  assert.equal(normalizeHost(' example.com. '), 'example.com');
  assert.equal(normalizeHost('https://example.com./x'), 'example.com');
});

test('port 443 is dropped and any other port is refused', () => {
  assert.equal(normalizeHost('example.com:443'), 'example.com');
  assert.equal(normalizeHost('example.com:8443'), null);
  assert.equal(normalizeHost('example.com:80'), null);
  assert.equal(normalizeHost('https://example.com:4430/'), null);
  assert.equal(normalizeHost('example.com:'), null);
});

test('empty input is refused', () => {
  assert.equal(normalizeHost(''), null);
  assert.equal(normalizeHost('   '), null);
  assert.equal(normalizeHost('https://'), null);
  assert.equal(normalizeHost('.'), null);
});

test('a name with no dot is refused', () => {
  assert.equal(normalizeHost('localhost'), null);
  assert.equal(normalizeHost('https://localhost/'), null);
});

test('IP addresses are refused', () => {
  assert.equal(normalizeHost('10.0.0.1'), null);
  assert.equal(normalizeHost('https://192.168.1.1:443/'), null);
  assert.equal(normalizeHost('[::1]'), null);
  assert.equal(normalizeHost('::1'), null);
  assert.equal(normalizeHost('https://[2001:db8::1]/'), null);
});

test('characters other than letters, digits, hyphens and dots are refused', () => {
  assert.equal(normalizeHost('exa mple.com'), null);
  assert.equal(normalizeHost('not_a_host'), null);
  assert.equal(normalizeHost('under_score.com'), null);
  assert.equal(normalizeHost('user@example.com'), null);
  assert.equal(normalizeHost('exämple.com'), null);
  assert.equal(normalizeHost('ftp://example.com'), null);
});

test('a label that starts or ends with a hyphen is refused', () => {
  assert.equal(normalizeHost('-bad.com'), null);
  assert.equal(normalizeHost('bad-.com'), null);
  assert.equal(normalizeHost('good.-bad.com'), null);
  assert.equal(normalizeHost('a-b.com'), 'a-b.com');
  assert.equal(normalizeHost('xn--bcher-kva.example'), 'xn--bcher-kva.example');
});

test('empty labels are refused', () => {
  assert.equal(normalizeHost('example..com'), null);
  assert.equal(normalizeHost('.example.com'), null);
  assert.equal(normalizeHost('example.com..'), null);
});

test('a label longer than 63 characters is refused', () => {
  assert.equal(normalizeHost(`${'a'.repeat(63)}.com`), `${'a'.repeat(63)}.com`);
  assert.equal(normalizeHost(`${'a'.repeat(64)}.com`), null);
});

test('a name longer than 253 characters is refused', () => {
  const label = 'a'.repeat(63);
  const at253 = [label, label, label, 'a'.repeat(57), 'com'].join('.');
  assert.equal(at253.length, 253);
  assert.equal(normalizeHost(at253), at253);
  assert.equal(normalizeHost(at253 + '.'), at253);
  const at254 = 'a' + at253;
  assert.equal(normalizeHost(at254), null);
});
