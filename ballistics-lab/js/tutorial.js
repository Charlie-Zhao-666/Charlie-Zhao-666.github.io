/* Ballistics lab · tutorial (2026-11-19, Claude).
   Interface (handoff task 5): createTutorial({store, ui, recording, getLanguage, ...}) -> {offer, start, next, back,
   skip, dispose, ...}. Contract:
   - Read-only. The tutorial plays the author's saved recording (data/tutorial-recording.json, format
     ballistics-tutorial/1) and the shared step text (data/tutorial-steps.json, byte-identical with the desktop).
     It has no route to the Python client: it never prepares, configures, advances, fires or sets inputs, and it
     never writes live frames into the store. Recorded frames are shown through ui.showRecorded only.
   - A missing or invalid recording is reported with its reason; nothing is computed instead.
   - Entering saves store.saveUI() and ui.captureWorkspace(); leaving restores both. A live run blocks entry with
     an explicit choice ("Pause and start tutorial"); the tutorial never pauses or cancels silently.
   - "Run" in the tutorial plays a labelled teaching animation (ui.setTeachingProgress), never the real progress.
   - One click advances at most one step. Clicks on controls, drags, double clicks and clicks captured on an
     earlier step never advance. Language changes re-render the same step.
   - Progress is stored under its own key, ballistics.tutorial.v1. Without storage the first-visit offer appears
     once per page session.
   2026-11-22 (Claude): steps wait for Play, check questions, display-only actions, saved-value evidence, resume and
   the example-settings hand-over; see the core and DOM notes below. Still no route to Python. */

import { translate, statusText, fmt } from './i18n.js';

export const STORAGE_KEY = 'ballistics.tutorial.v1';
const RECORDING_FORMAT = 'ballistics-tutorial/1';
const LEVELS = ['basic', 'advanced'];
const PLAY_MS = 50;
const DEMO_MS = 2400;
const DEMO_TICK_MS = 60;
let sessionOffered = false;
/** Test hook: forget that the offer was shown in this page session. */
export function resetSessionOfferForTests() { sessionOffered = false; }

const finite = value => typeof value === 'number' && Number.isFinite(value);
const recordObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function validFrames(frames) {
  if (!Array.isArray(frames) || frames.length < 1 || frames.length > 6000) return false;
  let previous = -Infinity;
  for (const frame of frames) {
    if (!recordObject(frame) || !finite(frame.t) || frame.t < 0 || frame.t > 600 || frame.t < previous
      || !Number.isSafeInteger(frame.step) || frame.step < 0 || frame.step > 36000
      || ['target', 'solution', 'control', 'stats', 'salvos'].some(key => !recordObject(frame[key]))
      || ['path', 'observations', 'prediction', 'shots'].some(key => !Array.isArray(frame[key]))
      || (frame.sight != null && !recordObject(frame.sight))) return false;
    previous = frame.t;
  }
  return true;
}

// ------------------------------------------------------------------ recording helpers (pure)
export function validateRecording(data) {
  if (!data || typeof data !== 'object' || data.format !== RECORDING_FORMAT) return { recording: null, reason: 'wrong_format' };
  if (!Array.isArray(data.frames) || !data.frames.length) return { recording: null, reason: 'no_frames' };
  const bad = { recording: null, reason: 'bad_frame' };
  if (!validFrames(data.frames) || !recordObject(data.config) || !Array.isArray(data.chapters) || !recordObject(data.branches)) return bad;
  if (data.chapters.some(chapter => !recordObject(chapter) || typeof chapter.id !== 'string' || !chapter.id
    || !finite(chapter.start) || !finite(chapter.end) || chapter.start < 0 || chapter.end < chapter.start || chapter.end > 600)) return bad;
  if (Object.values(data.branches).some(branch => !recordObject(branch) || !validFrames(branch.frames))) return bad;
  return { recording: data, reason: null };
}

/** Downloads and validates a recording; never falls back to computing one. */
export async function fetchRecording(url) {
  let response;
  try { response = await fetch(url, { cache: 'no-cache' }); } catch { return { recording: null, reason: 'unreadable' }; }
  if (response.status === 404) return { recording: null, reason: 'missing' };
  if (!response.ok) return { recording: null, reason: 'unreadable' };
  let data;
  try { data = await response.json(); } catch { return { recording: null, reason: 'invalid_json' }; }
  return validateRecording(data);
}

export function frameAt(frames, t) {
  if (!frames?.length) return null;
  let lo = 0, hi = frames.length - 1, found = 0;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (frames[mid].t <= t) { found = mid; lo = mid + 1; } else hi = mid - 1; }
  return frames[found];
}
const indexAt = (frames, t) => { const f = frameAt(frames, t); return f ? frames.indexOf(f) : -1; };

export function chapterWindow(recording, id) {
  const frames = recording.frames;
  const chapter = (recording.chapters || []).find(c => c && c.id === id);
  if (chapter && finite(chapter.start) && finite(chapter.end) && chapter.start <= chapter.end) return { start: chapter.start, end: chapter.end, found: true };
  return { start: frames[0].t, end: frames[frames.length - 1].t, found: false };
}

export function branchFrames(recording, name) {
  const frames = recording?.branches?.[name]?.frames;
  if (!validFrames(frames)) return null;
  return frames;
}

const pickText = (step, field, lang, platform = 'web') => {
  const override = step?.[platform]?.[field];
  const value = override && override.en && override.zh ? override : step?.[field];
  return value ? value[lang] ?? value.en : null;
};

