'use strict';
// This page has no network API for uploading materials. Persist only the four
// verified data tables on explicit request. Never mount the imported HTML.
const studyShelf=(()=>{
  const tableNames=['LESSONS','CHINESE_SPEECHES','ENGLISH_SPEECHES','CURATED','INSIGHTS'];
  const shell=document.getElementById('studioShell');
  const key='personal-v1';
  const cacheKey='public-library-v1';
  const status='当前浏览器 · 完整跟读库';
  const mismatch='备份版本不匹配。请使用对应版本的 WorkBuddy 网页备份，或选择「仅本次载入」。';
  function storage(action,raw,storeKey=key){
    return new Promise((resolve,reject)=>{
      const open=indexedDB.open('shadowing-library',1);
      open.onupgradeneeded=()=>open.result.createObjectStore('materials');
      open.onblocked=open.onerror=()=>reject(Error('浏览器储存空间不可用。'));
      open.onsuccess=()=>{
        const db=open.result;
        try{
          const tx=db.transaction('materials',action==='get'?'readonly':'readwrite');
          const store=tx.objectStore('materials');
          const req=action==='put'?store.put(raw,storeKey):action==='delete'?store.delete(storeKey):store.get(storeKey);
          tx.oncomplete=()=>resolve(req.result);
          tx.onabort=()=>reject(tx.error);
        }catch(e){reject(e)}
        finally{db.close()}
      };
    });
  }
  const timed=(p,ms=2500)=>Promise.race([p,new Promise((_,reject)=>setTimeout(()=>reject(Error('读取超时')),ms))]);
  function allKeys(){
    return new Promise((resolve,reject)=>{
      const open=indexedDB.open('shadowing-library',1);
      open.onupgradeneeded=()=>open.result.createObjectStore('materials');
      open.onblocked=open.onerror=()=>reject(Error('浏览器储存空间不可用。'));
      open.onsuccess=()=>{
        const db=open.result;
        try{
          const req=db.transaction('materials','readonly').objectStore('materials').getAllKeys();
          req.onsuccess=()=>resolve(req.result||[]);req.onerror=()=>reject(req.error);
        }catch(e){reject(e)}finally{db.close()}
      };
    });
  }
  async function forgetAccess(){
    await storage('delete',undefined,cacheKey);
    await storage('delete',undefined,key);
    try{
      for(const k of await allKeys())if(String(k).startsWith('public-episode-v1:'))await storage('delete',undefined,k);
    }catch{}
    localStorage.removeItem('shadowing-shelf-change');
    localStorage.setItem('shadowing-shelf-change',String(Date.now()));
  }
  async function cachedLibrary(){
    const raw=await timed(storage('get',undefined,cacheKey));
    if(!raw)return;
    try{return await verify(raw)}catch{return}
  }
  function saveLibrary(raw){
    return storage('put',raw,cacheKey);
  }
  function extract(text){
    const lines=text.split(/\r?\n/);
    return tableNames.map(name=>{
      const prefix='const '+name+' = ';
      const line=lines.find(x=>x.startsWith(prefix));
      if(!line)throw Error(mismatch);
      return line.slice(prefix.length).trim().replace(/;$/,'');
    }).join('\n');
  }
  async function verify(raw){
    if(typeof raw!=='string'||raw.length>16000000)throw Error(mismatch);
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw));
    const hex=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
    if(hex!==shell.dataset.digest)throw Error(mismatch);
    const [en,zh,ted,terms,insights]=raw.split('\n').map(s=>JSON.parse(s));
    const byId=new Map(en.concat(zh,ted).map(ep=>[ep.id,ep]));
    const list=Object.values(practiceLibrary).filter(r=>byId.get(r.id)?.audio===r.link);
    if(!list.length)throw Error(mismatch);
    return {byId,list,terms,insights};
  }
  async function read(){
    // A blocked or disabled storage provider must never prevent normal playback.
    const raw=await timed(storage('get'));
    if(!raw)return;
    try{return await verify(raw)}catch{return {expired:true}}
  }
  function choose(host,report,selected){
    const btn=document.createElement('button');
    btn.id='rememberSnapshot';btn.type='button';btn.className='remember';
    btn.textContent='导入并记住';
    const input=document.createElement('input');
    input.type='file';input.accept='.html,.htm';input.hidden=true;
    btn.onclick=()=>input.click();
    input.onchange=async()=>{
      const file=input.files[0];if(!file)return;
      btn.disabled=true;
      try{
        if(!file.size||file.size>16000000)throw Error(mismatch);
        const raw=extract(await file.text());
        const checked=await verify(raw);
        const entry=selected?checked.list.find(r=>r.id===selected.id):checked.list[0];
        if(!entry)throw Error(mismatch);
        await storage('put',raw);
        location.replace('index.html?episode='+entry.id);
      }catch(e){
        report.textContent=e.message===mismatch?mismatch:'无法在此浏览器保存。仍可选择「仅本次载入」练习。';
      }finally{input.value='';btn.disabled=false}
    };
    host.prepend(btn,input);
  }
  function forgetControl(parent){
    const button=document.createElement('button');
    button.type='button';button.id='forgetShelf';button.textContent='移除本机跟读库';
    button.onclick=async()=>{
      if(!confirm('从此浏览器移除已保存的课程与导入记录？练习进度和笔记会保留，刷新页面后可重新加载。'))return;
      try{
        await forgetAccess();
      }catch(e){
        try{if(await storage('get'))throw e}
        catch{button.textContent='移除失败，请重试';return}
      }
      location.reload();
    };
    parent.append(button);
  }
  function links(parent,library){
    const section=document.createElement('section');
    section.className='onDevice';
    const heading=document.createElement('h2');
    heading.textContent='个人跟读库 · '+library.list.length+' 篇';
    section.append(heading);
    for(const r of library.list){
      const a=document.createElement('a');
      a.href='index.html?episode='+r.id;a.textContent=r.title;
      section.append(a);
    }
    forgetControl(section);parent.prepend(section);
  }
  // Match the rounding repair in scripts/timing.py for the three Chinese talks.
  function trim(ep){
    let prev;
    for(const seg of ep.segments){
      if(seg.ns||!seg.s.length)continue;
      let limit=seg.s[0];
      if(prev&&prev.e.at(-1)>limit){
        if(prev.e.at(-1)-limit>10)throw Error(mismatch);
        for(let i=prev.e.length-1;i>=0&&prev.e[i]>limit;i--){
          prev.e[i]=limit;
          limit=prev.s[i]=Math.min(limit-1,prev.s[i]);
        }
      }
      prev=seg;
    }
    ep.sentences.slice(1).forEach(([next],i)=>{
      const pair=ep.sentences[i];
      if(pair[1]-next>.100001||pair[0]>=next)throw Error(mismatch);
      pair[1]=Math.min(pair[1],next);
    });
  }
  async function mount(library,id){
    const record=library.list.find(r=>r.id===id);
    if(!record)return false;
    const episode=library.byId.get(id),zh=record.channel==='chinese-speeches',ted=record.channel==='english-speeches';
    if(zh)trim(episode);
    episode.source=record.source;
    const channel=zh?{id:'chinese-speeches',slug:'chinese',name:'中文演讲',code:'中'}
      :ted?{id:'english-speeches',slug:'english',name:'英文演讲',code:'TED'}
      :{id:'machine-gods',slug:'machine-gods',name:'Machine Gods',code:'MG'};
    const playlist=library.list.filter(r=>r.channel===channel.id).sort((a,b)=>b.date.localeCompare(a.date));
    const catalog=playlist.map(r=>library.byId.get(r.id)).filter(Boolean);
    const words=new Set(episode.segments.flatMap(s=>(s.notes||[]).map(n=>n.term.toLowerCase())));
    const terms=Object.fromEntries(Object.entries(library.terms).filter(([k])=>words.has(k)));
    const css=document.createElement('link');css.rel='stylesheet';css.href='../room.css?v=5';
    await new Promise((resolve,reject)=>{
      css.onload=resolve;css.onerror=reject;document.head.append(css);
    });
    const mediaHost=practiceLibrary?.[id]?.link&&new URL(practiceLibrary[id].link).hostname;
    if(mediaHost&&/^(npr\.simplecastaudio\.com|alicdn\.yixi\.tv|py\.tedcdn\.com)$/.test(mediaHost)){
      const pre=document.createElement('link');pre.rel='preconnect';pre.href='https://'+mediaHost;pre.crossOrigin='anonymous';
      document.head.append(pre);
    }
    document.getElementById('basicStyle').disabled=true;
    document.title=episode.title+' · 个人跟读室';
    document.body.replaceChildren(shell.content.cloneNode(true));
    const shelf=document.createElement('div');
    shelf.id='savedShelf';
    const home=document.createElement('a');home.href='index.html';home.textContent=status+' ↗';
    shelf.append(home);forgetControl(shelf);
    document.getElementById('epSource').after(shelf);
    startStudio({episode,channel,playlist,catalog,terms,insight:library.insights[id],embed:practiceLibrary?.[id]?.embed||''},true);
    return true;
  }
  window.addEventListener('storage',e=>{if(e.key==='shadowing-shelf-change'||e.key===null)location.reload()});
  window.addEventListener('pageshow',e=>{if(e.persisted&&document.getElementById('forgetShelf'))location.reload()});
  return {choose,read,mount,links,forgetControl,verify,forgetAccess,cachedLibrary,saveLibrary,
    cachedText:k=>timed(storage('get',undefined,k)),saveText:(k,text)=>storage('put',text,k)};
})();
