"""Virtual mouse-only control, matched acknowledgement and a bounded plant."""
from dataclasses import dataclass
from bisect import bisect_left
import math
from .geometry import clamp,wrap_angle
from .motion import event_rng

def correction(error,slope,*,mode='adaptive',L=38.0,budget=0.0,floor=4.0,
               ack_delay=.1,delay_scale=.3,step_max=120,bound_remaining=1000,quantum=1):
    if not all(math.isfinite(x) for x in (error,slope,L,budget,ack_delay)) or abs(slope)<1e-6 or L<=0:
        return 0.0
    mag=.9*abs(error)/abs(slope)
    if mode=='adaptive':
        mag=min(mag/(1+ack_delay/delay_scale),max(0,abs(error)-floor-budget)/L)
    mag=min(mag,step_max,bound_remaining)
    if quantum>0:mag=math.floor(mag/quantum)*quantum
    return math.copysign(mag,error*slope)

@dataclass(frozen=True)
class Feedback:
    input_id:int
    t:float
    distance:float
    u:float
    stable:bool
    zoom:int=1

class RangePlant:
    """Nonlinear monotonic camera mapping; only this plant sets elevation.

    D(u)=500+22u+.008u², derivative <=38 m/count on [0,1000].
    The barrel follows a rate-limited elevation, not controller range writes.
    """
    def __init__(self,table,seed=1,input_delay=.1,observation_delay=.05):
        self.table,self.seed=table,seed
        self.input_delay,self.observation_delay=input_delay,observation_delay
        self.mouse_jitter=False;self.noise_bound=0.0
        self.u=350.0;self.zoom=1
        self.camera_distance=self.mapping(self.u)
        lo=max(table.range_min,500);hi=min(table.range_max,30500)
        self.distances=[lo+(hi-lo)*i/600 for i in range(601)]
        self.elevations=[table.solve_range(d).elevation for d in self.distances]
        self.elevation=table.solve_range(self.camera_distance).elevation
        self.desired_elevation=self.elevation
        self.pending=None
        self.log=[]
        self.distance=self.camera_distance
    @staticmethod
    def mapping(u):return 500+22*u+.008*u*u
    @staticmethod
    def input_for_distance(distance):
        return clamp((-22+math.sqrt(22*22+.032*(distance-500)))/.016,0,1000)
    def _range(self,e):
        i=clamp(bisect_left(self.elevations,e),1,len(self.elevations)-1)
        f=(e-self.elevations[i-1])/(self.elevations[i]-self.elevations[i-1])
        return self.distances[i-1]+f*(self.distances[i]-self.distances[i-1])
    def submit(self,input_id,du,t,solution_version):
        if self.pending is not None:return False
        self.pending={'inputId':input_id,'solutionVersion':solution_version,'t_send':t,
                      't_apply':t+self.input_delay,'t_ack':None,'du':du,'applied':False,'stable_since':None}
        return True
    def cancel_pending(self,t,reason='mode_changed'):
        """Invalidate an old controller command without moving the barrel."""
        if self.pending is not None:
            self.log.append(dict(self.pending,cancelled=True,cancelled_at=t,reason=reason))
            self.pending=None
        self.desired_elevation=self.elevation
        self.camera_distance=self.distance
    def set_manual_distance(self,distance,input_id,t):
        """Apply an already delayed virtual input; elevation still rate-limits."""
        distance=clamp(distance,self.distances[0],self.distances[-1])
        # Inverse of the same D(u) camera mapping used by automatic control.
        self.u=self.input_for_distance(distance)
        if self.mouse_jitter:
            self.u=clamp(self.u+event_rng(self.seed,'manual_mouse',input_id).uniform(-1,1),0,1000)
        self.camera_distance=clamp(self.mapping(self.u),self.distances[0],self.distances[-1])
        self.desired_elevation=self.table.solve_range(self.camera_distance).elevation
    def tick(self,t,dt):
        p=self.pending
        if p and not p['applied'] and t+1e-9>=p['t_apply']:
            jitter=event_rng(self.seed,'mouse',p['inputId']).uniform(-1,1) if self.mouse_jitter else 0
            self.u=clamp(self.u+p['du']+jitter,0,1000)
            self.camera_distance=clamp(self.mapping(self.u),self.distances[0],self.distances[-1])
            self.desired_elevation=self.table.solve_range(self.camera_distance).elevation
            p['applied']=True
        self.elevation+=clamp(self.desired_elevation-self.elevation,-.08*dt,.08*dt)
        self.distance=self._range(self.elevation)
        if p and p['applied'] and abs(self.elevation-self.desired_elevation)<1e-8:
            if p['stable_since'] is None:p['stable_since']=t
            if t-p['stable_since']+1e-9>=self.observation_delay:
                p['t_ack']=t
                noise=event_rng(self.seed,'feedback',p['inputId']).uniform(-self.noise_bound,self.noise_bound)
                feedback=Feedback(p['inputId'],t,self.distance+noise,self.u,True,self.zoom)
                self.log.append(dict(p,u=self.u,distance=feedback.distance))
                self.pending=None
                return feedback
        return None

