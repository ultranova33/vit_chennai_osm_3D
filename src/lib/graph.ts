import distance from '@turf/distance';
import type { LineFC, LngLat, RouteResult } from './types';

export const WALK_SPEED = 1.3; // m/s

const key = (c: LngLat) => `${c[0].toFixed(6)},${c[1].toFixed(6)}`;
const meters = (a: LngLat, b: LngLat) => distance(a, b, { units: 'meters' });

export interface Graph {
  coords: LngLat[];
  adj: { to: number; w: number }[][];
}

export function buildGraph(lines: LineFC, filter?: (highway: string) => boolean): Graph {
  const index = new Map<string, number>();
  const coords: LngLat[] = [];
  const adj: { to: number; w: number }[][] = [];
  const node = (c: LngLat) => {
    const k = key(c);
    let i = index.get(k);
    if (i === undefined) {
      i = coords.length;
      index.set(k, i);
      coords.push([c[0], c[1]]);
      adj.push([]);
    }
    return i;
  };
  for (const f of lines.features) {
    const hw = String((f.properties as { highway?: string } | null)?.highway ?? '');
    if (filter && !filter(hw)) continue;
    const g = f.geometry;
    const parts = g.type === 'LineString' ? [g.coordinates] : g.coordinates;
    // steps are slower to walk — weight them a bit heavier
    const factor = hw === 'steps' ? 1.6 : 1;
    for (const part of parts) {
      for (let i = 1; i < part.length; i++) {
        const a = node(part[i - 1] as LngLat);
        const b = node(part[i] as LngLat);
        if (a === b) continue;
        const w = meters(coords[a], coords[b]) * factor;
        adj[a].push({ to: b, w });
        adj[b].push({ to: a, w });
      }
    }
  }
  return { coords, adj };
}

export function nearestNode(g: Graph, c: LngLat): { i: number; d: number } {
  let best = -1;
  let bestD = Infinity;
  // cheap equirectangular pre-filter, exact distance for the winner
  const cos = Math.cos((c[1] * Math.PI) / 180);
  for (let i = 0; i < g.coords.length; i++) {
    const dx = (g.coords[i][0] - c[0]) * cos;
    const dy = g.coords[i][1] - c[1];
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best < 0 ? { i: -1, d: Infinity } : { i: best, d: meters(c, g.coords[best]) };
}

/** Binary min-heap keyed by distance. */
class Heap {
  private a: [number, number][] = [];
  get size() {
    return this.a.length;
  }
  push(item: [number, number]) {
    const a = this.a;
    a.push(item);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p][0] <= a[i][0]) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop(): [number, number] | undefined {
    const a = this.a;
    if (!a.length) return undefined;
    const top = a[0];
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

export function dijkstra(g: Graph, s: number, t: number): number[] | null {
  const n = g.coords.length;
  const dist = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  dist[s] = 0;
  const h = new Heap();
  h.push([0, s]);
  while (h.size) {
    const [d, u] = h.pop()!;
    if (d > dist[u]) continue;
    if (u === t) break;
    for (const { to, w } of g.adj[u]) {
      const nd = d + w;
      if (nd < dist[to]) {
        dist[to] = nd;
        prev[to] = u;
        h.push([nd, to]);
      }
    }
  }
  if (!Number.isFinite(dist[t])) return null;
  const path: number[] = [];
  for (let u = t; u !== -1; u = prev[u]) path.push(u);
  return path.reverse();
}

function pathLength(coords: LngLat[]) {
  let m = 0;
  for (let i = 1; i < coords.length; i++) m += meters(coords[i - 1], coords[i]);
  return m;
}

/** Walking route between two arbitrary points, snapped onto the footpath network. */
export function walkRoute(g: Graph, from: LngLat, to: LngLat): RouteResult {
  const straight = (): RouteResult => {
    const m = meters(from, to);
    return { coords: [from, to], meters: m, seconds: m / WALK_SPEED, straight: true };
  };
  if (!g.coords.length) return straight();
  const a = nearestNode(g, from);
  const b = nearestNode(g, to);
  if (a.i < 0 || b.i < 0) return straight();
  const path = a.i === b.i ? [a.i] : dijkstra(g, a.i, b.i);
  if (!path) return straight();
  const coords: LngLat[] = [from, ...path.map((i) => g.coords[i]), to];
  const m = pathLength(coords);
  // If the network detour is absurd compared to the straight line, trust the straight line
  const direct = meters(from, to);
  if (direct > 0 && m > direct * 4 && m - direct > 600) return straight();
  return { coords, meters: m, seconds: m / WALK_SPEED, straight: false };
}

/** Largest connected component (node indices). */
export function largestComponent(g: Graph): number[] {
  const seen = new Uint8Array(g.coords.length);
  let best: number[] = [];
  for (let s = 0; s < g.coords.length; s++) {
    if (seen[s]) continue;
    const comp: number[] = [];
    const stack = [s];
    seen[s] = 1;
    while (stack.length) {
      const u = stack.pop()!;
      comp.push(u);
      for (const { to } of g.adj[u]) if (!seen[to]) ((seen[to] = 1), stack.push(to));
    }
    if (comp.length > best.length) best = comp;
  }
  return best;
}

export function formatDistance(m: number): string {
  if (m < 1000) return `${Math.max(5, Math.round(m / 5) * 5)} m`;
  return `${(m / 1000).toFixed(m < 10000 ? 2 : 1)} km`;
}
export function formatEta(sec: number): string {
  const min = Math.max(1, Math.round(sec / 60));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}
