import type { Place } from './types';

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim();
const squash = (s: string) => norm(s).replace(/ /g, '');

function acronym(s: string) {
  return norm(s)
    .split(' ')
    .map((w) => (/^\d+$/.test(w) ? w : w[0]))
    .join('');
}

function isSubsequence(q: string, t: string) {
  let i = 0;
  for (let j = 0; j < t.length && i < q.length; j++) if (t[j] === q[i]) i++;
  return i === q.length;
}

function scoreText(q: string, qs: string, text: string): number {
  const t = norm(text);
  if (!t) return 0;
  const ts = t.replace(/ /g, '');
  if (ts === qs) return 100;
  if (ts.startsWith(qs)) return 85;
  if (t.split(' ').some((w) => w.startsWith(q))) return 70;
  if (ts.includes(qs)) return 55;
  if (acronym(text).startsWith(qs)) return 45;
  if (qs.length >= 3 && isSubsequence(qs, ts)) return 15;
  return 0;
}

const bonus = (s: number, b: number) => (s > 0 ? s + b : 0);

export function searchPlaces(query: string, places: Place[], starred: Set<string>, limit = 12): Place[] {
  const q = norm(query);
  if (!q) return [];
  const qs = squash(query);
  const scored: { p: Place; s: number }[] = [];
  for (const p of places) {
    let s = Math.max(
      scoreText(q, qs, p.name),
      p.short ? bonus(scoreText(q, qs, p.short), 5) : 0,
      ...(p.aliases ?? []).map((a) => scoreText(q, qs, a)),
      // caterer names find the hostel blocks they serve
      ...(p.mess ? [...new Set([...p.mess.veg, ...p.mess.nonVeg, ...p.mess.special])].map((c) => Math.max(0, scoreText(q, qs, c) - 15)) : []),
    );
    if (!s) continue;
    if (starred.has(p.id)) s += 20;
    if (p.source === 'building') s += 3;
    scored.push({ p, s });
  }
  scored.sort((a, b) => b.s - a.s || a.p.name.length - b.p.name.length);
  return scored.slice(0, limit).map((x) => x.p);
}
