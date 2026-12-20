// @vitest-environment jsdom

// The lattice toy: guess which point the nudged one came from.

import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import LatticeToy from './LatticeToy';

// The drawing is 440 x 320, centred, with the lattice repeating along
// (44, 7) and (-9, 42). The first secret point is (i, j) = (1, 0).
const at = (i: number, j: number) => ({ x: 220 + i * 44 + j * -9, y: 160 + i * 7 + j * 42 });

function setup() {
  const user = userEvent.setup();
  const { container } = render(<LatticeToy />);
  const point = (i: number, j: number) => {
    const { x, y } = at(i, j);
    const g = [...container.querySelectorAll('g.ex-pt')].find((el) => {
      const dot = el.querySelector('.ex-pt-dot')!;
      return Number(dot.getAttribute('cx')) === x && Number(dot.getAttribute('cy')) === y;
    });
    if (!g) throw new Error(`no lattice point at ${i},${j}`);
    return g as SVGGElement;
  };
  const say = () => container.querySelector('.ex-toy-say')!;
  const ring = () => container.querySelector('.ex-nudged-ring')!;
  return { user, container, point, say, ring };
}

describe('LatticeToy', () => {
  test('draws only the lattice points that fit inside the picture, and asks for a guess', () => {
    const { container, say } = setup();
    const dots = [...container.querySelectorAll('.ex-pt-dot')];
    expect(dots.length).toBeGreaterThan(20);
    for (const dot of dots) {
      const x = Number(dot.getAttribute('cx'));
      const y = Number(dot.getAttribute('cy'));
      expect(x).toBeGreaterThan(14);
      expect(x).toBeLessThan(440 - 14);
      expect(y).toBeGreaterThan(14);
      expect(y).toBeLessThan(320 - 14);
    }
    expect(say()).toHaveTextContent('Click the one it came from.');
    expect(say()).toHaveAttribute('aria-live', 'polite');
    expect(container.querySelector('.ex-pt-line')).toBeNull();
  });

  test('the nudged point starts a fixed distance from the secret point, so the server and browser agree', () => {
    const { ring } = setup();
    const origin = at(1, 0);
    const dx = Number(ring().getAttribute('cx')) - origin.x;
    const dy = Number(ring().getAttribute('cy')) - origin.y;
    expect(Math.hypot(dx, dy)).toBeCloseTo(0.32 * 34, 5);
  });

  test('the right guess is praised and lights the point', async () => {
    const { user, point, say, container } = setup();
    await user.click(point(1, 0));
    expect(say()).toHaveTextContent('That is the one. On a flat page, anyone can do this.');
    expect(point(1, 0).querySelector('.ex-pt-dot')).toHaveClass('is-origin');
    expect(container.querySelector('.ex-pt-line')).not.toBeNull();
  });

  test('a wrong guess is marked, and the real starting point is shown', async () => {
    const { user, point, say } = setup();
    await user.click(point(0, 0));
    expect(say()).toHaveTextContent(/^Not that one\./);
    expect(point(0, 0).querySelector('.ex-pt-dot')).toHaveClass('is-wrong');
    expect(point(1, 0).querySelector('.ex-pt-dot')).toHaveClass('is-origin');
  });

  test('"Show the answer" gives the answer', async () => {
    const { user, say } = setup();
    await user.click(screen.getByRole('button', { name: 'Show the answer' }));
    expect(say()).toHaveTextContent('That is the one.');
  });

  test('moving the slider changes the nudge and clears the guess', async () => {
    const { user, point, say, ring } = setup();
    await user.click(point(0, 0));
    const before = ring().getAttribute('cx');
    fireEvent.change(screen.getByLabelText('Size of the nudge'), { target: { value: '0.9' } });
    expect(say()).toHaveTextContent('Click the one it came from.');
    expect(ring().getAttribute('cx')).not.toBe(before);
    const origin = at(1, 0);
    expect(Math.hypot(Number(ring().getAttribute('cx')) - origin.x, Number(ring().getAttribute('cy')) - origin.y)).toBeCloseTo(0.9 * 34, 5);
  });

  test('"Pick a new point" moves the secret to a point near the middle and clears the guess', async () => {
    vi.spyOn(Math, 'random').mockReturnValueOnce(0).mockReturnValueOnce(0.5);
    const { user, point, say, ring } = setup();
    await user.click(point(0, 0));
    await user.click(screen.getByRole('button', { name: 'Pick a new point' }));
    expect(say()).toHaveTextContent('Click the one it came from.');
    // Math.random() = 0 picks the first inner point, (-2, -1); 0.5 turns the nudge by pi.
    const origin = at(-2, -1);
    expect(Number(ring().getAttribute('cx'))).toBeCloseTo(origin.x - 0.32 * 34, 5);
    expect(Number(ring().getAttribute('cy'))).toBeCloseTo(origin.y, 5);
    await user.click(point(-2, -1));
    expect(say()).toHaveTextContent('That is the one.');
  });
});
