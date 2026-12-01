<p align="center">
  <img src="public/favicon.svg" width="72" alt="VIT Chennai campus map logo" />
</p>

<h1 align="center">VIT Chennai · Campus Map</h1>

<p align="center">
  A fast, free, 3D campus map for <b>VIT Chennai</b>. Find any block, hostel, food stall or ATM, see what's nearby, get walking directions, and share a link to any place.<br/>
  No API keys, no paid services, no sign-in.
</p>

---

## What it does

| | |
| --- | --- |
| 🏢 **3D / 2D campus** | Buildings rise to their real floor count (AB1 = 8 floors, AB2–AB5 = 7). Switch to flat 2D in one tap. |
| 🌗 **Day / Night** | Restyles live without reloading. It starts from the time of day in IST. |
| 🛰️ **Map / Satellite** | Clean vector map (OpenFreeMap) or Esri satellite imagery. |
| 🔎 **Search** | `Ctrl/⌘ K` or `/`. Matches names, short codes (`AB3`, `MH A`, `LH C`), old names (`D1`, `D2`) and mess caterers ("Fusion" finds the blocks it serves). |
| 📍 **Nearby** | Every place lists the closest food, ATMs, xerox, health, parking, sports and gates, with real distances. |
| 🍽️ **Mess caterers** | Hostel panels show Veg / Non-Veg / Special caterers. |
| 🚶 **Walking routes** | Shortest path over campus footpaths, from your GPS location, a gate or any block. ETA at 1.3 m/s. |
| 🔗 **Share links** | `…/?p=ab1`, `…/?p=mh-f`, `…/?p=lassi-house` open the map on that place. The share button copies the link, or opens the share sheet on phones. |
| ⭐ **Starred places** | Pinned to the top of search, saved on your device. |
| ✏️ **Contributor mode** | Name buildings, set floors and drop pins straight from the map, then export JSON. |
| 🚌 **Ambient shuttles** | Decorative vehicles on the internal road loop. They pause when the tab is hidden. Not a live timetable. |

Works on phones (bottom sheet) and desktops (side panel). Crash-safe: the error boundary, guarded storage and guarded geolocation keep it running when something fails.

---

## Run it locally

Needs **Node 20+**.

```bash
npm install
npm run dev        # http://localhost:5173
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Type-check + production build into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run sync-osm` | Re-download campus data from OpenStreetMap |

---

## Deploy to Vercel (free)

1. Sign in at **[vercel.com](https://vercel.com)** with GitHub.
2. **Add New → Project →** import this repository.
3. Leave everything as detected (Framework: **Vite**, Build: `npm run build`, Output: `dist`). No environment variables are needed.
4. Click **Deploy**. You'll get a URL like `vit-chennai-osm-3d.vercel.app` in about a minute.

Every push to `main` redeploys automatically. Share links work out of the box, e.g. `https://<your-app>.vercel.app/?p=ab1`.

---

## Updating the map data

All data lives in **`public/data/`**. Edit the JSON, commit and push, and Vercel redeploys.

| File | What it holds | Who edits it |
| --- | --- | --- |
| `meta.json` | Building names, short codes, floors, categories, aliases, mess caterers; renames for OSM places | **You** |
| `pins.json` | Custom pins (food stalls, ATMs, xerox, gates…) | **You** |
| `custom-buildings.json` | Footprints missing from OSM (Amul Stall, MH F Block…) | **You** |
| `custom-walkways.json` | Footpaths missing from OSM (e.g. the path to F Block); they join the router automatically | **You** |
| `campus.json`, `buildings.json`, `walkways.json`, `water.json`, `green.json`, `places.json`, `osm-meta.json` | Raw OpenStreetMap data | Sync script only. Don't hand-edit. |

The OSM sync never touches the four "you" files, and overrides are keyed by OSM id (e.g. `way/303615097`), so your edits survive every sync.

### Easiest way: contributor mode

1. Open the site with **`/?edit`**, or use **Layers → Contributor mode**.
2. **Tap a building** to set its name, short code, floors and category. Each footprint shows its `#number`.
3. **Tap empty ground** to drop a pin. Tap your pin again to edit or delete it.
4. Click **meta.json** / **pins.json** to download the merged files, then replace them in `public/data/` and push.

### By hand: examples

**A building** (`meta.json → buildings`):

```json
"way/304851801": {
  "name": "Men's Hostel A Block",
  "short": "MH A",
  "category": "hostel",
  "floors": 15,
  "aliases": ["A Block", "MH-A"],
  "mess": {
    "veg": ["Rassense", "Fusion", "Proodle", "Mother"],
    "nonVeg": ["Rassense", "Fusion", "Mother"],
    "special": ["Fusion", "Mother"]
  }
}
```

**A pin** (`pins.json → features`):

```json
{ "type": "Feature",
  "properties": { "id": "pin/lassi-house", "name": "Lassi House", "category": "food", "note": "Gazebo food court · east arm" },
  "geometry": { "type": "Point", "coordinates": [80.155185, 12.841545] } }
```

Coordinates are **[longitude, latitude]**.

**Categories:** `academic` `hostel` `admin` `food` `atm` `print` `health` `parking` `sports` `gate` `shop` `landmark` `transport` `service` `worship` `building`

**Naming convention:** `Academic Block N` / `ABN` · `Men's Hostel X Block` / `MH X` · `Ladies' Hostel X Block` / `LH X`. Old names stay searchable as `aliases`.

**Floors** are chosen in this order: `floors` in `meta.json` → the academic block rule → OSM `building:levels` → OSM `height` → an estimate, shown with an **est.** badge.

---

## Weekly OpenStreetMap sync

`.github/workflows/weekly-osm-sync.yml` runs every **Monday at 03:00 IST**, and on demand from the **Actions** tab. It re-downloads OSM data, checks that it isn't empty, makes sure the build passes, and opens a **pull request** for you to review.

One-time setup: **Settings → Actions → General → Workflow permissions →** choose "Read and write" and tick "Allow GitHub Actions to create and approve pull requests".

---

## Tech

Vite · React 18 · TypeScript · [MapLibre GL JS v6](https://maplibre.org) · Turf.js · Dijkstra routing (binary heap) on the OSM footpath graph.

```
src/
  App.tsx                   state, selection, routing, share links, contributor drafts
  components/
    MapView.tsx             map, layers, day/night, 2D/3D, shuttles
    SearchBar.tsx           search + quick category chips
    Panels.tsx              place details, mess, directions, nearby
    EditPanel.tsx           contributor mode
    Logo.tsx                VIT Chennai mark
    ErrorBoundary.tsx
  lib/
    data.ts                 loading, custom data merge, floors rules, place index
    graph.ts                routing graph + Dijkstra
    search.ts               fuzzy search
    links.ts                share-link slugs
    shuttle.ts, theme.ts, categories.ts, storage.ts, types.ts
scripts/sync-osm.mjs        Overpass → GeoJSON (retries 4 mirrors)
```

---

## Credits

- Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL)
- Base map: [OpenFreeMap](https://openfreemap.org) / OpenMapTiles
- Satellite imagery © Esri, Maxar, Earthstar Geographics

*An unofficial student project, not affiliated with or endorsed by VIT.*
