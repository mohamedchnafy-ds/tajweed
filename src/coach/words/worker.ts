/* Écoute mot à mot, hors du fil de l'interface. Le son ne quitte jamais l'appareil. */
import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import refs from './refs.json';
import { read, Reading, WordForms } from './align';
import { hear, Run } from './hear';

export interface Job { id: number; samples: Float32Array; phrases: { a: number; b: number }[]; surah: number; first: number; verseEnd: boolean[] }
export type Reply = { id: number } & (
  | { step: 'load' | 'listen'; progress: number }
  | { step: 'done'; reading: Reading }
  | { step: 'error'; network: boolean });

const MODEL = `${import.meta.env.BASE_URL}models/tajweed-v2-int8-tafkhim.onnx`, MODEL_BYTES = 23182361;
const send = (r: Reply) => postMessage(r);
ort.env.wasm.numThreads = 1; // plusieurs fils demandent des en-têtes que GitHub Pages n'envoie pas
ort.env.wasm.wasmPaths = { wasm: new URL(wasmUrl, self.location.href).href };

let ready: Promise<ort.InferenceSession> | null = null;

async function load(onProgress: (p: number) => void) {
  const res = await fetch(MODEL);
  if (!res.ok || !res.body) throw new Error('model');
  const bytes = new Uint8Array(MODEL_BYTES), reader = res.body.getReader();
  let at = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (at + value.length > MODEL_BYTES) throw new Error('model');
    bytes.set(value, at); at += value.length; onProgress(at / MODEL_BYTES);
  }
  if (at !== MODEL_BYTES) throw new Error('model');
  return ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] });
}

const run = (s: ort.InferenceSession): Run => async (mel, frames) => {
  const out = await s.run({ mel: new ort.Tensor('float32', mel, [1, 80, frames]), riwaya: new ort.Tensor('int64', BigInt64Array.from([0n]), [1]) });
  const l = out.logprobs, r = { data: Float32Array.from(l.data as Float32Array), steps: l.dims[1], size: l.dims[2], weight: Float32Array.from(out.tafkhim.data as Float32Array) };
  l.dispose(); out.tafkhim.dispose();
  return r;
};

async function handle({ id, samples, phrases, surah, first, verseEnd }: Job) {
  let loaded = false;
  try {
    ready ??= load(progress => send({ id, step: 'load', progress }));
    const session = await ready; loaded = true;
    send({ id, step: 'listen', progress: 0 });
    const heard = await hear(samples, phrases, run(session), progress => send({ id, step: 'listen', progress }));
    const words = (refs as unknown as Record<string, WordForms[]>)[surah].slice(first, first + verseEnd.length);
    send({ id, step: 'done', reading: read(words, verseEnd, heard) });
  } catch {
    if (!loaded) ready = null;
    send({ id, step: 'error', network: !loaded });
  }
}

// Une demande à la fois : le modèle ne traite qu'un son à la fois.
let queue = Promise.resolve();
self.onmessage = (e: MessageEvent<Job>) => { queue = queue.then(() => handle(e.data)); };
