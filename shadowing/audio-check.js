'use strict';
// This file is shared by the browser-only V35 reader and the private lesson player.
const audioCheck=(()=>{
  const limit=35000;
  function run({src,duration,first=0,button,report}){
    const test=new Audio(),label=button.textContent;
    const now=()=>performance.now();
    const elapsed=t=>((now()-t)/1000).toFixed(1)+' 秒';
    let phase=0,started=now(),timer,done=false,metadata=false,arrived=false,delay='';
    const points=[Math.max(0,first),duration/2];
    const stage=()=>phase?'中段':'首句';
    const stop=()=>finish('已停止试听。');
    function finish(text,kind='warn'){
      if(done)return;
      done=true;
      clearTimeout(timer);
      test.onloadedmetadata=test.onseeked=test.onplaying=test.ontimeupdate=test.onerror=null;
      test.pause();
      test.removeAttribute('src');
      test.load();
      button.textContent=label;
      report(text,kind);
    }
    function arm(){
      clearTimeout(timer);
      started=now();
      report(delay+'正在连接'+stage()+'，将播放约 3 秒…');
      timer=setTimeout(()=>finish(delay+stage()+'等待超过 35 秒，可重试或选择同版文件。'),limit);
    }
    function arrive(){
      if(done||!metadata||arrived||test.paused||test.seeking||test.readyState<2)return;
      const diff=test.currentTime-points[phase];
      if(diff<-.3||diff>1.5)return;
      arrived=true;
      delay+=stage()+'等待 '+elapsed(started)+'。';
      report(delay+'正在试听…');
    }
    button.textContent='停止试听';
    test.onerror=()=>finish(delay+stage()+'无法播放，错误码 '+(test.error?.code||'未知')+'。请重试或选择同版文件。');
    test.onloadedmetadata=()=>{
      if(metadata||done)return;
      const d=test.duration;
      if(!Number.isFinite(d)||d<=0||Math.abs(d-duration)>3)
        return finish('原声与字幕时长不符，请核对所选版本。');
      metadata=true;
      points[1]=d/2;
      if(first>0)test.currentTime=points[0];
    };
    test.onplaying=test.onseeked=arrive;
    test.ontimeupdate=()=>{
      if(done||test.paused||test.seeking||test.readyState<2)return;
      arrive();
      const advanced=test.currentTime-points[phase];
      if(!arrived||advanced<3)return;
      if(phase)return finish(delay+'两段播放进度均已前进 3 秒。请以实际听到的声音为准。','ok');
      phase=1;arrived=false;arm();
      test.currentTime=points[1];
    };
    arm();
    test.src=src;
    test.play().catch(err=>finish(delay+(err.name==='NotAllowedError'?'浏览器阻止播放，请再次点击试听。':'原声未能播放，请重试或选择同版文件。')));
    return stop;
  }
  return {run,limit};
})();
