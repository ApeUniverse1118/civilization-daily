'use strict';
function startStudio({episode,channel,playlist,terms,insight,embed='',catalog=[]},personalMode=false){
const pageNumber=playlist.findIndex(x=>x.id===episode.id)+1;
const pool=catalog.length?catalog:[episode];
const LESSONS=channel.id==='machine-gods'?pool:[];
const CHINESE_SPEECHES=channel.id==='chinese-speeches'?pool:[];
const ENGLISH_SPEECHES=channel.id==='english-speeches'?pool:[];
const CHANNELS=[channel], CURATED=terms, INSIGHTS={[episode.id]:insight};
if(!LESSONS.length&&!CHINESE_SPEECHES.length&&!ENGLISH_SPEECHES.length){document.getElementById('transcriptInner').textContent='课程数据未加载。';return;}

const $=id=>document.getElementById(id);
const viewHome=$('viewHome'), viewChannel=$('viewChannel'), viewPractice=$('viewPractice');
let routeReady=false;
const audio=$('audio'), transcript=$('transcript'), inner=$('transcriptInner');
const LS='mg-shadow-studio-v1';
const db=Object.assign({theme:'dark',lastEpisode:null,showCn:true,showNotes:true,eps:{}},
  (()=>{try{return JSON.parse(localStorage.getItem(LS)||'{}')}catch(e){return {}}})());
let LESSON=null, state=null;

db.p2 = Object.assign({
  smart:{ratio:1.2,min:2,max:8,on:false}, repeat:{on:false,n:2},
  insights:{tab:'summary',notes:{},judgment:{},role:'全部'}
}, db.p2||{});
let smartGap=!!db.p2.smart.on, smartRatio=Number(db.p2.smart.ratio)||1.2;
let smartMin=Number(db.p2.smart.min)||2, smartMax=Number(db.p2.smart.max)||8;
let repeatOn=!!db.p2.repeat.on, repeatN=Number(db.p2.repeat.n)||2, loopRepeats=0;
function getState(id){
  if(!db.eps[id])db.eps[id]={speed:1,follow:true,bookmarks:[],pos:0,gap:5};
  const st=db.eps[id];
  if(!Array.isArray(st.bookmarks))st.bookmarks=[];
  return st;
}
if(!db.gapV2){Object.keys(db.eps||{}).forEach(k=>{const e=db.eps[k];if(e&&e.gap===2)e.gap=5});db.gapV2=true;save()}

let UNITS=[], WORDS=[], PLAY_WORDS=[], SEG_EL=[], SEG_RANGE=[], SENTS=[], flatWords=[];
function spShort(name){
  if(!name||name==='NPR')return 'NPR';
  if(/[\u4e00-\u9fff]/.test(name))return name.slice(0,1);
  return name.split(' ').map(x=>x[0]).join('').slice(0,2).toUpperCase();
}
function fmt(sec){
  sec=Math.max(0,sec||0);
  const m=Math.floor(sec/60), s=Math.floor(sec%60);
  return String(m).padStart(2,'0')+':'+String(s).padStart(2,'0');
}
function fmtPrecise(sec){
  sec=Math.max(0,sec||0);
  const m=Math.floor(sec/60), s=Math.floor(sec%60), cs=Math.floor((sec%1)*100);
  return String(m).padStart(2,'0')+':'+String(s).padStart(2,'0')+'.'+String(cs).padStart(2,'0');
}

/* ---------- Build sentence-level learning units (official timestamps preserved) ---------- */
const NUM_RE=/\b\d+(?:[.,]\d+)?\b/;
const PROP_RE=/\b[A-Z][a-zA-Z]{2,}\b/;
const STOP_W=new Set('the a an and or but of to in for on with at by from as is are was were be been it its this that those these i you he she we they them his her our their my your not no yes so if then than when what who where why how all some any more most much many very just also only even still now here there about after before over under into out up down off again once because while until during through between among both each other another such same own too can could will would should may might must do does did done have has had having been yeah okay well like really know think'.split(' '));
function anchors(t){
  return {n:new Set(NUM_RE.exec(t)?t.match(NUM_RE)||[]:[]),p:new Set((t.match(PROP_RE)||[]).filter(w=>!STOP_W.has(w.toLowerCase())).map(w=>w.toLowerCase()))};
}

function deriveUnits(ep){
  if(ep.language==='zh'){
    const W=[],segRange=[],units=[];
    ep.segments.forEach((seg,si)=>{
      const ts=seg.t.split(' '),a=W.length;
      ts.forEach((raw,wi)=>{
        const s=seg.s[wi]/100,e=(seg.e[wi]!==undefined?seg.e[wi]:seg.s[wi]+12)/100;
        W.push({s,e,raw,fx:!!seg.ns,seg:si,wi});
      });
      segRange.push([a,W.length]);
      if(W.length>a)units.push({id:si+':0',si,ui:0,a,b:W.length,text:ts.join(''),sp:seg.sp,ad:false,ns:!!seg.ns,
        s:W[a].s,e:W[W.length-1].e,anchor:{n:new Set(),p:new Set()}});
    });
    return {W,units,segRange};
  }
  const W=[]; const segRange=[];
  ep.segments.forEach((seg,si)=>{
    const a=W.length, ts=seg.t.split(' ');
    ts.forEach((raw,wi)=>{
      const s=seg.s[wi]/100, e=(seg.e[wi]!==undefined?seg.e[wi]:seg.s[wi]+12)/100;
      W.push({s,e,raw,fx:/^\[.*\]$/.test(raw),seg:si,wi});
    });
    segRange.push([a,W.length]);
  });
  const lb=t=>{let lo=0,hi=W.length;while(lo<hi){const m=(lo+hi)>>1;if(W[m].s<t)lo=m+1;else hi=m}return lo};
  const slices=(ep.sentences||[]).map(([ss,se])=>{
    const a=lb(ss-0.005), b=Math.max(a+1,lb(se-0.005));
    return {ss,se,a:Math.min(a,W.length-1),b:Math.min(b,W.length)};
  });
  const chunksBySeg=ep.segments.map(()=>[]);
  slices.forEach(sl=>{
    const si=W[sl.a]?W[sl.a].seg:0;
    const [a0,b0]=segRange[si]||[0,W.length];
    const a=Math.max(a0,sl.a), b=Math.min(b0,sl.b);
    if(b<=a)return;
    if(b-a<=34){chunksBySeg[si].push([a,b]);return}
    let st=a;
    for(let k=a+12;k<b;k++){
      const gap=W[k].s-W[k-1].e;
      const punct=/[,;:—–]$/.test(W[k-1].raw)||W[k-1].raw.endsWith('--');
      if((k-st>=18&&(gap>=0.28||punct))||k-st>=32){chunksBySeg[si].push([st,k]);st=k}
    }
    if(st<b)chunksBySeg[si].push([st,b]);
  });
  const units=[];
  ep.segments.forEach((seg,si)=>{
    const chunks=chunksBySeg[si];
    if(!chunks.length){const [a0,b0]=segRange[si];if(b0>a0)chunks.push([a0,b0]);else return}
    const groups=[]; let g=[];
    chunks.forEach(c=>{
      const sz=()=>g.reduce((n,x)=>n+x[1]-x[0],0);
      if(g.length&&sz()+c[1]-c[0]<=30){
        const prev=W[g[g.length-1][1]-1];
        const strongEnd=/[.!?"”」]$/.test(prev.raw)&&sz()>=14;
        const pause=W[c[0]].s-prev.e>=0.55;
        if(!strongEnd&&!pause){g.push(c);return}
      }
      if(g.length)groups.push([g[0][0],g[g.length-1][1]]);
      g=[c];
    });
    if(g.length)groups.push([g[0][0],g[g.length-1][1]]);
    groups.forEach(([a,b],ui)=>{
      const text=W.slice(a,b).map(w=>w.raw).join(' ');
      units.push({id:si+':'+ui,si,ui,a,b,text,sp:seg.sp,ad:!!seg.ad,
        s:W[a].s,e:W[b-1].e,anchor:anchors(text)});
    });
  });
  return {W,units,segRange};
}

function splitCnForUnits(cn,us){
  const n=us.length;
  if(!cn||n===0)return new Array(n).fill('');
  if(n===1)return [cn];
  if(n>3)return null; // never fabricate alignment for long turns
  const punct=[...cn.matchAll(/[。！？；，、：」]/g)].map(m=>m.index+1).filter(p=>p>0&&p<cn.length);
  const target=[], wl=us.map(u=>Math.max(1,(u.text.match(/\S+/g)||[]).length));
  const tot=wl.reduce((a,b)=>a+b,0);
  let acc=0;for(const w of wl){acc+=w;target.push(cn.length*acc/tot)}
  const bounds=[0];
  for(let k=1;k<n;k++){
    const lo=bounds[k-1]+2, hi=cn.length-2;
    const cands=punct.filter(p=>p>=lo&&p<=hi);
    const p=cands.length?cands.reduce((best,x)=>Math.abs(x-target[k-1])<Math.abs(best-target[k-1])?x:best):Math.min(hi,Math.max(lo,Math.round(target[k-1])));
    bounds.push(p);
  }
  bounds.push(cn.length);
  const parts=[];
  for(let k=0;k<n;k++)parts.push(cn.slice(bounds[k],bounds[k+1]));
  // verify: each part should contain at least one anchor of its unit where anchors exist
  for(let k=0;k<n;k++){
    const a=us[k].anchor;
    for(const p of a.p)if(parts[k].toLowerCase().includes(p))return parts;
    for(const num of a.n)if(parts[k].includes(num))return parts;
  }
  return parts;
}
function attachCn(ep,units){
  const bySeg=new Map();
  units.forEach(u=>{if(!bySeg.has(u.si))bySeg.set(u.si,[]);bySeg.get(u.si).push(u)});
  bySeg.forEach((us,si)=>{
    const seg=ep.segments[si], cn=seg.cn||'';
    if(!cn)return;
    const parts=splitCnForUnits(cn,us);
    if(parts){
      us.forEach((u,k)=>{u.cn=parts[k].trim()});
    }else{
      us[0].cn=cn;
    }
    if(seg.notes&&seg.notes.length){
      let placed=false;
      seg.notes.forEach(nt=>{
        const key=nt.term.toLowerCase();
        const hit=us.find(u=>u.text.toLowerCase().includes(key)||(u.cn||'').toLowerCase().includes(key));
        if(hit){(hit.notes=hit.notes||[]).push(nt);placed=true}
      });
      if(!placed)(us[0].notes=us[0].notes||[]).push(...seg.notes);
    }
  });
}

/* ---------- Audio setup & robustness ---------- */
let usingRemote=false, audioRetryTimer=null, audioWarned=false, posRestored=false;
function showAudioError(msg,canRetry){
  let el=$('audioAlert');
  if(!el){
    el=document.createElement('div');el.className='audio-alert';el.id='audioAlert';
    $('player').append(el);
  }
  el.innerHTML='<span>'+msg+'</span>'+(canRetry?'<button type="button" id="audioRetry">重新加载</button>':'');
  el.classList.remove('hidden');
  if(canRetry)$('audioRetry').addEventListener('click',()=>{
    el.classList.add('hidden');usingRemote=false;audioWarned=false;audioAutoRetry=0;
    audio.load();audio.play().catch(()=>{});
  });
}
function hideAudioError(){const el=$('audioAlert');if(el)el.classList.add('hidden')}
let audioLocalUrl=null,audioAutoRetry=0,audioAltOn=false,stopProbe=null;
let audioRetryTimer2=null,audioRetryTimer3=null,audioRecovered=false;
function audioLimitMs(){
  return LESSON?.channelId==='english-speeches'?55000:audioCheck.limit;
}
function audioSourceName(){
  if(audioLocalUrl)return '本地同版文件（仅本页使用）';
  if(audioAltOn)return '已核验的备用来源';
  if(LESSON&&LESSON.language==='zh')return '官方直链（一席 CDN 原声）';
  if(LESSON&&LESSON.channelId==='english-speeches')return '官方直链（TED CDN 原声）';
  return '官方稳定直链（Simplecast 规范地址）';
}
function audioReport(msg,kind){
  const el=$('audioReport');if(!el)return;
  el.textContent=msg;el.className='audio-report'+(kind?' '+kind:'');
}
function audioFail(msg){
  showAudioError(msg,true);
  const box=$('audioCheck');if(box)box.open=true;
}
audio.addEventListener('error',()=>{
  const keep=audio.currentTime;
  if(!audioAutoRetry&&!audioLocalUrl&&!audioAltOn){
    audioAutoRetry=1;
    audioReport('原声连接异常，正在自动重试一次…','warn');
    setTimeout(()=>{
      if(!audio.error)return;
      audio.addEventListener('loadedmetadata',function restoreAfterRetry(){
        audio.removeEventListener('loadedmetadata',restoreAfterRetry);
        if(keep>0&&keep<audio.duration-1)audio.currentTime=keep;
      },{once:true});
      audio.load();audio.play().catch(()=>{});
    },600);
    return;
  }
  const code=audio.error?audio.error.code:0;
  const detail=code===4?'链接不可用或格式不支持':code===3?'音频解码失败':code===2?'网络错误':'加载失败';
  audioFail('音频'+detail+'（错误码 '+code+'），已自动重试。可重新加载或选择同版本地音频。');
  audioReport('检测失败：'+detail+' · 当前来源 '+audioSourceName(),'warn');
});
audio.addEventListener('loadedmetadata',()=>{audioAutoRetry=0;});
$('audioAltBtn').addEventListener('click',()=>{
  if(!LESSON||!LESSON.backupAudioUrl)return;
  if(audioLocalUrl){URL.revokeObjectURL(audioLocalUrl);audioLocalUrl=null}
  stopProbe?.();audioAltOn=true;audio.src=LESSON.backupAudioUrl;audio.load();
  audioReport('已切换至已核验的备用来源。','ok');
});
const nprEmbed=embed&&/^https:\/\/www\.npr\.org\/player\/embed\/[a-z0-9-]+\/[a-z0-9-]+$/.test(embed);
const tedEmbed=embed&&/^https:\/\/embed\.ted\.com\/talks\/[a-z0-9_-]+$/.test(embed);
if(nprEmbed||tedEmbed){
  const host=$('audioCheck').querySelector('.audio-check-btns')||$('audioCheck');
  const label=tedEmbed?'TED 官方播放器':'NPR 官方播放器';
  const btn=document.createElement('button');
  btn.type='button';btn.className='mini-btn';btn.id='audioEmbedBtn';btn.textContent=label;
  const dlg=document.createElement('dialog');dlg.className='nprDialog';
  dlg.innerHTML='<div class="row"><strong>'+(tedEmbed?'TED':'NPR')+' · 官方播放器</strong><button type="button" class="mini-btn">关闭 ×</button></div><p>若原声加载缓慢，可使用官方播放器收听；关闭后继续原声跟读。</p>';
  dlg.querySelector('button').onclick=()=>dlg.close();
  dlg.onclose=()=>dlg.querySelector('iframe')?.remove();
  btn.onclick=()=>{
    audio.pause();stopProbe?.();
    const frame=document.createElement('iframe');
    frame.src=embed;frame.title=(tedEmbed?'TED':'NPR')+' embedded audio player';frame.height=290;frame.width='100%';
    frame.allow='autoplay; fullscreen; encrypted-media';
    dlg.append(frame);dlg.showModal();
  };
  host.append(btn);$('audioCheck').append(dlg);
}
$('audioLocalBtn').addEventListener('click',()=>$('audioLocalFile').click());
$('audioLocalFile').addEventListener('change',e=>{
  const f=e.target.files&&e.target.files[0];e.target.value='';
  if(!f)return;
  stopProbe?.();
  if(audioLocalUrl)URL.revokeObjectURL(audioLocalUrl);
  const keep=audio.currentTime;
  audioLocalUrl=URL.createObjectURL(f);audioAltOn=false;
  audio.src=audioLocalUrl;audio.load();
  audio.addEventListener('loadedmetadata',function checkLocal(){
    audio.removeEventListener('loadedmetadata',checkLocal);
    const d=audio.duration;
    if(!isFinite(d)||Math.abs(d-LESSON.duration)>3){
      const msg='本地音频时长 '+fmt(d)+' 与字幕 '+fmt(LESSON.duration)+' 不符，可能不是同一剪辑，已恢复官方原声。';
      audioFail(msg);audioReport('检测失败：'+msg,'warn');
      if(audioLocalUrl)URL.revokeObjectURL(audioLocalUrl);
      audioLocalUrl=null;audio.src=LESSON.audio;audio.load();
      return;
    }
    hideAudioError();
    if(keep>0&&keep<d-3)audio.currentTime=keep;
    audioReport('已载入本地同版音频：'+f.name+' · '+fmt(d)+' · 仅在本页播放，不上传。','ok');
  });
});
$('audioProbeBtn').addEventListener('click',()=>{
  if(stopProbe){stopProbe();return}
  if(!LESSON)return;
  cancelShadow(false);audio.pause();
  stopProbe=audioCheck.run({
    src:audioLocalUrl||(audioAltOn&&LESSON.backupAudioUrl)||LESSON.audio,
    duration:LESSON.duration,first:LESSON.segments[0].s[0]/100,button:$('audioProbeBtn'),
    report(text,kind){audioReport(text,kind);if(kind)stopProbe=null}
  });
});
audio.addEventListener('play',()=>stopProbe?.());
window.addEventListener('pagehide',()=>stopProbe?.());
audio.addEventListener('loadedmetadata',()=>{
  hideAudioError();
  if(!LESSON)return;
  const dur=audio.duration||LESSON.duration;
  $('totTime').textContent=fmt(dur);
  if(Math.abs(dur-LESSON.duration)>30){
    showAudioError('音频时长（'+fmt(dur)+'）与字幕时长（'+fmt(LESSON.duration)+'）差异较大，可能导致同步偏移',false);
  }
  if(!posRestored&&state.pos>0&&state.pos<dur-3){posRestored=true;seek(state.pos,false)}
});
function clearAudioWaitTimers(){
  clearTimeout(audioRetryTimer);clearTimeout(audioRetryTimer2);clearTimeout(audioRetryTimer3);
}
audio.addEventListener('waiting',()=>{
  clearAudioWaitTimers();
  const limit=audioLimitMs();
  audioRetryTimer=setTimeout(()=>{
    if(audio.readyState<2&&!audio.paused)audioReport(LESSON?.channelId==='english-speeches'
      ?'TED 官方 CDN 缓冲较慢，请稍候；也可在「音频检测与备用方式」切换 TED 官方播放器。'
      :'网络连接较慢，正在缓冲原声，请稍候…','warn');
  },8000);
  audioRetryTimer2=setTimeout(()=>{
    if(audio.readyState>=2||audio.paused||audioRecovered)return;
    audioRecovered=true;
    const keep=audio.currentTime;
    audioReport('连接中断，正在自动恢复原声…','warn');
    audio.addEventListener('loadedmetadata',function restoreAfterDrop(){
      audio.removeEventListener('loadedmetadata',restoreAfterDrop);
      if(keep>0&&keep<audio.duration-1)audio.currentTime=keep;
    },{once:true});
    audio.load();audio.play().catch(()=>{});
  },20000);
  audioRetryTimer3=setTimeout(()=>{
    if(audio.readyState<2&&!audio.paused)audioFail('音频加载超过 '+Math.round(limit/1000)+' 秒，可重新加载、检测原声'+(LESSON?.channelId==='english-speeches'?'或切换 TED 官方播放器。':'或选择同版本地音频。'));
  },limit);
});
audio.addEventListener('playing',()=>{clearAudioWaitTimers();audioRecovered=false;hideAudioError();if($('audioReport').classList.contains('warn'))audioReport('当前来源：'+audioSourceName()+'。')});
audio.addEventListener('pause',clearAudioWaitTimers);
audio.addEventListener('stalled',()=>{if(audio.readyState<2&&!audio.paused)showAudioError('连接较慢，正在继续缓冲。',false)});
audio.addEventListener('ended',()=>{
  renderPlayBtn();$('shadowStatus').classList.add('hidden');
  cancelShadow(false);focusSent=-1;
});
function cancelShadow(resume){
  const wasPaused=shadowPaused;
  shadowGapUntil=0;shadowFocus=-1;shadowPaused=false;
  $('shadowStatus').classList.add('hidden');
  if(resume&&wasPaused&&audio.paused)audio.play().catch(()=>{});
}
function seek(t,play){
  posRestored=true;
  const dur=audio.duration||LESSON.duration;
  cancelShadow(false);
  audio.currentTime=Math.max(0,Math.min(dur-0.05,t));
  focusSent=sentenceAt(audio.currentTime);
  if(play)audio.play().catch(()=>showAudioError('音频尚未就绪，请稍后重试',true));
  updateUI(true);
}
function togglePlay(){
  if(audio.paused)audio.play().catch(()=>showAudioError('音频加载中，请稍后再试',true));
  else audio.pause();
}
function renderPlayBtn(){
  $('playBtn').innerHTML=audio.paused
    ?'<svg viewBox="0 0 24 24"><path d="M8 5.2v13.6L19 12z"/></svg>'
    :'<svg viewBox="0 0 24 24"><path d="M7 5h3.5v14H7zm6.5 0H17v14h-3.5z"/></svg>';
}
$('playBtn').addEventListener('click',togglePlay);
$('back5').addEventListener('click',()=>seek(audio.currentTime-5,!audio.paused));
$('fwd5').addEventListener('click',()=>seek(audio.currentTime+5,!audio.paused));

/* ---------- Progress bar ---------- */
const progress=$('progress');
function updateProgress(){
  const dur=audio.duration||LESSON.duration, t=audio.currentTime;
  const pct=Math.min(100,Math.max(0,t/dur*100));
  $('progressPlayed').style.width=pct+'%';
  $('progressThumb').style.left=pct+'%';
  $('curTime').textContent=fmt(t);
  if(audio.buffered.length){
    const b=audio.buffered.end(audio.buffered.length-1);
    $('progressBuffered').style.width=Math.min(100,b/dur*100)+'%';
  }
  if(AB.a!==null&&AB.b!==null){
    $('progressAB').style.display='block';
    $('progressAB').style.left=(AB.a/dur*100)+'%';
    $('progressAB').style.width=((AB.b-AB.a)/dur*100)+'%';
  }else $('progressAB').style.display='none';
}
let scrubbing=false;
function scrubTo(ev){
  const r=progress.getBoundingClientRect();
  const p=Math.min(1,Math.max(0,(ev.clientX-r.left)/r.width));
  const dur=audio.duration||LESSON.duration;
  audio.currentTime=p*dur;
  focusSent=sentenceAt(audio.currentTime);
  updateUI(true);
}
progress.addEventListener('pointerdown',ev=>{scrubbing=true;progress.setPointerCapture(ev.pointerId);scrubTo(ev)});
progress.addEventListener('pointermove',ev=>{if(scrubbing)scrubTo(ev)});
progress.addEventListener('pointerup',()=>{scrubbing=false});
progress.addEventListener('pointercancel',()=>{scrubbing=false});

/* ---------- Settings ---------- */
let loopSent=false, shadow=false, follow=true, mask=false, gap=5;
let AB={a:null,b:null};
const SPEEDS=[0.5,0.65,0.75,0.8,0.9,1,1.1,1.15,1.25,1.3,1.5];
function applyTheme(t){
  document.documentElement.dataset.theme=t;
  const icon=t==='dark'
    ?'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>'
    :'<svg viewBox="0 0 24 24"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg>';
  $('themeBtn').innerHTML=icon;
  const homeBtn=$('homeThemeBtn');if(homeBtn)homeBtn.innerHTML=icon;
  document.querySelector('meta[name="theme-color"]').content=t==='dark'?'#0b1426':'#f5ecd8';
}
applyTheme(db.theme||'dark');
function toggleTheme(){
  const t=document.documentElement.dataset.theme==='dark'?'light':'dark';
  applyTheme(t);db.theme=t;save();
}
$('themeBtn').addEventListener('click',toggleTheme);
$('homeThemeBtn')?.addEventListener('click',toggleTheme);
function fmtSpeed(v){return (Math.abs(v-1)<.001?'1.0':String(v))+'×'}
function setSpeed(v){
  audio.playbackRate=v;state.speed=v;
  $('speedMini').textContent=fmtSpeed(v);
  document.querySelectorAll('.speed-btn').forEach(b=>b.classList.toggle('on',Number(b.dataset.v)===v));
  save();
}
SPEEDS.forEach(v=>{
  const b=document.createElement('button');b.className='speed-btn';b.dataset.v=v;
  b.textContent=fmtSpeed(v);b.addEventListener('click',()=>setSpeed(v));
  $('speedRow').append(b);
});
function cycleSpeed(dir){
  const i=SPEEDS.findIndex(v=>Math.abs(v-audio.playbackRate)<.01);
  const next=dir<0?(i<=0?SPEEDS.length-1:i-1):(i+1)%SPEEDS.length;
  setSpeed(SPEEDS[next]);toast('语速 '+fmtSpeed(audio.playbackRate));
}
$('speedMini').addEventListener('click',()=>cycleSpeed(1));

function syncModeBtns(){
  $('loopSentBtn').classList.toggle('on',loopSent);
  $('loopMini').classList.toggle('on',loopSent);
  $('shadowBtn').classList.toggle('on',shadow);
  $('shadowMini').classList.toggle('on',shadow);
  $('followBtn').classList.toggle('on',follow);
  $('maskBtn').classList.toggle('on',mask);
  $('maskMini').classList.toggle('on',mask);
  transcript.classList.toggle('masked',mask);
  $('shadowOpts').classList.toggle('hidden',!shadow);
}
function toggleLoop(){
  loopSent=!loopSent;
  if(loopSent){cancelShadow(false);shadow=false;smartGap=false;db.p2.smart.on=false;loopRepeats=0;AB={a:null,b:null};focusSent=sentenceAt(audio.currentTime);syncP2ModeBtns()}
  syncModeBtns();updateAB();
  toast(loopSent?'单句循环已开启':'单句循环已关闭');
}
function toggleShadow(){
  shadow=!shadow;
  if(shadow){
    cancelShadow(false);loopSent=false;smartGap=false;db.p2.smart.on=false;AB={a:null,b:null};focusSent=sentenceAt(audio.currentTime);syncP2ModeBtns();
    updateAB();toast('跟读停顿已开启：每句后留出 '+gap.toFixed(1)+'s');
  }else{
    cancelShadow(true);
    focusSent=sentenceAt(audio.currentTime);
    toast('跟读停顿已关闭，已取消停顿倒计时');
  }
  syncModeBtns();
}
$('loopSentBtn').addEventListener('click',toggleLoop);
$('loopMini').addEventListener('click',toggleLoop);
$('shadowBtn').addEventListener('click',toggleShadow);
$('shadowMini').addEventListener('click',toggleShadow);
$('followBtn').addEventListener('click',()=>{follow=!follow;state.follow=follow;save();syncModeBtns();if(follow&&activeSeg>=0)scrollToSeg(activeSeg)});
function toggleMask(){mask=!mask;syncModeBtns();toast(mask?'逐词显示已开启：已播单词自动显现':'逐词显示已关闭')}
$('maskBtn').addEventListener('click',toggleMask);
$('maskMini').addEventListener('click',toggleMask);
$('shadowGap').value=gap;
$('shadowGapVal').textContent=gap.toFixed(1)+'s';
$('shadowGap').addEventListener('input',()=>{
  gap=Number($('shadowGap').value);$('shadowGapVal').textContent=gap.toFixed(1)+'s';state.gap=gap;save();
  if(shadow&&shadowGapUntil)shadowGapUntil=performance.now()+gap*1000;
});
syncModeBtns();

function setA(){
  const t=audio.currentTime;
  if(AB.b!==null&&t>=AB.b-0.05){toast('A 点需早于 B 点，请先清除或调整 B 点');return}
  AB.a=t;updateAB();toast('A 点 '+fmtPrecise(t));
}
function setB(){
  const t=audio.currentTime;
  if(AB.a!==null&&t<=AB.a+0.05){toast('B 点需晚于 A 点，未写入');return}
  AB.b=t;updateAB();toast('B 点 '+fmtPrecise(t));
}
function updateAB(){
  $('setA').classList.toggle('on',AB.a!==null);
  $('setB').classList.toggle('on',AB.b!==null);
  $('abInfo').textContent=(AB.a!==null?'A '+fmtPrecise(AB.a):'A 未设')+'  —  '+(AB.b!==null?'B '+fmtPrecise(AB.b):'B 未设')+(AB.a!==null&&AB.b!==null?' · 区间循环中':'');
}
$('setA').addEventListener('click',setA);
$('setB').addEventListener('click',setB);
$('clearAB').addEventListener('click',()=>{AB={a:null,b:null};updateAB();toast('已清除 A-B 区间')});

/* ---------- Bookmarks: unit-level, migrated from segment-level ---------- */
let bmSet=new Set();
function bmItem(id){
  if(id.indexOf('seg:')===0){const si=Number(id.slice(4));const seg=LESSON.segments[si];if(!seg)return null;return {s:seg.s[0]/100,text:seg.t}}
  const u=UNITS.find(x=>x.id===id);return u?{s:u.s,text:u.text}:null;
}
function toggleBookmark(uid){
  if(bmSet.has(uid))bmSet.delete(uid);else bmSet.add(uid);
  state.bookmarks=[...bmSet];save();renderBookmarks();
  toast(bmSet.has(uid)?'已收藏本段':'已取消收藏');
}
function renderBookmarks(){
  const list=$('bookmarkList');
  $('bmCount').textContent=bmSet.size?bmSet.size+' 段':'';
  SEG_EL.forEach(el=>{
    const id=el.dataset.uid, star=el.querySelector('.star');
    if(!star)return;
    star.classList.toggle('on',bmSet.has(id));
    star.textContent=bmSet.has(id)?'★':'☆';
  });
  list.innerHTML='';
  if(!bmSet.size){list.innerHTML='<div class="bm-empty">点击段落右侧 ☆ 收藏，方便反复跟读</div>';return}
  const arr=[...bmSet].map(bmItem).filter(Boolean).sort((a,b)=>a.s-b.s);
  arr.forEach(u=>{
    const b=document.createElement('button');b.className='bm-item';
    const epNo=pageNumber;
    b.innerHTML='<span class="bm-t">EP'+String(epNo).padStart(2,'0')+' '+fmt(u.s)+'</span>'+escapeHtml(u.text.split(' ').slice(0,12).join(' '))+'…';
    b.addEventListener('click',()=>{seek(u.s,true);closeDrawer()});
    list.append(b);
  });
}
function escapeHtml(s){return String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))}

