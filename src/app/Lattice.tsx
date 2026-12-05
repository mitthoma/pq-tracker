import type { SectorView } from '@/lib/data';

/**
 * The whole scan in one block: a row per sector, a cell per site.
 * A lit cell accepted a post-quantum key exchange.
 *
 * The cells are decoration for sighted readers. The same information is in
 * each row's count, and in full in the sector lists below, so the cells are
 * hidden from screen readers and each row is a link to its list.
 */
export default function Lattice({ sectors, columns }: { sectors: SectorView[]; columns: number }) {
  return (
    <div className="lattice">
      {sectors.map((sector) => (
        <a key={sector.id} href={`#${sector.id}`} className="lattice-row">
          <span className="lattice-label">{sector.short}</span>
          <span className="lattice-cells" style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }} aria-hidden="true">
            {sector.rows.map((row, column) => (
              <span
                key={row.host}
                className={`cell is-${row.status}`}
                style={{ animationDelay: `${column * 28}ms` }}
                title={row.name}
              />
            ))}
          </span>
          <span className="lattice-count">
            {sector.pq}/{sector.total}
            <span className="sr"> accept, {sector.name}</span>
          </span>
        </a>
      ))}
    </div>
  );
}
