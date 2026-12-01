import type { Theme } from './types';

/** Map paint values per theme. UI colours live in CSS custom properties. */
export interface MapPalette {
  bg: string;
  mask: string;
  maskOpacity: number;
  campusFill: string;
  campusOutline: string;
  green: string;
  greenOpacity: number;
  water: string;
  path: string;
  road: string;
  roadCasing: string;
  label: string;
  labelHalo: string;
  buildingBase: string;
  buildingTint: number;
  edge: string;
  route: string;
  routeCasing: string;
  shuttle: string;
  land: string;
  landuse: string;
  omtRoad: string;
  omtRoadCasing: string;
  omtMajor: string;
  omtBuilding: string;
  roadLabel: string;
  ambient: number;
}

export const PALETTES: Record<Theme, MapPalette> = {
  day: {
    bg: '#eef0f3',
    mask: '#e7e9ee',
    maskOpacity: 0.55,
    campusFill: '#f7f6f2',
    campusOutline: '#2563eb',
    green: '#b9dfb0',
    greenOpacity: 0.75,
    water: '#9cc9f0',
    path: '#d6d3cc',
    road: '#ffffff',
    roadCasing: '#cfcac0',
    label: '#1f2937',
    labelHalo: '#ffffff',
    buildingBase: '#e8e4dc',
    buildingTint: 0.35,
    edge: '#ffffff',
    route: '#2563eb',
    routeCasing: '#ffffff',
    shuttle: '#f59e0b',
    land: '#eef0f3',
    landuse: '#e6e8ec',
    omtRoad: '#ffffff',
    omtRoadCasing: '#d7dbe2',
    omtMajor: '#fde9b8',
    omtBuilding: '#dfe2e8',
    roadLabel: '#6b7280',
    ambient: 0.35,
  },
  night: {
    bg: '#0c0e12',
    mask: '#050608',
    maskOpacity: 0.6,
    campusFill: '#1a1c22',
    campusOutline: '#3b82f6',
    green: '#1d3a2a',
    greenOpacity: 0.85,
    water: '#173b5c',
    path: '#33363e',
    road: '#3a3d46',
    roadCasing: '#22242a',
    label: '#e5e7eb',
    labelHalo: '#0c0e12',
    buildingBase: '#3a3d47',
    buildingTint: 0.45,
    edge: '#0c0e12',
    route: '#60a5fa',
    routeCasing: '#0b1220',
    shuttle: '#fbbf24',
    land: '#111318',
    landuse: '#15171c',
    omtRoad: '#262931',
    omtRoadCasing: '#1b1d23',
    omtMajor: '#3a3526',
    omtBuilding: '#1c1f25',
    roadLabel: '#7c8290',
    ambient: 0.25,
  },
};

export const OMT_URL = 'https://tiles.openfreemap.org/planet';
export const SATELLITE = {
  tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
  attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
};

export const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
export const FONT_REGULAR = ['Noto Sans Regular'];
export const FONT_BOLD = ['Noto Sans Bold'];

/** IST is UTC+5:30 — default to night between 18:30 and 06:00 IST. */
export function themeForIST(now = new Date()): Theme {
  const ist = (now.getUTCHours() * 60 + now.getUTCMinutes() + 330) % 1440;
  return ist >= 18 * 60 + 30 || ist < 6 * 60 ? 'night' : 'day';
}

