import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { Map as MLMap, setWorkerUrl, type GeoJSONSource, type MapMouseEvent, type ExpressionSpecification, type LayerSpecification } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import bbox from '@turf/bbox';
import type { Feature, FeatureCollection, Point, Polygon, Position } from 'geojson';
import { CATEGORIES, CATEGORY_IDS } from '../lib/categories';
import { buildShuttleLoop, pointAt, type Loop } from '../lib/shuttle';
import { FONT_BOLD, FONT_REGULAR, GLYPHS, OMT_URL, PALETTES, SATELLITE, type MapPalette } from '../lib/theme';

// MapLibre v6 resolves its worker relative to its own module URL, which bundlers move.
// Point it at the emitted worker asset explicitly.
setWorkerUrl(workerUrl);
import type { Basemap, CampusData, LngLat, Place, RouteResult, Theme } from '../lib/types';

export interface LayerToggles {
  labels: boolean;
  places: boolean;
  paths: boolean;
  shuttles: boolean;
}

export type PickEvent =
  | { kind: 'building'; id: string; lngLat: LngLat }
  | { kind: 'place'; id: string; lngLat: LngLat }
  | { kind: 'empty'; lngLat: LngLat };

export interface MapHandle {
  flyTo(coord: LngLat, zoom?: number): void;
  fitCoords(coords: LngLat[], opts?: { maxZoom?: number }): void;
  fitCampus(): void;
  zoomBy(delta: number): void;
  resetNorth(): void;
  getBearing(): number;
}

interface Props {
  data: CampusData;
  buildings: FeatureCollection;
  places: Place[];
  theme: Theme;
  basemap: Basemap;
  is3d: boolean;
  layers: LayerToggles;
  selectedId: string | null;
  selectedBuildingId: string | null;
  route: RouteResult | null;
  userPos: LngLat | null;
  editMode: boolean;
  draftPin: LngLat | null;
  sidePadding: { right: number; bottom: number };
  onPick(e: PickEvent): void;
  onReady(): void;
  onBearing(b: number): void;
}

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

/** Context basemap from OpenFreeMap vector tiles (OpenMapTiles schema) — free, no key. */
function baseLayers(pal: MapPalette): LayerSpecification[] {
  const minor = ['minor', 'service', 'track', 'path'];
  return [
    { id: 'omt-landuse', type: 'fill', source: 'omt', 'source-layer': 'landuse', paint: { 'fill-color': pal.landuse, 'fill-opacity': 0.7 } },
    {
      id: 'omt-green',
      type: 'fill',
      source: 'omt',
      'source-layer': 'landcover',
      filter: ['in', ['get', 'class'], ['literal', ['grass', 'wood', 'farmland', 'scrub']]],
      paint: { 'fill-color': pal.green, 'fill-opacity': 0.35 },
    },
    { id: 'omt-park', type: 'fill', source: 'omt', 'source-layer': 'park', paint: { 'fill-color': pal.green, 'fill-opacity': 0.4 } },
    { id: 'omt-water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': pal.water } },
    { id: 'omt-waterway', type: 'line', source: 'omt', 'source-layer': 'waterway', paint: { 'line-color': pal.water, 'line-width': 1.2 } },
    { id: 'omt-building', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 14, paint: { 'fill-color': pal.omtBuilding, 'fill-opacity': 0.9 } },
    {
      id: 'omt-road-casing',
      type: 'line',
      source: 'omt',
      'source-layer': 'transportation',
      filter: ['!', ['in', ['get', 'class'], ['literal', ['rail', 'transit', 'ferry', 'path']]]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': pal.omtRoadCasing,
        'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 13, ['match', ['get', 'class'], minor, 1.5, 3], 19, ['match', ['get', 'class'], minor, 10, 26]],
      },
    },
    {
      id: 'omt-road',
      type: 'line',
      source: 'omt',
      'source-layer': 'transportation',
      filter: ['!', ['in', ['get', 'class'], ['literal', ['rail', 'transit', 'ferry', 'path']]]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary'], pal.omtMajor, pal.omtRoad],
        'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 13, ['match', ['get', 'class'], minor, 0.8, 2], 19, ['match', ['get', 'class'], minor, 8, 22]],
      },
    },
    {
      id: 'omt-road-label',
      type: 'symbol',
      source: 'omt',
      'source-layer': 'transportation_name',
      minzoom: 14,
      layout: {
        'symbol-placement': 'line',
        'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
        'text-font': FONT_REGULAR,
        'text-size': 11,
      },
      paint: { 'text-color': pal.roadLabel, 'text-halo-color': pal.labelHalo, 'text-halo-width': 1.2 },
    },
  ];
}
const BASE_IDS = ['omt-landuse', 'omt-green', 'omt-park', 'omt-water', 'omt-waterway', 'omt-building', 'omt-road-casing', 'omt-road'];

