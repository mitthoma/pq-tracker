'use client';

import { useState } from 'react';
import type { Row } from '@/lib/data';

interface Props {
  name: string;
  total: number;
  pq: number;
  rows: Array<Row & { detail: string }>;
}

/**
 * One sector: its count on the left, every tracked organization on the right.
 * A filled name accepted a post-quantum key exchange. Pointing at, focusing or
 * tapping a name shows what the scan saw for it.
 */
export default function SectorBlock({ name, total, pq, rows }: Props) {
  const [active, setActive] = useState<number | null>(null);
  const shown = active === null ? null : rows[active];
  const share = total === 0 ? 0 : (pq / total) * 100;

  return (
    <section className="sector" onMouseLeave={() => setActive(null)}>
      <div className="sector-head">
        <h2>{name}</h2>
        <p className="sector-count">
          {pq} of {total}
        </p>
        <div className="bar" aria-hidden="true">
          <span style={{ width: `${share}%` }} />
        </div>
        <p className="sector-detail" aria-live="polite">
          {shown ? (
            <>
              <strong>{shown.name}</strong>
              <span>{shown.host}</span>
              <span>{shown.detail}</span>
            </>
          ) : (
            <span className="hint">Select a name for details.</span>
          )}
        </p>
      </div>
      <ul className="names">
        {rows.map((row, index) => (
          <li key={row.host}>
            <button
              type="button"
              className={`name is-${row.status}${active === index ? ' is-active' : ''}`}
              onMouseEnter={() => setActive(index)}
              onFocus={() => setActive(index)}
              onClick={() => setActive(index)}
            >
              {row.name}
              <span className="sr">. {row.detail}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
