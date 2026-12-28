/* Compare ce que le modèle a entendu à ce qu'il fallait entendre, mot par mot.
   Adapté de imam.py, HisnLabs Tajweed v2 (Apache-2.0). Voir remarks.ts pour ce qui est affirmé et ce qui reste à vérifier à l'oreille. */

/** q : qalqala, g : ghunna, d : idghâm avec ghunna, l : idghâm sans ghunna, k : ikhfâ', b : iqlâb,
    s : madd munfasil, t : madd muttasil, z : madd lâzim, n : madd naturel, h : chadda, i : izhâr, c : lettre, v : voyelle,
    a : madd de l'arrêt, e : lettre lourde, f : râ' léger. */
export type Kind = 'q' | 'g' | 'd' | 'l' | 'k' | 'b' | 's' | 't' | 'z' | 'n' | 'h' | 'i' | 'c' | 'v' | 'a' | 'e' | 'f';
type Unit = [Kind, number, number, number];
export type Form = [string, Unit[]];
/** Enchaîné, arrêt après, départ dessus, mot seul. Voir scripts/build_word_refs.py. */
export type WordForms = (Form | null)[];

export interface Heard { text: string; probs: number[]; times: number[]; heavy: number[]; light: number[] }
/** ok : null quand le modèle n'est pas assez sûr pour se prononcer. */
export interface Check { word: number; kind: Kind; ok: boolean | null; fault?: 'absent' | 'short' | 'clear'; letter: string; t: number; ratio?: number; prob?: number; got?: string }
/** Un mot tel qu'il a été dit : une lecture, avec son début et sa fin approchés, en secondes. */
export interface Said { word: number; a: number; b: number }
export interface Reading { checks: Check[]; heardWords: number[]; said: Said[]; coverage: number }

const MIN_PROB = 0.3;
/** Un madd allongé dure au moins deux madds naturels du même récitateur ; en dessous de ce rapport, il est trop court. */
export const SHORT_MADD = 1.85;
/** Un madd naturel nettement plus bref que les autres a perdu sa longueur. */
const DROPPED = 0.7;
const LONG = 'اۥۦ', HARAKAT = 'َُِ', MIN_NATURAL = 2;
const STOP = 2, JOIN_VERSES = 1, REPEAT = 1, BACK = 4, EXTRA = 0.5, UNREAD = 0.6;
const NOT_CORE = new Set('اۥۦَُِںڇ۾ـٲؙ۪ۜ');

