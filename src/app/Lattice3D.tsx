'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Status } from '../../scanner/probe.ts';

export interface LatticeLayer {
  id: string;
  short: string;
  name: string;
  pq: number;
  total: number;
  points: Array<{ name: string; status: Status }>;
}

/*
 * The scan as a crystal. ML-KEM, the method being tracked, is lattice
 * cryptography, so the sites are drawn as a lattice: one layer per sector,
 * one point per site. A point that shimmers accepted a post-quantum key
 * exchange. A hollow one did not.
 *
 * Everything is drawn in a fixed 640 x 700 coordinate space and scaled by the
 * browser, so the first frame is rendered on the server and nothing jumps.
 */

const W = 640;
const H = 700;
const CX = 408; // the crystal sits right of center; sector labels take the left
const CY = 350;
const MIN_COLS = 5;
const EXTENT = 5.9; // the widest crystal, in lattice units, that fills the drawing at full scale
const STEP = 1; // distance between neighbours in a layer
const RISE = 0.82; // distance between layers
const TILT = 0.2; // radians: how far the top leans toward the viewer
const CAMERA = 11;
const UNIT = 74; // pixels per lattice unit
const START = 0.62; // the angle of the first frame
const SPIN = 0.11; // radians per second

// Pearl: the colors a thin film throws back. Used only on points that accepted.
const PEARL = [
  [164, 235, 255],
  [201, 190, 255],
  [255, 214, 233],
  [255, 241, 199],
];

function pearl(t: number): string {
  const f = (((t % 1) + 1) % 1) * PEARL.length;
  const a = PEARL[Math.floor(f) % PEARL.length];
  const b = PEARL[(Math.floor(f) + 1) % PEARL.length];
  const m = f - Math.floor(f);
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * m));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

interface Point {
  x: number;
  y: number;
  z: number;
  layer: number;
  name: string;
  status: Status;
}

/**
 * How much to shrink the crystal so it still fits as the list grows. Layers
 * stay roughly square, so a longer list makes the crystal wider and deeper
 * as well as taller.
 */
function shape(layers: LatticeLayer[]) {
  const largest = Math.max(1, ...layers.map((l) => l.points.length));
  const cols = Math.max(MIN_COLS, Math.ceil(Math.sqrt(largest)));
  const rows = Math.ceil(largest / cols);
  const extent = Math.max((layers.length - 1) * RISE, Math.hypot(cols - 1, rows - 1) * STEP);
  return { cols, rows, fit: Math.min(1, EXTENT / extent) };
}

function project(p: { x: number; y: number; z: number }, yaw: number, fit: number) {
  const x1 = p.x * Math.cos(yaw) + p.z * Math.sin(yaw);
  const z1 = -p.x * Math.sin(yaw) + p.z * Math.cos(yaw);
  const y2 = p.y * Math.cos(TILT) - z1 * Math.sin(TILT);
  const z2 = p.y * Math.sin(TILT) + z1 * Math.cos(TILT);
  // The camera backs away as the crystal shrinks, so the perspective looks the same at any size.
  const camera = CAMERA / fit;
  const k = camera / (camera - z2);
  return { sx: CX + x1 * UNIT * fit * k, sy: CY - y2 * UNIT * fit * k, k, depth: z2 * fit };
}

const n1 = (v: number) => v.toFixed(1);