/* ---------- Transcript rendering ---------- */
function buildTranscript(){
  WORDS=[];PLAY_WORDS=[];SEG_EL=[];SEG_RANGE=[];flatWords=[];
  const derived=deriveUnits(LESSON);
  UNITS=derived.units;attachCn(LESSON,UNITS);
  SENTS=LESSON.sentences||[];
  const display=LESSON.segments.map((seg,si)=>({id:'seg:'+si,si,ui:-1,sp:seg.sp,ad:!!seg.ad,ns:!!seg.ns,
        s:seg.s[0]/100,e:seg.e[seg.e.length-1]/100,
        a:derived.segRange[si][0],b:derived.segRange[si][1],
        cn:seg.cn||'',notes:seg.notes||[]}));
  inner.innerHTML='';
  const frag=document.createDocumentFragment();
  if(LESSON.language==='zh'||LESSON.segments.some(s=>s.cn)){
    const tip=document.createElement('div');tip.className='cn-tip';
    tip.textContent=LESSON.language==='zh'
      ?'点击任意词语跳转播放 · 点 ☆ 收藏本段 · 点时间戳回到本段'
      :'点击任意单词跳转播放 · 点 ☆ 收藏本段 · 点 💡 查看背景注解';
    frag.append(tip);
    if(LESSON.language!=='zh'){
      const ch=document.createElement('div');ch.className='cols-head';
      ch.innerHTML='<span>English · 原文</span><span>中文 · 译文</span>';
      frag.append(ch);
    }
  }
  display.forEach((u,di)=>{
    const startSec=u.s;
    const node=document.createElement('div');
    node.className='seg'+(u.ad?' ad':'');node.dataset.sp=u.sp;node.dataset.uid=u.id;node.dataset.idx=di;
    const head=document.createElement('div');head.className='seg-head';
    const chip=document.createElement('span');chip.className='sp-chip';
    chip.textContent=spShort(LESSON.speakers[u.sp]||(LESSON.language==='zh'?'一席':'NPR'));
    const name=document.createElement('span');name.className='sp-name';
    name.textContent=LESSON.speakers[u.sp]||(LESSON.language==='zh'?'一席':'NPR');
    const star=document.createElement('button');star.className='star';star.textContent='☆';
    star.title='收藏这一段';star.type='button';
    if(u.ad){
      const tag=document.createElement('span');tag.className='ad-tag';tag.textContent='广告段 · 音频未含';
      head.append(tag);
    }
    if(u.ns){
      const tag=document.createElement('span');tag.className='ad-tag ns-tag';tag.textContent='幻灯片引用 · 未口播';
      head.append(tag);
    }
    const tm=document.createElement('span');tm.className='seg-time';tm.textContent=fmt(startSec);
    head.append(chip,name,star,tm);

    const p=document.createElement('p');p.className='seg-text';
    const wordStart=WORDS.length;
    for(let k=u.a;k<u.b;k++){
      const rec=derived.W[k], wi=WORDS.length;
      const span=document.createElement('span');
      span.className='w'+(rec.fx?' fx':'');
      span.textContent=rec.raw;
      p.append(span);
      if(k<u.b-1&&LESSON.language!=='zh')p.append(document.createTextNode(' '));
      const w={s:rec.s,e:rec.e,el:span,seg:di,raw:rec.raw,fx:rec.fx,ad:!!u.ad,unit:u.id,wi};
      WORDS.push(w);flatWords.push(w);
      if(!u.ad&&!u.ns)PLAY_WORDS.push(w);
      span.addEventListener('click',ev=>{
        ev.stopPropagation();if(rec.fx)return;
        seek(rec.s,true);closeDrawer();
      });
    }
    SEG_RANGE.push([wordStart,WORDS.length]);
    const cols=document.createElement('div');cols.className='seg-cols'+(u.cn?' has-cn':'');
    cols.append(p);
    if(u.cn){
      const cn=document.createElement('p');cn.className='seg-cn seg-cn-full';cn.textContent=u.cn;
      cn.title='点击跳转到此段';
      cn.addEventListener('click',()=>{seek(startSec,true);closeDrawer()});
      cols.append(cn);
    }
    node.append(head,cols);
    if(u.notes&&u.notes.length){
      const list=document.createElement('div');list.className='note-list';
      const box=document.createElement('div');box.className='note-box';
      u.notes.forEach(nt=>{
        const chip2=document.createElement('button');chip2.className='note-chip';chip2.type='button';
        chip2.textContent='💡 '+nt.term;
        const card=document.createElement('div');card.className='note-card';card.hidden=true;
        const ch=document.createElement('div');ch.className='note-card-head';
        const t=document.createElement('span');t.className='note-term';t.textContent=nt.term;
        const c=document.createElement('span');c.className='note-cn';c.textContent=nt.cn;
        ch.append(t,c);
        const ct=document.createElement('p');ct.className='note-culture';ct.textContent=nt.culture;
        card.append(ch,ct);
        chip2.addEventListener('click',ev=>{ev.stopPropagation();card.hidden=!card.hidden;chip2.classList.toggle('open',!card.hidden)});
        list.append(chip2);box.append(card);
      });
      node.append(list,box);
    }
    frag.append(node);SEG_EL.push(node);
    node.querySelector('.seg-time').addEventListener('click',()=>{seek(startSec,true);closeDrawer()});
    star.addEventListener('click',ev=>{ev.stopPropagation();toggleBookmark(u.id)});
  });
  inner.append(frag);
  renderBookmarks();
  applyCnMode();
  buildLockCues();
}

