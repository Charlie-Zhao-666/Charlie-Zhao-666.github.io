/* Ballistics lab · telescope renderer and input (2026-11-19, Claude).
   Display only. Every telescope position is a normalized viewport coordinate (u right, v down) produced by the
   shared Python sight core (DisplayFrame.sight); this module multiplies it by the canvas size and does nothing
   else with geometry: no projection, no inverse projection, no camera maths, no world geometry of its own.
   Sky/behind/out-of-range marks arrive with null coordinates and a reason, which is shown as text. Marks off the
   view are drawn at Python's edge position. Earlier feedback positions (the faint trail) are reused only while
   every camera parameter is identical.
   Input: pointer drags send incremental normalized displacement; release, cancel, lost capture, window blur and
   external cancel all end a drag exactly once. Enter fires once per physical press (repeats ignored); Space is
   left to the page, where it pauses. Arrow keys nudge the crosshair; the wheel sends a bounded presentation zoom. */

import { STYLES, drawMarker } from './charts.js';
import { hasKey, fmt } from './i18n.js';

export const EDGE_INSET = 18;
export const ZOOM_MIN = 1;
export const ZOOM_MAX = 8;
export const ZOOM_STEP = 1.25;
export const KEY_STEP = 0.004;
const MARKERS = { target: STYLES.intercept, command: STYLES.command, feedback: STYLES.feedback };
const MARKER_IDS = Object.keys(MARKERS);
const COLORS = { bg: '#070b13', sky: '#0b1626', sea: '#0d2433', horizon: '#7d97ad', grid: 'rgba(147,201,246,0.20)', hull: '#a9b9c8', superstructure: '#6f8193', reticle: '#41596e', text: '#e9edf3', muted: '#a9b6c6' };
const FONT = '13px Manrope, "Segoe UI", "Microsoft YaHei", sans-serif';
const FONT_BOLD = '600 13px Manrope, "Segoe UI", "Microsoft YaHei", sans-serif';

const finite = value => typeof value === 'number' && Number.isFinite(value);
/** Runtime code → label, trying groups in order; unknown codes are named explicitly. */
export function codeText(t, value, ...groups) {
  if (value === null || value === undefined || value === '') return '—';
  const group = groups.find(name => hasKey(`${name}.${value}`));
  return group ? t(`${group}.${value}`) : t('unknown_status', { status: String(value) });
}
const code = (t, group, value) => codeText(t, value, group);

/** Normalized [u, v] or {x: u, y: v} → canvas pixels; null when unusable. */
export function toPixels(point, width, height) {
  let u, v;
  if (Array.isArray(point) && point.length >= 2) [u, v] = point;
  else if (point && typeof point === 'object') ({ x: u, y: v } = point);
  else return null;
  return finite(u) && finite(v) ? [u * width, v * height] : null;
}

const cameraKey = sight => {
  const camera = sight?.camera || {};
  return JSON.stringify(Object.keys(camera).sort().map(key => [key, camera[key]]).filter(([, v]) => ['number', 'string'].includes(typeof v)));
};
const feedbackPoint = sight => {
  const m = (sight?.markers || []).find(item => item && item.id === 'feedback');
  const s = m?.screen;
  return s && s.visible && finite(s.x) && finite(s.y) ? [s.x, s.y] : null;
};

/** Faint trail of earlier feedback positions, valid only under an identical camera. */
export function createTrail(length = 6) {
  let key = null, points = [];
  return {
    push(sight) {
      const k = cameraKey(sight);
      if (k !== key) { key = k; points = []; }
      const p = feedbackPoint(sight);
      const last = points[points.length - 1];
      if (p && (!last || last[0] !== p[0] || last[1] !== p[1])) points = [...points, p].slice(-length);
    },
    points(sight) {
      if (cameraKey(sight) !== key) return [];
      const current = feedbackPoint(sight);
      return points.filter(p => !current || p[0] !== current[0] || p[1] !== current[1]);
    },
    clear() { key = null; points = []; },
  };
}

function path(ctx, pixels) {
  ctx.beginPath();
  pixels.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
}

/**
 * Draws one sight snapshot. opts: {width, height, t (translate), recorded, unavailable, trail: [[u,v]], emphasis}.
 * Returns what was drawn, for tests and for the tutorial highlight.
 */
