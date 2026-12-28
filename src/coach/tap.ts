/* Le son du micro, à 16 kHz, au fur et à mesure. */
import { SR } from './dsp';

const PROCESSOR = `registerProcessor('tap', class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(4096); this.n = 0; }
  process([input]) {
    const x = input[0];
    if (x) { this.b.set(x, this.n); this.n += x.length; if (this.n + 128 > 4096) { this.port.postMessage(this.b.slice(0, this.n)); this.n = 0; } }
    return true;
  }
});`;
const SPAN = 12; // passages par zéro du filtre, de chaque côté

/** Passe à 16 kHz un son qui arrive par morceaux, avec un filtre qui coupe ce que 16 kHz ne peut pas porter. */
export function resampler(rate: number) {
  const q = rate / SR, cut = Math.min(1, 1 / q) * 0.95, half = Math.ceil(SPAN / cut);
  const tap = (d: number) => {
    if (Math.abs(d) >= half) return 0;
    const z = Math.PI * d * cut;
    return cut * (z ? Math.sin(z) / z : 1) * (0.5 + 0.5 * Math.cos((Math.PI * d) / half));
  };
  let kept = new Float32Array(half), start = -half, next = 0; // start : rang, dans la prise, du premier échantillon gardé
  return (x: Float32Array): Float32Array => {
    const all = new Float32Array(kept.length + x.length); all.set(kept); all.set(x, kept.length);
    const end = start + all.length, out: number[] = [];
    for (; next * q + half < end; next++) {
      const c = next * q; let s = 0;
      for (let i = Math.ceil(c - half); i <= c + half; i++) s += (all[i - start] ?? 0) * tap(i - c);
      out.push(s);
    }
    const from = Math.max(start, Math.floor(next * q) - half);
    kept = all.slice(from - start); start = from;
    return Float32Array.from(out);
  };
}

/** Branche sink sur le micro. Sans AudioWorklet, il ne reçoit rien et la prise se fait comme d'habitude. */
export async function tapMic(ac: AudioContext, source: AudioNode, sink: (x: Float32Array) => void) {
  if (!ac.audioWorklet) return;
  const url = URL.createObjectURL(new Blob([PROCESSOR], { type: 'text/javascript' }));
  try {
    await ac.audioWorklet.addModule(url);
    if (ac.state === 'closed') return;
    const node = new AudioWorkletNode(ac, 'tap', { channelCount: 1, channelCountMode: 'explicit' }), mute = ac.createGain(), convert = resampler(ac.sampleRate);
    node.port.onmessage = (e: MessageEvent<Float32Array>) => sink(convert(e.data));
    // Certains navigateurs n'activent un nœud que s'il mène à la sortie.
    mute.gain.value = 0;
    source.connect(node).connect(mute).connect(ac.destination);
  } catch { /* pas de correction en direct sur ce navigateur */ } finally { URL.revokeObjectURL(url); }
}
