import { Analysis } from './dsp';
import { Drill } from './rules';

export const fr = (v: number, d = 1) => v.toFixed(d).replace('.', ',');
const signed = (v: number) => (v < 0 ? '−' : '+') + fr(Math.abs(v));

export interface Stat { label: string; value: string; note: string }
export interface Feedback { title: string; advice: string; stats: Stat[]; value?: number; note?: string }

export function soundWarning(r: Analysis): string | null {
  if (r.clip > 0.002) return "Le son sature : reculez le téléphone d'une longueur de main, les mesures seront plus justes.";
  // Une note tenue sans silence n'a pas de plancher de bruit mesurable.
  if (r.snr < 10 && r.voicedSec < r.dur * 0.6) return 'Il y a beaucoup de bruit autour de votre voix : les mesures sont moins sûres.';
  return null;
}

export function passageFeedback(r: Analysis): Feedback & { drill: string; breath: number } {
  const breath = Math.max(...r.phrases.map(p => p.dur)), several = r.phrases.length > 1;
  const drift = several && !Number.isNaN(r.drift) ? r.drift : 0, long = r.holds.filter(h => h.dur >= 0.8);
  const title = several && Math.abs(drift) < 1 ? 'Vous avez gardé votre note de base du début à la fin.'
    : r.wobble < 25 ? 'Vos notes tenues sont stables.'
    : r.range >= 6 ? "Votre voix voyage : la mélodie a de l'ampleur."
    : `Vous avez tenu ${fr(breath)} secondes d'un seul souffle.`;

  let advice = 'Votre voix est posée. Pour l\'embellir encore, gagnez en souplesse entre le grave et l\'aigu.', drill = 'glisse';
  if (Math.abs(drift) >= 2) {
    advice = `Votre voix a ${drift > 0 ? 'monté' : 'descendu'} de ${fr(Math.abs(drift))} demi-tons entre la première et la dernière phrase. ${drift > 0 ? "Souvent, c'est la gorge qui se serre." : "Souvent, c'est le souffle qui s'épuise."} Si ce n'était pas voulu, travaillez la note d'ancrage.`;
    drill = 'ancre';
  } else if (r.wobble > 32) {
    advice = "Vos notes tenues bougent un peu. Un vibrato volontaire compte aussi dans cette mesure : réécoutez, et si c'est un tremblement, travaillez la note droite.";
    drill = 'tenue';
  } else if (breath < 5) {
    advice = 'Vos phrases sont courtes. Avec un souffle plus long, vous pourrez tenir les madds sans vous presser.';
    drill = 'souffle';
  }

  const stats: Stat[] = [
    { label: 'Souffle le plus long', value: `${fr(breath)} s`, note: several ? `${r.phrases.length} phrases séparées par un silence` : 'une seule phrase' },
    { label: 'Étendue de la mélodie', value: `${fr(r.range)} demi-tons`, note: "du plus grave au plus aigu" },
  ];
  if (several) stats.push({ label: 'Dérive', value: `${signed(drift)} demi-ton${Math.abs(drift) >= 2 ? 's' : ''}`, note: 'de la première à la dernière phrase' });
  if (!Number.isNaN(r.wobble)) stats.push({ label: 'Tremblement des notes tenues', value: `${Math.round(r.wobble)} cents`, note: 'sous 25, la note sonne stable' });
  stats.push({
    label: 'Sons tenus', value: String(long.length),
    note: long.length ? `de ${fr(Math.min(...long.map(h => h.dur)))} à ${fr(Math.max(...long.map(h => h.dur)))} s, zones claires sur la ligne` : 'aucun au-dessus de 0,8 s',
  });
  return { title, advice, stats, drill, breath };
}

/** Durée d'un madd ou d'une ghunna, comptée au tempo choisi par l'élève. */
function durationFeedback(r: Analysis, d: Drill, beat: number): Feedback {
  const lo = d.lo!, hi = d.hi!, start = r.phrases[0].a;
  const found = d.pick === 'start' ? r.holds.filter(h => h.a < start + 0.8)
    : d.pick === 'long1' ? r.holds.filter(h => h.dur >= 0.8).slice(0, 1) : r.holds;
  if (!found.length) return { title: "Je n'ai pas trouvé de son tenu.", advice: 'Allongez franchement le son coloré, puis recommencez.', stats: [] };
  const h = found.reduce((a, b) => (b.dur > a.dur ? b : a));
  const sec = h.dur + 0.08; // l'attaque et la fin du son échappent à la détection
  const n = sec / beat, over = d.pick === 'start' ? 0.9 : 0.6; // ghunna : la voyelle d'attaque est comprise
  const short = n < lo - 0.6, long = n > hi + over, target = lo === hi ? `${lo} temps` : `${lo} à ${hi} temps`;
  return {
    title: `${short ? 'Trop court à votre tempo' : long ? 'Trop long à votre tempo' : 'Dans la cible'} : ${fr(n)} temps`,
    advice: short ? 'Laissez passer un battement de plus avant de quitter le son.'
      : long ? 'Quittez le son plus tôt, ou ralentissez votre tempo si vous récitez lentement.'
      : 'Refaites-le deux fois : la beauté vient de la régularité.',
    stats: [
      { label: 'Durée du son', value: `${fr(sec, 2)} s`, note: `commence à ${fr(h.a)} s` },
      { label: 'Cible', value: target, note: `soit ${fr(lo * beat)}${lo === hi ? '' : ` à ${fr(hi * beat)}`} s à votre tempo` },
    ],
    value: n,
    note: `Mesuré : le son tenu ${d.pick === 'start' ? 'du début' : d.pick === 'long1' ? 'long qui arrive en premier' : 'le plus long'}, à environ deux dixièmes de seconde près. Les lettres et leur point de sortie ne sont pas vérifiés.`,
  };
}

