#!/usr/bin/env node
/**
 * sync-osm.mjs — pulls VIT Chennai campus data from OpenStreetMap (Overpass API)
 * and writes static GeoJSON into public/data/.
 *
 * Writes (machine-generated, safe to overwrite):
 *   public/data/campus.json     campus boundary polygon
 *   public/data/buildings.json  building footprints (id, num, name, levels, …)
 *   public/data/walkways.json   footpaths + internal roads (routing graph source)
 *   public/data/water.json      ponds / lakes / water bodies
 *   public/data/green.json      grass, trees, parks, sports pitches
 *   public/data/places.json     named OSM points of interest (amenities, shops, gates…)
 *   public/data/osm-meta.json   sync timestamp + counts
 *
 * Never touches the hand-maintained files:
 *   public/data/meta.json  (building names / floors / categories)
 *   public/data/pins.json  (custom pins)
 *
 * Usage: node scripts/sync-osm.mjs
 */
import { writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import osmtogeojson from 'osmtogeojson';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import centroid from '@turf/centroid';
import bbox from '@turf/bbox';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public', 'data');

// VIT Chennai, Vandalur–Kelambakkam Road
const CENTER = { lat: 12.8406, lon: 80.1534 };
// Fallback box if OSM has no campus boundary (≈1.6 km × 1.6 km around centre)
const FALLBACK_BBOX = [80.1455, 12.8335, 80.1615, 12.8480];

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function overpass(query, label) {
  let wait = 4000;
  for (let attempt = 0; attempt < 3; attempt++) {
    for (const url of ENDPOINTS) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 150_000);
      try {
        process.stdout.write(`  · ${label} via ${new URL(url).host} … `);
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'User-Agent': 'vitmap-chennai-sync/1.0 (static campus map)',
          },
          body: 'data=' + encodeURIComponent(query),
          signal: ctrl.signal,
        });
        const text = await res.text();
        if (!res.ok || text.trimStart().startsWith('<') || text.startsWith('#')) {
          console.log(`HTTP ${res.status}`);
          continue;
        }
        const json = JSON.parse(text);
        if (json.remark && /runtime error|timed out/i.test(json.remark)) {
          console.log('server remark: ' + json.remark.slice(0, 80));
          continue;
        }
        console.log(`ok (${json.elements?.length ?? 0} elements)`);
        return json;
      } catch (err) {
        console.log(err.name === 'AbortError' ? 'timeout' : String(err.message || err));
      } finally {
        clearTimeout(timer);
      }
    }
    console.log(`  all endpoints failed, retrying in ${wait / 1000}s`);
    await sleep(wait);
    wait *= 2;
  }
  throw new Error(`Overpass query failed: ${label}`);
}

const round = (n) => Math.round(n * 1e6) / 1e6;
function roundCoords(c) {
  return typeof c[0] === 'number' ? [round(c[0]), round(c[1])] : c.map(roundCoords);
}
function fc(features) {
  return { type: 'FeatureCollection', features };
}
function clean(f, properties) {
  return { type: 'Feature', id: undefined, properties, geometry: { ...f.geometry, coordinates: roundCoords(f.geometry.coordinates) } };
}
const isPoly = (f) => f.geometry && /Polygon/.test(f.geometry.type);
const isLine = (f) => f.geometry && /LineString/.test(f.geometry.type);

function firstCoord(geom) {
  let c = geom.coordinates;
  while (Array.isArray(c[0])) c = c[0];
  return c;
}
function allCoords(geom, out = []) {
  const walk = (c) => (typeof c[0] === 'number' ? out.push(c) : c.forEach(walk));
  walk(geom.coordinates);
  return out;
}

async function findBoundary() {
  const q = `[out:json][timeout:90];
(
  way(around:1200,${CENTER.lat},${CENTER.lon})["amenity"~"university|college"];
  relation(around:1200,${CENTER.lat},${CENTER.lon})["amenity"~"university|college"];
);
out geom;`;
  const data = await overpass(q, 'campus boundary');
  const gj = osmtogeojson(data);
  const pt = { type: 'Point', coordinates: [CENTER.lon, CENTER.lat] };
  const candidates = gj.features.filter(isPoly);
  const vitLike = candidates.filter((f) => /vit|vellore institute/i.test(f.properties?.name || ''));
  const containing = (vitLike.length ? vitLike : candidates).filter((f) => booleanPointInPolygon(pt, f));
  const pick = containing[0] || vitLike[0];
  if (!pick) return null;
  return {
    type: 'Feature',
    properties: { id: pick.properties.id || pick.id, name: pick.properties.name || 'VIT Chennai' },
    geometry: { ...pick.geometry, coordinates: roundCoords(pick.geometry.coordinates) },
  };
}

