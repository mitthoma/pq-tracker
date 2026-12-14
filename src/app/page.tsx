import Link from 'next/link';
import CheckForm from './CheckForm';
import Lattice3D from './Lattice3D';
import { Cite, SourceList } from './Sources';
import { describe, explainRefusal, formatDay, formatScanTime, getData, getMovement, getSnapshot, trackedCount } from '@/lib/data';
import { reasonFor, type Reason } from '../../scanner/summary.ts';
import { REPO_URL } from '@/lib/site';
import type { SourceId } from '@/lib/sources';

/** The sources this page cites, in the order they are numbered at the foot of it. */
const HOME_SOURCES: SourceId[] = ['rfc-10024', 'fips-203', 'nsa-advisory', 'joint-statement'];

/** Why a site said no, as the end of a sentence that starts with a count. The same reasons as the table, in the same words. */
const WHY: Array<[Reason, string]> = [
  ['tls12', 'do not offer TLS 1.3, which post-quantum key exchange requires'],
  ['refused', 'refused the post-quantum offer'],
  ['dropped', 'dropped the connection when offered post-quantum'],
  ['timeout', 'did not answer the post-quantum offer'],
  ['other', 'completed no post-quantum key exchange'],
];

// Rebuilt at most once an hour, so a scan the platform has shows up without a deploy.
export const revalidate = 3600;

