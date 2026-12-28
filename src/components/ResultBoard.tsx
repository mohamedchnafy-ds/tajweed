import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, Ear as EarIcon, Play, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { Analysis } from '../coach/dsp';
import { fr } from '../coach/feedback';
import { Change } from '../coach/history';
import { Family, FAMILY_COLOR, RULES } from '../coach/rules';
import { arabicNumber, Word } from '../coach/text';
import { Take } from '../coach/useTake';
import { around, Beat, ChartWord, Pin, Span, VoiceChart, ZOOM } from '../coach/VoiceChart';
import type { Check } from '../coach/words/align';
import { doubtName, isFault, isUnmeasured, KIND_ORDER, KIND_RULES, remark, shortBeats, stopMadds } from '../coach/words/remarks';
import type { Ear } from '../coach/words/useReading';
import { FaultyWord } from './CoachHistory';
import { HusaryVerse, RuleCard } from './CoachParts';

const TYPE: Record<Family, string> = { madd: 'Madd', nez: 'Son du nez', fus: 'Idghâm', qal: 'Qalqala', mut: 'Autre' };
const DOUBT = 'var(--gold)';
const tint = (color: string) => ({ color, background: `color-mix(in srgb, ${color} 14%, transparent)`, boxShadow: `inset 0 -3px 0 ${color}` });
const spelled = (w: Word) => w.parts.map(p => p.t).join('');

