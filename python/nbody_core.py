"""Portable float64 N-body compute for the browser Python Lab (G=1).

Provenance: site's physics.js, adaptive.js and taylor45.js (2026-11-10),
and the user's read-only nbody_taylor45_cpu.py / N body simulation Lab.py.
The degree-45 position AND velocity recurrence is unchanged. NumPy batches
pair/series contractions; no Numba, native error control, or JS integrator.
Predicted-v2 work selection uses accepted history and actual h/previous_h.
Protected replay spends only accepted shrink credits, bounded by entry dt.

advance budgets count trial/probe operations, and check the CPU-wall deadline
between operations. A single numerical trial is atomic. Timings include
integration and step selection; accepted-frame copying/JSON is excluded.
"""
import json
import math
import time
import re
import numpy as np

ORDER = 45
EPS = 2.220446049250313e-16
TINY = 2.2250738585072014e-308
STATS = ('acceptedSteps trialEvaluations discardedTrials shrinkTrials growTrials '
         'blockedRecovery blockedProbeGrowth probeEvaluations probeWindows '
         'overThresholdSteps archivedProbeEvents protectedRecoveries').split()


def _positive(value, name):
    value = float(value)
    if not math.isfinite(value) or value <= 0:
        raise ValueError(name + ' must be finite and positive.')
    return value


def create_state(orbit):
    p = [[float(x) for x in row] for row in orbit['positions']]
    v = [[float(x) for x in row] for row in orbit['velocities']]
    n = len(p)
    if not n or len(v) != n or any(len(row) != 3 or not all(map(math.isfinite, row)) for row in p + v):
        raise ValueError('Positions and velocities must contain finite three-dimensional vectors.')
    m = [float(x) for x in orbit.get('masses', [1.] * n)]
    if len(m) != n or any(not math.isfinite(x) or x <= 0 for x in m):
        raise ValueError('Every body must have a finite, positive mass.')
    t = float(orbit.get('time', 0))
    return dict(positions=p, velocities=v, masses=m, time=t if math.isfinite(t) else 0.)


def _copy(s):
    return dict(positions=[r[:] for r in s['positions']], velocities=[r[:] for r in s['velocities']],
                masses=s['masses'][:], time=s['time'])


def accelerations(p, m, softening):
    a = [[0., 0., 0.] for _ in m]
    for i in range(len(m)):
        for j in range(i + 1, len(m)):
            d = [p[j][k] - p[i][k] for k in range(3)]
            r2 = d[0]*d[0] + d[1]*d[1] + d[2]*d[2] + softening*softening
            if not r2 > 0 or not math.isfinite(r2):
                raise ValueError('An unresolved collision or non-finite separation stopped integration.')
            denominator = r2 * math.sqrt(r2)
            if denominator == 0:
                raise ValueError('The encounter requires a smaller time step or softening.')
            f = 1. / denominator
            if not math.isfinite(f):
                raise ValueError('The encounter requires a smaller time step or softening.')
            for k in range(3):
                a[i][k] += m[j] * d[k] * f
                a[j][k] -= m[i] * d[k] * f
    return a


def _acceleration(s, softening):
    # Preserve the JS diagnostics-force/mass rounding used by its controller.
    return [[x*m/m for x in row] for row, m in zip(accelerations(s['positions'], s['masses'], softening), s['masses'])]


def _shift(base, slope, h):
    return [[x + h*y for x, y in zip(row, other)] for row, other in zip(base, slope)]


def _taylor_coefficients(p, v, m, softening):
    n = len(m)
    r = np.zeros((n, 3, ORDER + 2), dtype=np.float64)
    r[:, :, 0], r[:, :, 1] = p, v
    i, j = np.triu_indices(n, 1)
    mass = np.asarray(m, dtype=np.float64)
    delta = np.zeros((len(i), 3, ORDER), dtype=np.float64)
    q = np.zeros((len(i), ORDER), dtype=np.float64)
    b = np.zeros_like(q)
    coupling = np.zeros((n, len(i)), dtype=np.float64)
    coupling[i, np.arange(len(i))] = mass[j]
    coupling[j, np.arange(len(i))] = -mass[i]
    with np.errstate(over='raise', invalid='raise', divide='raise'):
        for k in range(ORDER):
            delta[:, :, k] = r[j, :, k] - r[i, :, k]
            qk = np.einsum('pdl,pdl->p', delta[:, :, :k+1], delta[:, :, k::-1])
            if k == 0:
                qk += softening*softening
                if np.any(qk <= 0) or not np.isfinite(qk).all():
                    raise ValueError('Taylor45: coincident particles or non-finite separation.')
                b[:, 0] = 1. / (qk * np.sqrt(qk))
            q[:, k] = qk
            # q[k] participates in the inverse-power recurrence at this order.
            if k:
                b[:, k] = -np.einsum('l,pl,pl->p', np.arange(1, k+1) + 2*k, q[:, 1:k+1], b[:, k-1::-1]) / (2*k*q[:, 0])
            force = np.einsum('pdl,pl->pd', delta[:, :, :k+1], b[:, k::-1])
            r[:, :, k+2] = (coupling @ force) / ((k+1)*(k+2))
        if not np.isfinite(r).all():
            raise ValueError('Taylor45 float64 coefficients became non-finite.')
    return r


