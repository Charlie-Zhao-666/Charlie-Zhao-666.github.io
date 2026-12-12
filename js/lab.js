import { createState, step, diagnostics, sampleOrbit } from './physics.js?v=20261108audit2';
import { createComputeTimer } from './compute-timer.js?v=20261108audit2';
import { OrbitScene } from './scene.js?v=20261108audit2';
import { initLabCameraControls } from './lab-camera-controls.js';
import { createAdaptiveController, advanceAdaptive, WORK_STEP_DEFAULTS } from './adaptive.js?v=20261108audit2';
import { initConservationPanel } from './conservation-panel.js';
import { paintLabLanguage } from './lab-language.js';
import { createEnergyMonitor, observeEnergy, energyRms, createEnergyEnvelope } from './energy-monitor.js';
import { createPythonLabClient } from './python-lab-client.js?v=20261110py1';
import { createNativeLabClient } from './native-lab-client.js?v=20261110native1';

const COPY = {
  en: {
    eyebrow: 'AN INTERACTIVE STUDY', title: 'N-body laboratory', back: 'Back to my journey', atlas: 'Orbit atlas', changeOrbit: 'Change orbit', compare: 'Compare integrators',
    orbitHint: 'Choose a shape. Explore the dynamics.', atlasTitle: 'Known orbits', all: 'All', bodies: 'bodies', body: 'Body',
    pause: 'Pause', play: 'Play', reset: 'Restart', vectors: 'Vectors', trail: 'Trails', method: 'Integrator', speed: 'Playback speed', cameraAmplitude: 'Rotation sensitivity', cameraHint: 'Drag to rotate · Scroll to zoom · Click a body', resetView: 'Reset view',
    live: 'Live integration', replay: 'Reference trajectory', reference: 'Reference playback', referenceActive: 'High-precision reference playback', referenceHint: 'For this sensitive orbit, the reference preserves its shape. Numerical methods may diverge over time.', preparing: 'Preparing orbit…', completed: 'Run complete',
    clickBody: 'Select a body in the scene to inspect it.', inspector: 'Body inspector', kinetic: 'Kinetic', potential: 'Potential', total: 'Total',
    speedValue: 'Speed', force: 'Net force', velocity: 'Velocity', energy: 'System energy', bodyEnergy: 'Selected body', error: 'Energy error',
    units: 'Simulation units · G = 1', allocation: 'Each pair’s potential energy is shared equally between its two bodies.',
    vectorScale: 'Velocity and force arrows use independent display scales.', source: 'Model & source', fixedStep: 'Fixed step', time: 'Simulation time',
    duration: 'Run length', apply: 'Apply & restart', settings: 'Integration settings', download: 'Export energy CSV',
    normalized: 'ΔE / max(|E₀|, K₀ + |U₀|)', sameStart: 'Same initial state · same time step · synchronized simulation time',
    finite: 'Finite-time trajectory', periodic: 'Periodic solution', relativePeriodic: 'Relative periodic solution', relativeNote: 'The configuration recurs after a rotation; its path need not close in a fixed reference frame.', galleryClose: 'Close orbit atlas', loadingError: 'This orbit could not be prepared. Please choose another orbit.',
    random: 'A different initial condition', randomHint: 'Generate a softened, three-dimensional system. Its motion need not be periodic.',
    seed: 'Seed', generate: 'Generate', randomName: 'Random system', slow: 'Compute-limited · simulation advances at its actual calculated rate',
    settingsError: 'Use a positive time step and a run length between 0.1 and 500. Time step must not exceed run length / 100.',
    numericalStop: 'Integration stopped: the state is no longer finite. Restart with a smaller step or another orbit.',
    scrubHint: 'Drag to inspect the computed reference. Play resumes numerical integration from the selected state.',
    referenceScrubHint: 'Drag to inspect the computed reference. Play continues reference playback from the selected state.',
    chartDescription: 'Energy versus simulation time', bodyCount: 'Number of bodies',
    stepWarning: 'A larger step changes numerical accuracy. Comparison resets both methods to the same initial state.',
    softened: 'Softening', snapshot: 'Reference span', empty: 'No verified orbits in this category yet.',
    about: 'Orbit shapes are computed from the published or locally documented initial conditions. A closed-looking path is not a claim of stability.',
  },
  zh: {
    eyebrow: '交互式数值实验', title: 'N 体模拟实验室', back: '返回我的经历', atlas: '轨道图鉴', changeOrbit: '更换轨道', compare: '对比积分方法',
    orbitHint: '从轨道的形状，进入引力的运动。', atlasTitle: '已知轨道', all: '全部', bodies: '体', body: '天体',
    pause: '暂停', play: '播放', reset: '重新开始', vectors: '矢量', trail: '轨迹', method: '积分方法', speed: '播放速度', cameraAmplitude: '旋转幅度', cameraHint: '拖动旋转 · 滚轮缩放 · 点击天体', resetView: '重置视角',
    live: '实时积分', replay: '参考轨迹回放', reference: '参考轨迹回放', referenceActive: '高精度参考轨迹回放', referenceHint: '这条轨道对误差敏感，参考回放保留其形状；数值方法可能随时间偏离。', preparing: '正在准备轨道…', completed: '本次演化结束',
    clickBody: '点击场景中的天体，查看它的物理量。', inspector: '天体数据', kinetic: '动能', potential: '势能', total: '总能量',
    speedValue: '速率', force: '合引力', velocity: '速度', energy: '系统能量', bodyEnergy: '选中天体', error: '能量误差',
    units: '模拟单位 · G = 1', allocation: '每对天体的引力势能各分配一半给两个天体。',
    vectorScale: '速度与引力箭头各自使用独立的显示比例。', source: '模型与来源', fixedStep: '固定时间步', time: '模拟时间',
    duration: '演化时长', apply: '应用并重新开始', settings: '积分设置', download: '导出能量 CSV',
    normalized: 'ΔE / max(|E₀|, K₀ + |U₀|)', sameStart: '相同初态 · 相同时间步 · 同步模拟时间',
    finite: '有限时间轨迹', periodic: '周期解', relativePeriodic: '相对周期解', relativeNote: '系统的构型在旋转后重现；在固定参考系中的轨迹不一定闭合。', galleryClose: '关闭轨道图鉴', loadingError: '暂时无法准备这条轨道，请选择另一条。',
    random: '探索另一组初始条件', randomHint: '生成带引力软化的三维系统，其运动不一定具有周期。',
    seed: '随机种子', generate: '生成', randomName: '随机系统', slow: '计算量较大 · 按实际计算出的模拟时间推进',
    settingsError: '时间步必须为正，演化时长须在 0.1–500 之间，时间步不大于演化时长的 1/100。',
    numericalStop: '计算停止：数值状态已失效。请减小时间步或选择其他轨道。',
    scrubHint: '拖动以查看已计算的参考轨迹。播放将从所选状态继续数值积分。',
    referenceScrubHint: '拖动以查看已计算的参考轨迹。播放将从所选状态继续参考轨迹回放。',
    chartDescription: '能量随模拟时间的变化', bodyCount: '天体数量',
    stepWarning: '增大时间步会改变数值精度。对比模式从相同初态重新运行两种方法。',
    softened: '软化长度', snapshot: '参考轨迹时长', empty: '此分类暂未收录经核验的轨道。',
    about: '轨道图由文献或本地记录的初始条件计算得到。轨迹看起来闭合，不等于已证明其稳定性。',
  },
};

const ICONS = {
  back: '<path d="m14 5-7 7 7 7M7 12h14"/>',
  play: '<path d="m9 5 11 7-11 7z"/>', pause: '<path d="M8 5v14M16 5v14"/>',
  reset: '<path d="M4 10a8 8 0 1 1 1 7M4 4v6h6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  atlas: '<ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(-35 12 12)"/><circle cx="12" cy="12" r="2"/>',
  split: '<rect x="4" y="5" width="16" height="14" rx="1"/><path d="M12 5v14"/>',
};
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = value => JSON.parse(JSON.stringify(value));
const fmt = (n, places = 4) => !Number.isFinite(n) ? '—' : Math.abs(n) >= 10000 || (Math.abs(n) > 0 && Math.abs(n) < .001) ? n.toExponential(2) : n.toFixed(places);
const colors = ['#f5c77e', '#8dc9ff', '#d0b9ff', '#88dcc0', '#ffa8a4', '#e6dc95'];

