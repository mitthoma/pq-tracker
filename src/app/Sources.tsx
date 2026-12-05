import { SOURCES, sourceNumber, type SourceId } from '@/lib/sources';
import { REPO_URL } from '@/lib/site';

/** The small numbers after a claim. Each links to that source in the list at the foot of the page. */
export function Cite({ ids, order }: { ids?: readonly SourceId[]; order: readonly SourceId[] }) {
  if (!ids || ids.length === 0) return null;
  return (
    <sup className="cite">
      {ids.map((id) => {
        const n = sourceNumber(order, id);
        return (
          <a key={id} href={`#source-${id}`} aria-label={`Source ${n}: ${SOURCES[id].title}`}>
            {n}
          </a>
        );
      })}
    </sup>
  );
}

export function SourceList({ order }: { order: readonly SourceId[] }) {
  return (
    <section className="block sources" id="sources" aria-labelledby="sources-title">
      <h2 className="block-title" id="sources-title">Sources</h2>
      <p className="fine">
        Numbers in the text point here. Scan results are this site&rsquo;s own measurements, and every one is a commit
        in the <a href={`${REPO_URL}/commits/main/data`}>public repo</a>. If a source does not say what this site
        says it does, <a href={`${REPO_URL}/issues/new`}>open an issue</a>.
      </p>
      <ol>
        {order.map((id) => {
          const s = SOURCES[id];
          return (
            <li key={id} id={`source-${id}`}>
              <a href={s.url}>{s.title}</a>
              <span className="sources-by">
                {s.publisher}. {s.date}.
              </span>
              <span className="sources-used">Used for: {s.used}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
