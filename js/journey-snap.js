/**
 * Chapter navigation with an interruptible, velocity-carrying scroll spring.
 * The caller owns requestAnimationFrame and calls update(now). There is no idle
 * animation loop here. A tall chapter is a readable interval, not one snap point.
 */
export function initJourneySnap({
  getEnabled = () => true,
  getBlocked = () => false,
  getChapters = () => [],
  reducedMotion,
  onTarget = () => {},
} = {}) {
  const win = window, doc = document;
  const media = win.matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const now = () => performance.now();
  const reduced = () => typeof reducedMotion === 'function' ? !!reducedMotion() : reducedMotion === undefined ? media.matches : !!reducedMotion;
  const available = () => armed && !destroyed && getEnabled() && !getBlocked() && !doc.hidden;
  const cleanups = [];
  let armed = true, destroyed = false, enabledLastFrame = false;
  let chapters = [], bands = [], observed = [], geometryDirty = true, maxY = 0;
  let currentIndex = 0, position = win.scrollY, velocity = 0, target = position;
  let active = false, targetEdge = 'start', lastFrame = 0, lastWritten = position;
  let motionLow = 0, motionHigh = 0;
  let wheelAt = -Infinity, wheelDirection = 0, wheelConsumed = false, wheelAmount = 0;
  let touchHeld = false, touchSession = false, touchContacts = 0, touchStartY = 0, touchStartIndex = 0;
  let nativeAt = 0, nativeY = position, nativeVelocity = 0, nativeDirection = 0, settleTimer = 0;
  const EPS = 2;

  function listen(node, type, fn, options) {
    node.addEventListener(type, fn, options);
    cleanups.push(() => node.removeEventListener(type, fn, options));
  }
  function clearSettle() { clearTimeout(settleTimer); settleTimer = 0; }
  function emit(index, reason, force = false) {
    const next = clamp(index, 0, Math.max(0, bands.length - 1));
    if (force || next !== currentIndex) {
      currentIndex = next;
      onTarget(next, { reason, position: target });
    }
  }
  function write(y) {
    // Explicit instant behavior avoids fighting a page's scroll-behavior:smooth.
    win.scrollTo({ top: clamp(y, 0, maxY), left: win.scrollX, behavior: 'instant' });
    lastWritten = win.scrollY;
  }
  function locate(y, hint = currentIndex) {
    if (!bands.length) return 0;
    const hinted = bands[hint];
    if (hinted && y >= hinted.start - EPS && y <= hinted.end + EPS) return hint;
    let best = 0, distance = Infinity;
    bands.forEach((band, index) => {
      const d = Math.abs(y - clamp(y, band.start, band.end));
      if (d < distance) { best = index; distance = d; }
    });
    return best;
  }
  function stop() {
    active = false;
    position = target = win.scrollY;
    velocity = 0;
    lastWritten = position;
    lastFrame = 0;
  }
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { geometryDirty = true; }) : null;

  function refresh() {
    if (destroyed) return;
    chapters = Array.from(getChapters() || []).filter(el => el?.getBoundingClientRect && el.getClientRects().length);
    maxY = Math.max(0, Math.max(doc.documentElement.scrollHeight, doc.body?.scrollHeight || 0) - win.innerHeight);
    const y = win.scrollY;
    bands = chapters.map(el => {
      const rect = el.getBoundingClientRect();
      const top = rect.top + y;
      const start = clamp(top, 0, maxY);
      return { start, end: clamp(Math.max(top, top + rect.height - win.innerHeight), start, maxY) };
    });
    if (observer && (chapters.length !== observed.length || chapters.some((el, i) => el !== observed[i]))) {
      observer.disconnect();
      chapters.forEach(el => observer.observe(el));
      observed = chapters.slice();
    }
    currentIndex = clamp(currentIndex, 0, Math.max(0, bands.length - 1));
    if (active && bands.length) {
      const band = bands[currentIndex];
      target = targetEdge === 'start' ? band.start : targetEdge === 'end' ? band.end : clamp(target, band.start, band.end);
      motionLow = Math.max(0, Math.min(y, target) - 24);
      motionHigh = Math.min(maxY, Math.max(y, target) + 24);
    } else {
      position = target = y;
      lastWritten = y;
      emit(locate(y), 'refresh');
    }
    geometryDirty = false;
  }

  function moveTo(index, y, edge, reason, initialVelocity) {
    if (!available()) return;
    if (geometryDirty || !bands.length) refresh();
    if (!bands.length) return;
    const wasActive = active;
    position = win.scrollY; // Start at the presentation value, never the old goal.
    target = clamp(y, 0, maxY);
    targetEdge = edge;
    velocity = wasActive ? velocity : clamp(initialVelocity || 0, -2400, 2400);
    const reversalRoom = Math.min(win.innerHeight * .2, Math.abs(velocity) / 22);
    motionLow = Math.max(0, Math.min(position, target) - (target > position && velocity < 0 ? Math.max(24, reversalRoom) : 24));
    motionHigh = Math.min(maxY, Math.max(position, target) + (target < position && velocity > 0 ? Math.max(24, reversalRoom) : 24));
    lastWritten = position;
    lastFrame = now();
    clearSettle();
    emit(index, reason, true);
    if (reduced() || Math.abs(target - position) < .4) {
      write(target); position = target = win.scrollY; velocity = 0; active = false;
    } else active = true;
  }

  function goTo(index) {
    if (!available()) return;
    refresh();
    if (!bands.length) return;
    const next = clamp(Math.round(Number(index) || 0), 0, bands.length - 1);
    wheelConsumed = true;
    moveTo(next, bands[next].start, 'start', 'navigation');
  }

  function canNestedScroll(element, direction) {
    for (let el = element?.nodeType === 1 ? element : element?.parentElement; el && el !== doc.body && el !== doc.documentElement; el = el.parentElement) {
      if (el.matches('input,textarea,select,[contenteditable="true"],[data-journey-snap-ignore]')) return true;
      if (el.scrollHeight > el.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(el).overflowY)) {
        if (direction < 0 ? el.scrollTop > 0 : el.scrollTop + el.clientHeight < el.scrollHeight - 1) return true;
      }
    }
    return false;
  }

  function stepDirection(direction, reason, delta = 0) {
    if (!bands.length) return;
    const y = win.scrollY;
    // A reversal retargets the in-flight spring immediately and keeps velocity.
    if (active) {
      if (targetEdge === 'within') {
        const band = bands[currentIndex];
        const distance = reason === 'wheel' ? Math.max(Math.abs(delta), 48) : win.innerHeight * .82;
        moveTo(currentIndex, clamp(y + direction * distance, band.start, band.end), 'within', reason);
        return;
      }
      const presentedIndex = locate(y);
      const base = Math.abs(currentIndex - presentedIndex) > 1 ? presentedIndex : currentIndex;
      const next = clamp(base + direction, 0, bands.length - 1);
      const edge = direction > 0 ? 'start' : 'end';
      moveTo(next, bands[next][edge], edge, reason);
      return;
    }
    const index = locate(y), band = bands[index];
    emit(index, reason);
    const room = direction > 0 ? band.end - y : y - band.start;
    if (room > EPS) {
      const distance = reason === 'wheel' ? Math.min(Math.abs(delta), win.innerHeight * .85) : win.innerHeight * .82;
      const nextY = clamp(y + direction * distance, band.start, band.end);
      if (reason === 'wheel') {
        write(nextY); position = target = win.scrollY;
        // Finish reading the edge before accepting another chapter gesture.
        if (direction > 0 ? nextY >= band.end - EPS : nextY <= band.start + EPS) wheelConsumed = true;
      } else moveTo(index, nextY, 'within', reason);
      return;
    }
    const next = clamp(index + direction, 0, bands.length - 1);
    const edge = direction > 0 ? 'start' : 'end';
    if (next !== index) moveTo(next, bands[next][edge], edge, reason);
  }

  function onWheel(event) {
    if (!available() || event.ctrlKey || event.metaKey || event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    const delta = event.deltaY * (event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? win.innerHeight : 1);
    if (!Number.isFinite(delta) || Math.abs(delta) < .05) return;
    const direction = Math.sign(delta);
    if (canNestedScroll(event.target, direction)) return;
    if (geometryDirty || !bands.length) refresh();
    if (!bands.length) return;
    event.preventDefault();
    touchSession = false; clearSettle();
    const stamp = now(), fresh = stamp - wheelAt > 180 || direction !== wheelDirection;
    if (fresh) { wheelConsumed = false; wheelAmount = 0; }
    wheelAt = stamp; wheelDirection = direction;
    if (wheelConsumed) return; // Consume a trackpad's inertia tail, not another chapter.
    wheelAmount += Math.abs(delta);
    if (wheelAmount < 7 && !active) return;
    const oldIndex = currentIndex;
    stepDirection(direction, 'wheel', delta);
    if (active || currentIndex !== oldIndex) wheelConsumed = true;
  }

  function onKey(event) {
    if (!available() || event.ctrlKey || event.metaKey || event.altKey) return;
    const el = event.target?.nodeType === 1 ? event.target : null;
    if (el?.closest('input,textarea,select,[contenteditable="true"],[role="slider"],[data-journey-snap-ignore]')) return;
    const space = event.code === 'Space' || event.key === ' ';
    if (space && el?.closest('button,a[href],summary,[role="button"]')) return;
    if (!space && !['PageDown', 'PageUp', 'Home', 'End'].includes(event.key)) return;
    if (geometryDirty || !bands.length) refresh();
    if (!bands.length) return;
    event.preventDefault(); clearSettle(); touchSession = false;
    if (event.repeat && active) return;
    wheelAt = -Infinity; wheelConsumed = false;
    if (event.key === 'Home') moveTo(0, bands[0].start, 'start', 'keyboard');
    else if (event.key === 'End') moveTo(bands.length - 1, bands.at(-1).end, 'end', 'keyboard');
    else stepDirection(event.key === 'PageUp' || (space && event.shiftKey) ? -1 : 1, 'keyboard');
  }

  function settleNative() {
    settleTimer = 0;
    if (!available() || touchHeld || !touchSession || active) return;
    if (geometryDirty) refresh();
    touchSession = false;
    if (!bands.length) return;
    const y = win.scrollY;
    const inside = bands.findIndex(b => b.end - b.start > EPS && y >= b.start - EPS && y <= b.end + EPS);
    if (inside >= 0) { emit(inside, 'touch-read'); return; }
    // Native touch keeps its inertia. Only its final gap is snapped; do not pull
    // a reader away from the middle of an oversized chapter.
    const elapsed = Math.max(0, now() - nativeAt) / 1000;
    const releaseVelocity = nativeVelocity * Math.exp(-elapsed * 9);
    const projected = y + clamp(releaseVelocity * .12, -win.innerHeight * .25, win.innerHeight * .25);
    let index = locate(projected), band = bands[index];
    const origin = bands[touchStartIndex];
    const displacement = y - touchStartY;
    if (origin && Math.abs(displacement) > Math.min(80, win.innerHeight * .12) && nativeDirection === Math.sign(displacement)) {
      const adjacent = touchStartIndex + nativeDirection;
      if (adjacent >= 0 && adjacent < bands.length) {
        const next = bands[adjacent];
        const inGap = nativeDirection > 0 ? y > origin.end && y < next.start : y < origin.start && y > next.end;
        if (inGap) { index = adjacent; band = next; }
      }
    }
    const edge = y < band.start ? 'start' : 'end';
    moveTo(index, band[edge], edge, 'touch-snap', releaseVelocity);
  }
  function scheduleSettle() { clearSettle(); settleTimer = setTimeout(settleNative, 170); }
  function onPointerDown(event) {
    if (!available()) return;
    const control = event.target?.closest?.('button,a[href],input,select,textarea,summary');
    if (active && (event.pointerType === 'touch' || !control)) stop(); // A finger or scrollbar grab takes ownership instantly.
    clearSettle();
    if (event.pointerType === 'touch') {
      if (geometryDirty || !bands.length) refresh();
      touchHeld = touchSession = true;
      touchStartY = nativeY = win.scrollY;
      touchStartIndex = locate(touchStartY);
      nativeAt = now(); nativeVelocity = 0; nativeDirection = 0;
    }
  }
  function onPointerUp(event) {
    if (event.pointerType !== 'touch') return;
    // Browsers send pointercancel when native panning takes over while the
    // finger is still down. Touch contact, not pointer ownership, ends a pan.
    if (touchContacts > 0) return;
    touchHeld = false;
    if (touchSession) scheduleSettle();
  }
  function onTouchStart(event) {
    if (!available()) return;
    touchContacts = event.touches.length;
    if (touchContacts > 1) { touchHeld = true; touchSession = false; clearSettle(); return; }
    if (!touchHeld && touchContacts) {
      if (active) stop();
      if (geometryDirty || !bands.length) refresh();
      touchStartY = nativeY = win.scrollY; touchStartIndex = locate(touchStartY);
      nativeAt = now(); nativeVelocity = 0; nativeDirection = 0;
    }
    touchHeld = touchSession = touchContacts > 0;
    clearSettle();
  }
  function onTouchEnd(event) {
    touchContacts = event.touches.length;
    touchHeld = touchContacts > 0;
    if (!touchHeld && touchSession) scheduleSettle();
  }
  function onScroll() {
    if (!available()) return;
    const y = win.scrollY;
    if (active) {
      if (Math.abs(y - lastWritten) > 3) stop(); // Native scrollbar/focus wins.
      return;
    }
    position = target = y;
    if (touchSession) {
      const stamp = now(), dt = (stamp - nativeAt) / 1000;
      if (dt > .003 && dt < .25) {
        nativeVelocity = clamp((y - nativeY) / dt, -4000, 4000);
        if (Math.abs(y - nativeY) > .3) nativeDirection = Math.sign(y - nativeY);
      }
      nativeAt = stamp; nativeY = y;
      if (!touchHeld) scheduleSettle();
    }
    emit(locate(y), 'scroll');
  }

  function enter(index = 0) {
    armed = true; stop(); clearSettle();
    wheelAt = -Infinity; wheelConsumed = false; touchHeld = touchSession = false; touchContacts = 0;
    refresh();
    if (!bands.length) return;
    const next = clamp(Math.round(Number(index) || 0), 0, bands.length - 1);
    target = bands[next].start; emit(next, 'enter', true);
    write(target); position = target = win.scrollY;
  }
  function exit() {
    armed = false; stop(); clearSettle(); touchHeld = touchSession = false; touchContacts = 0;
    wheelAt = -Infinity; wheelConsumed = false;
  }
  function update(stamp = now()) {
    if (destroyed) return;
    const enabled = available();
    if (!enabled) {
      if (active) stop();
      clearSettle(); touchHeld = touchSession = false; touchContacts = 0;
      enabledLastFrame = false;
      return;
    }
    if (!enabledLastFrame) { geometryDirty = true; wheelAt = -Infinity; }
    enabledLastFrame = true;
    if (geometryDirty) refresh();
    if (!active) return;
    if (reduced()) { write(target); stop(); return; }
    if (Math.abs(win.scrollY - lastWritten) > 3) { stop(); return; }
    const elapsed = clamp((stamp - lastFrame) / 1000, 0, .064);
    lastFrame = stamp;
    const steps = Math.max(1, Math.ceil(elapsed / (1 / 120))), dt = elapsed / steps;
    // x'' = ω²(target-x) - 2ζωx'. ζ=.82 gives a small physical overshoot.
    // Bounded substeps keep integration stable after a delayed browser frame.
    const omega = 13.5, dampingRatio = .82;
    for (let i = 0; i < steps; i++) {
      velocity += (omega * omega * (target - position) - 2 * dampingRatio * omega * velocity) * dt;
      position += velocity * dt;
      if (position < motionLow || position > motionHigh) {
        position = clamp(position, motionLow, motionHigh); velocity = 0;
      }
    }
    if (Math.abs(target - position) < .4 && Math.abs(velocity) < 6) {
      write(target); position = target = win.scrollY; velocity = 0; active = false;
    } else write(position);
  }

  listen(win, 'wheel', onWheel, { passive: false });
  listen(doc, 'keydown', onKey);
  listen(win, 'pointerdown', onPointerDown, { passive: true });
  listen(win, 'pointerup', onPointerUp, { passive: true });
  listen(win, 'pointercancel', onPointerUp, { passive: true });
  listen(win, 'touchstart', onTouchStart, { passive: true });
  listen(win, 'touchend', onTouchEnd, { passive: true });
  listen(win, 'touchcancel', onTouchEnd, { passive: true });
  listen(win, 'scroll', onScroll, { passive: true });
  listen(win, 'resize', () => { geometryDirty = true; });
  listen(doc, 'visibilitychange', () => { if (doc.hidden) { stop(); clearSettle(); } });

  return {
    refresh, goTo, enter, exit, update,
    get index() { return currentIndex; },
    destroy() {
      if (destroyed) return;
      exit(); destroyed = true; observer?.disconnect(); cleanups.forEach(fn => fn());
    },
  };
}
