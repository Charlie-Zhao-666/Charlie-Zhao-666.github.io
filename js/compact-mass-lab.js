import {createStellarCutaway} from './stellar-cut-sections.js?v=20261111mass';
import {getMassPath, MIN_MASS, MAX_MASS, horizonKm} from './compact-mass-path.js?v=20261111mass';
import {sampleWhiteDwarf} from './white-dwarf-engine.js?v=20261111lab2';
import {createBlackHoleLens} from './black-hole-lens.js?v=20261111mass';

const words={
  heading:['From a white dwarf to a black hole','从白矮星到黑洞'],
  lead:['Drag the gravitational mass to see which object can support it. Move left to revisit an earlier equilibrium.','拖动引力质量，观察哪种星体能够支撑它。向左拖可回看较低质量的平衡态。'],
  mass:['Gravitational mass','引力质量'], wd:['White dwarf','白矮星'], ns:['Neutron star','中子星'], bh:['Black hole','黑洞'],
  wdPhysics:['Electron degeneracy pressure supports the white dwarf. As mass increases, the centre grows denser and the radius shrinks.','电子简并压支撑白矮星。质量增加时，中心密度升高，半径缩小。'],
  nsPhysics:['In this scenario the white dwarf collapses into a neutron star. Degeneracy pressure and short-range nuclear repulsion support the much denser core.','本演示假设白矮星失稳后坍缩成中子星。简并压和短程核排斥支撑着密度更高的核心。'],
  bhPhysics:['Beyond the neutron-star mass peak, this model has no equilibrium on the stable branch. Collapse is represented by a nonrotating black hole. Its horizon grows with mass.','超过中子星质量峰值后，这条稳定支上没有对应的平衡解。演示将坍缩产物视为无自转黑洞。视界半径随质量增加。'],
  radius:['Stellar radius','恒星半径'],horizon:['Event horizon radius','事件视界半径'],rho:['Central rest-mass density','中心静质量密度'],
  octant:['Remove ⅛','挖去 1/8'],half:['Remove ½','剖开 1/2'],cut:['Stellar cutaway','恒星剖面'],
  inspect:['Inspect a shell','选择壳层'], rotate:['Drag to rotate · tap a cut face to read a shell','拖动旋转 · 点选剖面读取壳层'],
  key:['Cut colour · local / central rest-mass density','剖面颜色 · 局部 / 中心静质量密度'],shell:['Shell density','所选壳层密度'],
  scaleNotice:['Not to a common scale: each model is zoomed separately so its structure remains visible. Read the numerical values for the actual stellar or event-horizon radius.','图像不按统一比例显示：各模型已分别缩放、放大，以便看清结构。实际恒星半径或事件视界半径，请以旁边的数值为准。'],
  scale:['Field width','视野宽度'],chart:['Mass and radius','质量与半径'],chartY:['Radius (km, log scale)','半径（km，对数）'],chartX:['Mass (M☉)','质量（M☉）'],
  jump:['Dashes show schematic collapse at each mass peak. The black-hole curve gives the horizon radius.','虚线标出质量峰值处的示意坍缩。黑洞曲线给出视界半径。'],
  model:['Model and assumptions','模型与假设'],assume:['Each stellar point is a cold, spherical TOV equilibrium. The models use a relativistic electron gas with μₑ = 2 and a nuclear neutron equation of state with C = 0.2. Both set Λ = 0. Each first mass peak ends its ascending branch.','每个恒星数据点都是冷球对称 TOV 平衡解。白矮星采用 μₑ = 2 的相对论性电子气，中子星采用 C = 0.2 的核物质状态方程。两支均取 Λ = 0，第一个质量峰值给出各自上升支的终点。'],
  assumption:['The transitions assume collapse at fixed gravitational mass and neglect ejected matter, radiated energy and rotation. Real accreting white dwarfs can also explode. The particle motion illustrates collapse and the camera changes scale.','转场假设坍缩前后引力质量相同，忽略物质抛射、能量辐射和自转。真实吸积白矮星也可能爆炸。向内粒子流示意坍缩，镜头会自动调整尺度。'],
  limit:['Mass peaks in these models','本组模型的质量峰值'],wdLimit:['White-dwarf limit','白矮星临界质量'],nsLimit:['Neutron-star limit','中子星临界质量'],collapse:['Collapse illustration · camera rescaling','坍缩示意 · 视野自动缩放'],
  shortcuts:['Preview an object','预览星体'],manual:['Drag left to revisit a lower mass.','向左拖可回看较低质量。'],
};

