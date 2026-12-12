import { STELLAR_MODELS, WD_CONSTANTS, materialState } from './stellar-matter.js';
import { integrateStar } from './stellar-structure.js';
export { STELLAR_MODELS, WD_CONSTANTS } from './stellar-matter.js';

// The original NR/Newton white dwarf retains its Lane–Emden discretization.
// Other equations of state and gravity choices use the radial enthalpy solver.
export const WD_LIMITS = Object.freeze({ minXc: 0.03, maxXc: 0.3, defaultXc: 0.1, muE: 2 });
const N = 1.5;
const HBAR = WD_CONSTANTS.h / (2 * Math.PI);
const MU_E = 2;
const K = HBAR ** 2 / (5 * WD_CONSTANTS.me) * (3 * Math.PI ** 2) ** (2 / 3)
  * (MU_E * WD_CONSTANTS.atomicMass) ** (-5 / 3);
const SOURCES = Object.freeze([
  { title: 'Silbar & Reddy (2004)', url: 'https://doi.org/10.1119/1.1703544' },
  { title: 'Silbar & Reddy (2005), erratum', url: 'https://doi.org/10.1119/1.1852544' },
  { title: 'Original model: Non-realativistic simulation.py, white-dwarf branch',
    kind: 'local-source', note: 'Newtonian gravity, nonrelativistic degenerate electrons, mu_e=2.' },
  { title: 'Princeton A403 — Polytropes', url: 'https://www.astro.princeton.edu/~gk/A403/polytrop.pdf' },
  { title: 'Princeton A403 — White Dwarfs', url: 'https://www.astro.princeton.edu/~gk/A403/wd.pdf' },
]);
const shapeCache = new Map();
const positive = (value, name) => {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(`${name} must be finite and positive.`);
  return value;
};

// z = -xi^2 theta', so z is the dimensionless enclosed mass.
function derivative(xi, theta, z) {
  return [-z / (xi * xi), xi * xi * Math.max(0, theta) ** N];
}
function rk4(xi, theta, z, h) {
  const a = derivative(xi, theta, z);
  const b = derivative(xi + h / 2, theta + h * a[0] / 2, z + h * a[1] / 2);
  const c = derivative(xi + h / 2, theta + h * b[0] / 2, z + h * b[1] / 2);
  const d = derivative(xi + h, theta + h * c[0], z + h * c[1]);
  return [theta + h * (a[0] + 2 * b[0] + 2 * c[0] + d[0]) / 6,
    z + h * (a[1] + 2 * b[1] + 2 * c[1] + d[1]) / 6];
}

function laneEmden(step) {
  if (shapeCache.has(step)) return shapeCache.get(step);
  // The center is regular analytically; use its series instead of 0/0.
  let xi = Math.min(1e-5, step / 100);
  let theta = 1 - xi ** 2 / 6 + N * xi ** 4 / 120;
  let z = xi ** 3 / 3 - N * xi ** 5 / 30;
  const profile = [{ xi: 0, theta: 1, z: 0 }, { xi, theta, z }];
  for (let count = 0; count < 100000; count++) {
    // Starting shells remain thin near the regular singular point.
    const h = Math.min(step, xi);
    const next = rk4(xi, theta, z, h);
    if (!next.every(Number.isFinite)) throw new Error('Non-finite Lane–Emden state.');
    if (next[0] <= 0) {
      let lo = 0, hi = h;
      for (let j = 0; j < 48; j++) {
        const mid = (lo + hi) / 2;
        if (rk4(xi, theta, z, mid)[0] > 0) lo = mid; else hi = mid;
      }
      const rootH = (lo + hi) / 2;
      const surface = rk4(xi, theta, z, rootH);
      profile.push({ xi: xi + rootH, theta: 0, z: surface[1] });
      const result = { profile, xiSurface: xi + rootH, dimensionlessMass: surface[1], steps: count + 1 };
      shapeCache.set(step, result);
      return result;
    }
    xi += h; theta = next[0]; z = next[1];
    profile.push({ xi, theta, z });
    if (xi > 10) throw new Error('No surface found within the finite radial domain.');
  }
  throw new Error('Lane–Emden integration step limit reached.');
}

