import { CAMERA_KM, CRITICAL_B, HALF_FIELD_TAN, horizonKm, integrateRay, firstDiskHit,
  inverseRadius, tangentFromImpact } from './schwarzschild-optics.js?v=20261111mass';
import { photoRoll, photoOpacity, PHOTO_HALF_TAN, buildImageMap, imageCoordinates, screenCoordinates, celestialGrid, loadPhoto,
  animateDisk, paintImage } from './black-hole-image.js?v=20261111mass';

const RAD=Math.PI/180;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const words={
  en:{
    ask:'Switch from the grid to the Mingantu night sky to see how its light bends?',keep:'Keep grid',distance:'Camera distance',image:'Observer’s image', path:'Selected ray · orbital plane', background:'Distant background',
    photo:'Mingantu photograph', grid:'Celestial grid', flow:'Disk flow', disk:'Accretion disk', guides:'Shadow boundary',
    tilt:'Disk inclination', pick:'Select a ray', pan:'Move the black hole', reset:'Recenter sky',
    pickHint:'Click or drag across the image to trace a ray. Use the arrow keys for fine adjustments.',
    panHint:'Drag the black hole across the sky. Scroll over the image to move closer or farther.',
    beam:'Example rays', captured:'Captured', winding:'Winds and escapes', escaped:'Escapes',
    critical:'Approaches the photon sphere', horizon:'Event horizon', sphere:'Photon sphere',
    ray:'Vacuum ray', diskHit:'Disk intersection', camera:'toward observer', near:'near-hole view',
    diskAt:'Disk emission at', skyAt:'Light from the distant sky', outside:'Simulated sky beyond the photograph',
    dark:'No background light reaches this pixel', vacuum:'Vacuum trajectory', angle:'Sweep',
    zero:'Radial ray', shade:'Capture boundary', lat:'Sky orientation', load:'Loading Mingantu photograph…',
    fail:'The photograph could not load. The celestial grid is available.', fallback:'Canvas graphics are unavailable in this browser.',
    details:'How this image is calculated', description:'The camera is static at the selected distance from the center. Each pixel sets a launch direction. Spherical symmetry allows rays with the same impact parameter b to share a radial solution. A fourth-order Runge–Kutta integration follows each Schwarzschild light path back to the horizon or to infinity.',
    radii:'Rₛ = 2GM/c² is the horizon’s physical radius. In the observer’s image, the dashed circle marks the capture boundary b = 2.598 Rₛ. In the orbital plane, the unstable circular photon orbit lies at r = 1.5 Rₛ.',
    diskModel:'The opaque, thin disk extends from 3 to 9 Rₛ. The first disk crossing supplies the pixel. Filaments orbit faster toward the inner edge. Motion is slowed for viewing. Brightness and filaments are prescribed, with circular-orbit Doppler and gravitational shifts (bolometric weight g⁴). Warm colors illustrate relative brightness.',
    photoModel:'A sky-only crop from Siheng Zhao’s Mingantu photograph fills one rectangle on the distant sky. Its assigned horizontal angle is 25°. The edges blend into a simulated star field covering the rest of the sky. Strong lensing can produce multiple images of the same patch of sky.',
    diagramNote:'The orbital plane rotates with the selected ray. The diagram uses the areal radius r. A dashed continuation shows where an unobstructed ray would go beyond its first disk crossing.',
    source:'Gralla, Holz & Wald (2019) · shadow and critical curve', field:'Vertical field', sourceAt:'Pixel source',
  },
  zh:{
    ask:'要切换到明安图星空照片，看看星光怎样被黑洞扭曲吗？',keep:'保留网格',distance:'相机距黑洞中心',image:'观察者看到的图像', path:'选中光线的轨道平面', background:'远方背景',
    photo:'明安图银河照片', grid:'天球网格', flow:'亮纹流动', disk:'吸积盘', guides:'阴影边界',
    tilt:'吸积盘倾角', pick:'选择光线', pan:'拖动黑洞', reset:'背景回正',
    pickHint:'点击或拖过观测图即可追踪对应的光线。方向键可以微调位置。',
    panHint:'拖动黑洞，观察沿途的背景怎样弯曲。在图上滚动滚轮可拉近或拉远相机。',
    beam:'示例光线', captured:'落入视界', winding:'绕行后逃逸', escaped:'逃向远方',
    critical:'趋近光子球', horizon:'事件视界', sphere:'光子球', ray:'真空光线',
    diskHit:'与吸积盘相交', camera:'朝向观察者', near:'黑洞附近', diskAt:'吸积盘发光处',
    skyAt:'远方背景', outside:'照片视野外的模拟星空', dark:'没有背景光到达该像素',
    vacuum:'真空轨迹', angle:'扫过角度', zero:'径向光线', shade:'捕获边界',
    lat:'背景朝向', load:'正在载入明安图照片…',fail:'照片载入失败。可以切换到天球网格。',
    fallback:'当前浏览器无法使用画布绘图。', details:'图像的计算方法',
    description:'相机静止在所选的距黑洞中心距离处。每个像素决定一个出射方向。球对称性使碰撞参数 b 相同的光线共用一条径向解。程序用四阶龙格－库塔法反向追踪史瓦西时空中的光线，直到它进入视界或到达无穷远。',
    radii:'Rₛ = 2GM/c² 是视界的物理半径。观测图上的虚线圈标出背景光线被捕获的边界，对应 b = 2.598 Rₛ。轨道平面中的不稳定圆形光子轨道位于 r = 1.5 Rₛ。',
    diskModel:'不透明的几何薄盘位于 3 至 9 Rₛ。像素取光线首次碰到盘面的发光位置。内侧亮纹绕转较快，演示放慢了流动速度。模型指定径向发射强度和亮度条纹，再用圆轨道多普勒效应与引力频移修正总辐射亮度（权重 g⁴）。暖色表示相对亮度。',
    photoModel:'从赵思衡在明安图拍摄的银河照片中裁出一块纯天空区域，放在远方天空的一块矩形上，本演示给它设定的水平张角为 25°。照片边缘逐渐过渡到模拟星空，覆盖其余方向。强透镜效应可使同一片星空出现多个像。',
    diagramNote:'下图把视角转到所选光线的轨道平面，以面积半径 r 作图。若光线碰到盘面，虚线标出移去吸积盘之后的光线延伸方向。',
    source:'Gralla、Holz 与 Wald（2019）· 阴影与临界曲线', field:'垂直视场', sourceAt:'像素光源',
  }
};

