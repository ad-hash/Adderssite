'use strict';
const $=s=>document.querySelector(s),root=document.documentElement;
const THEMES=['fire','water','grass','electric'],HUES=['#8e4034','#275c70','#54704a','#634e76','#8b5a32','#374664','#8b4b69','#486864','#615237','#754b3b'];
function localGet(k){try{return localStorage.getItem(k)}catch{return null}}
function localSet(k,v){try{localStorage.setItem(k,v)}catch{}}
function applyTheme(){root.dataset.theme=localGet('adders-theme')||'fire';root.dataset.mode=localGet('adders-mode')||'light';root.dataset.bg=localGet('adders-bg')||'paper';$('#mode').setAttribute('aria-pressed',String(root.dataset.mode==='dark'))}
applyTheme();
$('#accent').onclick=()=>{localSet('adders-theme',THEMES[(THEMES.indexOf(root.dataset.theme)+1)%THEMES.length]);applyTheme()};
$('#mode').onclick=()=>{localSet('adders-mode',root.dataset.mode==='dark'?'light':'dark');applyTheme()};

const normalize=s=>String(s||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
const filmKey=f=>normalize(f.title)+'|'+(f.year||'');
function element(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e}
function filmUrl(f){if(f.url){try{const u=new URL(f.url);if(u.protocol==='https:'&&['letterboxd.com','boxd.it'].includes(u.hostname))return u.href}catch{}}return 'https://letterboxd.com/search/'+encodeURIComponent(f.title)+'/'}
function dedupe(list){const films=new Map();for(const f of list){if(!f.title)continue;const k=filmKey(f);films.set(k,{...films.get(k),...f})}return [...films.values()]}
let watchlist=[],watched=[],recent=[],favourites=[],all=[],source='watchlist',busy=false,previous=[],searchLimit=48;
function posterUrl(f){try{const u=new URL(f.poster);if(u.protocol==='https:'&&(/(^|\.)ltrbxd\.com$/.test(u.hostname)||u.hostname==='image.tmdb.org'))return u.href}catch{}return ''}
function hasPoster(f){return Boolean(posterUrl(f))}
function makeCover(f,sharp=false){
 const cover=element('div','cover'),src=posterUrl(f);
 if(!src){cover.classList.add('failed');return cover}
 const img=element('img');img.alt=f.title+' poster';img.loading=sharp?'eager':'lazy';img.decoding='async';
 if(!sharp){
   // Draw the real poster at a deliberately low resolution, then scale it
   // with nearest-neighbour CSS. No canvas readback or second request.
   const canvas=element('canvas','pixel-poster');canvas.width=48;canvas.height=72;canvas.setAttribute('aria-hidden','true');
   cover.append(canvas);
   img.onload=()=>{
     try{
       const ctx=canvas.getContext('2d');if(!ctx||!img.naturalWidth||!img.naturalHeight)return;
       const scale=Math.max(canvas.width/img.naturalWidth,canvas.height/img.naturalHeight);
       const w=img.naturalWidth*scale,h=img.naturalHeight*scale;
       ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
       ctx.drawImage(img,(canvas.width-w)/2,(canvas.height-h)/2,w,h);
       cover.classList.add('pixel-ready');
     }catch{} // original image remains visible if canvas drawing fails
   }
 }
 img.onerror=()=>{img.remove();cover.classList.add('failed');const title=cover.parentElement?.querySelector('.filmname');if(title)title.style.display='block'};
 img.src=src;cover.append(img);return cover
}
function titleResult(f){const b=element('button','title-result');b.type='button';b.append(element('span','',f.title),element('small','',meta(f)));b.onclick=()=>showFilm(f);return b}
function meta(f){return [f.year,f.runtime?f.runtime+' min':null,typeof f.rating==='number'&&f.rating>0?'★ '+f.rating:null].filter(Boolean).join(' · ')}
function filmCard(f){const b=element('button','film');b.type='button';b.setAttribute('aria-label',f.title+(f.year?' ('+f.year+')':'')+', film details');b.append(makeCover(f),element('span','filmname',f.title),element('span','meta',meta(f)));b.onclick=()=>showFilm(f);return b}
function showFilm(f){const body=$('#detailbody');body.replaceChildren();const d=element('div','detail'+(!hasPoster(f)?' textonly':'')),text=element('div');if(hasPoster(f))d.append(makeCover(f,true));const title=element('h2','',f.title);title.id='detail-title';text.append(title,element('p','meta',meta(f)||'Film details'));if(f.watchedDate)text.append(element('p','quiet','Watched '+f.watchedDate));if(f.overview)text.append(element('p','',f.overview));if(f.review)text.append(element('p','',f.review));const a=element('a','','View on Letterboxd ↗');a.href=filmUrl(f);a.target='_blank';a.rel='noopener';text.append(a);d.append(text);body.append(d);$('#details').showModal()}
$('#close').onclick=()=>$('#details').close();$('#details').addEventListener('click',e=>{if(e.target===$('#details'))$('#details').close()});
function getSource(){return source==='favourites'?favourites:source==='watched'?watched:watchlist}
function pool(){const m=$('#mood').value,r=Number($('#runtime').value);return getSource().filter(f=>hasPoster(f)&&(!m||f.moods?.includes(m))&&(!r||(f.runtime>0&&f.runtime<r)))}
function pick(list,exclude=[]){let eligible=list.filter(f=>!exclude.includes(filmKey(f)));if(eligible.length<3)eligible=list;const copy=[...eligible];for(let i=copy.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]]}return copy.slice(0,3)}
function putReel(slot,f,spinning=false){slot.replaceChildren();slot.className='reel'+(!f?' waiting':'');slot.dataset.spinning=String(spinning);if(f)slot.append(spinning?makeCover(f):filmCard(f));else slot.textContent='?'}
function drawPicks(result){const reels=$('#reels');reels.hidden=!result.length;reels.replaceChildren();for(let i=0;i<3;i++){const slot=element('div','reel');putReel(slot,result[i]);reels.append(slot)}previous=result.map(filmKey)}
function setStatus(text){$('#spin-status').textContent=text}
function refreshPool(){const list=pool(),filtered=Boolean($('#mood').value||$('#runtime').value);$('#filter-count').textContent=filtered?'·':'';$('#spin').disabled=busy||!list.length;drawPicks(pick(list));setStatus(!list.length?(getSource().some(hasPoster)?'No matches. Clear filters.':'Posters pending.'):filtered?list.length+' matches':'')}
for(const b of document.querySelectorAll('[data-source]'))b.onclick=()=>{if(busy)return;source=b.dataset.source;for(const other of document.querySelectorAll('[data-source]'))other.setAttribute('aria-pressed',String(other===b));refreshPool()};
for(const id of ['mood','runtime'])$('#'+id).onchange=refreshPool;
function setBusy(v){busy=v;$('#spin').disabled=v||!pool().length;for(const b of document.querySelectorAll('[data-source]'))b.disabled=v;$('#mood').disabled=v;$('#runtime').disabled=v}
$('#spin').onclick=()=>{
 if(busy)return;const list=pool();if(!list.length)return;
 const result=pick(list,previous);setBusy(true);$('#filters').open=false;setStatus('Spinning…');
 const finish=()=>{previous=result.map(filmKey);setBusy(false);setStatus(result.length===3?'':result.length+' matches')};
 if(matchMedia('(prefers-reduced-motion: reduce)').matches){drawPicks(result);finish();return}
 const reels=$('#reels');reels.hidden=false;reels.replaceChildren();let ended=0;
 for(let i=0;i<3;i++){const slot=element('div','reel');reels.append(slot);if(!result[i]){putReel(slot,null);if(++ended===3)finish();continue}
 // Reveal only the three selected posters, rather than downloading a stream
 // of random artwork while the reels roll.
 putReel(slot,result[i],true);setTimeout(()=>{putReel(slot,result[i]);slot.classList.add('reveal');if(++ended===3)finish()},420+i*220)}
};
function shelf(name,films){
 const section=element('section','shelf'),header=element('div','shelfhead'),heading=element('h3','shelfheading',name);
 const art=films.filter(hasPoster),missing=films.filter(f=>!hasPoster(f)),nav=element('div','arrows');header.append(heading);
 if(art.length){const left=element('button','','‹'),right=element('button','','›');left.setAttribute('aria-label','Previous '+name+' films');right.setAttribute('aria-label','Next '+name+' films');nav.append(left,right);header.append(nav);section.append(header);
 const strip=element('div','strip');art.forEach(f=>strip.append(filmCard(f)));const update=()=>{left.disabled=strip.scrollLeft<2;right.disabled=strip.scrollLeft+strip.clientWidth>=strip.scrollWidth-2};
 left.onclick=()=>strip.scrollBy({left:-strip.clientWidth*.78,behavior:'smooth'});right.onclick=()=>strip.scrollBy({left:strip.clientWidth*.78,behavior:'smooth'});strip.addEventListener('scroll',update,{passive:true});section.append(strip);requestAnimationFrame(update);
 }else section.append(header);
 if(missing.length){let shown=0;const list=element('div','search-noart'),more=element('button','more',art.length?'More titles ('+missing.length+')':'Browse titles ('+missing.length+')');more.onclick=()=>{const next=missing.slice(shown,shown+48);next.forEach(f=>list.append(titleResult(f)));shown+=next.length;more.textContent='More titles ('+(missing.length-shown)+')';more.hidden=shown===missing.length};section.append(list,more)}
 return section
}
function renderShelves(){
 const target=$('#shelves');target.replaceChildren();const q=normalize($('#search').value);
 if(q){const matches=all.filter(f=>normalize(f.title).includes(q));if(!matches.length){target.append(element('p','quiet','No matches.'));return}
 const grid=element('div','searchgrid'),list=element('div','search-noart');matches.slice(0,searchLimit).forEach(f=>{if(hasPoster(f))grid.append(filmCard(f));else list.append(titleResult(f))});target.append(grid,list);if(matches.length>searchLimit){const more=element('button','more','More titles');more.onclick=()=>{searchLimit+=48;renderShelves()};target.append(more)}return}
 const sections=[['Watchlist',watchlist],['Five stars',favourites],['Recently watched',recent],['The bargain bin',watched.filter(f=>f.rating>0&&f.rating<=2)],['All watched',watched]];
 for(const [name,films] of sections)if(films.length)target.append(shelf(name,films));if(!all.length)target.append(element('p','quiet','No films yet.'))
}
$('#search').addEventListener('input',()=>{searchLimit=48;renderShelves()});
$('#spin').disabled=true;
fetch('catalogue.json').then(r=>{if(!r.ok)throw Error('catalogue');return r.json()}).then(data=>{
 watchlist=dedupe(data.watchlist||[]);
 const diary=[...(data.diary||[])].sort((a,b)=>String(b.watchedDate||'').localeCompare(String(a.watchedDate||'')));
 recent=dedupe(diary.slice().reverse()).reverse();watched=dedupe([...recent,...(data.watched||[])]);
 favourites=watched.filter(f=>f.rating===5);all=dedupe([...watchlist,...watched]);
 $('#credits').hidden=!all.some(f=>posterUrl(f).includes('image.tmdb.org'));if(!watchlist.some(hasPoster)&&watched.some(hasPoster)){source='watched';for(const b of document.querySelectorAll('[data-source]'))b.setAttribute('aria-pressed',String(b.dataset.source===source))}
 renderShelves();refreshPool()
}).catch(()=>{$('#shelves').textContent='Try refreshing.';$('#spin').disabled=true;setStatus('The store is closed for a moment.')});
