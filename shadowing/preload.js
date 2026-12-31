'use strict';
// Warm the public course library while the visitor browses channel pages.
// Shares the IndexedDB cache and SHA-256 digest with local/access.js.
(()=>{
 const script=document.currentScript;
 const digest=script&&script.dataset.digest;
 if(!/^[0-9a-f]{64}$/.test(digest||''))return;
 const url=new URL('local/library.jsonl.gz',script.src).href+'?v='+digest;
 const warmFlag='shadowing-warm';
 const sha256=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('');
 const store=(action,text)=>new Promise((resolve,reject)=>{
  const open=indexedDB.open('shadowing-library',1);
  open.onupgradeneeded=()=>open.result.createObjectStore('materials');
  open.onblocked=open.onerror=()=>reject(Error('storage unavailable'));
  open.onsuccess=()=>{
   const db=open.result;
   try{
    const tx=db.transaction('materials',action==='put'?'readwrite':'readonly');
    const s=tx.objectStore('materials');
    const req=action==='put'?s.put(text,'public-library-v1'):s.get('public-library-v1');
    tx.oncomplete=()=>resolve(req.result);
    tx.onabort=()=>reject(tx.error);
   }catch(e){reject(e)}finally{db.close()}
  };
 });
 async function warm(){
  try{
   const raw=await store('get');
   if(raw&&await sha256(raw)===digest)return;
   sessionStorage.setItem(warmFlag,String(Date.now()));
   const response=await fetch(url,{credentials:'omit',redirect:'error'});
   if(!response.ok||!response.body)throw Error();
   const buf=await response.arrayBuffer();
   if(buf.byteLength<32||buf.byteLength>16000000)throw Error();
   const text=await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
   if(await sha256(text)!==digest)throw Error();
   await store('put',text);
  }finally{
   try{sessionStorage.removeItem(warmFlag)}catch{}
  }
 }
 const task=warm().catch(()=>{});
 // Hold channel-card and "开始跟读" clicks briefly while the background
 // download finishes, so navigation never aborts an in-flight warmup.
 document.addEventListener('click',e=>{
  const a=e.target.closest('a.btn.practice, a.card');
  if(!a||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||a.target==='_blank')return;
  e.preventDefault();
  Promise.race([task,new Promise(r=>setTimeout(r,6000))]).then(()=>{location.href=a.href});
 });
})();
