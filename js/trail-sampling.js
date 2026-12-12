/** Keep actual accepted states. A chord may replace them only within a spatial bound. */
export function simplifyTrajectoryFrames(frames, tolerance) {
  if(frames.length <= 2) return frames.slice();
  if(!(tolerance > 0) || !Number.isFinite(tolerance)) throw new RangeError('Trail tolerance must be positive and finite.');
  const keep=new Uint8Array(frames.length),stack=[[0,frames.length-1]],limit=tolerance*tolerance;
  keep[0]=keep[frames.length-1]=1;
  while(stack.length){
    const [start,end]=stack.pop();let largest=limit,index=-1;
    for(let i=start+1;i<end;i++)for(let body=0;body<frames[start].positions.length;body++){
      const a=frames[start].positions[body],b=frames[end].positions[body],p=frames[i].positions[body];
      const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],den=x*x+y*y+z*z;
      const u=den?Math.max(0,Math.min(1,((p[0]-a[0])*x+(p[1]-a[1])*y+(p[2]-a[2])*z)/den)):0;
      const dx=p[0]-a[0]-u*x,dy=p[1]-a[1]-u*y,dz=p[2]-a[2]-u*z,distance=dx*dx+dy*dy+dz*dz;
      if(distance>largest){largest=distance;index=i;}
    }
    if(index>=0){keep[index]=1;stack.push([start,index],[index,end]);}
  }
  return frames.filter((_,i)=>keep[i]);
}
