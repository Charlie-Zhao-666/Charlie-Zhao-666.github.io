// Silbar & Reddy, Am. J. Phys. 72, 892 (2004), and erratum 73, 286 (2005).
// All public material states use SI. The nuclear energy functional internally uses MeV.
const SI = Object.freeze({
  G: 6.67430e-11, c: 299792458, h: 6.62607015e-34, me: 9.1093837139e-31,
  mn: 1.67492749804e-27, mp: 1.67262192369e-27, atomicMass: 1.66053906892e-27,
  solarMass: 1.98847e30, solarRadius: 6.957e8,
});
// Keep the white dwarf constants of the owner's original Python example for comparisons.
export const WD_CONSTANTS = Object.freeze({ ...SI, c: 3e8, solarMass: 1.989e30 });
const HBAR = SI.h / (2 * Math.PI);
const MEV = 1.602176634e-13;
const N0 = .16e45; // nuclear saturation number density, m^-3
const MODEL = (kind, minXc, maxXc, defaultXc, defaultGravity) =>
  Object.freeze({ kind, minXc, maxXc, defaultXc, defaultGravity });
export const STELLAR_MODELS = Object.freeze({
  'wd-nr': MODEL('wd', .03, .3, .1, 'newton'),
  'wd-fermi': MODEL('wd', .03, 40, 1, 'newton'),
  'wd-ur': MODEL('wd', 5, 40, 10, 'newton'),
  'ns-nr': MODEL('ns', .08, .3, .15, 'newton'),
  'ns-fermi': MODEL('ns', .08, 1.65, .5, 'tov'),
  'ns-npe': MODEL('ns', .3, 1.65, .5, 'tov'),
  'ns-nuclear': MODEL('ns', .35, .85, .5, 'tov'),
  'ns-causal': MODEL('ns', .35, .85, .5, 'tov'),
  'ns-fit': MODEL('ns', .23, .72, .5, 'tov'),
});

export function physicalConstants(id) {
  if (!Object.hasOwn(STELLAR_MODELS, id)) throw new RangeError('Unknown stellar model: ' + id);
  return STELLAR_MODELS[id].kind === 'wd' ? WD_CONSTANTS : SI;
}

function coldGas(m, x, c, law) {
  const n = (m*c*x/HBAR)**3 / (3*Math.PI**2), rest = n*m*c*c, q = x*x;
  if (law === 'nr') return { n, pressure: rest*q/5, kinetic: .3*rest*q };
  if (law === 'ur') return { n, pressure: rest*x/4, kinetic: .75*rest*x };
  if (x < .12) {
    return {
      n, pressure: rest*q*(1/5+q*(-1/14+q*(1/24+q*(-5/176+q*35/1664)))),
      kinetic: rest*q*(3/10+q*(-3/56+q*(1/48+q*(-15/1408+q*21/3328)))),
    };
  }
  const a = rest/x**3, root = Math.hypot(1,x);
  return { n, pressure: a/8*(x*(2*q-3)*root+3*Math.asinh(x)),
    kinetic: 3*a/8*(x*(1+2*q)*root-Math.asinh(x))-rest };
}

function idealState(id, x, constants, muE) {
  const { c, me, mn, atomicMass } = constants;
  const white = STELLAR_MODELS[id].kind === 'wd';
  const particle = white ? me : mn, massPerParticle = white ? muE*atomicMass : mn;
  const law = id.endsWith('-nr') ? 'nr' : id.endsWith('-ur') ? 'ur' : 'fermi';
  const gas = coldGas(particle, x, c, law);
  const density = gas.n*massPerParticle, energy = density*c*c+gas.kinetic;
  // n d(mu)/dn in units m_particle c². Sound speed squared = dP/d(epsilon).
  const stiffness = law === 'nr' ? x*x/3 : law === 'ur' ? x/3 : x*x/(3*Math.hypot(1,x));
  const sound2 = gas.n*particle*c*c*stiffness/(energy+gas.pressure);
  return { density, energy, pressure: gas.pressure, sound2, protonFraction: white ? 1/muE : 0 };
}

