/** RPC only. All numerical integration in this mode lives in nbody_core.py. */
export function createPythonLabClient({workerFactory=()=>new Worker(new URL('./python-lab-worker.js?v=20261110py1',import.meta.url),{type:'module'}),onStatus=()=>{}}={}){
  let worker=null,runId=0,sequence=0,disposed=false;
  const requests=new Map();
  function rejectPending(message){for(const entry of requests.values())entry.reject(new Error(message));requests.clear();}
  function ensureWorker(){
    if(disposed)throw new Error('Python client is disposed.');
    if(worker)return;
    worker=workerFactory();
    worker.addEventListener('message',({data})=>{
      if(data.type==='status'){onStatus(data.stage);return;}
      const entry=requests.get(data.id);
      if(!entry||entry.runId!==data.runId)return;
      requests.delete(data.id);
      if(data.error)entry.reject(new Error(data.error));else entry.resolve(data.result);
    });
    worker.addEventListener('error',event=>{rejectPending(event.message||'Python worker unavailable.');worker?.terminate();worker=null;onStatus('error');});
  }
  function call(type,payload={}){
    ensureWorker();const id=++sequence;
    return new Promise((resolve,reject)=>{requests.set(id,{resolve,reject,runId});worker.postMessage({id,runId,type,...payload});});
  }
  return {
    reset(config){++runId;rejectPending('Python run superseded.');return call('start',{config});},
    advance({maxSteps=128,budgetMs=20}={}){return call('advance',{maxSteps,budgetMs});},
    sample(orbit,options={}){return call('sample',{orbit,options});},
    cancel(){++runId;rejectPending('Python run superseded.');worker?.postMessage({type:'cancel',runId});},
    dispose(){disposed=true;++runId;rejectPending('Python client disposed.');worker?.terminate();worker=null;},
  };
}
