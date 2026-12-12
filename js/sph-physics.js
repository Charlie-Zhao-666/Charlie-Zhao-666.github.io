/**
 * Browser port of the local superbubble_demo/solver.py teaching SPH model.
 * Fixed h, periodic box, adaptive Heun RK2, operator-split cooling.
 * The web wind variant adds mass and thermalized mechanical power at each step.
 * This is a low-resolution teaching model, not a calibrated research result.
 * In 2D, masses/energies refer to a uniform slab 100 pc thick, not axisymmetry.
 */
export const SPH_UNITS=Object.freeze({
  PC:3.0856775814913673e18, MYR:3.15576e13, KB:1.380649e-16,
  MP:1.67262192369e-24, GAMMA:5/3, MU:.61, LENGTH:100*3.0856775814913673e18, SPEED:1e7,
  TIME:100*3.0856775814913673e18/1e7,
  TEMPERATURE:(5/3-1)*.61*1.67262192369e-24*1e14/1.380649e-16,
});
const {MYR,KB,MP,GAMMA,MU,LENGTH,SPEED,TIME,TEMPERATURE}=SPH_UNITS;
const SOLAR_MASS_G=1.98847e33;
const YEAR_SECONDS=MYR/1e6;
// Each selectable tier fills a whole lattice before applying the seed jitter.
export const SPH_RESOLUTIONS = Object.freeze({
  2: Object.freeze({ low: 12 ** 2, standard: 16 ** 2, high: 24 ** 2 }),
  3: Object.freeze({ low: 6 ** 3, standard: 8 ** 3, high: 10 ** 3 }),
});
// Source-free legacy configuration files describe the original supernova model.
const DEFAULTS=Object.freeze({dimension:2,box_pc:200,number_density:.1,initial_temperature:1e4,source:'supernova',wind_mdot_msun_yr:1e-5,wind_speed_km_s:2000,sn_energy_erg:1e51,sn_interval_myr:.05,end_time_myr:.30,cooling:true,mixing:.03,seed:7});
const clock=()=>globalThis.performance?.now?.()??Date.now();
const wrap=(x,box)=>x-box*Math.floor(x/box+.5);
const sum=a=>{let s=0;for(const v of a)s+=v;return s;};
const finished=s=>s.t>=s.end-1e-12;

function configuration(options){
  const c={...DEFAULTS,...options};
  if(![2,3].includes(c.dimension))throw new RangeError('SPH dimension must be 2 or 3.');
  const tiers=SPH_RESOLUTIONS[c.dimension],tier=options.resolution??'standard';
  if(!Object.hasOwn(tiers,tier))throw new RangeError('Unknown SPH resolution.');
  c.particles=options.particles??tiers[tier];
  if(options.resolution!=null && c.particles!==tiers[tier])throw new RangeError('Particle count differs from the selected SPH resolution.');
  if(!Number.isInteger(c.particles)||c.particles<tiers.low||c.particles>1024)throw new RangeError(`Browser ${c.dimension}D SPH supports ${tiers.low}–1024 particles.`);
  for(const k of ['box_pc','number_density','initial_temperature','sn_interval_myr','end_time_myr'])if(!Number.isFinite(c[k])||c[k]<=0)throw new RangeError(k+' must be finite and positive.');
  if(!Number.isFinite(c.sn_energy_erg)||c.sn_energy_erg<0)throw new RangeError('Supernova energy must be finite and nonnegative.');
  if(!['wind','supernova'].includes(c.source))throw new RangeError('Unknown SPH energy source.');
  if(c.source==='wind')for(const key of ['wind_mdot_msun_yr','wind_speed_km_s']){
    if(!Number.isFinite(c[key])||c[key]<=0)throw new RangeError(key+' must be finite and positive.');
  }
  if(!Number.isFinite(c.mixing)||c.mixing<0||c.mixing>1)throw new RangeError('Mixing must be between 0 and 1.');
  if(!Number.isFinite(c.seed))throw new RangeError('Seed must be finite.');
  c.seed=c.seed>>>0;c.cooling=!!c.cooling;
  return c;
}

function randomSource(seed){
  // Reproducible browser jitter. It is not NumPy's PCG64 sequence.
  return()=>{seed=(seed+0x6D2B79F5)>>>0;let t=seed;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};
}