function mixtureState(x) {
  const { c, mn, me, mp } = SI;
  const rp = mp/mn, re = me/mn;
  const number = (mn*c*x/HBAR)**3 / (3*Math.PI**2);
  // All momenta are scaled by m_n c. Charge neutrality gives p_F,p=p_F,e.
  // Equal chemical potentials include all three rest masses. Below neutron
  // threshold the constrained minimum of the energy is a free p/e gas.
  let y = 1;
  if (Math.hypot(rp,x)+Math.hypot(re,x) > 1) {
    let lo=0, hi=1;
    for (let i=0; i<48; i++) {
      const mid=(lo+hi)/2, p=x*Math.cbrt(mid), n=x*Math.cbrt(1-mid);
      if (Math.hypot(rp,p)+Math.hypot(re,p) < Math.hypot(1,n)) lo=mid;
      else hi=mid;
    }
    y=(lo+hi)/2;
  }
  const p=x*Math.cbrt(y), n=x*Math.cbrt(1-y);
  const neutron=coldGas(mn,n,c), proton=coldGas(mp,p/rp,c), electron=coldGas(me,p/re,c);
  const density=number*((1-y)*mn+y*(mp+me));
  const pressure=neutron.pressure+proton.pressure+electron.pressure;
  const energy=density*c*c+neutron.kinetic+proton.kinetic+electron.kinetic;
  const mup=Math.hypot(rp,p), mue=Math.hypot(re,p), mun=Math.hypot(1,n);
  const dLogN_dMu=3*y/(p*p*(1/mup+1/mue)) + (n>0 ? 3*(1-y)*mun/(n*n) : 0);
  return { density, pressure, energy, sound2:1/((mup+mue)*dLogN_dMu), protonFraction:y };
}

export function nuclearCalibration(id) {
  const C=id==='ns-causal' ? .2 : 0, K=C ? 363.2 : 400, T=22.1, BE=-16;
  // Solve the three saturation constraints simultaneously, including the C term.
  // The rounded A,B,sigma printed in the paper do not reproduce all three.
  const z=((K+2*T)/(9*(T/3-BE))-1)/(1-C);
  const sigma=1+(1+C)*z, repulsion=(T/3-BE)/z;
  return { A:2*(BE-T-repulsion), B:repulsion*(sigma+1)*(1+C), sigma, K, C };
}
const NUCLEAR = Object.freeze({
  'ns-nuclear': nuclearCalibration('ns-nuclear'), 'ns-causal': nuclearCalibration('ns-causal'),
});

function nuclearState(id, x) {
  const { mn, c } = SI, n=(mn*c*x/HBAR)**3/(3*Math.PI**2), u=n/N0;
  const { A, B, sigma, C }=NUCLEAR[id];
  // E/A = m_n c² + T u^(2/3) + V(u) + S(u); alpha=1, F(u)=u.
  // The corrected symmetry kinetic coefficient is <E_F^0>, with no extra 3/5.
  const kinetic=2**(2/3)*22.1*u**(2/3);
  const linear=(A/2+30-(2**(2/3)-1)*22.1)*u;
  const t=C*u**(sigma-1), v=B*u**sigma/((sigma+1)*(1+t));
  const k=1+(sigma-1)/(1+t), dk=-((sigma-1)**2)*t/(1+t)**2;
  const e=mn*c*c/MEV+kinetic+linear+v;
  const d=(2/3)*kinetic+linear+k*v; // d(E/A)/d ln n
  const dd=(4/9)*kinetic+linear+(k*k+dk)*v;
  return { density:n*mn, energy:n*e*MEV, pressure:n*d*MEV,
    sound2:(d+dd)/(e+d), protonFraction:0 };
}

function quadraticFit(x) {
  const { c, mn }=SI, n=(mn*c*x/HBAR)**3/(3*Math.PI**2), rest=n*mn*c*c;
  const k=4.012e-4/(MEV*1e45); // Pa^-1, from Eq. 96 in MeV fm^-3
  // Integrating d(epsilon)/dn=(epsilon+P)/n fixes n via epsilon/n -> m_n c².
  const energy=rest/(1-k*rest), pressure=k*energy*energy;
  if (!(energy>0)) throw new RangeError('Density exceeds the domain of the quadratic EOS fit.');
  return { density:n*mn, pressure, energy, sound2:2*k*energy, protonFraction:0 };
}

export function materialState(id, x, muE=2) {
  const constants=physicalConstants(id);
  if (!(x>=0 && Number.isFinite(x))) throw new RangeError('Fermi parameter must be nonnegative.');
  if (x===0) return { density:0, pressure:0, energy:0, sound2:0, protonFraction:id==='ns-npe'?1:STELLAR_MODELS[id].kind==='wd'?1/muE:0 };
  if (id==='ns-npe') return mixtureState(x);
  if (Object.hasOwn(NUCLEAR,id)) return nuclearState(id,x);
  if (id==='ns-fit') return quadraticFit(x);
  return idealState(id,x,constants,muE);
}
