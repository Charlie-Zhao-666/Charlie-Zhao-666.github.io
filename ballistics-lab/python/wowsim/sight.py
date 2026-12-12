"""Pure pinhole geometry for both Tkinter and browser renderers.

This adjustable camera is an original approximation, not a calibrated game
camera. Distances are metres, angles radians, screen coordinates normalized.
No function in this module reads an AI plan, steps a world, or draws randomness.
"""
from dataclasses import asdict, dataclass, replace
import copy
import math


def finite(value, name):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise ValueError(f'{name} must be a finite number')
    return float(value)


@dataclass(frozen=True)
class SightCamera:
    yaw: float = 0.
    pitch: float = -.002
    height: float = 18.
    fov: float = math.radians(40.)
    zoom: float = 1.
    width: int = 1100
    height_px: int = 650

    def __post_init__(self):
        for key in ('yaw', 'pitch', 'height', 'fov', 'zoom', 'width', 'height_px'):
            finite(getattr(self, key), key)
        if not 1 <= self.zoom <= 8:
            raise ValueError('zoom must be in [1,8]')
        if not 1 <= self.height <= 100:
            raise ValueError('camera height must be in [1,100] m')
        if not -.8 <= self.pitch <= .8:
            raise ValueError('camera pitch must be in [-.8,.8] rad')
        if not math.radians(5) <= self.fov <= math.radians(100):
            raise ValueError('horizontal FOV must be in [5,100] degrees')
        if not 1 <= self.width <= 16384 or not 1 <= self.height_px <= 16384:
            raise ValueError('viewport dimensions must be in [1,16384]')

    def to_dict(self):
        return dict(asdict(self), model='adjustable_pinhole_approximation')


def _basis(camera):
    cy, sy = math.cos(camera.yaw), math.sin(camera.yaw)
    cp, sp = math.cos(camera.pitch), math.sin(camera.pitch)
    return (cp*cy, cp*sy, sp), (-sy, cy, 0.), (-sp*cy, -sp*sy, cp)


def _tangents(camera):
    tx = math.tan(camera.fov/2)/camera.zoom
    return tx, tx*camera.height_px/camera.width


def _dot(a,b):
    return sum(x*y for x,y in zip(a,b))


def project(camera, x, y, z=0.):
    """Project a world point; offscreen markers include bounded edge positions."""
    vector=(finite(x,'x'),finite(y,'y'),finite(z,'z')-camera.height)
    forward,right,up=_basis(camera)
    depth=_dot(vector,forward)
    horizontal=_dot(vector,right);vertical=_dot(vector,up)
    if not all(math.isfinite(v) for v in (depth,horizontal,vertical)):
        return {'x':None,'y':None,'visible':False,'edge_x':.5,'edge_y':.5,'reason':'projection_overflow'}
    if depth <= 1e-7:
        side=_dot(vector,right)
        return {'x':None,'y':None,'visible':False,'edge_x':.97 if side>=0 else .03,
                'edge_y':.5,'reason':'behind_camera'}
    tx,ty=_tangents(camera)
    u=.5+horizontal/(2*depth*tx)
    v=.5-vertical/(2*depth*ty)
    if not math.isfinite(u) or not math.isfinite(v):
        return {'x':None,'y':None,'visible':False,'edge_x':.5,'edge_y':.5,'reason':'projection_overflow'}
    visible=0<=u<=1 and 0<=v<=1
    return {'x':u,'y':v,'visible':visible,
            'edge_x':max(.03,min(.97,u)),'edge_y':max(.03,min(.97,v)),
            'reason':None if visible else 'outside_view'}


