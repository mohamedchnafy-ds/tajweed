/* Écoute pendant la récitation : on réécoute sans cesse les dernières secondes, et on ne juge que les mots déjà dépassés.
   Le résultat complet, après « Terminer », reste la référence. */
import { Check, Heard, read, WordForms } from './align';
import { decode, join, LEAD, part, RATE, Run, SILENCE } from './hear';
import { MelStream } from './mel';
import { isFault } from './remarks';

/** at : le mot en cours, ou -1 ; faults : les erreurs affirmées jusqu'ici. */
export interface LiveReading { at: number; heardWords: number[]; faults: Check[] }

const WINDOW = 6, KEEP = 3, CONTEXT = 2; // secondes : au-delà de WINDOW, on fige ce qui a plus de KEEP et on garde CONTEXT avant la coupe
const EDGE = 0.25;    // au bord du son, le dernier signe est souvent faux
const PAUSE = 0.9;    // après ce silence, le dernier mot est fini
const MIN_NEW = 0.45, MIN_COVER = 4; // il faut quelques sons reconnus avant de se prononcer

export class LiveEar {
  private mel = new MelStream();
  private buf = new Float32Array(RATE * 30);
  private size = 0;
  private heardTo = 0;
  private from = 0;           // début de la fenêtre écoutée
  private cut = 0;            // tout ce qui précède est figé dans past
  private past: Heard = SILENCE;
  private before = new Set<string>();

  constructor(private words: WordForms[], private verseEnd: boolean[], private run: Run) {}

  push(x: Float32Array) {
    if (this.size + x.length > this.buf.length) {
      const next = new Float32Array(Math.max(this.buf.length * 2, this.size + x.length)); next.set(this.buf.subarray(0, this.size)); this.buf = next;
    }
    this.buf.set(x, this.size); this.size += x.length;
  }

  get waiting() { return this.size / RATE - this.heardTo >= MIN_NEW; }

  async step(): Promise<LiveReading> {
    // En retard (modèle encore en chargement), on rattrape fenêtre par fenêtre.
    const end = Math.min(this.size / RATE, this.from + WINDOW + CONTEXT);
    this.heardTo = end;
    const a = Math.round(this.from * 100), ready = this.mel.grow(this.buf.subarray(0, this.size));
    const n = Math.floor((Math.min(ready, Math.round(end * 100)) - a) / 2) * 2;
    const all = await decode(this.mel.window(a, a + n, LEAD * 100), a / 100, n / 100 + 2 * LEAD, this.run);
    let first = all.times.findIndex(t => t > this.cut), last = all.times.length;
    if (first < 0) first = last;
    while (last > first && all.times[last - 1] > end - EDGE) last--;
    const fresh = part(all, first, last);
    const heard = join(this.past, fresh);
    if (end - this.from > WINDOW) this.freeze(fresh, end);
    return this.judge(heard, end);
  }

  /** Coupe dans le plus grand creux entre deux sons différents, jamais au milieu d'un madd. */
  private freeze(h: Heard, end: number) {
    let at = -1, gap = 0;
    for (let i = 1; i < h.times.length && h.times[i] < end - KEEP / 2; i++) {
      if (h.times[i] < end - KEEP - 2 || h.text[i] === h.text[i - 1]) continue;
      const g = h.times[i] - h.times[i - 1]; if (g > gap) { gap = g; at = i; }
    }
    if (at > 0) { this.cut = (h.times[at - 1] + h.times[at]) / 2; this.past = join(this.past, part(h, 0, at)); }
    else if (!h.times.some(t => t < end - KEEP)) this.cut = Math.max(this.cut, end - KEEP); // long silence
    else { const n = h.times.filter(t => t < end - KEEP).length; this.past = join(this.past, part(h, 0, n)); this.cut = end - KEEP; }
    this.from = Math.max(this.from, this.cut - CONTEXT);
  }

  private judge(heard: Heard, end: number): LiveReading {
    const none: LiveReading = { at: -1, heardWords: [], faults: [] };
    if (heard.text.length < MIN_COVER) return none;
    const r = read(this.words, this.verseEnd, heard), now = r.said[r.said.length - 1];
    if (!now) return none;
    const paused = end - heard.times[heard.times.length - 1] > PAUSE;
    // Un madd naturel se compare à tous les autres : il attend le résultat complet.
    const wrong = r.checks.filter(c => isFault(c) && c.kind !== 'n' && (paused || (c.word !== now.word && c.t < now.a)));
    // Les règles qui se jouent avec le mot suivant ne sont montrées que si deux écoutes de suite les trouvent manquées.
    const key = (c: Check) => `${c.kind}${c.word}`, faults = wrong.filter(c => 'stzq'.includes(c.kind) || this.before.has(key(c)));
    this.before = new Set(wrong.map(key));
    return { at: now.word, heardWords: r.heardWords, faults };
  }
}
