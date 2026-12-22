const $=s=>document.querySelector(s), main=$('#main'), sheet=$('#sheet'), shade=$('#shade');
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
const store=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const old=load('cfg',{}), THEMES=['black','gray','sepia','white'];
const cfg=Object.assign({theme:'black',lang:old.lang||'en',size:old.size||19,lh:old.lh||1.65,mode:'scroll'},load('cfg2',{}));
let saved=load('saved',{}), pos=load('pos',{ch:0}), chapters=[], data, cur=null, view='shelf', page=0;
const LI=()=>cfg.lang==='en'?0:1;
const paged=()=>cfg.mode==='page';

function apply(){
  document.documentElement.dataset.theme=cfg.theme;
  const r=document.documentElement.style; r.setProperty('--size',cfg.size+'px'); r.setProperty('--lh',cfg.lh);
  $('meta[name=theme-color]').content=getComputedStyle(document.body).backgroundColor;
  $('#bLang').textContent=cfg.lang.toUpperCase();
  store('cfg2',cfg);
}

async function readEpub(){
  const zip=await JSZip.loadAsync(await (await fetch('book.epub')).arrayBuffer());
  const xml=async p=>new DOMParser().parseFromString(await zip.file(p).async('string'),'application/xml');
  const opfPath=(await xml('META-INF/container.xml')).querySelector('rootfile').getAttribute('full-path');
  const opf=await xml(opfPath), dir=opfPath.replace(/[^/]*$/,'');
  const href={}; opf.querySelectorAll('manifest item').forEach(i=>href[i.id||i.getAttribute('id')]=i.getAttribute('href'));
  for(const ref of opf.querySelectorAll('spine itemref')){
    const doc=await xml(dir+href[ref.getAttribute('idref')]);
    const body=doc.getElementsByTagName('body')[0];
    chapters.push({title:doc.getElementsByTagName('title')[0].textContent,
      html:[...body.childNodes].map(n=>new XMLSerializer().serializeToString(n)).join('')});
  }
}

/* wrap every word in a span so it can be pressed */
function wrap(root){
  const walk=document.createTreeWalker(root,NodeFilter.SHOW_TEXT), nodes=[];
  while(walk.nextNode()) nodes.push(walk.currentNode);
  for(const n of nodes){
    const parts=n.textContent.split(/(\p{L}+)/u); if(parts.length<2) continue;
    const f=document.createDocumentFragment();
    parts.forEach((t,i)=>{
      if(!(i%2)) return f.append(t);
      const e=document.createElement('span'), k=t.toLowerCase(); e.textContent=t;
      e.className='w'+(saved[k]?' saved':''); f.append(e);
    });
    n.replaceWith(f);
  }
}

