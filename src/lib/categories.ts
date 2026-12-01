import type { CategoryId } from './types';

export interface CategoryInfo {
  label: string;
  plural: string;
  color: string;
  /** shown as a quick filter chip on the home screen */
  quick?: boolean;
  /** included in "Nearby" lists */
  nearby?: boolean;
  glyph: string;
}

export const CATEGORIES: Record<CategoryId, CategoryInfo> = {
  academic: { label: 'Academic block', plural: 'Academic blocks', color: '#6366f1', glyph: 'A' },
  hostel: { label: 'Hostel', plural: 'Hostels', color: '#a855f7', glyph: 'H' },
  admin: { label: 'Admin & offices', plural: 'Admin & offices', color: '#0ea5e9', glyph: 'O' },
  food: { label: 'Food', plural: 'Food & canteens', color: '#22c55e', quick: true, nearby: true, glyph: 'F' },
  atm: { label: 'ATM / Bank', plural: 'ATMs', color: '#eab308', quick: true, nearby: true, glyph: '₹' },
  print: { label: 'Xerox & print', plural: 'Xerox & print', color: '#f97316', quick: true, nearby: true, glyph: 'P' },
  health: { label: 'Health', plural: 'Health & pharmacy', color: '#ef4444', quick: true, nearby: true, glyph: '+' },
  parking: { label: 'Parking', plural: 'Parking', color: '#94a3b8', quick: true, nearby: true, glyph: 'P' },
  sports: { label: 'Sports', plural: 'Sports & fitness', color: '#14b8a6', quick: true, nearby: true, glyph: 'S' },
  gate: { label: 'Gate', plural: 'Gates', color: '#ec4899', quick: true, nearby: true, glyph: 'G' },
  shop: { label: 'Shop', plural: 'Shops', color: '#3b82f6', nearby: true, glyph: 'S' },
  landmark: { label: 'Landmark', plural: 'Landmarks', color: '#f59e0b', nearby: true, glyph: '★' },
  transport: { label: 'Transport', plural: 'Bus & shuttle', color: '#06b6d4', nearby: true, glyph: 'B' },
  service: { label: 'Service', plural: 'Services', color: '#64748b', nearby: true, glyph: 'i' },
  worship: { label: 'Worship', plural: 'Places of worship', color: '#d946ef', nearby: true, glyph: '✦' },
  building: { label: 'Building', plural: 'Buildings', color: '#78716c', glyph: 'B' },
};

export const CATEGORY_IDS = Object.keys(CATEGORIES) as CategoryId[];
export const QUICK_CATEGORIES = CATEGORY_IDS.filter((c) => CATEGORIES[c].quick);

export function isCategory(v: unknown): v is CategoryId {
  return typeof v === 'string' && v in CATEGORIES;
}

/** Best-effort category from the OSM building=* tag. */
export function categoryFromOsmBuilding(tag: string, amenity: string): CategoryId {
  if (tag === 'dormitory' || tag === 'residential' || tag === 'apartments' || tag === 'hostel') return 'hostel';
  if (tag === 'university' || tag === 'college' || tag === 'school') return 'academic';
  if (tag === 'office' || tag === 'government') return 'admin';
  if (tag === 'hospital' || amenity === 'clinic' || amenity === 'hospital') return 'health';
  if (tag === 'commercial' || tag === 'retail' || tag === 'kiosk') return 'shop';
  if (amenity === 'canteen' || amenity === 'restaurant' || amenity === 'food_court' || amenity === 'cafe') return 'food';
  if (tag === 'sports_hall' || tag === 'sports_centre' || tag === 'stadium') return 'sports';
  if (tag === 'religious' || tag === 'temple' || tag === 'church' || tag === 'mosque') return 'worship';
  return 'building';
}