/** Le mot que l'on entend pendant la réécoute, ou -1. */
function useSpokenWord(take: Take, ear: Ear) {
  const [word, setWord] = useState(-1);
  useEffect(() => {
    if (!take.isPlaying) { setWord(-1); return; }
    let raf = 0;
    const tick = () => {
      const t = take.audio.current?.currentTime ?? -1;
      setWord(ear.said.find(s => t >= s.a && t < s.b)?.word ?? -1);
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [take.isPlaying, take.audio, ear]);
  return word;
}

/** L'écran du résultat : le verset coloré, la voix annotée et l'erreur choisie, ensemble et sans défiler. */
export const ResultBoard: React.FC<{
  take: Take; result: Analysis; ear: Ear; surahNumber: number; change: Change | null; auto: boolean; beginner: boolean;
  onEnable: () => void; openDrill: (id: string) => void; onOpenChapter: (n: number) => void;
}> = ({ take, result, ear, surahNumber, change, auto, beginner, onEnable, openDrill, onOpenChapter }) => {
  const { state, words, known, faults, doubts, ruleOf, spanOf } = ear;
  const items = useMemo(() => [...faults, ...doubts], [faults, doubts]);
  const [active, setActive] = useState<number | null>(null);
  const [word, setWord] = useState<number | null>(null); // un mot sans erreur, touché dans le verset
  const [view, setView] = useState<Span | null>(null);
  const [rule, setRule] = useState(false);
  // Verset, voix, conseil et boutons tiennent ensemble ; un long passage défile dans son propre cadre, jusqu'au mot choisi.
  const chart = window.innerHeight < 720 ? 146 : 200;
  const text = useRef<HTMLDivElement>(null);
  const spoken = useSpokenWord(take, ear);

  // À l'arrivée du résultat : la première erreur est expliquée, le graphique reste entier.
  useEffect(() => { setActive(faults.length ? 0 : null); setWord(null); setView(null); setRule(false); }, [result, faults]);

  const colorOf = (c: Check) => { const id = ruleOf(c); return isFault(c) && id ? FAMILY_COLOR[RULES[id].fam] : DOUBT; };
  const nameOf = (c: Check) => { const id = ruleOf(c); return id ? RULES[id].n : doubtName(c); };
  const momentOf = (c: Check): Span => {
    const s = spanOf(c.word, c.t);
    return s && c.t >= s.a - 0.5 && c.t <= s.b + 0.5 ? [Math.min(s.a, c.t), Math.max(s.b, c.t + 0.15)] : [Math.max(0, c.t - 0.2), c.t + 0.4];
  };
  const colors = new Map<number, string>();
  items.forEach(c => { if (!colors.has(c.word)) colors.set(c.word, colorOf(c)); });

  // Les repères sont dans l'ordre du temps ; items garde les erreurs avant les doutes.
  const order = items.map((c, i) => ({ c, i })).sort((x, y) => x.c.t - y.c.t);
  const pins: Pin[] = order.map(({ c, i }) => ({
    t: c.t, span: momentOf(c), color: colorOf(c), label: isFault(c) ? String(i + 1) : '?',
    name: `${isFault(c) ? `Erreur ${i + 1}` : 'À vérifier'} : ${nameOf(c)}, verset ${words[c.word].n}`,
  }));
  const chartWords: ChartWord[] = ear.said.map(s => ({ span: [s.a, s.b], text: spelled(words[s.word].word), verse: words[s.word].n, color: colors.get(s.word) }));
  // Les temps ne sont écrits que sur un madd trop court : au-dessus, la mesure est trop large pour être donnée en temps.
  const beats: Beat[] = [
    ...faults.filter(c => 'stz'.includes(c.kind) && c.ratio).map(c => { const [a, b] = momentOf(c); return { t: (a + b) / 2, text: `≈ ${shortBeats(c)} temps`, color: colorOf(c) }; }),
    ...result.holds.filter(h => h.dur >= 0.6).map(h => ({ t: (h.a + h.b) / 2, text: `${fr(h.dur)} s` })),
  ];

  const reveal = (w: number) => {
    const box = text.current, el = box?.querySelector<HTMLElement>(`[data-word="${w}"]`);
    if (box && el) box.scrollTo({ top: el.offsetTop - box.clientHeight / 2 + el.offsetHeight / 2, behavior: 'smooth' });
  };
  const choose = (i: number) => {
    const c = items[i];
    setActive(i); setWord(null); setRule(false); setView(around(c.t, result.dur)); reveal(c.word);
  };
  const touch = (w: number) => {
    const i = items.findIndex(c => c.word === w);
    if (i >= 0) { choose(i); return; }
    const s = spanOf(w);
    setActive(null); setWord(w); setRule(false);
    if (s) { setView(around((s.a + s.b) / 2, result.dur)); take.play(Math.max(0, s.a - 0.1), 1, s.b + 0.15); }
  };
  useEffect(() => { if (spoken >= 0) reveal(spoken); }, [spoken]);

  const current = active === null ? null : items[active];
  const plain = word === null ? null : words[word], plainSpan = word === null ? undefined : spanOf(word);
  const focus: Span | null = current ? momentOf(current) : plainSpan ? [plainSpan.a, plainSpan.b] : null;
  const types = (Object.keys(TYPE) as Family[]).map(f => ({ f, at: faults.flatMap((c, i) => { const id = ruleOf(c); return id && RULES[id].fam === f ? [i] : []; }) })).filter(x => x.at.length);
  const judged = ear.checks.some(c => KIND_ORDER.includes(c.kind) && c.ok !== null);
  const size = words.length > 45 ? 'text-[21px]' : words.length > 20 ? 'text-[23px]' : 'text-[27px]';
  const drift = result.phrases.length > 1 && !Number.isNaN(result.drift) ? result.drift : null;
  const voice: [string, string, string][] = [
    ['Étendue', fr(result.range), 'demi-tons'],
    ...(drift === null ? [] : [['Dérive', `${drift < 0 ? '−' : '+'}${fr(Math.abs(drift))}`, 'demi-ton'] as [string, string, string]]),
    ...(Number.isNaN(result.wobble) ? [] : [['Tremblement', String(Math.round(result.wobble)), 'cents'] as [string, string, string]]),
  ];

  const title = state.step === 'load' ? `Préparation… ${Math.round(state.progress * 100)} %`
    : state.step === 'listen' ? `J'écoute… ${Math.round(state.progress * 100)} %`
    : !known ? 'Votre récitation'
    : faults.length ? `${faults.length} erreur${faults.length > 1 ? 's' : ''}`
    : judged ? 'Aucune erreur entendue' : 'Règles non vérifiées';

  return (
    <section aria-label="Résultat de la récitation" className="surface overflow-hidden">
      <div className="px-3 pt-2.5 flex items-center gap-2">
        <h2 aria-live="polite" className="font-display text-xl shrink-0 tabular-nums">{title}</h2>
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar" role="group" aria-label="Types d'erreurs">
          {types.map(({ f, at }) => (
            <button key={f} className="h-8 px-2.5 rounded-full text-[13px] font-semibold shrink-0" style={{ ...tint(FAMILY_COLOR[f]), boxShadow: undefined }}
              onClick={() => choose(at.find(i => active !== null && i > active) ?? at[0])}>{TYPE[f]} {at.length}</button>
          ))}
          {doubts.length > 0 && <button className="h-8 px-2.5 rounded-full text-[13px] font-semibold shrink-0" style={{ ...tint(DOUBT), boxShadow: undefined }}
            onClick={() => choose(active !== null && active >= faults.length && active + 1 < items.length ? active + 1 : faults.length)}>À vérifier {doubts.length}</button>}
        </div>
        {change && change.fixed.length > 0 && <span className="ml-auto text-[13px] font-semibold text-good shrink-0">{change.fixed.length} corrigée{change.fixed.length > 1 ? 's' : ''}</span>}
      </div>

      <div ref={text} className="relative overflow-y-auto px-3 pb-2 text-center" style={{ maxHeight: `clamp(118px, calc(100svh - ${chart + 400}px), 40svh)` }}>
        <p className={`ar ${size} !leading-[1.75]`} dir="rtl" lang="ar">
          {words.map((w, i) => {
            const color = colors.get(i), on = current?.word === i || word === i;
            return (
              <React.Fragment key={i}>
                <span role="button" tabIndex={0} data-word={i} aria-label={color ? `${spelled(w.word)}, à revoir, verset ${w.n}` : undefined}
                  className={`inline-block !leading-[1.75] my-[3px] cursor-pointer rounded-md px-0.5 ${spoken === i ? 'bg-gilt-soft' : on && !color ? 'bg-soft' : ''} ${on ? 'outline outline-2 outline-ink' : ''}`}
                  style={color ? tint(color) : undefined} onClick={() => touch(i)}
                  onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); touch(i); } }}>{spelled(w.word)}</span>{' '}
                {w.end && <span className="text-[0.62em] text-gilt">﴿{arabicNumber(w.n)}﴾ </span>}
              </React.Fragment>
            );
          })}
        </p>
      </div>

      <div className="px-3 pt-1 border-t border-line">
        <VoiceChart take={take} result={result} pins={pins} words={chartWords} beats={beats} height={chart}
          active={active === null ? null : order.findIndex(o => o.i === active)} onPin={k => choose(order[k].i)} focus={focus} view={view} setView={setView} />
        <div className="flex items-center gap-2 min-h-[40px]">
          <dl className="flex-1 flex flex-wrap gap-x-3 text-xs leading-tight">
            {voice.map(([label, value, unit]) => (
              <div key={label} className="flex gap-1"><dt className="text-muted">{label}</dt><dd><b className="tabular-nums">{value}</b> {unit}</dd></div>
            ))}
          </dl>
          {result.dur > ZOOM && (
            <button className="btn btn-ghost !px-2 !h-9 !text-[13px] !gap-1 shrink-0" onClick={() => setView(view ? null : around(focus?.[0] ?? take.audio.current?.currentTime ?? 0, result.dur))}>
              {view ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}{view ? 'Tout voir' : 'Zoomer'}
            </button>
          )}
        </div>
      </div>

      {current && (
        <Detail key={active} c={current} name={nameOf(current)} color={colorOf(current)} place={`verset ${words[current.word].n}`}
          word={<FaultyWord word={words[current.word].word} rule={ruleOf(current)} />}
          at={active!} total={items.length} go={choose}>
          <button className="btn btn-primary !px-3" onClick={() => { const [a, b] = momentOf(current); take.play(Math.max(0, a - 0.4), 1, b + 0.4); }}><Play className="w-4 h-4" />Moi</button>
          <HusaryVerse s={surahNumber} v={words[current.word].n} short />
          {ruleOf(current) && RULES[ruleOf(current)!].d && <button className="btn btn-secondary !px-3" onClick={() => openDrill(RULES[ruleOf(current)!].d!)}>S'exercer</button>}
          {ruleOf(current) && <button className="btn btn-secondary btn-icon shrink-0" aria-label="Voir la règle" aria-expanded={rule} onClick={() => setRule(!rule)}><BookOpen className="w-4 h-4" /></button>}
        </Detail>
      )}
      {current && rule && ruleOf(current) && <div className="px-3 pb-4"><RuleCard id={ruleOf(current)!} beginner={beginner} onOpenChapter={onOpenChapter} /></div>}

      {plain && (
        <div className="border-t border-line p-3 space-y-2">
          <div className="flex items-start justify-between gap-3">
            <p className="text-sm leading-relaxed"><b>{!known ? 'Règles de ce mot' : ear.heardWords.has(word!) ? 'Rien à signaler sur ce mot' : "Je n'ai pas reconnu ce mot"}</b>
              <span className="block text-muted">{plain.word.rules.map(r => RULES[r].n).join(', ') || 'Aucune règle particulière'}</span></p>
            <span className="ar text-3xl !leading-[1.5]" dir="rtl" lang="ar">{spelled(plain.word)}</span>
          </div>
          <div className="flex gap-2">
            {plainSpan && <button className="btn btn-primary" onClick={() => take.play(Math.max(0, plainSpan.a - 0.1), 1, plainSpan.b + 0.15)}><Play className="w-4 h-4" />Moi</button>}
            <HusaryVerse s={surahNumber} v={plain.n} short />
          </div>
        </div>
      )}

      {!current && !plain && (
        <div className="border-t border-line p-3 text-sm space-y-2 empty:hidden">
          {state.step === 'idle' && (
            <>
              <p>Au premier usage, votre téléphone télécharge environ 40 Mo ; mieux vaut être en Wi-Fi. Votre voix reste sur l'appareil.</p>
              <button className="btn btn-primary" onClick={() => { if (auto) ear.start(); else onEnable(); }}><EarIcon className="w-4 h-4" />Trouver mes erreurs</button>
            </>
          )}
          {state.step === 'error' && (
            <>
              <p>{state.network ? "L'écoute mot à mot n'a pas pu se charger. Vérifiez votre connexion." : "L'écoute de cette prise a échoué."}</p>
              <button className="btn btn-secondary" onClick={ear.start}><RotateCcw className="w-4 h-4" />Réessayer</button>
            </>
          )}
          {ear.unrecognised && <p>Je n'ai pas reconnu ce passage. Vérifiez la sourate et les versets choisis, puis récitez plus près du téléphone.</p>}
          {known && <p className="text-muted">Touchez un mot pour le réécouter et voir ses règles.</p>}
        </div>
      )}
    </section>
  );
};

