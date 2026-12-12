import {
  CAMERA_KM, CRITICAL_B, HALF_FIELD_TAN, DISK_INNER, DISK_OUTER,
  horizonKm, integrateRay, impactFromTangent, tangentFromImpact, inverseRadius
} from './schwarzschild-optics.js?v=20261111mass';

const PI = Math.PI;
const BINS_PER_BRANCH = 1280;
export const PHOTO_HALF_TAN = Math.tan(12.5*PI/180);
const clamp = (v,lo,hi) => Math.max(lo, Math.min(hi,v));

function radialTable(observer, bMax) {
  // Separate capture and escape branches. Quadratic spacing resolves the
  // logarithmically sharp variation near the critical impact parameter.
  return [0,1].map(side => {
    const span = side ? Math.max(1e-6,bMax-CRITICAL_B) : CRITICAL_B;
    const rays = [];
    for(let i=0; i<=BINS_PER_BRANCH; i++) {
      const offset = span*(i/BINS_PER_BRANCH)**2;
      const b = CRITICAL_B+(side?1:-1)*Math.max(1e-9,offset);
      rays.push(integrateRay(Math.max(0,b),observer));
    }
    return {span,rays};
  });
}

function interpolatedDiskHit(a,c,weight,first) {
  const endPhi=a.endPhi+(c.endPhi-a.endPhi)*weight;
  for(let phi=first;phi<endPhi;phi+=PI) {
    const u0=inverseRadius(a,phi), u1=inverseRadius(c,phi);
    const radius=1/(u0+(u1-u0)*weight);
    if(radius>=DISK_INNER && radius<=DISK_OUTER) return {radius,phi};
  }
  return null;
}

const noiseTile=Float32Array.from({length:4096},(_,i)=>{let h=Math.imul(i+1,0x27d4eb2d);h=Math.imul(h^(h>>>15),0x85ebca6b);return ((h^(h>>>13))>>>0)/4294967296;});
function grain(x,y){const ix=Math.floor(x),iy=Math.floor(y);let a=x-ix,b=y-iy;a=a*a*(3-2*a);b=b*b*(3-2*b);
  const at=(i,j)=>noiseTile[(i&63)+64*(j&63)];return (1-b)*((1-a)*at(ix,iy)+a*at(ix+1,iy))+b*((1-a)*at(ix,iy+1)+a*at(ix+1,iy+1));}
// Periodic curved filaments in the disk's own radius and azimuth coordinates.
const angularBins = 512, radialBins = 160;
const texture = new Float32Array(angularBins * radialBins);
const rowSpeeds = new Float32Array(radialBins);
const colors = new Int32Array(4096);
for (let row=0; row<radialBins; row++) {
  const radius = DISK_INNER + (DISK_OUTER-DISK_INNER)*row/(radialBins-1);
  rowSpeeds[row] = .29 * (DISK_INNER/radius)**1.5 * angularBins/(2*PI);
  for (let col=0; col<angularBins; col++) {
    const angle = col*2*PI/angularBins + .6*radius;
    const x=Math.cos(angle), y=Math.sin(angle);
    const curl = grain(radius*.9+x*2, 12+y*2);
    const lane = radius + .44*Math.sin(angle+radius*.7) + .65*curl;
    const long = grain(lane*5 + x*1.5, 9+y*1.5);
    const fine = grain(lane*12 + x*3 + long, 24+y*3);
    texture[row*angularBins+col] = .26 + 2.1*long**2 + .8*fine**3;
  }
}
for(let i=0;i<colors.length;i++) {
  const intensity=1-Math.exp(-i/256);
  colors[i]=1+((Math.round(255*intensity**.37)<<16)|(Math.round(253*intensity**.67)<<8)|Math.round(250*intensity**1.32));
}
function shadeDisk(row, azimuth, weight, offsets) {
  function sample(r) {
    const col = azimuth - offsets[r], base = Math.floor(col), mix = col-base;
    const start = r*angularBins;
    return texture[start+(base&511)]*(1-mix) + texture[start+((base+1)&511)]*mix;
  }
  const low=Math.floor(row), high=Math.min(radialBins-1,low+1);
  const value=sample(low)+(sample(high)-sample(low))*(row-low);
  return colors[Math.min(4095, Math.round(weight*value))];
}
function paintFlow(map,seconds) {
  const flow=map.flow;
  for(let r=0;r<radialBins;r++) flow.offsets[r]=seconds*rowSpeeds[r];
  for(let j=0;j<flow.indices.length;j++) {
    const i=flow.indices[j];
    map.surface[i]=shadeDisk(flow.rows[j],flow.angles[j],flow.weights[j],flow.offsets);
  }
}

