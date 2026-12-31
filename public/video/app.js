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
let watchlist=[],watched=[],recent=[],favourites=[],all=[],page=0,titlesOnly=false,ready=false,lastPick='',busy=false;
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
function meta(f){return [f.year,f.runtime?f.runtime+' min':null,typeof f.rating==='number'&&f.rating>0?'★ '+f.rating:null].filter(Boolean).join(' · ')}
function filmCard(f){const b=element('button','film');b.type='button';b.setAttribute('aria-label',f.title+(f.year?' ('+f.year+')':'')+', film details');b.append(makeCover(f),element('span','filmname',f.title));b.onclick=()=>showFilm(f);return b}
function getPool(){
 const query=normalize($('#search').value);if(query)return all.filter(f=>normalize(f.title).includes(query));
 switch($('#source').value){case 'favourites':return favourites;case 'recent':return recent;case 'watched':return watched;case 'bargain':return watched.filter(f=>f.rating>0&&f.rating<=2);default:return watchlist}
}
function render(){
 const films=getPool(),art=films.filter(hasPoster),asTitles=titlesOnly||!art.length,list=asTitles?films:art,perPage=asTitles?5:3,total=Math.ceil(list.length/perPage);
 page=Math.max(0,Math.min(page,total-1));
 const shelf=$('#shelf');shelf.replaceChildren();shelf.className=asTitles?'title-shelf':'poster-shelf';
 const visible=list.slice(page*perPage,(page+1)*perPage);
 if(!visible.length)shelf.append(element('p','quiet','No films found.'));
 else if(asTitles){for(const f of visible){const b=element('button','title-result');b.append(element('span','',f.title),element('small','',meta(f)));b.onclick=()=>showFilm(f);shelf.append(b)}}
 else {for(const f of visible)shelf.append(filmCard(f))}
 $('#prev').disabled=page===0;$('#next').disabled=page>=total-1;
 $('#position').textContent=total>1?(page+1)+' / '+total:'';
 $('#titles').hidden=!art.length||art.length===films.length;$('#titles').textContent=titlesOnly?'Posters':'All titles';
 $('#spin').disabled=!ready||!films.length||busy;
}
function showFilm(f){
 const chosen=$('#chosen');chosen.replaceChildren();const d=element('article','detail');
 if(hasPoster(f))d.append(makeCover(f));const text=element('div','detailtext'),h=element('h2','',f.title);
 text.append(h,element('p','meta',meta(f)));if(f.overview)text.append(element('p','overview',f.overview));
 const a=element('a','profile','Letterboxd ↗');a.href=filmUrl(f);a.target='_blank';a.rel='noopener';text.append(a);d.append(text);chosen.append(d);
 $('#browse').hidden=true;$('#pick').hidden=false;$('#again').disabled=false;$('#back').focus({preventScroll:true});
}
function spin(){
 if(busy||!ready)return;const films=getPool(),art=films.filter(hasPoster),list=titlesOnly||!art.length?films:art;
 if(!list.length)return;let eligible=list.filter(f=>filmKey(f)!==lastPick);if(!eligible.length)eligible=list;
 const f=eligible[Math.floor(Math.random()*eligible.length)];lastPick=filmKey(f);busy=true;$('#spin').disabled=true;$('#again').disabled=true;
 const target=$('#browse').hidden?$('#chosen'):$('#shelf');target.classList.add('shuffle');
 const finish=()=>{target.classList.remove('shuffle');busy=false;showFilm(f);$('#spin').disabled=false};
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)finish();else setTimeout(finish,250);
}
function back(){if(busy)return;$('#pick').hidden=true;$('#chosen').replaceChildren();$('#browse').hidden=false;render();$('#spin').focus({preventScroll:true})}
function reset(){if(busy)return;$('#search').value='';$('#search').hidden=true;$('#search-toggle').setAttribute('aria-expanded','false');titlesOnly=false;page=0;back()}
$('#home').onclick=reset;$('#back').onclick=back;$('#spin').onclick=spin;$('#again').onclick=spin;
$('#source').onchange=()=>{page=0;titlesOnly=false;$('#search').value='';render()};
$('#prev').onclick=()=>{page--;render()};$('#next').onclick=()=>{page++;render()};
$('#titles').onclick=()=>{titlesOnly=!titlesOnly;page=0;render()};
$('#search-toggle').onclick=()=>{const s=$('#search');s.hidden=!s.hidden;$('#search-toggle').setAttribute('aria-expanded',String(!s.hidden));if(s.hidden){s.value='';page=0;render()}else s.focus()};
$('#search').addEventListener('input',()=>{page=0;titlesOnly=false;render()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#pick').hidden)back()});
let startX=0;$('#shelf').addEventListener('touchstart',e=>{startX=e.changedTouches[0].clientX},{passive:true});$('#shelf').addEventListener('touchend',e=>{const dx=e.changedTouches[0].clientX-startX;if(Math.abs(dx)>45){page+=dx<0?1:-1;render()}},{passive:true});
fetch('catalogue.json').then(r=>{if(!r.ok)throw Error('catalogue');return r.json()}).then(data=>{
 watchlist=dedupe(data.watchlist||[]);const diary=[...(data.diary||[])].sort((a,b)=>String(b.watchedDate||'').localeCompare(String(a.watchedDate||'')));
 recent=dedupe(diary.slice().reverse()).reverse();watched=dedupe([...recent,...(data.watched||[])]);favourites=watched.filter(f=>f.rating===5);all=dedupe([...watchlist,...watched]);
 $('#credits').hidden=!all.some(f=>posterUrl(f).includes('image.tmdb.org'));
 if(!watchlist.some(hasPoster)&&watched.some(hasPoster))$('#source').value='watched';
 ready=true;render();
}).catch(()=>{$('#shelf').textContent='Try refreshing.';$('#spin').disabled=true});