const translated=i=>i<data.titles.length;
const stories=()=>chapters.length-1;
const leaf=()=>main.querySelector('.leaf');
function header(){
  const read=view==='read';
  $('#bHome').hidden=view==='shelf'; $('#bToc').hidden=!read; $('#bTr').hidden=!read;
  $('#title').textContent=read?chapters[pos.ch].title:view==='toc'?'Contents':'Bookshelf';
}
function leave(v){ view=v; closeSheet(); pos.read=v==='read'; store('pos',pos); main.className=''; header(); main.scrollTop=0; }
function showShelf(){
  leave('shelf');
  const n=Math.min(pos.ch+1,stories()), pct=Math.round(pos.ch/stories()*100);
  main.innerHTML=`<div class="shelf"><button class="book" data-open aria-label="Magyar történetek"><img src="cover.jpg" alt="Magyar történetek"></button>
    <div class="plank"></div><div class="mut">${pos.opened?`Continue: story ${n} of ${stories()}`:'Tap the book to start'}</div>
    <div class="bar"><i style="width:${pct}%"></i></div></div>`;
}
function showToc(){
  leave('toc');
  main.className='scroll';
  main.innerHTML='<ol class="toc">'+chapters.map((c,i)=>`<li><button data-ch="${i}"><span>${esc(c.title)}</span><span class="tag">${translated(i)?'EN · AZ':''}</span></button></li>`).join('')+'</ol>';
  main.querySelector(`[data-ch="${pos.ch}"]`)?.scrollIntoView({block:'center'});
}
const section=i=>`<section data-ch="${i}">${chapters[i].html}</section>`;
function prepare(sec){ if(sec&&!sec.dataset.done){ wrap(sec); sec.dataset.done=1; } }
let io;
function openChapter(i,sid){
  view='read'; closeSheet(); cur=null; pos.ch=i; pos.read=pos.opened=true; pos.sid=sid||null;
  io?.disconnect(); header();
  if(paged()){
    main.className='paged'; main.innerHTML=''; main.scrollTop=0;
    buildLeaf(i); goPage(sid?pageOf(document.getElementById(sid)):0);
  }else{
    main.className='scroll';
    main.innerHTML='<article lang="hu">'+chapters.map((_,n)=>section(n)).join('')+'</article>';
    const secs=main.querySelectorAll('section');
    io=new IntersectionObserver(es=>es.forEach(e=>e.isIntersecting&&prepare(e.target)),{root:main,rootMargin:'1500px 0px'});
    prepare(secs[i]); secs.forEach(s=>io.observe(s));
    const el=sid&&document.getElementById(sid);
    (el||secs[i]).scrollIntoView({block:'start'});
    if(el) main.scrollTop-=8;
  }
  remember(sid);
}
/* ---------- page mode ---------- */
function buildLeaf(i){
  const d=document.createElement('div'); d.className='leaf';
  d.innerHTML='<div class="clip"><article lang="hu">'+section(i)+'</article></div><div class="num"></div>';
  main.prepend(d); prepare(d.querySelector('section'));
  const art=d.querySelector('article'); art.style.columnWidth=art.clientWidth+'px';
}
const art=()=>leaf().querySelector('article');
const step=()=>art().clientWidth+40;
const pageCount=()=>Math.max(1,Math.round((art().scrollWidth+40)/step()));
function pageOf(el){
  if(!el) return 0;
  return Math.max(0,Math.floor((el.getClientRects()[0].left-art().getBoundingClientRect().left+1)/step()));
}
function goPage(n){
  page=Math.min(Math.max(n,0),pageCount()-1);
  art().style.transform=`translateX(${-page*step()}px)`;
  leaf().querySelector('.num').textContent=`${page+1} / ${pageCount()}`;
}
let turning=false;
function turn(dir){
  if(turning) return;
  let ch=pos.ch, n=page+dir;
  if(n<0){ if(!ch) return; ch--; } else if(n>=pageCount()){ if(ch===chapters.length-1) return; ch++; }
  turning=true;
  const under=leaf().cloneNode(true);
  if(ch!==pos.ch){ leaf().remove(); pos.ch=ch; buildLeaf(ch); goPage(dir>0?0:1e6); header(); }
  else goPage(n);
  const top=leaf(); main.append(under);
  /* forward: the old page slides away to the left; back: the previous page slides in from the left */
  const mover=dir>0?under:top;
  if(dir>0) under.style.zIndex=2; else { top.style.zIndex=2; top.style.transform='translateX(-102%)'; }
  mover.getBoundingClientRect(); mover.classList.add('turn');
  mover.style.transform=dir>0?'translateX(-102%)':'translateX(0)';
  setTimeout(()=>{ under.remove(); top.classList.remove('turn'); top.style.transform=top.style.zIndex=''; turning=false;
    cur?.classList.remove('cur'); cur=null; remember(); if(reopen===showSentence) showSentence(); },340);
}
/* ---------- shared ---------- */
const sentences=()=>[...(paged()?leaf():main).querySelectorAll('.s')];
function onScreen(r){
  const m=(paged()?leaf().querySelector('.clip'):main).getBoundingClientRect();
  return r.bottom>m.top+4&&r.top<m.bottom-4&&r.left>=m.left-2&&r.left<m.right;
}
const visible=el=>[...el.getClientRects()].some(onScreen);
function firstVisible(){
  const all=sentences();
  return all.find(s=>{const r=s.getClientRects()[0];return r&&onScreen(r)&&r.top>=main.getBoundingClientRect().top-4})||all.find(visible);
}
function remember(sid){
  const s=sid?document.getElementById(sid):firstVisible();
  pos.sid=s?.id||null; store('pos',pos);
}
function setCur(el){ cur?.classList.remove('cur'); cur=el; el?.classList.add('cur'); }
let st;
main.addEventListener('scroll',()=>{clearTimeout(st);st=setTimeout(()=>{
  if(view!=='read'||paged())return;
  const top=main.getBoundingClientRect().top+80;
  const sec=[...main.querySelectorAll('section')].find(s=>s.getBoundingClientRect().bottom>top);
  if(sec){pos.ch=+sec.dataset.ch;header();}
  remember();
},200)});
/* lay the pages out again after a size change */
function reflow(){ if(view==='read') openChapter(pos.ch,pos.sid); }
let rt, width=innerWidth, height=innerHeight;
addEventListener('resize',()=>{clearTimeout(rt);rt=setTimeout(()=>{
  if(innerWidth===width&&(innerHeight===height||!paged()))return; width=innerWidth; height=innerHeight; reflow();
},200)});