function loadProgress(storage) {
  try {
    const value = JSON.parse(storage?.getItem(STORAGE_KEY) || 'null');
    if (value && value.v === 1) return { ...value, seen: value.seen && typeof value.seen === 'object' ? value.seen : {} };
  } catch { /* storage unavailable or corrupt */ }
  return { v: 1, seen: {}, basicDone: false, advancedDone: false, skipped: false, last: null };
}

// ------------------------------------------------------------------ core (no DOM)
// 2026-11-22 revision, after the site's other labs: steps open on a saved frame and wait for Play (no automatic
// playback stealing reading time); "play" windows may come from a saved branch and run at a step rate; a check
// question gives specific feedback and lights the chosen mark; an action step (SPH/white-dwarf style) advances by
// page click only after its real, display-only action; evidence lines quote saved frames verbatim; the offer resumes
// from the last step (N-body style); the basics end can load the example's settings into the form.
const EVIDENCE_EPS = 1e-6;
export function createTutorialCore({ steps, store, ui, view, loadRecording, storage = null, getLanguage = () => 'en', isLiveRunning = () => false, pauseLive = () => {}, schedule = (ms, fn) => setTimeout(fn, ms), cancelSchedule = id => clearTimeout(id), reducedMotion = () => false }) {
  const lang = () => (getLanguage() === 'zh' ? 'zh' : 'en');
  const t = (key, vars) => translate(lang(), key, vars);
  const code = (group, value) => statusText(lang(), group, value);
  let progress = loadProgress(storage);
  const save = () => { try { storage?.setItem(STORAGE_KEY, JSON.stringify(progress)); } catch { /* storage unavailable */ } };
  let s = null;            // active session
  let pending = null;      // start() awaiting the recording
  let disposed = false;

  const stepsFor = level => steps?.steps?.[level] || [];
  const current = () => (s ? s.steps[s.index] : null);
  const stop = () => { if (s?.timer != null) cancelSchedule(s.timer); if (s) s.timer = null; };
  const seconds = value => `${value.toFixed(2)} s`;
  const branchLabel = name => t(`tutorial_branch_${name}`);

  function showAt(frames, time, label = 'recorded') {
    const index = indexAt(frames, time);
    if (index < 0) return;
    ui.showRecorded(frames[index], { history: frames.slice(0, index + 1), label });
  }

  /** Saved values for the step, formatted only (never recomputed). */
  function evidenceLines(step) {
    const lines = [];
    const ev = step.evidence;
    if (ev) {
      const frames = ev.branch ? branchFrames(s.recording, ev.branch) : s.recording.frames;
      for (const time of frames ? ev.times || [] : []) {
        const frame = frameAt(frames, time + EVIDENCE_EPS);
        if (!frame) continue;
        if (ev.kind === 'phases') lines.push(t('tutorial_phase_line', { t: seconds(frame.t), phase: code('phase', frame.sight?.correction?.phase) }));
        else if (ev.kind === 'rates') {
          const st = frame.stats || {};
          lines.push(t('tutorial_rates_line', { t: seconds(frame.t), hits: st.hits ?? '—', fired: st.total_fired ?? '—', inflight: st.inflight ?? '—',
            absolute: fmt.percent(st.absolute_hit_rate), relative: fmt.percent(st.relative_hit_rate), salvos: st.relative_salvos_included ?? '—' }));
        }
      }
      if (!frames) lines.push(t('tutorial_branch_missing', { branch: branchLabel(ev.branch) }));
      for (const name of ev.final || []) {
        const last = branchFrames(s.recording, name)?.at(-1)?.stats;
        if (last) lines.push(t('tutorial_rates_final', { branch: branchLabel(name), absolute: fmt.percent(last.absolute_hit_rate), relative: fmt.percent(last.relative_hit_rate) }));
      }
    }
    if (step.compare === 'manual') {
      for (const name of ['hit', 'miss']) {
        const branch = s.recording.branches?.[name];
        if (branch && Number.isSafeInteger(branch.manual_hits) && Number.isSafeInteger(branch.manual_rounds)) lines.push(t('tutorial_compare_manual', { branch: branchLabel(name), hits: branch.manual_hits, rounds: branch.manual_rounds }));
      }
    }
    return lines;
  }

  function render() {
    if (!s || disposed) return;
    const step = current();
    const l = lang();
    if (s.finished) {
      view.render({ kind: 'finish', title: t('tutorial_title'), text: t(s.level === 'basic' ? 'tutorial_done_basic' : 'tutorial_done_advanced'), disclaimer: steps.disclaimer[l], feedback: '', target: null,
        actions: s.level === 'basic'
          ? [{ label: t('tutorial_continue_advanced'), primary: true, run: () => jump('advanced') }, { label: t('tutorial_load_example'), run: loadExample }, { label: t('tutorial_exit'), run: exit }]
          : [{ label: t('tutorial_load_example'), run: loadExample }, { label: t('tutorial_finish'), primary: true, run: exit }] });
      return;
    }
    const chapters = Object.fromEntries((steps.chapters?.[s.level] || []).map(c => [c.id, c.title[l]]));
    const extra = [];
    const config = s.recording.config || {};
    if (step.show_config) extra.push(t('tutorial_saved_config', { scenario: code('scenario', config.scenario), seed: config.seed ?? '—', controller: code('controller', config.controller) }));
    if (step.show_solution && s.play) {
      const frame = frameAt(s.play.frames, s.play.start);
      const sol = frame?.solution || {};
      extra.push(sol.ok && finite(sol.launch) && finite(sol.tof)
        ? t('tutorial_saved_solution', { t: `${frame.t.toFixed(1)} s`, launch: `${sol.launch.toFixed(1)} s`, tof: `${sol.tof.toFixed(2)} s` })
        : t('tutorial_saved_solution_none', { t: `${frame?.t?.toFixed(1) ?? '—'} s`, reason: code('reason', sol.reason) }));
    }
    const q = step.question;
    const pendingAction = !!step.action && !s.actionDone;
    const last = s.index === s.steps.length - 1;
    view.render({
      kind: 'step', id: step.id, target: step.web?.target || step.target || null, view: step.view || null,
      title: pickText(step, 'title', l), text: pickText(step, 'text', l), details: step.details ? pickText(step, 'details', l) : null,
      count: t('tutorial_count', { level: t(s.level === 'basic' ? 'tutorial_basic' : 'tutorial_advanced'), chapter: chapters[step.chapter] || '', index: s.index + 1, total: s.steps.length }),
      disclaimer: steps.disclaimer[l], feedback: s.feedback, extra,
      evidence: evidenceLines(step), evidenceLabel: t('tutorial_evidence_label'),
      question: q ? { label: t('tutorial_question_label'), prompt: q.prompt[l] ?? q.prompt.en, answered: s.answer != null,
        choices: q.choices.map(c => ({ id: c.id, label: c.text[l] ?? c.text.en, picked: s.answer === c.id, correct: s.answer == null ? null : c.id === q.answer ? true : s.answer === c.id ? false : null })) } : null,
      tryHint: pendingAction ? t(`tutorial_try_${step.action}`) : null, actionDone: !!step.action && s.actionDone,
      branches: (step.branches || []).map(name => ({ name, label: branchLabel(name), active: s.branch === name })),
      highlight: (step.highlight || []).map(id => ({ id, label: t(`legend.${id === 'target' ? 'intercept' : id}`), active: s.emphasis === id })),
      demo: step.demo === 'run', demoProgress: s.demo, demoLabel: s.demo == null ? null : t('teaching_progress', { percent: `${Math.round(s.demo * 100)}%` }),
      hasPlayback: !!s.play && s.play.end > s.play.start, playing: s.playing, canBack: s.index > 0, last,
      nextLabel: pendingAction ? t('tutorial_skip_try') : t(last ? 'tutorial_finish' : 'tutorial_next'),
      clickHint: t(pendingAction ? 'tutorial_click_hint_action' : 'tutorial_click_hint'),
    });
  }

  function complete() { s.actionDone = true; s.feedback = t('tutorial_action_done'); }
  /** A saved salvo was watched to the end (the manual-fire step's action). */
  function played() { if (s.branch && current()?.action === 'salvo-played' && !s.actionDone) complete(); }
  function tick() {
    if (!s) return;
    s.timer = null;
    const play = s.play;
    if (!s.playing || !play) return;
    showAt(play.frames, play.t, s.branch ? 'branch' : 'recorded');
    if (play.t >= play.end) { s.playing = false; played(); render(); return; }
    play.t = Math.min(play.end, play.t + (PLAY_MS / 1000) * (play.rate || 1));
    s.timer = schedule(PLAY_MS, tick);
  }
  function startPlayback() {
    if (!s?.play) return;
    if (s.play.t >= s.play.end) s.play.t = s.play.start;
    if (reducedMotion() || s.play.end <= s.play.start) { s.playing = false; s.play.t = s.play.end; showAt(s.play.frames, s.play.end, s.branch ? 'branch' : 'recorded'); played(); render(); return; }
    s.playing = true; render(); tick();
  }

  function enter() {
    stop();
    const step = current();
    Object.assign(s, { feedback: '', branch: null, emphasis: null, demo: null, playing: false, finished: false, answer: null, actionDone: !step.action });
    ui.setTeachingProgress?.({ phase: 'idle', fraction: 0 });
    ui.setEmphasis?.(null);
    if (step.view === 'map' || step.view === 'scope') ui.setView(step.view);
    if (step.target?.startsWith('tab_')) ui.setTab?.(step.target.slice(4));
    else if (step.target === 'stats') ui.setTab?.('hits');
    progress.seen[step.id] = true; progress.last = { level: s.level, id: step.id }; save();
    if (step.play) {
      const frames = step.play.branch ? branchFrames(s.recording, step.play.branch) : s.recording.frames;
      if (!frames) {
        s.play = null; s.feedback = t('tutorial_branch_missing', { branch: branchLabel(step.play.branch) });
        showAt(s.recording.frames, s.recording.frames[0].t); render(); return;
      }
      s.branch = step.play.branch || null;
      s.play = { frames, t: step.play.start, start: step.play.start, end: step.play.end, rate: step.play.rate || 1 };
      showAt(frames, step.play.start, s.branch ? 'branch' : 'recorded');
      render();
      return;
    }
    if (step.window) {
      const w = chapterWindow(s.recording, step.window);
      if (!w.found) s.feedback = t('tutorial_window_missing', { chapter: step.window });
      s.play = { frames: s.recording.frames, t: w.start, start: w.start, end: w.end, rate: 1 };
      showAt(s.play.frames, w.start);
      render();
      return;
    }
    if (!s.play) { s.play = null; showAt(s.recording.frames, s.recording.frames[0].t); }
    render();
  }

  async function start(level = 'basic', stepId = null) {
    if (disposed) return;
    level = LEVELS.includes(level) ? level : 'basic';
    if (s) { jump(level, stepId); return; }
    if (!stepsFor('basic').length) { view.notice(t('tutorial_unavailable_title'), t('tutorial_unavailable_body', { reason: code('tutorial_reason', 'steps_missing') })); return; }
    if (isLiveRunning()) {
      view.notice(t('tutorial_running_title'), t('tutorial_running_body'), [
        { label: t('tutorial_pause_and_start'), primary: true, run: () => { pauseLive(); start(level, stepId); } },
        { label: t('tutorial_cancel'), run: null },
      ]);
      return;
    }
    const token = pending = {};
    view.render({ kind: 'loading', title: t('tutorial_title'), text: t('tutorial_loading'), disclaimer: steps.disclaimer[lang()], target: null });
    let result;
    try { result = await loadRecording(); } catch { result = { recording: null, reason: 'unreadable' }; }
    if (pending !== token || disposed) return;
    pending = null;
    if (!result?.recording) {
      view.notice(t('tutorial_unavailable_title'), t('tutorial_unavailable_body', { reason: code('tutorial_reason', result?.reason || 'missing') }));
      return;
    }
    const saved = store.saveUI();
    const workspace = ui.captureWorkspace();
    store.set({ tutorial: true });
    const list = stepsFor(level);
    const index = stepId ? Math.max(0, list.findIndex(step => step.id === stepId || step.chapter === stepId)) : 0;
    s = { level, steps: list, index, recording: result.recording, saved, workspace, timer: null, play: null, playing: false, feedback: '', branch: null, emphasis: null, demo: null, finished: false, answer: null, actionDone: true };
    progress.skipped = false; save();
    enter();
  }

  function jump(level, stepId = null) {
    if (!s) return;
    if (LEVELS.includes(level) && level !== s.level) { s.level = level; s.steps = stepsFor(level); s.play = null; }
    s.index = stepId ? Math.max(0, s.steps.findIndex(step => step.id === stepId || step.chapter === stepId)) : 0;
    enter();
  }
  function next() {
    if (!s || s.finished) return;
    if (s.index < s.steps.length - 1) { s.index += 1; enter(); return; }
    stop(); s.playing = false; s.finished = true;
    progress[s.level === 'basic' ? 'basicDone' : 'advancedDone'] = true; save();
    render();
  }
  function back() { if (s && s.index > 0) { s.index -= 1; enter(); } }

  function exit() {
    pending = null;
    if (!s) { view.hide(); return; }
    stop();
    const { saved, workspace } = s;
    s = null;
    ui.setTeachingProgress?.({ phase: 'idle', fraction: 0 });
    ui.setEmphasis?.(null);
    ui.clearRecorded();
    store.set({ tutorial: false });
    // Pending live work may answer while the saved tutorial is displayed. Restore the user's presentation,
    // keeping those authoritative frames; an older UI snapshot must not erase the live session's history.
    const live = store.getState();
    const restored = Array.isArray(live.frames) ? { ...saved, frames: live.frames,
      frame: saved.selectedTime == null ? live.frames.at(-1) || null
        : [...live.frames].reverse().find(frame => frame.t <= saved.selectedTime) || null } : saved;
    store.restoreUI(restored);
    ui.restoreWorkspace(workspace);
    view.hide();
    save();
  }
  /** Hand-over: put the saved example's settings in the form. Nothing runs until the visitor presses Run. */
  function loadExample() {
    const config = s?.recording?.config ? { ...s.recording.config } : null;
    exit();
    if (config) ui.prefillConfig?.(config);   // the page says which button (Run, or Apply and restart) uses them
  }

  function offer() {
    if (disposed || s || pending || sessionOffered) return false;
    sessionOffered = true;
    if (progress.skipped || progress.basicDone) return false;
    const last = progress.last;
    const resume = last && LEVELS.includes(last.level) && !progress[`${last.level}Done`] && stepsFor(last.level).some(step => step.id === last.id) ? last : null;
    const actions = resume
      ? [{ label: t('tutorial_resume'), primary: true, run: () => start(resume.level, resume.id) }, { label: t('tutorial_offer_start'), run: () => start('basic') }, { label: t('tutorial_offer_explore'), run: skip }]
      : [{ label: t('tutorial_offer_start'), primary: true, run: () => start('basic') }, { label: t('tutorial_offer_explore'), run: skip }, { label: t('tutorial_offer_advanced'), run: () => start('advanced') }];
    view.render({ kind: 'offer', title: t('tutorial_offer_title'), text: t('tutorial_offer_body'), disclaimer: steps?.disclaimer?.[lang()] || '', target: null, actions });
    return true;
  }
  function skip() { progress.skipped = true; save(); if (!s) view.hide(); }

  function handlePageClick({ stepId, interactive, moved, detail }) {
    if (!s || s.finished || interactive || moved || (detail ?? 1) > 1) return;
    if (stepId !== current()?.id) return;
    if (current()?.action && !s.actionDone) return;   // an untried action is never skipped by a stray click
    next();
  }

  function showBranch(name) {
    if (!s) return;
    stop();
    const frames = branchFrames(s.recording, name);
    const label = branchLabel(name);
    if (!frames) { s.branch = null; s.playing = false; s.feedback = t('tutorial_branch_missing', { branch: label }); render(); return; }
    s.branch = name; s.feedback = t('tutorial_branch_shown', { branch: label });
    // Branches of one step share its time window (hit/miss, hit/miss rates); otherwise the whole branch plays.
    const window = current()?.play;
    const inside = window && window.start >= frames[0].t && window.end <= frames[frames.length - 1].t + EVIDENCE_EPS;
    s.play = inside ? { frames, t: window.start, start: window.start, end: window.end, rate: window.rate || 1 }
      : { frames, t: frames[0].t, start: frames[0].t, end: frames[frames.length - 1].t, rate: 1 };
    startPlayback();
  }
  function emphasize(id) { if (!s) return; s.emphasis = s.emphasis === id ? null : id; ui.setEmphasis?.(s.emphasis); render(); }
  function answer(id) {
    const q = current()?.question;
    const choice = q?.choices.find(c => c.id === id);
    if (!s || s.finished || !choice) return;
    s.answer = id;
    s.feedback = `${t(id === q.answer ? 'tutorial_correct' : 'tutorial_not_quite')} ${q.explain[lang()] ?? q.explain.en}`;
    if (choice.emphasis) { s.emphasis = choice.emphasis; ui.setEmphasis?.(choice.emphasis); }
    render();
  }
  /** A real display-only action happened on the page (layer switch, impact opened, ...). */
  function notify(token) {
    const step = current();
    if (!s || s.finished || !step?.action || step.action !== token || s.actionDone) return false;
    complete(); render();
    return true;
  }
  function togglePlayback() {
    if (!s?.play) return;
    if (s.playing) { stop(); s.playing = false; render(); return; }
    startPlayback();
  }
  /** Teaching animation only: labelled progress, then the saved trajectory. Never a real run. */
  function demoRun() {
    if (!s || s.demo != null) return Promise.resolve();
    stop(); s.playing = false; s.demo = 0;
    ui.setTeachingProgress?.({ phase: 'running', fraction: 0 });
    render();
    const finish = () => {
      if (!s || s.demo == null) return;
      s.demo = null;
      ui.setTeachingProgress?.({ phase: 'done', fraction: 1 });
      if (s.play) { s.play.t = s.play.start; startPlayback(); } else render();
    };
    if (reducedMotion()) { finish(); return Promise.resolve(); }
    return new Promise(resolve => {
      const step = () => {
        if (!s || s.demo == null) { resolve(); return; }
        s.demo = Math.min(1, s.demo + DEMO_TICK_MS / DEMO_MS);
        ui.setTeachingProgress?.({ phase: 'running', fraction: s.demo });
        if (s.demo >= 1) { finish(); resolve(); return; }
        render(); s.timer = schedule(DEMO_TICK_MS, step);
      };
      s.timer = schedule(DEMO_TICK_MS, step);
    });
  }

  return {
    offer, start, next, back, skip, exit, jump, handlePageClick, showBranch, emphasize, answer, notify, togglePlayback, demoRun,
    refresh: () => { if (s) render(); },
    state: () => ({ active: !!s, level: s?.level ?? null, index: s?.index ?? -1, stepId: current()?.id ?? null, finished: !!s?.finished, playing: !!s?.playing, loading: !!pending, actionDone: !!s?.actionDone }),
    progress: () => ({ ...progress }),
    resetProgress() { progress = { v: 1, seen: {}, basicDone: false, advancedDone: false, skipped: false, last: null }; save(); },
    dispose() { disposed = true; if (s) exit(); },
  };
}

