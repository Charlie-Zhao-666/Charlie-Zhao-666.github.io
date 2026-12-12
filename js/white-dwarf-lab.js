
import {createStellarCutaway} from './stellar-cut-sections.js?v=20261111mass';
import {createCompactMassLab} from './compact-mass-lab.js?v=20261115scale';
import {paintLabLanguage} from './lab-language.js';
import {solveWhiteDwarf, sampleWhiteDwarf, massRadiusSequence, STELLAR_MODELS} from './white-dwarf-engine.js?v=20261111lab2';
import {createLabTutorial} from './lab-tutorial.js?v=20261111lab2';
import {massGroups,massSteps} from './mass-sequence-tutorial.js';
import {WHITE_DWARF_TUTORIAL_GROUPS, WHITE_DWARF_TUTORIAL_STEPS, whiteDwarfActionToken} from './white-dwarf-tutorial.js?v=20261111sky';
import {bindChartPointer, bindProfilePointer, nearestSequencePoint} from './stellar-chart-pointer.js?v=20261111sky';
import {stellarModelText} from './stellar-model-copy.js?v=20261111sky';

const labels = {
  manualMode:['Structure explorer','手动结构实验'], massMode:['Mass sequence','质量演化'], mode:['Experiment mode','实验模式'],
  cut:['Neutron-star cutaway','中子星剖面'], octant:['Remove ⅛','挖去 1/8'], half:['Remove ½','剖开 1/2'],
  title:['Compact-star laboratory','致密星结构实验室'], back:['Back / Exit Lab','返回上一页'],
  heading:['What holds a star up?','是什么支撑着一颗恒星？'], status:['Personal side project','个人探索项目'],
  intro:['Choose a star and a pressure law. See how the balance between pressure and gravity sets its mass, radius and internal structure.','选择星体和压强模型，观察压力与引力的平衡怎样决定质量、半径和内部结构。'],
  scope:['Each calculation builds a cold, spherical star from its centre to its zero-pressure surface. Every point on the mass–radius curve represents a separate equilibrium.','每次计算从中心出发，向外求解冷球形星体的结构，直到压强降为零。质量—半径曲线上的每个点代表一个独立的平衡模型。'],
  static:['Equilibrium cutaway · small models enlarged to fit','静态平衡剖面 · 小模型适度放大显示'],
  stage:['Drag to rotate · tap a shell','拖动旋转 · 点选壳层'], reset:['Reset view','重置视角'],
  densityKey:['Cutaway colour · rest-mass density / central density','剖面颜色 · 静质量密度 / 中心静质量密度'],
  centre:['Centre','中心'], surface:['Surface','表面'], central:['Central rest-mass density','中心静质量密度'],
  low:['Lower density','较低密度'], middle:['Reference density','参考密度'], high:['Higher density','较高密度'],
  slice:['Inspect a radius','选择半径'], shell:['Selected shell','当前壳层'], radius:['Radius','半径'],
  mass:['Enclosed mass','包围质量'], density:['Rest-mass density','静质量密度'], pressure:['Pressure','压强'],
  gravity:['Gravitational acceleration','引力加速度'], proper:['Static observer acceleration','静止观测者固有加速度'],
  stellarMass:['Total mass','总质量'], stellarRadius:['Stellar radius','恒星半径'], profile:['Inside the star','恒星内部剖面'],
  profileHint:['Hover to read the curve. Drag sideways to move the gold shell, or use ← and →.','悬停读取曲线数值。左右拖动可移动金色壳层，也可按 ← 和 →。'],
  sequence:['Mass–radius relation','质量—半径关系'], sequenceHint:['Hover over a point to read its mass and radius. Drag along the curve or tap a point to load that star. ← and → step through models by central density. Both axes are linear.','悬停在曲线点上可读取质量与半径。沿曲线拖动或点选可载入对应的星体。按 ← 或 → 可按中心密度顺序切换模型。两轴均为线性刻度。'],
  selectedModel:['Selected star','所选星体'], previewModel:['Preview','预览'],
  model:['Model & calculation','模型与计算方式'], radialAxis:['Radius fraction r/R','半径比例 r/R'], massAxis:['Total mass (M☉)','总质量（M☉）'], radiusAxis:['Radius (km)','半径（km）'],
  physics:['Structure model','结构模型'], family:['Star','星体'], wd:['White dwarf','白矮星'], ns:['Neutron star','中子星'],
  eos:['Equation of state','状态方程'], gravityLaw:['Gravity','引力'], newton:['Newtonian','牛顿引力'], tov:['General relativity (TOV)','广义相对论（TOV）'],
  lambda:['Cosmological constant Λ','宇宙学常数 Λ'], off:['Zero','零'], observed:['1.1 × 10⁻⁵² m⁻² · cosmic scale','1.1 × 10⁻⁵² m⁻² · 宇宙尺度'], exaggerated:['10⁻¹³ m⁻² · exaggerated','10⁻¹³ m⁻² · 放大演示'],
  lambdaNote:['Positive Λ reduces the inward pull in the TOV equation. Its cosmic value is too small to affect the displayed digits on stellar scales.','正 Λ 减弱 TOV 方程中的向内引力。在恒星尺度上，宇宙实测量级的影响小到无法在当前读数位数中分辨。'],
  wdParameter:['x꜀ = pꜰ,ₑ / (mₑc), the central electron momentum in units of mₑc. At fixed x꜀, switching composition keeps electron number density fixed.','x꜀ = pꜰ,ₑ / (mₑc)，中心电子费米动量以 mₑc 为单位。固定 x꜀ 更换组分时，中心电子数密度保持相同。'],
  composition:['Ion composition','离子组分'], co:['Carbon / oxygen · μₑ = 2','碳 / 氧 · μₑ = 2'], fe:['Iron-56 · μₑ = 56/26','铁-56 · μₑ = 56/26'],
  flow:['Central density → matter pressure → balance in each shell → total mass and radius','中心密度 → 物质压强 → 逐层求平衡 → 总质量与半径'],
  compare:['At the same x꜀ · previous → current','相同 x꜀ 下 · 更改前 → 更改后'],
  nsParameter:['x꜀ = ℏ(3π²nᵦ)⅓ / (mₙc) sets central baryon number density nᵦ. For pure neutrons it is the neutron Fermi momentum in units of mₙc.','x꜀ = ℏ(3π²nᵦ)⅓ / (mₙc) 决定中心重子数密度 nᵦ。在纯中子物质中，它等于以 mₙc 为单位的中子费米动量。'],
  newtonText:['Newtonian balance uses enclosed mass and the pressure gradient. The acceleration shown is Gm/r².','牛顿静力平衡由包围质量与压强梯度决定；引力加速度为 Gm/r²。'],
  tovText:['TOV balance includes energy density, pressure and spacetime curvature. The acceleration shown is the proper acceleration needed to remain at a fixed radius.','TOV 静力平衡计入能量密度、压强和时空曲率。此处加速度是保持半径固定所需的固有加速度。'],
  structure:['At each radius the equation of state links density, pressure and energy. Enclosed mass and gravity set the pressure gradient for the next shell. Static solutions alone do not establish dynamical stability. Rotation, magnetic fields and finite temperature are omitted.','每个半径处，状态方程联系密度、压强与能量。包围质量与引力决定向下一层推进时的压强梯度。静态解本身不能证明动力学稳定性。模型忽略自转、磁场和有限温度。'],
  speed:['Maximum sound speed in this star','全星最大声速'], acausal:['Above c · this EOS violates causality here.','超过光速 · 该状态方程在这里违反因果性。'],
  proton:['Central proton fraction','中心质子数占重子数的比例'], preview:['On the curve','曲线读数'], selected:['Selected shell','所选壳层'],
  reference:['Silbar & Reddy · model paper','Silbar 与 Reddy · 模型论文'], erratum:['Published erratum','勘误'],
  fitSource:['Silbar & Reddy, Neutron Stars for Undergraduates','Silbar 与 Reddy《Neutron Stars for Undergraduates》'],
  fitEquation:['Equation (96) · pressure fit','公式（96）· 压强拟合'],fitFigure:['Figure 12 · resulting masses and radii','图 12 · 由拟合计算的质量与半径'],
};
const fields = {density:['densityKgM3','kg m⁻³'], pressure:['pressurePa','Pa'], mass:['enclosedMassSolar','M☉'], gravity:['gravityMS2','m s⁻²']};
const fmt = (x,d=3) => !Number.isFinite(x) ? '—' : x===0 ? '0' : Math.abs(x)<.001 || Math.abs(x)>=1e4 ? x.toExponential(d-1) : x.toPrecision(d);
const clamp = (x,a,b) => Math.min(b,Math.max(a,x));
const modelTemplate = `<fieldset class="wd-physics"><legend data-wd-text="physics"></legend>
  <label class="wd-family-row"><span data-wd-text="family"></span><select class="wd-family"><option value="wd" data-wd-text="wd"></option><option value="ns" data-wd-text="ns"></option></select></label>
  <label><span data-wd-text="eos"></span><select class="wd-eos"></select></label>
  <label class="wd-composition-row"><span data-wd-text="composition"></span><select class="wd-composition"><option value="2" data-wd-text="co"></option><option value="iron" data-wd-text="fe"></option></select></label>
  <label class="wd-gravity-row"><span data-wd-text="gravityLaw"></span><select class="wd-gravity"><option value="newton" data-wd-text="newton"></option><option value="tov" data-wd-text="tov"></option></select></label>
  <label class="wd-lambda-row" hidden><span data-wd-text="lambda"></span><select class="wd-lambda"><option value="0" data-wd-text="off"></option><option value="1.1e-52" data-wd-text="observed"></option><option value="1e-13" data-wd-text="exaggerated"></option></select></label>
  <p class="wd-lambda-note" data-wd-text="lambdaNote" hidden></p><p class="wd-eos-note"></p>
  <div class="wd-fit-source wd-source" hidden><span data-wd-text="fitSource"></span><a data-wd-text="fitEquation" href="https://arxiv.org/pdf/nucl-th/0309041#page=35" target="_blank" rel="noreferrer"></a><a data-wd-text="fitFigure" href="https://arxiv.org/pdf/nucl-th/0309041#page=36" target="_blank" rel="noreferrer"></a></div>
  <p class="wd-warning" hidden data-wd-text="acausal"></p>
  <p class="wd-model-flow" data-wd-text="flow"></p><p class="wd-model-compare" hidden></p></fieldset>`;