/* ---------- colour helpers ---------- */
function mix(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (p: number, s: number) => (p >> s) & 255;
  const c = (s: number) => Math.round(ch(pa, s) * (1 - t) + ch(pb, s) * t);
  return `#${((1 << 24) | (c(16) << 16) | (c(8) << 8) | c(0)).toString(16).slice(1)}`;
}

function buildingColorExpr(pal: MapPalette, selectedId: string | null, sat: boolean): ExpressionSpecification {
  const match: unknown[] = ['match', ['get', 'category']];
  for (const id of CATEGORY_IDS) match.push(id, mix(pal.buildingBase, CATEGORIES[id].color, id === 'building' ? 0.08 : pal.buildingTint));
  match.push(pal.buildingBase);
  const accent = '#f59e0b';
  return [
    'case',
    ['==', ['get', 'id'], selectedId ?? '__none__'],
    accent,
    sat ? ['to-color', mix(pal.buildingBase, '#ffffff', 0.2)] : match,
  ] as unknown as ExpressionSpecification;
}

const categoryColorExpr = (): ExpressionSpecification => {
  const m: unknown[] = ['match', ['get', 'category']];
  for (const id of CATEGORY_IDS) m.push(id, CATEGORIES[id].color);
  m.push('#64748b');
  return m as ExpressionSpecification;
};

/** World polygon with the campus punched out — dims everything off-campus. */
function maskFor(campus: CampusData['campus']): Feature<Polygon> | null {
  const holes: Position[][] = [];
  for (const f of campus.features) {
    const g = f.geometry;
    if (!g) continue;
    if (g.type === 'Polygon') holes.push(g.coordinates[0]);
    else g.coordinates.forEach((p) => holes.push(p[0]));
  }
  if (!holes.length) return null;
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [[[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]], ...holes] },
  };
}

function campusBounds(data: CampusData): [number, number, number, number] {
  const src = data.campus.features.length ? data.campus : data.buildings;
  if (!src.features.length) return [80.148, 12.836, 80.158, 12.845];
  return bbox(src) as [number, number, number, number];
}

const pointsFC = (items: { coord: LngLat; props: Record<string, unknown> }[]): FeatureCollection<Point> => ({
  type: 'FeatureCollection',
  features: items.map((it) => ({ type: 'Feature', properties: it.props, geometry: { type: 'Point', coordinates: it.coord } })),
});

