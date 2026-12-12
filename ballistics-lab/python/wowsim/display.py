"""Bounded, JSON-safe snapshots consumed by both user interfaces.

Physical results always come from the world, its ballistic table or the
existing input-preview model. Presentation caches never enter fire control.
"""
from dataclasses import asdict, is_dataclass
import math


def json_value(value, *, reasons=None, path=''):
    if is_dataclass(value):return json_value(asdict(value),reasons=reasons,path=path)
    if isinstance(value,float) and not math.isfinite(value):
        if reasons is not None:reasons[path or '$']='non_finite'
        return None
    if isinstance(value,dict):
        return {str(k):json_value(v,reasons=reasons,path=f'{path}.{k}' if path else str(k)) for k,v in value.items()}
    if isinstance(value,(tuple,list)):
        return [json_value(v,reasons=reasons,path=f'{path}[{i}]') for i,v in enumerate(value)]
    return value


def _preview(sim):
    from .preview import build_input_preview
    throttle,rudder=sim.current_controls()
    cache=getattr(sim,'_display_preview_cache',None)
    signature=(sim.t,sim.target,throttle,rudder,sim.reload_at,sim.max_range)
    # Never use wall-clock time as an input to display-model updates.
    if cache and cache['signature'][1:]==signature[1:] and sim.t-cache['t']<.2:
        return cache['value']
    if cache and sim.t-cache['t']<.2 and cache['signature'][2:4]==signature[2:4]:
        return cache['value']
    value=build_input_preview(sim.target,throttle,rudder,sim.table,
        launch_delay=max(0.,sim.reload_at-sim.t),max_range=sim.max_range,
        horizon=45.,sample_interval=1.,dt=sim.config.dt)
    result={'points':[dict(t=sim.t+t,x=p.x,y=p.y) for t,p in value.points],
            'aim':dict(asdict(value.aim),base_time=sim.t),
            'throttle':throttle,'rudder':rudder,'base_time':sim.t}
    sim._display_preview_cache={'t':sim.t,'signature':signature,'value':result}
    return result


def _ballistic_curve(sim):
    """A real ODE trajectory, display-cached for at most one simulation second."""
    config=getattr(sim.table,'config',None)
    if config is None:return None
    cached=getattr(sim,'_display_curve_cache',None)
    if cached and 0<=sim.t-cached['t']<1.:return cached
    from .ballistics import trajectory
    result=trajectory(sim.plant.elevation,config,record_points=True)
    points=list(result.points)
    stride=max(1,math.ceil(len(points)/120))
    shown=points[::stride]
    if points and (not shown or shown[-1]!=points[-1]):shown.append(points[-1])
    cached={'t':sim.t,'elevation':sim.plant.elevation,'points':shown,
            'range_m':result.range_m,'tof_phys':result.tof_phys,'tof_sim':result.tof_sim,
            'time_scale':result.time_scale}
    sim._display_curve_cache=cached
    return cached


def _ellipse(sim,event=None):
    """Finite support boundary from the same Python dispersion axes as firing."""
    from .shots import dispersion_axes
    if event is None:
        distance,bearing=sim.plant.distance,sim.turret.bearing
        enabled=sim.config.dispersion;salvo=None
        try:
            result=sim.table.solve_range(distance)
            a,b=dispersion_axes(distance,result.impact_angle) if enabled else (0.,0.)
            reason=None if enabled else 'dispersion_disabled'
        except ValueError as exc:
            a=b=None;reason=str(exc)
    else:
        distance,bearing=event['actual_distance'],event['actual_bearing'];salvo=event['salvo_id']
        baseline=event['stationary_baseline'];enabled=baseline['dispersion']
        a,b=baseline['a_cross_m'],baseline['b_along_m']
        reason=baseline['unavailable_reason'] or (None if enabled else 'dispersion_disabled')
    if not math.isfinite(distance) or not math.isfinite(bearing):
        return {'points':[],'center':None,'cross_m':None,'along_m':None,
                'reason':'invalid_barrel_state','salvo_id':salvo,'enabled':enabled}
    center={'x':distance*math.cos(bearing),'y':distance*math.sin(bearing)}
    points=[]
    if a is not None and b is not None and not reason:
        for i in range(49):
            phi=i*2*math.pi/48;cross=a*math.cos(phi);along=b*math.sin(phi)
            points.append({'x':center['x']+along*math.cos(bearing)-cross*math.sin(bearing),
                           'y':center['y']+along*math.sin(bearing)+cross*math.cos(bearing)})
    return {'points':points,'center':center,'cross_m':a,'along_m':b,'bearing':bearing,
            'reason':reason,'enabled':enabled,'salvo_id':salvo,
            'meaning':'finite support of the simulator dispersion model; not a confidence region'}