function scales(xc, xiStep, muE=2) {
  positive(xc, 'xc');
  if (xc < WD_LIMITS.minXc || xc > WD_LIMITS.maxXc) {
    throw new RangeError(`xc must lie in [${WD_LIMITS.minXc}, ${WD_LIMITS.maxXc}] for this nonrelativistic demonstration.`);
  }
  positive(xiStep, 'xiStep');
  if (xiStep < 0.0001 || xiStep > 0.025) throw new RangeError('xiStep must lie in [0.0001, 0.025].');
  const { me, c, atomicMass, G, solarMass } = WD_CONSTANTS;
  const eosK = K * (MU_E/muE)**(5/3);
  const centralDensityKgM3 = (xc * me * c) ** 3 / (3 * Math.PI ** 2 * HBAR ** 3) * muE * atomicMass;
  const centralPressurePa = eosK * centralDensityKgM3 ** (5 / 3);
  const lengthScaleM = Math.sqrt((N + 1) * eosK / (4 * Math.PI * G) * centralDensityKgM3 ** (1 / N - 1));
  const massScaleKg = 4 * Math.PI * lengthScaleM ** 3 * centralDensityKgM3;
  const shape = laneEmden(xiStep);
  const radiusM = lengthScaleM * shape.xiSurface;
  const massKg = massScaleKg * shape.dimensionlessMass;
  return { xc, muE, polytropicIndex: N, K:eosK, xiStep, centralDensityKgM3, centralPressurePa,
    lengthScaleM, massScaleKg, radiusM, radiusKm: radiusM / 1000, massKg,
    massSolar: massKg / solarMass, compactness: 2 * G * massKg / (radiusM * c * c),
    xiSurface: shape.xiSurface, dimensionlessMass: shape.dimensionlessMass, shape };
}

function physicalPoint(s, xi, theta, z) {
  const radiusM = xi * s.lengthScaleM;
  const densityKgM3 = s.centralDensityKgM3 * Math.max(theta, 0) ** N;
  const pressurePa = s.centralPressurePa * Math.max(theta, 0) ** (N + 1);
  const enclosedMassKg = z * s.massScaleKg;
  return { radiusM, radiusKm: radiusM / 1000, radiusFraction: xi / s.xiSurface,
    densityKgM3, pressurePa, enclosedMassKg,
    enclosedMassSolar: enclosedMassKg / WD_CONSTANTS.solarMass,
    massFraction: z / s.dimensionlessMass,
    gravityMS2: radiusM > 0 ? WD_CONSTANTS.G * enclosedMassKg / radiusM ** 2 : 0,
    fermiRatio: s.xc * Math.sqrt(Math.max(0, theta)),
    densityFraction: Math.max(theta, 0) ** N,
    pressureFraction: Math.max(theta, 0) ** (N + 1) };
}

function legacyWhiteDwarf({ xc, xiStep, muE }) {
  const s = scales(Number(xc), Number(xiStep),muE);
  const { shape, ...properties } = s;
  return {
    ...properties,
    profile: shape.profile.map(p => physicalPoint(s, p.xi, p.theta, p.z)),
    method: 'Lane–Emden n=3/2; RK4; regular-center series; zero-pressure surface root',
    model: 'Static Newtonian hydrostatic equilibrium; zero-temperature nonrelativistic electrons; mu_e='+muE,
    units: { radius: 'm', radiusKm: 'km', mass: 'kg', density: 'kg m^-3', pressure: 'Pa', gravity: 'm s^-2', xc: 'dimensionless' },
    sources: SOURCES,
    approximationNote: 'Low-Fermi-momentum electron gas with Newtonian gravity.',
    // This bounds the kinematic velocity-factor departure at the central x;
    // it is not a bound on the stellar model error.
    centralKinematicCorrection: 1 - 1 / Math.sqrt(1 + s.xc ** 2),
    isStatic: true, relativisticEOS: false, generalRelativity: false,
  };
}

