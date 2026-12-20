// @vitest-environment jsdom

// The rotating lattice on the home page. The browser APIs it animates with
// (requestAnimationFrame, IntersectionObserver, matchMedia, layout) are
// replaced so the frames can be stepped by hand.

import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import Lattice3D, { type LatticeLayer } from './Lattice3D';

const LAYERS: LatticeLayer[] = [
  {
    id: 'banks',
    short: 'Banks',
    name: 'Banks',
    pq: 2,
    total: 3,
    points: [
      { name: 'Alpha Bank', status: 'pq' },
      { name: 'Beta Bank', status: 'pq' },
      { name: 'Gamma Bank', status: 'classical' },
    ],
  },
  {
    id: 'states',
    short: 'States',
    name: 'U.S. states',
    pq: 0,
    total: 2,
    points: [
      { name: 'Ohio', status: 'unreachable' },
      { name: 'Utah', status: 'classical' },
    ],
  },
];

let frames: Array<(now: number) => void>;
let observed: { callback: IntersectionObserverCallback; disconnect: ReturnType<typeof vi.fn> } | null;
let reducedMotion: boolean;

beforeEach(() => {
  frames = [];
  observed = null;
  reducedMotion = false;
  vi.stubGlobal('requestAnimationFrame', (fn: (now: number) => void) => frames.push(fn));
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      disconnect = vi.fn();
      constructor(callback: IntersectionObserverCallback) {
        observed = { callback, disconnect: this.disconnect };
      }
      observe() {}
    },
  );
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce') && reducedMotion }));
  Element.prototype.setPointerCapture = vi.fn();
});

afterEach(() => {
  delete (Element.prototype as Partial<Element>).setPointerCapture;
});