/* ---------- Search: phrase, CN, notes, cross-episode ---------- */
let hits=[],hitPos=-1,searchResults=[];
function normText(s){return String(s||'').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g,' ').replace(/\s+/g,' ').trim()}
function isCjk(s){return /[\u4e00-\u9fff]/.test(s)}
function searchAll(qRaw){
  const q=qRaw.trim();
  if(q.length<2)return [];
  const cjk=isCjk(q), nq=normText(q);
  const out=[];
  const scope=channelItems(CH_BY_ID[ACTIVE_CH]||CH_BY_ID['machine-gods']);
  scope.forEach((ep,ei)=>{
    const d=deriveUnits(ep);attachCn(ep,d.units);
    d.units.forEach(u=>{
      if(u.ad)return;
      const cn=u.cn||'';
      const notes=(u.notes||[]).map(n=>n.term+' '+n.cn+' '+n.culture).join(' ');
      let type='',pos=-1;
      if(cjk){
        if(normText(u.text).includes(nq)){type='原文';pos=0}
        else if(normText(cn).includes(nq)){type='中文';pos=1}
        else if(normText(notes).includes(nq)){type='注解';pos=2}
      }else{
        const enNorm=normText(u.text);
        if(enNorm.includes(nq)){type='英文';pos=0}
        else if(normText(notes).toLowerCase().includes(q.toLowerCase())){type='注解';pos=1}
        else if(normText(cn).includes(nq)){type='中文';pos=2}
      }
      if(type)out.push({epIdx:ei,epId:ep.id,s:u.s,type,text:u.text,cn,uid:u.id});
    });
  });
  return out;
}
function renderSearch(q){
  WORDS.forEach(w=>w.el.classList.remove('search-hit'));
  hits=[];hitPos=-1;searchResults=searchAll(q);
  const list=$('searchResults');list.innerHTML='';
  if(!q.trim()){$('searchCount').textContent='';$('searchNav').classList.add('hidden');list.classList.add('hidden');return}
  $('searchCount').textContent=searchResults.length+' 处';
  $('searchNav').classList.toggle('hidden',!hits.length);
  if(!searchResults.length){
    list.classList.remove('hidden');
    list.innerHTML='<div class="bm-empty">未找到匹配结果（支持英文短语、中文释义与文化注解）</div>';
    return;
  }
  list.classList.remove('hidden');
  const cjk=isCjk(q), nq=normText(q);
  searchResults.slice(0,80).forEach((r,i)=>{
    const b=document.createElement('button');b.className='sr-item';b.type='button';
    const epTag=epPrefix(ACTIVE_CH)+String(r.epIdx+1).padStart(2,'0');
    const snippet=r.text.replace(/ /g,'').slice(0,86);
    b.innerHTML='<span class="bm-t">'+epTag+' · '+fmt(r.s)+' · '+r.type+'</span>'+escapeHtml(snippet)+'…';
    b.addEventListener('click',()=>{
      const ep=channelItems(CH_BY_ID[ACTIVE_CH]||CH_BY_ID['machine-gods'])[r.epIdx];
      if(ep.id!==LESSON.id)loadEpisode(ep.id);
      seek(r.s,true);closeDrawer();
      updateSearchHighlights(q);
    });
    list.append(b);
  });
  if(searchResults.length>80){
    const m=document.createElement('div');m.className='bm-empty';m.textContent='仅显示前 80 条，可缩小关键词范围';list.append(m);
  }
  updateSearchHighlights(q);
}
function updateSearchHighlights(q){
  WORDS.forEach(w=>w.el.classList.remove('search-hit'));
  hits=[];
  if(!q.trim())return;
  if(isCjk(q)){
    const nq=normText(q);
    SEG_EL.forEach((el,di)=>{
      const u=LESSON.segments[di];
      if(u&&((u.t||'').replace(/ /g,'').includes(q)||(u.cn||'').includes(q)||(u.notes||[]).some(n=>(n.cn+n.culture).includes(q))))el.classList.add('search-hit-seg');
    });
    if(LESSON&&LESSON.language==='zh'){
      WORDS.forEach((w,i)=>{if(normText(w.raw).includes(nq)){w.el.classList.add('search-hit');hits.push(i)}});
      $('searchNav').classList.toggle('hidden',!hits.length);
      if(hits.length){hitPos=-1;nextHit(1)}
      return;
    }
    return;
  }
  SEG_EL.forEach(el=>el.classList.remove('search-hit-seg'));
  const nq=normText(q), nqWords=nq.split(' ');
  // phrase match across consecutive words
  for(let i=0;i<=WORDS.length-nqWords.length;i++){
    let ok=true;
    for(let j=0;j<nqWords.length;j++){
      const norm=normText(WORDS[i+j].raw);
      if(!norm||!nqWords[j].startsWith(norm)&&!norm.startsWith(nqWords[j])){ok=false;break}
    }
    if(ok){for(let j=0;j<nqWords.length;j++){WORDS[i+j].el.classList.add('search-hit');hits.push(i+j)}}
  }
  if(!hits.length&&nqWords.length===1){
    WORDS.forEach((w,i)=>{if(!w.fx&&normText(w.raw).includes(nq)){w.el.classList.add('search-hit');hits.push(i)}});
  }
  $('searchNav').classList.toggle('hidden',!hits.length);
  if(hits.length){hitPos=-1;nextHit(1)}
}
function nextHit(dir){
  if(!hits.length)return;
  hitPos=(hitPos+dir+hits.length)%hits.length;
  const w=WORDS[hits[hitPos]];
  focusSeg(w.seg,false);
  scrollToWord(w.el,true);
  $('searchCount').textContent=searchResults.length+' 处 · 命中 '+(hitPos+1)+'/'+hits.length;
}
$('searchPrev').addEventListener('click',()=>nextHit(-1));
$('searchNext').addEventListener('click',()=>nextHit(1));
let searchTimer;
$('searchInput').addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>renderSearch($('searchInput').value),140)});