const kindOrder=['wd','ns','bh'];
const colors={wd:'#9cc6e7',ns:'#e9bd82',bh:'#c3a5dc'};
const template=`<div class="cm-intro"><h2 data-cm="heading"></h2><p data-cm="lead"></p></div>
  <section class="cm-controller"><div><label for="cm-mass-input" data-cm="mass"></label><output class="cm-mass-number" for="cm-mass-input"></output></div>
    <div class="cm-slider-block"><div class="cm-track"><input id="cm-mass-input" class="cm-mass" type="range" min="0.6" max="5" step="0.001" value="0.6"><span aria-hidden="true" class="cm-tick cm-wd-tick"></span><span aria-hidden="true" class="cm-tick cm-ns-tick"></span></div>
    <div class="cm-stops"><span>0.60 M☉</span><span>5.00 M☉</span></div></div>
    <div class="cm-shortcuts" role="group">${kindOrder.map(k=>`<button type="button" data-jump="${k}" data-cm="${k}"></button>`).join('')}</div>
    <div class="cm-peaks"><span><i></i><span data-cm="wdLimit"></span> <strong class="cm-wd-limit"></strong></span><span><i></i><span data-cm="nsLimit"></span> <strong class="cm-ns-limit"></strong></span></div></section>
  <p class="cm-scale-notice" data-cm="scaleNotice"></p>
  <section class="cm-body"><div class="cm-visual"><div class="cm-scene" tabindex="0"><div class="cm-star-canvas"></div><canvas class="cm-infall" aria-hidden="true" hidden></canvas><span class="cm-scale"></span><span class="cm-motion-label" data-cm="collapse" hidden></span></div>
  <div class="cm-cut-tools"><span data-cm="rotate"></span><div class="cm-cut-buttons" role="group"><button type="button" data-section="octant" data-cm="octant"></button><button type="button" data-section="half" data-cm="half"></button></div></div>
  <div class="cm-density-controls"><div class="wd-colour-key"><span data-cm="key"></span><span class="wd-colour-scale"><small>0</small><i></i><small>1</small></span></div>
    <label><span data-cm="inspect"></span><input type="range" class="cm-shell" min="0" max="1" step=".005" value=".45"><output class="cm-shell-readout"></output></label></div></div>
  <div class="mass-lens" hidden></div>
  <aside class="cm-reading"><h3 class="cm-kind" aria-live="polite"></h3><p class="cm-physics"></p>
  <dl class="cm-stats"><div><dt class="cm-radius-label"></dt><dd class="cm-radius"></dd></div><div class="cm-density-row"><dt data-cm="rho"></dt><dd class="cm-rho"></dd></div></dl>
  <figure><h4 data-cm="chart"></h4><canvas class="cm-chart" role="img"></canvas><figcaption data-cm="jump"></figcaption></figure></aside></section>
  <details class="cm-model"><summary data-cm="model"></summary><p data-cm="assume"></p><p class="cm-limits"></p><p data-cm="assumption"></p></details>`;