TAIL_LIMITS={'path':600,'controller':120,'virtual_inputs':120,'sight_events':120,'shots':180}


def frame_logs(sim):
    """Append-only session logs whose bounded tails appear in every frame."""
    return {'path':sim.path,'controller':sim.controller.log,'virtual_inputs':sim.plant.log,
            'sight_events':sim.sight_events}


def shot_row(sim,shot):
    """A shot as a frame shows it now: its settlement record, else its launch record in flight."""
    row=sim.book.results.get(shot.shot_id)
    return dict(row) if row is not None else dict(asdict(shot),status='inflight')


def table_rows(sim):
    return [list(row) for row in getattr(sim.table,'rows',())]


def last_salvo_ellipse(sim):
    last_salvo=next((event for event in reversed(sim.events) if event.get('event')=='salvo'),None)
    return _ellipse(sim,last_salvo) if last_salvo else None


def build_frame(sim, *, width=1100, height=650, include_preview=True, tails=True):
    """Return actual state and small bounded tails; this never advances time.

    tails=False leaves out the bulky parts a browser stream sends incrementally (log tails, shots, the
    ballistic table, the cached trajectory and the frozen last-salvo outline); every other value and
    every unavailable reason is unchanged. Native displays and recordings use the full frame.
    """
    c=sim.config;throttle,rudder=sim.current_controls()
    unavailable={}
    preview=None
    if include_preview:
        try:preview=_preview(sim)
        except ValueError as exc:unavailable['preview']=str(exc)
    else:unavailable['preview']='not_requested'
    solution=asdict(sim.solution)
    solution['wait']=max(0.,sim.solution.launch-sim.t) if sim.solution.ok else None
    solution['impact_time']=sim.solution.launch+sim.solution.tof if sim.solution.ok else None
    if not sim.solution.ok:
        unavailable['solution.wait']=sim.solution.reason or 'no_solution'
        unavailable['solution.impact_time']=sim.solution.reason or 'no_solution'
    for key,value in solution.items():
        if isinstance(value,float) and not math.isfinite(value):
            unavailable['solution.'+key]=sim.solution.reason or 'not_finite'
    shots=[shot_row(sim,shot) for shot in sim.book.shots[-TAIL_LIMITS['shots']:]] if tails else None
    stats=sim.book.summary()
    if stats['absolute_hit_rate'] is None:unavailable['stats.absolute_hit_rate']='no_shots'
    if stats['relative_hit_rate'] is None:
        unavailable['stats.relative_hit_rate']=stats['relative_unavailable_reason']
    if stats['hit_rate'] is None:unavailable['stats.hit_rate']='no_settled_valid_rounds'
    if stats['pooled_relative_hit_rate'] is None:
        unavailable['stats.pooled_relative_hit_rate']=stats['pooled_relative_unavailable_reason']
    config=asdict(c)
    ballistics={'rows':table_rows(sim) if tails else None,
                'time_scale':getattr(getattr(sim.table,'config',None),'time_scale',None),
                'identity_key':getattr(sim.table,'identity_key',None)}
    try:ballistics['curve']=_ballistic_curve(sim)
    except ValueError as exc:
        ballistics['curve']=None;unavailable['ballistics.curve']=str(exc)
    if ballistics['curve'] is None:
        unavailable.setdefault('ballistics.curve','external_table_has_no_trajectory_configuration')
    if ballistics['time_scale'] is None:unavailable['ballistics.time_scale']='external_table_has_no_time_scale'
    if ballistics['identity_key'] is None:unavailable['ballistics.identity_key']='external_table_unidentified'
    if not sim.solution.ok:unavailable['sight.target_marker']=sim.solution.reason
    track={'model':sim.track.mode,'quality':sim.track.last_quality,'fresh':sim.track.fresh(sim.t),
           'age':sim.t-sim.track.frames[-1].t if sim.track.frames else None,
           'last_seq':sim.track.last_seq,'rejected':sim.observation_rejections}
    if track['age'] is None:unavailable['track.age']='no_observations'
    current_ellipse=_ellipse(sim)
    last_ellipse=last_salvo_ellipse(sim) if tails else None
    if current_ellipse['reason']:unavailable['dispersion.current']=current_ellipse['reason']
    if sim.intercept_diagnostics is None:unavailable['intercept']='no_current_solver_samples'
    elif sim.intercept_diagnostics.get('chosen') is None:
        unavailable['intercept.chosen']=sim.solution.reason or 'no_solution'
    frame={'t':sim.t,'step':sim.step_index,'config':config,
        'target':dict(asdict(sim.target),throttle=throttle,rudder=rudder,mode=sim.mode,
                      length=c.target_length,width=c.target_width),
        'own':{'x':0.,'y':0.},'solution':solution,
        'path':sim.path[-TAIL_LIMITS['path']:] if tails else None,
        'observations':[dict(t=p.t,x=p.x,y=p.y) for p in list(sim.track.frames)[-120:]],
        'prediction':[dict(x=p.x,y=p.y,t=t) for t,p in zip(sim.predicted_times,sim.predicted_path)],
        'preview':preview,'sight':sim.sight_snapshot(width=width,height=height),
        'track':track,'intercept':sim.intercept_diagnostics,
        'dispersion':{'current':current_ellipse,'last_salvo':last_ellipse},
        'shots':shots,'stats':stats,'salvos':sim.book.salvos(),
        'control':{'status':sim.controller.status,'reason':sim.stop_reason,
                   'u':sim.plant.u,'distance':sim.plant.distance,
                   'camera_distance':sim.plant.camera_distance,'elevation':sim.plant.elevation,
                   'bearing':sim.turret.bearing,'safe':sim.controller.safe,
                   'pending':sim.plant.pending,
                   'log':sim.controller.log[-TAIL_LIMITS['controller']:] if tails else None,
                   'inputs':sim.plant.log[-TAIL_LIMITS['virtual_inputs']:] if tails else None,
                   'sight_events':sim.sight_events[-TAIL_LIMITS['sight_events']:] if tails else None},
        'ballistics':ballistics,'limits':{'max_range':sim.max_range,'reload':c.reload,'pellets':c.pellets},
        'modes':{'aiming':sim.aiming_mode,'fire':sim.fire_mode,'target':sim.mode},
        'unavailable':unavailable}
    if frame['sight']['error']['horizontal'] is None:
        unavailable['sight.error.horizontal']='invalid_command_or_barrel_state'
    if not tails:
        for holder,key in ((frame,'path'),(frame,'shots'),(frame['control'],'log'),(frame['control'],'inputs'),
                           (frame['control'],'sight_events'),(ballistics,'rows'),(ballistics,'curve'),
                           (frame['dispersion'],'last_salvo')):
            holder.pop(key,None)
    reasons={}
    result=json_value(frame,reasons=reasons)
    for key,reason in reasons.items():result['unavailable'].setdefault(key,reason)
    return result
