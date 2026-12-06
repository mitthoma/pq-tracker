import { reasonFor, type Reason } from '../../scanner/summary.ts';

// Kept apart from data.ts, which imports JSON files, so that it can be tested with node --test.

const SENTENCES: Record<Reason, string> = {
  tls12: 'Does not offer TLS 1.3, which post-quantum key exchange requires',
  refused: 'Refused the post-quantum offer',
  dropped: 'Dropped the connection when offered post-quantum',
  timeout: 'Did not answer the post-quantum offer',
  other: 'No post-quantum key exchange completed',
};

/** Why a site landed in "classical only", in words a non-specialist can follow. */
export function explainRefusal(row: { status: string; protocol: string | null; refusal?: string | null }): string {
  return SENTENCES[reasonFor(row) ?? 'other'];
}