// ------------------------------------------------------------------ DOM layer (spotlight ring + coach card)
// 2026-11-22: the card is a labelled, non-modal region (the highlighted control stays usable); focus moves to it only
// when the step changes; the highlighted control is described by the card text; placement runs on step change,
// resize and scroll instead of every animation frame; under 700 px the card becomes a bottom sheet.
export const TARGETS = {
  stage: '#blab-stage', map: '#blab-map', scope: '#blab-scope', scenario: '[data-field="scenario"]', seed: '[data-field="seed"]',
  run: '[data-action="run"]', drive: '#blab-drive', gun: '#blab-gun', fire: '[data-action="fire"]', view: '#blab-view-toggle',
  transport: '#blab-transport', speed: '[data-field="speed"]', timeline: '#blab-timeline', minimap: '#blab-minimap',
  diagnostics: '#blab-diagnostics', tab_ballistics: '[data-tab="ballistics"]', tab_prediction: '[data-tab="prediction"]',
  tab_loop: '[data-tab="loop"]', tab_hits: '[data-tab="hits"]', stats: '[data-tab="hits"]', sources: '[data-action="sources"]', usage: '[data-action="usage"]',
  layers: '#blab-layers',
};
const INTERACTIVE = 'button,a,input,select,textarea,label,summary,canvas,dialog,[role="slider"],[role="tab"],[role="radio"],[contenteditable="true"],.blab-tut-card,.blab-error';
const SHEET_BELOW = 700;

