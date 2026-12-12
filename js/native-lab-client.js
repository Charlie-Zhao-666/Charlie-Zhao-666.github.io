/** Same-origin local service. No access to a visitor's localhost from the public site. */
export function createNativeLabClient({fetchImpl=(...args)=>fetch(...args)}={}){
  let generation=0,session=null,disposed=false;
  let cancellation=Promise.resolve();
  const clientId=crypto.randomUUID();
  const requests=new Set();
  function cancel(){
    if(requests.size)cancellation=cancellation.then(()=>fetchImpl('/api/native/cancel',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({clientId})})).catch(()=>{});
    ++generation;session=null;for(const request of requests)request.abort();requests.clear();
  }
  async function call(path,body){
    if(disposed)throw new Error('Native client disposed.');
    const epoch=generation,controller=new AbortController();requests.add(controller);
    try{
      const deadline=performance.now()+60000;
      while(true){
        if(epoch!==generation||controller.signal.aborted)throw new Error('Native run superseded.');
        const response=await fetchImpl('/api/native/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,clientId}),signal:controller.signal});
        const result=await response.json();
        if(epoch!==generation)throw new Error('Native run superseded.');
        if(!response.ok&&response.status===409&&path==='start'&&performance.now()<deadline){await new Promise(resolve=>setTimeout(resolve,100));continue;}
        if(!response.ok)throw new Error(result.error||`Native service HTTP ${response.status}`);
        return result;
      }
    }finally{requests.delete(controller);}
  }
  return {
    async reset(config){cancel();const epoch=generation;await cancellation;if(epoch!==generation)throw new Error('Native run superseded.');const result=await call('start',{config});session=result.runId;return result;},
    advance({maxSteps=128}={}){return call('advance',{runId:session,maxSteps});},
    sample(){return Promise.reject(new Error('The original native service supports stored, unsoftened orbits. Use Python in browser or JavaScript for random softened systems.'));},
    cancel,
    dispose(){cancel();disposed=true;},
  };
}