export function initWhiteDwarfLab({container, lang='en', onClose=()=>{}}) {
  let language=lang, opened=false, tutorial=null;
  let modelId='wd-nr', gravity='newton', lambdaM2=0, muE=2, comparison=null;
  let solution=null, sequence=[], sequenceKey='';
  const sequences=new Map(), sequenceProfiles=new Map();
  let fraction=.45, field='density', hovered=null, draggingProfile=false, profilePlot=null, sequencePlot=null;
  let previewModel=null, draggingSequence=false;
  let profileMax=0, seqMaxMass=1, seqMaxRadius=1, visualRadius=1;
  let starView, frame=0, lastFrame=0, section='octant', mode='manual';
  let sceneDrag=null, yaw=-.22, pitch=.12, targetYaw=-.22, targetPitch=.12, lastFocus, oldOverflow='';
  const inert=new Map(), cleanups=[], reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
  const t=key=>labels[key][language==='zh'?1:0], spec=()=>STELLAR_MODELS[modelId];
  const fieldName=key=>t(key==='gravity' && gravity==='tov'?'proper':key);
  const params=()=>({modelId,gravity,lambdaM2,...(spec().kind==='wd'?{muE}:{})});
  container.className='wdlab'; container.hidden=true; container.setAttribute('role','dialog'); container.setAttribute('aria-modal','true');
  container.innerHTML=`<header class="wd-header"><button type="button" data-wd="close">← <span data-wd-text="back"></span></button><h1 data-wd-text="title"></h1><span data-wd-text="status"></span></header>
  <div class="wd-content"><nav class="wd-mode-switch"><button type="button" data-mode="manual" data-wd-text="manualMode"></button><button type="button" data-mode="mass" data-wd-text="massMode"></button></nav><div class="wd-mass-panel" hidden></div><div class="wd-manual-panel"><div class="wd-intro"><h2 data-wd-text="heading"></h2><p data-wd-text="intro"></p></div><p class="wd-scope" data-wd-text="scope"></p>
  <div class="wd-layout"><section class="wd-main"><div class="wd-scene" tabindex="0"><p class="wd-scene-caption" data-wd-text="static"></p><div class="wd-canvas-host"></div><div class="wd-stellar-stats"><div><span data-wd-text="stellarMass"></span><strong data-wd-value="totalMass"></strong></div><div><span data-wd-text="stellarRadius"></span><strong data-wd-value="totalRadius"></strong></div></div><button type="button" class="wd-reset" data-wd="reset" data-wd-text="reset"></button><p class="wd-stage-hint" data-wd-text="stage"></p></div>
  <div class="wd-cut-selector" hidden><span data-wd-text="cut"></span><button type="button" data-cut="octant" data-wd-text="octant"></button><button type="button" data-cut="half" data-wd-text="half"></button></div><div class="wd-colour-key"><span data-wd-text="densityKey"></span><span class="wd-colour-scale"><small>0</small><i></i><small>1</small></span></div>
  <div class="wd-charts"><section class="wd-profile-panel"><div class="wd-chart-heading"><h3 data-wd-text="profile"></h3><select class="wd-field"></select></div>
  <canvas class="wd-profile" tabindex="0" role="slider" aria-valuemin="0" aria-valuemax="1"></canvas><div class="wd-profile-readout"></div><p data-wd-text="profileHint"></p></section>
  <section class="wd-sequence-panel"><h3 data-wd-text="sequence"></h3><canvas class="wd-sequence" tabindex="0" role="slider"></canvas><div class="wd-sequence-readout"></div><p data-wd-text="sequenceHint"></p></section></div></section>
  <aside class="wd-controls">${modelTemplate}<label class="wd-control wd-density-control"><span data-wd-text="central"></span><output class="wd-density-output"></output><input class="wd-central" type="range" min="0" max="1000" step="1"><small class="wd-parameter"></small><small class="wd-xc-value"></small></label>
  <div class="wd-presets">${['low','middle','high'].map(key=>`<button type="button" data-preset="${key}" data-wd-text="${key}"></button>`).join('')}</div>
  <label class="wd-control wd-shell-control"><span data-wd-text="slice"></span><output class="wd-radius-output"></output><input class="wd-radius" type="range" min="0" max="1" step="0.001"><small><span data-wd-text="centre"></span><span data-wd-text="surface"></span></small></label>
  <h3 class="wd-shell-heading" data-wd-text="shell"></h3><dl class="wd-shell-values">${['radius',...Object.keys(fields)].map(k=>`<div><dt data-wd-text="${k}"></dt><dd data-wd-value="${k}"></dd></div>`).join('')}</dl>
  <details class="wd-model"><summary data-wd-text="model"></summary><p class="wd-eos-detail"></p><p class="wd-gravity-detail"></p><p data-wd-text="structure"></p><p class="wd-diagnostics"></p><div class="wd-source"></div></details></aside></div></div></div>`;
  const $=s=>container.querySelector(s), $$=s=>[...container.querySelectorAll(s)];
  function listen(node,type,fn,options) {
    node.addEventListener(type,fn,options);
    cleanups.push(()=>node.removeEventListener(type,fn,options));
  }
  const manualGroups={...WHITE_DWARF_TUTORIAL_GROUPS,modes:['.wd-mode-switch','.wd-cut-selector']};
  const massPanel=$('.wd-mass-panel');
  const massLab=createCompactMassLab(massPanel,{lang,tutorialStep:()=>tutorial?.stepId,onStageReady:kind=>tutorial?.notify(kind)});
  function massAction(event){
    const control=event.target;
    if(event.type==='click' && control.closest('[data-section]'))tutorial?.notify('section');
    if(event.type==='change' && control.matches('.bh-flow'))tutorial?.notify('flow');
    if(event.type==='input' && control.matches('.bh-tilt'))tutorial?.notify('tilt');
    if(event.type==='lenszoom')tutorial?.notify('distance');
    if(event.type==='change' && control.matches('.bh-bg') && control.value==='photo')tutorial?.notify('sky');
    if(event.type==='lensmove')tutorial?.notify('move');
  }
  for(const event of ['click','input','change','lensmove','lenszoom']){
    massPanel.addEventListener(event,massAction);
    cleanups.push(()=>massPanel.removeEventListener(event,massAction));
  }
  function setMode(value) {
    const previousMode=mode;
    mode=value==='mass'?'mass':'manual';
    const mass=mode==='mass';
    $('.wd-manual-panel').hidden=mass;$('.wd-mass-panel').hidden=!mass;
    $$('.wd-mode-switch [data-mode]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.mode===mode)));
    massLab.setVisible(mass && opened);
    tutorial?.configure(mass?massSteps:WHITE_DWARF_TUTORIAL_STEPS,mass?massGroups:manualGroups);
    if(mass && opened && previousMode!==mode && !tutorial.prompting)tutorial.ask();
    if(!mass && opened){initScene();resize();}
  }
  function populate(select,items) {
    select.replaceChildren(...items.map(([value,label])=>new Option(label,value)));
  }
  function syncControls() {
    const m=spec(), isNS=m.kind==='ns';
    $('.wd-cut-selector').hidden=!isNS;
    $$('[data-cut]').forEach(button=>button.setAttribute('aria-pressed',String(section===button.dataset.cut)));
    $('.wd-family').value=m.kind;
    populate($('.wd-eos'), Object.entries(STELLAR_MODELS).filter(([,s])=>s.kind===m.kind).map(([id])=>[id,stellarModelText(id,language)]));
    $('.wd-eos').value=modelId; $('.wd-gravity').value=gravity;
    $('.wd-composition-row').hidden=isNS;
    $('.wd-composition').value=muE===2?'2':'iron';
    const showLambda=isNS && gravity==='tov';
    $('.wd-lambda-row').hidden=$('.wd-lambda-note').hidden=!showLambda;
    $('.wd-lambda').value=String(lambdaM2);
    $('.wd-parameter').textContent=t(isNS?'nsParameter':'wdParameter');
    $('.wd-eos-note').textContent=$('.wd-eos-detail').textContent=stellarModelText(modelId,language,true);
    $('.wd-fit-source').hidden=modelId!=='ns-fit';
    $('.wd-gravity-detail').textContent=t(gravity==='tov'?'tovText':'newtonText');
    $('[data-wd-text="gravity"]').textContent=fieldName('gravity');
    populate($('.wd-field'),Object.keys(fields).map(key=>[key,fieldName(key)])); $('.wd-field').value=field;
    const presets=modelId==='wd-nr'?[.06,.1,.2]:[Math.sqrt(m.minXc*m.defaultXc),m.defaultXc,Math.sqrt(m.defaultXc*m.maxXc)];
    $$('[data-preset]').forEach((b,i)=>b.dataset.xc=String(presets[i]));
    const seq=$('.wd-sequence');
    seq.setAttribute('aria-valuemin',m.minXc); seq.setAttribute('aria-valuemax',m.maxXc);
    const sources=$('.wd-model .wd-source'); sources.replaceChildren();
    const refs=new Map([['https://doi.org/10.1119/1.1703544',t('reference')],['https://doi.org/10.1119/1.1852544',t('erratum')]]);
    if(showLambda) refs.set('https://doi.org/10.1103/PhysRevD.71.084026','Böhmer & Harko · TOV + Λ');
    for(const item of solution.sources || []) if(!isNS && item.url && !refs.has(item.url)) refs.set(item.url,item.title);
    for(const [url,title] of refs) {
      const link=document.createElement('a'); link.href=url; link.textContent=title; link.target='_blank'; link.rel='noreferrer'; sources.append(link);
    }
  }
  function translate() {
    paintLabLanguage(container,language);
    $$('[data-wd-text]').forEach(el=>el.textContent=t(el.dataset.wdText)); container.setAttribute('aria-label',t('title'));
    for(const [selector,key] of [['.wd-field','profile'],['.wd-profile','profile'],['.wd-sequence','sequence'],['.wd-central','central'],['.wd-radius','slice'],['.wd-scene','stage']]) $(selector).setAttribute('aria-label',t(key));
    $('.wd-mode-switch').setAttribute('aria-label',t('mode'));massLab.setLanguage(language);
    syncControls(); renderValues(); drawCharts(); tutorial?.setLanguage();
  }
  function profileText(point) {
    const [prop,unit]=fields[field];
    return 'r/R = '+point.radiusFraction.toFixed(3)+' ('+fmt(point.radiusKm,4)+' km) · '+fieldName(field)+' = '+fmt(point[prop],4)+' '+unit;
  }
  function showReadout() {
    const preview=hovered!==null && !draggingProfile;
    $('.wd-profile-readout').textContent=t(preview?'preview':'selected')+' · '+profileText(sampleWhiteDwarf(solution,preview?hovered:fraction));
  }
  function sequenceText(point) {
    return 'M = '+fmt(point.massSolar,4)+' M☉ · R = '+fmt(point.radiusKm,4)+' km';
  }
  function showSequenceReadout() {
    const preview=draggingSequence || previewModel?.xc===solution.xc ? null : previewModel;
    const readout=$('.wd-sequence-readout');
    readout.classList.toggle('wd-preview',Boolean(preview));
    readout.textContent=t(preview?'previewModel':'selectedModel')+' · '+sequenceText(preview || solution);
  }
  function renderValues() {
    const point=sampleWhiteDwarf(solution,fraction), m=spec();
    $('.wd-density-output').textContent=fmt(solution.centralDensityKgM3)+' kg m⁻³';
    $('.wd-xc-value').textContent='x꜀ = '+fmt(solution.xc,4)+'   ('+m.minXc+' – '+m.maxXc+')';
    $('.wd-central').value=1000*Math.log(solution.xc/m.minXc)/Math.log(m.maxXc/m.minXc);
    $('.wd-central').setAttribute('aria-valuetext',$('.wd-density-output').textContent);
    $('.wd-radius').value=fraction; $('.wd-radius-output').textContent=(fraction*100).toFixed(1)+'% R';
    $('[data-wd-value="totalMass"]').textContent=fmt(solution.massSolar,4)+' M☉';
    $('[data-wd-value="totalRadius"]').textContent=new Intl.NumberFormat(language,{maximumSignificantDigits:4}).format(solution.radiusKm)+' km';
    $('[data-wd-value="radius"]').textContent=fmt(point.radiusKm,4)+' km';
    for(const [key,[prop,unit]] of Object.entries(fields)) $('[data-wd-value="'+key+'"]').textContent=fmt(point[prop],4)+' '+unit;
    $$('[data-preset]').forEach(b=>b.setAttribute('aria-pressed',String(Math.abs(Number(b.dataset.xc)-solution.xc)<1e-8)));
    $('.wd-profile').setAttribute('aria-valuenow',String(fraction)); $('.wd-profile').setAttribute('aria-valuetext',profileText(point));
    $('.wd-sequence').setAttribute('aria-valuenow',String(solution.xc)); $('.wd-sequence').setAttribute('aria-valuetext','x꜀ '+fmt(solution.xc,4)+' · '+sequenceText(solution));
    const diagnostic=[];
    if(Number.isFinite(solution.maxSoundSpeedRatio)) diagnostic.push(t('speed')+' = '+fmt(solution.maxSoundSpeedRatio)+' c');
    if(solution.maxSoundSpeedRatio>1) diagnostic.push(t('acausal'));
    if(modelId==='ns-npe' && Number.isFinite(solution.centralProtonFraction)) diagnostic.push(t('proton')+' = '+fmt(100*solution.centralProtonFraction)+'%');
    $('.wd-diagnostics').textContent=diagnostic.join(' · ');
    $('.wd-warning').hidden=!(solution.maxSoundSpeedRatio>1);
    $('.wd-model-compare').hidden=!comparison;
    if(comparison) {
      const digits=comparison.changedLambda?7:4;
      $('.wd-model-compare').textContent=t('compare')+'\nM: '+fmt(comparison.massSolar,digits)+' → '+fmt(solution.massSolar,digits)+' M☉\nR: '+fmt(comparison.radiusKm,digits)+' → '+fmt(solution.radiusKm,digits)+' km';
    }
    showReadout(); showSequenceReadout(); requestRender();
  }

  function solve(xc) {
    const m=spec();
    xc=clamp(xc,m.minXc,m.maxXc);
    const key=[modelId,gravity,lambdaM2,spec().kind==='wd'?muE:''].join('/');
    const newPhysics=sequenceKey!==key;
    if(newPhysics) {
      sequencePointer.reset();
      sequenceProfiles.clear();
      if(!sequences.has(key)) {
        const rows=massRadiusSequence({...params(), minXc:m.minXc, maxXc:m.maxXc, count:42});
        sequences.set(key,rows.map(({xc,massSolar,radiusKm})=>({xc,massSolar,radiusKm})));
      }
      sequence=sequences.get(key);
      sequenceKey=key;
      seqMaxMass=Math.max(...sequence.map(p=>p.massSolar))*1.07;
      seqMaxRadius=Math.max(...sequence.map(p=>p.radiusKm))*1.06;
    }
    if(newPhysics || solution.xc!==xc) {
      solution=sequenceProfiles.get(xc) || solveWhiteDwarf({...params(),xc});
      if(sequence.some(p=>p.xc===xc)) sequenceProfiles.set(xc,solution);
    }
    visualRadius=clamp(1.45*solution.radiusKm/(seqMaxRadius/1.06),.64,1.45);
    updateProfileScale(); updateCutaway(); renderValues(); drawCharts();
  }
  function updateProfileScale() {
    const [prop]=fields[field];
    profileMax=solution.profile.reduce((highest,p)=>Math.max(highest,p[prop]),0)*1.06 || 1;
  }
  function updateCutaway() {
    starView?.setProfile(solution,spec().kind==='ns'?section:'half');requestRender();
  }
  function initScene() {
    if(starView) return;
    starView=createStellarCutaway($('.wd-canvas-host'));updateCutaway();
  }
  function resize() {drawCharts();requestRender();}
  function requestRender() {
    if(opened && mode==='manual' && !document.hidden && starView && !frame) frame=requestAnimationFrame(animate);
  }
  function animate(now) {
    frame=0;
    if(!opened || mode!=='manual' || document.hidden) return;
    const dt=lastFrame?Math.min((now-lastFrame)/1000,.05):1/60; lastFrame=now;
    const blend=reducedMotion.matches || sceneDrag ? 1 : 1-Math.exp(-20*dt);
    yaw+=(targetYaw-yaw)*blend; pitch+=(targetPitch-pitch)*blend;
    const moving=Math.abs(targetYaw-yaw)+Math.abs(targetPitch-pitch)>1e-5;
    if(!moving){yaw=targetYaw; pitch=targetPitch;}
    starView.draw(visualRadius,yaw,pitch,fraction);
    if(moving) requestRender();
  }
  function chartBase(canvas,xlabel,ylabel) {
    const {width:w,height:h}=canvas.getBoundingClientRect();
    if(!w||!h) return null;
    const dpr=Math.min(devicePixelRatio||1,2);
    if(canvas.width!==Math.round(w*dpr) || canvas.height!==Math.round(h*dpr)) {
      canvas.width=Math.round(w*dpr); canvas.height=Math.round(h*dpr);
    }
    const ctx=canvas.getContext('2d'); ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,w,h);
    ctx.font='12px Manrope, sans-serif'; ctx.fillStyle='#c5d1df'; ctx.textAlign='left';
    const area={ctx,left:58,right:w-18,top:24,bottom:h-42};
    ctx.fillText(ylabel,3,14); ctx.textAlign='center'; ctx.fillText(xlabel,(area.left+area.right)/2,h-6); ctx.textAlign='left';
    return area;
  }
  function axes({ctx,left,right,top,bottom},xmax,ymax) {
    ctx.strokeStyle='#8396ad38'; ctx.lineWidth=1; ctx.fillStyle='#a9b7c8';
    for(let i=0;i<=4;i++) {
      const y=bottom-(bottom-top)*i/4, x=left+(right-left)*i/4;
      ctx.beginPath(); ctx.moveTo(left,y); ctx.lineTo(right,y); ctx.stroke();
      ctx.textAlign='right'; ctx.fillText(fmt(ymax*i/4,2),left-6,y+4);
      ctx.textAlign='center'; ctx.fillText(fmt(xmax*i/4,2),x,bottom+17);
    }
    ctx.textAlign='left';
  }
  function trace(area,points,project) {
    const {ctx}=area; ctx.strokeStyle='#a2c8e7'; ctx.lineWidth=2; ctx.beginPath();
    points.forEach((point,i)=>{const [x,y]=project(point); if(i) ctx.lineTo(x,y); else ctx.moveTo(x,y);}); ctx.stroke();
  }
  function dot(ctx,x,y,color,radius) {ctx.fillStyle=color; ctx.beginPath(); ctx.arc(x,y,radius,0,Math.PI*2); ctx.fill();}
  function drawProfile() {
    if(!opened) return;
    const [prop,unit]=fields[field];
    profilePlot=chartBase($('.wd-profile'),t('radialAxis'),fieldName(field)+' ('+unit+')');
    if(!profilePlot) return;
    const {ctx,left,right,top,bottom}=profilePlot;
    const xy=p=>[left+p.radiusFraction*(right-left),bottom-p[prop]/profileMax*(bottom-top)];
    axes(profilePlot,1,profileMax); trace(profilePlot,solution.profile,xy);
    function cursor(at,preview) {
      const [x,y]=xy(sampleWhiteDwarf(solution,at));
      ctx.strokeStyle=preview?'#b1d9e980':'#efc080b3'; ctx.lineWidth=preview?1:1.5;
      ctx.setLineDash(preview?[3,4]:[]); ctx.beginPath(); ctx.moveTo(x,top);ctx.lineTo(x,bottom);ctx.stroke();ctx.setLineDash([]);
      dot(ctx,x,y,preview?'#c6ecfb':'#efc080',preview?3:5);
    }
    cursor(fraction,false);
    if(hovered!==null && !draggingProfile && Math.abs(hovered-fraction)>.002) cursor(hovered,true);
  }
  function sequenceXY(point) {
    const {left,right,top,bottom}=sequencePlot;
    return [left+point.massSolar/seqMaxMass*(right-left),bottom-point.radiusKm/seqMaxRadius*(bottom-top)];
  }
  function drawSequence() {
    if(!opened) return;
    sequencePlot=chartBase($('.wd-sequence'),t('massAxis'),t('radiusAxis')); if(!sequencePlot) return;
    const {ctx,left,bottom}=sequencePlot;
    axes(sequencePlot,seqMaxMass,seqMaxRadius); trace(sequencePlot,sequence,sequenceXY);
    sequence.forEach(p=>dot(ctx,...sequenceXY(p),'#a2c8e7',2));
    function cursor(point,preview) {
      const [x,y]=sequenceXY(point);
      ctx.strokeStyle=preview?'#b1d9e980':'#efc080b3'; ctx.lineWidth=preview?1:1.5;
      ctx.setLineDash(preview?[3,4]:[]); ctx.beginPath();
      ctx.moveTo(left,y); ctx.lineTo(x,y); ctx.lineTo(x,bottom); ctx.stroke(); ctx.setLineDash([]);
      dot(ctx,x,y,preview?'#c6ecfb':'#efc080',preview?4:5);
    }
    cursor(solution,false);
    if(previewModel && !draggingSequence && previewModel.xc!==solution.xc) cursor(previewModel,true);
  }
  function drawCharts() {
    drawProfile(); drawSequence();
  }
  function notifyChange(source,before,after) {
    const token=whiteDwarfActionToken(source,before,after);
    if(token) tutorial?.notify(token);
  }
  function changeFraction(value,source) {
    const previous=fraction;
    fraction=clamp(Math.round(value*1000)/1000,0,1);
    if(previous===fraction) return;
    renderValues(); drawProfile(); notifyChange(source,previous,fraction);
  }
  function changeDensity(value,source) {
    const before=solution.xc;
    if(value===before) return;
    if(source!=='sequence') sequencePointer.reset();
    comparison=null;
    solve(value); notifyChange(source,before,solution.xc);
  }
  function changePhysics(which,value) {
    const oldKind=spec().kind, oldSolution=solution;
    const previous=[modelId,gravity,lambdaM2,muE].join('/');
    let xc=solution.xc;
    if(which==='family') {
      modelId=value==='wd'?'wd-nr':'ns-fermi'; targetYaw=value==='ns'?-.62:-.22;targetPitch=value==='ns'?.42:.12; gravity=spec().defaultGravity; lambdaM2=0; xc=spec().defaultXc;
    } else if(which==='eos') modelId=value;
    else if(which==='gravity') gravity=value;
    else if(which==='composition') muE=value==='iron'?56/26:2;
    else lambdaM2=Number(value);
    if(gravity!=='tov' || spec().kind!=='ns') lambdaM2=0;
    comparison=oldKind===spec().kind && xc>=spec().minXc && xc<=spec().maxXc ? {massSolar:oldSolution.massSolar,radiusKm:oldSolution.radiusKm,changedLambda:which==='lambda'} : null;
    solve(xc); syncControls(); renderValues(); drawCharts();
    if(tutorial?.stepId==='eos' && which==='eos' && modelId!=='wd-fermi') return;
    if(tutorial?.stepId==='family' && which==='family' && value!=='ns') return;
    notifyChange(which,previous,[modelId,gravity,lambdaM2,muE].join('/'));
  }
  const profileCanvas=$('.wd-profile');
  const pointer=bindProfilePointer(profileCanvas,{
    getPlot:()=>profilePlot,
    onPreview(at) {
      if(hovered===at) return;
      hovered=at; profileCanvas.classList.toggle('wd-over-plot',at!==null);
      if(!draggingProfile){showReadout(); drawProfile();}
    },
    onSelect:at=>changeFraction(at,'profile'),
    onDrag(active){draggingProfile=active; profileCanvas.classList.toggle('wd-dragging',active); showReadout();drawProfile();},
  });
  cleanups.push(()=>pointer.dispose());
  const sequenceCanvas=$('.wd-sequence');
  const sequencePointer=bindChartPointer(sequenceCanvas,{
    getPlot:()=>sequencePlot,
    pointAt:(x,y)=>nearestSequencePoint(sequence,sequenceXY,x,y),
    onPreview(point) {
      if(previewModel===point) return;
      previewModel=point; sequenceCanvas.classList.toggle('wd-over-plot',point!==null);
      if(!draggingSequence){showSequenceReadout(); drawSequence();}
    },
    onSelect:point=>changeDensity(point.xc,'sequence'),
    onDrag(active) {
      draggingSequence=active; sequenceCanvas.classList.toggle('wd-dragging',active);
      showSequenceReadout(); drawSequence();
    },
  });
  cleanups.push(()=>sequencePointer.dispose());
  listen(container,'click',e=>{
    const button=e.target.closest('button'); if(!button) return;
    if(button.matches('.wd-mode-switch [data-mode]') && !tutorial.active && !tutorial.prompting) setMode(button.dataset.mode);
    if(button.dataset.cut){section=button.dataset.cut;syncControls();updateCutaway();}
    if(button.dataset.wd==='close') close();
    if(button.dataset.wd==='reset') {
      const before=targetYaw+','+targetPitch; targetYaw=spec().kind==='ns'?-.62:-.22;targetPitch=spec().kind==='ns'?.42:.12;requestRender();notifyChange('view',before,targetYaw+','+targetPitch);
    }
    if(button.dataset.xc) changeDensity(Number(button.dataset.xc),'density');
  });
  for(const name of ['family','eos','composition','gravity','lambda']) listen($('.wd-'+name),'change',e=>changePhysics(name,e.target.value));
  listen($('.wd-central'),'input',e=>{
    const {minXc,maxXc}=spec();
    changeDensity(minXc*(maxXc/minXc)**(Number(e.target.value)/1000),'density');
  });
  listen($('.wd-radius'),'input',e=>changeFraction(Number(e.target.value),'shell'));
  listen($('.wd-field'),'change',e=>{
    const before=field;field=e.target.value;updateProfileScale();renderValues();drawProfile();notifyChange('field',before,field);
  });
  const chartKeys=['ArrowLeft','ArrowRight','Home','End'];
  listen(profileCanvas,'keydown',e=>{
    if(!chartKeys.includes(e.key)) return;
    e.preventDefault();pointer.reset();
    changeFraction(e.key==='Home'?0:e.key==='End'?1:fraction+(e.key==='ArrowRight'?.02:-.02),'profile');
  });
  listen(sequenceCanvas,'keydown',e=>{
    if(!chartKeys.includes(e.key) && !['ArrowUp','ArrowDown'].includes(e.key)) return;
    e.preventDefault(); sequencePointer.reset();
    let next=sequence[0];
    if(e.key==='End') next=sequence.at(-1);
    if(e.key==='ArrowRight' || e.key==='ArrowUp') next=sequence.find(p=>p.xc>solution.xc*(1+1e-10))||sequence.at(-1);
    if(e.key==='ArrowLeft' || e.key==='ArrowDown') next=sequence.findLast(p=>p.xc<solution.xc*(1-1e-10))||sequence[0];
    changeDensity(next.xc,'sequence');
  });

  const stage=$('.wd-scene');
  function resetSceneDrag() {
    if(!sceneDrag) return;
    const id=sceneDrag.id; sceneDrag=null;
    if(stage.hasPointerCapture(id)) stage.releasePointerCapture(id);
  }
  function turn(dx,dy) {
    const before=targetYaw+','+targetPitch;
    targetYaw=clamp(targetYaw+dx,-.8,.8); targetPitch=clamp(targetPitch+dy,-.5,.5);
    requestRender(); notifyChange('view',before,targetYaw+','+targetPitch);
  }
  listen(stage,'pointerdown',e=>{
    if(e.button!==0 || sceneDrag || e.target.closest('button') || !starView) return;
    sceneDrag={id:e.pointerId,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,moved:false};
    stage.setPointerCapture(e.pointerId);
  });
  listen(stage,'pointermove',e=>{
    if(!sceneDrag || e.pointerId!==sceneDrag.id) return;
    if(Math.hypot(e.clientX-sceneDrag.startX,e.clientY-sceneDrag.startY)>3) sceneDrag.moved=true;
    if(!sceneDrag.moved) return;
    turn((e.clientX-sceneDrag.x)*.004,(e.clientY-sceneDrag.y)*.004);
    sceneDrag.x=e.clientX;sceneDrag.y=e.clientY;
  });
  listen(stage,'pointerup',e=>{
    if(!sceneDrag || e.pointerId!==sceneDrag.id) return;
    if(!sceneDrag.moved && $('.wd-shell-control').getClientRects().length) {
      const at=starView.pick(e);
      if(at!==null) changeFraction(at,'shell');
    }
    resetSceneDrag();
  });
  for(const event of ['pointercancel','lostpointercapture']) listen(stage,event,e=>{if(e.pointerId===sceneDrag?.id) resetSceneDrag();});
  listen(stage,'keydown',e=>{
    if(e.target!==stage) return;
    const keys={ArrowLeft:[-.08,0],ArrowRight:[.08,0],ArrowUp:[0,-.08],ArrowDown:[0,.08]};
    if(keys[e.key]){e.preventDefault();turn(...keys[e.key]);}
  });
  listen($('.wd-model'),'toggle',e=>{if(e.currentTarget.open) notifyChange('model',false,true);});
  listen(document,'visibilitychange',()=>{
    cancelAnimationFrame(frame);frame=0;lastFrame=0;pointer.reset();sequencePointer.reset();resetSceneDrag();if(!document.hidden) requestRender();
  });
  listen(document,'keydown',e=>{
    if(!opened || e.defaultPrevented) return;
    if(e.key==='Escape'){e.preventDefault();close();return;}
    if(e.key==='Tab') {
      const els=$$('button,input,select,summary,a[href],[tabindex="0"]').filter(el=>!el.disabled && !el.closest('[inert],[hidden]') && el.getClientRects().length);
      if(e.shiftKey && document.activeElement===els[0]){e.preventDefault();els.at(-1)?.focus();}
      else if(!e.shiftKey && document.activeElement===els.at(-1)){e.preventDefault();els[0]?.focus();}
    }
  });
  const observer=new ResizeObserver(resize); observer.observe(stage);observer.observe($('.wd-charts'));observer.observe(profileCanvas);observer.observe($('.wd-sequence'));
  tutorial=createLabTutorial({
    container,header:$('.wd-header'),getLanguage:()=>language,groups:manualGroups,steps:WHITE_DWARF_TUTORIAL_STEPS,
    onPrompt(){resetSceneDrag();pointer.reset();sequencePointer.reset();},
    onStart(){
      if(mode==='mass'){massLab.startTutorial();return;}
      setMode('manual');resetSceneDrag();pointer.reset();sequencePointer.reset();field='density';fraction=.45;targetYaw=yaw=-.22;targetPitch=pitch=.12;
      modelId='wd-nr';gravity='newton';lambdaM2=0;muE=2;comparison=null;$('.wd-model').open=false;
      solve(.1);translate();requestRender();
    },onEnd(){resize();requestRender();},
  });
  function open(initialMode='manual') {
    if(opened){if(!tutorial.active && !tutorial.prompting) setMode(initialMode);return;}
    lastFocus=document.activeElement; oldOverflow=document.body.style.overflow;
    for(const el of document.body.children) {
      if(el===container||el.contains(container)) continue;
      inert.set(el,el.inert);el.inert=true;
    }
    opened=true;container.hidden=false;document.body.style.overflow='hidden';
    solve(solution?.xc ?? spec().defaultXc);setMode(initialMode);translate();resize();if(!tutorial.prompting)tutorial.ask();requestRender();
  }
  function close() {
    if(!opened) return;
    tutorial.close();opened=false;massLab.setVisible(false);resetSceneDrag();pointer.reset();sequencePointer.reset();cancelAnimationFrame(frame);frame=0;lastFrame=0;container.hidden=true;
    document.body.style.overflow=oldOverflow;for(const [el,value] of inert) el.inert=value;
    inert.clear();lastFocus?.focus({preventScroll:true});onClose();
  }
  return {open,close,setLanguage(next){language=next;if(solution)translate();},
    dispose(){close();tutorial.dispose();observer.disconnect();cleanups.forEach(f=>f());starView?.dispose();massLab.dispose();container.replaceChildren();},
  };
}
