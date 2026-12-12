/* Ballistics lab · legend metadata, diagnostic readouts and canvas charts (2026-11-19, Claude).
   Display only. Every plotted value and every statistic is a field of a Python DisplayFrame; this module never
   derives a rate, an expectation or an error from other fields. Missing values stay gaps (no interpolation) and
   format as an em dash.
   One STYLES object feeds the map, the telescope legend, chart strokes, chart legends and readout swatches.
   Chart interaction follows the N-body lab: pointer (click/drag chooses the shared time and pauses), box zoom and
   pan tools; right-drag on an axis or the plot rescales; double-click resets; Esc cancels a drag; hover values are
   shown in a reserved readout line below the plot, never over the curves; a full-screen button enlarges the chart. */

import { fmt, translate } from './i18n.js';

export const CURSOR_COLOR = '#ffd447';
export const TABS = ['ballistics', 'prediction', 'loop', 'hits'];

const S = (id, color, dash, marker, unit, quantity) => Object.freeze({ id, label: `legend.${id}`, color, dash: Object.freeze(dash), marker, unit, quantity });
export const STYLES = Object.freeze({
  actual: S('actual', '#c9b79c', [], null, 'm', 'position'),
  observations: S('observations', '#e9edf3', [], 'square', 'm', 'position'),
  prediction: S('prediction', '#c2a7e2', [7, 5], null, 'm', 'position'),
  preview: S('preview', '#a6d7b0', [], null, 'm', 'position'),
  preview_aim: S('preview_aim', '#a6d7b0', [], 'triangle', 'm', 'position'),
  intercept: S('intercept', '#edc889', [], 'diamond', 'm', 'position'),
  command: S('command', '#f3f6fa', [], 'cross', 'm', 'position'),
  feedback: S('feedback', '#93c9f6', [], 'ring', 'm', 'position'),
  shell: S('shell', '#f3f0e9', [], 'dot', 'm', 'position'),
  hit: S('hit', '#f39a8c', [], 'xbold', 'm', 'position'),
  miss: S('miss', '#8fa3b3', [], 'x', 'm', 'position'),
  range: S('range', '#6f8aa0', [5, 5], null, 'km', 'range'),
  tof: S('tof', '#93c9f6', [], null, 's', 'time'),
  distance: S('distance', '#edc889', [6, 4], null, 'km', 'range'),
  range_error: S('range_error', '#93c9f6', [], null, 'm', 'range error'),
  bearing_error: S('bearing_error', '#a6d7b0', [2, 3], null, 'mrad', 'angle error'),
  ack_error: S('ack_error', '#edc889', [], 'dot', 'm', 'range error'),
  table_range: S('table_range', '#93c9f6', [], null, '°', 'elevation'),
  table_tof: S('table_tof', '#edc889', [6, 4], null, 's', 'time'),
  apex: S('apex', '#a6d7b0', [], null, 'm', 'height'),
  trajectory: S('trajectory', '#93c9f6', [], null, 'm', 'height'),
  root_curve: S('root_curve', '#93c9f6', [], null, 's', 'residual'),
  root_candidate: S('root_candidate', '#edc889', [], 'ring', 's', 'residual'),
  root_chosen: S('root_chosen', '#a6d7b0', [], 'diamond', 's', 'residual'),
  ellipse: S('ellipse', '#edc889', [5, 4], null, 'm', 'position'),
  gun_now: S('gun_now', '#ffffff', [], 'ring', '°', 'elevation'),
  nominal: S('nominal', '#93c9f6', [], 'ring', 'm', 'position'),
  cursor: S('cursor', CURSOR_COLOR, [], null, 's', 'time'),
});

// ------------------------------------------------------------------ marker glyphs (canvas and SVG share geometry)
const MARKER_POINTS = {
  diamond: r => [[0, -r], [r, 0], [0, r], [-r, 0]],
  triangle: r => [[0, -r], [r * 0.9, r * 0.6], [-r * 0.9, r * 0.6]],
  square: r => [[-r * 0.7, -r * 0.7], [r * 0.7, -r * 0.7], [r * 0.7, r * 0.7], [-r * 0.7, r * 0.7]],
};
/** Draws one marker on a canvas context with the style's colour. */
export function drawMarker(ctx, marker, x, y, r, color, { fill = null, width = 2 } = {}) {
  ctx.save();
  ctx.strokeStyle = color; ctx.fillStyle = fill || color; ctx.lineWidth = width; ctx.setLineDash([]);
  ctx.beginPath();
  if (MARKER_POINTS[marker]) {
    MARKER_POINTS[marker](r).forEach(([dx, dy], i) => (i ? ctx.lineTo(x + dx, y + dy) : ctx.moveTo(x + dx, y + dy)));
    ctx.closePath();
    if (fill) ctx.fill();
    ctx.stroke();
  } else if (marker === 'ring') {
    ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  } else if (marker === 'dot') {
    ctx.arc(x, y, Math.max(1.5, r * 0.45), 0, Math.PI * 2); ctx.fill();
  } else if (marker === 'cross') {
    const g = r * 0.3;
    ctx.moveTo(x - r, y); ctx.lineTo(x - g, y); ctx.moveTo(x + g, y); ctx.lineTo(x + r, y);
    ctx.moveTo(x, y - r); ctx.lineTo(x, y - g); ctx.moveTo(x, y + g); ctx.lineTo(x, y + r);
    ctx.stroke();
  } else if (marker === 'x' || marker === 'xbold') {
    const k = r * 0.7; ctx.lineWidth = marker === 'xbold' ? width + 0.5 : Math.max(1, width - 0.5);
    ctx.moveTo(x - k, y - k); ctx.lineTo(x + k, y + k); ctx.moveTo(x - k, y + k); ctx.lineTo(x + k, y - k);
    ctx.stroke();
  }
  ctx.restore();
}

