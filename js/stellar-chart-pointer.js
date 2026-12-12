export function nearestSequencePoint(points, project, x, y) {
  let nearest = null, minDistance = Infinity;
  for (const point of points) {
    const [px, py] = project(point);
    const distance = (px - x) ** 2 + (py - y) ** 2;
    if (distance < minDistance) { nearest = point; minDistance = distance; }
  }
  return nearest;
}

export function bindProfilePointer(canvas, options) {
  return bindChartPointer(canvas, {...options, pointAt:(x, y, plot) => (x - plot.left) / (plot.right - plot.left)});
}

// Plot bounds and pointer coordinates are both in CSS pixels, independent of DPR.
export function bindChartPointer(canvas, {getPlot, pointAt, onPreview, onSelect, onDrag}) {
  let captured = null;
  const listeners = [];
  function listen(event, fn) {
    canvas.addEventListener(event, fn);
    listeners.push(() => canvas.removeEventListener(event, fn));
  }
  function location(event, clampToPlot = false) {
    const plot = getPlot();
    if (!plot || plot.right <= plot.left || plot.bottom <= plot.top) return null;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left, y = event.clientY - rect.top;
    if (!clampToPlot && (x < plot.left || x > plot.right || y < plot.top || y > plot.bottom)) return null;
    return pointAt(Math.max(plot.left, Math.min(plot.right, x)), Math.max(plot.top, Math.min(plot.bottom, y)), plot);
  }
  function reset() {
    if (captured !== null) {
      const id = captured;
      captured = null;
      if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
      onDrag(false);
    }
    onPreview(null);
  }
  listen('pointerdown', event => {
    const at = location(event);
    if (event.button !== 0 || captured !== null || at === null) return;
    canvas.setPointerCapture(event.pointerId);
    captured = event.pointerId;
    onDrag(true);
    onPreview(at);
    onSelect(at);
  });
  listen('pointermove', event => {
    if (captured === null) {
      if (event.pointerType !== 'touch') onPreview(location(event));
    } else if (captured === event.pointerId) {
      const at = location(event, true);
      if (at !== null) { onPreview(at); onSelect(at); }
    }
  });
  listen('pointerup', event => {
    if (captured !== event.pointerId) return;
    const at = location(event, true);
    if (at !== null) onSelect(at);
    reset();
    if (event.pointerType !== 'touch') onPreview(location(event));
  });
  for (const name of ['pointercancel', 'lostpointercapture']) {
    listen(name, event => { if (captured === event.pointerId) reset(); });
  }
  listen('pointerleave', () => { if (captured === null) onPreview(null); });
  return {reset, dispose() { reset(); listeners.forEach(remove => remove()); }};
}
