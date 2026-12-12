"""Finite bracket scanning, bisection and tangent candidate refinement."""
from dataclasses import dataclass
import math

@dataclass(frozen=True)
class Solution:
    ok: bool = False
    reason: str = 'no_solution'
    launch: float = 0
    tof: float = 0
    x: float = 0
    y: float = 0
    distance: float = 0
    bearing: float = 0
    residual: float = math.inf
    valid_until: float = 0
    version: int = 0

def solve_intercept(predict,table,launch,muzzle=(0,0),max_range=None,previous=None,horizon=60.0,tol=.001,diagnostics=None):
    upper=min(table.range_max,max_range or table.range_max)
    failures={}
    def unavailable(tau,reason):
        if diagnostics is not None:failures[tau]=reason
        return None
    def evaluate(tau):
        p=predict(launch+tau)
        d=math.hypot(p.x-muzzle[0],p.y-muzzle[1])
        if not math.isfinite(d):return unavailable(tau,'non_finite_distance')
        if not table.range_min<=d<=upper:return unavailable(tau,'out_of_range')
        try: f=table.tof(d)-tau
        except ValueError:return unavailable(tau,'ballistic_lookup_failed')
        return (f,p,d) if math.isfinite(f) else unavailable(tau,'non_finite_residual')
    grid=[(i*horizon/120,evaluate(i*horizon/120)) for i in range(121)]
    if diagnostics is not None:
        diagnostics.clear()
        diagnostics.update(launch=launch,horizon=horizon,
            samples=[[t,v[0] if v else None,v[2] if v else None] for t,v in grid],
            sample_reasons={str(i):failures[t] for i,(t,v) in enumerate(grid) if v is None},
            candidates=[],chosen=None)
    roots=[]
    def add(t):
        v=evaluate(t)
        if v is not None and t>0 and abs(v[0])<=tol: roots.append((t,v))
    for (a,va),(b,vb) in zip(grid,grid[1:]):
        if va is None or vb is None: continue
        if abs(va[0])<=tol:add(a)
        if va[0]*vb[0]>0:continue
        for _ in range(32):
            c=(a+b)/2;vc=evaluate(c)
            if vc is None: break
            if abs(vc[0])<=tol/10: add(c); break
            if va[0]*vc[0]<=0:b=c
            else:a,va=c,vc
        else:add((a+b)/2)
    # Minimize |F| near local minima to catch finite-grid near tangencies.
    for i in range(1,len(grid)-1):
        vl,vc,vr=grid[i-1][1],grid[i][1],grid[i+1][1]
        if None in (vl,vc,vr):continue
        if abs(vc[0])>=min(abs(vl[0]),abs(vr[0])):continue
        a,b=grid[i-1][0],grid[i+1][0]
        for _ in range(24):
            l=a+(b-a)/3;r=b-(b-a)/3
            fl,fr=evaluate(l),evaluate(r)
            if fl is None or fr is None:break
            if abs(fl[0])<abs(fr[0]):b=r
            else:a=l
        add((a+b)/2)
    if not roots:
        return Solution(reason='out_of_range' if all(v is None for _,v in grid) else 'no_solution',launch=launch)
    roots.sort(key=lambda r:r[0]);tau,v=roots[0]
    if previous and previous.ok:
        nearby=[r for r in roots if abs(r[0]-tau)<.01]
        tau,v=min(nearby,key=lambda r:abs(r[0]-previous.tof))
    f,p,d=v
    if diagnostics is not None:
        unique={round(t,8):{'tof':t,'residual':value[0],'distance':value[2],
                            'x':value[1].x,'y':value[1].y} for t,value in roots}
        diagnostics['candidates']=list(unique.values())
        diagnostics['chosen']={'tof':tau,'residual':f,'distance':d,'x':p.x,'y':p.y}
    return Solution(True,'ready',launch,tau,p.x,p.y,d,math.atan2(p.y-muzzle[1],p.x-muzzle[0]),f,launch+.35)