def unproject_sea(camera, x, y, *, min_range=1., max_range=30500.):
    """Intersect a normalized camera ray with z=0, rejecting sky/horizon."""
    u,v=finite(x,'screen x'),finite(y,'screen y')
    if not 0<=u<=1 or not 0<=v<=1:
        return {'accepted':False,'reason':'outside_view','world':None}
    forward,right,up=_basis(camera);tx,ty=_tangents(camera)
    direction=tuple(forward[i]+(2*u-1)*tx*right[i]-(2*v-1)*ty*up[i] for i in range(3))
    if direction[2]>=-1e-10:
        return {'accepted':False,'reason':'horizon' if abs(direction[2])<=1e-10 else 'sky','world':None}
    scale=-camera.height/direction[2]
    wx,wy=scale*direction[0],scale*direction[1]
    distance=math.hypot(wx,wy)
    if not min_range<=distance<=max_range:
        return {'accepted':False,'reason':'out_of_range','world':None}
    return {'accepted':True,'reason':None,'world':{'x':wx,'y':wy},
            'distance':distance,'bearing':math.atan2(wy,wx)}


def dragged_camera(camera, dx, dy, sensitivity=1.):
    dx,dy=finite(dx,'dx'),finite(dy,'dy')
    sensitivity=finite(sensitivity,'sensitivity')
    if not .05<=sensitivity<=5 or abs(dx)>2 or abs(dy)>2:
        raise ValueError('pointer displacement or sensitivity outside bounds')
    tx,ty=_tangents(camera)
    return replace(camera,yaw=math.atan2(math.sin(camera.yaw+2*tx*dx*sensitivity),
                                      math.cos(camera.yaw+2*tx*dx*sensitivity)),
                   pitch=max(-.8,min(.8,camera.pitch-2*ty*dy*sensitivity)))


def _polygon(camera,points):
    projected=[project(camera,*point) for point in points]
    if any(p['x'] is None for p in projected):
        return []
    return [[p['x'],p['y']] for p in projected]


def fit_recorded_viewport(snapshot,width,height):
    """Letterbox saved normalized projections; no reprojection or world change."""
    result=copy.deepcopy(snapshot)
    camera=result.get('camera') or {}
    cw,ch=camera.get('width'),camera.get('height_px')
    if not all(isinstance(v,(int,float)) and math.isfinite(v) and v>0 for v in (cw,ch,width,height)):
        return result
    scale=min(width/cw,height/ch);dw,dh=cw*scale,ch*scale
    ox,oy=(width-dw)/2,(height-dh)/2
    def xy(point):
        if not isinstance(point,(tuple,list)) or len(point)<2:return point
        x,y=point[:2]
        if not all(isinstance(v,(int,float)) and math.isfinite(v) for v in (x,y)):return point
        return [(ox+x*dw)/width,(oy+y*dh)/height]
    def screen(value):
        if not isinstance(value,dict):return
        for xkey,ykey in (('x','y'),('edge_x','edge_y')):
            point=xy([value.get(xkey),value.get(ykey)])
            value[xkey],value[ykey]=point
    result['horizon']=[xy(p) for p in result.get('horizon',[])]
    result['sea_grid']=[[xy(p) for p in line] for line in result.get('sea_grid',[])]
    for marker in result.get('markers',[]):screen(marker.get('screen'))
    for tick in result.get('range_ticks',[]):screen(tick.get('screen'))
    target=result.get('target') or {}
    for name in ('hull','superstructure'):target[name]=[xy(p) for p in target.get(name,[])]
    result['display_box']=[ox/width,oy/height,(ox+dw)/width,(oy+dh)/height]
    return result


def _ship_polygon(target,length,width,z):
    c,s=math.cos(target.yaw),math.sin(target.yaw)
    # Original five-vertex tapered hull; synthetic dimensions, not a game mesh.
    outline=((length*.5,0),(length*.25,width*.5),(-length*.5,width*.5),
             (-length*.5,-width*.5),(length*.25,-width*.5))
    return [(target.x+a*c-b*s,target.y+a*s+b*c,z) for a,b in outline]


