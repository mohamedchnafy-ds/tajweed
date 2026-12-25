import quran from './quran.json';
import { PRIORITY, RULES, Family } from './rules';

type Annotation = [number, number, string];
export type Verse = [number, string, Annotation[]];
export interface Surah { n: number; ar: string; tr: string; v: Verse[] }
export interface Word { parts: { t: string; fam: Family | null }[]; rules: string[] }

export const SURAHS = quran as unknown as Surah[];
export const surah = (n: number) => SURAHS.find(s => s.n === n) ?? SURAHS[0];
export const BASMALA = surah(1).v[0][1];

const rank = (r: string) => PRIORITY.indexOf(r);
const strongest = (a: string | null, b: string | null) => (!a ? b : !b ? a : rank(a) <= rank(b) ? a : b);
const isMark = (c: string) => /\p{M}/u.test(c);

/**
 * Découpe un verset en mots colorés. Le texte n'est jamais modifié : on ne fait que le découper.
 * Une couleur commence toujours sur une lettre, et lâm + alif restent ensemble (ligature).
 */
export function toWords([, text, notes]: Verse): Word[] {
  const rule: (string | null)[] = Array(text.length).fill(null);
  for (const [a, b, r] of notes) for (let i = a; i < b; i++) rule[i] = strongest(rule[i], r);

  let at = 0;
  return text.split(' ').map(w => {
    const letters: { t: string; r: string | null }[] = [];
    for (let i = 0; i < w.length; i++) {
      const prev = letters[letters.length - 1], r = rule[at + i];
      const lamAlif = prev && prev.t[0] === 'ل' && !/[اآأإٱ]/.test(prev.t) && 'اآأإٱ'.includes(w[i]);
      if (prev && (isMark(w[i]) || lamAlif)) { prev.t += w[i]; prev.r = strongest(prev.r, r); }
      else letters.push({ t: w[i], r });
    }
    const parts: Word['parts'] = [];
    for (const l of letters) {
      const fam = l.r ? RULES[l.r].fam : null, last = parts[parts.length - 1];
      if (last && last.fam === fam) last.t += l.t; else parts.push({ t: l.t, fam });
    }
    const end = at + w.length;
    const rules = [...new Set(notes.filter(([a, b]) => a < end && b > at).map(x => x[2]))].sort((x, y) => rank(x) - rank(y));
    at = end + 1;
    return { parts, rules };
  });
}

export const fragment = ([s, v, a, b]: [number, number, number, number]) =>
  toWords(surah(s).v[v - 1]).slice(a, b + 1);

export const arabicNumber = (n: number) => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[+d]);

/** Cheikh Al-Husary, comme dans le reste de l'app. */
export const husaryUrl = (s: number, v: number) =>
  `https://everyayah.com/data/Husary_128kbps/${String(s).padStart(3, '0')}${String(v).padStart(3, '0')}.mp3`;
