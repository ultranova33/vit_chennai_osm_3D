import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Feature, Point } from 'geojson';
import distance from '@turf/distance';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import centroid from '@turf/centroid';
import MapView, { type LayerToggles, type MapHandle, type PickEvent } from './components/MapView';
import ErrorBoundary from './components/ErrorBoundary';
import SearchBar from './components/SearchBar';
import { CategoryList, PlaceDetails, Sheet, type Ranked, type StartOption } from './components/Panels';
import EditPanel, { type EditTarget } from './components/EditPanel';
import Icon from './components/Icon';
import Logo, { LogoMark } from './components/Logo';
import { CATEGORIES } from './lib/categories';
import { buildPlaces, decorateBuildings, loadCampusData, resolveBuilding } from './lib/data';
import { buildGraph, walkRoute } from './lib/graph';
import * as store from './lib/storage';
import { themeForIST } from './lib/theme';
import { buildSlugIndex, readPlaceParam, shareUrl, writePlaceParam } from './lib/links';
import type { Basemap, BuildingMeta, CampusData, CategoryId, LngLat, PinProps, Place, RouteResult, Theme } from './lib/types';

const DEFAULT_LAYERS: LayerToggles = { labels: true, places: true, paths: true, shuttles: true };
const GPS = 'gps';

