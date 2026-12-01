import distance from '@turf/distance';
import { buildGraph, dijkstra, largestComponent, type Graph } from './graph';
import type { LineFC, LngLat } from './types';

const VEHICLE_ROADS = new Set(['service', 'residential', 'unclassified', 'tertiary', 'secondary', 'living_street', 'road']);

export interface Loop {
  coords: LngLat[];
  cum: number[];
  total: number;
}

/**
 * Decorative shuttle loop: drive between the two most distant points of the
 * largest internal road network and back. Purely ambient — not a real timetable.
 */
export function buildShuttleLoop(walkways: LineFC): Loop | null {
  const g: Graph = buildGraph(walkways, (hw) => VEHICLE_ROADS.has(hw));
  const comp = largestComponent(g);
  if (comp.length < 4) return null;
  const far = (from: number) => {
    let best = from;
    let bestD = -1;
    for (const i of comp) {
      const d = distance(g.coords[from], g.coords[i]);
      if (d > bestD) ((bestD = d), (best = i));
    }
    return best;
  };
  const a = far(comp[0]);
  const b = far(a);
  const path = dijkstra(g, a, b);
  if (!path || path.length < 2) return null;
  const there = path.map((i) => g.coords[i]);
  const coords = [...there, ...there.slice(0, -1).reverse()];
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + distance(coords[i - 1], coords[i], { units: 'meters' }));
  const total = cum[cum.length - 1];
  return total > 50 ? { coords, cum, total } : null;
}

export function pointAt(loop: Loop, meters: number): { coord: LngLat; bearing: number } {
  const d = ((meters % loop.total) + loop.total) % loop.total;
  let lo = 0;
  let hi = loop.cum.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (loop.cum[mid] <= d) lo = mid;
    else hi = mid;
  }
  const a = loop.coords[lo];
  const b = loop.coords[hi];
  const seg = loop.cum[hi] - loop.cum[lo] || 1;
  const t = (d - loop.cum[lo]) / seg;
  const bearing = (Math.atan2(b[0] - a[0], b[1] - a[1]) * 180) / Math.PI;
  return { coord: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], bearing };
}
