import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, Check, Headphones, Mic, Minus, Pause, Play, Plus, RotateCcw, Snail, Square, Upload, Ear } from 'lucide-react';
import { StepHeader } from './ui';
import { DRILLS, Drill, FAMILY_COLOR, PRIORITY, RULES } from '../coach/rules';
import { arabicNumber, BASMALA, fragment, husaryUrl, surah, SURAHS, toWords, Word } from '../coach/text';
import { drillFeedback, Feedback, fr, passageFeedback, soundWarning, Stat } from '../coach/feedback';
import { Take, useTake } from '../coach/useTake';
import { useWords } from '../coach/words/useWords';
import { KIND_ORDER, KIND_RULES, remark } from '../coach/words/remarks';
import type { Check as WordResult } from '../coach/words/align';
import { VoiceLine } from '../coach/VoiceLine';
import { loadUserStats, saveCoachTake } from '../services/storageService';
import { CoachTake } from '../types/tajweed';

const PREFS_KEY = 'tajweed_coach_prefs_v1';
interface Prefs { surah: number; from: number; to: number; beginner: boolean; beat: number; words: boolean }
const DEFAULT_PREFS: Prefs = { surah: 1, from: 1, to: 7, beginner: true, beat: 0.45, words: false };
const loadPrefs = (): Prefs => {
  try { return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') }; } catch { return DEFAULT_PREFS; }
};

type View = 'recite' | 'drills' | 'progress';
interface Props { onOpenChapter: (n: number) => void }

export const VocalCoach: React.FC<Props> = ({ onOpenChapter }) => {
  const [view, setView] = useState<View>('recite');
  const [drill, setDrill] = useState<Drill | null>(null);
  const [prefs, setPrefsState] = useState<Prefs>(loadPrefs);
  const [takes, setTakes] = useState<CoachTake[]>(() => loadUserStats().coachTakes ?? []);

  const setPrefs = (p: Partial<Prefs>) => setPrefsState(old => {
    const next = { ...old, ...p };
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* stockage indisponible */ }
    return next;
  });
  const save = (t: CoachTake) => setTakes(saveCoachTake(t));
  const openDrill = (id: string) => {
    setDrill(DRILLS.find(d => d.id === id) ?? null);
    setView('drills');
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="pt-8 sm:pt-10 pb-16 space-y-7 animate-enter">
      <StepHeader
        title="Coach vocal"
        description="Récitez, voyez la ligne de votre voix, et repartez avec une seule priorité à travailler."
        aside={
          <div className="segmented">
            {([['recite', 'Réciter'], ['drills', 'Exercices'], ['progress', 'Progrès']] as const).map(([id, label]) => (
              <button key={id} aria-pressed={view === id} onClick={() => { setView(id); setDrill(null); }}>{label}</button>
            ))}
          </div>
        }
      />
      {view === 'recite' && <Recite prefs={prefs} setPrefs={setPrefs} takes={takes} save={save} openDrill={openDrill} onOpenChapter={onOpenChapter} />}
      {view === 'drills' && (drill
        ? <DrillView key={drill.id} drill={drill} prefs={prefs} setPrefs={setPrefs} save={save} onBack={() => setDrill(null)} onOpenChapter={onOpenChapter} />
        : <DrillList openDrill={openDrill} />)}
      {view === 'progress' && <Progress takes={takes} openDrill={openDrill} />}
      <footer className="pt-5 border-t border-line text-xs text-muted leading-relaxed">
        Texte coranique : <a className="underline" href="https://tanzil.net">Tanzil Project</a>, édition uthmani. Repérage des règles :{' '}
        <a className="underline" href="https://github.com/cpfair/quran-tajweed">quran-tajweed</a> (CC BY 4.0). Écoute mot à mot :{' '}
        <a className="underline" href="https://huggingface.co/Hisnlabs/tajweed-v2">HisnLabs Tajweed v2</a> (Apache-2.0). Le son est analysé sur votre appareil, il n'est ni envoyé ni gardé.
        Le coach aide à s'entraîner ; il ne remplace pas l'oreille d'un professeur.
      </footer>
    </div>
  );
};

/* ---------- Morceaux communs ---------- */

