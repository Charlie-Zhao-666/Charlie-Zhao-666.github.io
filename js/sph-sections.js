const PLANES = { XY: [0, 1, 2], XZ: [0, 2, 1], YZ: [1, 2, 0] };
const AXES = ['x', 'y', 'z'];
const SIDE = 144;

// Sample pixel centres in pc, with row zero at the top (+vertical axis).
// Kernel support in the solver is smaller than half the periodic box.
export function sampleSphSection(frame, plane, offset, side = SIDE) {
  const [horizontal, vertical, normal] = PLANES[plane];
  const { position_pc: positions, particle_volume_pc3: volumes, h_pc: h } = frame;
  const box = frame.config.box_pc, pixel = box / side;
  const support2 = 4 * h * h, normalization = 1 / (Math.PI * h ** 3);
  const density = new Float64Array(side * side);
  const temperature = new Float64Array(side * side);
  const weights = new Float64Array(side * side);
  for (let i = 0; i < positions.length; i++) {
    const pos = positions[i];
    const delta = pos[normal] - offset;
    const dz = delta - box * Math.round(delta / box);
    const radius2 = support2 - dz * dz;
    if (radius2 <= 0) continue;
    const column = (pos[horizontal] + box / 2) / pixel - .5;
    const row = (box / 2 - pos[vertical]) / pixel - .5;
    const radius = Math.sqrt(radius2) / pixel;
    const weightScale = volumes[i] * normalization;
    for (let y = Math.ceil(row - radius); y <= row + radius; y++) {
      const dy = (y - row) * pixel;
      const width = Math.sqrt(Math.max(0, radius2 - dy * dy)) / pixel;
      const start = ((y + side) % side) * side;
      for (let x = Math.ceil(column - width); x <= column + width; x++) {
        const dx = (x - column) * pixel;
        const q = Math.sqrt(dx * dx + dy * dy + dz * dz) / h;
        if (q >= 2) continue;
        const kernel = q < 1 ? 1 - 1.5 * q * q + .75 * q ** 3 : .25 * (2 - q) ** 3;
        const index = start + (x + side) % side;
        const weight = weightScale * kernel;
        // V_i n_i gives mass divided by mean particle mass in consistent units.
        density[index] += weight * frame.number_density_cm3[i];
        temperature[index] += weight * frame.temperature_K[i];
        weights[index] += weight;
      }
    }
  }
  let covered = 0;
  for (let j = 0; j < weights.length; j++) {
    if (weights[j] > 0) {
      temperature[j] /= weights[j];
      covered++;
    } else {
      temperature[j] = NaN;
    }
  }
  return { density, temperature, covered };
}

const TEXT = {
  en: {
    title: 'Gas cross-sections', plane: 'Section plane', position: 'Plane position', field: 'Colour by',
    temperature: 'Temperature', density: 'Total number density',
    method: 'Each pixel samples the 3D gas at the selected depth using the simulation’s smoothing kernel.',
    tempMethod: 'Temperature is a volume-weighted kernel average.', densityMethod: 'Number density comes from the kernel-weighted particle masses.',
    scale: 'Log scale · range on this plane', uniform: 'Uniform on this plane',
    noData: 'No particle kernels reach this plane. Try moving it towards the centre.',
    gaps: 'Hatched areas have no kernel coverage.', noCanvas: 'The section image is unavailable on this device.',
  },
  zh: {
    title: '三维气体剖面', plane: '剖面方向', position: '剖面位置', field: '着色物理量',
    temperature: '温度', density: '总粒子数密度',
    method: '每个像素都用模拟的三维平滑核，在选定深度取样。',
    tempMethod: '温度按粒子体积和平滑核加权平均。', densityMethod: '总粒子数密度由平滑核加权后的粒子质量换算。',
    scale: '对数色标 · 当前平面范围', uniform: '此平面上数值均匀',
    noData: '这个平面没有粒子平滑核覆盖。可将剖面移向中心。',
    gaps: '斜线区域没有粒子平滑核覆盖。', noCanvas: '此设备无法绘制剖面图。',
  },
};

