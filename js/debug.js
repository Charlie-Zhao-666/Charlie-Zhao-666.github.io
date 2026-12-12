import { OrbitScene, MAX_CAMERA_PITCH } from './scene.js';
import { createHomeSystem } from './home-system.js';
import { createState, step, diagnostics } from './physics.js';

const $ = selector => document.querySelector(selector);
const clamp = (value, low = -1, high = 1) => Math.max(low, Math.min(high, value));
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const baselineMotion = 2.8;
let language = 'zh', scene, home, state, paused = reduced, ready = false;
let targetMotion = 11.2, accumulator = 0, last = performance.now(), readoutAt = 0;
let touchStart = null, lastMessage = null;

const text = (zh, en) => language === 'zh' ? zh : en;
function announce(zh, en) { lastMessage = [zh, en]; $('#debugStatus').textContent = text(zh, en); }
function updatePauseLabel() {
  $('#debugPause').textContent = paused ? text('播放', 'Play') : text('暂停', 'Pause');
  $('#debugPause').setAttribute('aria-label', paused ? text('播放模拟', 'Play simulation') : text('暂停模拟', 'Pause simulation'));
}
function updateAmplitude() {
  const multiplier = Number($('#debugAmplitude').value);
  targetMotion = baselineMotion * multiplier;
  $('#debugAmplitudeValue').textContent = multiplier.toFixed(2) + '×';
  $('#debugAmplitude').setAttribute('aria-valuetext', text(`原首页的 ${multiplier.toFixed(2)} 倍`, `${multiplier.toFixed(2)} times the original homepage`));
  $('#debugAmplitude').style.setProperty('--range-progress', ((multiplier - 3) / 2 * 100) + '%');
  $('#debugYaw').textContent = '±' + (.16 * targetMotion * 180 / Math.PI).toFixed(1) + '°';
  $('#debugPitch').textContent = (Math.max(-MAX_CAMERA_PITCH, .1 - .12 * targetMotion) * 180 / Math.PI).toFixed(1) + '° … ' + (Math.min(MAX_CAMERA_PITCH, .1 + .12 * targetMotion) * 180 / Math.PI).toFixed(1) + '°';
}
function setLanguage(next) {
  language = next;
  document.documentElement.lang = next === 'zh' ? 'zh-CN' : 'en';
  document.title = text('视角跟随调试 · Siheng Zhao', 'Pointer follow · Siheng Zhao');
  document.querySelectorAll('[data-zh]').forEach(element => { element.textContent = element.dataset[next]; });
  $('#debugLanguage').textContent = text('EN', '中文');
  $('#debugLanguage').setAttribute('aria-label', text('Switch to English', '切换为中文'));
  $('.debug-brand').setAttribute('aria-label', text('返回个人网站', 'Back to the personal website'));
  $('.debug-header nav').setAttribute('aria-label', text('页面导航', 'Page navigation'));
  $('#debugSpace').setAttribute('aria-label', text('实时三维三体模拟。鼠标移动或方向键调整视角。', 'Live spatial three-body simulation. Move the pointer or use arrow keys to change perspective.'));
  scene?.renderer.domElement.setAttribute('aria-label', text('实时三维引力模拟', 'Live three-dimensional gravitational simulation'));
  updatePauseLabel(); updateAmplitude();
  if (lastMessage) $('#debugStatus').textContent = text(...lastMessage);
}
function updateReadouts() {
  if (!state) return;
  const energy = diagnostics(state, home.softening);
  $('#debugTime').textContent = state.time.toFixed(2);
  $('#debugTotal').textContent = energy.total.toFixed(5);
  $('#debugPotential').textContent = energy.potential.toFixed(5);
  $('#debugSeed').textContent = String(home.seed);
}
function resetState() {
  state = createState(home.orbit);
  accumulator = 0;
  // Reset the orbit, not the chosen viewpoint or the slider's presentation value.
  const look = scene.look.clone(), distance = scene.distance, frameExtent = scene.frameExtent;
  scene.setOrbit(home.orbit);
  scene.look.copy(look);
  if (Number.isFinite(distance)) scene.distance = distance;
  if (Number.isFinite(frameExtent)) scene.frameExtent = frameExtent;
  scene.update(state, { trail: false, softening: home.softening });
  updateReadouts();
}
function setBusy(busy) {
  for (const id of ['debugPause', 'debugReset', 'debugNewSeed']) $('#' + id).disabled = busy;
  $('#debugLoading').hidden = !busy;
}
async function newSystem(seed, first = false) {
  ready = false; setBusy(true); $('#debugError').hidden = true;
  // Present the loading state before the bounded, synchronous numerical check.
  await new Promise(resolve => requestAnimationFrame(resolve));
  try {
    const candidate = createHomeSystem(seed);
    home = candidate;
    if (!scene) scene = new OrbitScene($('#debugSpace'), { cameraMotion: 11.2, autoFrame: true, interactive: false });
    resetState();
    scene.renderer.domElement.setAttribute('aria-label', text('实时三维引力模拟', 'Live three-dimensional gravitational simulation'));
    ready = true; last = performance.now(); readoutAt = 0;
    if (!first) announce(`已生成新种子 ${home.seed}。`, `New seed ${home.seed} is ready.`);
  } catch (error) {
    $('#debugError').textContent = text('模拟未能准备完成：', 'The simulation could not be prepared: ') + error.message;
    $('#debugError').hidden = false;
    console.error(error);
  } finally {
    setBusy(false);
    if (!ready) { $('#debugPause').disabled = true; $('#debugReset').disabled = true; }
  }
}
function setPointer(clientX, clientY) {
  if (!scene) return;
  const rect = $('#debugSpace').getBoundingClientRect();
  scene.setCameraOffset(clamp((clientX - rect.left) / rect.width * 2 - 1), clamp(1 - (clientY - rect.top) / rect.height * 2));
}
$('#debugSpace').addEventListener('pointermove', event => {
  if (event.pointerType !== 'touch') setPointer(event.clientX, event.clientY);
});
$('#debugSpace').addEventListener('pointerdown', event => {
  if (event.pointerType === 'touch') touchStart = { x: event.clientX, y: event.clientY };
});
$('#debugSpace').addEventListener('pointerup', event => {
  if (event.pointerType === 'touch' && touchStart && Math.hypot(event.clientX - touchStart.x, event.clientY - touchStart.y) < 12) setPointer(event.clientX, event.clientY);
  touchStart = null;
});
$('#debugSpace').addEventListener('pointercancel', () => { touchStart = null; });
$('#debugSpace').addEventListener('keydown', event => {
  const axes = { ArrowLeft: [-.12, 0], ArrowRight: [.12, 0], ArrowUp: [0, .12], ArrowDown: [0, -.12], Home: [0, 0] };
  const change = axes[event.key];
  if (!scene || !change) return;
  event.preventDefault();
  scene.setCameraOffset(event.key === 'Home' ? 0 : clamp(scene.pointer.x + change[0]), event.key === 'Home' ? 0 : clamp(scene.pointer.y + change[1]));
});
// Do not reset the camera when a pointer leaves the scene for a control.
// Pointer and amplitude both retain continuous presentation values through UI use.
$('#debugAmplitude').addEventListener('input', updateAmplitude);
$('#debugPause').addEventListener('click', () => { paused = !paused; accumulator = 0; updatePauseLabel(); });
$('#debugReset').addEventListener('click', () => {
  if (!ready) return;
  resetState(); announce('已恢复当前种子的初始状态。', 'The current seed has returned to its initial state.');
});
$('#debugNewSeed').addEventListener('click', () => newSystem());
$('#debugLanguage').addEventListener('click', () => setLanguage(language === 'zh' ? 'en' : 'zh'));
document.addEventListener('visibilitychange', () => { last = performance.now(); accumulator = 0; });

