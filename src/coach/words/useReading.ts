import { useEffect, useMemo, useRef } from 'react';
import type { TakeWords } from '../../types/tajweed';
import { takeWords } from '../history';
import { surah, Word } from '../text';
import type { Take } from '../useTake';
import type { Check, Said } from './align';
import { isDoubt, isFault, ruleFor } from './remarks';
import { useWords } from './useWords';

export interface PassageVerse { n: number; words: Word[] }
/** Un mot du passage : verset, rang dans le verset, et s'il termine le verset. */
export interface PassageWord { n: number; i: number; word: Word; end: boolean }

/** L'écoute mot à mot d'une prise, prête à afficher. */
export function useReading({ take, surahNumber, verses, auto, direct, onHeard }: {
  take: Take; surahNumber: number; verses: PassageVerse[]; auto: boolean; direct: boolean; onHeard: (w: TakeWords) => void;
}) {
  const { state, listen, reset, live, open, close } = useWords();
  const words = useMemo<PassageWord[]>(() => verses.flatMap(v => v.words.map((w, i) => ({ n: v.n, i, word: w, end: i === v.words.length - 1 }))), [verses]);
  const passage = () => ({
    surah: surahNumber, verseEnd: words.map(w => w.end),
    first: surah(surahNumber).v.filter(v => v[0] < verses[0].n).reduce((n, v) => n + v[1].split(' ').length, 0),
  });
  const start = () => {
    const samples = take.samples.current, result = take.result;
    if (samples && result) listen({ samples, phrases: result.phrases, ...passage() });
  };
  // En direct : le son part vers l'écoute dès le début de la prise, et s'arrête avec elle.
  take.listener.current = direct ? () => open(passage()) : null;
  const recording = take.state === 'recording';
  useEffect(() => { if (recording) return close; }, [recording, close]);
  const latest = useRef(start);
  latest.current = start;
  useEffect(() => { if (take.result && auto) latest.current(); else reset(); }, [take.result, auto, reset]);

  const reading = state.step === 'done' ? state.reading : null;
  const known = !!reading && reading.coverage >= 0.25;
  const heard = useRef(onHeard);
  heard.current = onHeard;
  useEffect(() => { if (reading && known) heard.current(takeWords(reading, words.map(w => `${w.n}.${w.i}`))); }, [reading]);

  const phrases = take.result?.phrases;
  return useMemo(() => {
    const checks: Check[] = known ? reading.checks : [];
    const inTime = (a: Check, b: Check) => a.t - b.t;
    // Le dernier mot avant un silence dure jusqu'à la fin du souffle.
    const said: Said[] = !known ? [] : reading.said.map(s => {
      const end = phrases?.find(p => s.b >= p.a - 0.1 && s.b <= p.b + 0.1)?.b, next = reading.said.find(x => x.a > s.a);
      return end !== undefined && (!next || next.a > end) ? { ...s, b: Math.max(s.b, end) } : s;
    });
    return {
      state, live, start: () => latest.current(), words, known, unrecognised: !!reading && !known, checks, said,
      faults: checks.filter(isFault).sort(inTime), doubts: checks.filter(isDoubt).sort(inTime),
      heardWords: new Set(known ? reading.heardWords : []),
      ruleOf: (c: Check) => ruleFor(c.kind, words[c.word]?.word, words[c.word + 1]?.word),
      /** Le moment où ce mot a été dit ; near départage un mot repris plusieurs fois. */
      spanOf: (word: number, near?: number): Said | undefined => {
        const all = said.filter(s => s.word === word);
        return near === undefined ? all[all.length - 1] : all.sort((x, y) => Math.abs((x.a + x.b) / 2 - near) - Math.abs((y.a + y.b) / 2 - near))[0];
      },
    };
  }, [state, live, words, known, reading, phrases]);
}
export type Ear = ReturnType<typeof useReading>;
