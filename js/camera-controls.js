const BASE_MOTION = 2.8;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/** Bind the homepage controls. The caller supplies elapsed seconds to update. */
export function initCameraControls({ getScene = () => null, getLanguage = () => 'en', getEnabled = () => true } = {}) {
  const input = document.querySelector('#cameraAmplitude');
  const output = document.querySelector('#cameraAmplitudeValue');
  if (!input || !output) return { setLanguage() {}, update() {}, dispose() {} };
  const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
  const compactPortrait = matchMedia('(max-width: 600px) and (max-height: 740px), (max-height: 612.245px)');
  let multiplier = 4, boundScene = null, boundCanvas = null;
  let zoom = 1, zoomTarget = 1, lastWheelAt = -Infinity;
  const isChinese = () => String(getLanguage()).startsWith('zh');
  const setOrientation = () => [input,document.querySelector('#simulationSpeed')].filter(Boolean).forEach(el=>el.setAttribute('aria-orientation',getComputedStyle(el).writingMode.startsWith('vertical')?'vertical':'horizontal'));

  function paintValue() {
    const value = multiplier.toFixed(1);
    input.value = value;
    output.value = value + '×';
    output.textContent = value + '×';
    input.style.setProperty('--range-progress', ((multiplier - 3) / 2 * 100) + '%');
    input.setAttribute('aria-valuetext', isChinese() ? `原跟随幅度的 ${value} 倍` : `${value} times the original follow amplitude`);
  }

  function setLanguage() {
    const zh = isChinese();
    document.querySelector('#cameraAmplitudeLabel').textContent = zh ? '鼠标跟随幅度' : 'Mouse follow';
    document.querySelector('#cameraHint').textContent = zh ? '滚轮缩放，停下后缓慢回到预设视角' : 'Scroll to zoom · slowly returns to the preset view';
    paintValue();
  }

  function onInput() {
    const next = Number(input.value);
    multiplier = Number.isFinite(next) ? clamp(next, 3, 5) : 4;
    paintValue();
  }

  function onWheel(event) {
    if (!getEnabled() || event.ctrlKey || event.metaKey) return;
    if (event.target?.closest?.('input,textarea,select,button,a,label,[role="slider"],[contenteditable="true"]')) return;
    let delta = event.deltaY;
    if (event.deltaMode === 1) delta *= 16;
    else if (event.deltaMode === 2) delta *= Math.max(1, boundCanvas?.clientHeight || innerHeight);
    if (!Number.isFinite(delta) || delta === 0 || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    event.preventDefault();
    const now = performance.now();
    if (now - lastWheelAt > 800) zoomTarget = zoom;
    zoomTarget = clamp(zoomTarget * Math.exp(clamp(delta, -200, 200) * .001), .65, 1.65);
    lastWheelAt = now;
  }

  function bindScene(scene) {
    if (scene === boundScene) return;
    boundCanvas?.removeEventListener('wheel', onWheel);
    if (boundScene) boundScene.zoomFactor = 1;
    boundScene = scene;
    boundCanvas = scene?.renderer?.domElement || null;
    zoom = zoomTarget = 1;
    lastWheelAt = -Infinity;
    if (scene) {
      scene.cameraMotion = BASE_MOTION * multiplier;
      scene.zoomFactor = 1;
    }
    boundCanvas?.addEventListener('wheel', onWheel, { passive: false });
  }

  function update(dt = 1 / 60) {
    const scene = getScene();
    bindScene(scene);
    if (!scene) return;
    const elapsed = Number.isFinite(dt) ? clamp(dt, 0, .1) : 1 / 60;
    const targetMotion = BASE_MOTION * multiplier;
    const amplitudeBlend = motionPreference.matches ? 1 : 1 - Math.exp(-elapsed / .14);
    scene.cameraMotion += (targetMotion - scene.cameraMotion) * amplitudeBlend;
    if (Math.abs(targetMotion - scene.cameraMotion) < .0001) scene.cameraMotion = targetMotion;

    if (!getEnabled()) {
      zoom = zoomTarget = 1;
      lastWheelAt = -Infinity;
    } else {
      const returning = performance.now() - lastWheelAt > 800;
      if (returning) zoomTarget = 1;
      const blend = motionPreference.matches ? 1 : 1 - Math.exp(-elapsed / (returning ? 2.6 : .1));
      zoom += (zoomTarget - zoom) * blend;
      if (Math.abs(zoomTarget - zoom) < .0001) zoom = zoomTarget;
    }
    scene.zoomFactor = clamp(zoom, .65, 1.65);
  }

  input.addEventListener('input', onInput);
  compactPortrait.addEventListener('change', setOrientation);
  setOrientation();
  setLanguage();
  update(0);
  return {
    setLanguage,
    update,
    dispose() {
      input.removeEventListener('input', onInput);
      compactPortrait.removeEventListener('change', setOrientation);
      boundCanvas?.removeEventListener('wheel', onWheel);
      if (boundScene) boundScene.zoomFactor = 1;
      boundScene = boundCanvas = null;
    }
  };
}
