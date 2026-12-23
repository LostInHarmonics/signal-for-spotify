"""Packs the genre analysis and its notes into the small file the Lab page reads.  usage: fingerprint.py <results.json> <notes.json> <out.json>"""
import json,sys
R=json.load(open(sys.argv[1])); N=json.load(open(sys.argv[2])); n=lambda v:f'{v:,}'
top=lambda r:', '.join(x.rsplit(' ',1)[0] for x in r['top']); kn=lambda r:f"{n(r['known'])} of {n(r['of'])}"
def T(k,cols): return dict(cols=[c for c,_ in cols],rows=[[str(f(r)) for _,f in cols] for r in R[k]])
S=[]
def sec(k,**x): S.append(dict(title=N[k]['title'],text=N[k].get('text',[]),note=N[k].get('note',''),**x))
g=('Genre',lambda r:r['genre']); led=('Led by',top)
S.append(dict(title='Your fingerprint',text=N['fingerprint'],note='')); S.append(dict(title='Genre families',text=[],note=N['family_note'],bars=[[' / '.join(f['genres'][:2]),f['pct']] for f in R['families']]))
sec('coverage',bars=[['Most popular 10%' if i==0 else 'Most obscure 10%' if i==9 else f'{i*10}–{i*10+10}%',v] for i,v in enumerate(R['cov_by_rank'][0])]); sec('artists',bars=[[a,p] for a,_,p in R['artist']['top']])
sec('share',table=T('share',[g,('Share',lambda r:f"{r['pct']}%"),led])); sec('obscure',table=T('obscure',[g,('You know',kn),led])); sec('diverse',table=T('diverse',[g,('Effective artists',lambda r:r['eff']),led])); sec('dominated',table=T('dominated',[g,('HHI',lambda r:n(r['hhi'])),led]))
ex=[g,('You know',lambda r:r['known']),('Expected',lambda r:r['expect'])]; sec('over',table=T('over',ex)); sec('under',table=T('under',ex)); sec('links',items=N['links']['items']); sec('methods',items=N['methods']['items'])
json.dump(dict(sub=N['sub'],tiles=N['tiles'],sections=S),open(sys.argv[3],'w'),ensure_ascii=False)
