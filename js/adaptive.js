/**
 * Browser port of the original acceleration_ratio and work_step controllers.
 * Source: N body simulation - 加速度交互版.py (2026-10-28).
 * work_step deliberately uses trial-end acceleration / accepted-start velocity.
 * It is NOT work_step_align or either experimental endpoint-symmetric variant.
 * Encounter probes are disposable: only accepted steps modify the caller's state.
 */
import { createState, step, diagnostics } from './physics.js?v=20261108audit2';

const EPS = Number.EPSILON;
export const WORK_STEP_DEFAULTS = Object.freeze({ factor: 1.1, maxPower: 300, threshold: .01 });
const TINY = 2.2250738585072014e-308;
const norm = v => Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
const peakAcceleration = a => Math.max(...a.map(v => Math.hypot(Math.hypot(v[0], v[1]), v[2])));
const copyVectors = a => a.map(v => [...v]);
const acceleration = (s, softening) => diagnostics(s, softening).perBody.map((b, i) => b.force.map(f => f / s.masses[i]));

// Lab.py select_work_acceleration, predicted v2: accepted history only.
export function predictWorkAcceleration(current, previous, previousH, h) {
  if (!previous || !(previousH > 0)) return copyVectors(current);
  const ratio = .5 * h / previousH;
  return current.map((a,i) => a.map((x,d) => x + ratio * (x - previous[i][d])));
}

// The protection ceiling is the entry dt. Failed trials never earn/spend credits.
export function createWorkRecoveryBudget(entryLevel) {
  let shrink = 0, recovered = 0;
  return {
    canGrow(level) { return level > entryLevel; },
    commit(previous, accepted) {
      if (previous !== entryLevel + shrink - recovered || accepted < entryLevel) throw new RangeError('Protected recovery exceeded its accepted entry-level budget.');
      shrink += Math.max(0, accepted - previous); recovered += Math.max(0, previous - accepted);
    },
    get credits() { return shrink - recovered; },
    record() { return { recovery_policy:'accepted_shrink_credit_v1', recovery_entry_level:entryLevel,
      accepted_shrink_levels:shrink, accepted_recovery_levels:recovered, recovery_credit_remaining:shrink-recovered }; },
  };
}

function requirePositive(value, name) {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(`${name} must be finite and positive.`);
  return value;
}

function powerBand(numerator, denominator, factor, maxPower) {
  if (numerator === 0 || denominator === 0) return 0;
  const ratio = numerator / denominator;
  if (ratio <= factor) return 0;
  let low = 1, high = maxPower;
  while (low < high) {
    const mid = Math.floor((low + high + 1) / 2);
    if (ratio >= factor ** mid) low = mid;
    else high = mid - 1;
  }
  return low;
}

function windowAt(time, a) {
  const magnitude = peakAcceleration(a);
  return { startTime: time, peakTime: time, reference: magnitude, peak: magnitude, descended: false };
}

function observeWindow(window, time, a) {
  const value = peakAcceleration(a);
  const tolerance = 64 * EPS * Math.max(window.peak, window.reference, TINY);
  if (value > window.peak + tolerance) {
    window.peak = value; window.peakTime = time; window.descended = false;
  } else if (value < window.peak - tolerance) window.descended = true;
  return window.descended && value <= window.reference + tolerance;
}

function chooseAcceleration(c, a, time) {
  const current = a.map(norm), uninitialized = c.scales.map(x => x === 0);
  const maximum = Math.max(...current);
  if (maximum > 0) uninitialized.forEach((missing, i) => {
    if (missing) c.references[i] = c.scales[i] = maximum;
  });
  const oldLevel = c.level;
  current.forEach((value, i) => {
    if (!(value > 0 && c.references[i] > 0) || uninitialized[i]) return;
    const previous = c.levels[i];
    const increase = powerBand(value, c.references[i], c.factor, c.maxPower);
    c.levels[i] = increase ? Math.min(c.maxPower, previous + increase)
      : Math.max(0, previous - powerBand(c.references[i], value, c.factor, c.maxPower));
    if (c.levels[i] !== previous) c.references[i] = c.scales[i] * c.factor ** c.levels[i];
  });
  c.level = Math.max(...c.levels);
  c.lastEvent = c.level !== oldLevel ? { time, previousLevel: oldLevel, level: c.level, kind: 'acceleration-band' } : null;
  return c.baseDt / c.factor ** c.level;
}