/** Chemin le moins coûteux à travers les mots : arrêts, reprises quelques mots plus haut, versets enchaînés ou non. */
function path(words: WordForms[], verseEnd: boolean[], h: string) {
  const W = words.length, N = h.length;
  const base: number[] = [], len: number[] = [], sym: string[] = [], owner: number[] = [];
  for (let w = 0; w < W; w++) for (let f = 0; f < 4; f++) {
    const p = words[w][f]?.[0], usable = p !== undefined && !(w === 0 && f < 2) && !(w === W - 1 && f % 2 === 0);
    base.push(sym.length); len.push(usable ? p.length : -1);
    if (usable) for (let i = 0; i <= p.length; i++) { sym.push(i ? p[i - 1] : ''); owner.push(w * 4 + f); }
  }
  const S = sym.length, from = new Int32Array(S * (N + 1)); // -1 : même place, un son en trop ; -2 : son lu ; -3 : son omis ; ≥ 0 : saut
  let prev = new Float32Array(S).fill(Infinity), cur = new Float32Array(S);
  const verseStart = verseEnd.map((_, w) => { while (w > 0 && !verseEnd[w - 1]) w--; return w; });
  // Avant le passage (basmala) ou après un arrêt (on continue au-delà du passage choisi), des sons en trop comptent peu.
  const spare = new Uint8Array(S);
  spare[base[2]] = spare[base[3]] = 1;
  for (let n = 1; n < W * 4; n += 2) if (len[n] >= 0) spare[base[n] + len[n]] = 1;

  const relax = (v: Float32Array, j: number) => {
    const row = j * S;
    const jump = (a: number, to: number, cost: number) => {
      if (len[to] >= 0 && v[a] + cost < v[base[to]]) { v[base[to]] = v[a] + cost; from[row + base[to]] = a; return true; }
      return false;
    };
    for (let pass = 0, again = true; again && pass < 3; pass++) {
      again = false;
      for (let w = 0; w < W; w++) for (let f = 0; f < 4; f++) {
        const n = w * 4 + f; if (len[n] < 0) continue;
        const b = base[n], end = b + len[n];
        for (let s = b + 1; s <= end; s++) if (v[s - 1] + 1 < v[s]) { v[s] = v[s - 1] + 1; from[row + s] = -3; }
        if (f % 2 === 0) { const c = verseEnd[w] ? JOIN_VERSES : 0; jump(end, n - f + 4, c); jump(end, n - f + 5, c); }
        else for (let r = Math.min(verseStart[w], w - BACK + 1); r <= Math.min(W - 1, w + 1); r++) {
          // On reprend quelques mots plus haut, ou au début du verset.
          if (r < 0 || (r < w - BACK + 1 && r !== verseStart[w])) continue;
          const c = (verseEnd[w] ? 0 : STOP) + (r <= w ? REPEAT : 0);
          for (const g of [2, 3]) if (jump(end, r * 4 + g, c) && r <= w) again = true;
        }
      }
    }
  };
  if (len[2] >= 0) prev[base[2]] = 0;
  if (len[3] >= 0) prev[base[3]] = 0;
  from.fill(-1, 0, S);
  relax(prev, 0);
  for (let j = 1; j <= N; j++) {
    const row = j * S, c = h[j - 1];
    for (let s = 0; s < S; s++) {
      let v = prev[s] + (spare[s] ? EXTRA : 1), how = -1;
      if (sym[s]) { const d = prev[s - 1] + (sym[s] === c ? 0 : 1); if (d <= v) { v = d; how = -2; } }
      cur[s] = v; from[row + s] = how;
    }
    relax(cur, j);
    [prev, cur] = [cur, prev];
  }
  // On peut s'arrêter avant la fin du passage choisi.
  let best = Infinity, s = -1, unread = 0;
  for (let w = W - 1; w >= 0; w--) {
    for (const f of [1, 3]) { const n = w * 4 + f; if (len[n] >= 0) { const e = base[n] + len[n], v = prev[e] + unread * UNREAD; if (v < best) { best = v; s = e; } } }
    unread += words[w][3]![0].length;
  }
  const steps: { s: number; j: number; how: number }[] = [];
  for (let j = N; ;) {
    const how = from[j * S + s];
    if (j === 0 && how === -1) break;
    steps.push({ s, j, how });
    if (how >= 0) s = how; else if (how === -1) j--; else if (how === -2) { s--; j--; } else s--;
  }
  return { steps: steps.reverse(), sym, owner };
}

