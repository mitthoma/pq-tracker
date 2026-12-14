import type { Metadata } from 'next';
import { HYBRID_GROUPS } from '../../../scanner/groups.ts';
import { getSnapshot, trackedCount } from '@/lib/data';
import { REPO_URL } from '@/lib/site';
import type { SourceId } from '@/lib/sources';
import { Cite, SourceList } from '../Sources';

/** The sources this page cites, in the order they are numbered at the foot of it. */
const METHOD_SOURCES: SourceId[] = ['rfc-10024', 'fips-203', 'nist-pqc-faq', 'nist-ir-8547', 'eo-14412', 'cloudflare-support'];

export const metadata: Metadata = {
  title: 'How the scan works',
  description: 'What the scan tests, what the three results mean, and what it cannot tell you.',
};

export const revalidate = 3600;

export default async function Method() {
  const { scanner } = await getSnapshot();

  return (
    <article className="wrap prose">
      <h1 className="plain-title">How the scan works</h1>

      <h2>What a scan does</h2>
      <p>
        Once a day, a scheduled job opens secure connections to {trackedCount} public web addresses
        on port 443. It completes the TLS handshake, records what happened and hangs up. It never
        sends a web request, so it never sees a page.
      </p>
      <p>Each address gets up to four connection attempts:</p>
      <ol>
        <li>
          One ordinary attempt, offering the key exchange methods nearly every server accepts
          today. This shows the address is reachable and which TLS version it speaks.
        </li>
        <li>
          Three TLS 1.3 attempts, each offering exactly one hybrid post-quantum method and nothing
          else: {HYBRID_GROUPS.join(', ')}. If the server completes any of them, it accepts
          post-quantum key exchange.
          <Cite ids={['rfc-10024']} order={METHOD_SOURCES} />
        </li>
      </ol>
      <p>
        Because each of those attempts offers a single method, a completed handshake can only have
        used that method. There is nothing to infer.
      </p>

      <h2>What &ldquo;hybrid post-quantum&rdquo; means</h2>
      <p>
        Key exchange is the step where your browser and a server agree on a secret key for the
        session. A hybrid method runs two exchanges together: a classical one, and ML-KEM, the
        post-quantum method NIST standardized as FIPS 203. The session key stays secret unless both
        are broken.
        <Cite ids={['rfc-10024', 'fips-203', 'nist-pqc-faq']} order={METHOD_SOURCES} />
      </p>
      <p>
        Key exchange is the part to move first because of recorded traffic. Someone who stores an
        encrypted session today can decrypt it later if the key exchange is ever broken.
        <Cite ids={['nist-ir-8547']} order={METHOD_SOURCES} />
      </p>

      <h2>The three results</h2>
      <dl>
        <dt>Accepts post-quantum key exchange</dt>
        <dd>The server completed at least one of the three hybrid attempts.</dd>
        <dt>Classical only</dt>
        <dd>The ordinary attempt worked and none of the three hybrid attempts completed.</dd>
        <dt>No clear answer</dt>
        <dd>
          Either nothing worked, after one retry (the address may block the scanner, or it may have
          been down), or a second network got a different answer from the scan. Neither is counted
          as a refusal.
        </dd>
      </dl>

      <h2>What it cannot tell you</h2>
      <ul>
        <li>
          <strong>Only one address is tested per organization.</strong> A bank&rsquo;s login page,
          mobile app and API can all be configured differently from its home page.
        </li>
        <li>
          <strong>The address is often a content delivery network.</strong> The connection from
          that network back to the organization&rsquo;s own servers is not visible from outside.
        </li>
        <li>
          <strong>Certificates are not tested.</strong> They rely on signature algorithms, which
          are a separate and later migration.
          <Cite ids={['nist-ir-8547', 'eo-14412']} order={METHOD_SOURCES} />
        </li>
        <li>
          <strong>Nothing inside is tested.</strong> Not email, VPNs, databases or stored files.
        </li>
        <li>
          <strong>One vantage point.</strong> Scans run from GitHub&rsquo;s hosted runners, which
          sit inside Microsoft&rsquo;s network. A server can answer differently depending on where
          the connection comes from, and that applies most to services Microsoft itself runs. Check
          from your own connection before quoting a result. Where someone has, and got a different
          answer, the site is shown as having no clear answer and is not counted as a yes or a no. Those
          cases are listed in{' '}
          <a href={`${REPO_URL}/blob/main/data/disputed.json`}>one file</a>, with what the second
          network saw.
        </li>
      </ul>
      <p>
        So a filled name means the move has started at the front door. An empty one means it has
        not started there. Neither says who is safe.
      </p>

      <h2>How the list is chosen</h2>
      <p>
        Mostly by hand. The sites are organizations most people would recognize, grouped by sector.
        One group is complete: all 50 U.S. state governments. The rest is not a ranking and not
        complete. Before an address is added, someone confirms that it is the one a visitor to
        that organization ends up on. The list is{' '}
        <a href={`${REPO_URL}/blob/main/data/sites.json`}>one file in the repo</a>, and anyone can{' '}
        <a href={`${REPO_URL}/issues/new`}>ask for a change</a>.
      </p>

      <h2>Check it yourself</h2>
      <p>The scanner is about a hundred lines. To test any address with it:</p>
      <pre>
        <code>{`git clone ${REPO_URL}\ncd pq-tracker\nnode scanner/scan.ts --host example.com`}</code>
      </pre>
      <p>
        It needs Node 22.20 or newer on the 22 line, or 24.5 or newer. Those ship with a version
        of OpenSSL that speaks ML-KEM.
        <Cite ids={['cloudflare-support']} order={METHOD_SOURCES} />
        {scanner ? ` The last scan ran on Node ${scanner.node.replace('v', '')} with OpenSSL ${scanner.openssl}.` : ''}
      </p>

      <h2>Corrections</h2>
      <p>
        If a result here is wrong, <a href={`${REPO_URL}/issues/new`}>open an issue</a> with the
        address and what you see. Every scan is a commit, so the history of any result is public.
      </p>

      <SourceList order={METHOD_SOURCES} />
    </article>
  );
}
