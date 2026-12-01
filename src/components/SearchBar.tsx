import { useEffect, useMemo, useRef, useState } from 'react';
import { CATEGORIES, QUICK_CATEGORIES } from '../lib/categories';
import { searchPlaces } from '../lib/search';
import type { CategoryId, Place } from '../lib/types';
import Icon from './Icon';

interface Props {
  places: Place[];
  starred: Set<string>;
  onSelect(p: Place): void;
  onCategory(c: CategoryId): void;
}

const isMac = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);

export default function SearchBar({ places, starred, onSelect, onCategory }: Props) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const wrap = useRef<HTMLDivElement>(null);

  const starredPlaces = useMemo(() => places.filter((p) => starred.has(p.id)), [places, starred]);
  const results = useMemo(() => (q.trim() ? searchPlaces(q, places, starred) : starredPlaces.slice(0, 8)), [q, places, starred, starredPlaces]);

  useEffect(() => setActive(0), [q]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && /input|textarea|select/i.test(e.target.tagName);
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
        setOpen(true);
      }
    };
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown);
    };
  }, []);

  const choose = (p: Place) => {
    onSelect(p);
    setQ('');
    setOpen(false);
    input.current?.blur();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter' && results[active]) {
      choose(results[active]);
    } else if (e.key === 'Escape') {
      setOpen(false);
      input.current?.blur();
    }
  };

  const showPanel = open && (results.length > 0 || !q.trim() || q.trim().length > 0);

  return (
    <div className={`search ${open ? 'is-open' : ''}`} ref={wrap}>
      <label className="search-field">
        <Icon name="search" />
        <input
          ref={input}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder="Search AB1, food, ATM, xerox…"
          aria-label="Search campus"
          autoComplete="off"
          spellCheck={false}
          role="combobox"
          aria-expanded={showPanel}
          aria-controls="search-results"
        />
        {q ? (
          <button className="icon-btn ghost sm" onClick={() => setQ('')} aria-label="Clear search">
            <Icon name="close" size={16} />
          </button>
        ) : (
          <kbd>{isMac ? '⌘K' : 'Ctrl K'}</kbd>
        )}
      </label>

      {showPanel && (
        <div className="search-panel" id="search-results" role="listbox">
          {!q.trim() && (
            <div className="chips">
              {QUICK_CATEGORIES.map((c) => (
                <button
                  key={c}
                  className="chip"
                  style={{ ['--c' as string]: CATEGORIES[c].color }}
                  onClick={() => {
                    onCategory(c);
                    setOpen(false);
                  }}
                >
                  <span className="dot" />
                  {CATEGORIES[c].plural}
                </button>
              ))}
            </div>
          )}
          {!q.trim() && results.length > 0 && <div className="section-label">Starred</div>}
          {results.map((p, i) => (
            <button
              key={p.id}
              className={`result ${i === active ? 'is-active' : ''}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(p)}
            >
              <span className="result-dot" style={{ background: CATEGORIES[p.category].color }}>
                {CATEGORIES[p.category].glyph}
              </span>
              <span className="result-text">
                <span className="result-name">
                  {p.name}
                  {p.short && p.short !== p.name && <span className="result-short">{p.short}</span>}
                </span>
                <span className="result-sub">
                  {CATEGORIES[p.category].label}
                  {p.floors ? ` · ${p.floors} floors` : ''}
                </span>
              </span>
              {starred.has(p.id) && (
                <span className="result-star">
                  <Icon name="star" size={14} filled />
                </span>
              )}
            </button>
          ))}
          {q.trim() && results.length === 0 && (
            <div className="empty">
              No match for “{q.trim()}”.
              <span>Not on the map yet? Add it with contributor mode in Layers.</span>
            </div>
          )}
          {!q.trim() && results.length === 0 && <div className="hint">Tip: press ★ on any place to pin it here.</div>}
        </div>
      )}
    </div>
  );
}
