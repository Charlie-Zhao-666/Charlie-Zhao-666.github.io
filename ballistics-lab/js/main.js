/* Ballistics lab · page controller (2026-11-19, Claude). Not the homepage js/main.js.
   Wires the store and Python client (owned by the browser adapter: js/store.js, js/client.js) to the renderers,
   charts, telescope input, tutorial and static content. It never computes physics, projections, fire permission
   or statistics: frames come from Python, inputs go to Python.
   - Python is prepared only on the first Run or first change that needs a session; the page shell stays usable.
   - Physics is stepped in fixed 1/60 s steps, at most 120 per request; owed wall-clock time × speed is kept, not
     dropped, while a request is in flight. A hidden page does not accumulate time.
   - Fire is sent once per click/press with a fresh id; refused requests are shown and never queued.
   - Looking back (time cursor) pauses the run and never changes the live session; Live returns explicitly.
   - The tutorial gets a UI facade only (saved frames, view, tabs, teaching progress); it has no client access.
   - Opening the session, Reset, Run, Live and the key rudder restore go through createRunLifecycle (request chain,
     session attempts, reset display gate, Run intents, acknowledged rudder restore); see its comment. */

import { createI18n, initialLanguage, LANGUAGE_NAMES, fmt } from './i18n.js';
import { STYLES, Chart, legendHTML, readoutRows, salvoRows, ackRows, seriesFromFrames, interceptSeries, salvoEllipsePoints } from './charts.js';
import { createViewport, drawMap, zoomAt, fit, focusPoints, createMapInput, toWorld, toScreen } from './renderer.js';
import { drawScope, createScopeInput, createFireTrigger, createTrail, scopeReadoutRows, codeText } from './scope-renderer.js';
import { USAGE, sourcesHTML } from './content.js';
import { createTutorial } from './tutorial.js';

export const DT = 1 / 60;
export const MAX_STEPS = 120;
export const SCENARIOS = ['random', 'stationary', 'straight', 'circle', 'sudden'];
export const CONTROLLERS = ['adaptive', 'fixed90'];
export const DELAYS = [0, 0.05, 0.1, 0.2];
const SEED_MAX = 2 ** 31 - 1;

// ------------------------------------------------------------------ pure helpers (tested in Node)
export function normalizeSpeed(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 1;
  return Math.round(Math.min(10, Math.max(1, n)) * 10) / 10;
}

/** Wall-clock pacing: owed simulated time accumulates; a request takes whole fixed steps, at most maxSteps. */
export function createPacer({ dt = DT, maxSteps = MAX_STEPS } = {}) {
  let owed = 0;
  return {
    request(wallSeconds, speed) {
      if (Number.isFinite(wallSeconds) && wallSeconds > 0) owed += wallSeconds * normalizeSpeed(speed);
      return Math.min(maxSteps, Math.floor(owed / dt + 1e-9));
    },
    commit(steps) { owed = Math.max(0, owed - steps * dt); },
    owed: () => owed,
    reset() { owed = 0; },
  };
}

/** Inputs waiting for the next batch. Consecutive drags merge; fire requests are never queued. */
export function createInputQueue() {
  let items = [];
  return {
    push(event) {
      if (!event || typeof event !== 'object') return;
      if (event.type === 'fire_request') throw new Error('fire requests are sent directly, never queued');
      const last = items[items.length - 1];
      if (last && last.type === 'sight_drag' && event.type === 'sight_drag' && last.sensitivity === event.sensitivity) { last.dx += event.dx; last.dy += event.dy; return; }
      if (last && last.type === 'manual' && event.type === 'manual') { Object.assign(last, event); return; }
      if (last && last.type === 'sight_zoom' && event.type === 'sight_zoom') { last.value = event.value; return; }
      items.push({ ...event });
    },
    drain() { const out = items; items = []; return out; },
    size: () => items.length,
    clear() { items = []; },
  };
}

/** Only whitelisted SimConfig fields leave the page; anything else is dropped. */
export function buildConfig(values) {
  const scenario = String(values.scenario);
  if (!SCENARIOS.includes(scenario)) throw new Error(`unknown scenario ${scenario}`);
  const controller = String(values.controller);
  if (!CONTROLLERS.includes(controller)) throw new Error(`unknown controller ${controller}`);
  const seedText = String(values.seed ?? '').trim();
  if (!/^\d+$/.test(seedText) || Number(seedText) > SEED_MAX) throw new Error('seed must be an integer from 0 to 2147483647');
  const delay = Number(values.input_delay);
  if (!DELAYS.includes(delay)) throw new Error('input delay must be 0, 0.05, 0.1 or 0.2 s');
  return { scenario, controller, seed: Number(seedText), dispersion: !!values.dispersion, mouse_jitter: !!values.mouse_jitter, interval_jitter: !!values.interval_jitter, input_delay: delay };
}

// History must never replace an expired selection with a future saved frame.
export const frameAtTime = (frames, t) => [...(frames || [])].reverse().find(frame => frame.t <= t) || null;
export const liveMutationAllowed = ({ tutorial, recorded, selectedTime }) => !tutorial && !recorded && selectedTime == null;

export function safeReturnURL(value, base) {
  try {
    const url = new URL(value, base), home = new URL(base);
    if (!['http:', 'https:'].includes(url.protocol) || url.origin !== home.origin) return null;
    return url.href;
  } catch { return null; }
}

/** Page run lifecycle, without DOM: the one request chain, which frames may reach the display, Run intents and the
 *  A/D held-rudder restore. boot() uses this object for all of them; the Node tests drive it with the real client
 *  and store.
 *  - Reset clears and closes the display at the click and reopens it only inside the chain step that actually
 *    resets the client, so replies the old session still owes (an advance in flight, the pause queued by the click)
 *    are never shown and cannot leave a stale step that would reject the new session's step 0. epoch() changes at
 *    the click, so other continuations can tell their session was abandoned.
 *  - Run is an intent: Pause, history, tutorial entry, Reset, Cancel and Reload withdraw it. A withdrawn Run never
 *    reports running; if Python was already resumed for it, that same session is paused again. A Reset of a running
 *    page carries the wish to keep running, and it is honoured only if no Run decision came while it waited.
 *  - The first session is opened by openSession, one attempt per epoch. Apply/Reset (replace), Cancel and Reload
 *    start a new epoch at the click, so an attempt still preparing or configuring can neither configure its old
 *    config afterwards nor have its reply shown or taken as the page session; the latest Apply is what is configured.
 *  - A key rudder restore stays pending until Python accepts it. History, the tutorial or a cleared queue defer it,
 *    the displayed frame's drive mode never decides it, and a new hold or a deliberate slider/button choice
 *    supersedes it. Python stores the manual rudder in either drive mode, so it is sent whichever mode is live. */