def _evaluate_taylor(r, h):
    p = r[:, :, ORDER].copy()
    v = (ORDER+1)*r[:, :, ORDER+1]
    for k in range(ORDER-1, -1, -1):
        p = p*h + r[:, :, k]
        v = v*h + (k+1)*r[:, :, k+1]
    return p.tolist(), v.tolist()


def step(s, h, method='rk4', softening=0., coefficients=None):
    _positive(h, 'Time step')
    p, v, m = s['positions'], s['velocities'], s['masses']
    if method == 'taylor45':
        next_p, next_v = _evaluate_taylor(coefficients if coefficients is not None else _taylor_coefficients(p, v, m, softening), h)
    elif method == 'kdk':
        half_v = _shift(v, accelerations(p, m, softening), h/2)
        next_p = _shift(p, half_v, h)
        next_v = _shift(half_v, accelerations(next_p, m, softening), h/2)
    else:
        k1p, k1v = v, accelerations(p, m, softening)
        k2p = _shift(v, k1v, h/2)
        k2v = accelerations(_shift(p, k1p, h/2), m, softening)
        k3p = _shift(v, k2v, h/2)
        k3v = accelerations(_shift(p, k2p, h/2), m, softening)
        k4p = _shift(v, k3v, h)
        k4v = accelerations(_shift(p, k3p, h), m, softening)
        next_p = [[p[i][d] + h/6*(k1p[i][d]+2*k2p[i][d]+2*k3p[i][d]+k4p[i][d]) for d in range(3)] for i in range(len(m))]
        next_v = [[v[i][d] + h/6*(k1v[i][d]+2*k2v[i][d]+2*k3v[i][d]+k4v[i][d]) for d in range(3)] for i in range(len(m))]
    if not all(math.isfinite(x) for row in next_p+next_v for x in row):
        raise ValueError('The numerical state became non-finite; integration has stopped.')
    next_time = s['time'] + h
    if not math.isfinite(next_time):
        raise ValueError('The simulation time became non-finite.')
    s.update(positions=next_p, velocities=next_v, time=next_time)
    return s


def _norm(v):
    return math.sqrt(v[0]*v[0] + v[1]*v[1] + v[2]*v[2])


def _peak(a):
    return max(math.hypot(math.hypot(v[0], v[1]), v[2]) for v in a)


def predict_work_acceleration(current, previous, previous_h, h):
    if previous is None or not previous_h > 0:
        return [v[:] for v in current]
    ratio = .5*h/previous_h
    return [[x + ratio*(x-y) for x, y in zip(row, old)] for row, old in zip(current, previous)]


class RecoveryBudget:
    def __init__(self, entry):
        self.entry, self.shrink, self.recovered = entry, 0, 0

    def can_grow(self, level):
        return level > self.entry

    def commit(self, previous, accepted):
        if previous != self.entry+self.shrink-self.recovered or accepted < self.entry:
            raise ValueError('Protected recovery exceeded its accepted entry-level budget.')
        self.shrink += max(0, accepted-previous)
        self.recovered += max(0, previous-accepted)

    def record(self):
        return dict(recovery_policy='accepted_shrink_credit_v1', recovery_entry_level=self.entry,
                    accepted_shrink_levels=self.shrink, accepted_recovery_levels=self.recovered,
                    recovery_credit_remaining=self.shrink-self.recovered)