function workIndicators(c, finalAcceleration, initialVelocity, h) {
  return finalAcceleration.map((a, i) => {
    const v = initialVelocity[i], weight = c.masses[i] / c.energyScale;
    const power = Math.abs(a[0] * v[0] + a[1] * v[1] + a[2] * v[2]) * weight;
    const squared = a[0] * a[0] + a[1] * a[1] + a[2] * a[2];
    const q = (power + .5 * squared * weight * h) * h;
    if (!Number.isFinite(q)) throw new RangeError('The displacement-work indicator became non-finite.');
    return q;
  });
}

function trial(c, start, h) {
  if (!(h > 0) || start.time + h <= start.time) throw new RangeError('Adaptive dt is below floating-point time resolution.');
  const state = createState(start);
  step(state, h, c.method, c.softening);
  return { state, acceleration: acceleration(state, c.softening) };
}

function publicProbe(c) {
  if (!c.activeProbe && !c.probeLock) return null;
  const e = c.activeProbe || c.probeLock.event;
  return { ...e, phase: c.activeProbe ? 'probe' : 'replay' };
}

function result(c, accepted = false, dt = 0, extra = {}) {
  return {
    accepted, dt, ratio: accepted ? dt / c.baseDt : 0, level: c.level,
    nominalDt: c.baseDt / c.factor ** c.level,
    lastAcceptedDt: c.lastDt, lastAcceptedRatio: c.lastDt / c.baseDt,
    phase: c.phase, time: c.time, indicator: c.indicator,
    overThreshold: c.overThreshold, probe: publicProbe(c), ...extra,
  };
}

function clip(c, time, proposal, roundoff = true) {
  const remaining = c.endTime - time;
  const tolerance = roundoff ? 8 * EPS * Math.max(c.endTime, c.baseDt) : 0;
  return proposal >= remaining - tolerance ? { h: remaining, time: c.endTime } : { h: proposal, time: time + proposal };
}

function accept(c, state, attempt, h, time, q = null) {
  // Copy only an accepted phase-space state; probe/trial buffers stay private.
  state.positions = attempt.state.positions; state.velocities = attempt.state.velocities; state.time = time;
  c.previousMagnitude = peakAcceleration(c.currentAcceleration);
  c.previousAcceleration = c.currentAcceleration;
  c.currentAcceleration = attempt.acceleration; c.time = time; c.lastDt = h;
  c.indicator = q; c.overThreshold = q !== null && q > c.threshold;
  c.stats.acceptedSteps++;
  if (c.overThreshold) c.stats.overThresholdSteps++;
  if (c.probeLock) {
    const { tracker, event } = c.probeLock;
    const exited = observeWindow(tracker, time, attempt.acceleration);
    const reachedEnd = time >= event.probeEndTime;
    if ((exited && reachedEnd) || time === c.endTime) {
      Object.assign(event, { replayEndTime: time, replayPeakTime: tracker.peakTime, replayPeakAcceleration: tracker.peak,
        replayCompleted: exited && reachedEnd, replaySteps: c.stats.acceptedSteps - event.entryAcceptedSteps });
      c.lastProbe = { ...event }; c.probeLock = null;
    }
  }
  c.phase = c.probeLock ? 'replay' : 'step';
  return result(c, true, h);
}