/* ---------- Live word highlighting & boundary-safe sentence engine ---------- */
let activeWord=-1, activeSeg=-1, activeSent=-1;
let focusSent=-1, shadowGapUntil=0, shadowFocus=-1, shadowPaused=false, userScrollAt=0;
let lastWordScroll=0;
transcript.addEventListener('wheel',()=>{userScrollAt=performance.now()},{passive:true});
transcript.addEventListener('touchstart',()=>{userScrollAt=performance.now()},{passive:true});

function findWord(t){
  if(!PLAY_WORDS.length)return -1;
  let lo=0,hi=PLAY_WORDS.length-1,ans=-1;
  while(lo<=hi){
    const mid=(lo+hi)>>1;
    if(PLAY_WORDS[mid].s<=t+0.035){ans=mid;lo=mid+1}else hi=mid-1;
  }
  return ans;
}
function sentenceAt(t){
  if(!SENTS.length)return -1;
  let lo=0,hi=SENTS.length-1,ans=-1;
  while(lo<=hi){
    const mid=(lo+hi)>>1;
    if(SENTS[mid][0]<=t+0.0001){ans=mid;lo=mid+1}else hi=mid-1;
  }
  if(ans>=0&&t>=SENTS[ans][1]-0.0001){
    // exact boundary belongs to the next sentence if one starts there
    if(ans+1<SENTS.length&&Math.abs(SENTS[ans+1][0]-t)<0.06)return ans+1;
  }
  return ans;
}
function usableSent(i){
  if(i<0||i>=SENTS.length)return false;
  return SENTS[i][1]-SENTS[i][0]>=0.35;
}

/* ---------- Lock-screen / notification captions (Media Session) ----------
   Mobile browsers cannot float arbitrary HTML over other apps, so subtitles
   ride in the system media card (lock screen / notification shade) instead.
   The English line is split into caption-sized chunks with exact word times;
   the Chinese line follows the official translation of each sentence. */
