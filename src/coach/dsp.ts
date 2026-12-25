/* Analyse du son. Aucune reconnaissance de mots : seulement ce qui se mesure
 dans l'onde (hauteur, niveau, durée des sons tenus, silences). */
/** Son tenu : le timbre ne change pas, la mélodie peut bouger. Temps en secondes. */
export interface Hold { a: number; b: number; dur: number; flat: boolean; wob: number; lvl: number; semi: number; slope: number }
export interface Phrase { a: number; b: number; dur: number; semi: number }
export interface Analysis {
  dur: number; semi: number[]; phrases: Phrase[]; holds: Hold[]; clip: number; snr: number; voicedSec: number;
  range: number; wobble: number; level: number; drift: number;
}

export const SR = 16000, HOP = 160;                 // une mesure toutes les 10 ms
export const med = (a: ArrayLike<number>) => { if (!a.length) return NaN; const b = Array.from(a).sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
export const pct = (a: ArrayLike<number>, p: number) => { if (!a.length) return NaN; const b = Array.from(a).sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / (a.length || 1);
const sd = (a: number[]) => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };

function fft(re: Float32Array, im: Float32Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len, h = len >> 1;
    for (let k = 0; k < h; k++) {
      const c = Math.cos(a * k), s = Math.sin(a * k);
      for (let i = k; i < n; i += len) {
        const j = i + h, x = re[j] * c - im[j] * s, y = re[j] * s + im[j] * c;
        re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y;
      }
    }
  }
}

// Hauteur (YIN) d'une fenêtre à 8 kHz ; renvoie [Hz, clarté 0..1].
const LMIN = 13, LMAX = 125, W = 256, dd = new Float32Array(LMAX + 2);
export function pitch(y: Float32Array, at: number): [number, number] {
  if (at < 0 || at + W + LMAX + 1 >= y.length) return [0, 0];
  let sum = 0, best = 0;
  dd[0] = 1;
  for (let l = 1; l <= LMAX + 1; l++) {
    let d = 0;
    for (let i = 0; i < W; i++) { const e = y[at + i] - y[at + i + l]; d += e * e; }
    sum += d; dd[l] = sum ? d * l / sum : 1;
  }
  for (let l = LMIN; l <= LMAX; l++) if (dd[l] < 0.15 && dd[l] <= dd[l + 1]) { best = l; break; }
  if (!best) { best = LMIN; for (let l = LMIN; l <= LMAX; l++) if (dd[l] < dd[best]) best = l; }
  const a = dd[best - 1], b = dd[best], c = dd[best + 1], q = a - 2 * b + c;
  return [8000 / (best + (q > 0 ? (a - c) / (2 * q) : 0)), 1 - b];
}

const EDGES = [100, 300, 500, 750, 1000, 1400, 1900, 2500, 3300, 4500, 6500];

function frames(x: Float32Array) {
  const n = Math.floor(x.length / HOP), db = new Float32Array(n), f0 = new Float32Array(n), cl = new Float32Array(n), bands: Float32Array[] = [];
  const y = new Float32Array(x.length >> 1);
  for (let i = 1; i < y.length - 1; i++) y[i] = (x[2 * i - 1] + 2 * x[2 * i] + x[2 * i + 1]) / 4;
  const N = 512, win = new Float32Array(N).map((_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N)), re = new Float32Array(N), im = new Float32Array(N);
  for (let t = 0; t < n; t++) {
    const c = t * HOP + HOP / 2; let e = 0;
    for (let i = 0; i < N; i++) { const v = x[c - N / 2 + i] || 0; re[i] = v * win[i]; im[i] = 0; if (i >= 96 && i < 416) e += v * v; }
    db[t] = 10 * Math.log10(e / 320 + 1e-10);
    fft(re, im);
    const b = new Float32Array(EDGES.length - 1);
    for (let k = 0; k < b.length; k++) {
      let s = 0; for (let j = Math.round(EDGES[k] * N / SR); j < Math.round(EDGES[k + 1] * N / SR); j++) s += re[j] * re[j] + im[j] * im[j];
      b[k] = 10 * Math.log10(s + 1e-7);
    }
    bands.push(b);
    [f0[t], cl[t]] = pitch(y, (c >> 1) - ((W + LMAX) >> 1));
  }
  return { n, db, f0, cl, bands };
}

