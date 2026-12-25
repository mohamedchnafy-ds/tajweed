import React, { useEffect, useRef } from 'react';
import { med, pct } from './dsp';
import { LIVE_STEP, Take } from './useTake';

/** La ligne de la voix : la hauteur au fil du temps, avec les sons tenus en zones claires. */
export const VoiceLine: React.FC<{ take: Take; height: number }> = ({ take, height }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const { result, live, audio, seconds, isPlaying } = take;

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const draw = () => {
      const w = cv.clientWidth, h = height, k = window.devicePixelRatio || 1;
      if (!w) return;
      cv.width = Math.round(w * k); cv.height = Math.round(h * k);
      const cx = cv.getContext('2d')!;
      cx.setTransform(k, 0, 0, k, 0, 0);
      const color = getComputedStyle(cv).color, accent = getComputedStyle(cv).borderTopColor;
      const top = 20, area = h - top - 8;
      const fade = (a: number, fn: () => void) => { cx.globalAlpha = a; fn(); cx.globalAlpha = 1; };
      cx.fillStyle = cx.strokeStyle = color;
      fade(0.2, () => { for (let i = 1; i < 5; i++) cx.fillRect(0, top + (area * i) / 5, w, 1); });

      const line = result ? result.semi : live.current, step = result ? 0.01 : LIVE_STEP;
      const voiced = line.filter(v => !Number.isNaN(v));
      if (!voiced.length) return;
      const c = med(voiced), half = Math.max(5, pct(voiced, 0.98) - c, c - pct(voiced, 0.02)) + 1;
      const total = result ? result.dur : Math.max(8, line.length * step);
      const X = (t: number) => (t / total) * w;
      const Y = (p: number) => top + area * (0.5 - Math.max(-half, Math.min(half, p - c)) / (2 * half));

      if (result) {
        cx.font = '13px "Instrument Sans", sans-serif';
        let free = -9;
        for (const q of result.holds) if (q.dur >= 0.6) {
          fade(0.15, () => cx.fillRect(X(q.a), top - 2, X(q.dur), h));
          const label = `${q.dur.toFixed(1).replace('.', ',')} s`, x = Math.min(X(q.a), w - 36);
          if (x > free) { cx.fillText(label, x, 12); free = x + cx.measureText(label).width + 8; }
        }
      }
      cx.lineWidth = 2.6; cx.lineJoin = cx.lineCap = 'round';
      cx.beginPath();
      let up = true;
      line.forEach((v, i) => {
        if (Number.isNaN(v)) { up = true; return; }
        if (up || Math.abs(v - line[i - 1]) > 4) cx.moveTo(X(i * step), Y(v)); else cx.lineTo(X(i * step), Y(v));
        up = false;
      });
      cx.stroke();
      if (result && audio.current?.currentTime) { cx.fillStyle = accent; cx.fillRect(X(audio.current.currentTime), top - 4, 2, h); }
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(cv);
    let raf = 0;
    if (isPlaying) { const tick = () => { draw(); raf = requestAnimationFrame(tick); }; tick(); }
    return () => { ro.disconnect(); cancelAnimationFrame(raf); };
  }, [result, seconds, isPlaying, height, live, audio]);

  return (
    <canvas
      ref={ref}
      role="img"
      aria-label="Ligne de votre voix : la hauteur au fil du temps"
      className={`block w-full text-lapis-ink border-gilt ${result ? 'cursor-pointer' : ''}`}
      style={{ height }}
      onClick={e => {
        if (!result) return;
        const r = e.currentTarget.getBoundingClientRect();
        take.play(((e.clientX - r.left) / r.width) * result.dur);
      }}
    />
  );
};