// Use the laboratory's colour sequence on a logarithmic scale.
const stops = [[83, 110, 171], [93, 183, 201], [183, 213, 188], [234, 201, 138], [239, 146, 98]];
const colours = Array.from({ length: 256 }, (_, i) => {
  const t = i / 255 * (stops.length - 1), k = Math.min(Math.floor(t), stops.length - 2);
  return stops[k].map((channel, j) => Math.round(channel + (stops[k + 1][j] - channel) * (t - k)));
});
const number = new Intl.NumberFormat('en', { maximumSignificantDigits: 3, useGrouping: false });
const unit = field => field === 'density' ? 'cm⁻³' : 'K';
function scaleNumber(value) {
  return value >= 1e4 || value < .001 ? value.toExponential(2) : number.format(value);
}

export function createSphSections(host, { onColorChange } = {}) {
  host.hidden = true;
  host.innerHTML = `
    <details class="sph-section" open>
      <summary><span data-section-text="title"></span><span class="sph-section-time"></span></summary>
      <div class="sph-section-body">
        <div class="sph-section-controls">
          <label><span data-section-text="plane"></span>
            <select class="sph-section-plane"><option>XY</option><option>XZ</option><option>YZ</option></select>
          </label>
          <label class="sph-section-depth"><span data-section-text="position"></span>
            <span class="sph-section-coordinate"></span><input type="range" value="0">
          </label>
          <label><span data-section-text="field"></span><select class="sph-section-field">
            <option value="temperature" data-section-text="temperature"></option>
            <option value="density" data-section-text="density"></option>
          </select></label>
          <p class="sph-section-method"></p>
        </div>
        <div class="sph-section-figure">
          <div class="sph-section-plot">
            <span class="sph-section-y-name"></span>
            <div class="sph-section-y-ticks" aria-hidden="true"><span></span><span>0</span><span></span></div>
            <div class="sph-section-map"><canvas role="img"></canvas><p class="sph-section-empty" hidden></p></div>
            <div class="sph-section-x-ticks" aria-hidden="true"><span></span><span>0</span><span></span></div>
            <span class="sph-section-x-name"></span>
          </div>
          <div class="sph-section-key">
            <div class="sph-section-key-title"></div><div class="sph-section-key-bar" aria-hidden="true"></div>
            <div class="sph-section-key-ticks"></div><div class="sph-section-key-note"></div>
          </div>
          <p class="sph-section-gaps" hidden></p>
        </div>
      </div>
    </details>`;
  const find = selector => host.querySelector(selector);
  const details = find('details'), canvas = find('canvas'), context = canvas.getContext('2d');
  canvas.width = canvas.height = SIDE;
  const plane = find('.sph-section-plane'), depth = find('input'), field = find('.sph-section-field');
  const empty = find('.sph-section-empty'), key = find('.sph-section-key');
  const gaps = find('.sph-section-gaps');
  let snapshot = null, language = 'en', samples = null, request = null;
  function paint() {
    request = null;
    if (!snapshot || !details.open) return;
    const text = TEXT[language];
    const shape = plane.value, offset = depth.valueAsNumber;
    const [u, v, w] = PLANES[shape].map(index => AXES[index]);
    const coordinate = `${w} = ${number.format(offset)} pc`;
    depth.setAttribute('aria-valuetext', coordinate);
    find('.sph-section-coordinate').textContent = coordinate;
    find('.sph-section-x-name').textContent = u + ' (pc)';
    find('.sph-section-y-name').textContent = v + ' (pc)';
    find('.sph-section-method').textContent = text.method + ' ' + (field.value === 'density' ? text.densityMethod : text.tempMethod);
    const fieldTitle = text[field.value] + ' (' + unit(field.value) + ')';
    const description = `${shape} · ${coordinate} · ${fieldTitle}`;
    canvas.setAttribute('aria-label', description);
    if (!samples) samples = sampleSphSection(snapshot, shape, offset);
    const values = samples[field.value];
    const valid = samples.covered > 0 && context;
    empty.hidden = Boolean(valid);
    key.hidden = !valid;
    gaps.hidden = !valid || samples.covered === SIDE * SIDE;
    gaps.textContent = text.gaps;
    if (!valid) {
      context?.clearRect(0, 0, SIDE, SIDE);
      empty.textContent = context ? text.noData : text.noCanvas;
      return;
    }
    let low = Infinity, high = 0;
    for (const value of values) if (value > 0) {
      low = Math.min(low, value);
      high = Math.max(high, value);
    }
    const logLow = Math.log(low), span = Math.log(high) - logLow;
    const uniform = span < 1e-12;
    const bitmap = context.createImageData(SIDE, SIDE);
    for (let i = 0; i < values.length; i++) if (values[i] > 0) {
      const t = uniform ? .5 : (Math.log(values[i]) - logLow) / span;
      const rgb = colours[Math.min(255, Math.max(0, Math.round(255 * t)))];
      bitmap.data.set(rgb, 4 * i);
      bitmap.data[4 * i + 3] = 255;
    }
    context.putImageData(bitmap, 0, 0);
    const min = scaleNumber(low), max = scaleNumber(high);
    const ticks = find('.sph-section-key-ticks');
    ticks.replaceChildren();
    for (const label of uniform ? [min] : [min, max]) {
      const tick = document.createElement('span'); tick.textContent = label; ticks.append(tick);
    }
    find('.sph-section-key-bar').classList.toggle('is-uniform', uniform);
    find('.sph-section-key-title').textContent = fieldTitle;
    find('.sph-section-key-note').textContent = uniform ? text.uniform : text.scale;
    canvas.setAttribute('aria-label', `${description} · ${min}–${max} ${unit(field.value)}`);
  }
  function schedule() {
    if (snapshot && details.open && request === null) request = requestAnimationFrame(paint);
  }
  function onGeometry() { samples = null; schedule(); }
  function changeField() {
    onColorChange?.(field.value);
    schedule();
  }
  plane.addEventListener('change', onGeometry);
  depth.addEventListener('input', onGeometry);
  field.addEventListener('change', changeField);
  details.addEventListener('toggle', schedule);
  function update({ snapshot: next, language: lang, colorBy, completedRun = next?.finished }) {
    if (!completedRun || next?.config?.dimension !== 3 || !next.particle_volume_pc3) next = null;
    if (!next) {
      if (request !== null) cancelAnimationFrame(request);
      request = null; snapshot = null; samples = null; host.hidden = true;
      return;
    }
    const newLanguage = lang === 'zh' ? 'zh' : 'en';
    const newField = colorBy === 'density' ? 'density' : 'temperature';
    if (snapshot === next && language === newLanguage && field.value === newField) return;
    if (snapshot !== next) samples = null;
    if (!snapshot) {
      plane.value = 'XY'; details.open = true;
      const edge = next.config.box_pc / 2;
      depth.min = -edge; depth.max = edge; depth.step = edge / 100; depth.value = 0;
      for (const direction of ['x', 'y']) {
        const ticks = find('.sph-section-' + direction + '-ticks');
        ticks.firstElementChild.textContent = number.format(direction === 'x' ? -edge : edge);
        ticks.lastElementChild.textContent = number.format(direction === 'x' ? edge : -edge);
      }
    }
    snapshot = next; language = newLanguage; field.value = newField;
    host.querySelectorAll('[data-section-text]').forEach(el => { el.textContent = TEXT[language][el.dataset.sectionText]; });
    find('.sph-section-time').textContent = `t = ${snapshot.time_myr.toFixed(4)} Myr`;
    host.hidden = false; schedule();
  }
  return {
    update,
    dispose() {
      if (request !== null) cancelAnimationFrame(request);
      plane.removeEventListener('change', onGeometry); depth.removeEventListener('input', onGeometry);
      field.removeEventListener('change', changeField); details.removeEventListener('toggle', schedule);
      snapshot = null; samples = null; host.hidden = true; host.replaceChildren();
    },
  };
}
