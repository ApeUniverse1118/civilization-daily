'use strict';
// Public course library. No passcode, no upload, no external data requests.
// Opens one small verified episode package first (~20-113 KB), then reuses the
// full library cache warmed in the background if it is already available.
const access=(()=>{
 const digest=document.getElementById('studioShell').dataset.digest;
 const sha256=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('');
 const inflate=async bytes=>new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
 let cached;
 function showLoading(got,total){
  const pct=total?Math.min(100,Math.round(got*100/total)):0;
  const detail=total?'正在加载课程 '+pct+'%（'+(got/1048576).toFixed(1)+' / '+(total/1048576).toFixed(1)+' MB）…':'正在加载课程…（首次打开约 1.3 MB）';
  main.innerHTML='<section class="access"><div class="accessCard">'+
   '<span class="accessIcon" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 5h16v14H4zM4 10h16M9 15h6"/></svg></span>'+
   '<div class="accessLabel">SHADOWING　/　跟读室</div><h1>正在打开跟读室</h1>'+
   '<p id="gateStatus" role="status">'+detail+'</p></div></section>';
 }
 async function fetchGzip(url,limit=45000){
  let lastError;
  for(let attempt=0;attempt<3;attempt++){
   const controller=new AbortController();
   const timeout=setTimeout(()=>controller.abort(),limit);
   try{
    const response=await fetch(url,{credentials:'omit',redirect:'error',signal:controller.signal});
    if(!response.ok||!response.body)throw Error();
    const bytes=new Uint8Array(await response.arrayBuffer());
    if(bytes.length<32||bytes.length>16000000||bytes[0]!==0x1f||bytes[1]!==0x8b)throw Error();
    return bytes;
   }catch(e){lastError=e}
   finally{clearTimeout(timeout)}
  }
  throw lastError;
 }
 async function download(){
  let lastError;
  for(let attempt=0;attempt<3;attempt++){
   const controller=new AbortController();
   const timeout=setTimeout(()=>controller.abort(),180000);
   try{
    const response=await fetch('library.jsonl.gz?v='+digest,{credentials:'omit',redirect:'error',signal:controller.signal});
    if(!response.ok||!response.body)throw Error();
    const total=Number(response.headers.get('content-length'))||0;
    const reader=response.body.getReader(),chunks=[];let got=0;
    for(;;){
     const {done,value}=await reader.read();
     if(done)break;
     chunks.push(value);got+=value.length;showLoading(got,total);
    }
    const bytes=new Uint8Array(got);let off=0;
    for(const c of chunks){bytes.set(c,off);off+=c.length}
    if(bytes.length<32||bytes.length>16000000||bytes[0]!==0x1f||bytes[1]!==0x8b)throw Error();
    return bytes;
   }catch(e){lastError=e}
   finally{clearTimeout(timeout)}
  }
  throw lastError;
 }
 async function load(){
  const bytes=cached||=await download();
  const raw=await inflate(bytes);
  return {library:await studyShelf.verify(raw),raw};
 }
 async function manifest(){
  const key='public-episode-v1:manifest';
  let raw;
  try{raw=await studyShelf.cachedText(key)}catch{}
  if(raw){
   try{
    const data=JSON.parse(raw);
    if(data.digest===digest&&Array.isArray(data.list)&&data.episodes)return data;
   }catch{}
  }
  raw=await inflate(await fetchGzip('manifest.json.gz?v='+digest));
  const data=JSON.parse(raw);
  if(data.digest!==digest||!Array.isArray(data.list)||!data.episodes)throw Error('Manifest digest mismatch');
  studyShelf.saveText(key,raw).catch(()=>{});
  return data;
 }
 async function episode(id,meta){
  const key='public-episode-v1:'+id;
  let raw;
  try{raw=await studyShelf.cachedText(key)}catch{}
  if(raw&&await sha256(raw)===meta.digest)return raw;
  raw=await inflate(await fetchGzip('episodes/'+id+'.json.gz?v='+digest));
  if(await sha256(raw)!==meta.digest)throw Error('Episode digest mismatch');
  studyShelf.saveText(key,raw).catch(()=>{});
  return raw;
 }
 async function single(id){
  const data=await manifest();
  const selection=data.list.find(r=>r.id===id)||data.list[0];
  if(!selection||!data.episodes[selection.id])throw Error('Episode not in manifest');
  const payload=JSON.parse(await episode(selection.id,data.episodes[selection.id]));
  if(!payload||!payload.episode||payload.episode.id!==selection.id)throw Error('Invalid episode package');
  return {id:selection.id,library:{
   byId:new Map([[selection.id,payload.episode]]),
   list:data.list,
   terms:payload.terms||{},
   insights:{[selection.id]:payload.insight}
  }};
 }
 function failed(id,problem){
  const selection=Object.hasOwn(practiceLibrary,id)?practiceLibrary[id]:null;
  main.innerHTML='<section class="access"><div class="accessCard">'+
   '<span class="accessIcon" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 8v5m0 3h.01"/></svg></span>'+
   '<div class="accessLabel">SHADOWING　/　跟读室</div><h1>暂时没能打开课程</h1>'+
   '<p id="gateStatus" role="status"></p>'+
   '<button id="enter" type="button">重新加载　→</button><a id="basicReader"></a></div></section>';
  document.title='跟读室 · Shadowing';
  $('gateStatus').textContent=problem;
  if($('basicReader')){
   $('basicReader').href='index.html?listen=1'+(selection?'&episode='+selection.id:'');
   $('basicReader').textContent=selection?'只听原声 →':'本地音频与字幕 →';
  }
  $('enter').onclick=()=>{cached=undefined;start(id)};
 }
 async function start(id){
  let library,problem='';
  try{library=await studyShelf.cachedLibrary()}catch{}
  if(library&&id&&await studyShelf.mount(library,id))return;
  if(!id){
   let list=library?library.list:null;
   if(!list)try{list=(await manifest()).list}catch{}
   if(list){studyShelf.links(main,{list});return}
  }
  if(id)try{
   const singleResult=await single(id);
   if(await studyShelf.mount(singleResult.library,singleResult.id))return;
  }catch(e){problem='课程加载失败，请检查网络后重试。'}
  if(!library){
   showLoading(0,0);
   try{
    const result=await load();library=result.library;
    studyShelf.saveLibrary(result.raw).catch(()=>{});
   }catch(e){problem='课程加载失败，请检查网络后重试。'}
  }
  if(!library){failed(id,problem);return}
  if(id&&await studyShelf.mount(library,id))return;
  studyShelf.links(main,library);
 }
 return {start};
})();
