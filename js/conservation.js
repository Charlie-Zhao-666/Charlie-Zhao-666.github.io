import {diagnostics} from './physics.js';

export function conservedQuantities(state,softening=0){
 const d=diagnostics(state,softening),angular=[0,0,0];
 state.masses.forEach((m,i)=>{const r=state.positions[i],v=state.velocities[i];
  angular[0]+=m*(r[1]*v[2]-r[2]*v[1]);angular[1]+=m*(r[2]*v[0]-r[0]*v[2]);angular[2]+=m*(r[0]*v[1]-r[1]*v[0]);
 });
 return {energy:d.total,momentum:d.momentum,angular,kinetic:d.kinetic,potential:d.potential};
}

// Fixed, dimensionally consistent initial scales also work when P0 or L0 is zero.
// L is measured about the fixed coordinate origin, as in the source project.
export function createConservationBaseline(state,softening=0){
 const q=conservedQuantities(state,softening),mass=state.masses.reduce((a,b)=>a+b,0),center=[0,0,0];
 state.masses.forEach((m,i)=>state.positions[i].forEach((r,k)=>center[k]+=m*r/mass));
 const rms=Math.sqrt(state.masses.reduce((sum,m,i)=>sum+m*state.positions[i].reduce((s,r,k)=>s+(r-center[k])**2,0),0)/mass);
 const energyScale=q.kinetic+Math.abs(q.potential),velocityScale=Math.sqrt(2*energyScale/mass),radiusScale=rms;
 const momentumScale=Math.sqrt(2*mass*energyScale);
 return {...q,time:state.time,softening,mass,radiusScale,velocityScale,scales:[energyScale,momentumScale,radiusScale*momentumScale]};
}

export function conservationErrors(state,baseline){
 const q=conservedQuantities(state,baseline.softening),difference=[q.energy-baseline.energy,...q.momentum.map((x,k)=>x-baseline.momentum[k]),...q.angular.map((x,k)=>x-baseline.angular[k])];
 const scales=[baseline.scales[0],...Array(3).fill(baseline.scales[1]),...Array(3).fill(baseline.scales[2])];
 return {time:state.time,values:difference.map((value,k)=>Number.isFinite(scales[k])&&scales[k]>0&&Number.isFinite(value)?value/scales[k]:null),difference};
}