export function imageCoordinates(x, y, width, height, observer) {
  const nx=(2*x-width)/height, ny=(height-2*y)/height;
  const radius=Math.hypot(nx,ny);
  return { b:impactFromTangent(radius*HALF_FIELD_TAN,observer),
    ex:radius ? nx/radius : 1, ey:radius ? ny/radius : 0 };
}

export function screenCoordinates(b, azimuth, width, height, observer) {
  const radius=tangentFromImpact(b,observer)/HALF_FIELD_TAN*height/2;
  return { x:width/2+radius*Math.cos(azimuth), y:height/2-radius*Math.sin(azimuth) };
}

let cachedTable;
export function buildImageMap(width,height,mass,inclination,diskEnabled,distance=CAMERA_KM,cx=0,cy=0) {
  const count = width*height;
  const observer = distance / horizonKm(mass);
  // The lens centre stays inside the frame; one table spans all drag positions.
  const maxB = imageCoordinates(-width/2,-height/2,width,height,observer).b;
  if(cachedTable?.observer!==observer || cachedTable.maxB!==maxB) cachedTable={observer,maxB,table:radialTable(observer,maxB)};
  const table=cachedTable.table;
  const skyX=new Float32Array(count), skyY=new Float32Array(count), skyZ=new Float32Array(count);
  const surface=new Int32Array(count); // -1 horizon, 0 sky, positive disk color + 1
  const flow={indices:[],rows:[],angles:[],weights:[],offsets:new Float32Array(radialBins)};
  const sinI=Math.sin(inclination), cosI=Math.cos(inclination);
  for (let y=0;y<height;y++) {
    for (let x=0;x<width;x++) {
      const index=y*width+x;
      const {b,ex,ey}=imageCoordinates(x+0.5-cx*height/2,y+0.5+cy*height/2,width,height,observer);
      const side = b >= CRITICAL_B ? 1 : 0;
      const {span,rays}=table[side];
      const position=Math.min(BINS_PER_BRANCH,Math.sqrt(Math.abs(b-CRITICAL_B)/span)*BINS_PER_BRANCH);
      const i=Math.min(BINS_PER_BRANCH-1,Math.floor(position));
      const fraction=position-i;
      const a=rays[i], c=rays[i+1];
      if (diskEnabled) {
        const first=Math.atan2(cosI,-sinI*ey);
        const hit=interpolatedDiskHit(a,c,fraction,first);
        if (hit) {
          const {radius,phi}=hit, sine=Math.sin(phi);
          const angle=Math.atan2(ey*sine*cosI-Math.cos(phi)*sinI,ex*sine);
          const g=Math.sqrt((1-1.5/radius)/(1-1/observer))/(1+b*ex*sinI/Math.sqrt(2*radius**3));
          const flux=5.1*(DISK_INNER/radius)**2.65*(1-Math.exp(-(radius-DISK_INNER)/.32))*Math.min(1,(DISK_OUTER-radius)/1.65)**2*g**4;
          flow.indices.push(index);
          flow.rows.push(clamp((radius-DISK_INNER)/(DISK_OUTER-DISK_INNER)*(radialBins-1),0,radialBins-1));
          flow.angles.push(angle*angularBins/(2*PI));
          flow.weights.push(flux*256);
          continue;
        }
      }
      if (side === 0) { surface[index]=-1; continue; }
      const phi=a.endPhi+(c.endPhi-a.endPhi)*fraction;
      const sine=Math.sin(phi);
      skyX[index]=ex*sine;
      skyY[index]=ey*sine;
      skyZ[index]=-Math.cos(phi); // positive depth points away from the camera
    }
  }
  const map={width,height,skyX,skyY,skyZ,surface,flow};
  paintFlow(map,0);
  return map;
}

