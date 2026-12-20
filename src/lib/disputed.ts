// One vantage point is this tracker's biggest caveat. When someone checks a
// site from a second network and gets a different answer, the scan's result
// is not published as a yes or as a no. The site is shown as having no clear
// answer, with what the second network saw.
//
// data/disputed.json is kept by hand, by the maintainer. It can only soften a
// result. It never turns anything into a "yes" or a "no", and it does nothing
// while the scan agrees with what the second network saw.

import type { Settled } from '../../scanner/changes.ts';
import type { Status } from '../../scanner/probe.ts';

export interface Dispute {
  host: string;
  /** What the second network saw. */
  seen: Settled;
  from: string;
  date: string;
  note: string;
}

interface Scanned {
  host: string;
  status: Status;
}

/** Rows where the scan and a second network disagree, moved to "unreachable" and given the dispute's note. Other rows are returned as they are. */
export function applyDisputes<T extends Scanned>(rows: T[], disputes: Dispute[]): Array<T & { disputed?: string }> {
  const byHost = new Map(disputes.map((d) => [d.host, d]));
  return rows.map((row) => {
    const dispute = byHost.get(row.host);
    if (!dispute || row.status === 'unreachable' || row.status === dispute.seen) return row;
    return { ...row, status: 'unreachable' as const, disputed: dispute.note };
  });
}
