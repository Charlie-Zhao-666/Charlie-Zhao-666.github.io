// This worker owns a real CPython runtime. JS handles transport, not integration.
const INDEX='https://cdn.jsdelivr.net/pyodide/v0.27.7/full/';
let runtimePromise=null,run=null,latestRun=0,queue=Promise.resolve();
const status=stage=>postMessage({type:'status',stage});
async function runtime(){
  if(!runtimePromise)runtimePromise=(async()=>{
    status('loading-runtime');
    const {loadPyodide}=await import(INDEX+'pyodide.mjs');
    const py=await loadPyodide({indexURL:INDEX});
    status('loading-packages');await py.loadPackage('numpy');
    const response=await fetch(new URL('../python/nbody_core.py?v=20261110py1',import.meta.url));
    if(!response.ok)throw new Error(`Python source HTTP ${response.status}`);
    py.runPython(await response.text());
    py.runPython('import json');status('ready');return py;
  })().catch(error=>{runtimePromise=null;throw error;});
  return runtimePromise;
}
function start(py,config){
  py.globals.set('_lab_config_json',JSON.stringify(config));
  py.runPython('_lab_run = LabRun(json.loads(_lab_config_json))');
}
function advance(py,maxSteps,budgetMs){
  py.globals.set('_lab_max_steps',maxSteps);py.globals.set('_lab_budget_ms',budgetMs);
  return JSON.parse(py.runPython('json.dumps(_lab_run.advance(_lab_max_steps, _lab_budget_ms), allow_nan=False)'));
}
async function sample(py,{orbit,options,runId}){
  const duration=options.duration??orbit.duration??orbit.period??orbit.recurrence_time??12;
  const requested=Math.max(1,Math.ceil(options.steps??duration/(orbit.dt||.001)));
  const steps=Math.min(100000,requested),stride=Math.max(1,Math.ceil(steps/799));
  start(py,{initial:orbit,method:'rk4',stepMode:'fixed',baseDt:duration/steps,endTime:duration,softening:orbit.softening||0});
  const frames=[{time:orbit.time||0,positions:orbit.positions,velocities:orbit.velocities}];let count=0,extent=1e-6;
  while(true){
    if(latestRun!==runId)throw new Error('Python run superseded.');
    const batch=advance(py,128,20);
    for(const frame of batch.frames){++count;const s=frame.stateA;for(const p of s.positions)extent=Math.max(extent,Math.hypot(...p));if(count%stride===0||batch.done&&frame===batch.frames.at(-1))frames.push(s);}
    if(batch.error)throw new Error(batch.error);
    if(batch.done)break;
    await new Promise(resolve=>setTimeout(resolve,0));
  }
  return {frames,extent,steps:count,dt:duration/steps,requestedSteps:requested,stepBudgetLimited:steps<requested,complete:true,method:'rk4',duration};
}
async function handle(data){
  if(data.type==='cancel')return;
  try{
    const py=await runtime();if(data.runId!==latestRun)return;
    let result;
    if(data.type==='start'){start(py,data.config);run=data.runId;result={ready:true};}
    else if(data.type==='advance'){if(run!==data.runId)throw new Error('Python run is not initialized.');result=advance(py,data.maxSteps,data.budgetMs);}
    else if(data.type==='sample')result=await sample(py,data);
    else throw new Error('Unknown Python request.');
    if(data.runId===latestRun)postMessage({id:data.id,runId:data.runId,result});
  }catch(error){if(data.runId===latestRun)postMessage({id:data.id,runId:data.runId,error:String(error?.message||error)});}
}
self.onmessage=({data})=>{latestRun=Math.max(latestRun,data.runId);queue=queue.then(()=>handle(data)).catch(error=>console.error(error));};
