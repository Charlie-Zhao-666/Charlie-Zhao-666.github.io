import { materialState, physicalConstants, STELLAR_MODELS } from './stellar-matter.js';

const FOUR_PI = 4*Math.PI;
const cache = new Map();
const TABLE_ROWS = 4800;

// Dimensionless radial enthalpy H removes the dP/dr -> 0 degeneracy at the surface.
// TOV: dH=dP/(epsilon+P); Newton: dH=dP/(rho_rest c²). These primitives also
// define a common independent variable across changes in composition.
function equationTable(id, gravity, muE) {
  const key=id+'/'+gravity+'/'+muE;
  if (cache.has(key)) return cache.get(key);
  const { c }=physicalConstants(id), maxX=STELLAR_MODELS[id].maxXc;
  const minX=1e-9, logRange=Math.log(maxX/minX), tov=gravity==='tov';
  const rows=[{ x:0, H:0, ...materialState(id,0,muE) }];
  for (let i=0; i<=TABLE_ROWS; i++) {
    const x=i===TABLE_ROWS ? maxX : minX*Math.exp(logRange*i/TABLE_ROWS);
    const state=materialState(id,x,muE), prev=rows.at(-1);
    const denom=tov ? state.energy+state.pressure : state.density*c*c;
    const prevDenom=tov ? prev.energy+prev.pressure : prev.density*c*c;
    const dH=2*(state.pressure-prev.pressure)/(denom+prevDenom);
    if (!(dH>0 && state.sound2>=0)) throw new Error('Non-monotone equation of state: '+id);
    rows.push({ x, H:prev.H+dH, ...state });
  }
  cache.set(key,rows);
  return rows;
}

function bracket(rows, name, value) {
  let lo=0, hi=rows.length-1;
  while (hi-lo>1) {
    const mid=(hi+lo)>>1;
    if (rows[mid][name]<value) lo=mid; else hi=mid;
  }
  return lo;
}
const blend=(a,b,t)=>a+(b-a)*t;

function makeHydro(id, gravity, lambda, xc, central, muE) {
  const rows=equationTable(id,gravity,muE), { G,c }=physicalConstants(id);
  const tov=gravity==='tov', c2=c*c;
  const index=bracket(rows,'x',xc), lower=rows[index], upper=rows[index+1];
  const Hc=blend(lower.H,upper.H,(xc-lower.x)/(upper.x-lower.x));
  const centerRow={ x:xc, H:Hc, ...central };
  function byH(H) {
    if (H<=0) return rows[0];
    if (H>=Hc) return centerRow;
    const lo=bracket(rows,'H',H), a=rows[lo], b=lo===index ? centerRow : rows[lo+1], t=(H-a.H)/(b.H-a.H);
    return { x:blend(a.x,b.x,t), energy:blend(a.energy,b.energy,t), pressure:blend(a.pressure,b.pressure,t),
      density:blend(a.density,b.density,t), sound2:blend(a.sound2,b.sound2,t),
      protonFraction:blend(a.protonFraction,b.protonFraction,t) };
  }
  function forces(r,m,s) {
    // Schwarzschild–de Sitter form for geometric Lambda in m^-2.
    // dH/dr is the potential gradient divided by c², in areal radius.
    const f=tov ? 1-2*G*m/(r*c2)-lambda*r*r/3 : 1;
    if (!(f>0)) throw new Error('Outside the static metric domain.');
    const force=G*m/(r*r)+(tov ? (FOUR_PI*G*s.pressure/c2-lambda*c2/3)*r : 0);
    return { dH:-force/(c2*f), accel:force/Math.sqrt(f) };
  }
  function rhs(r,m,H) {
    const s=byH(H);
    return [FOUR_PI*r*r*(tov ? s.energy/c2 : s.density), forces(r,m,s).dH];
  }
  function advance(r,m,H,h) {
    const a=rhs(r,m,H);
    const b=rhs(r+h/2,m+h*a[0]/2,H+h*a[1]/2);
    const c=rhs(r+h/2,m+h*b[0]/2,H+h*b[1]/2);
    const d=rhs(r+h,m+h*c[0],H+h*c[1]);
    return [m+h*(a[0]+2*b[0]+2*c[0]+d[0])/6,H+h*(a[1]+2*b[1]+2*c[1]+d[1])/6];
  }
  return { byH, Hc, forces, advance };
}

