import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractTitle, gather, registrableDomain, verdict, type Fetcher } from './verify.ts';

type Reply = { status: number; location?: string; body?: string };

/** A fetcher that answers from a table and records every URL it was asked for. */
function fake(routes: Record<string, Reply>): Fetcher & { calls: string[] } {
  const calls: string[] = [];
  const fetcher = async (url: string) => {
    calls.push(url);
    const reply = routes[url];
    if (!reply) throw new Error(`no route for ${url}`);
    return { status: reply.status, location: reply.location ?? null, body: reply.body ?? '' };
  };
  return Object.assign(fetcher, { calls });
}

const page = (title: string) => `<html><head><title>${title}</title></head><body></body></html>`;

test('a direct 200 with a matching title is ok', async () => {
  const fetcher = fake({ 'https://www.chase.com/': { status: 200, body: page('Chase Bank | Credit Cards, Mortgages') } });
  const evidence = await gather('www.chase.com', fetcher);
  assert.deepEqual(evidence, {
    host: 'www.chase.com',
    finalHost: 'www.chase.com',
    status: 200,
    title: 'Chase Bank | Credit Cards, Mortgages',
    hops: 0,
  });
  assert.equal(verdict('JPMorgan Chase', evidence), 'ok');
});

test('a redirect within the same domain is followed and ok', async () => {
  const fetcher = fake({
    'https://www.idaho.gov/': { status: 301, location: 'https://idaho.gov/' },
    'https://idaho.gov/': { status: 200, body: page('Idaho.gov | The Official Website of the State of Idaho') },
  });
  const evidence = await gather('www.idaho.gov', fetcher);
  assert.equal(evidence.finalHost, 'idaho.gov');
  assert.equal(evidence.status, 200);
  assert.equal(evidence.hops, 1);
  assert.equal(verdict('State of Idaho', evidence), 'ok');
});

test('a redirect to another organization is moved', async () => {
  const fetcher = fake({
    'https://www.oldbank.com/': { status: 301, location: 'https://www.newbank.com/welcome' },
    'https://www.newbank.com/welcome': { status: 200, body: page('Old Bank is now New Bank') },
  });
  const evidence = await gather('www.oldbank.com', fetcher);
  assert.equal(evidence.finalHost, 'www.newbank.com');
  assert.equal(evidence.hops, 1);
  // Moved even though the old name is in the title.
  assert.equal(verdict('Old Bank', evidence), 'moved');
});

const blocked = { status: 403, body: page('Access Denied') };

test('a block page on a host that contains the name is ok', async () => {
  const evidence = await gather('www.wellsfargo.com', fake({ 'https://www.wellsfargo.com/': blocked }));
  assert.equal(evidence.status, 403);
  assert.equal(evidence.title, 'Access Denied');
  assert.equal(verdict('Wells Fargo', evidence), 'ok');
});

test('a block page on a host that does not contain the name needs review', async () => {
  const evidence = await gather('www.wf.com', fake({ 'https://www.wf.com/': blocked }));
  assert.equal(verdict('Wells Fargo', evidence), 'review');
});

test('common words in the name do not count as a match', async () => {
  const evidence = await gather('www.example-bank.com', fake({ 'https://www.example-bank.com/': blocked }));
  assert.equal(verdict('First National Bank', evidence), 'review');
});

/** Evidence for a single answer, no redirects. */
function seen(host: string, status: number, title: string | null): Parameters<typeof verdict>[1] {
  return { host, finalHost: host, status, title, hops: 0 };
}

test('a shared word inside a longer host label does not pass another organization', () => {
  assert.equal(verdict('First National Bank', seen('www.firsthorizon.com', 403, 'Access Denied')), 'review');
  assert.equal(verdict('First National Bank', seen('www.firsthorizon.com', 200, 'First Horizon Bank')), 'review');
});

test('the whole name, a whole host label or a whole title word on a 2xx page is ok', () => {
  assert.equal(verdict('Bank of America', seen('www.bankofamerica.com', 403, 'Access Denied')), 'ok');
  assert.equal(verdict('npm registry', seen('registry.npmjs.org', 200, null)), 'ok');
  assert.equal(
    verdict('Idaho', seen('idaho.gov', 200, 'Home | Official Website for the State of Idaho')),
    'ok',
  );
  assert.equal(verdict('Tennessee', seen('www.tn.gov', 200, 'Tennessee State Government - TN.gov')), 'ok');
  assert.equal(verdict('MIT', seen('web.mit.edu', 200, null)), 'ok');
  assert.equal(verdict('Idaho Power Co', seen('www.example.com', 200, 'Idaho.gov | The Official Website')), 'ok');
});