function el(tag, className, text) { const node = document.createElement(tag); if (className) node.className = className; if (text != null) node.textContent = text; return node; }
function button(text, onClick, className = 'blab-btn') { const b = el('button', className, text); b.type = 'button'; b.addEventListener('click', onClick); return b; }

export function createTutorial({ store, ui, recording, getLanguage = () => 'en', steps = null, storage = null, isLiveRunning = () => false, pauseLive = () => {}, root = document.body }) {
  const reduceQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const layer = el('div', 'blab-spot-layer'); layer.hidden = true;
  const ring = el('div', 'blab-spot-ring'); ring.setAttribute('aria-hidden', 'true');
  const card = el('section', 'blab-tut-card'); card.setAttribute('role', 'region'); card.tabIndex = -1;
  layer.append(ring, card); root.append(layer);
  let model = null, placing = 0, settleTimer = 0, pressed = null, advanceTimer = 0, painted = null, described = null;
  let collapsed = false;   // narrow sheet only: the visitor can fold the card to its title and buttons to see the stage
  let stepsData = steps, stepsPromise = null;
  const t = (key, vars) => translate(getLanguage() === 'zh' ? 'zh' : 'en', key, vars);

  const view = {
    render(next) { model = next; paint(); },
    notice(title, body, actions = []) { model = { kind: 'notice', title, text: body, actions: actions.length ? actions : [{ label: t('detail_close'), primary: true, run: null }], target: null }; paint(); },
    hide() { model = null; painted = null; layer.hidden = true; card.replaceChildren(); undescribe(); cancelPlace(); },
  };
  const loadRecording = typeof recording === 'function' ? recording : () => fetchRecording(recording || new URL('../data/tutorial-recording.json', import.meta.url));
  let core = createTutorialCore({ steps: stepsData, store, ui, view, loadRecording, storage, getLanguage, isLiveRunning, pauseLive, reducedMotion: () => !!reduceQuery?.matches });
  async function ensureSteps() {
    if (stepsData) return stepsData;
    stepsPromise ||= fetch(new URL('../data/tutorial-steps.json', import.meta.url)).then(r => (r.ok ? r.json() : null)).catch(() => null);
    stepsData = await stepsPromise;
    if (!stepsData) { stepsPromise = null; return null; }
    core.dispose();
    core = createTutorialCore({ steps: stepsData, store, ui, view, loadRecording, storage, getLanguage, isLiveRunning, pauseLive, reducedMotion: () => !!reduceQuery?.matches });
    return stepsData;
  }

  function paint() {
    if (!model) return;
    const identity = `${model.kind}:${model.id || model.title || ''}`;
    const stepChanged = identity !== painted;
    painted = identity;
    const hadFocus = card.contains(document.activeElement) ? document.activeElement?.dataset?.tutFocus || null : null;
    card.replaceChildren();
    card.classList.toggle('is-wide', model.kind === 'step' && !!(model.details || model.question || model.evidence?.length));
    card.classList.toggle('is-collapsed', collapsed && model.kind === 'step');
    if (model.count) {
      const head = el('div', 'blab-tut-head'); head.append(el('span', null, model.count));
      const fold = button(t(collapsed ? 'tutorial_expand' : 'tutorial_collapse'), () => { collapsed = !collapsed; paint(); }, 'blab-btn blab-tut-collapse');
      fold.dataset.tutFocus = 'collapse'; fold.setAttribute('aria-expanded', String(!collapsed)); head.append(fold);
      card.append(head);
    }
    const title = el('h2', 'blab-tut-title', model.title || ''); title.id = 'blab-tut-title'; card.append(title);
    card.setAttribute('aria-labelledby', 'blab-tut-title');
    if (model.text) { const text = el('p', 'blab-tut-text', model.text); text.id = 'blab-tut-text'; card.append(text); }
    for (const line of model.extra || []) card.append(el('p', 'blab-tut-evidence', line));
    if (model.evidence?.length) {
      const box = el('div', 'blab-tut-evidence-box');
      box.append(el('span', 'blab-tut-badge', model.evidenceLabel));
      const list = el('ul'); for (const line of model.evidence) list.append(el('li', null, line)); box.append(list);
      card.append(box);
    }
    if (model.tryHint) card.append(el('p', 'blab-tut-try', model.tryHint));
    else if (model.actionDone) card.append(el('p', 'blab-tut-try is-done', `✓ ${t('tutorial_action_done')}`));
    const tools = el('div', 'blab-tut-tools');
    const tool = (text, onClick, className, key) => { const b = button(text, onClick, className); b.dataset.tutFocus = key; tools.append(b); return b; };
    for (const item of model.highlight || []) { const b = tool(item.label, () => core.emphasize(item.id), `blab-btn blab-chip${item.active ? ' is-active' : ''}`, `mark-${item.id}`); b.setAttribute('aria-pressed', String(item.active)); }
    for (const item of model.branches || []) tool(item.label, () => core.showBranch(item.name), `blab-btn${item.active ? ' blab-btn-primary' : ''}`, `branch-${item.name}`);
    if (model.demo) tool(t('tutorial_demo_run'), () => core.demoRun(), 'blab-btn blab-btn-primary', 'demo');
    if (model.hasPlayback) tool(t(model.playing ? 'tutorial_pause_playback' : 'tutorial_play'), () => core.togglePlayback(), 'blab-btn', 'play');
    if (tools.childElementCount) card.append(tools);
    if (model.question) {
      const q = model.question;
      const box = el('fieldset', 'blab-tut-question');
      box.append(el('legend', null, `${q.label} · ${q.prompt}`));
      for (const choice of q.choices) {
        const b = button(choice.label, () => core.answer(choice.id), `blab-btn blab-tut-choice${choice.correct === true ? ' is-correct' : choice.correct === false ? ' is-wrong' : ''}`);
        b.dataset.tutFocus = `choice-${choice.id}`; b.setAttribute('aria-pressed', String(!!choice.picked));
        box.append(b);
      }
      card.append(box);
    }
    if (model.details) { const d = el('details', 'blab-tut-details'); d.append(el('summary', null, t('tutorial_details')), el('p', null, model.details)); card.append(d); }
    if (model.demoLabel) { const bar = el('div', 'blab-teach-meter'); const fill = el('span'); fill.style.width = `${Math.round((model.demoProgress || 0) * 100)}%`; bar.append(fill); card.append(bar, el('p', 'blab-teach-label', model.demoLabel)); }
    const feedback = el('p', 'blab-tut-feedback', model.feedback || ''); feedback.setAttribute('role', 'status'); feedback.setAttribute('aria-live', 'polite'); card.append(feedback);
    if (model.disclaimer) card.append(el('p', 'blab-tut-disclaimer', model.disclaimer));
    const nav = el('div', 'blab-tut-actions');
    if (model.kind === 'step') {
      const back = button(t('tutorial_back'), () => core.back()); back.disabled = !model.canBack; back.dataset.tutFocus = 'back';
      const next = button(model.nextLabel || t(model.last ? 'tutorial_finish' : 'tutorial_next'), () => core.next(), `blab-btn${model.tryHint ? '' : ' blab-btn-primary'}`); next.dataset.tutFocus = 'next';
      nav.append(back, next, button(t('tutorial_chapters'), openMenu), button(t('tutorial_exit'), () => core.exit()));
    } else {
      for (const action of model.actions || []) nav.append(button(action.label, () => { if (model?.kind !== 'step') view.hide(); action.run?.(); }, `blab-btn${action.primary ? ' blab-btn-primary' : ''}`));
    }
    if (nav.childElementCount) card.append(nav);
    if (model.kind === 'step' && model.clickHint) card.append(el('p', 'blab-tut-click-hint', model.clickHint));
    layer.hidden = false;
    describe();
    // Keyboard users keep their place on re-renders (an answer, Play); the card takes focus only for a new step.
    if (hadFocus) card.querySelector(`[data-tut-focus="${hadFocus}"]`)?.focus({ preventScroll: true });
    else if (stepChanged || !card.contains(document.activeElement)) card.focus({ preventScroll: true });
    if (stepChanged) revealTarget();
    queuePlace(true);
  }

  function targetNode() {
    const selector = model?.target && TARGETS[model.target];
    const node = selector ? document.querySelector(selector) : null;
    if (!node || !node.isConnected) return null;
    const rect = node.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 ? { node, rect } : null;
  }
  /** The highlighted control is described by the card text, so a screen reader hears why it is highlighted. */
  function describe() {
    const node = model?.kind === 'step' ? targetNode()?.node : null;
    if (described?.node === node) return;
    undescribe();
    if (!node) return;
    const before = node.getAttribute('aria-describedby');
    described = { node, before };
    node.setAttribute('aria-describedby', [before, 'blab-tut-text'].filter(Boolean).join(' '));
  }
  function undescribe() {
    if (!described) return;
    if (described.before === null) described.node.removeAttribute('aria-describedby'); else described.node.setAttribute('aria-describedby', described.before);
    described = null;
  }
  function revealTarget() {
    const found = targetNode();
    if (!found) return;
    const { rect } = found, vh = window.innerHeight;
    if (rect.bottom < 0 || rect.top > vh) found.node.scrollIntoView?.({ block: 'center', behavior: reduceQuery?.matches ? 'instant' : 'smooth' });
  }
  function place() {
    placing = 0;
    if (!model) return;
    const found = targetNode();
    const vw = window.innerWidth, vh = window.innerHeight, gap = 12, pad = 6;
    if (found) {
      const r = found.rect;
      Object.assign(ring.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + 2 * pad}px`, height: `${r.height + 2 * pad}px` });
      ring.hidden = false;
    } else ring.hidden = true;
    const sheet = vw < SHEET_BELOW;
    card.classList.toggle('is-sheet', sheet);
    if (sheet) { card.style.left = ''; card.style.top = ''; return; }
    const cw = card.offsetWidth || 380, ch = card.offsetHeight || 220;
    let left = (vw - cw) / 2, top = Math.max(12, (vh - ch) / 2);
    if (found) {
      const r = found.rect;
      const room = { right: vw - r.right, left: r.left, below: vh - r.bottom, above: r.top };
      if (room.right >= cw + gap) { left = r.right + gap; top = r.top + r.height / 2 - ch / 2; }
      else if (room.left >= cw + gap) { left = r.left - cw - gap; top = r.top + r.height / 2 - ch / 2; }
      else if (room.below >= ch + gap) { left = r.left + r.width / 2 - cw / 2; top = r.bottom + gap; }
      else if (room.above >= ch + gap) { left = r.left + r.width / 2 - cw / 2; top = r.top - ch - gap; }
      else { left = vw - cw - 16; top = vh - ch - 16; }
    }
    card.style.left = `${Math.round(Math.max(8, Math.min(vw - cw - 8, left)))}px`;
    card.style.top = `${Math.round(Math.max(8, Math.min(vh - ch - 8, top)))}px`;
  }
  /** One layout read per change, plus one more after the page settles (view switches, panels, smooth scroll). */
  function queuePlace(settle = false) {
    if (!placing && model && !document.hidden) placing = requestAnimationFrame(place);
    if (settle) { clearTimeout(settleTimer); settleTimer = setTimeout(() => queuePlace(), 320); }
  }
  function cancelPlace() { if (placing) cancelAnimationFrame(placing); placing = 0; clearTimeout(settleTimer); }
  const onLayout = () => queuePlace();
  window.addEventListener('resize', onLayout);
  document.addEventListener('scroll', onLayout, { capture: true, passive: true });
  const onVisibility = () => { if (!document.hidden) queuePlace(); };
  document.addEventListener('visibilitychange', onVisibility);

  card.addEventListener('keydown', event => {
    if (!model) return;
    const typing = event.target.matches?.('input,textarea,select,[contenteditable="true"]');
    if (event.key === 'Escape') { event.preventDefault(); if (model.kind === 'step' || model.kind === 'finish') core.exit(); else view.hide(); }
    else if (!typing && model.kind === 'step' && event.key === 'ArrowRight') { event.preventDefault(); core.next(); }
    else if (!typing && model.kind === 'step' && event.key === 'ArrowLeft') { event.preventDefault(); core.back(); }
  });

  // Click on empty space advances one step. The step is captured at press time; the advance runs after the
  // page's own handlers, and only if that same step is still showing.
  const onPointerDown = event => { pressed = model?.kind === 'step' ? { id: event.pointerId, x: event.clientX, y: event.clientY, stepId: core.state().stepId, moved: false } : null; };
  const onPointerMove = event => { if (pressed && event.pointerId === pressed.id && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > 6) pressed.moved = true; };
  const onPointerCancel = () => { if (pressed) pressed.moved = true; };
  const onClick = event => {
    if (!pressed || !event.isTrusted || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) { pressed = null; return; }
    const info = { stepId: pressed.stepId, moved: pressed.moved, detail: event.detail, interactive: !!event.target.closest?.(INTERACTIVE) || !!document.querySelector('dialog[open]') };
    pressed = null;
    clearTimeout(advanceTimer);
    advanceTimer = setTimeout(() => { advanceTimer = 0; if (!event.defaultPrevented) core.handlePageClick(info); }, 0);
  };
  document.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('pointermove', onPointerMove, true);
  document.addEventListener('pointercancel', onPointerCancel, true);
  document.addEventListener('click', onClick, true);

  let menu = null;
  async function openMenu() {
    const data = await ensureSteps();
    menu?.close();
    const dialog = menu = el('dialog', 'blab-dialog blab-tut-menu');
    const head = el('header', 'blab-dialog-head'); head.append(el('h2', null, t('tutorial_title')), button(t('detail_close'), () => dialog.close()));
    const body = el('div', 'blab-dialog-body');
    body.append(el('p', 'blab-muted', t('tutorial_menu_intro')));
    if (!data) body.append(el('p', 'blab-error-text', t('tutorial_unavailable_body', { reason: statusText(getLanguage(), 'tutorial_reason', 'steps_missing') })));
    else {
      const progress = core.progress();
      const row = el('div', 'blab-tut-actions');
      row.append(button(t('tutorial_offer_start'), () => { dialog.close(); core.start('basic'); }, 'blab-btn blab-btn-primary'), button(t('tutorial_offer_advanced'), () => { dialog.close(); core.start('advanced'); }));
      if (core.state().active) row.append(button(t('tutorial_exit'), () => { dialog.close(); core.exit(); }));
      body.append(row);
      const lang = getLanguage() === 'zh' ? 'zh' : 'en';
      for (const level of LEVELS) {
        const section = el('section', 'blab-tut-menu-list'); section.append(el('h3', null, t(level === 'basic' ? 'tutorial_basic' : 'tutorial_advanced')));
        const list = el('ul');
        for (const chapter of data.chapters?.[level] || []) {
          const seen = (data.steps[level] || []).filter(step => step.chapter === chapter.id).every(step => progress.seen[step.id]);
          const li = el('li'); li.append(button(`${chapter.title[lang]}${seen ? ` ${t('tutorial_seen')}` : ''}`, () => { dialog.close(); core.start(level, chapter.id); }, 'blab-tut-chapter-link')); list.append(li);
        }
        section.append(list); body.append(section);
      }
      body.append(button(t('tutorial_menu_reset'), () => { core.resetProgress(); dialog.close(); openMenu(); }));
    }
    dialog.append(head, body);
    dialog.addEventListener('close', () => { dialog.remove(); if (menu === dialog) menu = null; }, { once: true });
    document.body.append(dialog); dialog.showModal();
  }

  return {
    async offer() { if (await ensureSteps()) return core.offer(); return false; },
    async start(level = 'basic', stepId = null) { if (!(await ensureSteps())) { view.notice(t('tutorial_unavailable_title'), t('tutorial_unavailable_body', { reason: statusText(getLanguage(), 'tutorial_reason', 'steps_missing') })); return; } return core.start(level, stepId); },
    next: () => core.next(), back: () => core.back(), skip: () => core.skip(), exit: () => core.exit(),
    /** A real display-only action on the page (layer switch, impact opened); advances an action step's check. */
    notify: token => core.notify(token),
    openMenu, isActive: () => core.state().active,
    refresh() { core.refresh(); if (model && model.kind !== 'step' && model.kind !== 'finish') paint(); },
    dispose() {
      core.dispose(); view.hide(); clearTimeout(advanceTimer); menu?.close();
      window.removeEventListener('resize', onLayout);
      document.removeEventListener('scroll', onLayout, { capture: true });
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('pointermove', onPointerMove, true);
      document.removeEventListener('pointercancel', onPointerCancel, true);
      document.removeEventListener('click', onClick, true);
      layer.remove();
    },
  };
}
