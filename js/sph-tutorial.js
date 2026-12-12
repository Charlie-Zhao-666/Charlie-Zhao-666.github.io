// The guide unlocks existing controls; every number still comes from the SPH
// worker or the saved Python source state.
export const SPH_TUTORIAL_GROUPS = {
  scene: { selectors: '.slab-canvas', mode: 'inert' },
  heading: '.slab-heading',
  view: ['.slab-stage-info', '.slab-view-hint'],
  transport: ['.slab-transport', '.slab-timeline', '.slab-run-facts', '.slab-compute-note'],
  colour: ['.slab-colour', '.slab-colourbar'],
  particle: '.slab-particle',
  model: ['.slab-example', '.slab-dimension'],
  resolution: '.slab-resolution',
  physics: '.slab-physics',
  energy: ['.slab-energy', '.slab-budget', '.slab-sections'],
  source: ['.slab-mode', '.slab-source-note'],
  details: '.slab-details',
};

export const SPH_TUTORIAL_STEPS = [
  {
    id: 'scene', title: { en: 'Find the star', zh: '找到中央恒星' }, unlock: [], target: '.slab-stage',
    cue: { kind: 'inspect', en: 'Find the gold star', zh: '找到金色星标' },
    body: { en: 'The star supplies wind. Each dot is a parcel of gas.', zh: '中央恒星吹出星风，每个圆点代表一团气体。' },
  },
  {
    id: 'time', title: { en: 'Watch the wind turn on', zh: '观察星风开始注入' }, unlock: ['heading', 'transport'], target: '[data-action="play"]',
    cue: { kind: 'tap', en: 'Try Play or continue', zh: '试试播放，或直接继续' },
    body: { en: 'Press Play to let the wind add mass and heat. Drag the time slider back to inspect an earlier gas state.', zh: '点击播放，观察星风持续加入质量和热能。向左拖动时间滑块，可以查看气体较早的状态。' },
  },
  {
    id: 'view', title: { en: 'Turn the gas cloud', zh: '转动气体云' }, unlock: ['scene', 'view'], action: 'view-changed', target: '.slab-canvas',
    cue: { kind: 'drag', en: 'Drag across the gas', zh: '拖动气体云' },
    body: { en: 'Watch the same parcels from another direction. Arrow keys also rotate.', zh: '换个方向观察同一批气体。也可用方向键旋转。' },
  },
  {
    id: 'colour', title: { en: 'Find denser gas', zh: '辨认较密的气体' }, unlock: ['colour'], action: 'density-colour', target: '.slab-colour select',
    cue: { kind: 'select', en: 'Choose number density', zh: '选择总粒子数密度' },
    body: { en: 'Read density in cm⁻³ from the colour scale below the cloud.', zh: '用云图下方的色标读出数密度，单位为 cm⁻³。' },
  },
  {
    id: 'particle', title: { en: 'Meet a gas parcel', zh: '跟踪一团气体' }, unlock: ['particle'], action: 'particle-selected', target: '.slab-canvas',
    cue: { kind: 'pick', en: 'Tap a gas dot', zh: '点选一个气体粒子' },
    body: { en: 'The inspector follows your parcel. You can also select with [ and ].', zh: '数据面板会跟踪选中的粒子，也可用 [ 和 ] 切换。' },
  },
  {
    id: 'model', title: { en: 'Change the energy source', zh: '更换能量来源' }, unlock: ['model'], action: 'model-changed', target: '.slab-example select',
    cue: { kind: 'select', en: 'Try a supernova', zh: '选一个超新星示例' },
    body: { en: 'A new run starts. A supernova adds heat in a burst; a steady wind supplies mass and energy throughout.', zh: '新示例从初态演化。超新星一次爆发就注入一份热能，星风则持续供应质量和能量。' },
  },
  {
    id: 'resolution', title: { en: 'Refine the gas sampling', zh: '改变气体采样的疏密' }, unlock: ['resolution'], action: 'resolution-changed', target: '.slab-resolution select',
    cue: { kind: 'select', en: 'Choose a different particle count', zh: '换一个粒子数' },
    body: { en: 'The same box of gas is divided into a different number of parcels. More parcels reduce the spacing and smoothing length, and the new run takes longer.', zh: '同一盒气体被分成了不同数量的粒子。粒子越多，初始间距和平滑长度越小，新一轮计算也越慢。' },
  },
  {
    id: 'physics', title: { en: 'Change how heat moves', zh: '改变热量的去向' }, unlock: ['physics'], action: 'physics-applied', target: '.slab-physics label',
    cue: { kind: 'tap', en: 'Flip the cooling switch', zh: '切换辐射冷却' },
    body: { en: 'Each switch starts a fresh run. Radiation carries heat away; diffusion shares heat between neighbours.', zh: '切换后从初态重算。辐射把热量带出气体，扩散在邻近粒子间传热。' },
  },
  {
    id: 'energy', title: { en: 'Follow the energy', zh: '追踪能量去了哪里' }, unlock: ['energy'], target: '.slab-energy',
    cue: { kind: 'inspect', en: 'Compare the three curves', zh: '比较三条能量曲线' },
    body: { en: 'Pressure drives motion and radiation carries energy away. Select a time on the graph to see the gas and all three energies at the cursor.', zh: '压强推动气体运动，辐射把能量带走。点选图中时刻，可以对照游标处的三种能量和当时的气体。' },
  },
  {
    id: 'source', title: { en: 'Open the original snapshot', zh: '打开原程序快照' }, unlock: ['source'], action: 'source-loaded', target: '[data-mode="reference"]',
    cue: { kind: 'tap', en: 'Open the supernova snapshot', zh: '打开超新星快照' },
    body: { en: 'Inspect one saved frame from the original Python supernova run.', zh: '查看原始 Python 超新星模拟保存的一帧气体状态。' },
  },
  {
    id: 'limits', title: { en: 'Explore the model limits', zh: '查看模型限制' }, unlock: ['details'], target: '.slab-details summary',
    cue: { kind: 'inspect', en: 'Open the model notes', zh: '展开模型说明' },
    body: { en: 'Check resolution, source settings and boundaries before interpreting a feature.', zh: '解释云图中的结构前，可先核对分辨率、源项和边界。' },
  },
];

export function isSphFeatureAvailable(group, tutorial) {
  if (!tutorial) return true;
  if (tutorial.prompting) return false;
  if (!tutorial.active) return true;
  const index = SPH_TUTORIAL_STEPS.findIndex(step => step.id === tutorial.stepId);
  return SPH_TUTORIAL_STEPS.slice(0, index + 1).some(step => step.unlock?.includes(group));
}

// Pure lifecycle policy: restarting while the question is open must not launch
// hidden integration. A declined question restores the prior playback intent.
export function createSphRunPolicy() {
  let prompting = false, guided = false, savedRunning = false, resumed = false;
  return {
    prompt(running) { savedRunning = running; prompting = true; guided = false; resumed = false; },
    start() { prompting = false; guided = true; resumed = false; },
    restartRunning(mode, running) { return mode === 'live' && !prompting && (guided ? running : true); },
    playChanged(running) { if (running) resumed = true; return resumed && !running; },
    end(started, running) { prompting = false; guided = false; return started ? running : savedRunning; },
    close() { prompting = false; guided = false; resumed = false; },
  };
}