const lockMedia=(()=>{try{return 'mediaSession' in navigator&&typeof MediaMetadata==='function'?navigator.mediaSession:null}catch(e){return null}})();
const lockIOS=/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const lockLimit=lockIOS?{w:9,c:48,early:5}:{w:8,c:43,early:4};
let LOCK_CUES=[], lockCue=-2, lockKey='', lockArt=null;
const lockIsWord=c=>/[\p{L}\p{N}]/u.test(c);
function lockSnap(text,pos,min){
  const marks='，。、；：！？,;:!?';
  const ok=p=>p>min&&p<text.length&&text[p]!==' '&&!(lockIsWord(text[p-1])&&lockIsWord(text[p]));
  for(let d=0;d<=8;d++)for(const p of [pos-d,pos+d])if(ok(p)&&marks.includes(text[p-1]))return p;
  for(let d=1;d<=6;d++)for(const p of [pos-d,pos+d])if(ok(p)&&!marks.includes(text[p-1])&&!marks.includes(text[p]))return p;
  return Math.min(text.length,Math.max(min+1,pos));
}
function lockSlice(text,weights){
  const total=weights.reduce((a,b)=>a+b,0);
  if(!text||!total)return weights.map(()=>'');
  const out=[];let acc=0,prev=0;
  for(let i=0;i<weights.length;i++){
    acc+=weights[i];
    const end=i===weights.length-1?text.length:lockSnap(text,Math.round(text.length*acc/total),prev);
    out.push(text.slice(prev,end).trim());prev=end;
  }
  return out;
}
function buildLockCues(){
  LOCK_CUES=[];lockCue=-2;lockKey='';
  if(!lockMedia||!LESSON)return;
  const zh=LESSON.language==='zh', lim=lockLimit;
  const bySeg=new Map();
  UNITS.forEach(u=>{
    if(u.ad||u.ns||u.e<=u.s)return;
    const words=[];
    for(let k=u.a;k<u.b;k++){const w=WORDS[k];if(w&&!w.fx)words.push(w)}
    if(!words.length)return;
    const groups=[];let g=[],len=0;
    words.forEach((w,i)=>{
      if(zh){
        if(g.length&&len+w.raw.length>lim.c){groups.push(g);g=[];len=0}
        g.push(w);len+=w.raw.length;
        const rest=i+1<words.length?words[i+1].s-w.e:1, punct=/[，。；：、！？,.;:!?]$/.test(w.raw);
        if(i+1<words.length&&g.length>=lim.early&&((punct&&len>=12)||rest>=0.55)){groups.push(g);g=[];len=0}
      }else{
        const add=(g.length?1:0)+w.raw.length;
        if(g.length&&(g.length>=lim.w||len+add>lim.c)){groups.push(g);g=[];len=0}
        g.push(w);len+=(g.length>1?1:0)+w.raw.length;
        const bare=w.raw.replace(/["”’)\]}]+$/,''), punct=/[,;:.!?—–]$/.test(bare);
        const rest=i+1<words.length?words[i+1].s-w.e:1;
        if(i+1<words.length&&g.length>=lim.early&&((punct&&len>=20)||rest>=0.55)){groups.push(g);g=[];len=0}
      }
    });
    if(g.length)groups.push(g);
    if(!bySeg.has(u.si))bySeg.set(u.si,[]);
    const list=bySeg.get(u.si);
    groups.forEach(gr=>list.push({gr,sp:u.sp}));
  });
  bySeg.forEach((list,si)=>{
    const cn=zh?'':(((LESSON.segments[si]||{}).cn)||'').trim();
    const runs=[];
    list.forEach(x=>{
      const key=sentenceAt(x.gr[0].s);
      if(!runs.length||runs[runs.length-1].key!==key)runs.push({key,items:[]});
      runs[runs.length-1].items.push(x);
    });
    const dur=gr=>Math.max(0.15,gr[gr.length-1].e-gr[0].s);
    const runCn=zh?runs.map(()=>''):lockSlice(cn,runs.map(b=>Math.max(0.15,b.items.reduce((n,x)=>n+dur(x.gr),0))));
    runs.forEach((b,bi)=>{
      const parts=zh?b.items.map(()=>''):lockSlice(runCn[bi],b.items.map(x=>dur(x.gr)));
      b.items.forEach((x,i)=>{
        const gr=x.gr;
        LOCK_CUES.push({s:Math.max(0,gr[0].s-0.12),main:gr.map(w=>w.raw).join(zh?'':' '),sub:zh?(LESSON.speakers[x.sp]||'一席'):(parts[i]||'')});
      });
    });
  });
  LOCK_CUES.sort((a,b)=>a.s-b.s);
}
function lockCueAt(t){
  let lo=0,hi=LOCK_CUES.length-1,ans=-1;
  while(lo<=hi){const m=(lo+hi)>>1;if(LOCK_CUES[m].s<=t+0.05){ans=m;lo=m+1}else hi=m-1}
  return ans;
}
function lockLabel(){
  const n=String(pageNumber>0?pageNumber:1).padStart(2,'0');
  const title=(LESSON&&LESSON.title)||'';
  return epPrefix(channel.id)+n+' · '+(title.length>42?title.slice(0,41)+'…':title);
}
function lockArtwork(){
  if(lockArt!==null)return lockArt;
  try{
    const c=document.createElement('canvas');c.width=c.height=256;
    const x=c.getContext('2d');
    const bg=channel.id==='machine-gods'?'#193e34':(channel.id==='chinese-speeches'?'#8a3b12':'#b3261e');
    const fg=channel.id==='machine-gods'?'#c3f18c':(channel.id==='chinese-speeches'?'#ffe2c2':'#ffe1dc');
    x.fillStyle=bg;x.fillRect(0,0,256,256);
    x.fillStyle=fg;x.textAlign='center';x.textBaseline='middle';
    const font='"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif';
    const label=channel.code||'S';
    x.font='700 '+(label.length>1?80:108)+'px '+font;
    x.fillText(label,128,112);
    x.globalAlpha=.82;x.font='600 22px '+font;x.fillText('SHADOWING',128,196);
    lockArt=c.toDataURL('image/png');
  }catch(e){lockArt=''}
  return lockArt;
}
function lockPlaceholder(){
  return {title:((LESSON&&LESSON.title)||'').slice(0,48),artist:channel.name,album:lockLabel()};
}
function lockApply(o){
  if(!lockMedia)return;
  const key=o.title+'\n'+o.artist+'\n'+o.album;
  if(key===lockKey)return;
  try{
    const art=lockArtwork();
    let meta;
    if(art){try{meta=new MediaMetadata({title:o.title,artist:o.artist,album:o.album,artwork:[{src:art,sizes:'256x256',type:'image/png'}]})}catch(e){meta=null}}
    if(!meta)meta=new MediaMetadata({title:o.title,artist:o.artist,album:o.album});
    lockMedia.metadata=meta;lockKey=key;
  }catch(e){}
}
function lockPrepare(){
  lockCue=-2;lockKey='';
  if(lockMedia&&LESSON)lockApply(lockPlaceholder());
}
function lockCaption(t,force){
  if(!lockMedia||!LOCK_CUES.length)return;
  const idx=lockCueAt(t);
  if(!force&&idx===lockCue)return;
  lockCue=idx;
  const cue=idx>=0?LOCK_CUES[idx]:null;
  if(cue)lockApply({title:cue.main,artist:cue.sub||channel.name,album:lockLabel()});
  else lockApply(lockPlaceholder());
}
function nextUsable(i){
  for(let k=i+1;k<SENTS.length;k++)if(usableSent(k))return k;
  return -1;
}
function showNow(t){
  const idx=findWord(t);
  const w=idx>=0&&t<=PLAY_WORDS[idx].e+0.35?PLAY_WORDS[idx]:null;
  $('nowWord').innerHTML=w?'正在朗读 · <b>'+w.raw.replace(/[&<>]/g,'')+'</b>':(LESSON&&LESSON.language==='zh'?'点击任意词语跳转播放':'点击任意单词跳转播放');
}
function focusSeg(si,scroll){
  if(si===activeSeg)return;
  if(activeSeg>=0&&SEG_EL[activeSeg])SEG_EL[activeSeg].classList.remove('active');
  activeSeg=si;
  if(si>=0&&SEG_EL[si]){
    SEG_EL[si].classList.add('active');
    if(scroll&&follow&&performance.now()-userScrollAt>1800&&!shadowGapUntil)scrollToSeg(si);
  }
}
function scrollToSeg(si){
  const el=SEG_EL[si];if(!el)return;
  const top=el.offsetTop-transcript.clientHeight*0.32;
  transcript.scrollTo({top:Math.max(0,top),behavior:'smooth'});
}
function scrollToWord(el,force){
  if(!el||!follow)return;
  const now=performance.now();
  if(!force&&now-lastWordScroll<320)return;
  const tr=transcript.getBoundingClientRect(), r=el.getBoundingClientRect();
  const topBand=tr.top+tr.height*0.18, botBand=tr.top+tr.height*0.72;
  if(r.top<topBand||r.bottom>botBand){
    const target=transcript.scrollTop+(r.top-tr.top)-tr.height*0.34;
    transcript.scrollTo({top:Math.max(0,target),behavior:'smooth'});
    lastWordScroll=now;
  }
}
$('jumpActive').addEventListener('click',()=>{if(activeSeg>=0)scrollToSeg(activeSeg);userScrollAt=0});

function updateUI(force){
  const t=audio.currentTime;
  updateProgress();
  if(!force&&audio.paused)return;
  lockCaption(t,force);
  const idx=findWord(t);
  const live=idx>=0&&t<=PLAY_WORDS[idx].e+0.35?idx:-1;
  if(live!==activeWord){
    if(activeWord>=0&&PLAY_WORDS[activeWord])PLAY_WORDS[activeWord].el.classList.remove('active');
    if(live>=0)PLAY_WORDS[live].el.classList.add('active');
    activeWord=live;
    showNow(t);
    if(live>=0){
      const si=PLAY_WORDS[live].seg;
      focusSeg(si,true);
      const [a,b]=SEG_RANGE[si];
      for(let k=a;k<b;k++)WORDS[k].el.classList.toggle('done',WORDS[k].e<t&&WORDS[k].el!==PLAY_WORDS[live].el);
      if(activeWord>=0&&PLAY_WORDS[activeWord])scrollToWord(PLAY_WORDS[activeWord].el,false);
    }
  }
  activeSent=sentenceAt(t);
}

function tick(){
  const t=audio.currentTime;
  if(!audio.paused){
    if(AB.a!==null&&AB.b!==null&&t>=AB.b-0.02){
      seek(AB.a,true);
    }else if(loopSent){
      if(focusSent<0||t<SENTS[focusSent][0]-0.08||t>SENTS[focusSent][1]+0.8){
        focusSent=sentenceAt(t);
      }
      if(focusSent>=0&&SENTS[focusSent]&&t>=SENTS[focusSent][1]-0.02){
        const cur=focusSent;
        if(repeatOn&&loopRepeats+1>=repeatN){
          const nx=nextUsable(cur);loopRepeats=0;
          if(nx>=0){focusSent=nx;seek(SENTS[nx][0],true)}
          else{loopSent=false;syncModeBtns();toast('本集单句循环已完成')}
        }else{
          if(repeatOn)loopRepeats++;
          seek(SENTS[cur][0],true);
        }
      }
    }else if(shadow&&!shadowGapUntil){
      if(focusSent<0||t<SENTS[focusSent][0]-0.08||t>SENTS[focusSent][1]+0.8){
        focusSent=sentenceAt(t);
      }
      if(focusSent>=0&&SENTS[focusSent]&&t>=SENTS[focusSent][1]-0.02){
        shadowFocus=focusSent;
        audio.pause();
        shadowPaused=true;
        shadowGapUntil=performance.now()+gap*1000;
        $('shadowStatus').textContent='🎙 现在跟读这一句 · '+gap.toFixed(1)+'s';
        $('shadowStatus').classList.remove('hidden');
      }
    }else if(smartGap&&!shadowGapUntil){
      if(focusSent<0||t<SENTS[focusSent][0]-0.08||t>SENTS[focusSent][1]+0.8){
        focusSent=sentenceAt(t);
      }
      if(focusSent>=0&&SENTS[focusSent]&&t>=SENTS[focusSent][1]-0.02){
        const sd=Math.max(0.35,SENTS[focusSent][1]-SENTS[focusSent][0]);
        const g=Math.max(smartMin,Math.min(smartMax,sd*smartRatio));
        shadowFocus=focusSent;
        audio.pause();
        shadowPaused=true;
        shadowGapUntil=performance.now()+g*1000;
        $('shadowStatus').textContent='🎙 智能跟读 · '+sd.toFixed(1)+'s × '+smartRatio.toFixed(1)+' = '+g.toFixed(1)+'s';
        $('shadowStatus').classList.remove('hidden');
      }
    }
  }
  if(shadowGapUntil&&(shadow||smartGap)){
    const left=(shadowGapUntil-performance.now())/1000;
    if(left<=0){
      shadowGapUntil=0;shadowPaused=false;
      $('shadowStatus').classList.add('hidden');
      const next=nextUsable(shadowFocus);
      shadowFocus=-1;
      if(next>=0){focusSent=next;seek(SENTS[next][0],true)}
      else{toast('本集已跟读完成');audio.pause()}
    }else{
      $('shadowStatus').textContent=(smartGap?'🎙 智能跟读 · ':'🎙 现在跟读这一句 · ')+left.toFixed(1)+'s';
    }
  }
  if(!audio.paused||scrubbing||shadowGapUntil)updateUI(false);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
audio.addEventListener('play',renderPlayBtn);
audio.addEventListener('play',()=>document.body.classList.add('playing'));
audio.addEventListener('play',()=>{
  if(!lockMedia||db.lockTip||!window.matchMedia||!matchMedia('(pointer:coarse)').matches)return;
  db.lockTip=true;save();
  toast('锁屏字幕已开启：最小化后在通知栏 / 锁屏查看当前句');
});
audio.addEventListener('pause',renderPlayBtn);
audio.addEventListener('pause',()=>document.body.classList.remove('playing'));
audio.addEventListener('timeupdate',()=>{state.pos=audio.currentTime;save()});
audio.addEventListener('seeked',()=>{focusSent=sentenceAt(audio.currentTime);updateUI(true)});

function save(){try{localStorage.setItem(LS,JSON.stringify(db))}catch(e){}}

/* ---------- Toast & drawer ---------- */
let toastTimer;
function toast(msg){
  const el=$('toast');el.textContent=msg;el.classList.add('show');
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),2200);
}
function openDrawer(){$('sidebar').classList.add('open');$('scrim').classList.add('show')}
function closeDrawer(){$('sidebar').classList.remove('open');$('scrim').classList.remove('show')}
$('toolsBtn').addEventListener('click',openDrawer);
$('scrim').addEventListener('click',closeDrawer);

function applyCnMode(){
  const hasCn=!!(LESSON&&LESSON.segments&&LESSON.segments.some(s=>s.cn));
  const hasNotes=!!(LESSON&&LESSON.segments&&LESSON.segments.some(s=>s.notes&&s.notes.length));
  const onCn=hasCn&&db.showCn!==false;
  const onNotes=onCn&&hasNotes&&db.showNotes!==false;
  document.body.classList.toggle('no-cn',!onCn);
  document.body.classList.toggle('no-notes',!onNotes);
  const cb=$('cnBtn'),nb=$('notesBtn');
  cb.classList.toggle('on',onCn);cb.classList.toggle('disabled',!hasCn);
  const isZh=!!(LESSON&&LESSON.language==='zh');
  cb.title=isZh?'中文演讲无需英文翻译':(hasCn?'显示/隐藏中文释义':'本期暂无中文释义');
  nb.classList.toggle('on',onNotes);nb.classList.toggle('disabled',!hasNotes);
  nb.title=hasNotes?'显示/隐藏俚语文化注解':'本期暂无文化注解';
}
$('cnBtn').addEventListener('click',()=>{
  if(LESSON&&LESSON.language==='zh'){toast('中文演讲无需英文翻译');return}
  db.showCn=db.showCn===false;save();applyCnMode();
  toast(db.showCn?'已开启中文释义':'已切换为纯英文模式');
});
$('notesBtn').addEventListener('click',()=>{
  db.showNotes=db.showNotes===false;save();applyCnMode();
});

document.addEventListener('keydown',e=>{
  if(/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))return;
  if(e.code==='Space'){e.preventDefault();togglePlay()}
  else if(e.key==='ArrowLeft'){e.preventDefault();seek(audio.currentTime-5,!audio.paused)}
  else if(e.key==='ArrowRight'){e.preventDefault();seek(audio.currentTime+5,!audio.paused)}
  else if(e.key==='['){cycleSpeed(-1)}
  else if(e.key===']'){cycleSpeed(1)}
  else if(e.key.toLowerCase()==='a'){setA()}
  else if(e.key.toLowerCase()==='b'){setB()}
  else if(e.key.toLowerCase()==='s'&&activeSeg>=0){toggleBookmark(SEG_EL[activeSeg].dataset.uid)}
  else if(e.key.toLowerCase()==='c'&&LESSON&&LESSON.segments.some(s=>s.cn)){$('cnBtn').click()}
});