const FOOT_HIGHWAYS = new Set([
  'footway', 'path', 'pedestrian', 'steps', 'corridor', 'cycleway', 'living_street',
  'service', 'residential', 'unclassified', 'tertiary', 'secondary', 'track', 'road',
]);
const GREEN = {
  landuse: ['grass', 'forest', 'meadow', 'recreation_ground', 'village_green', 'orchard'],
  leisure: ['park', 'garden', 'pitch', 'sports_centre', 'track', 'stadium', 'playground'],
  natural: ['wood', 'scrub', 'grassland', 'tree_row'],
};

function placeCategory(t) {
  const a = t.amenity, s = t.shop, l = t.leisure;
  if (t.barrier === 'gate' || t.entrance || t.barrier === 'entrance') return 'gate';
  if (['restaurant', 'cafe', 'fast_food', 'food_court', 'ice_cream', 'canteen'].includes(a) || ['bakery', 'confectionery', 'beverages', 'supermarket', 'convenience'].includes(s)) return 'food';
  if (a === 'atm' || a === 'bank') return 'atm';
  if (s === 'copyshop' || a === 'printer' || s === 'stationery') return 'print';
  if (['pharmacy', 'clinic', 'hospital', 'doctors', 'first_aid'].includes(a) || s === 'chemist') return 'health';
  if (a === 'parking' || a === 'bicycle_parking' || a === 'motorcycle_parking') return 'parking';
  if (['pitch', 'sports_centre', 'stadium', 'track', 'fitness_centre', 'swimming_pool'].includes(l)) return 'sports';
  if (a === 'place_of_worship') return 'worship';
  if (a === 'bus_station' || t.highway === 'bus_stop' || t.public_transport) return 'transport';
  if (['library', 'theatre', 'arts_centre', 'auditorium', 'conference_centre'].includes(a)) return 'landmark';
  if (s) return 'shop';
  if (a && a !== 'university' && a !== 'college') return 'service';
  if (t.tourism || t.historic) return 'landmark';
  return null;
}

