/* Du son à l'écriture phonétique, morceau par morceau. */
import type { Heard } from './align';
import { logMel } from './mel';

export const RATE = 16000;
export const LEAD = 0.4;               // le modèle a appris sur des sons entourés de silence
const JOINED = 20, LONGEST = 26; // secondes ; le modèle s'arrête à 30
/** Symboles du modèle, dans l'ordre de son config.json. 0 est le blanc. */
export const SYMBOLS = 'ءبتثجحخدذرزسشصضطظعغفقكلمنهويا' + 'ۦۥَُِ۪ـٲڇں۾ؙۜ';

export type Run = (mel: Float32Array, frames: number) => Promise<{ data: Float32Array; steps: number; size: number; weight: Float32Array }>;

/** Regroupe les phrases en morceaux que le modèle peut entendre d'un coup, coupés dans les silences. */
export function chunks(x: Float32Array, phrases: { a: number; b: number }[]): [number, number][] {
  const out: [number, number][] = [], dur = x.length / RATE;
  phrases.forEach((p, i) => {
    // Une fin de verset faible peut passer sous le seuil des phrases : on garde large autour de la voix.
    const before = i ? (phrases[i - 1].b + p.a) / 2 : 0, after = i + 1 < phrases.length ? (p.b + phrases[i + 1].a) / 2 : dur;
    let a = Math.max(before, p.a - 1.5);
    const b = Math.min(after, p.b + 1.5), last = out[out.length - 1];
    if (last && b - last[0] <= JOINED) { last[1] = b; return; }
    while (b - a > LONGEST) {
      // Une phrase plus longue que le modèle : on coupe à l'instant le plus faible.
      let at = a + 18, low = Infinity;
      for (let t = a + 18; t < a + LONGEST - 1; t += 0.05) {
        let e = 0; for (let i = Math.floor(t * RATE), n = 0; n < 1600; i++, n++) e += (x[i] ?? 0) ** 2;
        if (e < low) { low = e; at = t + 0.05; }
      }
      out.push([a, at]); a = at;
    }
    out.push([a, b]);
  });
  return out;
}

/** Ce que le modèle entend dans un morceau entouré de LEAD secondes de silence. a : début du morceau, seconds : durée avec les silences. */
export async function decode(mel: { data: Float32Array; frames: number }, a: number, seconds: number, run: Run): Promise<Heard> {
  const res: Heard = { text: '', probs: [], times: [], heavy: [], light: [] };
  const { data, steps, size, weight } = await run(mel.data, mel.frames), step = seconds / steps;
  const spikes: number[] = [];
  for (let t = 0, prev = 0; t < steps; t++) {
    let best = 0; for (let i = 1; i < size; i++) if (data[t * size + i] > data[t * size + best]) best = i;
    if (best && best !== prev) {
      res.text += SYMBOLS[best - 1]; res.probs.push(Math.exp(data[t * size + best])); res.times.push(a + (t + 0.5) * step - LEAD); spikes.push(t);
    }
    prev = best;
  }
  // Pour chaque son, la plus forte probabilité « lourd » et « léger » entre ses deux voisins.
  spikes.forEach((t, i) => {
    const lo = i ? Math.floor((spikes[i - 1] + t) / 2) + 1 : 0, hi = i + 1 < spikes.length ? Math.floor((t + spikes[i + 1]) / 2) + 1 : steps;
    let heavy = -Infinity, light = -Infinity;
    for (let k = lo; k < hi; k++) { heavy = Math.max(heavy, weight[k * 4 + 1], weight[k * 4 + 3]); light = Math.max(light, weight[k * 4 + 2]); }
    res.heavy.push(Math.exp(heavy)); res.light.push(Math.exp(light));
  });
  return res;
}

export const join = (x: Heard, y: Heard): Heard => ({
  text: x.text + y.text, probs: [...x.probs, ...y.probs], times: [...x.times, ...y.times], heavy: [...x.heavy, ...y.heavy], light: [...x.light, ...y.light],
});
export const part = (h: Heard, from: number, to?: number): Heard => ({
  text: h.text.slice(from, to), probs: h.probs.slice(from, to), times: h.times.slice(from, to), heavy: h.heavy.slice(from, to), light: h.light.slice(from, to),
});
export const SILENCE: Heard = { text: '', probs: [], times: [], heavy: [], light: [] };

export async function hear(x: Float32Array, phrases: { a: number; b: number }[], run: Run, onProgress?: (p: number) => void): Promise<Heard> {
  const parts = chunks(x, phrases);
  let res = SILENCE;
  for (let k = 0; k < parts.length; k++) {
    const [a, b] = parts[k], lead = Math.floor(LEAD * RATE), piece = x.subarray(Math.floor(a * RATE), Math.floor(b * RATE));
    const padded = new Float32Array(piece.length + 2 * lead); padded.set(piece, lead);
    res = join(res, await decode(logMel(padded), a, padded.length / RATE, run));
    onProgress?.((k + 1) / parts.length);
  }
  return res;
}
