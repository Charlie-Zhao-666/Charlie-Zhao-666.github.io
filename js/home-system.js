import { G, createState, step, diagnostics } from './physics.js';

/**
 * A seeded, spatial three-body display model; this is not a periodic orbit.
 * Positions stay fixed for the photograph-to-mesh transition. Only the initial
 * velocities vary. Equal masses keep these exact anchors in the COM frame.
 *
 * Strong Plummer softening is intentional. Each pair potential is bounded below
 * by -G mi mj / epsilon. E below the lowest possible isolated binary energy
 * prevents dissociation in the exact conservative model. This statement does
 * not promise permanent accuracy for a floating-point numerical integration.
 */
export const HOME_SYSTEM = Object.freeze({
  // Equilateral XY anchors, circumradius .85, side length sqrt(3) * .85.
  // This fixes only the initial geometry, not the later trajectory's shape.
  positions: Object.freeze([
    Object.freeze([-Math.sqrt(3) * .85 / 2, .85 / 2, 0]),
    Object.freeze([0, -.85, 0]),
    Object.freeze([Math.sqrt(3) * .85 / 2, .85 / 2, 0]),
  ]),
  softening: .65,
  dt: .004,
  duration: 48,
  method: 'rk4',
  frameStride: 10,
  diagnosticStride: 5,
  maxRadius: 2.4,
  maxRelativeEnergyError: 1e-7,
  maxAttempts: 4,
});

const copyVectors = vectors => vectors.map(v => [...v]);

function normalizeSeed(seed) {
  if (seed === undefined) {
    if (globalThis.crypto?.getRandomValues) {
      return globalThis.crypto.getRandomValues(new Uint32Array(1))[0];
    }
    return Math.floor(Math.random() * 4294967296) >>> 0;
  }
  if (typeof seed === 'number' && Number.isSafeInteger(seed)) return seed >>> 0;
  if (typeof seed === 'string') {
    // FNV-1a makes named seeds convenient without relying on browser state.
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i++) hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
    return hash >>> 0;
  }
  throw new TypeError('A home-system seed must be a safe integer or a string.');
}

function randomFromSeed(seed) {
  // Mulberry32: deterministic reproducibility, not cryptographic randomness.
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6D2B79F5) | 0;
    let mixed = Math.imul(value ^ value >>> 15, value | 1);
    mixed = mixed + Math.imul(mixed ^ mixed >>> 7, mixed | 61) ^ mixed;
    return ((mixed ^ mixed >>> 14) >>> 0) / 4294967296;
  };
}

