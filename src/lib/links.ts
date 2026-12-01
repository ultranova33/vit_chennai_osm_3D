import type { Place } from './types';

/** Readable URL slugs for share links: ?p=ab1, ?p=mh-f, ?p=lassi-house */
export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
}

export interface SlugIndex {
  byId: Map<string, string>;
  bySlug: Map<string, string>;
}

export function buildSlugIndex(places: Place[]): SlugIndex {
  const byId = new Map<string, string>();
  const bySlug = new Map<string, string>();
  // buildings first so short codes (AB1, MH A) win over same-named pins
  const ordered = [...places].sort((a, b) => Number(b.source === 'building') - Number(a.source === 'building'));
  for (const p of ordered) {
    const base = slugify(p.short || p.name) || 'place';
    let slug = base;
    for (let i = 2; bySlug.has(slug); i++) slug = `${base}-${i}`;
    byId.set(p.id, slug);
    bySlug.set(slug, p.id);
  }
  return { byId, bySlug };
}

const PARAM = 'p';

export function readPlaceParam(): string | null {
  try {
    return new URLSearchParams(window.location.search).get(PARAM)?.toLowerCase() || null;
  } catch {
    return null;
  }
}

/** Keep the address bar in sync without adding history entries; preserves other params (e.g. ?edit). */
export function writePlaceParam(slug: string | null): void {
  try {
    const url = new URL(window.location.href);
    if (slug) url.searchParams.set(PARAM, slug);
    else url.searchParams.delete(PARAM);
    const next = url.pathname + (url.search ? url.search : '') + url.hash;
    if (next !== window.location.pathname + window.location.search + window.location.hash) {
      window.history.replaceState(window.history.state, '', next);
    }
  } catch {
    /* ignore */
  }
}

export function shareUrl(slug: string): string {
  try {
    const url = new URL(window.location.origin + window.location.pathname);
    url.searchParams.set(PARAM, slug);
    return url.toString();
  } catch {
    return `?${PARAM}=${slug}`;
  }
}