function openSheet(html,dim=true){ $('#bTr').classList.remove('on'); sheet.classList.remove('top'); sheet.innerHTML=html; sheet.hidden=false; shade.hidden=!dim; sheet.scrollTop=0; }
function closeSheet(){ $('#bTr').classList.remove('on'); sheet.hidden=true; shade.hidden=true; reopen=null; main.querySelector('.press')?.classList.remove('press'); }
let reopen=null;
const NA='The translation for this story has not been added yet.';
const sentTr=el=>el&&data.sent[el.id.slice(1)]?.[LI()];

function showSentence(){
  if(!cur||!cur.isConnected||!visible(cur)) setCur(firstVisible());
  if(!cur) return;
  const all=sentences(), i=all.indexOf(cur);
  openSheet(`<p class="hu">${esc(cur.textContent)}</p><p>${esc(sentTr(cur)??NA)}</p>
    <div class="row"><button data-step="-1" ${i?'':'disabled'}>‹ Previous</button><button data-step="1" ${i<all.length-1?'':'disabled'}>Next ›</button><button data-close style="margin-left:auto">Close</button></div>`,false);
  reopen=showSentence; $('#bTr').classList.add('on');
  /* keep the sentence in view */
  const r=cur.getBoundingClientRect();
  if(r.bottom>sheet.getBoundingClientRect().top-8){
    if(paged()) sheet.classList.add('top');
    else main.scrollTop+=r.top-main.getBoundingClientRect().top-12;
  }
}
function moveSentence(d){
  const all=sentences(), n=all[all.indexOf(cur)+d]; if(!n) return;
  setCur(n);
  if(!visible(n)){ if(paged()){goPage(pageOf(n));remember();} else n.scrollIntoView({block:'start'}); }
  showSentence();
}

