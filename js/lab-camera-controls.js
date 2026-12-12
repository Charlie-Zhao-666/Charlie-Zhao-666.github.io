import {MAX_CAMERA_PITCH} from './scene.js';

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
/** Shared angular targets for both lab views. All listeners stay on canvases. */
export function initLabCameraControls({getScenes,getEnabled}){
  let amplitude=4,motion=11.2,yaw=0,pitch=.1,zoom=1,zoomTarget=1,drag=null,disposed=false;
  const bindings=new Map();
  const enabled=()=>!disposed&&getEnabled();
  function finishDrag(){
    if(!drag)return;
    const {canvas,id,moved}=drag;drag=null;
    if(moved){const binding=bindings.get(canvas);if(binding)binding.suppressClickUntil=performance.now()+450;}
    canvas.classList.remove('is-dragging');
    if(canvas.hasPointerCapture?.(id))canvas.releasePointerCapture(id);
  }
  function bind(scene){
    const canvas=scene.renderer.domElement;if(bindings.has(canvas))return;
    const binding={removers:[],touchAction:canvas.style.touchAction,tabindex:canvas.getAttribute('tabindex'),suppressClickUntil:0};bindings.set(canvas,binding);
    canvas.style.touchAction='none';canvas.tabIndex=0;
    const listen=(event,fn,options)=>{canvas.addEventListener(event,fn,options);binding.removers.push(()=>canvas.removeEventListener(event,fn,options));};
    listen('pointerdown',event=>{
      if(!enabled()||event.button!==0||!event.isPrimary)return;
      finishDrag();
      const primary=getScenes()[0];
      // Grab the current displayed pose, including unfinished inertia.
      if(primary){yaw=primary.offset.x*.16*primary.cameraMotion;pitch=clamp(.1+primary.offset.y*.12*primary.cameraMotion,-MAX_CAMERA_PITCH,MAX_CAMERA_PITCH);}
      drag={canvas,id:event.pointerId,x:event.clientX,y:event.clientY,startX:event.clientX,startY:event.clientY,moved:false};
      canvas.setPointerCapture(event.pointerId);
    });
    listen('pointermove',event=>{
      if(!enabled()||!drag||drag.canvas!==canvas||event.pointerId!==drag.id)return;
      if(Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY)>5)drag.moved=true;
      if(drag.moved){
        const rect=canvas.getBoundingClientRect(),scale=Math.max(150,Math.min(rect.width,rect.height)),sensitivity=2.8*amplitude;
        yaw-=(event.clientX-drag.x)/scale*.32*sensitivity;
        pitch=clamp(pitch+(event.clientY-drag.y)/scale*.24*sensitivity,-MAX_CAMERA_PITCH,MAX_CAMERA_PITCH);
        canvas.classList.add('is-dragging');event.preventDefault();
        drag.x=event.clientX;drag.y=event.clientY;
      }
    });
    listen('pointerup',event=>{if(drag?.id===event.pointerId)finishDrag();});
    listen('pointercancel',event=>{if(drag?.id===event.pointerId)finishDrag();});
    listen('lostpointercapture',event=>{if(drag?.id===event.pointerId)finishDrag();});
    // Capture precedes OrbitScene's existing body-picker click listener.
    listen('click',event=>{if(performance.now()<binding.suppressClickUntil){event.preventDefault();event.stopImmediatePropagation();}},{capture:true});
    listen('wheel',event=>{
      if(!enabled()||event.ctrlKey||event.metaKey)return;
      let dy=event.deltaY;if(event.deltaMode===1)dy*=16;else if(event.deltaMode===2)dy*=canvas.clientHeight;
      if(!Number.isFinite(dy))return;event.preventDefault();zoomTarget=clamp(zoomTarget*Math.exp(clamp(dy,-200,200)*.0013),.55,2.2);
    },{passive:false});
    listen('keydown',event=>{
      if(!enabled())return;
      const angle=.10*amplitude/4;
      if(event.key==='ArrowLeft')yaw+=angle;else if(event.key==='ArrowRight')yaw-=angle;
      else if(event.key==='ArrowUp')pitch=clamp(pitch-angle,-MAX_CAMERA_PITCH,MAX_CAMERA_PITCH);
      else if(event.key==='ArrowDown')pitch=clamp(pitch+angle,-MAX_CAMERA_PITCH,MAX_CAMERA_PITCH);
      else if(event.key==='+'||event.key==='=')zoomTarget=clamp(zoomTarget*.9,.55,2.2);
      else if(event.key==='-')zoomTarget=clamp(zoomTarget/ .9,.55,2.2);
      else if(event.key==='Home')reset();else return;event.preventDefault();
    });
  }
  function update(dt=1/60){
    if(disposed)return;
    const scenes=getScenes().filter(Boolean);scenes.forEach(bind);
    if(!enabled()){finishDrag();return;}
    const blend=1-Math.exp(-Math.min(.1,Math.max(0,dt))/.14);
    motion+=(2.8*amplitude-motion)*blend;zoom+=(zoomTarget-zoom)*blend;
    const primary=scenes[0];
    for(const scene of scenes){
      // Changing sensitivity does not swing an already chosen camera angle.
      const ratio=scene.cameraMotion>1?scene.cameraMotion/motion:1;
      scene.offset.x*=ratio;scene.offset.y*=ratio;scene.cameraMotion=motion;
      if(scene!==primary){scene.offset.x=primary.offset.x;scene.offset.y=primary.offset.y;}
      scene.zoomFactor=zoom;scene.setCameraOffset(yaw/(.16*motion),(pitch-.1)/(.12*motion));
    }
  }
  function reset(){finishDrag();yaw=0;pitch=.1;zoomTarget=1;}
  return{
    update,reset,suspend:finishDrag,
    setAmplitude(value){amplitude=clamp(Number.isFinite(value)?value:4,3,5);},
    get amplitude(){return amplitude;},
    dispose(){
      finishDrag();disposed=true;
      for(const [canvas,binding]of bindings){binding.removers.forEach(fn=>fn());canvas.style.touchAction=binding.touchAction;if(binding.tabindex===null)canvas.removeAttribute('tabindex');else canvas.setAttribute('tabindex',binding.tabindex);}
      bindings.clear();
    },
  };
}