const MapView = forwardRef<MapHandle, Props>(function MapView(props, ref) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const readyRef = useRef(false);
  const propsRef = useRef(props);
  propsRef.current = props;
  const loopRef = useRef<Loop | null>(null);

  useImperativeHandle(ref, () => ({
    flyTo(coord, zoom = 18) {
      const map = mapRef.current;
      if (!map) return;
      const { is3d, sidePadding } = propsRef.current;
      map.flyTo({
        center: coord,
        zoom: Math.max(map.getZoom(), zoom),
        pitch: is3d ? 58 : 0,
        padding: { top: 80, left: 20, right: sidePadding.right, bottom: sidePadding.bottom },
        duration: 1400,
        essential: true,
      });
    },
    fitCoords(coords, opts) {
      const map = mapRef.current;
      if (!map || !coords.length) return;
      const xs = coords.map((c) => c[0]);
      const ys = coords.map((c) => c[1]);
      const { sidePadding } = propsRef.current;
      map.fitBounds(
        [
          [Math.min(...xs), Math.min(...ys)],
          [Math.max(...xs), Math.max(...ys)],
        ],
        {
          padding: { top: 110, left: 60, right: sidePadding.right + 40, bottom: sidePadding.bottom + 50 },
          maxZoom: opts?.maxZoom ?? 18.5,
          duration: 1200,
          pitch: map.getPitch(),
          bearing: map.getBearing(),
        },
      );
    },
    fitCampus() {
      const map = mapRef.current;
      if (!map) return;
      const [w, s, e, n] = campusBounds(propsRef.current.data);
      map.fitBounds(
        [
          [w, s],
          [e, n],
        ],
        { padding: 40, pitch: propsRef.current.is3d ? 55 : 0, bearing: propsRef.current.is3d ? -17 : 0, duration: 1200 },
      );
    },
    zoomBy(d) {
      const map = mapRef.current;
      if (map) map.easeTo({ zoom: map.getZoom() + d, duration: 300 });
    },
    resetNorth() {
      mapRef.current?.easeTo({ bearing: 0, duration: 500 });
    },
    getBearing() {
      return mapRef.current?.getBearing() ?? 0;
    },
  }));

  /* ---------- create the map once ---------- */
  useEffect(() => {
    if (!container.current) return;
    const p = propsRef.current;
    const pal = PALETTES[p.theme];
    const [w, s, e, n] = campusBounds(p.data);
    const padX = Math.max(0.02, (e - w) * 1.5);
    const padY = Math.max(0.02, (n - s) * 1.5);

    const map = new MLMap({
      container: container.current,
      bounds: [
        [w, s],
        [e, n],
      ],
      fitBoundsOptions: { padding: 40 },
      maxBounds: [
        [w - padX, s - padY],
        [e + padX, n + padY],
      ],
      minZoom: 14,
      maxZoom: 20.5,
      maxPitch: 70,
      pitch: p.is3d ? 55 : 0,
      bearing: p.is3d ? -17 : 0,
      attributionControl: false,
      style: {
        version: 8,
        glyphs: GLYPHS,
        sources: {
          omt: { type: 'vector', url: OMT_URL, attribution: '© OpenFreeMap © OpenMapTiles © OpenStreetMap contributors' },
          satellite: { type: 'raster', tiles: SATELLITE.tiles, tileSize: 256, maxzoom: 19, attribution: SATELLITE.attribution },
        },
        layers: [
          { id: 'bg', type: 'background', paint: { 'background-color': pal.land } },
          {
            id: 'satellite',
            type: 'raster',
            source: 'satellite',
            layout: { visibility: p.basemap === 'satellite' ? 'visible' : 'none' },
            paint: { 'raster-fade-duration': 200 },
          },
          ...baseLayers(pal),
        ],
      },
    });
    mapRef.current = map;
    if (import.meta.env.DEV) (window as unknown as { __map: MLMap }).__map = map;

    map.on('error', (ev) => {
      // Tile/glyph hiccups must never take the app down.
      console.warn('[map]', ev?.error?.message ?? ev);
    });

    map.on('load', () => {
      const cur = propsRef.current;
      const mask = maskFor(cur.data.campus);
      map.addSource('mask', { type: 'geojson', data: mask ?? EMPTY });
      map.addSource('campus', { type: 'geojson', data: cur.data.campus });
      map.addSource('green', { type: 'geojson', data: cur.data.green });
      map.addSource('water', { type: 'geojson', data: cur.data.water });
      map.addSource('walkways', { type: 'geojson', data: cur.data.walkways });
      map.addSource('buildings', { type: 'geojson', data: cur.buildings });
      map.addSource('building-labels', { type: 'geojson', data: EMPTY });
      map.addSource('places', { type: 'geojson', data: EMPTY });
      map.addSource('route', { type: 'geojson', data: EMPTY });
      map.addSource('user', { type: 'geojson', data: EMPTY });
      map.addSource('shuttles', { type: 'geojson', data: EMPTY });
      map.addSource('draft', { type: 'geojson', data: EMPTY });

      map.addLayer({ id: 'campus-fill', type: 'fill', source: 'campus', paint: { 'fill-color': pal.campusFill, 'fill-opacity': 0.6 } });
      map.addLayer({ id: 'mask', type: 'fill', source: 'mask', paint: { 'fill-color': pal.mask, 'fill-opacity': pal.maskOpacity } });
      map.addLayer({ id: 'green', type: 'fill', source: 'green', paint: { 'fill-color': pal.green, 'fill-opacity': pal.greenOpacity } });
      map.addLayer({ id: 'water', type: 'fill', source: 'water', paint: { 'fill-color': pal.water, 'fill-opacity': 0.9 } });
      map.addLayer({
        id: 'campus-outline',
        type: 'line',
        source: 'campus',
        paint: { 'line-color': pal.campusOutline, 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 1.2, 18, 2.5], 'line-opacity': 0.8 },
      });
      const isRoad: ExpressionSpecification = ['match', ['get', 'highway'], ['service', 'residential', 'unclassified', 'tertiary', 'secondary', 'living_street', 'road', 'track'], true, false];
      map.addLayer({
        id: 'roads-casing',
        type: 'line',
        source: 'walkways',
        filter: isRoad,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': pal.roadCasing, 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 14, 2, 19, 16] },
      });
      map.addLayer({
        id: 'roads',
        type: 'line',
        source: 'walkways',
        filter: isRoad,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': pal.road, 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 14, 1, 19, 13] },
      });
      map.addLayer({
        id: 'paths',
        type: 'line',
        source: 'walkways',
        filter: ['!', isRoad],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': pal.path,
          'line-width': ['interpolate', ['linear'], ['zoom'], 15, 0.8, 19, 4],
          'line-dasharray': [2, 1.2],
        },
      });
      map.addLayer({
        id: 'route-casing',
        type: 'line',
        source: 'route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': pal.routeCasing, 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 6, 19, 14], 'line-opacity': 0.9 },
      });
      map.addLayer({
        id: 'route',
        type: 'line',
        source: 'route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': pal.route, 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 3, 19, 8] },
      });
      map.addLayer({
        id: 'route-flow',
        type: 'line',
        source: 'route',
        layout: { 'line-cap': 'butt', 'line-join': 'round' },
        paint: { 'line-color': '#ffffff', 'line-opacity': 0.75, 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 1.2, 19, 3], 'line-dasharray': [0, 4, 3] },
      });
      map.addLayer({
        id: 'buildings-3d',
        type: 'fill-extrusion',
        source: 'buildings',
        paint: {
          'fill-extrusion-color': buildingColorExpr(pal, cur.selectedBuildingId, cur.basemap === 'satellite'),
          'fill-extrusion-height': ['*', ['get', 'height'], cur.is3d ? 1 : 0.03],
          'fill-extrusion-height-transition': { duration: 700, delay: 0 },
          'fill-extrusion-base': 0,
          'fill-extrusion-opacity': cur.basemap === 'satellite' ? 0.7 : 0.94,
          'fill-extrusion-vertical-gradient': true,
        },
      });
      map.addLayer({
        id: 'buildings-edge',
        type: 'line',
        source: 'buildings',
        minzoom: 15.5,
        paint: { 'line-color': pal.edge, 'line-width': 0.6, 'line-opacity': cur.is3d ? 0 : 0.7 },
      });
      map.addLayer({
        id: 'shuttles-halo',
        type: 'circle',
        source: 'shuttles',
        paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 14, 5, 19, 12], 'circle-color': pal.shuttle, 'circle-opacity': 0.25, 'circle-pitch-alignment': 'map' },
      });
      map.addLayer({
        id: 'shuttles',
        type: 'circle',
        source: 'shuttles',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 14, 2.5, 19, 6],
          'circle-color': pal.shuttle,
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 1.5,
          'circle-pitch-alignment': 'map',
        },
      });
      map.addLayer({
        id: 'places-circle',
        type: 'circle',
        source: 'places',
        paint: {
          'circle-radius': [
            'interpolate',
            ['linear'],
            ['zoom'],
            14,
            ['case', ['==', ['get', 'selected'], 1], 8, 3],
            17,
            ['case', ['==', ['get', 'selected'], 1], 9, 5.5],
            19,
            ['case', ['==', ['get', 'selected'], 1], 11, 7],
          ],
          'circle-color': categoryColorExpr(),
          'circle-stroke-color': ['case', ['==', ['get', 'selected'], 1], '#ffffff', pal.labelHalo],
          'circle-stroke-width': ['case', ['==', ['get', 'selected'], 1], 3, 1.5],
          'circle-pitch-alignment': 'viewport',
        },
      });
      map.addLayer({
        id: 'building-labels',
        type: 'symbol',
        source: 'building-labels',
        layout: {
          'text-field': ['get', 'label'],
          'text-font': FONT_BOLD,
          'text-size': ['interpolate', ['linear'], ['zoom'], 15, 11, 19, 15],
          'text-max-width': 8,
          'text-allow-overlap': false,
          'symbol-sort-key': ['get', 'rank'],
        },
        paint: { 'text-color': pal.label, 'text-halo-color': pal.labelHalo, 'text-halo-width': 1.6 },
      });
      map.addLayer({
        id: 'places-label',
        type: 'symbol',
        source: 'places',
        minzoom: 16.3,
        layout: {
          'text-field': ['get', 'name'],
          'text-font': FONT_REGULAR,
          'text-size': ['interpolate', ['linear'], ['zoom'], 16, 10.5, 19, 13],
          'text-offset': [0, 1.1],
          'text-anchor': 'top',
          'text-max-width': 9,
          'symbol-sort-key': ['get', 'rank'],
        },
        paint: { 'text-color': pal.label, 'text-halo-color': pal.labelHalo, 'text-halo-width': 1.4, 'text-opacity': 0.9 },
      });
      map.addLayer({
        id: 'user-accuracy',
        type: 'circle',
        source: 'user',
        paint: { 'circle-radius': 22, 'circle-color': '#3b82f6', 'circle-opacity': 0.15, 'circle-pitch-alignment': 'map' },
      });
      map.addLayer({
        id: 'user',
        type: 'circle',
        source: 'user',
        paint: { 'circle-radius': 7, 'circle-color': '#3b82f6', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2.5 },
      });
      map.addLayer({
        id: 'draft',
        type: 'circle',
        source: 'draft',
        paint: { 'circle-radius': 9, 'circle-color': '#f59e0b', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 3 },
      });

      try {
        map.setLight({ anchor: 'viewport', color: '#ffffff', intensity: pal.ambient, position: [1.3, 210, 35] });
      } catch {
        /* optional */
      }

      loopRef.current = buildShuttleLoop(cur.data.walkways);
      readyRef.current = true;
      syncAll();
      cur.onReady();
    });

    const clickable = ['places-circle', 'buildings-3d'];
    const onClick = (ev: MapMouseEvent) => {
      if (!readyRef.current) return;
      const lngLat: LngLat = [ev.lngLat.lng, ev.lngLat.lat];
      const hits = map.queryRenderedFeatures(ev.point, { layers: clickable });
      const place = hits.find((h) => h.layer.id === 'places-circle');
      if (place) return propsRef.current.onPick({ kind: 'place', id: String(place.properties.id), lngLat });
      const b = hits.find((h) => h.layer.id === 'buildings-3d');
      if (b) return propsRef.current.onPick({ kind: 'building', id: String(b.properties.id), lngLat });
      propsRef.current.onPick({ kind: 'empty', lngLat });
    };
    const onMove = (ev: MapMouseEvent) => {
      if (!readyRef.current) return;
      const hits = map.queryRenderedFeatures(ev.point, { layers: clickable });
      map.getCanvas().style.cursor = hits.length ? 'pointer' : propsRef.current.editMode ? 'crosshair' : '';
    };
    const onRotate = () => propsRef.current.onBearing(map.getBearing());
    map.on('click', onClick);
    map.on('mousemove', onMove);
    map.on('rotate', onRotate);

    return () => {
      readyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- sync helpers ---------- */
  function src(id: string) {
    return mapRef.current?.getSource(id) as GeoJSONSource | undefined;
  }

  function syncTheme() {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const { theme, basemap, selectedBuildingId } = propsRef.current;
    const pal = PALETTES[theme];
    const sat = basemap === 'satellite';
    map.setLayoutProperty('satellite', 'visibility', sat ? 'visible' : 'none');
    BASE_IDS.forEach((id) => map.setLayoutProperty(id, 'visibility', sat ? 'none' : 'visible'));
    const set =(layer: string, prop: string, value: unknown) => {
      try {
        map.setPaintProperty(layer, prop as Parameters<MLMap['setPaintProperty']>[1], value as Parameters<MLMap['setPaintProperty']>[2]);
      } catch {
        /* layer may not exist yet */
      }
    };
    set('bg', 'background-color', pal.land);
    set('omt-landuse', 'fill-color', pal.landuse);
    set('omt-green', 'fill-color', pal.green);
    set('omt-park', 'fill-color', pal.green);
    set('omt-water', 'fill-color', pal.water);
    set('omt-waterway', 'line-color', pal.water);
    set('omt-building', 'fill-color', pal.omtBuilding);
    set('omt-road-casing', 'line-color', pal.omtRoadCasing);
    set('omt-road', 'line-color', ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary'], pal.omtMajor, pal.omtRoad]);
    set('omt-road-label', 'text-color', sat ? '#ffffff' : pal.roadLabel);
    set('omt-road-label', 'text-halo-color', sat ? '#000000' : pal.labelHalo);
    set('campus-fill', 'fill-color', pal.campusFill);
    set('campus-fill', 'fill-opacity', sat ? 0 : 0.6);
    set('mask', 'fill-color', pal.mask);
    set('mask', 'fill-opacity', sat ? 0.35 : pal.maskOpacity);
    set('green', 'fill-color', pal.green);
    set('green', 'fill-opacity', sat ? 0 : pal.greenOpacity);
    set('water', 'fill-color', pal.water);
    set('water', 'fill-opacity', sat ? 0 : 0.9);
    set('campus-outline', 'line-color', pal.campusOutline);
    set('roads-casing', 'line-color', pal.roadCasing);
    set('roads-casing', 'line-opacity', sat ? 0.3 : 1);
    set('roads', 'line-color', pal.road);
    set('roads', 'line-opacity', sat ? 0.35 : 1);
    set('paths', 'line-color', sat ? '#ffffff' : pal.path);
    set('route', 'line-color', pal.route);
    set('route-casing', 'line-color', pal.routeCasing);
    set('buildings-3d', 'fill-extrusion-color', buildingColorExpr(pal, selectedBuildingId, sat));
    set('buildings-3d', 'fill-extrusion-opacity', sat ? 0.72 : 0.94);
    set('buildings-edge', 'line-color', pal.edge);
    set('building-labels', 'text-color', sat ? '#ffffff' : pal.label);
    set('building-labels', 'text-halo-color', sat ? '#000000' : pal.labelHalo);
    set('places-label', 'text-color', sat ? '#ffffff' : pal.label);
    set('places-label', 'text-halo-color', sat ? '#000000' : pal.labelHalo);
    set('places-circle', 'circle-stroke-color', ['case', ['==', ['get', 'selected'], 1], '#ffffff', pal.labelHalo]);
    set('shuttles', 'circle-color', pal.shuttle);
    set('shuttles-halo', 'circle-color', pal.shuttle);
    try {
      map.setLight({ anchor: 'viewport', color: '#ffffff', intensity: pal.ambient, position: [1.3, 210, 35] });
    } catch {
      /* optional */
    }
  }

  function syncBuildings() {
    if (!readyRef.current) return;
    const { buildings, editMode } = propsRef.current;
    src('buildings')?.setData(buildings);
    const labels = buildings.features
      .map((f) => {
        const p = f.properties as Record<string, unknown>;
        const base = String(p.label || '');
        const label = editMode ? `#${p.num}${base ? ' · ' + base : ''}` : base;
        if (!label) return null;
        return { coord: [Number(p.cx), Number(p.cy)] as LngLat, props: { label, rank: base ? 0 : 1 } };
      })
      .filter(Boolean) as { coord: LngLat; props: Record<string, unknown> }[];
    src('building-labels')?.setData(pointsFC(labels));
  }

  function syncPlaces() {
    if (!readyRef.current) return;
    const { places, selectedId } = propsRef.current;
    const items = places
      .filter((p) => p.source !== 'building')
      .map((p) => ({
        coord: p.coord,
        props: { id: p.id, name: p.name, category: p.category, selected: p.id === selectedId ? 1 : 0, rank: p.id === selectedId ? 0 : p.source === 'pin' ? 1 : 2 },
      }));
    src('places')?.setData(pointsFC(items));
  }

  function syncLayers() {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const { layers } = propsRef.current;
    const vis = (id: string, on: boolean) => map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
    vis('building-labels', layers.labels);
    vis('places-label', layers.labels);
    vis('places-circle', layers.places);
    vis('paths', layers.paths);
    vis('shuttles', layers.shuttles);
    vis('shuttles-halo', layers.shuttles);
  }

  function sync3d(animate: boolean) {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const { is3d } = propsRef.current;
    map.setPaintProperty('buildings-3d', 'fill-extrusion-height', ['*', ['get', 'height'], is3d ? 1 : 0.03]);
    map.setPaintProperty('buildings-edge', 'line-opacity', is3d ? 0 : 0.7);
    if (animate) map.easeTo({ pitch: is3d ? 58 : 0, bearing: is3d ? (map.getBearing() || -17) : map.getBearing(), duration: 900 });
  }

  function syncRoute() {
    if (!readyRef.current) return;
    const { route } = propsRef.current;
    src('route')?.setData(
      route
        ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: route.coords } }] }
        : EMPTY,
    );
  }

  function syncUser() {
    if (!readyRef.current) return;
    const { userPos, draftPin } = propsRef.current;
    src('user')?.setData(userPos ? pointsFC([{ coord: userPos, props: {} }]) : EMPTY);
    src('draft')?.setData(draftPin ? pointsFC([{ coord: draftPin, props: {} }]) : EMPTY);
  }

  function syncAll() {
    syncTheme();
    syncBuildings();
    syncPlaces();
    syncLayers();
    sync3d(false);
    syncRoute();
    syncUser();
  }

  /* ---------- reactive updates ---------- */
  useEffect(syncTheme, [props.theme, props.basemap, props.selectedBuildingId]);
  useEffect(syncBuildings, [props.buildings, props.editMode]);
  useEffect(syncPlaces, [props.places, props.selectedId]);
  useEffect(syncLayers, [props.layers]);
  useEffect(() => sync3d(true), [props.is3d]);
  useEffect(syncRoute, [props.route]);
  useEffect(syncUser, [props.userPos, props.draftPin]);

  /* ---------- ambient shuttles + route flow (battery-conscious) ---------- */
  useEffect(() => {
    let raf = 0;
    let last = 0;
    let running = false;
    const dashSteps: number[][] = [
      [0, 4, 3], [0.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, 0.5], [3, 4, 0],
      [0, 0.5, 3, 3.5], [0, 1, 3, 3], [0, 1.5, 3, 2.5], [0, 2, 3, 2], [0, 2.5, 3, 1.5], [0, 3, 3, 1], [0, 3.5, 3, 0.5],
    ];
    let dashI = 0;
    let lastDash = 0;
    const SPEED = 6; // m/s — a gentle campus shuttle

    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      if (t - last < 33) return; // ~30 fps is plenty
      last = t;
      const map = mapRef.current;
      if (!map || !readyRef.current) return;
      const { layers, route } = propsRef.current;
      const loop = loopRef.current;
      if (layers.shuttles && loop) {
        const d = (t / 1000) * SPEED;
        const n = loop.total > 1200 ? 3 : 2;
        const pts = Array.from({ length: n }, (_, k) => ({ coord: pointAt(loop, d + (loop.total * k) / n).coord, props: {} }));
        src('shuttles')?.setData(pointsFC(pts));
      }
      if (route && t - lastDash > 70) {
        lastDash = t;
        dashI = (dashI + 1) % dashSteps.length;
        try {
          map.setPaintProperty('route-flow', 'line-dasharray', dashSteps[dashI]);
        } catch {
          /* ignore */
        }
      }
    };
    const start = () => {
      if (running) return;
      running = true;
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };
    const onVis = () => (document.visibilityState === 'visible' ? start() : stop());
    document.addEventListener('visibilitychange', onVis);
    if (document.visibilityState === 'visible') start();
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  return <div ref={container} className="map" aria-label="Campus map" role="region" />;
});

export default MapView;
