import * as THREE from '../vendor/three.module.js';
import { diagnostics } from './physics.js';
import { simplifyTrajectoryFrames } from './trail-sampling.js?v=20261108audit2';

export const BODY_COLORS = ['#efc080','#7cc9e7','#c2a7e2','#a6d7b0','#f39a8c','#dde0ad'];
export const MAX_CAMERA_PITCH = 83*Math.PI/180;
const TRAIL_POINTS=600, RETAINED_TRAIL_POINTS=180;
const clamp01=x=>Math.max(0,Math.min(1,x));
const smooth=x=>{x=clamp01(x);return x*x*(3-2*x);};
const v3 = a => new THREE.Vector3(...a);

export class OrbitScene {
  constructor(container,{onSelect=()=>{},interactive=true,cameraMotion=1,autoFrame=false,acceptedTrailSampling=false}={}) {
    this.reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.container=container; this.onSelect=onSelect; this.interactive=interactive;
    this.acceptedTrailSampling=acceptedTrailSampling;this.trailCapacity=acceptedTrailSampling?4096:TRAIL_POINTS;this.pendingTrailFrames=[];this.lastTrailSample=null;
    this.cameraMotion=cameraMotion;this.autoFrame=autoFrame;this.presentationCamera=null;this.verticalBias=0;this.zoomFactor=1;
    this.scene=new THREE.Scene(); this.group=new THREE.Group(); this.scene.add(this.group);
    this.camera=new THREE.PerspectiveCamera(38,1,.01,500);
    this.renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,powerPreference:'high-performance'});
    this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));
    this.renderer.setClearColor(0x05070c,0); this.renderer.outputColorSpace=THREE.SRGBColorSpace;
    this.renderer.domElement.setAttribute('aria-label','Interactive gravitational simulation');
    this.renderer.domElement.style.cssText='display:block;width:100%;height:100%;touch-action:pan-y;';
    container.appendChild(this.renderer.domElement);
    this.scene.add(new THREE.AmbientLight(0xffffff,2));
    const light=new THREE.DirectionalLight(0xffffff,3); light.position.set(2,4,5); this.scene.add(light);
    this.pointer={x:0,y:0}; this.offset={x:0,y:0}; this.look=new THREE.Vector3(); this.target=new THREE.Vector3();
    this.focusStrength=0; this.extent=1.5; this.bodies=[]; this.paths=[]; this.trails=[]; this.arrows=[];
    this.lastTime=null; this.trailTick=0; this.retainingTrails=false; this.camera.position.set(0,2,7);
    const c=document.createElement('canvas');c.width=c.height=128;
    const ctx=c.getContext('2d');const g=ctx.createRadialGradient(64,64,1,64,64,64);
    g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.12,'rgba(255,255,255,.7)');g.addColorStop(.35,'rgba(255,255,255,.13)');g.addColorStop(1,'rgba(255,255,255,0)');ctx.fillStyle=g;ctx.fillRect(0,0,128,128);
    this.glowTexture=new THREE.CanvasTexture(c);
    let seed=8271; const random=()=>{seed=(seed*16807)%2147483647;return(seed-1)/2147483646;};
    const stars=new Float32Array(900*3);
    for(let i=0;i<900;i++){const a=random()*Math.PI*2,z=random()*2-1,r=22+random()*35;stars.set([r*Math.sqrt(1-z*z)*Math.cos(a),r*Math.sqrt(1-z*z)*Math.sin(a),r*z],i*3);}
    const sg=new THREE.BufferGeometry();sg.setAttribute('position',new THREE.BufferAttribute(stars,3));
    this.stars=new THREE.Points(sg,new THREE.PointsMaterial({color:0x9cb1ce,size:.035,transparent:true,opacity:.65,sizeAttenuation:true}));this.scene.add(this.stars);
    this.raycaster=new THREE.Raycaster();this.ndc=new THREE.Vector2();
    this.clickHandler=e=>{if(!this.interactive)return;const r=container.getBoundingClientRect();this.ndc.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);this.raycaster.setFromCamera(this.ndc,this.camera);let hits=this.raycaster.intersectObjects(this.bodies.map(b=>b.pick));if(hits.length)this.onSelect(hits[0].object.userData.index);};
    this.renderer.domElement.addEventListener('click',this.clickHandler);
    this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(container);this.resize();
  }
  setOrbit(orbit,frames=null,pathFrames=null) {
    for(const obj of [...this.group.children]){this.group.remove(obj);obj.traverse(n=>{n.geometry?.dispose();if(n.material){(Array.isArray(n.material)?n.material:[n.material]).forEach(m=>m.dispose());}});}
    this.orbit=orbit; this.frames=Array.isArray(frames)?frames:(frames?.frames||[]);
    this.pathFrames=pathFrames||this.frames;this.pendingTrailFrames=[];this.lastTrailSample=null;
    this.extent=Math.max(.7,...orbit.positions.flat().map(Math.abs));
    if(this.frames.length) for(const f of this.frames) for(const p of f.positions) this.extent=Math.max(this.extent,...p.map(Math.abs));
    this.baseExtent=this.extent;this.frameExtent=this.extent;
    this.bodies=[];this.paths=[];this.trails=[];this.arrows=[];this.target.set(0,0,0);this.look.set(0,0,0);this.focusStrength=0;this.lastTime=null;this.trailTick=0;this.retainingTrails=false;
    for(let i=0;i<orbit.N;i++){
      const color=BODY_COLORS[i%6],r=this.extent*.038;
      const sphere=new THREE.Mesh(new THREE.SphereGeometry(r,28,20),new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:1.4,roughness:.42,metalness:.12}));
      const glow=new THREE.Sprite(new THREE.SpriteMaterial({map:this.glowTexture,color,transparent:true,opacity:.8,depthWrite:false,blending:THREE.AdditiveBlending}));glow.scale.setScalar(r*9);sphere.add(glow);
      const pick=new THREE.Mesh(new THREE.SphereGeometry(r*2.6,10,8),new THREE.MeshBasicMaterial({visible:false}));pick.userData.index=i;sphere.add(pick);
      this.group.add(sphere);this.bodies.push({sphere,glow,pick,r});
      const pathGeo=new THREE.BufferGeometry();const pts=this.pathFrames.map(f=>v3(f.positions[i]));pathGeo.setFromPoints(pts.length?pts:[v3(orbit.positions[i]),v3(orbit.positions[i])]);
      const line=new THREE.Line(pathGeo,new THREE.LineBasicMaterial({color,transparent:true,opacity:.19,depthWrite:false}));this.group.add(line);this.paths.push(line);
      const trailGeo=new THREE.BufferGeometry();trailGeo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(this.trailCapacity*3),3).setUsage(THREE.DynamicDrawUsage));
      // RGBA vertex colors keep the old end transparent without a hard cut.
      const colors=new Float32Array(this.trailCapacity*4);colors.fill(1);
      trailGeo.setAttribute('color',new THREE.BufferAttribute(colors,4).setUsage(THREE.DynamicDrawUsage));trailGeo.setDrawRange(0,0);
      const trail=new THREE.Line(trailGeo,new THREE.LineBasicMaterial({color,vertexColors:true,transparent:true,opacity:.86,depthWrite:false}));this.group.add(trail);this.trails.push({line:trail,points:[],times:[],lengths:[],historyBlend:NaN});
      const av=new THREE.ArrowHelper(new THREE.Vector3(1,0,0),new THREE.Vector3(),.5,0x8bdce8,.09,.045),af=new THREE.ArrowHelper(new THREE.Vector3(1,0,0),new THREE.Vector3(),.5,0xeec385,.09,.045);
      av.visible=af.visible=false;this.group.add(av,af);this.arrows.push({velocity:av,force:af});
    }
    this.resize();
  }
  setReferenceFrames(frames) {
    this.frames=frames;
    this.pathFrames=frames;
    this.paths.forEach((path,i)=>{
      path.geometry.dispose();
      path.geometry=new THREE.BufferGeometry().setFromPoints(frames.map(f=>v3(f.positions[i])));
      path.visible=true;
    });
  }
  recordAcceptedState(state) {
    if(!this.acceptedTrailSampling||!state.positions.every(p=>p.every(x=>Number.isFinite(x)&&Math.abs(x)<1e30)))return;
    const frame={time:state.time,positions:state.positions};
    const previous=this.pendingTrailFrames.at(-1)||this.lastTrailSample;
    if(previous&&frame.time===previous.time)return;
    if(previous&&frame.time<previous.time){this.pendingTrailFrames=[];this.lastTrailSample=null;for(const tr of this.trails){tr.points=[];tr.times=[];}}
    this.pendingTrailFrames.push(frame);
  }
  flushAcceptedTrail(state) {
    this.recordAcceptedState(state);
    if(!this.pendingTrailFrames.length)return false;
    const input=this.lastTrailSample?[this.lastTrailSample,...this.pendingTrailFrames]:this.pendingTrailFrames;
    const samples=simplifyTrajectoryFrames(input,this.extent*.0006);
    for(let i=0;i<this.trails.length;i++){
      const tr=this.trails[i];
      for(const frame of samples.slice(this.lastTrailSample?1:0)){tr.points.push(...frame.positions[i]);tr.times.push(frame.time);}
      const extra=tr.times.length-this.trailCapacity;
      if(extra>0){tr.points.splice(0,extra*3);tr.times.splice(0,extra);}
    }
    this.lastTrailSample=this.pendingTrailFrames.at(-1);this.pendingTrailFrames=[];return true;
  }
  writeTrail(tr,historyBlend=0,positionsChanged=false) {
    const count=tr.points.length/3,geometry=tr.line.geometry;
    if(positionsChanged){
      const a=geometry.attributes.position;a.array.set(tr.points);a.needsUpdate=true;geometry.setDrawRange(0,count);
      tr.lengths.length=count;
      for(let j=0;j<count;j++)tr.lengths[j]=j===0?0:tr.lengths[j-1]+Math.hypot(tr.points[j*3]-tr.points[j*3-3],tr.points[j*3+1]-tr.points[j*3-2],tr.points[j*3+2]-tr.points[j*3-1]);
      geometry.computeBoundingSphere();
    }
    const blend=clamp01(historyBlend);
    if(!positionsChanged&&blend===tr.historyBlend)return;
    tr.historyBlend=blend;
    const colors=geometry.attributes.color,start=Math.max(0,count-RETAINED_TRAIL_POINTS),length=tr.lengths[count-1]||0,tailStart=tr.lengths[start]||0,tailLength=length-tailStart;
    for(let j=0;j<count;j++){
      const full=count<2?1:smooth(length>1e-12?tr.lengths[j]/length:j/(count-1));
      const tail=count<2?1:j<start?0:smooth(tailLength>1e-12?(tr.lengths[j]-tailStart)/tailLength:(j-start)/Math.max(1,count-start-1));
      colors.array[j*4+3]=full+(tail-full)*blend;
    }
    colors.needsUpdate=true;
  }
  // Rejoin live integration only with actual samples ending at the displayed
  // state. Call immediately before the first non-retained update after journey.
  resumeTrails(frames,time,state=null) {
    const source=Array.isArray(frames)?frames:(frames?.frames||[]);
    const samples=source.filter(f=>Number.isFinite(f.time)&&f.time<=time+1e-10).slice(-TRAIL_POINTS);
    const endpoint=state&&Math.abs(state.time-time)<1e-9?state:null;
    this.trails.forEach((tr,i)=>{
      tr.points=[];tr.times=[];
      for(const f of samples){const p=f.positions?.[i];if(p?.length===3&&p.every(Number.isFinite)){tr.points.push(...p);tr.times.push(f.time);}}
      if(endpoint){
        if(tr.times.length&&Math.abs(tr.times.at(-1)-time)<1e-9){tr.points.splice(-3,3,...endpoint.positions[i]);tr.times[tr.times.length-1]=time;}
        else{tr.points.push(...endpoint.positions[i]);tr.times.push(time);}
      }
      if(tr.times.length>TRAIL_POINTS){tr.points.splice(0,(tr.times.length-TRAIL_POINTS)*3);tr.times.splice(0,tr.times.length-TRAIL_POINTS);}
      this.writeTrail(tr,0,true);tr.line.visible=true;
    });
    this.lastTime=time;this.trailTick=0;this.retainingTrails=false;
  }
  update(state,{vectors=false,selected=-1,selectionBlend=1,trail=true,retainTrail=false,historyBlend=0,softening=0}={}) {
    if(!state||!this.orbit)return;
    const changed=this.lastTime!==state.time; if(changed&&!retainTrail)this.trailTick++;
    const clearTrail=!retainTrail&&(this.retainingTrails||(this.lastTime!==null&&state.time<this.lastTime));
    if(clearTrail)for(const t of this.trails){t.points=[];t.times=[];this.writeTrail(t,0,true);}
    this.retainingTrails=retainTrail;
    const acceptedChanged=this.acceptedTrailSampling&&!retainTrail?this.flushAcceptedTrail(state):false;
    const di=vectors?diagnostics(state,softening):null;
    for(let i=0;i<this.bodies.length;i++){
      const b=this.bodies[i],p=v3(state.positions[i]);b.sphere.position.copy(p);b.glow.material.opacity=selected===i?.7+.3*selectionBlend:.7;b.sphere.scale.setScalar(selected===i?1+.25*selectionBlend:1);
      const tr=this.trails[i];tr.line.visible=trail||retainTrail;
      const record=!this.acceptedTrailSampling&&changed&&!retainTrail&&this.trailTick%2===0;
      if(record){tr.points.push(...state.positions[i]);tr.times.push(state.time);if(tr.points.length>TRAIL_POINTS*3){tr.points.splice(0,3);tr.times.shift();}}
      this.writeTrail(tr,retainTrail?historyBlend:0,record||acceptedChanged);
      for(const [key,arr] of [['velocity',state.velocities[i]],['force',di?.perBody[i]?.force]]){
        const a=this.arrows[i][key];a.visible=!!vectors&&i===selected&&!!arr;
        if(a.visible){const d=v3(arr),l=d.length();if(l<1e-12){a.visible=false;continue;}a.position.copy(p);a.setDirection(d.normalize());const scale=key==='velocity'?.32:.12;const len=Math.min(this.extent*1.15,l*scale*this.extent);a.setLength(Math.max(.025,len),this.extent*.06,this.extent*.025);}
      }
    }
    this.lastTime=state.time;
    this.offset.x+=(this.pointer.x-this.offset.x)*.055;this.offset.y+=(this.pointer.y-this.offset.y)*.055;
    if(this.autoFrame&&!this.presentationCamera){const radius=Math.max(this.baseExtent,...state.positions.map(p=>Math.hypot(...p)*1.08));this.frameExtent+=(radius-this.frameExtent)*.025;}
    const framingTarget=this.target.clone();if(!this.focusStrength)framingTarget.y+=this.verticalBias*this.frameExtent;
    this.look.lerp(framingTarget,this.reduced?1:.065);
    const wanted=this.frameExtent*Math.max(4.5,3.8/this.camera.aspect)*(1-this.focusStrength*.22)*this.zoomFactor;
    this.distance=this.reduced||this.distance==null?wanted:this.distance+(wanted-this.distance)*.065;
    const distance=this.distance;
    if(this.presentationCamera){const pose=this.presentationCamera;this.camera.position.fromArray(pose.position);this.camera.lookAt(v3(pose.target));this.look.fromArray(pose.target);this.distance=this.camera.position.distanceTo(v3(pose.target));}
    else if(this.cameraMotion>1){const yaw=this.offset.x*.16*this.cameraMotion,pitch=Math.max(-MAX_CAMERA_PITCH,Math.min(MAX_CAMERA_PITCH,.1+this.offset.y*.12*this.cameraMotion));this.camera.position.set(this.look.x+distance*Math.sin(yaw)*Math.cos(pitch),this.look.y+distance*Math.sin(pitch),this.look.z+distance*Math.cos(yaw)*Math.cos(pitch));this.camera.lookAt(this.look);}
    else{this.camera.position.set(this.look.x+this.offset.x*this.extent*.5,this.look.y+this.extent*.6+this.offset.y*this.extent*.3,this.look.z+distance);this.camera.lookAt(this.look);}
    this.renderer.render(this.scene,this.camera);
  }
  setCameraOffset(x,y){this.pointer.x=x;this.pointer.y=y;}
  setPresentationCamera(pose){this.presentationCamera=pose;}
  focus(position,strength=1){this.focusStrength=strength;this.target.set(position[0]*strength,position[1]*strength,position[2]*strength);}
  setPathProgress(p){for(const path of this.paths)path.geometry.setDrawRange(0,Math.max(2,Math.round(this.pathFrames.length*p)));}
  projectPosition(position){const v=v3(position).project(this.camera);return{x:(v.x*.5+.5)*this.container.clientWidth,y:(-.5*v.y+.5)*this.container.clientHeight};}
  resize(){const w=Math.max(1,this.container.clientWidth),h=Math.max(1,this.container.clientHeight);this.camera.aspect=w/h;this.camera.updateProjectionMatrix();this.renderer.setSize(w,h,false);}
  dispose(){this.observer.disconnect();this.renderer.domElement.removeEventListener('click',this.clickHandler);this.scene.traverse(n=>{n.geometry?.dispose();if(n.material)(Array.isArray(n.material)?n.material:[n.material]).forEach(m=>m.dispose());});this.glowTexture.dispose();this.renderer.dispose();this.renderer.domElement.remove();}
}
