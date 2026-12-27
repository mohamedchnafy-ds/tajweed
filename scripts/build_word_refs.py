"""Construit src/coach/words/refs.json : ce que l'on doit entendre, mot par mot, pour chaque sourate du coach.

Usage : build_word_refs.py imam.py src/coach/quran.json src/coach/words/refs.json
  1. imam.py : https://huggingface.co/Hisnlabs/tajweed-v2 (Apache-2.0)
  2. pip install quran-transcript==0.6.4 levenshtein
     Attention : à partir de quran-transcript 0.7.1, la qalqala et les madds disparaissent sans aucune erreur.

Chaque mot a quatre formes, selon que l'on enchaîne ou que l'on s'arrête :
  0 enchaîné des deux côtés, 1 arrêt après le mot, 2 départ sur le mot, 3 mot seul.
Une forme : [écriture phonétique, [[règle, début, fin, mot concerné (0 ou -1)], ...]].
S'arrête en erreur si les formes mises bout à bout ne redonnent pas la phonétique du passage entier.
"""
import importlib.util, json, os, random, sys

KINDS = {'qalqalah': 'q', 'ghunnah': 'g', 'idgham_ghunnah': 'd', 'idgham': 'l', 'ikhfa': 'k', 'iqlab': 'b', 'shadda': 'h'}
# n : madd naturel, l'étalon de durée ; s, t, z : munfasil, muttasil, lâzim. a : madd de l'arrêt, 2, 4 ou 6 temps au choix.
MADDS = {'NormalMaddRule': 'n', 'MonfaselMaddRule': 's', 'MottaselMaddRule': 't', 'MottaselMaddPauseRule': 't', 'LazemMaddRule': 'z', 'AaredMaddRule': 'a'}
THROAT = 'ءهعحغخ'
code = lambda u: MADDS.get(u.rule) if u.kind == 'madd' else KINDS.get(u.kind)


def load_imam(path):
    spec = importlib.util.spec_from_file_location('imam', path)
    m = importlib.util.module_from_spec(spec); sys.modules['imam'] = m; spec.loader.exec_module(m)
    return m


def rules(r):
    """Toutes les règles repérées ; i : izhâr, un noûn sans voyelle devant une lettre de la gorge."""
    out = [[code(u), u.s, u.e, u.word] for u in r.units if code(u)]
    for i, c in enumerate(r.phonemes[:-1]):
        if c == 'ن' and r.phonemes[i + 1] in THROAT:
            out.append(['i', i, i + 1, next(k for k, (a, b) in enumerate(r.spans) if a <= i < b)])
    # e : lettre qui doit sonner lourd ; f : râ' qui doit rester léger.
    at = 0
    for s in r.sifat:
        a, at = at, at + len(s.phonemes)
        if r.phonemes[a:at] != s.phonemes: sys.exit('sifat décalées')
        heavy = s.tafkheem_or_taqeeq != 'moraqaq'
        if s.phonemes[0] in 'رخصضغطقظ' and (heavy or s.phonemes[0] == 'ر'):
            out.append(['e' if heavy else 'f', a, at, next(k for k, (x, y) in enumerate(r.spans) if x <= a < y)])
    return sorted(out, key=lambda x: x[1:3])


def form(imam, words, a, w, b):
    """Le mot w tel qu'il sonne dans words[a:b] récité d'un souffle."""
    r = imam.expected(words[a:b]); k = w - a
    s = r.spans[k][0] if k else 0
    e = r.spans[k + 1][0] if k + 1 < b - a else len(r.phonemes)
    units = [[c, a - s, z - s, o - k] for c, a, z, o in rules(r) if s <= a < e]
    return [r.phonemes[s:e], units]


def forms(imam, words):
    n, out = len(words), []
    for w in range(n):
        p, q = max(0, w - 1), min(n, w + 2)
        out.append([form(imam, words, p, w, q) if 0 < w < n - 1 else None, form(imam, words, p, w, w + 1) if w else None,
                    form(imam, words, w, w, q) if w < n - 1 else None, form(imam, words, w, w, w + 1)])
    return out


def join(fs, a, b):
    """Phonétique et règles de words[a:b], reconstruites à partir des formes."""
    ph, units = '', []
    for w in range(a, b):
        f = fs[w][(2 if w == a else 0) + (1 if w == b - 1 else 0)]
        units += [(k, s + len(ph), e + len(ph), w - a + o) for k, s, e, o in f[1]]
        ph += f[0]
    return ph, units


def check(imam, words, fs, ranges):
    bad = 0
    for a, b in ranges:
        r = imam.expected(words[a:b]); ph, units = join(fs, a, b)
        want = [tuple(x) for x in rules(r)]
        if ph != r.phonemes or sorted(units) != sorted(want):
            bad += 1; print('ÉCART', words[a:b], ph, r.phonemes, set(units) ^ set(want))
    return bad


def main():
    from quran_transcript import Aya
    imam_py, quran, out = sys.argv[1:4]
    imam = load_imam(imam_py); random.seed(1); res, bad = {}, 0
    probe = imam.expected(Aya(112, 1).get().uthmani.split(' '))
    if not any(u.kind == 'qalqalah' for u in probe.units): sys.exit('quran-transcript ne repère plus la qalqala : installer la version 0.6.4')
    for s in json.load(open(quran, encoding='utf-8')):
        words, lens = [], []
        for n, text, _ in s['v']:
            w = Aya(s['n'], n).get().uthmani.split(' ')
            if len(w) != len(text.split(' ')): sys.exit(f"{s['n']}:{n} : nombre de mots différent")
            words += w; lens.append(len(w))
        fs = forms(imam, words)
        ranges, at = [], 0
        for k in lens: ranges.append((at, at + k)); at += k
        for _ in range(25):
            a = random.randrange(len(words)); ranges.append((a, min(len(words), a + random.randint(1, 14))))
        bad += check(imam, words, fs, ranges)
        res[s['n']] = fs
    if bad: sys.exit(f'{bad} écarts')
    with open(out, 'w', encoding='utf-8') as f:
        f.write('{' + ',\n'.join(f'"{k}":' + json.dumps(v, ensure_ascii=False, separators=(',', ':')) for k, v in res.items()) + '}\n')
    print('sourates', len(res), 'octets', os.path.getsize(out))


if __name__ == '__main__': main()
