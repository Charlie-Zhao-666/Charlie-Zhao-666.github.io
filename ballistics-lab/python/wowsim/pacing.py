"""Wall-clock pacing changes step count, never the physics step size."""
import math
import time

def normalize_speed(value):
    try:value=float(value)
    except (ValueError,TypeError):raise ValueError('speed must be finite') from None
    if not math.isfinite(value):raise ValueError('speed must be finite')
    return round(max(1.,min(10.,value)),1)

def advance_frame(sim,accumulator,elapsed,speed,paused,*,budget_seconds=.012,clock=time.perf_counter):
    if paused:return 0.,0
    if not math.isfinite(elapsed) or elapsed<0:raise ValueError('elapsed must be finite and nonnegative')
    accumulator+=elapsed*normalize_speed(speed)
    start=clock();steps=0;dt=sim.config.dt
    if dt<=0 or not math.isfinite(dt):raise ValueError('fixed dt must be finite and positive')
    while accumulator+1e-12>=dt:
        if clock()-start>=budget_seconds:break
        sim.step();accumulator=max(0.,accumulator-dt);steps+=1
    return accumulator,steps
