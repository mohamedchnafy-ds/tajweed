/* Spectre log-mel de Whisper (80 bandes, une mesure toutes les 10 ms), à la longueur réelle du son. */
const N = 400, HOP = 160, BINS = N / 2 + 1, MELS = 80, RATE = 16000;

const hann = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
const cosT = Float64Array.from({ length: N }, (_, i) => Math.cos((2 * Math.PI * i) / N));
const sinT = Float64Array.from({ length: N }, (_, i) => Math.sin((2 * Math.PI * i) / N));

/** Filtres triangulaires, échelle de Slaney : [première case, poids]. */
const filters: [number, number[]][] = (() => {
  const toHz = (m: number) => (m < 15 ? (m * 200) / 3 : 1000 * Math.exp((Math.log(6.4) / 27) * (m - 15)));
  const max = 15 + Math.log(RATE / 2 / 1000) / (Math.log(6.4) / 27);
  const hz = Array.from({ length: MELS + 2 }, (_, i) => toHz((max * i) / (MELS + 1)));
  return Array.from({ length: MELS }, (_, m) => {
    const [lo, mid, hi] = [hz[m], hz[m + 1], hz[m + 2]], w: number[] = [];
    let first = -1;
    for (let k = 0; k < BINS; k++) {
      const f = (k * RATE) / N, v = Math.min((f - lo) / (mid - lo), (hi - f) / (hi - mid));
      if (v > 0) { if (first < 0) first = k; w.push((v * 2) / (hi - lo)); }
    }
    return [Math.max(0, first), w];
  });
})();

export function logMel(x: Float32Array): { data: Float32Array; frames: number } {
  const frames = Math.min(3000, Math.floor(Math.floor(x.length / HOP) / 2) * 2);
  const data = new Float32Array(MELS * frames), buf = new Float64Array(N), power = new Float64Array(BINS);
  const at = (i: number) => x[i < 0 ? -i : i >= x.length ? 2 * x.length - 2 - i : i] ?? 0;
  let top = -Infinity;
  for (let t = 0; t < frames; t++) {
    for (let i = 0; i < N; i++) buf[i] = at(t * HOP - N / 2 + i) * hann[i];
    // Signal réel : on replie autour du centre pour diviser le calcul par deux.
    for (let k = 0; k < BINS; k++) {
      let re = buf[0] + (k & 1 ? -buf[N / 2] : buf[N / 2]), im = 0;
      for (let i = 1, p = k; i < N / 2; i++, p = (p + k) % N) {
        re += (buf[i] + buf[N - i]) * cosT[p]; im += (buf[i] - buf[N - i]) * sinT[p];
      }
      power[k] = re * re + im * im;
    }
    for (let m = 0; m < MELS; m++) {
      const [first, w] = filters[m]; let s = 0;
      for (let k = 0; k < w.length; k++) s += w[k] * power[first + k];
      const v = Math.log10(Math.max(s, 1e-10));
      data[m * frames + t] = v; if (v > top) top = v;
    }
  }
  for (let i = 0; i < data.length; i++) data[i] = (Math.max(data[i], top - 8) + 4) / 4;
  return { data, frames };
}
