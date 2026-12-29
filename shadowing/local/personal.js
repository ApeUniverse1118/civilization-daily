/* Read the user's existing snapshot strictly as data. Never evaluate its markup. */
function personal(container,report,chosen=null){
 const row=document.createElement('section');
 row.innerHTML='<h2>个人跟读库（备用）</h2><p>主流程请使用个人授权码自动解锁完整课程，无需选择文件。以下仅用于没有授权码时临时读取自己的 WorkBuddy V35 备份。</p><div class="foot"><button class="upload" id="chooseSnapshot">仅本次载入</button></div><div id="privateList"></div>';
 if(chosen)row.innerHTML='<button class="upload" id="chooseSnapshot">仅本次载入</button><div id="privateList" hidden></div>';
 container.append(row);
 studyShelf.choose(chosen?row:row.querySelector('.foot'),report,chosen);
 const file=document.createElement('input');file.type='file';file.accept='.html,.htm';
 row.querySelector('#chooseSnapshot').onclick=()=>file.click();
 file.onchange=async()=>{
   const list=row.querySelector('#privateList');
   list.replaceChildren();
   report.textContent='';
   try{
     const f=file.files[0];
     if(!f||f.size>16000000)throw Error('请选择小于 16 MB 的 V35 文件。');
     const lines=(await f.text()).split(/\r?\n/);
     const all=[];
     for(const name of ['LESSONS','CHINESE_SPEECHES','ENGLISH_SPEECHES']){
       const line=lines.find(t=>t.startsWith('const '+name+' = '));
       if(!line)continue;
       const entries=JSON.parse(line.slice(line.indexOf('=')+1).trim().replace(/;$/,''));
       for(const ep of entries){
         const src=new URL(ep.audio),zh=name==='CHINESE_SPEECHES',ted=name==='ENGLISH_SPEECHES';
         const host=zh?'alicdn.yixi.tv':(ted?'py.tedcdn.com':'npr.simplecastaudio.com');
         if(src.protocol!=='https:'||src.hostname!==host||src.username||src.password||src.port||src.search)continue;
         if(!zh&&!ted&&!src.pathname.endsWith('/audio/128/default.mp3'))continue;
         if(!Number.isFinite(ep.duration)||ep.duration<=0||!Array.isArray(ep.segments)||!ep.segments.length)continue;
         const groups=ep.segments.map(s=>{
           if(!Array.isArray(s.s)||!s.s.length||s.s.some(t=>!Number.isFinite(t)||t<0)||!Array.isArray(s.e)||!Number.isFinite(s.e.at(-1))||typeof s.t!=='string')throw Error('时间轴格式无效。');
           const words=s.t.split(' '),parts=[];
           if(words.length!==s.s.length||s.s.length!==s.e.length)throw Error('时间轴与文字数量不符。');
           let a=0;
           for(let b=1;b<=words.length;b++){
             if(b===words.length||b-a>=32||/[.!?。！？]$/.test(words[b-1])){
               parts.push([words.slice(a,b).join(' '),s.s.slice(a,b),s.e[b-1]]);a=b;
             }
           }
           return [ep.speakers[s.sp]||'',s.cn||'',!!s.ad,parts];
         });
         const base=zh?'https://www.yixi.tv/':(ted?'https://www.ted.com/talks/':'https://machinegods.fm/transcripts/');
         all.push({id:ep.id,groups,title:String(ep.title),duration:ep.duration,source:base,audio:src.href,personal:true,zh,channelId:zh?'chinese-speeches':(ted?'english-speeches':'machine-gods')});
       }
     }
     if(!all.length)throw Error('没有识别出支持的原声和时间轴。');
     if(chosen){
       const ep=all.find(item=>item.id===chosen.id&&item.audio===chosen.audio);
       if(!ep){report.textContent='备份里没有这期的同版音频，请核对备份。';return}
       openFile=ep;location.hash='/personal';return;
     }
     for(const ep of all){
       const btn=document.createElement('button');
       btn.type='button';btn.className='item';btn.style.width='100%';btn.style.textAlign='left';
       btn.textContent=ep.title+'　→';
       btn.onclick=()=>{openFile=ep;location.hash='/personal'};
       list.append(btn);
     }
     report.textContent='已读取 '+all.length+' 篇。选择节目开始跟读。';
   }catch(err){report.textContent='读取失败。请检查文件是否为完整的 V35 跟读网页。'}
   file.value='';
 };
}
