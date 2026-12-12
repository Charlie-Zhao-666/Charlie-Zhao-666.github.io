/**
 * Newtonian point-mass dynamics in code units, G = 1.
 * Optional Plummer softening uses the same potential in the force and energy.
 * Positions/velocities are ordinary nested arrays so saved trajectories are portable.
 */
import { taylor45Trial } from './taylor45.js?v=20261108taylor';
export const G = 1;

const copyVectors = vectors => vectors.map(v => [v[0], v[1], v[2]]);
const zeros = n => Array.from({ length: n }, () => [0, 0, 0]);

function assertVectors(vectors, n, label) {
  if (!Array.isArray(vectors) || vectors.length !== n ||
      vectors.some(v => !Array.isArray(v) || v.length !== 3 || v.some(x => !Number.isFinite(x)))) {
    throw new TypeError(`${label} must contain ${n} finite three-dimensional vectors.`);
  }
}

function checkSoftening(softening) {
  if (!Number.isFinite(softening) || softening < 0) {
    throw new RangeError('Softening must be a finite nonnegative length.');
  }
}

function methodName(method) {
  const name = String(method).toLowerCase();
  if (name === 'rk4') return 'rk4';
  if (name === 'taylor45') return 'taylor45';
  if (name === 'kdk' || name === 'leapfrog') return 'kdk';
  throw new RangeError(`Unknown integration method: ${method}`);
}

/** Deep-copy an initial condition. All unspecified masses are one. */
export function createState(orbit) {
  if (!orbit || !Array.isArray(orbit.positions) || orbit.positions.length < 1) {
    throw new TypeError('An orbit needs at least one initial position.');
  }
  const n = orbit.positions.length;
  assertVectors(orbit.positions, n, 'Positions');
  assertVectors(orbit.velocities, n, 'Velocities');
  const masses = orbit.masses ? Array.from(orbit.masses) : Array(n).fill(1);
  if (masses.length !== n || masses.some(m => !Number.isFinite(m) || m <= 0)) {
    throw new RangeError('Every body must have a finite, positive mass.');
  }
  return {
    positions: copyVectors(orbit.positions),
    velocities: copyVectors(orbit.velocities),
    masses,
    time: Number.isFinite(orbit.time) ? orbit.time : 0,
  };
}

function accelerations(positions, masses, softening) {
  const a = zeros(masses.length);
  const eps2 = softening * softening;
  for (let i = 0; i < masses.length; i++) {
    for (let j = i + 1; j < masses.length; j++) {
      const dx = positions[j][0] - positions[i][0];
      const dy = positions[j][1] - positions[i][1];
      const dz = positions[j][2] - positions[i][2];
      const r2 = dx * dx + dy * dy + dz * dz + eps2;
      if (!(r2 > 0) || !Number.isFinite(r2)) {
        throw new RangeError('An unresolved collision or non-finite separation stopped integration.');
      }
      const f = G / (r2 * Math.sqrt(r2));
      if (!Number.isFinite(f)) throw new RangeError('The encounter requires a smaller time step or softening.');
      const d = [dx, dy, dz];
      for (let k = 0; k < 3; k++) {
        a[i][k] += masses[j] * d[k] * f;
        a[j][k] -= masses[i] * d[k] * f;
      }
    }
  }
  return a;
}

function shifted(base, slope, scale) {
  return base.map((v, i) => [
    v[0] + scale * slope[i][0],
    v[1] + scale * slope[i][1],
    v[2] + scale * slope[i][2],
  ]);
}

/** Advance a complete state in place, then return it. An invalid step is not committed. */
export function step(state, dt, method = 'rk4', softening = 0) {
  if (!Number.isFinite(dt) || dt <= 0) throw new RangeError('Time step must be finite and positive.');
  checkSoftening(softening);
  const name = methodName(method);
  const p = state.positions;
  const v = state.velocities;
  const m = state.masses;
  let nextP;
  let nextV;

  if (name === 'taylor45') {
    const attempt = taylor45Trial(p, v, m, softening)(dt);
    nextP = attempt.positions; nextV = attempt.velocities;
  } else if (name === 'kdk') {
    const a0 = accelerations(p, m, softening);
    const halfV = shifted(v, a0, dt / 2);
    nextP = shifted(p, halfV, dt);
    const a1 = accelerations(nextP, m, softening);
    nextV = shifted(halfV, a1, dt / 2);
  } else {
    const k1p = v;
    const k1v = accelerations(p, m, softening);
    const k2p = shifted(v, k1v, dt / 2);
    const k2v = accelerations(shifted(p, k1p, dt / 2), m, softening);
    const k3p = shifted(v, k2v, dt / 2);
    const k3v = accelerations(shifted(p, k2p, dt / 2), m, softening);
    const k4p = shifted(v, k3v, dt);
    const k4v = accelerations(shifted(p, k3p, dt), m, softening);
    nextP = zeros(m.length);
    nextV = zeros(m.length);
    for (let i = 0; i < m.length; i++) {
      for (let k = 0; k < 3; k++) {
        nextP[i][k] = p[i][k] + dt / 6 * (k1p[i][k] + 2 * k2p[i][k] + 2 * k3p[i][k] + k4p[i][k]);
        nextV[i][k] = v[i][k] + dt / 6 * (k1v[i][k] + 2 * k2v[i][k] + 2 * k3v[i][k] + k4v[i][k]);
      }
    }
  }

  for (let i = 0; i < m.length; i++) {
    for (let k = 0; k < 3; k++) {
      if (!Number.isFinite(nextP[i][k]) || !Number.isFinite(nextV[i][k])) {
        throw new RangeError('The numerical state became non-finite; integration has stopped.');
      }
    }
  }
  const nextTime = state.time + dt;
  if (!Number.isFinite(nextTime)) throw new RangeError('The simulation time became non-finite.');
  // Preserve the public state object; consumers may safely retain its reference.
  state.positions = nextP;
  state.velocities = nextV;
  state.time = nextTime;
  return state;
}