function svgMarker(marker, cx, cy, r, color) {
  if (MARKER_POINTS[marker]) return `<polygon points="${MARKER_POINTS[marker](r).map(([dx, dy]) => `${cx + dx},${cy + dy}`).join(' ')}" fill="none" stroke="${color}" stroke-width="1.6"/>`;
  if (marker === 'ring') return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="1.6"/>`;
  if (marker === 'dot') return `<circle cx="${cx}" cy="${cy}" r="${Math.max(1.5, r * 0.45)}" fill="${color}"/>`;
  if (marker === 'cross') return `<path d="M${cx - r} ${cy}H${cx + r}M${cx} ${cy - r}V${cy + r}" stroke="${color}" stroke-width="1.6"/>`;
  if (marker === 'x' || marker === 'xbold') { const k = r * 0.7; return `<path d="M${cx - k} ${cy - k}L${cx + k} ${cy + k}M${cx - k} ${cy + k}L${cx + k} ${cy - k}" stroke="${color}" stroke-width="${marker === 'xbold' ? 2.2 : 1.4}"/>`; }
  return '';
}

/** SVG swatch built from the same style object as the marks it explains. */
export function legendSwatch(style) {
  const dash = style.dash.length ? ` stroke-dasharray="${style.dash.join(' ')}"` : '';
  const line = style.marker ? '' : `<line x1="2" y1="7" x2="26" y2="7" stroke="${style.color}" stroke-width="2"${dash}/>`;
  return `<svg class="blab-swatch" viewBox="0 0 28 14" width="28" height="14" aria-hidden="true" focusable="false">${line}${style.marker ? svgMarker(style.marker, 14, 7, 5, style.color) : ''}</svg>`;
}

const escapeHTML = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Legend list markup for style ids, in order. */
export function legendHTML(ids, t) {
  return ids.map(id => STYLES[id]).filter(Boolean).map(style => `<li data-legend="${style.id}">${legendSwatch(style)}<span>${escapeHTML(t(style.label))}</span></li>`).join('');
}

// ------------------------------------------------------------------ data helpers
const finite = value => typeof value === 'number' && Number.isFinite(value);
/** [[t, value|null], ...] straight from frames; non-finite or missing values stay gaps. */
export function seriesFromFrames(frames, accessor) {
  const out = [];
  for (const frame of frames || []) {
    if (!frame || !finite(frame.t)) continue;
    let value = null;
    try { value = accessor(frame); } catch { value = null; }
    out.push([frame.t, finite(value) ? value : null]);
  }
  return out;
}

/** Plot only Python's solver samples and roots; null samples remain gaps. */
export function interceptSeries(frame) {
  const d = frame?.intercept || {};
  const root = r => finite(r?.tof) && finite(r?.residual) ? [[r.tof, r.residual]] : [];
  return [
    { style: STYLES.root_curve, axis: 'left', kind: 'line', points: (d.samples || []).map(p => [p[0], finite(p[1]) ? p[1] : null]) },
    { style: STYLES.root_candidate, axis: 'left', kind: 'points', points: (d.candidates || []).flatMap(root) },
    { style: STYLES.root_chosen, axis: 'left', kind: 'points', points: root(d.chosen) },
  ];
}
export function salvoEllipsePoints(frame, salvo) {
  const e = frame?.dispersion?.last_salvo;
  return salvo != null && e?.salvo_id === salvo ? (e.points || []).map(p => [p.x, p.y]) : [];
}
/** Expand plotting domains to the same metres per pixel, including during zoom/pan. */
export function equalAspectDomains(d, area) {
  if (!d?.left || !area?.w || !area?.h) return d;
  const x = [...d.x], y = [...d.left];
  const unit = Math.max((x[1] - x[0]) / area.w, (y[1] - y[0]) / area.h);
  const expand = (v, span) => { const mid = (v[0] + v[1]) / 2; return [mid - span / 2, mid + span / 2]; };
  return { ...d, x: expand(x, unit * area.w), left: expand(y, unit * area.h) };
}

/** Round axis ticks covering [min, max]. */
export function niceTicks(min, max, count = 5) {
  if (!finite(min) || !finite(max)) return [];
  if (min === max) { const pad = Math.abs(min) * 0.1 || 1; min -= pad; max += pad; }
  const raw = (max - min) / Math.max(1, count);
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * magnitude).find(s => s >= raw) || raw;
  const ticks = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) ticks.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return ticks;
}

function tickLabel(value, ticks) {
  const step = ticks.length > 1 ? Math.abs(ticks[1] - ticks[0]) : Math.abs(value) || 1;
  const digits = Math.max(0, Math.min(4, -Math.floor(Math.log10(step) + 1e-9)));
  return value.toFixed(digits);
}

// ------------------------------------------------------------------ readouts (fixed rows per tab)
const row = (key, label, value) => ({ key, label, value: value === undefined || value === null ? '—' : String(value) });
const count = value => (Array.isArray(value) ? String(value.length) : '—');

export function correctionText(i18n, correction) {
  if (!correction) return i18n.t('scope_no_correction');
  const phase = i18n.status('phase', correction.phase);
  if (!finite(correction.du)) return phase;
  return i18n.t('correction_label', { id: correction.input_id ?? '—', du: fmt.signed(correction.du, 2), phase });
}

/** Readout rows for a diagnostics tab. The same keys are returned with or without data. */
export function readoutRows(tab, frame, i18n) {
  const { t } = i18n;
  const f = frame || {};
  const s = f.solution || {};
  const c = f.control || {};
  if (tab === 'ballistics') {
    const b = f.ballistics || {};
    return [
      row('identity', t('rd.identity'), b.identity_key ? String(b.identity_key) : null),
      row('time_scale', t('rd.time_scale'), fmt.number(b.time_scale, 2)),
      row('table_rows', t('rd.table_rows'), count(b.rows)),
      row('gun_elevation', t('rd.gun_elevation'), fmt.degrees(c.elevation, 3)),
      row('gun_range', t('rd.gun_range'), fmt.km(c.distance)),
      row('tof', t('rd.tof'), s.ok ? fmt.seconds(s.tof) : '—'),
    ];
  }
  if (tab === 'prediction') {
    const target = f.target || {};
    const track = f.track || {};
    return [
      row('solution_status', t('rd.solution_status'), frame ? i18n.status('reason', s.ok ? 'ready' : s.reason) : '—'),
      row('intercept_range', t('rd.intercept_range'), s.ok ? fmt.km(s.distance) : '—'),
      row('bearing', t('rd.bearing'), s.ok ? fmt.degrees(s.bearing, 2) : '—'),
      row('launch', t('rd.launch'), s.ok ? fmt.seconds(s.launch, 2) : '—'),
      row('wait', t('rd.wait'), fmt.seconds(s.wait)),
      row('track_model', t('rd.track_model'), i18n.status('track_model', track.model)),
      row('track_quality', t('rd.track_quality'), i18n.status('track_quality', track.quality)),
      row('track_age', t('rd.track_age'), fmt.seconds(track.age)),
      row('track_fresh', t('rd.track_fresh'), fmt.bool(track.fresh, t)),
      row('track_rejected', t('rd.track_rejected'), fmt.integer(track.rejected)),
      row('tof', t('rd.tof'), s.ok ? fmt.seconds(s.tof, 2) : '—'),
      row('residual', t('rd.residual'), s.ok ? `${fmt.exp(s.residual, 2)} s` : '—'),
      row('version', t('rd.version'), fmt.integer(s.version)),
      row('target_speed', t('rd.target_speed'), fmt.speed(target.speed)),
      row('target_mode', t('rd.target_mode'), frame ? i18n.status('mode', target.mode) : '—'),
      row('observations', t('rd.observations'), count(f.observations)),
    ];
  }
  if (tab === 'loop') {
    const sight = f.sight || {};
    const error = sight.error || {};
    return [
      row('control_status', t('rd.control_status'), frame ? i18n.status('reason', c.status) : '—'),
      row('safe', t('rd.safe'), fmt.bool(c.safe, t)),
      row('pending', t('rd.pending'), fmt.bool(typeof c.pending === 'boolean' ? c.pending : c.pending == null ? null : true, t)),
      row('u', t('rd.u'), fmt.number(c.u, 2)),
      row('camera_distance', t('rd.camera_distance'), fmt.km(c.camera_distance)),
      row('gun_range', t('rd.gun_range'), fmt.km(c.distance)),
      row('range_error', t('rd.range_error'), fmt.signedMetres(error.range)),
      row('bearing_error', t('rd.bearing_error'), fmt.mrad(error.horizontal)),
      row('correction', t('rd.correction'), frame ? correctionText(i18n, sight.correction) : '—'),
      row('acks', t('rd.acks'), count(c.log)),
    ];
  }
  const st = f.stats || {};
  return [
    row('absolute', t('rd.absolute'), fmt.percent(st.absolute_hit_rate)),
    row('absolute_counts', t('rd.absolute_counts'), finite(st.hits) && finite(st.total_fired) ? t('rd.count_of', { a: st.hits, b: st.total_fired }) : '—'),
    row('settled', t('rd.settled'), fmt.integer(st.settled)),
    row('inflight', t('rd.inflight'), fmt.integer(st.inflight)),
    row('invalid', t('rd.invalid'), fmt.integer(st.invalid)),
    row('relative', t('rd.relative'), fmt.percent(st.relative_hit_rate)),
    row('relative_reason', t('rd.relative_reason'), st.relative_unavailable_reason ? i18n.status('stat_reason', st.relative_unavailable_reason) : '—'),
    row('included', t('rd.included'), fmt.integer(st.relative_salvos_included)),
    row('pending', t('rd.pending_salvos'), fmt.integer(st.relative_salvos_pending)),
    row('excluded', t('rd.excluded'), finite(st.relative_salvos_excluded) ? `${st.relative_salvos_excluded} (${fmt.integer(st.relative_excluded_missing_baseline)} · ${fmt.integer(st.relative_excluded_zero_expectation)})` : '—'),
    row('pooled', t('rd.pooled'), fmt.percent(st.pooled_relative_hit_rate)),
    row('legacy', t('rd.legacy'), fmt.percent(st.hit_rate)),
    row('expectation', t('rd.expectation'), fmt.number(st.expected_hits_stationary, 2)),
  ];
}

/** Per-salvo table rows straight from frame.salvos (ShotBook.salvos, unchanged). */
export function salvoRows(frame, i18n) {
  const salvos = frame?.salvos || {};
  return Object.keys(salvos).map(Number).filter(Number.isFinite).sort((a, b) => a - b).map(id => {
    const r = salvos[id] || salvos[String(id)] || {};
    const state = r.relative_included ? i18n.t('salvo_included') : r.complete === false ? i18n.t('salvo_pending')
      : i18n.t('salvo_excluded', { reason: i18n.status('stat_reason', r.relative_unavailable_reason) });
    return { id, cells: [String(id), fmt.integer(r.fired), fmt.integer(r.settled), fmt.integer(r.hits), fmt.number(r.expected_hits_stationary, 2), fmt.percent(r.relative_hit_rate), state], included: !!r.relative_included };
  });
}

/** Acknowledged corrections straight from frame.control.log (VerticalController.log rows). */
export function ackRows(frame, i18n) {
  return (frame?.control?.log || []).filter(r => r && typeof r === 'object').map(r => ({
    t: finite(r.t) ? r.t : null,
    cells: [String(r.inputId ?? '—'), fmt.number(r.t, 2), fmt.signed(r.before_error, 0), fmt.signed(r.after_error, 0), fmt.number(r.ack_delay, 3), i18n.status('reason', r.mode)],
  }));
}

// ------------------------------------------------------------------ chart
const TOOL_ICONS = {
  pointer: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M5 3l13 8-6 1.5L9 19z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  box: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="4" y="6" width="13" height="10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2.5 2"/><path d="M17 16l4 4" stroke="currentColor" stroke-width="1.6"/></svg>',
  pan: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>',
  reset: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M5 12a7 7 0 1 0 2-5M5 4v4h4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
  full: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
};
export const CHART_TOOLS = ['pointer', 'box', 'pan'];
const FONT = '13px Manrope, "Segoe UI", "Microsoft YaHei", sans-serif';

/** A canvas chart. series: [{style, points:[[x,y|null],...], axis:'left'|'right', kind:'line'|'points'}]. */
export class Chart {
  constructor(container, { i18n, title = '', titleVars = null, xLabel = '', yLabel = '', yRightLabel = null, timeAxis = true, equalAspect = false, onSeek = () => {}, onPause = () => {}, emptyKey = 'chart_empty' } = {}) {
    this.i18n = i18n; this.titleKey = title; this.titleVars = titleVars; this.xLabel = xLabel; this.yLabel = yLabel; this.yRightLabel = yRightLabel;
    this.timeAxis = timeAxis; this.equalAspect = equalAspect; this.onSeek = onSeek; this.onPause = onPause; this.emptyKey = emptyKey;
    this.series = []; this.cursor = null; this.view = null; this.tool = 'pointer'; this.drag = null; this.hover = null; this.verticals = [];
    this.margin = { left: 58, right: 18, top: 10, bottom: 38 };
    const root = this.root = document.createElement('figure');
    root.className = 'blab-chart';
    root.innerHTML = `<header class="blab-chart-head"><h3 class="blab-chart-title"></h3><div class="blab-chart-actions"><div class="blab-chart-tools" role="radiogroup">${CHART_TOOLS.map(tool => `<button type="button" class="blab-icon-btn" role="radio" data-tool="${tool}">${TOOL_ICONS[tool]}</button>`).join('')}</div><button type="button" class="blab-icon-btn" data-ref="reset">${TOOL_ICONS.reset}</button><button type="button" class="blab-icon-btn" data-ref="full">${TOOL_ICONS.full}</button></div></header><ul class="blab-legend blab-chart-legend"></ul><div class="blab-chart-plot"><canvas></canvas><p class="blab-chart-empty" hidden></p></div><p class="blab-chart-readout"></p>`;
    container.append(root);
    this.canvas = root.querySelector('canvas'); this.ctx = this.canvas.getContext('2d');
    this.plot = root.querySelector('.blab-chart-plot'); this.readout = root.querySelector('.blab-chart-readout');
    this.empty = root.querySelector('.blab-chart-empty'); this.legend = root.querySelector('.blab-chart-legend');
    this.toolButtons = [...root.querySelectorAll('[data-tool]')];
    this.toolButtons.forEach(button => button.addEventListener('click', () => this.setTool(button.dataset.tool)));
    root.querySelector('[data-tool]').parentElement.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      const next = CHART_TOOLS[(CHART_TOOLS.indexOf(this.tool) + (event.key === 'ArrowRight' ? 1 : CHART_TOOLS.length - 1)) % CHART_TOOLS.length];
      this.setTool(next); root.querySelector(`[data-tool="${next}"]`).focus();
    });
    root.querySelector('[data-ref="reset"]').addEventListener('click', () => { this.view = null; this.render(); });
    this.fullButton = root.querySelector('[data-ref="full"]');
    this.fullButton.addEventListener('click', () => this.setFullscreen(!root.classList.contains('is-fullscreen')));
    this.onKey = event => { if (event.key === 'Escape') { if (this.drag) this.cancelDrag(); else if (root.classList.contains('is-fullscreen')) this.setFullscreen(false); } };
    document.addEventListener('keydown', this.onKey);
    this.bindPointer();
    this.resize = new ResizeObserver(() => this.render());
    this.resize.observe(this.plot);
    this.setTool('pointer');
    this.refreshText();
  }

  refreshText() {
    const t = this.i18n.t;
    this.root.querySelector('.blab-chart-title').textContent = t(this.titleKey, this.titleVars || undefined);
    this.root.querySelector('.blab-chart-tools').setAttribute('aria-label', t('tool.group'));
    for (const button of this.toolButtons) { const label = t(`tool.${button.dataset.tool}`); button.title = label; button.setAttribute('aria-label', label); }
    const reset = this.root.querySelector('[data-ref="reset"]'); reset.title = t('tool.reset'); reset.setAttribute('aria-label', t('tool.reset'));
    const full = this.root.classList.contains('is-fullscreen') ? t('tool.close') : t('tool.fullscreen');
    this.fullButton.title = full; this.fullButton.setAttribute('aria-label', full);
    this.empty.textContent = t(this.emptyKey);
    this.legend.innerHTML = legendHTML(this.series.map(s => s.style.id).filter((id, i, all) => all.indexOf(id) === i), t);
    this.legend.setAttribute('aria-label', t('legend_aria'));
    this.render();
  }

  setTitle(key, vars = null) { this.titleKey = key; this.titleVars = vars; this.root.querySelector('.blab-chart-title').textContent = this.i18n.t(key, vars || undefined); }

  setTool(tool) {
    if (!CHART_TOOLS.includes(tool)) return;
    this.tool = tool; this.root.dataset.tool = tool;
    for (const button of this.toolButtons) { const on = button.dataset.tool === tool; button.classList.toggle('is-active', on); button.setAttribute('aria-checked', String(on)); button.tabIndex = on ? 0 : -1; }
    this.canvas.style.cursor = this.idleCursor();
  }
  idleCursor() { return this.tool === 'pan' ? 'grab' : this.tool === 'box' ? 'zoom-in' : this.timeAxis ? 'crosshair' : 'default'; }

  setFullscreen(on) {
    this.root.classList.toggle('is-fullscreen', on);
    const t = this.i18n.t; const label = on ? t('tool.close') : t('tool.fullscreen');
    this.fullButton.title = label; this.fullButton.setAttribute('aria-label', label);
    if (on) this.fullButton.focus();
    requestAnimationFrame(() => this.render());
  }

  /** Replaces the data; the zoomed view is kept until reset. verticals: [{x, style}] reference lines from frame values. */
  setSeries(series, { cursor = this.cursor, verticals = [] } = {}) {
    const ids = series.map(s => s.style.id).join();
    const changedLegend = ids !== this.series.map(s => s.style.id).join();
    this.series = series; this.cursor = cursor; this.verticals = verticals;
    if (changedLegend) this.legend.innerHTML = legendHTML(series.map(s => s.style.id).filter((id, i, all) => all.indexOf(id) === i), this.i18n.t);
    this.render();
  }
  setCursor(t) { this.cursor = t; this.render(); }

  // ---------------------------------------------------------------- geometry
  autoDomains() {
    let x0 = Infinity, x1 = -Infinity; const y = { left: [Infinity, -Infinity], right: [Infinity, -Infinity] };
    for (const s of this.series) for (const [px, py] of s.points) {
      if (!finite(px)) continue; x0 = Math.min(x0, px); x1 = Math.max(x1, px);
      if (!finite(py)) continue; const d = y[s.axis === 'right' ? 'right' : 'left']; d[0] = Math.min(d[0], py); d[1] = Math.max(d[1], py);
    }
    for (const v of this.verticals) if (finite(v.x)) { x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); }
    if (!finite(x0)) return null;
    if (x0 === x1) { x0 -= 1; x1 += 1; }
    const pad = d => { if (!finite(d[0])) return null; const span = d[1] - d[0] || Math.abs(d[0]) * 0.2 || 1; return [d[0] - span * 0.06, d[1] + span * 0.06]; };
    return { x: [x0, x1], left: pad(y.left), right: pad(y.right) };
  }
  domains() { const d = this.view || this.autoDomains(); return this.equalAspect && d ? equalAspectDomains(d, this.area()) : d; }
  area() { const m = this.margin; return { x: m.left, y: m.top, w: Math.max(1, this.width - m.left - m.right), h: Math.max(1, this.height - m.top - m.bottom) }; }
  xToPx(x, d) { const a = this.area(); return a.x + (x - d.x[0]) / (d.x[1] - d.x[0]) * a.w; }
  pxToX(px, d) { const a = this.area(); return d.x[0] + (px - a.x) / a.w * (d.x[1] - d.x[0]); }
  yToPx(y, dom) { const a = this.area(); return a.y + a.h - (y - dom[0]) / (dom[1] - dom[0]) * a.h; }
  pxToY(py, dom) { const a = this.area(); return dom[0] + (a.y + a.h - py) / a.h * (dom[1] - dom[0]); }

  // ---------------------------------------------------------------- drawing
  render() {
    const rect = this.plot.getBoundingClientRect();
    if (!(rect.width > 0 && rect.height > 0)) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.width = rect.width; this.height = rect.height;
    if (this.canvas.width !== Math.round(rect.width * dpr) || this.canvas.height !== Math.round(rect.height * dpr)) { this.canvas.width = Math.round(rect.width * dpr); this.canvas.height = Math.round(rect.height * dpr); }
    this.margin.right = this.series.some(s => s.axis === 'right') ? 58 : 18;
    const ctx = this.ctx; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, this.width, this.height);
    const d = this.domains();
    const hasData = !!d && this.series.some(s => s.points.some(p => finite(p[1])));
    this.empty.hidden = hasData;
    const a = this.area();
    ctx.font = FONT; ctx.fillStyle = '#a9b6c6'; ctx.strokeStyle = 'rgba(167,190,220,0.14)'; ctx.lineWidth = 1;
    if (!d) { ctx.beginPath(); ctx.moveTo(a.x, a.y + a.h + 0.5); ctx.lineTo(a.x + a.w, a.y + a.h + 0.5); ctx.strokeStyle = 'rgba(167,190,220,0.35)'; ctx.stroke(); this.syncReadout(); return; }
    const xt = niceTicks(d.x[0], d.x[1], Math.max(3, Math.floor(a.w / 90)));
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (const v of xt) { const px = this.xToPx(v, d); if (px < a.x - 0.5 || px > a.x + a.w + 0.5) continue; ctx.fillText(tickLabel(v, xt), px, a.y + a.h + 6); }
    ctx.fillText(this.xLabel ? this.i18n.t(this.xLabel) : '', a.x + a.w / 2, a.y + a.h + 22);
    for (const side of ['left', 'right']) {
      const dom = d[side]; if (!dom) continue;
      const yt = niceTicks(dom[0], dom[1], Math.max(3, Math.floor(a.h / 46)));
      ctx.textAlign = side === 'left' ? 'right' : 'left'; ctx.textBaseline = 'middle';
      for (const v of yt) {
        const py = this.yToPx(v, dom); if (py < a.y - 0.5 || py > a.y + a.h + 0.5) continue;
        if (side === 'left') { ctx.beginPath(); ctx.moveTo(a.x, Math.round(py) + 0.5); ctx.lineTo(a.x + a.w, Math.round(py) + 0.5); ctx.stroke(); }
        ctx.fillText(tickLabel(v, yt), side === 'left' ? a.x - 6 : a.x + a.w + 6, py);
      }
      const label = side === 'left' ? this.yLabel : this.yRightLabel;
      if (label) { ctx.save(); ctx.translate(side === 'left' ? 13 : this.width - 11, a.y + a.h / 2); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(this.i18n.t(label), 0, 0); ctx.restore(); }
    }
    ctx.save(); ctx.beginPath(); ctx.rect(a.x, a.y, a.w, a.h); ctx.clip();
    for (const v of this.verticals) {
      if (!finite(v.x)) continue; const px = this.xToPx(v.x, d);
      ctx.strokeStyle = v.style.color; ctx.setLineDash(v.style.dash.length ? v.style.dash : [3, 3]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(px, a.y); ctx.lineTo(px, a.y + a.h); ctx.stroke();
    }
    for (const s of this.series) {
      const dom = d[s.axis === 'right' ? 'right' : 'left']; if (!dom) continue;
      ctx.strokeStyle = s.style.color; ctx.lineWidth = 2; ctx.setLineDash(s.style.dash);
      if (s.kind === 'points' || (s.style.marker && s.kind !== 'line')) {
        for (const [px, py] of s.points) if (finite(px) && finite(py)) drawMarker(ctx, s.style.marker || 'dot', this.xToPx(px, d), this.yToPx(py, dom), 5, s.style.color, { width: 1.6 });
        continue;
      }
      ctx.beginPath(); let open = false;
      for (const [px, py] of s.points) {
        if (!finite(px) || !finite(py)) { open = false; continue; } // gaps stay gaps
        const x = this.xToPx(px, d), y = this.yToPx(py, dom);
        if (open) ctx.lineTo(x, y); else { ctx.moveTo(x, y); open = true; }
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    if (this.timeAxis && finite(this.cursor)) {
      const px = this.xToPx(this.cursor, d);
      ctx.strokeStyle = CURSOR_COLOR; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(px, a.y); ctx.lineTo(px, a.y + a.h); ctx.stroke();
    }
    if (this.drag?.kind === 'box') {
      const b = this.drag; ctx.strokeStyle = '#93c9f6'; ctx.setLineDash([4, 3]); ctx.lineWidth = 1;
      ctx.strokeRect(Math.min(b.x0, b.x1), Math.min(b.y0, b.y1), Math.abs(b.x1 - b.x0), Math.abs(b.y1 - b.y0)); ctx.setLineDash([]);
    }
    if (this.hover) { ctx.strokeStyle = 'rgba(233,237,243,0.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(this.hover.px, a.y); ctx.lineTo(this.hover.px, a.y + a.h); ctx.stroke(); }
    ctx.restore();
    this.syncReadout();
  }

  valueAt(series, x) {
    let best = null, gap = Infinity;
    for (const p of series.points) { if (!finite(p[0])) continue; const g = Math.abs(p[0] - x); if (g < gap) { gap = g; best = p; } }
    return best;
  }
  syncReadout() {
    const d = this.domains();
    const x = this.hover ? this.hover.x : this.timeAxis ? this.cursor : null;
    if (!d || !finite(x)) { this.readout.textContent = this.i18n.t('hover_none'); return; }
    const parts = [this.timeAxis ? `t = ${x.toFixed(2)} s` : `${this.i18n.t(this.xLabel)} ${x.toFixed(3)}`];
    for (const s of this.series) {
      const p = this.valueAt(s, x);
      const value = p && finite(p[1]) ? `${p[1].toFixed(Math.abs(p[1]) >= 100 ? 0 : Math.abs(p[1]) >= 1 ? 2 : 4)} ${s.style.unit}` : '—';
      parts.push(`${this.i18n.t(s.style.label)} ${value}`);
    }
    this.readout.textContent = parts.join(' · ');
  }

  // ---------------------------------------------------------------- interaction
  bindPointer() {
    const c = this.canvas;
    const local = e => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const inside = (x, y) => { const a = this.area(); return x >= a.x && x <= a.x + a.w && y >= a.y && y <= a.y + a.h; };
    const clampX = x => { const a = this.area(); return Math.max(a.x, Math.min(a.x + a.w, x)); };
    const clampY = y => { const a = this.area(); return Math.max(a.y, Math.min(a.y + a.h, y)); };
    const axisAt = (x, y) => { const a = this.area(); if (y >= a.y && y <= a.y + a.h && x < a.x) return 'left'; if (y >= a.y && y <= a.y + a.h && x > a.x + a.w) return 'right'; if (x >= a.x && x <= a.x + a.w && y > a.y + a.h) return 'x'; return null; };
    c.addEventListener('contextmenu', e => e.preventDefault());
    c.addEventListener('pointerdown', e => {
      const d = this.domains(); if (!d || this.drag) return;
      const { x, y } = local(e); const axis = axisAt(x, y);
      if (e.button === 2 && this.tool !== 'box' && (inside(x, y) || axis)) {
        e.preventDefault();
        this.drag = { kind: 'scale', id: e.pointerId, x0: x, y0: y, axis, start: structuredClone(d), before: this.view && structuredClone(this.view), ax: this.pxToX(x, d) };
      } else if (e.button === 0 && inside(x, y) && this.tool === 'pointer' && this.timeAxis) {
        e.preventDefault(); this.drag = { kind: 'seek', id: e.pointerId }; this.onPause(); this.seekTo(this.pxToX(clampX(x), d));
      } else if (e.button === 0 && inside(x, y) && this.tool === 'box') {
        e.preventDefault(); this.drag = { kind: 'box', id: e.pointerId, x0: x, y0: y, x1: x, y1: y };
      } else if (e.button === 0 && (inside(x, y) || axis) && this.tool === 'pan') {
        e.preventDefault(); this.drag = { kind: 'pan', id: e.pointerId, x0: x, y0: y, axis, start: structuredClone(d), before: this.view && structuredClone(this.view) }; c.style.cursor = 'grabbing';
      } else return;
      c.setPointerCapture?.(e.pointerId);
    });
    c.addEventListener('pointermove', e => {
      const { x, y } = local(e); const d = this.domains();
      if (this.drag && e.pointerId === this.drag.id && d) {
        const g = this.drag, a = this.area();
        if (g.kind === 'seek') this.seekTo(this.pxToX(clampX(x), d));
        else if (g.kind === 'box') { g.x1 = clampX(x); g.y1 = clampY(y); this.render(); }
        else if (g.kind === 'pan') {
          const dx = (x - g.x0) / a.w * (g.start.x[1] - g.start.x[0]);
          const next = structuredClone(g.start);
          if (g.axis !== 'left' && g.axis !== 'right') next.x = [g.start.x[0] - dx, g.start.x[1] - dx];
          for (const side of ['left', 'right']) if (g.start[side] && (!g.axis || g.axis === side || (g.axis !== 'x' && side === 'left'))) { const dy = (y - g.y0) / a.h * (g.start[side][1] - g.start[side][0]); next[side] = [g.start[side][0] + dy, g.start[side][1] + dy]; }
          this.view = next; this.render();
        } else if (g.kind === 'scale') {
          const next = structuredClone(g.start);
          if (g.axis !== 'left' && g.axis !== 'right') { const k = Math.exp(-(x - g.x0) / 120); next.x = [g.ax - (g.ax - g.start.x[0]) * k, g.ax + (g.start.x[1] - g.ax) * k]; }
          for (const side of ['left', 'right']) if (g.start[side] && g.axis !== 'x' && (!g.axis || g.axis === side)) { const k = Math.exp((y - g.y0) / 120); const mid = this.pxToY(g.y0, g.start[side]); next[side] = [mid - (mid - g.start[side][0]) * k, mid + (g.start[side][1] - mid) * k]; }
          this.view = next; this.render();
        }
        return;
      }
      if (d && inside(x, y)) { this.hover = { px: x, x: this.pxToX(x, d) }; this.render(); }
      else if (this.hover) { this.hover = null; this.render(); }
    });
    const finish = e => {
      const g = this.drag; if (!g || (e.pointerId !== undefined && e.pointerId !== g.id)) return;
      this.drag = null; c.style.cursor = this.idleCursor();
      if (g.kind === 'box') {
        const d = this.domains();
        if (d && Math.abs(g.x1 - g.x0) > 6 && Math.abs(g.y1 - g.y0) > 6) {
          const next = structuredClone(d); next.x = [this.pxToX(Math.min(g.x0, g.x1), d), this.pxToX(Math.max(g.x0, g.x1), d)];
          for (const side of ['left', 'right']) if (d[side]) next[side] = [this.pxToY(Math.max(g.y0, g.y1), d[side]), this.pxToY(Math.min(g.y0, g.y1), d[side])];
          this.view = next;
        }
      }
      this.render();
    };
    c.addEventListener('pointerup', finish);
    c.addEventListener('pointercancel', e => { if (this.drag && e.pointerId === this.drag.id) this.cancelDrag(); });
    c.addEventListener('lostpointercapture', finish);
    c.addEventListener('pointerleave', () => { if (this.hover && !this.drag) { this.hover = null; this.render(); } });
    c.addEventListener('dblclick', () => { this.view = null; this.render(); });
  }
  seekTo(t) { this.cursor = t; this.onSeek(t); this.render(); }
  cancelDrag() {
    const g = this.drag; this.drag = null; this.canvas.style.cursor = this.idleCursor();
    if (g && (g.kind === 'pan' || g.kind === 'scale')) this.view = g.before;
    this.render();
  }
  dispose() { this.resize.disconnect(); document.removeEventListener('keydown', this.onKey); this.root.remove(); }
}

/** Plain translation helper for modules that hold only a language code. */
export const tr = (lang, key, vars) => translate(lang, key, vars);
