import type { Feature, FeatureCollection, LineString, MultiLineString, Point, Polygon, MultiPolygon } from 'geojson';

export type LngLat = [number, number];

export type CategoryId =
  | 'academic'
  | 'hostel'
  | 'admin'
  | 'food'
  | 'atm'
  | 'print'
  | 'health'
  | 'parking'
  | 'sports'
  | 'gate'
  | 'landmark'
  | 'shop'
  | 'transport'
  | 'service'
  | 'worship'
  | 'building';

/** Anything you can search for, star, route to, or see in "Nearby". */
export interface Place {
  id: string;
  name: string;
  short?: string;
  aliases?: string[];
  category: CategoryId;
  coord: LngLat;
  source: 'osm' | 'pin' | 'building';
  /** OSM id of the footprint when this place is a building */
  buildingId?: string;
  floors?: number | null;
  floorsConfirmed?: boolean;
  note?: string;
  num?: number;
  mess?: MessInfo;
}

/** Mess caterers serving a hostel block, per menu type. */
export interface MessInfo {
  veg: string[];
  nonVeg: string[];
  special: string[];
}

export interface BuildingProps {
  id: string;
  num: number;
  name: string;
  building: string;
  part: number;
  levels: number | null;
  height: number | null;
  amenity: string;
  cx: number;
  cy: number;
}

/** Hand-maintained overrides in public/data/meta.json */
export interface BuildingMeta {
  name?: string;
  short?: string;
  category?: CategoryId;
  floors?: number;
  aliases?: string[];
  note?: string;
  hidden?: boolean;
  mess?: MessInfo;
}
/** Overrides for OSM points of interest (keyed by OSM id). */
export interface PlaceMeta {
  name?: string;
  category?: CategoryId;
  aliases?: string[];
  note?: string;
}
export interface MetaFile {
  buildings: Record<string, BuildingMeta>;
  places?: Record<string, PlaceMeta>;
  /** OSM place ids (node/123) to hide from the map */
  hidePlaces?: string[];
}

export interface PinProps {
  id: string;
  name: string;
  category: CategoryId;
  note?: string;
  aliases?: string[];
}

export type PolyFC = FeatureCollection<Polygon | MultiPolygon>;
export type LineFC = FeatureCollection<LineString | MultiLineString>;
export type PointFC = FeatureCollection<Point>;

export interface CampusData {
  campus: PolyFC;
  buildings: FeatureCollection<Polygon | MultiPolygon, BuildingProps>;
  walkways: LineFC;
  water: PolyFC;
  green: PolyFC;
  osmPlaces: FeatureCollection<Point, { id: string; name: string; category: CategoryId; kind: string }>;
  pins: FeatureCollection<Point, PinProps>;
  meta: MetaFile;
  osmMeta: { generated?: string; counts?: Record<string, number> } | null;
}

export type BuildingFeature = Feature<Polygon | MultiPolygon, BuildingProps>;

export interface RouteResult {
  coords: LngLat[];
  meters: number;
  seconds: number;
  /** true when no footpath connection exists and we fell back to a straight line */
  straight: boolean;
}

export type Theme = 'day' | 'night';
export type Basemap = 'map' | 'satellite';
