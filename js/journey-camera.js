import * as THREE from '../vendor/three.module.js';

const clamp=x=>Math.max(0,Math.min(1,x));
const blend=x=>{x=clamp(x);return x*x*x*(x*(x*6-15)+10);};
const mix=(a,b,t)=>a+(b-a)*t;
const vector=a=>new THREE.Vector3(...a);

// A single camera handoff owns both the viewport and the pose. Replacing the
// short home viewport with a full-height viewport in one frame changes its
// pixel focal length, even when the world-space camera hasn't moved.
export function createJourneyCamera(scene,{reducedMotion=false}={}){
 let active=false,returning=false,started=0,progress=0,fromRect,fromPosition,fromTarget,fromDirection,lastRect;
 let reference=[],tracked=0,look=new THREE.Vector3(),cruiseDistance=5,shapeKey='',initialHighlight=0,savedOffset={x:0,y:0};
 const space=scene.container,home=document.querySelector('#home'),ui=document.querySelector('#simulationUI'),journey=document.querySelector('#journey');
 const finalDirection=new THREE.Vector3(.12,.12,1).normalize();
 function destinationRect(){
  const stage=document.querySelector('.site-header').getBoundingClientRect(),h=innerHeight;
  if(stage.width<=600)return{left:stage.left+18,top:h*.17,width:stage.width-36,height:h*.28};
  const height=Math.min(h*.55,h-260);
  return{left:stage.left+12+Math.min(56,stage.width*.03),top:(h-height)/2+35,width:stage.width*.44-12,height};
 }
 function focusFor(positions){
  const center=new THREE.Vector3();positions.forEach(p=>center.add(vector(p)));center.multiplyScalar(1/positions.length);
  return center.multiplyScalar(.4).addScaledVector(vector(positions[tracked]),.6);
 }
 function fit(positions,target,direction,rect){
  const right=new THREE.Vector3().crossVectors(new THREE.Vector3(0,1,0),direction).normalize();
  const up=new THREE.Vector3().crossVectors(direction,right).normalize();
  const tan=Math.tan(scene.camera.fov*Math.PI/360),tx=tan*rect.width/rect.height*(1-36/rect.width),ty=tan*(1-36/rect.height);
  let distance=.5;
  positions.forEach((p,i)=>{
   const offset=vector(p).sub(target),r=scene.bodies[i].r*2.7;
   const x=offset.dot(right),y=offset.dot(up),z=offset.dot(direction);
   distance=Math.max(distance,z+r+(Math.abs(x)+r)/tx,z+r+(Math.abs(y)+r)/ty);
  });
  return distance;
 }
 function writeRect(rect){
  if(lastRect&&['left','top','width','height'].every(k=>Math.abs(lastRect[k]-rect[k])<1e-6))return;
  Object.assign(space.style,{left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px',right:'auto',bottom:'auto',transition:'none'});scene.resize();lastRect={...rect};
 }
 function start(state,frames,index=0){
  tracked=index;reference=frames;started=performance.now();active=true;returning=false;progress=0;shapeKey='';lastRect=null;
  initialHighlight=clamp((scene.bodies[tracked].sphere.scale.x-1)/.25);
  const r=space.getBoundingClientRect();fromRect={left:r.left,top:r.top,width:r.width,height:r.height};
  fromPosition=scene.camera.position.clone();fromTarget=scene.look.clone();fromDirection=fromPosition.clone().sub(fromTarget).normalize();look.copy(fromTarget);
  // Keep the heading the visitor was actually viewing when they clicked.
  finalDirection.copy(fromDirection);savedOffset={...scene.offset};
  writeRect(fromRect);space.style.background='transparent';scene.setReferenceFrames(frames);
  scene.paths.forEach(p=>{p.material.opacity=0;});scene.bodies.forEach(b=>b.sphere.visible=true);
  scene.setPresentationCamera({position:fromPosition.toArray(),target:fromTarget.toArray()});
  home.style.display='block';ui.style.opacity='1';journey.style.opacity='0';
 }
 function update(now,dt,state){
  if(!active)return;
  if(returning){updateReturn(now,state);return;}
  progress=reducedMotion?1:clamp((now-started)/1900);
  const p=blend(progress),end=destinationRect(),key=[end.width,end.height].join(':');
  if(key!==shapeKey){
   shapeKey=key;cruiseDistance=.5;
   for(let i=0;i<reference.length;i+=4){const f=reference[i];cruiseDistance=Math.max(cruiseDistance,fit(f.positions,focusFor(f.positions),finalDirection,end));}
   cruiseDistance*=1.08;
  }
  const rect={};for(const k of ['left','top','width','height'])rect[k]=mix(fromRect[k],end[k],p);writeRect(rect);
  const desired=focusFor(state.positions);
  if(progress<1)look.copy(fromTarget).lerp(desired,p);
  else look.lerp(desired,reducedMotion?1:1-Math.exp(-dt*2.8));
  const direction=fromDirection.clone().lerp(finalDirection,p).normalize();
  const initialDistance=fromPosition.distanceTo(fromTarget);
  // Safety fitting uses camera-space depth as well as projected X/Y extent.
  // At the first frame preserve the user's exact view, including manual zoom.
  const safety=fit(state.positions,look,direction,rect);
  const distance=Math.max(mix(initialDistance,cruiseDistance,p),mix(initialDistance,safety,blend(progress/.4)));
  scene.setPresentationCamera({position:look.clone().addScaledVector(direction,distance).toArray(),target:look.toArray()});
  scene.paths.forEach((path,i)=>{path.material.opacity=(i===tracked?.36:.12)*blend((progress-.12)/.7);});
  scene.trails.forEach(t=>{t.line.material.opacity=.86*(1-.5*blend(progress));});
  ui.style.opacity=String(1-blend(progress/.45));
  journey.style.opacity=String(blend((progress-.3)/.7));
  if(progress>=1){home.style.removeProperty('display');ui.style.removeProperty('opacity');journey.style.removeProperty('opacity');}
 }
 function stop(){
  active=false;returning=false;lastRect=null;scene.setPresentationCamera(null);
  ['left','top','width','height','right','bottom','transition','background'].forEach(k=>space.style.removeProperty(k));
  home.style.removeProperty('display');ui.style.removeProperty('opacity');journey.style.removeProperty('opacity');
  scene.trails.forEach(t=>t.line.material.opacity=.86);scene.resize();
 }
 let homeRect,returnOpacity=[];
 function startReturn(state,changeLayout){
  const r=space.getBoundingClientRect();fromRect={left:r.left,top:r.top,width:r.width,height:r.height};
  fromPosition=scene.camera.position.clone();fromTarget=scene.look.clone();fromDirection=fromPosition.clone().sub(fromTarget).normalize();
  returnOpacity=scene.paths.map(path=>path.material.opacity);
  changeLayout();
  ['left','top','width','height','right','bottom'].forEach(k=>space.style.removeProperty(k));space.style.transition='none';
  const dest=space.getBoundingClientRect();homeRect={left:dest.left,top:dest.top,width:dest.width,height:dest.height};
  started=performance.now();active=true;returning=true;progress=0;lastRect=null;writeRect(fromRect);
  scene.setPresentationCamera({position:fromPosition.toArray(),target:fromTarget.toArray()});
  ui.style.opacity='0';scene.setCameraOffset(0,0);
 }
 function updateReturn(now,state){
  progress=reducedMotion?1:clamp((now-started)/1500);const p=blend(progress),rect={};
  for(const k of ['left','top','width','height'])rect[k]=mix(fromRect[k],homeRect[k],p);writeRect(rect);
  const target=fromTarget.clone().multiplyScalar(1-p),direction=fromDirection.clone();
  const radius=Math.max(scene.baseExtent,...state.positions.map(a=>Math.hypot(...a)*1.08));
  const homeDistance=radius*Math.max(4.5,3.8/(homeRect.width/homeRect.height))*scene.zoomFactor;
  const distance=Math.max(mix(fromPosition.distanceTo(fromTarget),homeDistance,p),fit(state.positions,target,direction,rect));
  scene.setPresentationCamera({position:target.clone().addScaledVector(direction,distance).toArray(),target:target.toArray()});
  scene.paths.forEach((path,i)=>path.material.opacity=returnOpacity[i]*(1-p));
  ui.style.opacity=String(blend((progress-.2)/.8));
  if(progress>=1){stop();scene.target.set(0,0,0);scene.look.set(0,0,0);scene.focusStrength=0;scene.frameExtent=radius;scene.distance=distance;scene.offset={...savedOffset};scene.setCameraOffset(savedOffset.x,savedOffset.y);scene.paths.forEach(path=>path.visible=false);}
 }
 return{start,startReturn,update,stop,get returning(){return returning;},get progress(){return progress;},get selectionBlend(){return mix(initialHighlight,1,blend(progress));},get tracked(){return tracked;}};
}
