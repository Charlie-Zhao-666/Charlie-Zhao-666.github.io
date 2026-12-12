// Called at every accepted numerical step, independently of rendering cadence.
// RMS is integrated over physical time, not averaged over unequal-size steps.
export function createEnergyMonitor(time, energy, scale) {
  return {startTime:time,time,energy,scale,current:0,max:0,maxTime:time,integral:0,steps:0};
}
export function observeEnergy(m,time,energy) {
  if(time<m.time)throw new RangeError('Energy monitor requires increasing physical time.');
  const error=(energy-m.energy)/m.scale;
  if(time===m.time)return error;
  // Match the original Python time_weighted_energy_error: integrate the square
  // of linearly interpolated endpoint errors exactly on each accepted interval.
  m.integral+=(m.current*m.current+m.current*error+error*error)/3*(time-m.time);
  m.current=error;m.time=time;m.steps++;
  if(Math.abs(error)>m.max){m.max=Math.abs(error);m.maxTime=time;}
  return error;
}
export function energyRms(m){return m.time>m.startTime?Math.sqrt(m.integral/(m.time-m.startTime)):0;}

// Keep signed extrema for each series between display refreshes. This prevents
// a narrow close-encounter energy spike disappearing between animation frames.
export function createEnergyEnvelope(){
  let lowA=null,highA=null,lowB=null,highB=null;
  return {
    observe(s){
      if(!lowA||s.a.total<lowA.a.total)lowA=s;
      if(!highA||s.a.total>highA.a.total)highA=s;
      if(s.b){if(!lowB||s.b.total<lowB.b.total)lowB=s;if(!highB||s.b.total>highB.b.total)highB=s;}
    },
    flush(){const samples=[...new Set([lowA,highA,lowB,highB].filter(Boolean))].sort((a,b)=>a.time-b.time);lowA=highA=lowB=highB=null;return samples;},
  };
}
