import type { Feature, FeatureCollection, Point } from 'geojson';
import { categoryFromOsmBuilding, isCategory } from './categories';
import type {
  BuildingFeature,
  BuildingMeta,
  CampusData,
  CategoryId,
  MessInfo,
  MetaFile,
  PinProps,
  Place,
} from './types';

const empty = <T extends FeatureCollection>(): T => ({ type: 'FeatureCollection', features: [] }) as unknown as T;

async function getJSON<T>(path: string, fallback: T): Promise<T> {
  try {
    const res = await fetch(path, { cache: 'no-cache' });
    if (!res.ok) return fallback;
    return (await res.json()) as T;
  } catch {
    return fallback;
  }
}

export async function loadCampusData(): Promise<CampusData> {
  const base = '/data/';
  const [campus, buildings, walkways, water, green, osmPlaces, pins, meta, osmMeta] = await Promise.all([
    getJSON(base + 'campus.json', empty<CampusData['campus']>()),
    getJSON(base + 'buildings.json', empty<CampusData['buildings']>()),
    getJSON(base + 'walkways.json', empty<CampusData['walkways']>()),
    getJSON(base + 'water.json', empty<CampusData['water']>()),
    getJSON(base + 'green.json', empty<CampusData['green']>()),
    getJSON(base + 'places.json', empty<CampusData['osmPlaces']>()),
    getJSON(base + 'pins.json', empty<CampusData['pins']>()),
    getJSON<MetaFile>(base + 'meta.json', { buildings: {} }),
    getJSON<CampusData['osmMeta']>(base + 'osm-meta.json', null),
  ]);
  const [custom, customPaths] = await Promise.all([
    getJSON(base + 'custom-buildings.json', empty<CampusData['buildings']>()),
    getJSON(base + 'custom-walkways.json', empty<CampusData['walkways']>()),
  ]);
  return {
    campus,
    buildings: mergeCustomBuildings(buildings, custom),
    // hand-drawn paths (never touched by the OSM sync) join the routing graph at shared coordinates
    walkways: { ...walkways, features: [...walkways.features, ...(customPaths?.features ?? []).filter((f) => f?.geometry)] },
    water,
    green,
    osmPlaces,
    pins,
    meta: { buildings: meta?.buildings ?? {}, places: meta?.places ?? {}, hidePlaces: meta?.hidePlaces ?? [] },
    osmMeta,
  };
}

/**
 * Hand-drawn footprints (public/data/custom-buildings.json) for structures missing from OSM.
 * The weekly sync never touches that file. They get numbers after the OSM buildings.
 */
function mergeCustomBuildings(osm: CampusData['buildings'], custom: CampusData['buildings']): CampusData['buildings'] {
  if (!custom?.features?.length) return osm;
  let next = osm.features.reduce((m, f) => Math.max(m, f.properties.num || 0), 0);
  const extra = custom.features
    .filter((f) => f?.geometry && f.properties?.id)
    .map((f) => {
      const ring = (f.geometry.type === 'Polygon' ? f.geometry.coordinates[0] : f.geometry.coordinates[0][0]).slice(0, -1);
      const cx = ring.reduce((s, c) => s + c[0], 0) / ring.length;
      const cy = ring.reduce((s, c) => s + c[1], 0) / ring.length;
      const p = f.properties;
      return {
        ...f,
        properties: {
          id: p.id,
          num: p.num || ++next,
          name: p.name || '',
          building: p.building || 'yes',
          part: 0,
          levels: p.levels ?? null,
          height: p.height ?? null,
          amenity: p.amenity || '',
          cx: p.cx ?? Number(cx.toFixed(6)),
          cy: p.cy ?? Number(cy.toFixed(6)),
        },
      };
    });
  return { ...osm, features: [...osm.features, ...extra] };
}

/* ---------- floors / heights ---------- */

const FLOOR_HEIGHT = 3.6;
/** VIT Chennai academic blocks: AB1 has 8 floors, AB2–AB5 have 7. */
const ACADEMIC_FLOORS: Record<string, number> = { AB1: 8, AB2: 7, AB3: 7, AB4: 7, AB5: 7 };

export function academicCode(text: string): string | null {
  const m = /\b(?:AB|academic\s*block)\s*[-–]?\s*([1-5])\b/i.exec(text);
  return m ? `AB${m[1]}` : null;
}

