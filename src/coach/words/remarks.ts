import type { Check, Kind } from './align';

/** Règles de l'app auxquelles chaque contrôle peut correspondre ; la première présente dans le mot est affichée. */
export const KIND_RULES: Record<Kind, string[]> = {
  q: ['qalqalah'], g: ['ghunnah', 'idghaam_shafawi', 'ikhfa_shafawi'], d: ['idghaam_ghunnah', 'idghaam_shafawi'],
  l: ['idghaam_no_ghunnah'], k: ['ikhfa'], b: ['iqlab', 'ikhfa_shafawi'],
};
export const KIND_ORDER: Kind[] = ['q', 'g', 'd', 'l', 'b', 'k'];

export function remark(c: Check): string {
  if (c.kind === 'q') return "Je n'entends pas le rebond. Fermez bien la lettre, puis relâchez-la d'un coup.";
  if (c.kind === 'g') return 'La ghunna semble courte. Laissez sonner le nez deux temps.';
  if (c.kind === 'b') return "Je n'entends pas le mîm caché. Joignez les lèvres sans les serrer et laissez sonner le nez.";
  if (c.kind === 'k') return c.fault === 'clear'
    ? "J'entends un « n » franc. Cachez-le : la langue ne touche pas le palais, seul le nez résonne."
    : "L'ikhfâ' semble court. Laissez sonner le nez deux temps.";
  if (c.fault === 'clear') return "J'entends encore le noûn. Fondez-le dans la lettre qui suit.";
  return "La résonance de l'idghâm semble courte. Tenez la lettre avec le nez, deux temps.";
}