/** Says the lattice is on screen. */
function show() {
  act(() => observed!.callback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
}
/** Runs the next animation frame, `ms` after now. */
function frame(ms: number) {
  const next = frames.shift();
  if (!next) throw new Error('no frame was asked for');
  act(() => next(performance.now() + ms));
}

const dots = (container: HTMLElement) => [...container.querySelectorAll<SVGCircleElement>('circle.dot')];

describe('Lattice3D', () => {
  test('draws one point per site, a halo for each that accepted, and says how many are lit', () => {
    const { container } = render(<Lattice3D layers={LAYERS} />);
    expect(screen.getByRole('img', { name: 'A rotating lattice of 5 points, one per tracked site. 2 are lit.' })).toBeInTheDocument();
    expect(dots(container).map((d) => d.getAttribute('class'))).toEqual(['dot is-pq', 'dot is-pq', 'dot is-classical', 'dot is-unreachable', 'dot is-classical']);
    expect(container.querySelectorAll('circle:not(.dot)')).toHaveLength(2);
    // Only accepted points are coloured; the rest take their colour from CSS.
    expect(dots(container)[0].getAttribute('fill')).toMatch(/^rgb\(\d+,\d+,\d+\)$/);
    expect(dots(container)[2].getAttribute('fill')).toBeNull();
  });

  test('labels each layer with its sector, its count and a link to its list', () => {
    render(<Lattice3D layers={LAYERS} />);
    const banks = screen.getByRole('link', { name: /Banks\s*2\/3\s*accept, Banks/ });
    expect(banks).toHaveAttribute('href', '#banks');
    expect(screen.getByRole('link', { name: /States\s*0\/2\s*accept, U\.S\. states/ })).toHaveAttribute('href', '#states');
  });

  test('focusing a layer label lights that layer and dims the others', () => {
    const { container } = render(<Lattice3D layers={LAYERS} />);
    const link = screen.getByRole('link', { name: /States/ });
    fireEvent.focus(link);
    expect(link.closest('li')).toHaveClass('is-on');
    const groups = [...container.querySelectorAll('svg > g')];
    expect(groups.map((g) => g.classList.contains('is-dim'))).toEqual([true, true, true, false, false]);
    fireEvent.blur(link);
    expect(container.querySelectorAll('.is-dim')).toHaveLength(0);
    fireEvent.pointerEnter(link);
    expect(link.closest('li')).toHaveClass('is-on');
    fireEvent.pointerLeave(link);
    expect(link.closest('li')).not.toHaveClass('is-on');
  });

  test('pointing at a point names it and its result, and leaving hides it', () => {
    const { container } = render(<Lattice3D layers={LAYERS} />);
    const stage = container.querySelector('.stage') as HTMLElement;
    stage.getBoundingClientRect = () => ({ left: 0, top: 0, width: 640, height: 700, right: 640, bottom: 700, x: 0, y: 0, toJSON: () => ({}) });
    const point = (i: number) => ({ clientX: Number(dots(container)[i].getAttribute('cx')), clientY: Number(dots(container)[i].getAttribute('cy')) });

    fireEvent.pointerMove(stage, point(2));
    expect(container.querySelector('.tip')).toHaveTextContent('Gamma BankClassical only');
    fireEvent.pointerMove(stage, point(0));
    expect(container.querySelector('.tip')).toHaveTextContent('Alpha BankAccepts');
    fireEvent.pointerMove(stage, point(3));
    expect(container.querySelector('.tip')).toHaveTextContent('OhioNo clear answer');
    // The layer of the point under the pointer is lit, the rest dimmed.
    expect(container.querySelectorAll('svg > g.is-dim')).toHaveLength(3);

    fireEvent.pointerMove(stage, { clientX: 5, clientY: 5 });
    expect(container.querySelector('.tip')).toBeNull();
    fireEvent.pointerMove(stage, point(0));
    fireEvent.pointerLeave(stage);
    expect(container.querySelector('.tip')).toBeNull();
  });

  test('turns on its own while on screen, and stops when scrolled away', () => {
    const { container } = render(<Lattice3D layers={LAYERS} />);
    const before = dots(container).map((d) => d.getAttribute('cx'));
    show();
    frame(50);
    const after = dots(container).map((d) => d.getAttribute('cx'));
    expect(after).not.toEqual(before);
    expect(frames).toHaveLength(1);

    act(() => observed!.callback([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(cancelAnimationFrame).toHaveBeenCalled();
    // A frame that was already queued draws once more and asks for no other.
    frame(16);
    expect(frames).toHaveLength(0);
  });

  test('holds still for a visitor who asked for less motion, but still draws', () => {
    reducedMotion = true;
    const { container } = render(<Lattice3D layers={LAYERS} />);
    show();
    frame(50);
    const first = dots(container).map((d) => d.getAttribute('cx'));
    frame(1000);
    expect(dots(container).map((d) => d.getAttribute('cx'))).toEqual(first);
  });

  test('dragging turns it by hand, and the pointer is captured', () => {
    const { container } = render(<Lattice3D layers={LAYERS} />);
    const stage = container.querySelector('.stage') as HTMLElement;
    show();
    frame(0);
    const before = dots(container).map((d) => d.getAttribute('cx'));
    fireEvent.pointerDown(stage, { clientX: 100, pointerId: 1 });
    expect(stage.setPointerCapture).toHaveBeenCalledWith(1);
    fireEvent.pointerMove(stage, { clientX: 220 });
    fireEvent.pointerUp(stage);
    frame(0);
    expect(dots(container).map((d) => d.getAttribute('cx'))).not.toEqual(before);
    fireEvent.pointerDown(stage, { clientX: 0, pointerId: 2 });
    fireEvent.pointerCancel(stage);
  });

  test('a press on a sector label is left to the link, so the click reaches it', () => {
    const { container } = render(<Lattice3D layers={LAYERS} />);
    const stage = container.querySelector('.stage') as HTMLElement;
    const link = screen.getByRole('link', { name: /States/ });
    fireEvent.pointerDown(link, { clientX: 10, pointerId: 3 });
    expect(stage.setPointerCapture).not.toHaveBeenCalled();
    // And it does not start a drag either: moving now points, not turns.
    show();
    frame(0);
    const before = dots(container).map((d) => d.getAttribute('cx'));
    fireEvent.pointerMove(stage, { clientX: 300 });
    frame(0);
    const after = dots(container).map((d) => d.getAttribute('cx'));
    // Without a drag the turn per frame is tiny; with one it would be over a radian.
    const moved = after.map((cx, i) => Math.abs(Number(cx) - Number(before[i])));
    expect(Math.max(...moved)).toBeLessThan(5);
  });

  test('stops animating and watching when it leaves the page', () => {
    const { unmount } = render(<Lattice3D layers={LAYERS} />);
    const watcher = observed!;
    unmount();
    expect(watcher.disconnect).toHaveBeenCalled();
    expect(cancelAnimationFrame).toHaveBeenCalled();
  });

  test('a long list is shrunk to fit, and an empty one draws nothing', () => {
    const many: LatticeLayer[] = [{ id: 'all', short: 'All', name: 'All', pq: 0, total: 400, points: Array.from({ length: 400 }, (_, i) => ({ name: `S${i}`, status: 'classical' as const })) }];
    const { container, unmount } = render(<Lattice3D layers={many} />);
    const xs = dots(container).map((d) => Number(d.getAttribute('cx')));
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs)).toBeLessThanOrEqual(640);
    unmount();
    const { container: empty } = render(<Lattice3D layers={[]} />);
    expect(dots(empty)).toHaveLength(0);
    expect(screen.getByRole('img', { name: 'A rotating lattice of 0 points, one per tracked site. 0 are lit.' })).toBeInTheDocument();
  });
});