export interface ResolvedBuilding {
  id: string;
  num: number;
  name: string;
  short?: string;
  aliases: string[];
  category: CategoryId;
  floors: number;
  floorsConfirmed: boolean;
  height: number;
  named: boolean;
  hidden: boolean;
  note?: string;
  mess?: MessInfo;
}

export function resolveBuilding(f: BuildingFeature, meta: BuildingMeta | undefined): ResolvedBuilding {
  const p = f.properties;
  const m = meta ?? {};
  const name = m.name?.trim() || p.name?.trim() || '';
  const code = academicCode([m.short, name].filter(Boolean).join(' '));
  const category: CategoryId =
    (isCategory(m.category) && m.category) || (code ? 'academic' : categoryFromOsmBuilding(p.building, p.amenity));

  let floors: number;
  let floorsConfirmed = true;
  if (m.floors && m.floors > 0) floors = m.floors;
  else if (code && ACADEMIC_FLOORS[code]) floors = ACADEMIC_FLOORS[code];
  else if (p.levels && p.levels > 0) floors = p.levels;
  else if (p.height && p.height > 0) floors = Math.max(1, Math.round(p.height / FLOOR_HEIGHT));
  else {
    floors = category === 'hostel' ? 6 : category === 'academic' ? 5 : 2;
    floorsConfirmed = false;
  }

  return {
    id: p.id,
    num: p.num,
    name: name || `Building #${p.num}`,
    short: m.short || code || undefined,
    aliases: m.aliases ?? [],
    category,
    floors,
    floorsConfirmed,
    height: floors * FLOOR_HEIGHT + 1.5,
    named: Boolean(name),
    hidden: Boolean(m.hidden),
    note: m.note,
    mess: m.mess,
  };
}

/** Building features with the resolved props the map paints with. */
export function decorateBuildings(data: CampusData, draftMeta: Record<string, BuildingMeta>, showHidden = false) {
  const features = data.buildings.features.map((f) => {
    const r = resolveBuilding(f, { ...data.meta.buildings[f.properties.id], ...draftMeta[f.properties.id] });
    return {
      ...f,
      properties: {
        ...f.properties,
        label: r.named ? r.short || r.name : '',
        displayName: r.name,
        category: r.category,
        floors: r.floors,
        height: r.height,
        hidden: r.hidden ? 1 : 0,
      },
    };
  });
  return { type: 'FeatureCollection' as const, features: showHidden ? features : features.filter((f) => !f.properties.hidden) };
}

/** Everything searchable: named buildings, OSM points of interest, custom pins. */
export function buildPlaces(
  data: CampusData,
  draftMeta: Record<string, BuildingMeta>,
  draftPins: Feature<Point, PinProps>[],
): Place[] {
  const out: Place[] = [];
  for (const f of data.buildings.features) {
    const r = resolveBuilding(f, { ...data.meta.buildings[f.properties.id], ...draftMeta[f.properties.id] });
    if (r.hidden || !r.named) continue;
    out.push({
      id: r.id,
      name: r.name,
      short: r.short,
      aliases: r.aliases,
      category: r.category,
      coord: [f.properties.cx, f.properties.cy],
      source: 'building',
      buildingId: r.id,
      floors: r.floors,
      floorsConfirmed: r.floorsConfirmed,
      note: r.note,
      num: r.num,
      mess: r.mess,
    });
  }
  const hidden = new Set(data.meta.hidePlaces ?? []);
  for (const f of data.osmPlaces.features) {
    const p = f.properties;
    if (hidden.has(p.id)) continue;
    const o = data.meta.places?.[p.id] ?? {};
    out.push({
      id: p.id,
      name: o.name?.trim() || p.name,
      aliases: o.aliases,
      note: o.note,
      category: isCategory(o.category) ? o.category : isCategory(p.category) ? p.category : 'service',
      coord: f.geometry.coordinates as [number, number],
      source: 'osm',
    });
  }
  const pinIds = new Set<string>();
  for (const f of [...draftPins, ...data.pins.features]) {
    const p = f.properties;
    if (!p?.id || pinIds.has(p.id)) continue;
    pinIds.add(p.id);
    out.push({
      id: p.id,
      name: p.name,
      aliases: p.aliases,
      category: isCategory(p.category) ? p.category : 'service',
      coord: f.geometry.coordinates as [number, number],
      source: 'pin',
      note: p.note,
    });
  }
  return out;
}

export function osmUrl(id: string): string | null {
  return /^(node|way|relation)\/\d+$/.test(id) ? `https://www.openstreetmap.org/${id}` : null;
}