export function createCompactMassLab(host,{lang='en',tutorialStep=()=>null,onStageReady=()=>{}}={}) {
  host.innerHTML=template;
  const $=s=>host.querySelector(s), $$=s=>[...host.querySelectorAll(s)];
  const scene=$('.cm-scene'), starHost=$('.cm-star-canvas'), infall=$('.cm-infall'), lensHost=$('.mass-lens'), range=$('.cm-mass');
  const t=key=>words[key][lang==='zh'?1:0];
  const fmt=(value,digits=4)=>new Intl.NumberFormat(lang,{maximumSignificantDigits:digits}).format(value);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let path, star, lens, current, visible=false, mass=MIN_MASS, sections={wd:'octant',ns:'octant'}, fraction=.45, yaw=-.62,pitch=.42;
  let motion=null, drag, frame=0, solveFrame=0;
  const events=new AbortController(), listen=(el,type,fn)=>el.addEventListener(type,fn,{signal:events.signal});
  const samples=new Map();
  function getState(value) {
    if(!samples.has(value)){
      if(samples.size>18) samples.delete(samples.keys().next().value);
      samples.set(value,path.solve(value));
    }
    return samples.get(value);
  }
  function translate() {
    $$('[data-cm]').forEach(el=>el.textContent=t(el.dataset.cm));
    $('.cm-cut-buttons').setAttribute('aria-label',t('cut'));
    $('.cm-shortcuts').setAttribute('aria-label',t('shortcuts'));
    scene.setAttribute('aria-label',t('rotate'));
    if(path) {
      $('.cm-limits').textContent=t('limit')+' · '+t('wd')+' '+path.wdLimit.toFixed(4)+' M☉ · '+t('ns')+' '+path.nsLimit.toFixed(4)+' M☉';
      for(const kind of ['wd','ns']) {
        const peak=path[kind+'Limit'], position=(peak-MIN_MASS)/(MAX_MASS-MIN_MASS);
        $('.cm-'+kind+'-limit').textContent=peak.toFixed(4)+' M☉';
        $('.cm-'+kind+'-tick').style.left='calc('+position*100+'% + '+(8-16*position)+'px)';
      }
    }
    lens?.setLanguage(lang);
    if(current) update();
  }
  function cutMode(state){return sections[state.kind];}
  function relativeScale(state) {
    const reference=path.curves[state.kind][0].radiusKm;
    return Math.max(.65,1.38*state.radiusKm/reference);
  }
  function shellText() {
    if(!current || current.kind==='bh') return;
    const row=sampleWhiteDwarf(current,fraction);
    $('.cm-shell').value=fraction;
    const readout=fmt(fraction*100,3)+'% R · '+fmt(row.radiusKm)+' km · '+row.densityKgM3.toExponential(2)+' kg m⁻³';
    $('.cm-shell-readout').textContent=readout;
    $('.cm-shell').setAttribute('aria-valuetext',readout);
  }
  function showStar() {
    if(!star) star=createStellarCutaway(starHost);
    $('.cm-visual').hidden=false;lensHost.hidden=true;lens?.setVisible(false);
  }
  function showLens() {
    $('.cm-visual').hidden=true;lensHost.hidden=false;
    if(!lens) lens=createBlackHoleLens(lensHost,{lang,mass});
    lens.setMass(mass);lens.setVisible(visible&&!document.hidden);lens.resize?.();
  }
  function update() {
    const bh=current.kind==='bh';
    host.dataset.kind=current.kind;
    $('.cm-mass-number').textContent=mass.toFixed(3)+' M☉';
    range.setAttribute('aria-valuetext',mass.toFixed(3)+' M☉ · '+t(current.kind));
    $('.cm-kind').textContent=t(current.kind);$('.cm-physics').textContent=t(current.kind+'Physics');
    $('.cm-radius-label').textContent=t(bh?'horizon':'radius'); $('.cm-radius').textContent=fmt(current.radiusKm)+' km';
    $('.cm-density-row').hidden=bh;
    if(!bh) $('.cm-rho').textContent=current.centralDensityKgM3.toExponential(3)+' kg m⁻³';
    $('.cm-cut-buttons').hidden=bh;$$('[data-section]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.section===sections[current.kind])));
    $$('[data-jump]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.jump===current.kind)));
    shellText();drawChart();
    if(!visible) return;
    if(bh && !motion) showLens(); else showStar();
    if(!motion) onStageReady(current.kind);
    request();
  }
  function select(value,animate=true) {
    const next=getState(value), before=current;
    if(next.kind==='bh' && before?.kind!=='bh') lens?.offerBackground();
    mass=value; range.value=value;current=next;
    const forward=before && kindOrder.indexOf(next.kind)>kindOrder.indexOf(before.kind);
    if(forward && animate && !reduced.matches && visible) {
      const transitions=[];
      if(before.kind==='wd') transitions.push({from:getState(path.wdLimit),to:next.kind==='ns'?next:getState(path.wdLimit+.00001)});
      if(next.kind==='bh') transitions.push({from:getState(path.nsLimit),to:{kind:'bh',massSolar:path.nsLimit,radiusKm:horizonKm(path.nsLimit)}});
      if(motion) motion.queue.push(...transitions);
      else motion={queue:transitions,start:performance.now()};
    } else if(before?.kind!==next.kind) motion=null;
    update();
  }
  function request(){if(visible&&!document.hidden&&!frame) frame=requestAnimationFrame(draw);}
  function scaleText(state,scale) {
    const diameterPixels=2*Math.min(starHost.clientHeight,starHost.clientWidth)*.30*scale;
    $('.cm-scale').textContent=t('scale')+' '+fmt(2*state.radiusKm*starHost.clientWidth/Math.max(1,diameterPixels),3)+' km';
  }
  function particles(progress,blackDestination,bh,scale) {
    const w=starHost.clientWidth,h=starHost.clientHeight,dpr=Math.min(devicePixelRatio||1,2);
    if(infall.width!==Math.round(w*dpr)||infall.height!==Math.round(h*dpr)){infall.width=Math.round(w*dpr);infall.height=Math.round(h*dpr);}
    const ctx=infall.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
    const span=Math.min(w,h)*.48;
    function point(i,u) {
      const a=i*2.39996323+(blackDestination?1.18:.18)*u*u;
      const r=span*(1-u)**1.7*(.55+.45*((i*17)%53)/52);
      return [w/2+r*Math.cos(a),h/2+r*Math.sin(a)*.87];
    }
    const fade=Math.sin(Math.PI*progress)**.55;
    const cx=w/2,cy=h/2,core=Math.max(2,span*.48*(1-progress)**2);
    const tone=blackDestination?'249,169,96':'163,219,255';
    const pulse=Math.exp(-((progress-.59)**2)/.012);
    const glow=ctx.createRadialGradient(cx,cy,0,cx,cy,core+span*.48);
    glow.addColorStop(0,'rgba('+tone+','+(.64*pulse)+')');glow.addColorStop(.28,'rgba('+tone+','+(.29*pulse)+')');glow.addColorStop(1,'transparent');
    ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);
    if(!blackDestination && progress>.52){const v=(progress-.52)/.48,rad=span*(.04+.87*v);
      const wave=ctx.createRadialGradient(cx,cy,rad*.80,cx,cy,rad);
      wave.addColorStop(0,'transparent');wave.addColorStop(.8,'rgba(157,214,255,'+(.35*(1-v)**2)+')');wave.addColorStop(1,'transparent');
      ctx.fillStyle=wave;ctx.beginPath();ctx.arc(cx,cy,rad,0,Math.PI*2);ctx.fill();}
    ctx.lineWidth=.95;
    for(let i=0;i<85;i++) {
      const u=(progress*1.4+i*.037)%1;
      ctx.strokeStyle='rgba('+tone+','+(fade*(1-u)*.84)+')';
      ctx.beginPath();ctx.moveTo(...point(i,Math.max(0,u-.065)));for(let j=1;j<=4;j++)ctx.lineTo(...point(i,Math.max(0,u-.065+j*.065/4)));ctx.stroke();
    }
    if(bh) {
      const r=Math.max(1,Math.min(w,h)*.3*scale);
      ctx.fillStyle='#04070b';ctx.strokeStyle='#e0b27f';ctx.lineWidth=1.3;ctx.beginPath();ctx.arc(w/2,h/2,r,0,2*Math.PI);ctx.fill();ctx.stroke();
      const belt=ctx.createRadialGradient(cx,cy,r*.97,cx,cy,r*1.16);belt.addColorStop(0,'transparent');belt.addColorStop(.18,'rgba(255,217,158,.56)');belt.addColorStop(1,'transparent');ctx.fillStyle=belt;ctx.fillRect(cx-r*1.2,cy-r*1.2,r*2.4,r*2.4);
    }
  }
  function draw(now) {
    frame=0;if(!visible||!current||document.hidden) return;
    if(motion && now-motion.start>=1500) {
      motion.queue.shift();motion.start=now;
      if(!motion.queue.length){motion=null;update();if(current.kind==='bh'&&!reduced.matches)lensHost.animate([{opacity:.25},{opacity:1}],{duration:420,easing:'ease-out'});}
    }
    infall.hidden=$('.cm-motion-label').hidden=!motion;
    if(motion) {
      const {from,to}=motion.queue[0], u=Math.min(1,(now-motion.start)/1500), split=.58;
      const oldScale=relativeScale(from), sameView=oldScale*to.radiusKm/from.radiusKm;
      const endScale=to.kind==='bh'?1.17:relativeScale(to);
      const k=u<split?u/split:(u-split)/(1-split), ease=k*k*(3-2*k);
      const scale=u<split?oldScale*(sameView/oldScale)**ease:sameView*(endScale/sameView)**ease;
      const seen=u<split?from:to;
      starHost.style.opacity=seen.kind==='bh'?'0':'1';
      if(seen.kind!=='bh') {star.setProfile(seen,cutMode(seen));star.draw(scale,yaw,pitch,fraction);}
      scaleText(u<split?{radiusKm:from.radiusKm*scale/oldScale}:to,scale);
      particles(u,to.kind==='bh',seen.kind==='bh',scale);request();return;
    }
    starHost.style.opacity='1';
    if(current.kind==='bh') return;
    const scale=relativeScale(current);
    star.setProfile(current,cutMode(current));star.draw(scale,yaw,pitch,fraction);scaleText(current,scale);
  }
  function drawChart() {
    const canvas=$('.cm-chart'),w=canvas.clientWidth,h=canvas.clientHeight;
    if(!current||!w||!h) return;
    const dpr=Math.min(devicePixelRatio||1,2);
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);}
    const c=canvas.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);c.font='11px Manrope, sans-serif';
    const left=45,right=w-15,top=32,bottom=h-39;
    const x=m=>left+(m-.5)/4.6*(right-left), y=r=>bottom-(Math.log10(r)-.65)/(4.08-.65)*(bottom-top);
    c.fillStyle='#bbc8d7';c.textAlign='left';c.fillText(t('chartY'),3,13);
    c.textAlign='center';c.fillText(t('chartX'),(left+right)/2,h-3);
    for(const r of [10,100,1000,10000]){c.strokeStyle='#8396ad33';c.beginPath();c.moveTo(left,y(r));c.lineTo(right,y(r));c.stroke();c.textAlign='right';c.fillText(r===10000?'10⁴':String(r),left-5,y(r)+4);}
    c.textAlign='center';for(const m of [1,2,3,4,5]) c.fillText(m,x(m),bottom+15);
    function line(rows,color,dash=[]) {c.strokeStyle=color;c.lineWidth=2;c.setLineDash(dash);c.beginPath();rows.forEach((p,i)=>{if(i)c.lineTo(x(p.massSolar),y(p.radiusKm));else c.moveTo(x(p.massSolar),y(p.radiusKm));});c.stroke();c.setLineDash([]);}
    const {wd,ns,bh}=path.curves;
    line(wd,colors.wd);line(ns,colors.ns);line(Array.from({length:33},(_,i)=>{const massSolar=path.nsLimit+(MAX_MASS-path.nsLimit)*i/32;return {massSolar,radiusKm:horizonKm(massSolar)};}),colors.bh);
    line([wd.at(-1),ns[0]],'#ad9b82',[3,4]);line([ns.at(-1),bh[0]],'#ad9b82',[3,4]);
    const xx=x(current.massSolar),yy=y(current.radiusKm);c.strokeStyle='#ffffff';c.lineWidth=1.6;c.fillStyle=colors[current.kind];c.beginPath();c.arc(xx,yy,4.6,0,2*Math.PI);c.fill();c.stroke();
    canvas.setAttribute('aria-label',t('chart')+' · '+t(current.kind)+' '+fmt(mass)+' M☉, '+fmt(current.radiusKm)+' km. '+t('jump'));
  }
  function setVisible(value) {
    visible=value;
    if(!value) {
      if(solveFrame){cancelAnimationFrame(solveFrame);solveFrame=0;}
      cancelAnimationFrame(frame);frame=0;motion=null;drag=null;lens?.setVisible(false);return;
    }
    if(!path){path=getMassPath();translate();}
    select(+range.value,false);
  }
  listen(range,'input',()=>{
    if(solveFrame)return;
    solveFrame=requestAnimationFrame(()=>{
      solveFrame=0;
      const step=tutorialStep();
      let value=+range.value;
      const tickAbove=limit=>(Math.floor(limit*1000)+1)/1000;
      if(step==='ns') value=current.kind==='ns'?mass:Math.min(value,tickAbove(path.wdLimit));
      else if(step==='bh') value=current.kind==='bh'?mass:Math.max(value,tickAbove(path.wdLimit));
      else if(step) value=mass;
      select(value);
    });
  });
  $$('.cm-shortcuts button').forEach(button=>listen(button,'click',()=>select(({wd:.6,ns:1.65,bh:3})[button.dataset.jump])));
  $$('[data-section]').forEach(button=>listen(button,'click',()=>{sections[current.kind]=button.dataset.section;update();}));
  listen($('.cm-shell'),'input',e=>{fraction=+e.target.value;shellText();request();});
  listen(scene,'pointerdown',e=>{if(e.button!==0||motion)return;drag={id:e.pointerId,x:e.clientX,y:e.clientY,dx:0,dy:0};scene.setPointerCapture(e.pointerId);});
  function turn(dx,dy){yaw=Math.max(-1.28,Math.min(1.28,yaw+dx));pitch=Math.max(-1.05,Math.min(1.05,pitch+dy));request();}
  listen(scene,'pointermove',e=>{if(e.pointerId!==drag?.id)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.dx+=Math.abs(dx);drag.dy+=Math.abs(dy);drag.x=e.clientX;drag.y=e.clientY;if(drag.dx+drag.dy>3)turn(dx*.006,dy*.006);});
  listen(scene,'pointerup',e=>{if(e.pointerId!==drag?.id)return;if(!motion && drag.dx+drag.dy<=3){const at=star.pick(e);if(at!==null){fraction=at;shellText();request();}}drag=null;});
  for(const event of ['lostpointercapture','pointercancel'])listen(scene,event,()=>{drag=null;});
  listen(scene,'keydown',e=>{const delta={ArrowLeft:[-.1,0],ArrowRight:[.1,0],ArrowUp:[0,-.1],ArrowDown:[0,.1]}[e.key];if(delta){e.preventDefault();turn(...delta);}});
  listen(document,'visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(frame);frame=0;motion=null;lens?.setVisible(false);}else if(visible) update();});
  const observer=new ResizeObserver(()=>{if(visible){drawChart();request();}});observer.observe(scene);observer.observe($('.cm-chart'));
  translate();
  return {startTutorial(){motion=null;sections.wd="octant";select(MIN_MASS,false);lens?.resetTutorial();},setVisible,setLanguage(value){lang=value;translate();},dispose(){setVisible(false);observer.disconnect();events.abort();star?.dispose();lens?.dispose();}};
}