export default async function Home() {
  const snap = await getSnapshot();
  const { from: dataFrom } = await getData();

  if (!snap.scannedAt || snap.total === 0) {
    return (
      <div className="wrap empty">
        <h1 className="plain-title">No scan has run yet.</h1>
        <p className="lede">
          {trackedCount} sites are on the list. Results appear here after the first scan finishes.
        </p>
      </div>
    );
  }

  const holdouts = snap.sectors.flatMap((sector) =>
    sector.rows.filter((row) => row.status === 'classical').map((row) => ({ ...row, sectorName: sector.short })),
  );
  const why = WHY.map(([reason, words]) => ({ reason, words, count: holdouts.filter((row) => reasonFor(row) === reason).length })).filter((w) => w.count > 0);
  const moves = await getMovement();
  const gained = moves.switched.filter((s) => s.to === 'pq').length;
  const said = (to: 'pq' | 'classical') => (to === 'pq' ? 'accepted' : 'did not');

  return (
    // data-source says where this render's numbers came from: "platform" or "files".
    <div className="wrap" data-source={dataFrom}>
      <div className="hero">
        <div className="hero-copy">
          <h1 aria-label={`${snap.pq} of ${snap.total} tracked sites accept a post-quantum key exchange.`}>
            <span className="count" aria-hidden="true">
              {snap.pq}
            </span>
            <span className="claim" aria-hidden="true">
              of {snap.total} tracked sites accept a <span className="nowrap">post-quantum</span> key exchange.
            </span>
          </h1>
          <p className="lede">
            Each site was offered a secure connection that only works with post-quantum key
            exchange. Every point in the lattice is one site. The ones that shimmer said yes.
          </p>
          <p className="stamp">Last scan {formatScanTime(snap.scannedAt)}</p>
          <p className="hero-more">
            New to this? <Link href="/explained">Post-quantum encryption, explained without the math</Link>.
          </p>
        </div>
        <Lattice3D
          layers={snap.sectors.map((sector) => ({
            id: sector.id,
            short: sector.short,
            name: sector.name,
            pq: sector.pq,
            total: sector.total,
            points: sector.rows.map((row) => ({ name: row.name, status: row.status })),
          }))}
        />
      </div>

      {moves.trend ? (
        <section className="block moves" aria-labelledby="moves-title">
          <h2 className="block-title" id="moves-title">
            {gained > 0 ? (
              <>
                <b>{gained}</b> switched to post-quantum since {formatDay(moves.trend.from.date)}
              </>
            ) : (
              <>No site has switched to post-quantum since {formatDay(moves.trend.from.date)}</>
            )}
          </h2>
          <p className="moves-trend">
            {moves.trend.from.pq} of {moves.trend.from.total} accepted on {formatDay(moves.trend.from.date)}. {moves.trend.to.pq} did in the latest scan.
          </p>
          {moves.switched.length > 0 ? (
            <ul className="moves-list">
              {moves.switched.map((s) => (
                <li key={s.host}>
                  <span className={`pip is-${s.to}`} aria-hidden="true" />
                  <strong>{s.name}</strong>
                  <span className="moves-host">{s.host}</span>
                  <span className="moves-when">
                    {s.to === 'pq' ? 'Accepts' : 'Stopped accepting'} as of {formatDay(s.date)}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {moves.wavering.length > 0 ? (
            <>
              <h3 className="moves-sub">Back and forth, so not counted</h3>
              <ul className="moves-list">
                {moves.wavering.map((w) => (
                  <li key={w.host}>
                    <span className="pip is-unreachable" aria-hidden="true" />
                    <strong>{w.name}</strong>
                    <span className="moves-host">{w.host}</span>
                    <span className="moves-when">
                      {w.steps.map((step, i) => `${i === 0 ? said(step.to).replace(/^./, (c) => c.toUpperCase()) : said(step.to)} on ${formatDay(step.date)}`).join(', ')}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          <p className="fine">
            A switch is dated by the first daily scan that saw it. A site that flips is answering differently by day or by
            network, which is not a switch. The full record is in{' '}
            <a href={`${REPO_URL}/blob/main/data/changes.json`}>data/changes.json</a>.
          </p>
        </section>
      ) : null}

      <CheckForm />

      {holdouts.length > 0 ? (
        <section className="block">
          <h2 className="block-title">
            <b>{holdouts.length}</b> that did not
          </h2>
          <dl className="asked why">
            {why.map((w) => (
              <div key={w.reason}>
                <dt>{w.words}</dt>
                <dd>
                  <b>{w.count}</b> of {holdouts.length}
                </dd>
              </div>
            ))}
          </dl>
          <div className="table-scroll">
            <table className="holdouts">
              <thead>
                <tr>
                  <th scope="col">Organization</th>
                  <th scope="col">Address tested</th>
                  <th scope="col">What happened</th>
                </tr>
              </thead>
              <tbody>
                {holdouts.map((row) => (
                  <tr key={row.host}>
                    <th scope="row">
                      {row.name}
                      <span>{row.sectorName}</span>
                    </th>
                    <td>{row.host}</td>
                    <td>{explainRefusal(row)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="fine">
            &ldquo;Did not&rdquo; is about this one address on this one day. It is not a
            vulnerability report. <Link href="/method">What the scan can and cannot see</Link>
          </p>
        </section>
      ) : null}

      <section className="block">
        <h2 className="block-title">Everyone, by sector</h2>
        <ul className="legend" aria-label="Legend">
          <li><span className="pip is-pq" />Accepts</li>
          <li><span className="pip is-classical" />Classical only</li>
          <li><span className="pip is-unreachable" />No clear answer</li>
        </ul>
        <div className="rolls">
          {snap.sectors.map((sector) => (
            <section key={sector.id} id={sector.id} className="roll">
              <header>
                <h3>{sector.name}</h3>
                <p className="tally">
                  {sector.pq}
                  <i>/{sector.total}</i>
                </p>
              </header>
              <ul>
                {sector.rows.map((row) => (
                  <li key={row.host} className={`is-${row.status}`} title={`${row.host}: ${describe(row)}`}>
                    <span className={`pip is-${row.status}`} aria-hidden="true" />
                    {row.name}
                    <span className="sr">. {describe(row)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </section>

      <section className="block">
        <h2 className="block-title">What they said yes to</h2>
        <dl className="asked">
          {snap.byGroup.map(({ group, accepted }) => (
            <div key={group}>
              <dt>{group}</dt>
              <dd>
                <b>{accepted}</b> of {snap.total}
              </dd>
            </div>
          ))}
        </dl>
        <p className="fine">
          Three key exchange methods were offered, one at a time. Each pairs a classical exchange
          with ML-KEM, the post-quantum method NIST standardized.
          <Cite ids={['rfc-10024', 'fips-203']} order={HOME_SOURCES} />
        </p>
      </section>

      <details className="table-view">
        <summary>Show every result as a table</summary>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Organization</th>
                <th scope="col">Address tested</th>
                <th scope="col">Sector</th>
                <th scope="col">Result</th>
              </tr>
            </thead>
            <tbody>
              {snap.sectors.flatMap((sector) =>
                sector.rows.map((row) => (
                  <tr key={row.host}>
                    <th scope="row">{row.name}</th>
                    <td>{row.host}</td>
                    <td>{sector.name}</td>
                    <td>{describe(row)}</td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </div>
        <p className="fine">
          The same data as JSON: <a href={`${REPO_URL}/blob/main/data/latest.json`}>data/latest.json</a>.
        </p>
      </details>

      <div className="notes">
        <section>
          <h2>What this does and does not tell you</h2>
          <ul>
            <li>
              It tests one public web address per organization. That address is often run by a
              content delivery network, not by the organization itself.
            </li>
            <li>
              It says nothing about their apps, internal systems, stored data or certificates.
            </li>
            <li>
              Scans come from one place. A server can answer differently from somewhere else.
            </li>
          </ul>
          <p>
            <Link href="/method">How the scan works, in full</Link>
          </p>
        </section>
        <section>
          <h2>Why track this now</h2>
          <p>
            On December 2, 2026, the NSA told the owners, operators and vendors of U.S. national
            security systems to immediately accelerate their move to post-quantum cryptography.
            <Cite ids={['nsa-advisory']} order={HOME_SOURCES} /> The same day, three U.S. agencies
            said American AI companies had disclosed discoveries that affect the security of some
            cryptography in use today, and that these do not present an immediate and widespread
            threat.
            <Cite ids={['joint-statement']} order={HOME_SOURCES} />
          </p>
          <p>
            Their statement called on industry and government to upgrade quickly. This page records
            who has, at the one place anyone can check from outside.
          </p>
          <p>
            News coverage:{' '}
            <a href="https://www.nbcnews.com/tech/tech-news/tech-giants-statement-upgrade-encryption-ai-advances-anthropic-nsa-rcna612556">
              NBC News
            </a>
            ,{' '}
            <a href="https://www.aljazeera.com/news/2026/12/4/tech-giants-sound-alarm-over-encryption-tech-what-you-need-to-know">
              Al Jazeera
            </a>
            .
          </p>
        </section>
      </div>

      <SourceList order={HOME_SOURCES} />
    </div>
  );
}
