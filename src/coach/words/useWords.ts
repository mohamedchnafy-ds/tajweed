import { useCallback, useEffect, useRef, useState } from 'react';
import type { Reading } from './align';
import type { Job, Reply } from './worker';

export type WordsState =
  | { step: 'idle' }
  | { step: 'load' | 'listen'; progress: number }
  | { step: 'done'; reading: Reading }
  | { step: 'error'; network: boolean };

/** Lance l'écoute mot à mot. Le modèle n'est téléchargé qu'à la première demande. */
export function useWords() {
  const [state, setState] = useState<WordsState>({ step: 'idle' });
  const worker = useRef<Worker | null>(null), job = useRef(0);

  useEffect(() => () => { worker.current?.terminate(); worker.current = null; }, []);

  const reset = useCallback(() => { job.current++; setState({ step: 'idle' }); }, []);
  const listen = useCallback((j: Omit<Job, 'id'>) => {
    const id = ++job.current;
    setState({ step: 'load', progress: 0 });
    if (!worker.current) {
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<Reply>) => { if (e.data.id === job.current) setState(e.data); };
      w.onerror = () => { w.terminate(); worker.current = null; setState({ step: 'error', network: true }); };
      worker.current = w;
    }
    worker.current.postMessage({ ...j, id } satisfies Job);
  }, []);
  return { state, listen, reset };
}
