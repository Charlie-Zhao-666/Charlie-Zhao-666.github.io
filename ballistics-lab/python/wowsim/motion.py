"""Shared bounded ship motion and observation-only tracking."""
from dataclasses import dataclass, replace, is_dataclass
from collections import deque
from types import SimpleNamespace
import hashlib
import math
import random
from .geometry import clamp, wrap_angle

@dataclass(frozen=True)
class Limits:
    max_speed: float = 45.0
    max_accel: float = 3.0
    max_omega: float = 0.025
    max_alpha: float = 0.008

@dataclass(frozen=True)
class ShipState:
    x: float = 0.0
    y: float = 0.0
    speed: float = 0.0
    accel: float = 0.0
    yaw: float = 0.0
    omega: float = 0.0
    alpha: float = 0.0

def event_rng(seed, stream, event):
    digest = hashlib.sha256(f'{seed}:{stream}:{event}'.encode()).digest()
    return random.Random(int.from_bytes(digest[:16], 'big'))

def propagate(state, duration, limits=None, step=0.02):
    limits = limits or Limits()
    if duration < 0 or step <= 0 or not math.isfinite(duration):
        raise ValueError('invalid integration time')
    x,y,v,psi,w = state.x,state.y,state.speed,state.yaw,state.omega
    a = clamp(state.accel, -limits.max_accel, limits.max_accel)
    alpha = clamp(state.alpha, -limits.max_alpha, limits.max_alpha)
    if a==0 and alpha==0:
        if abs(w)<1e-12:
            x+=v*math.cos(psi)*duration;y+=v*math.sin(psi)*duration
        else:
            x+=v/w*(math.sin(psi+w*duration)-math.sin(psi))
            y+=v/w*(math.cos(psi)-math.cos(psi+w*duration))
        return ShipState(x,y,v,a,wrap_angle(psi+w*duration),w,alpha)
    remaining = duration
    while remaining > 1e-10:
        h = min(step, remaining)
        # Split at a bound crossing, integrating the motion continuously.
        for value, deriv, lo, hi in ((v,a,0,limits.max_speed), (w,alpha,-limits.max_omega,limits.max_omega)):
            if deriv != 0:
                crossing = ((hi if deriv > 0 else lo)-value)/deriv
                if 1e-10 < crossing < h: h = crossing
        v1 = clamp(v+a*h, 0, limits.max_speed)
        w1 = clamp(w+alpha*h, -limits.max_omega, limits.max_omega)
        vm,wm = (v+v1)/2,(w+w1)/2
        midpsi = psi+w*h/2+(w1-w)*h/8
        x += vm*math.cos(midpsi)*h
        y += vm*math.sin(midpsi)*h
        psi += wm*h
        v,w = v1,w1
        remaining -= h
    return ShipState(x,y,v,a,wrap_angle(psi),w,alpha)

def steer(state, throttle, rudder, dt, limits=None):
    limits = limits or Limits()
    desired_v = clamp(throttle,0,1)*limits.max_speed
    desired_w = clamp(rudder,-1,1)*limits.max_omega
    a = clamp((desired_v-state.speed)/2, -limits.max_accel, limits.max_accel)
    alpha = clamp((desired_w-state.omega)/2, -limits.max_alpha, limits.max_alpha)
    return propagate(replace(state,accel=a,alpha=alpha),dt,limits)

class ManeuverAI:
    def __init__(self, seed=1):
        self.seed, self.index, self.next_change = seed, 0, 0.0
        self.throttle, self.rudder = .65, 0.0
    def command(self,t,state):
        if t >= self.next_change:
            r = event_rng(self.seed,'maneuver',self.index)
            self.index += 1
            self.next_change = t+r.uniform(5,25)
            self.throttle = r.uniform(.3,.95)
            self.rudder = r.choice([0, -.6, .6, -1, 1])
        # Smooth anticipatory return, with ample room for ship turning radius.
        radius = math.hypot(state.x,state.y)
        if radius > 20500:
            inward = math.atan2(-state.y,-state.x)
            self.rudder = clamp(wrap_angle(inward-state.yaw)*2,-1,1)
            self.throttle = min(self.throttle,.6)
        return self.throttle,self.rudder

def _fit(times, values, quadratic):
    """Small weighted least-squares fit; t=0 is latest observation."""
    n = 3 if quadratic else 2
    weights = [math.exp(t/1.0) for t in times]
    a = [[sum(w*t**(i+j) for w,t in zip(weights,times)) for j in range(n)] for i in range(n)]
    b = [sum(w*v*t**i for w,t,v in zip(weights,times,values)) for i in range(n)]
    for i in range(n):
        pivot = max(range(i,n),key=lambda j:abs(a[j][i]))
        a[i],a[pivot],b[i],b[pivot] = a[pivot],a[i],b[pivot],b[i]
        div = a[i][i]
        if abs(div)<1e-12: return (values[-1],0,0)
        a[i] = [x/div for x in a[i]]; b[i]/=div
        for j in range(n):
            if j == i: continue
            scale=a[j][i]
            a[j]=[u-scale*v for u,v in zip(a[j],a[i])];b[j]-=scale*b[i]
    return tuple(b)+((0,) if n==2 else ())