function installStyle() {
  if (document.querySelector('link[data-black-hole-lens]')) return;
  const link=document.createElement('link');
  link.rel='stylesheet';
  link.dataset.blackHoleLens='';
  link.href=new URL('../css/black-hole-lens.css?v=20261111mass',import.meta.url).href;
  document.head.append(link);
}

function diagram(canvas,ray,hit,language) {
  const ctx=canvas.getContext('2d');
  if (!ctx) return;
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if (!w || !h) return;
  const dpr=Math.min(2,window.devicePixelRatio||1);
  canvas.width=Math.round(w*dpr); canvas.height=Math.round(h*dpr);
  ctx.setTransform(dpr,0,0,dpr,0,0);
  const labels=words[language], scale=Math.min((h-42)/(2*Math.max(4.2,ray.b*1.1)),(w-32)/15);
  const ox=w/2, oy=h/2+6, extentX=w/(2*scale)+2, extentY=h/(2*scale)+2;
  const x=r=>ox+r*scale, y=r=>oy-r*scale;
  ctx.fillStyle='#080e18'; ctx.fillRect(0,0,w,h);
  ctx.strokeStyle='#263342';ctx.lineWidth=1;
  ctx.beginPath();ctx.moveTo(0,oy);ctx.lineTo(w,oy);ctx.moveTo(ox,0);ctx.lineTo(ox,h);ctx.stroke();
  ctx.setLineDash([3,4]);ctx.strokeStyle='#a6b5c8';
  ctx.beginPath();ctx.arc(ox,oy,scale*1.5,0,2*Math.PI);ctx.stroke();ctx.setLineDash([]);
  ctx.fillStyle='#010203';ctx.strokeStyle='#ebc38c';
  ctx.beginPath();ctx.arc(ox,oy,scale,0,2*Math.PI);ctx.fill();ctx.stroke();
  const points=[];
  if (ray.b===0) {
    points.push([Math.min(ray.observer,extentX),0,0],[1,0,0]);
  } else {
    const step=Math.min(ray.step,ray.endPhi/180);
    for(let phi=0;phi<ray.endPhi;phi+=step) {
      const r=1/inverseRadius(ray,phi);
      points.push([r*Math.cos(phi),r*Math.sin(phi),phi]);
    }
    if(ray.endU>0) points.push([Math.cos(ray.endPhi)/ray.endU,Math.sin(ray.endPhi)/ray.endU,ray.endPhi]);
    else {
      const last=points.at(-1);
      const far=4*Math.max(extentX,extentY,Math.hypot(last[0],last[1]));
      points.push([far*Math.cos(ray.endPhi),far*Math.sin(ray.endPhi),ray.endPhi]);
    }
  }
  ctx.save();ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();
  ctx.strokeStyle='#8fd8ed';ctx.lineWidth=1.9;
  ctx.beginPath();ctx.moveTo(x(points[0][0]),y(points[0][1]));
  let passed=false;
  for(let i=1;i<points.length;i++) {
    const [px,py,angle]=points[i];
    if (hit && !passed && angle>=hit.phi) {
      const hx=x(hit.radius*Math.cos(hit.phi)), hy=y(hit.radius*Math.sin(hit.phi));
      ctx.lineTo(hx,hy);ctx.stroke();ctx.beginPath();ctx.moveTo(hx,hy);ctx.setLineDash([3,4]);passed=true;
    }
    ctx.lineTo(x(px),y(py));
  }
  ctx.stroke();ctx.setLineDash([]);
  const arrow=points.findIndex(([px,py],i)=>i>0 && Math.abs(px)<extentX*0.6 && Math.abs(py)<extentY*0.69);
  if (arrow>0 || ray.b===0) {
    const i=ray.b===0 ? 1 : arrow;
    const [ax,ay]=points[i], [bx,by]=points[i-1];
    const a=Math.atan2(by-ay,ax-bx);
    ctx.save();ctx.translate(ray.b===0 ? x(3) : x(ax),y(ay));ctx.rotate(a);
    ctx.fillStyle='#a3e8f9';ctx.beginPath();ctx.moveTo(3,0);ctx.lineTo(-5,-3.5);ctx.lineTo(-5,3.5);
    ctx.closePath();ctx.fill();ctx.restore();
  }
  if(hit) {
    ctx.fillStyle='#ffcb7d'; ctx.beginPath();
    ctx.arc(x(hit.radius*Math.cos(hit.phi)),y(hit.radius*Math.sin(hit.phi)),3.5,0,2*Math.PI);ctx.fill();
  }
  ctx.restore();
  ctx.font='12px Manrope, sans-serif';ctx.textAlign='right';ctx.fillStyle='#adbccd';
  ctx.fillText(labels.camera+' →',w-10,h-12);
  ctx.strokeStyle='#8394a7'; ctx.beginPath();ctx.moveTo(12,h-20);ctx.lineTo(12+2*scale,h-20);ctx.stroke();
  ctx.textAlign='left';ctx.fillText('2 Rₛ',12,h-5);
}

