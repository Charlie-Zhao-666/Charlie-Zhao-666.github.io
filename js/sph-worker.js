import {createSPH,advance,snapshot} from './sph-physics.js?v=20261111mass';

let state=null;
// The UI requests one bounded batch at a time. No hidden timer advances physics.
self.onmessage=({data})=>{
  const {type,id}=data||{};
  try{
    if(type==='dispose'){state=null;self.close();return;}
    if(type==='init')state=createSPH(data.config||{});
    else if(type==='advance'){
      if(!state)throw new Error('Initialize the SPH worker before advancing it.');
      const steps=data.steps??1;if(!Number.isInteger(steps)||steps<1||steps>8)throw new RangeError('Worker batches support 1–8 steps.');
      advance(state,steps);
    }else if(type!=='snapshot')throw new Error('Unknown SPH worker request.');
    if(!state)throw new Error('Initialize the SPH worker before requesting a snapshot.');
    self.postMessage({type:'snapshot',id,snapshot:snapshot(state,{sectionHistory:true})});
  }catch(error){self.postMessage({type:'error',id,message:error instanceof Error?error.message:String(error)});}
};
