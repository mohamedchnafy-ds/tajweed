"""Construit src/coach/quran.json : texte Tanzil et repérage des règles, sourates 1 et 93 à 114.

Usage : build_coach_data.py tajweed.hafs.embeded.txt tajweed.hafs.uthmani-pause-sajdah.json quran.json src/coach/quran.json
  1. github.com/tarekeldeeb/quran-tajweed-embedded (texte Tanzil uthmani + lettres de règle, retirées ici)
  2. github.com/cpfair/quran-tajweed, output/ (CC BY 4.0)
  3. npm quran-json, dist/quran.json : seconde édition, pour vérifier les lettres
S'arrête en erreur si une annotation ou un verset ne concorde pas.
"""
import json,re,sys,unicodedata as u
emb,ann,qj,out=sys.argv[1:5]
T={}
for l in open(emb,encoding='utf-8'):
    p=l.rstrip('\n').split('|')
    if len(p)==3: T[int(p[0]),int(p[1])]=re.sub('[a-z]','',p[2])
A={(x['surah'],x['ayah']):x['annotations'] for x in json.load(open(ann))}
J=json.load(open(qj)); q={(s['id'],v['id']):v['text'] for s in J for v in s['verses']}
V='\u064e\u064f\u0650\u0651\u0652\u064b\u064c\u064d'
OK={'hamzat_wasl':'^ٱ$','lam_shamsiyyah':'^ل$','madd_2':'^[ٰۥۦاويى]ۭ?$','madd_246':'^[يواٰى]$','madd_6':'^(آ|[اٰويى]ٓ|ٰٓ)$','madd_munfasil':'^(آ|[اويىٰۥۦ]+ٓ)$','madd_muttasil':'^(آ|[اويىٰۥۦ]+ٓ)$','ghunnah':'^[نم]ّ','qalqalah':'^[قطبجد]','iqlab':'ب','ikhfa_shafawi':'^مْ? ب','idghaam_shafawi':'^مْ? م','silent':'^[اويى]','ikhfa':'[تثجدذزسشصضطظفقك]','idghaam_ghunnah':'[ينمو]','idghaam_no_ghunnah':'[لر]','idghaam_mutajanisayn':'.','idghaam_mutaqaribayn':'.'}
rasm=lambda t:''.join('ا' if c in 'ٱآأإ' else 'ى' if c in 'يى' else c for c in u.normalize('NFC',t).replace('ٔ','').replace('ا\u0653','ا') if u.category(c)[0]=='L' and c not in 'ـءئؤۥۦ')
PRI=['madd_6','madd_muttasil','madd_munfasil','madd_246','ghunnah','iqlab','ikhfa','ikhfa_shafawi','idghaam_ghunnah','idghaam_shafawi','idghaam_no_ghunnah','idghaam_mutajanisayn','idghaam_mutaqaribayn','qalqalah','madd_2','lam_shamsiyyah','hamzat_wasl','silent']
S=[1]+list(range(93,115)); res=[];bad=0
B=T[1,1]
for s in S:
    ay=[]
    for (ss,n),t in sorted(T.items()):
        if ss!=s: continue
        if rasm(t)!=rasm(q[s,n]) and rasm(q[s,n]) not in rasm(t): print('RASM',s,n,rasm(t),rasm(q[s,n]));bad+=1
        seg=[]
        # Dans la source des annotations, le verset 1 commence par la basmala (sauf Al-Fatiha).
        # 95 et 97 : la basmala y porte une chadda de plus.
        d=len(B)+1+(s in (95,97)) if n==1 and s!=1 else 0
        for a in A[s,n]:
            if d and a['start']<d: continue
            # 93:4 : la hamza est codee sur un signe de plus dans ce texte.
            if (s,n)==(93,4) and a['start']>=7: d=-1
            a={'rule':a['rule'],'start':a['start']-d,'end':a['end']-d}
            x=t[a['start']:a['end']]
            if not re.search(OK[a['rule']],x): print('ANN',s,n,a,repr(x));bad+=1
            seg.append([a['start'],a['end'],a['rule']])
        ay.append([n,t,seg])
    res.append({'n':s,'ar':J[s-1]['name'],'tr':J[s-1]['transliteration'],'v':ay})
print('versets',sum(len(x['v']) for x in res),'anomalies',bad)
if bad: sys.exit(1)
open(out,'w',encoding='utf-8').write(json.dumps(res,ensure_ascii=False,separators=(',',':')).replace('},{','},\n{')+'\n')