export function createRunLifecycle({ getStore = () => null, getClient = () => null, hasSession = () => true, liveAllowed = () => true, isRunning = () => false, queue = null } = {}) {
  const SKIP = Symbol('skip');
  let chain = Promise.resolve();
  let lastStep = null, epoch = 0, open = true;
  let intent = 0, startToken = null, wantedRun = null, resuming = null;
  let held = null, saved = null, pending = null;
  let opening = null;   // the session attempt last started: { epoch, promise }
  const serial = fn => (chain = chain.catch(() => {}).then(fn));

  function accept(frame, batch) {
    const store = getStore();
    if (!store || !open) return 0;
    const frames = batch?.frames?.length ? batch.frames : frame ? [frame] : [];
    let count = 0;
    for (const f of frames) {
      if (!f || typeof f !== 'object' || !Number.isFinite(f.t)) continue;
      // Same-step frames (an input while paused) replace their saved entry; older steps are ignored.
      if (lastStep === null || f.step >= lastStep) { store.setFrame(f); lastStep = f.step; count += 1; }
    }
    return count;
  }
  const clearKeys = () => { held = null; saved = null; pending = null; };
  const cancelStart = () => { intent += 1; wantedRun = null; };
  /** The old client generation is already gone (Reload disposed it, Cancel cancelled it): nothing of it can publish,
   *  so the display stays open. A session attempt or Reset still waiting is void. Cancel keeps the display
   *  (clear: false); Reload empties it. */
  function discard({ clear = true } = {}) { epoch += 1; open = true; lastStep = null; cancelStart(); clearKeys(); if (clear) getStore()?.reset(); }
  /** A Reset/Apply click: a new epoch, the display cleared and closed to everything already in flight, a waiting Run
   *  withdrawn and the key rudder state forgotten. */
  function begin() {
    epoch += 1;
    open = false; lastStep = null; cancelStart(); clearKeys(); getStore()?.reset();
    return epoch;
  }
  /** issue() must reset the client synchronously (client.reset invalidates before its first await).
   *  resume: the page was running at the click. outcome.resume is true only if no Run decision (Pause, history,
   *  tutorial entry, another Run or Reset, Cancel, Reload) came while the Reset waited. */
  async function reset(issue, { resume = false } = {}) {
    const token = begin();
    const wish = resume ? intent : null;
    if (resume) resuming = wish;
    let result;
    try {
      result = await serial(() => {
        if (token !== epoch) return SKIP;
        // Everything queued before this step has settled, and issue() invalidates the old generation before
        // returning, so from here on only the new session can publish. A failure below leaves the display open.
        open = true; lastStep = null;
        return issue();
      });
    } catch (error) {
      if (token === epoch) throw error;
      return { current: false };
    } finally {
      if (resume && resuming === wish) resuming = null;
    }
    if (result === SKIP || token !== epoch) return { current: false };
    return { current: true, result, resume: resume && wish === intent };
  }

  /** Opens the page's session on a client: prepare, then configure, each a step of the request chain.
   *  - One attempt per epoch: a Run clicked while it waits joins it, so only one session is created. config is a
   *    value or a function called only when a new attempt starts (the form at that moment; it may throw).
   *  - onOpen(result, config) is called once, synchronously, for an attempt still current when Python has
   *    answered. The caller marks its session there and nowhere else.
   *  - An attempt whose epoch has passed (Apply/Reset, Cancel, Reload) never issues its configure; if the configure
   *    was already issued, its reply is not shown (the gate is closed, or the client generation is gone) and the
   *    attempt resolves { current: false } without onOpen.
   *  - replace: an explicit Apply/Reset while an attempt waits. Like reset(), it starts a new epoch at the click; its
   *    configure runs as the next chain step after what is already there (the old prepare, or the old configure),
   *    so it lands on the same prepared, idle Python, which the client reuses (dispose_session + create_session)
   *    without booting a new Worker. */
  function openSession(client, { config, onOpen = null, replace = false } = {}) {
    if (!replace && opening && opening.epoch === epoch) return opening.promise;
    const settings = typeof config === 'function' ? config() : config;
    const token = replace ? begin() : epoch;
    const attempt = { epoch: token, promise: null };
    opening = attempt;
    attempt.promise = (async () => {
      try {
        if (!replace) {
          const prepared = await serial(() => (token === epoch ? client.prepare() : SKIP));
          if (prepared === SKIP || token !== epoch) return { current: false };
        }
        const result = await serial(() => {
          if (token !== epoch) return SKIP;
          open = true; lastStep = null;   // as in reset(): from this step on only the new session publishes
          return client.configure(settings);
        });
        if (result === SKIP || token !== epoch) return { current: false };
        onOpen?.(result, settings);
        return { current: true, result };
      } catch (error) {
        if (token === epoch) throw error;
        return { current: false };
      } finally {
        if (opening === attempt) opening = null;
      }
    })();
    return attempt.promise;
  }

  async function start(ensure) {
    const token = ++intent;
    startToken = token;
    wantedRun = token;
    let started = false;
    const sessionEpoch = epoch;
    const current = () => token === intent && epoch === sessionEpoch && liveAllowed();
    try {
      const client = await ensure();
      if (!current() || isRunning()) return false;
      deliverRestore();
      const result = await serial(() => (current() ? client.pause(false) : SKIP));
      if (result === SKIP || result?.accepted !== true) return false;
      if (current()) { started = true; return true; }
      // Pause a withdrawn Run's session only if no newer Run still wants it. This is checked when cleanup reaches
      // the chain; a successful newer start keeps its intent even before boot has set ui.running.
      if (epoch === sessionEpoch) serial(() => (epoch === sessionEpoch && (wantedRun !== intent || !liveAllowed()) ? client.pause(true) : null)).catch(() => {});
      return false;
    } catch (error) {
      if (token === intent) throw error;
      return false;
    } finally {
      if (wantedRun === token && !started) wantedRun = null;
      if (startToken === token) startToken = null;
    }
  }

  function pressKey(direction, current) {
    if (held === null) saved = current;
    held = direction; pending = null;   // the new hold owns the rudder; its own release restores again
    return held;
  }
  function releaseKey() {
    if (held === null) return null;
    const target = { rudder: saved, sending: null };
    held = null; saved = null; pending = target;
    deliverRestore();
    return { rudder: target.rudder };
  }
  function deliverRestore() {
    const target = pending;
    if (!target) return Promise.resolve(false);
    if (target.sending) return target.sending;
    const client = getClient();
    if (!client || !hasSession() || !liveAllowed()) return Promise.resolve(false);
    const sessionEpoch = epoch;
    // Inputs already waiting (the held key's own event among them) go first, so the restore is the last word.
    const waiting = queue ? queue.drain() : [];
    const restore = { type: 'manual', rudder: target.rudder };
    target.sending = serial(async () => {
      try {
        for (const item of [...waiting, restore]) {
          if (epoch !== sessionEpoch || !liveAllowed()) return false;
          if (item === restore && pending !== target) return false;
          const result = await client.setInput(item);
          if (result?.frame) accept(result.frame);
          if (item === restore) {
            if (result?.accepted !== true || pending !== target) return false;
            pending = null;
            return true;
          }
        }
        return false;
      } finally { target.sending = null; }
    }).catch(() => false);
    return target.sending;
  }

  /** Mirrors the form into a session just created. Not a live edit: history or the tutorial do not drop it. */
  function setup(event) {
    const sessionEpoch = epoch;
    return serial(() => {
      const client = getClient();
      return epoch === sessionEpoch && client && hasSession() ? client.setInput(event) : null;
    }).then(result => { if (result?.frame) accept(result.frame); return result; });
  }

  return {
    serial, accept, reset, discard, start, cancelStart, setup, openSession,
    epoch: () => epoch,
    /** A session attempt of this epoch is still preparing or configuring. */
    opening: () => !!opening && opening.epoch === epoch,
    /** A Run waiting on Python: a Run click, or a running page's Reset that will resume. */
    starting: () => (startToken !== null && startToken === intent) || (resuming !== null && resuming === intent),
    pressKey, releaseKey, deliverRestore,
    deliberateRudder: clearKeys,
    restorePending: () => (pending ? { rudder: pending.rudder } : null),
    goLive() { getStore()?.live(); return deliverRestore(); },
  };
}