async function main() {
  console.log('VITmap Chennai — OSM sync');
  await mkdir(OUT, { recursive: true });

  let boundary = null;
  try {
    boundary = await findBoundary();
  } catch (err) {
    console.warn('  ! boundary lookup failed:', err.message);
  }
  if (boundary) console.log(`  ✓ boundary: ${boundary.properties.name} (${boundary.properties.id})`);
  else console.log('  ! no campus boundary on OSM — using fallback bbox');

  const [w, s, e, n] = boundary ? bbox(boundary) : FALLBACK_BBOX;
  const pad = 0.0015; // ≈150 m
  const B = `${s - pad},${w - pad},${n + pad},${e + pad}`;

  const q = `[out:json][timeout:120];
(
  way["building"](${B});
  relation["building"](${B});
  way["building:part"](${B});
  way["highway"](${B});
  way["natural"~"water|wood|scrub|grassland|tree_row"](${B});
  relation["natural"="water"](${B});
  way["landuse"~"reservoir|basin|grass|forest|meadow|recreation_ground|village_green|orchard"](${B});
  way["water"](${B});
  way["leisure"](${B});
  node["amenity"](${B});
  node["shop"](${B});
  node["leisure"](${B});
  node["tourism"](${B});
  node["barrier"~"gate|entrance"](${B});
  node["entrance"](${B});
  node["highway"="bus_stop"](${B});
  way["amenity"](${B});
  way["shop"](${B});
);
out geom;`;
  const data = await overpass(q, 'campus features');
  const gj = osmtogeojson(data, { flatProperties: true });

  const area = boundary || { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } };
  const inside = (c) => booleanPointInPolygon({ type: 'Point', coordinates: c }, area);
  const centreInside = (f) => inside(centroid(f).geometry.coordinates);
  const anyInside = (f) => allCoords(f.geometry).some(inside);

  const buildings = [], walkways = [], water = [], green = [], places = [];
  const seenPlace = new Set();

  for (const f of gj.features) {
    const t = f.properties || {};
    const id = t.id || f.id;
    if (!f.geometry) continue;

    if ((t.building || t['building:part']) && isPoly(f)) {
      if (!centreInside(f)) continue;
      const levels = parseFloat(t['building:levels']);
      const height = parseFloat(t.height);
      buildings.push(clean(f, {
        id,
        name: t.name || t['name:en'] || '',
        building: t.building || 'yes',
        part: t['building:part'] ? 1 : 0,
        levels: Number.isFinite(levels) ? levels : null,
        height: Number.isFinite(height) ? height : null,
        amenity: t.amenity || '',
      }));
      continue;
    }
    if (t.highway && isLine(f)) {
      if (!FOOT_HIGHWAYS.has(t.highway) || t.access === 'no' || t.foot === 'no') continue;
      if (!anyInside(f)) continue;
      walkways.push(clean(f, { id, highway: t.highway, name: t.name || '' }));
      continue;
    }
    if (isPoly(f) && (t.natural === 'water' || t.water || ['reservoir', 'basin'].includes(t.landuse))) {
      if (!anyInside(f)) continue;
      water.push(clean(f, { id, name: t.name || '' }));
      continue;
    }
    const greenKind = Object.entries(GREEN).find(([k, vals]) => vals.includes(t[k]));
    if (greenKind && isPoly(f)) {
      if (!anyInside(f)) continue;
      green.push(clean(f, { id, kind: t[greenKind[0]], name: t.name || '' }));
      if (!(t.name && greenKind[0] === 'leisure')) continue;
    }

    const cat = placeCategory(t);
    if (!cat) continue;
    const pt = f.geometry.type === 'Point' ? f.geometry.coordinates : centroid(f).geometry.coordinates;
    if (!inside(pt)) continue;
    const name = t.name || t['name:en'] || '';
    if (!name && !['gate', 'atm', 'parking'].includes(cat)) continue;
    if (seenPlace.has(id)) continue;
    seenPlace.add(id);
    places.push({
      type: 'Feature',
      properties: {
        id,
        name: name || ({ gate: 'Gate', atm: 'ATM', parking: 'Parking' })[cat],
        category: cat,
        kind: t.amenity || t.shop || t.leisure || t.tourism || t.barrier || '',
        source: 'osm',
      },
      geometry: { type: 'Point', coordinates: roundCoords(pt) },
    });
  }

  // Stable-ish human numbers: sort north→south in ~40 m rows, then west→east
  buildings.forEach((b) => (b._c = centroid(b).geometry.coordinates));
  buildings.sort((a, b) => {
    const ra = Math.round(a._c[1] / 0.00036), rb = Math.round(b._c[1] / 0.00036);
    return rb - ra || a._c[0] - b._c[0];
  });
  buildings.forEach((b, i) => {
    b.properties.num = i + 1;
    b.properties.cx = round(b._c[0]);
    b.properties.cy = round(b._c[1]);
    delete b._c;
  });

  const write = (file, obj) => writeFile(join(OUT, file), JSON.stringify(obj) + '\n');
  await write('campus.json', fc(boundary ? [boundary] : [area]));
  await write('buildings.json', fc(buildings));
  await write('walkways.json', fc(walkways));
  await write('water.json', fc(water));
  await write('green.json', fc(green));
  await write('places.json', fc(places));
  const meta = {
    generated: new Date().toISOString(),
    source: 'OpenStreetMap contributors, ODbL',
    boundary: boundary ? boundary.properties.id : null,
    bbox: [w, s, e, n].map(round),
    counts: { buildings: buildings.length, walkways: walkways.length, water: water.length, green: green.length, places: places.length },
  };
  await write('osm-meta.json', meta);
  console.log('  ✓ wrote public/data:', JSON.stringify(meta.counts));
}

main().catch((err) => {
  console.error('sync failed:', err);
  process.exit(1);
});