/** initialPositions (optional) uses code units, solely for matching source states. */
export function createSPH(options={},initialPositions=null){
  const config=configuration(options),n=config.particles,dim=config.dimension,box=config.box_pc/100;
  const mass=box**dim/n,h=1.25*mass**(1/dim),rhoUnit=config.number_density*MU*MP,massUnit=rhoUnit*LENGTH**3;
  const s={config,n,dim,box,mass,h,rho_unit:rhoUnit,mass_unit:massUnit,energy_unit:massUnit*SPEED**2,
    kernel_norm:(dim===2?10/(7*Math.PI):1/Math.PI)/h**dim,
    position:new Float64Array(n*dim),velocity:new Float64Array(n*dim),u:new Float64Array(n),rho:new Float64Array(n),
    masses:new Float64Array(n).fill(mass),wind_mass:0,
    t:0,steps:0,events:0,injected:0,radiated:0,compute_seconds:0,last_dt:0,last_injection_radius_pc:0,
    end:config.end_time_myr*MYR/TIME,interval:config.sn_interval_myr*MYR/TIME,pair_count:0,resolved_boundary_reached:false};
  const capacity=n*(n-1)/2;
  s._pairs={i:new Uint16Array(capacity),j:new Uint16Array(capacity),dx:new Float64Array(capacity),dy:new Float64Array(capacity),dz:new Float64Array(capacity),r2:new Float64Array(capacity),gradient:new Float64Array(capacity)};
  if(initialPositions){
    if(initialPositions.length!==n)throw new RangeError('Initial position count differs from particle count.');
    for(let i=0;i<n;i++)for(let k=0;k<dim;k++){const v=initialPositions[i]?.[k];if(!Number.isFinite(v))throw new TypeError('Initial positions must be finite.');s.position[i*dim+k]=wrap(v,box);}
  }else{
    const random=randomSource(config.seed),side=Math.ceil(n**(1/dim)-1e-10),total=side**dim;
    let ids=Array.from({length:total},(_,i)=>i);
    if(total!==n){for(let i=total-1;i>0;i--){const j=Math.floor(random()*(i+1));[ids[i],ids[j]]=[ids[j],ids[i]];}ids=ids.slice(0,n).sort((a,b)=>a-b);}
    for(let i=0;i<n;i++)for(let k=0;k<dim;k++){
      const cell=Math.floor(ids[i]/side**(dim-k-1))%side;
      s.position[i*dim+k]=(cell+.5)*box/side-box/2+(random()*.05-.025)*box/side;
    }
  }
  s.u.fill(config.initial_temperature/TEMPERATURE);s.rho.fill(1);
  s.initial_energy=mass*sum(s.u);injectDue(s);s.rho=geometry(s,s.position);
  return s;
}

function geometry(s,position){
  const {n,dim,box,h,masses,kernel_norm:kn,_pairs:p}=s,rho=new Float64Array(n);
  for(let i=0;i<n;i++)rho[i]=masses[i]*kn;
  const support2=4*h*h;let count=0;
  // At browser resolutions a complete pair scan is bounded and avoids missing
  // neighbors. The source uses cached cell lists for the same compact kernel.
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
    const ia=i*dim,ja=j*dim,dx=wrap(position[ia]-position[ja],box),dy=wrap(position[ia+1]-position[ja+1],box),dz=dim===3?wrap(position[ia+2]-position[ja+2],box):0;
    const r2=dx*dx+dy*dy+dz*dz;if(r2>=support2)continue;
    const r=Math.sqrt(r2),q=r/h;
    const w=kn*(q<1?1-1.5*q*q+.75*q*q*q:.25*(2-q)**3);
    const dw=kn/h*(q<1?-3*q+2.25*q*q:-.75*(2-q)**2);
    rho[i]+=masses[j]*w;rho[j]+=masses[i]*w;
    p.i[count]=i;p.j[count]=j;p.dx[count]=dx;p.dy[count]=dy;p.dz[count]=dz;p.r2[count]=r2;p.gradient[count]=dw/Math.max(r,1e-30);count++;
  }
  s.pair_count=count;return rho;
}