// ------------------------------------------------------------------ page
function boot() {
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const i18n = createI18n(initialLanguage(location.search));
  const t = i18n.t;
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const ui = {
    view: 'map', tab: 'ballistics', panel: 'stage', layers: { prediction: true, preview: true, side: false },
    speed: 1, running: false, viewport: createViewport(), follow: true, followOffset: [0, 0], focused: false,
    recorded: null, emphasis: null, manual: { throttle: 0.6, rudder: 0 }, driveMode: 'ai', aiming: 'automatic', firing: 'automatic',
    sensitivity: 1, zoom: 1, rightWidth: 380, fire: null, note: null, teaching: null,
  };
  let store = null, client = null, clientPromise = null, session = false, sessionConfig = null;
  let lastStatus = { state: 'idle' };
  let busy = false, lastWall = null, dirty = true, chartsDue = 0, sentViewport = '';
  let driveChange = 0, manualRevision = 0;
  const pacer = createPacer();
  const queue = createInputQueue();
  const trail = createTrail();
  const fireTrigger = createFireTrigger('web-btn');
  // Requests superseded by reset/cancel reject with AbortError by design; they are not user-facing failures.
  const aborted = error => error?.name === 'AbortError';
  const report = (error, options) => { if (!aborted(error)) showError(error?.message || String(error), options); };
  const state = () => store?.getState() || {};
  const tutorialActive = () => !!tutorial?.isActive();
  const liveInputAllowed = () => liveMutationAllowed({ tutorial: tutorialActive(), recorded: !!ui.recorded, selectedTime: state().selectedTime });
  const life = createRunLifecycle({ getStore: () => store, getClient: () => client, hasSession: () => session, liveAllowed: liveInputAllowed, isRunning: () => ui.running, queue });
  const serial = life.serial;

  // ---------------------------------------------------------------- text
  function applyText() {
    const lang = i18n.lang;
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    document.title = t('page_title');
    for (const node of $$('[data-i18n]')) node.textContent = t(node.dataset.i18n);
    for (const node of $$('[data-i18n-aria]')) node.setAttribute('aria-label', t(node.dataset.i18nAria));
    for (const node of $$('[data-i18n-title]')) node.title = t(node.dataset.i18nTitle);
    for (const option of $$('[data-i18n-option]')) option.textContent = t(option.dataset.i18nOption);
    for (const option of $$('#blab-delay option')) option.textContent = t('delay_ms', { ms: Math.round(Number(option.value) * 1000) });
    const languageButton = $('[data-action="language"]');
    languageButton.textContent = LANGUAGE_NAMES[lang === 'en' ? 'zh' : 'en'];
    languageButton.setAttribute('aria-label', t('language_aria'));
    $('#blab-usage-text').textContent = USAGE[lang];
    const home = $('#blab-home');
    home.textContent = t(home.dataset.returning ? 'back_previous' : 'back_site');
    applyLegend();
    for (const chart of [...Object.values(charts), rootChart, sideChart]) chart.refreshText();
    const sources = $('#blab-sources');
    if (sources.open) $('#blab-sources-body').innerHTML = sourcesHTML(lang, downloads);
    $('[data-action="run"]').textContent = t(ui.running ? 'pause_button' : session ? 'resume_button' : 'run_button');
    $('#blab-status').textContent = statusText(lastStatus);
    renderFireStatus();
    tutorial?.refresh();
    dirty = true; chartsDue = 0;
  }

  // ---------------------------------------------------------------- canvases
  function fitCanvas(canvas) {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, rect.width), h = Math.max(1, rect.height);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }
  const mapCanvas = $('#blab-map'), scopeCanvas = $('#blab-scope'), miniCanvas = $('#blab-minimap');

  // ---------------------------------------------------------------- frames
  function displayFrame() {
    if (ui.recorded) return ui.recorded.frame;
    const st = state();
    // The store pins `frame` to the last saved frame at or before the selected time while looking back.
    if (st.selectedTime != null) return st.frame ?? frameAtTime(st.frames, st.selectedTime);
    return st.frame || null;
  }
  function displayHistory() {
    if (ui.recorded) return ui.recorded.history || [ui.recorded.frame];
    return state().frames || [];
  }
  function acceptFrame(frame, batch) {
    // Nothing reaches the display between a Reset click and the moment the client is actually reset.
    if (!life.accept(frame, batch)) return;
    if (!ui.focused) { ui.focused = true; requestAnimationFrame(() => focusTarget()); }
    // A batch that ends the run, or any frame Python marks as stopped at a limit (an input reply can be the one that
    // reached the export bound), stops the page's run.
    if ((batch?.done || frame?.unavailable?.session) && ui.running) haltAtLimit(t('session_limit'));
    dirty = true;
  }
  /** Python stopped the session at a limit, or refused an export at its bound (session paused, history kept): stop
   *  pacing, drop queued inputs, withdraw a waiting Run and say why. Never an error and never a Python reload. */
  function haltAtLimit(message) {
    life.cancelStart();
    queue.clear();   // inputs for a stopped session would only be refused, running or not
    if (ui.running) { ui.running = false; pacer.reset(); lastWall = null; updateRunButton(); }
    if (client && session) serial(() => client.pause(true)).catch(() => {});
    notify(message);
  }

  // ---------------------------------------------------------------- client lifecycle
  function onStatus(status) {
    if (!store) return;
    lastStatus = status || { state: 'idle' };
    store.set({ status: status?.state || 'idle' });
    const chip = $('#blab-status');
    chip.dataset.state = status?.state || 'idle';
    chip.textContent = statusText(lastStatus);
    $('[data-action="cancel"]').hidden = status?.state !== 'preparing';
    if (status?.state === 'failed') { ui.running = false; updateRunButton(); }
    if (status?.message && status.state === 'failed') showError(status.message, { reload: true });
  }
  function statusText(status) {
    const label = t(`status.${status?.state || 'idle'}`);
    return status?.stage ? t('status_stage', { state: label, stage: status.stage }) : label;
  }
  function onError(error) { showError(error?.message || String(error), { details: error?.stack || '' }); }
  async function ensureClient() {
    clientPromise ||= import('./client.js').then(mod => (client = mod.createBallisticsClient({ onFrame: acceptFrame, onStatus, onError })))
      .catch(error => { clientPromise = null; throw new Error(t('client_missing', { reason: error.message })); });
    return clientPromise;
  }
  function formValues() {
    return {
      scenario: $('#blab-scenario').value, controller: $('#blab-controller').value, seed: $('#blab-seed').value,
      dispersion: $('#blab-dispersion').checked, mouse_jitter: $('#blab-mouse-jitter').checked,
      interval_jitter: $('#blab-interval-jitter').checked, input_delay: $('#blab-delay').value,
    };
  }
  function readConfig() {
    try { const config = buildConfig(formValues()); $('#blab-seed').removeAttribute('aria-invalid'); $('#blab-seed-error').hidden = true; return config; }
    catch (error) {
      if (/seed/i.test(error.message)) { $('#blab-seed').setAttribute('aria-invalid', 'true'); $('#blab-seed-error').hidden = false; $('#blab-seed-error').textContent = t('seed_invalid'); }
      else showError(t('config_error', { reason: error.message }));
      return null;
    }
  }
  const formConfig = () => { const config = readConfig(); if (!config) throw new Error(t('seed_invalid')); return config; };
  async function ensureSession() {
    const c = await ensureClient();
    if (session) return c;
    ui.focused = false;
    // One attempt per epoch: repeated Run clicks while Python prepares join it and never create a second session.
    // Apply/Reset, Cancel and Reload abandon it at the click (createRunLifecycle.openSession); a Run it served then
    // sees the epoch change and does not start.
    await life.openSession(c, { config: formConfig, onOpen: sessionOpened });
    return c;
  }
  /** The only place the page gets a session: called by the lifecycle for the attempt still current when Python
   *  answered, never for an abandoned one. */
  function sessionOpened(result, config) {
    session = true; sessionConfig = config;
    if (result?.frame) acceptFrame(result.frame);
    // Setup, not a live edit: the tutorial may have been opened while Python prepared.
    if (!$('#blab-observations').checked) sendSetup(optionsEvent());
    if (ui.driveMode === 'manual') sendDriveMode('manual', sendSetup);
    sentViewport = ''; syncViewport();
  }
  function updateRunButton() {
    const run = $('[data-action="run"]');
    run.textContent = t(ui.running ? 'pause_button' : session ? 'resume_button' : 'run_button');
    run.setAttribute('aria-pressed', String(ui.running));
  }
  async function startRun() {
    if (tutorialActive()) { notify(t('tutorial_blocked')); return; }
    if (state().selectedTime != null) goLive();
    let started = false;
    try { started = await life.start(ensureSession); } catch (error) { report(error); }
    // Only a Run still current after Python answered sets the run state. One withdrawn meanwhile by Pause, history,
    // the tutorial, Reset, Cancel or Reload leaves the page as that action left it (never an implicit run after it).
    if (started) { ui.running = true; pacer.reset(); lastWall = null; }
    updateRunButton(); dirty = true;
  }
  function pauseRun() {
    life.cancelStart();
    if (!ui.running) return;
    ui.running = false; pacer.reset(); lastWall = null;
    if (client && session) serial(() => client.pause(true)).catch(error => report(error));
    flushQueue();
    updateRunButton();
  }
  function togglePause() { if (ui.running) pauseRun(); else startRun(); }
  async function resetRun() {
    if (blocked()) return;
    const config = readConfig(); if (!config) return;
    const wasRunning = ui.running;
    pauseRun(); queue.clear(); trail.clear(); scopeInput.cancel();
    ui.fire = null; ui.note = null; ui.focused = false;
    if (client && !session && life.opening()) {
      // Python is still preparing or configuring the session a Run (or Reload) asked for. This explicit Apply/Reset
      // wins: that attempt is abandoned now and this config is configured in its place, on the same prepared Python.
      // The Run that was waiting is withdrawn (pauseRun above) and does not start; the page is not running yet.
      try { await life.openSession(client, { config, onOpen: sessionOpened, replace: true }); }
      catch (error) { report(error); }
      updateRunButton(); renderFireStatus(); dirty = true;
      return;
    }
    if (!client || !session) { life.discard(); sessionConfig = config; dirty = true; renderFireStatus(); return; }
    // The display is cleared and closed to the old session now; it reopens when client.reset is actually issued in
    // its turn on the request chain (after the old advance and the pause queued above have answered).
    let outcome;
    try { outcome = await life.reset(() => client.reset(config), { resume: wasRunning }); }
    catch (error) { report(error); renderFireStatus(); return; }
    if (!outcome.current) return;   // a newer Reset, Cancel or a Python reload took over
    const result = outcome.result;
    sessionConfig = config;
    if (result?.frame) acceptFrame(result.frame);
    if (!$('#blab-observations').checked) sendSetup(optionsEvent());
    ui.driveMode = 'ai'; ui.aiming = 'automatic'; ui.firing = 'automatic'; $('#blab-manual').hidden = true; syncSegments();
    sentViewport = ''; syncViewport();
    // Keeps running only if it was running at the click and nothing (Pause, history, the tutorial, a Run click)
    // decided otherwise while the Reset waited.
    if (outcome.resume) startRun();
    renderFireStatus();
  }
  async function cancelPrepare() {
    // Abandons at the click whatever waits on Python (the session attempt, a cold Reset, a Run): no late reply can
    // mark a session or reach the display afterwards. What is displayed is left as it is.
    life.discard({ clear: false });
    try { await client?.cancel(); } catch (error) { report(error); }
    session = false; ui.running = false; updateRunButton();
  }
  async function reloadPython() {
    hideError();
    try { client?.dispose(); } catch { /* already gone */ }
    client = null; clientPromise = null; session = false; ui.running = false; life.discard(); updateRunButton();
    try { await ensureSession(); } catch (error) { report(error, { reload: true }); }
  }
  async function exportRun() {
    if (!client || !session) { notify(t('export_none')); return; }
    try {
      const bundle = await serial(() => client.export());
      const text = JSON.stringify(bundle);
      const blob = new Blob([text], { type: 'application/json' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `ballistics-session-${sessionConfig?.scenario || 'run'}-seed${sessionConfig?.seed ?? ''}.json`;
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 4000);
      notify(t('export_ready', { size: fmt.bytes(blob.size) }));
    } catch (error) {
      if (!error?.exportRefused) { notify(t('export_failed', { reason: error.message })); return; }
      // Python paused the session at the export bound and kept its whole history; nothing was written.
      haltAtLimit(t('export_refused'));
    }
  }

  // ---------------------------------------------------------------- inputs
  function blocked() { if (tutorialActive()) { notify(t('tutorial_blocked')); return true; } if (ui.recorded || state().selectedTime != null) { notify(t('history_blocked')); return true; } return false; }
  function sendDiscrete(event) {
    if (!client || !session || !liveInputAllowed()) return Promise.resolve(null);
    return serial(() => liveInputAllowed() ? client.setInput(event) : null).then(result => { if (result?.frame) acceptFrame(result.frame); return result; }).catch(error => { report(error); return null; });
  }
  /** Session setup (form options, pre-chosen manual driving) for a session just created; see life.setup. */
  const sendSetup = event => life.setup(event).then(result => { dirty = true; return result; }).catch(error => { report(error); return null; });
  /** Frequent inputs (drags, held keys): carried by the next batch while running, flushed in order while paused. */
  let flushing = false;
  function queueInput(event) {
    if (!client || !session || !event || !liveInputAllowed()) return;
    queue.push(event);
    flushQueue();
  }
  function flushQueue() {
    if (ui.running || flushing || !queue.size() || !client || !session || !liveInputAllowed()) return;
    flushing = true;
    const epoch = life.epoch();
    serial(async () => {
      flushing = false;
      // A Reset clicked since this flush was queued: what waits now belongs to the new session, after its reset.
      if (life.epoch() !== epoch) { flushQueue(); return; }
      for (const item of queue.drain()) {
        if (!liveInputAllowed() || life.epoch() !== epoch) break;
        const result = await client.setInput(item);
        if (life.epoch() !== epoch) break;
        if (result?.frame) acceptFrame(result.frame);
        if (result && result.accepted === false) ui.note = result.reason;
        else if (item.type === 'sight_drag') ui.note = null;
      }
      dirty = true;
    }).catch(error => { flushing = false; report(error); });
  }
  const optionsEvent = () => ({ type: 'options', dispersion: $('#blab-dispersion').checked, mouse_jitter: $('#blab-mouse-jitter').checked, interval_jitter: $('#blab-interval-jitter').checked, input_delay: Number($('#blab-delay').value), observations: $('#blab-observations').checked });
  function onOptionChange() {
    if (blocked()) { syncOptionsFromFrame(); return; }
    if (session) sendDiscrete(optionsEvent());
  }
  function syncOptionsFromFrame() {
    const config = displayFrame()?.config || sessionConfig;
    if (!config) return;
    $('#blab-dispersion').checked = !!config.dispersion; $('#blab-mouse-jitter').checked = !!config.mouse_jitter; $('#blab-interval-jitter').checked = !!config.interval_jitter;
    if (DELAYS.includes(config.input_delay)) $('#blab-delay').value = String(config.input_delay);
  }
  function setDrive(mode) {
    if (blocked()) { syncSegments(); return; }
    ui.driveMode = mode; modeLockUntil = performance.now() + 600; syncSegments();
    $('#blab-manual').hidden = mode !== 'manual';
    sendDriveMode(mode);
  }
  function sendDriveMode(mode, send = sendDiscrete) {
    const change = ++driveChange, revision = manualRevision, epoch = life.epoch();
    return send({ type: 'mode', value: mode }).then(result => {
      // Python retains its manual controls across AI/manual switches. Read those confirmed controls back;
      // the AI's previous command is not the manual command. A newer gesture or session owns its own sliders.
      if (mode !== 'manual' || change !== driveChange || revision !== manualRevision || epoch !== life.epoch()) return;
      const target = result?.accepted ? result.frame?.target : null;
      if (target?.mode !== 'manual') return;
      if (Number.isFinite(target.throttle)) ui.manual.throttle = target.throttle;
      if (Number.isFinite(target.rudder)) ui.manual.rudder = target.rudder;
      syncManual();
    });
  }
  function manualInput(patch) {
    if (ui.driveMode !== 'manual') return;
    if (blocked()) { syncManual(); return; }
    manualRevision += 1;
    Object.assign(ui.manual, patch);
    ui.manual.throttle = Math.min(1, Math.max(0, ui.manual.throttle)); ui.manual.rudder = Math.min(1, Math.max(-1, ui.manual.rudder));
    syncManual();
    const event = { type: 'manual' };
    for (const key of Object.keys(patch)) event[key] = ui.manual[key];
    queueInput(event);
  }
  function syncManual() {
    $('#blab-throttle').value = String(Math.round(ui.manual.throttle * 100));
    $('#blab-rudder').value = String(ui.manual.rudder);
    $('#blab-throttle-out').textContent = `${Math.round(ui.manual.throttle * 100)}%`;
    $('#blab-rudder-out').textContent = fmt.signed(ui.manual.rudder, 2);
  }
  async function setGunMode(kind, mode) {
    if (blocked()) { syncSegments(); return; }
    if (!session) { notify(t('fire_status_idle')); syncSegments(); return; }
    if (kind === 'aim' && mode === 'automatic') scopeInput.cancel();
    if (kind === 'aim') ui.aiming = mode; else ui.firing = mode;
    modeLockUntil = performance.now() + 600; syncSegments();
    const epoch = life.epoch();
    const result = await sendDiscrete({ type: kind === 'aim' ? 'aiming_mode' : 'fire_mode', value: mode });
    if (life.epoch() !== epoch) return;   // Reset meanwhile: this answer belongs to the abandoned session
    ui.fire = null;
    if (result && result.accepted === false) notify(codeText(t, result.reason, 'fire_reason', 'sight_reason', 'reason'));
    modeLockUntil = 0; syncModesFromFrame(); renderFireStatus();
  }
  /** Mode controls show the Python state of the displayed frame (briefly held after a local change). */
  let modeLockUntil = 0;
  function syncModesFromFrame() {
    if (performance.now() < modeLockUntil) return;
    const frame = displayFrame();
    const sight = frame?.sight;
    if (sight?.aiming_mode) ui.aiming = sight.aiming_mode;
    if (sight?.fire_mode) ui.firing = sight.fire_mode;
    const drive = frame?.modes?.target ?? frame?.target?.mode;
    if (drive === 'ai' || drive === 'manual') { ui.driveMode = drive; $('#blab-manual').hidden = drive !== 'manual'; }
    syncSegments();
  }
  function syncSegments() {
    for (const [attr, value] of [['drive', ui.driveMode], ['aim', ui.aiming], ['firing', ui.firing], ['view', ui.view]]) {
      for (const b of $$(`[data-${attr}]`)) { const on = b.dataset[attr] === value; b.classList.toggle('is-active', on); b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; }
    }
  }
  async function fire(eventId = fireTrigger.click(), source = 'button') {
    if (tutorialActive()) { ui.fire = { accepted: false, reason: 'tutorial' }; notify(t('tutorial_blocked')); renderFireStatus(); return; }
    if (!session) { ui.fire = { accepted: false, reason: 'no_session' }; renderFireStatus(); return; }
    if (state().selectedTime != null) { ui.fire = { accepted: false, reason: 'looking_back' }; renderFireStatus(); return; }
    ui.fire = { pending: true, source }; renderFireStatus();
    const epoch = life.epoch();
    const result = await sendDiscrete({ type: 'fire_request', event_id: eventId });
    if (life.epoch() !== epoch) return;   // Reset meanwhile: never show the old session's fire result
    ui.fire = result ? { accepted: !!result.accepted, reason: result.reason ?? null, salvo: result.salvo_id ?? null } : null;
    renderFireStatus();
  }
  function renderFireStatus() {
    const node = $('#blab-fire-status');
    const f = ui.fire;
    let text;
    if (f?.pending) text = t('fire_pending');
    else if (f && f.accepted) text = t('fire_accepted', { salvo: f.salvo ?? '—' });
    else if (f) text = t('fire_rejected', { reason: i18n.status('fire_reason', f.reason) });
    else text = !session ? t('fire_status_idle') : t(ui.firing === 'manual' ? 'fire_status_manual' : 'fire_status_auto');
    node.textContent = text;
    node.dataset.tone = f && !f.pending ? (f.accepted ? 'ok' : 'warn') : '';
  }
  function syncViewport() {
    if (!client || !session || ui.view !== 'scope' || ui.recorded || tutorialActive() || state().selectedTime != null) return;
    const rect = scopeCanvas.getBoundingClientRect();
    const width = Math.round(rect.width), height = Math.round(rect.height);
    if (width < 2 || height < 2) return;
    const key = `${width}x${height}`;
    if (key === sentViewport) return;
    sentViewport = key;
    sendDiscrete({ type: 'sight_viewport', width, height });
  }

  // ---------------------------------------------------------------- map navigation
  const mapSize = () => { const r = mapCanvas.getBoundingClientRect(); return [Math.max(1, r.width), Math.max(1, r.height)]; };
  function setFollow(on) { ui.follow = on; $('#blab-follow').checked = on; }
  function focusTarget() {
    const frame = displayFrame(); const points = focusPoints(frame, 'target');
    if (!points.length) return;
    const [w, h] = mapSize();
    const view = fit(ui.viewport, points, w, h, 0.2);
    view.span = Math.max(1800, view.span);
    ui.viewport = view; ui.followOffset = [view.center[0] - points[0][0], view.center[1] - points[0][1]]; setFollow(true); dirty = true;
  }
  function mapAction(kind) {
    const frame = displayFrame(); const [w, h] = mapSize();
    if (kind === 'target') { focusTarget(); return; }
    if (kind === 'aim') { const p = focusPoints(frame, 'aim'); if (!p.length) { focusTarget(); return; } ui.viewport = { ...ui.viewport, center: p[0], span: 1800 }; setFollow(false); }
    if (kind === 'both') { ui.viewport = fit(ui.viewport, focusPoints(frame, 'both'), w, h); setFollow(false); }
    if (kind === 'overview') { ui.viewport = { ...ui.viewport, center: [0, 0], span: 60000 }; setFollow(false); }
    if (kind === 'zoom-in' || kind === 'zoom-out') ui.viewport = zoomAt(ui.viewport, kind === 'zoom-in' ? 1.35 : 1 / 1.35, [w / 2, h / 2], w, h);
    dirty = true;
  }
  function setView(view) {
    if (view !== 'map' && view !== 'scope') return;
    if (view !== ui.view) scopeInput.cancel();
    ui.view = view; store?.set({ view });
    $('#blab-stage').dataset.stageView = view;
    mapCanvas.hidden = view !== 'map'; scopeCanvas.hidden = view !== 'scope';
    $('#blab-scope-panel').hidden = view !== 'scope';
    $('#blab-map-tools').hidden = view !== 'map';
    syncSegments(); applyLegend(); sentViewport = ''; dirty = true;
    requestAnimationFrame(syncViewport);
  }
  function applyLegend() { $('#blab-legend').innerHTML = legendHTML(ui.view === 'scope' ? ['intercept', 'command', 'feedback'] : ['actual', 'observations', 'prediction', 'preview', 'preview_aim', 'intercept', 'command', 'feedback', 'ellipse', 'shell', 'hit', 'miss', 'range'], t); }
  function setTab(tab) {
    if (!charts[tab]) return;
    ui.tab = tab;
    for (const b of $$('[data-tab]')) { const on = b.dataset.tab === tab; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; b.classList.toggle('is-active', on); }
    for (const panel of $$('[data-tabpanel]')) panel.hidden = panel.dataset.tabpanel !== tab;
    chartsDue = 0; dirty = true;
  }
  function selectTime(time) {
    if (ui.recorded) { dirty = true; return; }
    if (!Number.isFinite(time) || !store) return;
    releaseKeyRudder(); queue.clear(); pauseRun();
    store.selectTime(time); dirty = true; chartsDue = 0;
  }
  function goLive() {
    // A deferred key-rudder restore is sent to the live session whatever the history frame's drive mode was, and
    // stays pending until Python accepts it; the controls then show the latest live frame's modes.
    life.goLive();
    if (!ui.recorded) syncModesFromFrame();
    sentViewport = ''; syncViewport(); dirty = true; chartsDue = 0;
  }

  // ---------------------------------------------------------------- charts
  const deg = rad => (Number.isFinite(rad) ? rad * 180 / Math.PI : null);
  const charts = {};
  const chartOptions = { i18n, onSeek: time => selectTime(time), onPause: () => { queue.clear(); pauseRun(); } };
  charts.ballistics = new Chart($('#blab-chart-ballistics'), { ...chartOptions, title: 'chart.table', xLabel: 'axis.range_km', yLabel: 'axis.elevation_deg', yRightLabel: 'axis.tof_s', timeAxis: false, emptyKey: 'chart_no_table' });
  charts.prediction = new Chart($('#blab-chart-prediction'), { ...chartOptions, title: 'chart.solution', xLabel: 'axis.time', yLabel: 'axis.tof_s', yRightLabel: 'axis.range_km' });
  const rootChart = new Chart($('#blab-chart-root'), { ...chartOptions, title: 'chart.root', xLabel: 'axis.flight_duration', yLabel: 'axis.residual', timeAxis: false, emptyKey: 'chart_no_root' });
  charts.loop = new Chart($('#blab-chart-loop'), { ...chartOptions, title: 'chart.error', xLabel: 'axis.time', yLabel: 'axis.error_m' });
  charts.hits = new Chart($('#blab-chart-hits'), { ...chartOptions, title: 'chart.impacts_none', xLabel: 'axis.x_m', yLabel: 'axis.y_m', timeAxis: false, equalAspect: true });
  const sideChart = new Chart($('#blab-side-chart'), { ...chartOptions, title: 'chart.side', titleVars: { time: '—', elevation: '—' }, xLabel: 'axis.range_km', yLabel: 'axis.height_curve_m', timeAxis: false, emptyKey: 'chart_no_curve' });
  const tableRows = frame => (Array.isArray(frame?.ballistics?.rows) ? frame.ballistics.rows.filter(r => Array.isArray(r) && r.length >= 6) : []);
  function renderReadout(container, rows) {
    container.replaceChildren(...rows.flatMap(row => { const dt = document.createElement('dt'); dt.textContent = row.label; const dd = document.createElement('dd'); dd.textContent = row.value; dd.dataset.key = row.key; return [dt, dd]; }));
  }
  function renderTable(tbody, rows, emptyText, colspan, onPick) {
    if (!rows.length) { const tr = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = colspan; td.textContent = emptyText; td.className = 'blab-muted'; tr.append(td); tbody.replaceChildren(tr); return; }
    tbody.replaceChildren(...rows.map(row => {
      const tr = document.createElement('tr');
      for (const cell of row.cells) { const td = document.createElement('td'); td.textContent = cell; tr.append(td); }
      if (onPick && Number.isFinite(row.t)) { tr.tabIndex = 0; tr.classList.add('is-pickable'); tr.addEventListener('click', () => onPick(row.t)); tr.addEventListener('keydown', e => { if (e.key === 'Enter') onPick(row.t); }); }
      if (row.included) tr.classList.add('is-included');
      return tr;
    }));
  }
  function renderDiagnostics(frame, history) {
    const cursor = ui.recorded ? frame?.t ?? null : state().selectedTime ?? frame?.t ?? null;
    const tab = ui.tab;
    renderReadout($(`[data-readout="${tab}"]`), readoutRows(tab, frame, i18n));
    if (tab === 'ballistics') {
      const rows = tableRows(frame); const c = frame?.control || {};
      charts.ballistics.setSeries([
        { style: STYLES.table_range, axis: 'left', kind: 'line', points: rows.map(r => [r[1] / 1000, deg(r[0])]) },
        { style: STYLES.table_tof, axis: 'right', kind: 'line', points: rows.map(r => [r[1] / 1000, r[2]]) },
        { style: STYLES.gun_now, axis: 'left', kind: 'points', points: Number.isFinite(c.distance) && Number.isFinite(c.elevation) ? [[c.distance / 1000, deg(c.elevation)]] : [] },
      ]);
    } else if (tab === 'prediction') {
      charts.prediction.setSeries([
        { style: STYLES.tof, axis: 'left', kind: 'line', points: seriesFromFrames(history, f => (f.solution?.ok ? f.solution.tof : null)) },
        { style: STYLES.distance, axis: 'right', kind: 'line', points: seriesFromFrames(history, f => (f.solution?.ok && Number.isFinite(f.solution.distance) ? f.solution.distance / 1000 : null)) },
      ], { cursor });
      rootChart.setSeries(interceptSeries(frame));
    } else if (tab === 'loop') {
      const log = (frame?.control?.log || []).filter(r => Number.isFinite(r?.t) && Number.isFinite(r?.after_error));
      charts.loop.setSeries([
        { style: STYLES.range_error, axis: 'left', kind: 'line', points: seriesFromFrames(history, f => f.sight?.error?.range) },
        { style: STYLES.ack_error, axis: 'left', kind: 'points', points: log.map(r => [r.t, r.after_error]) },
      ], { cursor });
      renderTable($('#blab-acks tbody'), ackRows(frame, i18n).reverse(), t('ack_empty'), 6, time => selectTime(time));
    } else if (tab === 'hits') {
      const shots = (frame?.shots || []).filter(s => s && Number.isFinite(s.salvo_id));
      const salvo = shots.length ? Math.max(...shots.map(s => s.salvo_id)) : null;
      const of = shots.filter(s => s.salvo_id === salvo);
      const pts = status => of.filter(s => s.status === status && Number.isFinite(s.x) && Number.isFinite(s.y)).map(s => [s.x, s.y]);
      const nominal = [...new Map(of.filter(s => Number.isFinite(s.nominal_x) && Number.isFinite(s.nominal_y)).map(s => [`${s.nominal_x},${s.nominal_y}`, [s.nominal_x, s.nominal_y]])).values()];
      if (salvo === null) charts.hits.setTitle('chart.impacts_none'); else charts.hits.setTitle('chart.impacts', { salvo });
      charts.hits.setSeries([
        { style: STYLES.ellipse, axis: 'left', kind: 'line', points: salvoEllipsePoints(frame, salvo) },
        { style: STYLES.hit, axis: 'left', kind: 'points', points: pts('hit') },
        { style: STYLES.miss, axis: 'left', kind: 'points', points: pts('miss') },
        { style: STYLES.nominal, axis: 'left', kind: 'points', points: nominal },
      ]);
      const ellipse = frame?.dispersion?.last_salvo;
      const current = frame?.dispersion?.current;
      const currentText = current?.points?.length ? t('ellipse_current_available') : t('ellipse_current_unavailable', { reason: current?.reason || t('ellipse_no_data') });
      const frozenText = salvoEllipsePoints(frame, salvo).length ? t('ellipse_available', { salvo }) : t('ellipse_unavailable', { reason: ellipse?.salvo_id === salvo && ellipse?.reason ? ellipse.reason : t('ellipse_no_matching') });
      $('#blab-ellipse-status').textContent = `${currentText} ${frozenText}`;
      renderTable($('#blab-salvos tbody'), salvoRows(frame, i18n), t('salvo_empty'), 7);
    }
    if (ui.layers.side) {
      // Python's cached ODE trajectory: rows of [t, ground range, height].
      const curve = frame?.ballistics?.curve;
      sideChart.setTitle('chart.side', { time: fmt.seconds(curve?.t), elevation: fmt.degrees(curve?.elevation, 3) });
      const points = Array.isArray(curve?.points) ? curve.points.filter(p => Array.isArray(p) && p.length >= 3).map(p => [Number.isFinite(p[1]) ? p[1] / 1000 : null, p[2]]) : [];
      sideChart.setSeries([{ style: STYLES.trajectory, axis: 'left', kind: 'line', points }]);
    }
  }

  // ---------------------------------------------------------------- rendering
  function renderTransport(frame) {
    const st = state(); const frames = st.frames || [];
    const range = $('#blab-timeline');
    const first = frames[0]?.t, last = frames[frames.length - 1]?.t;
    const looking = !ui.recorded && st.selectedTime != null;
    if (ui.recorded) { range.disabled = true; }
    else if (Number.isFinite(first) && Number.isFinite(last) && last > first) {
      range.disabled = false; range.min = String(first); range.max = String(last); range.step = 'any';
      if (document.activeElement !== range) range.value = String(looking ? st.selectedTime : last);
    } else range.disabled = true;
    $('#blab-time').textContent = t('time_readout', { t: fmt.clock(frame?.t) });
    $('[data-action="live"]').hidden = !looking;
    const badge = $('#blab-stage-badge');
    badge.hidden = !(ui.recorded || looking);
    badge.textContent = ui.recorded ? t('recorded_badge') : looking ? t('replay_badge', { t: fmt.clock(frame?.t) }) : '';
    badge.dataset.tone = ui.recorded ? 'recorded' : 'replay';
    $('#blab-empty').hidden = !!frame;
  }
  function renderStage(frame) {
    if (ui.view === 'map') {
      if (ui.follow && frame?.target && Number.isFinite(frame.target.x)) ui.viewport = { ...ui.viewport, center: [frame.target.x + ui.followOffset[0], frame.target.y + ui.followOffset[1]] };
      const { ctx, w, h } = fitCanvas(mapCanvas);
      drawMap(ctx, frame, ui.viewport, { width: w, height: h, t, layers: ui.layers, follow: ui.follow });
    } else {
      const { ctx, w, h } = fitCanvas(scopeCanvas);
      const sight = frame?.sight || null;
      // Letterbox to the snapshot's own viewport aspect: scaling only, never re-projection.
      const cw = sight?.camera?.width, ch = sight?.camera?.height_px;
      let ox = 0, oy = 0, dw = w, dh = h;
      if (Number.isFinite(cw) && Number.isFinite(ch) && cw > 0 && ch > 0) { const k = Math.min(w / cw, h / ch); dw = cw * k; dh = ch * k; ox = (w - dw) / 2; oy = (h - dh) / 2; }
      ctx.fillStyle = '#05080e'; ctx.fillRect(0, 0, w, h);
      ctx.save(); ctx.translate(ox, oy);
      drawScope(ctx, sight, { width: dw, height: dh, t, recorded: !!ui.recorded, unavailable: frame && !sight ? t('sight_reason.unavailable') : null, trail: sight ? trail.points(sight) : [], emphasis: ui.emphasis });
      ctx.restore();
      if (sight) trail.push(sight);
      renderReadout($('#blab-scope-readout'), scopeReadoutRows(sight, i18n));
      const hint = $('#blab-scope-note');
      hint.textContent = ui.note ? t('marker_reason', { marker: t('aim_label'), reason: codeText(t, ui.note, 'fire_reason', 'sight_reason', 'reason') }) : ui.aiming !== 'manual' ? t('scope_auto_hint') : '';
    }
    if (!miniCanvas.closest('[hidden]')) {
      const { ctx, w, h } = fitCanvas(miniCanvas);
      const [mw, mh] = mapSize();
      drawMap(ctx, frame, createViewport({ center: [0, 0], span: 60000 }), { width: w, height: h, t, mini: true, layers: ui.layers, mainView: ui.view === 'map' ? ui.viewport : null, mainSize: [mw, mh] });
    }
  }
  function render(now) {
    dirty = false;
    const frame = displayFrame();
    renderStage(frame);
    renderTransport(frame);
    if (!ui.recorded && frame) syncModesFromFrame();
    if (now >= chartsDue) { chartsDue = now + 200; renderDiagnostics(frame, displayHistory()); }
  }

  // ---------------------------------------------------------------- frame loop (display and pacing only)
  function loop(now) {
    requestAnimationFrame(loop);
    const wall = lastWall === null ? 0 : (now - lastWall) / 1000;
    lastWall = now;
    const live = ui.running && session && client && !ui.recorded && state().selectedTime == null;
    if (live) {
      const steps = pacer.request(wall, ui.speed);
      if (!busy && steps >= 1) {
        busy = true;
        pacer.commit(steps);
        const inputs = queue.drain();
        // Frames arrive through the client's onFrame(frame, batch) callback (acceptFrame).
        serial(() => client.advance(steps, inputs))
          .catch(error => {
            if (aborted(error)) return;
            if (error?.sessionStopped) { haltAtLimit(t('session_limit')); return; }   // inputs reached a stopped session
            ui.running = false; updateRunButton(); report(error, { reload: /terminat|dead|worker|prepare the python/i.test(error.message) });
          })
          .finally(() => { busy = false; });
      }
    }
    if (dirty || (ui.recorded && now >= chartsDue)) render(now);
  }
  document.addEventListener('visibilitychange', () => { lastWall = null; if (document.hidden) scopeInput.cancel(); });

  // ---------------------------------------------------------------- messages
  let notifyTimer = 0;
  function notify(text) {
    const node = $('#blab-status-text'); node.textContent = text;
    clearTimeout(notifyTimer); notifyTimer = setTimeout(() => { node.textContent = ''; }, 6000);
  }
  function showError(message, { details = '', reload = false } = {}) {
    const panel = $('#blab-error');
    $('#blab-error-message').textContent = reload ? `${t('python_terminated')} ${message}` : message;
    const box = $('#blab-error-details'); box.hidden = !details; box.querySelector('pre').textContent = details;
    $('[data-action="reload-python"]').hidden = !reload;
    panel.hidden = false;
  }
  function hideError() { $('#blab-error').hidden = true; }

  // ---------------------------------------------------------------- tutorial facade (no client access)
  const tutorialUI = {
    captureWorkspace() {
      // Called when the tutorial actually enters: a Run still awaiting Python is withdrawn, so it can neither start
      // under the tutorial nor after its exit has restored the saved (not running) state.
      life.cancelStart();
      return { view: ui.view, tab: ui.tab, viewport: { ...ui.viewport, center: [...ui.viewport.center] }, follow: ui.follow, followOffset: [...ui.followOffset], layers: { ...ui.layers }, speed: ui.speed, panel: ui.panel };
    },
    restoreWorkspace(ws) {
      if (!ws) return;
      Object.assign(ui, { viewport: ws.viewport, followOffset: ws.followOffset, layers: ws.layers, speed: ws.speed });
      setFollow(ws.follow); setView(ws.view); setTab(ws.tab); setPanel(ws.panel);
      $('#blab-layer-prediction').checked = ws.layers.prediction; $('#blab-layer-preview').checked = ws.layers.preview; $('#blab-layer-side').checked = ws.layers.side;
      $('#blab-side').hidden = !ws.layers.side;
      $('#blab-speed').value = String(ws.speed); $('#blab-speed-out').textContent = t('speed_value', { value: ws.speed.toFixed(1) });
      dirty = true; chartsDue = 0;
    },
    showRecorded(frame, { history = null } = {}) {
      if (!ui.recorded) trail.clear();
      ui.recorded = { frame, history: history || [frame] };
      if (ui.follow && frame?.target) dirty = true;
      dirty = true;
      if (!ui.focusedRecording) { ui.focusedRecording = true; requestAnimationFrame(() => focusTarget()); }
    },
    clearRecorded() { ui.recorded = null; ui.focusedRecording = false; ui.emphasis = null; trail.clear(); dirty = true; chartsDue = 0; },
    setView, setTab: tab => { setTab(tab); setPanel('diagnostics', true); },
    setEmphasis(id) { ui.emphasis = id; dirty = true; },
    /** Tutorial hand-over: the saved example's settings go into the form only. Nothing is sent to Python; a run
     *  starts when the visitor presses Run (no session yet) or Apply and restart (a session already exists). */
    prefillConfig(config) {
      if (!config || typeof config !== 'object') return;
      const pick = (selector, value) => { const node = $(selector); if (node && [...node.options].some(o => o.value === String(value))) node.value = String(value); };
      pick('#blab-scenario', config.scenario); pick('#blab-controller', config.controller);
      if (Number.isSafeInteger(config.seed)) $('#blab-seed').value = String(config.seed);
      $('#blab-dispersion').checked = !!config.dispersion; $('#blab-mouse-jitter').checked = !!config.mouse_jitter; $('#blab-interval-jitter').checked = !!config.interval_jitter;
      if (DELAYS.includes(config.input_delay)) $('#blab-delay').value = String(config.input_delay);
      readConfig();
      notify(t(session ? 'tutorial_example_loaded_apply' : 'tutorial_example_loaded'));
      $(session ? '[data-action="apply"]' : '[data-action="run"]')?.focus({ preventScroll: false });
    },
    setTeachingProgress({ phase, fraction = 0 } = {}) {
      const box = $('#blab-teach');
      box.hidden = phase === 'idle' || !phase;
      box.querySelector('span').style.width = `${Math.round(Math.min(1, Math.max(0, fraction)) * 100)}%`;
      $('#blab-teach-label').textContent = t('teaching_progress', { percent: `${Math.round(fraction * 100)}%` });
    },
  };
  const storage = (() => { try { const s = window.localStorage; s.getItem('__probe__'); return s; } catch { return null; } })();
  let tutorial = null;

  // ---------------------------------------------------------------- narrow layout and resizing
  function setPanel(panel, onlyNarrow = false) {
    if (onlyNarrow && window.innerWidth > 900) return;
    ui.panel = panel; $('#blab-workspace').dataset.activePanel = panel;
    for (const b of $$('[data-panel]')) b.setAttribute('aria-current', String(b.dataset.panel === panel));
    dirty = true; requestAnimationFrame(() => { dirty = true; syncViewport(); });
  }
  function setRightWidth(px) {
    ui.rightWidth = Math.round(Math.min(640, Math.max(300, px)));
    $('#blab-workspace').style.setProperty('--blab-right', `${ui.rightWidth}px`);
    $('#blab-resize').setAttribute('aria-valuenow', String(ui.rightWidth));
    dirty = true; chartsDue = 0;
  }

  // ---------------------------------------------------------------- floating detail (ship / impact), draggable and recoverable
  const detail = $('#blab-detail');
  function showDetail(title, rows) {
    detail.querySelector('h3').textContent = title;
    renderReadout(detail.querySelector('dl'), rows);
    detail.hidden = false; keepDetailVisible();
  }
  function keepDetailVisible() {
    if (detail.hidden) return;
    const r = detail.getBoundingClientRect();
    const left = Math.min(Math.max(8, r.left), window.innerWidth - r.width - 8), top = Math.min(Math.max(8, r.top), window.innerHeight - r.height - 8);
    detail.style.left = `${left}px`; detail.style.top = `${top}px`;
  }
  function mapClick(clientX, clientY) {
    const frame = displayFrame(); if (!frame) return;
    const r = mapCanvas.getBoundingClientRect(); const [w, h] = [r.width, r.height];
    const x = clientX - r.left, y = clientY - r.top;
    const target = frame.target;
    if (target && Number.isFinite(target.x)) {
      const [sx, sy] = toScreen(ui.viewport, target.x, target.y, w, h);
      if (Math.hypot(sx - x, sy - y) < 26) {
        showDetail(t('detail_target', { t: fmt.clock(frame.t) }), [
          { key: 'x', label: 'x', value: fmt.metres(target.x) }, { key: 'y', label: 'y', value: fmt.metres(target.y) },
          { key: 'yaw', label: 'yaw', value: fmt.degrees(target.yaw, 1) }, { key: 'speed', label: t('rd.target_speed'), value: fmt.speed(target.speed) },
          { key: 'throttle', label: t('throttle'), value: fmt.percent(target.throttle, 0) }, { key: 'rudder', label: t('rudder'), value: fmt.signed(target.rudder, 2) },
          { key: 'mode', label: t('rd.target_mode'), value: i18n.status('mode', target.mode) },
        ]);
        return;
      }
    }
    let best = null, gap = 12;
    for (const shot of frame.shots || []) {
      if (!(shot?.status === 'hit' || shot?.status === 'miss') || !Number.isFinite(shot.x)) continue;
      const [sx, sy] = toScreen(ui.viewport, shot.x, shot.y, w, h); const g = Math.hypot(sx - x, sy - y);
      if (g < gap) { gap = g; best = shot; }
    }
    if (best) tutorial?.notify('impact-selected');
    if (best) showDetail(t('detail_shot', { id: best.shot_id, salvo: best.salvo_id }), [
      { key: 'status', label: t('salvo_status'), value: t(`legend.${best.status}`) }, { key: 'x', label: 'x', value: fmt.metres(best.x) }, { key: 'y', label: 'y', value: fmt.metres(best.y) },
      { key: 'nominal', label: t('legend.nominal'), value: `${fmt.metres(best.nominal_x)} · ${fmt.metres(best.nominal_y)}` },
      { key: 'launch', label: t('rd.launch'), value: fmt.seconds(best.launch) }, { key: 'arrival', label: 't', value: fmt.seconds(best.arrival) },
    ]);
  }

  // ---------------------------------------------------------------- wiring
  const homeParam = new URLSearchParams(location.search).get('returnTo');
  const returnURL = homeParam ? safeReturnURL(homeParam, location.href) : null;
  const home = $('#blab-home');
  if (returnURL) { home.href = returnURL; home.dataset.returning = '1'; }

  document.addEventListener('click', event => {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (!action) return;
    if (action === 'usage' || action === 'usage-close') { const open = action === 'usage' && $('#blab-usage').hidden; $('#blab-usage').hidden = !open; $('[data-action="usage"]').setAttribute('aria-expanded', String(open)); }
    else if (action === 'language') { i18n.setLanguage(i18n.lang === 'en' ? 'zh' : 'en'); }
    else if (action === 'tutorial') tutorial?.openMenu();
    else if (action === 'sources') { $('#blab-sources-body').innerHTML = sourcesHTML(i18n.lang, downloads); $('#blab-sources').showModal(); }
    else if (action === 'sources-close') $('#blab-sources').close();
    else if (action === 'run') togglePause();
    else if (action === 'reset' || action === 'apply') resetRun();
    else if (action === 'export') exportRun();
    else if (action === 'cancel') cancelPrepare();
    else if (action === 'live') goLive();
    else if (action === 'fire') fire(fireTrigger.click(), 'button');
    else if (action === 'error-close') hideError();
    else if (action === 'reload-python') reloadPython();
    else if (action === 'detail-close') detail.hidden = true;
  });
  i18n.onChange(lang => {
    store?.set({ language: lang });
    const url = new URL(location.href); url.searchParams.set('lang', lang); history.replaceState(history.state, '', url);
    applyText();
  });
  for (const b of $$('[data-view]')) b.addEventListener('click', () => setView(b.dataset.view));
  for (const b of $$('[data-map]')) b.addEventListener('click', () => mapAction(b.dataset.map));
  for (const b of $$('[data-tab]')) b.addEventListener('click', () => setTab(b.dataset.tab));
  $('[role="tablist"]').addEventListener('keydown', e => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const tabs = Object.keys(charts); const next = tabs[(tabs.indexOf(ui.tab) + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    setTab(next); $(`[data-tab="${next}"]`).focus(); e.preventDefault();
  });
  for (const group of $$('[role="radiogroup"][data-group]')) group.addEventListener('keydown', e => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const items = [...group.querySelectorAll('[role="radio"]')]; const i = items.findIndex(b => b.getAttribute('aria-checked') === 'true');
    const next = items[(i + (e.key === 'ArrowRight' ? 1 : items.length - 1)) % items.length]; next.click(); next.focus(); e.preventDefault();
  });
  for (const b of $$('[data-panel]')) b.addEventListener('click', () => setPanel(b.dataset.panel));
  for (const b of $$('[data-drive]')) b.addEventListener('click', () => setDrive(b.dataset.drive));
  for (const b of $$('[data-aim]')) b.addEventListener('click', () => setGunMode('aim', b.dataset.aim));
  for (const b of $$('[data-firing]')) b.addEventListener('click', () => setGunMode('fire', b.dataset.firing));
  for (const b of $$('[data-rudder]')) b.addEventListener('click', () => { if (!liveInputAllowed()) { blocked(); return; } life.deliberateRudder(); manualInput({ rudder: Number(b.dataset.rudder) }); });
  $('#blab-throttle').addEventListener('input', e => manualInput({ throttle: Number(e.target.value) / 100 }));
  $('#blab-rudder').addEventListener('input', e => { if (!liveInputAllowed()) { blocked(); syncManual(); return; } life.deliberateRudder(); manualInput({ rudder: Number(e.target.value) }); });
  for (const id of ['#blab-dispersion', '#blab-mouse-jitter', '#blab-interval-jitter', '#blab-observations', '#blab-delay']) $(id).addEventListener('change', onOptionChange);
  for (const id of ['#blab-scenario', '#blab-controller']) $(id).addEventListener('change', () => { if (session) resetRun(); });
  $('#blab-seed').addEventListener('change', () => { if (readConfig() && session) resetRun(); });
  $('#blab-follow').addEventListener('change', e => { if (e.target.checked) focusTarget(); else setFollow(false); });
  for (const [id, key] of [['#blab-layer-prediction', 'prediction'], ['#blab-layer-preview', 'preview'], ['#blab-layer-side', 'side']]) $(id).addEventListener('change', e => { ui.layers[key] = e.target.checked; if (key === 'side') $('#blab-side').hidden = !e.target.checked; else tutorial?.notify('layer-toggled'); dirty = true; chartsDue = 0; });
  $('#blab-speed').addEventListener('input', e => { ui.speed = normalizeSpeed(e.target.value); $('#blab-speed-out').textContent = t('speed_value', { value: ui.speed.toFixed(1) }); });
  $('#blab-sensitivity').addEventListener('input', e => { ui.sensitivity = Number(e.target.value); $('#blab-sensitivity-out').textContent = `×${ui.sensitivity.toFixed(2)}`; });
  $('#blab-zoom').addEventListener('input', e => { if (blocked() || !session) return; sendDiscrete({ type: 'sight_zoom', value: Number(e.target.value) }); });
  const timeline = $('#blab-timeline');
  timeline.addEventListener('input', () => selectTime(Number(timeline.value)));
  const fireButton = $('[data-action="fire"]');
  // Space keeps meaning pause when the Fire button has focus; it never activates Fire.
  // A held Enter on the focused button would re-activate it on every repeat; only the first press counts.
  fireButton.addEventListener('keydown', e => {
    if (e.key === ' ') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) togglePause(); }
    else if (e.key === 'Enter' && e.repeat) e.preventDefault();
  });
  fireButton.addEventListener('keyup', e => { if (e.key === ' ') e.preventDefault(); });
  // Target-driving keys (M, W/S, A/D) act only while the sea map or telescope canvas has focus.
  // A rudder held with A/D is tracked separately from the slider/buttons and released on key up,
  // canvas blur or window blur, so a lost key release never leaves the target turning. The restore is sent now when
  // live, otherwise on Live/Run, and stays pending until Python accepts it (createRunLifecycle).
  const releaseKeyRudder = () => {
    const restore = life.releaseKey();
    if (!restore) return;
    manualRevision += 1;
    ui.manual.rudder = restore.rudder; syncManual();   // the deliberate slider value is shown again at once
  };
  const onCanvas = target => target === mapCanvas || target === scopeCanvas;
  document.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest?.('input,select,textarea,[contenteditable="true"],dialog')) return;
    const onButton = !!e.target.closest?.('button,a,summary,[role="radio"],[role="tab"]');
    if (e.key === ' ' && !onButton) { e.preventDefault(); if (!e.repeat) togglePause(); return; }
    if (onButton) return;
    const key = e.key.toLowerCase();
    if (key === 'v' && !e.repeat) { setView(ui.view === 'map' ? 'scope' : 'map'); return; }
    if (!onCanvas(e.target)) return;
    if (key === 'm' && !e.repeat) setDrive(ui.driveMode === 'ai' ? 'manual' : 'ai');
    else if (key === 'w') manualInput({ throttle: ui.manual.throttle + 0.1 });
    else if (key === 's') manualInput({ throttle: ui.manual.throttle - 0.1 });
    else if ((key === 'a' || key === 'd') && !e.repeat && ui.driveMode === 'manual' && !blocked()) manualInput({ rudder: life.pressKey(key === 'a' ? 1 : -1, ui.manual.rudder) });
  });
  document.addEventListener('keyup', e => { const key = e.key.toLowerCase(); if (key === 'a' || key === 'd') releaseKeyRudder(); });
  window.addEventListener('blur', releaseKeyRudder);
  for (const canvas of [mapCanvas, scopeCanvas]) canvas.addEventListener('blur', releaseKeyRudder);

  const scopeInput = createScopeInput(scopeCanvas, {
    getSight: () => (ui.recorded ? null : displayFrame()?.sight),
    getSensitivity: () => ui.sensitivity,
    isEnabled: () => !!session && !tutorialActive() && !ui.recorded && state().selectedTime == null && ui.aiming === 'manual',
    onInput: event => {
      if (event.type === 'sight_zoom') { if (!blocked() && session && !ui.recorded) sendDiscrete(event); return; }
      if (!session || ui.recorded) return;
      queueInput(event);
    },
    onFire: (id, source) => fire(id, source),
  });

  createMapInput(mapCanvas, { getView: () => ui.viewport, setView: view => { ui.viewport = view; dirty = true; }, onUserMove: () => setFollow(false), onFocusTarget: focusTarget });
  let mapPress = null;
  mapCanvas.addEventListener('pointerdown', e => { mapPress = { x: e.clientX, y: e.clientY }; mapCanvas.focus({ preventScroll: true }); });
  mapCanvas.addEventListener('click', e => { if (mapPress && Math.hypot(e.clientX - mapPress.x, e.clientY - mapPress.y) < 4) mapClick(e.clientX, e.clientY); mapPress = null; });
  miniCanvas.addEventListener('click', e => {
    const r = miniCanvas.getBoundingClientRect();
    const center = toWorld(createViewport({ center: [0, 0], span: 60000 }), e.clientX - r.left, e.clientY - r.top, r.width, r.height);
    ui.viewport = { ...ui.viewport, center, span: Math.min(ui.viewport.span, 3500) }; setFollow(false); dirty = true;
  });
  const resize = $('#blab-resize');
  resize.addEventListener('pointerdown', e => {
    e.preventDefault(); resize.setPointerCapture?.(e.pointerId);
    const move = ev => setRightWidth(window.innerWidth - ev.clientX);
    const up = () => { resize.removeEventListener('pointermove', move); resize.removeEventListener('pointerup', up); resize.removeEventListener('pointercancel', up); };
    resize.addEventListener('pointermove', move); resize.addEventListener('pointerup', up); resize.addEventListener('pointercancel', up);
  });
  resize.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') { setRightWidth(ui.rightWidth + 20); e.preventDefault(); } if (e.key === 'ArrowRight') { setRightWidth(ui.rightWidth - 20); e.preventDefault(); } });
  const head = detail.querySelector('header');
  head.addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    const r = detail.getBoundingClientRect(); const dx = e.clientX - r.left, dy = e.clientY - r.top;
    head.setPointerCapture?.(e.pointerId);
    const move = ev => { detail.style.left = `${ev.clientX - dx}px`; detail.style.top = `${ev.clientY - dy}px`; };
    const up = () => { head.removeEventListener('pointermove', move); head.removeEventListener('pointerup', up); head.removeEventListener('pointercancel', up); keepDetailVisible(); };
    head.addEventListener('pointermove', move); head.addEventListener('pointerup', up); head.addEventListener('pointercancel', up);
  });
  window.addEventListener('resize', () => { keepDetailVisible(); dirty = true; chartsDue = 0; requestAnimationFrame(syncViewport); });
  new ResizeObserver(() => { dirty = true; requestAnimationFrame(syncViewport); }).observe($('.blab-stage-view'));
  window.addEventListener('pagehide', () => { try { client?.dispose(); } catch { /* page leaving */ } tutorial?.dispose(); });

  // ---------------------------------------------------------------- source package list (root-owned manifest; optional)
  let downloads = [];
  fetch(new URL('../data/source-manifest.json', import.meta.url)).then(r => (r.ok ? r.json() : null)).then(manifest => {
    const list = Array.isArray(manifest?.downloads) ? manifest.downloads : [];
    downloads = list.filter(d => d && typeof d.href === 'string').map(d => ({ label: d.label, href: d.href, sha256: d.sha256, bytes: d.bytes }));
  }).catch(() => {});

  // ---------------------------------------------------------------- start
  import('./store.js').then(mod => {
    store = mod.createStore({ language: i18n.lang, view: 'map', status: 'idle', tutorial: false });
    store.subscribe?.(() => { dirty = true; });
    tutorial = createTutorial({ store, ui: tutorialUI, recording: null, getLanguage: () => i18n.lang, storage, isLiveRunning: () => (ui.running && session) || life.starting(), pauseLive: pauseRun });
    onStatus({ state: 'idle' });
    tutorial.offer();
  }).catch(error => showError(t('client_missing', { reason: error.message })));
  setView('map'); setTab('ballistics'); setPanel('stage'); setRightWidth(ui.rightWidth); syncSegments(); syncManual();
  $('#blab-speed-out').textContent = t('speed_value', { value: '1.0' });
  $('#blab-sensitivity-out').textContent = '×1.00';
  applyText();
  document.getElementById('blab-app').dataset.ready = 'true';
  requestAnimationFrame(loop);
  if (reduceMotion?.matches) document.documentElement.dataset.reducedMotion = 'true';
}

if (typeof document !== 'undefined' && document.getElementById('blab-app')) boot();
