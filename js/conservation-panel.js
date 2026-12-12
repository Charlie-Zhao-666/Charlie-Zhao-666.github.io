import { createConservationBaseline, conservationErrors } from './conservation.js';

const KEYS = ['E', 'Pₓ', 'Pᵧ', 'P𝓏', 'Lₓ', 'Lᵧ', 'L𝓏'];
const SCALES = ['E*', 'P*', 'P*', 'P*', 'L*', 'L*', 'L*'];
const sci = n => Number.isFinite(n) ? (n > 0 ? '+' : '') + n.toExponential(3) : '—';
const sameTime = (a, b) => Math.abs(a - b) <= 32 * Number.EPSILON * Math.max(1, Math.abs(a), Math.abs(b));

export function initConservationPanel(host, { getLanguage = () => 'en' } = {}) {
  let baseline = null, rows = [], selected = 0, lastA = null, lastB = null;
  let labelA = 'RK4', labelB = 'KDK', reference = false;
  host.innerHTML = `<details class="conservation-panel"><summary></summary><p class="conservation-context"></p>
    <div class="conservation-table-wrap"><table><thead><tr><th scope="col"></th><th scope="col" class="conservation-a"></th><th scope="col" class="conservation-b"></th></tr></thead><tbody>
    ${KEYS.map((key, i) => `<tr><th scope="row"><button type="button" data-conservation="${i}" aria-pressed="${i === 0}">${key}</button></th><td data-value-a="${i}">—</td><td data-value-b="${i}">—</td></tr>`).join('')}
    </tbody></table></div><div class="conservation-chart-heading"><span class="conservation-selection"></span><span class="conservation-legend"><span class="conservation-legend-a"></span><span class="conservation-legend-b"></span></span></div>
    <canvas class="conservation-chart" height="150" role="img"></canvas><p class="conservation-chart-note"></p><p class="conservation-formula"></p><p class="conservation-scale"></p></details>`;
  const $ = selector => host.querySelector(selector), $$ = selector => [...host.querySelectorAll(selector)];
  const canvas = $('canvas'), ctx = canvas.getContext('2d'), details = $('details');
  const zh = () => getLanguage() === 'zh';

  function translate() {
    $('summary').innerHTML = zh()
      ? '<span><strong>守恒量检查</strong><small>能量 · 动量 · 角动量｜点击查看归一化误差</small></span>'
      : '<span><strong>Conservation checks</strong><small>Energy · momentum · angular momentum · Explore errors</small></span>';
    $('thead th').textContent = zh() ? '守恒量' : 'Quantity';
    $('.conservation-formula').textContent = zh()
      ? '固定初始尺度：E* = K₀ + |U₀|；P* = √(2ME*)；L* = Rrms P*。表中为 (当前值 − 初始值) / 对应尺度，均无量纲。Rrms 是相对初始质心的质量加权均方根半径；角动量以固定坐标原点计算。'
      : 'Fixed initial scales: E* = K₀ + |U₀|; P* = √(2ME*); L* = Rrms P*. Entries are dimensionless (current − initial) / the corresponding scale. Rrms is the initial mass-weighted RMS radius about the centre of mass; angular momentum uses the fixed coordinate origin.';
    $$('[data-conservation]').forEach(button => {
      button.setAttribute('aria-label', `${zh() ? '查看归一化变化' : 'Show normalized change'} Δ${KEYS[Number(button.dataset.conservation)]} / ${SCALES[Number(button.dataset.conservation)]}`);
    });
    paint();
  }

  function paint() {
    let context = reference ? (zh() ? '参考轨迹数据' : 'Reference trajectory data') : (zh() ? '本次实时积分' : 'Current live integration');
    if (baseline) context += ` · ${zh() ? '固定基准时刻' : 'Fixed baseline time'} t₀ = ${baseline.time.toFixed(4)}`;
    if (lastA && lastB && !sameTime(lastA.time, lastB.time)) {
      context += ` · ${zh() ? '状态时刻不同' : 'States at different times'}: ${labelA} t = ${lastA.time.toFixed(4)}, ${labelB} t = ${lastB.time.toFixed(4)}`;
    }
    $('.conservation-context').textContent = context;
    $('.conservation-a').textContent = labelA; $('.conservation-b').textContent = labelB;
    $('.conservation-legend-a').textContent = labelA; $('.conservation-legend-b').textContent = labelB;
    $$('.conservation-b,[data-value-b],.conservation-legend-b').forEach(el => { el.hidden = !lastB; });
    for (let i = 0; i < 7; i++) {
      $(`[data-value-a="${i}"]`).textContent = sci(lastA?.values[i]);
      $(`[data-value-b="${i}"]`).textContent = sci(lastB?.values[i]);
    }
    $('.conservation-selection').textContent = `Δ${KEYS[selected]} / ${SCALES[selected]}`;
    canvas.setAttribute('aria-label', `${zh() ? '归一化变化随时间' : 'Normalized change versus time'}: Δ${KEYS[selected]} / ${SCALES[selected]}`);
    const rolling = baseline && rows.length && rows[0].time > baseline.time && !sameTime(rows[0].time, baseline.time);
    $('.conservation-chart-note').textContent = rolling
      ? (zh() ? '显示最近采样点；所有变化仍相对固定初始值。时间采用代码单位。' : 'Recent samples; all changes still use the fixed initial baseline. Time is in code units.')
      : (zh() ? '虚线表示相对初始值的零变化；时间采用代码单位。' : 'The dashed line marks zero change from the initial value. Time is in code units.');
    $('.conservation-scale').textContent = baseline
      ? `E* = ${baseline.scales[0].toExponential(3)} · P* = ${baseline.scales[1].toExponential(3)} · L* = ${baseline.scales[2].toExponential(3)}${baseline.scales.some(s => !Number.isFinite(s) || s <= 0) ? (zh() ? ' · — 表示对应尺度为零或不可用，归一化未定义。' : ' · — means the scale is zero or unavailable; normalization is undefined.') : ''}` : '';
    draw();
  }

  function draw() {
    if (!ctx || !details.open) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    const dpr = Math.min(devicePixelRatio || 1, 2), w = rect.width, h = 150;
    canvas.width = w * dpr; canvas.height = h * dpr; ctx.scale(dpr, dpr); ctx.clearRect(0, 0, w, h);
    if (!rows.length) return;
    const activeKeys = lastB ? ['a', 'b'] : ['a'];
    const values = rows.flatMap(row => activeKeys.map(key => row[key]?.values[selected])).filter(Number.isFinite);
    if (!values.length) {
      ctx.font = '12px Manrope,sans-serif'; ctx.fillStyle = '#aab8c9'; ctx.textAlign = 'center';
      ctx.fillText(zh() ? '此项归一化未定义' : 'Normalization undefined', w / 2, h / 2);
      return;
    }
    let lo = Math.min(0, ...values), hi = Math.max(0, ...values), pad = (hi - lo) * .12;
    if (!pad) pad = 1e-15;
    lo -= pad; hi += pad;
    const times = rows.flatMap(row => activeKeys.map(key => row[key]?.time)).filter(Number.isFinite);
    const left = 65, right = w - 10, top = 12, bottom = h - 24;
    const t0 = Math.min(...times), t1 = Math.max(...times);
    const xFor = t => left + (t - t0) / Math.max(t1 - t0, 1e-12) * (right - left);
    const yFor = value => bottom - (value - lo) / (hi - lo) * (bottom - top);
    ctx.font = '11px Manrope,sans-serif'; ctx.fillStyle = '#aab8c9'; ctx.strokeStyle = '#70809635'; ctx.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      const y = top + (bottom - top) * i / 2;
      ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke();
      ctx.fillText((hi - (hi - lo) * i / 2).toExponential(1), 0, y + 3);
    }
    ctx.beginPath(); ctx.setLineDash([3, 4]); ctx.strokeStyle = '#b8c4d577';
    ctx.moveTo(left, yFor(0)); ctx.lineTo(right, yFor(0)); ctx.stroke(); ctx.setLineDash([]);
    for (const [key, color] of [['a', '#efc080'], ['b', '#7cc9e7']]) {
      if (key === 'b' && !lastB) continue;
      ctx.beginPath(); ctx.strokeStyle = color; ctx.lineWidth = 1.5;
      let pen = false, count = 0, lastX = 0, lastY = 0;
      for (const row of rows) {
        const sample = row[key], val = sample?.values[selected];
        if (!Number.isFinite(val)) { pen = false; continue; }
        const x = xFor(sample.time), y = yFor(val);
        if (pen) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        pen = true; count++; lastX = x; lastY = y;
      }
      ctx.stroke();
      if (count === 1) { ctx.beginPath(); ctx.fillStyle = color; ctx.arc(lastX, lastY, 2, 0, 2 * Math.PI); ctx.fill(); }
    }
    ctx.fillStyle = '#aab8c9'; ctx.textAlign = 'left'; ctx.fillText(t0.toFixed(2), left, h - 4);
    ctx.textAlign = 'right'; ctx.fillText(`${t1.toFixed(2)}  t`, right, h - 4); ctx.textAlign = 'left';
  }

  const choose = event => {
    const button = event.target.closest('[data-conservation]');
    if (!button) return;
    selected = Number(button.dataset.conservation);
    $$('[data-conservation]').forEach(el => el.setAttribute('aria-pressed', String(el === button)));
    paint();
  };
  host.addEventListener('click', choose); details.addEventListener('toggle', draw);
  const observer = new ResizeObserver(draw); observer.observe(canvas);
  translate();

  return {
    reset(state, softening) {
      baseline = createConservationBaseline(state, softening);
      lastA = conservationErrors(state, baseline); lastB = null; reference = false;
      rows = [{ time: state.time, a: lastA, b: null }];
      paint();
    },
    update(a, b = null, { nameA = 'RK4', nameB = 'KDK', isReference = false } = {}) {
      if (!baseline) return;
      labelA = nameA; labelB = nameB; reference = isReference;
      lastA = conservationErrors(a, baseline); lastB = b ? conservationErrors(b, baseline) : null;
      const row = { time: a.time, a: lastA, b: lastB }, previous = rows.at(-1);
      if (previous && a.time < previous.time && !sameTime(a.time, previous.time)) rows = [];
      if (rows.length && sameTime(rows.at(-1).time, a.time)) rows[rows.length - 1] = row;
      else rows.push(row);
      if (rows.length > 420) rows.shift();
      paint();
    },
    setLanguage: translate,
    dispose() { host.removeEventListener('click', choose); details.removeEventListener('toggle', draw); observer.disconnect(); },
  };
}