export function drillFeedback(r: Analysis, d: Drill, beat: number): Feedback {
  if (d.ear) return {
    title: 'À vous de juger ce rebond',
    advice: "Touchez «\u00a0Au ralenti\u00a0» : la dernière seconde passe deux fois plus lentement. La lettre doit se fermer nettement, puis rebondir, sans vraie voyelle ajoutée.",
    stats: [], note: "La détection automatique du rebond se trompait trop souvent aux essais. L'oreille reste plus sûre.",
  };
  if (d.pick) return durationFeedback(r, d, beat);
  if (d.id === 'glisse') {
    let breaks = 0;
    for (let i = 3; i < r.semi.length; i++) if (Math.abs(r.semi[i] - r.semi[i - 3]) > 2.5) { breaks++; i += 15; }
    return {
      title: breaks ? `${breaks} cassure${breaks > 1 ? 's' : ''} dans la glissade` : 'Une glissade sans cassure',
      advice: breaks ? 'Repérez-la sur la ligne, puis repassez à cet endroit deux fois plus lentement et moins fort.' : 'Gardez cette douceur et gagnez un demi-ton à la fois.',
      stats: [{ label: 'Étendue', value: `${fr(r.range)} demi-tons`, note: 'douze font une octave' }], value: r.range,
    };
  }
  if (d.id === 'ancre') {
    const notes = r.phrases.map(p => p.semi).filter(v => !Number.isNaN(v));
    if (notes.length < 2) return { title: "Je n'entends qu'une seule note.", advice: "Laissez un vrai silence d'une seconde entre les reprises.", stats: [] };
    const gap = Math.max(...notes) - Math.min(...notes);
    return {
      title: gap < 0.5 ? 'Vous retrouvez votre note' : gap < 1.2 ? 'Vous passez tout près de votre note' : 'Votre note se déplace',
      advice: gap < 0.5 ? "Allongez le silence à trois secondes pour corser l'exercice." : 'Fredonnez la note bouche fermée pendant le silence, puis rouvrez.',
      stats: [{ label: 'Écart entre les reprises', value: `${fr(gap, 2)} demi-ton`, note: `${notes.length} reprises ; sous 0,5, l'oreille entend la même note` }], value: gap,
    };
  }
  const h = r.holds.length ? r.holds.reduce((a, b) => (b.dur > a.dur ? b : a)) : null;
  if (!h || h.dur < 1.5) return { title: "Je n'ai pas trouvé de note assez longue.", advice: 'Tenez un seul «\u00a0â\u00a0», sans changer la bouche, au moins trois secondes.', stats: [] };
  const held: Stat = { label: 'Durée tenue', value: `${fr(h.dur)} s`, note: 'le plus long son tenu' };
  if (d.id === 'tenue') return {
    title: h.wob < 12 ? 'Une note très stable' : h.wob < 25 ? 'Une note stable' : 'La note tremble un peu',
    advice: h.wob < 25 ? 'Tenez-la deux secondes de plus, ou un ton plus bas.' : "Baissez le volume d'un cran, détendez la mâchoire et recommencez plus grave. Un vibrato voulu augmente aussi ce chiffre.",
    stats: [{ label: 'Tremblement', value: `${Math.round(h.wob)} cents`, note: 'cent cents font un demi-ton' }, held, { label: 'Variation du volume', value: `${fr(h.lvl)} dB`, note: "plus c'est bas, plus le souffle est régulier" }],
    value: h.wob,
  };
  const holds = h.slope > -3;
  return {
    title: holds ? "Votre souffle tient jusqu'au bout" : "La fin s'éteint",
    advice: holds ? 'Ajoutez une seconde à la prochaine prise, sans forcer.' : "Partez un peu moins fort : vous garderez de l'air pour la fin.",
    stats: [held, { label: 'Volume à la fin', value: `${signed(h.slope)} dB`, note: 'par rapport au début' }], value: h.dur,
  };
}
