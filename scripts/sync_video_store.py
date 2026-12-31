#!/usr/bin/env python3
"""Sync the published Letterboxd RSS feed once per scheduled run. No scraping."""
import json, os, re, urllib.request, urllib.parse, xml.etree.ElementTree as ET
from pathlib import Path
from html.parser import HTMLParser

FILE = Path(__file__).resolve().parents[1] / 'public/video/catalogue.json'
FEED = 'https://letterboxd.com/naaanda/rss/'
NS = {'letterboxd':'https://letterboxd.com','tmdb':'https://themoviedb.org'}
class Description(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.poster = None
        self.parts = []
    def handle_starttag(self, tag, attrs):
        if tag == 'img' and self.poster is None:
            src = dict(attrs).get('src','')
            host = urllib.parse.urlsplit(src).hostname or ''
            if urllib.parse.urlsplit(src).scheme == 'https' and (host == 'ltrbxd.com' or host.endswith('.ltrbxd.com')):
                self.poster = src
        if tag in ('p','br','div'): self.parts.append('\n')
    def handle_data(self, text): self.parts.append(text)
    def content(self):
        return re.sub(r'\n{3,}', '\n\n', ''.join(self.parts)).strip()
def value(node, tag):
    return (node.findtext(tag, default='', namespaces=NS) or '').strip()
def fetch(url, headers=None):
    req=urllib.request.Request(url, headers={'User-Agent':'AddersVideoStore/1.0 (public RSS reader)',**(headers or {})})
    with urllib.request.urlopen(req, timeout=25) as res:
        return res.read(4_000_001)
def key(f):
    return (f['title'].casefold(), f.get('year'))
def tmdb_metadata(f, token):
    if not token or not f.get('tmdbId'): return {}
    try:
        raw=fetch('https://api.themoviedb.org/3/movie/'+str(int(f['tmdbId'])),{'Authorization':'Bearer '+token})
        m=json.loads(raw)
        result={}
        if m.get('runtime'): result['runtime']=m['runtime']
        if m.get('overview'): result['overview']=m['overview']
        if m.get('poster_path'): result['poster']='https://image.tmdb.org/t/p/w342'+m['poster_path']
        names=[c['name'] for c in m.get('production_countries',[]) if 'name' in c]
        if names: result['country']=names[0]
        return result
    except Exception as exc:
        print('Optional metadata unavailable:',type(exc).__name__)
        return {}
def parse(raw):
    root=ET.fromstring(raw)
    result=[]
    for item in root.findall('./channel/item'):
        title=value(item,'letterboxd:filmTitle')
        date=value(item,'letterboxd:watchedDate')
        if not title or not date: continue
        d={'title':title,'watchedDate':date}
        year=value(item,'letterboxd:filmYear')
        if year.isdigit(): d['year']=int(year)
        rating=value(item,'letterboxd:memberRating')
        if rating:
            try: d['rating']=float(rating)
            except ValueError: pass
        link=value(item,'link')
        if link.startswith('https://letterboxd.com/naaanda/'): d['url']=link
        guid=value(item,'guid')
        if guid: d['id']=guid
        tmdb=value(item,'tmdb:movieId')
        if tmdb.isdigit(): d['tmdbId']=int(tmdb)
        desc=Description();desc.feed(value(item,'description'))
        if desc.poster: d['poster']=desc.poster
        review=desc.content()
        if review and not re.fullmatch(r'Watched on .+\.?',review,flags=re.S): d['review']=review
        result.append(d)
    return result
def main():
    data=json.loads(FILE.read_text())
    original=json.dumps(data,sort_keys=True,ensure_ascii=False)
    raw=fetch(FEED)
    if len(raw)>4_000_000: raise ValueError('Unexpected RSS size')
    entries=parse(raw)
    if not entries:
        print('No film diary entries in RSS; keeping existing data.');return
    diary=data.setdefault('diary',[])
    known={key(f):f for f in data.get('watchlist',[])+diary if f.get('title')}
    existing={(key(f),f.get('watchedDate')):i for i,f in enumerate(diary)}
    token=os.environ.get('TMDB_READ_TOKEN','')
    for f in entries:
        k=key(f);diary_key=(k,f['watchedDate'])
        previous=known.get(k,{})
        # Reuse already-known metadata; only request TMDB for new film IDs.
        for attr in ('runtime','overview','country','moods','poster'):
            if attr in previous and attr not in f:f[attr]=previous[attr]
        if diary_key not in existing and not previous.get('tmdbId') and token:
            f.update(tmdb_metadata(f,token))
        if diary_key in existing:
            i=existing[diary_key];diary[i]={**diary[i],**f}
        else:
            existing[diary_key]=len(diary);diary.append(f)
        known[k]={**previous,**f}
    data['diary']=sorted(diary,key=lambda f:f.get('watchedDate',''),reverse=True)
    # This is a snapshot, so new diary entries can remove known watched films,
    # but additions to the actual watchlist need a fresh export.
    watched_keys={key(f) for f in diary}
    data['watchlist']=[f for f in data.get('watchlist',[]) if key(f) not in watched_keys]
    if json.dumps(data,sort_keys=True,ensure_ascii=False)!=original:
        FILE.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
        print('Catalogue changed.')
    else: print('No catalogue changes.')
if __name__=='__main__':main()
