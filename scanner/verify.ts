// Gathers evidence that an address belongs to the organization it is listed
// under: where a plain GET / ends up, and what the page calls itself.
//
// It proves nothing on its own. It gives a person something to read before a
// site is added, and flags the cases that need a closer look.
//
//   node scanner/verify.ts "Name=host" ["Name=host" ...]

export interface Evidence {
  host: string; // the address that was asked about
  finalHost: string | null; // where a plain GET / ends up after redirects, or null if it never answered
  status: number | null; // the last HTTP status, or null
  title: string | null; // the page's <title>, trimmed, at most 120 characters, or null
  hops: number; // redirects followed
}

export type Fetcher = (url: string) => Promise<{ status: number; location: string | null; body: string }>;

type FetchResult = Awaited<ReturnType<Fetcher>>;

const SECOND_LEVEL = new Set(['co', 'ac', 'gov', 'org', 'com', 'net']);
const TITLE_LIMIT = 120;
const DEFAULT_MAX_HOPS = 5;

export function registrableDomain(host: string): string {
  const bare = host.toLowerCase().replace(/:\d*$/, '');
  const labels = bare.split('.');
  const last = labels[labels.length - 1] ?? '';
  const beforeLast = labels[labels.length - 2] ?? '';
  const keep = last.length === 2 && SECOND_LEVEL.has(beforeLast) ? 3 : 2;
  return labels.slice(-keep).join('.');
}

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&reg;': '®',
};

export function extractTitle(html: string): string | null {
  const match = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(html);
  if (!match) return null;
  // One pass, so "&amp;lt;" becomes "&lt;" and not "<".
  const text = match[1]
    .replace(/\s+/g, ' ')
    .replace(/&(?:amp|lt|gt|quot|#39|reg);/g, (entity) => ENTITIES[entity])
    .trim()
    .slice(0, TITLE_LIMIT);
  return text === '' ? null : text;
}

export async function gather(host: string, fetcher: Fetcher, maxHops: number = DEFAULT_MAX_HOPS): Promise<Evidence> {
  const evidence: Evidence = { host, finalHost: null, status: null, title: null, hops: 0 };

  let url: URL;
  let response: FetchResult;
  try {
    url = new URL(`https://${host}/`);
    response = await fetcher(url.href);
  } catch {
    return evidence;
  }
  record(evidence, url, response);

  // Every field describes the last request that answered. A redirect that is
  // not followed, or whose target fails, leaves the evidence at the response
  // that sent it, and hops counts only redirects whose target answered.
  while (isRedirect(response) && evidence.hops < maxHops) {
    let next: URL;
    try {
      next = new URL(response.location as string, url);
    } catch {
      return evidence;
    }
    if (next.protocol !== 'https:') return evidence;

    try {
      response = await fetcher(next.href);
    } catch {
      return evidence;
    }
    url = next;
    evidence.hops += 1;
    record(evidence, url, response);
  }
  return evidence;
}

function isRedirect(response: FetchResult): boolean {
  return response.status >= 300 && response.status <= 399 && Boolean(response.location);
}

function record(evidence: Evidence, url: URL, response: FetchResult): void {
  evidence.finalHost = url.hostname;
  evidence.status = response.status;
  evidence.title = extractTitle(typeof response.body === 'string' ? response.body : '');
}

const COMMON_WORDS = new Set([
  'bank',
  'health',
  'university',
  'state',
  'department',
  'group',
  'national',
  'federal',
  'office',
  'center',
  'services',
  'first',
  'united',
  'american',
  'community',
  'citizens',
  'trust',
  'union',
  'general',
  'city',
  'county',
  'capital',
  'financial',
  'insurance',
  'energy',
  'medical',
  'hospital',
  'college',
  'school',
  'systems',
  'international',
  'global',
  'company',
  'corporation',
  'credit',
  'savings',
  'mutual',
]);

function squash(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

function splitWords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== '');
}

function nameAppears(name: string, title: string | null, finalHost: string, status: number | null): boolean {
  // The whole name, squashed, anywhere in the squashed title or host. Checked first and wins.
  // An empty needle would match anything, so a name with no letters or digits never appears.
  const whole = squash(name);
  if (whole !== '' && [squash(title ?? ''), squash(finalHost)].some((haystack) => haystack.includes(whole))) {
    return true;
  }

  // A single word of a name of more than one word counts only when it matches
  // a whole host label, or a whole title word on a 2xx page.
  const words = splitWords(name);
  if (words.length < 2) return false;
  const labels = new Set(finalHost.toLowerCase().split('.'));
  const titleWords = status !== null && status >= 200 && status <= 299 ? new Set(splitWords(title ?? '')) : new Set();
  return words
    .filter((word) => word.length >= 4 && !COMMON_WORDS.has(word))
    .some((word) => labels.has(word) || titleWords.has(word));
}

export function verdict(name: string, evidence: Evidence): 'ok' | 'moved' | 'review' {
  if (evidence.finalHost === null) return 'review';
  if (registrableDomain(evidence.finalHost) !== registrableDomain(evidence.host)) return 'moved';
  return nameAppears(name, evidence.title, evidence.finalHost, evidence.status) ? 'ok' : 'review';
}

const USER_AGENT = 'pq-tracker-verify (+https://github.com/mitthoma/pq-tracker)';
const TIMEOUT_MS = 10_000;

const realFetcher: Fetcher = async (url) => {
  const response = await fetch(url, {
    redirect: 'manual',
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'user-agent': USER_AGENT },
  });
  const body = await response.text();
  return { status: response.status, location: response.headers.get('location'), body };
};

async function main(args: string[]): Promise<number> {
  if (args.length === 0) {
    console.error('usage: node scanner/verify.ts "Name=host" ["Name=host" ...]');
    return 1;
  }
  let failed = false;
  for (const arg of args) {
    const split = arg.lastIndexOf('=');
    const name = split === -1 ? '' : arg.slice(0, split).trim();
    const host = split === -1 ? '' : arg.slice(split + 1).trim();
    if (name === '' || host === '') {
      console.error(`not "Name=host": ${arg}`);
      failed = true;
      continue;
    }
    const evidence = await gather(host, realFetcher);
    console.log(
      [
        verdict(name, evidence).padEnd(6),
        name,
        host,
        evidence.finalHost ?? '-',
        evidence.status ?? '-',
        evidence.title ?? '-',
      ].join('  '),
    );
  }
  return failed ? 1 : 0;
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}
