// Why a site said no, in one word, so the daily history can count each reason.
// src/lib/refusal.ts turns these into the sentences shown on the site.

export type Reason = 'tls12' | 'refused' | 'dropped' | 'timeout' | 'other';

type ReasonRow = { status: string; protocol: string | null; refusal?: string | null };

/** Why a classical row said no, or null for any row that is not classical. */
export function reasonFor(row: ReasonRow): Reason | null {
  if (row.status !== 'classical') return null;
  const how = row.refusal ?? '';
  if (row.protocol === 'TLSv1.2' || how.includes('PROTOCOL_VERSION')) return 'tls12';
  if (how.includes('HANDSHAKE_FAILURE')) return 'refused';
  if (how === 'ECONNRESET') return 'dropped';
  if (how === 'TIMEOUT') return 'timeout';
  return 'other';
}

/** How many classical rows said no for each reason. Every reason is present, starting at 0. */
export function countReasons(rows: ReasonRow[]): Record<Reason, number> {
  const counts: Record<Reason, number> = { tls12: 0, refused: 0, dropped: 0, timeout: 0, other: 0 };
  for (const row of rows) {
    const reason = reasonFor(row);
    if (reason !== null) counts[reason]++;
  }
  return counts;
}
