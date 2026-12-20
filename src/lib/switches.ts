// Turns the record of status changes into what a visitor wants to know: who
// switched, and who cannot make up their mind.
//
// A site with one change on record has switched. A site with two or more has
// gone back and forth, which usually means it answers differently by day or
// by network. That is not a switch, and it is not counted as one. Neither is
// any site listed in data/disputed.json, where a second network has already
// contradicted the scan.

import type { Settled } from '../../scanner/changes.ts';

export type { Settled };

export interface Change {
  /** ISO time of the scan that first saw the new status. */
  date: string;
  name: string;
  host: string;
  from: Settled;
  to: Settled;
}

export interface Switch {
  name: string;
  host: string;
  date: string;
  to: Settled;
}

export interface Wavering {
  name: string;
  host: string;
  /** Every change on record, oldest first. */
  steps: Array<{ date: string; to: Settled }>;
}

export function sortChanges(changes: Change[], unsettledHosts: string[] = []): { switched: Switch[]; wavering: Wavering[] } {
  const unsettled = new Set(unsettledHosts);
  const byHost = new Map<string, Change[]>();
  for (const change of [...changes].sort((a, b) => a.date.localeCompare(b.date))) {
    byHost.set(change.host, [...(byHost.get(change.host) ?? []), change]);
  }
  const switched: Switch[] = [];
  const wavering: Wavering[] = [];
  for (const [host, list] of byHost) {
    const latest = list[list.length - 1];
    if (list.length === 1 && !unsettled.has(host)) switched.push({ name: latest.name, host, date: latest.date, to: latest.to });
    else wavering.push({ name: latest.name, host, steps: list.map(({ date, to }) => ({ date, to })) });
  }
  switched.sort((a, b) => b.date.localeCompare(a.date));
  wavering.sort((a, b) => b.steps[b.steps.length - 1].date.localeCompare(a.steps[a.steps.length - 1].date));
  return { switched, wavering };
}

export interface Day {
  date: string;
  total: number;
  pq: number;
}

/**
 * The first and latest day that can fairly be compared. If the list of
 * tracked sites grew along the way, the comparison starts from the first day
 * with today's number of sites: 300 of 400 against 436 of 492 says nothing.
 * Null when there are not yet two such days.
 */
export function trend(history: Day[]): { from: Day; to: Day } | null {
  const days = [...history].sort((a, b) => a.date.localeCompare(b.date));
  const to = days[days.length - 1];
  if (!to) return null;
  const from = days.find((d) => d.total === to.total);
  return from && from !== to ? { from, to } : null;
}
