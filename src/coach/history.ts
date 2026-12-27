/* Historique des récitations : ce qui a été manqué, puis corrigé, d'une prise à l'autre. */
import type { CoachTake, TakeWords, WordNote } from '../types/tajweed';
import type { Kind, Reading } from './words/align';
import { isDoubt, isFault } from './words/remarks';
import { surah, toWords, Word } from './text';

/** miss : erreur affirmée. ok : règle entendue et réussie. none : le coach n'a pas pu se prononcer. */
export type Outcome = 'miss' | 'ok' | 'none';
export interface Tracked { at: string; kind: Kind; outcomes: Outcome[]; fixed: boolean }
export interface Change { fixed: Tracked[]; still: Tracked[]; fresh: Tracked[] }

export const surahOf = (t: CoachTake): number | null => (t.passage ? Number(t.passage.split(':')[0]) : null);
export const versesOf = (t: CoachTake) => t.passage!.split(':')[1].split('-').map(Number) as [number, number];

/** Résume une écoute pour la garder. places : "verset.mot" de chaque mot du passage. */
export function takeWords(r: Reading, places: string[]): TakeWords {
  const ok: TakeWords['ok'] = {}, notes: WordNote[] = [];
  for (const w of r.heardWords) {
    const here = r.checks.filter(c => c.word === w);
    // Une règle présente deux fois dans un mot n'est réussie que si les deux le sont.
    ok[places[w]] = [...new Set(here.map(c => c.kind))].filter(k => here.every(c => c.kind !== k || c.ok === true)).join('');
  }
  for (const c of r.checks) {
    const sure = isFault(c);
    if (sure || isDoubt(c)) notes.push({ at: places[c.word], kind: c.kind, fault: c.fault, letter: c.letter, ratio: c.ratio, got: c.got, sure });
  }
  return { ok, notes };
}

function outcome(w: TakeWords, at: string, kind: Kind): Outcome {
  if (w.notes.some(n => n.sure && n.at === at && n.kind === kind)) return 'miss';
  return w.ok[at]?.includes(kind) ? 'ok' : 'none';
}

const place = (at: string) => { const [v, w] = at.split('.').map(Number); return v * 1000 + w; };

/** Chaque règle manquée au moins une fois dans une sourate, avec son résultat à chaque prise qui contient le verset. */
export function track(takes: CoachTake[], n: number): Tracked[] {
  const heard = takes.filter(t => surahOf(t) === n && t.words).sort((a, b) => a.t - b.t);
  const missed = new Map<string, [string, Kind]>();
  heard.forEach(t => t.words!.notes.forEach(x => { if (x.sure) missed.set(`${x.at}${x.kind}`, [x.at, x.kind]); }));
  return [...missed.values()].map(([at, kind]) => {
    const verse = Math.floor(Number(at));
    const outcomes = heard.filter(t => { const [a, b] = versesOf(t); return verse >= a && verse <= b; }).map(t => outcome(t.words!, at, kind));
    return { at, kind, outcomes, fixed: outcomes.filter(o => o !== 'none').pop() === 'ok' };
  }).sort((a, b) => place(a.at) - place(b.at));
}

/** Ce qui a changé depuis les prises précédentes de la sourate ; null si aucune n'a été écoutée sur ces versets. */
export function changeSince(takes: CoachTake[], current: CoachTake): Change | null {
  const n = surahOf(current)!, [from, to] = versesOf(current);
  const before = takes.filter(t => t.t < current.t && t.words && surahOf(t) === n && versesOf(t)[0] <= to && versesOf(t)[1] >= from);
  if (!before.length) return null;
  const toFix = new Set(track(before, n).filter(x => !x.fixed).map(x => x.at + x.kind));
  const all = track([...before, current], n).map(x => ({ ...x, now: outcome(current.words!, x.at, x.kind) }));
  return {
    fixed: all.filter(x => x.now === 'ok' && toFix.has(x.at + x.kind)),
    still: all.filter(x => x.now === 'miss' && toFix.has(x.at + x.kind)),
    fresh: all.filter(x => x.now === 'miss' && !toFix.has(x.at + x.kind)),
  };
}

/** Le mot à cet endroit, et celui qui le suit. */
export function wordAt(n: number, at: string): { word?: Word; next?: Word } {
  const [v, i] = at.split('.').map(Number), verses = surah(n).v;
  const words = [v, v + 1].flatMap(x => { const y = verses.find(z => z[0] === x); return y ? toWords(y) : []; });
  return { word: words[i], next: words[i + 1] };
}

export function dayTime(t: number): string {
  const d = new Date(t), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5);
  const day = days === 0 ? "aujourd'hui" : days === 1 ? 'hier'
    : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
  return `${day} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
}
