"""Pure offline simulation; rendering is never a source of simulation time."""
from dataclasses import dataclass,asdict,replace
from pathlib import Path
import json
import math
import platform
import time
from .motion import ShipState,Limits,Track,ManeuverAI,propagate,steer,event_rng
from .geometry import wrap_angle
from .intercept import Solution,solve_intercept
from .control import RangePlant,VerticalController,Turret
from .shots import ShotBook,sample_dispersion,dispersion_axes

ROOT=Path(__file__).resolve().parents[1]

@dataclass(frozen=True)
class SimConfig:
    seed:int=42
    scenario:str='random'
    controller:str='adaptive'
    dispersion:bool=True
    interval_jitter:bool=False
    mouse_jitter:bool=False
    input_delay:float=.1
    observation_delay:float=.05
    max_range:float=26600
    reload:float=8.0  # Explicit Demo assumption, not Yamato's in-game reload.
    pellets:int=9
    sigma:float=2.1
    target_length:float=260
    target_width:float=38
    dt:float=1/60
    prediction_hz:float=10

class Simulation:
    def __init__(self,config=None,table=None,provider=None):
        self.config=config or SimConfig()
        self.initial_config=self.config
        c=self.config
        if c.dt<=0 or c.prediction_hz<=0 or c.reload<=0:raise ValueError('invalid timing configuration')
        if table is None:
            from .ballistics import BallisticTable
            table=BallisticTable()
        self.table=table
        self.provider=provider
        self._fixture_pending=None;self._fixture_exhausted=False
        from .telemetry import SimTelemetryProvider
        self.sim_telemetry=SimTelemetryProvider(source='synthetic_mps')
        self.t=0.;self.step_index=0;self.mode='ai';self.manual_throttle=.6;self.manual_rudder=0
        self.target=ShipState(14000,2500,0 if c.scenario=='stationary' else 24,yaw=math.pi/2)
        self.ai=ManeuverAI(c.seed);self.track=Track();self.observation_seq=0
        self.plant=RangePlant(table,c.seed,c.input_delay,c.observation_delay)
        self.plant.mouse_jitter=c.mouse_jitter
        self.controller=VerticalController(c.controller);self.turret=Turret();self.book=ShotBook()
        self.solution=Solution();self.solution_time=-math.inf;self.next_predict=0.;self.next_observe=0.
        self.max_range=min(c.max_range,table.range_max);self.reload_at=0.;self.salvo_id=0
        self.stop_reason='acquiring';self.observations_enabled=True
        self.compute_ms=[];self.predict_times=[];self.solution_ages=[];self.degradations=[]
        self.current_hz=c.prediction_hz;self.events=[];self.input_events=[];self.path=[]
        self.predicted_path=[];self.predicted_times=[];self.intercept_diagnostics=None
        self.observation_rejections=0;self.reference_rate=0.;self.last_distance=None;self.last_d_time=0.
        self._previous=self.target;self._interval_start=0.;self._applied_events=set()
        from .sight import SightCamera
        self.aiming_mode='automatic';self.fire_mode='automatic';self.paused=False;self.context='live'
        self.sight_camera=SightCamera(yaw=math.atan2(self.target.y,self.target.x),
                                     pitch=-math.atan2(18.,self.plant.camera_distance))
        self._sight_follow=True;self._sight_queue=[];self._manual_active=None
        self._command_distance=self.plant.distance;self._command_bearing=self.turret.bearing
        self._manual_bearing_target=self.turret.bearing
        self._fire_ids=set();self._sight_ids=set();self._input_seq=0;self._manual_input_id=0
        self.sight_events=[]
    def _record_sight(self,event,result=None):
        self._input_seq+=1
        row=dict(event,t=self.t,seq=self._input_seq)
        if result is not None:row['result']=dict(result)
        self.input_events.append(row)
        return row
    def set_aiming_mode(self,mode):
        if mode not in ('automatic','manual'):raise ValueError('unknown aiming mode')
        if mode!=self.aiming_mode:
            cancelled=set()
            for row in self._sight_queue+([self._manual_active] if self._manual_active else []):
                if row['input_id'] not in cancelled:
                    cancelled.add(row['input_id'])
                    self.sight_events.append(dict(row,phase='cancelled',t_cancel=self.t,
                                                  reason='aiming_mode_changed'))
            self.plant.cancel_pending(self.t,'aiming_mode_changed')
            self.controller.pending=None;self.controller.last=None;self.controller.slope=None
            self.controller.safe=False;self.controller.bracket=[];self.controller.holding=False
            self.controller.needs_remeasure=False;self.controller.failures=0;self.controller.iterations=0
            self.controller.last_target=None;self.controller.next_command=self.t
            self.controller.status='calibrating' if mode=='automatic' else 'manual'
            self._sight_queue=[];self._manual_active=None
            self._command_distance=self.plant.distance;self._command_bearing=self.turret.bearing
            self._manual_bearing_target=self.turret.bearing
            from dataclasses import replace as sight_replace
            self.sight_camera=sight_replace(self.sight_camera,yaw=self.turret.bearing,
                pitch=-math.atan2(self.sight_camera.height,max(1.,self.plant.distance)))
            self._sight_follow=mode=='automatic'
            self.aiming_mode=mode
            if mode=='manual':self.fire_mode='manual'
        result={'accepted':True,'reason':None}
        self._record_sight({'type':'aiming_mode','value':mode},result)
        return result
    def set_fire_mode(self,mode):
        if mode not in ('automatic','manual'):raise ValueError('unknown fire mode')
        if mode=='automatic' and self.aiming_mode=='manual':
            return {'accepted':False,'reason':'manual_aim_requires_manual_fire'}
        self.fire_mode=mode
        result={'accepted':True,'reason':None}
        self._record_sight({'type':'fire_mode','value':mode},result)
        return result
    def set_paused(self,paused):
        if not isinstance(paused,bool):raise ValueError('paused must be boolean')
        self.paused=paused
        self._record_sight({'type':'pause','value':paused})
    def _manual_fire_permission(self):
        if self.context!='live':return {'accepted':False,'reason':self.context}
        if self.paused:return {'accepted':False,'reason':'paused'}
        if self.fire_mode!='manual':return {'accepted':False,'reason':'automatic_fire_mode'}
        if self.t+1e-9<self.reload_at:return {'accepted':False,'reason':'reloading'}
        if not all(math.isfinite(x) for x in (self.plant.distance,self.plant.elevation,self.turret.bearing)):
            return {'accepted':False,'reason':'invalid_barrel_state'}
        if not self.table.range_min<=self.plant.distance<=self.max_range:
            return {'accepted':False,'reason':'out_of_range'}
        try:
            center=self.table.solve_range(self.plant.distance)
            if not math.isfinite(center.tof_sim) or center.tof_sim<=0:
                return {'accepted':False,'reason':'invalid_ballistic_time'}
        except ValueError:
            return {'accepted':False,'reason':'out_of_range'}
        return {'accepted':True,'reason':None}
    def request_fire(self,event_id):
        if not isinstance(event_id,str) or not event_id or len(event_id)>128:
            raise ValueError('fire event_id must be a nonempty string of at most 128 characters')
        if event_id in self._fire_ids:
            return {'accepted':False,'reason':'duplicate_event','event_id':event_id}
        self._fire_ids.add(event_id)
        result=dict(self._manual_fire_permission(),event_id=event_id)
        if result['accepted']:
            center=self.table.solve_range(self.plant.distance)
            self._fire(expected_tof=center.tof_sim,trigger='manual')
            result['salvo_id']=self.salvo_id
        self._record_sight({'type':'fire_request','event_id':event_id},result)
        return result
    def apply_sight_input(self,event):
        from .sight import finite,dragged_camera,unproject_sea
        from dataclasses import replace as sight_replace
        if not isinstance(event,dict):raise ValueError('sight input must be an object')
        kind=event.get('type');ident=event.get('event_id')
        if ident is not None and (not isinstance(ident,str) or not ident or len(ident)>128):
            raise ValueError('invalid sight event_id')
        if ident is not None and ident in self._sight_ids:
            return {'accepted':False,'reason':'duplicate_event'}
        result={'accepted':True,'reason':None}
        if kind=='sight_drag':
            if self.context!='live':result={'accepted':False,'reason':self.context}
            elif self.aiming_mode!='manual':result={'accepted':False,'reason':'automatic_aiming_mode'}
            else:
                camera=dragged_camera(self.sight_camera,event.get('dx'),event.get('dy'),event.get('sensitivity',1.))
                point=unproject_sea(camera,.5,.5,min_range=self.plant.distances[0],
                                    max_range=min(self.max_range,self.plant.distances[-1]))
                if not point['accepted']:result={'accepted':False,'reason':point['reason']}
                else:
                    self.sight_camera=camera;self._sight_follow=False
                    self._command_bearing=point['bearing'];self._command_distance=point['distance']
                    self._manual_input_id+=1
                    pending={'input_id':self._manual_input_id,'bearing':point['bearing'],
                             'distance':point['distance'],'t_send':self.t,
                             't_apply':self.t+self.plant.input_delay,'t_ack':None,
                             'du':self.plant.input_for_distance(point['distance'])-self.plant.u,
                             'phase':'input_sent'}
                    self._sight_queue.append(pending)
                    self._manual_active=dict(pending)
        elif kind=='sight_zoom':
            self.sight_camera=sight_replace(self.sight_camera,zoom=finite(event.get('value'),'zoom'))
        elif kind=='sight_camera':
            values={k:finite(event[k],k) for k in ('yaw','pitch','height') if k in event}
            self.sight_camera=sight_replace(self.sight_camera,**values);self._sight_follow=False
        elif kind=='sight_viewport':
            self.sight_camera=sight_replace(self.sight_camera,width=event.get('width'),height_px=event.get('height'))
        elif kind=='sight_end':pass
        else:raise ValueError('unknown sight input type')
        if ident is not None:self._sight_ids.add(ident)
        payload={k:v for k,v in event.items() if k not in ('t','seq','result')}
        payload['camera']=self.sight_camera.to_dict()
        self._record_sight(payload,result)
        return result
    def _apply_manual_sight_commands(self):
        while self._sight_queue and self._sight_queue[0]['t_apply']<=self.t+1e-9:
            row=self._sight_queue.pop(0)
            self._manual_bearing_target=row['bearing']
            self.plant.set_manual_distance(row['distance'],row['input_id'],self.t)
            row=dict(row,phase='waiting_feedback',t_execute=self.t);self._manual_active=row
            self.sight_events.append(dict(row))
    def _tick_manual_sight(self,dt):
        self.turret.tick(self._manual_bearing_target,dt)
        row=self._manual_active
        if row and row['phase']=='waiting_feedback':
            settled=(abs(self.plant.elevation-self.plant.desired_elevation)<1e-8 and
                     abs(wrap_angle(self.turret.bearing-self._manual_bearing_target))<1e-7)
            if settled:
                row.setdefault('stable_since',self.t)
                if self.t-row['stable_since']+1e-9>=self.config.observation_delay:
                    self.sight_events.append(dict(row,phase='confirmed',t_ack=self.t,
                                                 actual_distance=self.plant.distance,actual_bearing=self.turret.bearing))
                    self._manual_active=None
            else:row.pop('stable_since',None)
    def sight_snapshot(self,width=1100,height=650):
        from .sight import sight_frame
        from dataclasses import replace as sight_replace
        camera=sight_replace(self.sight_camera,width=width,height_px=height)
        if self.aiming_mode=='automatic':
            distance=self.plant.camera_distance
            if self.plant.pending and not self.plant.pending['applied']:
                distance=max(self.plant.distances[0],min(self.plant.distances[-1],
                    self.plant.mapping(max(0.,min(1000.,self.plant.u+self.plant.pending['du'])))))
            bearing=self.solution.bearing if self.solution.ok else self.turret.bearing
            command={'distance':distance,'bearing':bearing}
            if self._sight_follow:
                yaw=bearing if math.isfinite(bearing) else camera.yaw
                pitch=(-math.atan2(camera.height,max(1.,self.plant.camera_distance))
                       if math.isfinite(self.plant.camera_distance) else camera.pitch)
                camera=sight_replace(camera,yaw=yaw,pitch=pitch)
        else:command={'distance':self._command_distance,'bearing':self._command_bearing}
        fire=self._manual_fire_permission()
        return sight_frame(self,camera,command,fire)
    def set_mode(self,mode):
        if mode not in ('ai','manual'):raise ValueError('unknown control mode')
        self.mode=mode
        self.input_events.append({'t':self.t,'type':'mode','value':mode})
    def manual_input(self,throttle=None,rudder=None):
        if throttle is not None:self.manual_throttle=max(0,min(1,throttle))
        if rudder is not None:self.manual_rudder=max(-1,min(1,rudder))
        self.input_events.append({'t':self.t,'type':'manual','throttle':self.manual_throttle,'rudder':self.manual_rudder})
    def _move(self,dt):
        command=self.ai.command(self.t,self.target) if self.mode=='ai' and self.config.scenario=='random' else self.current_controls()
        self.target=steer(self.target,*command,dt)
    def current_controls(self):
        """Read the presently held command, never inspect a future AI plan."""
        if self.mode=='manual':return self.manual_throttle,self.manual_rudder
        if self.config.scenario=='stationary':return 0.,0.
        if self.config.scenario=='straight':return 24/45,0.
        if self.config.scenario=='circle':return 24/45,.65
        if self.config.scenario=='sudden':return .6,0. if self.t<20 else (-1. if int(self.t//20)%2 else 1.)
        return self.ai.throttle,self.ai.rudder
    def _observe(self):
        if not self.observations_enabled:return
        if self.provider is None:
            obs=self.sim_telemetry.observe(self.t,self.observation_seq,'target',self.target.x,self.target.y,self.target.yaw)
        else:
            while True:
                if self._fixture_pending is None and not self._fixture_exhausted:
                    self._fixture_pending=self.provider.next_frame()
                    if self._fixture_pending is None:self._fixture_exhausted=True
                if self._fixture_pending is None or self._fixture_pending.t>self.t+1e-9:return
                if not self.track.push(self._fixture_pending):self.observation_rejections+=1
                self._fixture_pending=None
        self.observation_seq+=1
        if obs is not None and not self.track.push(obs):self.observation_rejections+=1
    def _predict(self):
        self.predict_times.append(self.t)
        self.next_predict=self.t+1/self.current_hz
        if not self.track.fresh(self.t):
            self.solution=Solution(reason='stale_observation');self.intercept_diagnostics=None;return
        start=time.perf_counter()
        wait=self.turret.wait(self.solution.bearing) if self.solution.ok else 0
        vertical_wait=self.controller.ack_delay if self.controller.pending else 0
        launch=max(self.t,self.reload_at,self.t+wait,self.t+vertical_wait)
        horizon=min(60,self.table.tof(self.max_range)+8)
        diagnostics={}
        result=solve_intercept(self.track.predict,self.table,launch,max_range=self.max_range,
                               previous=self.solution,horizon=horizon,diagnostics=diagnostics)
        # Re-estimate actuator wait with the new bearing once.
        if result.ok and self.turret.wait(result.bearing)>wait+.15:
            launch=max(launch,self.t+self.turret.wait(result.bearing))
            result=solve_intercept(self.track.predict,self.table,launch,max_range=self.max_range,
                                   previous=result,horizon=horizon,diagnostics=diagnostics)
        self.intercept_diagnostics=dict(diagnostics,t=self.t)
        self.solution=replace(result,valid_until=self.t+.35,version=self.solution.version+1)
        self.solution_time=self.t
        aim_time=max(0,result.launch+result.tof-self.t) if result.ok else 0
        path_horizon=max(18,aim_time+2)
        offsets={i*.75 for i in range(math.ceil(path_horizon/.75)+1)}
        if result.ok:offsets.add(aim_time)
        self.predicted_times=[self.t+offset for offset in sorted(offsets)]
        self.predicted_path=[self.track.predict(t) for t in self.predicted_times]
        if result.ok and self.last_distance is not None and self.t>self.last_d_time:
            self.reference_rate=(result.distance-self.last_distance)/(self.t-self.last_d_time)
        if result.ok:self.last_distance=result.distance;self.last_d_time=self.t
        elapsed=(time.perf_counter()-start)*1000
        self.compute_ms.append(elapsed)
        # Rate changes are explicit, replayable events. Wall-clock timing is
        # measured but cannot silently alter deterministic numerical output.
    def target_at(self,t):
        dt=t-self._interval_start
        if dt < -1e-7 or t>self.t+1e-7:raise ValueError('collision time outside current world interval')
        base=replace(self._previous,accel=self.target.accel,alpha=self.target.alpha)
        return propagate(base,max(0,dt))
    def _reason(self):
        if not self.track.fresh(self.t):return 'stale_observation'
        if not self.solution.ok:return self.solution.reason
        if self.t>self.solution.valid_until:return 'solution_expired'
        if self.t<self.reload_at:return 'reloading'
        if self.controller.pending or self.plant.pending:return 'awaiting_ack'
        if not self.controller.safe:return self.controller.status
        if abs(wrap_angle(self.solution.bearing-self.turret.bearing))>.0015:return 'horizontal_error'
        if abs(self.solution.distance-self.plant.distance)>(100 if self.plant.mouse_jitter else 18):return 'vertical_error'
        if self.solution.distance>self.max_range:return 'out_of_range'
        # The solution must actually represent the present launch instant.
        if self.solution.launch-self.t>.12:return 'launch_wait'
        return 'ready'
    def _fire(self,expected_tof=None,trigger='automatic'):
        c=self.config;self.salvo_id+=1;self.reload_at=self.t+c.reload
        nominal_x=self.plant.distance*math.cos(self.turret.bearing)
        nominal_y=self.plant.distance*math.sin(self.turret.bearing)
        center=self.table.solve_range(self.plant.distance)
        a=b=0.;axes_error=None;stationary_probability=1.
        baseline={'model':'perfectly centered static capsule; yaw frozen at launch',
                  'range_m':self.plant.distance,'sigma':c.sigma,'length_m':c.target_length,
                  'width_m':c.target_width,'relative_yaw':wrap_angle(self.target.yaw-self.turret.bearing),
                  'dispersion':c.dispersion,'method':'angular integral of community radial CDF'}
        if c.dispersion:
            from .benchmark import stationary_hit_probability
            try:
                a,b=dispersion_axes(self.plant.distance,center.impact_angle)
                stationary_probability=stationary_hit_probability(c.sigma,a,b,c.target_length,c.target_width,baseline['relative_yaw'])
            except ValueError as exc:
                stationary_probability=None;axes_error=str(exc)
        baseline.update(a_cross_m=a,b_along_m=b,probability=stationary_probability,unavailable_reason=axes_error)
        for pellet in range(c.pellets):
            shot_id=(self.salvo_id-1)*c.pellets+pellet+1
            try:
                cross=along=0
                if c.dispersion:
                    if axes_error:raise ValueError(axes_error)
                    cross,along=sample_dispersion(event_rng(c.seed,'dispersion',shot_id),c.sigma,a,b)
                bearing=self.turret.bearing
                x=nominal_x+along*math.cos(bearing)-cross*math.sin(bearing)
                y=nominal_y+along*math.sin(bearing)+cross*math.cos(bearing)
                distance=math.hypot(x,y)
                ballistic=self.table.solve_range(distance)
                self.book.add(shot_id,self.salvo_id,self.t,self.t+ballistic.tof_sim,x,y,nominal_x,nominal_y,
                              ballistic.elevation,math.atan2(y,x),cross,along,
                              self.solution.tof if expected_tof is None else expected_tof,
                              config_id=getattr(self.table,'identity_key','external-unidentified'),
                              stationary_probability=stationary_probability)
            except ValueError as exc:
                self.book.record_invalid(shot_id,self.salvo_id,str(exc),stationary_probability=stationary_probability)
        solution_record={k:(None if isinstance(v,float) and not math.isfinite(v) else v)
                         for k,v in asdict(self.solution).items()}
        self.events.append({'t':self.t,'event':'salvo','salvo_id':self.salvo_id,'solution':solution_record,
                            'stationary_baseline':baseline,
                            'actual_elevation':self.plant.elevation,'actual_bearing':self.turret.bearing,
                            'actual_distance':self.plant.distance,'aiming_mode':self.aiming_mode,
                            'fire_mode':self.fire_mode,'trigger':trigger})
    def step(self,dt=None):
        if self.paused:return
        dt=self.config.dt if dt is None else dt
        self._previous=self.target;self._interval_start=self.t
        self._move(dt);self.t+=dt;self.step_index+=1
        if self.aiming_mode=='manual':self._apply_manual_sight_commands()
        feedback=self.plant.tick(self.t,dt)
        if feedback and self.aiming_mode=='automatic':self.controller.accept(feedback)
        if self.t+1e-8>=self.next_observe:
            self._observe();self.next_observe=self.t+.1
        if self.t+1e-8>=self.next_predict:self._predict()
        if self.aiming_mode=='automatic' and self.solution.ok and self.track.fresh(self.t) and self.t<=self.solution.valid_until:
            self.turret.tick(self.solution.bearing,dt)
            self.controller.update(self.t,self.solution.distance,self.plant,self.solution.version,self.config.seed,
                                   self.config.interval_jitter,self.reference_rate)
        if self.aiming_mode=='manual':self._tick_manual_sight(dt)
        self.stop_reason=self._reason() if self.fire_mode=='automatic' else (self._manual_fire_permission()['reason'] or 'manual_fire_ready')
        if self.fire_mode=='automatic' and self.stop_reason=='ready':
            self.solution_ages.append(self.t-self.solution_time);self._fire()
        self.book.settle(self.t,self.target_at,self.config.target_length,self.config.target_width)
        if self.step_index%6==0:self.path.append((self.t,self.target.x,self.target.y))
    def apply_event(self,event):
        kind=event['type']
        if kind=='aiming_mode':return self.set_aiming_mode(event['value'])
        if kind=='fire_mode':return self.set_fire_mode(event['value'])
        if kind=='fire_request':return self.request_fire(event['event_id'])
        if kind=='pause':return self.set_paused(event['value'])
        if kind in ('sight_drag','sight_zoom','sight_camera','sight_viewport','sight_end'):
            return self.apply_sight_input(event)
        if kind=='mode':self.set_mode(event['value'])
        elif kind=='manual':self.manual_input(event.get('throttle'),event.get('rudder'))
        elif kind=='observations':self.observations_enabled=event['enabled']
        elif kind=='mouse_jitter':self.plant.mouse_jitter=event['enabled']
        elif kind=='options':
            self.config=replace(self.config,dispersion=event['dispersion'],mouse_jitter=event['mouse_jitter'],
                                interval_jitter=event['interval_jitter'],input_delay=event['input_delay'])
            self.plant.mouse_jitter=event['mouse_jitter'];self.plant.input_delay=event['input_delay']
            self.observations_enabled=event['observations']
        elif kind=='prediction_hz':
            hz=event['value']
            if hz not in (2,5,10):raise ValueError('prediction rate must be 2,5,10 Hz')
            self.current_hz=hz;self.degradations.append(dict(event,reason='explicit_replayable_rate_change'))
        else:raise ValueError(f'unknown replay event: {kind}')
        if kind not in ('mode','manual'):self.input_events.append(dict(event))
    def run(self,duration,replay=()):
        end=self.t+duration
        for _ in range(math.ceil(duration/self.config.dt)):
            if self.t>=end-1e-9:break
            for i,e in enumerate(replay):
                if i not in self._applied_events and e['t']<=self.t+1e-8:
                    self.apply_event(e);self._applied_events.add(i)
            self.step(min(self.config.dt,end-self.t))
        # Match browser batches: commands exactly on the right boundary are
        # delivered at that time, without taking another physical step.
        for i,e in enumerate(replay):
            if i not in self._applied_events and e['t']<=self.t+1e-8:
                self.apply_event(e);self._applied_events.add(i)
        return self
    def numeric_snapshot(self):
        return {'t':self.t,'target':asdict(self.target),'shots':[asdict(s) for s in self.book.shots],
                'results':self.book.results,'u':self.plant.u,'bearing':self.turret.bearing}
    def metadata(self):
        ordered=sorted(self.compute_ms)
        p95=ordered[min(len(ordered)-1,math.ceil(len(ordered)*.95)-1)] if ordered else None
        time_scale=getattr(self.table.config,'time_scale',None)
        return {'algorithm_version':'offline-demo-1.3-salvo-mean','label':'community_reference',
                'ballistic_identity':getattr(self.table,'identity',None),
                'ballistic_identity_key':getattr(self.table,'identity_key',None),
                'game_build':'unknown','branch':'international','config':asdict(self.initial_config),'current_config':asdict(self.config),
                'units':{'position':'m','speed':'synthetic m/s','angle':'rad','schedule':'t_sim seconds',
                         'ballistics':'physical seconds / configured ballistic_time_scale exactly once',
                         'ballistic_time_scale':time_scale},
                'machine':platform.platform(),'python':platform.python_version(),
                't_sim':self.t,'solver_p95_ms':p95,'solver_hz_requested':self.config.prediction_hz,
                'solver_hz_measured':(len(self.predict_times)-1)/(self.predict_times[-1]-self.predict_times[0]) if len(self.predict_times)>1 else 0,
                'degradations':self.degradations,'max_fired_solution_age_s':max(self.solution_ages,default=None),
                'stats':self.book.summary(),'salvos':self.book.salvos(),
                'hit_rate_definitions':{
                    'absolute':'hits / all fired rounds; inflight and invalid included',
                    'relative':'equal arithmetic mean of each completed salvo H_k/E_k; undefined salvos excluded and counted; may exceed 1',
                    'pooled_relative_hit_rate':'legacy pooled hits / sum(stationary_probability) over all fired rounds, including inflight',
                    'stationary_reference':'perfect center aim, nominal range/dispersion/sigma and target dimensions; target yaw frozen at launch',
                    'legacy_hit_rate':'hits / settled valid rounds'},
                'game_measurement_error':None,'game_measurement_reason':'no saved game measurements',
                'assumptions':['fixed origin muzzle, synthetic 260m x 38m capsule','8s demo reload',
                               'full-circle virtual turret, max 0.16rad/s','dispersion axes scaled linearly from 15km snapshot; sea projection approximation'],
                'last_stop_reason':self.stop_reason,
                'aiming_mode':self.aiming_mode,'fire_mode':self.fire_mode,'target_mode':self.mode,
                'sight_model':'adjustable_pinhole_approximation'}
    def export(self,path=None):
        if path is None:
            from datetime import datetime
            path=ROOT/'Codex'/'outputs'/datetime.now().strftime('run_%Y%m%d_%H%M%S_%f')
        path=Path(path);path.mkdir(parents=True,exist_ok=False)
        def dump(name,value):(path/name).write_text(json.dumps(value,ensure_ascii=False,indent=2,allow_nan=False),encoding='utf-8')
        dump('metadata.json',self.metadata());dump('inputs.json',self.input_events)
        if hasattr(self.table,'to_dict'):dump('ballistics_table.json',self.table.to_dict())
        dump('invalid_samples.json',self.book.invalid_reasons)
        for name,rows in [('shots.jsonl',[self.book.results.get(s.shot_id,dict(asdict(s),status='inflight')) for s in self.book.shots]),
                          ('events.jsonl',self.events),('controller.jsonl',self.controller.log),('virtual_inputs.jsonl',self.plant.log+([dict(self.plant.pending)] if self.plant.pending else []))]:
            (path/name).write_text(''.join(json.dumps(row,ensure_ascii=False,allow_nan=False)+'\n' for row in rows),encoding='utf-8')
        dump('sight.json',{'camera':self.sight_camera.to_dict(),'aiming_mode':self.aiming_mode,
                          'fire_mode':self.fire_mode,'events':self.sight_events,
                          'pending':self._sight_queue,'active':self._manual_active})
        return path