/**
 * Per-body potential is an accounting share: half of each pair's potential.
 * Individual total energy need not be conserved while bodies exchange energy.
 */
export function diagnostics(state, softening = 0) {
  checkSoftening(softening);
  const { positions: p, velocities: v, masses: m } = state;
  const a = accelerations(p, m, softening);
  const perBody = m.map((mass, i) => {
    const speed = Math.hypot(...v[i]);
    return { kinetic: 0.5 * mass * speed * speed, potential: 0, total: 0,
      force: a[i].map(value => value * mass), speed };
  });
  let potential = 0;
  const momentum = [0, 0, 0];
  for (let i = 0; i < m.length; i++) {
    for (let k = 0; k < 3; k++) momentum[k] += m[i] * v[i][k];
    for (let j = i + 1; j < m.length; j++) {
      const distance = Math.hypot(p[j][0] - p[i][0], p[j][1] - p[i][1], p[j][2] - p[i][2], softening);
      const pair = -G * m[i] * m[j] / distance;
      potential += pair;
      perBody[i].potential += pair / 2;
      perBody[j].potential += pair / 2;
    }
  }
  let kinetic = 0;
  for (const body of perBody) {
    kinetic += body.kinetic;
    body.total = body.kinetic + body.potential;
  }
  return { kinetic, potential, total: kinetic + potential, perBody, momentum };
}

/**
 * Deterministic fixed-step trajectory sampling, including initial/final frames.
 * `samples` means total frame count. Steps are rounded to a multiple of samples-1,
 * so every saved frame lies on a real integration step (no mixed-time velocity).
 * The hard step/pair-evaluation budget keeps synchronous work bounded.
 * Budget-limited previews are explicitly flagged and must not be called precise
 * recurrence checks. Reproduction-quality cached trajectories may be substituted.
 */
export function sampleOrbit(orbit, options = {}) {
  const state = createState(orbit);
  const samples = Math.max(2, Math.min(10001, Math.floor(options.samples ?? 720)));
  if (!Number.isFinite(samples)) throw new RangeError('Sample count must be finite.');
  const duration = options.duration ?? orbit.duration ?? orbit.period ?? orbit.recurrence_time ??
    (orbit.dt && orbit.tot_time ? orbit.dt * orbit.tot_time : 10);
  if (!Number.isFinite(duration) || duration <= 0) throw new RangeError('Sampling duration must be positive.');
  const method = methodName(options.method ?? (orbit.recommended_method === '1' ? 'kdk' : 'rk4'));
  const softening = options.softening ?? orbit.softening ?? 0;
  checkSoftening(softening);
  const recommendedDt = Number.isFinite(orbit.dt) && orbit.dt > 0 ? orbit.dt : 0.002;
  const requestedSteps = Math.ceil(options.steps ?? duration / recommendedDt);
  if (!Number.isFinite(requestedSteps) || requestedSteps < 1) throw new RangeError('Step count must be positive.');
  const pairs = Math.max(1, state.masses.length * (state.masses.length - 1) / 2);
  const evaluations = method === 'taylor45' ? 45 * 45 : method === 'rk4' ? 4 : 2;
  const workCap = Math.max(1, Math.min(100000, Math.floor(12000000 / (pairs * evaluations))));
  const frameCount = Math.min(samples, workCap + 1);
  const intervals = frameCount - 1;
  const requestedStride = Math.max(1, Math.ceil(requestedSteps / intervals));
  const stride = Math.min(requestedStride, Math.floor(workCap / intervals));
  const steps = stride * intervals;
  const dt = duration / steps;
  const stepBudgetLimited = steps < requestedSteps;
  const frames = [];
  let extent = 0;
  let error = null;
  let complete = true;
  const initialTime = state.time;

  function capture() {
    frames.push({ time: state.time, positions: copyVectors(state.positions), velocities: copyVectors(state.velocities) });
    for (const p of state.positions) extent = Math.max(extent, Math.hypot(...p));
  }

  capture();
  try {
    for (let i = 1; i <= steps; i++) {
      step(state, dt, method, softening);
      if (i % stride === 0) {
        // Eliminate accumulated clock round-off without altering phase-space data.
        state.time = initialTime + i * dt;
        capture();
      }
    }
  } catch (cause) {
    complete = false;
    error = cause instanceof Error ? cause.message : String(cause);
  }
  return { frames, extent: Math.max(extent, 1e-6), steps, dt, requestedSteps,
    stepBudgetLimited, complete, error, method, softening, duration };
}
