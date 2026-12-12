// Orthographic rays intersect the same hemisphere or seven octants as WebGL.
// Face numbers match the XY, YZ and ZX density meshes in stellar-cut-sections.
function trace(x,y,basis,octant,hit) {
  const line=1-x*x-y*y;
  if(line<0) return false;
  const t=Math.sqrt(line);
  const {cy,sy,cp,sp,nx,ny,nz}=basis;
  const bx=cy*x+sp*sy*y, by=cp*y, bz=sy*x-sp*cy*y;
  hit.x=bx+nx*t; hit.y=by+ny*t; hit.z=bz+nz*t; hit.face=-1;
  if (hit.z<=0 || octant && (hit.x<=0 || hit.y<=0)) return true;
  // The front surface was removed. Enter the remaining solid at the
  // first coordinate plane encountered on the way to the back surface.
  let crossing=nz>0 ? -bz/nz : -Infinity;
  hit.face=0;
  if(octant && nx>0 && -bx/nx>crossing){crossing=-bx/nx;hit.face=1;}
  if(octant && ny>0 && -by/ny>crossing){crossing=-by/ny;hit.face=2;}
  if(crossing < -t || crossing>t+1e-9) return false;
  hit.x=bx+nx*crossing; hit.y=by+ny*crossing; hit.z=bz+nz*crossing;
  hit.r=Math.hypot(hit.x,hit.y,hit.z);
  return true;
}

export function createCutaway2d(host) {
  const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d');
  host.append(canvas);
  let projection, colors=[], octant=false;
  function setProfile(rgb,section) {
    colors=rgb; octant=section==='octant';
  }
  function draw(scale,yaw,pitch,fraction) {
    const w=host.clientWidth,h=host.clientHeight;
    if (!w || !h) return;
    const dpr=Math.min(devicePixelRatio||1,1.5);
    const cw=Math.round(w*dpr),ch=Math.round(h*dpr);
    if(canvas.width!==cw || canvas.height!==ch){canvas.width=cw;canvas.height=ch;}
    const radius=Math.min(w,h)*.30*scale*dpr;
    if(radius<.25) {ctx.clearRect(0,0,cw,ch);return;}
    const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
    const basis={cy,sy,cp,sp,nx:-cp*sy,ny:sp,nz:cp*cy};
    projection={basis,radius,dpr,cw,ch};
    const left=Math.max(0,Math.floor(cw/2-radius-1)), top=Math.max(0,Math.floor(ch/2-radius-1));
    const width=Math.min(cw-left,Math.ceil(cw/2+radius+1)-left);
    const height=Math.min(ch-top,Math.ceil(ch/2+radius+1)-top);
    const image=ctx.createImageData(width,height), data=image.data,hit={};
    for(let j=0;j<height;j++) for(let i=0;i<width;i++) {
      const x=(left+i+.5-cw/2)/radius,y=(ch/2-top-j-.5)/radius;
      if(!trace(x,y,basis,octant,hit)) continue;
      const k=(j*width+i)*4;
      if(hit.face<0) {
        const light=Math.max(0,Math.min(1,.38-.24*x+.44*y+.38*Math.sqrt(Math.max(0,1-x*x-y*y))));
        data[k]=35+65*light;data[k+1]=54+80*light;data[k+2]=72+88*light;
      } else if(Math.abs(hit.r-fraction)*radius<.85*dpr) {
        data[k]=239;data[k+1]=192;data[k+2]=128;
      } else {
        const index=Math.max(0,Math.min(colors.length-1,Math.round(hit.r*(colors.length-1))));
        const c=colors[index],shade=[1,.95,.90][hit.face];
        data[k]=(c>>>16)*shade;data[k+1]=((c>>8)&255)*shade;data[k+2]=(c&255)*shade;
      }
      data[k+3]=255;
    }
    ctx.clearRect(0,0,cw,ch);ctx.putImageData(image,left,top);
  }
  function pick(e) {
    if(!projection) return null;
    const {basis,radius,dpr,cw,ch}=projection, rect=canvas.getBoundingClientRect(), hit={};
    const x=((e.clientX-rect.left)*dpr-cw/2)/radius,y=(ch/2-(e.clientY-rect.top)*dpr)/radius;
    return trace(x,y,basis,octant,hit) && hit.face>=0 ? Math.min(1,hit.r) : null;
  }
  return {setProfile,draw,pick};
}