const Detail: React.FC<React.PropsWithChildren<{
  c: Check; name: string; color: string; place: string; word: React.ReactNode; at: number; total: number; go: (i: number) => void;
}>> = ({ c, name, color, place, word, at, total, go, children }) => {
  const { heard, fix } = remark(c), sure = isFault(c);
  return (
    <div className="border-t-2 p-3 space-y-2" style={{ borderColor: color }}>
      <div className="flex items-center gap-2">
        <h3 className="font-semibold leading-tight" style={{ color }}>{name}<span className="block text-[13px] font-normal text-muted">{sure ? '' : 'à vérifier, '}{place}</span></h3>
        <span className="ar text-[28px] !leading-[1.5] ml-auto" dir="rtl" lang="ar">{word}</span>
        {total > 1 && (
          <span className="flex items-center shrink-0">
            <button className="btn btn-ghost btn-icon" aria-label="Erreur précédente" onClick={() => go((at + total - 1) % total)}><ChevronLeft className="w-5 h-5" /></button>
            <span className="text-[13px] tabular-nums text-muted">{at + 1}/{total}</span>
            <button className="btn btn-ghost btn-icon" aria-label="Erreur suivante" onClick={() => go((at + 1) % total)}><ChevronRight className="w-5 h-5" /></button>
          </span>
        )}
      </div>
      <p className="text-[15px] leading-snug">{heard} <b>{fix}</b></p>
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar">{children}</div>
    </div>
  );
};

