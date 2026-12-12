/* Ballistics lab · sea map and overview map (2026-11-19, Claude).
   Display only. Positions are the metres of a Python DisplayFrame (path, observations, prediction, preview,
   solution, sight marker world points, shots). The viewport below is the same presentation transform as the
   desktop wowsim/viewport.py (+x right, +y up); zooming or panning never changes the simulation.
   The single display-only estimate is the position of a shell still in flight, drawn on a straight line between
   launch and its Python impact point by elapsed fraction, as the desktop map does; it is labelled as display
   interpolation in the legend. Settled impacts are Python's own points. Marker language (shared with the
   telescope and the desktop map): gold diamond = fire-control intercept point, white cross = command
   crosshair, blue ring = actual gun nominal impact, green triangle = conditional-preview aim point. */

import { STYLES, drawMarker } from './charts.js';

const finite = value => typeof value === 'number' && Number.isFinite(value);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const COLORS = { sea: '#0a1622', grid: 'rgba(147,201,246,0.08)', label: '#a9b6c6', text: '#e9edf3', own: '#c9d6e3', target: '#f39a8c', viewport: '#edc889', interceptLine: 'rgba(237,200,137,0.35)' };
const FONT = '13px Manrope, "Segoe UI", "Microsoft YaHei", sans-serif';

// ------------------------------------------------------------------ viewport (presentation transform)
export function createViewport({ center = [14000, 2500], span = 3500 } = {}) {
  return { center: [center[0], center[1]], span, minSpan: 400, maxSpan: 150000 };
}
const scale = (view, w, h) => Math.min(w, h) / view.span;
export function toScreen(view, x, y, w, h) { const k = scale(view, w, h); return [w / 2 + (x - view.center[0]) * k, h / 2 - (y - view.center[1]) * k]; }
export function toWorld(view, sx, sy, w, h) { const k = scale(view, w, h); return [view.center[0] + (sx - w / 2) / k, view.center[1] - (sy - h / 2) / k]; }
export function zoomAt(view, factor, anchor, w, h) {
  if (!finite(factor) || factor <= 0) return view;
  const before = toWorld(view, anchor[0], anchor[1], w, h);
  const next = { ...view, center: [...view.center], span: clamp(view.span / factor, view.minSpan, view.maxSpan) };
  const after = toWorld(next, anchor[0], anchor[1], w, h);
  next.center = [view.center[0] + before[0] - after[0], view.center[1] + before[1] - after[1]];
  return next;
}
export function pan(view, dx, dy, w, h) { const k = scale(view, w, h); return { ...view, center: [view.center[0] - dx / k, view.center[1] + dy / k] }; }
export function fit(view, points, w, h, padding = 0.15) {
  const valid = (points || []).filter(p => finite(p[0]) && finite(p[1]));
  if (!valid.length) return view;
  const xs = valid.map(p => p[0]), ys = valid.map(p => p[1]);
  const k = Math.min(w, h);
  const needed = Math.max((Math.max(...xs) - Math.min(...xs)) * k / w, (Math.max(...ys) - Math.min(...ys)) * k / h) / (1 - 2 * padding);
  return { ...view, center: [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2], span: clamp(needed, view.minSpan, view.maxSpan) };
}
export function bounds(view, w, h) { const [left, top] = toWorld(view, 0, 0, w, h); const [right, bottom] = toWorld(view, w, h, w, h); return [left, bottom, right, top]; }
export function gridSpacing(span) { return [50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000].find(step => step >= span / 10) || 50000; }

/** Display-only position of a shell in flight (straight line by elapsed fraction); null otherwise. */
export function inflightDisplayPosition(shot, t) {
  if (!shot || shot.status !== 'inflight' || !finite(shot.launch) || !finite(shot.arrival) || !(shot.arrival > shot.launch) || !finite(shot.x) || !finite(shot.y) || !finite(t)) return null;
  const f = clamp((t - shot.launch) / (shot.arrival - shot.launch), 0, 1);
  return { x: shot.x * f, y: shot.y * f, kind: 'display_interpolation' };
}