function lookup(word,sent){
  const k=word.toLowerCase(), g=data.gloss[k], o=sent&&data.over[sent.id.slice(1)+':'+k];
  return {k, lemma:g?.[0], sfx:g?.[1], meaning:o?o[LI()]:g?.[2+LI()]};
}
function showWord(el){
  const sent=el.closest('.s'), w=el.textContent, x=lookup(w,sent);
  if(sent) setCur(sent);
  el.classList.add('press');
  const st_=sentTr(sent);
  openSheet(`<div class="big">${esc(w)}</div>
    <div class="mut">${x.lemma?esc(x.lemma)+(x.sfx?' &nbsp;+&nbsp; '+esc(x.sfx):''):''}</div>
    <p><b>${esc(x.meaning??'No translation for this word yet.')}</b></p>
    ${sent?`<p class="hu mut">${esc(sent.textContent)}</p><p>${esc(st_??NA)}</p>`:''}
    <div class="row"><button data-save>${saved[x.k]?'★ Saved (tap to remove)':'☆ Save word'}</button><button data-close style="margin-left:auto">Close</button></div>`);
  reopen=()=>showWord(el);
  sheet.querySelector('[data-save]').onclick=()=>{
    if(saved[x.k]) delete saved[x.k];
    else saved[x.k]={ch:pos.ch,sid:sent?.id||null,time:Date.now()};
    store('saved',saved);
    main.querySelectorAll('.w').forEach(s=>s.classList.toggle('saved',!!saved[s.textContent.toLowerCase()]));
    showWord(el);
  };
}

