'use strict';
const get=id=>document.getElementById(id);
const form=get('filter'),list=get('results');
if(form&&list){
 const rows=Array.from(list.querySelectorAll('article'));
 const paint=()=>{
  const q=get('q').value.trim().toLowerCase();
  const order=get('sort').value,limit=Number(get('duration').value);
  const sorted=[...rows].sort((a,b)=>order==='short'?Number(a.dataset.sec||Infinity)-Number(b.dataset.sec||Infinity):order==='old'?a.dataset.date.localeCompare(b.dataset.date):b.dataset.date.localeCompare(a.dataset.date));
  let count=0;
  for(const row of sorted){
   const secs=+row.dataset.sec;
   row.hidden=!row.textContent.toLowerCase().includes(q)||(limit>0&&(!secs||secs>limit));
   if(!row.hidden)count++;
   list.append(row);
  }
  get('total').textContent=count?'共 '+count+' 篇':'未找到相符内容，试试其他关键词或时长。';
 };
 form.addEventListener('submit',e=>e.preventDefault());
 form.addEventListener('input',paint);paint();
 if(location.hash){get(location.hash.slice(1))?.scrollIntoView({block:'center'})}
}
try{
 const last=JSON.parse(localStorage.getItem('mg-shadow-studio-v1')||'{}').lastEpisode;
 const elem=get('resume');
 if(elem&&/^[\w-]+$/.test(last)){
  const a=document.querySelector('[data-lesson="'+last+'"]');
  if(a){elem.href=a.href;elem.textContent='继续跟读 · '+a.dataset.title;elem.hidden=false}
 }
}catch{}
