'use strict';
const $=id=>document.getElementById(id);
const h=v=>String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const ext=(url,label)=>'<a href="'+h(url)+'" target="_blank" rel="noopener noreferrer">'+h(label)+' ↗</a>';
const pad=x=>String(x).padStart(2,'0');
const clock=x=>pad(Math.floor(x/60))+':'+pad(Math.floor(x%60));
const path=(c,e)=>'#/'+c.slug+(e?'/'+e.id:'');
const linkset=c=>'<div class="linkset">'+ext(c.listen,'节目原声')+ext(c.texts,'原站文稿')+ext(c.rss,'RSS')+'</div>';
const main=$('main');
let dispose=()=>{}, openFile=null;
function readCues(raw){
  const time=t=>t.replace(',','.').split(':').reduce((n,part)=>n*60+Number(part),0);
  const blocks=raw.replace(/\r/g,'').split(/\n\s*\n/),groups=[];
  let last=0;
  for(const b of blocks){
    const m=b.match(/^(?:\d+\s*\n)?((?:\d+:)?\d\d:\d\d[,.]\d{3})\s*-->\s*((?:\d+:)?\d\d:\d\d[,.]\d{3})[^\n]*\n([\s\S]+)/m);
    if(!m)continue;
    const a=time(m[1]),z=time(m[2]),txt=m[3].replace(/<[^>]*>/g,'').trim();
    if(!txt)continue;
    if(a<last||z<=a||!isFinite(z))throw Error('请使用单轨、按时间排列且无重叠的字幕。');
    groups.push(['','',false,[[txt,[Math.round(a*100)],Math.round(z*100)]]]);last=z;
  }
  if(!groups.length) throw Error('未识别到有效时间轴，请使用 UTF-8 编码的 SRT 或 VTT。');
  return {groups,duration:last};
}
function bindImport(){
  $('import').onclick=()=>{
    const el=document.createElement('input'),route=location.hash;
    el.type='file';el.multiple=true;el.accept='audio/*,video/mp4,.srt,.vtt';
    el.onchange=async()=>{
      const files=[...el.files],sub=files.find(f=>/\.(srt|vtt)$/i.test(f.name)),audio=files.find(f=>f!==sub);
      try{
        if(!audio||!sub||files.length!==2||sub.size>4000000)throw Error('请同时选择一份音频和一份不超过 4 MB 的 SRT / VTT 字幕。');
        const parsed=readCues(await sub.text());
        if(route!==location.hash)return;
        openFile={...parsed,title:audio.name,file:audio,back:route||'#/'};
        location.hash='/local';
      }catch(e){if($('notice'))$('notice').textContent=e.message}
    };
    el.click();
  };
}
function room(c,ep){
  main.replaceChildren($('lesson').content.cloneNode(true));
  const file=!!ep.file,box=$('lines'),cues=[],panel=$('sources'),msg=$('hint'),track=$('track');
  $('heading').textContent=ep.title;
  $('up').href=file?ep.back:path(c);$('up').textContent='← '+(file?'返回':c.label);
  $('sub').textContent=file?'本机文件 · 逐句时间轴':(ep.personal?'本机文稿':ep.date)+'　/　'+clock(ep.duration)+'　/　点词可跳转';
  $('info').innerHTML=file?'仅在此标签页使用，离开后需重新选择文件。':ext(ep.source,'节目原页')+' · '+ext(ep.audio,'打开音频')+' · '+ext(c.texts,'文稿索引');
  $('online').hidden=$('probe').hidden=file;
  let stopTest=null;
  $('probe').onclick=()=>{
    if(stopTest){stopTest();return}
    pause();
    stopTest=audioCheck.run({
      src:ep.audio,duration:ep.duration,first:cues[0].a,button:$('probe'),
      report(text,kind){$('report').textContent=text;if(kind)stopTest=null}
    });
  };
  const html=[];
  ep.groups.forEach(([name,cn,ad,lines])=>{
    html.push('<article class="segment"><div class="byline"><span class="stamp">'+clock(lines[0][1][0]/100)+'</span>'+h(name)+(ad?' · 广告':'')+'</div><div class="columns"><div class="sourceText">');
    lines.forEach(([text,starts,end],j)=>{
      const times=starts.map(x=>x/100),a=times[0],i=cues.length;
      cues.push({a,b:Math.max(a+.03,end/100),text,times,ad});
      const words=(file?[text]:text.split(' ')).map((w,k)=>'<span data-k="'+k+'">'+h(w)+'</span>').join(ep.zh?'':' ');
      html.push('<span role="button" tabindex="0" class="sentence" data-i="'+i+'">'+words+'</span> ');
    });
    html.push('</div>'+(cn?'<p class="cn">'+h(cn)+'</p>':'')+'</div></article>');
  });
  box.innerHTML=html.join('');
  const rows=box.querySelectorAll('.sentence'),speed=()=>parseFloat($('speed').value),mode=()=>$('mode').value;
  let current=-1,point=0,len=ep.duration,media=null,kind='',blob='',bad=false,retried=false;
  let busy=false,playing=false,timer,delay,frame,token=0,reading,activeWord,follow=true,closed=false,stamp=0;
  const synth=window.speechSynthesis;
  const key='shadow:v1:'+c?.slug+':'+ep.id;
  function save(force=false){
    if(file||ep.personal||(!force&&Date.now()-stamp<1500))return;
    stamp=Date.now();
    try{localStorage.setItem(key,JSON.stringify({point,speed:speed()}));localStorage.setItem('shadow:last',JSON.stringify({channel:c.slug,id:ep.id}))}catch{}
  }
  function center(){const r=rows[current];box.scrollTop+=r.getBoundingClientRect().top-box.getBoundingClientRect().top-box.clientHeight*.28}
  function paint(t,which){
    point=Math.min(Math.max(0,t),len);
    track.max=len;track.value=point;
    $('position').textContent=clock(point)+' / '+clock(len);
    let i=which??current;
    if(which===undefined){
      let l=0,r=cues.length;
      while(l<r){const m=(l+r)>>1;if(cues[m].a<=point+.001)l=m+1;else r=m}
      i=Math.max(0,l-1);
    }
    if(current!==i){
      rows[current]?.classList.remove('active');current=i;rows[i].classList.add('active');
      if(follow)center();
    }
    const cue=cues[i];
    let k=cue.times.length-1;
    while(k>=0&&cue.times[k]>point+.001)k--;
    const word=(file||ep.audioOnly||kind==='voice'||point>=cue.b)?null:rows[i].querySelector('[data-k="'+k+'"]');
    if(activeWord!==word){activeWord?.classList.remove('said');word?.classList.add('said');activeWord=word}
  }
  function state(on,text){
    playing=on;
    $('play').setAttribute('aria-label',on?'暂停':'播放');
    $('play').innerHTML='<svg viewBox="0 0 24 24"><path d="'+(on?'M5 4h5v16H5z M14 4h5v16h-5z':'M6 3v18l15-9z')+'"/></svg>';
    $('signal').textContent=text||({net:'网络原声',alt:'备用原声',file:'本机音频',voice:'本机朗读'}[kind])+(on?' · 播放中':'');
  }
  function notice(text){msg.textContent=text;if(text){panel.open=true}}
  function pause(){
    token++;clearTimeout(delay);clearTimeout(timer);timer=null;cancelAnimationFrame(frame);busy=false;
    media?.pause();
    if(reading){reading=null;synth.cancel()}
    state(false,bad?'版本不符':undefined);
  }
  function release(){
    pause();
    if(media){const old=media;media=null;old.removeAttribute('src');old.load();old.remove?.()}
    if(blob){URL.revokeObjectURL(blob);blob=''}
  }
  function fail(reason){
    if(kind==='net'&&ep.alternate&&playing&&!bad){
      attach(null,ep.alternate);
      msg.textContent='原线路不可用，正在尝试已核对的同版备用原声。';
      start();return;
    }
    if(ep.audioOnly&&kind==='net'&&playing&&!retried&&!bad&&[2,4].includes(media?.error?.code)){
      retried=true;release();state(true,'正在重试原声…');
      delay=setTimeout(()=>{if(playing&&!closed){attach();start()}},1200);
      return;
    }
    const recovery=ep.embed?' 可切换至「NPR 官方播放器」或重试原声。':' 可重试、打开节目原页或选择同版音频。';
    pause();state(false,'原声未就绪');notice(reason+(ep.audioOnly?recovery:' 可重试、选择同版音频或使用本机朗读。'));
  }
  function watch(m){
    if(timer!=null)return;
    const waiting=()=>m===media&&playing&&!closed&&!busy;
    timer=setTimeout(()=>{
      if(!waiting())return;
      state(true,'连接较慢，继续缓冲…');
      timer=setTimeout(()=>{
        if(waiting())fail('原声等待超过 35 秒。');
      },audioCheck.limit-8000);
    },8000);
  }
  function ready(m){
    const d=m.duration;
    if(!Number.isFinite(d)||d<=0){bad=true;fail('音频时长不可用。');return}
    if(file?d+0.5<ep.duration:Math.abs(d-ep.duration)>3){
      bad=true;pause();notice('音频 '+clock(d)+'，字幕参考 '+clock(ep.duration)+'，可能是不同剪辑。已暂停同步，请更换文件。');return;
    }
    len=d;m.playbackRate=speed();m.currentTime=point;paint(point,current);
  }
  function attach(f,url=ep.audio){
    stopTest?.();release();kind=f?'file':url===ep.audio?'net':'alt';bad=false;notice('');panel.open=false;
    len=ep.duration;
    const m=media=new Audio();m.preload='none';
    if(ep.audioOnly){m.id='lessonMedia';m.hidden=true;panel.append(m)}
    const bind=(event,fn)=>m.addEventListener(event,()=>{if(media===m&&!closed)fn()});
    bind('loadedmetadata',()=>ready(m));
    bind('waiting',()=>{if(playing){state(true,'缓冲中…');watch(m)}});
    bind('playing',()=>{if(!playing||bad){m.pause();return}clearTimeout(timer);timer=null;state(true);msg.textContent='';tick()});
    bind('timeupdate',()=>{if(playing&&!busy&&!m.seeking)sync()});
    bind('ended',()=>{if(playing&&!busy){if(mode()==='loop')jump(current);else finish()}});
    bind('error',()=>{if(!bad)fail((['','请求被中断。','音频网络错误。','音频解码失败。','链接不可用或格式不支持。'][m.error?.code]||'音频打开失败。')+(f?'':'来源 '+new URL(url).hostname+'。'))});
    m.src=f?(blob=URL.createObjectURL(f)):url;
    state(false);paint(point,current);
    if(f){m.preload='metadata';m.load()}
  }
  function finish(){pause();paint(cues[0].a,0);state(false,'已结束');save(true)}
  function boundary(){
    const i=current,cue=cues[i],repeat=mode()==='loop';
    pause();
    if(repeat){jump(i);return}
    if(i===cues.length-1){finish();return}
    if(mode()==='gap'){
      const ms=$('gap').value==='auto'?Math.max(1,(cue.b-cue.a)/speed()):Number($('gap').value);
      busy=true;state(true,'请跟读 · '+ms.toFixed(1)+'s');
      delay=setTimeout(()=>jump(i+1),ms*1000);
    }else jump(i+1);
  }
  function sync(){
    if(!media||!playing||busy||media.seeking||bad||media.readyState<2)return;
    const t=media.currentTime, cue=cues[current];
    if(mode()!=='flow' && t>=cue.b-.012){boundary();return}
    paint(t,mode()==='flow'?undefined:current);save();
  }
  function tick(){cancelAnimationFrame(frame);sync();if(playing&&!busy&&media&&!media.paused)frame=requestAnimationFrame(tick)}
  function voiceFor(text){
    const lang=/[\u3400-\u9fff]/.test(text)?'zh':'en';
    return synth?.getVoices().find(v=>v.localService&&v.lang.toLowerCase().startsWith(lang));
  }
  function speak(){
    const cue=cues[current],v=voiceFor(cue.text);
    if(!v){fail('未检测到对应语言的离线语音。');return}
    const u=reading=new SpeechSynthesisUtterance(cue.text);
    u.voice=v;u.lang=v.lang;u.rate=speed();
    u.onend=()=>{if(reading!==u)return;reading=null;boundary()};
    u.onerror=()=>{if(reading===u)fail('本机朗读未能启动。')};
    state(true,'本机朗读 · 非原声');synth.speak(u);
  }
  function start(){
    stopTest?.();
    if(bad){panel.open=true;return}
    if(kind==='voice'){speak();return}
    if(!media&&ep.audioOnly)attach();
    const m=media,n=++token;
    if(m.error){fail('请重新加载音频。');return}
    if(mode()!=='flow'&&point>=cues[current].b-.02)paint(cues[current].a,current);
    if(m.readyState>=1)m.currentTime=point;
    state(true,'正在连接…');watch(m);
    m.playbackRate=speed();
    m.play().catch(err=>{if(n===token&&media===m)fail(err.name==='NotAllowedError'?'浏览器阻止播放，请手动重试。':'无法播放音频。')});
  }
  function jump(i,k=0,run=true){
    pause();i=Math.min(cues.length-1,Math.max(i,0));follow=true;
    paint(kind==='voice'?cues[i].a:cues[i].times[k]??cues[i].a,i);save(true);
    if(run)start();
  }
  box.onclick=e=>{const b=e.target.closest('.sentence');if(b)jump(+b.dataset.i,Number(e.target.dataset.k)||0)};
  box.onkeydown=e=>{if(e.key==='Enter'&&e.target.matches('.sentence'))e.target.click()};
  for(const event of ['wheel','touchmove'])box.addEventListener(event,()=>{follow=false},{passive:true});
  $('follow').onclick=()=>{follow=true;center()};
  $('trans').hidden=!box.querySelector('.cn');
  if(!$('trans').hidden){box.classList.add('bilingual');$('trans').setAttribute('aria-pressed','true')}
  $('trans').onclick=()=>{$('trans').setAttribute('aria-pressed',box.classList.toggle('bilingual'));center()};
  $('prev').onclick=()=>jump(current-1);
  $('next').onclick=()=>jump(current+1);
  $('play').onclick=()=>{if(playing){pause();save(true)}else start()};
  $('mode').onchange=()=>{$('gapbox').hidden=mode()!=='gap';if(busy)jump(current+1)};
  $('speed').onchange=()=>{if(media)media.playbackRate=speed();else if(playing)jump(current);save(true)};
  let scrubRun=null;
  track.oninput=()=>{const t=+track.value;if(scrubRun===null){scrubRun=playing;pause()}paint(t)};
  track.onchange=()=>{if(scrubRun)start();scrubRun=null};
  $('online').onclick=()=>{retried=false;attach();start()};
  $('local').onclick=()=>$('localfile').click();
  $('localfile').onchange=e=>{const f=e.target.files[0];if(f)attach(f);e.target.value=''};
  synth?.getVoices();
  $('voice').onclick=()=>{
    if(!voiceFor(cues[current].text)){notice('这台设备尚未提供对应语言的离线语音。可以选择同版音频，或打开原站。');return}
    release();bad=false;kind='voice';notice('');panel.open=false;jump(current);
  };
  function keydown(e){
    if((e.code==='Space'&&e.target.matches('button:not(#play)'))||e.target.matches('select,input,summary')||e.altKey||e.ctrlKey||e.metaKey)return;
    if(e.code==='Space'||e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();if(e.repeat)return;
      $(e.code==='Space'?'play':e.key==='ArrowLeft'?'prev':'next').click();
    }
  }
  if(!file&&!ep.personal)try{
    const data=JSON.parse(localStorage.getItem(key));
    if(data&&data.point>0&&data.point<len)point=data.point;
    if(data&&[.5,.75,1,1.25,1.5].includes(data.speed))$('speed').value=data.speed+'×';
  }catch{}
  if(ep.audioOnly&&!point)point=cues[0].a;
  paint(point);attach(ep.file);
  if(ep.audioOnly)setupPractice(ep,rows,()=>{pause();stopTest?.()});
  const flush=()=>{stopTest?.();save(true)};
  document.addEventListener('keydown',keydown);window.addEventListener('pagehide',flush);
  dispose=()=>{flush();closed=true;stopTest?.();release();document.removeEventListener('keydown',keydown);window.removeEventListener('pagehide',flush)};
}