/* ---------- Episode switching & bookmark migration ---------- */
const sel=$('epSelect');
LESSONS.forEach((l,i)=>{
  const o=document.createElement('option');
  o.value=l.id;
  o.textContent='EP'+(i+1)+' · '+(l.title.length>30?l.title.slice(0,30)+'…':l.title);
  sel.append(o);
});
function migrateBookmarks(ep,st){
  if(!Array.isArray(st.bookmarks))return;
  const old=st.bookmarks.filter(x=>typeof x==='number');
  if(!old.length)return;
  const d=deriveUnits(ep);
  const ids=new Set(st.bookmarks.filter(x=>typeof x==='string'));
  old.forEach(si=>{const u=d.units.find(x=>x.si===si);if(u)ids.add(u.id)});
  st.bookmarks=[...ids];
}
function epChannelOf(id){
  for(const ch of CHANNELS){if((channelItems(ch)||[]).some(x=>x.id===id))return ch.id}
  return 'machine-gods';
}
function loadEpisode(id){
  const ch=CH_BY_ID[epChannelOf(id)]||CH_BY_ID['machine-gods'];
  const pool=channelItems(ch);
  const ep=pool.find(l=>l.id===id)||pool[0]||LESSONS[0];
  ACTIVE_CH=ch.id;db.lastChannel=ch.id;
  audio.pause();cancelShadow(false);
  LESSON=ep;
  state=getState(ep.id);
  migrateBookmarks(ep,state);
  db.lastEpisode=ep.id;save();
  usingRemote=false;posRestored=false;hideAudioError();
  activeWord=-1;activeSeg=-1;activeSent=-1;focusSent=-1;
  AB={a:null,b:null};
  loopSent=false;shadow=false;mask=false;
  follow=state.follow!==false;
  gap=Number(state.gap)||5;
  bmSet=new Set(state.bookmarks.filter(x=>typeof x==='string'));
  hits=[];hitPos=-1;$('searchInput').value='';$('searchCount').textContent='';
  $('searchNav').classList.add('hidden');$('searchResults').classList.add('hidden');$('searchResults').innerHTML='';
  $('shadowStatus').classList.add('hidden');
  $('shadowGap').value=gap;$('shadowGapVal').textContent=gap.toFixed(1)+'s';
  if(sel.dataset.ch!==ch.id){
    sel.innerHTML='';
    pool.slice().sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))).forEach((l,i)=>{const o=document.createElement('option');o.value=l.id;
      o.textContent=epPrefix(ch.id)+String(i+1).padStart(2,'0')+' · '+(l.title.length>26?l.title.slice(0,26)+'…':l.title);sel.append(o)});
    sel.dataset.ch=ch.id;
  }
  sel.value=ep.id;
  document.body.classList.toggle('lang-zh',ep.language==='zh');
  buildTranscript();
  $('epBadge').textContent=(ch.id==='machine-gods'?'EPISODE':'SPEECH')+' · '+ep.date;
  const brandMark=document.querySelector('.brand-mark'),brandTitle=document.querySelector('.brand-title'),brandSub=document.querySelector('.brand-sub');
  if(brandMark)brandMark.textContent=ch.code;
  if(brandTitle)brandTitle.textContent=ch.name;
  if(brandSub)brandSub.textContent=ch.id==='chinese-speeches'?'一席演讲 · 逐词同步跟读':(ch.id==='machine-gods'?'NPR 科技播客 · 逐词同步跟读':'TED 演讲 · 逐词同步跟读');
  $('epTitle').textContent=ep.title;
  const realSpeakers=ep.speakers.filter(x=>x!=='NPR'&&x!=='音频片段');
  const who=ep.language==='zh'?realSpeakers.join(' · '):(realSpeakers.slice(0,2).join(' & ')+(realSpeakers.length>2?' 等':''));
  const whoFull=(ep.channelId==='english-speeches'&&ep.event)?who+' · '+ep.event:who;
  const d=deriveUnits(ep);
  $('epMeta').innerHTML='<span>'+esc(whoFull)+'</span><span>·</span><b>'+fmt(ep.duration)+'</b><span>·</span><b>'+d.W.length.toLocaleString()+(ep.language==='zh'?' 字词':' 词')+'</b><span>·</span><b>'+d.units.length+(ep.language==='zh'?' 段':' 句')+'</b>';
  $('epSource').href=ep.source;
  $('epSource').textContent=ep.language==='zh'?'查看一席原页 ↗':(ep.channelId==='english-speeches'?'查看 TED 原页 ↗':'查看 NPR 原页 ↗');
  $('totTime').textContent=fmt(ep.duration);
  $('curTime').textContent='00:00';
  $('progressPlayed').style.width='0%';$('progressThumb').style.left='0%';
  $('nowWord').innerHTML='点击任意单词跳转播放';
  usingRemote=false;audioAutoRetry=0;audioAltOn=false;
  if(audioLocalUrl){URL.revokeObjectURL(audioLocalUrl);audioLocalUrl=null}
  $('audioAltBtn').hidden=!ep.backupAudioUrl;
  audioReport('当前来源：'+audioSourceName()+'。');
  audio.src=ep.audio;audio.load();
  applyCnMode();
  setSpeed(SPEEDS.includes(Number(state.speed))?Number(state.speed):1);
  syncModeBtns();syncP2ModeBtns();updateAB();renderBookmarks();renderPlayBtn();
  transcript.scrollTop=0;
  lockPrepare();
}

/* 路由启动时按需加载，避免首页预加载音频 */




/* ================= Practice controls · listen ================= */
/* ---------- Smart gap & repeat count controls ---------- */
function syncP2ModeBtns(){
  const sb=$('smartGapBtn'), rb=$('repeatBtn');
  if(sb)sb.classList.toggle('on',smartGap);
  if(rb)rb.classList.toggle('on',repeatOn);
  const so=$('smartOpts'), ro=$('repeatOpts');
  if(so)so.classList.toggle('hidden',!smartGap);
  if(ro)ro.classList.toggle('hidden',!repeatOn);
  if($('smartRatio'))$('smartRatio').value=smartRatio;
  if($('smartRatioVal'))$('smartRatioVal').textContent=smartRatio.toFixed(1)+'×';
  if($('smartMin'))$('smartMin').value=smartMin;
  if($('smartMax'))$('smartMax').value=smartMax;
  if($('repeatCount'))$('repeatCount').value=repeatN;
  if($('repeatCountVal'))$('repeatCountVal').textContent=repeatN+' 次';
}
function toggleSmartGap(){
  smartGap=!smartGap;
  if(smartGap){cancelShadow(false);loopSent=false;shadow=false;AB={a:null,b:null};focusSent=sentenceAt(audio.currentTime)}
  else cancelShadow(true);
  db.p2.smart.on=smartGap;save();syncModeBtns();syncP2ModeBtns();updateAB();
  toast(smartGap?'智能停顿已开启：按原句时长 '+smartRatio.toFixed(1)+' 倍自动留白':'智能停顿已关闭');
}
function toggleRepeat(){
  repeatOn=!repeatOn;loopRepeats=0;
  db.p2.repeat.on=repeatOn;save();syncP2ModeBtns();
  toast(repeatOn?'每句重复 '+repeatN+' 次后自动进入下一句':'每句重复已关闭');
}
if($('smartGapBtn'))$('smartGapBtn').addEventListener('click',toggleSmartGap);
if($('repeatBtn'))$('repeatBtn').addEventListener('click',toggleRepeat);
if($('smartRatio'))$('smartRatio').addEventListener('input',()=>{
  smartRatio=Number($('smartRatio').value)||1.2;db.p2.smart.ratio=smartRatio;save();syncP2ModeBtns();
});
if($('smartMin'))$('smartMin').addEventListener('input',()=>{
  smartMin=Math.max(0.5,Number($('smartMin').value)||2);db.p2.smart.min=smartMin;save();
});
if($('smartMax'))$('smartMax').addEventListener('input',()=>{
  smartMax=Math.max(smartMin,Number($('smartMax').value)||8);db.p2.smart.max=smartMax;save();
});
if($('repeatCount'))$('repeatCount').addEventListener('input',()=>{
  repeatN=Math.max(1,Math.min(8,Number($('repeatCount').value)||2));loopRepeats=0;
  db.p2.repeat.n=repeatN;save();syncP2ModeBtns();
});

/* ---------- Only the shadowing view remains ---------- */
document.body.classList.add('mod-listen');

/* ---------- Cached episode units ---------- */
const EP_CACHE={};
function epDerived(ep){
  if(!EP_CACHE[ep.id]){const d=deriveUnits(ep);attachCn(ep,d.units);EP_CACHE[ep.id]=d}
  return EP_CACHE[ep.id];
}
function epUnits(ep){return epDerived(ep).units}
function jumpTo(epId,t,play){
  const chId=epChannelOf(epId);

  if(!LESSON||LESSON.id!==epId)loadEpisode(epId);
  seek(t,play!==false);
}