const point = item => {
  if (Array.isArray(item)) { const [x, y] = item.length >= 3 ? [item[1], item[2]] : item; return finite(x) && finite(y) ? [x, y] : null; }
  if (item && typeof item === 'object') return finite(item.x) && finite(item.y) ? [item.x, item.y] : null;
  return null;
};
export function sightWorld(frame) {
  const out = {};
  for (const marker of frame?.sight?.markers || []) if (marker && ['target', 'command', 'feedback'].includes(marker.id)) { const p = point(marker.world); if (p) out[marker.id] = p; }
  return out;
}

/** Points that "focus target", "both ships" and "focus aim" fit, all from frame fields. */
export function focusPoints(frame, kind) {
  if (!frame) return [];
  const target = point(frame.target);
  const preview = (frame.preview?.points || []).map(point).filter(Boolean);
  if (kind === 'both') return [[0, 0], ...(target ? [target] : []), ...preview];
  if (kind === 'aim') { const aim = frame.preview?.aim; const p = aim?.ok ? point(aim) : frame.solution?.ok ? point(frame.solution) : null; return p ? [p] : []; }
  return [...(target ? [target] : []), ...preview];
}

// ------------------------------------------------------------------ drawing
function polyline(ctx, pts, toPx) {
  ctx.beginPath(); let open = false;
  for (const p of pts) { if (!p) { open = false; continue; } const [x, y] = toPx(p); if (open) ctx.lineTo(x, y); else { ctx.moveTo(x, y); open = true; } }
  ctx.stroke();
}
function hull(ctx, sx, sy, yaw, length, beam, color, deck) {
  const dx = Math.cos(yaw), dy = -Math.sin(yaw);
  const at = (along, across) => [sx + along * length * dx - across * beam * dy, sy + along * length * dy + across * beam * dx];
  ctx.fillStyle = color; ctx.beginPath();
  [[0.5, 0], [0.28, -0.5], [-0.42, -0.5], [-0.5, -0.25], [-0.5, 0.25], [-0.42, 0.5], [0.28, 0.5]].forEach(([a, b], i) => { const [x, y] = at(a, b); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
  ctx.closePath(); ctx.fill();
  if (deck) {
    ctx.fillStyle = COLORS.sea; ctx.beginPath();
    [[0.15, -0.23], [-0.22, -0.23], [-0.22, 0.23], [0.15, 0.23]].forEach(([a, b], i) => { const [x, y] = at(a, b); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    ctx.closePath(); ctx.fill();
  }
}

/**
 * Draws one frame. opts: {width, height, t (translate), layers: {prediction, preview}, mini, follow, mainView, mainSize, recorded}.
 * Returns what was drawn.
 */
export function drawMap(ctx, frame, view, { width: w, height: h, t, layers = {}, mini = false, follow = false, mainView = null, mainSize = null } = {}) {
  const shown = { prediction: layers.prediction !== false, preview: layers.preview !== false };
  const info = { ships: 0, shots: 0, markers: { intercept: false, command: false, feedback: false, preview_aim: false }, layers: shown, empty: !frame };
  const toPx = p => toScreen(view, p[0], p[1], w, h);
  ctx.save();
  ctx.fillStyle = COLORS.sea; ctx.fillRect(0, 0, w, h);
  const [left, bottom, right, top] = bounds(view, w, h);
  const spacing = gridSpacing(view.span);
  ctx.strokeStyle = COLORS.grid; ctx.lineWidth = 1;
  for (let v = Math.floor(left / spacing); v <= Math.ceil(right / spacing); v += 1) { const [x] = toPx([v * spacing, 0]); ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, 0); ctx.lineTo(Math.round(x) + 0.5, h); ctx.stroke(); }
  for (let v = Math.floor(bottom / spacing); v <= Math.ceil(top / spacing); v += 1) { const [, y] = toPx([0, v * spacing]); ctx.beginPath(); ctx.moveTo(0, Math.round(y) + 0.5); ctx.lineTo(w, Math.round(y) + 0.5); ctx.stroke(); }
  const gridLabel = spacing >= 1000 ? `${spacing / 1000} km` : `${spacing} m`;
  ctx.font = FONT; ctx.fillStyle = COLORS.label; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillText(mini ? t('map_overview') : t('map_view_label', { camera: t(follow ? 'follow_camera' : 'free_camera'), span: `${(view.span / 1000).toFixed(2)} km`, grid: gridLabel }), 10, 8);
  ctx.textBaseline = 'alphabetic';
  const [ox, oy] = toPx([0, 0]);
  if (frame) {
    const maxRange = frame.limits?.max_range;
    if (finite(maxRange)) {
      ctx.strokeStyle = STYLES.range.color; ctx.setLineDash(STYLES.range.dash); ctx.beginPath(); ctx.arc(ox, oy, maxRange * scale(view, w, h), 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.strokeStyle = STYLES.actual.color; ctx.lineWidth = mini ? 1 : 1.5;
    polyline(ctx, (frame.path || []).slice(-600).map(point), toPx);
    if (!mini && frame.dispersion?.current?.points?.length) {
      ctx.strokeStyle = STYLES.ellipse.color; ctx.lineWidth = 2; ctx.setLineDash(STYLES.ellipse.dash);
      polyline(ctx, frame.dispersion.current.points.map(point), toPx); ctx.setLineDash([]);
    }
    if (!mini) for (const p of (frame.observations || []).slice(-80).map(point)) if (p) { const [x, y] = toPx(p); drawMarker(ctx, 'square', x, y, 3, STYLES.observations.color, { width: 1 }); }
    if (shown.prediction && frame.prediction?.length) {
      ctx.strokeStyle = STYLES.prediction.color; ctx.lineWidth = 2; ctx.setLineDash(STYLES.prediction.dash);
      polyline(ctx, frame.prediction.map(point), toPx); ctx.setLineDash([]);
    }
    const preview = frame.preview;
    if (shown.preview && preview?.points?.length) {
      ctx.strokeStyle = STYLES.preview.color; ctx.lineWidth = mini ? 2 : 3;
      polyline(ctx, preview.points.map(point), toPx);
      if (!mini) {
        // Preview points may carry absolute times with base_time; labels show seconds from the preview start.
        const base = finite(preview.base_time) ? preview.base_time : 0;
        let last = null; ctx.font = FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        for (const row of preview.points) {
          if (!finite(row?.t)) continue;
          const ahead = row.t - base;
          if (ahead <= 0 || Math.abs(ahead / 5 - Math.round(ahead / 5)) > 1e-6) continue;
          const p = point(row); if (!p) continue;
          const [x, y] = toPx(p);
          if (x < 20 || x > w - 70 || y < 35 || y > h - 35 || (last && Math.hypot(x - last[0], y - last[1]) < 45)) continue;
          ctx.fillStyle = STYLES.preview.color; ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
          ctx.fillText(`+${Math.round(ahead)}s`, x + 9, y); last = [x, y];
        }
        ctx.textBaseline = 'alphabetic';
      }
    }
    const k = scale(view, w, h);
    const target = frame.target || {};
    hull(ctx, ox, oy, 0, mini ? 18 : Math.max(24, (target.length || 0) * k), mini ? 6 : Math.max(5, (target.width || 0) * k), COLORS.own, false); info.ships += 1;
    const tp = point(target);
    if (tp) {
      const [sx, sy] = toPx(tp); const yaw = finite(target.yaw) ? target.yaw : 0;
      const length = mini ? 18 : Math.max(24, (target.length || 0) * k), beam = mini ? 6 : Math.max(5, (target.width || 0) * k);
      hull(ctx, sx, sy, yaw, length, beam, COLORS.target, !mini && length > 35); info.ships += 1;
      if (!mini) { ctx.fillStyle = COLORS.target; ctx.textAlign = 'left'; ctx.font = FONT; ctx.fillText(t('target_ship'), sx + Math.abs(Math.cos(yaw)) * length / 2 + Math.abs(Math.sin(yaw)) * beam / 2 + 12, sy - 14); }
    }
    if (!mini) { ctx.fillStyle = COLORS.own; ctx.textAlign = 'left'; ctx.fillText(t('own_ship'), ox + 12, oy + 22); }
    const solution = frame.solution;
    if (solution?.ok && point(solution)) {
      const p = point(solution); const [x, y] = toPx(p);
      ctx.strokeStyle = COLORS.interceptLine; ctx.setLineDash([2, 5]); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(x, y); ctx.stroke(); ctx.setLineDash([]);
      drawMarker(ctx, STYLES.intercept.marker, x, y, mini ? 5 : 9, STYLES.intercept.color, { width: 2 }); info.markers.intercept = true;
    }
    const world = sightWorld(frame);
    if (world.command) { const [x, y] = toPx(world.command); drawMarker(ctx, STYLES.command.marker, x, y, mini ? 4 : 9, STYLES.command.color, { width: 2 }); info.markers.command = true; }
    if (world.feedback) { const [x, y] = toPx(world.feedback); drawMarker(ctx, STYLES.feedback.marker, x, y, mini ? 3 : 7, STYLES.feedback.color, { width: 2 }); info.markers.feedback = true; }
    for (const shot of (frame.shots || []).slice(-180)) {
      if (!shot) continue;
      if (shot.status === 'inflight') {
        const p = inflightDisplayPosition(shot, frame.t); if (!p) continue;
        const [x, y] = toPx([p.x, p.y]); drawMarker(ctx, 'dot', x, y, 4, STYLES.shell.color); info.shots += 1;
      } else if (shot.status === 'hit' || shot.status === 'miss') {
        if (finite(shot.arrival) && finite(frame.t) && frame.t - shot.arrival > 20) continue;
        const p = point(shot); if (!p) continue;
        const style = STYLES[shot.status]; const [x, y] = toPx(p); drawMarker(ctx, style.marker, x, y, mini ? 3 : 5, style.color, { width: 1.5 }); info.shots += 1;
      }
    }
    const aim = preview?.aim;
    if (shown.preview && aim?.ok && point(aim)) {
      const [x, y] = toPx(point(aim));
      drawMarker(ctx, 'triangle', x, y, mini ? 6 : 10, STYLES.preview_aim.color, { fill: COLORS.sea, width: 2 }); info.markers.preview_aim = true;
      if (!mini && finite(aim.launch) && finite(aim.tof)) {
        ctx.fillStyle = STYLES.preview_aim.color; ctx.font = `600 ${FONT}`; ctx.textAlign = 'left';
        ctx.fillText(t('aim_marker', { impact: `${(aim.launch + aim.tof).toFixed(1)} s` }), clamp(x + 18, 14, w - 210), clamp(y - 24, 45, h - 32));
      }
    }
  }
  if (mini && mainView && mainSize) {
    const [a, b, c, d] = bounds(mainView, mainSize[0], mainSize[1]);
    const [x0, y0] = toPx([a, d]), [x1, y1] = toPx([c, b]);
    ctx.strokeStyle = COLORS.viewport; ctx.lineWidth = 2; ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
  } else if (!mini) {
    const pixels = spacing * scale(view, w, h);
    ctx.strokeStyle = COLORS.text; ctx.lineWidth = 2; ctx.beginPath();
    ctx.moveTo(18, h - 22); ctx.lineTo(18 + pixels, h - 22); ctx.moveTo(18, h - 26); ctx.lineTo(18, h - 18); ctx.moveTo(18 + pixels, h - 26); ctx.lineTo(18 + pixels, h - 18); ctx.stroke();
    ctx.fillStyle = COLORS.text; ctx.font = FONT; ctx.textAlign = 'left'; ctx.fillText(gridLabel, 18, h - 32);
  }
  ctx.restore();
  return info;
}

/** Wheel zoom at the cursor, drag pan and double-click focus on the sea map. Never touches the simulation. */
export function createMapInput(canvas, { getView, setView, onUserMove = () => {}, onFocusTarget = () => {} }) {
  let drag = null;
  const size = () => { const r = canvas.getBoundingClientRect(); return [r.width, r.height, r]; };
  const handlers = {
    wheel(e) { e.preventDefault(); const [w, h, r] = size(); onUserMove(); setView(zoomAt(getView(), 1.2 ** (-e.deltaY / 100), [e.clientX - r.left, e.clientY - r.top], w, h)); },
    pointerdown(e) { if (e.button !== 0 || e.isPrimary === false) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; canvas.setPointerCapture?.(e.pointerId); },
    pointermove(e) {
      if (!drag || e.pointerId !== drag.id) return;
      const [w, h] = size(); const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!dx && !dy) return;
      drag.x = e.clientX; drag.y = e.clientY; onUserMove(); setView(pan(getView(), dx, dy, w, h));
    },
    pointerup() { drag = null; }, pointercancel() { drag = null; }, lostpointercapture() { drag = null; },
    dblclick() { onFocusTarget(); },
  };
  for (const [type, fn] of Object.entries(handlers)) canvas.addEventListener(type, fn, type === 'wheel' ? { passive: false } : undefined);
  return { dispose() { for (const [type, fn] of Object.entries(handlers)) canvas.removeEventListener(type, fn); } };
}