export function celestialGrid() {
  const canvas=document.createElement('canvas');
  canvas.width=4320;
  canvas.height=2160;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.fillStyle='#152034';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.strokeStyle='#42546b';
  ctx.lineWidth=.72;
  ctx.beginPath();
  for(let x=0;x<canvas.width;x+=24) {ctx.moveTo(x,0);ctx.lineTo(x,canvas.height);}
  for(let y=0;y<canvas.height;y+=24) {ctx.moveTo(0,y);ctx.lineTo(canvas.width,y);}
  ctx.stroke();ctx.beginPath();ctx.strokeStyle='#597088';ctx.lineWidth=1.1;
  for(let x=0;x<canvas.width;x+=120){ctx.moveTo(x,0);ctx.lineTo(x,canvas.height);}
  for(let y=0;y<canvas.height;y+=120){ctx.moveTo(0,y);ctx.lineTo(canvas.width,y);}
  ctx.stroke();
  let seed=3784;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  for(let i=0;i<4200;i++) {
    const x=random()*canvas.width;
    const y=(Math.acos(1-2*random())/PI)*canvas.height;
    const light=Math.round(110+130*random()),radius=0.9+2.2*random()**3;
    ctx.fillStyle='rgb('+light+' '+Math.min(255,light+6)+' '+Math.min(255,light+15)+')';
    ctx.beginPath();ctx.arc(x,y,radius,0,2*PI);ctx.fill();
  }
  return ctx.getImageData(0,0,canvas.width,canvas.height);
}

export async function loadPhoto() {
  const img=new Image();
  img.src=new URL('../assets/mingantu-milky-way-original.png',import.meta.url).href;
  await img.decode();
  const canvas=document.createElement('canvas');
  // The original is 1539×1022. This bounded patch contains only sky above
  // the Mingantu dishes. Do not tile the frame or sample the foreground.
  const cropX=225*img.naturalWidth/1539, cropY=0;
  const cropW=800*img.naturalWidth/1539, cropH=660*img.naturalHeight/1022;
  canvas.width=Math.round(cropW*.72);
  canvas.height=Math.round(cropH*.72);
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.imageSmoothingQuality="high";
  ctx.drawImage(img,cropX,cropY,cropW,cropH,0,0,canvas.width,canvas.height);
  const result=ctx.getImageData(0,0,canvas.width,canvas.height),src=result.data.slice(),w=canvas.width;
  // Smooth low-contrast grain; keep distinct stars and the Galactic dust lanes.
  for(let y=1;y<canvas.height-1;y++)for(let x=1;x<w-1;x++){
    const i=(y*w+x)*4;let weight=2,rr=2*src[i],gg=2*src[i+1],bb=2*src[i+2];
    for(const delta of [-w-1,-w,-w+1,-1,1,w-1,w,w+1]){
      const j=i+4*delta,d=(src[i]-src[j])*.25+(src[i+1]-src[j+1])*.5+(src[i+2]-src[j+2])*.25;
      const t=1/(1+d*d/100);weight+=t;rr+=t*src[j];gg+=t*src[j+1];bb+=t*src[j+2];
    }
    result.data[i]=rr/weight;result.data[i+1]=gg/weight;result.data[i+2]=bb/weight;
  }
  // Conservative skyline in original-photo pixels, above the dishes and supports.
  const skyline=[[225,555],[340,690],[450,675],[585,585],[610,590],[676,645],[738,598],[845,510],[895,508],[960,635],[1025,640]];
  let segment=1;
  for(let x=0;x<w;x++){
    const originalX=225+800*x/w;
    while(segment<skyline.length-1 && originalX>skyline[segment][0])segment++;
    const [ax,ay]=skyline[segment-1],[bx,by]=skyline[segment];
    const ceiling=ay+(by-ay)*(originalX-ax)/(bx-ax);
    for(let y=0;y<result.height;y++)result.data[(y*w+x)*4+3]=255*clamp((ceiling-660*y/result.height)/24,0,1);
  }
  result.outerSky = extendedSky(result);
  await fillMissingSky(result);
  return result;
}

