// The explainer's words: every step speaks to every reader, and the one
// place that quotes the scan's numbers quotes them correctly.

import { describe, expect, test } from 'vitest';
import { MYTHS, STEPS, WHO, lanes } from './content.ts';

describe('content', () => {
  test('there are three readers, each with a button label and a lane title', () => {
    expect(WHO.map((w) => w.id)).toEqual(['person', 'business', 'developer']);
    for (const w of WHO) {
      expect(w.pick.length).toBeGreaterThan(0);
      expect(w.lane.length).toBeGreaterThan(0);
    }
  });

  test('five steps, each with a title, a body and a line for every reader', () => {
    expect(STEPS).toHaveLength(5);
    expect(new Set(STEPS.map((s) => s.title)).size).toBe(5);
    for (const step of STEPS) {
      expect(step.body.text.length).toBeGreaterThan(20);
      expect(Object.keys(step.forYou).sort()).toEqual(['business', 'developer', 'person']);
      for (const claim of Object.values(step.forYou)) expect(claim.text.length).toBeGreaterThan(10);
    }
  });

  test('every lane has points with a lead, and something to do and to skip', () => {
    const all = lanes({ holdouts: 3, tls12: 1 });
    expect(Object.keys(all).sort()).toEqual(['business', 'developer', 'person']);
    for (const lane of Object.values(all)) {
      expect(lane.points.length).toBeGreaterThan(0);
      for (const point of lane.points) {
        expect(point.lead.length).toBeGreaterThan(0);
        expect(point.text.length).toBeGreaterThan(0);
      }
      expect(lane.doThis.length).toBeGreaterThan(0);
      expect(lane.skipThis.length).toBeGreaterThan(0);
    }
    // Each point is shown keyed by its lead, so a lead must not repeat within a lane.
    for (const lane of Object.values(all)) expect(new Set(lane.points.map((p) => p.lead)).size).toBe(lane.points.length);
  });

  test('the developer lane quotes the scan’s count of holdouts and of TLS 1.2 sites', () => {
    const [first] = lanes({ holdouts: 56, tls12: 21 }).developer.points;
    expect(first.lead).toBe('Check TLS 1.3 first.');
    expect(first.text).toBe('The hybrid methods are defined for TLS 1.3 only. Of the 56 tracked sites that do not accept one, 21 are still on TLS 1.2.');
  });

  test('with no holdouts, it says the rule without a count', () => {
    const [first] = lanes({ holdouts: 0, tls12: 0 }).developer.points;
    expect(first.text).toBe('The hybrid methods are defined for TLS 1.3 only. A server that tops out at TLS 1.2 cannot offer one.');
  });

  test('the other lanes do not depend on the numbers', () => {
    expect(lanes({ holdouts: 1, tls12: 1 }).person).toEqual(lanes({ holdouts: 99, tls12: 50 }).person);
    expect(lanes({ holdouts: 1, tls12: 1 }).business).toEqual(lanes({ holdouts: 99, tls12: 50 }).business);
  });

  test('four myths, each answered', () => {
    expect(MYTHS).toHaveLength(4);
    for (const myth of MYTHS) {
      expect(myth.said.length).toBeGreaterThan(0);
      expect(myth.text.length).toBeGreaterThan(0);
    }
  });
});
