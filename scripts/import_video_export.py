#!/usr/bin/env python3
"""Import films from a Letterboxd export; never copy private profile/account CSVs."""
import csv, io, json, sys, zipfile, re
from pathlib import Path
from urllib.parse import urlsplit
CATALOGUE = Path(__file__).resolve().parents[1] / 'public/video/catalogue.json'

def read(z, name):
    if name not in z.namelist(): return []
    with z.open(name) as raw:
        return list(csv.DictReader(io.TextIOWrapper(raw,encoding='utf-8-sig')))

def key(f): return (f['title'].casefold(), f.get('year'))
def film(row):
    f={'title':row['Name']}
    if row.get('Year','').isdigit(): f['year']=int(row['Year'])
    url=row.get('Letterboxd URI','')
    u=urlsplit(url)
    if u.scheme=='https' and u.hostname in ('boxd.it','letterboxd.com'): f['url']=url
    return f

def rating(row):
    try:
        r=float(row.get('Rating',''))
        if 0.5<=r<=5: return r
    except ValueError: pass
    return None

def main():
    if len(sys.argv)!=2: raise SystemExit('Usage: python scripts/import_video_export.py <export.zip>')
    old=json.loads(CATALOGUE.read_text())
    old_films=old.get('watchlist',[])+old.get('watched',[])+old.get('diary',[])
    metadata={}
    for f in old_films:
        metadata.setdefault(key(f),{}).update({k:f[k] for k in ('runtime','moods','country','overview','poster','tmdbId') if k in f})
    def enrich(f):
        k=key(f)
        m=metadata.get(k) or metadata.get((k[0],None),{})
        return {**f,**m}
    with zipfile.ZipFile(sys.argv[1]) as z:
        watchlist=[enrich(film(r)) for r in reversed(read(z,'watchlist.csv'))]
        ratings={}
        for r in read(z,'ratings.csv'):
            f=film(r);v=rating(r)
            if v is not None: ratings[key(f)]=v
        watched=[]
        for r in reversed(read(z,'watched.csv')):
            f=enrich(film(r))
            if key(f) in ratings: f['rating']=ratings[key(f)]
            watched.append(f)
        diary={}
        for r in read(z,'diary.csv'):
            f=enrich(film(r));v=rating(r)
            if v is not None: f['rating']=v
            date=r.get('Watched Date') or r.get('Date')
            if not date: continue
            f['watchedDate']=date
            diary[(key(f),date)]=f
        for r in read(z,'reviews.csv'):
            f=film(r);date=r.get('Watched Date') or r.get('Date')
            if not date: continue
            k=(key(f),date)
            review=(r.get('Review') or '').strip()
            if k not in diary: diary[k]={**enrich(f),'watchedDate':date}
            # Only public film review text; never profile data, comments or tags.
            if review: diary[k]['review']=review
        for f in old.get('diary',[]):
            k=(key(f),f.get('watchedDate'))
            diary[k]={**diary.get(k,{}),**f}
    # Authoritative exported ratings are current; diary ratings can differ on a rewatch.
    old.update(watchlist=watchlist,watched=watched,diary=sorted(diary.values(),key=lambda f:f.get('watchedDate',''),reverse=True),
               watchlistSource='Letterboxd export · 31 Dec 2026',diarySource='Letterboxd export + public RSS')
    CATALOGUE.write_text(json.dumps(old,ensure_ascii=False,separators=(',',':'))+'\n')
    print(len(watchlist),'watchlist;',len(watched),'watched;',len(ratings),'ratings;',len(diary),'diary entries')
if __name__=='__main__':main()