function savedRows(){
  return Object.entries(saved).sort((a,b)=>b[1].time-a[1].time).map(([k,v])=>{
    const x=lookup(k,v.sid?{id:v.sid}:null);
    return {k,v,lemma:x.lemma||'',meaning:x.meaning||''};
  });
}
function showSaved(){
  const rows=savedRows();
  openSheet(`<div class="big">Saved words (${rows.length})</div>`+
    (rows.length?rows.map(r=>`<div class="item"><div><b>${esc(r.k)}</b> <span class="mut">${esc(r.lemma)}</span><br>${esc(r.meaning||'—')}</div>
      ${r.v.sid?`<button data-go="${esc(r.k)}" aria-label="Go to sentence">↗</button>`:''}<button data-del="${esc(r.k)}" aria-label="Delete">✕</button></div>`).join('')
    :'<p>Press and hold a word, then tap “Save word”.</p>')+
    `<div class="row">${rows.length?'<button data-export>Export CSV</button>':''}<button data-close style="margin-left:auto">Close</button></div>`);
  reopen=showSaved;
}
async function exportCsv(){
  const q=s=>'"'+String(s).replace(/"/g,'""')+'"';
  const csv='\ufeffword,dictionary form,english,azerbaijani\n'+savedRows().map(r=>{
    const g=data.gloss[r.k]||[]; return [r.k,r.lemma,g[2]||'',g[3]||''].map(q).join(',');}).join('\n');
  const file=new File([csv],'saved-words.csv',{type:'text/csv'});
  if(navigator.canShare?.({files:[file]})) return navigator.share({files:[file]}).catch(()=>{});
  const a=document.createElement('a'); a.href=URL.createObjectURL(file); a.download=file.name; a.click();
}

function showSettings(){
  const b=(k,v,label)=>`<button data-set="${k}" data-v="${v}" class="${String(cfg[k])===String(v)?'on':''}">${label}</button>`;
  openSheet(`<div class="mut">Background</div><div class="row">${THEMES.map(t=>b('theme',t,t[0].toUpperCase()+t.slice(1))).join('')}</div>
    <div class="row"><span class="mut">Reading</span>${b('mode','page','Page turn')}${b('mode','scroll','Continuous')}</div>
    <div class="row"><span class="mut">Text size</span><button data-num="size" data-d="-1">A−</button><button data-num="size" data-d="1">A+</button></div>
    <div class="row"><span class="mut">Line spacing</span>${b('lh',1.45,'Tight')}${b('lh',1.65,'Normal')}${b('lh',1.95,'Wide')}</div>
    <div class="row"><button data-close style="margin-left:auto">Close</button></div>`);
  reopen=showSettings;
}

sheet.addEventListener('click',e=>{
  const t=e.target.closest('button'); if(!t)return; const d=t.dataset;
  if('close' in d) closeSheet();
  else if(d.step) moveSentence(+d.step);
  else if(d.set){ cfg[d.set]=d.set==='lh'?+d.v:d.v; apply(); if(d.set==='mode'||d.set==='lh') reflow(); showSettings(); }
  else if(d.num){ cfg.size=Math.min(30,Math.max(15,cfg.size+ +d.d)); apply(); reflow(); showSettings(); }
  else if(d.del){ delete saved[d.del]; store('saved',saved); showSaved(); if(view==='read') main.querySelectorAll('.w').forEach(s=>s.classList.toggle('saved',!!saved[s.textContent.toLowerCase()])); }
  else if(d.go){ const v=saved[d.go]; openChapter(v.ch,v.sid); }
  else if('export' in d) exportCsv();
});

/* press and hold a word; a tap picks a sentence; in page mode a swipe or a tap at the edge turns the page */
let timer, start=null, held=false, swiped=false;
const cancel=()=>clearTimeout(timer);
main.addEventListener('pointerdown',e=>{
  held=swiped=false; cancel(); start=[e.clientX,e.clientY];
  const w=e.target.closest('.w'); if(w) timer=setTimeout(()=>{held=true;showWord(w)},450);
});
main.addEventListener('pointermove',e=>{ if(start&&Math.hypot(e.clientX-start[0],e.clientY-start[1])>10) cancel(); });
main.addEventListener('pointerup',e=>{
  cancel();
  if(view==='read'&&paged()&&start&&!held){
    const dx=e.clientX-start[0], dy=e.clientY-start[1];
    if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy)){ swiped=true; turn(dx<0?1:-1); }
  }
  start=null;
});
['pointercancel','pointerleave'].forEach(n=>main.addEventListener(n,cancel));
main.addEventListener('scroll',cancel);
/* the app draws its own highlight: never let the phone select text or show its menu */
['selectstart','contextmenu','dragstart'].forEach(n=>document.addEventListener(n,e=>e.preventDefault()));
main.addEventListener('click',e=>{
  if(view==='shelf'){ if(e.target.closest('[data-open]')) openChapter(pos.ch,pos.sid); return; }
  const c=e.target.closest('[data-ch]');
  if(view==='toc'){ if(c) openChapter(+c.dataset.ch); return; }
  if(held||swiped){held=swiped=false;return}
  if(paged()){ const x=e.clientX/innerWidth; if(x<.12) return turn(-1); if(x>.88) return turn(1); }
  const s=e.target.closest('.s'); if(s){ setCur(s); if(reopen===showSentence) showSentence(); } else if(!sheet.hidden) closeSheet();
});
addEventListener('keydown',e=>{ if(view==='read'&&paged()){ if(e.key==='ArrowRight') turn(1); if(e.key==='ArrowLeft') turn(-1); } });
/* the finger lifting after a long press must not close the panel it just opened */
let opened=0; new MutationObserver(()=>opened=Date.now()).observe(sheet,{childList:true});
shade.onclick=()=>{ if(Date.now()-opened>350) closeSheet(); };

$('#bHome').onclick=showShelf;
$('#bToc').onclick=showToc;
$('#bSaved').onclick=showSaved;
$('#bSet').onclick=showSettings;
$('#bTr').onclick=()=>reopen===showSentence?closeSheet():showSentence();
$('#bLang').onclick=()=>{ cfg.lang=cfg.lang==='en'?'az':'en'; apply(); reopen?.(); };

apply(); 
(async()=>{
  try{
    data=await (await fetch('data.json')).json(); await readEpub();
    await Promise.race([Promise.all([document.fonts.load('19px Literata','aő'),document.fonts.load('600 19px Literata','aő')]).catch(()=>{}),new Promise(r=>setTimeout(r,2000))]);
    pos.ch=Math.min(pos.ch||0,chapters.length-1); pos.sid=pos.sid||pos.at?.[pos.ch]||null;
    pos.opened=pos.opened||!!pos.read;
    pos.read ? openChapter(pos.ch,pos.sid) : showShelf();
  }catch(err){ main.innerHTML='<p style="padding:20px">The book could not be loaded. Check the connection and reload.</p>'; console.error(err); }
})();
if('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
