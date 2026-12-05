import re, json, sys, unicodedata
src = open('/mnt/project-files/claude/vorlagen.md').read()
CAT = {'Küche':'kitchen','Putzen':'cleaning','Aufräumen':'tidying','Wäsche':'laundry','Einkauf und Vorrat':'shopping',
 'Abfall und Recycling (Schweiz)':'waste','Kinder':'children','Auto und Velo':'vehicle','Haus und Technik':'house',
 'Heizen (Holz/Cheminée)':'heating','Garten, Balkon und Aussen':'garden','Haustiere':'pets','Admin und Finanzen':'planning','Familie und Soziales':'family'}
MON = {'Jan':1,'Feb':2,'März':3,'April':4,'Mai':5,'Juni':6,'Juli':7,'Aug':8,'Sept':9,'Okt':10,'Nov':11,'Dez':12}
def months(s):
    found=[]
    for k,v in MON.items():
        if re.search(k, s): found.append(v)
    return sorted(set(found))
def rng(a,b):
    return [((a-1+i)%12)+1 for i in range(((b-a)%12)+1)]
COND = {'Geschirrspüler':['dishwasher'],'Kinder':['kids'],'Haus':['house'],'Tumbler':['dryer'],'Wohnung':['apartment'],'Baby':['baby'],
 'Schulkind':['school'],'Kinder + Auto':['kids','car'],'Auto':['car'],'Velo':['bike'],'Haus + Eigentum':['house','owner'],'Holzheizung':['wood'],
 'Garten':['garden'],'Garten/Balkon':['garden|balcony'],'Pool':['pool'],'Hund':['dog'],'Tier':['pet'],'Katze':['cat'],'Hund/Katze':['dog|cat'],'':[]}
def freq(f):
    f=f.strip()
    season=None
    if f.startswith('B'): return None
    m=re.match(r'^(T/2T|T|W|2W|M|Q|H|J|S|alle 5 J)\b\s*(.*)$', f)
    code, rest = m.group(1), m.group(2)
    unit,every={'T':('day',1),'T/2T':('day',2),'W':('week',1),'2W':('week',2),'M':('month',1),'Q':('month',3),'H':('month',6),'J':('month',12),'S':('month',12),'alle 5 J':('month',60)}[code]
    r=rest.strip('() ')
    if 'Heizsaison' in r: season=[10,11,12,1,2,3,4]
    elif 'Sommer' in r: season={'day':[6,7,8],'week':[6,7,8],'month':[5,6,7,8,9]}[unit]
    elif 'Frühling, Herbst' in r: season=[4,10]
    elif '–' in r:
        a,b=r.split('–'); season=rng(months(a)[0],months(b)[0])
    elif r:
        season=months(r)
    if code=='S' and season and len(season)==2: every=6
    return unit,every,season
def slug(t):
    s=unicodedata.normalize('NFKD',t.lower().replace('ä','ae').replace('ö','oe').replace('ü','ue')).encode('ascii','ignore').decode()
    return re.sub(r'[^a-z0-9]+','-',s).strip('-')[:40]
out=[]; cat=None; ids=set()
for line in src.splitlines():
    h=re.match(r'^## (.+)$', line)
    if h: cat=CAT.get(h.group(1).strip()); continue
    if not cat or not line.startswith('|') or line.startswith('|---') or line.startswith('| Ämtli'): continue
    cells=[c.strip() for c in line.strip('|').split('|')]
    title,f,eff,cond=cells
    fr=freq(f)
    conds=COND[cond]
    if title=='Abwaschen von Hand': conds=['!dishwasher']
    i=slug(title)
    while i in ids: i+='-2'
    ids.add(i)
    t={'id':i,'title':title,'category':cat,'effort':{'1':'s','2':'m','3':'l'}[eff]}
    if fr: t['repeat_unit'],t['repeat_every']=fr[0],fr[1]; 
    else: t['repeat_unit'],t['repeat_every']='none',1
    if fr and fr[2]: t['season']=fr[2]
    if not fr: t['onDemand']=True
    if conds: t['when']=conds
    out.append(t)
print(len(out), sum(1 for t in out if t.get('onDemand')), file=sys.stderr)
lines=['// Erzeugt aus /mnt/project-files/claude/vorlagen.md (Stand 2026-12-05) mit scripts/gen-library.py. Nicht von Hand ändern.',"import type { LibraryTemplate } from './library';",'','export const LIBRARY: LibraryTemplate[] = [']
for t in out:
    lines.append('  '+json.dumps(t,ensure_ascii=False).replace('"id"','id').replace('"title"','title').replace('"category"','category').replace('"effort"','effort').replace('"repeat_unit"','repeat_unit').replace('"repeat_every"','repeat_every').replace('"season"','season').replace('"onDemand"','onDemand').replace('"when"','when').replace('"',"'")+',')
lines.append('];')
open(sys.argv[1] if len(sys.argv) > 1 else 'apps/mobile/src/lib/library-data.ts','w').write('\n'.join(lines)+'\n')