/** SPH pressure/viscosity acceleration and pdV + conservative heat exchange. */
export function evaluateRHS(s,position=s.position,velocity=s.velocity,u=s.u){
  const rho=geometry(s,position),n=s.n,dim=s.dim,p=s._pairs;
  const acceleration=new Float64Array(n*dim),du=new Float64Array(n),sound=new Float64Array(n),pressureRatio=new Float64Array(n),rates=new Float64Array(n);
  for(let i=0;i<n;i++){pressureRatio[i]=(GAMMA-1)*u[i]/rho[i];sound[i]=Math.sqrt(GAMMA*(GAMMA-1)*u[i]);}
  for(let k=0;k<s.pair_count;k++){
    const i=p.i[k],j=p.j[k],ia=i*dim,ja=j*dim,dx=p.dx[k],dy=p.dy[k],dz=p.dz[k],g=p.gradient[k];
    const vx=velocity[ia]-velocity[ja],vy=velocity[ia+1]-velocity[ja+1],vz=dim===3?velocity[ia+2]-velocity[ja+2]:0;
    const approaching=vx*dx+vy*dy+vz*dz,denom=p.r2[k]+.01*s.h*s.h,mu=s.h*Math.min(approaching,0)/denom;
    const meanRho=.5*(rho[i]+rho[j]),meanSound=.5*(sound[i]+sound[j]),viscosity=(-meanSound*mu+2*mu*mu)/meanRho;
    const mi=s.masses[i],mj=s.masses[j],pi=pressureRatio[i],pj=pressureRatio[j],factor=-(pi+pj+viscosity)*g;
    acceleration[ia]+=mj*factor*dx;acceleration[ja]-=mi*factor*dx;
    acceleration[ia+1]+=mj*factor*dy;acceleration[ja+1]-=mi*factor*dy;
    if(dim===3){acceleration[ia+2]+=mj*factor*dz;acceleration[ja+2]-=mi*factor*dz;}
    const compression=approaching*g;
    du[i]+=mj*(pi+.5*viscosity)*compression;du[j]+=mi*(pj+.5*viscosity)*compression;
    if(s.config.mixing){
      const diffusivity=s.config.mixing*s.h*meanSound,conductance=-2*diffusivity/meanRho*p.r2[k]*g/denom,heat=conductance*(u[j]-u[i]);
      du[i]+=mj*heat;du[j]-=mi*heat;rates[i]+=mj*conductance;rates[j]+=mi*conductance;
    }
  }
  let diffusionRate=0;for(const rate of rates)diffusionRate=Math.max(diffusionRate,rate);
  return{acceleration,du,rho,sound,diffusion_rate:diffusionRate};
}

function sourceWeights(s){
  const radius=new Float64Array(s.n);
  for(let i=0;i<s.n;i++){let r2=0;for(let k=0;k<s.dim;k++)r2+=s.position[i*s.dim+k]**2;radius[i]=Math.sqrt(r2);}
  const near=radius.slice().sort()[7],r0=Math.max(.08,1.2*s.h,near*1.01),weights=new Float64Array(s.n);let total=0;
  for(let i=0;i<s.n;i++)if(radius[i]<=r0){weights[i]=Math.exp(-2*(radius[i]/r0)**2);total+=weights[i];}
  for(let i=0;i<s.n;i++)weights[i]/=total;
  s.last_injection_radius_pc=r0*100;
  return weights;
}

function injectDue(s){
  if(s.config.source!=='supernova'||s.config.sn_energy_erg===0)return;
  while(s.events*s.interval<=s.t+1e-12){
    const weights=sourceWeights(s);
    const energy=s.config.sn_energy_erg/s.energy_unit;
    for(let i=0;i<s.n;i++)s.u[i]+=weights[i]*(energy/s.masses[i]);
    s.injected+=energy;s.events++;
  }
}

// The unresolved isotropic wind has zero net momentum and specific mechanical
// energy v_w²/2. Mixing it into a moving parcel conserves mass, momentum and
// total energy; the kinetic energy lost to dilution becomes internal energy.
function depositWind(s,dt){
  const addedMass=s.config.wind_mdot_msun_yr*(dt*TIME/YEAR_SECONDS)*SOLAR_MASS_G/s.mass_unit;
  const specificEnergy=.5*(s.config.wind_speed_km_s*1e5/SPEED)**2;
  const weights=sourceWeights(s);
  for(let i=0;i<s.n;i++){
    if(!weights[i])continue;
    const mass=s.masses[i],dm=addedMass*weights[i],nextMass=mass+dm;
    let speed2=0;
    for(let k=0;k<s.dim;k++){
      const j=i*s.dim+k;
      speed2+=s.velocity[j]**2;
      s.velocity[j]*=mass/nextMass;
    }
    const mixingHeat=.5*mass*speed2*dm/nextMass;
    s.u[i]=(mass*s.u[i]+dm*specificEnergy+mixingHeat)/nextMass;
    s.masses[i]=nextMass;
  }
  s.wind_mass+=addedMass;
  s.injected+=addedMass*specificEnergy;
}