function useIsMobile() {
  const q = '(max-width: 720px)';
  const [m, setM] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(q).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(q);
    if (!mq) return;
    const on = () => setM(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return m;
}

function download(name: string, obj: unknown) {
  const blob = new Blob([JSON.stringify(obj, null, 2) + '\n'], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function App() {
  const [data, setData] = useState<CampusData | null>(null);
  useEffect(() => {
    loadCampusData().then(setData);
  }, []);

  if (!data) {
    return (
      <div className="boot">
        <div className="boot-logo">
          <LogoMark size={56} />
        </div>
        <div className="boot-text">Loading campus…</div>
      </div>
    );
  }
  return <CampusApp data={data} />;
}

function CampusApp({ data }: { data: CampusData }) {
  const mapRef = useRef<MapHandle>(null);
  const isMobile = useIsMobile();

  /* ---------- persisted preferences ---------- */
  const [theme, setTheme] = useState<Theme>(() => store.load<Theme | null>('theme', null) ?? themeForIST());
  const [basemap, setBasemap] = useState<Basemap>(() => store.load<Basemap>('basemap', 'map'));
  const [is3d, setIs3d] = useState<boolean>(() => store.load('is3d', true));
  const [layers, setLayers] = useState<LayerToggles>(() => ({ ...DEFAULT_LAYERS, ...store.load<Partial<LayerToggles>>('layers', {}) }));
  const [starred, setStarred] = useState<Set<string>>(() => new Set(store.load<string[]>('starred', [])));
  useEffect(() => store.save('basemap', basemap), [basemap]);
  useEffect(() => store.save('is3d', is3d), [is3d]);
  useEffect(() => store.save('layers', layers), [layers]);
  useEffect(() => store.save('starred', [...starred]), [starred]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'night' ? '#0f1115' : '#f4f5f7');
  }, [theme]);

  /* ---------- contributor drafts ---------- */
  const [editMode, setEditMode] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).has('edit');
    } catch {
      return false;
    }
  });
  const [draftMeta, setDraftMeta] = useState<Record<string, BuildingMeta>>(() => store.load('draft.meta', {}));
  const [draftPins, setDraftPins] = useState<Feature<Point, PinProps>[]>(() => store.load('draft.pins', []));
  const [deletedPins, setDeletedPins] = useState<string[]>(() => store.load('draft.deleted', []));
  useEffect(() => store.save('draft.meta', draftMeta), [draftMeta]);
  useEffect(() => store.save('draft.pins', draftPins), [draftPins]);
  useEffect(() => store.save('draft.deleted', deletedPins), [deletedPins]);
  const [editTarget, setEditTarget] = useState<EditTarget>(null);
  const draftCount = Object.keys(draftMeta).length + draftPins.length + deletedPins.length;

  /* ---------- derived campus model ---------- */
  const buildingsFC = useMemo(() => decorateBuildings(data, draftMeta, editMode), [data, draftMeta, editMode]);
  const places = useMemo(() => {
    const del = new Set(deletedPins);
    return buildPlaces(data, draftMeta, draftPins).filter((p) => !del.has(p.id));
  }, [data, draftMeta, draftPins, deletedPins]);
  const placeById = useMemo(() => new Map(places.map((p) => [p.id, p])), [places]);
  const slugs = useMemo(() => buildSlugIndex(places), [places]);
  const graph = useMemo(() => buildGraph(data.walkways), [data.walkways]);
  const campusCentre = useMemo<LngLat>(() => {
    const src = data.campus.features.length ? data.campus : data.buildings;
    if (!src.features.length) return [80.1534, 12.8406];
    return centroid(src).geometry.coordinates as LngLat;
  }, [data]);
  const insideCampus = useCallback(
    (c: LngLat) => {
      if (!data.campus.features.length) return distance(c, campusCentre, { units: 'meters' }) < 900;
      return data.campus.features.some((f) => booleanPointInPolygon(c, f));
    },
    [data.campus, campusCentre],
  );

  /* ---------- selection ---------- */
  const [selected, setSelected] = useState<Place | null>(null);
  const [categoryView, setCategoryView] = useState<CategoryId | null>(null);
  const [route, setRoute] = useState<RouteResult | null>(null);
  const [startId, setStartId] = useState<string>(GPS);
  const [routing, setRouting] = useState(false);
  const [gpsNote, setGpsNote] = useState<string | null>(null);

  // keep selected place fresh if drafts rename it
  useEffect(() => {
    if (selected && placeById.has(selected.id)) setSelected(placeById.get(selected.id)!);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placeById]);

  /* ---------- geolocation (only after the user asks) ---------- */
  const [userPos, setUserPos] = useState<LngLat | null>(null);
  const watchId = useRef<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  const startWatching = useCallback((): Promise<LngLat | null> => {
    return new Promise((resolve) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setToast('Location is not available in this browser.');
        return resolve(null);
      }
      let settled = false;
      const ok = (pos: GeolocationPosition) => {
        const c: LngLat = [pos.coords.longitude, pos.coords.latitude];
        setUserPos(c);
        if (!settled) ((settled = true), resolve(c));
      };
      const fail = (err: GeolocationPositionError) => {
        if (!settled) {
          settled = true;
          setToast(err.code === err.PERMISSION_DENIED ? 'Location permission denied — pick a start point instead.' : 'Could not get your location.');
          resolve(null);
        }
      };
      try {
        if (watchId.current == null) watchId.current = navigator.geolocation.watchPosition(ok, fail, { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 });
        navigator.geolocation.getCurrentPosition(ok, fail, { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 });
      } catch {
        fail({ code: 2, PERMISSION_DENIED: 1 } as GeolocationPositionError);
      }
    });
  }, []);
  useEffect(
    () => () => {
      if (watchId.current != null) navigator.geolocation?.clearWatch(watchId.current);
    },
    [],
  );

  const onLocate = async () => {
    const c = userPos ?? (await startWatching());
    if (!c) return;
    if (insideCampus(c)) mapRef.current?.flyTo(c, 18);
    else setToast('You are outside the mapped campus — the blue dot is still live.');
  };

  /* ---------- nearby / category lists ---------- */
  const rankFrom = useCallback(
    (origin: LngLat, filter: (p: Place) => boolean, limit: number, maxM = Infinity): Ranked[] =>
      places
        .filter(filter)
        .map((place) => ({ place, meters: distance(origin, place.coord, { units: 'meters' }) }))
        .filter((r) => r.meters <= maxM)
        .sort((a, b) => a.meters - b.meters)
        .slice(0, limit),
    [places],
  );

  const nearby = useMemo(
    () => (selected ? rankFrom(selected.coord, (p) => p.id !== selected.id && Boolean(CATEGORIES[p.category].nearby), 6, 700) : []),
    [selected, rankFrom],
  );
  const listOrigin: { coord: LngLat; label: string } =
    userPos && insideCampus(userPos) ? { coord: userPos, label: 'your location' } : { coord: campusCentre, label: 'campus centre' };
  const categoryItems = useMemo(
    () => (categoryView ? rankFrom(listOrigin.coord, (p) => p.category === categoryView, 20) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [categoryView, rankFrom, listOrigin.coord[0], listOrigin.coord[1]],
  );

  const startOptions = useMemo<StartOption[]>(() => {
    const gates = places.filter((p) => p.category === 'gate').sort((a, b) => a.name.localeCompare(b.name));
    const blocks = places
      .filter((p) => p.source === 'building' && p.id !== selected?.id)
      .sort((a, b) => (a.short ?? a.name).localeCompare(b.short ?? b.name, undefined, { numeric: true }));
    return [
      { id: GPS, label: 'My location' },
      ...gates.map((p) => ({ id: p.id, label: p.name })),
      ...blocks.map((p) => ({ id: p.id, label: p.short && p.short !== p.name ? `${p.short} · ${p.name}` : p.name })),
    ];
  }, [places, selected?.id]);

  /* ---------- actions ---------- */
  const select = useCallback((p: Place, fly = true) => {
    setSelected(p);
    setCategoryView(null);
    setRoute(null);
    setGpsNote(null);
    if (fly) mapRef.current?.flyTo(p.coord, p.source === 'building' ? 17.6 : 18.3);
  }, []);

  const clearSelection = () => {
    setSelected(null);
    setRoute(null);
    setCategoryView(null);
    setGpsNote(null);
  };

  const openCategory = (c: CategoryId) => {
    setSelected(null);
    setRoute(null);
    setCategoryView(c);
    const items = rankFrom(listOrigin.coord, (p) => p.category === c, 20);
    if (items.length) mapRef.current?.fitCoords(items.map((i) => i.place.coord), { maxZoom: 18 });
  };

  const toggleStar = (id: string) =>
    setStarred((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const doRoute = async () => {
    if (!selected) return;
    setRouting(true);
    setGpsNote(null);
    try {
      let from: LngLat | null = null;
      if (startId === GPS) {
        from = userPos ?? (await startWatching());
        if (!from) {
          setGpsNote('No location — choose a gate or block in “From”.');
          return;
        }
        if (!insideCampus(from)) {
          setGpsNote('You are off campus, so the route starts from the nearest campus path to you.');
        }
      } else {
        from = placeById.get(startId)?.coord ?? null;
      }
      if (!from) return;
      const r = walkRoute(graph, from, selected.coord);
      setRoute(r);
      mapRef.current?.fitCoords(r.coords);
    } finally {
      setRouting(false);
    }
  };

  const onPick = (e: PickEvent) => {
    if (editMode) {
      if (e.kind === 'building') {
        const f = data.buildings.features.find((b) => b.properties.id === e.id);
        if (!f) return;
        const meta = { ...data.meta.buildings[e.id], ...draftMeta[e.id] };
        setEditTarget({ kind: 'building', building: resolveBuilding(f, meta), meta });
      } else if (e.kind === 'place') {
        const p = placeById.get(e.id);
        if (p?.source === 'pin') {
          setEditTarget({ kind: 'pin', coord: p.coord, pin: { id: p.id, name: p.name, category: p.category, note: p.note, aliases: p.aliases } });
        } else if (p) {
          setToast(`“${p.name}” comes from OpenStreetMap — drop a pin next to it to override.`);
        }
      } else {
        setEditTarget({ kind: 'pin', coord: e.lngLat, pin: null });
      }
      return;
    }
    if (e.kind === 'place') {
      const p = placeById.get(e.id);
      if (p) select(p, false);
    } else if (e.kind === 'building') {
      const p = placeById.get(e.id);
      if (p) return select(p, false);
      const f = data.buildings.features.find((b) => b.properties.id === e.id);
      if (!f) return;
      const r = resolveBuilding(f, { ...data.meta.buildings[e.id], ...draftMeta[e.id] });
      select(
        {
          id: r.id,
          name: `Unnamed building #${r.num}`,
          category: r.category,
          coord: [f.properties.cx, f.properties.cy],
          source: 'building',
          buildingId: r.id,
          floors: r.floors,
          floorsConfirmed: r.floorsConfirmed,
          num: r.num,
        },
        false,
      );
    } else if (selected || categoryView) {
      clearSelection();
    }
  };

  /* ---------- contributor exports ---------- */
  const mergedMeta = () => {
    const buildings = { ...data.meta.buildings };
    for (const [id, m] of Object.entries(draftMeta)) buildings[id] = m;
    return { buildings, places: data.meta.places ?? {}, hidePlaces: data.meta.hidePlaces ?? [] };
  };
  const mergedPins = () => {
    const del = new Set(deletedPins);
    const byId = new Map<string, Feature<Point, PinProps>>();
    for (const f of data.pins.features) if (!del.has(f.properties.id)) byId.set(f.properties.id, f);
    for (const f of draftPins) if (!del.has(f.properties.id)) byId.set(f.properties.id, f);
    return { type: 'FeatureCollection', features: [...byId.values()] };
  };

  const editPin: LngLat | null = editMode && editTarget?.kind === 'pin' ? editTarget.coord : null;

  /* ---------- layout ---------- */
  const panelOpen = editMode || Boolean(selected) || Boolean(categoryView);
  const sidePadding = isMobile ? { right: 20, bottom: panelOpen ? Math.round(window.innerHeight * 0.48) : 20 } : { right: panelOpen ? 420 : 20, bottom: 20 };
  const [layersOpen, setLayersOpen] = useState(false);
  const [bearing, setBearing] = useState(0);
  const [mapReady, setMapReady] = useState(false);

  /* ---------- share links (?p=ab1) ---------- */
  const deepLinkDone = useRef(false);
  useEffect(() => {
    if (!mapReady || deepLinkDone.current) return;
    deepLinkDone.current = true;
    const slug = readPlaceParam();
    if (!slug) return;
    const id = slugs.bySlug.get(slug);
    const p = id ? placeById.get(id) : undefined;
    if (p) setTimeout(() => select(p), 250);
    else {
      writePlaceParam(null);
      setToast(`Couldn’t find “${slug}” on the map.`);
    }
  }, [mapReady, slugs, placeById, select]);
  useEffect(() => {
    if (!deepLinkDone.current) return; // don't wipe ?p= before the deep link is applied
    writePlaceParam(selected ? (slugs.byId.get(selected.id) ?? null) : null);
  }, [selected, slugs]);

  const sharePlace = async (p: Place) => {
    const slug = slugs.byId.get(p.id);
    if (!slug) return;
    const url = shareUrl(slug);
    try {
      if (navigator.share && window.matchMedia?.('(pointer: coarse)').matches) {
        await navigator.share({ title: `${p.name} · VIT Chennai`, text: `${p.name} on the VIT Chennai campus map`, url });
        return;
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setToast('Link copied — paste it anywhere.');
    } catch {
      setToast(url);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !(e.target instanceof HTMLInputElement)) {
        setLayersOpen(false);
        if (!editMode) clearSelection();
        else setEditTarget(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editMode]);

  const noData = data.buildings.features.length === 0;

  return (
    <div className={`app ${panelOpen ? 'has-panel' : ''}`}>
      <ErrorBoundary>
        <MapView
          ref={mapRef}
          data={data}
          buildings={buildingsFC}
          places={places}
          theme={theme}
          basemap={basemap}
          is3d={is3d}
          layers={layers}
          selectedId={selected?.id ?? null}
          selectedBuildingId={editMode && editTarget?.kind === 'building' ? editTarget.building.id : (selected?.buildingId ?? null)}
          route={route}
          userPos={userPos}
          editMode={editMode}
          draftPin={editPin}
          sidePadding={sidePadding}
          onPick={onPick}
          onReady={() => setMapReady(true)}
          onBearing={setBearing}
        />
      </ErrorBoundary>

      {/* ---------- top bar ---------- */}
      <header className="topbar">
        <button className="brand" onClick={() => mapRef.current?.fitCampus()} title="Show whole campus">
          <Logo />
          <span className="brand-sub">Campus Map</span>
        </button>

        <SearchBar places={places} starred={starred} onSelect={(p) => select(p)} onCategory={openCategory} />

        <div className="toolbar">
          <div className="seg" role="group" aria-label="View">
            <button className={!is3d ? 'on' : ''} onClick={() => setIs3d(false)} aria-pressed={!is3d}>
              2D
            </button>
            <button className={is3d ? 'on' : ''} onClick={() => setIs3d(true)} aria-pressed={is3d}>
              3D
            </button>
          </div>
          <div className="seg hide-sm" role="group" aria-label="Base map">
            <button className={basemap === 'map' ? 'on' : ''} onClick={() => setBasemap('map')}>
              Map
            </button>
            <button className={basemap === 'satellite' ? 'on' : ''} onClick={() => setBasemap('satellite')}>
              Satellite
            </button>
          </div>
          <button
            className="icon-btn"
            onClick={() => {
              const t = theme === 'day' ? 'night' : 'day';
              setTheme(t);
              store.save('theme', t);
            }}
            aria-label={theme === 'day' ? 'Switch to night mode' : 'Switch to day mode'}
            title={theme === 'day' ? 'Night mode' : 'Day mode'}
          >
            <Icon name={theme === 'day' ? 'moon' : 'sun'} />
          </button>
          <div className="popover-wrap">
            <button className={`icon-btn ${layersOpen ? 'is-on' : ''}`} onClick={() => setLayersOpen((o) => !o)} aria-expanded={layersOpen} aria-label="Layers">
              <Icon name="layers" />
            </button>
            {layersOpen && (
              <div className="popover" role="dialog" aria-label="Layers">
                <div className="section-label">Layers</div>
                {(
                  [
                    ['labels', 'Labels'],
                    ['places', 'Places & pins'],
                    ['paths', 'Footpaths'],
                    ['shuttles', 'Ambient shuttles'],
                  ] as const
                ).map(([k, label]) => (
                  <label key={k} className="toggle">
                    <span>{label}</span>
                    <input type="checkbox" checked={layers[k]} onChange={(e) => setLayers((l) => ({ ...l, [k]: e.target.checked }))} />
                    <span className="switch" aria-hidden />
                  </label>
                ))}
                <div className="seg full show-sm" role="group" aria-label="Base map">
                  <button className={basemap === 'map' ? 'on' : ''} onClick={() => setBasemap('map')}>
                    Map
                  </button>
                  <button className={basemap === 'satellite' ? 'on' : ''} onClick={() => setBasemap('satellite')}>
                    Satellite
                  </button>
                </div>
                <div className="divider" />
                <button
                  className={`btn ${editMode ? 'btn-primary' : 'btn-ghost'} full`}
                  onClick={() => {
                    setEditMode((m) => !m);
                    setEditTarget(null);
                    clearSelection();
                    setLayersOpen(false);
                  }}
                >
                  <Icon name="edit" size={16} /> {editMode ? 'Exit contributor mode' : 'Contributor mode'}
                </button>
                <p className="muted tiny">Ambient shuttles are decorative, not a live timetable.</p>
              </div>
            )}
          </div>
        </div>
      </header>

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {mapReady && noData && (
        <div className="toast warn" role="status">
          No campus data yet — run <code>npm run sync-osm</code>.
        </div>
      )}

      {/* ---------- map controls ---------- */}
      <div className="controls">
        <button className="icon-btn" onClick={onLocate} aria-label="Show my location" title="My location">
          <Icon name="locate" />
        </button>
        {Math.abs(bearing) > 1 && (
          <button className="icon-btn" onClick={() => mapRef.current?.resetNorth()} aria-label="Reset north" title="Reset north">
            <span style={{ display: 'inline-flex', transform: `rotate(${-bearing}deg)` }}>
              <Icon name="compass" />
            </span>
          </button>
        )}
        <div className="zoom">
          <button className="icon-btn" onClick={() => mapRef.current?.zoomBy(1)} aria-label="Zoom in">
            <Icon name="plus" />
          </button>
          <button className="icon-btn" onClick={() => mapRef.current?.zoomBy(-1)} aria-label="Zoom out">
            <Icon name="minus" />
          </button>
        </div>
      </div>

      <footer className="attribution">
        <span>
          © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer noopener">OpenStreetMap</a>
          {basemap === 'satellite' ? ' · Imagery © Esri' : ' · '}
          {basemap !== 'satellite' && (
            <a href="https://openfreemap.org" target="_blank" rel="noreferrer noopener">
              OpenFreeMap
            </a>
          )}
        </span>
      </footer>

      {/* ---------- side panel / bottom sheet ---------- */}
      {editMode ? (
        <EditPanel
          target={editTarget}
          draftCount={draftCount}
          onSaveBuilding={(id, meta) => {
            setDraftMeta((d) => {
              const n = { ...d };
              if (meta) n[id] = meta;
              else delete n[id];
              return n;
            });
            setEditTarget(null);
            setToast(meta ? 'Saved to drafts.' : 'Draft cleared for this building.');
          }}
          onSavePin={(f) => {
            setDraftPins((ps) => [...ps.filter((p) => p.properties.id !== f.properties.id), f]);
            setDeletedPins((d) => d.filter((x) => x !== f.properties.id));
            setEditTarget(null);
            setToast(`Pinned “${f.properties.name}”.`);
          }}
          onDeletePin={(id) => {
            setDraftPins((ps) => ps.filter((p) => p.properties.id !== id));
            if (data.pins.features.some((f) => f.properties.id === id)) setDeletedPins((d) => [...new Set([...d, id])]);
            setEditTarget(null);
          }}
          onCancel={() => setEditTarget(null)}
          onExport={(k) => (k === 'meta' ? download('meta.json', mergedMeta()) : download('pins.json', mergedPins()))}
          onCopy={() => {
            const text = `// public/data/meta.json\n${JSON.stringify(mergedMeta(), null, 2)}\n\n// public/data/pins.json\n${JSON.stringify(mergedPins(), null, 2)}\n`;
            navigator.clipboard?.writeText(text).catch(() => setToast('Copy failed — use the download buttons.'));
          }}
          onDiscard={() => {
            setDraftMeta({});
            setDraftPins([]);
            setDeletedPins([]);
            setEditTarget(null);
          }}
          onExit={() => {
            setEditMode(false);
            setEditTarget(null);
          }}
        />
      ) : selected ? (
        <Sheet onClose={clearSelection} label={selected.name}>
          <PlaceDetails
            place={selected}
            starred={starred.has(selected.id)}
            onStar={() => toggleStar(selected.id)}
            onShare={slugs.byId.has(selected.id) ? () => sharePlace(selected) : undefined}
            nearby={nearby}
            onSelect={(p) => select(p)}
            startOptions={startOptions}
            startId={startOptions.some((o) => o.id === startId) ? startId : GPS}
            onStartChange={setStartId}
            onRoute={doRoute}
            route={route}
            routing={routing}
            onClearRoute={() => setRoute(null)}
            gpsNote={gpsNote}
          />
        </Sheet>
      ) : categoryView ? (
        <Sheet onClose={clearSelection} label={CATEGORIES[categoryView].plural}>
          <CategoryList category={categoryView} items={categoryItems} originLabel={listOrigin.label} onSelect={(p) => select(p)} />
        </Sheet>
      ) : null}
    </div>
  );
}
