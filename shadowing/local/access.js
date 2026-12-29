'use strict';
// This is a locally decrypted course library. No code, user file or verification
// request is sent to the server. The public package alone contains no key.
const access=(()=>{
 const digest=document.getElementById('studioShell').dataset.digest;
 const encoder=new TextEncoder();
 let cached;
 function progress(got,total){
   const note=document.getElementById('gateStatus');
   if(!note||!total)return;
   const pct=Math.min(100,Math.round(got*100/total));
   note.textContent='正在加载课程包 '+pct+'%（'+(got/1048576).toFixed(1)+' / '+(total/1048576).toFixed(1)+' MB）…';
 }
 async function download(){
   let lastError;
   for(let attempt=0;attempt<3;attempt++){
     const controller=new AbortController();
     const timeout=setTimeout(()=>controller.abort(),120000);
     try{
       const response=await fetch('library.bin?v='+digest,{credentials:'omit',redirect:'error',signal:controller.signal});
       if(!response.ok||!response.body)throw Error();
       const total=Number(response.headers.get('content-length'))||0;
       const reader=response.body.getReader(),chunks=[];let got=0;
       for(;;){
         const {done,value}=await reader.read();
         if(done)break;
         chunks.push(value);got+=value.length;progress(got,total);
       }
       const bytes=new Uint8Array(got);let off=0;
       for(const c of chunks){bytes.set(c,off);off+=c.length}
       if(bytes.length<32||bytes.length>16000000||bytes[0]!==83||bytes[1]!==77||bytes[2]!==49||bytes[3]!==0)throw Error();
       return bytes;
     }catch(e){lastError=e}
     finally{clearTimeout(timeout)}
   }
   throw lastError;
 }
 async function open(record){
   const bytes=record.version===digest&&record.bytes?record.bytes:(cached||=await download());
   const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(4,16),additionalData:encoder.encode(digest)},record.secret,bytes.subarray(16));
   const stream=new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'));
   const library=await studyShelf.verify(await new Response(stream).text());
   return {library,record:{version:digest,bytes,secret:record.secret}};
 }
 async function restore(){
   const saved=await studyShelf.saved();
   if(!saved)return;
   if(typeof saved==='string')return studyShelf.verify(saved);
   const result=await open(saved);
   if(saved.version!==digest)await studyShelf.save(result.record);
   return result.library;
 }
 function promptCode(id,problem){
   const selection=Object.hasOwn(practiceLibrary,id)?practiceLibrary[id]:null;
   const entries=Object.values(practiceLibrary);
   main.innerHTML='<section class="access"><div class="accessCard">'+
    '<span class="accessIcon" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 1 1 8 0v3M12 14v3"/></svg></span>'+
    '<div class="accessLabel">SHADOWING　/　个人跟读库</div><h1>解锁跟读室</h1>'+
    '<p id="selectedTitle"></p><form id="unlock" autocomplete="off">'+
    '<label for="passcode">个人授权码</label><div class="secretBox">'+
    '<input id="passcode" type="password" placeholder="粘贴授权码" required autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="80">'+
    '<button id="reveal" type="button" aria-pressed="false">显示</button></div>'+
    '<label class="trust"><input id="trust" type="checkbox" checked> 记住此设备</label>'+
    '<button id="enter" type="submit">进入跟读室　→</button><p role="status" id="gateStatus"></p></form>'+
    '<p class="accessTip">授权码仅在浏览器内使用。共用设备请取消勾选。</p>'+
    '<a id="basicReader"></a></div></section>';
   document.title='个人跟读库 · Shadowing';
   if($('selectedTitle'))$('selectedTitle').textContent=selection?selection.title:'共 '+entries.length+' 篇 · Machine Gods、中文演讲与英文演讲';
   if($('basicReader')){
     $('basicReader').href='index.html?listen=1'+(selection?'&episode='+selection.id:'');
     $('basicReader').textContent=selection?'只听原声 →':'本地音频与字幕 →';
   }
   const field=$('passcode'),submit=$('enter'),report=$('gateStatus');
   if(problem)report.textContent=problem;
   $('reveal').onclick=()=>{
     const show=field.type==='password';
     field.type=show?'text':'password';$('reveal').textContent=show?'隐藏':'显示';
     $('reveal').setAttribute('aria-pressed',String(show));
   };
   $('unlock').onsubmit=async e=>{
     e.preventDefault();if(submit.disabled)return;
     if(!window.isSecureContext||!crypto.subtle||!window.DecompressionStream){
       report.textContent='请在新版 Chrome、Edge 或 Safari 中使用 HTTPS 链接。';return;
     }
     const code=field.value.replace(/[\s-]/g,'').toUpperCase();
     if(!/^[A-F0-9]{32}$/.test(code)){report.textContent='请检查授权码，需包含 8 组，每组 4 位。';return}
     const remember=$('trust').checked;
     submit.disabled=true;submit.textContent='正在打开课程…';report.textContent='';
     const slowNote=setTimeout(()=>{if(submit.disabled&&!report.textContent)report.textContent='首次加载课程包（约 1.1 MB），请保持网络畅通…'},6000);
     try{
       const secret=await crypto.subtle.importKey('raw',Uint8Array.from(code.match(/../g),x=>parseInt(x,16)),'AES-GCM',false,['decrypt']);
       const {library,record}=await open({secret});
       field.value='';
       const target=selection?.id||library.list[0].id;
       let saved=false;
       if(remember){
         try{await studyShelf.save(record);saved=true}catch{}
       }
       if(!id)history.replaceState(null,'','index.html?episode='+target);
       if(!await studyShelf.mount(library,target))throw Error();
       if(!saved){
         const link=$('savedShelf')?.querySelector('a');
         if(link)link.textContent=remember?'此浏览器未能保存，仅本页有效':'仅本页解锁';
       }
     }catch(error){
       report.textContent=error.message.startsWith('课程包加载')?error.message:'未能解锁，请检查授权码或刷新页面后重试。';
       field.select();
     }finally{clearTimeout(slowNote);submit.disabled=false;submit.textContent='进入跟读室　→'}
   };
 }
 async function start(id){
   let library,problem='';
   try{library=await restore()}catch(e){problem=e.message.startsWith('课程包加载')?e.message:'设备授权暂不可用，请重新输入授权码。'}
   if(library&&id&&await studyShelf.mount(library,id))return;
   if(library&&!id){studyShelf.links(main,library);return}
   promptCode(id,problem);
 }
 async function lock(){
   cached=undefined;
   try{await studyShelf.forgetAccess()}catch{}
   location.reload();
 }
 return {start,lock};
})();
