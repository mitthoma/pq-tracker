// Citations are only worth something if they cannot quietly rot. These tests
// read the page sources as text, so a footnote added to a page without a
// matching entry in that page's list fails here and not in front of a reader.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { EXPLAINED_SOURCES, LATTICE_SOURCES, MYTHS, STEPS, lanes, type Claim } from '../app/explained/content.ts';
import { SOURCES, sourceNumber, type SourceId } from './sources.ts';

const ids = Object.keys(SOURCES) as SourceId[];

function sameSet(cited: Iterable<string>, listed: readonly string[], page: string) {
  const citedSet = new Set(cited);
  assert.deepEqual([...citedSet].filter((id) => !listed.includes(id)), [], `${page} cites sources it does not list`);
  assert.deepEqual(listed.filter((id) => !citedSet.has(id)), [], `${page} lists sources it never cites`);
  assert.equal(new Set(listed).size, listed.length, `${page} lists a source twice`);
}

/** Pulls the ids out of every `ids={[...]}` and the page's own list out of `const NAME: SourceId[] = [...]`. */
function readPage(path: string, listName: string) {
  const text = readFileSync(new URL(path, import.meta.url), 'utf8');
  const quoted = (s: string) => [...s.matchAll(/'([a-z0-9-]+)'/g)].map((m) => m[1]);
  const cited = [...text.matchAll(/ids=\{\[([^\]]*)\]\}/g)].flatMap((m) => quoted(m[1]));
  const list = text.match(new RegExp(`const ${listName}: SourceId\\[\\] = \\[([^\\]]*)\\]`));
  assert.ok(list, `${path} has no ${listName}`);
  return { cited, listed: quoted(list[1]) };
}

test('every source is a complete entry with a unique https link', () => {
  const urls = new Set<string>();
  for (const id of ids) {
    const s = SOURCES[id];
    assert.match(s.url, /^https:\/\/[^\s]+$/, `${id} needs an https link`);
    assert.ok(!urls.has(s.url), `${id} repeats a link`);
    urls.add(s.url);
    for (const field of [s.title, s.publisher, s.date, s.used]) assert.ok(field.trim().length > 3, `${id} has an empty field`);
  }
});

test('a source is numbered by its place in the page list, and zero when the page forgot it', () => {
  assert.equal(sourceNumber(['fips-203', 'rfc-10024'], 'rfc-10024'), 2);
  assert.equal(sourceNumber(['fips-203'], 'rfc-10024'), 0);
});

test('the explainer lists exactly the sources its copy cites', () => {
  const claims: Claim[] = [
    ...STEPS.flatMap((s) => [s.body, ...Object.values(s.forYou)]),
    ...Object.values(lanes({ holdouts: 12, tls12: 7 })).flatMap((l) => l.points),
    ...Object.values(lanes({ holdouts: 0, tls12: 0 })).flatMap((l) => l.points),
    ...MYTHS,
  ];
  sameSet([...claims.flatMap((c) => c.sources ?? []), ...LATTICE_SOURCES], EXPLAINED_SOURCES, '/explained');
});

test('the home and method pages list exactly the sources they cite', () => {
  for (const [path, listName, page] of [
    ['../app/page.tsx', 'HOME_SOURCES', '/'],
    ['../app/method/page.tsx', 'METHOD_SOURCES', '/method'],
  ] as const) {
    const { cited, listed } = readPage(path, listName);
    assert.ok(cited.length > 0, `${page} cites nothing`);
    for (const id of [...cited, ...listed]) assert.ok(id in SOURCES, `${page} names an unknown source: ${id}`);
    sameSet(cited, listed, page);
  }
});

test('no source in the registry is unused', () => {
  const used = new Set<string>([
    ...EXPLAINED_SOURCES,
    ...readPage('../app/page.tsx', 'HOME_SOURCES').listed,
    ...readPage('../app/method/page.tsx', 'METHOD_SOURCES').listed,
  ]);
  assert.deepEqual(ids.filter((id) => !used.has(id)), []);
});