function render(){
 dispose(); dispose=()=>{};
 if(location.hash==='#/personal'&&openFile?.personal){room({slug:'local',label:'本地材料',texts:openFile.source},openFile);$('up').href='#/';return}
 if(location.hash==='#/local'&&openFile){room(null,openFile);return}
 openFile=null;
 if(typeof openPractice==='function'&&openPractice())return;
 main.innerHTML='<section class="intro"><div><a class="micro" href="../index.html">← 跟读室</a><h1>用自己的素材跟读</h1><p>同时选中一个有权使用的音频文件和一份配套字幕（SRT 或 VTT）。<br>只在本机播放，离开页面后需重新选择。</p><div class="foot"><button class="upload" id="import">选择音频和字幕</button></div><p id="notice" role="alert"></p></div></section>';
 bindImport();personal(main,$('notice'));
}
async function startPage(){
 const id=new URLSearchParams(location.search).get('episode');
 let library,problem='';
 try{library=await studyShelf.read()}
 catch(e){problem='个人跟读库未能打开，可重新导入或使用普通播放。'}
 if(library?.expired){
   render();
   const parent=$('extras')||main;
   const notice=document.createElement('p');
   notice.textContent='跟读材料版本已更新，请重新导入配套备份。';
   parent.append(notice);studyShelf.forgetControl(parent);
   window.addEventListener('hashchange',render);
   return;
 }
 if(id&&library){
   try{if(await studyShelf.mount(library,id))return}
   catch(e){
     console.error('Personal player unavailable',e.name);
     if(!document.getElementById('lesson')){
       const restart=document.createElement('a');
       restart.href='index.html';restart.textContent='播放器未能启动，返回个人跟读库';
       document.body.replaceChildren(restart);
       return;
     }
     problem='完整版加载失败，请刷新重试。';
   }
 }
 window.addEventListener('hashchange',render);render();
 if(!id&&library&&!location.hash)studyShelf.links(main,library);
 if(problem&&($('hint')||$('notice')))($('hint')||$('notice')).textContent=problem;
}
startPage();
