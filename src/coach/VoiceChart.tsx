import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Analysis } from './dsp';
import { med, pct } from './dsp';
import { fr } from './feedback';
import type { Take } from './useTake';

export type Span = [number, number];
/** Une erreur ou un doute posé sur la ligne. */
export interface Pin { t: number; span: Span; color: string; label: string; name: string }
export interface ChartWord { span: Span; text: string; verse: number; color?: string }
export interface Beat { t: number; text: string; color?: string }

export const ZOOM = 6;
// secondes visibles une fois zoomé
/** Fenêtre de zoom centrée sur un moment. */
export const around = (t: number, dur: number): Span | null => {
  if (dur <= ZOOM) return null;
  const a = Math.max(0, Math.min(dur - ZOOM, t - ZOOM / 2));
  return [a, a + ZOOM];
};

/** Le graphique central : la voix, les mots, les erreurs, les durées et les souffles sur une même ligne de temps. */
export const VoiceChart: React.FC<{
  take: Take; result: Analysis; pins: Pin[]; words: ChartWord[]; beats: Beat[]; active: number | null; onPin: (i: number) => void;
  focus: Span | null; view: Span | null; setView: (v: Span | null) => void; height: number;
}> = ({ take, result, pins, words, beats, active, onPin, focus, view, setView, height }) => {
  const box = useRef<HTMLDivElement>(null), head = useRef<SVGLineElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = box.current!, ro = new ResizeObserver(() => setW(el.clientWidth));
    setW(el.clientWidth); ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const [a, b] = view ?? [0, result.dur], X = (t: number) => ((t - a) / (b - a)) * w, TOP = pins.length ? 34 : 12, withWords = !!words.length && (!!view || result.dur <= ZOOM || new Set(words.map(x => x.verse)).size > 1),
    area = height - TOP - (withWords ? 46 : 24); // en bas : les mots ou les versets, puis les souffles
  const scale = useMemo(() => {
    const v = result.semi.filter(x => !Number.isNaN(x)), c = med(v);
    return { c, half: Math.max(5, pct(v, 0.98) - c, c - pct(v, 0.02)) + 1 };
  }, [result]);
  const Y = (p: number) => TOP + area * (0.5 - Math.max(-scale.half, Math.min(scale.half, p - scale.c)) / (2 * scale.half));

  /** Tracé de la voix entre deux instants, sans plus de points que l'écran n'en montre. */
  const line = (from: number, to: number) => {
    const step = Math.max(1, Math.floor(((b - a) * 100) / Math.max(1, w * 2))), hi = Math.min(result.semi.length, Math.ceil(to * 100));
    let d = '', prev = NaN;
    for (let i = Math.ceil(Math.max(0, from * 100) / step) * step; i < hi; i += step) {
      const v = result.semi[i];
      if (!Number.isNaN(v)) d += `${Number.isNaN(prev) || Math.abs(v - prev) > 4 ? 'M' : 'L'}${X(i / 100).toFixed(1)} ${Y(v).toFixed(1)}`;
      prev = v;
    }
    return d;
  };

  // La tête de lecture avance sans redessiner le graphique ; la fenêtre zoomée la suit.
  const now = useRef({ a, b, w, view, setView });
  now.current = { a, b, w, view, setView };
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const t = take.audio.current?.currentTime ?? 0, n = now.current, el = head.current;
      if (el) { const x = ((t - n.a) / (n.b - n.a)) * n.w; el.setAttribute('x1', String(x)); el.setAttribute('x2', String(x)); el.style.opacity = t > 0 && x >= 0 && x <= n.w ? '1' : '0'; }
      if (take.isPlaying) {
        if (n.view && (t > n.b || t < n.a)) { const s = Math.max(0, Math.min(result.dur - ZOOM, t - 0.5)); n.setView([s, s + ZOOM]); }
        raf = requestAnimationFrame(tick);
      }
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [take.isPlaying, take.audio, result, a, b, w]);

  // Glisser déplace la fenêtre zoomée ; toucher réécoute à cet endroit.
  const drag = useRef<{ x: number; view: Span | null; moved: boolean } | null>(null);
  const seen = (s: Span) => s[1] > a && s[0] < b;

  /** Place des étiquettes de gauche à droite sans chevauchement ; les premières de la liste sont servies d'abord. */
  const fit = <T,>(items: { x: number; width: number; item: T }[]) => {
    const kept: { x: number; width: number; item: T }[] = [];
    for (const i of items) {
      const x = Math.max(i.width / 2, Math.min(w - i.width / 2, i.x));
      if (!kept.some(k => Math.abs(k.x - x) < (k.width + i.width) / 2 + 4)) kept.push({ ...i, x });
    }
    return kept;
  };
  const first = <T extends { color?: string }>(l: T[]) => [...l].sort((x, y) => Number(!!y.color) - Number(!!x.color));
  const letters = (t: string) => [...t].filter(c => !/\p{M}/u.test(c)).length;
  const wordLabels = view || result.dur <= ZOOM
    ? fit(first(words.filter(x => seen(x.span))).map(x => ({ x: X((x.span[0] + x.span[1]) / 2), width: letters(x.text) * 8 + 4, item: x }))) : [];
  const verses = words.filter((x, i) => i === 0 || words[i - 1].verse !== x.verse);
  const verseLabels = wordLabels.length || verses.length < 2 ? [] : fit(verses.map(x => ({ x: X(x.span[0]) + 14, width: 32, item: x })));
  const beatLabels = fit(first(beats.filter(x => x.t >= a && x.t <= b)).map(x => ({ x: X(x.t), width: x.text.length * 6.5, item: x })));

  // Les repères restent à 26 px l'un de l'autre, même quand deux erreurs se suivent de près.
  const spots = pins.map((p, i) => ({ i, p, x: X(p.t) })).filter(s => s.x >= 0 && s.x <= w);
  spots.forEach((s, k) => { s.x = Math.max(s.x, k ? spots[k - 1].x + 26 : 14); });
  for (let k = spots.length - 1; k >= 0; k--) spots[k].x = Math.min(spots[k].x, k === spots.length - 1 ? w - 14 : spots[k + 1].x - 26);

  const start = result.phrases[0]?.semi ?? NaN;
  return (
    <div ref={box} className="relative select-none" style={{ height }}>
      {w > 0 && (
        <svg width={w} height={height} role="img" className={`block text-lapis ${view ? 'cursor-grab' : 'cursor-pointer'}`} style={{ touchAction: 'pan-y' }}
          aria-label={`Votre voix au fil du temps, du grave en bas à l'aigu en haut. ${pins.length} endroit${pins.length > 1 ? 's' : ''} à revoir.`}
          onPointerDown={e => { drag.current = { x: e.clientX, view, moved: false }; }}
          onPointerMove={e => {
            const d = drag.current;
            if (!d || (!d.moved && Math.abs(e.clientX - d.x) < 8)) return;
            d.moved = true;
            if (d.view) { const s = Math.max(0, Math.min(result.dur - ZOOM, d.view[0] - ((e.clientX - d.x) / w) * ZOOM)); setView([s, s + ZOOM]); }
          }}
          onPointerCancel={() => { drag.current = null; }} onPointerLeave={() => { drag.current = null; }}
          onPointerUp={e => {
            const d = drag.current; drag.current = null;
            if (d && !d.moved) take.play(a + ((e.clientX - e.currentTarget.getBoundingClientRect().left) / w) * (b - a));
          }}>
          <rect width={w} height={height} fill="transparent" />
          {focus && seen(focus) && <rect x={X(focus[0])} width={Math.max(3, X(focus[1]) - X(focus[0]))} y={TOP - 4} height={area + 8} rx="6" fill="var(--soft)" />}
          {pins.map((p, i) => seen(p.span) && (
            <rect key={i} x={X(p.span[0])} width={Math.max(3, X(p.span[1]) - X(p.span[0]))} y={TOP - 4} height={area + 8} rx="4" fill={p.color} opacity={i === active ? 0.24 : 0.12} />
          ))}
          {!Number.isNaN(start) && <line x1="0" x2={w} y1={Y(start)} y2={Y(start)} stroke="var(--muted)" strokeDasharray="2 5" opacity="0.7" />}
          <g fontSize="11" fill="var(--muted)" className="font-sans" stroke="var(--card)" strokeWidth="4" strokeLinejoin="round" paintOrder="stroke">
            <text x="2" y={TOP + 8}>aigu</text>
            <text x="2" y={TOP + area}>grave</text>
            {!Number.isNaN(start) && <text x={w - 2} y={TOP + 8} textAnchor="end">┄ note de départ</text>}
          </g>
          <path d={line(a, b)} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
          {pins.map((p, i) => seen(p.span) && <path key={i} d={line(Math.max(a, p.span[0]), Math.min(b, p.span[1]))} fill="none" stroke={p.color} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />)}
          <g fontSize="12" fontWeight="600" textAnchor="middle" className="font-sans" stroke="var(--card)" strokeWidth="4" paintOrder="stroke">
            {beatLabels.map(({ x, item }) => <text key={item.t} x={x} y={TOP + area - 12} fill={item.color ?? 'var(--ink)'}>{item.text}</text>)}
          </g>
          {wordLabels.map(({ x, item }) => (
            <text key={item.span[0]} x={x} y={height - 24} textAnchor="middle" direction="rtl" className="font-ar" fontSize="17" fill={item.color ?? 'var(--ink)'}>{item.text}</text>
          ))}
          {verseLabels.map(({ x, item }) => (
            <g key={item.verse}>
              <line x1={X(item.span[0])} x2={X(item.span[0])} y1={TOP} y2={height - 20} stroke="var(--gilt)" opacity="0.5" />
              <text x={x} y={height - 24} textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--gold)">v. {item.verse}</text>
            </g>
          ))}
          {result.phrases.filter(p => seen([p.a, p.b])).map(p => {
            const l = Math.max(0, X(p.a)), r = Math.min(w, X(p.b)), wide = r - l, text = `${fr(p.dur)} s`;
            return (
              <g key={p.a}>
                <rect x={l + 1} width={Math.max(2, wide - 2)} y={height - 16} height="16" rx="5" fill="var(--lapis-bg)" />
                {wide > 38 && <text x={(l + r) / 2} y={height - 4} textAnchor="middle" fontSize="11" fill="var(--ink)">{wide > 86 ? `souffle ${text}` : text}</text>}
              </g>
            );
          })}
          <line ref={head} y1={TOP - 6} y2={height - 16} stroke="var(--gilt)" strokeWidth="2.5" style={{ opacity: 0 }} />
        </svg>
      )}
      {spots.map(({ i, p, x }) => (
        <button key={i} onClick={() => onPin(i)} aria-label={p.name} aria-pressed={i === active}
          className="absolute top-0 w-[26px] h-[32px] -ml-[13px] flex items-center justify-center" style={{ left: x }}>
          <span className={`w-[22px] h-[22px] rounded-full text-[12px] font-bold flex items-center justify-center text-card ${i === active ? 'ring-2 ring-offset-1 ring-ink ring-offset-card' : ''}`} style={{ background: p.color }}>{p.label}</span>
        </button>
      ))}
    </div>
  );
};
