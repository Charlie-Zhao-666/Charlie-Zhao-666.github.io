import * as THREE from '../vendor/three.module.js';
import {sampleWhiteDwarf} from './white-dwarf-engine.js?v=20261111lab2';
import {createCutaway2d} from './stellar-cutaway-2d.js?v=20261111mass';

const low=new THREE.Color('#204161'), high=new THREE.Color('#e9f1f8');
const shades=[1,.89,.78];
const bands=64;
const axes=[
  [[1,0,0],[0,1,0],[0,0,1]],
  [[0,1,0],[0,0,1],[1,0,0]],
  [[0,0,1],[1,0,0],[0,1,0]],
];

function buildGeometry(octant) {
  const group=new THREE.Group(), faces=[], rings=[], pickable=[];
  const parts=octant ?
    [[0,Math.PI*2,Math.PI/2,Math.PI/2],[Math.PI,Math.PI*1.5,0,Math.PI/2]] :
    [[Math.PI,Math.PI,0,Math.PI]];
  const surfaceMaterial=new THREE.MeshPhongMaterial({color:'#476b89',specular:'#637f95',shininess:24});
  for(const part of parts) {
    const geometry=new THREE.SphereGeometry(1,72,40,...part);
    const mesh=new THREE.Mesh(geometry,surfaceMaterial);
    group.add(mesh); pickable.push(mesh);
  }
  (octant ? axes : axes.slice(0,1)).forEach(([u,v,normal],faceIndex)=>{
    const span=(octant ? .5 : 2)*Math.PI, segments=octant ? 32 : 112;
    const vertices=[], triangles=[], arc=[];
    for(let j=0;j<=bands;j++) {
      for(let i=0;i<=segments;i++) {
        const a=span*i/segments;
        const direction=u.map((k,axis)=>k*Math.cos(a)+v[axis]*Math.sin(a));
        vertices.push(...direction.map(d=>d*j/bands));
        if(j===bands) arc.push(new THREE.Vector3(...direction.map((d,axis)=>d+.003*normal[axis])));
        if(j<bands && i<segments) {
          const k=j*(segments+1)+i;
          triangles.push(k,k+segments+1,k+segments+2,k,k+segments+2,k+1);
        }
      }
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(vertices.length),3));
    geometry.setIndex(triangles);
    const face=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}));
    face.userData.cutFace=true;
    const ring=new THREE.Line(new THREE.BufferGeometry().setFromPoints(arc),new THREE.LineBasicMaterial({color:'#efc080'}));
    group.add(face,ring); faces.push({face,segments,shade:shades[faceIndex]}); rings.push(ring); pickable.push(face);
  });
  const marker=new THREE.Mesh(new THREE.SphereGeometry(.014,16,12),new THREE.MeshBasicMaterial({color:'#ffe0ad'}));
  group.add(marker);
  return {group,faces,rings,marker,pickable};
}

export function createStellarCutaway(host) {
  let renderer;
  try { renderer=new THREE.WebGLRenderer({alpha:true,antialias:true}); } catch { /* Canvas projection below */ }
  const fallback=renderer ? null : createCutaway2d(host);
  const geometries=new Map(), scene=new THREE.Scene(), camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,20);
  camera.position.z=5; camera.lookAt(0,0,0);
  if(renderer) {
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));
    host.append(renderer.domElement);
    scene.add(new THREE.AmbientLight(0xffffff,1.35));
    const light=new THREE.DirectionalLight(0xe1efff,2.6); light.position.set(-2,3,4); scene.add(light);
  }
  let mesh, current=null, mode='', rgb=[];
  function setProfile(solution,section='half') {
    if (solution===current && section===mode) return;
    if (solution!==current) {
      rgb=Array.from({length:bands+1},(_,j)=>low.clone().lerp(high,sampleWhiteDwarf(solution,j/bands).densityFraction));
    }
    current=solution; mode=section;
    if (fallback) {fallback.setProfile(rgb.map(color=>color.getHex()),section);return;}
    if (mesh) mesh.group.visible=false;
    if (!geometries.has(mode)) {
      geometries.set(mode,buildGeometry(section==='octant'));
      scene.add(geometries.get(mode).group);
    }
    mesh=geometries.get(mode); mesh.group.visible=true;
    for (const {face,segments,shade} of mesh.faces) {
      const colors=face.geometry.getAttribute('color');
      for(let j=0;j<=bands;j++) {
        const c=rgb[j];
        for(let i=0;i<=segments;i++) colors.setXYZ(j*(segments+1)+i,c.r*shade,c.g*shade,c.b*shade);
      }
      colors.needsUpdate=true;
    }
  }
  function draw(scale,yaw,pitch,fraction=.45) {
    if (!current) return;
    if (fallback) {fallback.draw(scale,yaw,pitch,fraction);return;}
    const w=host.clientWidth,h=host.clientHeight;
    if (!w || !h) return;
    if (renderer.domElement.clientWidth!==w || renderer.domElement.clientHeight!==h ||
      renderer.domElement.width!==Math.round(w*renderer.getPixelRatio()) || renderer.domElement.height!==Math.round(h*renderer.getPixelRatio())) renderer.setSize(w,h);
    const radius=Math.min(w,h)*.30;
    camera.left=-w/(2*radius); camera.right=-camera.left; camera.top=h/(2*radius); camera.bottom=-camera.top; camera.updateProjectionMatrix();
    mesh.group.scale.setScalar(scale); mesh.group.rotation.set(pitch,yaw,0);
    mesh.rings.forEach(ring=>{ring.visible=fraction>0;ring.scale.setScalar(Math.max(.00001,fraction));});
    mesh.marker.position.set(fraction,.001,.005);
    renderer.render(scene,camera);
  }
  function pick(event) {
    if (fallback) return fallback.pick(event);
    const rect=renderer.domElement.getBoundingClientRect(), ray=new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2),camera);
    const hit=ray.intersectObjects(mesh.pickable,false)[0];
    if (!hit?.object.userData.cutFace) return null;
    return Math.min(1,mesh.group.worldToLocal(hit.point).length());
  }
  function dispose() {
    const materials=new Set();
    scene.traverse(o=>{o.geometry?.dispose(); if(o.material) materials.add(o.material);});
    materials.forEach(m=>m.dispose()); renderer?.dispose(); host.replaceChildren();
  }
  return {setProfile,draw,pick,dispose};
}