export function createBlackHoleLens(host,{lang='en',mass=5}={}) {
  installStyle();
  host.innerHTML=`<section class="bh-lens">
    <div class="bh-actions bh-offer"><strong data-t="ask"></strong><button type="button" data-bg="grid" data-t="keep"></button><button type="button" data-bg="photo" data-t="photo"></button></div>
    <div class="bh-plots"><figure class="bh-image-figure">
      <figcaption><strong data-t="image"></strong><span class="bh-scale"></span></figcaption>
      <div class="bh-frame"><canvas class="bh-image" tabindex="0" role="img"></canvas><span class="bh-critical" hidden></span><span class="bh-probe"></span><p class="bh-message" role="status" hidden></p></div>
      <p class="bh-hint"></p>
    </figure><figure class="bh-path-figure">
      <figcaption><strong data-t="path"></strong></figcaption>
      <canvas class="bh-path" role="img"></canvas>
      <div class="bh-legend"><span><i class="bh-hor-key"></i><b data-t="horizon"></b></span><span><i class="bh-sphere-key"></i><b data-t="sphere"></b></span><span><i class="bh-hit-key"></i><b data-t="diskHit"></b></span></div>
    </figure></div>
    <div class="bh-readout" aria-live="polite"><span class="bh-fate"></span><span class="bh-measure"></span><span class="bh-source"></span></div>
    <div class="bh-controls">
      <label class="bh-source-control"><span data-t="background"></span><select class="bh-bg"><option value="grid" data-t="grid"></option><option value="photo" data-t="photo"></option></select></label>
      <label class="bh-source-control bh-distance-control"><span data-t="distance"></span><output class="bh-distance-value"></output><input class="bh-distance" type="range" min="200" max="1800" step="1" value="560"></label>
      <label class="bh-check"><input type="checkbox" class="bh-disk" checked><span data-t="disk"></span></label>
      <label class="bh-check bh-flow-control"><input type="checkbox" class="bh-flow"><span data-t="flow"></span></label>
      <label class="bh-check"><input type="checkbox" class="bh-guide" checked><span data-t="guides"></span></label>
      <label class="bh-tilt-control"><span data-t="tilt"></span><output></output><input class="bh-tilt" type="range" min="0" max="85" value="81" step="1"></label>
    </div>
    <div class="bh-actions"><div class="bh-mode"><button type="button" data-mode="pick" data-t="pick"></button><button type="button" data-mode="pan" data-t="pan"></button></div>
      <button type="button" class="bh-center" data-t="reset" hidden></button><span class="bh-offset" hidden></span>
      <div class="bh-examples" role="group"><span data-t="beam"></span><button type="button" data-b="0" data-t="captured"></button><button type="button" data-b="1.002" data-t="winding"></button><button type="button" data-b="1.52" data-t="escaped"></button></div>
    </div>
    <details class="bh-model"><summary data-t="details"></summary><p class="bh-values"></p><p data-t="description"></p><p data-t="radii"></p><p data-t="diskModel"></p><p data-t="photoModel"></p><p data-t="diagramNote"></p><a href="https://arxiv.org/html/1906.00873v2" target="_blank" rel="noreferrer" data-t="source"></a></details>
  </section>`;
  const $=selector=>host.querySelector(selector);
  const root=$('.bh-lens'), image=$('.bh-image'), path=$('.bh-path'), frame=$('.bh-frame');
  const ctx=image.getContext('2d',{alpha:false});
  const cancel=new AbortController(), eventOptions={signal:cancel.signal};
  const on=(element,event,handler)=>element.addEventListener(event,handler,eventOptions);
  let language=lang==='zh'?'zh':'en', massSolar=mass, visible=true, disposed=false;
  let map=null, grid=null, photo=null, photoState='idle', geometryDirty=true, pixelsDirty=true, pending=0;
  let inputMode='pan', cx=0,cy=0,distance=CAMERA_KM,yaw=0,pitch=0, pointer=null, probeX=0,probeY=0;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const flowControl=$('.bh-flow');
  flowControl.checked=!reduced.matches;
  let timer=0, elapsed=0, lastTick=0, inView=true;
  function stopFlow(){clearTimeout(timer);timer=0;lastTick=0;}
  function scheduleFlow(){
    if(timer || !ctx || !visible || !inView || disposed || document.hidden || !flowControl.checked || !$('.bh-disk').checked)return;
    timer=setTimeout(()=>{
      timer=0;
      const now=performance.now();
      if(lastTick)elapsed+=Math.min(.15,(now-lastTick)/1000);
      lastTick=now;animateDisk(ctx,map,elapsed);scheduleFlow();
    },42);
  }
  const viewport=new IntersectionObserver(entries=>{inView=entries[0].isIntersecting;if(inView)scheduleFlow();else stopFlow();});
  viewport.observe(image);
  on(flowControl,'change',()=>{stopFlow();scheduleFlow();});
  on(reduced,'change',()=>{flowControl.checked=!reduced.matches;stopFlow();scheduleFlow();});
  const observer=()=>distance/horizonKm(massSolar);
  const inclination=()=>Number($('.bh-tilt').value)*RAD;
  const text=()=>words[language];
  function queue(geometry=false,pixels=false) {
    geometryDirty ||= geometry; pixelsDirty ||= pixels;
    if(visible && !disposed && !pending) pending=requestAnimationFrame(render);
  }
  function selectExample(factor) {
    const offset=screenCoordinates(factor*CRITICAL_B,0.33,2,2,observer());
    probeX=cx+offset.x-1;probeY=cy+1-offset.y;
    queue();
  }
  function updateMode() {
    for (const btn of host.querySelectorAll('[data-mode]')) btn.setAttribute('aria-pressed',String(btn.dataset.mode===inputMode));
    const pan=inputMode==='pan';
    image.classList.toggle('bh-drag',pan);
    $('.bh-center').hidden=!pan;$('.bh-offset').hidden=!pan;
    $('.bh-hint').textContent=text()[pan?'panHint':'pickHint'];
    image.setAttribute('aria-label',text().image+'. '+$('.bh-hint').textContent);
  }
  function setLanguage(value) {
    language=value==='zh'?'zh':'en';
    for(const el of host.querySelectorAll('[data-t]')) el.textContent=text()[el.dataset.t];
    $('.bh-tilt').setAttribute('aria-label',text().tilt);
    $('.bh-examples').setAttribute('aria-label',text().beam);
    updateMode();queue();
  }
  function ensureSource() {
    if ($('.bh-bg').value==='grid') { grid ||= celestialGrid();return grid; }
    if (photoState==='idle') {
      photoState='loading';
      loadPhoto().then(source=>{if(!disposed){photo=source;photoState='ready';queue(false,true);}})
        .catch(()=>{if(!disposed){photoState='error';queue(false,true);}});
    }
    return photo;
  }
  function render() {
    pending=0;
    if (!visible || disposed || !frame.clientWidth || !frame.clientHeight) return;
    const t=text(), cssW=frame.clientWidth,cssH=frame.clientHeight;
    cx=clamp(cx,-.88*cssW/cssH,.88*cssW/cssH);yaw=-Math.atan(cx*HALF_FIELD_TAN);
    const scale=Math.min(window.devicePixelRatio||1,1.4,(pointer && inputMode==='pan'?320:720)/cssW,410/cssH);
    const w=Math.max(2,Math.round(cssW*scale)), h=Math.max(2,Math.round(cssH*scale));
    if(image.width!==w || image.height!==h) {image.width=w;image.height=h;geometryDirty=true;}
    const photoMode=$('.bh-bg').value==='photo', disk=$('.bh-disk').checked, tilt=inclination();
    const source=ctx?ensureSource():null;
    const message=!ctx?t.fallback:photoMode && !photo ? t[photoState==='error'?'fail':'load']:'';
    $('.bh-message').textContent=message;$('.bh-message').hidden=!message;
    if(ctx && geometryDirty) {map=buildImageMap(w,h,massSolar,tilt,disk,distance,cx,cy);pixelsDirty=true;}
    if(ctx && pixelsDirty && map) paintImage(ctx,map,source,photoMode,yaw,pitch);
    if(ctx && pixelsDirty && disk && elapsed)animateDisk(ctx,map,elapsed);
    flowControl.disabled=!disk;
    if(disk)scheduleFlow();else stopFlow();
    geometryDirty=false;pixelsDirty=false;
    const obs=observer(), rs=horizonKm(massSolar), critTan=tangentFromImpact(CRITICAL_B,obs);
    const guide=$('.bh-critical');guide.hidden=!$('.bh-guide').checked;
    guide.style.left=(cssW+cx*cssH)/2+'px';guide.style.top=(1-cy)*cssH/2+'px';
    $('.bh-distance-value').textContent=distance+' km';
    const diameter=critTan/HALF_FIELD_TAN*cssH;
    guide.style.width=diameter+'px';guide.style.height=diameter+'px';
    const pin=$('.bh-probe');
    probeX=clamp(probeX,-cssW/cssH,cssW/cssH);probeY=clamp(probeY,-1,1);
    const px=cssW/2+probeX*cssH/2, py=cssH/2-probeY*cssH/2;
    pin.style.left=px+'px';pin.style.top=py+'px';
    const {b,ex,ey}=imageCoordinates(px-cx*cssH/2,py+cy*cssH/2,cssW,cssH,obs);
    const ray=integrateRay(b,obs), hit=disk?firstDiskHit(ray,ey,tilt):null;
    diagram(path,ray,hit,language);
    const fate=ray.fate==='escaped' && ray.endPhi>=2*Math.PI ? t.winding : t[{escaped:'escaped',captured:'captured',critical:'critical'}[ray.fate]];
    $('.bh-fate').textContent=t.vacuum+' · '+fate;
    $('.bh-measure').textContent='b = '+b.toFixed(3)+' Rₛ   ·   '+t.angle+' '+Math.round(ray.endPhi/RAD)+'°';
    let light=t.dark;
    if(hit) light=t.diskAt+' r = '+hit.radius.toFixed(2)+' Rₛ';
    else if(ray.fate==='escaped') {
      light=t.skyAt;
      if(photoMode && photo) {
        const dx=Math.sin(ray.endPhi)*ex,dy=Math.sin(ray.endPhi)*ey,dz=-Math.cos(ray.endPhi);
        const xx=dx*Math.cos(yaw)-dz*Math.sin(yaw),zz=dx*Math.sin(yaw)+dz*Math.cos(yaw);
        const yy=dy*Math.cos(pitch)-zz*Math.sin(pitch),forward=dy*Math.sin(pitch)+zz*Math.cos(pitch);
        const roll=photoRoll(w/h),cr=Math.cos(roll),sr=Math.sin(roll);
        const u=.5+(cr*xx+sr*yy)/(2*forward*PHOTO_HALF_TAN),v=.5-(cr*yy-sr*xx)*photo.width/(2*forward*PHOTO_HALF_TAN*photo.height);
        if(forward<=0 || photoOpacity(photo,u,v)===0)light=t.outside;
      }
    }
    $('.bh-source').textContent=t.sourceAt+' · '+light;
    path.setAttribute('aria-label',t.path+'. '+fate+'. '+$('.bh-measure').textContent);
    $('.bh-scale').textContent='Rₛ = '+rs.toFixed(2)+' km';
    $('.bh-values').textContent=t.horizon+' '+rs.toFixed(2)+' km   ·   '+t.shade+' b = '+(CRITICAL_B*rs).toFixed(2)+' km ('+(Math.atan(critTan)/RAD).toFixed(2)+'°)   ·   '+t.field+' '+(2*Math.atan(HALF_FIELD_TAN)/RAD).toFixed(1)+'°';
    $('.bh-offset').textContent=t.lat+' '+Math.round(yaw/RAD)+'°, '+Math.round(pitch/RAD)+'°';
    $('.bh-tilt-control output').textContent=Math.round(tilt/RAD)+'°';
    $('.bh-tilt').disabled=!disk;
    $('.bh-tilt-control').classList.toggle('bh-off',!disk);
  }
  function panBy(dx,dy) {
    const aspect=frame.clientWidth/Math.max(1,frame.clientHeight);
    cx=clamp(cx+dx,-.88*aspect,.88*aspect);cy=clamp(cy+dy,-.88,.88);
    yaw=-Math.atan(cx*HALF_FIELD_TAN);pitch=-Math.atan(cy*HALF_FIELD_TAN);
    image.dispatchEvent(new Event("lensmove",{bubbles:true}));
    queue(true);
  }
  function pointAt(event) {
    const rect=frame.getBoundingClientRect();
    probeX=(2*(event.clientX-rect.left)-rect.width)/rect.height;
    probeY=1-2*(event.clientY-rect.top)/rect.height;
    queue();
  }
  on(image,'pointerdown',e=>{
    if(e.button!==0 || pointer) return;
    image.setPointerCapture(e.pointerId);pointer={id:e.pointerId,x:e.clientX,y:e.clientY};
    if(inputMode==='pick') pointAt(e);
  });
  on(image,'pointermove',e=>{
    if(!pointer || pointer.id!==e.pointerId) return;
    if(inputMode==='pick') pointAt(e);
    else panBy(2*(e.clientX-pointer.x)/frame.clientHeight,-2*(e.clientY-pointer.y)/frame.clientHeight);
    pointer.x=e.clientX;pointer.y=e.clientY;
  });
  on(image,'lostpointercapture',()=>{pointer=null;queue(true);});
  on(image,'keydown',e=>{
    const direction={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowDown:[0,-1],ArrowUp:[0,1]}[e.key];
    if(!direction)return;
    e.preventDefault();
    const [dx,dy]=direction;
    if(inputMode==='pan') panBy(dx*RAD,dy*RAD);
    else {const step=2*(e.shiftKey?8:1)/frame.clientHeight;probeX+=dx*step;probeY+=dy*step;queue();}
  });
  on(root,'click',e=>{
    const btn=e.target.closest('button');if(!btn)return;
    if(btn.dataset.bg){$('.bh-bg').value=btn.dataset.bg;$('.bh-offer').hidden=true;queue(false,true);}
    if(btn.dataset.b!==undefined){inputMode='pick';updateMode();selectExample(Number(btn.dataset.b));}
    if(btn.dataset.mode){inputMode=btn.dataset.mode;updateMode();}
    if(btn.classList.contains('bh-center')){cx=cy=yaw=pitch=0;queue(true);}
  });
  function offerBackground(){ $('.bh-bg').value='grid';$('.bh-offer').hidden=false;queue(false,true); }
  function setDistance(v){
    const next=clamp(Math.round(v),200,1800);
    if(next===distance)return;
    distance=next;$('.bh-distance').value=distance;queue(true);
    image.dispatchEvent(new Event('lenszoom',{bubbles:true}));
  }
  on($('.bh-distance'),'input',e=>setDistance(+e.target.value));
  image.addEventListener('wheel',e=>{e.preventDefault();const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?frame.clientHeight:1);setDistance(distance*Math.exp(clamp(delta*.0015,-.4,.4)));},{passive:false,signal:cancel.signal});
  on($('.bh-bg'),'change',()=>{$('.bh-offer').hidden=true;queue(false,true);});
  on($('.bh-guide'),'change',()=>queue());
  on($('.bh-disk'),'change',()=>queue(true));
  on($('.bh-tilt'),'input',()=>queue(true));
  const ro=new ResizeObserver(()=>queue());
  ro.observe(frame);ro.observe(path);
  selectExample(1.002);setLanguage(language);
  return {
    setMass(value){if(Number.isFinite(value) && value>0 && value!==massSolar){massSolar=value;queue(true);}},
    resetTutorial(){inputMode="pan";updateMode();cx=cy=yaw=pitch=0;$('.bh-disk').checked=true;flowControl.checked=!reduced.matches;offerBackground();queue(true);},offerBackground,setLanguage,resize(){queue();},
    setVisible(value){visible=Boolean(value);root.hidden=!visible;if(visible)queue();else{stopFlow();cancelAnimationFrame(pending);pending=0;}},
    dispose(){disposed=true;stopFlow();viewport.disconnect();cancel.abort();ro.disconnect();cancelAnimationFrame(pending);root.remove();map=null;photo=null;grid=null;}
  };
}