async function fillMissingSky(photo) {
  const patch = new Image();
  patch.src = new URL('../assets/mingantu-sky-infill.png', import.meta.url).href;
  try { await patch.decode(); } catch { return; }
  const canvas = document.createElement('canvas');
  canvas.width = photo.width;
  canvas.height = photo.height;
  const ctx = canvas.getContext('2d');
  const scaleX = photo.width / 800, scaleY = photo.height / 660;
  const left = (610 - 225) * scaleX;
  ctx.drawImage(patch, left, 390 * scaleY, 415 * scaleX, 270 * scaleY);
  const generated = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  for (let y = Math.floor(390 * scaleY); y < photo.height; y++) {
    for (let x = Math.ceil(left); x < photo.width; x++) {
      const i = (y * photo.width + x) * 4;
      const original = photo.data[i + 3] / 255;
      if (original === 1) continue;
      const fill = (1 - original) * clamp((x - left) / 14, 0, 1);
      const alpha = original + fill;
      if (!alpha) continue;
      for (let c = 0; c < 3; c++) {
        photo.data[i+c] = (original*photo.data[i+c] + fill*generated[i+c]) / alpha;
      }
      photo.data[i+3] = 255 * alpha;
    }
  }
}

function extendedSky(photo) {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  const color = [0, 0, 0];
  let count = 0;
  // Match the surrounding sky to the exposure at the photograph's edges.
  for (let y = 0; y < photo.height; y += 8) {
    for (let x = 0; x < photo.width; x += 8) {
      if (Math.min(x, y, photo.width - 1 - x, photo.height - 1 - y) > 16) continue;
      const i = (y * photo.width + x) * 4;
      if(photo.data[i+3]<255)continue;
      for (let c = 0; c < 3; c++) color[c] += photo.data[i + c];
      count++;
    }
  }
  ctx.fillStyle = 'rgb(' + color.map(v => Math.max(8, Math.round(.8 * v / count))).join(' ') + ')';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  let seed = 7293;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < 7600; i++) {
    const x = random() * canvas.width;
    const y = Math.acos(1 - 2 * random()) * canvas.height / PI;
    const brightness = 72 + Math.floor(132 * random() ** 3);
    ctx.fillStyle = 'rgb(' + [brightness, brightness + 3, brightness + 9].join(' ') + ')';
    ctx.beginPath();
    ctx.arc(x, y, .35 + .85 * random() ** 3, 0, 2 * PI);
    ctx.fill();
  }
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

function sampleTexture(source,sx,sy,to,at) {
  const {width,height,data}=source;
  const x=clamp(sx*(width-1),0,width-1), y=clamp(sy*(height-1),0,height-1);
  const ix=Math.floor(x), iy=Math.floor(y), dx=x-ix, dy=y-iy;
  const a=(iy*width+ix)*4, b=a+(ix<width-1?4:0);
  const c=a+(iy<height-1?width*4:0), d=c+b-a;
  for(let channel=0;channel<3;channel++) {
    to[at+channel]=(1-dy)*((1-dx)*data[a+channel]+dx*data[b+channel])+
      dy*((1-dx)*data[c+channel]+dx*data[d+channel]);
  }
}

// Rotate the band from its original 68° slope onto the viewport diagonal.
export function photoRoll(aspect){return 68*PI/180-Math.atan2(1,aspect);}
export function photoOpacity(source,u,v){
  if(u<0 || v<0 || u>1 || v>1)return 0;
  return source.data[4*(Math.round(v*(source.height-1))*source.width+Math.round(u*(source.width-1)))+3]/255;
}

