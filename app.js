const $=s=>document.querySelector(s), main=$('#main'), sheet=$('#sheet'), shade=$('#shade');
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
const store=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const cfg=Object.assign({theme:'white',lang:'en',size:19,lh:1.65,marknew:true},load('cfg',{}));
let saved=load('saved',{}), pos=load('pos',{ch:0,at:{}}), chapters=[], data, cur=null, view='toc';
const LI=()=>cfg.lang==='en'?0:1;

function apply(){
  document.documentElement.dataset.theme=cfg.theme;
  const r=document.documentElement.style; r.setProperty('--size',cfg.size+'px'); r.setProperty('--lh',cfg.lh);
  $('meta[name=theme-color]').content=getComputedStyle(document.body).backgroundColor;
  $('#bLang').textContent=cfg.lang.toUpperCase();
  main.classList.toggle('marknew',cfg.marknew);
  store('cfg',cfg);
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
      e.className='w'+(data.gloss[k]?.[4]?' new':'')+(saved[k]?' saved':''); f.append(e);
    });
    n.replaceWith(f);
  }
}

const translated=i=>i<data.titles.length;
function showToc(){
  view='toc'; pos.read=false; store('pos',pos); closeSheet(); $('#title').textContent='Magyar történetek'; $('footer').hidden=true;
  main.innerHTML='<ol class="toc">'+chapters.map((c,i)=>`<li><button data-ch="${i}"><span>${esc(c.title)}</span><span class="tag">${translated(i)?'EN · AZ':''}</span></button></li>`).join('')+'</ol>';
  main.scrollTop=0;
  main.querySelector(`[data-ch="${pos.ch}"]`)?.scrollIntoView({block:'center'});
}
function openChapter(i,sid){
  view='read'; closeSheet(); cur=null; pos.ch=i; pos.read=true; $('footer').hidden=false;
  $('#title').textContent=chapters[i].title;
  main.innerHTML='<article lang="hu">'+chapters[i].html+'</article>';
  wrap(main.firstChild); $('#bPrev').disabled=!i; $('#bNext').disabled=i===chapters.length-1;
  main.scrollTop=0;
  const t=sid||pos.at[i], el=t&&document.getElementById(t);
  if(el){ el.scrollIntoView({block:sid?'center':'start'}); if(sid) setCur(el); }
  store('pos',pos);
}
const sentences=()=>[...main.querySelectorAll('.s')];
function firstVisible(){
  const top=main.getBoundingClientRect().top;
  return sentences().find(s=>[...s.getClientRects()].some(r=>r.top>=top-4));
}
function visible(el){const m=main.getBoundingClientRect(),r=el.getBoundingClientRect();return r.bottom>m.top&&r.top<m.bottom}
function setCur(el){ cur?.classList.remove('cur'); cur=el; el?.classList.add('cur'); }
let st;
main.addEventListener('scroll',()=>{clearTimeout(st);st=setTimeout(()=>{
  if(view!=='read')return; const s=firstVisible(); if(s){pos.at[pos.ch]=s.id;store('pos',pos);}
},250)});

function openSheet(html,dim=true){ sheet.innerHTML=html; sheet.hidden=false; shade.hidden=!dim; sheet.scrollTop=0; }
function closeSheet(){ sheet.hidden=true; shade.hidden=true; reopen=null; main.querySelector('.press')?.classList.remove('press'); }
let reopen=null;
const NA='The translation for this story has not been added yet.';
const sentTr=el=>el&&data.sent[el.id.slice(1)]?.[LI()];

function showSentence(){
  if(!cur||!cur.isConnected||!visible(cur)) setCur(firstVisible());
  if(!cur) return;
  const all=sentences(), i=all.indexOf(cur);
  openSheet(`<p class="hu">${esc(cur.textContent)}</p><p>${esc(sentTr(cur)??NA)}</p>
    <div class="row"><button data-step="-1" ${i?'':'disabled'}>‹ Previous</button><button data-step="1" ${i<all.length-1?'':'disabled'}>Next ›</button><button data-close style="margin-left:auto">Close</button></div>`,false);
  reopen=showSentence;
  /* keep the sentence above the panel */
  const r=cur.getBoundingClientRect(), limit=sheet.getBoundingClientRect().top;
  if(r.bottom>limit-8) main.scrollTop+=r.top-main.getBoundingClientRect().top-12;
}