/* ================= 1. Expressions knowledge base ================= */
const SCENES=['全部','日常交流','职场沟通','商业讨论','观点表达','逻辑分析','幽默俚语','演讲表达','AI 科技术语'];
let expScene='全部', expQuery='', CATALOG=null;
function buildCatalog(){
  if(CATALOG)return CATALOG;
  const out=[];
  LESSONS.forEach((ep,ei)=>{
    ep.segments.forEach((seg,si)=>{
      (seg.notes||[]).forEach((n,ni)=>{
        const key=n.term.toLowerCase();
        const c=CURATED[key]||null;
        out.push({
          id:ep.id+':'+si+':'+ni,epIdx:ei,epId:ep.id,si,s:seg.s[0]/100,
          term:n.term,cn:n.cn,culture:n.culture,
          scene:c?c.scene:guessScene(n.term,n.cn,n.culture,ei),
          formality:c?c.formality:guessFormality(n.term,n.cn),
          usage:c?c.usage:'出自 NPR《Machine Gods》EP'+String(ei+1).padStart(2,'0')+' 原声语境，可点击「听原声」回到完整上下文。',
          alternatives:c?c.alternatives:[],
          example:c?c.example:'',exampleCn:c?c.exampleCn:'',
          tags:c?c.tags:[],curated:!!c
        });
      });
    });
  });
  CATALOG=out;return out;
}
function guessScene(term,cn,culture,ei){
  const t=term+' '+cn+' '+culture;
  if(/圣诞|节日|歌曲|圣诞歌|毛衣|光明节|改编|双关|玩笑|派对|喜剧|乐队|电影|游戏|俚语|自嘲|调侃/i.test(term+' '+cn))return '幽默俚语';
  if(/AI|GPT|Claude|token|model|agent|AGI|RSI|chip|算力|模型|算法|benchmark|prompt|S-1|quantum|Cyber|Neuralink|API|software|code|vibe|slop|robot|Waymo|加密|晶片|芯片|测试集|闭环|缩放/i.test(t))return 'AI 科技术语';
  if(/总统|选举|国会|议案|法案|政策|政治|议席|党|鹰派|监管|舆论|爱德华|whisperer|primary|window|salience|priesthood/i.test(t))return '逻辑分析';
  if(/估值|营收|利润|市场|投资|定价|供应链|卖家|平台|商业|增长|转化|上市|IPO|采购|客户|供需|飞轮|风险|广告|物流/i.test(t))return '商业讨论';
  if(/会议|团队|汇报|复盘|职场|面试|协作|产品|上线|交付|budget|review|honest/i.test(t))return '职场沟通';
  if(/演讲|主持|开场|收尾|有请|敬请期待|stump|primetime|ado|stay tuned/i.test(t))return '演讲表达';
  if(/圣诞|毛衣|歌|乐队|电影|游戏|梗|双关|玩笑|自嘲|调侃|俚语|吐槽|节日|派对|喜剧|幽默/i.test(t))return '幽默俚语';
  if(/观点|立场|反驳|争论|质疑|判断|分歧|讽刺|比喻|推论|意义/i.test(t))return '观点表达';
  return '日常交流';
}
function guessFormality(term,cn){
  const t=term.toLowerCase();
  if(/hypothesis|salience|benchmark|cryptography|preferences|window|filing|scaling|reasoning|frontier|conjecture|theorem|priesthood|impact|effect/i.test(t))return '正式';
  if(/^[A-Z0-9!?&/]+$/.test(t)||/smoking|ass|scrubs|shill|dude|gods|filthy|pooh|sass|hog|slop|dog riding|kludge|coping|doomer|nepo|mog|yassified|rodeo|flyer|banger|spicy|dub/i.test(t))return '非正式';
  return '中性';
}
function formalityClass(f){return f==='正式'?'formal':f==='非正式'?'casual':'neutral'}
function renderExpScenes(){
  const all=buildCatalog();
  const box=$('expScenes');if(!box)return;
  box.innerHTML=SCENES.map(s=>'<button class="pill exp-scene'+(s===expScene?' on':'')+'" data-scene="'+s+'">'+s+
    '<span class="cnt">'+(s==='全部'?all.length:all.filter(x=>x.scene===s).length)+'</span></button>').join('');
  box.querySelectorAll('.exp-scene').forEach(b=>b.addEventListener('click',()=>{expScene=b.dataset.scene;renderExpressions()}));
}
function renderExpressions(){
  renderExpScenes();
  const grid=$('expGrid');if(!grid)return;
  const q=expQuery.trim().toLowerCase();
  const list=buildCatalog().filter(x=>{
    if(expScene!=='全部'&&x.scene!==expScene)return false;
    if(q){
      const hay=(x.term+' '+x.cn+' '+x.culture+' '+x.usage+' '+x.example+' '+x.exampleCn+' '+x.scene+' '+x.tags.join(' ')).toLowerCase();
      if(!hay.includes(q))return false;
    }
    return true;
  });
  $('expCount').textContent=list.length+' 条';
  grid.innerHTML='';
  if(!list.length){grid.innerHTML='<div class="empty">没有匹配的表达，换个关键词或分类试试。</div>';return}
  list.slice(0,120).forEach(x=>{
    const card=document.createElement('div');card.className='exp-card';
    card.innerHTML=
      '<div class="exp-top"><div class="exp-term">'+escapeHtml(x.term)+'</div>'+
      '<span class="badge '+formalityClass(x.formality)+'">'+x.formality+'</span></div>'+
      '<div class="row"><span class="badge scene">'+x.scene+'</span>'+(x.curated?'<span class="badge">含实用案例</span>':'')+'</div>'+
      '<p class="exp-cn">'+escapeHtml(x.cn)+'</p>'+
      '<p class="exp-culture">'+escapeHtml(x.culture)+'</p>'+
      '<div class="exp-extra"><span class="k">使用场景</span>'+escapeHtml(x.usage)+'</div>'+
      (x.example?'<div class="exp-extra"><span class="k">原创例句</span><p class="exp-example">'+escapeHtml(x.example)+'</p>'+
        '<p class="exp-example-cn">'+escapeHtml(x.exampleCn)+'</p></div>':'')+
      (x.alternatives.length?'<p class="exp-alts">替代表达：'+x.alternatives.map(escapeHtml).join(' · ')+'</p>':'')+
      '<div class="exp-foot"><span class="exp-src">EP'+String(x.epIdx+1).padStart(2,'0')+' · '+fmt(x.s)+'</span>'+
      '<div class="exp-actions"><button class="ghost-btn" data-act="play">▶ 听原声</button></div></div>';
    card.querySelector('[data-act="play"]').addEventListener('click',()=>{
      jumpTo(x.epId,x.s,true);toast('正在播放 EP'+String(x.epIdx+1).padStart(2,'0')+' 原声');
    });
    grid.append(card);
  });
  if(list.length>120){
    const m=document.createElement('div');m.className='empty';m.textContent='仅显示前 120 条，可用搜索或分类缩小范围';grid.append(m);
  }
}
if($('expSearch'))$('expSearch').addEventListener('input',()=>{expQuery=$('expSearch').value;renderExpressions()});

/* ================= Phase 3: AI Tech Cognition ================= */
const INS_TABS=[['summary','本期摘要'],['takeaways','核心要点'],['concepts','AI 概念'],['vocab','关键术语'],['perspectives','多方观点'],['opportunities','商业机会'],['critical','批判思考'],['means','与我有关'],['notes','我的笔记']];
const INS_KIND={fact:'已核实事实',view:'原始观点',infer:'AI 推论'};
const INS_ROLES=['全部','语言学习','跨境电商','AI 创业','供应链出海','独立思考'];
let insTab='summary';
if(!db.p2.insights||typeof db.p2.insights!=='object')db.p2.insights={tab:'summary',notes:{},judgment:{},role:'全部'};
if(!db.p2.insights.notes||typeof db.p2.insights.notes!=='object')db.p2.insights.notes={};
if(!db.p2.insights.judgment||typeof db.p2.insights.judgment!=='object')db.p2.insights.judgment={};
if(!INS_ROLES.includes(db.p2.insights.role))db.p2.insights.role='全部';
insTab=INS_TABS.some(x=>x[0]===db.p2.insights.tab)?db.p2.insights.tab:'summary';

