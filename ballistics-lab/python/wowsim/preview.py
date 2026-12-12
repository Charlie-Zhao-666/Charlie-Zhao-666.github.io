"""Display-only preview of the target's future track under its *current* inputs.

The preview freezes the throttle/rudder that are applied right now and pushes
the target forward with the shared ``motion.steer`` step at the world's fixed
``dt`` -- the same bounded speed / turn-rate / acceleration model the
simulation itself uses.  It never consults the manoeuvre AI, never draws from
any RNG and never touches the fire-control state: it is a reference overlay
only, and its truth-based aim point must not be fed back into the observed
fire-control loop.

Performance (UI rebuilds at ~5 Hz): one forward pass of ``ceil(horizon/dt)``
steer calls is cached; the intercept root search then evaluates positions from
that cache, using the same in-step formula ``Simulation.target_at`` uses for
hit settlement, so no root evaluation re-integrates from t=0.

All times in the result are relative to the moment the preview was built.
"""
from dataclasses import dataclass, field, replace
import math
from numbers import Real

from .geometry import clamp
from .intercept import Solution, solve_intercept
from .motion import ShipState, propagate, steer

MAX_STEPS = 100_000      # forward-integration guard for the UI thread
MAX_POINTS = 10_000      # display sample guard
_SNAP = 1e-7             # relative-time snap onto the dt grid (steps)
_TIME_TOL = 1e-7         # seconds of tolerance at the window ends
DEFAULT_MARKERS = (0, 5, 10, 20, 30, 45)


@dataclass(frozen=True)
class InputPreview:
    """Future track under frozen current inputs and the aim point on that track.

    ``points``: ``((t_rel, ShipState), ...)`` starting at 0 and ending at
    ``horizon``.  ``aim``: :class:`Solution` whose ``launch`` and ``tof`` are
    relative to the build instant (impact at ``launch + tof``).  ``throttle`` and
    ``rudder`` are the effective (clamped) inputs that were frozen.
    """
    points: tuple
    aim: Solution
    throttle: float
    rudder: float
    horizon: float
    dt: float = 1/60
    _states: tuple = field(default=(), repr=False, compare=False)

    @property
    def impact_time(self):
        """Relative time the shell reaches the aim point, or ``None``."""
        return self.aim.launch+self.aim.tof if self.aim.ok else None

    def state_at(self, t):
        """Target state at relative time ``t`` in ``[0, horizon]`` on this track."""
        if not self._states:
            raise ValueError('preview has no cached trajectory')
        return _state_at(self._states, self.dt, self.horizon, t)

    def markers(self, times=DEFAULT_MARKERS):
        """``(t, state)`` for the requested marker times that fall inside the window."""
        return tuple((t, self.state_at(t)) for t in times if 0 <= t <= self.horizon+_TIME_TOL)


def _finite(name, value):
    try:
        value = float(value)
    except (TypeError, ValueError):
        raise ValueError(f'{name} must be a number') from None
    if not math.isfinite(value):
        raise ValueError(f'{name} must be finite')
    return value


def _state_at(states, dt, horizon, t):
    if not math.isfinite(t) or t < -_TIME_TOL or t > horizon+_TIME_TOL:
        raise ValueError(f'preview time {t!r} outside [0, {horizon}]')
    t = clamp(t, 0., horizon)
    q = t/dt
    k = round(q)
    if abs(q-k) <= _SNAP:          # exactly on a world step: the cached state itself
        return states[k]
    k = math.floor(q)
    nxt = states[k+1]
    # Same in-step evaluation as Simulation.target_at: the step's commanded
    # accel/alpha applied continuously from the step's start state.
    return propagate(replace(states[k], accel=nxt.accel, alpha=nxt.alpha), t-k*dt)


def _sample_times(horizon, interval):
    n = math.ceil(horizon/interval-1e-9)
    times = [i*interval for i in range(n) if i*interval < horizon-_TIME_TOL]
    return times+[horizon]


def build_input_preview(state, throttle, rudder, table, launch_delay=0, max_range=26600,
                        horizon=45, sample_interval=1, dt=1/60):
    """Integrate the frozen current input and solve the intercept on that same track.

    ``launch_delay`` is the wait (relative to now) before the shells could
    leave the muzzle; the root search only covers impacts inside
    ``[launch_delay, horizon]`` so the aim is never extrapolated off the track.
    Unreachable cases return a non-ok :class:`Solution` (``out_of_range``,
    ``no_solution`` or ``launch_beyond_horizon``); malformed inputs raise
    ``ValueError``.
    """
    throttle = clamp(_finite('throttle', throttle), 0., 1.)
    rudder = clamp(_finite('rudder', rudder), -1., 1.)
    launch_delay = _finite('launch_delay', launch_delay)
    max_range = _finite('max_range', max_range)
    horizon = _finite('horizon', horizon)
    sample_interval = _finite('sample_interval', sample_interval)
    dt = _finite('dt', dt)
    if launch_delay < 0:
        raise ValueError('launch_delay must be >= 0')
    if max_range <= 0 or horizon <= 0 or sample_interval <= 0 or dt <= 0:
        raise ValueError('max_range, horizon, sample_interval and dt must be > 0')
    steps = math.ceil(horizon/dt-1e-9)
    if steps > MAX_STEPS:
        raise ValueError(f'horizon/dt needs {steps} steps (limit {MAX_STEPS})')
    if horizon/sample_interval > MAX_POINTS:
        raise ValueError(f'too many preview samples (limit {MAX_POINTS})')
    for name in ('x', 'y', 'speed', 'accel', 'yaw', 'omega', 'alpha'):
        value=getattr(state,name)
        if isinstance(value,bool) or not isinstance(value,Real):
            raise ValueError(f'state.{name} must be a finite real number')
        _finite(f'state.{name}', value)

    # One forward pass on the world's dt grid; ShipState is frozen, so the
    # caller's state object is shared, never modified.
    states = [state]
    s = state
    for _ in range(steps):
        s = steer(s, throttle, rudder, dt)
        states.append(s)
    states = tuple(states)

    def predict(t):
        return _state_at(states, dt, horizon, t)

    points = tuple((t, predict(t)) for t in _sample_times(horizon, sample_interval))

    span = horizon-launch_delay
    if span <= 0:
        aim = Solution(reason='launch_beyond_horizon', launch=launch_delay)
    else:
        # Mirror the world's search window: no root can lie beyond the flight
        # time at the range ceiling (+8 s margin, as Simulation._predict).
        upper = min(table.range_max, max_range)
        try:
            span = min(span, table.tof(upper)+8)
        except ValueError:
            pass
        aim = solve_intercept(predict, table, launch_delay, max_range=max_range, horizon=span)
    return InputPreview(points, aim, throttle, rudder, horizon, dt, states)
