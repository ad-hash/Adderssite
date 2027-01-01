'use strict';
const $=s=>document.querySelector(s),root=document.documentElement;
const THEMES=['fire','water','grass','electric'];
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
const SHELVES=[{id:'retro',label:'Print collection'},{id:'watchlist',label:'Watchlist'},{id:'rated',label:'Rated'}];
let watchlist=[],watched=[],recent=[],favourites=[],all=[],index=0,shelfIndex=0,ready=false,busy=false;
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
const retroTitles=[['Digger',2026],['Your Mother Your Mother Your Mother',2026],['I Play Rocky',2026],['Perfect Days',2023],['The Thinking Game',2024],['I Am: Celine Dion',2024],['Obsession',2025],['Sentimental Value',2025],['Nirvanna the Band the Show the Movie',2025],['Dances with Wolves',1990]].map(([title,year])=>filmKey({title,year}));
function retroIndex(f){return retroTitles.indexOf(filmKey(f))}
function ratingDisplay(f){
 const meta=element('span','meta');
 if(f.year)meta.append(element('span','film-year',String(f.year)));
 if(typeof f.rating==='number'&&f.rating>0){
  const stars=element('span','pixel-stars');stars.setAttribute('role','img');stars.setAttribute('aria-label',f.rating+' out of 5 stars');stars.title=f.rating+' / 5';
  for(let i=0;i<5;i++){const star=element('span','pixel-star');star.style.setProperty('--fill',Math.max(0,Math.min(1,f.rating-i))*100+'%');star.setAttribute('aria-hidden','true');stars.append(star)}
  meta.append(stars)
 }
 return meta
}
function getPool(){
 switch(SHELVES[shelfIndex].id){
 case 'retro':return all.filter(f=>retroIndex(f)>=0).sort((a,b)=>retroIndex(a)-retroIndex(b));
 case 'rated':return watched.filter(f=>typeof f.rating==='number'&&f.rating>0);default:return watchlist;
 }
}
function render(){
 const list=getPool(),stage=$('#film');stage.replaceChildren();
 $('#shelf-label').textContent=SHELVES[shelfIndex].label;$('#shelf-up').disabled=$('#shelf-down').disabled=busy||!ready;
 $('#prev').disabled=$('#next').disabled=busy||list.length<2;$('#spin').disabled=busy||!ready||!list.length;
 const imdb=$('#imdb'),rt=$('#rt');if(!list.length){imdb.removeAttribute('href');rt.removeAttribute('href');stage.append(element('p','quiet','No films'));return}
 index=(index+list.length)%list.length;const f=list[index],art=retroIndex(f);
 imdb.href='https://www.imdb.com/find/?q='+encodeURIComponent(f.title+(f.year?' '+f.year:''))+'&s=tt';imdb.setAttribute('aria-label','Search IMDb for '+f.title);rt.href='https://www.rottentomatoes.com/search?search='+encodeURIComponent(f.title);rt.setAttribute('aria-label','Search Rotten Tomatoes for '+f.title);
 const link=element('a','filmcard');link.href=filmUrl(f);link.target='_blank';link.rel='noopener';link.title=f.title;link.setAttribute('aria-label','Open '+f.title+' on Letterboxd');
 link.append(element('h2','filmname',f.title));
 if(art>=0){const cover=element('div','cover retro-cover');cover.style.backgroundPosition=(art%5)*25+'% '+Math.floor(art/5)*100+'%';cover.setAttribute('role','img');cover.setAttribute('aria-label',f.title+' — original risograph pixel-art illustration');link.append(cover)}
 else if(hasPoster(f))link.append(makeCover(f));
 else {link.classList.add('noart');link.append(element('span','no-cover','No cover yet'))}
 link.append(ratingDisplay(f));stage.append(link);
}
function arrive(){const stage=$('#film');stage.classList.remove('arrived');void stage.offsetWidth;stage.classList.add('arrived')}
function step(n){if(busy)return;index+=n;render();arrive()}
function shelfStep(n){if(busy||!ready)return;shelfIndex=(shelfIndex+n+SHELVES.length)%SHELVES.length;index=0;render();arrive()}
function spin(){
 const list=getPool();if(busy||!list.length)return;
 let next=Math.floor(Math.random()*list.length);if(list.length>1)next=(index+1+Math.floor(Math.random()*(list.length-1)))%list.length;
 busy=true;$('#spin').disabled=$('#prev').disabled=$('#next').disabled=$('#shelf-up').disabled=$('#shelf-down').disabled=true;
 const stage=$('#film'),machine=$('#machine');stage.classList.remove('arrived');stage.classList.add('shuffle');machine.classList.remove('burst');machine.classList.add('rolling');
 const finish=()=>{stage.classList.remove('shuffle');machine.classList.remove('rolling');index=next;busy=false;render();arrive();void machine.offsetWidth;machine.classList.add('burst')};
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)finish();else setTimeout(finish,270);
}
$('#home').onclick=()=>{if(busy)return;shelfIndex=0;index=0;render()};
$('#shelf-up').onclick=()=>shelfStep(-1);$('#shelf-down').onclick=()=>shelfStep(1);
$('#prev').onclick=()=>step(-1);$('#next').onclick=()=>step(1);$('#spin').onclick=spin;
document.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'){e.preventDefault();step(-1)}if(e.key==='ArrowRight'){e.preventDefault();step(1)}if(e.key==='ArrowUp'){e.preventDefault();shelfStep(-1)}if(e.key==='ArrowDown'){e.preventDefault();shelfStep(1)}});
let startX=0;$('#film').addEventListener('touchstart',e=>{startX=e.changedTouches[0].clientX},{passive:true});$('#film').addEventListener('touchend',e=>{const dx=e.changedTouches[0].clientX-startX;if(Math.abs(dx)>45)step(dx<0?1:-1)},{passive:true});
fetch('catalogue.json').then(r=>{if(!r.ok)throw Error('catalogue');return r.json()}).then(data=>{
 watchlist=dedupe(data.watchlist||[]);const diary=[...(data.diary||[])].sort((a,b)=>String(b.watchedDate||'').localeCompare(String(a.watchedDate||'')));
 recent=dedupe(diary.slice().reverse()).reverse();watched=dedupe([...recent,...(data.watched||[])]);favourites=watched.filter(f=>f.rating===5);all=dedupe([...watchlist,...watched]);
 $('#credits').hidden=!all.some(f=>posterUrl(f).includes('image.tmdb.org'));
 ready=true;render();
}).catch(()=>{$('#film').textContent='Try refreshing.';$('#spin').disabled=true});