const COOL_SEGMENTS=[[1e7,1e7,1e-22*10**(-.7),.5],[1e5,1e6,1e-22,-.7],[1e4,1e5,1e-22*.1**(-.7),2]];
/** Approximate n_total² Λ(T), exactly integrated at fixed density per segment. */
export function coolSpecificEnergy(config,u,rho,dt){
  if(!config.cooling||dt<=0)return u.slice();
  const cooled=new Float64Array(u.length);
  for(let i=0;i<u.length;i++){
    let temperature=u[i]*TEMPERATURE,remaining=dt*TIME;
    const n=rho[i]*config.number_density;
    for(const [low,reference,coefficient,alpha]of COOL_SEGMENTS){
      if(temperature<=low||remaining<=0)continue;
      const power=1-alpha,a=(GAMMA-1)*n/KB*coefficient/reference**alpha;
      const toEdge=(temperature**power-low**power)/(power*a),used=Math.min(remaining,Math.max(toEdge,0));
      const base=Math.max(temperature**power-power*a*used,1e-100);
      temperature=Math.max(base**(1/power),low);remaining-=used;
    }
    // A cooling floor does not heat gas already colder through expansion.
    cooled[i]=Math.min(u[i],temperature/TEMPERATURE);
  }
  return cooled;
}

function stepOnce(s){
  if(finished(s))return false;
  const started=clock();injectDue(s);
  const x=s.position,v=s.velocity,u=s.u,a=evaluateRHS(s),nd=s.n*s.dim;
  let maxSpeed=0,maxAcceleration=0,maxSound=0,positiveLimit=Infinity;
  for(let i=0;i<s.n;i++){
    let v2=0,a2=0;for(let k=0;k<s.dim;k++){v2+=v[i*s.dim+k]**2;a2+=a.acceleration[i*s.dim+k]**2;}
    maxSpeed=Math.max(maxSpeed,Math.sqrt(v2));maxAcceleration=Math.max(maxAcceleration,Math.sqrt(a2));maxSound=Math.max(maxSound,a.sound[i]);
    positiveLimit=Math.min(positiveLimit,.2*u[i]/(a.du[i]<0?-a.du[i]:1e-100));
  }
  const signal=maxSound+2*maxSpeed;
  let dt=Math.min(.2*s.h/Math.max(signal,1e-10),.2*Math.sqrt(s.h/Math.max(maxAcceleration,1e-20)),.25/Math.max(a.diffusion_rate,1e-20),positiveLimit,.002*MYR/TIME,s.end-s.t);
  if(s.config.source==='supernova'&&s.config.sn_energy_erg>0)dt=Math.min(dt,s.events*s.interval-s.t);
  const up=new Float64Array(s.n),vp=new Float64Array(nd),xp=new Float64Array(nd),unew=new Float64Array(s.n),vnew=new Float64Array(nd),xnew=new Float64Array(nd);
  let okay=false,b;
  for(let attempt=0;attempt<18;attempt++){
    okay=true;for(let i=0;i<s.n;i++){up[i]=u[i]+dt*a.du[i];if(!(up[i]>0)||!Number.isFinite(up[i]))okay=false;}
    if(!okay){dt*=.5;continue;}
    for(let k=0;k<nd;k++){vp[k]=v[k]+dt*a.acceleration[k];xp[k]=wrap(x[k]+dt*v[k],s.box);}
    b=evaluateRHS(s,xp,vp,up);
    for(let i=0;i<s.n;i++){unew[i]=u[i]+.5*dt*(a.du[i]+b.du[i]);if(!(unew[i]>0)||!Number.isFinite(unew[i]))okay=false;}
    for(let k=0;k<nd;k++){
      vnew[k]=v[k]+.5*dt*(a.acceleration[k]+b.acceleration[k]);xnew[k]=wrap(x[k]+.5*dt*(v[k]+vp[k]),s.box);
      if(!Number.isFinite(vnew[k])||!Number.isFinite(xnew[k]))okay=false;
    }
    if(okay)break;dt*=.5;
  }
  if(!okay)throw new Error('SPH integration could not preserve positive internal energy; simulation stopped.');
  if(dt<1e-12||!Number.isFinite(dt))throw new Error('SPH stable time step became too small; simulation stopped.');
  s.position=xnew;s.velocity=vnew;s.u=unew;s.rho=b.rho;
  if(s.config.source==='wind'){
    depositWind(s,dt);
    s.rho=geometry(s,s.position);
  }
  const cooled=coolSpecificEnergy(s.config,s.u,s.rho,dt);
  for(let i=0;i<s.n;i++)s.radiated+=s.masses[i]*(s.u[i]-cooled[i]);
  s.u=cooled;s.t+=dt;s.last_dt=dt;s.steps++;s.compute_seconds+=(clock()-started)/1000;
  return true;
}