function* evolve(c, state) {
  while (state.time < c.endTime) {
    c.lastEvent = null;
    if (c.mode === 'acceleration_ratio') {
      const proposal = chooseAcceleration(c, c.currentAcceleration, state.time);
      const clipped = clip(c, state.time, proposal);
      c.stats.trialEvaluations++;
      const attempt = trial(c, state, clipped.h);
      yield accept(c, state, attempt, clipped.h, clipped.time);
      continue;
    }

    const checkpoint = createState(state), initialVelocity = copyVectors(state.velocities);
    const previousLevel = c.level, failedLevels = new Set();
    let clipped = clip(c, state.time, c.baseDt / c.factor ** c.level);
    while (true) {
      c.stats.trialEvaluations++;
      const attempt = trial(c, checkpoint, clipped.h);
      const chosen = c.variant === 'predicted' ? predictWorkAcceleration(c.currentAcceleration, c.previousAcceleration, c.lastDt, clipped.h) : attempt.acceleration;
      const indicators = workIndicators(c, chosen, initialVelocity, clipped.h);
      const q = Math.max(...indicators);
      let action = null;
      if (q > c.threshold) {
        if (c.level < c.maxPower) { failedLevels.add(c.level); action = 'shrink'; }
      } else if (q < c.threshold / c.factor && c.level > 0 && c.probeLock && (c.variant !== 'predicted' || !c.probeLock.recoveryBudget.canGrow(c.level))) {
        c.stats.blockedProbeGrowth++;
      } else if (q < c.threshold / c.factor && c.level > 0) {
        const enlarged = Math.min(c.baseDt / c.factor ** (c.level - 1), c.endTime - state.time);
        if (failedLevels.has(c.level - 1)) c.stats.blockedRecovery++;
        else if (enlarged > clipped.h) action = 'grow';
      }

      if (action) {
        c.stats.discardedTrials++;
        c.level += action === 'shrink' ? 1 : -1;
        if (action === 'shrink') c.stats.shrinkTrials++; else c.stats.growTrials++;
        c.lastEvent = { kind: action, time: state.time, level: c.level, indicator: q };
        clipped = clip(c, state.time, c.baseDt / c.factor ** c.level, false);
        c.phase = c.probeLock ? 'replay' : 'step';
        yield result(c, false, 0, { retry: action, trialIndicator: q });
        continue;
      }

      if (c.preprobe && !c.probeLock && c.level < previousLevel) {
        const entry = peakAcceleration(c.currentAcceleration), previous = c.previousMagnitude ?? entry;
        const candidate = peakAcceleration(attempt.acceleration);
        const tolerance = 64 * EPS * Math.max(entry, previous, TINY);
        if (entry > previous + tolerance || candidate > entry + tolerance) {
          // Discard the recovery trial, then follow a disposable coarse trajectory.
          c.stats.discardedTrials++;
          const probeState = createState(checkpoint), tracker = windowAt(state.time, c.currentAcceleration);
          let probeAcceleration = c.currentAcceleration, priorProbeAcceleration = c.previousAcceleration, priorProbeH = c.lastDt;
          const probeH = clipped.h;
          const event = { startTime: state.time, probeEndTime: state.time, probePeakTime: state.time,
            probePeakAcceleration: tracker.peak, entryAcceleration: entry, probeSteps: 0,
            probeTrialEvaluations: 0, probeOverThresholdSteps: 0, probePeakQ: 0,
            status: 'probing', replayLevel: previousLevel, replayMaxDt: c.baseDt / c.factor ** previousLevel,
            replayCompleted: false, entryAcceptedSteps: c.stats.acceptedSteps };
          c.activeProbe = event; c.phase = 'probe';
          yield result(c, false, 0, { retry: 'probe-replay', trialIndicator: q });
          while (probeState.time < c.endTime) {
            const h = Math.min(probeH, c.endTime - probeState.time);
            if (!(h > 0) || probeState.time + h <= probeState.time) throw new RangeError('Pre-probe dt is below floating-point time resolution.');
            event.probeTrialEvaluations++; c.stats.probeEvaluations++; c.stats.trialEvaluations++;
            let probeAttempt, probeQ;
            try {
              probeAttempt = trial(c, probeState, h);
              const chosenProbe = c.variant === 'predicted' ? predictWorkAcceleration(probeAcceleration, priorProbeAcceleration, priorProbeH, h) : probeAttempt.acceleration;
              probeQ = Math.max(...workIndicators(c, chosenProbe, probeState.velocities, h));
            } catch (error) {
              if (!/non-finite|nonfinite|collision|coincident|encounter/i.test(error.message)) throw error;
              event.status = 'numerical_failure_replay_required';
              yield result(c);
              break;
            }
            probeState.positions = probeAttempt.state.positions; probeState.velocities = probeAttempt.state.velocities;
            probeState.time = Math.min(probeState.time + h, c.endTime);
            priorProbeAcceleration = probeAcceleration; probeAcceleration = probeAttempt.acceleration; priorProbeH = h;
            event.probeSteps++; event.probeEndTime = probeState.time;
            if (probeQ > c.threshold) event.probeOverThresholdSteps++;
            event.probePeakQ = Math.max(event.probePeakQ, probeQ);
            const complete = observeWindow(tracker, probeState.time, probeAttempt.acceleration);
            event.probePeakTime = tracker.peakTime; event.probePeakAcceleration = tracker.peak;
            if (complete) event.status = 'peak_and_return';
            else if (probeState.time === c.endTime) event.status = 'end_time_before_exit';
            yield result(c);
            if (complete) break;
          }
          if (event.status === 'probing') event.status = 'end_time_before_exit';
          c.stats.probeWindows++;
          c.probeEvents.push(event);
          if (c.probeEvents.length > 256) { c.probeEvents.shift(); c.stats.archivedProbeEvents++; }
          c.activeProbe = null;
          c.probeLock = { event, tracker: windowAt(state.time, c.currentAcceleration) };
          if(c.variant === 'predicted') { c.probeLock.recoveryBudget = createWorkRecoveryBudget(previousLevel); Object.assign(event,c.probeLock.recoveryBudget.record()); }
          c.level = previousLevel; c.phase = 'replay';
          clipped = clip(c, state.time, c.baseDt / c.factor ** c.level, false);
          continue;
        }
      }

      if (c.level !== previousLevel) c.lastEvent = { kind: 'work-band', time: state.time, previousLevel, level: c.level, dt: clipped.h };
      if(c.variant === 'predicted' && c.probeLock) {
        c.probeLock.recoveryBudget.commit(previousLevel,c.level);
        Object.assign(c.probeLock.event,c.probeLock.recoveryBudget.record());
        if(c.level < previousLevel)c.stats.protectedRecoveries++;
      }
      yield accept(c, state, attempt, clipped.h, clipped.time, q);
      break;
    }
  }
  c.phase = 'done';
  return result(c, false, 0, { done: true });
}