export function drawScope(ctx, sight, { width, height, t, recorded = false, unavailable = null, trail = [], emphasis = null } = {}) {
  const info = { markers: { target: null, command: null, feedback: null }, edges: {}, reasons: [], horizon: false, gridLines: 0, rangeTicks: [], correction: false, errorLines: 0 };
  ctx.save();
  ctx.fillStyle = COLORS.bg; ctx.fillRect(0, 0, width, height);
  ctx.font = FONT; ctx.textBaseline = 'alphabetic';
  if (!sight) {
    ctx.fillStyle = COLORS.muted; ctx.textAlign = 'center';
    ctx.fillText(t('scope_unavailable', { reason: unavailable || t('sight_reason.unavailable') }), width / 2, height / 2);
    badges(ctx, null, width, t, recorded);
    ctx.restore();
    return info;
  }
  // Sea and sky only when Python gives a horizon; nothing is invented when it is absent.
  const horizon = (sight.horizon || []).slice(0, 2).map(p => toPixels(p, width, height));
  if (horizon.length === 2 && horizon.every(Boolean)) {
    const [left, right] = horizon.sort((a, b) => a[0] - b[0]);
    ctx.fillStyle = COLORS.sky; ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = COLORS.sea; path(ctx, [left, right, [width, height], [0, height]]); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = COLORS.horizon; ctx.lineWidth = 1; path(ctx, [left, right]); ctx.stroke();
    info.horizon = true;
  }
  ctx.strokeStyle = COLORS.grid; ctx.lineWidth = 1;
  for (const segment of sight.sea_grid || []) {
    if (!Array.isArray(segment) || segment.length < 2) continue;
    const a = toPixels(segment[0], width, height), b = toPixels(segment[1], width, height);
    if (!a || !b) continue;
    path(ctx, [a, b]); ctx.stroke(); info.gridLines += 1;
  }
  // Distance scale: Python projects each range mark; only visible ones are labelled.
  info.rangeTicks = [];
  ctx.font = FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  for (const tick of sight.range_ticks || []) {
    const screen = tick?.screen;
    const p = screen && screen.visible ? toPixels(screen, width, height) : null;
    if (!p || !finite(tick.distance)) continue;
    ctx.strokeStyle = COLORS.horizon; path(ctx, [[p[0] - 6, p[1]], [p[0] + 6, p[1]]]); ctx.stroke();
    ctx.fillStyle = COLORS.muted; ctx.fillText(`${tick.distance / 1000} km`, p[0] + 9, p[1]);
    info.rangeTicks.push(tick.distance);
  }
  ctx.textBaseline = 'alphabetic';
  const target = sight.target || {};
  if (target.visible) {
    for (const [field, color] of [['hull', COLORS.hull], ['superstructure', COLORS.superstructure]]) {
      const pixels = (target[field] || []).map(p => toPixels(p, width, height));
      if (pixels.length < 3 || pixels.some(p => !p)) continue;
      ctx.fillStyle = color; path(ctx, pixels); ctx.closePath(); ctx.fill();
      if (field === 'hull') { ctx.strokeStyle = COLORS.text; ctx.lineWidth = 1; ctx.stroke(); }
    }
  }
  // Fixed optical-centre reticle: a screen overlay, not a projected point.
  const cx = width / 2, cy = height / 2;
  ctx.strokeStyle = COLORS.reticle; ctx.lineWidth = 1;
  for (const [x0, y0, x1, y1] of [[cx - 46, cy, cx - 14, cy], [cx + 14, cy, cx + 46, cy], [cx, cy - 46, cx, cy - 14], [cx, cy + 14, cx, cy + 46]]) { path(ctx, [[x0, y0], [x1, y1]]); ctx.stroke(); }
  // Marker positions, edges and reasons.
  for (const marker of sight.markers || []) {
    if (!marker || !MARKER_IDS.includes(marker.id)) continue;
    const screen = marker.screen && typeof marker.screen === 'object' ? marker.screen : null;
    const point = screen && screen.visible ? toPixels(screen, width, height) : null;
    if (point) { info.markers[marker.id] = point; continue; }
    const edge = screen ? toPixels({ x: screen.edge_x, y: screen.edge_y }, width, height) : null;
    if (edge) {
      const x = Math.min(Math.max(edge[0], EDGE_INSET), width - EDGE_INSET), y = Math.min(Math.max(edge[1], EDGE_INSET), height - EDGE_INSET);
      info.edges[marker.id] = [x, y];
      edgeArrow(ctx, marker.id, x, y, width, height, t);
    } else info.reasons.push({ id: marker.id, reason: marker.reason || 'unavailable' });
  }
  const { target: tp, command, feedback } = info.markers;
  for (const [u, v] of trail || []) {
    if (!finite(u) || !finite(v)) continue;
    ctx.strokeStyle = 'rgba(147,201,246,0.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(u * width, v * height, 4, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.lineWidth = 1.2;
  if (command && feedback) { ctx.strokeStyle = STYLES.feedback.color; ctx.setLineDash([4, 4]); path(ctx, [feedback, command]); ctx.stroke(); info.errorLines += 1; }
  if (tp && feedback) { ctx.strokeStyle = STYLES.intercept.color; ctx.setLineDash([2, 5]); path(ctx, [feedback, tp]); ctx.stroke(); info.errorLines += 1; }
  ctx.setLineDash([]);
  const correction = sight.correction;
  if (correction) {
    info.correction = true;
    let lx = width / 2, ly = 40;
    if (command && feedback) {
      arrow(ctx, feedback, command, STYLES.command.color);
      lx = (feedback[0] + command[0]) / 2; ly = (feedback[1] + command[1]) / 2 - 14;
    }
    const phase = code(t, 'phase', correction.phase);
    const label = finite(correction.du) ? t('correction_label', { id: correction.input_id ?? '—', du: fmt.signed(correction.du, 2), phase }) : phase;
    ctx.font = FONT; ctx.textAlign = 'center'; ctx.fillStyle = COLORS.text;
    ctx.fillText(label, Math.min(Math.max(lx, 120), width - 120), Math.min(Math.max(ly, 34), height - 40));
  }
  for (const id of MARKER_IDS) {
    const point = info.markers[id]; if (!point) continue;
    const style = MARKERS[id];
    if (emphasis === id) { ctx.strokeStyle = style.color; ctx.setLineDash([3, 3]); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(point[0], point[1], 18, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); }
    drawMarker(ctx, style.marker, point[0], point[1], id === 'target' ? 10 : id === 'command' ? 12 : 8, style.color, { width: 2 });
  }
  ctx.font = FONT; ctx.textAlign = 'left';
  info.reasons.forEach(({ id, reason }, i) => {
    ctx.fillStyle = MARKERS[id].color;
    ctx.fillText(t('marker_reason', { marker: t(`marker.${id}`), reason: codeText(t, reason, 'sight_reason', 'reason') }), 12, height - 14 - 18 * i);
  });
  badges(ctx, sight, width, t, recorded);
  ctx.restore();
  return info;
}

function arrow(ctx, from, to, color) {
  const dx = to[0] - from[0], dy = to[1] - from[1], length = Math.hypot(dx, dy);
  if (length < 4) return;
  const ux = dx / length, uy = dy / length;
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 2;
  path(ctx, [from, [to[0] - ux * 10, to[1] - uy * 10]]); ctx.stroke();
  path(ctx, [to, [to[0] - ux * 11 - uy * 5, to[1] - uy * 11 + ux * 5], [to[0] - ux * 11 + uy * 5, to[1] - uy * 11 - ux * 5]]); ctx.closePath(); ctx.fill();
}

function edgeArrow(ctx, id, x, y, width, height, t) {
  const style = MARKERS[id];
  const dx = x - width / 2, dy = y - height / 2, length = Math.hypot(dx, dy) || 1;
  const ux = dx / length, uy = dy / length;
  const tip = [x + ux * 4, y + uy * 4], base = [x - ux * 10, y - uy * 10];
  ctx.fillStyle = style.color;
  path(ctx, [tip, [base[0] - uy * 7, base[1] + ux * 7], [base[0] + uy * 7, base[1] - ux * 7]]); ctx.closePath(); ctx.fill();
  ctx.font = FONT; ctx.textAlign = ux > 0.3 ? 'right' : ux < -0.3 ? 'left' : 'center';
  ctx.fillText(t(`marker.${id}`), x - ux * 18, y - uy * 18 + 4);
}

function badges(ctx, sight, width, t, recorded) {
  ctx.font = FONT; ctx.textBaseline = 'top';
  if (sight) { ctx.fillStyle = COLORS.muted; ctx.textAlign = 'left'; ctx.fillText(t('scope_model'), 12, 10); }
  if (recorded) { ctx.font = FONT_BOLD; ctx.fillStyle = STYLES.intercept.color; ctx.textAlign = 'right'; ctx.fillText(t('scope_recorded'), width - 12, 10); }
  ctx.textBaseline = 'alphabetic';
}

/** External readout rows under the telescope; every value is a field of the snapshot. */
export function scopeReadoutRows(sight, i18n) {
  const s = sight || {};
  const t = i18n.t;
  const row = (key, label, value) => ({ key, label: t(label), value: sight ? value : '—' });
  const fire = s.fire || {};
  return [
    row('mode', 'ro.mode', t('mode_summary', { aiming: code(t, 'aiming', s.aiming_mode), fire: code(t, 'firing', s.fire_mode) })),
    row('zoom', 'ro.zoom', finite(s.camera?.zoom) ? `×${s.camera.zoom.toFixed(1)}` : '—'),
    row('reload', 'ro.reload', fmt.seconds(s.reload_remaining, 1)),
    row('command', 'ro.command', fmt.km(s.command?.distance)),
    row('feedback', 'ro.feedback', fmt.km(s.feedback?.distance)),
    row('range_error', 'ro.range_error', fmt.signedMetres(s.error?.range)),
    row('bearing_error', 'ro.bearing_error', fmt.mrad(s.error?.horizontal)),
    row('status', 'ro.status', code(t, 'reason', s.status)),
    row('correction', 'ro.correction', s.correction ? (finite(s.correction.du) ? t('correction_label', { id: s.correction.input_id ?? '—', du: fmt.signed(s.correction.du, 2), phase: code(t, 'phase', s.correction.phase) }) : code(t, 'phase', s.correction.phase)) : t('scope_no_correction')),
    row('fire', 'ro.fire', s.fire_mode === 'automatic' ? t('fire_status_auto') : fire.accepted ? t('fire_ready') : t('fire_blocked', { reason: code(t, 'fire_reason', fire.reason) })),
  ];
}

/** One physical press → one id. Repeats and held keys return null; clicks always return a fresh id. */
export function createFireTrigger(prefix = 'web') {
  const token = Math.random().toString(36).slice(2, 8);
  let n = 0, held = false;
  const next = () => `${prefix}-${token}-fire-${++n}`;
  return {
    press(repeat = false) { if (repeat || held) return null; held = true; return next(); },
    release() { held = false; },
    click: next,
  };
}

/** Pointer, keyboard and wheel input for the telescope element. Never fires from a drag. */
export function createScopeInput(element, { getSight, getSensitivity = () => 1, onInput, onFire, isEnabled = () => true }) {
  const trigger = createFireTrigger('web');
  let drag = null;
  const sensitivity = () => { const v = Number(getSensitivity()); return Number.isFinite(v) && v > 0 ? v : 1; };
  const end = () => {
    if (!drag) return;
    const id = drag.id; drag = null;
    try { if (element.hasPointerCapture?.(id)) element.releasePointerCapture(id); } catch { /* already released */ }
    onInput({ type: 'sight_end' });
  };
  const handlers = {
    pointerdown(e) {
      if (drag || e.button !== 0 || e.isPrimary === false || !isEnabled()) return;
      e.preventDefault();
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      try { element.setPointerCapture?.(e.pointerId); } catch { /* pointer already gone */ }
      element.focus?.({ preventScroll: true });
    },
    pointermove(e) {
      if (!drag || e.pointerId !== drag.id) return;
      const rect = element.getBoundingClientRect();
      if (!(rect.width > 0 && rect.height > 0)) return;
      const dx = (e.clientX - drag.x) / rect.width, dy = (e.clientY - drag.y) / rect.height;
      drag.x = e.clientX; drag.y = e.clientY;
      if (dx === 0 && dy === 0) return;
      onInput({ type: 'sight_drag', dx, dy, sensitivity: sensitivity() });
    },
    pointerup(e) { if (drag && (e.pointerId === undefined || e.pointerId === drag.id)) end(); },
    pointercancel(e) { if (drag && (e.pointerId === undefined || e.pointerId === drag.id)) end(); },
    lostpointercapture(e) { if (drag && (e.pointerId === undefined || e.pointerId === drag.id)) end(); },
    keydown(e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (e.repeat) return;
        const id = trigger.press(false);
        if (id) onFire(id, 'key');
        return;
      }
      const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (arrows[e.key] && isEnabled()) {
        e.preventDefault();
        const [dx, dy] = arrows[e.key];
        onInput({ type: 'sight_drag', dx: dx * KEY_STEP, dy: dy * KEY_STEP, sensitivity: sensitivity() });
      }
    },
    keyup(e) { if (e.key === 'Enter') trigger.release(); },
    blur() { end(); trigger.release(); },
    wheel(e) {
      const zoom = getSight()?.camera?.zoom;
      if (!finite(zoom) || !e.deltaY) return;
      e.preventDefault();
      const value = Math.round(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom * (e.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP))) * 1e4) / 1e4;
      onInput({ type: 'sight_zoom', value });
    },
  };
  for (const [type, fn] of Object.entries(handlers)) element.addEventListener(type, fn, type === 'wheel' ? { passive: false } : undefined);
  // A release delivered to another window must not leave the drag or the Enter latch stuck.
  const onWindowBlur = () => { end(); trigger.release(); };
  globalThis.addEventListener?.('blur', onWindowBlur);
  const onHidden = () => { if (globalThis.document?.hidden) end(); };
  globalThis.document?.addEventListener?.('visibilitychange', onHidden);
  return {
    cancel: end,
    dragging: () => !!drag,
    dispose() {
      end();
      for (const [type, fn] of Object.entries(handlers)) element.removeEventListener(type, fn);
      globalThis.removeEventListener?.('blur', onWindowBlur);
      globalThis.document?.removeEventListener?.('visibilitychange', onHidden);
    },
  };
}