export function paintImage(ctx,map,source,photo,yaw,pitch) {
  const frame=ctx.createImageData(map.width,map.height), pixels=frame.data;
  const cy=Math.cos(yaw), sy=Math.sin(yaw), cp=Math.cos(pitch), sp=Math.sin(pitch);
  const photoHalfY=source ? PHOTO_HALF_TAN*source.height/source.width : 1;
  const roll=photoRoll(map.width/map.height), cr=Math.cos(roll),sr=Math.sin(roll);
  const outerColor = new Uint8ClampedArray(3);
  for (let i=0;i<map.surface.length;i++) {
    const k=i*4, code=map.surface[i];
    pixels[k+3]=255;
    if (code>0) {
      const rgb=code-1;
      pixels[k]=rgb>>16; pixels[k+1]=(rgb>>8)&255; pixels[k+2]=rgb&255;
      continue;
    }
    if (code<0) continue;
    if (!source) continue;
    const x=cy*map.skyX[i]-sy*map.skyZ[i];
    const rotatedZ=sy*map.skyX[i]+cy*map.skyZ[i];
    const y=cp*map.skyY[i]-sp*rotatedZ;
    const z=sp*map.skyY[i]+cp*rotatedZ;
    let u,v;
    if (photo) {
      u = z > 0 ? .5 + (cr*x+sr*y) / (2*z*PHOTO_HALF_TAN) : -1;
      v = z > 0 ? .5 - (cr*y-sr*x) / (2*z*photoHalfY) : -1;
      const edge = Math.min(u, v, 1-u, 1-v);
      const opacity=photoOpacity(source,u,v);
      if ((edge < .10 || opacity<1) && source.outerSky) {
        const longitude = .5 + Math.atan2(x,z) / (2*PI);
        const latitude = .5 - Math.asin(clamp(y,-1,1)) / PI;
        sampleTexture(source.outerSky, longitude, latitude, outerColor, 0);
        const blend = clamp(edge / .10, 0, 1);
        const weight = opacity * blend * blend * (3 - 2 * blend);
        if (weight > 0) sampleTexture(source, u, v, pixels, k);
        for (let c=0; c<3; c++) pixels[k+c] = weight*pixels[k+c] + (1-weight)*outerColor[c];
        continue;
      }
      if (edge < 0) continue;
    } else {
      u=0.5+Math.atan2(x,z)/(2*PI); v=0.5-Math.asin(clamp(y,-1,1))/PI;
    }
    sampleTexture(source,u,v,pixels,k);
  }
  map.frame=frame;
  ctx.putImageData(frame,0,0);
  // Bloom comes only from hot disk pixels, never from stars or grid lines.
  if(!map.glow && map.surface.some(code=>code>0)){
    const mask=document.createElement('canvas');mask.width=map.width;mask.height=map.height;
    const m=mask.getContext('2d'),light=m.createImageData(map.width,map.height);
    for(let i=0;i<map.surface.length;i++){const c=map.surface[i]-1;if(c<=0)continue;
      const j=i*4;light.data[j]=c>>16;light.data[j+1]=(c>>8)&255;light.data[j+2]=c&255;
      light.data[j+3]=Math.max(0,((c>>8)&255)-112)*1.55;}
    m.putImageData(light,0,0);map.glow=mask;
  }
  compositeGlow(ctx,map);
}

export function animateDisk(ctx,map,seconds){
  if(!map?.frame || !map.flow.indices.length)return;
  paintFlow(map,seconds);
  const pixels=map.frame.data;
  for(const i of map.flow.indices){const rgb=map.surface[i]-1,k=i*4;pixels[k]=rgb>>16;pixels[k+1]=(rgb>>8)&255;pixels[k+2]=rgb&255;}
  ctx.putImageData(map.frame,0,0);
  compositeGlow(ctx,map);
}
function compositeGlow(ctx,map){
  if(map.glow){ctx.save();ctx.globalCompositeOperation='screen';ctx.globalAlpha=.52;
    ctx.filter='blur('+Math.max(1.3,map.height*.013)+'px)';ctx.drawImage(map.glow,0,0);ctx.restore();}
}