/**
 * endTime is the full physical run horizon, never a changing frame target.
 * Work defaults use a fine ladder: N=1.1, K=300, threshold=.01; preprobe is enabled.
 * Acceleration defaults match the source: N=2, K=7, persistent per-body scales.
 */
export function createAdaptiveController(initialState, options = {}) {
  const mode = options.mode ?? 'acceleration_ratio';
  if (!['acceleration_ratio', 'work_step'].includes(mode)) throw new RangeError(`Unsupported adaptive mode: ${mode}`);
  const variant = options.variant ?? 'endpoint';
  if (!['endpoint','predicted'].includes(variant)) throw new RangeError('Work variant must be endpoint or predicted.');
  const baseDt = requirePositive(options.baseDt, 'baseDt');
  const factor = options.factor ?? (mode === 'work_step' ? WORK_STEP_DEFAULTS.factor : 2);
  if (!Number.isFinite(factor) || factor <= 1) throw new RangeError('Adaptive factor must be finite and greater than one.');
  const maxPower = options.maxPower ?? (mode === 'work_step' ? WORK_STEP_DEFAULTS.maxPower : 7);
  const maxAllowed = mode === 'work_step' ? 10000 : 64;
  if (!Number.isInteger(maxPower) || maxPower < 1 || maxPower > maxAllowed || !(baseDt / factor ** maxPower > 0)) throw new RangeError(`maxPower must be an integer from 1 to ${maxAllowed} with a representable minimum dt.`);
  const method = options.method ?? 'rk4';
  if (!['rk4', 'kdk', 'taylor45'].includes(method)) throw new RangeError('Adaptive integration supports rk4, kdk or taylor45.');
  if (options.preprobe !== undefined && typeof options.preprobe !== 'boolean') throw new TypeError('preprobe must be boolean.');
  const state = createState(initialState), softening = options.softening ?? 0;
  const initialDiagnostics = diagnostics(state, softening);
  const energyScale = initialDiagnostics.kinetic + Math.abs(initialDiagnostics.potential);
  if (mode === 'work_step') requirePositive(energyScale, 'Initial energy scale');
  const currentAcceleration = acceleration(state, softening);
  const scales = currentAcceleration.map(norm), maximum = Math.max(...scales);
  if (maximum > 0) scales.forEach((value, i) => { if (value === 0) scales[i] = maximum; });
  const endTime = options.endTime ?? null;
  if (endTime !== null && (!Number.isFinite(endTime) || endTime < state.time)) throw new RangeError('endTime must be finite and at or after the initial time.');
  return {
    mode, variant, method, softening, baseDt, factor, maxPower, threshold: requirePositive(options.threshold ?? WORK_STEP_DEFAULTS.threshold, 'Work threshold'),
    preprobe: mode === 'work_step' && options.preprobe !== false, energyScale, masses: [...state.masses], endTime,
    time: state.time, currentAcceleration, previousAcceleration:null, previousMagnitude: null, scales, references: [...scales], levels: scales.map(() => 0),
    level: 0, lastDt: 0, indicator: null, overThreshold: false, phase: 'step', lastEvent: null,
    activeProbe: null, probeLock: null, probeEvents: [], lastProbe: null, iterator: null, boundState: null, error: null,
    stats: { acceptedSteps: 0, trialEvaluations: 0, discardedTrials: 0, shrinkTrials: 0, growTrials: 0,
      blockedRecovery: 0, blockedProbeGrowth: 0, probeEvaluations: 0, probeWindows: 0, overThresholdSteps: 0, archivedProbeEvents: 0, protectedRecoveries:0 },
  };
}

