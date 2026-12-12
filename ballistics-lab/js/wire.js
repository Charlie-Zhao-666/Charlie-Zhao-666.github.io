// Wire v2 decoder (2026-11-22). Python (browser_api.py) sends compact frames plus only the log rows and values this
// client does not hold yet; this module rebuilds exactly the full DisplayFrames Python would have sent. It computes
// nothing scientific: every row and value comes from Python, and frames only reference them.
//   frame.path / control.log / control.inputs / control.sight_events = {$log, end}: last tails[name] rows before end
//   frame.shots = {$shots: {end, inflight}}: last tails.shots launches before end; ids in flight keep their launch
//     row, the others their settlement row
//   {$blob: kind, key}: a rarely changing value (salvos, stats, ballistic table rows/curve, last-salvo outline)
// Rows and values are deep-frozen and shared by every frame that shows them, so history keeps references, not copies.
// A reply without `wire` (full frames) passes through as an immutable copy. apply() is all-or-nothing: a reply that
// references something not held throws and leaves the decoder unchanged.
import { deepFreeze } from './immutable.js';

const LOG_FIELDS = { controller: 'log', virtual_inputs: 'inputs', sight_events: 'sight_events' };
const hasOwn = (object, key) => !!object && Object.prototype.hasOwnProperty.call(object, key);

export function createWireDecoder() {
  let logs = {};                 // name -> { base, rows }
  let settled = new Map();       // shot_id -> settlement row
  let settledCount = 0;
  let held = {};                 // kind -> { key, value }

  function known() {
    const out = { logs: {}, blobs: {} };
    for (const [name, state] of Object.entries(logs)) out.logs[name] = state.base + state.rows.length;
    out.logs.settled = settledCount;
    for (const [kind, entry] of Object.entries(held)) out.blobs[kind] = entry.key;
    return out;
  }

  function apply(reply) {
    if (!reply || typeof reply !== 'object') throw new Error('Python reply is missing');
    if (reply.wire === undefined) {
      const items = reply.frames?.length ? reply.frames : reply.frame ? [reply.frame] : [];
      return items.map(item => deepFreeze(structuredClone(item)));
    }
    if (reply.wire !== 2 || !reply.tails || typeof reply.tails !== 'object') throw new Error('Unsupported Python wire format');
    const tails = reply.tails;
    // Stage every change; commit only after all frames decode.
    const nextLogs = { ...logs };
    for (const [name, chunk] of Object.entries(reply.logs || {})) {
      if (!Number.isSafeInteger(chunk?.start) || chunk.start < 0 || !Array.isArray(chunk.rows)) throw new Error(`Invalid ${name} log rows`);
      if (name === 'settled') continue;
      const rows = chunk.rows.map(deepFreeze);
      const state = nextLogs[name];
      nextLogs[name] = state && chunk.start === state.base + state.rows.length
        ? { base: state.base, rows: state.rows.concat(rows) }
        : { base: chunk.start, rows };
    }
    let nextSettled = settled, nextCount = settledCount;
    const settledChunk = reply.logs?.settled;
    if (settledChunk) {
      if (settledChunk.start !== settledCount) {
        if (settledChunk.start !== 0) throw new Error('Settlement rows do not continue what is held');
        nextSettled = new Map(); nextCount = 0;
      } else nextSettled = new Map(settled);
      for (const row of settledChunk.rows) nextSettled.set(row.shot_id, deepFreeze(row));
      nextCount += settledChunk.rows.length;
    }
    const batch = reply.blobs || {};
    function tail(name, ref, limit) {
      if (!ref || ref.$log !== name || !Number.isSafeInteger(ref.end) || !Number.isSafeInteger(limit)) throw new Error(`Invalid ${name} log reference`);
      const state = nextLogs[name] || { base: 0, rows: [] };
      const start = Math.max(0, ref.end - limit);
      if (start < state.base || ref.end > state.base + state.rows.length) throw new Error(`${name} log rows ${start}..${ref.end} are not held`);
      return state.rows.slice(start - state.base, ref.end - state.base);
    }
    function blob(ref) {
      if (!ref || typeof ref.$blob !== 'string' || typeof ref.key !== 'string') throw new Error('Invalid value reference');
      if (hasOwn(batch[ref.$blob], ref.key)) return deepFreeze(batch[ref.$blob][ref.key]);
      const entry = held[ref.$blob];
      if (entry && entry.key === ref.key) return entry.value;
      throw new Error(`${ref.$blob} value ${ref.key} is not held`);
    }
    function expand(frame) {
      const shots = frame?.shots?.$shots;
      if (!shots || !Array.isArray(shots.inflight)) throw new Error('Invalid shot reference');
      const inflight = new Set(shots.inflight);
      const out = { ...frame };
      out.path = tail('path', frame.path, tails.path);
      out.control = { ...frame.control };
      for (const [name, field] of Object.entries(LOG_FIELDS)) out.control[field] = tail(name, frame.control?.[field], tails[name]);
      out.shots = tail('launches', { $log: 'launches', end: shots.end }, tails.shots).map(row => {
        if (inflight.has(row.shot_id)) return row;
        const final = nextSettled.get(row.shot_id);
        if (!final) throw new Error(`Settlement of shot ${row.shot_id} is not held`);
        return final;
      });
      out.salvos = blob(frame.salvos);
      out.stats = blob(frame.stats);
      out.ballistics = { ...frame.ballistics, rows: blob(frame.ballistics?.rows),
        curve: frame.ballistics?.curve === null ? null : blob(frame.ballistics?.curve) };
      out.dispersion = { ...frame.dispersion, last_salvo: frame.dispersion?.last_salvo === null ? null : blob(frame.dispersion?.last_salvo) };
      return deepFreeze(out);
    }
    const items = [...(reply.frames || []), ...(reply.frame ? [reply.frame] : [])];
    const frames = items.map(expand);
    // Commit: logs, settlements and the values the last frame shows.
    logs = nextLogs; settled = nextSettled; settledCount = nextCount;
    const last = items.at(-1);
    if (last) {
      const nextHeld = { ...held };
      for (const ref of [last.salvos, last.stats, last.ballistics?.rows, last.ballistics?.curve, last.dispersion?.last_salvo]) {
        if (ref && typeof ref.$blob === 'string' && hasOwn(batch[ref.$blob], ref.key)) nextHeld[ref.$blob] = { key: ref.key, value: deepFreeze(batch[ref.$blob][ref.key]) };
      }
      held = nextHeld;
    }
    // Later frames never reach further back than (newest end - tail length): drop older rows (counts are unchanged).
    for (const [name, state] of Object.entries(logs)) {
      const limit = name === 'launches' ? tails.shots : tails[name];
      const keep = state.base + state.rows.length - limit;
      if (Number.isSafeInteger(limit) && keep > state.base) logs[name] = { base: keep, rows: state.rows.slice(keep - state.base) };
    }
    const firstLaunch = logs.launches?.rows[0]?.shot_id;
    if (Number.isFinite(firstLaunch) && settled.size > (tails.shots || 0)) {
      for (const id of [...settled.keys()]) if (id < firstLaunch) settled.delete(id);
    }
    return frames;
  }

  return { known, apply };
}
