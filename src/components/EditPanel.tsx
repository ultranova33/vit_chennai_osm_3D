import { useEffect, useState } from 'react';
import type { Feature, Point } from 'geojson';
import { CATEGORIES, CATEGORY_IDS } from '../lib/categories';
import type { ResolvedBuilding } from '../lib/data';
import type { BuildingMeta, CategoryId, LngLat, PinProps } from '../lib/types';
import Icon from './Icon';

export type EditTarget =
  | { kind: 'building'; building: ResolvedBuilding; meta: BuildingMeta }
  | { kind: 'pin'; coord: LngLat; pin: PinProps | null }
  | null;

interface Props {
  target: EditTarget;
  draftCount: number;
  onSaveBuilding(id: string, meta: BuildingMeta | null): void;
  onSavePin(f: Feature<Point, PinProps>): void;
  onDeletePin(id: string): void;
  onCancel(): void;
  onExport(kind: 'meta' | 'pins'): void;
  onCopy(): void;
  onDiscard(): void;
  onExit(): void;
}

const splitList = (s: string) =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'pin';
}

function BuildingForm({ target, onSave, onCancel }: { target: Extract<EditTarget, { kind: 'building' }>; onSave: Props['onSaveBuilding']; onCancel(): void }) {
  const b = target.building;
  const m = target.meta;
  const [name, setName] = useState(m.name ?? (b.named ? b.name : ''));
  const [short, setShort] = useState(m.short ?? '');
  const [category, setCategory] = useState<CategoryId>(m.category ?? b.category);
  const [floors, setFloors] = useState(String(m.floors ?? (b.floorsConfirmed ? b.floors : '')));
  const [aliases, setAliases] = useState((m.aliases ?? []).join(', '));
  const [note, setNote] = useState(m.note ?? '');
  const [hidden, setHidden] = useState(Boolean(m.hidden));

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        const f = parseInt(floors, 10);
        const meta: BuildingMeta = {
          ...(name.trim() && { name: name.trim() }),
          ...(short.trim() && { short: short.trim() }),
          category,
          ...(Number.isFinite(f) && f > 0 && { floors: Math.min(f, 40) }),
          ...(splitList(aliases).length && { aliases: splitList(aliases) }),
          ...(note.trim() && { note: note.trim() }),
          ...(hidden && { hidden: true }),
          ...(m.mess && { mess: m.mess }),
        };
        onSave(b.id, meta);
      }}
    >
      <div className="form-title">
        <span className="num-badge">#{b.num}</span> Building <code>{b.id}</code>
      </div>
      <label>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Academic Block 1" autoFocus />
      </label>
      <div className="form-row">
        <label>
          Short code
          <input value={short} onChange={(e) => setShort(e.target.value)} placeholder="AB1" />
        </label>
        <label>
          Floors
          <input value={floors} onChange={(e) => setFloors(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder={`${b.floors} (est.)`} />
        </label>
      </div>
      <label>
        Category
        <select value={category} onChange={(e) => setCategory(e.target.value as CategoryId)}>
          {CATEGORY_IDS.map((c) => (
            <option key={c} value={c}>
              {CATEGORIES[c].label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Other names <span className="muted">(comma separated)</span>
        <input value={aliases} onChange={(e) => setAliases(e.target.value)} placeholder="Academic Block 1, AB-1" />
      </label>
      <label>
        Note
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" />
      </label>
      <label className="check">
        <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} /> Hide this footprint
      </label>
      <div className="form-actions">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => onSave(b.id, null)} title="Remove your draft changes for this building">
          Reset
        </button>
        <button type="submit" className="btn btn-primary">
          Save draft
        </button>
      </div>
    </form>
  );
}

function PinForm({
  target,
  onSave,
  onDelete,
  onCancel,
}: {
  target: Extract<EditTarget, { kind: 'pin' }>;
  onSave: Props['onSavePin'];
  onDelete: Props['onDeletePin'];
  onCancel(): void;
}) {
  const pin = target.pin;
  const [name, setName] = useState(pin?.name ?? '');
  const [category, setCategory] = useState<CategoryId>(pin?.category ?? 'food');
  const [note, setNote] = useState(pin?.note ?? '');
  const [aliases, setAliases] = useState((pin?.aliases ?? []).join(', '));

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        const id = pin?.id ?? `pin/${slug(name)}-${Date.now().toString(36).slice(-4)}`;
        onSave({
          type: 'Feature',
          properties: {
            id,
            name: name.trim(),
            category,
            ...(note.trim() && { note: note.trim() }),
            ...(splitList(aliases).length && { aliases: splitList(aliases) }),
          },
          geometry: { type: 'Point', coordinates: [Number(target.coord[0].toFixed(6)), Number(target.coord[1].toFixed(6))] },
        });
      }}
    >
      <div className="form-title">
        <Icon name="pin" size={16} /> {pin ? 'Edit pin' : 'New pin'}
        <code>
          {target.coord[1].toFixed(5)}, {target.coord[0].toFixed(5)}
        </code>
      </div>
      <label>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Gazebo food court" autoFocus required />
      </label>
      <label>
        Category
        <select value={category} onChange={(e) => setCategory(e.target.value as CategoryId)}>
          {CATEGORY_IDS.map((c) => (
            <option key={c} value={c}>
              {CATEGORIES[c].label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Other names <span className="muted">(comma separated)</span>
        <input value={aliases} onChange={(e) => setAliases(e.target.value)} placeholder="Optional" />
      </label>
      <label>
        Note
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Opening hours, floor, landmark…" />
      </label>
      <div className="form-actions">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        {pin && (
          <button type="button" className="btn btn-danger" onClick={() => onDelete(pin.id)}>
            <Icon name="trash" size={16} /> Delete
          </button>
        )}
        <button type="submit" className="btn btn-primary">
          Save draft
        </button>
      </div>
    </form>
  );
}

export default function EditPanel(p: Props) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(t);
  }, [copied]);

  return (
    <aside className="sheet edit" aria-label="Contributor mode">
      <div className="sheet-grip" aria-hidden />
      <div className="sheet-body">
        <header className="details-head">
          <span className="tag" style={{ ['--c' as string]: '#f59e0b' }}>
            Contributor mode
          </span>
          <h2>Map the campus</h2>
          <button className="icon-btn ghost sheet-close" onClick={p.onExit} aria-label="Exit contributor mode">
            <Icon name="close" />
          </button>
        </header>

        {p.target?.kind === 'building' && (
          <BuildingForm key={p.target.building.id} target={p.target} onSave={p.onSaveBuilding} onCancel={p.onCancel} />
        )}
        {p.target?.kind === 'pin' && (
          <PinForm key={p.target.pin?.id ?? p.target.coord.join()} target={p.target} onSave={p.onSavePin} onDelete={p.onDeletePin} onCancel={p.onCancel} />
        )}
        {!p.target && (
          <ol className="steps">
            <li>
              <b>Tap a building</b> to name it, set its floors and category. Every footprint shows its <span className="num-badge">#number</span>.
            </li>
            <li>
              <b>Tap empty ground</b> to drop a pin (food, ATM, xerox, gate…). Tap an existing pin to edit it.
            </li>
            <li>
              <b>Export</b> the two files and commit them to <code>public/data/</code> — or send them over to be merged.
            </li>
          </ol>
        )}

        <div className="export">
          <div className="export-head">
            <span>
              {p.draftCount} unsaved change{p.draftCount === 1 ? '' : 's'} <span className="muted">(kept in this browser)</span>
            </span>
          </div>
          <div className="export-btns">
            <button className="btn btn-ghost sm" onClick={() => p.onExport('meta')}>
              <Icon name="download" size={15} /> meta.json
            </button>
            <button className="btn btn-ghost sm" onClick={() => p.onExport('pins')}>
              <Icon name="download" size={15} /> pins.json
            </button>
            <button
              className="btn btn-ghost sm"
              onClick={() => {
                p.onCopy();
                setCopied(true);
              }}
            >
              <Icon name="copy" size={15} /> {copied ? 'Copied!' : 'Copy both'}
            </button>
            {p.draftCount > 0 && (
              <button
                className="btn btn-danger sm"
                onClick={() => {
                  if (window.confirm('Discard all draft changes in this browser?')) p.onDiscard();
                }}
              >
                Discard
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
