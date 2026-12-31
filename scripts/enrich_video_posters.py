#!/usr/bin/env python3
"""Backfill real posters using TMDB's official API. Does not contact Letterboxd."""
import argparse, json, os, re, time, unicodedata, urllib.error, urllib.parse, urllib.request
from pathlib import Path
FILE=Path(__file__).resolve().parents[1]/'public/video/catalogue.json'
def norm(s):
    return ''.join(c for c in unicodedata.normalize('NFKD',str(s)).casefold() if c.isalnum() and not unicodedata.combining(c))
def key(f): return (norm(f['title']), f.get('year'))
def candidates(f,results):
    accepted=[]
    for r in results:
        media=r.get('media_type')
        if media not in ('movie','tv') or not r.get('poster_path'): continue
        labels=[r.get('title'),r.get('original_title'),r.get('name'),r.get('original_name')]
        if not any(norm(s)==norm(f['title']) for s in labels if s):continue
        date=r.get('release_date') or r.get('first_air_date') or ''
        if not f.get('year') or not date[:4].isdigit():continue
        delta=abs(int(date[:4])-int(f['year']))
        if delta<=1: accepted.append((delta,r))
    if not accepted:return None
    best=min(x[0] for x in accepted)
    matches=[r for d,r in accepted if d==best]
    # Never attach an ambiguous or unrelated poster.
    return matches[0] if len(matches)==1 else None
def search(f,token):
    q=urllib.parse.urlencode({'query':f['title'],'include_adult':'false','language':'en-GB'})
    req=urllib.request.Request('https://api.themoviedb.org/3/search/multi?'+q,headers={'Authorization':'Bearer '+token,'Accept':'application/json','User-Agent':'AddersVideoStore/1.0'})
    with urllib.request.urlopen(req,timeout=20) as r:
        return candidates(f,json.load(r).get('results',[]))
def main():
    p=argparse.ArgumentParser();p.add_argument('--limit',type=int,default=50);p.add_argument('--retry-unmatched',action='store_true');args=p.parse_args()
    token=os.environ.get('TMDB_READ_TOKEN','').strip()
    if not token: print('No TMDB read token; leaving catalogue unchanged.');return
    data=json.loads(FILE.read_text());original=json.dumps(data,sort_keys=True,ensure_ascii=False)
    groups={}
    for f in data.get('watchlist',[])+data.get('watched',[])+data.get('diary',[]):
        groups.setdefault(key(f),[]).append(f)
    fetched=matched=unmatched=0
    for group in groups.values():
        known=next((f for f in group if f.get('poster')),None)
        if known:
            for f in group:
                for k in ('poster','overview','tmdbId','tmdbType','runtime'):
                    if known.get(k) and not f.get(k):f[k]=known[k]
            continue
        if fetched>=max(0,args.limit):continue
        if not args.retry_unmatched and any(f.get('posterLookup')=='unmatched' for f in group):continue
        try:
            result=search(group[0],token);fetched+=1
        except urllib.error.HTTPError as e:
            print('TMDB HTTP',e.code,'— stopping requests; keeping completed matches.')
            break
        except (urllib.error.URLError,TimeoutError,ValueError) as e:
            print('Metadata service unavailable; keeping completed matches.');break
        if result:
            matched+=1
            for f in group:
                f['poster']='https://image.tmdb.org/t/p/w500'+result['poster_path']
                f['tmdbId']=result['id'];f['tmdbType']=result['media_type']
                f.pop('posterLookup',None)
                if result.get('overview') and not f.get('overview'):f['overview']=result['overview']
        else:
            unmatched+=1
            for f in group:f['posterLookup']='unmatched'
        time.sleep(.22)
    if json.dumps(data,sort_keys=True,ensure_ascii=False)!=original:
        FILE.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n')
    print(f'{fetched} metadata lookups; {matched} matched; {unmatched} unmatched.')
if __name__=='__main__':main()
