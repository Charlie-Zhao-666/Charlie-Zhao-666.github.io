const key='site.analytics.optout',status=document.getElementById('preference'),button=document.getElementById('toggle');
let optedOut=false;
try{optedOut=localStorage.getItem(key)==='1';}catch{}
function paint(){status.textContent=optedOut?'Visitor analytics is paused in this browser. / 此浏览器的访客统计已暂停。':'Visitor analytics is enabled in this browser. / 此浏览器已启用访客统计。';button.textContent=optedOut?'Enable visitor analytics / 启用统计':'Pause visitor analytics / 暂停统计';button.setAttribute('aria-pressed',String(optedOut));}
button.addEventListener('click',()=>{optedOut=!optedOut;try{localStorage.setItem(key,optedOut?'1':'0');}catch{status.textContent='This browser blocks storage, so the preference cannot be saved across pages. / 此浏览器禁止存储，无法跨页面保存偏好。';return;}window.dispatchEvent(new CustomEvent('site-analytics-preference',{detail:{optOut:optedOut}}));paint();});
paint();