export function initLab({ container, orbits = [], lang = 'en', onClose = () => {} }) {
  let language = lang === 'zh' ? 'zh' : 'en';
  let opened = false, pending = false, disposed = false, loadToken = 0;
  let orbit = null, frames = [], pathFrames = [], referenceSpan = 1, span = 1, dt = .001, playbackStepDt = .001;
  let stateA = null, stateB = null, baselineA = 0, baselineB = 0, energyScale = 1;
  let running = true, comparing = false, method = 'rk4', vectors = false, trails = true;
  let selected = 0, filter = 3, speed = 3, playback = false, referenceMode = false, referenceTime = 0, plotMode = 'system';
  let history = [], sceneA = null, sceneB = null, previousTime = 0, accumulator = 0;
  let energyMonitorA=null,energyMonitorB=null,energyEnvelope=createEnergyEnvelope();
  let lastSample = 0, lastUI = 0, frameHandle = 0, computeLimited = false;
  const computeTimer=createComputeTimer();
  const localHost=['127.0.0.1','localhost','[::1]'].includes(location.hostname);
  const requestedEngine=new URLSearchParams(location.search).get('labEngine');
  let computeEngine=requestedEngine==='javascript'?'javascript':localHost&&requestedEngine==='native'?'native':'python',nativeAvailable=false;
  let pythonStage='',pythonReady=false,pythonBusy=false,pythonEpoch=0,pythonFrames=[],pythonEnded=false,pythonFailure='',pythonSeconds=0,pythonProgress=null;
  const pythonClient=createPythonLabClient({onStatus:stage=>{pythonStage=stage;updatePlay();updateReadouts();}});
  const nativeClient=createNativeLabClient();
  const externalCompute=()=>computeEngine!=='javascript';
  const activeClient=()=>computeEngine==='native'?nativeClient:pythonClient;
  const integratorName=()=>method==='taylor45'?'Taylor45':method.toUpperCase();
  let workFactor=WORK_STEP_DEFAULTS.factor,workMaxPower=WORK_STEP_DEFAULTS.maxPower,workThreshold=WORK_STEP_DEFAULTS.threshold,workConfigError=false;
  let stepMode='fixed',adaptiveController=null,adaptiveResult=null,lastActualDt=0,workExplanationOpened=false,followStepSpeed=false;
  let lastFocused = null, bodyOverflow = '', explicitStatus = '';
  const cache = new Map();
  const backgroundInert = new Map();
  const cleanups = [];
  const t = key => COPY[language][key] ?? key;

  container.classList.add('nlab');
  container.hidden = true;
  container.setAttribute('role', 'dialog');
  container.setAttribute('aria-modal', 'true');
  container.setAttribute('aria-label', t('title'));
  container.innerHTML = `
    <header class="nlab-header">
      <button type="button" class="nlab-back" data-action="close">${icon('back')}<span data-i18n="back"></span></button>
      <div class="nlab-brand"><h1 data-i18n="title"></h1></div>
    </header>
    <div class="nlab-workspace">
      <main class="nlab-main">
        <div class="nlab-orbit-heading"><div><h2 class="nlab-orbit-name">—</h2><p class="nlab-unit-label" data-i18n="units"></p></div><button type="button" class="nlab-atlas-toggle" data-action="atlas">${icon('atlas')}<span data-i18n="changeOrbit"></span><span class="nlab-count">${orbits.length}</span></button><span class="nlab-status" role="status"></span></div>
        <div class="nlab-stage-wrap">
          <div class="nlab-stage-grid"><p class="nlab-result-warning" role="status" hidden></p><div class="nlab-pane"><div class="nlab-scene nlab-scene-a"></div><div class="nlab-pane-label"><span class="nlab-method-a">RK4</span><span class="nlab-pane-time-a">t = 0.000</span></div></div><div class="nlab-pane nlab-pane-b" hidden><div class="nlab-scene nlab-scene-b"></div><div class="nlab-pane-label"><span>KDK</span><span class="nlab-pane-time-b">t = 0.000</span></div></div></div>
          <div class="nlab-stage-hint" id="nlab-camera-hint" data-i18n="cameraHint"></div>
          <div class="nlab-loading" hidden><span class="nlab-loading-orbit"></span><span data-i18n="preparing"></span></div>
        </div>
        <div class="nlab-transport">
          <div class="nlab-transport-row"><div class="nlab-playback-controls"><button type="button" class="nlab-play" data-action="play"></button><button type="button" class="nlab-icon-button" data-action="reset">${icon('reset')}</button></div><div class="nlab-scene-options"><label><input type="checkbox" class="nlab-vector-toggle"><span data-i18n="vectors"></span></label><label><input type="checkbox" class="nlab-trail-toggle" checked><span data-i18n="trail"></span></label></div></div>
          <div class="nlab-motion-controls"><label class="nlab-range-control nlab-speed"><span data-i18n="speed"></span><output class="nlab-speed-value">3.00×</output><input class="nlab-speed-range" type="range" min="1" max="5" step="0.25" value="3" aria-label="Playback speed"></label><button type="button" class="nlab-reset-view" data-action="reset-view" data-i18n="resetView"></button></div>
          <div class="nlab-scrub-row"><span class="nlab-current-time">0.000</span><input class="nlab-scrubber" type="range" min="0" max="1000" step="1" value="0" aria-label="Simulation time"><span class="nlab-end-time">—</span></div>
          <p class="nlab-scrub-note" data-i18n="scrubHint"></p>
          <div class="nlab-engine-controls"><div><span class="nlab-engine-label"></span><div class="nlab-segment"><button type="button" data-engine="python">Python</button><button type="button" data-engine="javascript">JavaScript</button><button type="button" data-engine="native" hidden>Python + Numba</button></div></div><p class="nlab-engine-note"></p></div>
          <div class="nlab-method-row"><div class="nlab-method-select"><span data-i18n="method"></span><div class="nlab-segment"><button type="button" data-method="rk4" class="is-active">RK4</button><button type="button" data-method="kdk">KDK</button><button type="button" data-method="taylor45">Taylor45</button></div></div><div class="nlab-mode-actions"><button type="button" class="nlab-live-button" data-action="live" aria-pressed="true" data-i18n="live"></button><button type="button" class="nlab-reference-button" data-action="reference" aria-pressed="false" data-i18n="reference"></button><button type="button" class="nlab-compare-button" data-action="compare" aria-pressed="false">${icon('split')}<span data-i18n="compare"></span></button></div></div>
          <section class="nlab-step-controls" aria-label="Time step control"><div class="nlab-step-heading"><span class="nlab-step-title"></span><span class="nlab-work-badge" hidden></span><div class="nlab-step-modes" role="group"><button type="button" data-step-mode="fixed"></button><button type="button" data-step-mode="acceleration_ratio"></button><button type="button" data-step-mode="work_step"></button></div></div><dl class="nlab-step-readouts"><div><dt class="nlab-base-label"></dt><dd class="nlab-base-dt">—</dd></div><div><dt class="nlab-actual-label"></dt><dd class="nlab-actual-dt">—</dd></div><div><dt>dt / dt₀</dt><dd class="nlab-dt-ratio">—</dd></div><div><dt class="nlab-clock-label"></dt><dd class="nlab-compute-time">0.0000 s</dd></div></dl><p class="nlab-clock-note"></p><form class="nlab-work-settings" hidden aria-label="Work-scale parameters"><label><span class="nlab-work-factor-label"></span><input type="number" name="factor" min="1" step="any" value="${workFactor}" required></label><label><span class="nlab-work-level-label"></span><input type="number" name="maxPower" min="1" max="10000" step="1" value="${workMaxPower}" required></label><label><span class="nlab-work-threshold-label"></span><input type="number" name="threshold" min="0" step="any" value="${workThreshold}" required></label><button type="submit" class="nlab-work-apply"></button><p class="nlab-work-note" id="nlab-work-note"></p><p class="nlab-work-error" role="status" hidden></p></form><p class="nlab-settings-pending" role="status" hidden></p><div class="nlab-follow-step-wrap" hidden><label><input type="checkbox" class="nlab-follow-step" role="switch"><span class="nlab-follow-step-label"></span></label><p class="nlab-follow-step-note"></p></div><p class="nlab-step-phase" role="status"></p><p class="nlab-step-warning" role="status" hidden></p><details class="nlab-adaptive-about"><summary></summary><p class="nlab-adaptive-origin"></p><p class="nlab-adaptive-evidence"></p><p class="nlab-adaptive-limits"></p></details><a class="nlab-project-link" href="https://github.com/Charlie-Zhao-666/N-Body-Simulation" target="_blank" rel="noreferrer"></a></section>
          <p class="nlab-comparison-note" data-i18n="sameStart" hidden></p>
        </div>
        <section class="nlab-energy"><div class="nlab-plot-heading"><div class="nlab-plot-tabs" role="group" aria-label="Energy chart"><button type="button" class="is-active" data-plot="system" data-i18n="energy"></button><button type="button" data-plot="body" data-i18n="bodyEnergy"></button><button type="button" data-plot="error" data-i18n="error"></button></div><span class="nlab-chart-units"></span></div><div class="nlab-chart"><canvas aria-label="Energy versus simulation time"></canvas><div class="nlab-chart-empty">—</div></div><div class="nlab-chart-legend"></div></section>
        <section class="nlab-error-summary" aria-label="Energy error over the current run"></section>
        <div class="nlab-conservation-host"></div>
      </main>
      <aside class="nlab-inspector">
        <div class="nlab-inspector-title"><span class="nlab-kicker" data-i18n="inspector"></span><div class="nlab-body-tabs"></div></div>
        <div class="nlab-selected-name"></div>
        <dl class="nlab-energies"><div><dt data-i18n="kinetic"></dt><dd class="nlab-kinetic">—</dd></div><div><dt data-i18n="potential"></dt><dd class="nlab-potential">—</dd></div><div class="nlab-energy-total"><dt data-i18n="total"></dt><dd class="nlab-total">—</dd></div></dl>
        <p class="nlab-explanation" data-i18n="allocation"></p>
        <div class="nlab-vector-block"><div><span data-i18n="velocity"></span><span class="nlab-vector-key nlab-velocity-key"></span></div><code class="nlab-velocity">—</code></div>
        <div class="nlab-vector-block"><div><span data-i18n="force"></span><span class="nlab-vector-key nlab-force-key"></span></div><code class="nlab-force">—</code></div>
        <p class="nlab-explanation" data-i18n="vectorScale"></p>
        <div class="nlab-system-stat"><span data-i18n="error"></span><strong class="nlab-drift">—</strong><span class="nlab-drift-label">RK4</span></div>
        <details class="nlab-details"><summary data-i18n="settings"></summary><form class="nlab-settings"><label><span data-i18n="fixedStep"></span><input type="number" name="dt" min="0.00000001" step="any" required></label><label><span data-i18n="duration"></span><input type="number" name="duration" min="0.1" max="500" step="any" required></label><p data-i18n="stepWarning"></p><button type="submit" data-i18n="apply"></button></form></details>
        <details class="nlab-details nlab-source-details"><summary data-i18n="source"></summary><div class="nlab-source-content"></div></details>
        <button type="button" class="nlab-export" data-action="export" data-i18n="download"></button>
        <p class="nlab-compute-note" hidden></p>
      </aside>
    </div>
    <div class="nlab-gallery-scrim" hidden></div>
    <aside class="nlab-gallery" aria-label="Orbit atlas" hidden>
      <div class="nlab-gallery-heading"><div><h2 data-i18n="atlasTitle"></h2><p class="nlab-unit-label" data-i18n="orbitHint"></p></div><button type="button" class="nlab-icon-button" data-action="gallery-close">${icon('close')}</button></div>
      <div class="nlab-category-tabs" role="group" aria-label="Number of bodies"></div>
      <div class="nlab-orbit-grid"></div>
      <section class="nlab-random"><div><h3 data-i18n="random"></h3><p data-i18n="randomHint"></p></div><form class="nlab-random-form"><label><span data-i18n="seed"></span><input name="seed" type="number" value="240628" min="0" max="4294967295" step="1" required></label><button type="submit" data-i18n="generate"></button></form></section>
      <p class="nlab-gallery-about" data-i18n="about"></p>
    </aside>`;

  const $ = selector => container.querySelector(selector);
  const $$ = selector => Array.from(container.querySelectorAll(selector));
  const listen = (target, event, listener, options) => { target.addEventListener(event, listener, options); cleanups.push(() => target.removeEventListener(event, listener, options)); };
  const chart = $('.nlab-chart canvas');
  const chartContext = chart.getContext('2d');
  const initialUrl = path => new URL(path.replace(/^\/+/, ''), document.baseURI).href;
  const cameraControls=initLabCameraControls({getScenes:()=>[sceneA,...(comparing?[sceneB]:[])].filter(Boolean),getEnabled:()=>opened&&!pending&&$('.nlab-gallery').hidden});
  const conservationPanel=initConservationPanel($('.nlab-conservation-host'),{getLanguage:()=>language});
  if(localHost)fetch('/api/native/health').then(response=>response.ok?response.json():null).then(data=>{nativeAvailable=!!data?.ready;paintEngineControls();}).catch(()=>{});

  function resetController(){
    adaptiveResult=null;lastActualDt=0;adaptiveController=null;
    if(externalCompute()){resetPythonRun();return;}
    ++pythonEpoch;pythonClient.cancel();nativeClient.cancel();pythonFrames=[];pythonReady=false;pythonBusy=false;
    if(stateA&&orbit&&stateA.time<span&&!referenceMode&&!comparing&&stepMode!=='fixed')adaptiveController=createAdaptiveController(stateA,{mode:stepMode,method,baseDt:dt,softening:orbit.softening||0,endTime:span,preprobe:true,...(stepMode==='work_step'?{factor:workFactor,maxPower:workMaxPower,threshold:workThreshold,variant:'predicted'}:{})});
  }
  function resetPythonRun(){
    const epoch=++pythonEpoch;
    pythonFrames=[];pythonReady=false;pythonBusy=false;pythonEnded=false;pythonFailure='';pythonSeconds=0;pythonProgress=null;
    pythonClient.cancel();nativeClient.cancel();
    if(!stateA||!orbit||referenceMode||stateA.time>=span)return;
    activeClient().reset({initial:clone(stateA),method,baseDt:dt,endTime:span,stepMode,comparing,softening:orbit.softening||0,
      ...(stepMode==='work_step'?{factor:workFactor,maxPower:workMaxPower,threshold:workThreshold}:{})})
      .then(result=>{if(epoch===pythonEpoch){pythonReady=true;if(computeEngine==='native')pythonSeconds=result.computeSeconds;updatePlay();updateReadouts();}})
      .catch(error=>{if(epoch===pythonEpoch){pythonFailure=error.message;pythonReady=false;updatePlay();updateReadouts();}});
  }
  function requestPythonBatch(){
    if(!pythonReady||pythonBusy||pythonEnded||pythonFailure||pythonFrames.length>32)return;
    const epoch=pythonEpoch;pythonBusy=true;
    activeClient().advance({maxSteps:128,budgetMs:20}).then(batch=>{
      if(epoch!==pythonEpoch)return;
      pythonBusy=false;pythonEnded=!!batch.done;pythonFrames.push(...batch.frames);
      if(!batch.frames.length){
        const tail=pythonFrames.at(-1);
        if(tail){tail.result=batch.result;tail.controller=batch.controller;tail.computeSeconds=batch.computeSeconds;}
        else pythonProgress={result:batch.result,controller:batch.controller,computeSeconds:batch.computeSeconds};
      }
      else{const last=pythonFrames.at(-1);last.controller=batch.controller;last.computeSeconds=batch.computeSeconds;}
      if(batch.error)pythonFailure=batch.error;
    }).catch(error=>{if(epoch===pythonEpoch){pythonBusy=false;pythonFailure=error.message;}});
  }
  function paintEngineControls(){
    const zh=language==='zh';
    $('.nlab-engine-label').textContent=zh?'计算语言':'Compute engine';
    $('[data-engine="native"]').hidden=!nativeAvailable;
    $('[data-engine="native"]').textContent=zh?'Python + Numba · 本机':'Python + Numba · local';
    $('[data-engine="python"]').textContent=zh?'Python · 浏览器':'Python · browser';
    $$('[data-engine]').forEach(button=>{const active=button.dataset.engine===computeEngine;button.classList.toggle('is-active',active);button.setAttribute('aria-pressed',String(active));button.disabled=pending;});
    $('[data-engine="javascript"]').textContent=zh?'JavaScript · 原版':'JavaScript · previous';
    $('.nlab-engine-note').textContent=computeEngine==='python'
      ?(zh?'Python 在浏览器独立线程中计算，网页负责绘制。首次加载需下载运行环境；此版未使用本机 Numba 加速。':'Python computes in a separate browser thread; the webpage renders the results. First use downloads the runtime. This trial does not use native Numba acceleration.')
      :(zh?'原 JavaScript 计算版。切换语言会重新开始；首页三体动画保持原实现。':'The previous JavaScript engine. Switching restarts the run; the homepage animation keeps its original engine.');
    if(computeEngine==='native')$('.nlab-engine-note').textContent=zh?'本机服务运行原 Python／Numba 程序，先算完再播放。当前支持无软化轨道；对比模式与随机软化系统请使用另外两种计算方式。':'The local service runs the original Python/Numba program, then plays its results. Unsoftened orbits are supported; use the other engines for comparison and random softened systems.';
    $('[data-action="compare"]').disabled=computeEngine==='native';
    $$('.nlab-random-form input,.nlab-random-form button').forEach(el=>el.disabled=computeEngine==='native');
  }
  function stepName(){return stepMode==='fixed'?(language==='zh'?'固定步长':'Fixed step'):stepMode==='acceleration_ratio'?(language==='zh'?'加速度倍率':'Acceleration ratio'):(language==='zh'?'做功规模 · 预测版':'Work scale · predicted');}
  function paintStepControls(){
    paintEngineControls();
    const zh=language==='zh',reference=referenceMode||playback,labels=zh?['固定步长','加速度倍率','做功规模 · 预测版']:['Fixed step','Acceleration ratio','Work scale · predicted'];
    $('.nlab-step-title').textContent=zh?'时间步模式':'Time step mode';
    $('.nlab-work-badge').hidden=stepMode!=='work_step'||referenceMode;
    $('.nlab-work-settings').hidden=reference||stepMode!=='work_step';
    $('.nlab-work-factor-label').textContent=zh?'缩放倍率 N':'Scale factor N';
    $('.nlab-work-level-label').textContent=zh?'最大档位 K':'Maximum level K';
    $('.nlab-work-settings').setAttribute('aria-label',zh?'做功规模参数':'Work-scale parameters');
    $('.nlab-work-threshold-label').textContent=zh?'触发阈值 Q':'Trigger threshold Q';
    $('.nlab-work-apply').textContent=zh?'应用全部参数并重新开始':'Apply all & restart';
    $('.nlab-settings button').textContent=zh?'应用全部参数并重新开始':'Apply all & restart';
    const settingsPending=Number($('.nlab-settings [name=dt]').value)!==dt||Number($('.nlab-settings [name=duration]').value)!==span||Number($('.nlab-work-settings [name=factor]').value)!==workFactor||Number($('.nlab-work-settings [name=maxPower]').value)!==workMaxPower||Number($('.nlab-work-settings [name=threshold]').value)!==workThreshold;
    $('.nlab-settings-pending').hidden=!settingsPending;
    $('.nlab-settings-pending').textContent=zh?'参数尚未应用；点击任一“应用全部参数”按钮后重新开始。':'Pending changes: either Apply all button applies every setting and restarts the run.';
    $$('.nlab-work-settings input,.nlab-work-settings button').forEach(el=>el.disabled=pending||reference);
    $('.nlab-work-note').textContent=zh?'在低缩放倍率、高档位的情况下，可以把基础步长调整得非常大，约等于可以比基础步长大 5~6 个量级（自行尝试）。':'With a low scale factor and a high maximum level, you can try a very large base time step—around 5–6 orders of magnitude above your usual base step (experiment for yourself).';
    $('.nlab-work-error').hidden=!workConfigError;
    $('.nlab-work-error').textContent=zh?'倍率须为有限数且大于 1；档位须为 1–10000 的整数；触发阈值须为有限正数，且最小步长不能发生数值下溢。':'The factor must be finite and greater than 1; K must be an integer from 1 to 10,000; the threshold must be finite and positive, with a representable minimum time step.';
    $('.nlab-work-badge').textContent=zh?'我的原创方法 · 调试中':'My original method · in development';
    $('.nlab-step-controls').setAttribute('aria-label',zh?'时间步控制':'Time step control');
    $('.nlab-step-modes').setAttribute('aria-label',zh?'选择时间步模式并重新开始实时积分':'Select time step mode and restart live integration');
    $$('[data-step-mode]').forEach((b,i)=>{b.textContent=labels[i];b.classList.toggle('is-active',b.dataset.stepMode===stepMode&&!referenceMode);b.setAttribute('aria-pressed',String(b.dataset.stepMode===stepMode&&!referenceMode));b.disabled=pending;});
    $('.nlab-clock-label').textContent=zh?'计算耗时':'Compute time';
    $('.nlab-compute-time').textContent=reference?'—':(externalCompute()?pythonSeconds:computeTimer.seconds).toFixed(4)+' s';
    $('.nlab-clock-note').textContent=reference?(zh?'参考轨迹回放；没有进行数值积分。':'Reference playback; no numerical integration is being computed.'):(zh?'累计积分与选步耗时，含试算与预探测；不含加载、绘制、暂停和额外统计。重新开始时清零。':'Cumulative integration and step-selection time, including trials and pre-probes; excludes loading, rendering, pauses and extra statistics. Resets on restart.');
    if(!reference&&computeEngine==='python')$('.nlab-clock-note').textContent+=zh?' 由 Python 计时；不含运行环境初始化、数据传输与序列化。':' Timed inside Python; runtime initialization, data transfer and serialization are excluded.';
    if(!reference&&computeEngine==='native')$('.nlab-clock-note').textContent=zh?'原 Python／Numba 程序的完整计算耗时；不含服务启动、预热编译、传输和绘制。轨道预先算完，播放不增加此计时。':'Full-run computation measured by the original Python/Numba program; excludes startup, warm-up compilation, transfer and rendering. Playback does not add compute time.';
    $('.nlab-result-warning').textContent=zh?'数值状态已超出显示范围，这次结果不可靠。请重新开始并减小基础步长。':'The numerical state is outside the display range; this result is unreliable. Restart with a smaller base time step.';
    $('.nlab-base-label').textContent=zh?'基础步长 dt₀':'Base step dt₀';
    $('.nlab-actual-label').textContent=zh?'最近接受步长 dt':'Last accepted dt';
    $('.nlab-base-dt').textContent=reference?'—':dt.toExponential(3);
    const actual=stepMode==='fixed'?lastActualDt:adaptiveResult?.lastAcceptedDt||0;
    $('.nlab-actual-dt').textContent=!reference&&actual>0?actual.toExponential(3):'—';
    $('.nlab-dt-ratio').textContent=!reference&&actual>0?Number((actual/dt).toPrecision(5))+'×':'—';
    $('.nlab-follow-step-wrap').hidden=reference||stepMode==='fixed';
    $('.nlab-follow-step').checked=followStepSpeed;
    $('.nlab-follow-step-label').textContent=zh?'随步长变速':'Slow playback with smaller steps';
    $('.nlab-follow-step-note').textContent=followStepSpeed
      ?(zh?'已开启：以轨道默认步长校准播放，每个接受步使用相同的播放时间；步长越小，画面越慢。开关不改变积分结果。':'On: playback is calibrated to the orbit’s default step. Each accepted step gets the same playback time. Smaller steps slow the scene; integration results are unchanged.')
      :(zh?'已关闭：按模拟时间匀速播放。步长减小时增加计算步数；算力不足时会显示“计算受限”。':'Off: target a constant simulation-time rate. Smaller steps require more calculations; any device limit is reported.');
    let phase=reference?(zh?'参考轨迹数据；当前没有数值积分步长。':'Reference trajectory data; no numerical integration step is running.'):
      stepMode==='fixed'?(comparing?(zh?'同步比较使用固定步长；切入比较会重新开始。':'Synchronized comparison uses fixed steps and restarts both methods.'):(zh?'按固定步长推进；播放速度不改变 dt。':'Fixed steps; playback speed does not change dt.')):
      stepMode==='acceleration_ratio'?(zh?'加速度倍率 N = 2，最多缩小 7 档。':'Acceleration ratio N = 2, up to 7 smaller-step levels.'):
      (zh?`做功规模 N = ${workFactor}，最多缩小 ${workMaxPower} 档，Q 阈值 = ${workThreshold}；预测 v2 与保护恢复已开启。`:`Work scale N = ${workFactor}, up to ${workMaxPower} smaller-step levels, Q threshold = ${workThreshold}; predicted v2 and protected recovery enabled.`);
    if(!reference&&adaptiveResult?.phase==='probe')phase=zh?'正在预探测近遇；试算不推进天体或物理时间。':'Probing an encounter; trial states do not advance bodies or physical time.';
    else if(!reference&&adaptiveResult?.phase==='replay')phase=zh?'正在以受保护步长重算近遇窗口；显示真实接受状态。':'Re-integrating the encounter with protected steps; showing accepted physical states.';
    else if(!reference&&adaptiveResult&&!adaptiveResult.accepted&&adaptiveResult.retry)phase=zh?'正在从同一起点重新选步；显示上一个接受步长。':'Retrying from the same start; displaying the last accepted step.';
    $('.nlab-step-phase').textContent=phase;
    const exceeded=!reference&&(adaptiveController?.stats.overThresholdSteps||0)>0;
    $('.nlab-step-warning').hidden=!exceeded;
    const exceededCount=adaptiveController?.stats.overThresholdSteps||0;
    $('.nlab-step-warning').textContent=exceeded?(zh?`本次已有 ${exceededCount} 步到达最小步长档，但 Q 仍超阈值；这些步按原算法被接受，不代表满足精度要求。`:`${exceededCount} steps in this run reached the minimum step level with Q still above threshold. The original algorithm accepted them; the threshold was not satisfied.`) : '';
    $('.nlab-adaptive-about summary').textContent=zh?'我的步长控制研究':'My time-step control study';
    $('.nlab-adaptive-origin').textContent=zh?'我持续尝试自己设计的算法，其中一些测试已取得很好的效率与精度表现。我独立提出了无量纲位移做功规模指标，并加入近遇预探测与保护重算，用于处理加速度峰前后选步不对称的问题。当前为预测 v2：用已接受的加速度历史和实际步长比预测候选步中点的加速度，再与起点速度组成指标。保护期间可以恢复已接受的缩步，但不超过进入保护区时的步长。':'I continue to explore algorithms of my own, with strong efficiency and accuracy results in some tests. I independently developed a dimensionless displacement-work indicator and added encounter pre-probing with protected re-integration to address asymmetric step selection around acceleration peaks. This is predicted v2: accepted acceleration history and the actual step-size ratio predict the candidate midpoint acceleration, combined with the starting velocity. Protection can recover accepted reductions up to its entry step size.';
    $('.nlab-adaptive-evidence').textContent=zh?'N 决定相邻步长的倍率，K 决定最大缩步档位，Q 阈值决定触发条件。本地 Butterfly I / Taylor45 预测版测试在基础步长 7.793、N=1.1、K=1000 时，阈值 0.05 和 0.07 的单次耗时分别为 0.457 和 0.347 秒，实际最高仅用到 147 和 143 档；后端为单线程 Numba float64。网页耗时由当前设备实测，不能将本地成绩直接视作网页的速度保证。':'N sets the ratio between adjacent steps, K caps the reduction level, and Q controls triggering. In local Butterfly I / Taylor45 predicted tests at base step 7.793, N=1.1 and K=1000, thresholds 0.05 and 0.07 took 0.457 and 0.347 seconds in single-thread Numba float64, reaching levels 147 and 143. Browser timing is measured on your device; local results are not a browser speed guarantee.';
    $('.nlab-adaptive-limits').textContent=zh?'这个指标不是严格误差界。RK4、KDK 和 Taylor45 是标准积分方法；可变时间步 KDK 不能直接沿用固定步长的辛性质。网站只展示项目的部分功能。':'The indicator is not a rigorous error bound. RK4, KDK and Taylor45 are standard integrators; variable-step KDK does not automatically retain fixed-step symplectic properties. This website demonstrates part of the project.';
    $('.nlab-project-link').textContent=zh?'这里只展示部分功能 · 在 GitHub 查看完整项目 ↗':'This demo shows part of the project · Explore more on GitHub ↗';
    const baseLabel=$('.nlab-settings [name="dt"]').previousElementSibling;baseLabel.textContent=stepMode==='fixed'?t('fixedStep'):(zh?'基础时间步':'Base time step');
  }

  function paintMotionControls(){
    for(const [input,output,value,places,min,max]of [[$('.nlab-speed-range'),$('.nlab-speed-value'),speed,2,1,5]]){
      const label=value.toFixed(places)+'×';input.value=String(value);input.setAttribute('aria-valuetext',label);input.style.setProperty('--range-progress',((value-min)/(max-min)*100)+'%');output.value=label;output.textContent=label;
    }
  }

  function translate() {
    paintLabLanguage(container,language);
    $$('[data-i18n]').forEach(el => el.textContent = t(el.dataset.i18n));
    container.setAttribute('aria-label', t('title'));
    $('[data-action="close"]').setAttribute('aria-label', t('back'));
    $('[data-action="reset"]').setAttribute('aria-label', t('reset'));
    $('[data-action="gallery-close"]').setAttribute('aria-label', t('galleryClose'));
    $('.nlab-scrubber').setAttribute('aria-label', t('time'));
    $('.nlab-speed-range').setAttribute('aria-label', t('speed'));
    paintMotionControls();
    paintStepControls();conservationPanel.setLanguage();
    $('.nlab-gallery').setAttribute('aria-label', t('atlas'));
    $('.nlab-category-tabs').setAttribute('aria-label', t('bodyCount'));
    $('.nlab-plot-tabs').setAttribute('aria-label', t('energy'));
    chart.setAttribute('aria-label', t('chartDescription'));
    renderCategories(); renderGallery(); renderBodies(); renderSource(); updatePlay(); updateReadouts(); drawChart();
  }

  function renderCategories() {
    $('.nlab-category-tabs').innerHTML = [2, 3, 4, 5, 6].map(n => `<button type="button" data-n="${n}" class="${filter === n ? 'is-active' : ''}" aria-pressed="${filter === n}">${n}<span>${t('bodies')}</span><small>${orbits.filter(o => o.N === n).length}</small></button>`).join('');
  }

  function renderGallery() {
    const visible = orbits.filter(o => o.N === filter);
    $('.nlab-orbit-grid').innerHTML = visible.length ? visible.map(o => `<button type="button" class="nlab-orbit-card ${orbit?.id === o.id ? 'is-active' : ''}" data-orbit="${escape(o.id)}" title="${escape(o.name)}"><span class="nlab-orbit-image">${o.thumbnail ? `<img src="${escape(initialUrl(o.thumbnail))}" alt="${escape(o.name)} — ${language === 'zh' ? '完整计算轨迹' : 'computed full trajectory'}" loading="lazy">` : `<span class="nlab-no-image">${language === 'zh' ? '轨道预览图片暂未上传，上传后将替代此位置' : 'Orbit preview not uploaded. The complete computed trajectory image will replace this space.'}</span>`}</span><span class="nlab-orbit-title">${escape(o.displayName || o.name)}</span><span class="nlab-orbit-meta">${o.relativePeriodic ? t('relativePeriodic') : o.period ? t('periodic') : t('finite')}<span>${o.relativePeriodic ? `Tᵣ ${fmt(o.recurrence_time || o.duration, 3)}` : o.period ? `T ${fmt(o.period, 3)}` : `t ${fmt(o.duration, 2)}`}</span></span></button>`).join('') : `<p class="nlab-empty">${t('empty')}</p>`;
  }

  function renderBodies() {
    const n = orbit?.N || 3;
    $('.nlab-body-tabs').innerHTML = Array.from({ length: n }, (_, i) => `<button type="button" data-body="${i}" class="${selected === i ? 'is-active' : ''}" style="--body-color:${colors[i % colors.length]}" aria-label="${t('body')} ${i + 1}" aria-pressed="${selected === i}">${i + 1}</button>`).join('');
    $('.nlab-selected-name').innerHTML = `<i style="background:${colors[selected % colors.length]}"></i>${t('body')} ${String(selected + 1).padStart(2, '0')}`;
  }

  function renderSource() {
    if (!orbit) return;
    const frameLabel = orbit.positions?.every(p => Math.abs(p[2]) < 1e-12) && orbit.velocities?.every(v => Math.abs(v[2]) < 1e-12) ? (language === 'zh' ? '平面运动 · 三维视角' : 'Planar dynamics · 3D view') : (language === 'zh' ? '三维空间运动' : 'Spatial dynamics');
    const relativeNote = orbit.relativePeriodic ? `<p>${t('relativePeriodic')} · Tᵣ = ${fmt(orbit.recurrence_time || orbit.duration, 4)}${Number.isFinite(orbit.relativeRotationAngle) ? ` · Δθ = ${fmt(orbit.relativeRotationAngle, 4)} rad` : ''}<br>${t('relativeNote')}</p>` : '';
    $('.nlab-source-content').innerHTML = `<p>${frameLabel}</p><p>${t('units')}<br>${t('softened')} ε = ${fmt(orbit.softening || 0, 3)}<br>${t('snapshot')}: ${fmt(referenceSpan, 4)}</p>${relativeNote}<p>${escape(orbit.source || '')}</p>${orbit.note ? `<p class="nlab-source-note">${escape(orbit.note)}</p>` : ''}${orbit.integrationNote ? `<p class="nlab-source-note">${escape(orbit.integrationNote)}</p>` : ''}`;
    $('.nlab-settings [name="dt"]').value = dt;
    $('.nlab-settings [name="duration"]').value = span;
    $$('.nlab-settings input,.nlab-settings button').forEach(el => el.disabled = referenceMode);
    $('[data-action="reference"]').classList.toggle('is-active', referenceMode);
    $('[data-action="reference"]').setAttribute('aria-pressed', String(referenceMode));
    $('[data-action="live"]').classList.toggle('is-active', !referenceMode);
    $('[data-action="live"]').setAttribute('aria-pressed', String(!referenceMode));
    $$('[data-method]').forEach(b => b.disabled = comparing || referenceMode);
    $('.nlab-comparison-note').textContent = t('sameStart') + (orbit.preferredPlayback === 'reference' ? ` · ${t('referenceHint')}` : '');
    paintStepControls();
  }

  function updatePlay() {
    const button = $('[data-action="play"]');
    const waiting=runtimeWaiting(),label=waiting?(computeEngine==='native'?(language==='zh'?'Numba 正在计算…':'Numba computing…'):(language==='zh'?'正在准备 Python…':'Preparing Python…')):t(running ? 'pause' : 'play');
    button.innerHTML = icon(waiting?'play':running ? 'pause' : 'play') + `<span>${label}</span>`;
    button.setAttribute('aria-label',label);
    button.disabled = pending||waiting;
  }
  function runtimeWaiting(){return externalCompute()&&!!stateA&&!referenceMode&&!runComplete()&&!pythonReady&&!pythonFailure;}

  function statusText() {
    if (pending) return t('preparing');
    if(externalCompute()&&!referenceMode&&pythonFailure)return computeEngine==='native'?`Python / Numba: ${pythonFailure}`:language==='zh'?'Python 计算未完成。可重启重试，或切换原 JavaScript 版。':'Python could not complete this run. Restart to retry, or select the previous JavaScript engine.';
    if(computeEngine==='native'&&runtimeWaiting())return language==='zh'?'本机原生 Python／Numba 正在计算…':'Computing with local native Python/Numba…';
    if(computeEngine==='python'&&runtimeWaiting())return language==='zh'
      ?(pythonStage==='loading-packages'?'正在加载 Python 数值库…':'正在准备 Python 计算环境…')
      :(pythonStage==='loading-packages'?'Loading Python numerical packages…':'Preparing the Python compute environment…');
    if (explicitStatus) return explicitStatus;
    if(!referenceMode&&((energyMonitorA?.max||0)>1||(comparing&&(energyMonitorB?.max||0)>1)))return language==='zh'?'结果不可靠：能量误差已超过初始能量尺度':'Unreliable result: energy error exceeds the initial energy scale';
    if (runComplete()) return t('completed');
    if (playback) return t(referenceMode ? 'referenceActive' : 'replay');
    return `${t('live')} · ${computeEngine==='native'?'Python / Numba':computeEngine==='python'?'Python':'JavaScript'} · ${comparing ? 'RK4 / KDK' : integratorName()}${stepMode!=='fixed'?' · '+stepName():''}`;
  }

  function runComplete(){return !!stateA&&(referenceMode?referenceTime>=referenceSpan:stateA.time>=span);}

  function updateReadouts() {
    $('.nlab-status').textContent = statusText();
    $('.nlab-loading').hidden=!(pending||runtimeWaiting());
    $('.nlab-loading [data-i18n="preparing"]').textContent=pending?t('preparing'):
      (language==='zh'?'正在加载 Python 计算环境；就绪后继续。首次加载需要下载 Python 和 NumPy。':'Loading the Python compute environment; playback continues when ready. First use downloads Python and NumPy.');
    if(!pending&&computeEngine==='native')$('.nlab-loading [data-i18n="preparing"]').textContent=language==='zh'?'本机原 Python／Numba 服务正在计算整段轨道，完成后开始播放。':'The local original Python/Numba service is computing the full trajectory. Playback starts when it is ready.';
    $('.nlab-scrub-note').textContent = t(referenceMode ? 'referenceScrubHint' : 'scrubHint');
    $('.nlab-status').classList.toggle('is-replay', playback);
    if (!stateA || !orbit) return;
    const d = diagnostics(stateA, orbit.softening || 0);
    const body = d.perBody[selected];
    if (!body) return;
    $('.nlab-kinetic').textContent = fmt(body.kinetic);
    $('.nlab-potential').textContent = fmt(body.potential);
    $('.nlab-total').textContent = fmt(body.total);
    $('.nlab-velocity').textContent = stateA.velocities[selected].map(n => fmt(n, 3)).join('  ');
    $('.nlab-force').textContent = body.force.map(n => fmt(n, 3)).join('  ');
    $('.nlab-current-time').textContent = fmt(stateA.time, 3);
    $('.nlab-end-time').textContent = fmt(referenceSpan, 3);
    $('.nlab-pane-time-a').textContent = `t = ${fmt(stateA.time, 3)}`;
    $('.nlab-pane-time-b').textContent = `t = ${fmt(stateB?.time ?? stateA.time, 3)}`;
    $('.nlab-scrubber').value = Math.min(1000, stateA.time / referenceSpan * 1000);
    $('.nlab-method-a').textContent = playback ? (language === 'zh' ? '参考轨迹' : 'REFERENCE') : comparing ? 'RK4' : integratorName();
    $('.nlab-pane-b .nlab-pane-label > span').textContent = playback ? (language === 'zh' ? '参考轨迹' : 'REFERENCE') : 'KDK';
    $('.nlab-inspector-title .nlab-kicker').textContent = `${t('inspector')}${comparing ? ' · RK4' : ''}`;
    $('.nlab-drift').textContent = ((d.total - baselineA) / energyScale).toExponential(2);
    $('.nlab-system-stat > span:first-child').textContent=language==='zh'?'当前能量误差（有符号）':'Current energy error (signed)';
    $('.nlab-drift-label').textContent = playback ? (language === 'zh' ? '参考轨迹' : 'REFERENCE') : comparing ? 'RK4' : integratorName();
    $('.nlab-compute-note').hidden = !computeLimited||runtimeWaiting()||!!pythonFailure;
    $('.nlab-compute-note').textContent = externalCompute()?(language==='zh'?'正在等待 Python 返回已接受状态；播放按已计算的结果推进。':'Waiting for accepted Python states; playback follows the available computed results.'):t('slow');
    paintStepControls();
    conservationPanel.update(stateA,comparing?stateB:null,{nameA:playback?t('replay'):comparing?'RK4':integratorName(),nameB:'KDK',isReference:playback});
    paintEnergySummary();
  }

  function resetEnergyMonitoring(){
    computeTimer.reset();
    pythonSeconds=0;
    energyMonitorA=createEnergyMonitor(stateA.time,baselineA,energyScale);
    energyMonitorB=createEnergyMonitor(stateB.time,baselineB,energyScale);
    energyEnvelope=createEnergyEnvelope();
  }
  function recordAcceptedEnergy(){
    const a=diagnostics(stateA,orbit.softening||0),b=comparing?diagnostics(stateB,orbit.softening||0):null;
    observeEnergy(energyMonitorA,stateA.time,a.total);
    if(b)observeEnergy(energyMonitorB,stateB.time,b.total);
    energyEnvelope.observe({time:stateA.time,a,b,dt:lastActualDt});
    sceneA?.recordAcceptedState(stateA);if(comparing)sceneB?.recordAcceptedState(stateB);
  }
  function paintEnergySummary(){
    const zh=language==='zh',host=$('.nlab-error-summary');
    if(!energyMonitorA)return;
    host.setAttribute('aria-label',zh?'本次积分的能量误差统计':'Energy error over the current run');
    if(playback){host.innerHTML=`<p>${zh?'参考回放仅展示存储的采样点，不代表逐积分步的误差峰值。':'Reference playback shows stored samples, not error peaks at every integration step.'}</p>`;return;}
    const monitors=comparing?[[energyMonitorA,'RK4'],[energyMonitorB,'KDK']]:[[energyMonitorA,integratorName()]];
    host.innerHTML=`<h3>${zh?'本次积分 · 能量误差':'This run · energy error'}</h3>${monitors.map(([m,name])=>`<div class="nlab-error-metrics"><span>${name}</span><div><small>${zh?'当前值（有符号）':'Current (signed)'}</small><strong>${m.current.toExponential(3)}</strong></div><div><small>${zh?'全程最大绝对值':'Maximum absolute error'}</small><strong>${m.max.toExponential(3)}</strong><small>t = ${fmt(m.maxTime,4)}</small></div><div><small>${zh?'时间加权 RMS':'Time-weighted RMS'}</small><strong>${energyRms(m).toExponential(3)}</strong></div></div>`).join('')}<p>${zh?'每个接受步都参与统计；RMS 按物理时间加权，基准为本次积分起点，归一化尺度为 K₀ + |U₀|。当前误差回到零，不代表途中没有偏离。上方曲线保留刷新间隔内的能量极值，显示最近一段；此处统计覆盖本次完整积分。':'Every accepted step is measured. RMS is weighted by physical time; errors use this run’s starting state and scale K₀ + |U₀|. Returning to zero does not erase earlier deviations. The chart retains energy extrema between refreshes over a recent window; these statistics cover the entire current run.'}</p>`;
  }

  function addSample() {
    if (!stateA || !orbit) return;
    const a = diagnostics(stateA, orbit.softening || 0);
    const b = comparing && stateB ? diagnostics(stateB, orbit.softening || 0) : null;
    const sample={time:stateA.time,a,b,dt:playback?null:(lastActualDt||null)};
    for(const entry of [...energyEnvelope.flush(),sample]){
      if(history.length&&history.at(-1).time===entry.time)history[history.length-1]=entry;
      else if(!history.length||entry.time>history.at(-1).time)history.push(entry);
    }
    if(history.length>420)history.splice(0,history.length-420);
  }

  function reset(preservePlay = true) {
    if (!orbit) return;
    if(stepMode!=='work_step')dt=Math.min(dt,span/100);
    $('.nlab-settings [name=dt]').value=dt;$('.nlab-settings [name=duration]').value=span;
    $('.nlab-work-settings [name=factor]').value=workFactor;$('.nlab-work-settings [name=maxPower]').value=workMaxPower;$('.nlab-work-settings [name=threshold]').value=workThreshold;
    stateA = createState(orbit); stateB = createState(orbit);
    if(referenceMode && frames.length){
      const first=frames[0];
      stateA.positions=clone(first.positions);stateA.velocities=clone(first.velocities);stateA.time=first.time;
      stateB=clone(stateA);
    }
    const d = diagnostics(stateA, orbit.softening || 0);
    baselineA = d.total; baselineB = d.total;
    energyScale = Math.max(Math.abs(d.total), d.kinetic + Math.abs(d.potential), 1e-12);
    resetEnergyMonitoring();
    history = []; accumulator = 0; lastSample = 0; playback = referenceMode; referenceTime = 0; explicitStatus = ''; computeLimited = false;
    resetController();conservationPanel.reset(stateA,orbit.softening||0);
    if (!preservePlay) running = true;
    sceneA?.setOrbit(orbit, frames, pathFrames); sceneB?.setOrbit(orbit, frames, pathFrames);
    addSample(); renderScenes(); updatePlay(); updateReadouts(); drawChart();
  }

  function ensureScenes() {
    if (!sceneA) sceneA = new OrbitScene($('.nlab-scene-a'), { interactive: true, cameraMotion:11.2, acceptedTrailSampling:true, onSelect: selectBody });
    if (comparing && !sceneB) {
      sceneB = new OrbitScene($('.nlab-scene-b'), { interactive: true, cameraMotion:11.2, acceptedTrailSampling:true, onSelect: selectBody });
      if (orbit) sceneB.setOrbit(orbit, frames, pathFrames);
    }
    cameraControls.update(0);
    for(const scene of [sceneA,sceneB].filter(Boolean))scene.renderer.domElement.setAttribute('aria-describedby','nlab-camera-hint');
  }

  function renderScenes() {
    if (!stateA) return;
    // Scientific results stay unchanged; do not upload unrepresentable float32 geometry.
    const displayable=[stateA,...(comparing&&stateB?[stateB]:[])].every(s=>s.positions.every(p=>p.every(x=>Number.isFinite(x)&&Math.abs(x)<1e30)));
    $('.nlab-stage-grid').classList.toggle('is-out-of-range',!displayable);
    $('.nlab-result-warning').hidden=displayable;
    if(!displayable)return;
    const options = { vectors, selected, trail: trails, softening: orbit?.softening || 0 };
    sceneA?.update(stateA, options);
    if (comparing && stateB && sceneB) {
      sceneB.setPresentationCamera({position:sceneA.camera.position.toArray(),target:sceneA.look.toArray()});
      sceneB.update(stateB, options);
    }
  }

  function selectBody(index) {
    if (!Number.isInteger(index) || index < 0 || index >= (orbit?.N || 0)) return;
    selected = index;
    renderBodies(); updateReadouts(); drawChart(); renderScenes();
  }

  async function getReference(nextOrbit) {
    if (cache.has(nextOrbit.id)) return cache.get(nextOrbit.id);
    let result;
    if (nextOrbit.trajectory) {
      const response = await fetch(initialUrl(nextOrbit.trajectory));
      if (!response.ok) throw new Error(`Trajectory HTTP ${response.status}`);
      result = await response.json();
    } else {
      await new Promise(resolve => setTimeout(resolve, 0));
      const options={ samples: 800, steps: Math.min(100000, Math.ceil((nextOrbit.duration || nextOrbit.period || 12) / nextOrbit.dt)), method: 'rk4' };
      result = externalCompute()?await activeClient().sample(nextOrbit,options):sampleOrbit(nextOrbit,options);
      if (result.complete === false) throw new Error(result.error || 'Reference integration incomplete');
    }
    if(nextOrbit.displayTrajectory){const display=await fetch(initialUrl(nextOrbit.displayTrajectory));if(display.ok){const data=await display.json();if(Array.isArray(data.frames)&&data.frames.length>=2)result.displayFrames=data.frames;}}
    if (!Array.isArray(result.frames) || result.frames.length < 2 || !result.frames[0].positions || !result.frames[0].velocities) throw new Error('Invalid reference trajectory');
    cache.set(nextOrbit.id, result);
    return result;
  }

  async function loadOrbit(nextOrbit) {
    if (!nextOrbit) return;
    const token = ++loadToken;
    ++pythonEpoch;pythonClient.cancel();nativeClient.cancel();pythonFrames=[];pythonReady=false;pythonBusy=false;
    pending = true; explicitStatus = ''; $('.nlab-loading').hidden = false;
    $('.nlab-orbit-name').textContent = nextOrbit.name;
    updatePlay(); updateReadouts();
    try {
      const reference = await getReference(nextOrbit);
      if (disposed || token !== loadToken) return;
      orbit = nextOrbit; frames = reference.frames; pathFrames=reference.displayFrames||frames;
      referenceSpan = frames[frames.length - 1].time || nextOrbit.period || nextOrbit.duration || 12;
      span = referenceSpan;
      dt = Math.max(1e-8, Math.min(nextOrbit.dt || .001, span / 100));
      playbackStepDt = dt; // Orbit-default playback calibration, independent of the editable dt upper limit.
      referenceMode = nextOrbit.preferredPlayback === 'reference' && !comparing;
      filter = nextOrbit.N; selected = 0;
      ensureScenes(); reset(false);
      renderBodies(); renderSource(); renderCategories(); renderGallery();
    } catch (error) {
      if(disposed||token!==loadToken)return;
      console.error('Orbit preparation failed', error);
      explicitStatus = computeEngine==='native'?error.message:t('loadingError');
      if(externalCompute()){pythonFailure=error.message;running=false;}
      $('.nlab-orbit-name').textContent = orbit?.name || '—';
    } finally {
      if (token === loadToken) {
        pending = false; $('.nlab-loading').hidden = true; updatePlay(); updateReadouts();
      }
    }
  }

  function scrub(value) {
    if (!frames.length || !orbit) return;
    running = false; playback = true; explicitStatus = ''; accumulator = 0;
    const frame = frames[Math.round((frames.length - 1) * value / 1000)];
    stateA = { positions: clone(frame.positions), velocities: clone(frame.velocities), masses: [...(orbit.masses || Array(orbit.N).fill(1))], time: frame.time };
    stateB = clone(stateA);
    referenceTime = frame.time;
    const d = diagnostics(stateA, orbit.softening || 0);
    baselineA = d.total; baselineB = d.total;
    energyScale = Math.max(Math.abs(d.total), d.kinetic + Math.abs(d.potential), 1e-12);
    resetEnergyMonitoring();
    history = []; addSample();
    resetController();conservationPanel.reset(stateA,orbit.softening||0);
    // Reset the trail buffer before displaying a nonconsecutive sample.
    sceneA?.setOrbit(orbit, frames, pathFrames); sceneB?.setOrbit(orbit, frames, pathFrames);
    renderScenes(); updatePlay(); updateReadouts(); drawChart();
  }

  function setCompare(value) {
    comparing = value;
    if (comparing) { referenceMode = false;stepMode='fixed'; }
    $('.nlab-pane-b').hidden = !comparing;
    $('.nlab-stage-grid').classList.toggle('is-comparing', comparing);
    $('.nlab-comparison-note').hidden = !comparing;
    $('.nlab-comparison-note').textContent = t('sameStart') + (orbit?.preferredPlayback === 'reference' ? ` · ${t('referenceHint')}` : '');
    $('[data-action="compare"]').classList.toggle('is-active', comparing);
    $('[data-action="compare"]').setAttribute('aria-pressed', String(comparing));
    $$('[data-method]').forEach(b => b.disabled = comparing);
    ensureScenes();
    if (comparing) setPlot('error');
    reset();
    renderSource();
    requestAnimationFrame(() => { sceneA?.resize(); sceneB?.resize(); });
  }

  function setPlot(value) {
    plotMode = value;
    $$('[data-plot]').forEach(b => b.classList.toggle('is-active', b.dataset.plot === value));
    drawChart();
  }

  function drawChart() {
    if (!opened || !chartContext) return;
    const bounds = chart.getBoundingClientRect();
    const w = Math.max(260, bounds.width), h = Math.max(120, bounds.height), ratio = Math.min(window.devicePixelRatio || 1, 2);
    if (chart.width !== Math.round(w * ratio) || chart.height !== Math.round(h * ratio)) { chart.width = Math.round(w * ratio); chart.height = Math.round(h * ratio); }
    const ctx = chartContext; ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.clearRect(0, 0, w, h);
    const withStep=stepMode!=='fixed'&&!playback&&!comparing;
    const stepColor='#91d7bb';
    const stepValues=history.map(s=>s.dt>0?s.dt/dt:null);
    $('[data-plot="system"]').textContent=withStep?(language==='zh'?'系统能量与步长':'Energy & time step'):t('energy');
    chart.setAttribute('aria-label',withStep?(language==='zh'?'能量与实际接受步长随模拟时间变化，共用横轴；步长使用右侧对数刻度':'Energy and accepted time step versus simulation time; time step uses the right logarithmic axis'):t('chartDescription'));
    const series = plotMode === 'error' ? [{ label: playback ? (language === 'zh' ? '参考轨迹' : 'Reference') : comparing ? 'RK4' : integratorName(), color: colors[0], values: history.map(s => (s.a.total - baselineA) / energyScale) }, ...(comparing ? [{ label: playback ? (language === 'zh' ? '参考轨迹' : 'Reference') : 'KDK', color: colors[1], values: history.map(s => s.b ? (s.b.total - baselineB) / energyScale : 0) }] : [])] : ['kinetic', 'potential', 'total'].map((key, i) => ({ label: `${comparing && !playback ? 'RK4 · ' : ''}${t(key)}`, color: [colors[0], colors[1], '#c8cbd3'][i], values: history.map(s => plotMode === 'body' ? s.a.perBody[selected]?.[key] ?? 0 : s.a[key]) }));
    $('.nlab-chart-legend').innerHTML = series.map(s => `<span><i style="background:${s.color}"></i>${s.label}</span>`).join('');
    if(withStep)$('.nlab-chart-legend').insertAdjacentHTML('beforeend',`<span><i style="background:${stepColor}"></i>${language==='zh'?'右轴：实际步长 dt / dt₀（对数）':'Right axis: accepted dt / dt₀ (log)'}</span>`);
    $('.nlab-chart-units').textContent = plotMode === 'error' ? t('normalized') : (language === 'zh' ? '能量 / 模拟单位' : 'Energy / simulation units');
    $('.nlab-chart-empty').hidden = history.length > 1;
    let values = series.flatMap(s => s.values).filter(Number.isFinite);
    if (!values.length) values = [0];
    let lo = Math.min(...values), hi = Math.max(...values);
    let pad = (hi - lo) * .15;
    if (pad < 1e-14) pad = Math.max(Math.abs(hi) * .02, plotMode === 'error' ? 1e-9 : .1);
    lo -= pad; hi += pad;
    const left = 60, top = withStep?20:8, bottom = h - 23, right = w - (withStep?58:12);
    const maxTime = history[history.length - 1]?.time ?? 1, minTime = history[0]?.time ?? 0;
    ctx.font = '11px Manrope, sans-serif';
    ctx.fillStyle = '#778397'; ctx.strokeStyle = 'rgba(160,180,205,.10)'; ctx.lineWidth = 1;
    for (let i = 0; i <= 2; i++) {
      const y = top + i * (bottom - top) / 2, value = hi - i * (hi - lo) / 2;
      ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke();
      ctx.textAlign = 'right'; ctx.fillText(plotMode === 'error' ? value.toExponential(1) : fmt(value, 2), left - 9, y + 3);
    }
    ctx.textAlign = 'left'; ctx.fillText(fmt(minTime, 2), left, h - 5);
    ctx.textAlign = 'right'; ctx.fillText(`${fmt(maxTime, 2)}  t`, right, h - 5);
    for (const s of series) {
      ctx.strokeStyle = s.color; ctx.lineWidth = 1.55; ctx.beginPath();
      s.values.forEach((value, i) => {
        const x = left + ((history[i].time - minTime) / Math.max(maxTime - minTime, 1e-12)) * (right - left);
        const y = top + (hi - value) / (hi - lo) * (bottom - top);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
    if(withStep){
      const valid=stepValues.filter(v=>Number.isFinite(v)&&v>0),lowPower=Math.min(-1,Math.floor(Math.log10(Math.min(1,...valid))));
      ctx.strokeStyle=stepColor;ctx.fillStyle=stepColor;ctx.lineWidth=1.5;ctx.setLineDash([5,3]);
      ctx.beginPath();let lastY=null;
      for(let i=0;i<history.length;i++){
        const value=stepValues[i];if(!(value>0)){lastY=null;continue;}
        const x=left+(history[i].time-minTime)/Math.max(maxTime-minTime,1e-12)*(right-left),y=top+Math.log10(value)/lowPower*(bottom-top);
        if(lastY===null)ctx.moveTo(x,y);else{ctx.lineTo(x,lastY);ctx.lineTo(x,y);}lastY=y;
      }
      ctx.stroke();ctx.setLineDash([]);ctx.textAlign='left';
      const spacing=Math.max(1,Math.ceil(-lowPower/4));
      for(let power=0;power>=lowPower;power-=spacing){const y=top+power/lowPower*(bottom-top);ctx.fillText(power===0?'1×':`1e${power}×`,right+7,y+3);}
      ctx.textAlign='right';ctx.fillText('dt / dt₀',w-3,11);
    }
  }

  function animate(now) {
    if (disposed) return;
    frameHandle = requestAnimationFrame(animate);
    const elapsed = Math.min((now - previousTime) / 1000 || 0, .08); previousTime = now;
    if (!opened || document.hidden || pending || !stateA || !orbit) return;
    cameraControls.update(elapsed);
    if (running && referenceMode) {
      referenceTime = Math.min(referenceSpan, referenceTime + elapsed * referenceSpan / 20 * speed);
      const reference = frames[Math.min(frames.length - 1, Math.round(referenceTime / referenceSpan * (frames.length - 1)))];
      for(const frame of frames){if(frame.time>stateA.time&&frame.time<=reference.time)sceneA?.recordAcceptedState(frame);}
      stateA.positions = reference.positions; stateA.velocities = reference.velocities; stateA.time = reference.time;
      computeLimited = false;
      if (referenceTime >= referenceSpan) { running = false; updatePlay(); }
      if (now - lastSample > 90) { addSample(); drawChart(); lastSample = now; }
    } else if (running && externalCompute()) {
      // In-flight probes may finish during a pause; publish their metadata only
      // when playback resumes, just like buffered accepted physical states.
      if(pythonProgress){adaptiveResult=pythonProgress.result;adaptiveController=pythonProgress.controller;pythonSeconds=pythonProgress.computeSeconds;pythonProgress=null;}
      if(pythonReady)accumulator+=elapsed*(referenceSpan/20)*speed;
      else accumulator=0;
      const deadline=performance.now()+6;
      while(accumulator>0&&pythonFrames.length&&performance.now()<deadline){
        const frame=pythonFrames.shift();
        stateA=frame.stateA;if(comparing)stateB=frame.stateB;
        const changed=lastActualDt>0&&Math.abs(frame.dt-lastActualDt)>lastActualDt*1e-7;
        adaptiveResult=frame.result;lastActualDt=frame.dt;
        if(frame.controller)adaptiveController=frame.controller;
        if(Number.isFinite(frame.computeSeconds))pythonSeconds=frame.computeSeconds;
        recordAcceptedEnergy();
        if(changed&&stepMode!=='fixed')addSample();
        accumulator-=stepMode!=='fixed'&&followStepSpeed?playbackStepDt:frame.dt;
      }
      computeLimited=pythonReady&&accumulator>0&&stateA.time<span&&!pythonFrames.length;
      if(computeLimited)accumulator=Math.min(accumulator,Math.max(stepMode!=='fixed'&&followStepSpeed?playbackStepDt:dt,(referenceSpan/20)*speed*.1));
      if(stateA.time>=span){running=false;updatePlay();}
      else if(pythonFailure&&!pythonFrames.length){running=false;updatePlay();console.warn('Python integration stopped',pythonFailure);}
      else if(running)requestPythonBatch();
      if(now-lastSample>90||!running){addSample();drawChart();lastSample=now;}
    } else if (running && stepMode!=='fixed') {
      // Wall-clock credit controls display speed only. The controller always sees
      // the fixed physical horizon and never a changing per-frame target time.
      accumulator+=elapsed*(referenceSpan/20)*speed;
      const deadline=performance.now()+6;let operations=0;
      computeLimited=false;
      try{
        if(!adaptiveController)resetController();
        while(accumulator>0&&stateA.time<span&&operations<4096&&performance.now()<deadline){
          adaptiveResult=computeTimer.measure(()=>advanceAdaptive(adaptiveController,stateA,{workBudget:16}));
          operations+=adaptiveResult.operations;
          if(adaptiveResult.accepted){
            accumulator-=followStepSpeed?playbackStepDt:adaptiveResult.dt;
            const changed=lastActualDt>0&&Math.abs(adaptiveResult.dt-lastActualDt)>lastActualDt*1e-7;
            lastActualDt=adaptiveResult.dt;
            recordAcceptedEnergy();
            if(changed)addSample();
          }
          if(adaptiveResult.done)break;
        }
        computeLimited=accumulator>0&&stateA.time<span&&(operations>=4096||performance.now()>=deadline);
        if(computeLimited)accumulator=Math.min(accumulator,Math.max(followStepSpeed?playbackStepDt:dt,(referenceSpan/20)*speed*.1));
        if(stateA.time>=span){running=false;updatePlay();}
      }catch(error){running=false;accumulator=0;explicitStatus=t('numericalStop');updatePlay();console.warn('Adaptive integration stopped',error);}
      if(now-lastSample>90||!running){addSample();drawChart();lastSample=now;}
    } else if (running) {
      accumulator += elapsed * (referenceSpan / 20) * speed;
      const requested = Math.floor(accumulator / dt), count = Math.min(requested, comparing ? 320 : 480);
      computeLimited = requested > count;
      if (computeLimited) accumulator = Math.min(accumulator, dt * count);
      // step replaces its arrays atomically, so shallow checkpoints retain the
      // last displayed state without copying every numerical substep.
      let checkpointA = { ...stateA }, checkpointB = stateB ? { ...stateB } : null;
      const fixedDeadline=performance.now()+6;
      try {
        for (let i = 0; i < count && stateA.time < span; i++) {
          if(i>0&&performance.now()>=fixedDeadline){computeLimited=true;break;}
          checkpointA={...stateA};checkpointB=stateB?{...stateB}:null;
          const remaining=span-stateA.time,h=Math.min(dt,remaining);
          computeTimer.measure(()=>{step(stateA, h, comparing ? 'rk4' : method, orbit.softening || 0);
            if (comparing) step(stateB, h, 'kdk', orbit.softening || 0);});
          if(h===remaining){stateA.time=span;if(comparing)stateB.time=span;}
          lastActualDt=h;
          recordAcceptedEnergy();
          accumulator -= h;
        }
        if (!Number.isFinite(stateA.positions[0][0])) throw new Error('Nonfinite integration');
        if (stateA.time >= span) { running = false; updatePlay(); }
      } catch (error) {
        stateA = checkpointA; stateB = checkpointB;
        running = false; accumulator = 0; explicitStatus = t('numericalStop'); updatePlay();
      }
      if (now - lastSample > 90 || !running) { addSample(); drawChart(); lastSample = now; }
    }
    renderScenes();
    if (now - lastUI > 80) { updateReadouts(); lastUI = now; }
  }

  function showGallery(show) {
    $('.nlab-gallery').hidden = !show;
    $('.nlab-gallery-scrim').hidden = !show;
    container.classList.toggle('is-gallery-open', show);
    $('.nlab-header').inert = show;
    $('.nlab-workspace').inert = show;
    if (show) { renderCategories(); renderGallery(); $('[data-action="gallery-close"]').focus(); }
    else $('[data-action="atlas"]').focus();
  }

  function makeRandom(seed) {
    const n = filter, positions = [], velocities = [];
    let a = seed >>> 0;
    const random = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let q = Math.imul(a ^ a >>> 15, 1 | a); q = q + Math.imul(q ^ q >>> 7, 61 | q) ^ q; return ((q ^ q >>> 14) >>> 0) / 4294967296; };
    for (let i = 0; i < n; i++) {
      let p;
      for (let tries = 0; tries < 100; tries++) { p = Array.from({ length: 3 }, () => (random() - .5) * 3); if (positions.every(q => Math.hypot(...q.map((v, k) => v - p[k])) > .4)) break; }
      positions.push(p); velocities.push(Array.from({ length: 3 }, () => (random() - .5) * .7));
    }
    for (const array of [positions, velocities]) for (let k = 0; k < 3; k++) { const mean = array.reduce((sum, p) => sum + p[k], 0) / n; array.forEach(p => p[k] -= mean); }
    return { id: `random-${n}-${seed}`, name: `${t('randomName')} · ${n} · ${seed}`, N: n, positions, velocities, masses: Array(n).fill(1), dt: .001, duration: 12, period: null, softening: .08, source: `Deterministic Mulberry32 seed ${seed}. Center-of-mass position and velocity removed.`, note: 'Softened gravity (ε = 0.08). This is a random initial condition, not a periodic solution.' };
  }

  function exportCSV() {
    if (!history.length) return;
    const lines = ['time,kinetic,potential,total,normalized_energy_error,comparison_total,comparison_normalized_error,accepted_dt,dt_over_base_dt', ...history.map(s => [s.time, s.a.kinetic, s.a.potential, s.a.total, (s.a.total - baselineA) / energyScale, s.b?.total ?? '', s.b ? (s.b.total - baselineB) / energyScale : '', s.dt??'',s.dt>0?s.dt/dt:''].join(','))];
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = `${orbit.id}-${playback ? 'reference' : comparing ? 'rk4-kdk' : method}-energy.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  listen(container, 'click', event => {
    const button = event.target.closest('button'); if (!button) return;
    if(button.dataset.engine){
      if(computeEngine!==button.dataset.engine){
        if(button.dataset.engine==='native'&&!nativeAvailable)return;
        computeEngine=button.dataset.engine;if(computeEngine==='native'&&comparing)setCompare(false);else reset();
      }
      return;
    }
    if (button.dataset.body !== undefined) return selectBody(Number(button.dataset.body));
    if (button.dataset.n) { filter = Number(button.dataset.n); renderCategories(); renderGallery(); return; }
    if (button.dataset.orbit) { showGallery(false); loadOrbit(orbits.find(o => o.id === button.dataset.orbit)); return; }
    if (button.dataset.plot) return setPlot(button.dataset.plot);
    if(button.dataset.stepMode){
      if(comparing)setCompare(false);
      referenceMode=false;stepMode=button.dataset.stepMode;
      if(stepMode==='work_step'&&!workExplanationOpened){$('.nlab-adaptive-about').open=true;workExplanationOpened=true;}
      reset();renderSource();return;
    }
    if (button.dataset.method) { method = button.dataset.method; $$('[data-method]').forEach(b => b.classList.toggle('is-active', b.dataset.method === method)); reset(); return; }
    switch (button.dataset.action) {
      case 'close': close(); break;
      case 'atlas': showGallery(true); break;
      case 'gallery-close': showGallery(false); break;
      case 'play':
        if (!stateA || pending) break;
        if (runComplete()) reset();
        running = !running; playback = referenceMode; explicitStatus = ''; accumulator = 0; updatePlay(); updateReadouts(); break;
      case 'reset': reset(); break;
      case 'reset-view': cameraControls.reset(); break;
      case 'compare': setCompare(!comparing); break;
      case 'reference':
        if (comparing) setCompare(false);
        referenceMode = true; reset(false); renderSource(); break;
      case 'live':
        referenceMode = false; reset(); renderSource(); break;
      case 'export': exportCSV(); break;
    }
  });
  listen($('.nlab-gallery-scrim'), 'click', () => showGallery(false));
  listen($('.nlab-speed-range'), 'input', event => { const value=Number(event.target.value);speed=Number.isFinite(value)?Math.max(1,Math.min(5,value)):3;paintMotionControls(); });
  listen($('.nlab-follow-step'), 'change', event => {followStepSpeed=event.target.checked;accumulator=0;paintStepControls();});
  listen($('.nlab-vector-toggle'), 'change', event => { vectors = event.target.checked; renderScenes(); });
  listen($('.nlab-trail-toggle'), 'change', event => { trails = event.target.checked; renderScenes(); });
  listen($('.nlab-scrubber'), 'input', event => scrub(Number(event.target.value)));
  listen($('.nlab-work-settings'), 'input',()=>{workConfigError=false;$('.nlab-work-error').hidden=true;paintStepControls();});
  listen($('.nlab-settings'),'input',()=>{workConfigError=false;paintStepControls();});
  function applyAllSettings(event){
    event.preventDefault();
    if(pending||referenceMode||!stateA)return;
    const base=$('.nlab-settings'),work=$('.nlab-work-settings');
    if(!base.reportValidity()||(stepMode==='work_step'&&!work.reportValidity()))return;
    const nextDt=Number(base.elements.dt.value),nextSpan=Number(base.elements.duration.value);
    if(!(Number.isFinite(nextDt)&&nextDt>0&&(stepMode==='work_step'||nextDt<=nextSpan/100)&&nextSpan>=.1&&nextSpan<=500)){explicitStatus=t('settingsError');updateReadouts();return;}
    let factor=workFactor,maxPower=workMaxPower,threshold=workThreshold;
    if(stepMode==='work_step'){
      factor=Number(work.elements.factor.value);maxPower=Number(work.elements.maxPower.value);threshold=Number(work.elements.threshold.value);
      try{createAdaptiveController(createState(orbit),{mode:'work_step',variant:'predicted',method,baseDt:nextDt,factor,maxPower,threshold,softening:orbit.softening||0,endTime:nextSpan});}
      catch{workConfigError=true;paintStepControls();return;}
    }
    dt=nextDt;span=nextSpan;workFactor=factor;workMaxPower=maxPower;workThreshold=threshold;workConfigError=false;
    reset();renderSource();
  }
  listen($('.nlab-work-settings'),'submit',applyAllSettings);
  listen($('.nlab-settings'),'submit',applyAllSettings);
  listen($('.nlab-random-form'), 'submit', event => {
    event.preventDefault();if(computeEngine==='native')return;
    const seed = Number(event.currentTarget.elements.seed.value) >>> 0;
    showGallery(false); loadOrbit(makeRandom(seed));
  });
  listen(document, 'keydown', event => {
    if (!opened) return;
    if (event.key === 'Escape') { event.preventDefault(); if (!$('.nlab-gallery').hidden) showGallery(false); else close(); }
    if (event.key === 'Tab') {
      const root = $('.nlab-gallery').hidden ? container : $('.nlab-gallery');
      const available = Array.from(root.querySelectorAll('button,input,select,summary,a[href]')).filter(el => !el.disabled && el.getClientRects().length);
      const first = available[0], last = available[available.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
  });
  const resizeObserver = new ResizeObserver(() => { sceneA?.resize(); sceneB?.resize(); drawChart(); });
  resizeObserver.observe(container);

  async function open(orbitId) {
    if (disposed) return;
    if (!opened) {
      lastFocused = document.activeElement; bodyOverflow = document.body.style.overflow;
      for (const sibling of document.body.children) {
        if (sibling === container || sibling.contains(container)) continue;
        backgroundInert.set(sibling, sibling.inert); sibling.inert = true;
      }
    }
    opened = true; container.hidden = false; document.body.style.overflow = 'hidden';
    container.classList.add('is-open'); previousTime = performance.now();
    $('[data-action="close"]').focus();
    ensureScenes();
    if (!orbit || (orbitId && orbit.id !== orbitId)) await loadOrbit(orbits.find(o => o.id === orbitId) || orbits.find(o => o.id === 'figure-eight') || orbits[0]);
    sceneA?.resize(); sceneB?.resize(); drawChart();
  }

  function close() {
    if (!opened) return;
    cameraControls.suspend();
    if (!$('.nlab-gallery').hidden) showGallery(false);
    opened = false; container.hidden = true; container.classList.remove('is-open');
    document.body.style.overflow = bodyOverflow;
    for (const [element, wasInert] of backgroundInert) element.inert = wasInert;
    backgroundInert.clear();
    lastFocused?.focus?.(); onClose();
  }

  translate();
  frameHandle = requestAnimationFrame(animate);
  return {
    open, close,
    setLanguage(next) { language = next === 'zh' ? 'zh' : 'en'; translate(); },
    dispose() { if (opened) close(); disposed = true; ++loadToken;++pythonEpoch;pythonClient.dispose();nativeClient.dispose(); cancelAnimationFrame(frameHandle); resizeObserver.disconnect(); cameraControls.dispose();conservationPanel.dispose();adaptiveController=null; cleanups.forEach(fn => fn()); sceneA?.dispose(); sceneB?.dispose(); container.innerHTML = ''; },
  };
}