export default function Lattice3D({ layers }: { layers: LatticeLayer[] }) {
  const { points, edges, rises, fit } = useMemo(() => {
    const points: Point[] = [];
    const at = new Map<string, number>();
    const { cols: COLS, rows, fit } = shape(layers);
    layers.forEach((layer, li) => {
      layer.points.forEach((site, i) => {
        const c = i % COLS;
        const r = Math.floor(i / COLS);
        at.set(`${li}:${c}:${r}`, points.length);
        points.push({
          x: (c - (COLS - 1) / 2) * STEP,
          z: (r - (rows - 1) / 2) * STEP,
          y: ((layers.length - 1) / 2 - li) * RISE,
          layer: li,
          name: site.name,
          status: site.status,
        });
      });
    });
    // Lines between neighbours in a layer, and between a point and the one below it.
    const edges: Array<[number, number]> = [];
    const rises: Array<[number, number]> = [];
    for (const [key, index] of at) {
      const [li, c, r] = key.split(':').map(Number);
      const right = at.get(`${li}:${c + 1}:${r}`);
      const back = at.get(`${li}:${c}:${r + 1}`);
      const below = at.get(`${li + 1}:${c}:${r}`);
      if (right !== undefined) edges.push([index, right]);
      if (back !== undefined) edges.push([index, back]);
      if (below !== undefined) rises.push([index, below]);
    }
    return { points, edges, rises, fit };
  }, [layers]);

  // Points get smaller as the crystal gets denser, but never too small to hover.
  const dotScale = Math.max(0.62, Math.pow(fit, 0.7));
  const radius = (status: Point['status']) => (status === 'pq' ? 4.3 : status === 'classical' ? 3.4 : 1.5) * dotScale;

  const frame = (yaw: number) => {
    const projected = points.map((p) => project(p, yaw, fit));
    const line = (pairs: Array<[number, number]>) =>
      pairs.map(([a, b]) => `M${n1(projected[a].sx)} ${n1(projected[a].sy)}L${n1(projected[b].sx)} ${n1(projected[b].sy)}`).join('');
    return { projected, edgePath: line(edges), risePath: line(rises) };
  };

  const first = useMemo(() => frame(START), [points]); // eslint-disable-line react-hooks/exhaustive-deps

  const stage = useRef<HTMLDivElement>(null);
  const edgeRef = useRef<SVGPathElement>(null);
  const riseRef = useRef<SVGPathElement>(null);
  const dots = useRef<Array<SVGCircleElement | null>>([]);
  const halos = useRef<Array<SVGCircleElement | null>>([]);
  const live = useRef({ yaw: START, held: false, dragging: false, lastX: 0, screen: first.projected });
  // The hovered point and where it was on screen when picked. The crystal stops
  // turning while a point is held, so the spot stays right for the tooltip.
  const [hover, setHover] = useState<{ i: number; sx: number; sy: number } | null>(null);
  const [layerHover, setLayerHover] = useState<number | null>(null);
  const activeLayer = hover !== null ? points[hover.i].layer : layerHover;

  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let last = performance.now();
    let visible = true;

    const draw = () => {
      const state = live.current;
      const { projected, edgePath, risePath } = frame(state.yaw);
      state.screen = projected;
      edgeRef.current?.setAttribute('d', edgePath);
      riseRef.current?.setAttribute('d', risePath);
      for (let i = 0; i < points.length; i++) {
        const p = projected[i];
        const dot = dots.current[i];
        if (!dot) continue;
        const near = Math.min(1, Math.max(0, (p.depth + 2.8) / 5.6));
        const lit = points[i].status === 'pq';
        const base = radius(points[i].status);
        dot.setAttribute('cx', n1(p.sx));
        dot.setAttribute('cy', n1(p.sy));
        dot.setAttribute('r', n1(base * p.k));
        dot.setAttribute('opacity', (0.38 + 0.62 * near).toFixed(2));
        if (lit) {
          const color = pearl(state.yaw * 0.35 + i * 0.137 + points[i].layer * 0.09);
          dot.setAttribute('fill', color);
          const halo = halos.current[i];
          if (halo) {
            halo.setAttribute('cx', n1(p.sx));
            halo.setAttribute('cy', n1(p.sy));
            halo.setAttribute('r', n1(base * p.k * 2.7));
            halo.setAttribute('fill', color);
            halo.setAttribute('opacity', (0.05 + 0.11 * near).toFixed(2));
          }
        }
      }
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const state = live.current;
      if (!still && !state.held && !state.dragging) state.yaw += SPIN * dt;
      draw();
      if (visible) raf = requestAnimationFrame(tick);
    };

    // Stop drawing when the crystal is scrolled out of view.
    const watcher = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      cancelAnimationFrame(raf);
      if (visible) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    });
    if (stage.current) watcher.observe(stage.current);

    return () => {
      cancelAnimationFrame(raf);
      watcher.disconnect();
    };
  }, [points]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pointer position in the 640 x 700 drawing space.
  const toDrawing = (e: React.PointerEvent) => {
    const box = stage.current!.getBoundingClientRect();
    return { x: ((e.clientX - box.left) / box.width) * W, y: ((e.clientY - box.top) / box.height) * H };
  };

  const onMove = (e: React.PointerEvent) => {
    const state = live.current;
    if (state.dragging) {
      state.yaw += (e.clientX - state.lastX) * 0.009;
      state.lastX = e.clientX;
      return;
    }
    const { x, y } = toDrawing(e);
    let best = -1;
    let bestDistance = (18 * dotScale) ** 2;
    state.screen.forEach((p, i) => {
      const d = (p.sx - x) ** 2 + (p.sy - y) ** 2;
      if (d < bestDistance) {
        bestDistance = d;
        best = i;
      }
    });
    state.held = best !== -1;
    const at = best === -1 ? null : { i: best, sx: state.screen[best].sx, sy: state.screen[best].sy };
    setHover((prev) => (at === null ? null : prev?.i === at.i ? prev : at));
  };

  const shown = hover === null ? null : { point: points[hover.i], at: hover };
  const accepted = layers.reduce((n, l) => n + l.pq, 0);

  return (
    <div
      ref={stage}
      className="stage"
      onPointerMove={onMove}
      onPointerDown={(e) => {
        // A press on a sector label is a click on its link. Capturing the
        // pointer here would send the click to the stage instead.
        if ((e.target as Element).closest('a')) return;
        live.current.dragging = true;
        live.current.lastX = e.clientX;
        e.currentTarget.setPointerCapture(e.pointerId);
        setHover(null);
      }}
      onPointerUp={() => (live.current.dragging = false)}
      onPointerCancel={() => (live.current.dragging = false)}
      onPointerLeave={() => {
        live.current.held = false;
        setHover(null);
      }}
    >
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`A rotating lattice of ${points.length} points, one per tracked site. ${accepted} are lit.`}>
        <path ref={riseRef} className="rise" d={first.risePath} />
        <path ref={edgeRef} className="edge" d={first.edgePath} />
        {points.map((p, i) => {
          const s = first.projected[i];
          const lit = p.status === 'pq';
          const base = radius(p.status);
          const dim = activeLayer !== null && activeLayer !== p.layer;
          const color = lit ? pearl(START * 0.35 + i * 0.137 + p.layer * 0.09) : undefined;
          return (
            <g key={i} className={dim ? 'is-dim' : undefined}>
              {lit ? (
                <circle
                  ref={(el) => { halos.current[i] = el; }}
                  cx={n1(s.sx)} cy={n1(s.sy)} r={n1(base * s.k * 2.7)} fill={color} opacity="0.12"
                />
              ) : null}
              <circle
                ref={(el) => { dots.current[i] = el; }}
                className={`dot is-${p.status}`}
                cx={n1(s.sx)} cy={n1(s.sy)} r={n1(base * s.k)} fill={color}
              />
            </g>
          );
        })}
      </svg>

      <ol className="layers">
        {layers.map((layer, li) => {
          const y = project({ x: 0, y: ((layers.length - 1) / 2 - li) * RISE, z: 0 }, 0, fit).sy;
          return (
            <li key={layer.id} style={{ top: `${(y / H) * 100}%` }} className={activeLayer === li ? 'is-on' : undefined}>
              <a
                href={`#${layer.id}`}
                onPointerEnter={() => setLayerHover(li)}
                onPointerLeave={() => setLayerHover(null)}
                onFocus={() => setLayerHover(li)}
                onBlur={() => setLayerHover(null)}
              >
                <span>{layer.short}</span>
                <b>
                  {layer.pq}/{layer.total}
                  <span className="sr"> accept, {layer.name}</span>
                </b>
              </a>
            </li>
          );
        })}
      </ol>

      {shown ? (
        <div className={`tip${shown.at.sx > W * 0.62 ? ' is-left' : ''}`} style={{ left: `${(shown.at.sx / W) * 100}%`, top: `${(shown.at.sy / H) * 100}%` }}>
          <strong>{shown.point.name}</strong>
          <span>
            {shown.point.status === 'pq' ? 'Accepts' : shown.point.status === 'classical' ? 'Classical only' : 'No clear answer'}
          </span>
        </div>
      ) : null}
    </div>
  );
}
