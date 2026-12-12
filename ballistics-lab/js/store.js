// Presentation state only. Python owns all scientific quantities.
// Saved frames are immutable: a frame already deep-frozen by the wire decoder is kept by reference; any other frame is
// copied and deep-frozen once, when it enters. Re-copying the whole history on every new frame (as before
// 2026-11-22) cost O(history × frame size) per frame and froze the page after ~20 s of running.
import { deepFreeze, isImmutable } from './immutable.js';

const HISTORY_LIMIT = 600;
const copy = value => structuredClone(value);
const freeze = deepFreeze;
const defaults = () => ({frame:null, frames:[], selectedTime:null, language:'en', view:'map', status:'idle', tutorial:false});

export function createStore(initial = {}) {
  const listeners = new Set();
  /** An immutable frame: the same object if it is already deep-frozen, else one deep-frozen copy. */
  function own(frame) {
    if (isImmutable(frame)) return frame;
    return freeze(copy(frame));
  }
  function take(patch) {
    const next = {};
    for (const [key, value] of Object.entries(patch || {})) {
      if (key === 'frames' && Array.isArray(value)) next.frames = value.slice(-HISTORY_LIMIT).map(own);
      else if (key === 'frame') next.frame = own(value);
      else next[key] = copy(value);
    }
    return next;
  }
  const first = {...defaults(), ...take(initial)};
  if (!Array.isArray(first.frames)) throw new TypeError('frames must be an array');
  if (!['map', 'scope'].includes(first.view)) throw new TypeError('Unknown view');
  let state = freeze(first);
  function set(patch) {
    const next = {...state, ...take(patch)};
    if (!['map', 'scope'].includes(next.view)) throw new TypeError('Unknown view');
    if (!Array.isArray(next.frames)) throw new TypeError('frames must be an array');
    state = freeze(next);
    for (const listener of [...listeners]) listener(state);
    return state;
  }
  function setFrame(frame) {
    if (!frame || !Number.isFinite(frame.t)) throw new TypeError('Frame time must be finite');
    const item = own(frame);
    const last = state.frames.at(-1);
    let frames;
    if (!last || item.t > last.t) frames = [...state.frames, item];
    else {
      // Same-time frames (an input while paused) replace their saved entry; history stays sorted by time.
      frames = state.frames.filter(saved => saved.t !== item.t);
      let at = frames.length;
      while (at > 0 && frames[at - 1].t > item.t) at -= 1;
      frames.splice(at, 0, item);
    }
    return set({frames, ...(state.selectedTime === null ? {frame:item} : {})});
  }
  function selectTime(t) {
    if (!Number.isFinite(t)) throw new TypeError('Selected time must be finite');
    const frame = state.frames.reduce((found, item) => item.t <= t && (!found || item.t >= found.t) ? item : found, null);
    return set({selectedTime:t, frame});
  }
  return {
    getState:() => state,
    subscribe(fn) {
      if (typeof fn !== 'function') throw new TypeError('Subscriber must be a function');
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    set, setFrame, selectTime,
    live:() => set({selectedTime:null, frame:state.frames.at(-1) || null}),
    // A detached snapshot: the saved frames are frozen, so they are shared rather than deep-copied.
    saveUI:() => ({...state, frames:[...state.frames]}),
    restoreUI:saved => set(saved),
    reset:() => set({...defaults(), language:state.language, view:state.view}),
  };
}
