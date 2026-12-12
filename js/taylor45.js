/**
 * Degree-45 position AND velocity Taylor polynomials, G=1, IEEE float64.
 * Recurrence ported from the user's nbody_taylor45_cpu.py (ORDER=45).
 * Plummer softening adds eps² only to the constant separation-squared term.
 * No native error controller: the caller owns trial steps and rejection.
 */
const ORDER = 45;

export function taylor45Trial(positions, velocities, masses, softening = 0) {
  const n = masses.length;
  const r = Array.from({ length: n }, (_, i) => Array.from({ length: 3 }, (_, d) => {
    const series = new Float64Array(ORDER + 2);
    series[0] = positions[i][d]; series[1] = velocities[i][d];
    return series;
  }));
  const pairs = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    pairs.push({ i, j, delta: Array.from({ length: 3 }, () => new Float64Array(ORDER)),
      q: new Float64Array(ORDER), b: new Float64Array(ORDER) });
  }
  for (let k = 0; k < ORDER; k++) {
    const acceleration = new Float64Array(n * 3);
    for (const { i, j, delta, q, b } of pairs) {
      for (let d = 0; d < 3; d++) delta[d][k] = r[j][d][k] - r[i][d][k];
      let qk = k === 0 ? softening * softening : 0;
      for (let d = 0; d < 3; d++) for (let l = 0; l <= k; l++) qk += delta[d][l] * delta[d][k - l];
      q[k] = qk;
      if (k === 0) {
        if (!(qk > 0) || !Number.isFinite(qk)) throw new RangeError('Taylor45: coincident particles or non-finite separation.');
        b[0] = 1 / (qk * Math.sqrt(qk));
      } else {
        let bk = 0;
        for (let l = 1; l <= k; l++) bk += (l + 2 * k) * q[l] * b[k - l];
        b[k] = -bk / (2 * k * q[0]);
      }
      if (!Number.isFinite(qk) || !Number.isFinite(b[k])) throw new RangeError('Taylor45 float64 coefficients became non-finite.');
      for (let d = 0; d < 3; d++) {
        let force = 0;
        for (let l = 0; l <= k; l++) force += delta[d][l] * b[k - l];
        acceleration[i * 3 + d] += masses[j] * force;
        acceleration[j * 3 + d] -= masses[i] * force;
      }
    }
    for (let i = 0; i < n; i++) for (let d = 0; d < 3; d++) {
      r[i][d][k + 2] = acceleration[i * 3 + d] / ((k + 1) * (k + 2));
      if (!Number.isFinite(r[i][d][k + 2])) throw new RangeError('Taylor45 float64 coefficients became non-finite.');
    }
  }
  // Coefficients depend only on the accepted starting state, never on trial h.
  return h => {
    const nextP = Array.from({ length: n }, () => [0, 0, 0]);
    const nextV = Array.from({ length: n }, () => [0, 0, 0]);
    for (let i = 0; i < n; i++) for (let d = 0; d < 3; d++) {
      const series = r[i][d];
      let p = series[ORDER], v = (ORDER + 1) * series[ORDER + 1];
      for (let k = ORDER - 1; k >= 0; k--) { p = p * h + series[k]; v = v * h + (k + 1) * series[k + 1]; }
      nextP[i][d] = p; nextV[i][d] = v;
    }
    return { positions: nextP, velocities: nextV };
  };
}
