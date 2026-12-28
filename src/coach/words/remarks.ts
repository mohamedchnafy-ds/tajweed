import type { Word } from '../text';
import type { Check, Kind } from './align';

/** Règles de l'app auxquelles chaque contrôle peut correspondre ; la première présente dans le mot est affichée. */
export const KIND_RULES: Partial<Record<Kind, string[]>> = {
  q: ['qalqalah'], g: ['ghunnah', 'idghaam_shafawi', 'ikhfa_shafawi'], d: ['idghaam_ghunnah', 'idghaam_shafawi'],
  l: ['idghaam_no_ghunnah'], k: ['ikhfa'], b: ['iqlab', 'ikhfa_shafawi'],
  s: ['madd_munfasil'], t: ['madd_muttasil'], z: ['madd_6'], n: ['madd_2'],
};
/** Contrôles qui se trompent plus souvent, ou jamais éprouvés sur de vraies fautes : à réécouter, pas des fautes certaines. */
const EAR: Partial<Record<Kind, { name: string; min: number }>> = {
  h: { name: 'Chadda', min: 0.6 }, i: { name: 'Izhâr', min: 0.3 }, c: { name: 'Lettre', min: 0.9 }, v: { name: 'Voyelle', min: 0.9 },
  e: { name: 'Lettre emphatique', min: 0.3 }, f: { name: "Râ' léger", min: 0.3 }, a: { name: "Madd de l'arrêt", min: 0.3 },
};
export const KIND_ORDER: Kind[] = ['z', 't', 's', 'n', 'g', 'q', 'd', 'l', 'b', 'k'];

/** La règle de l'app à montrer pour ce contrôle : d'abord celle du mot, sinon celle du mot suivant (l'idghâm se joue entre deux mots). */
export function ruleFor(kind: Kind, word?: Word, next?: Word): string | null {
  const rules = KIND_RULES[kind];
  return rules ? rules.find(r => word?.rules.includes(r)) ?? rules.find(r => next?.rules.includes(r)) ?? rules[0] : null;
}

export const isFault = (c: Check) => c.ok === false && !EAR[c.kind];
export const isDoubt = (c: Check) => { const e = EAR[c.kind]; return !!e && c.ok === false && (c.prob ?? 0) >= e.min; };
export const doubtName = (c: Pick<Check, 'kind'>) => EAR[c.kind]?.name ?? '';
/** Longueur approchée des madds de l'arrêt, dans l'ordre du passage : 2, 4 ou 6 temps. */
export const stopMadds = (cs: Check[]) => cs.filter(c => c.kind === 'a' && c.ok !== null && c.ratio).map(c => (c.ratio! < 1.8 ? 2 : c.ratio! < 3.5 ? 4 : 6));
/** Madd impossible à mesurer, faute d'assez de madds naturels dans la prise. */
export const isUnmeasured = (c: Check) => 'stz'.includes(c.kind) && Number.isNaN(c.ratio);

const VOWEL: Record<string, string> = { '\u064e': 'une fatha (a)', '\u064f': 'une damma (ou)', '\u0650': 'une kasra (i)' };
const TARGET: Partial<Record<Kind, string>> = { s: '4 ou 5 temps', t: '4 ou 5 temps', z: '6 temps' };

/** Temps approchés d'un madd jugé trop court : jamais un nombre qui serait déjà dans la cible. */
export const shortBeats = (c: Pick<Check, 'kind' | 'ratio'>) => Math.min(c.kind === 'z' ? 5 : 3, Math.max(1, Math.round((c.ratio ?? 1) * 2)));

/** Ce que le coach a entendu, puis ce qu'il faut faire. */
export function remark(c: Pick<Check, 'kind' | 'fault' | 'letter' | 'ratio' | 'got'>): { heard: string; fix: string } {
  if (TARGET[c.kind]) {
    return { heard: `Vous avez tenu environ ${shortBeats(c)} temps, au lieu de ${TARGET[c.kind]}.`, fix: 'Gardez la voyelle ouverte et comptez les temps avant de passer au son suivant.' };
  }
  switch (c.kind) {
    case 'n': return { heard: 'Cette voyelle longue est bien plus brève que les autres de votre récitation.', fix: 'Donnez-lui ses deux temps, comme aux autres.' };
    case 'q': return { heard: "Je n'entends pas le rebond de la lettre.", fix: "Fermez bien la lettre, puis relâchez-la d'un coup, sans ajouter de voyelle." };
    case 'g': return { heard: 'La résonance du nez est trop courte.', fix: 'Gardez la lettre fermée et laissez sonner le nez deux temps.' };
    case 'b': return { heard: "Je n'entends pas le mîm caché.", fix: 'Joignez les lèvres sans les serrer et laissez sonner le nez deux temps.' };
    case 'k': return c.fault === 'clear'
      ? { heard: "J'entends un « n » franc.", fix: 'Cachez-le : la langue ne touche pas le palais, seul le nez résonne.' }
      : { heard: 'La résonance du nez est trop courte.', fix: 'Laissez sonner le nez deux temps avant la lettre suivante.' };
    case 'd': case 'l': return c.fault === 'clear'
      ? { heard: "J'entends encore le noûn.", fix: 'Oubliez le « n » et passez directement à la lettre suivante, doublée.' }
      : { heard: 'La résonance du nez est trop courte.', fix: 'Tenez la lettre avec le nez, deux temps.' };
    case 'h': return { heard: 'La lettre doublée semble simple.', fix: 'Appuyez dessus : fermez, marquez, puis ouvrez.' };
    case 'i': return { heard: 'Le noûn semble caché devant une lettre de la gorge.', fix: 'Prononcez un « n » net, sans le prolonger dans le nez.' };
    case 'e': return { heard: `${c.letter} semble trop léger.`, fix: "Remontez l'arrière de la langue et laissez le son emplir la bouche, sans arrondir les lèvres." };
    case 'f': return { heard: "Ce râ' semble trop lourd.", fix: "Gardez l'arrière de la langue bas : ce râ' reste fin." };
    case 'a': return { heard: "La voyelle avant l'arrêt semble avalée.", fix: 'Tenez-la au moins deux temps, puis arrêtez-vous nettement sur la dernière lettre.' };
    case 'v': return { heard: `Je crois entendre ${VOWEL[c.got ?? '']} au lieu d'${VOWEL[c.letter]}.`, fix: 'Réécoutez la voyelle, puis comparez avec Al-Husary.' };
    default: return { heard: `Je crois entendre ${c.got} au lieu de ${c.letter}.`, fix: 'Réécoutez la lettre, puis comparez avec Al-Husary.' };
  }
}