/** Sous le tableau : ce qui a été écouté, et les limites de l'écoute. */
export const ReadingNotes: React.FC<{ ear: Ear }> = ({ ear: { checks, words, heardWords } }) => {
  const kinds = KIND_ORDER.map(k => ({ k, all: checks.filter(c => c.kind === k && c.ok !== null) })).filter(x => x.all.length);
  const stops = stopMadds(checks), unmeasured = checks.filter(isUnmeasured).length, missed = words.length - heardWords.size;
  return (
    <section className="space-y-3">
      <h3 className="font-display text-xl">Ce que le coach a écouté</h3>
      {kinds.length > 0 && (
        <ul className="text-sm text-muted space-y-1">
          {kinds.map(({ k, all }) => {
            const bad = all.filter(isFault).length;
            return <li key={k}>{RULES[KIND_RULES[k]![0]].n} : {all.length} endroit{all.length > 1 ? 's' : ''} écouté{all.length > 1 ? 's' : ''}, {bad ? `${bad} à revoir` : 'rien à signaler'}</li>;
          })}
        </ul>
      )}
      <p className="text-sm text-muted">
        {stops.length > 1 && `Vos madds de l'arrêt durent à peu près ${stops.join(', ')} temps, dans l'ordre du passage${new Set(stops).size > 1 ? ' : choisissez une longueur et gardez-la' : ''}. `}
        {unmeasured > 0 && `${unmeasured} madd${unmeasured > 1 ? 's' : ''} allongé${unmeasured > 1 ? 's' : ''} n'${unmeasured > 1 ? 'ont' : 'a'} pas pu être mesuré${unmeasured > 1 ? 's' : ''} : récitez un verset de plus, le coach a besoin de vos madds naturels pour connaître votre rythme. `}
        {missed > 0 && `${missed} mot${missed > 1 ? 's' : ''} du passage ${missed > 1 ? "n'ont" : "n'a"} pas été reconnu${missed > 1 ? 's' : ''}. `}
        {kinds.length > 0 && 'Le coach peut se tromper : réécoutez avant de corriger. '}
        {kinds.some(x => x.k === 'k') && "Il laisse passer beaucoup d'ikhfâ' mal faits. "}
        « À vérifier » : lettres, emphase, voyelles, chaddas, izhâr et arrêts, où le coach n'est pas sûr.
      </p>
    </section>
  );
};
