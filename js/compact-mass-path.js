import {massRadiusSequence, solveWhiteDwarf, STELLAR_MODELS} from './white-dwarf-engine.js?v=20261111lab2';
import {integrateStar} from './stellar-structure.js';
import {horizonKm} from './schwarzschild-optics.js?v=20261111mass';
export {horizonKm};

export const MIN_MASS = .6;
export const MAX_MASS = 5;

function buildBranch(modelId) {
  const parameters = {modelId, gravity:'tov', lambdaM2:0, xiStep:.012, muE:2};
  const rows = massRadiusSequence({...parameters, count:64});
  const falling = rows.findIndex((row,i) => i > 0 && row.massSolar < rows[i-1].massSolar);
  if (falling < 2) throw new Error('First mass maximum outside the '+modelId+' sequence');
  const summary = xc => integrateStar({...parameters,xc},false);
  let lo = rows[falling-2].xc, hi = rows[falling].xc;
  const golden = (Math.sqrt(5)-1)/2;
  let left = summary(hi-golden*(hi-lo)), right = summary(lo+golden*(hi-lo));
  for (let i=0; i<23; i++) {
    if (left.massSolar < right.massSolar) {
      lo=left.xc; left=right; right=summary(lo+golden*(hi-lo));
    } else {
      hi=right.xc; right=left; left=summary(hi-golden*(hi-lo));
    }
  }
  const peak = left.massSolar > right.massSolar ? left : right;
  const stable = rows.slice(0,falling).filter(row=>row.xc < peak.xc);
  stable.push(peak);

  function atMass(mass, withProfile=true) {
    if (mass < stable[0].massSolar || mass > peak.massSolar) throw new RangeError('Mass outside the ascending branch');
    let upper = stable.findIndex(row=>row.massSolar >= mass);
    let a=stable[Math.max(0,upper-1)], b=stable[upper];
    let estimate=Math.abs(b.massSolar-mass) < Math.abs(a.massSolar-mass) ? b : a;
    for (let i=0; i<24 && Math.abs(estimate.massSolar-mass)>2e-7; i++) {
      const weight=(mass-a.massSolar)/(b.massSolar-a.massSolar);
      const xc=a.xc+(b.xc-a.xc)*Math.max(.08,Math.min(.92,weight));
      estimate=summary(xc);
      if (estimate.massSolar < mass) a=estimate; else b=estimate;
    }
    return withProfile ? solveWhiteDwarf({...parameters,xc:estimate.xc}) : estimate;
  }
  return {peak, stable, atMass, kind: STELLAR_MODELS[modelId].kind};
}

let path;
export function getMassPath() {
  if (path) return path;
  const wd=buildBranch('wd-fermi'), ns=buildBranch('ns-causal');
  function segment(branch,min) {
    return [branch.atMass(min,false), ...branch.stable.filter(row=>row.massSolar>min)];
  }
  const curves={wd:segment(wd,MIN_MASS),ns:segment(ns,wd.peak.massSolar),
    bh:[{massSolar:ns.peak.massSolar,radiusKm:horizonKm(ns.peak.massSolar)},{massSolar:MAX_MASS,radiusKm:horizonKm(MAX_MASS)}]};
  function solve(mass) {
    if (!Number.isFinite(mass) || mass<MIN_MASS || mass>MAX_MASS) throw new RangeError('Mass outside the preview');
    if (mass<=wd.peak.massSolar) return {kind:'wd',...wd.atMass(mass)};
    if (mass<=ns.peak.massSolar) return {kind:'ns',...ns.atMass(mass)};
    return {kind:'bh',massSolar:mass,radiusKm:horizonKm(mass)};
  }
  path={curves,solve,wdLimit:wd.peak.massSolar,nsLimit:ns.peak.massSolar};
  return path;
}
