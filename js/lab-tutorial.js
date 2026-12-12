/** Shared progressive tutorial. Simulation adapters own all scientific actions. */
export function createTutorialProgress(steps){
  let phase='idle',index=-1,ready=false;
  return {
    ask(){phase='prompt';index=-1;ready=false;},
    start(){phase='guided';index=0;ready=!steps[0]?.action;},
    notify(action){if(phase!=='guided'||ready||!steps[index]?.action||steps[index].action!==action)return false;ready=true;return true;},
    next(){if(phase!=='guided'||!ready)return false;if(index===steps.length-1){phase='complete';return true;}index++;ready=!steps[index].action;return true;},
    end(){phase='idle';index=-1;ready=false;},
    get state(){return {phase,index,ready,stepId:phase==='guided'?steps[index]?.id:null,unlocked:phase==='guided'?[...new Set(steps.slice(0,index+1).flatMap(s=>s.unlock||[]))]:[]};},
  };
}

let tutorialId=0;
export function createLabTutorial({container,header=container.querySelector('header'),getLanguage=()=> 'en',groups={},steps=[],onPrompt=()=>{},onStart=()=>{},onEnd=()=>{}}){
  if(!steps.length)throw new Error('A tutorial needs at least one step.');
  let progress=createTutorialProgress(steps);
  const id=++tutorialId;
  const saved=new Map(),cleanups=[],animations=new Set();let disposed=false,highlighted=null,descriptionTarget=null;
  const el=(tag,className,text)=>{const node=document.createElement(tag);if(className)node.className=className;if(text)node.textContent=text;return node;};
  const listen=(node,type,fn,opts)=>{node.addEventListener(type,fn,opts);cleanups.push(()=>node.removeEventListener(type,fn,opts));};
  const zh=()=>getLanguage()==='zh';
  const copy=(en,cn)=>zh()?cn:en;
  const read=value=>typeof value==='string'?value:value?.[zh()?'zh':'en']||'';
  const actions=el('div','lt-header-actions'),launcher=el('button','lt-launcher');launcher.type='button';actions.append(launcher);header.append(actions);
  const overlay=el('div','lt-overlay');overlay.hidden=true;
  const prompt=el('section','lt-prompt');prompt.setAttribute('role','region');prompt.setAttribute('aria-labelledby',`lt-question-${id}`);
  const question=el('h2');question.id=`lt-question-${id}`;
  const promptBody=el('p');const choices=el('div','lt-choices'),yes=el('button','lt-primary'),no=el('button','lt-secondary');yes.type=no.type='button';choices.append(yes,no);prompt.append(question,promptBody,choices);overlay.append(prompt);
  const coach=el('section','lt-coach');coach.hidden=true;coach.setAttribute('role','region');coach.setAttribute('aria-labelledby',`lt-title-${id}`);
  const top=el('div','lt-coach-top'),count=el('span','lt-count'),exit=el('button','lt-exit');exit.type='button';top.append(count,exit);
  const title=el('h2');title.id=`lt-title-${id}`;const body=el('p','lt-description');body.id=`lt-description-${id}`;
  const hint=el('p','lt-task');hint.setAttribute('role','status');
  const bottom=el('div','lt-coach-bottom'),next=el('button','lt-primary');next.type='button';bottom.append(next);
  const more=el('details','lt-more'),summary=el('summary');more.append(summary,body,hint);coach.append(top,title,more,bottom);
  // This cue is a sibling, never inserted into a canvas, range input or select.
  // Only its Next button can receive a pointer; the demonstration is transparent to gestures.
  const cue=el('div','lt-cue'),cueIcon=el('span','lt-cue-icon'),cueLabel=el('span','lt-cue-label'),nearNext=el('button','lt-near-next');
  cueIcon.setAttribute('aria-hidden','true');nearNext.type='button';cue.append(cueIcon,cueLabel,nearNext);
  const motion=el('div','lt-demo');motion.setAttribute('aria-hidden','true');
  for(const cls of ['lt-arrow-left','lt-demo-grip','lt-arrow-right'])motion.append(el('i',cls));
  cue.hidden=motion.hidden=true;container.append(cue,motion);
  const cueGlyph={drag:'↔',wheel:'↕',slide:'↔',pick:'◎',tap:'☞',select:'▾',inspect:'◉'};
  let layoutFrame=0,lastStep=-1;
  function placeCue(){
    layoutFrame=0;if(progress.state.phase!=='guided'||!highlighted){cue.hidden=motion.hidden=true;return;}
    const r=highlighted.getBoundingClientRect(),w=container.clientWidth,h=window.innerHeight;
    const headerBottom=header.getBoundingClientRect().bottom;
    const upper=header.contains(highlighted)?0:Math.max(0,headerBottom);
    const lower=Math.min(h,coach.getBoundingClientRect().top)-7;
    const topY=Math.max(r.top,upper),bottomY=Math.min(r.bottom,lower);
    if(!r.width||!r.height||bottomY<=topY||r.right<=0||r.left>=w){cue.hidden=motion.hidden=true;return;}
    cue.hidden=false;
    const cw=cue.offsetWidth,ch=cue.offsetHeight,gap=10;
    const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
    const centered=r.left+r.width/2;
    let x=clamp(centered-cw/2,8,w-cw-8),y;
    const sceneDrag=cue.dataset.kind==='drag'&&bottomY-topY>155&&r.width>220;
    if(sceneDrag)y=clamp(topY+(bottomY-topY)*.43+33,upper+4,lower-ch);
    else if(bottomY+gap+ch<=lower)y=bottomY+gap;
    else if(topY-gap-ch>=upper)y=topY-gap-ch;
    else if(r.right+gap+cw<=w-8){x=r.right+gap;y=clamp(topY+(bottomY-topY-ch)/2,upper+4,lower-ch);}
    else if(r.left-gap-cw>=8){x=r.left-gap-cw;y=clamp(topY+(bottomY-topY-ch)/2,upper+4,lower-ch);}
    else y=clamp(bottomY-ch-12,upper+4,lower-ch);
    cue.style.transform='translate('+Math.round(x)+'px,'+Math.round(y)+'px)';
    const gesture=cue.dataset.kind,showDemo=!progress.state.ready&&gesture==='drag'&&bottomY-topY>110&&r.width>150;
    motion.hidden=!showDemo;
    if(showDemo){motion.style.left=clamp(centered,62,w-62)+'px';motion.style.top=(topY+(bottomY-topY)*.43)+'px';}
  }
  function queueLayout(){if(!layoutFrame&&progress.state.phase==='guided')layoutFrame=requestAnimationFrame(placeCue);}
  // Opening an accordion or switching datasets can move the target under the
  // sticky header. Re-anchor once after that action, never while the visitor scrolls.
  function settleAction(target){
    requestAnimationFrame(()=>{
      if(disposed||progress.state.phase!=='guided'||highlighted!==target||!target)return;
      const rect=target.getBoundingClientRect(),top=header.contains(target)?0:header.getBoundingClientRect().bottom;
      if(rect.bottom<=top+5||rect.top>=coach.getBoundingClientRect().top-5){
        target.scrollIntoView({block:'center',behavior:'instant'});
      }
      placeCue();
    });
  }
  const announcement=el('p','lt-sr');announcement.setAttribute('role','status');announcement.setAttribute('aria-live','polite');container.append(overlay,coach,announcement);
  function syncHeader(){
    const language=header.querySelector('.lab-language-switch');if(language&&language.parentElement!==actions)actions.append(language);
    overlay.style.top=Math.max(0,header.getBoundingClientRect().bottom)+'px';
  }
  function original(node){if(!saved.has(node))saved.set(node,{inert:node.inert,locked:node.classList.contains('lt-locked')});return saved.get(node);}
  function applyGroups(){
    const state=progress.state,locking=['prompt','guided'].includes(state.phase),allowed=new Set(state.unlocked),locked=new Map();
    if(locking)for(const [key,definition]of Object.entries(groups)){
      const config=typeof definition==='object'&&!Array.isArray(definition)?definition:{selectors:definition};
      const selectors=Array.isArray(config.selectors)?config.selectors:[config.selectors];
      for(const selector of selectors.filter(Boolean))for(const node of container.querySelectorAll(selector)){
        original(node);if(!allowed.has(key)){const mode=config.mode||'hide';locked.set(node,locked.get(node)==='hide'?'hide':mode);}
      }
    }
    for(const [node,old]of saved){const mode=locked.get(node);node.classList.toggle('lt-locked',!!old.locked||mode==='hide');node.inert=!!mode||old.inert;}
    container.classList.toggle('lt-guided',state.phase==='guided');
  }
  function clearTarget(){
    highlighted?.classList.remove('lt-target');highlighted=null;
    if(descriptionTarget){const {node,before}=descriptionTarget;if(before===null)node.removeAttribute('aria-describedby');else node.setAttribute('aria-describedby',before);descriptionTarget=null;}
  }
  function focusStep(){
    clearTarget();const step=steps[progress.state.index];if(!step)return;
    const target=step.target?container.querySelector(step.target):null;
    if(!target){next.focus({preventScroll:true});return;}
    highlighted=target;target.classList.add('lt-target');
    const before=target.getAttribute('aria-describedby');descriptionTarget={node:target,before};target.setAttribute('aria-describedby',[before,cueLabel.id,body.id].filter(Boolean).join(' '));
    target.scrollIntoView?.({block:'center',behavior:'instant'});
    const focusable=target.matches('button,input,select,summary,[tabindex]')?target:target.querySelector('button:not(:disabled),input:not(:disabled),select:not(:disabled),summary,[tabindex="0"]');
    if(focusable&&!focusable.closest('[inert]'))focusable.focus({preventScroll:true});else next.focus({preventScroll:true});
  }
  function render(moveFocus=false){
    syncHeader();const state=progress.state;applyGroups();
    overlay.hidden=state.phase!=='prompt';coach.hidden=state.phase!=='guided';
    launcher.textContent=copy('Tutorial','教程');launcher.setAttribute('aria-expanded',String(['prompt','guided'].includes(state.phase)));launcher.setAttribute('aria-label',copy('Open tutorial','打开教程'));
    question.textContent=copy('Would you like a guided tutorial?','要先体验一下交互教程吗？');promptBody.textContent=copy('Begin with the scene, then learn each control by using it. You can leave at any time and reopen Tutorial here.','从观察场景开始，每学一个功能，就解锁对应控件并亲手操作。你可以随时退出，再从右上角“教程”重开。');
    yes.textContent=copy('Start tutorial','需要，开始教程');no.textContent=copy('Not now','不需要，直接探索');summary.textContent=copy('Why this matters','为什么这样做');
    exit.textContent=copy('Leave tutorial','退出教程');
    if(state.phase==='guided'){
      const step=steps[state.index];count.textContent=copy(`Step ${state.index+1} of ${steps.length}`,`第 ${state.index+1} / ${steps.length} 步`);title.textContent=read(step.title);body.textContent=read(step.body);
      hint.hidden=!step.action;hint.textContent=state.ready?copy('Done. Continue when you are ready.','操作已完成，可以继续。'):read(step.hint)||copy('Try the highlighted control to continue.','请操作高亮的控件，然后继续。');
      next.textContent=state.index===steps.length-1?copy('Finish tutorial','完成教程'):copy('Continue','继续');next.disabled=!state.ready;
      if(lastStep!==state.index)more.open=false;lastStep=state.index;
      const done=state.ready&&!!step.action,kind=step.cue?.kind||'inspect';
      cue.dataset.kind=kind;cue.dataset.done=String(done);cueLabel.id='lt-cue-label-'+id;
      cueIcon.textContent=done?'✓':cueGlyph[kind]||cueGlyph.tap;
      cueLabel.textContent=done?copy('Done','已完成'):read(step.cue)||read(step.title);
      nearNext.textContent=next.textContent+' →';nearNext.hidden=!state.ready;
      if(moveFocus){announcement.textContent=cueLabel.textContent;focusStep();}
      placeCue();queueLayout();
    }else{lastStep=-1;more.open=false;clearTarget();cue.hidden=motion.hidden=true;}
  }
  function cancelAnimations(){for(const entry of animations){entry.animation.cancel();entry.node.remove();}animations.clear();}
  function collapse(card){
    cancelAnimations();const start=card.getBoundingClientRect();if(!start.width||!start.height)return;
    const ghost=card.cloneNode(true);ghost.removeAttribute('id');ghost.querySelectorAll('[id]').forEach(node=>node.removeAttribute('id'));ghost.inert=true;ghost.setAttribute('aria-hidden','true');ghost.className='lt-collapse-ghost';
    Object.assign(ghost.style,{left:start.left+'px',top:start.top+'px',width:start.width+'px',height:start.height+'px'});container.append(ghost);
    const end=launcher.getBoundingClientRect(),reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(reduced||!ghost.animate){ghost.remove();return;}
    const animation=ghost.animate([{transform:'translate(0,0) scale(1)',opacity:1},{transform:`translate(${end.left+end.width/2-start.left-start.width/2}px,${end.top+end.height/2-start.top-start.height/2}px) scale(${Math.min(end.width/start.width,end.height/start.height)})`,opacity:.08}],{duration:420,easing:'cubic-bezier(.16,1,.3,1)'});
    const entry={node:ghost,animation};animations.add(entry);animation.finished.catch(()=>{}).finally(()=>{ghost.remove();animations.delete(entry);});
  }
  function end(reason){
    const started=['guided','complete'].includes(progress.state.phase),card=started?coach:prompt;
    // Capture the live rect before releasing hidden layout, then animate the ghost.
    collapse(card);progress.end();render();onEnd({reason,started});launcher.focus({preventScroll:true});
    announcement.textContent=reason==='complete'?copy('Tutorial complete. All controls are available.','教程完成，所有控件已解锁。'):copy('Tutorial is available in the upper right.','教程已收起，可以从右上角再次打开。');
  }
  function ask(){
    if(disposed)return;cancelAnimations();if(['guided','prompt'].includes(progress.state.phase)){const started=progress.state.phase==='guided';progress.end();applyGroups();onEnd({reason:'skip',started});}
    onPrompt();progress.ask();render();yes.focus({preventScroll:true});
  }
  listen(launcher,'click',ask);listen(yes,'click',()=>{progress.start();onStart();render(true);});listen(no,'click',()=>end('skip'));listen(exit,'click',()=>end('skip'));
  function advance(){if(!progress.next())return;if(progress.state.phase==='complete')end('complete');else render(true);}
  listen(next,'click',advance);listen(nearNext,'click',advance);
  listen(container,'keydown',event=>{
    if(!['prompt','guided'].includes(progress.state.phase))return;
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();end('skip');return;}
    if(event.key!=='Tab')return;
    const focusables=[...container.querySelectorAll('button,input,select,summary,a[href],[tabindex="0"]')].filter(node=>!node.disabled&&!node.closest('[inert]')&&node.getClientRects().length);
    const first=focusables[0],last=focusables.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();event.stopPropagation();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();event.stopPropagation();first?.focus();}
  },true);
  listen(window,'resize',()=>{if(['prompt','guided'].includes(progress.state.phase)){syncHeader();queueLayout();}});
  listen(container,'scroll',queueLayout,{capture:true,passive:true});
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(()=>{syncHeader();queueLayout();}):null;observer?.observe(header);observer?.observe(coach);
  function close(){cancelAnimations();progress.end();render();announcement.textContent='';}
  render();
  return {configure(nextSteps,nextGroups){if(steps===nextSteps)return;close();steps=nextSteps;groups=nextGroups;progress=createTutorialProgress(steps);},ask,notify(action){if(progress.notify(action)){render();settleAction(highlighted);return true;}return false;},setLanguage(){render();},close,dispose(){if(disposed)return;close();disposed=true;cancelAnimationFrame(layoutFrame);observer?.disconnect();cleanups.forEach(fn=>fn());const language=actions.querySelector('.lab-language-switch');if(language)header.append(language);actions.remove();overlay.remove();coach.remove();announcement.remove();cue.remove();motion.remove();},get active(){return progress.state.phase==='guided';},get prompting(){return progress.state.phase==='prompt';},get stepId(){return progress.state.stepId;}};
}