export function integrateStar({ modelId, gravity, lambdaM2, xc, muE, xiStep=.012 }, profileWanted=true) {
  const { c, G, solarMass }=physicalConstants(modelId);
  const central=materialState(modelId,xc,muE), hydro=makeHydro(modelId,gravity,lambdaM2,xc,central,muE);
  const Hc=hydro.Hc, tov=gravity==='tov', c2=c*c;
  const resolveNuclearLayer=modelId==='ns-nuclear'||modelId==='ns-causal';
  const gravC=tov ? central.energy/c2 : central.density;
  const length=Math.sqrt(Hc*c2/(FOUR_PI*G*gravC));
  const dr=xiStep*length;
  let r=dr*.001, m=FOUR_PI*gravC*r**3/3;
  const centerCoefficient=FOUR_PI*G*(gravC/3+(tov ? central.pressure/c2 : 0))/c2-lambdaM2/3;
  let H=Hc-.5*centerCoefficient*r*r;
  let maxSound2=central.sound2;
  const profile=[];
  function record(radius,mass,s) {
    maxSound2=Math.max(maxSound2,s.sound2);
    if (!profileWanted) return;
    profile.push({ radiusM:radius, radiusKm:radius/1000, enclosedMassKg:mass,
      enclosedMassSolar:mass/solarMass, densityKgM3:s.density, pressurePa:s.pressure,
      energyDensityJm3:s.energy, soundSpeedRatio:Math.sqrt(s.sound2), protonFraction:s.protonFraction,
      gravityMS2:radius ? hydro.forces(radius,mass,s).accel : 0, fermiRatio:s.x,
      densityFraction:s.density/central.density, pressureFraction:s.pressure/central.pressure });
  }
  record(0,0,{x:xc,...central});
  record(r,m,hydro.byH(H));
  for (let i=0;i<60000;i++) {
    // The initial shells grow from the regular-centre series without crossing r=0.
    let h=Math.min(dr,r);
    if (resolveNuclearLayer) {
      // Small dP/dε in the outer nuclear layers makes density fall within a
      // thin radial shell. Bound its estimated logarithmic change per step.
      const s=hydro.byH(H), gradient=Math.abs(hydro.forces(r,m,s).dH);
      const susceptibility=tov ? s.sound2 : s.sound2*(s.energy+s.pressure)/(s.density*c2);
      const maxDeltaH=Math.max(.035*susceptibility,Hc*1e-6);
      h=Math.min(h,maxDeltaH/gradient);
    }
    const [nextM,nextH]=hydro.advance(r,m,H,h);
    if (!Number.isFinite(nextM) || !(nextH<H) || !(nextM>=m)) {
      throw new Error('Static integration lost monotonicity: '+modelId);
    }
    if (nextH<=0) {
      let lo=0, hi=h;
      for (let k=0;k<36;k++) {
        const mid=(lo+hi)/2;
        if (hydro.advance(r,m,H,mid)[1]>0) lo=mid; else hi=mid;
      }
      const last=(lo+hi)/2;
      [m]=hydro.advance(r,m,H,last);
      r+=last;
      record(r,m,hydro.byH(0));
      for (const point of profile) {
        point.radiusFraction=point.radiusM/r;
        point.massFraction=point.enclosedMassKg/m;
      }
      return { modelId, gravity, lambdaM2, xc, xiStep, muE, centralDensityKgM3:central.density,
        centralPressurePa:central.pressure, centralEnergyDensityJm3:central.energy,
        centralSoundSpeedRatio:Math.sqrt(central.sound2), maxSoundSpeedRatio:Math.sqrt(maxSound2),
        centralProtonFraction:central.protonFraction, radiusM:r, radiusKm:r/1000, massKg:m,
        massSolar:m/solarMass, compactness:2*G*m/(r*c2), generalRelativity:tov, isStatic:true,
        method:'RK4 in radius for enclosed mass and enthalpy; regular centre and H=0 surface',
        profile };
    }
    r+=h; m=nextM; H=nextH;
    record(r,m,hydro.byH(H));
  }
  throw new Error('Surface not found within the radial step budget.');
}
