import Link from 'next/link';
import Lattice from './Lattice';
import SectorBlock from './SectorBlock';
import { describe, formatScanTime, getSnapshot, trackedCount, widestSector } from '@/lib/data';
import { REPO_URL } from '@/lib/site';

export default function Home() {
  const snap = getSnapshot();

  if (!snap.scannedAt || snap.total === 0) {
    return (
      <div className="wrap">
        <h1 className="headline">No scan has run yet.</h1>
        <p className="lede">
          {trackedCount} sites are on the list. Results appear here after the first scan finishes.
        </p>
      </div>
    );
  }

  return (
    <div className="wrap">
      <div className="hero">
        <div>
          <h1 className="headline">
            {snap.pq} of {snap.total} tracked sites accept a{' '}
            <span className="nowrap">post-quantum</span> key exchange.
          </h1>
          <p className="lede">
            Each site was offered a secure connection that only works with post-quantum key
            exchange. A lit mark accepted it.
          </p>
          <dl className="asked">
            {snap.byGroup.map(({ group, accepted }) => (
              <div key={group}>
                <dt>{group}</dt>
                <dd>{accepted} accepted</dd>
              </div>
            ))}
          </dl>
          <p className="stamp">Last scan {formatScanTime(snap.scannedAt)}</p>
        </div>
        <div>
          <Lattice sectors={snap.sectors} columns={widestSector} />
          <ul className="legend" aria-label="Legend">
            <li><span className="cell is-pq" />Accepts</li>
            <li><span className="cell is-classical" />Classical only</li>
            <li><span className="cell is-unreachable" />Could not connect</li>
          </ul>
        </div>
      </div>

      <div className="sectors">
        {snap.sectors.map((sector) => (
          <SectorBlock
            key={sector.id}
            id={sector.id}
            name={sector.name}
            total={sector.total}
            pq={sector.pq}
            rows={sector.rows.map((row) => ({ ...row, detail: describe(row) }))}
          />
        ))}
      </div>

      <details className="table-view">
        <summary>Show every result as a table</summary>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Organization</th>
                <th scope="col">Host tested</th>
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
        <p>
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
              &ldquo;Classical only&rdquo; is not a vulnerability report. It means the move has not
              happened at that address yet.
            </li>
          </ul>
          <p>
            <Link href="/method">How the scan works, in full</Link>
          </p>
        </section>
        <section>
          <h2>Why track this now</h2>
          <p>
            On December 2, 2026, the NSA told operators of U.S. national security systems to speed
            up their move to post-quantum cryptography, after AI companies disclosed findings that
            affect some cryptography in use today. U.S. agencies said those findings are not an
            immediate and widespread threat.
          </p>
          <p>
            The advice to everyone else was the same: start moving. This page records who has, at
            the one place anyone can check from outside.
          </p>
          <p>
            Reporting:{' '}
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
    </div>
  );
}
