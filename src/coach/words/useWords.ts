import { useCallback, useEffect, useRef, useState } from 'react';
import type { Reading } from './align';
import type { LiveReading } from './live';
import type { Job, LiveJob, Passage, Reply } from './worker';

export type WordsState =
  | { step: 'idle' }
  | { step: 'load' | 'listen'; progress: number }
  | { step: 'done'; reading: Reading }
  | { step: 'error'; network: boolean };

/** Ce que l'écoute en direct sait : le modèle se prépare, ou les mots déjà entendus. */
export type LiveState = { step: 'load' | 'listen'; progress: number } | { step: 'live'; reading: LiveReading } | null;

/** Lance l'écoute mot à mot. Le modèle n'est téléchargé qu'à la première demande. */
export function useWords() {
  const [state, setState] = useState<WordsState>({ step: 'idle' });
  const [live, setLive] = useState<LiveState>(null);
  const worker = useRef<Worker | null>(null), job = useRef(0), liveJob = useRef(0), ids = useRef(0);

  useEffect(() => () => { worker.current?.terminate(); worker.current = null; }, []);

  const reset = useCallback(() => { job.current = ++ids.current; setState({ step: 'idle' }); }, []);
  const ready = () => {
    if (!worker.current) {
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = ({ data }: MessageEvent<Reply>) => {
        if (data.id === liveJob.current) setLive(data.step === 'done' || data.step === 'error' ? null : data);
        else if (data.id === job.current && data.step !== 'live') setState(data);
      };
      w.onerror = () => { w.terminate(); worker.current = null; setLive(null); setState({ step: 'error', network: true }); };
      worker.current = w;
    }
    return worker.current;
  };
  const listen = useCallback((j: Omit<Job, 'id'>) => {
    const id = job.current = ++ids.current;
    setState({ step: 'load', progress: 0 });
    ready().postMessage({ ...j, id } satisfies Job);
  }, []);
  /** Ouvre l'écoute en direct ; rend la fonction à qui donner le son. */
  const open = useCallback((passage: Passage) => {
    const id = liveJob.current = ++ids.current, w = ready();
    setLive({ step: 'load', progress: 0 });
    w.postMessage({ live: id, open: passage } satisfies LiveJob);
    return (sound: Float32Array) => { if (liveJob.current === id) w.postMessage({ live: id, sound } satisfies LiveJob, [sound.buffer]); };
  }, []);
  const close = useCallback(() => {
    if (liveJob.current) worker.current?.postMessage({ live: liveJob.current, close: true } satisfies LiveJob);
    liveJob.current = 0; setLive(null);
  }, []);
  return { state, listen, reset, live, open, close };
}