class VerticalController:
    def __init__(self,mode='adaptive'):
        self.mode=mode;self.slope=None;self.pending=None;self.last=None
        self.status='calibrating';self.holding=False;self.next_command=0
        self.ack_delay=.2;self.input_id=0;self.iterations=0;self.overshoots=0
        self.stop=12.0;self.resume=25.0;self.L=38.0;self.total_iterations=0
        self.needs_remeasure=False
        self.log=[];self.last_target=None;self.safe=False;self.bracket=[];self.failures=0
    def sent(self,input_id,t,d,u,version,target=None):
        self.pending={'id':input_id,'t':t,'d':d,'u':u,'version':version,'target':target}
        self.safe=False
    def accept(self,feedback):
        p=self.pending
        if p is None or feedback.input_id!=p['id'] or not feedback.stable:return False
        if not all(math.isfinite(v) for v in (feedback.t,feedback.distance,feedback.u)) or feedback.t<p['t']:
            return False
        if self.last and feedback.t<self.last.t:return False
        self.ack_delay=max(.001,feedback.t-p['t'])
        du=feedback.u-p['u'];dd=feedback.distance-p['d']
        valid_zoom=self.last is None or self.last.zoom==feedback.zoom
        if abs(du)>.05 and valid_zoom:
            candidate=dd/du
            if 1<candidate<=self.L*1.1:
                self.slope=candidate;self.safe=True;self.failures=0
            else:
                self.slope=None;self.safe=False;self.failures+=1;self.status='invalid_slope'
        if not valid_zoom:
            self.slope=None;self.bracket.clear();self.safe=False
        target=p['target']
        if target is not None:
            before=target-p['d'];after=target-feedback.distance
            if before*after<0 and abs(after)>self.stop:
                self.overshoots+=1;self.slope=None;self.safe=False;self.status='overshoot_reprobe'
                self.bracket=[(p['u'],p['d']),(feedback.u,feedback.distance)]
            self.log.append({'inputId':p['id'],'t':feedback.t,'target':target,'before_error':before,
                             'after_error':after,'ack_delay':self.ack_delay,'mode':self.mode,
                             'budget_cancelled':p.get('budget_cancelled',False)})
        if p.get('budget_cancelled'):
            self.safe=False;self.bracket.clear();self.status='reference_changed_remeasure';self.needs_remeasure=True
        self.last=feedback;self.pending=None
        return True
    def update(self,t,target,plant,version,seed,interval_jitter=False,reference_rate=0):
        self.stop=65.0 if plant.mouse_jitter else 12.0
        self.resume=105.0 if plant.mouse_jitter else 25.0
        if self.pending:
            planned=self.pending.get('target')
            if planned is not None and abs(target-planned)>self.pending.get('budget',0):
                self.pending['budget_cancelled']=True
                self.safe=False
            if t-self.pending['t']>5:self.status='feedback_timeout';self.safe=False
            else:self.status='awaiting_ack'
            return
        if t<self.next_command:return
        if self.last_target is not None and abs(target-self.last_target)>2000:
            self.slope=None;self.bracket.clear();self.safe=False;self.iterations=0
        self.last_target=target
        d=self.last.distance if self.last else plant.distance
        e=target-d
        if self.needs_remeasure and self.last and t-self.last.t<=.2 and self.slope is not None:
            self.safe=True;self.needs_remeasure=False;self.status='reference_remeasured'
        if self.safe and self.holding and abs(e)<=self.resume:
            self.status='holding';self.iterations=0;return
        if self.safe and self.slope is not None and abs(e)<=self.stop:
            self.holding=True;self.status='holding';self.iterations=0;return
        self.holding=False
        if self.failures>=4:self.status='repeated_invalid_feedback';return
        if self.iterations>=300:self.status='iteration_limit';self.safe=False;return
        budget=plant.noise_bound+(self.L if plant.mouse_jitter else 0)+abs(reference_rate)*self.ack_delay
        if self.slope is None:
            du=4 if plant.u<995 else -4;method='probe'
            if len(self.bracket)==2:
                (u0,d0),(u1,d1)=self.bracket
                if min(d0,d1)<=target<=max(d0,d1):
                    du=math.trunc((u0+u1)/2-plant.u);method='bisection'
        else:
            bound=(1000-plant.u) if e*self.slope>0 else plant.u
            du=correction(e,self.slope,mode=self.mode,L=self.L,budget=budget,ack_delay=self.ack_delay,bound_remaining=bound,quantum=.25)
            method=self.mode
            if du==0:
                self.status='budget_limited' if abs(e)<=4+budget else 'resolution_limited';return
        if abs(du)<.25:self.status='resolution_limited';return
        self.input_id+=1
        if plant.submit(self.input_id,du,t,version):
            self.sent(self.input_id,t,d,plant.u,version,target)
            self.pending['budget']=budget
            self.status=method;self.iterations+=1;self.total_iterations+=1
            extra=event_rng(seed,'interval',self.input_id).uniform(0,.05) if interval_jitter else 0
            self.next_command=t+.05+extra

class Turret:
    def __init__(self):self.bearing=0.;self.rate=0.;self.max_rate=.16;self.accel=.3
    def tick(self,target,dt):
        error=wrap_angle(target-self.bearing)
        desired=math.copysign(min(self.max_rate,math.sqrt(2*self.accel*abs(error))),error)
        self.rate+=clamp(desired-self.rate,-self.accel*dt,self.accel*dt)
        step=self.rate*dt
        if abs(step)>abs(error):step=error;self.rate=0
        self.bearing=wrap_angle(self.bearing+step)
    def wait(self,target):
        return abs(wrap_angle(target-self.bearing))/self.max_rate
