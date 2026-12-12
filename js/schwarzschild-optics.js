import { physicalConstants } from './stellar-matter.js';

// All lengths in the geodesic calculation are in Schwarzschild radii.
export const CRITICAL_B = Math.sqrt(27) / 2;
export const CAMERA_KM = 560;
export const HALF_FIELD_TAN = 76 / CAMERA_KM;
export const DISK_INNER = 3;
export const DISK_OUTER = 9;
const STEP = 0.016;
const { G, solarMass, c }=physicalConstants('ns-causal');

export function horizonKm(massSolar) {
  return 2*G*solarMass*massSolar/(c*c*1000);
}

// The screen is a perspective pinhole in the static observer's local frame.
export function impactFromTangent(tangent, observer) {
  return observer * tangent / Math.sqrt((1 + tangent * tangent) * (1 - 1 / observer));
}

export function tangentFromImpact(b, observer) {
  const sine = b * Math.sqrt(1 - 1 / observer) / observer;
  return sine / Math.sqrt(1 - sine * sine);
}

const acceleration = u => u * (1.5 * u - 1);

export function integrateRay(b, observer) {
  const startU = 1 / observer;
  if (b === 0) return { b, observer, samples:[startU,1], step:0, endU:1, endPhi:0, fate:'captured' };
  const step = Math.min(STEP, 0.025 * b);
  const samples = [startU];
  // At the separatrix the first integral factors exactly. This avoids the
  // artificial capture or escape caused by roundoff on an unstable orbit.
  if (Math.abs(b - CRITICAL_B) < 1e-12) {
    const t0 = Math.atanh(Math.sqrt(startU + 1/3));
    const count = Math.ceil(6 * Math.PI / step);
    for (let i=1; i<=count; i++) samples.push(Math.tanh(t0+i*step/2)**2-1/3);
    return { b, observer, samples, step, endU:samples.at(-1), endPhi:count*step, fate:'critical' };
  }
  let u = startU;
  let v = Math.sqrt(1 / (b * b) - u * u * (1 - u));
  // u=Rs/r, v=du/dφ. RK4 continues through periapsis without a sign flip.
  for (let i=1; i<6000; i++) {
    const k1 = acceleration(u);
    const v2 = v + step*k1/2;
    const k2 = acceleration(u + step*v/2);
    const v3 = v + step*k2/2;
    const k3 = acceleration(u + step*v2/2);
    const v4 = v + step*k3;
    const k4 = acceleration(u + step*v3);
    const next = u + step*(v + 2*v2 + 2*v3 + v4)/6;
    if (next <= 0 || next >= 1) {
      const endU = next >= 1 ? 1 : 0;
      const endPhi = step * (i-1 + (endU-u)/(next-u));
      samples.push(endU);
      return { b, observer, samples, step, endU, endPhi, fate:endU ? 'captured' : 'escaped' };
    }
    samples.push(next);
    u = next;
    v += step*(k1 + 2*k2 + 2*k3 + k4)/6;
  }
  throw new RangeError('Ray did not reach the horizon or infinity.');
}

export function inverseRadius(ray, phi) {
  if (phi >= ray.endPhi) return ray.endU;
  const i = Math.floor(phi / ray.step);
  const interval = i === ray.samples.length-2 ? ray.endPhi-i*ray.step : ray.step;
  return ray.samples[i] + (ray.samples[i+1]-ray.samples[i]) * ((phi-i*ray.step)/interval);
}

export function firstDiskHit(ray, screenYUnit, inclination) {
  const first = Math.atan2(Math.cos(inclination), -Math.sin(inclination)*screenYUnit);
  return diskHitAtAngle(ray, first);
}

// In the orbit's own plane, n_disk · r changes sign at these angles.
// The first intersection with the opaque emitting annulus hides later ones.
export function diskHitAtAngle(ray, first) {
  for (let phi=first; phi < ray.endPhi; phi+=Math.PI) {
    const radius = 1 / inverseRadius(ray,phi);
    if (radius >= DISK_INNER && radius <= DISK_OUTER) return { radius, phi };
  }
  return null;
}
