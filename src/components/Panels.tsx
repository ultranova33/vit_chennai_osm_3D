import type { ReactNode } from 'react';
import { CATEGORIES } from '../lib/categories';
import { osmUrl } from '../lib/data';
import { formatDistance, formatEta } from '../lib/graph';
import type { CategoryId, MessInfo, Place, RouteResult } from '../lib/types';
import Icon from './Icon';

export interface Ranked {
  place: Place;
  meters: number;
}

export function Sheet({ children, onClose, label }: { children: ReactNode; onClose(): void; label: string }) {
  return (
    <aside className="sheet" aria-label={label}>
      <div className="sheet-grip" aria-hidden />
      <button className="icon-btn ghost sheet-close" onClick={onClose} aria-label="Close panel">
        <Icon name="close" />
      </button>
      <div className="sheet-body">{children}</div>
    </aside>
  );
}

function RankedList({ items, onSelect, empty }: { items: Ranked[]; onSelect(p: Place): void; empty: string }) {
  if (!items.length) return <p className="muted small">{empty}</p>;
  return (
    <ul className="ranked">
      {items.map(({ place, meters }) => (
        <li key={place.id}>
          <button onClick={() => onSelect(place)}>
            <span className="result-dot sm" style={{ background: CATEGORIES[place.category].color }}>
              {CATEGORIES[place.category].glyph}
            </span>
            <span className="ranked-text">
              <span className="ranked-name">{place.name}</span>
              <span className="ranked-sub">{CATEGORIES[place.category].label}</span>
            </span>
            <span className="ranked-dist">{formatDistance(meters)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

const MESS_ROWS = [
  ['veg', 'Veg', '#22c55e'],
  ['nonVeg', 'Non-Veg', '#ef4444'],
  ['special', 'Special', '#f59e0b'],
] as const;

function MessCard({ mess }: { mess: MessInfo }) {
  return (
    <section className="mess">
      <h3 className="section-label">Mess caterers</h3>
      <div className="mess-rows">
        {MESS_ROWS.map(([key, label, color]) =>
          mess[key].length ? (
            <div className="mess-row" key={key} style={{ ['--c' as string]: color }}>
              <span className="mess-type">
                <span className="mess-dot" aria-hidden />
                {label}
              </span>
              <span className="mess-list">
                {mess[key].map((c) => (
                  <span className="mess-chip" key={c}>
                    {c}
                  </span>
                ))}
              </span>
            </div>
          ) : null,
        )}
      </div>
    </section>
  );
}

export interface StartOption {
  id: string;
  label: string;
}

interface PlaceDetailsProps {
  place: Place;
  starred: boolean;
  onStar(): void;
  onShare?: () => void;
  nearby: Ranked[];
  onSelect(p: Place): void;
  startOptions: StartOption[];
  startId: string;
  onStartChange(id: string): void;
  onRoute(): void;
  route: RouteResult | null;
  routing: boolean;
  onClearRoute(): void;
  gpsNote: string | null;
}

export function PlaceDetails(p: PlaceDetailsProps) {
  const cat = CATEGORIES[p.place.category];
  const link = osmUrl(p.place.buildingId ?? p.place.id);
  return (
    <>
      <header className="details-head">
        <span className="tag" style={{ ['--c' as string]: cat.color }}>
          {cat.label}
        </span>
        <h2>{p.place.name}</h2>
        {p.place.short && p.place.short !== p.place.name && <div className="details-short">{p.place.short}</div>}
        <button className={`icon-btn star ${p.starred ? 'is-on' : ''}`} onClick={p.onStar} aria-pressed={p.starred} aria-label={p.starred ? 'Unstar' : 'Star this place'}>
          <Icon name="star" filled={p.starred} />
        </button>
        {p.onShare && (
          <button className="icon-btn share" onClick={p.onShare} aria-label="Share a link to this place" title="Share link">
            <Icon name="share" />
          </button>
        )}
      </header>

      {(p.place.floors || p.place.note) && (
        <div className="facts">
          {p.place.floors ? (
            <div className="fact">
              <span className="fact-k">Floors</span>
              <span className="fact-v">
                {p.place.floors}
                {!p.place.floorsConfirmed && <span className="unconfirmed" title="Estimated — not yet confirmed">est.</span>}
              </span>
            </div>
          ) : null}
          {p.place.note && (
            <div className="fact">
              <span className="fact-k">Note</span>
              <span className="fact-v">{p.place.note}</span>
            </div>
          )}
        </div>
      )}

      {p.place.mess && <MessCard mess={p.place.mess} />}

      <section className="directions">
        <div className="directions-row">
          <label className="select">
            <span>From</span>
            <select value={p.startId} onChange={(e) => p.onStartChange(e.target.value)}>
              {p.startOptions.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <button className="btn btn-primary" onClick={p.onRoute} disabled={p.routing}>
            <Icon name="walk" />
            {p.routing ? 'Finding…' : 'Walk here'}
          </button>
        </div>
        {p.gpsNote && <p className="muted small">{p.gpsNote}</p>}
        {p.route && (
          <div className="route-card">
            <div>
              <div className="route-eta">{formatEta(p.route.seconds)}</div>
              <div className="route-sub">
                {formatDistance(p.route.meters)} · walking at 1.3 m/s
                {p.route.straight && <span className="unconfirmed">straight line</span>}
              </div>
            </div>
            <button className="btn btn-ghost sm" onClick={p.onClearRoute}>
              Clear
            </button>
          </div>
        )}
      </section>

      <section>
        <h3 className="section-label">Nearby</h3>
        <RankedList items={p.nearby} onSelect={p.onSelect} empty="Nothing mapped nearby yet." />
      </section>

      {link && (
        <a className="osm-link" href={link} target="_blank" rel="noreferrer noopener">
          OpenStreetMap · {p.place.buildingId ?? p.place.id} <Icon name="external" size={13} />
        </a>
      )}
    </>
  );
}

export function CategoryList({
  category,
  items,
  originLabel,
  onSelect,
}: {
  category: CategoryId;
  items: Ranked[];
  originLabel: string;
  onSelect(p: Place): void;
}) {
  const cat = CATEGORIES[category];
  return (
    <>
      <header className="details-head">
        <span className="tag" style={{ ['--c' as string]: cat.color }}>
          Nearest
        </span>
        <h2>{cat.plural}</h2>
        <div className="details-short">Distances from {originLabel}</div>
      </header>
      <RankedList items={items} onSelect={onSelect} empty={`No ${cat.plural.toLowerCase()} mapped yet. Add pins in contributor mode.`} />
    </>
  );
}