export function read(words: WordForms[], verseEnd: boolean[], heard: Heard): Reading {
  const h = heard.text, none: Reading = { checks: [], heardWords: [], said: [], coverage: 0 };
  if (!h || !words.length) return none;
  const { steps, sym, owner } = path(words, verseEnd, h);

  // Texte attendu tel qu'il a été récité, et position entendue de chaque son attendu.
  let ref = '';
  const b: number[] = [0], units: { kind: Kind; s: number; e: number; word: number; visit: number }[] = [];
  const visits: { word: number; form: number; core: number; hit: number; a: number; b: number }[] = [];
  let open = -1;
  const visit = (n: number) => {
    const w = n >> 2, f = words[w][n & 3]!; open = visits.length;
    visits.push({ word: w, form: n & 3, core: 0, hit: 0, a: NaN, b: NaN });
    for (const [kind, s, e, o] of f[1]) units.push({ kind, s: ref.length + s, e: ref.length + e, word: w + o, visit: open });
  };
  for (const { s, j, how } of steps) {
    if (how >= 0) { visit(owner[s]); continue; }
    if (open < 0) visit(owner[s]);
    if (how === -1) { b[ref.length] = j; continue; }
    const c = sym[s];
    if (how === -2 && h[j - 1] === c) { const v = visits[open], t = heard.times[j - 1]; if (Number.isNaN(v.a)) v.a = t; v.b = t; }
    if (!NOT_CORE.has(c)) { visits[open].core++; if (how === -2 && h[j - 1] === c) visits[open].hit++; }
    ref += c; b[ref.length] = j;
  }

  const clear = visits.map(v => v.hit >= Math.max(1, v.core * 0.5));
  const lastOfBreath = (v: number) => visits[v].form % 2 === 1;
  const count = (t: string, c: string) => t.split(c).length - 1;
  const run = (a: number, z: number, c: string) => {
    let k = Math.max(0, a); while (k < z && h[k] !== c) k++;
    if (k >= Math.min(z, h.length)) return 0;
    let s = k, e = k; while (s > 0 && h[s - 1] === c) s--; while (e < h.length && h[e] === c) e++;
    return e - s;
  };
  /** Durée d'une voyelle, de son attaque au son suivant ; NaN si elle ne s'entend pas ou si rien ne la suit. */
  const vowel = (u: (typeof units)[number]) => {
    const c = ref[u.s], from = Math.max(0, b[u.s] - 1), to = Math.min(h.length, b[u.e] + 1);
    let k = from; while (k < to && h[k] !== c) k++;
    let s = k, e = k;
    if (k < to) { while (s > 0 && h[s - 1] === c) s--; while (e < h.length && h[e] === c) e++; if (s > 0 && HARAKAT.includes(h[s - 1])) s--; }
    else { // Voyelle si brève que le modèle n'écrit qu'une voyelle courte.
      k = from; while (k < to && h[k] !== HARAKAT[LONG.indexOf(c)]) k++;
      if (k >= to) return NaN;
      s = k; e = k + 1;
    }
    return e < h.length ? heard.times[e] - heard.times[s] : NaN;
  };
  const natural = units.filter(u => u.kind === 'n' && clear[u.visit] && !lastOfBreath(u.visit)).map(vowel).filter(d => d > 0.08 && d < 2).sort((x, y) => x - y);
  const unit = natural.length >= MIN_NATURAL ? (natural[(natural.length - 1) >> 1] + natural[natural.length >> 1]) / 2 : NaN;

  const last = new Map<string, Check>();
  units.forEach(u => {
    const hs = b[u.s], he = b[u.e], c = ref[u.s], golden = u.e - u.s;
    const near = h.slice(Math.max(0, hs - 1), he + 1);
    const extraNun = count(h.slice(Math.max(0, hs - 2), he), 'ن') > count(ref.slice(Math.max(0, u.s - 2), u.e), 'ن');
    // Un madd naturel est lui-même dans l'étalon : il en faut un de plus pour le juger.
    const ratio = !'stzna'.includes(u.kind) ? undefined : u.kind === 'n' && natural.length <= MIN_NATURAL ? NaN : vowel(u) / unit;
    let fault: Check['fault'];
    if (ratio !== undefined) { if (ratio < ('na'.includes(u.kind) ? DROPPED : SHORT_MADD)) fault = 'short'; }
    else if (u.kind === 'e' || u.kind === 'f') {
      // On ne doute que si le modèle entend nettement le contraire, et rien de ce qui était attendu.
      if (h[hs] === c) {
        let e = hs + 1; while (e < h.length && (h[e] === c || HARAKAT.includes(h[e]))) e++;
        const heavy = Math.max(...heard.heavy.slice(hs, e)), light = Math.max(...heard.light.slice(hs, e));
        if (u.kind === 'e' ? light >= 0.9 && heavy <= 0.1 : heavy >= 0.9 && light <= 0.1) fault = 'absent';
      }
    }
    else if (u.kind === 'h') { if (run(hs - 1, he + 1, c) === 1) fault = 'short'; }
    else if (u.kind === 'i') { if (!h.slice(hs, he + 1).includes('ن') && /[ں۾]/.test(near)) fault = 'absent'; }
    else if (u.kind === 'q') { if (!near.includes('ڇ')) fault = 'absent'; }
    else if (u.kind === 'b') { if (!near.includes('۾')) fault = 'absent'; }
    else if (u.kind === 'l') { if (extraNun) fault = 'clear'; }
    else if (u.kind === 'k') {
      const n = run(hs, Math.max(he, hs + 1), 'ں');
      if (!n && h.slice(hs, he + 1).includes('ن')) fault = 'clear'; else if (n && n < golden - 1) fault = 'short';
    } else {
      if (u.kind === 'd' && c !== 'ن' && extraNun) fault = 'clear';
      else if (run(hs - 1, he + 1, c) < golden) fault = 'short';
    }
    const seg = heard.probs.slice(Math.max(0, hs - 1), he + 1), sure = seg.length > 0 && Math.min(...seg) >= MIN_PROB;
    // L'idghâm se joue entre deux mots : les deux doivent avoir été reconnus.
    const known = clear[u.visit] && (visits[u.visit].word === u.word || clear[u.visit - 1] !== false);
    // Un mot repris remplace sa première lecture ; deux fois la même règle dans un mot font deux remarques.
    const rank = units.filter(x => x.visit === u.visit && x.word === u.word && x.kind === u.kind).indexOf(u);
    last.set(`${u.kind}${u.word}.${rank}`, {
      word: u.word, kind: u.kind, ok: !known || Number.isNaN(ratio) || (fault && !sure) ? null : !fault, fault: known && sure ? fault : undefined,
      letter: u.kind === 'q' ? ref[u.s - 1] : c, t: heard.times[Math.min(hs, h.length - 1)], ratio, prob: seg.length ? Math.min(...seg) : 0,
    });
  });
  // Lettres et voyelles entendues à la place d'une autre.
  let v = -1, at = 0;
  const swaps: Check[] = [];
  for (const { s, j, how } of steps) {
    if (how >= 0 || v < 0) { v++; if (how >= 0) continue; }
    if (how === -1) continue;
    const want = sym[s], got = how === -2 ? h[j - 1] : '', p = heard.probs[j - 1] ?? 0;
    at++;
    if (at <= 3 || !clear[v] || want === got || !got) continue;
    const vowels = HARAKAT.includes(want) && HARAKAT.includes(got), letters = !NOT_CORE.has(want) && !NOT_CORE.has(got);
    if (vowels || letters) swaps.push({ word: visits[v].word, kind: vowels ? 'v' : 'c', ok: false, letter: want, got, t: heard.times[j - 1], prob: Math.min(p, heard.probs[j - 2] ?? 1, heard.probs[j] ?? 1) });
  }
  const core = words.reduce((n, w) => n + [...w[3]![0]].filter(c => !NOT_CORE.has(c)).length, 0);
  // Un mot dure jusqu'au suivant ; le dernier avant un arrêt s'arrête à son dernier son, l'écran l'étend jusqu'au silence.
  const said = visits.flatMap((v, i): Said[] => {
    if (!clear[i] || Number.isNaN(v.a)) return [];
    const next = visits[i + 1];
    return [{ word: v.word, a: v.a, b: !lastOfBreath(i) && next && next.a > v.b ? next.a : v.b }];
  });
  const best = new Map<number, number>();
  visits.forEach(v => best.set(v.word, Math.max(best.get(v.word) ?? 0, v.hit)));
  return {
    checks: [...last.values(), ...swaps].sort((x, y) => x.word - y.word || x.t - y.t),
    heardWords: [...new Set(visits.filter((_, i) => clear[i]).map(v => v.word))],
    said,
    coverage: [...best.values()].reduce((a, x) => a + x, 0) / Math.max(1, core),
  };
}