function lookup(word,sent){
  const k=word.toLowerCase(), g=data.gloss[k], o=sent&&data.over[sent.id.slice(1)+':'+k];
  return {k, lemma:g?.[0], sfx:g?.[1], meaning:o?o[LI()]:g?.[2+LI()], isNew:g?.[4]};
}
function showWord(el){
  const sent=el.closest('.s'), w=el.textContent, x=lookup(w,sent);
  if(sent) setCur(sent);
  el.classList.add('press');
  const st_=sentTr(sent);
  openSheet(`<div class="big">${esc(w)}</div>
    <div class="mut">${x.lemma?esc(x.lemma)+(x.sfx?' &nbsp;+&nbsp; '+esc(x.sfx):'')+(x.isNew?' · new word':''):''}</div>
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
  openSheet(`<div class="mut">Background</div><div class="row">${b('theme','white','White')}${b('theme','gray','Gray')}${b('theme','sepia','Sepia')}${b('theme','black','Black')}</div>
    <div class="row"><span class="mut">Text size</span><button data-num="size" data-d="-1">A−</button><button data-num="size" data-d="1">A+</button></div>
    <div class="row"><span class="mut">Line spacing</span>${b('lh',1.45,'Tight')}${b('lh',1.65,'Normal')}${b('lh',1.95,'Wide')}</div>
    <div class="row">${b('marknew',!cfg.marknew,cfg.marknew?'✓ New words are underlined':'Underline new words').replace('class=""','')}</div>
    <div class="row"><button data-close style="margin-left:auto">Close</button></div>`);
  reopen=showSettings;
}

sheet.addEventListener('click',e=>{
  const t=e.target.closest('button'); if(!t)return; const d=t.dataset;
  if('close' in d) closeSheet();
  else if(d.step){ const all=sentences(), n=all[all.indexOf(cur)+ +d.step]; if(n){setCur(n); if(!visible(n)) n.scrollIntoView({block:'start'}); showSentence();} }
  else if(d.set){ cfg[d.set]=d.set==='lh'?+d.v:d.set==='marknew'?d.v==='true':d.v; apply(); showSettings(); }
  else if(d.num){ cfg.size=Math.min(30,Math.max(15,cfg.size+ +d.d)); apply(); }
  else if(d.del){ delete saved[d.del]; store('saved',saved); showSaved(); if(view==='read') main.querySelectorAll('.w').forEach(s=>s.classList.toggle('saved',!!saved[s.textContent.toLowerCase()])); }
  else if(d.go){ const v=saved[d.go]; openChapter(v.ch,v.sid); }
  else if('export' in d) exportCsv();
});

/* press and hold on a word; a short tap picks the current sentence */
let timer, start, held=false;
const cancel=()=>clearTimeout(timer);
main.addEventListener('pointerdown',e=>{
  held=false; cancel(); start=[e.clientX,e.clientY];
  const w=e.target.closest('.w'); if(w) timer=setTimeout(()=>{held=true;showWord(w)},450);
});
main.addEventListener('pointermove',e=>{ if(start&&Math.hypot(e.clientX-start[0],e.clientY-start[1])>10) cancel(); });
['pointerup','pointercancel','pointerleave'].forEach(n=>main.addEventListener(n,cancel));
main.addEventListener('scroll',cancel);
main.addEventListener('contextmenu',e=>{ if(e.target.closest('article')) e.preventDefault(); });
main.addEventListener('click',e=>{
  const c=e.target.closest('[data-ch]'); if(c) return openChapter(+c.dataset.ch);
  if(held){held=false;return}
  const s=e.target.closest('.s'); if(s){ setCur(s); if(reopen===showSentence) showSentence(); } else if(!sheet.hidden) closeSheet();
});
/* the finger lifting after a long press must not close the panel it just opened */
let opened=0; new MutationObserver(()=>opened=Date.now()).observe(sheet,{childList:true});
shade.onclick=()=>{ if(Date.now()-opened>350) closeSheet(); };

$('#bToc').onclick=showToc;
$('#bSaved').onclick=showSaved;
$('#bSet').onclick=showSettings;
$('#bSent').onclick=showSentence;
$('#bPrev').onclick=()=>openChapter(pos.ch-1);
$('#bNext').onclick=()=>openChapter(pos.ch+1);
$('#bLang').onclick=()=>{ cfg.lang=cfg.lang==='en'?'az':'en'; apply(); reopen?.(); };

apply();
(async()=>{
  try{
    data=await (await fetch('data.json')).json(); await readEpub();
    pos.read && pos.ch<chapters.length ? openChapter(pos.ch) : showToc();
  }catch(err){ main.innerHTML='<p>The book could not be loaded. Check the connection and reload.</p>'; console.error(err); }
})();
if('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