class Track:
    def __init__(self, limits=None, max_age=2.0):
        self.limits, self.max_age = limits or Limits(),max_age
        self.frames=deque(maxlen=16)
        self.estimate=ShipState()
        self.identity=None
        self.last_seq=-1;self.last_arrival=-math.inf
        self.mode='insufficient'
        self.last_quality='waiting'
        self._forecast_key=None;self._forecast=[]
    def clear(self):
        self.frames.clear();self.mode='insufficient';self.estimate=ShipState()
        self.last_seq=-1;self.last_arrival=-math.inf
        self._forecast_key=None;self._forecast=[]
    def push(self,obs):
        identity=(obs.instance_id,obs.battle_id,getattr(obs,'target_id','target'))
        if identity!=self.identity or getattr(obs,'history_reset',False):
            self.clear(); self.identity=identity
        if obs.seq<=self.last_seq or obs.t<=self.last_arrival:return False
        self.last_seq=obs.seq;self.last_arrival=obs.t
        self.last_quality=obs.quality
        status=getattr(obs,'status','live')
        if status in ('waiting','stale','ended'):self.last_quality=status
        if getattr(obs,'availability',None)=='stale':self.last_quality='stale'
        if obs.quality in ('ended','dead') or status=='ended':
            self.clear();self.last_seq=obs.seq;self.last_arrival=obs.t;return False
        if self.last_quality in ('stale','waiting'):return False
        vals=(obs.t,obs.x,obs.y)
        if not obs.visible or obs.quality!='live' or any(v is None or not math.isfinite(v) for v in vals): return False
        if obs.yaw is not None and not math.isfinite(obs.yaw): return False
        measured=getattr(obs,'source_time',None)
        age=getattr(obs,'age',0)
        if measured is None:measured=obs.t-(age or 0)
        if not math.isfinite(measured) or measured>obs.t+1e-9:return False
        if self.frames and measured<=self.frames[-1].t:return False
        obs=replace(obs,t=measured) if is_dataclass(obs) else SimpleNamespace(**dict(vars(obs),t=measured))
        self.frames.append(obs)
        self._estimate()
        return True
    def _estimate(self):
        last=self.frames[-1]
        if len(self.frames)<2:
            self.estimate=ShipState(x=last.x,y=last.y,yaw=last.yaw or 0);return
        times=[f.t-last.t for f in self.frames]
        quadratic=len(self.frames)>=6 and -times[0]>=.4
        _,vx,ax=_fit(times,[f.x for f in self.frames],quadratic)
        _,vy,ay=_fit(times,[f.y for f in self.frames],quadratic)
        speed=math.hypot(vx,vy)
        yaw=last.yaw if last.yaw is not None else (math.atan2(vy,vx) if speed>.2 else self.estimate.yaw)
        a=(2*ax*vx+2*ay*vy)/speed if speed>.2 else 0
        omega=alpha=0
        if all(f.yaw is not None for f in self.frames):
            headings=[self.frames[0].yaw]
            for f0,f1 in zip(self.frames,list(self.frames)[1:]): headings.append(headings[-1]+wrap_angle(f1.yaw-f0.yaw))
            _,omega,a2=_fit(times,headings,quadratic);alpha=2*a2
            self.mode='acceleration' if quadratic else 'constant_turn'
        else: self.mode='linear'
        lim=self.limits
        self.estimate=ShipState(last.x,last.y,clamp(speed,0,lim.max_speed),clamp(a,-lim.max_accel,lim.max_accel),yaw,clamp(omega,-lim.max_omega,lim.max_omega),clamp(alpha,-lim.max_alpha,lim.max_alpha))
    def fresh(self,now):
        return bool(len(self.frames)>=2 and self.last_quality in ('live','ghost','missing') and 0<=now-self.frames[-1].t<=self.max_age)
    def predict(self,t):
        if not self.frames: raise ValueError('no observations')
        horizon=t-self.frames[-1].t
        if not math.isfinite(horizon) or horizon<0:raise ValueError('prediction before last observation or nonfinite time')
        key=(self.estimate,self.frames[-1].t,self.limits)
        if key!=self._forecast_key:
            self._forecast_key=key;self._forecast=[self.estimate]
        step=.25;index=int(horizon/step)
        # Every query uses the same anchored grid, independent of call order.
        while len(self._forecast)<=index:
            self._forecast.append(propagate(self._forecast[-1],step,self.limits,step=step))
        remainder=horizon-index*step
        return propagate(self._forecast[index],remainder,self.limits,step=step)
