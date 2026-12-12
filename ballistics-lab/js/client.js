import {createBallisticsTransport, encodeText} from './runtime-client.js';
import {createWireDecoder} from './wire.js';
import {deepFreeze} from './immutable.js';

const abortError = () => new DOMException('Ballistics request superseded or cancelled', 'AbortError');
const clone = value => structuredClone(value);
function encodeRequest(value) {
  // JSON.stringify silently converts NaN/Infinity to null: reject them instead.
  return encodeText(JSON.stringify(value, (_, item) => {
    if (typeof item === 'number' && !Number.isFinite(item)) throw new TypeError('Inputs must be finite');
    return item;
  }));
}

// Optional dependency injection is used only by the lifecycle behavior tests.
export function createBallisticsClient({onFrame = () => {}, onStatus = () => {}, onError = () => {}} = {}, dependencies = {}) {
  const createTransport = dependencies.createTransport || createBallisticsTransport;
  let transport, prepared = false, preparing, queue = Promise.resolve(), advancing = null;
  let generation = 0, runId = 0, requestId = 0, disposed = false;
  let config = null, sessionId = null, frame = null, pendingSteps = 0, state = 'idle';
  // Wire v2 (2026-11-22): Python sends compact frames and only the rows/values this session's decoder lacks.
  let decoder = createWireDecoder();
  const operations = new Set();
  const notify = (fn, ...args) => { try { fn(...args); } catch { /* Consumer callbacks cannot corrupt the session. */ } };
  function status(next, extra = {}) {
    state = next;
    notify(onStatus, {...extra, state, runId, generation});
  }
  function check(g) { if (disposed || g !== generation) throw abortError(); }
  function track(work, g = generation) {
    if (disposed) return Promise.reject(abortError());
    return new Promise((resolve, reject) => {
      const operation = {reject};
      operations.add(operation);
      Promise.resolve().then(() => { check(g); return work(g); }).then(value => {
        check(g); operations.delete(operation); resolve(value);
      }).catch(error => {
        operations.delete(operation);
        if (!(error instanceof Error)) error = new Error(String(error));
        if (g === generation && !disposed && error.name !== 'AbortError' && !error.exportRefused && !error.sessionStopped) {
          status('failed', {message:error.message});
          notify(onError, error);
        }
        reject(error);
      });
    });
  }
  function invalidate(kill = true) {
    generation++; runId++;
    for (const operation of operations) operation.reject(abortError());
    operations.clear();
    if (kill) { transport?.terminate(); transport = null; prepared = false; }
    preparing = null; queue = Promise.resolve(); advancing = null;
    pendingSteps = 0; sessionId = null; frame = null; decoder = createWireDecoder();
  }
  async function ready(g) {
    check(g);
    if (prepared && transport && !transport.isDead()) return;
    if (!preparing) {
      status('preparing');
      check(g);
      const next = createTransport({onStage:stage => {
        if (!disposed && transport === next) status('preparing', {stage:stage.id, message:stage.message});
      }});
      transport = next;
      preparing = next.initialize().then(() => {
        check(g);
        if (transport !== next) throw abortError();
        prepared = true;
        status('ready');
      });
    }
    await preparing;
    check(g);
  }
  // decode: 'session' (a new session's first frame), 'frames' (a FrameBatch) or 'frame' (an input reply). Decoding
  // happens inside the serialized request, so `known` (a function of the decoder) is read when the request is sent.
  const WIRE_FIELDS = ['wire', 'tails', 'logs', 'blobs'];
  function decodeResult(result, decode) {
    if (!decode || !result || typeof result !== 'object') return result;
    if (decode === 'session') decoder = createWireDecoder();
    const frames = decoder.apply(result);
    const out = Object.fromEntries(Object.entries(result).filter(([key]) => !WIRE_FIELDS.includes(key)));
    if (decode === 'frames') { out.frames = result.frames?.length ? frames : []; out.frame = frames.at(-1); return deepFreeze(out); }
    out.frame = frames.at(-1);
    return out;
  }
  function request(method, args, g, decode = null) {
    const id = ++requestId;
    const perform = async () => {
      check(g);
      const active = transport;
      if (!active || active.isDead()) throw new Error('Prepare the Python runtime first');
      const envelope = {runId, generation:g, requestId:id, method, args:typeof args === 'function' ? args() : args};
      const encoded = encodeRequest(envelope);
      const payloads = await active.execute(`_ballistics_request = json.loads(base64.b64decode('${encoded}'))
_ballistics_result = getattr(browser_api, _ballistics_request['method'])(*_ballistics_request['args'])
_emit(dict(runId=_ballistics_request['runId'], generation=_ballistics_request['generation'], requestId=_ballistics_request['requestId'], result=_ballistics_result))`);
      check(g);
      const reply = payloads.find(item => item?.runId === envelope.runId && item?.generation === g && item?.requestId === id);
      if (!reply) throw new Error('Python response request identity does not match');
      return decodeResult(reply.result, decode);
    };
    const result = queue.then(perform);
    queue = result.catch(() => {});
    return result;
  }
  // Decoded frames are deep-frozen: consumers share them (history, renderers) without copies and cannot alter them.
  function publish(next, batch) {
    if (!next) return;
    frame = next;
    if(next.config && typeof next.config==='object' && !Array.isArray(next.config))config=clone(next.config);
    notify(onFrame, next, batch);
  }
  function needSession() { if (!sessionId) throw new Error('Configure a session first'); }
  function prepare() { return track(ready); }
  function configure(nextConfig) {
    if (disposed) return Promise.reject(abortError());
    let next;
    try {
      if (!nextConfig || typeof nextConfig !== 'object' || Array.isArray(nextConfig)) throw new TypeError('Config must be an object');
      encodeRequest(nextConfig); next = clone(nextConfig);
    } catch (error) { return Promise.reject(error); }
    // An idle runtime can dispose/recreate its session without another boot.
    // Outstanding work still requires termination for immediate isolation.
    const keep = prepared && operations.size === 0 && advancing === null && !transport?.isDead();
    const previousSession=keep?sessionId:null;
    invalidate(!keep);
    return track(async g => {
      await ready(g);
      if(previousSession){await request('dispose_session',[previousSession],g);check(g);}
      const result = await request('create_session', [next], g, 'session');
      check(g);
      sessionId = result.session_id;
      config = clone(result.config || next);
      publish(result.frame);
      check(g);
      status('ready');
      return result;
    });
  }
  function advance(steps, inputs = []) {
    if (!Number.isSafeInteger(steps) || steps < 0 || steps > 36000 || !Array.isArray(inputs)) return Promise.reject(new TypeError('Steps must be an integer in 0..36000 and inputs an array'));
    if (advancing !== null) return Promise.reject(new Error('An advance is already in progress'));
    let ownedInputs;
    try { ownedInputs = clone(inputs); encodeRequest(ownedInputs); }
    catch (error) { return Promise.reject(error); }
    const token = {};
    advancing = token;
    return track(async g => {
      needSession();
      pendingSteps += steps;
      status('running');
      const frames = [];
      let latest, first = true;
      try {
        do {
          const chunk = Math.min(120, pendingSteps);
          const previousStep = frame?.step;
          const inputs = first ? ownedInputs : [];
          // An advance carrying inputs to a session Python already stopped at a limit, or whose inputs reach the input
          // limit (Python stops the session, then refuses them), raises ValueError. That is the limit, not a failure:
          // the session reads as paused and the caller shows the limit notice.
          latest = await request('advance', () => [sessionId, chunk, inputs, decoder.known()], g, 'frames').catch(error => {
            if (error instanceof Error && /^ValueError: (session limit reached|input_limit)\b/.test(error.message)) {
              error.sessionStopped = true;
              if (g === generation && !disposed) { pendingSteps = 0; status('paused', {message:'Session limit reached'}); }
            }
            throw error;
          });
          check(g);
          frames.push(...latest.frames);
          const completed = latest.frame.step - previousStep;
          if (!Number.isSafeInteger(completed) || completed < 0 || completed > chunk) throw new Error('Python step progress is invalid');
          pendingSteps -= completed;
          publish(latest.frame, latest);
          check(g);
          first = false;
          if (latest.done) break;
          if (completed < chunk || latest.frame?.sight?.status === 'paused' || latest.frame?.sight?.fire?.reason === 'paused') {
            status('paused');
            break;
          }
        } while (pendingSteps > 0);
        if (latest.done) { pendingSteps = 0; status('paused', {message:latest.frame?.unavailable?.session || 'Session limit reached'}); }
        return {...latest, frames};
      } finally { if (advancing === token) advancing = null; }
    }).finally(() => { if (advancing === token) advancing = null; });
  }
  function setInput(event) {
    let owned;
    try {
      if (!event || typeof event !== 'object' || Array.isArray(event)) throw new TypeError('Input must be an object');
      owned = clone(event); encodeRequest(owned);
    }
    catch (error) { return Promise.reject(error); }
    return track(async g => {
      needSession();
      const result = await request('set_input', () => [sessionId, owned, decoder.known()], g, 'frame');
      check(g);
      publish(result.frame);
      check(g);
      if (result.frame?.unavailable?.session) status('paused', {message:result.frame.unavailable.session});
      else if (owned.type === 'pause' && result.accepted) status(owned.value ? 'paused' : 'ready');
      return result;
    });
  }
  function pause(paused = true) {
    return track(async g => {
      needSession();
      if (typeof paused !== 'boolean') throw new TypeError('paused must be boolean');
      const result = await request('pause_session', () => [sessionId, paused, decoder.known()], g, 'frame');
      check(g);
      publish(result.frame);
      check(g);
      if (result.frame?.unavailable?.session) status('paused', {message:result.frame.unavailable.session});
      else if (result.accepted) status(paused ? 'paused' : 'ready');
      return result;
    });
  }
  function cancel() {
    if (disposed) return Promise.resolve();
    invalidate();
    status('cancelled', {message:'Session cancelled; reset to create a new session'});
    return Promise.resolve();
  }
  function dispose() {
    if (disposed) return Promise.resolve();
    invalidate(); disposed = true;
    status('disposed');
    return Promise.resolve();
  }
  return {
    prepare, configure, advance, setInput, pause, cancel, dispose,
    reset:(nextConfig = config || {}) => configure(nextConfig),
    // A refused export (over the export size bound: Python paused the session and kept its full history) is an
    // answer, not a runtime failure, so it neither marks Python failed nor reports an error; the caller says so.
    export:() => track(g => { needSession(); return request('export_session', [sessionId], g).catch(error => {
      if (error instanceof Error && /^RuntimeError: export_size_limit\b/.test(error.message)) error.exportRefused = true;
      throw error;
    }); }),
    getState:() => clone({state, runId, generation, requestId, sessionId, config, frame, pendingSteps}),
  };
}
