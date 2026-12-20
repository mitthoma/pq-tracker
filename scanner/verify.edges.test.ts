// Edge cases of verify.ts that verify.test.ts does not reach: input that is
// not a URL, odd redirects, odd pages, and names with nothing to match on.

import { describe, expect, test } from 'vitest';
import { extractTitle, gather, registrableDomain, verdict, type Evidence, type Fetcher } from './verify.ts';

const never: Fetcher = async (url) => {
  throw new Error(`should not have asked for ${url}`);
};

const evidence = (finalHost: string | null, status: number | null, title: string | null, host = finalHost ?? 'example.com'): Evidence => ({ host, finalHost, status, title, hops: 0 });

describe('gather', () => {
  test('a host that cannot be part of a URL asks for nothing and gives empty evidence', async () => {
    await expect(gather('exa mple.com', never)).resolves.toEqual({ host: 'exa mple.com', finalHost: null, status: null, title: null, hops: 0 });
  });

  test('a redirect to something that is not a URL stops at the redirect', async () => {
    const fetcher: Fetcher = async () => ({ status: 301, location: 'https://[not-a-host/', body: '<title>Moved</title>' });
    await expect(gather('example.com', fetcher)).resolves.toEqual({ host: 'example.com', finalHost: 'example.com', status: 301, title: 'Moved', hops: 0 });
  });

  test('a 3xx with no location is the answer, not a redirect', async () => {
    const calls: string[] = [];
    const fetcher: Fetcher = async (url) => {
      calls.push(url);
      return { status: 304, location: null, body: '' };
    };
    const seen = await gather('example.com', fetcher);
    expect(calls).toEqual(['https://example.com/']);
    expect(seen).toMatchObject({ status: 304, hops: 0, title: null });
  });

  test('a 4xx with a location header is not followed', async () => {
    const fetcher: Fetcher = async () => ({ status: 404, location: 'https://elsewhere.example/', body: '' });
    await expect(gather('example.com', fetcher)).resolves.toMatchObject({ finalHost: 'example.com', status: 404, hops: 0 });
  });

  test('a body that is not text gives no title instead of an error', async () => {
    const fetcher: Fetcher = async () => ({ status: 200, location: null, body: undefined as unknown as string });
    await expect(gather('example.com', fetcher)).resolves.toMatchObject({ status: 200, title: null });
  });

  test('a limit of zero follows no redirect', async () => {
    const fetcher: Fetcher = async () => ({ status: 302, location: '/next', body: '' });
    await expect(gather('example.com', fetcher, 0)).resolves.toMatchObject({ status: 302, hops: 0 });
  });

  test('the host is recorded without its port and in lower case, as the URL reads it', async () => {
    const fetcher: Fetcher = async () => ({ status: 200, location: null, body: '' });
    await expect(gather('WWW.Example.com', fetcher)).resolves.toMatchObject({ host: 'WWW.Example.com', finalHost: 'www.example.com' });
  });
});

describe('verdict', () => {
  test('no answer at all needs review', () => {
    expect(verdict('Example', evidence(null, null, null, 'example.com'))).toBe('review');
  });

  test('a name with no letters or digits never matches anything', () => {
    expect(verdict('!!!', evidence('example.com', 200, '!!! Example'))).toBe('review');
  });

  test('a one-word name must appear whole; a word of it is not enough', () => {
    expect(verdict('Examples', evidence('www.example.com', 200, 'Example'))).toBe('review');
    expect(verdict('Example', evidence('www.example.com', 500, null))).toBe('ok');
  });

  test('a word shorter than four letters does not count on its own', () => {
    expect(verdict('Big Co Inc', evidence('www.co.example', 200, 'Big Business'))).toBe('review');
  });

  test('a page that never answered with a status does not lend its title words', () => {
    expect(verdict('Northern Lights Utility', evidence('example.com', null, 'Northern'))).toBe('review');
  });

  test('a host label that is a whole distinctive word of the name is enough, whatever the page says', () => {
    expect(verdict('Northern Lights Utility', evidence('northern.example.com', 503, null, 'northern.example.com'))).toBe('ok');
  });

  test('ending up on another registrable domain is moved, even when the name matches', () => {
    expect(verdict('Example', evidence('example.net', 200, 'Example', 'example.com'))).toBe('moved');
  });
});

describe('registrableDomain', () => {
  test('a name with one label is itself', () => {
    expect(registrableDomain('localhost')).toBe('localhost');
  });

  test('a two-letter country code keeps three labels only under a known second level', () => {
    expect(registrableDomain('www.bbc.co.uk')).toBe('bbc.co.uk');
    expect(registrableDomain('www.example.de')).toBe('example.de');
    expect(registrableDomain('shop.example.io')).toBe('example.io');
    expect(registrableDomain('a.b.net.au')).toBe('b.net.au');
  });

  test('a trailing empty port is dropped too', () => {
    expect(registrableDomain('www.example.com:')).toBe('example.com');
  });
});

describe('extractTitle', () => {
  test('a title tag with attributes, or with space before its closing bracket, is read', () => {
    expect(extractTitle('<TITLE lang="en">Hello</TITLE >')).toBe('Hello');
  });

  test('entities are decoded in one pass, so an escaped entity stays escaped', () => {
    expect(extractTitle('<title>&amp;lt;b&amp;gt;</title>')).toBe('&lt;b&gt;');
  });

  test('an unknown entity is left as it is', () => {
    expect(extractTitle('<title>A &nbsp; B &copy;</title>')).toBe('A &nbsp; B &copy;');
  });

  test('a title that is never closed is no title', () => {
    expect(extractTitle('<title>Unclosed')).toBeNull();
  });
});
