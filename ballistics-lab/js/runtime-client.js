// Minimal xpython lifecycle, adapted from the packaged kernel-transport and
// Comlink worker. No N-body JS, capability probes, monitors or drive mounts.
const appBase = new URL('../', import.meta.url);
const sharedBase = new URL('../../nbody-lab/', import.meta.url);
const abortError = () => new DOMException('Ballistics runtime cancelled', 'AbortError');
function base64(bytes) {
  let value = '';
  for (let i = 0; i < bytes.length; i += 32768) value += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(value);
}
export const encodeText = value => base64(new TextEncoder().encode(value));

// The optional second argument is a dependency seam for behavior tests only.
export function createBallisticsTransport({onStage = () => {}} = {}, dependencies = {}) {
  const fetchFile = dependencies.fetch || globalThis.fetch;
  const WorkerClass = dependencies.Worker || globalThis.Worker;
  const cryptoAPI = dependencies.crypto || globalThis.crypto;
  const controller = new AbortController();
  let worker, remote, dead = false, initialization;
  const pending = new Map();
  let rejectStopped;
  const stopped = new Promise((_, reject) => { rejectStopped = reject; });
  stopped.catch(() => {});
  const stage = (id, extra = {}) => { if (!dead) onStage({id, ...extra}); };
  function stop(error) {
    if (dead) return;
    dead = true;
    controller.abort();
    worker?.terminate();
    rejectStopped(error);
    for (const request of pending.values()) request.reject(error);
    pending.clear();
  }
  async function read(url, type = 'json') {
    if (dead) throw abortError();
    const response = await fetchFile(url, {signal:controller.signal});
    if (!response.ok) throw new Error(`Cannot load ${url.pathname}: HTTP ${response.status}`);
    return response[type]();
  }
  function execute(code) {
    if (dead || !remote) return Promise.reject(abortError());
    const id = cryptoAPI.randomUUID();
    const msg = {header:{msg_id:id, username:'ballistics-lab', session:'ballistics-lab', date:new Date().toISOString(), msg_type:'execute_request', version:'5.3'},
      parent_header:{}, metadata:{}, channel:'shell', content:{code, silent:false, store_history:false, user_expressions:{}, allow_stdin:false, stop_on_error:true}, buffers:[]};
    return new Promise((resolve, reject) => {
      pending.set(id, {resolve, reject, payloads:[], error:null});
      Promise.resolve().then(() => {
        if (dead || !pending.has(id)) return;
        return remote.processMessage({msg, parent:msg});
      }).catch(error => stop(error));
    });
  }
  async function boot() {
    stage('index');
    const runtimeBase = new URL('runtime/', sharedBase);
    const entries = await read(new URL('xeus/kernels.json', runtimeBase));
    const entry = entries.find(item => item.kernel === 'xpython');
    if (!entry || !/^[\w-]+$/.test(entry.env_name)) throw new Error('Packaged xpython kernel is missing');
    const envRoot = new URL(`xeus/${entry.env_name}/`, runtimeBase);
    const kernelSpec = await read(new URL('xpython/kernel.json', envRoot));
    Object.assign(kernelSpec, {name:'xpython', dir:'xpython', envName:entry.env_name});
    const wrap = dependencies.wrap || (await import(new URL('runtime-support/comlink.mjs', sharedBase))).wrap;
    if (dead) throw abortError();
    stage('worker');
    if (dead) throw abortError();
    worker = new WorkerClass(new URL('runtime-support/comlink.worker.js', sharedBase));
    remote = wrap(worker);
    worker.addEventListener('message', ({data}) => {
      if (dead || !data?.header) return;
      const id = data.parent_header?.msg_id, request = pending.get(id);
      if (!request) return;
      switch (data.header.msg_type) {
        case 'display_data': case 'execute_result': {
          const raw = data.content?.data?.['application/json'];
          if (raw !== undefined) {
            try { request.payloads.push(typeof raw === 'string' ? JSON.parse(raw) : raw); }
            catch { request.error = new Error('Invalid Python JSON response'); }
          }
          break;
        }
        case 'error': request.error = new Error(`${data.content?.ename}: ${data.content?.evalue}`); break;
        case 'execute_reply':
          pending.delete(id);
          if (request.error || data.content?.status !== 'ok') request.reject(request.error || new Error(data.content?.evalue || 'Python execution failed'));
          else request.resolve(request.payloads);
          break;
      }
    });
    worker.addEventListener('error', event => stop(new Error(event.message || 'Python worker stopped')));
    worker.addEventListener('messageerror', () => stop(new Error('Python worker message could not be decoded')));
    stage('environment');
    if (dead) throw abortError();
    await Promise.race([remote.initialize({baseUrl:runtimeBase.href, kernelId:cryptoAPI.randomUUID(), browsingContextId:'', kernelSpec,
      empackEnvMetaLink:envRoot.href.replace(/\/$/, ''), mountDrive:false}), stopped]);
    if (dead) throw abortError();
    const manifest = await read(new URL('data/python-manifest.json', appBase));
    if (!Array.isArray(manifest) || !manifest.length || manifest.length > 40) throw new Error('Invalid ballistics Python manifest');
    const names = new Set();
    for (const item of manifest) {
      if (!item || !/^(?:browser_api\.py|wowsim\/(?:[a-z_]+\/)*[a-z_]+\.py)$/.test(item.name) ||
          item.url !== `python/${item.name}` || !/^[a-f0-9]{64}$/.test(item.sha256) ||
          !Number.isSafeInteger(item.bytes) || item.bytes < 0 || item.bytes > 2*1024*1024 || names.has(item.name)) {
        throw new Error('Invalid ballistics Python manifest entry');
      }
      names.add(item.name);
    }
    if (!names.has('browser_api.py') || !names.has('wowsim/__init__.py')) throw new Error('Incomplete ballistics Python manifest');
    let completed = 0;
    stage('modules', {done:0, total:manifest.length});
    const sources = await Promise.all(manifest.map(async item => {
      const bytes = new Uint8Array(await read(new URL(item.url, appBase), 'arrayBuffer'));
      const hash = new Uint8Array(await cryptoAPI.subtle.digest('SHA-256', bytes));
      const hex = Array.from(hash, n => n.toString(16).padStart(2, '0')).join('');
      if (bytes.length !== item.bytes || hex !== item.sha256) throw new Error(`Python module checksum mismatch: ${item.name}`);
      stage('modules', {done:++completed, total:manifest.length});
      return [item.name, base64(bytes)];
    }));
    if (dead) throw abortError();
    stage('bootstrap');
    await execute(`import base64, json, pathlib, sys
_ballistics_path = pathlib.Path('/ballistics')
_ballistics_path.mkdir(exist_ok=True)
for _name, _source in json.loads(base64.b64decode('${encodeText(JSON.stringify(sources))}')):
    _destination = _ballistics_path / _name
    _destination.parent.mkdir(parents=True, exist_ok=True)
    _destination.write_bytes(base64.b64decode(_source))
if '/ballistics' not in sys.path: sys.path.insert(0, '/ballistics')
from IPython.display import display
def _emit(payload):
    display({'application/json': json.loads(json.dumps(payload, allow_nan=False))}, raw=True)
import browser_api
`);
    stage('ready');
  }
  function initialize() {
    if (dead) return Promise.reject(abortError());
    if (!initialization) initialization = Promise.race([boot(), stopped]).catch(error => { stop(error); throw error; });
    return initialization;
  }
  return {initialize, execute, terminate:() => stop(abortError()), isDead:() => dead};
}
