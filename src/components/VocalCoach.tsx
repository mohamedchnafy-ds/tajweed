import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, Check, Headphones, Mic, Minus, Pause, Play, Plus, RotateCcw, Snail, Square, Upload, Ear } from 'lucide-react';
import { StepHeader } from './ui';
import { DRILLS, Drill, FAMILY_COLOR, PRIORITY, RULES } from '../coach/rules';
import { arabicNumber, BASMALA, fragment, husaryUrl, surah, SURAHS, toWords, Word } from '../coach/text';
import { drillFeedback, Feedback, fr, passageFeedback, soundWarning, Stat } from '../coach/feedback';
import { Take, useTake } from '../coach/useTake';
import type { Check as WordCheck } from '../coach/words/align';
import { remark } from '../coach/words/remarks';
import { Ear as EarState, useReading } from '../coach/words/useReading';
import { changeSince, dayTime, surahOf } from '../coach/history';
import { VoiceLine } from '../coach/VoiceLine';
import { loadUserStats, saveCoachTake } from '../services/storageService';
import { CoachTake } from '../types/tajweed';
import { History, SinceLast } from './CoachHistory';
import { RuleCard } from './CoachParts';
import { ReadingNotes, ResultBoard } from './ResultBoard';

const PREFS_KEY = 'tajweed_coach_prefs_v1';
interface Prefs { surah: number; from: number; to: number; beginner: boolean; beat: number; words: boolean; live: boolean }
const DEFAULT_PREFS: Prefs = { surah: 1, from: 1, to: 7, beginner: true, beat: 0.45, words: false, live: true };
const loadPrefs = (): Prefs => {
  try { return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') }; } catch { return DEFAULT_PREFS; }
};

type View = 'recite' | 'drills' | 'history' | 'progress';
interface Props { onOpenChapter: (n: number) => void }

export const VocalCoach: React.FC<Props> = ({ onOpenChapter }) => {
  const [view, setView] = useState<View>('recite');
  const [drill, setDrill] = useState<Drill | null>(null);
  const [prefs, setPrefsState] = useState<Prefs>(loadPrefs);
  const [takes, setTakes] = useState<CoachTake[]>(() => loadUserStats().coachTakes ?? []);

  const [opened, setOpened] = useState<number | null>(null);
  const openHistory = (n: number) => { setOpened(n); setView('history'); window.scrollTo({ top: 0 }); };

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
            {([['recite', 'Réciter'], ['drills', 'Exercices'], ['history', 'Historique'], ['progress', 'Progrès']] as const).map(([id, label]) => (
              <button key={id} aria-pressed={view === id} onClick={() => { setView(id); setDrill(null); setOpened(null); }}>{label}</button>
            ))}
          </div>
        }
      />
      {view === 'recite' && <Recite prefs={prefs} setPrefs={setPrefs} takes={takes} save={save} openDrill={openDrill} openHistory={openHistory} onOpenChapter={onOpenChapter} />}
      {view === 'drills' && (drill
        ? <DrillView key={drill.id} drill={drill} prefs={prefs} setPrefs={setPrefs} save={save} onBack={() => setDrill(null)} onOpenChapter={onOpenChapter} />
        : <DrillList openDrill={openDrill} />)}
      {view === 'history' && <History takes={takes} opened={opened} setOpened={setOpened} openDrill={openDrill}
        recite={(n, from, to) => { setPrefs({ surah: n, from, to }); setView('recite'); window.scrollTo({ top: 0 }); }} />}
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

/** Panneau d'enregistrement. En récitation (dock), il reste collé en bas ; le résultat, lui, s'affiche dans ResultBoard. */
const Recorder: React.FC<{ take: Take; dock?: boolean; beat?: number; slowTail?: boolean; startLabel: string; onAgain?: () => void; children?: React.ReactNode; option?: React.ReactNode }> = ({ take, dock, beat, slowTail, startLabel, onAgain, children, option }) => {
  const file = useRef<HTMLInputElement>(null);
  const { state, result, seconds } = take, recording = state === 'recording';
  const bar = dock && result;
  const light = `btn border border-lapis-ink opacity-90 text-lapis-ink ${bar ? 'btn-icon' : ''}`;
  const hide = bar ? 'sr-only' : '';
  const clock = `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
  const tail = () => (result!.phrases[result!.phrases.length - 1]?.b ?? result!.dur) - 1.3;
  return (
    <section
      aria-label="Enregistrement"
      className={`bg-lapis text-lapis-ink rounded-card scroll-mt-20 ${bar ? 'p-2' : 'p-4 space-y-3'} ${dock ? 'sticky bottom-[calc(8px+env(safe-area-inset-bottom))] z-20 shadow-2xl' : ''}`}
    >
      {recording && children}
      {!recording && !bar && option}
      {!bar && (recording || !dock) && <VoiceLine take={take} height={dock ? (children ? 48 : 80) : 200} />}
      <p className={`text-center text-sm ${bar ? 'hidden' : 'empty:hidden'}`} aria-live="polite">
        {recording ? clock
          : state === 'analysing' ? 'Analyse en cours…'
          : bar ? ''
          : result ? 'Touchez la ligne pour réécouter un endroit précis. Les zones claires sont les sons tenus.'
          : !dock ? "La ligne de votre voix se dessinera ici, du grave en bas à l'aigu en haut." : ''}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {recording && beat && <span aria-hidden="true" className="w-3.5 h-3.5 rounded-full bg-current" style={{ opacity: seconds % beat < 0.14 ? 1 : 0.25 }} />}
        <button className={`btn h-11 bg-gilt text-white dark:text-paper ${bar ? 'px-4 mr-auto' : 'px-6'}`} disabled={state === 'analysing'} onClick={recording ? take.stop : () => { if (result) onAgain?.(); void take.start(); }}>
          {recording ? <Square className="w-4 h-4 fill-current" /> : result ? <RotateCcw className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          {recording ? 'Terminer' : result ? 'Recommencer' : startLabel}
        </button>
        {result && <button className={light} onClick={() => take.play()}>{take.isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}<span className={hide}>{take.isPlaying ? 'Pause' : 'Tout écouter'}</span></button>}
        {result && <button className={light} onClick={() => take.play(slowTail ? Math.max(0, tail()) : 0, 0.5)}><Snail className="w-4 h-4" /><span className={hide}>Au ralenti</span></button>}
        {!recording && <button className={light} onClick={() => file.current?.click()}><Upload className="w-4 h-4" /><span className={hide}>Importer</span></button>}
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

/* ---------- Réciter ---------- */

const missedStyle = (rule: string | null): React.CSSProperties => {
  const color = rule ? FAMILY_COLOR[RULES[rule].fam] : 'var(--gold)';
  return { background: `color-mix(in srgb, ${color} 24%, transparent)`, boxShadow: `inset 0 -4px 0 ${color}` };
};

/** Pendant la prise : la dernière erreur entendue, en une ligne. */
const LiveNote: React.FC<{ ear: EarState }> = ({ ear: { live, words, ruleOf } }) => {
  if (!live) return null;
  if (live.step !== 'live') return <p className="text-center text-sm">{live.progress < 1 ? `Je prépare l'écoute, ${Math.round(live.progress * 100)} %. Vous pouvez réciter.` : 'Je vous écoute.'}</p>;
  const { faults } = live.reading, c = faults.reduce<(typeof faults)[number] | null>((a, b) => (!a || b.t >= a.t ? b : a), null);
  if (!c) return <p className="text-center text-sm">Je vous écoute.</p>;
  const rule = ruleOf(c);
  return (
    <div className="rounded-xl bg-card text-ink p-3 flex items-center gap-3">
      <p className="ar text-2xl shrink-0 rounded-lg px-1" dir="rtl" lang="ar" style={missedStyle(rule)}><Arabic word={words[c.word].word} /></p>
      <p className="text-sm leading-snug"><b>{rule && RULES[rule].n}</b> <span className="text-muted">{faults.length > 1 ? `(${faults.length} erreurs)` : ''}</span><br />{remark(c).heard}</p>
    </div>
  );
};

const Recite: React.FC<{
  prefs: Prefs; setPrefs: (p: Partial<Prefs>) => void; takes: CoachTake[]; save: (t: CoachTake) => void;
  openDrill: (id: string) => void; openHistory: (n: number) => void; onOpenChapter: (n: number) => void;
}> = ({ prefs, setPrefs, takes, save, openDrill, openHistory, onOpenChapter }) => {
  const s = surah(prefs.surah), key = `${prefs.surah}:${prefs.from}-${prefs.to}`;
  const [focus, setFocus] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [current, setCurrent] = useState<CoachTake | null>(null);
  const [previous, setPrevious] = useState<CoachTake | null>(null);
  const latest = useRef<CoachTake | null>(null);
  const update = (t: CoachTake) => { latest.current = t; setCurrent(t); save(t); };
  const past = takes.filter(t => surahOf(t) === prefs.surah), last = past[past.length - 1];
  const text = useRef<HTMLDivElement>(null);
  const report = useRef<HTMLDivElement>(null);

  const take = useTake(r => {
    const f = passageFeedback(r), t: CoachTake = { t: Date.now(), kind: 'passage', passage: key, breath: f.breath, range: r.range };
    setPrevious([...takes].reverse().find(x => x.passage === key) ?? null);
    update(t);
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
  const direct = prefs.words && prefs.live;
  const ear = useReading({
    take, surahNumber: prefs.surah, verses, auto: prefs.words, direct,
    onHeard: w => { if (latest.current) update({ ...latest.current, words: w }); },
  });
  // Pendant la récitation : les mots manqués, en couleur, et le mot en cours, gardé à l'écran.
  const recording = take.state === 'recording', heard = ear.live?.step === 'live' ? ear.live.reading : null;
  const missed = new Map<string, WordCheck>((heard?.faults ?? []).map(c => { const w = ear.words[c.word]; return [`${w.n}.${w.i}`, c] as const; }));
  const now = heard && ear.words[heard.at], nowId = now ? `${now.n}.${now.i}` : null;
  useEffect(() => {
    const r = nowId && text.current?.querySelector(`[data-id="${nowId}"]`)?.getBoundingClientRect();
    if (r && (r.top < 90 || r.bottom > window.innerHeight - 300)) window.scrollBy({ top: r.top - window.innerHeight * 0.3, behavior: 'smooth' });
  }, [nowId]);
  const liveOption = (
    <label className="flex items-center justify-center gap-2.5 min-h-[28px] text-[15px] cursor-pointer">
      <input type="checkbox" className="w-5 h-5 shrink-0" checked={direct} onChange={e => setPrefs(e.target.checked ? { words: true, live: true } : { live: false })} />
      <span>Montrer mes erreurs pendant que je récite{!prefs.words && <span className="opacity-80"> (40 Mo la première fois)</span>}</span>
    </label>
  );
  const change = current?.words ? changeSince(takes, current) : null;
  const again = () => { setTimeout(() => text.current?.scrollIntoView({ block: 'start' }), 50); };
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

      {last && !take.result && (
        <button className="well w-full p-4 flex items-center justify-between gap-3 text-left text-sm" onClick={() => openHistory(prefs.surah)}>
          <span><b className="block text-[15px]">{past.length} récitation{past.length > 1 ? 's' : ''} de cette sourate</b>
            <span className="text-muted">Dernière : {dayTime(last.t)}</span></span>
          <span className="font-semibold text-lapis shrink-0">Historique</span>
        </button>
      )}

      {!take.result && <>
      <div className="flex gap-2 overflow-x-auto no-scrollbar py-0.5" role="group" aria-label="Suivre une règle dans le passage">
        {rules.map(r => (
          <button key={r.id} className="btn btn-secondary shrink-0" aria-pressed={focus === r.id}
            style={{ color: FAMILY_COLOR[RULES[r.id].fam], borderColor: focus === r.id ? 'currentColor' : undefined }}
            onClick={() => { setPicked(null); setFocus(focus === r.id ? null : r.id); }}>
            {focus === r.id && <Check className="w-4 h-4" />}{RULES[r.id].n}
          </button>
        ))}
      </div>

      <div ref={text} className="text-center scroll-mt-20">
        {prefs.surah !== 1 && prefs.from === 1 && <p className="ar text-2xl text-muted" dir="rtl" lang="ar">{BASMALA}</p>}
        <div className="ar text-[30px] sm:text-[40px] !leading-[2.2]" dir="rtl" lang="ar">
          {verses.map(v => (
            <React.Fragment key={v.n}>
              {v.words.map((w, i) => {
                const id = `${v.n}.${i}`;
                return (
                  <React.Fragment key={id}>
                    <span role="button" tabIndex={0} aria-pressed={picked === id} data-id={id}
                      style={missed.has(id) ? missedStyle(ear.ruleOf(missed.get(id)!)) : undefined}
                      className={`cursor-pointer rounded-lg px-0.5 transition-opacity ${picked === id || nowId === id ? 'bg-lapis-bg' : ''} ${focus && !w.rules.includes(focus) ? 'opacity-30' : ''}`}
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
        <section className="surface p-5 space-y-5">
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
      {!pickedWord && !focus && !recording && <p className="text-sm text-muted text-center">Touchez un mot pour voir ses règles.</p>}
      </>}

      <div ref={report} className="scroll-mt-16" />
      {take.result && <ResultBoard take={take} result={take.result} ear={ear} surahNumber={prefs.surah} change={change} auto={prefs.words} beginner={prefs.beginner}
        onEnable={() => setPrefs({ words: true })} openDrill={openDrill} onOpenChapter={onOpenChapter} />}
      <Recorder take={take} dock startLabel="Réciter" onAgain={again} option={liveOption}>{direct && <LiveNote ear={ear} />}</Recorder>
      {take.result && liveOption}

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
          {change && <SinceLast surahNumber={prefs.surah} change={change} />}
          {ear.known && <ReadingNotes ear={ear} />}
          <section>
            <h3 className="font-display text-xl">Votre tajwīd, à l'oreille</h3>
            <p className="text-sm text-muted mt-1 mb-3">Pour toutes les règles du passage, votre oreille reste le meilleur juge. Réécoutez-vous et notez chaque règle du passage.</p>
            <ul className="surface divide-y divide-line">
              {rules.filter(r => r.id !== 'madd_2').map(r => (
                <li key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <span><b style={{ color: FAMILY_COLOR[RULES[r.id].fam] }}>{RULES[r.id].n}</b>, {RULES[r.id].t}
                    <span className="block text-sm text-muted">Verset{r.verses.length > 1 ? 's' : ''} {r.verses.join(', ')}</span></span>
                  <SelfCheck label={RULES[r.id].n} value={current.self?.[r.id]}
                    onChange={ok => update({ ...current, self: { ...current.self, [r.id]: ok } })} />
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
