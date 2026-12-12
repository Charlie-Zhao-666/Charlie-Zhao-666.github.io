import * as THREE from '../vendor/three.module.js';
import { paintLabLanguage } from './lab-language.js';
import { createLabTutorial } from './lab-tutorial.js?v=20261111lab2';
import { SPH_TUTORIAL_GROUPS, SPH_TUTORIAL_STEPS, createSphRunPolicy, isSphFeatureAvailable } from './sph-tutorial.js?v=20261111mass';
import { SPH_RESOLUTIONS } from './sph-physics.js?v=20261111mass';
import { createSphSections } from './sph-sections.js?v=20261111mass';
import { SphTimeline } from './sph-timeline.js?v=20261111mass';

// Shares the N-body lab's quiet, instrument-like visual system. All displayed
// particles and curves come from the SPH worker or a documented source snapshot.
const TEXT = {
  en: {
    title: 'Superbubble laboratory', back: 'Back / Exit Lab', live: 'Live SPH', reference: 'Supernova snapshot',
    heading: 'Gas evolution',
    resolution: 'SPH resolution', low: 'Low', standard: 'Standard', high: 'High',
    resolutionNote: 'Changing resolution starts a new run. More particles sample the gas more finely and take longer to evolve.',
    initialSpacing: 'Initial lattice spacing', particleUnit: 'particles',
    sectionsHint: 'Once this 3D run finishes, the cross-section follows the selected time.',
    recorded: 'Recorded time', latest: 'Go to latest', restart: 'Restart run', historyPaused: 'Viewing recorded frame', replaying: 'Playing recorded frames', playHistory: 'Play from here',
    timeHint: 'Drag to a computed time. Arrow keys move one saved frame.', chartHint: 'Select a time on the graph to inspect the gas.',
    example: 'Explore an example', exampleNote: 'Examples start from the same gas at a given dimension.', wind: 'Steady stellar wind', windDetail: 'The star continuously supplies mass and thermalized wind power.', windMass: 'Wind mass added', windRate: 'Wind mass-loss rate', windSpeed: 'Wind speed', sourceRadius: 'Injection radius', windSource: 'Central star (position marker)', windNotes: 'The browser model mixes wind mass into central parcels each step. It thermalizes the wind’s kinetic power (½ Ṁv²) inside this region. The free wind and its termination shock are unresolved.', snNotes: 'Each supernova deposits thermal energy in central gas parcels. Their masses stay fixed.', browserWind: 'Browser wind model · adapted from the Python SPH solver',
    singleAdiabatic: 'Single supernova · adiabatic', repeatedAdiabatic: 'Repeated supernovae · adiabatic', repeatedCooling: 'Repeated supernovae · cooling', repeatedDiffusion: 'Repeated supernovae · cooling + diffusion', custom: 'Custom configuration',
    singleDetail: 'One energy injection at t = 0; no radiative cooling or thermal diffusion.',
    repeatedDetail: 'Energy is injected every 0.05 Myr; no radiative cooling or thermal diffusion.',
    coolingDetail: 'Repeated injections with radiative cooling; no thermal diffusion.',
    diffusionDetail: 'Repeated injections with radiative cooling and phenomenological heat diffusion.',
    dimensional: 'Model dimension', dimensionHint: 'Changing dimension starts a new model.',
    temperature: 'Temperature', density: 'Number density n', color: 'Colour by', logarithmic: 'Logarithmic · current range',
    pause: 'Pause', resume: 'Play', replay: 'Play again', retry: 'Retry', preparing: 'Preparing particles…', running: 'Live integration', paused: 'Paused', finished: 'Run complete',
    time: 'Time', particles: 'Particles', events: 'Supernovae', step: 'Last time step', steps: 'Steps',
    viewHint: 'Drag to rotate · scroll / pinch to zoom · select a particle', keyboardHint: 'Arrow keys rotate. + / − zoom. [ / ] select particles.',
    resetView: 'Reset view', particle: 'Particle', previous: 'Previous particle', next: 'Next particle', selected: 'Particle inspector',
    position: 'Position', velocity: 'Velocity', speed: 'Speed', thermal: 'Thermal', kinetic: 'Kinetic', radiated: 'Radiated', injected: 'Injected',
    energy: 'Energy budget', residual: 'Energy balance residual', residualHint: 'Includes injected and radiated energy. A small residual does not establish convergence.',
    hotRadius: 'Hot-gas radius', radiusHint: 'Maximum radius of particles above the solver’s hot-gas threshold.',
    physics: 'Physics controls', cooling: 'Radiative cooling', diffusion: 'Thermal diffusion', resetNote: 'Switching starts a fresh run.',
    model: 'Model & limitations', periodic: 'Periodic box', slab: '2D is a 100 pc thick planar layer.',
    explanation: 'Pressure moves the gas. Cooling radiates energy; diffusion transfers heat between neighbours.',
    limitations: 'Fixed smoothing length, periodic boundaries and approximate cooling limit the detail. Diffusion uses a numerical coefficient. Interpreting fine structure requires a resolution study.',
    boundary: 'The disturbance has reached the periodic boundary. Interpret later evolution with caution: material can interact with its periodic images.',
    sourceBoundary: 'This source snapshot already has a boundary warning. The visible structure may be affected by periodic images.',
    source: 'Original Python supernova model · solver.py', sourceNote: 'Saved frame from the original Python supernova run, shown at its original particle count.',
    sourceLoading: 'Loading source snapshot…', noTimeline: 'One saved state — no time series is available.',
    grid: 'Box', smoothing: 'Smoothing length', initialDensity: 'Initial number density', initialTemperature: 'Initial temperature',
    interval: 'Injection interval', injectionEnergy: 'Energy per event', end: 'Run length', on: 'On', off: 'Off',
    error: 'The model could not be loaded.', computed: 'Calculated time only · computation speed depends on this device.',
    chart: 'Thermal, kinetic and radiated energy versus simulation time', point: 'Particle positions in parsecs',
    referenceDetails: 'Saved source run', countNote: 'Low particle count for interactive use', boundaryReached: 'Boundary reached', units: 'pc · Myr · km s⁻¹ · K · erg',
    noWebGL: '3D rendering is unavailable on this device. The live calculation and particle readouts still work. Camera keyboard controls remain available.',
  },
  zh: {
    title: '星风泡模拟实验室', back: '返回上一页', live: '实时 SPH', reference: '超新星快照',
    heading: '气体演化',
    resolution: 'SPH 分辨率', low: '低', standard: '标准', high: '高',
    resolutionNote: '切换分辨率会从头计算。粒子越多，同一盒气体分得越细，计算也越慢。',
    initialSpacing: '初始格点间距', particleUnit: '个粒子',
    sectionsHint: '三维计算完成后，下方剖面会随选中的时刻更新。',
    recorded: '已计算时间', latest: '跳到最新', restart: '重新计算', historyPaused: '正在查看历史帧', replaying: '正在播放历史帧', playHistory: '从此处播放',
    timeHint: '拖动可查看已经算出的时刻，方向键可逐帧移动。', chartHint: '点选图中时刻，可查看当时的气体。',
    example: '选择演化示例', exampleNote: '同一维数的示例从相同的气体初态开始。', wind: '恒定星风', windDetail: '恒星持续注入质量，星风动能在中心转为热能。', windMass: '已注入风质量', windRate: '恒星质量损失率', windSpeed: '星风速度', sourceRadius: '注入半径', windSource: '中央恒星（位置标记）', windNotes: '网页模型每步将风质量混入中心气体，把风的机械功率（½ Ṁv²）转为热能。自由膨胀的星风与终止激波小于模型分辨尺度。', snNotes: '每次超新星在中心附近注入热能，气体粒子质量保持恒定。', browserWind: '网页星风模型 · 改编自 Python SPH 求解器',
    singleAdiabatic: '单次超新星 · 绝热', repeatedAdiabatic: '多次超新星 · 绝热', repeatedCooling: '多次超新星 · 冷却', repeatedDiffusion: '多次超新星 · 冷却与扩散', custom: '自定义配置',
    singleDetail: '仅在 t = 0 注入一次能量，不启用辐射冷却和热扩散。',
    repeatedDetail: '每隔 0.05 Myr 注入一次能量，不启用辐射冷却和热扩散。',
    coolingDetail: '多次爆发并开启辐射冷却，不启用热扩散。',
    diffusionDetail: '多次爆发，同时开启辐射冷却和现象学热扩散。',
    dimensional: '模型维数', dimensionHint: '切换维数后从初态重新开始。',
    temperature: '温度', density: '总粒子数密度 n', color: '着色物理量', logarithmic: '对数色标 · 当前范围',
    pause: '暂停', resume: '播放', replay: '再次播放', retry: '重试', preparing: '正在准备粒子…', running: '实时积分', paused: '已暂停', finished: '本次演化结束',
    time: '模拟时间', particles: '粒子数', events: '超新星次数', step: '上一步时长', steps: '步数',
    viewHint: '拖动旋转 · 滚轮 / 双指缩放 · 点击粒子', keyboardHint: '方向键旋转，+ / − 缩放，[ / ] 选择粒子。',
    resetView: '重置视角', particle: '粒子', previous: '上一粒子', next: '下一粒子', selected: '粒子数据',
    position: '位置', velocity: '速度', speed: '速率', thermal: '热能', kinetic: '动能', radiated: '已辐射能量', injected: '已注入能量',
    energy: '能量收支', residual: '能量收支相对残差', residualHint: '计入已注入和已辐射的能量。残差小本身不能证明计算已经收敛。',
    hotRadius: '热气体半径', radiusHint: '超过求解器热气体温度阈值的粒子所到达的最大半径。',
    physics: '物理过程', cooling: '辐射冷却', diffusion: '热扩散', resetNote: '切换后从相同初态重算。',
    model: '模型与限制', periodic: '周期边界', slab: '二维模型代表厚度为 100 pc 的平面层。',
    explanation: '压强推动气体运动。冷却以辐射带走能量，扩散在相邻粒子间传热。',
    limitations: '采用固定平滑长度、周期边界和近似冷却曲线。热扩散使用数值系数。解释细小结构需要检验分辨率。',
    boundary: '扰动已触及周期边界。此后的演化可能受到周期镜像相互作用影响，请谨慎解释。',
    sourceBoundary: '原程序此快照已出现边界警告，结构可能受到周期镜像影响。',
    source: '原始 Python 超新星模型 · solver.py', sourceNote: '此帧取自原始 Python 超新星模拟，使用该次计算保存的粒子数。',
    sourceLoading: '正在载入原程序快照…', noTimeline: '仅有单个保存状态，没有对应时间序列。',
    grid: '计算区域', smoothing: '平滑长度', initialDensity: '初始总粒子数密度', initialTemperature: '初始温度',
    interval: '注入间隔', injectionEnergy: '每次注入能量', end: '演化时长', on: '开启', off: '关闭',
    error: '模型暂时未能载入。', computed: '仅显示实际算出的时间，计算速度取决于设备。',
    chart: '热能、动能和已辐射能量随模拟时间的变化', point: '粒子位置，单位 pc',
    referenceDetails: '原程序保存状态', countNote: '适合实时交互的低粒子数', boundaryReached: '已触及周期边界', units: 'pc · Myr · km s⁻¹ · K · erg',
    noWebGL: '此设备无法显示三维场景。实时计算和粒子数据仍可使用，相机键盘操作仍可输入。',
  },
};
const ICON = {
  back: '<path d="m14 5-7 7 7 7M7 12h14"/>', play: '<path d="m9 5 11 7-11 7z"/>', pause: '<path d="M8 5v14M16 5v14"/>',
  left: '<path d="m14 6-6 6 6 6"/>', right: '<path d="m10 6 6 6-6 6"/>',
};
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[name]}</svg>`;
const fmt = (n, p = 3) => Number.isFinite(n) ? (Math.abs(n) >= 1e5 || (n !== 0 && Math.abs(n) < .001) ? n.toExponential(2) : n.toFixed(p)) : '—';
const exp = n => Number.isFinite(n) ? n.toExponential(2) : '—';
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const palette = ['#536eab', '#5db7c9', '#b7d5bc', '#eac98a', '#ef9262'].map(c => new THREE.Color(c));
const chartColors = ['#edc889', '#93c9f6', '#c6a6db'];
const chartLeft = 53, chartRight = 13;
const EXAMPLES = [
  { id: 'wind', label: 'wind', detail: 'windDetail', interval: .05, cooling: false, diffusion: false },
  { id: 'single-adiabatic', label: 'singleAdiabatic', detail: 'singleDetail', interval: 1, cooling: false, diffusion: false },
  { id: 'repeated-adiabatic', label: 'repeatedAdiabatic', detail: 'repeatedDetail', interval: .05, cooling: false, diffusion: false },
  { id: 'repeated-cooling', label: 'repeatedCooling', detail: 'coolingDetail', interval: .05, cooling: true, diffusion: false },
  { id: 'repeated-diffusion', label: 'repeatedDiffusion', detail: 'diffusionDetail', interval: .05, cooling: true, diffusion: true },
];

export function initSphLab({ container, lang = 'en', onClose = () => {} }) {
  let language = lang === 'zh' ? 'zh' : 'en';
  let opened = false, running = true, pending = false, inFlight = false, mode = 'live', dimension = 3, colorBy = 'temperature';
  let snap = null, worker = null, loadId = 0, frameId = 0, lastFrame = 0, selected = 0, errorMessage = '';
  const timeline = new SphTimeline();
  let lastPlayback = 0;
  let lastFocused = null, oldOverflow = '', lastRequest = 0;
  let tutorial = null, sceneUnavailable = false;
  const runPolicy = createSphRunPolicy();
  let cooling = false, diffusion = false, referenceAbort = null;
  let exampleId = 'wind', sourceType = 'wind', injectionInterval = .05, resolution = 'standard';
  let renderer = null, scene = null, camera = null, points = null, box = null, marker = null, geometry = null;
  let yaw = .6, pitch = .35, zoom = 1, targetYaw = .6, targetPitch = .35, targetZoom = 1, boxSize = 200;
  let lastPointCount = 0, lastBoxDimension = 0, dragging = false, pointerStart = null, dragDistance = 0, pinchDistance = 0;
  const pointers = new Map(), backgroundInert = new Map(), cleanups = [];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const t = key => TEXT[language][key] ?? key;
  const listen = (el, name, fn, opts) => { el.addEventListener(name, fn, opts); cleanups.push(() => el.removeEventListener(name, fn, opts)); };

  container.classList.add('slab'); container.hidden = true;
  container.setAttribute('role', 'dialog'); container.setAttribute('aria-modal', 'true');
  container.innerHTML = `
    <header class="slab-header"><button type="button" class="slab-back" data-action="close">${icon('back')}<span data-copy="back"></span></button><h1 data-copy="title"></h1><div class="slab-mode" role="group"><button type="button" data-mode="live" data-copy="live"></button><button type="button" data-mode="reference" data-copy="reference"></button></div></header>
    <div class="slab-workspace"><main class="slab-main">
      <div class="slab-heading"><div><h2 data-copy="heading"></h2></div><span class="slab-status" role="status"></span></div>
      <section class="slab-example"><div class="slab-setup-grid"><div><label><span data-copy="example"></span><select aria-describedby="sph-example-detail">${EXAMPLES.map(example => `<option value="${example.id}" data-copy="${example.label}"></option>`).join('')}<option value="custom" data-copy="custom" disabled hidden></option></select></label><p class="slab-example-detail" id="sph-example-detail"></p></div>
      <div class="slab-resolution"><label><span data-copy="resolution"></span><select aria-describedby="sph-resolution-note">${Object.keys(SPH_RESOLUTIONS[dimension]).map(tier => `<option value="${tier}"></option>`).join('')}</select></label><p class="slab-example-note" id="sph-resolution-note" data-copy="resolutionNote"></p></div></div></section>
      <div class="slab-topline"><div class="slab-dimension" role="group"><span data-copy="dimensional"></span><button type="button" data-dimension="2">2D</button><button type="button" data-dimension="3">3D</button></div><label class="slab-colour"><span data-copy="color"></span><select><option value="temperature" data-copy="temperature"></option><option value="density" data-copy="density"></option></select></label></div>
      <div class="slab-stage"><div class="slab-canvas" tabindex="0" role="application"></div><span class="slab-source-star" role="img">✦</span><div class="slab-stage-info"><span class="slab-box-label"></span><button type="button" class="slab-view-reset" data-action="view" data-copy="resetView"></button></div><p class="slab-view-hint" data-copy="viewHint"></p><div class="slab-loading"><span data-copy="preparing"></span></div></div>
      <div class="slab-colourbar"><span class="slab-colour-title"></span><div class="slab-scale"><div class="slab-scale-ramp"></div><span class="slab-scale-min"></span><span class="slab-scale-max"></span></div><small data-copy="logarithmic"></small></div>
      <div class="slab-transport"><div><button type="button" class="slab-primary" data-action="play"></button><button type="button" class="slab-reset" data-action="restart" data-copy="restart"></button></div><div class="slab-time"><span data-copy="time"></span><strong class="slab-time-value">0.0000</strong><span>Myr</span></div></div>
      <div class="slab-timeline"><label for="sph-recorded-time"><span data-copy="recorded"></span><span class="slab-recorded-end"></span></label><input type="range" id="sph-recorded-time" min="0" max="0" value="0" step="any" aria-describedby="sph-time-hint"><div><small id="sph-time-hint" data-copy="timeHint"></small><button type="button" data-action="latest" data-copy="latest"></button></div></div>
      <div class="slab-run-facts"><div><span data-copy="particles"></span><strong class="slab-count">—</strong></div><div><span class="slab-source-quantity"></span><strong class="slab-events">—</strong></div><div><span data-copy="step"></span><strong class="slab-step">—</strong></div></div>
      <p class="slab-compute-note" data-copy="computed"></p><p class="slab-source-note" data-copy="sourceNote" hidden></p>
      <div class="slab-sections" hidden></div>
      <div class="slab-boundary" role="status" hidden></div><p class="slab-error" role="alert" hidden></p>
      <section class="slab-energy"><div class="slab-energy-heading"><h3 data-copy="energy"></h3><span>erg</span></div><dl class="slab-energy-values"><div><dt data-copy="thermal"></dt><dd class="slab-thermal">—</dd></div><div><dt data-copy="kinetic"></dt><dd class="slab-kinetic">—</dd></div><div><dt data-copy="radiated"></dt><dd class="slab-radiated">—</dd></div></dl><div class="slab-chart"><canvas role="img"></canvas><p class="slab-chart-empty" data-copy="noTimeline" hidden></p></div><div class="slab-chart-label"><span data-copy="chartHint"></span><span>t / Myr</span></div></section>
    </main><aside class="slab-inspector">
      <section class="slab-particle"><div class="slab-section-heading"><h3 data-copy="selected"></h3><div class="slab-particle-nav"><button type="button" data-action="previous">${icon('left')}</button><button type="button" data-action="next">${icon('right')}</button></div></div><div class="slab-particle-name"></div><dl class="slab-particle-values"><div><dt><span data-copy="temperature"></span><small>K</small></dt><dd class="slab-particle-t">—</dd></div><div><dt><span data-copy="density"></span><small>cm⁻³</small></dt><dd class="slab-particle-n">—</dd></div><div><dt><span data-copy="speed"></span><small>km s⁻¹</small></dt><dd class="slab-particle-speed">—</dd></div></dl><div class="slab-vector"><span data-copy="position"></span><span>pc</span><output class="slab-position">—</output></div><div class="slab-vector"><span data-copy="velocity"></span><span>km s⁻¹</span><output class="slab-velocity">—</output></div></section>
      <section class="slab-physics"><h3 data-copy="physics"></h3><label><span data-copy="cooling"></span><input class="slab-cooling" type="checkbox" checked></label><label><span data-copy="diffusion"></span><input class="slab-diffusion" type="checkbox" checked></label><p class="slab-controls-note" role="status"></p></section>
      <div class="slab-budget"><span data-copy="residual"></span><strong class="slab-residual">—</strong><p data-copy="residualHint"></p><div><span data-copy="injected"></span><strong class="slab-injected">—</strong><small>erg</small></div></div>
      <details class="slab-details"><summary data-copy="model"></summary><p class="slab-injection-note"></p><p data-copy="explanation"></p><dl class="slab-model-values"></dl><p class="slab-slab-note" data-copy="slab"></p><p data-copy="limitations"></p><p class="slab-source-label"></p></details>
    </aside></div>`;
  const $ = selector => container.querySelector(selector), $$ = selector => [...container.querySelectorAll(selector)];
  const chart = $('.slab-chart canvas'), ctx = chart.getContext('2d'), slider = $('#sph-recorded-time');
  const sections = createSphSections($('.slab-sections'), { onColorChange: setField });
  tutorial = createLabTutorial({
    container, header: $('.slab-header'), getLanguage: () => language,
    groups: SPH_TUTORIAL_GROUPS, steps: SPH_TUTORIAL_STEPS,
    onPrompt() { runPolicy.prompt(running); running = false; updateReadouts(); },
    onStart() {
      runPolicy.start(); running = false; mode = 'live'; dimension = 3; resolution = 'standard';
      colorBy = 'temperature'; $('.slab-colour select').value = colorBy;
      exampleId = 'wind'; sourceType = 'wind'; injectionInterval = .05; cooling = false; diffusion = false;
      resetView(); restart();
    },
    onEnd({ started }) {
      running = runPolicy.end(started, running) && mode === 'live' && !snap?.finished && !errorMessage;
      updateReadouts();
    },
  });

  function translate() {
    paintLabLanguage(container,language);
    $$('[data-copy]').forEach(el => { el.textContent = t(el.dataset.copy); });
    container.setAttribute('aria-label', t('title'));
    $('[data-action="close"]').setAttribute('aria-label', t('back'));
    $('.slab-colour select').setAttribute('aria-label', t('color'));
    $('.slab-mode').setAttribute('aria-label', t('title'));
    $('.slab-dimension').setAttribute('aria-label', t('dimensional'));
    $('.slab-dimension').title = t('dimensionHint');
    $('.slab-canvas').setAttribute('aria-label', `${t('point')}. ${t('keyboardHint')}`);
    chart.setAttribute('aria-label', t('chart'));
    $('[data-action="previous"]').setAttribute('aria-label', t('previous'));
    $('[data-action="next"]').setAttribute('aria-label', t('next'));
    updateResolutionOptions();
    updateReadouts(); drawChart();
    tutorial?.setLanguage();
  }

  // The same particle positions, colours, camera and raycaster work when Edge
  // has no GPU context. Only the last drawing step changes to Canvas 2D.
  function projectedRenderer() {
    const canvas = document.createElement('canvas'), context = canvas.getContext('2d');
    if (!context) return null;
    const vertex = new THREE.Vector3(), colour = new THREE.Color();
    let ratio = 1, width = 0, height = 0, lastFrameKey = '';
    return {
      domElement: canvas,
      setPixelRatio(value) { ratio = value; },
      setSize(w, h) {
        width = w; height = h; canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
        context.setTransform(ratio, 0, 0, ratio, 0, 0); lastFrameKey = '';
      },
      render() {
        if (!geometry || !box) return;
        camera.updateMatrixWorld(); scene.updateMatrixWorld();
        const key = [loadId, snap?.time_myr, yaw, pitch, zoom, colorBy, selected].join('|');
        if (lastFrameKey === key) return;
        lastFrameKey = key;
        context.clearRect(0, 0, width, height);
        const x = () => (vertex.x + 1) * width / 2, y = () => (1 - vertex.y) * height / 2;
        const edges = box.geometry.attributes.position;
        context.beginPath(); context.strokeStyle = 'rgba(121,145,171,.32)';
        for (let i = 0; i < edges.count; i += 2) {
          vertex.fromBufferAttribute(edges, i).project(camera); context.moveTo(x(), y());
          vertex.fromBufferAttribute(edges, i + 1).project(camera); context.lineTo(x(), y());
        }
        context.stroke();
        const positions = geometry.attributes.position, colours = geometry.attributes.color;
        const parcels = [];
        for (let i = 0; i < positions.count; i++) {
          vertex.fromBufferAttribute(positions, i).project(camera);
          parcels.push({ x: x(), y: y(), depth: vertex.z, i });
        }
        parcels.sort((a, b) => b.depth - a.depth);
        const radius = positions.count > 600 ? 2.25 : 3.25;
        for (const parcel of parcels) {
          context.beginPath(); context.fillStyle = colour.fromBufferAttribute(colours, parcel.i).getStyle();
          context.arc(parcel.x, parcel.y, radius, 0, Math.PI * 2); context.fill();
        }
        if (marker.visible) {
          vertex.copy(marker.position).project(camera); context.beginPath(); context.strokeStyle = '#fff';
          context.arc(x(), y(), radius + 3, 0, Math.PI * 2); context.stroke();
        }
      },
      dispose() { canvas.remove(); },
    };
  }

  function ensureScene() {
    if (renderer || sceneUnavailable) return;
    scene = new THREE.Scene(); scene.background = new THREE.Color('#080d15');
    camera = new THREE.PerspectiveCamera(42, 1, .1, 5000);
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false }); }
    catch {
      renderer = projectedRenderer();
      if (!renderer) {
        sceneUnavailable = true;
        const note = document.createElement('p'); note.className = 'slab-render-note'; note.dataset.copy = 'noWebGL'; note.textContent = t('noWebGL');
        $('.slab-canvas').append(note); return;
      }
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace; $('.slab-canvas').append(renderer.domElement);
    const markerGeometry = new THREE.SphereGeometry(1, 12, 8);
    marker = new THREE.Mesh(markerGeometry, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .85, wireframe: true, depthTest: false }));
    marker.renderOrder = 10; scene.add(marker); marker.visible = false;
    resize();
  }

  function rebuildBox() {
    if (box) { scene.remove(box); box.geometry.dispose(); box.material.dispose(); }
    const depth = dimension === 2 ? .001 : boxSize;
    const base = new THREE.BoxGeometry(boxSize, boxSize, depth), edges = new THREE.EdgesGeometry(base); base.dispose();
    box = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: '#7991ab', transparent: true, opacity: .28 })); scene.add(box);
    lastBoxDimension = dimension;
  }

  function refreshParticles() {
    if (!snap || !renderer) return;
    const n = snap.position_pc.length;
    if (lastPointCount !== n || !points) {
      if (points) { scene.remove(points); geometry.dispose(); points.material.dispose(); }
      geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      const material = new THREE.ShaderMaterial({ vertexColors: true, transparent: true, depthWrite: false,
        uniforms: { uPointSize: { value: n > 600 ? 4.5 : 6.5 }, uPixelRatio: { value: Math.min(devicePixelRatio, 2) } },
        vertexShader: 'varying vec3 vColor; uniform float uPointSize; uniform float uPixelRatio; void main(){vColor=color;vec4 mv=modelViewMatrix*vec4(position,1.0);gl_Position=projectionMatrix*mv;gl_PointSize=uPointSize*uPixelRatio;}',
        fragmentShader: 'varying vec3 vColor; void main(){float r=length(gl_PointCoord-vec2(.5));float a=1.0-smoothstep(.33,.5,r);if(a<.01)discard;gl_FragColor=vec4(vColor,a*.92);\n#include <colorspace_fragment>\n}',
      });
      points = new THREE.Points(geometry, material); scene.add(points); lastPointCount = n;
    }
    const nextBoxSize = snap.config?.box_pc || 200;
    if (!box || boxSize !== nextBoxSize || lastBoxDimension !== dimension) { boxSize = nextBoxSize; rebuildBox(); }
    const values = colorBy === 'temperature' ? snap.temperature_K : snap.number_density_cm3;
    const finite = values.filter(v => Number.isFinite(v) && v > 0);
    let low = Math.log10(Math.min(...finite)), high = Math.log10(Math.max(...finite));
    if (!finite.length) { low = 0; high = 1; }
    if (high - low < .01) { low -= .5; high += .5; }
    const pos = geometry.attributes.position.array, col = geometry.attributes.color.array, c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const p = snap.position_pc[i]; pos[i * 3] = p[0]; pos[i * 3 + 1] = p[1]; pos[i * 3 + 2] = p[2] || 0;
      const u = clamp((Math.log10(Math.max(values[i], 1e-30)) - low) / (high - low), 0, 1) * (palette.length - 1), j = Math.min(palette.length - 2, Math.floor(u));
      c.copy(palette[j]).lerp(palette[j + 1], u - j); c.toArray(col, i * 3);
    }
    geometry.attributes.position.needsUpdate = true; geometry.attributes.color.needsUpdate = true; geometry.computeBoundingSphere();
    $('.slab-scale-min').textContent = exp(10 ** low); $('.slab-scale-max').textContent = exp(10 ** high);
    selectParticle(Math.min(selected, n - 1), false);
  }

  function selectParticle(index, readout = true) {
    if (!snap?.position_pc.length) return;

    selected = (index + snap.position_pc.length) % snap.position_pc.length;
    const p = snap.position_pc[selected]; marker?.position.set(p[0], p[1], p[2] || 0);
    if (marker) { marker.scale.setScalar(boxSize * .013); marker.visible = true; }
    if (readout) { updateReadouts(); tutorial?.notify('particle-selected'); }
  }

  function resize() {
    if (renderer) { const { width, height } = $('.slab-canvas').getBoundingClientRect(); if (width > 0 && height > 0) { renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix(); } }
    drawChart();
  }

  function updateCamera(dt) {
    const a = reduced ? 1 : 1 - Math.exp(-dt / .1);
    yaw += (targetYaw - yaw) * a; pitch += (targetPitch - pitch) * a; zoom += (targetZoom - zoom) * a;
    const distance = boxSize * (dimension === 2 ? 2.05 : 2.65) / Math.min(1, camera.aspect) ** .5 * zoom;
    camera.position.set(distance * Math.sin(yaw) * Math.cos(pitch), distance * Math.sin(pitch), distance * Math.cos(yaw) * Math.cos(pitch)); camera.lookAt(0, 0, 0);
  }

  function resetView() { targetYaw = dimension === 2 ? 0 : .6; targetPitch = dimension === 2 ? 0 : .35; targetZoom = 1; }

  function pickParticle(event) {
    if (!points || !snap || !isSphFeatureAvailable('particle', tutorial)) return;
    const rect = renderer.domElement.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.params.Points.threshold = boxSize * .025;
    ray.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2), camera);
    const hits = ray.intersectObject(points); if (hits.length) selectParticle(hits[0].index);
  }

  function updateResolutionOptions() {
    const select = $('.slab-resolution select');
    for (const option of select.options) {
      const count = SPH_RESOLUTIONS[dimension][option.value].toLocaleString(language);
      option.textContent = `${t(option.value)} · ${count} ${t('particleUnit')}`;
    }
    select.value = resolution;
  }

  function config() { return { dimension, resolution, box_pc: 200, number_density: .1, initial_temperature: 1e4, source: sourceType, wind_mdot_msun_yr: 1e-5, wind_speed_km_s: 2000, sn_energy_erg: sourceType === 'wind' ? 0 : 1e51, sn_interval_myr: injectionInterval, end_time_myr: .30, cooling, mixing: diffusion ? .03 : 0, seed: 7 }; }

  function setField(next) {
    if (colorBy === next) return;
    colorBy = next;
    $('.slab-colour select').value = next;
    refreshParticles(); updateReadouts();
    if (colorBy === 'density') tutorial.notify('density-colour');
  }

  function updateSections() {
    const completedRun = opened && mode === 'live' && dimension === 3 && timeline.frames.at(-1)?.finished;
    sections.update({ snapshot: completedRun ? snap : null, completedRun, language, colorBy });
  }

  function showFrame(data) {
    snap = data; selected = Math.min(selected, data.position_pc.length - 1);
    refreshParticles(); updateReadouts(); drawChart();
  }

  function reviewing() {
    return mode === 'live' && snap && snap.time_myr < timeline.frames.at(-1)?.time_myr;
  }

  function consume(data) {
    if (mode === 'reference') { showFrame(data); return; }
    const follow = !snap || (running && !reviewing());
    timeline.record(data, snap?.time_myr);
    if (follow) {
      if (data.finished) running = false;
      showFrame(data);
    } else {
      // One already-requested solver step may arrive after a pause or seek.
      // Extend the computed interval without replacing the selected frame.
      updateReadouts(); drawChart();
    }
  }

  function seek(index, playback = false) {
    if (mode !== 'live' || !timeline.frames.length) return;
    running = playback;
    index = clamp(index, 0, timeline.frames.length - 1);
    if (timeline.frames[index].finished) running = false;
    if (timeline.frames[index].time_myr === snap?.time_myr) { updateReadouts(); drawChart(); return; }
    showFrame(timeline.frameAt(index));
  }

  async function restart() {
    worker?.terminate(); worker = null; referenceAbort?.abort(); referenceAbort = null;
    const token = ++loadId; pending = true; inFlight = false; snap = null; timeline.frames.length = 0; selected = 0; errorMessage = ''; running = runPolicy.restartRunning(mode, running);
    $('.slab-cooling').checked = cooling; $('.slab-diffusion').checked = diffusion;
    updateResolutionOptions();
    $('.slab-loading').hidden = false; $('.slab-loading span').textContent = t(mode === 'live' ? 'preparing' : 'sourceLoading');
    updateReadouts(); drawChart();
    try {
      ensureScene();
      if (mode === 'reference') {
        referenceAbort = new AbortController();
        const response = await fetch(new URL(`../data/sph-reference-${dimension}d.json`, import.meta.url), { signal: referenceAbort.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json(); if (token !== loadId || !opened) return;
        const d = data.diagnostics || {};
        consume({ ...d, position_pc: data.positionsPc.map(p => [p[0], p[1], p[2] || 0]), velocity_km_s: data.velocitiesKmS.map(v => [v[0], v[1], v[2] || 0]), temperature_K: data.temperatureK, number_density_cm3: data.numberDensityCm3, time_myr: data.timeMyr, h_pc: data.hPc, config: { ...data.config, box_pc: data.boxPc }, finished: true });
        pending = false; $('.slab-loading').hidden = true; updateReadouts();
        if (tutorial.active && tutorial.stepId === 'source') tutorial.notify('source-loaded');
      } else {
        worker = new Worker(new URL('./sph-worker.js?v=20261111mass', import.meta.url), { type: 'module' });
        worker.onmessage = event => {
          if (token !== loadId || !opened) return;
          pending = false; inFlight = false; $('.slab-loading').hidden = true;
          if (event.data.type === 'error') { fail(event.data.message); return; }
          if (event.data.type === 'snapshot') consume(event.data.snapshot);
        };
        worker.onerror = event => { if (token === loadId) fail(event.message); };
        inFlight = true; worker.postMessage({ id: token, type: 'init', config: config() });
      }
    } catch (error) { if (error.name !== 'AbortError' && token === loadId) fail(error.message); }
  }

  function fail(message) { pending = false; inFlight = false; running = false; errorMessage = message || 'Unknown error'; worker?.terminate(); worker = null; $('.slab-loading').hidden = true; updateReadouts(); }

  function updateReadouts() {
    updateSections();
    const ref = mode === 'reference', disabled = !snap || pending;
    const isWind = !ref && sourceType === 'wind';
    $$('[data-mode]').forEach(b => { const active = b.dataset.mode === mode; b.classList.toggle('is-active', active); b.setAttribute('aria-pressed', active); });
    $$('[data-dimension]').forEach(b => { const active = +b.dataset.dimension === dimension; b.classList.toggle('is-active', active); b.setAttribute('aria-pressed', active); });
    const historyView = reviewing(), latestFrame = timeline.frames.at(-1);
    const status = t(ref ? 'referenceDetails' : historyView ? (running ? 'replaying' : 'historyPaused') : snap?.finished ? 'finished' : running ? 'running' : 'paused');
    $('.slab-status').textContent = errorMessage ? t('error') : pending ? t(ref ? 'sourceLoading' : 'preparing') : `${status}${snap?.boundary_warning ? ` · ${t('boundaryReached')}` : ''}`;
    $('.slab-status').classList.toggle('has-warning', Boolean(snap?.boundary_warning));
    const play = $('[data-action="play"]');
    play.innerHTML = `${icon(running ? 'pause' : 'play')}<span>${t(errorMessage ? 'retry' : snap?.finished ? 'restart' : running ? 'pause' : historyView ? 'playHistory' : 'resume')}</span>`;
    play.disabled = (disabled && !errorMessage) || (ref && !errorMessage); play.hidden = ref && !errorMessage;
    $('[data-action="restart"]').hidden = ref || Boolean(snap?.finished);
    $('[data-action="restart"]').disabled = disabled;
    $('.slab-timeline').hidden = ref;
    slider.disabled = disabled || ref || timeline.frames.length < 2;
    slider.max = String(latestFrame?.time_myr ?? 0);
    slider.value = String(ref ? 0 : snap?.time_myr ?? 0);
    slider.setAttribute('aria-valuetext', `${fmt(snap?.time_myr, 4)} Myr`);
    $('.slab-recorded-end').textContent = `0 – ${fmt(latestFrame?.time_myr, 4)} Myr`;
    $('[data-action="latest"]').disabled = !historyView;
    $('.slab-source-star').hidden = !isWind;
    $('.slab-source-star').setAttribute('aria-label', t('windSource'));
    $('.slab-source-star').title = t('windSource');
    $('.slab-source-quantity').textContent = isWind ? `${t('windMass')} / M☉` : t('events');
    $('.slab-physics').hidden = ref; $('.slab-compute-note').hidden = ref; $('.slab-source-note').hidden = !ref;
    $('.slab-compute-note').textContent = dimension === 3 && !latestFrame?.finished ? t('sectionsHint') : t('computed');
    $('.slab-example').hidden = ref;
    $('.slab-example select').value = exampleId;
    $('.slab-example option[value="custom"]').hidden = exampleId !== 'custom';
    const example = EXAMPLES.find(item => item.id === exampleId);
    $('.slab-example-detail').textContent = example ? t(example.detail) : t(isWind ? 'windNotes' : 'snNotes');
    $('.slab-controls-note').textContent = t('resetNote');
    $('.slab-chart-empty').hidden = !ref; chart.hidden = ref; $('.slab-chart-label').hidden = ref;
    $('.slab-colour-title').textContent = `${t(colorBy === 'temperature' ? 'temperature' : 'density')} / ${colorBy === 'temperature' ? 'K' : 'cm⁻³'}`;
    $('.slab-error').hidden = !errorMessage; $('.slab-error').textContent = errorMessage ? `${t('error')} (${errorMessage})` : '';
    $('.slab-boundary').hidden = !snap?.boundary_warning; $('.slab-boundary').textContent = t(ref ? 'sourceBoundary' : 'boundary');
    $('.slab-slab-note').hidden = dimension !== 2;
    const cfg = snap?.config || config();
    $('.slab-injection-note').textContent = t(isWind ? 'windNotes' : 'snNotes');
    $('.slab-source-label').textContent = t(isWind ? 'browserWind' : 'source');
    const sourceRows = isWind ? [
      ['windRate', `${exp(cfg.wind_mdot_msun_yr)} M☉ yr⁻¹`], ['windSpeed', `${cfg.wind_speed_km_s} km s⁻¹`],
    ] : [['injectionEnergy', `${exp(cfg.sn_energy_erg)} erg`], ['interval', `${fmt(cfg.sn_interval_myr, 3)} Myr`]];
    $('.slab-box-label').textContent = `${cfg.box_pc || 200} pc · ${t('periodic')}`;
    $('.slab-model-values').innerHTML = [
      ['grid', `${cfg.box_pc || 200} pc`],
      ['initialSpacing', `${fmt(snap && cfg.box_pc / snap.position_pc.length ** (1 / dimension), 2)} pc`],
      ['smoothing', `${fmt(snap?.h_pc, 2)} pc`], ['initialDensity', `${fmt(cfg.number_density, 2)} cm⁻³`],
      ['initialTemperature', `${exp(cfg.initial_temperature)} K`], ...sourceRows,
      ['sourceRadius', snap?.injection_radius_pc > 0 ? `${fmt(snap.injection_radius_pc, 1)} pc` : '—'],
      ['end', `${fmt(cfg.end_time_myr, 2)} Myr`],
    ].map(([key, value]) => `<div><dt>${t(key)}</dt><dd>${value}</dd></div>`).join('');
    if (!snap) {
      for (const selector of ['.slab-time-value', '.slab-count', '.slab-events', '.slab-step', '.slab-thermal', '.slab-kinetic', '.slab-radiated', '.slab-residual', '.slab-injected', '.slab-particle-name', '.slab-particle-t', '.slab-particle-n', '.slab-particle-speed', '.slab-position', '.slab-velocity']) $(selector).textContent = '—';
      if (marker) marker.visible = false;
      return;
    }
    $('.slab-time-value').textContent = fmt(snap.time_myr, 4); $('.slab-count').textContent = snap.position_pc.length.toLocaleString();
    $('.slab-events').textContent = isWind ? fmt(snap.wind_mass_msun) : snap.events ?? '—'; $('.slab-step').textContent = `${fmt(snap.dt_years, 1)} yr`;
    $('.slab-thermal').textContent = exp(snap.thermal_erg); $('.slab-kinetic').textContent = exp(snap.kinetic_erg); $('.slab-radiated').textContent = exp(snap.radiated_erg);
    $('.slab-residual').textContent = exp(snap.energy_residual_fraction); $('.slab-injected').textContent = exp(snap.injected_erg);
    $('.slab-particle-name').textContent = `${t('particle')} ${String(selected + 1).padStart(3, '0')}`;
    $('.slab-particle-t').textContent = exp(snap.temperature_K[selected]); $('.slab-particle-n').textContent = fmt(snap.number_density_cm3[selected], 4);
    const v = snap.velocity_km_s[selected] || [0, 0, 0], p = snap.position_pc[selected];
    $('.slab-particle-speed').textContent = fmt(Math.hypot(...v), 2);
    $('.slab-position').textContent = p.map(n => fmt(n, 2)).join('  ·  '); $('.slab-velocity').textContent = v.map(n => fmt(n, 2)).join('  ·  ');
  }

  function drawChart() {
    if (!ctx || !opened || mode === 'reference') return;
    const rect = chart.getBoundingClientRect(); if (!rect.width || !rect.height) return;
    const ratio = Math.min(devicePixelRatio, 2), w = rect.width, h = rect.height;
    if (chart.width !== Math.round(w * ratio)) chart.width = Math.round(w * ratio);
    if (chart.height !== Math.round(h * ratio)) chart.height = Math.round(h * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const left = chartLeft, right = chartRight, top = 23, bottom = 25, frames = timeline.frames;
    ctx.clearRect(0, 0, w, h); if (!frames.length) return;
    const maxTime = frames.at(-1).time_myr;
    const maxEnergy = frames.reduce((max, s) => Math.max(max, s.thermal_erg, s.kinetic_erg, s.radiated_erg), 1) * 1.08;
    const xAt = time => left + (maxTime > 0 ? time / maxTime : 0) * (w - left - right);
    const yAt = energy => top + (1 - energy / maxEnergy) * (h - top - bottom);
    ctx.font = '11px Manrope, sans-serif'; ctx.lineWidth = 1;
    for (let i = 0; i <= 2; i++) {
      const y = top + (h - top - bottom) * i / 2; ctx.strokeStyle = 'rgba(164,187,215,.12)'; ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(w - right, y); ctx.stroke();
      ctx.fillStyle = '#8c99ac'; ctx.textAlign = 'left'; ctx.fillText((maxEnergy * (1 - i / 2)).toExponential(1), 0, y + 4);
    }
    const energies = ['thermal_erg', 'kinetic_erg', 'radiated_erg'];
    energies.forEach((key, j) => {
      ctx.beginPath(); ctx.strokeStyle = chartColors[j]; ctx.lineWidth = 1.6;
      frames.forEach((s, i) => { const x = xAt(s.time_myr), y = yAt(s[key]); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }); ctx.stroke();
    });
    ctx.fillStyle = '#8c99ac'; ctx.textAlign = 'left'; ctx.fillText('0', left, h - 4);
    if (maxTime > 0) { ctx.textAlign = 'right'; ctx.fillText(maxTime.toFixed(4), w - right, h - 4); }
    if (!snap) return;
    const cursorX = xAt(snap.time_myr);
    ctx.strokeStyle = '#e8edf4'; ctx.lineWidth = 1.4; ctx.setLineDash([4, 3]); ctx.beginPath();
    ctx.moveTo(cursorX, top - 5); ctx.lineTo(cursorX, h - bottom); ctx.stroke(); ctx.setLineDash([]);
    energies.forEach((key, j) => {
      ctx.beginPath(); ctx.fillStyle = chartColors[j]; ctx.arc(cursorX, yAt(snap[key]), 3, 0, 2 * Math.PI); ctx.fill();
    });
    const label = `${snap.time_myr.toFixed(4)} Myr`, half = ctx.measureText(label).width / 2;
    ctx.fillStyle = '#e8edf4'; ctx.textAlign = 'center';
    ctx.fillText(label, clamp(cursorX, left + half, w - right - half), 12);
  }

  function animate(now) {
    if (!opened) return;
    const dt = Math.min((now - lastFrame) / 1000 || .016, .05); lastFrame = now;
    if (!document.hidden && renderer) {
      updateCamera(dt); renderer.render(scene, camera);
    }
    if (!document.hidden && mode === 'live' && running && snap && !pending) {
      if (reviewing()) {
        if (now - lastPlayback >= 65) {
          lastPlayback = now;
          seek(timeline.nearest(snap.time_myr) + 1, true);
        }
      } else if (worker && !inFlight && !snap.finished && now - lastRequest >= 32) {
        inFlight = true; lastRequest = now; worker.postMessage({ id: loadId, type: 'advance', steps: 1 });
      }
    }
    frameId = requestAnimationFrame(animate);
  }

  listen(container, 'click', event => {
    const button = event.target.closest('button'); if (!button || button.disabled || button.closest('[inert]')) return;
    if (button.dataset.dimension) { if (dimension !== +button.dataset.dimension) { dimension = +button.dataset.dimension; resetView(); restart(); } return; }
    if (button.dataset.mode) { if (mode !== button.dataset.mode) { mode = button.dataset.mode; restart(); } return; }
    switch (button.dataset.action) {
      case 'close': close(); break;
      case 'play':
        if (snap?.finished || errorMessage) { running = true; restart(); }
        else { running = !running; lastPlayback = performance.now(); updateReadouts(); }
        break;
      case 'restart': running = true; restart(); break;
      case 'latest': seek(timeline.frames.length - 1); break;
      case 'view': resetView(); break;
      case 'previous': selectParticle(selected - 1); break;
      case 'next': selectParticle(selected + 1); break;
    }
  });
  listen(slider, 'pointerdown', () => {
    if (!slider.disabled && running) { running = false; updateReadouts(); }
  });
  listen(slider, 'input', () => {
    if (!slider.disabled) seek(timeline.nearest(slider.valueAsNumber));
  });
  listen(slider, 'keydown', event => {
    if (slider.disabled) return;
    const current = timeline.nearest(snap.time_myr);
    const offsets = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 };
    let target = current + offsets[event.key];
    if (event.key === 'Home') target = 0;
    if (event.key === 'End') target = timeline.frames.length - 1;
    if (Number.isFinite(target)) { event.preventDefault(); seek(target); }
  });
  function seekFromChart(event) {
    const rect = chart.getBoundingClientRect(), width = rect.width - chartLeft - chartRight;
    if (width <= 0) return;
    const fraction = clamp((event.clientX - rect.left - chartLeft) / width, 0, 1);
    seek(timeline.nearest(fraction * timeline.frames.at(-1).time_myr));
  }
  listen(chart, 'pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary || slider.disabled || !isSphFeatureAvailable('energy', tutorial)) return;
    chart.setPointerCapture(event.pointerId); seekFromChart(event);
  });
  listen(chart, 'pointermove', event => {
    if (!slider.disabled && chart.hasPointerCapture(event.pointerId)) seekFromChart(event);
  });
  listen($('.slab-example select'), 'change', event => {
    const example = EXAMPLES.find(item => item.id === event.target.value);
    if (!example || mode !== 'live' || example.id === exampleId) return;
    exampleId = example.id; sourceType = example.id === 'wind' ? 'wind' : 'supernova';
    injectionInterval = example.interval; cooling = example.cooling; diffusion = example.diffusion;
    restart(); tutorial.notify('model-changed');
  });
  listen($('.slab-resolution select'), 'change', event => {
    if (mode !== 'live' || resolution === event.target.value) return;
    resolution = event.target.value;
    restart(); tutorial.notify('resolution-changed');
  });
  listen($('.slab-colour select'), 'change', event => setField(event.target.value));
  for (const field of ['.slab-cooling', '.slab-diffusion']) listen($(field), 'change', () => {
    if (mode !== 'live') return;
    cooling = $('.slab-cooling').checked;
    diffusion = $('.slab-diffusion').checked;
    exampleId = 'custom'; restart(); tutorial.notify('physics-applied');
  });
  const surface = $('.slab-canvas');
  listen(surface, 'pointerdown', e => {
    if (!isSphFeatureAvailable('scene', tutorial)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); surface.setPointerCapture(e.pointerId); dragging = true; dragDistance = 0; pointerStart = { x: e.clientX, y: e.clientY };
    if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinchDistance = Math.hypot(a.x - b.x, a.y - b.y); }
  });
  listen(surface, 'pointermove', e => {
    if (!pointers.has(e.pointerId)) return;
    const old = pointers.get(e.pointerId); pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const dx = e.clientX - old.x, dy = e.clientY - old.y; dragDistance += Math.hypot(dx, dy);
    const before = [targetYaw, targetPitch, targetZoom];
    if (pointers.size === 2) { const [a, b] = [...pointers.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinchDistance > 0) targetZoom = clamp(targetZoom * pinchDistance / Math.max(1, d), .5, 2.5); pinchDistance = d; }
    else { targetYaw -= dx * .007; targetPitch = clamp(targetPitch + dy * .007, -1.45, 1.45); }
    if (before.some((v, i) => v !== [targetYaw, targetPitch, targetZoom][i])) tutorial.notify('view-changed');
  });
  const release = e => { if (pointers.has(e.pointerId) && dragDistance < 6 && pointers.size === 1 && e.type !== 'pointercancel') pickParticle(e); pointers.delete(e.pointerId); dragging = pointers.size > 0; if (!dragging) pointerStart = null; };
  listen(surface, 'pointerup', release); listen(surface, 'pointercancel', release);
  listen(surface, 'wheel', e => { if (!opened || surface.inert) return; e.preventDefault(); const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? surface.clientHeight : 1), previous = targetZoom; targetZoom = clamp(targetZoom * Math.exp(clamp(delta, -200, 200) * .0015), .5, 2.5); if (previous !== targetZoom) tutorial.notify('view-changed'); }, { passive: false });
  listen(surface, 'keydown', e => {
    if (!isSphFeatureAvailable('scene', tutorial) || ((e.key === '[' || e.key === ']') && !isSphFeatureAvailable('particle', tutorial))) return;
    const actions = { ArrowLeft: () => targetYaw += .12, ArrowRight: () => targetYaw -= .12, ArrowUp: () => targetPitch = clamp(targetPitch + .12, -1.45, 1.45), ArrowDown: () => targetPitch = clamp(targetPitch - .12, -1.45, 1.45), '+': () => targetZoom = clamp(targetZoom / 1.12, .5, 2.5), '=': () => targetZoom = clamp(targetZoom / 1.12, .5, 2.5), '-': () => targetZoom = clamp(targetZoom * 1.12, .5, 2.5), '[': () => selectParticle(selected - 1), ']': () => selectParticle(selected + 1) };
    if (actions[e.key]) {
      e.preventDefault();
      const before = [targetYaw, targetPitch, targetZoom]; actions[e.key]();
      if (before.some((v, i) => v !== [targetYaw, targetPitch, targetZoom][i])) tutorial.notify('view-changed');
    }
  });
  listen(document, 'keydown', e => {
    if (!opened) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    if (e.key === 'Tab') {
      const items = [...container.querySelectorAll('button,select,input,summary,[tabindex="0"]')].filter(el => !el.disabled && !el.closest('[inert]') && el.getClientRects().length), first = items[0], last = items.at(-1);
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    }
  });
  // Revealing a previously hidden chart must paint even while time is paused.
  const observer = new ResizeObserver(resize); observer.observe(surface); observer.observe($('.slab-chart'));

  function open() {
    if (opened) return;
    opened = true; lastFocused = document.activeElement; oldOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
    for (const child of document.body.children) if (child !== container && !child.contains(container) && !['SCRIPT', 'STYLE', 'LINK'].includes(child.tagName)) { backgroundInert.set(child, child.inert); child.inert = true; }
    container.hidden = false; container.scrollTop = 0; translate(); tutorial.ask(); restart(); lastFrame = performance.now(); frameId = requestAnimationFrame(animate);
  }
  function close() {
    if (!opened) return;
    tutorial.close(); runPolicy.close();
    opened = false; ++loadId; cancelAnimationFrame(frameId); worker?.terminate(); worker = null; referenceAbort?.abort(); referenceAbort = null; pending = false; inFlight = false;
    timeline.frames.length = 0; snap = null; updateSections();
    container.hidden = true; document.body.style.overflow = oldOverflow; for (const [el, wasInert] of backgroundInert) el.inert = wasInert; backgroundInert.clear();
    onClose(); if (lastFocused?.isConnected) lastFocused.focus({ preventScroll: true });
  }
  translate();
  return { open, close, setLanguage(next) { language = next === 'zh' ? 'zh' : 'en'; translate(); }, dispose() { close(); sections.dispose(); tutorial.dispose(); cleanups.forEach(fn => fn()); observer.disconnect(); geometry?.dispose(); points?.material.dispose(); box?.geometry.dispose(); box?.material.dispose(); marker?.geometry.dispose(); marker?.material.dispose(); renderer?.dispose(); container.replaceChildren(); } };
}