function initialOrbit(seed, attempt) {
  const random = randomFromSeed((seed + Math.imul(attempt, 0x9E3779B9)) >>> 0);
  const zA = .10 + .08 * random();
  const zB = .04 + .05 * random();
  const sign = random() < .5 ? -1 : 1;
  const order = [0, 1, 2];
  for (let i = 2; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const z = [zA, zB, -zA - zB];
  const velocities = Array.from({ length: 3 }, () => [0, 0, 0]);
  for (let i = 0; i < 3; i++) {
    velocities[order[i]] = [(random() - .5) * .03, (random() - .5) * .03, sign * z[i]];
  }
  // Small in-plane components remove artificial symmetries, while the normal
  // component remains dominant for every body. Subtract only the velocity COM.
  for (let axis = 0; axis < 2; axis++) {
    const mean = velocities.reduce((sum, v) => sum + v[axis], 0) / 3;
    velocities.forEach(v => { v[axis] -= mean; });
  }
  // Enforce total momentum to rounding precision without changing the anchors.
  for (let axis = 0; axis < 3; axis++) velocities[2][axis] = -velocities[0][axis] - velocities[1][axis];

  return {
    id: `home-spatial-${seed}`,
    name: 'Softened spatial three-body system',
    nameZh: '软化引力三维三体系统',
    N: 3,
    positions: copyVectors(HOME_SYSTEM.positions),
    velocities,
    masses: [1, 1, 1],
    time: 0,
    dt: HOME_SYSTEM.dt,
    duration: HOME_SYSTEM.duration,
    period: null,
    periodic: false,
    method: HOME_SYSTEM.method,
    softening: HOME_SYSTEM.softening,
    seed,
    units: 'Dimensionless: G = 1; each mass = 1',
  };
}

function inspectTrajectory(orbit) {
  const { dt, duration, method, softening, frameStride, diagnosticStride } = HOME_SYSTEM;
  const state = createState(orbit);
  const initial = diagnostics(state, softening);
  const maxPairStrength = Math.max(
    G * state.masses[0] * state.masses[1],
    G * state.masses[0] * state.masses[2],
    G * state.masses[1] * state.masses[2],
  );
  const dissociationThreshold = -maxPairStrength / softening;
  const energyGap = dissociationThreshold - initial.total;
  const frames = [];
  const steps = Math.round(duration / dt);
  let maxRadius = 0;
  let maxAbsZ = 0;
  let minSeparation = Infinity;
  let maxAbsoluteEnergyError = 0;
  let maxMomentumNorm = Math.hypot(...initial.momentum);
  let maxCenterOfMassNorm = 0;
  let finalEnergy = initial.total;
  let completedSteps = 0;
  let error = null;

  function checkGeometry() {
    const center = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      maxRadius = Math.max(maxRadius, Math.hypot(...state.positions[i]));
      maxAbsZ = Math.max(maxAbsZ, Math.abs(state.positions[i][2]));
      for (let axis = 0; axis < 3; axis++) center[axis] += state.positions[i][axis] / 3;
      for (let j = i + 1; j < 3; j++) {
        minSeparation = Math.min(minSeparation, Math.hypot(...state.positions[i].map((x, k) => x - state.positions[j][k])));
      }
    }
    maxCenterOfMassNorm = Math.max(maxCenterOfMassNorm, Math.hypot(...center));
  }

  function capture() {
    frames.push({ time: state.time, positions: copyVectors(state.positions), velocities: copyVectors(state.velocities) });
  }

  checkGeometry();
  capture();
  if (!(energyGap > .25)) error = 'The initial state did not meet the required softened-energy margin.';
  try {
    for (let i = 1; i <= steps && !error; i++) {
      step(state, dt, method, softening);
      completedSteps = i;
      // Correct clock accumulation only; never recenter or modify phase space.
      state.time = i * dt;
      checkGeometry();
      if (i % diagnosticStride === 0 || i === steps) {
        const current = diagnostics(state, softening);
        finalEnergy = current.total;
        maxAbsoluteEnergyError = Math.max(maxAbsoluteEnergyError, Math.abs(current.total - initial.total));
        maxMomentumNorm = Math.max(maxMomentumNorm, Math.hypot(...current.momentum));
        if (maxAbsoluteEnergyError / Math.abs(initial.total) > HOME_SYSTEM.maxRelativeEnergyError) {
          error = 'The finite-time energy-error tolerance was exceeded.';
        }
      }
      if (maxRadius > HOME_SYSTEM.maxRadius) error = 'The candidate exceeded the finite-time display radius.';
      if (i % frameStride === 0 || i === steps) capture();
    }
  } catch (cause) {
    error = cause instanceof Error ? cause.message : String(cause);
  }

  const energyMarginAfterObservedError = energyGap - maxAbsoluteEnergyError;
  const validation = {
    passed: !error && completedSteps === steps && energyMarginAfterObservedError > 0,
    error,
    duration, dt, method, steps: completedSteps,
    frameStride, diagnosticStride,
    initialEnergy: initial.total,
    finalEnergy,
    initialKineticEnergy: initial.kinetic,
    initialPotentialEnergy: initial.potential,
    maxAbsoluteEnergyError,
    maxRelativeEnergyError: maxAbsoluteEnergyError / Math.abs(initial.total),
    dissociationThreshold,
    energyGap,
    energyMarginAfterObservedError,
    exactModelDiameterUpperBound: 3 * maxPairStrength / energyGap,
    exactModelConfinement: energyGap > 0,
    maxRadius, minSeparation, maxAbsZ, maxMomentumNorm, maxCenterOfMassNorm,
    numericalValidationScope: 'Finite interval only; no claim of perpetual numerical stability or periodicity.',
  };
  return { frames, validation };
}

/**
 * Build and precheck one seeded initial condition before it is shown.
 * At most four candidates, each at most 12,000 RK4 steps, bound synchronous work.
 * There is no live reset, wall, drag, confining force, or trajectory loop here.
 * Journey consumers must clamp this nonperiodic finite trajectory at its ends;
 * live integration may continue from the real state using the same dt and eps.
 */
export function createHomeSystem(seed) {
  const normalizedSeed = normalizeSeed(seed);
  const rejectedCandidates = [];
  for (let attempt = 0; attempt < HOME_SYSTEM.maxAttempts; attempt++) {
    const orbit = initialOrbit(normalizedSeed, attempt);
    const { frames, validation } = inspectTrajectory(orbit);
    if (validation.passed) {
      validation.attempts = attempt + 1;
      validation.rejectedCandidates = rejectedCandidates;
      return {
        orbit, frames,
        softening: HOME_SYSTEM.softening,
        duration: HOME_SYSTEM.duration,
        seed: normalizedSeed,
        validation,
      };
    }
    rejectedCandidates.push({ attempt: attempt + 1, reason: validation.error, maxRadius: validation.maxRadius });
  }
  // The caller can keep the opening photograph visible and show an explicit
  // failure. Never silently substitute a prerecorded or periodic orbit.
  throw new Error(`No home-system candidate passed the finite-time check (seed ${normalizedSeed}): ${rejectedCandidates.map(x => x.reason).join(' ')}`);
}