function animate(now) {
  const elapsed = Math.min(Math.max((now - last) / 1000, 0), .05); last = now;
  if (ready && !document.hidden) {
    if (!paused) {
      accumulator += elapsed * .46;
      const count = Math.min(60, Math.floor(accumulator / home.orbit.dt));
      try {
        for (let i = 0; i < count; i++) step(state, home.orbit.dt, 'rk4', home.softening);
        accumulator -= count * home.orbit.dt;
      } catch (error) {
        paused = true; updatePauseLabel();
        $('#debugError').textContent = text('计算已停止：', 'Integration stopped: ') + error.message;
        $('#debugError').hidden = false; console.error(error);
      }
    }
    // Immediate slider feedback, with the scene's existing inertia preserved.
    scene.cameraMotion += (targetMotion - scene.cameraMotion) * (1 - Math.exp(-elapsed / .14));
    scene.update(state, { trail: true, softening: home.softening });
    if (now - readoutAt > 80) { updateReadouts(); readoutAt = now; }
  }
  requestAnimationFrame(animate);
}

$('#debugReduced').hidden = !reduced;
setLanguage('zh');
const suppliedSeed = new URLSearchParams(location.search).get('seed');
newSystem(suppliedSeed === null ? undefined : /^\d+$/.test(suppliedSeed) ? Number(suppliedSeed) : suppliedSeed, true);
requestAnimationFrame(animate);
// Read-only accessors make numerical and interaction QA reproducible.
window.__debugPage = {
  get ready() { return ready; }, get paused() { return paused; },
  get state() { return state; }, get home() { return home; },
  get scene() { return scene; }, get targetMotion() { return targetMotion; },
};
