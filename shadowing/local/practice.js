'use strict';
// Playback is requested by the listener. This page never proxies or stores the audio.
function openPractice(){
  const id=new URLSearchParams(location.search).get('episode');
  if(!id||!Object.hasOwn(practiceLibrary,id))return false;
  const record=practiceLibrary[id],zh=record.channel==='chinese-speeches',en=record.channel==='english-speeches';
  const label=zh?'中文演讲':(en?'英文演讲':'Machine Gods'),slug=zh?'chinese':(en?'english':'machine-gods');
  const ep={...record,audioOnly:true,audio:record.link,zh,groups:[]};
  for(const [i,[a,b]] of record.times.entries()){
    if(i%12===0)ep.groups.push(['',null,false,[]]);
    ep.groups.at(-1)[3].push([clock(a/100),[a],b]);
  }
  document.title=record.title+' · 原声跟读';
  room({label,slug,texts:record.transcript||record.source},ep);
  $('up').href='../'+slug+'/index.html#'+id;
  return true;
}
function setupPractice(ep,rows,suspend){
  const npr=ep.channel==='machine-gods',en=ep.channel==='english-speeches';
  const extras=$('extras'),lines=$('lines');
  extras.hidden=false;
  $('sub').textContent=(npr?'NPR':(en?'TED':'一席'))+' · '+ep.speaker;
  $('lineTitle').textContent='跟读片段 · '+rows.length;
  $('mode').options[1].textContent='片段循环';
  $('mode').options[2].textContent='段后停顿';
  $('follow').textContent='定位当前片段';
  $('voice').hidden=true;
  $('lines').setAttribute('aria-label','按开始时间选择跟读片段');
  $('info').innerHTML=ext(ep.source,en?'TED 原页':'节目原页')+' · '+ext(ep.audio,'直接打开原声');
  $('sources').lastElementChild.textContent='只在本机播放。同版文件应与时间轴使用相同剪辑。';
  lines.classList.add('timeline');
  for(const [i,row] of rows.entries()){
    const [a,b]=ep.times[i],dur=((b-a)/100).toFixed(1);
    row.setAttribute('aria-label','第 '+(i+1)+' 段，从 '+clock(a/100)+' 开始，时长 '+dur+' 秒');
    row.innerHTML='<span class="part">'+String(i+1).padStart(2,'0')+'</span><b>'+clock(a/100)+'</b><span class="length"><i style="width:'+Math.min(100,Math.max(2,Number(dur)*8))+'%"></i></span><span class="seconds">'+dur+' 秒</span>';
  }
  for(const [i,tag] of lines.querySelectorAll('.byline').entries()){
    const start=i*12,end=Math.min(start+12,rows.length);
    tag.textContent='片段 '+(start+1)+' – '+end+'　·　'+clock(ep.times[start][0]/100)+' 至 '+clock(ep.times[end-1][1]/100);
  }
  extras.innerHTML='<div class="practiceLinks">'+ext(ep.transcript||ep.source,npr?'NPR 文稿':(en?'TED 原页':'一席原页'))+'</div>'+
    '<p class="guidance">完整原文、逐词高亮与中英对照已直接开放：<a href="../local/index.html?episode='+ep.id+'">进入完整跟读 →</a> 无需授权码或导入文件。</p>';
  const links=extras.querySelector('.practiceLinks');
  personal(links,$('hint'),ep);
  extras.prepend(links.querySelector('section'));
  if(ep.embed){
    const btn=document.createElement('button');btn.textContent=en?'TED 官方播放器':'NPR 官方播放器';
    const dialog=document.createElement('dialog');dialog.className='nprDialog';
    dialog.innerHTML='<div class="row"><strong>'+(en?'TED':'NPR')+' · 官方播放器</strong><button type="button">关闭 ×</button></div><p>若无法加载，请关闭此窗口并使用原声跟读。</p>';
    dialog.querySelector('button').onclick=()=>dialog.close();
    dialog.onclose=()=>dialog.querySelector('iframe')?.remove();
    btn.onclick=()=>{
      suspend();
      const frame=document.createElement('iframe');
      frame.src=ep.embed;frame.title='NPR embedded audio player';frame.height=290;frame.width='100%';
      dialog.append(frame);dialog.showModal();
    };
    links.append(btn);extras.append(dialog);
  }
}