/** A bounded batch, with an independently chosen stable dt for every step. */
export function advance(s,steps=1){
  if(!Number.isInteger(steps)||steps<1||steps>64)throw new RangeError('SPH batch must contain 1–64 steps.');
  let count=0;for(;count<steps;count++)if(!stepOnce(s))break;
  return{steps:count,finished:finished(s)};
}

export function diagnostics(s){
  s.rho=geometry(s,s.position);
  let thermal=0,kinetic=0,hotRadius=0,maxTemperature=0,minTemperature=Infinity,minDensity=Infinity,maxDensity=0;
  const momentum=[0,0,0];
  for(let i=0;i<s.n;i++){
    const mass=s.masses[i];thermal+=mass*s.u[i];const temperature=s.u[i]*TEMPERATURE;let r2=0;
    minTemperature=Math.min(minTemperature,temperature);maxTemperature=Math.max(maxTemperature,temperature);minDensity=Math.min(minDensity,s.rho[i]*s.config.number_density);maxDensity=Math.max(maxDensity,s.rho[i]*s.config.number_density);
    for(let k=0;k<s.dim;k++){const v=s.velocity[i*s.dim+k];kinetic+=.5*mass*v*v;r2+=s.position[i*s.dim+k]**2;momentum[k]+=mass*v;}
    if(temperature>3e5)hotRadius=Math.max(hotRadius,Math.sqrt(r2));
  }
  const residual=thermal+kinetic+s.radiated-s.initial_energy-s.injected,scale=Math.max(s.initial_energy+s.injected,1e-30);
  s.resolved_boundary_reached=hotRadius+2*s.h>.46*s.box;
  return{time_myr:s.t*TIME/MYR,step:s.steps,dt_years:s.last_dt*TIME/MYR*1e6,events:s.events,
    wind_mass_msun:s.wind_mass*s.mass_unit/SOLAR_MASS_G,gas_mass_msun:sum(s.masses)*s.mass_unit/SOLAR_MASS_G,
    thermal_erg:thermal*s.energy_unit,kinetic_erg:kinetic*s.energy_unit,radiated_erg:s.radiated*s.energy_unit,injected_erg:s.injected*s.energy_unit,initial_energy_erg:s.initial_energy*s.energy_unit,
    energy_residual_fraction:residual/scale,temperature_max:maxTemperature,temperature_min:minTemperature,number_density_min:minDensity,number_density_max:maxDensity,
    hot_radius_pc:hotRadius*100,h_pc:s.h*100,injection_radius_pc:s.last_injection_radius_pc,pairs:s.pair_count,compute_seconds:s.compute_seconds,boundary_warning:s.resolved_boundary_reached,finished:finished(s),momentum_code:momentum};
}

/** Display arrays use physical units; number_density is n_total, NOT n_H. */
export function snapshot(s,{sectionHistory=false}={}){
  const diagnostic=diagnostics(s),position_pc=[],velocity_km_s=[],temperature_K=[],number_density_cm3=[];
  for(let i=0;i<s.n;i++){
    const p=[0,0,0],v=[0,0,0];for(let k=0;k<s.dim;k++){p[k]=s.position[i*s.dim+k]*100;v[k]=s.velocity[i*s.dim+k]*100;}
    position_pc.push(p);velocity_km_s.push(v);temperature_K.push(s.u[i]*TEMPERATURE);number_density_cm3.push(s.rho[i]*s.config.number_density);
  }
  return{...diagnostic,config:{...s.config},device:'Browser CPU / Float64 SPH',position_pc,velocity_km_s,temperature_K,number_density_cm3,
    ...((diagnostic.finished || sectionHistory) && s.dim===3 ? {
      particle_volume_pc3: Array.from(s.masses,(mass,i)=>mass/s.rho[i]*(LENGTH/SPH_UNITS.PC)**3),
    } : {}),
    model:'Low-resolution teaching SPH; periodic box; phenomenological heat diffusion, not Spitzer conduction.',density_definition:'Total particle number density n_total = rho / (mu m_p), mu = 0.61.'};
}
