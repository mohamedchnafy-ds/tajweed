import { useCallback, useEffect, useRef, useState } from 'react';
import { analyse, pitch, Analysis, SR } from './dsp';
import { tapMic } from './tap';

export type TakeState = 'idle' | 'recording' | 'analysing' | 'done';
const MAX_RECORD_SEC = 180;
const MAX_IMPORT_SEC = 300;
export const LIVE_STEP = 0.05;

/** Une prise : micro ou fichier, analyse sur l'appareil, réécoute. Le son n'est jamais enregistré. */
export function useTake(onResult: (r: Analysis) => void) {
  const [state, setState] = useState<TakeState>('idle');
  const [result, setResult] = useState<Analysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const live = useRef<number[]>([]);
  const audio = useRef<HTMLAudioElement | null>(null);
  const samples = useRef<Float32Array | null>(null);
  const session = useRef<{ stop: (keep: boolean) => void } | null>(null);
  const job = useRef(0);
  /** Appelé au début d'une prise au micro ; rend la fonction qui recevra le son à 16 kHz au fil de la voix. */
  const listener = useRef<(() => (x: Float32Array) => void) | null>(null);
  const until = useRef(Infinity);
  const cb = useRef(onResult);
  cb.current = onResult;

  const clearAudio = () => {
    const a = audio.current;
    if (a) { a.pause(); URL.revokeObjectURL(a.src); }
    audio.current = null;
    setIsPlaying(false);
  };

  const reset = useCallback(() => {
    job.current++;
    session.current?.stop(false);
    clearAudio();
    live.current = [];
    samples.current = null;
    setResult(null); setError(null); setSeconds(0); setState('idle');
  }, []);

  useEffect(() => () => { job.current++; session.current?.stop(false); clearAudio(); }, []);

  const load = async (blob: Blob) => {
    const id = ++job.current;
    setState('analysing'); setError(null);
    try {
      const ac = new AudioContext();
      const decoded = await ac.decodeAudioData(await blob.arrayBuffer()).finally(() => ac.close());
      if (decoded.duration > MAX_IMPORT_SEC) throw new Error('long');
      const off = new OfflineAudioContext(1, Math.ceil(decoded.duration * SR), SR);
      const src = off.createBufferSource();
      src.buffer = decoded; src.connect(off.destination); src.start();
      const sound = (await off.startRendering()).getChannelData(0);
      const r = analyse(sound);
      if (id !== job.current) return;
      clearAudio();
      const a = new Audio(URL.createObjectURL(blob));
      a.onplay = () => setIsPlaying(true);
      a.onpause = a.onended = () => setIsPlaying(false);
      a.ontimeupdate = () => { if (a.currentTime >= until.current) { until.current = Infinity; a.pause(); } };
      audio.current = a;
      if (r.voicedSec < 0.4 || !r.phrases.length) {
        setError("Je n'entends pas assez de voix. Rapprochez le téléphone et recommencez."); setState('idle'); return;
      }
      samples.current = sound;
      setResult(r); setState('done'); cb.current(r);
    } catch (e) {
      if (id !== job.current) return;
      setState('idle');
      setError(e instanceof Error && e.message === 'long'
        ? 'Choisissez un enregistrement de moins de 5 minutes.'
        : 'Ce son ne peut pas être lu ici. Essayez un fichier m4a, mp3 ou wav.');
    }
  };

  const start = async () => {
    reset();
    const id = job.current;
    // Créé dans le geste de l'utilisateur, sinon Safari le laisse en pause.
    const ac = new AudioContext();
    void ac.resume();
    let stream: MediaStream;
    try {
      // Les traitements « appel téléphonique » écrasent les nuances que l'on mesure.
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
    } catch (e) {
      void ac.close();
      setError(e instanceof DOMException && e.name === 'NotFoundError'
        ? 'Aucun micro trouvé sur cet appareil.'
        : "Le micro n'est pas autorisé. Autorisez-le dans les réglages du navigateur, ou importez un enregistrement.");
      return;
    }
    if (id !== job.current) { stream.getTracks().forEach(t => t.stop()); void ac.close(); return; }

    const an = ac.createAnalyser();
    an.fftSize = 4096;
    const mic = ac.createMediaStreamSource(stream);
    mic.connect(an);
    if (listener.current) void tapMic(ac, mic, listener.current());
    const rec = new MediaRecorder(stream), chunks: Blob[] = [];
    let keep = true, raf = 0, next = 0;
    const t0 = performance.now(), raw = new Float32Array(4096), y = new Float32Array(700), q = ac.sampleRate / 8000;

    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      void ac.close();
      if (keep) void load(new Blob(chunks, { type: rec.mimeType || 'audio/mp4' }));
    };
    session.current = {
      stop: k => {
        keep = k; session.current = null; cancelAnimationFrame(raf);
        if (rec.state !== 'inactive') rec.stop();
      },
    };
    rec.start();
    setState('recording');

    const loop = () => {
      const t = (performance.now() - t0) / 1000;
      if (t > MAX_RECORD_SEC) { session.current?.stop(true); return; }
      if (t >= next) {
        next = t - next > 0.5 ? t : next + LIVE_STEP;
        an.getFloatTimeDomainData(raw);
        let e = 0;
        for (let i = 0; i < y.length; i++) {
          const j = Math.floor(i * q); let z = 0, c = 0;
          for (let k = j; k < j + q && k < raw.length; k++) { z += raw[k]; c++; }
          y[i] = c ? z / c : 0; e += y[i] * y[i];
        }
        const [f, clear] = pitch(y, 0);
        live.current.push(e / y.length > 1e-5 && clear > 0.75 ? 12 * Math.log2(f / 110) : NaN);
        setSeconds(t);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  };

  /** to : s'arrête là, pour réécouter un seul mot. */
  const play = (from?: number, rate = 1, to = Infinity) => {
    const a = audio.current;
    if (!a) return;
    if (from === undefined && !a.paused) { a.pause(); return; }
    if (from !== undefined) a.currentTime = from; else if (a.ended) a.currentTime = 0;
    a.playbackRate = rate; until.current = to;
    a.play().catch(() => setError('La lecture a été refusée. Touchez encore Écouter.'));
  };

  return {
    state, result, error, seconds, isPlaying, live, audio, samples, listener, start, reset, play,
    stop: () => session.current?.stop(true),
    importFile: (f: File) => { reset(); void load(f); },
  };
}
export type Take = ReturnType<typeof useTake>;