test('the whole name wins for a one-word name whatever the status', () => {
  assert.equal(verdict('Tennessee', seen('www.tn.gov', 403, 'Tennessee State Government')), 'ok');
});

test('a single word in the title of a page that is not 2xx does not count', () => {
  assert.equal(verdict('State of Tennessee', seen('www.tn.gov', 403, 'Tennessee State Government')), 'review');
});

test('a single word that is only part of a longer title word does not count', () => {
  assert.equal(verdict('Horizon Health', seen('www.example.com', 200, 'Firsthorizon')), 'review');
});

test('a redirect off https: stops and keeps the redirect', async () => {
  const fetcher = fake({ 'https://a.example.com/': { status: 302, location: 'http://a.example.com/' } });
  const evidence = await gather('a.example.com', fetcher);
  assert.deepEqual(fetcher.calls, ['https://a.example.com/']);
  assert.equal(evidence.finalHost, 'a.example.com');
  assert.equal(evidence.status, 302);
  assert.equal(evidence.hops, 0);
});

test('more redirects than the limit stop at the limit', async () => {
  const routes: Record<string, Reply> = {};
  for (let i = 0; i < 10; i++) routes[`https://example.com/${i}`] = { status: 302, location: `/${i + 1}` };
  routes['https://example.com/'] = { status: 302, location: '/0' };

  const fetcher = fake(routes);
  const evidence = await gather('example.com', fetcher);
  assert.equal(evidence.hops, 5);
  assert.equal(fetcher.calls.length, 6);
  assert.equal(evidence.status, 302);

  const limited = fake(routes);
  const short = await gather('example.com', limited, 2);
  assert.equal(short.hops, 2);
  assert.deepEqual(limited.calls, ['https://example.com/', 'https://example.com/0', 'https://example.com/1']);
});

test('a fetcher that throws gives review and no exception', async () => {
  const fetcher: Fetcher = async () => {
    throw new Error('connection refused');
  };
  const evidence = await gather('www.example.com', fetcher);
  assert.deepEqual(evidence, { host: 'www.example.com', finalHost: null, status: null, title: null, hops: 0 });
  assert.equal(verdict('Example', evidence), 'review');
});

test('a fetcher that throws partway keeps the last answer', async () => {
  const fetcher = fake({ 'https://www.example.com/': { status: 301, location: 'https://gone.example.com/' } });
  const evidence = await gather('www.example.com', fetcher);
  assert.equal(evidence.finalHost, 'www.example.com');
  assert.equal(evidence.status, 301);
  assert.equal(evidence.hops, 0);
});

test('a relative location is resolved against the current address', async () => {
  const fetcher = fake({
    'https://www.example.com/': { status: 302, location: '/en/home' },
    'https://www.example.com/en/home': { status: 302, location: 'index.html' },
    'https://www.example.com/en/index.html': { status: 200, body: page('Example') },
  });
  const evidence = await gather('www.example.com', fetcher);
  assert.equal(evidence.hops, 2);
  assert.equal(evidence.status, 200);
  assert.equal(evidence.title, 'Example');
  assert.equal(verdict('Example', evidence), 'ok');
});

test('registrableDomain', () => {
  assert.equal(registrableDomain('www.example.com'), 'example.com');
  assert.equal(registrableDomain('EXAMPLE.com:443'), 'example.com');
  assert.equal(registrableDomain('www.ox.ac.uk'), 'ox.ac.uk');
  assert.equal(registrableDomain('portal.ct.gov'), 'ct.gov');
});

test('extractTitle', () => {
  assert.equal(extractTitle(page('Example Bank')), 'Example Bank');
  assert.equal(
    extractTitle('<title>\n  Smith &amp; Sons&reg;\n\t&lt;Home&gt; &quot;Hi&quot; &#39;there&#39;  \n</title>'),
    'Smith & Sons® <Home> "Hi" \'there\'',
  );
  assert.equal(extractTitle('<html><head></head><body>No title here</body></html>'), null);
  assert.equal(extractTitle('<title>   </title>'), null);
  const long = 'A'.repeat(200);
  assert.equal(extractTitle(page(long)), 'A'.repeat(120));
  assert.equal(extractTitle('<title>First</title><title>Second</title>'), 'First');
});