function settings(options) {
  const modelId=options.modelId??'wd-nr';
  if (!Object.hasOwn(STELLAR_MODELS,modelId)) throw new RangeError('Unknown stellar model.');
  const model=STELLAR_MODELS[modelId], gravity=options.gravity??model.defaultGravity;
  const muE=model.kind==='wd' ? Number(options.muE??2) : undefined;
  if (model.kind==='wd' && muE!==2 && muE!==56/26) throw new RangeError('WD composition must be C/O (2) or Fe-56 (56/26).');
  const xc=Number(options.xc??model.defaultXc), lambdaM2=Number(options.lambdaM2??0);
  if (gravity!=='newton' && gravity!=='tov') throw new RangeError('Unknown gravity prescription.');
  if (!Number.isFinite(xc) || xc<model.minXc || xc>model.maxXc) throw new RangeError('Central density is outside this model’s range.');
  if (!Number.isFinite(lambdaM2) || lambdaM2<0 || lambdaM2>1e-13 ||
    (lambdaM2 && (model.kind!=='ns' || gravity!=='tov'))) throw new RangeError('Lambda is supported on the neutron-star TOV branch, from 0 to 1e-13 m^-2.');
  const xiStep=Number(options.xiStep??(modelId==='wd-nr' && gravity==='newton' ? .004 : .012));
  if (!Number.isFinite(xiStep) || xiStep<.0001 || xiStep>.025) throw new RangeError('xiStep must lie in [0.0001, 0.025].');
  return { modelId, gravity, xc, lambdaM2, xiStep, muE };
}

export function solveWhiteDwarf(options={}) {
  const spec=settings(options);
  if (spec.modelId!=='wd-nr' || spec.gravity!=='newton') {
    return { ...integrateStar(spec), sources:SOURCES };
  }
  const result=legacyWhiteDwarf(spec), center=materialState(spec.modelId,spec.xc,spec.muE);
  for (const p of result.profile) {
    p.energyDensityJm3=p.densityKgM3*WD_CONSTANTS.c**2+1.5*p.pressurePa;
    p.soundSpeedRatio=p.densityKgM3 ? Math.sqrt((5/3)*p.pressurePa/(p.energyDensityJm3+p.pressurePa)) : 0;
    p.protonFraction=1/spec.muE;
  }
  return { ...result, ...spec, centralEnergyDensityJm3:center.energy, centralProtonFraction:1/spec.muE,
    centralSoundSpeedRatio:Math.sqrt(center.sound2), maxSoundSpeedRatio:Math.sqrt(center.sound2) };
}

export function sampleWhiteDwarf(solution, radiusFraction) {
  if (!solution?.profile?.length || !Number.isFinite(radiusFraction)) throw new TypeError('A solution and finite radial fraction are required.');
  const f = Math.max(0, Math.min(1, radiusFraction));
  const rows = solution.profile;
  if (f === 0) return { ...rows[0] };
  if (f === 1) return { ...rows.at(-1) };
  let lo = 0, hi = rows.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (rows[mid].radiusFraction < f) lo = mid; else hi = mid;
  }
  const t = (f - rows[lo].radiusFraction) / (rows[hi].radiusFraction - rows[lo].radiusFraction);
  const point = {};
  for (const key of Object.keys(rows[lo])) point[key] = rows[lo][key] + t * (rows[hi][key] - rows[lo][key]);
  point.radiusFraction = f;
  return point;
}

export function massRadiusSequence(options={}) {
  const spec=settings(options), model=STELLAR_MODELS[spec.modelId];
  const { minXc=model.minXc, maxXc=model.maxXc, count=40 }=options;
  if (!Number.isInteger(count) || count < 2 || count > 200) throw new RangeError('Sequence count must be an integer from 2 to 200.');
  if (!(minXc>=model.minXc && maxXc>=minXc && maxXc<=model.maxXc)) throw new RangeError('Invalid sequence bounds.');
  return Array.from({ length: count }, (_, i) => {
    const xc = i===count-1 ? maxXc : minXc*(maxXc/minXc)**(i/(count-1));
    if (spec.modelId==='wd-nr' && spec.gravity==='newton') {
      const { shape, ...record }=scales(xc,spec.xiStep,spec.muE);
      const center=materialState(spec.modelId,xc,spec.muE);
      return { ...spec, ...record, maxSoundSpeedRatio:Math.sqrt(center.sound2) };
    }
    const { profile, ...record }=integrateStar({...spec,xc},false);
    return record;
  });
}