class LabRun:
    def __init__(self, config):
        if isinstance(config, str):
            config = json.loads(config)
        self.stateA = create_state(config['initial'])
        self.comparing = bool(config.get('comparing', False))
        self.stateB = _copy(self.stateA) if self.comparing else None
        self.method = config.get('method', 'rk4').lower()
        if self.method == 'leapfrog': self.method = 'kdk'
        if self.method not in ('rk4', 'kdk', 'taylor45'): raise ValueError('Unsupported integration method.')
        self.mode = 'fixed' if self.comparing else config.get('stepMode', 'fixed')
        if self.mode not in ('fixed', 'acceleration_ratio', 'work_step'): raise ValueError('Unsupported step mode.')
        self.baseDt = _positive(config['baseDt'], 'baseDt')
        self.endTime = float(config['endTime'])
        if not math.isfinite(self.endTime) or self.endTime < self.stateA['time']: raise ValueError('Invalid endTime.')
        self.softening = float(config.get('softening', 0))
        if not math.isfinite(self.softening) or self.softening < 0: raise ValueError('Invalid softening.')
        self.factor = float(config.get('factor', 1.1 if self.mode == 'work_step' else 2))
        if not math.isfinite(self.factor) or self.factor <= 1: raise ValueError('Adaptive factor must exceed one.')
        self.maxPower = config.get('maxPower', 300 if self.mode == 'work_step' else 7)
        if not isinstance(self.maxPower, int) or isinstance(self.maxPower, bool) or not 1 <= self.maxPower <= (64 if self.mode == 'acceleration_ratio' else 10000):
            raise ValueError('Invalid maxPower.')
        try: minimum = self.baseDt / self.factor**self.maxPower
        except OverflowError: minimum = 0
        if minimum <= 0: raise ValueError('Minimum dt is not representable.')
        self.threshold = _positive(config.get('threshold', .01), 'Work threshold')
        self.variant = config.get('variant', 'predicted')
        if self.variant not in ('predicted', 'endpoint'): raise ValueError('Invalid work variant.')
        self.preprobe = self.mode == 'work_step' and config.get('preprobe', True)
        self.time = self.stateA['time']
        self.level = 0
        self.lastDt = 0.
        self.indicator = None
        self.overThreshold = False
        self.phase = 'step'
        self.lastEvent = self.lastProbe = self.activeProbe = self.probeLock = None
        self.probeEvents = []
        self.stats = dict.fromkeys(STATS, 0)
        self.computeSeconds = 0.
        self.error = None
        self.done = self.time >= self.endTime
        self.currentAcceleration = self.previousAcceleration = self.previousMagnitude = None
        self._cache_start = self._cache_coefficients = None
        self._iterator = self._evolve()
        self._latest = self._result(done=self.done)
        # Initialization/energy normalization is outside compute time. Singular
        # fixed states are allowed to reach advance so the last state is returned.
        if self.mode != 'fixed':
            try:
                self.currentAcceleration = _acceleration(self.stateA, self.softening)
                self.scales = [_norm(a) for a in self.currentAcceleration]
                maximum = max(self.scales)
                self.scales = [x if x != 0 else maximum for x in self.scales]
                self.references, self.levels = self.scales[:], [0]*len(self.scales)
                m, p, v = self.stateA['masses'], self.stateA['positions'], self.stateA['velocities']
                kinetic = sum(.5*mass*math.hypot(*vel)**2 for mass, vel in zip(m, v))
                potential = sum(-m[i]*m[j]/math.hypot(*(p[j][d]-p[i][d] for d in range(3)), self.softening) for i in range(len(m)) for j in range(i+1,len(m)))
                self.energyScale = kinetic+abs(potential)
                if self.mode == 'work_step': _positive(self.energyScale, 'Initial energy scale')
            except Exception as exc:
                self.error, self.done, self.phase = str(exc), True, 'error'
                self._latest = self._result(done=True)

    def _result(self, accepted=False, dt=0., **extra):
        probe = self.activeProbe or (self.probeLock['event'] if self.probeLock else None)
        return dict(accepted=accepted, dt=dt, ratio=dt/self.baseDt if accepted else 0,
                    level=self.level, nominalDt=self.baseDt/self.factor**self.level,
                    lastAcceptedDt=self.lastDt, lastAcceptedRatio=self.lastDt/self.baseDt,
                    phase=self.phase, time=self.time, indicator=self.indicator,
                    overThreshold=self.overThreshold,
                    probe=dict(probe, phase='probe' if self.activeProbe else 'replay') if probe else None, **extra)

    def _clip(self, proposal, roundoff=True):
        remaining = self.endTime-self.time
        tolerance = 8*EPS*max(self.endTime, self.baseDt) if roundoff else 0
        return (remaining, self.endTime) if proposal >= remaining-tolerance else (proposal, self.time+proposal)

    def _trial(self, start, h):
        if not h > 0 or start['time']+h <= start['time']: raise ValueError('Adaptive dt is below floating-point time resolution.')
        coefficients = None
        if self.method == 'taylor45':
            if self._cache_start is not start:
                self._cache_coefficients = _taylor_coefficients(start['positions'], start['velocities'], start['masses'], self.softening)
                self._cache_start = start
            coefficients = self._cache_coefficients
        attempt = _copy(start)
        step(attempt, h, self.method, self.softening, coefficients)
        return attempt, _acceleration(attempt, self.softening)

    def _indicators(self, a, v, h):
        values = []
        for mass, row, vel in zip(self.stateA['masses'], a, v):
            weight = mass/self.energyScale
            power = abs(row[0]*vel[0]+row[1]*vel[1]+row[2]*vel[2])*weight
            squared = row[0]*row[0]+row[1]*row[1]+row[2]*row[2]
            q = (power+.5*squared*weight*h)*h
            if not math.isfinite(q): raise ValueError('The displacement-work indicator became non-finite.')
            values.append(q)
        return max(values)

    def _window(self, time_, a):
        magnitude = _peak(a)
        return dict(startTime=time_, peakTime=time_, reference=magnitude, peak=magnitude, descended=False)

    def _observe(self, window, time_, a):
        value = _peak(a)
        tolerance = 64*EPS*max(window['peak'], window['reference'], TINY)
        if value > window['peak']+tolerance:
            window.update(peak=value, peakTime=time_, descended=False)
        elif value < window['peak']-tolerance: window['descended'] = True
        return window['descended'] and value <= window['reference']+tolerance

    def _accept(self, attempt, acceleration, h, time_, q=None):
        self.stateA.update(positions=attempt['positions'], velocities=attempt['velocities'], time=time_)
        self.previousMagnitude = _peak(self.currentAcceleration)
        self.previousAcceleration, self.currentAcceleration = self.currentAcceleration, acceleration
        self.time, self.lastDt, self.indicator = time_, h, q
        self.overThreshold = q is not None and q > self.threshold
        self.stats['acceptedSteps'] += 1
        if self.overThreshold: self.stats['overThresholdSteps'] += 1
        if self.probeLock:
            tracker, event = self.probeLock['tracker'], self.probeLock['event']
            exited = self._observe(tracker, time_, acceleration)
            reached = time_ >= event['probeEndTime']
            if (exited and reached) or time_ == self.endTime:
                event.update(replayEndTime=time_, replayPeakTime=tracker['peakTime'], replayPeakAcceleration=tracker['peak'],
                             replayCompleted=exited and reached, replaySteps=self.stats['acceptedSteps']-event['entryAcceptedSteps'])
                self.lastProbe, self.probeLock = event.copy(), None
        self.phase = 'replay' if self.probeLock else 'step'
        self._cache_start = self._cache_coefficients = None
        return self._result(True, h)

    def _power_band(self, numerator, denominator):
        if numerator == 0 or denominator == 0: return 0
        ratio = numerator/denominator
        if ratio <= self.factor: return 0
        low, high = 1, self.maxPower
        while low < high:
            mid = (low+high+1)//2
            if ratio >= self.factor**mid: low = mid
            else: high = mid-1
        return low

    def _choose_acceleration(self):
        current = [_norm(a) for a in self.currentAcceleration]
        missing = [x == 0 for x in self.scales]
        maximum = max(current)
        if maximum > 0:
            for i, empty in enumerate(missing):
                if empty: self.references[i] = self.scales[i] = maximum
        old_level = self.level
        for i, value in enumerate(current):
            if not (value > 0 and self.references[i] > 0) or missing[i]: continue
            previous = self.levels[i]
            increase = self._power_band(value, self.references[i])
            self.levels[i] = min(self.maxPower, previous+increase) if increase else max(0, previous-self._power_band(self.references[i], value))
            if self.levels[i] != previous: self.references[i] = self.scales[i]*self.factor**self.levels[i]
        self.level = max(self.levels)
        self.lastEvent = dict(time=self.time, previousLevel=old_level, level=self.level, kind='acceleration-band') if self.level != old_level else None
        return self.baseDt/self.factor**self.level

    def _evolve(self):
        while self.time < self.endTime:
            self.lastEvent = None
            if self.mode == 'fixed':
                h, time_ = self._clip(self.baseDt)
                a = _copy(self.stateA)
                step(a, h, 'rk4' if self.comparing else self.method, self.softening)
                if self.comparing:
                    b = _copy(self.stateB)
                    step(b, h, 'kdk', self.softening)
                    b['time'] = time_
                    self.stateB = b
                a['time'] = time_
                self.stateA, self.time, self.lastDt = a, time_, h
                self.stats['trialEvaluations'] += 1
                self.stats['acceptedSteps'] += 1
                yield self._result(True, h)
                continue
            if self.mode == 'acceleration_ratio':
                h, time_ = self._clip(self._choose_acceleration())
                self.stats['trialEvaluations'] += 1
                attempt, acceleration = self._trial(self.stateA, h)
                yield self._accept(attempt, acceleration, h, time_)
                continue
            checkpoint = _copy(self.stateA)
            velocity = checkpoint['velocities']
            previous_level, failed_levels = self.level, set()
            h, time_ = self._clip(self.baseDt/self.factor**self.level)
            while True:
                self.stats['trialEvaluations'] += 1
                attempt, acceleration = self._trial(checkpoint, h)
                chosen = predict_work_acceleration(self.currentAcceleration, self.previousAcceleration, self.lastDt, h) if self.variant == 'predicted' else acceleration
                q = self._indicators(chosen, velocity, h)
                action = None
                if q > self.threshold:
                    if self.level < self.maxPower:
                        failed_levels.add(self.level)
                        action = 'shrink'
                elif q < self.threshold/self.factor and self.level > 0 and self.probeLock and (self.variant != 'predicted' or not self.probeLock['budget'].can_grow(self.level)):
                    self.stats['blockedProbeGrowth'] += 1
                elif q < self.threshold/self.factor and self.level > 0:
                    enlarged = min(self.baseDt/self.factor**(self.level-1), self.endTime-self.time)
                    if self.level-1 in failed_levels: self.stats['blockedRecovery'] += 1
                    elif enlarged > h: action = 'grow'
                if action:
                    self.stats['discardedTrials'] += 1
                    self.level += 1 if action == 'shrink' else -1
                    self.stats['shrinkTrials' if action == 'shrink' else 'growTrials'] += 1
                    self.lastEvent = dict(kind=action, time=self.time, level=self.level, indicator=q)
                    h, time_ = self._clip(self.baseDt/self.factor**self.level, False)
                    self.phase = 'replay' if self.probeLock else 'step'
                    yield self._result(retry=action, trialIndicator=q)
                    continue
                if self.preprobe and not self.probeLock and self.level < previous_level:
                    entry = _peak(self.currentAcceleration)
                    previous = entry if self.previousMagnitude is None else self.previousMagnitude
                    candidate = _peak(acceleration)
                    tolerance = 64*EPS*max(entry, previous, TINY)
                    if entry > previous+tolerance or candidate > entry+tolerance:
                        self.stats['discardedTrials'] += 1
                        probe_state = _copy(checkpoint)
                        tracker = self._window(self.time, self.currentAcceleration)
                        probe_a, prior_a, prior_h = self.currentAcceleration, self.previousAcceleration, self.lastDt
                        probe_h = h
                        event = dict(startTime=self.time, probeEndTime=self.time, probePeakTime=self.time,
                                     probePeakAcceleration=tracker['peak'], entryAcceleration=entry, probeSteps=0,
                                     probeTrialEvaluations=0, probeOverThresholdSteps=0, probePeakQ=0,
                                     status='probing', replayLevel=previous_level, replayMaxDt=self.baseDt/self.factor**previous_level,
                                     replayCompleted=False, entryAcceptedSteps=self.stats['acceptedSteps'])
                        self.activeProbe, self.phase = event, 'probe'
                        yield self._result(retry='probe-replay', trialIndicator=q)
                        while probe_state['time'] < self.endTime:
                            ph = min(probe_h, self.endTime-probe_state['time'])
                            if not ph > 0 or probe_state['time']+ph <= probe_state['time']: raise ValueError('Pre-probe dt is below floating-point time resolution.')
                            event['probeTrialEvaluations'] += 1
                            self.stats['probeEvaluations'] += 1
                            self.stats['trialEvaluations'] += 1
                            try:
                                probe_attempt, next_a = self._trial(probe_state, ph)
                                chosen_probe = predict_work_acceleration(probe_a, prior_a, prior_h, ph) if self.variant == 'predicted' else next_a
                                probe_q = self._indicators(chosen_probe, probe_state['velocities'], ph)
                            except Exception as exc:
                                if not re.search('non-finite|nonfinite|collision|coincident|encounter|overflow', str(exc), re.I): raise
                                event['status'] = 'numerical_failure_replay_required'
                                yield self._result()
                                break
                            # A new object invalidates Taylor's immutable-start cache.
                            probe_state = probe_attempt
                            probe_state['time'] = min(probe_state['time'], self.endTime)
                            prior_a, probe_a, prior_h = probe_a, next_a, ph
                            event['probeSteps'] += 1
                            event['probeEndTime'] = probe_state['time']
                            if probe_q > self.threshold: event['probeOverThresholdSteps'] += 1
                            event['probePeakQ'] = max(event['probePeakQ'], probe_q)
                            complete = self._observe(tracker, probe_state['time'], next_a)
                            event.update(probePeakTime=tracker['peakTime'], probePeakAcceleration=tracker['peak'])
                            if complete: event['status'] = 'peak_and_return'
                            elif probe_state['time'] == self.endTime: event['status'] = 'end_time_before_exit'
                            yield self._result()
                            if complete: break
                        if event['status'] == 'probing': event['status'] = 'end_time_before_exit'
                        self.stats['probeWindows'] += 1
                        self.probeEvents.append(event)
                        if len(self.probeEvents) > 256:
                            self.probeEvents.pop(0)
                            self.stats['archivedProbeEvents'] += 1
                        self.activeProbe = None
                        self.probeLock = dict(event=event, tracker=self._window(self.time, self.currentAcceleration))
                        if self.variant == 'predicted':
                            self.probeLock['budget'] = RecoveryBudget(previous_level)
                            event.update(self.probeLock['budget'].record())
                        self.level, self.phase = previous_level, 'replay'
                        h, time_ = self._clip(self.baseDt/self.factor**self.level, False)
                        continue
                if self.level != previous_level:
                    self.lastEvent = dict(kind='work-band', time=self.time, previousLevel=previous_level, level=self.level, dt=h)
                if self.variant == 'predicted' and self.probeLock:
                    self.probeLock['budget'].commit(previous_level, self.level)
                    self.probeLock['event'].update(self.probeLock['budget'].record())
                    if self.level < previous_level: self.stats['protectedRecoveries'] += 1
                yield self._accept(attempt, acceleration, h, time_, q)
                break
        self.phase = 'done'
        return self._result(done=True)

    def advance(self, max_steps=128, budget_ms=20):
        if not isinstance(max_steps, int) or max_steps < 1 or max_steps > 4096: raise ValueError('max_steps must be an integer from 1 to 4096.')
        budget_ms = _positive(budget_ms, 'budget_ms')
        frames, operations = [], 0
        started = time.perf_counter()
        while not self.done and operations < max_steps:
            op_started = time.perf_counter()
            try:
                value = next(self._iterator)
                value = dict(value, done=False, operations=1)
            except StopIteration as stop:
                self.done = True
                value = dict(stop.value or self._result(), done=True, operations=1)
            except Exception as exc:
                self.error = str(exc) or type(exc).__name__
                self.phase, self.done = 'error', True
                value = self._result(done=True, operations=1)
            self.computeSeconds += time.perf_counter()-op_started
            self._latest = value
            operations += 1
            if value['accepted']:
                frames.append(dict(stateA=_copy(self.stateA), stateB=_copy(self.stateB) if self.stateB else None,
                                   dt=value['dt'], result=value.copy(), controller=dict(stats=self.stats.copy(), level=self.level, phase=self.phase), computeSeconds=self.computeSeconds))
            if (time.perf_counter()-started)*1000 >= budget_ms: break
        return dict(frames=frames, result=self._latest.copy(), controller=self.controller_snapshot(),
                    computeSeconds=self.computeSeconds, done=self.done, error=self.error,
                    stateA=_copy(self.stateA), stateB=_copy(self.stateB) if self.stateB else None)

    def controller_snapshot(self):
        return dict(stats=self.stats.copy(), level=self.level, phase=self.phase,
                    lastEvent=self.lastEvent.copy() if self.lastEvent else None,
                    lastProbe=self.lastProbe.copy() if self.lastProbe else None,
                    probeEvents=[e.copy() for e in self.probeEvents])


_active_run = None


def start_json(config_json):
    global _active_run
    _active_run = LabRun(json.loads(config_json))
    return json.dumps(dict(ready=True), allow_nan=False)


def advance_json(max_steps=128, budget_ms=20):
    if _active_run is None: raise ValueError('Start a run before advancing.')
    return json.dumps(_active_run.advance(max_steps, budget_ms), allow_nan=False, separators=(',', ':'))