function insData(){return INSIGHTS[LESSON.id]||null}
function insKind(k){const kk=INS_KIND[k]?k:'infer';return '<span class="ins-kind '+kk+'">'+INS_KIND[kk]+'</span>'}
function insChips(ep,src){
  const list=(src||[]).map(si=>{
    const seg=ep&&ep.segments&&ep.segments[si];
    if(!seg)return '';
    const t=Number((seg.s[0]/100).toFixed(2));
    return '<button type="button" class="ins-src" data-t="'+t+'" title="跳转到 '+fmt(t)+' 回听原音">↗ '+fmt(t)+'</button>';
  }).filter(Boolean);
  if(list.length<=8)return list.join('');
  return list.slice(0,8).join('')+'<span class="ins-extra hidden">'+list.slice(8).join('')+
    '</span><button type="button" class="ins-src ins-more" data-ins-more="'+(list.length-8)+'">+'+(list.length-8)+' 锚点</button>';
}
function insBindSrc(root){
  root.querySelectorAll('.ins-src[data-t]').forEach(b=>b.addEventListener('click',()=>{
    const t=Number(b.dataset.t);
    jumpTo(LESSON.id,t,true);
    toast('已定位 '+fmt(t)+' 并开始播放 · 切到「跟读」可看逐词高亮');
  }));
  root.querySelectorAll('[data-ins-more]').forEach(b=>b.addEventListener('click',()=>{
    const top=b.closest('.ins-card-top'),ex=top&&top.querySelector('.ins-extra');
    if(!ex)return;
    const open=ex.classList.toggle('hidden')===false;
    b.textContent=open?'收起':'+'+b.dataset.insMore+' 锚点';
  }));
}
function insCardTop(kind,who,src,extra){
  return '<div class="ins-card-top">'+insKind(kind)+(who?'<span class="badge">'+escapeHtml(who)+'</span>':'')+
    (extra||'')+insChips(LESSON,src)+'</div>';
}
function insRenderSummary(d){
  const ep=LESSON, no=LESSONS.indexOf(ep)+1;
  return '<div class="ins-card" style="border-color:var(--accent-line)">'+
    insCardTop('fact','EP'+String(no).padStart(2,'0'),d.s.src,'<span class="badge scene">'+ep.date+'</span>')+
    '<h3 style="font-size:19px;line-height:1.4;margin:0 0 10px;letter-spacing:-.02em">'+escapeHtml(ep.title)+'</h3>'+
    '<p class="ins-text">'+escapeHtml(d.s.cn)+'</p>'+
    '<p class="ins-sub" style="color:var(--accent-ink);font-weight:600;margin-top:12px">一句话判断：'+escapeHtml(d.s.one)+'</p>'+
    '<p class="ins-muted">证据标准：「已核实事实」＝与本期原音/字幕逐句核对一致，可点时间码回听；「原始观点」＝说话人明确表达；「AI 推论」＝基于节目延展，非节目原话。</p>'+
    '</div>'+
    '<div class="card card-tight"><div class="label">继续深入</div><div class="pill-row">'+
    INS_TABS.filter(x=>x[0]!=='summary'&&x[0]!=='notes').map(x=>'<button class="pill" data-ins-go="'+x[0]+'">'+x[1]+'</button>').join('')+
    '</div></div>';
}
function insRenderTakeaways(d){
  return d.t.map((x,i)=>'<div class="ins-card">'+insCardTop(x.k,x.w||'',x.src,'<span class="ins-num">'+(i+1)+'</span>')+
    '<p class="ins-text">'+escapeHtml(x.x)+'</p></div>').join('');
}
function insRenderConcepts(d){
  return '<div class="ins-grid">'+d.c.map(x=>{
    return '<div class="ins-card" style="margin-bottom:0">'+
      '<div class="ins-card-top">'+insKind('fact')+insChips(LESSON,x.src)+'</div>'+
      '<p class="ins-term">'+escapeHtml(x.term)+'</p><p class="ins-term-cn">'+escapeHtml(x.cn)+'</p>'+
      '<div class="ins-field"><span class="k">节目语境释义（编者整理）</span><p class="ins-sub">'+escapeHtml(x.def)+'</p></div>'+
      '<div class="ins-field"><span class="k">为什么重要</span><p class="ins-sub">'+escapeHtml(x.why)+'</p></div>'+
      '</div>';
  }).join('')+'</div>';
}
function insRenderVocab(d){
  return '<div class="ins-grid">'+d.v.map(x=>'<div class="ins-card" style="margin-bottom:0">'+
    '<div class="ins-card-top">'+insKind('fact')+insChips(LESSON,x.src)+'</div>'+
    '<p class="ins-term">'+escapeHtml(x.term)+'</p><p class="ins-term-cn">'+escapeHtml(x.cn)+'</p>'+
    '<p class="ins-sub">'+escapeHtml(x.ctx)+'</p></div>').join('')+'</div>';
}
function insRenderPerspectives(d){
  return d.p.map(x=>'<div class="ins-card">'+insCardTop('view',x.who,x.src)+
    '<p class="ins-text">'+escapeHtml(x.stance)+'</p>'+
    (x.quote?'<p class="ins-quote">“'+escapeHtml(x.quote)+'”</p>':'')+'</div>').join('')+
    '<div class="ins-card" style="border-color:var(--accent-line)">'+insCardTop('infer','分歧解读',[])+
    '<p class="ins-text">'+escapeHtml(d.pd)+'</p></div>';
}
function insRenderOpportunities(d){
  return d.o.map((x,i)=>'<div class="ins-card">'+insCardTop('infer','机会 '+String(i+1),x.src)+
    '<div class="ins-tags">'+(x.tags||[]).map(t=>'<span class="ins-tag">'+escapeHtml(t)+'</span>').join('')+'</div>'+
    '<p class="ins-term" style="font-size:15.5px">'+escapeHtml(x.title)+'</p>'+
    '<div class="ins-field"><span class="k">可落地动作</span><p class="ins-sub">'+escapeHtml(x.action)+'</p></div>'+
    '<div class="ins-field"><span class="k">节目依据</span><p class="ins-sub">'+escapeHtml(x.basis)+'</p></div>'+
    '<div class="ins-field"><span class="k">风险与验证</span><p class="ins-muted">'+escapeHtml(x.risk)+'</p></div>'+
    '</div>').join('');
}
function insRenderCritical(d){
  return d.q.map((x,i)=>'<div class="ins-card">'+insCardTop('infer',x.lens,x.src,'<span class="ins-num">'+(i+1)+'</span>')+
    '<p class="ins-text" style="font-weight:600">'+escapeHtml(x.q)+'</p>'+
    '<p class="ins-muted">验证提示：'+escapeHtml(x.hint)+'</p></div>').join('')+
    '<div class="card card-tight"><div class="label">把追问变成判断</div><p class="ins-sub">不必急着同意任何一位主持人。到「我的笔记」写下一句「我目前的判断是……」，三个月后回看它是否被新证据修正。</p>'+
    '<button type="button" class="ghost-btn" data-ins-go="notes" style="margin-top:10px">去写我的判断 →</button></div>';
}
function insRenderMeans(d){
  const role=db.p2.insights.role;
  let items=d.m.filter(x=>role==='全部'||x.role===role);
  if(!items.length)items=d.m;
  return '<div class="pill-row" style="margin-bottom:12px">'+INS_ROLES.map(r=>'<button type="button" class="pill'+(role===r?' on':'')+'" data-ins-role="'+r+'">'+r+'</button>').join('')+'</div>'+
    items.map(x=>'<div class="ins-card">'+insCardTop('infer',x.role,x.src)+
    '<p class="ins-term" style="font-size:15.5px">'+escapeHtml(x.title)+'</p>'+
    '<p class="ins-sub">'+escapeHtml(x.body)+'</p></div>').join('')+
    '<div class="card card-tight"><div class="row"><button type="button" class="ghost-btn" data-ins-go="notes">写下我自己的结论 →</button></div></div>';
}
function insRenderNotes(){
  const epId=LESSON.id;
  const judgment=db.p2.insights.judgment[epId]||'';
  const notes=Array.isArray(db.p2.insights.notes[epId])?db.p2.insights.notes[epId]:[];
  return '<div class="ins-card"><div class="ins-card-top">'+insKind('infer')+'<span class="badge">我的独立判断</span></div>'+
    '<p class="ins-muted" style="margin:0 0 10px">不是复述节目，而是写下「基于本期，我目前认为……」。只保存在本机浏览器，刷新或换期都不会丢失。</p>'+
    '<textarea class="ins-note-area" id="insJudgment" placeholder="例如：我暂时不认同……，因为……；需要再验证的指标是……">'+escapeHtml(judgment)+'</textarea>'+
    '<p class="ins-muted" id="insJudgeState">自动保存</p></div>'+
    '<div class="ins-card"><div class="ins-card-top">'+insKind('infer')+'<span class="badge">带时间锚点的笔记</span></div>'+
    '<textarea class="ins-note-area" id="insNoteInput" placeholder="记下一个观点、一句地道英文，或一个想验证的问题…"></textarea>'+
    '<div class="row" style="margin-top:10px"><button type="button" class="ghost-btn" id="insStamp">＋ 插入当前播放时间</button>'+
    '<button type="button" class="big-btn" id="insNoteSave">保存笔记</button></div>'+
    (notes.length?'<div style="margin-top:14px">'+notes.map(n=>
      '<div class="ins-note-item"><div class="txt">'+escapeHtml(n.text)+'</div><div class="ins-note-actions">'+
      (typeof n.t==='number'?'<button type="button" data-ins-play="'+n.t+'">↗ '+fmt(n.t)+'</button>':'')+
      '<button type="button" data-ins-del="'+escapeHtml(n.id)+'">删除</button></div></div>').join('')+'</div>'
      :'<p class="ins-muted" style="margin-top:14px">还没有笔记。听到一处值得停下来的地方，就记下来。</p>')+
    '</div>';
}
function renderInsights(){
  const box=$('insBody');if(!box)return;
  const epNo=pageNumber;
  if($('insEpBadge'))$('insEpBadge').textContent=epNo>0?'EP'+String(epNo).padStart(2,'0'):'—';
  if($('insTabs')){
    $('insTabs').innerHTML=INS_TABS.map(([id,label])=>'<button type="button" class="ins-tab'+(id===insTab?' on':'')+'" data-tab="'+id+'">'+label+'</button>').join('');
    $('insTabs').querySelectorAll('.ins-tab').forEach(b=>b.addEventListener('click',()=>{
      insTab=b.dataset.tab;db.p2.insights.tab=insTab;save();renderInsights();
    }));
  }
  const d=insData();
  if(!d){box.innerHTML='<div class="empty">本期暂无认知分析数据。</div>';return}
  let html='';
  if(insTab==='summary')html=insRenderSummary(d);
  else if(insTab==='takeaways')html=insRenderTakeaways(d);
  else if(insTab==='concepts')html=insRenderConcepts(d);
  else if(insTab==='vocab')html=insRenderVocab(d);
  else if(insTab==='perspectives')html=insRenderPerspectives(d);
  else if(insTab==='opportunities')html=insRenderOpportunities(d);
  else if(insTab==='critical')html=insRenderCritical(d);
  else if(insTab==='means')html=insRenderMeans(d);
  else html=insRenderNotes();
  box.innerHTML=html;
  insBindSrc(box);
  box.querySelectorAll('[data-ins-go]').forEach(b=>b.addEventListener('click',()=>{
    insTab=b.dataset.insGo;db.p2.insights.tab=insTab;save();renderInsights();
  }));
  box.querySelectorAll('[data-ins-role]').forEach(b=>b.addEventListener('click',()=>{
    db.p2.insights.role=b.dataset.insRole;save();renderInsights();
  }));
  const judge=$('insJudgment');
  if(judge){
    judge.addEventListener('input',()=>{
      db.p2.insights.judgment[LESSON.id]=judge.value;save();
      const st=$('insJudgeState');if(st)st.textContent='已自动保存';
    });
  }
  const inp=$('insNoteInput');
  if(inp){
    const stamp=$('insStamp');
    if(stamp)stamp.addEventListener('click',()=>{
      const t=Number(audio.currentTime.toFixed(2));
      const tag='【'+fmt(t)+'】';
      if(!inp.value.includes(tag))inp.value=(inp.value?inp.value.trim()+'\n':'')+tag;
      inp.focus();
    });
    const saveBtn=$('insNoteSave');
    if(saveBtn)saveBtn.addEventListener('click',()=>{
      const text=inp.value.trim();
      if(!text){toast('先写点内容再保存');return}
      const m=text.match(/【(\d{2}):(\d{2}(?:\.\d+)?)】/);
      const t=m?Number(m[1])*60+Number(m[2]):null;
      if(!Array.isArray(db.p2.insights.notes[LESSON.id]))db.p2.insights.notes[LESSON.id]=[];
      db.p2.insights.notes[LESSON.id].push({id:Date.now()+'-'+Math.random().toString(36).slice(2,7),text,t});
      save();renderInsights();toast('笔记已保存');
    });
    box.querySelectorAll('[data-ins-del]').forEach(b=>b.addEventListener('click',()=>{
      const arr=db.p2.insights.notes[LESSON.id]||[];
      db.p2.insights.notes[LESSON.id]=arr.filter(n=>n.id!==b.dataset.insDel);
      save();renderInsights();toast('笔记已删除');
    }));
    box.querySelectorAll('[data-ins-play]').forEach(b=>b.addEventListener('click',()=>{
      jumpTo(LESSON.id,Number(b.dataset.insPlay),true);
      toast('已定位 '+fmt(Number(b.dataset.insPlay))+' 并开始播放');
    }));
  }
}


/* ============ P1 · Shadowing 跟读室：三级路由与频道渲染 ============ */
const CH_BY_ID={};CHANNELS.forEach(c=>CH_BY_ID[c.id]=c);let ACTIVE_CH='machine-gods';
let chQuery='', chSort='new', chDuration='all';
function channelItems(ch){return ch.id==='machine-gods'?LESSONS:(ch.id==='chinese-speeches'?CHINESE_SPEECHES:(ch.id==='english-speeches'?ENGLISH_SPEECHES:(ch.items||[])))}
function speechNum(ep){const a=(channelItems(CH_BY_ID[epChannelOf(ep.id)])||[]).slice().sort((x,y)=>String(y.date||'').localeCompare(String(x.date||'')));return a.indexOf(ep)+1}
function epPrefix(chId){return chId==='machine-gods'?'EP':(chId==='english-speeches'?'TED':'SP')}
function syncEpisodeHash(epId){
  const want='#/'+(ACTIVE_CH||'machine-gods')+'/'+epId;
  if(location.hash!==want){try{location.hash=want}catch(e){}}
}
function esc(s){return escapeHtml(String(s==null?'':s))}

if(!lockMedia&&$('lockHint'))$('lockHint').hidden=true;
syncP2ModeBtns();
viewHome.classList.add('hidden');
viewChannel.classList.add('hidden');
viewPractice.classList.remove('hidden');
loadEpisode(episode.id);
$('backToChannelBtn').onclick=()=>location.href=(personalMode?'../'+channel.slug+'/':'../')+'index.html#'+episode.id;
$('navHomeBtn').onclick=()=>location.href=personalMode?'../index.html':'../../index.html';
sel.replaceChildren(...playlist.slice().sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))).map((ep,i)=>new Option(epPrefix(channel.id)+String(i+1).padStart(2,'0')+' · '+ep.title.slice(0,40), ep.id)));
sel.value=episode.id;
sel.onchange=()=>{if(playlist.some(x=>x.id===sel.value))location.href=personalMode?'index.html?episode='+sel.value:'../'+sel.value+'/index.html'};
window.addEventListener('pagehide',()=>{if(audio.readyState&&Number.isFinite(audio.currentTime)&&audio.currentTime>0){state.pos=audio.currentTime;save()}});
}
if(document.getElementById('episodeData'))startStudio(JSON.parse(document.getElementById('episodeData').textContent));