/**
 * At most workBudget trial/probe integrations, at most one accepted physical step.
 * accepted=false is a resumable preparation state: do not add dt to a display clock.
 * Changing a run/config/state requires a new controller; limitTime cannot change.
 */
export function advanceAdaptive(controller, state, { limitTime, workBudget = 32 } = {}) {
  const c = controller;
  if (c.error) throw c.error;
  if (!Number.isInteger(workBudget) || workBudget < 1 || workBudget > 4096) throw new RangeError('workBudget must be an integer from 1 to 4096.');
  if (limitTime !== undefined) {
    if (!Number.isFinite(limitTime) || limitTime < c.time) throw new RangeError('limitTime must be a finite physical end time.');
    if (c.endTime !== null && c.endTime !== limitTime) throw new RangeError('The physical horizon cannot change during an adaptive run.');
    c.endTime = limitTime;
  }
  if (c.endTime === null) throw new RangeError('Specify the full endTime or limitTime before advancing an adaptive run.');
  if (state.time !== c.time) throw new RangeError('The state time changed outside this adaptive controller. Create a new controller.');
  if (c.boundState && c.boundState !== state) throw new RangeError('An adaptive controller is bound to one physical state object.');
  if (!c.iterator) { c.boundState = state; c.iterator = evolve(c, state); }
  if (c.phase === 'done') return result(c, false, 0, { done: true, operations: 0 });
  for (let operations = 1; operations <= workBudget; operations++) {
    let next;
    try { next = c.iterator.next(); }
    catch (error) { c.phase = 'error'; c.error = error; throw error; }
    if (next.done || next.value.accepted) return { ...next.value, operations, done: Boolean(next.done) };
    if (operations === workBudget) return { ...next.value, operations, done: false };
  }
}