const Arabic: React.FC<{ word: Word }> = ({ word }) => (
  <>{word.parts.map((p, i) => (p.fam ? <span key={i} style={{ color: FAMILY_COLOR[p.fam] }}>{p.t}</span> : <React.Fragment key={i}>{p.t}</React.Fragment>))}</>
);

const Fragment: React.FC<{ drill: Drill; className?: string }> = ({ drill, className = '' }) => (
  <p className={`ar ${className}`} dir="rtl" lang="ar">
    {fragment(drill.w!).map((w, i) => <React.Fragment key={i}>{i > 0 && ' '}<Arabic word={w} /></React.Fragment>)}
  </p>
);

const RuleCard: React.FC<{ id: string; beginner: boolean; openDrill?: (id: string) => void; onOpenChapter: (n: number) => void }> = ({ id, beginner, openDrill, onOpenChapter }) => {
  const r = RULES[id];
  return (
    <div className="space-y-2 text-[15px] leading-relaxed">
      <h3 className="font-display text-xl" style={{ color: FAMILY_COLOR[r.fam] }}>
        {r.n} <span className="font-ui-ar" lang="ar" dir="rtl">{r.ar}</span>
        <span className="font-sans text-sm text-muted ml-2">{r.t}</span>
      </h3>
      {beginner && <p>{r.simple}</p>}
      <p>{r.how}</p>
      <p className="text-muted">À éviter : {r.err[0].toLowerCase() + r.err.slice(1)}</p>
      <div className="flex flex-wrap gap-2 pt-1">
        {r.d && openDrill && <button className="btn btn-primary" onClick={() => openDrill(r.d!)}>S'exercer</button>}
        <button className="btn btn-secondary" onClick={() => onOpenChapter(r.ch)}><BookOpen className="w-4 h-4" />Chapitre {r.ch}</button>
      </div>
    </div>
  );
};

const Stats: React.FC<{ stats: Stat[] }> = ({ stats }) => (
  <dl className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-8">
    {stats.map(s => (
      <div key={s.label} className="border-t border-line py-3.5">
        <dt className="text-sm text-muted">{s.label}</dt>
        <dd><span className="block font-display text-2xl tabular-nums">{s.value}</span><span className="text-sm text-muted">{s.note}</span></dd>
      </div>
    ))}
  </dl>
);

const SelfCheck: React.FC<{ value?: boolean; onChange: (v: boolean) => void; label: string }> = ({ value, onChange, label }) => (
  <div className="segmented" role="group" aria-label={label}>
    <button aria-pressed={value === true} onClick={() => onChange(true)}>Réussi</button>
    <button aria-pressed={value === false} onClick={() => onChange(false)}>À revoir</button>
  </div>
);

/** Panneau d'enregistrement. Avant la prise de récitation, il reste collé en bas pour laisser le texte visible. */
const Recorder: React.FC<{ take: Take; dock?: boolean; beat?: number; slowTail?: boolean; startLabel: string }> = ({ take, dock, beat, slowTail, startLabel }) => {
  const file = useRef<HTMLInputElement>(null);
  const { state, result, seconds } = take, recording = state === 'recording';
  const stuck = dock && !result;
  const light = 'btn border border-lapis-ink opacity-90 text-lapis-ink';
  const clock = `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
  const tail = () => (result!.phrases[result!.phrases.length - 1]?.b ?? result!.dur) - 1.3;
  return (
    <section
      aria-label="Enregistrement"
      className={`bg-lapis text-lapis-ink rounded-card p-4 space-y-3 scroll-mt-20 ${stuck ? 'sticky bottom-[calc(8px+env(safe-area-inset-bottom))] z-20 shadow-2xl' : ''}`}
    >
      {(recording || result || !stuck) && <VoiceLine take={take} height={stuck ? 80 : 200} />}
      <p className="text-center text-sm empty:hidden" aria-live="polite">
        {recording ? clock
          : state === 'analysing' ? 'Analyse en cours…'
          : result ? 'Touchez la ligne pour réécouter un endroit précis. Les zones claires sont les sons tenus.'
          : !stuck ? "La ligne de votre voix se dessinera ici, du grave en bas à l'aigu en haut." : ''}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {recording && beat && <span aria-hidden="true" className="w-3.5 h-3.5 rounded-full bg-current" style={{ opacity: seconds % beat < 0.14 ? 1 : 0.25 }} />}
        <button className="btn h-12 px-6 bg-gilt text-white dark:text-paper" disabled={state === 'analysing'} onClick={recording ? take.stop : take.start}>
          {recording ? <Square className="w-4 h-4 fill-current" /> : result ? <RotateCcw className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          {recording ? 'Terminer' : result ? 'Recommencer' : startLabel}
        </button>
        {result && <button className={light} onClick={() => take.play()}>{take.isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}{take.isPlaying ? 'Pause' : 'Écouter'}</button>}
        {result && <button className={light} onClick={() => take.play(slowTail ? Math.max(0, tail()) : 0, 0.5)}><Snail className="w-4 h-4" />Au ralenti</button>}
        {!recording && <button className={light} onClick={() => file.current?.click()}><Upload className="w-4 h-4" />Importer</button>}
        <input ref={file} type="file" accept="audio/*,video/mp4,video/quicktime" className="hidden" aria-label="Importer un enregistrement"
          onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) take.importFile(f); }} />
      </div>
      {take.error && <p role="alert" className="rounded-xl bg-card text-ink text-sm p-3">{take.error}</p>}
    </section>
  );
};

/** Écoute du Cheikh Al-Husary, verset après verset. */
const Sheikh: React.FC<{ s: number; from: number; to: number; stopWhen: boolean }> = ({ s, from, to, stopWhen }) => {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [now, setNow] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const stop = () => { audio.current?.pause(); audio.current = null; setNow(null); };
  useEffect(() => stop, [s, from, to]);
  useEffect(() => { if (stopWhen) stop(); }, [stopWhen]);
  const start = () => {
    const a = new Audio(); audio.current = a; setFailed(false);
    const go = (v: number) => { setNow(v); a.src = husaryUrl(s, v); a.play().catch(() => { if (audio.current === a) { stop(); setFailed(true); } }); };
    a.onended = () => { const v = Number(a.src.slice(-7, -4)); if (v < to) go(v + 1); else stop(); };
    go(from);
  };
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button className="btn btn-secondary" disabled={stopWhen} onClick={now ? stop : start}>
        {now ? <Pause className="w-4 h-4" /> : <Headphones className="w-4 h-4" />}{now ? `Verset ${now}` : 'Écouter Al-Husary'}
      </button>
      {failed && <span className="text-sm text-muted">Écoute indisponible sans connexion.</span>}
    </div>
  );
};

/* ---------- Mot à mot ---------- */

type PassageVerse = { n: number; words: Word[] };

/** Écoute mot à mot, limitée aux règles que le modèle entend de façon fiable. */
const WordCheck: React.FC<{
  take: Take; surahNumber: number; verses: PassageVerse[]; auto: boolean; onEnable: () => void;
  onWord: (id: string) => void;
}> = ({ take, surahNumber, verses, auto, onEnable, onWord }) => {
  const { state, listen, reset } = useWords();
  const words = useMemo(() => verses.flatMap(v => v.words.map((w, i) => ({ n: v.n, i, word: w, end: i === v.words.length - 1 }))), [verses]);
  const start = () => {
    const samples = take.samples.current, result = take.result;
    if (!samples || !result) return;
    const first = surah(surahNumber).v.filter(v => v[0] < verses[0].n).reduce((n, v) => n + v[1].split(' ').length, 0);
    listen({ samples, phrases: result.phrases, surah: surahNumber, first, verseEnd: words.map(w => w.end) });
  };
  const latest = useRef(start);
  latest.current = start;
  useEffect(() => { if (take.result && auto) latest.current(); else reset(); }, [take.result, auto, reset]);

  const ruleOf = (c: WordResult) => {
    const near = [words[c.word], words[c.word + 1]].flatMap(w => w?.word.rules ?? []);
    return KIND_RULES[c.kind].find(r => words[c.word]?.word.rules.includes(r)) ?? KIND_RULES[c.kind].find(r => near.includes(r)) ?? KIND_RULES[c.kind][0];
  };

  const reading = state.step === 'done' ? state.reading : null;
  const known = reading && reading.coverage >= 0.25;
  const faults = reading?.checks.filter(c => c.ok === false) ?? [];
  const judged = reading?.checks.filter(c => c.ok !== null) ?? [];
  const kinds = KIND_ORDER.map(k => ({ k, all: judged.filter(c => c.kind === k) })).filter(x => x.all.length);
  const missed = reading ? words.length - reading.heardWords.length : 0;

  return (
    <section className="space-y-4">
      <div>
        <h3 className="font-display text-xl">Votre tajwīd, mot à mot</h3>
        <p className="text-sm text-muted mt-1">Le coach écoute la qalqala, la ghunna, l'idghâm, l'iqlâb et l'ikhfâ'. Il ne juge ni les lettres, ni les voyelles, ni les madds.</p>
      </div>
      <div aria-live="polite" className="empty:hidden">
        {state.step === 'load' && <p className="well p-4 text-sm tabular-nums">Préparation de l'écoute… {Math.round(state.progress * 100)} %</p>}
        {state.step === 'listen' && <p className="well p-4 text-sm tabular-nums">J'écoute votre récitation… {Math.round(state.progress * 100)} %</p>}
        {state.step === 'error' && (
          <div className="well p-4 text-sm space-y-3">
            <p>{state.network ? "L'écoute mot à mot n'a pas pu se charger. Vérifiez votre connexion." : "L'écoute de cette prise a échoué."}</p>
            <button className="btn btn-secondary" onClick={start}><RotateCcw className="w-4 h-4" />Réessayer</button>
          </div>
        )}
        {reading && !known && <p className="well p-4 text-sm">Je n'ai pas reconnu ce passage. Vérifiez la sourate et les versets choisis, puis récitez plus près du téléphone.</p>}
      </div>
      {state.step === 'idle' && (
        <div className="surface p-5 space-y-3">
          <p>Au premier usage, votre téléphone télécharge environ 40 Mo ; mieux vaut être en Wi-Fi. Votre voix, elle, reste sur l'appareil.</p>
          <button className="btn btn-primary" onClick={() => { if (auto) start(); else onEnable(); }}><Ear className="w-4 h-4" />Vérifier mot à mot</button>
        </div>
      )}
      {known && (
        <>
          <p className="font-semibold">
            {!reading?.checks.length ? 'Ce passage ne contient aucune de ces règles.'
              : !judged.length ? "Aucune de ces règles n'a pu être vérifiée dans cette prise."
              : faults.length ? `${faults.length} endroit${faults.length > 1 ? 's' : ''} à réécouter` : 'Rien à reprendre sur ces règles.'}
          </p>
          {faults.length > 0 && (
            <ul className="surface divide-y divide-line">
              {faults.map((c, i) => {
                const w = words[c.word], id = ruleOf(c);
                return (
                  <li key={i} className="p-4 space-y-2">
                    <div className="flex items-baseline justify-between gap-4">
                      <span className="text-sm"><b style={{ color: FAMILY_COLOR[RULES[id].fam] }}>{RULES[id].n}</b><span className="block text-muted">Verset {w.n}</span></span>
                      <span className="ar text-3xl" dir="rtl" lang="ar"><Arabic word={w.word} /></span>
                    </div>
                    <p className="leading-relaxed">{remark(c)}</p>
                    <div className="flex flex-wrap gap-2">
                      <button className="btn btn-secondary" onClick={() => take.play(Math.max(0, c.t - 0.8))}><Play className="w-4 h-4" />Réécouter</button>
                      <button className="btn btn-ghost" onClick={() => onWord(`${w.n}.${w.i}`)}><BookOpen className="w-4 h-4" />Voir la règle</button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {kinds.length > 0 && (
            <ul className="text-sm text-muted space-y-1">
              {kinds.map(({ k, all }) => {
                const bad = all.filter(c => !c.ok).length;
                return <li key={k}>{RULES[KIND_RULES[k][0]].n} : {all.length} endroit{all.length > 1 ? 's' : ''} écouté{all.length > 1 ? 's' : ''}, {bad ? `${bad} à revoir` : 'rien à signaler'}</li>;
              })}
            </ul>
          )}
          <p className="text-sm text-muted">
            {missed > 0 && `${missed} mot${missed > 1 ? 's' : ''} du passage ${missed > 1 ? "n'ont" : "n'a"} pas été reconnu${missed > 1 ? 's' : ''}. `}
            {judged.length > 0 && 'Le coach peut se tromper : réécoutez avant de corriger. '}
            {judged.some(c => c.kind === 'k') && "Il laisse passer beaucoup d'ikhfâ' mal faits, même quand il ne signale rien."}
          </p>
        </>
      )}
    </section>
  );
};

/* ---------- Réciter ---------- */

const Recite: React.FC<{
  prefs: Prefs; setPrefs: (p: Partial<Prefs>) => void; takes: CoachTake[]; save: (t: CoachTake) => void;
  openDrill: (id: string) => void; onOpenChapter: (n: number) => void;
}> = ({ prefs, setPrefs, takes, save, openDrill, onOpenChapter }) => {
  const s = surah(prefs.surah), key = `${prefs.surah}:${prefs.from}-${prefs.to}`;
  const [focus, setFocus] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [current, setCurrent] = useState<CoachTake | null>(null);
  const [previous, setPrevious] = useState<CoachTake | null>(null);
  const report = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);

  const take = useTake(r => {
    const f = passageFeedback(r), t: CoachTake = { t: Date.now(), kind: 'passage', passage: key, breath: f.breath, range: r.range };
    setPrevious([...takes].reverse().find(x => x.passage === key) ?? null);
    setCurrent(t); save(t);
    setTimeout(() => report.current?.scrollIntoView({ block: 'start' }), 50);
  });
  const { reset } = take;
  useEffect(() => { setFocus(null); setPicked(null); reset(); }, [key, reset]);

  const verses = useMemo(() => s.v.filter(v => v[0] >= prefs.from && v[0] <= prefs.to).map(v => ({ n: v[0], words: toWords(v) })), [s, prefs.from, prefs.to]);
  const rules = useMemo(() => {
    const m = new Map<string, Set<number>>();
    verses.forEach(v => v.words.forEach(w => w.rules.forEach(r => m.set(r, (m.get(r) ?? new Set()).add(v.n)))));
    return PRIORITY.filter(r => m.has(r) && RULES[r].fam !== 'mut').map(r => ({ id: r, verses: [...m.get(r)!] }));
  }, [verses]);
  const pickedWord = picked ? verses.find(v => v.n === +picked.split('.')[0])?.words[+picked.split('.')[1]] : null;
  const feedback = take.result ? passageFeedback(take.result) : null, warning = take.result && soundWarning(take.result);
  const pick = (id: string) => { setFocus(null); setPicked(picked === id ? null : id); };
  const select = 'h-11 rounded-xl border border-line bg-card px-3 text-base text-ink';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <label className="label grid gap-1">Sourate
          <select className={select} value={prefs.surah} onChange={e => { const n = +e.target.value; setPrefs({ surah: n, from: 1, to: Math.min(7, surah(n).v.length) }); }}>
            {SURAHS.map(x => <option key={x.n} value={x.n}>{x.n}. {x.tr}</option>)}
          </select>
        </label>
        <label className="label grid gap-1">Du verset
          <select className={select} value={prefs.from} onChange={e => setPrefs({ from: +e.target.value, to: Math.max(prefs.to, +e.target.value) })}>
            {s.v.map(v => <option key={v[0]}>{v[0]}</option>)}
          </select>
        </label>
        <label className="label grid gap-1">au verset
          <select className={select} value={prefs.to} onChange={e => setPrefs({ to: +e.target.value })}>
            {s.v.filter(v => v[0] >= prefs.from).map(v => <option key={v[0]}>{v[0]}</option>)}
          </select>
        </label>
        <Sheikh s={prefs.surah} from={prefs.from} to={prefs.to} stopWhen={take.state === 'recording'} />
      </div>

      <div className="flex gap-2 overflow-x-auto no-scrollbar py-0.5" role="group" aria-label="Suivre une règle dans le passage">
        {rules.map(r => (
          <button key={r.id} className="btn btn-secondary shrink-0" aria-pressed={focus === r.id}
            style={{ color: FAMILY_COLOR[RULES[r.id].fam], borderColor: focus === r.id ? 'currentColor' : undefined }}
            onClick={() => { setPicked(null); setFocus(focus === r.id ? null : r.id); }}>
            {focus === r.id && <Check className="w-4 h-4" />}{RULES[r.id].n}
          </button>
        ))}
      </div>

      <div className="text-center">
        {prefs.surah !== 1 && prefs.from === 1 && <p className="ar text-2xl text-muted" dir="rtl" lang="ar">{BASMALA}</p>}
        <div className="ar text-[30px] sm:text-[40px] !leading-[2.2]" dir="rtl" lang="ar">
          {verses.map(v => (
            <React.Fragment key={v.n}>
              {v.words.map((w, i) => {
                const id = `${v.n}.${i}`;
                return (
                  <React.Fragment key={id}>
                    <span role="button" tabIndex={0} aria-pressed={picked === id}
                      className={`cursor-pointer rounded-lg px-0.5 transition-opacity ${picked === id ? 'bg-lapis-bg' : ''} ${focus && !w.rules.includes(focus) ? 'opacity-30' : ''}`}
                      onClick={() => pick(id)}
                      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(id); } }}>
                      <Arabic word={w} />
                    </span>{' '}
                  </React.Fragment>
                );
              })}
              <span className="text-[0.62em] text-gilt">﴿{arabicNumber(v.n)}﴾</span>{' '}
            </React.Fragment>
          ))}
        </div>
      </div>

      {(pickedWord || focus) && (
        <section ref={card} className="surface p-5 space-y-5">
          {pickedWord && <p className="ar text-4xl text-center" dir="rtl" lang="ar"><Arabic word={pickedWord} /></p>}
          {pickedWord
            ? pickedWord.rules.length
              ? pickedWord.rules.map(r => <RuleCard key={r} id={r} beginner={prefs.beginner} openDrill={openDrill} onOpenChapter={onOpenChapter} />)
              : <p>Aucune règle particulière repérée sur ce mot. Soignez la sortie de chaque lettre.</p>
            : <RuleCard id={focus!} beginner={prefs.beginner} openDrill={openDrill} onOpenChapter={onOpenChapter} />}
          <label className="flex items-center gap-2 text-sm text-muted">
            <input type="checkbox" className="w-5 h-5" checked={prefs.beginner} onChange={e => setPrefs({ beginner: e.target.checked })} />
            Expliquer les règles depuis le début
          </label>
        </section>
      )}
      {!pickedWord && !focus && <p className="text-sm text-muted text-center">Touchez un mot pour voir ses règles.</p>}

      <div ref={report} className="scroll-mt-20" />
      <Recorder take={take} dock startLabel="Réciter" />

      {feedback && current && (
        <div className="space-y-6">
          {warning && <p className="well p-4 text-sm">{warning}</p>}
          <h2 className="font-display text-[28px] leading-tight">{feedback.title}</h2>
          <section className="rounded-card border-2 border-gilt p-5 space-y-3">
            <h3 className="font-semibold">Votre priorité pour la prochaine prise</h3>
            <p className="leading-relaxed">{feedback.advice}</p>
            <button className="btn btn-primary" onClick={() => openDrill(feedback.drill)}>{DRILLS.find(d => d.id === feedback.drill)!.n}</button>
          </section>
          <section>
            <h3 className="font-display text-xl mb-3">Votre voix, mesurée</h3>
            <Stats stats={feedback.stats} />
            {previous?.breath !== undefined && previous.range !== undefined && (
              <p className="text-sm text-muted mt-2">Dernière fois sur ce passage : souffle {fr(previous.breath)} s, étendue {fr(previous.range)} demi-tons.</p>
            )}
          </section>
          <WordCheck take={take} surahNumber={prefs.surah} verses={verses} auto={prefs.words} onEnable={() => setPrefs({ words: true })}
            onWord={id => { setFocus(null); setPicked(id); setTimeout(() => card.current?.scrollIntoView({ block: 'center' }), 50); }} />
          <section>
            <h3 className="font-display text-xl">Votre tajwīd, à l'oreille</h3>
            <p className="text-sm text-muted mt-1 mb-3">Pour toutes les règles du passage, votre oreille reste le meilleur juge. Réécoutez-vous et notez chaque règle du passage.</p>
            <ul className="surface divide-y divide-line">
              {rules.filter(r => r.id !== 'madd_2').map(r => (
                <li key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <span><b style={{ color: FAMILY_COLOR[RULES[r.id].fam] }}>{RULES[r.id].n}</b>, {RULES[r.id].t}
                    <span className="block text-sm text-muted">Verset{r.verses.length > 1 ? 's' : ''} {r.verses.join(', ')}</span></span>
                  <SelfCheck label={RULES[r.id].n} value={current.self?.[r.id]}
                    onChange={ok => { const t = { ...current, self: { ...current.self, [r.id]: ok } }; setCurrent(t); save(t); }} />
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
};

/* ---------- Exercices ---------- */

const DrillList: React.FC<{ openDrill: (id: string) => void }> = ({ openDrill }) => (
  <div className="space-y-9">
    {([['voix', 'Embellir la voix', 'Quelques minutes par jour, sans jamais forcer.'], ['tajwid', 'Régler les durées', 'Un mot, une règle, un chronomètre à votre tempo.']] as const).map(([g, title, sub]) => (
      <section key={g}>
        <h2 className="font-display text-2xl">{title}</h2>
        <p className="text-sm text-muted mb-4">{sub}</p>
        <ul className="surface divide-y divide-line">
          {DRILLS.filter(d => d.g === g).map(d => (
            <li key={d.id} className="p-4 sm:p-5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="font-display text-[17px]">{d.n}</h3>
                <p className="text-sm text-muted">{d.goal ?? RULES[d.r!].t}</p>
                {d.w && <Fragment drill={d} className="text-2xl text-left" />}
              </div>
              <button className="btn btn-secondary shrink-0" aria-label={`Commencer : ${d.n}`} onClick={() => openDrill(d.id)}>Commencer</button>
            </li>
          ))}
        </ul>
      </section>
    ))}
  </div>
);

const DrillView: React.FC<{
  drill: Drill; prefs: Prefs; setPrefs: (p: Partial<Prefs>) => void; save: (t: CoachTake) => void;
  onBack: () => void; onOpenChapter: (n: number) => void;
}> = ({ drill: d, prefs, setPrefs, save, onBack, onOpenChapter }) => {
  const [current, setCurrent] = useState<CoachTake | null>(null);
  const taps = useRef<number[]>([]);
  const take = useTake(r => {
    const f = drillFeedback(r, d, prefs.beat);
    if (f.value === undefined && !d.ear) { setCurrent(null); return; }
    const t: CoachTake = { t: Date.now(), kind: d.id, value: f.value };
    setCurrent(t); save(t);
  });
  const feedback: Feedback | null = take.result ? drillFeedback(take.result, d, prefs.beat) : null;
  const warning = take.result && soundWarning(take.result);
  const setBeat = (v: number) => setPrefs({ beat: Math.min(0.9, Math.max(0.25, Math.round(v * 100) / 100)) });
  const tap = () => {
    const now = performance.now(), l = taps.current;
    if (l.length && now - l[l.length - 1] > 1500) l.length = 0;
    l.push(now);
    if (l.length > 2) setBeat((now - l[0]) / (l.length - 1) / 1000);
  };

  return (
    <div className="space-y-6">
      <button className="btn btn-ghost -ml-3" onClick={onBack}><ArrowLeft className="w-4 h-4" />Tous les exercices</button>
      <section className="space-y-3">
        <h2 className="font-display text-[28px] leading-tight">{d.n}</h2>
        {d.w ? (
          <>
            <Fragment drill={d} className="text-[40px] text-center" />
            <RuleCard id={d.r!} beginner={prefs.beginner} onOpenChapter={onOpenChapter} />
            <p className="text-sm text-muted">{d.ear ? 'Arrêtez-vous sur le dernier mot, puis réécoutez la fin au ralenti.' : 'Réglez le tempo, suivez le point qui bat, et ne récitez que ces mots.'}</p>
            <Sheikh s={d.w[0]} from={d.w[1]} to={d.w[1]} stopWhen={take.state === 'recording'} />
          </>
        ) : (<><p className="leading-relaxed">{d.go}</p><p className="text-muted leading-relaxed">{d.tip}</p></>)}
      </section>
      {d.pick && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">Un temps dure <b className="tabular-nums">{fr(prefs.beat, 2)} s</b></span>
          <button className="btn btn-secondary btn-icon" aria-label="Temps plus court" onClick={() => setBeat(prefs.beat - 0.03)}><Minus className="w-4 h-4" /></button>
          <button className="btn btn-secondary btn-icon" aria-label="Temps plus long" onClick={() => setBeat(prefs.beat + 0.03)}><Plus className="w-4 h-4" /></button>
          <button className="btn btn-secondary" onClick={tap}>Taper le tempo</button>
        </div>
      )}
      <Recorder take={take} beat={d.pick ? prefs.beat : undefined} slowTail={d.ear} startLabel="Commencer" />
      {feedback && (
        <section className="space-y-4" aria-live="polite">
          {warning && <p className="well p-4 text-sm">{warning}</p>}
          <h3 className="font-display text-[26px] leading-tight">{feedback.title}</h3>
          <p className="leading-relaxed">{feedback.advice}</p>
          {d.ear && current && <SelfCheck label={d.n} value={current.self?.[d.r!]} onChange={ok => { const t = { ...current, self: { [d.r!]: ok } }; setCurrent(t); save(t); }} />}
          <Stats stats={feedback.stats} />
          {feedback.note && <p className="text-sm text-muted">{feedback.note}</p>}
        </section>
      )}
    </div>
  );
};

/* ---------- Progrès ---------- */

const UNITS: Record<string, [string, number, string]> = {
  tenue: ['cents', 0, 'plus bas, plus stable'], souffle: ['s', 1, 'plus haut, plus de souffle'],
  ancre: ['demi-ton', 2, 'plus bas, plus juste'], glisse: ['demi-tons', 1, 'étendue'],
};

const Spark: React.FC<{ values: number[] }> = ({ values }) => {
  if (values.length < 2) return null;
  const lo = Math.min(...values), hi = Math.max(...values);
  const pts = values.map((v, i) => `${2 + (i / (values.length - 1)) * 196},${44 - (hi > lo ? (v - lo) / (hi - lo) : 0.5) * 40}`);
  return (
    <svg viewBox="0 0 200 48" preserveAspectRatio="none" className="w-full h-12 mt-2 text-lapis" aria-hidden="true">
      <polyline points={pts.join(' ')} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
};

const Progress: React.FC<{ takes: CoachTake[]; openDrill: (id: string) => void }> = ({ takes, openDrill }) => {
  if (!takes.length) return (
    <section className="surface p-6 space-y-3">
      <h2 className="font-display text-2xl">Votre première prise ouvrira ce carnet</h2>
      <p className="text-muted">Vous y suivrez votre souffle, votre stabilité et vos durées. Seuls les chiffres sont gardés, jamais votre voix.</p>
      <button className="btn btn-primary" onClick={() => openDrill('tenue')}>Commencer par la note droite</button>
    </section>
  );
  const days = new Set(takes.map(t => new Date(t.t).toDateString())).size;
  const verdicts: Record<string, boolean> = {};
  takes.forEach(t => Object.entries(t.self ?? {}).forEach(([r, ok]) => { if (RULES[r]) verdicts[r] = ok; }));
  const review = PRIORITY.filter(r => verdicts[r] === false);
  const rows = [
    { name: 'Souffle en récitation', values: takes.flatMap(t => (t.kind === 'passage' && t.breath !== undefined ? [t.breath] : [])), unit: UNITS.souffle },
    ...DRILLS.filter(d => !d.ear).map(d => ({
      name: d.n, values: takes.flatMap(t => (t.kind === d.id && t.value !== undefined ? [t.value] : [])),
      unit: UNITS[d.id] ?? (['temps', 1, `cible ${d.lo === d.hi ? d.lo : `${d.lo} à ${d.hi}`}`] as [string, number, string]),
    })),
  ].filter(r => r.values.length);
  return (
    <div className="space-y-6">
      <h2 className="font-display text-[28px] leading-tight">{takes.length} prise{takes.length > 1 ? 's' : ''} sur {days} jour{days > 1 ? 's' : ''}</h2>
      {review.length > 0 && (
        <section className="rounded-card border-2 border-gilt p-5">
          <h3 className="font-semibold">Règles que vous avez notées à revoir</h3>
          <p className="mt-1">{review.map(r => RULES[r].n).join(', ')}</p>
        </section>
      )}
      <dl className="grid sm:grid-cols-2 gap-x-8">
        {rows.map(({ name, values, unit: [u, digits, hint] }) => (
          <div key={name} className="border-t border-line py-3.5">
            <dt className="text-sm text-muted">{name}</dt>
            <dd><span className="block font-display text-2xl tabular-nums">{fr(values[values.length - 1], digits)} {u}</span>
              <span className="text-sm text-muted">{hint}, {values.length} mesure{values.length > 1 ? 's' : ''}</span><Spark values={values.slice(-20)} /></dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-muted">Seuls les chiffres sont gardés, jamais votre voix. Ils font partie de la sauvegarde de votre progression.</p>
    </div>
  );
};
