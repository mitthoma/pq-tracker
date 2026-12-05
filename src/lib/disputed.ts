// One vantage point is this tracker's biggest caveat. When someone checks a
// site from a second network and gets a different answer, the scan's "no" is
// not published as a no. The site is shown as having no clear answer, with
// what the second network saw.
//
// data/disputed.json is kept by hand, by the maintainer. It can only soften a
// "no". It never turns anything into a "yes", and it does nothing once the
// scan itself sees the site accept.

export interface Dispute {
  host: string;
  /** What the second network saw. */
  seen: 'pq';
  from: string;
  date: string;
  note: string;
}

interface Scanned {
  host: string;
  status: 'pq' | 'classical' | 'unreachable';
}

/** Rows with every disputed "classical" result moved to "unreachable" and given the dispute's note. Other rows are returned as they are. */
export function applyDisputes<T extends Scanned>(rows: T[], disputes: Dispute[]): Array<T & { disputed?: string }> {
  const byHost = new Map(disputes.map((d) => [d.host, d]));
  return rows.map((row) => {
    const dispute = byHost.get(row.host);
    if (!dispute || row.status !== 'classical') return row;
    return { ...row, status: 'unreachable' as const, disputed: dispute.note };
  });
}