def sight_frame(sim,camera,command,fire):
    """Build projected hull, sea references and the three distinct markers."""
    c=sim.config
    solution=sim.solution
    target_point={'x':solution.x,'y':solution.y} if solution.ok else None
    def sea_point(distance,bearing):
        if not math.isfinite(distance) or not math.isfinite(bearing):return None
        return {'x':distance*math.cos(bearing),'y':distance*math.sin(bearing)}
    command_point=sea_point(command['distance'],command['bearing'])
    feedback_point=sea_point(sim.plant.distance,sim.turret.bearing)
    markers=[]
    for ident,point,reason in (('target',target_point,None if solution.ok else solution.reason),
                               ('command',command_point,None if command_point else 'invalid_command_state'),
                               ('feedback',feedback_point,None if feedback_point else 'invalid_barrel_state')):
        screen=project(camera,point['x'],point['y']) if point else None
        markers.append({'id':ident,'world':point,'screen':screen,
                        'reason':reason or (screen.get('reason') if screen else None)})
    center=project(camera,sim.target.x,sim.target.y,8.)
    hull=_polygon(camera,_ship_polygon(sim.target,c.target_length,c.target_width,0.))
    # Simple side elevation, using the same projected world geometry on both ends.
    deck=_ship_polygon(sim.target,c.target_length*.8,c.target_width*.65,14.)
    superstructure=_polygon(camera,deck)
    _,ty=_tangents(camera)
    # Horizon is the projection of rays with zero world elevation.
    hv=.5+math.tan(camera.pitch)/(2*ty)
    grid=[];range_ticks=[]
    for distance in (1000.,2500.,5000.,10000.,15000.,20000.,26000.):
        points=[]
        for side in (-.55,.55):
            bearing=camera.yaw+side
            p=project(camera,distance*math.cos(bearing),distance*math.sin(bearing))
            if p['x'] is not None:points.append([p['x'],p['y']])
        if len(points)==2:grid.append(points)
        tick=project(camera,distance*math.cos(camera.yaw),distance*math.sin(camera.yaw))
        range_ticks.append({'distance':distance,'screen':tick})
    pending=sim.plant.pending
    correction=None
    if pending:
        correction={'input_id':pending['inputId'],'du':pending['du'],
                    't_send':pending['t_send'],'t_apply':pending['t_apply'],
                    't_ack':pending.get('t_ack'),'phase':'waiting_feedback' if pending['applied'] else 'input_sent'}
    elif sim._manual_active:
        correction=dict(sim._manual_active)
    elif sim.aiming_mode=='manual' and sim.sight_events:
        correction=dict(sim.sight_events[-1])
    elif sim.plant.log:
        last=sim.plant.log[-1]
        correction={'input_id':last['inputId'],'du':last['du'],'t_send':last['t_send'],
                    't_apply':last['t_apply'],'t_ack':last.get('t_ack'),
                    'phase':'cancelled' if last.get('cancelled') else 'confirmed'}
    angle_error=command['bearing']-sim.turret.bearing
    if math.isfinite(angle_error):angle_error=math.atan2(math.sin(angle_error),math.cos(angle_error))
    else:angle_error=None
    return {'camera':camera.to_dict(),'horizon':[[0.,hv],[1.,hv]],'sea_grid':grid,'range_ticks':range_ticks,
            'target':{'world':{'x':sim.target.x,'y':sim.target.y,'yaw':sim.target.yaw,
                               'length':c.target_length,'width':c.target_width},
                      'hull':hull,'superstructure':superstructure,'visible':center['visible'],
                      'reason':center['reason'] or ('geometry_outside_view' if not hull else None)},
            'markers':markers,'aiming_mode':sim.aiming_mode,'fire_mode':sim.fire_mode,
            'command':dict(command),'feedback':{'bearing':sim.turret.bearing,'distance':sim.plant.distance,
                                               'elevation':sim.plant.elevation},
            'error':{'horizontal':angle_error,
                     'range':command['distance']-sim.plant.distance},
            'status':sim.controller.status if sim.aiming_mode=='automatic' else
                     ('awaiting_ack' if sim._sight_queue or sim._manual_active else 'manual'),
            'fire':fire,'correction':correction,'reload_remaining':max(0.,sim.reload_at-sim.t)}
