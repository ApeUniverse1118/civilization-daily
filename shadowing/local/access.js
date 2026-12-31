'use strict';
// Public course library. No passcode, no upload, no external data requests.
const access=(()=>{
 const digest=document.getElementById('studioShell').dataset.digest;
 let cached;
 function showLoading(got,total){
  const pct=total?Math.min(100,Math.round(got*100/total)):0;
  const detail=total?'正在加载课程 '+pct+'%（'+(got/1048576).toFixed(1)+' / '+(total/1048576).toFixed(1)+' MB）…':'正在加载课程…（首次打开约 1.3 MB）';
  main.innerHTML='<section class="access"><div class="accessCard">'+
   '<span class="accessIcon" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 5h16v14H4zM4 10h16M9 15h6"/></svg></span>'+
   '<div class="accessLabel">SHADOWING　/　跟读室</div><h1>正在打开跟读室</h1>'+
   '<p id="gateStatus" role="status">'+detail+'</p></div></section>';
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
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const raw=await new Response(stream).text();
  return {library:await studyShelf.verify(raw),raw};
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
  if(!library){
   // A channel page may still be warming the shared cache. Wait briefly so we
   // reuse that download instead of fetching the same 1.24 MB file twice.
   let warm=0;
   try{warm=Number(sessionStorage.getItem('shadowing-warm')||0)}catch{}
   if(warm&&Date.now()-warm<30000){
    for(let i=0;i<30&&!library;i++){
     await new Promise(r=>setTimeout(r,250));
     try{library=await studyShelf.cachedLibrary()}catch{}
    }
   }
  }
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
