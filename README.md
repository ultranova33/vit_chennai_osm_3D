# VITmap Chennai

A free interactive 3D campus map for **VIT Chennai** (Vandalur–Kelambakkam Road). It needs no API keys. You can search blocks, hostels and places, find what's nearby, get walking routes, and star your favourites.

**Stack:** Vite · React 18 · TypeScript · MapLibre GL v6 · Turf · OpenStreetMap / OpenFreeMap / Esri imagery (all free, keyless)

## Features

- **3D / 2D**: buildings are extruded from their floor count. 2D flattens them smoothly.
- **Day / Night**: restyles the map and UI live, without reloading. It starts from the time of day in IST.
- **Map / Satellite**: vector map from OpenFreeMap, or Esri satellite imagery.
- **Search** (`Ctrl/⌘ K` or `/`): fuzzy search over building names, short codes (AB1…AB5) and aliases. Starred places show up first.
- **Nearby**: every place panel lists the nearest food, ATMs, xerox, health, parking, gates and more, using real distances.
- **Quick categories**: chips under the search box list the nearest places in a category, measured from you or from the campus centre.
- **Walking routes**: shortest path (Dijkstra) over the OSM footpath and road network. Start from your GPS location, a gate or a block. ETA assumes 1.3 m/s.
- **Starred places**: saved in your browser.
- **Contributor mode**: name buildings, set floors and drop pins straight from the map, then export the JSON.
- **Ambient shuttles**: decorative vehicles driving the internal road loop. They pause when the tab is hidden. They are not a live timetable.
- **Crash-proof**: wrapped in an error boundary, with safe `localStorage` and geolocation handling. The app still runs if a data file is missing.

## Quick start

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # production build into dist/
npm run sync-osm     # refresh public/data from OpenStreetMap
```

Requires Node 20+.

## Data

Everything the map shows lives in `public/data/`.

| File | Source | Edited by |
| --- | --- | --- |
| `campus.json` | OSM campus boundary (`way/336095563`) | sync script |
| `buildings.json` | OSM building footprints (`num` = the `#n` shown in contributor mode) | sync script |
| `walkways.json` | OSM footpaths and internal roads (the routing graph) | sync script |
| `water.json`, `green.json` | OSM water, grass, trees, pitches | sync script |
| `places.json` | named OSM points of interest | sync script |
| `osm-meta.json` | sync timestamp and counts | sync script |
| **`meta.json`** | building names, short codes, floors, categories, aliases | **you** |
| **`pins.json`** | custom pins (food, ATMs, xerox, gates…) | **you** |
| **`custom-buildings.json`** | hand-drawn footprints for structures missing from OSM (e.g. Amul Stall), ids `custom/…` | **you** |

The sync script never touches `meta.json` or `pins.json`. Building overrides are keyed by OSM id (e.g. `way/303615097`), so they survive re-syncs even if the `#n` numbers shift.

### Floors

Floor count is chosen in this order:

1. `floors` in `meta.json`
2. the academic block rule: **AB1 = 8 floors, AB2–AB5 = 7 floors** (matched from the name or short code)
3. OSM `building:levels`
4. OSM `height`
5. otherwise an estimate, shown in the UI with an **est.** badge

### `meta.json` format

```json
{
  "buildings": {
    "way/303615097": { "name": "Academic Block 1", "short": "AB1", "category": "academic", "floors": 8, "aliases": ["AB-1"] },
    "way/304851801": {
      "name": "Men's Hostel A Block", "short": "MH A", "category": "hostel",
      "mess": { "veg": ["Rassense", "Fusion"], "nonVeg": ["Fusion"], "special": ["Mother"] }
    }
  },
  "places": {
    "way/336098039": { "name": "Basketball Court" }
  },
  "hidePlaces": ["node/123456"]
}
```

- `buildings`: overrides for OSM footprints. `mess` lists the caterers per menu type. They're shown on the hostel's panel, and searching a caterer name (e.g. "Fusion") finds the blocks it serves.
- `places`: renames or recategorises OSM points of interest without editing OSM.
- `hidePlaces`: removes duplicate or unwanted OSM points.

Naming convention: hostels are `Men's Hostel X Block` / `Ladies' Hostel X Block` with short codes `MH X` / `LH X`. Academic blocks are `Academic Block N` / `ABN`. Old names (D1, D2…) stay searchable as aliases.

Categories: `academic`, `hostel`, `admin`, `food`, `atm`, `print`, `health`, `parking`, `sports`, `gate`, `shop`, `landmark`, `transport`, `service`, `worship`, `building`.

### Adding names and pins (contributor mode)

1. Open **Layers → Contributor mode**, or visit `/?edit`.
2. Tap a building to set its name, short code, floors and category. Tap empty ground to drop a pin. Tap your pin again to edit or delete it.
3. Drafts are kept in your browser. Click **meta.json** / **pins.json** to download the merged files, then replace the ones in `public/data/` and commit.

## Deploy to Vercel (free)

1. Push this repo to GitHub.
2. On [vercel.com](https://vercel.com), choose **Add New → Project** and import the repo. The Vite preset and `vercel.json` are picked up automatically.
3. Deploy. No environment variables are needed.

## Weekly OSM sync

`.github/workflows/weekly-osm-sync.yml` runs every Monday at 03:00 IST, and on demand from the Actions tab. It runs the sync, checks that the data isn't empty, makes sure the build still passes, and opens a **pull request** with the changes.

Enable this once: **Settings → Actions → General → Workflow permissions →** "Read and write" and "Allow GitHub Actions to create and approve pull requests".

If Overpass is overloaded, the script retries four public mirrors with backoff.

## Project layout

```
src/
  App.tsx                 state, selection, routing, contributor drafts
  components/MapView.tsx  MapLibre map, layers, theming, 2D/3D, shuttles
  components/SearchBar.tsx
  components/Panels.tsx   place details, nearby, category lists
  components/EditPanel.tsx contributor mode
  components/ErrorBoundary.tsx
  lib/data.ts             loading, floors rules, place index
  lib/graph.ts            routing graph + Dijkstra
  lib/search.ts           fuzzy search
  lib/shuttle.ts          ambient shuttle loop
  lib/theme.ts            day/night map palettes, tile sources
scripts/sync-osm.mjs      Overpass → GeoJSON
```

## Credits and licences

- Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL)
- Base map tiles: [OpenFreeMap](https://openfreemap.org) / OpenMapTiles
- Satellite imagery © Esri, Maxar, Earthstar Geographics

This is an unofficial student project, not affiliated with VIT.