export function analyse(x: Float32Array): Analysis {
  const { n, db, f0, cl, bands } = frames(x);
  let clip = 0; for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) > .985) clip++;
  const floor = pct(db, .06), top = pct(db, .95), gate = top - floor < 12 ? top - 15 : Math.max(floor + 8, top - 32); // sans silence dans la prise, le plancher ne veut rien dire
  const on = (i: number) => db[i] > gate, voiced = Array.from({ length: n }, (_, i) => on(i) && cl[i] > .72);
  // Corrige les sauts d'octave isolés, puis lisse.
  const m0 = med(Array.from(f0).filter((_, i) => voiced[i])), st = new Float32Array(n).fill(NaN);
  for (let i = 0; i < n; i++) if (voiced[i]) {
    let f = f0[i]; while (f > m0 * 2.4) f /= 2; while (f < m0 / 2.4) f *= 2;
    st[i] = 12 * Math.log2(f / 110);
  }
  const semi = Array.from(st, (_, i) => voiced[i] ? med(Array.from(st.slice(Math.max(0, i - 2), i + 3)).filter(v => v === v)) : NaN);

  // Phrases : séparées par un silence d'au moins 250 ms.
  const phrases: [number, number][] = []; let a = -1, last = -1;
  for (let i = 0; i < n; i++) if (on(i)) { if (a < 0) a = i; else if (i - last > 25) { phrases.push([a, last]); a = i; } last = i; }
  if (a >= 0) phrases.push([a, last]);
  const ph = phrases.filter(p => p[1] - p[0] > 25);

  // Sons tenus : le timbre reste le même (la mélodie, elle, peut bouger).
  const diff = (i: number) => {
    const p = bands[Math.max(0, i - 4)], q = bands[Math.min(n - 1, i + 4)], g = mean(Array.from(q).map((v, k) => v - p[k]));
    let s = 0; for (let k = 0; k < 8; k++) s += Math.min(12, Math.abs(q[k] - p[k] - g)); return s / 8;
  };
  const holds: Hold[] = []; let s0 = -1, miss = 0, lastOk = 0;
  const shut = (e: number) => {
    if (e - s0 >= 18) {
      const r = [...Array(e - s0 + 1).keys()].map(k => k + s0);
      const s = r.map(i => semi[i]).filter(v => v === v), lv = r.map(i => db[i]);
      const smooth = (arr: number[], w: number) => arr.map((_, i) => mean(arr.slice(Math.max(0, i - w), i + w + 1)));
      const sm = smooth(s, 12), lm = smooth(lv, 12), cut = (v: number[]) => v.length > 24 ? v.slice(8, -8) : v;
      holds.push({ a: s0 / 100, b: (e + 1) / 100, dur: (e + 1 - s0) / 100,
        flat: s.length > 20 && pct(s, .9) - pct(s, .1) < 1.6,
        wob: 100 * sd(cut(s.map((v, i) => v - sm[i]))), lvl: sd(cut(lv.map((v, i) => v - lm[i]))), semi: med(s),
        slope: med(lv.slice(-Math.ceil(lv.length / 4))) - med(lv.slice(0, Math.ceil(lv.length / 2))) });
    }
    s0 = -1;
  };
  for (let i = 0; i < n; i++) {
    const ok = voiced[i] && diff(i) < 4.2;
    if (ok) { if (s0 < 0) s0 = i; miss = 0; lastOk = i; } else if (s0 >= 0 && (++miss > 4 || !on(i))) shut(lastOk);
  }
  if (s0 >= 0) shut(lastOk);

  const all = semi.filter(v => v === v), P = ph.map(([p, q]) => {
    const v = semi.slice(p, q + 1).filter(z => z === z);
    return { a: p / 100, b: (q + 1) / 100, dur: (q + 1 - p) / 100, semi: med(v) };
  });
  const long = holds.filter(h => h.dur >= .4 && h.flat);
  return {
    dur: n / 100, semi, phrases: P, holds, clip: clip / x.length, snr: top - floor, voicedSec: all.length / 100,
    range: pct(all, .95) - pct(all, .05),
    wobble: long.length ? med(long.map(h => h.wob)) : NaN, level: long.length ? med(long.map(h => h.lvl)) : NaN,
    drift: P.length > 1 ? P[P.length - 1].semi - P[0].semi : NaN
  };
}

