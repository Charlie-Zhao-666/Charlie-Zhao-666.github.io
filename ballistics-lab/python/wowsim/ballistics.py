"""Reference shell ballistics (work package A).

Planar point-mass model in the vertical firing plane ``(s, z)``: ``s`` is the
down-range distance from the muzzle, ``z`` the height above the water
(``z = 0``).  Units are SI throughout (m, s, rad, kg).

Physics (identical in the pinned community sources, see
``Codex/references/claude_sources.md``)::

    d(s, z)/dt = (v_s, v_z)
    d(v_s, v_z)/dt = (0, -g) - k * rho(z) * |v| * (v_s, v_z)
    k = 0.5 * C_D * pi * (d/2)^2 / m
    rho(z) = P0 * M / (R * T) * (T / T0) ** (g*M/(R*L)),   T = T0 - L*z

Integrators
-----------
``"rk4"`` (default)
    Classic fixed-step RK4 (same stage scheme as wows-toolkit e40199a) with a
    cubic-Hermite water crossing inside the last step.
``"rk4_toolkit"``
    Port of wows-toolkit ``simulate_trajectory``: RK4, *linear* crossing
    interpolation and its 200 s limit.  Used only for regression.
``"euler_wows_shell"``
    Port of wows_shell 3221ac8 ``forwardEuler``: density evaluated at the
    post-step height, stop at the first state below the water, no
    interpolation.  Used only to regenerate the upstream verification CSV.

Time
----
Every result carries the physical flight time ``tof_phys`` (seconds of the
ODE) and ``tof_sim = tof_phys / config.time_scale``.  The community
calibration ``time_scale = 2.75`` is applied exactly once, in
``_result``/``_interpolated_result``; trajectory ``points`` stay in physical
time.  It is a community calibration (wows_shell), not the client step size
nor the ship time scale.

All failures raise :class:`ValueError`.
"""

from __future__ import annotations

import bisect
import hashlib
import json
import math
import time
from dataclasses import asdict, dataclass, field, fields
from numbers import Real
from pathlib import Path
from typing import Iterable, Mapping

__all__ = [
    "ALGORITHM_VERSION",
    "BallisticResult",
    "BallisticTable",
    "ShellConfig",
    "air_density",
    "load_shell_config",
    "trajectory",
]

ALGORITHM_VERSION = "wowsim.ballistics/1.0"

# --- ISA constants: identical in wows_shell 3221ac8 (src/shellCPP.hpp L33-L43)
# --- and wows-toolkit e40199a (crates/wowsunpack/src/ballistics.rs L30-L38).
G = 9.8              # gravitational acceleration, m/s^2
T0 = 288.15          # sea-level temperature, K
L = 0.0065           # temperature lapse rate, K/m
P0 = 101325.0        # sea-level pressure, Pa
R_GAS = 8.31447      # ideal gas constant, J/(mol K)
M_AIR = 0.0289644    # molar mass of air, kg/mol
GM_RL = (G * M_AIR) / (R_GAS * L)
RHO0 = P0 * M_AIR / (R_GAS * T0)
DENSITY_EXPONENT = GM_RL - 1.0
ISA_CEILING_M = T0 / L  # temperature reaches 0 K; model undefined above

# Community flight-time calibration (wows_shell shellCPP.hpp L51,
# wows-toolkit ballistics.rs L44).  Applied once: tof_sim = tof_phys / 2.75.
TIME_MULTIPLIER = 2.75
SOURCE_DT = 0.02          # both sources' default integration step, s
TOOLKIT_MAX_TIME = 200.0  # wows-toolkit MAX_TIME, s
DEFAULT_MAX_TIME = 200.0

METHODS = ("rk4", "rk4_toolkit", "euler_wows_shell")


# ---------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------
def _real(value, name: str) -> float:
    """Return ``value`` as a finite float or raise ValueError (bool rejected)."""
    if isinstance(value, bool) or not isinstance(value, Real):
        raise ValueError(f"{name} must be a real number, got {value!r}")
    out = float(value)
    if not math.isfinite(out):
        raise ValueError(f"{name} must be finite, got {value!r}")
    return out


def air_density(z: float) -> float:
    """ISA troposphere density (kg/m^3) at height ``z`` metres above the water.

    Returns 0 above the model ceiling ``T0/L`` (as wows-toolkit does).
    """
    temperature = T0 - L * z
    if temperature <= 0.0:
        return 0.0
    pressure = P0 * (temperature / T0) ** GM_RL
    return M_AIR * pressure / (R_GAS * temperature)


# ---------------------------------------------------------------------------
# configuration
# ---------------------------------------------------------------------------
@dataclass(frozen=True)
class ShellConfig:
    """Shell and launch parameters.

    Defaults: community Yamato 460 mm AP sample from wows_shell 3221ac8
    (``shellParams(.460, 780, .292, 1460, ...)``).  This is a *community
    reference configuration*, not data extracted from a specific game build.
    ``muzzle_height`` 0 m (same launch plane as both sources) is a Demo
    assumption.  Field evidence: ``Codex/references/claude_shell_config_yamato_460_ap.json``.
    """

    muzzle_velocity: float = 780.0   # m/s   (GameParams candidate: bulletSpeed)
    mass: float = 1460.0             # kg    (bulletMass)
    diameter: float = 0.460          # m     (bulletDiametr)
    drag_coefficient: float = 0.292  # 1     (bulletAirDrag)
    muzzle_height: float = 0.0       # m above water, Demo assumption
    time_scale: float = TIME_MULTIPLIER  # tof_sim = tof_phys / time_scale
    name: str = "yamato_460mm_ap_wows_shell_sample"
    label: str = "community_reference"

    def __post_init__(self) -> None:
        for name in ("muzzle_velocity", "mass", "diameter", "time_scale"):
            if _real(getattr(self, name), name) <= 0.0:
                raise ValueError(f"{name} must be > 0")
        if _real(self.drag_coefficient, "drag_coefficient") < 0.0:
            raise ValueError("drag_coefficient must be >= 0")
        height = _real(self.muzzle_height, "muzzle_height")
        if height < 0.0 or height >= ISA_CEILING_M:
            raise ValueError("muzzle_height must be within [0, ISA ceiling)")
        if not isinstance(self.name, str) or not isinstance(self.label, str):
            raise ValueError("name and label must be strings")

    @property
    def drag_factor(self) -> float:
        """``k = 0.5 * C_D * pi * (d/2)^2 / m`` (1/m per unit density)."""
        radius = self.diameter / 2.0
        return 0.5 * self.drag_coefficient * radius * radius * math.pi / self.mass

    def identity(self) -> dict:
        return {f.name: getattr(self, f.name) for f in fields(self)}


def load_shell_config(path: str | Path) -> ShellConfig:
    """Build a :class:`ShellConfig` from an evidence JSON (``fields.*.value``).

    Only the ballistic fields used by the model are read; every field must
    carry its evidence keys.  Raises ValueError on missing/invalid data.
    """
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise ValueError(f"cannot read shell config {path}: {exc}") from exc
    if not isinstance(data, Mapping) or not isinstance(data.get("fields"), Mapping):
        raise ValueError("shell config must contain a 'fields' object")
    required = {"value", "unit", "source", "source_version", "original_field", "conversion", "evidence"}
    mapping = {
        "muzzle_velocity": "muzzle_velocity",
        "mass": "mass",
        "diameter": "diameter",
        "drag_coefficient": "drag_coefficient",
        "muzzle_height": "muzzle_height",
        "time_scale": "time_scale",
    }
    kwargs = {}
    for key, attr in mapping.items():
        spec = data["fields"].get(key)
        if not isinstance(spec, Mapping) or not required.issubset(spec):
            raise ValueError(f"field {key!r} missing or lacks evidence keys")
        kwargs[attr] = spec["value"]
    header = data.get("header", {})
    if isinstance(header, Mapping):
        if isinstance(header.get("config_name"), str):
            kwargs["name"] = header["config_name"]
        if isinstance(header.get("label"), str):
            kwargs["label"] = header["label"]
    return ShellConfig(**kwargs)


# ---------------------------------------------------------------------------
# results
# ---------------------------------------------------------------------------
@dataclass(frozen=True)
class BallisticResult:
    """Water-impact solution for one elevation.

    ``range_m``: horizontal distance muzzle -> water impact (m).
    ``tof_phys``: physical ODE flight time (s); ``tof_sim = tof_phys / time_scale``.
    ``impact_speed`` (m/s); ``impact_angle``: fall angle below horizontal (rad, > 0).
    ``elevation``: launch angle above horizontal (rad).
    ``points``: physical ``(t, s, z)`` samples (empty for table lookups).
    """

    range_m: float
    tof_phys: float
    tof_sim: float
    impact_speed: float
    impact_angle: float
    elevation: float
    points: tuple = ()
    max_height: float = 0.0
    time_scale: float = TIME_MULTIPLIER
    method: str = "rk4"
    dt: float = SOURCE_DT

    @property
    def elevation_deg(self) -> float:
        return math.degrees(self.elevation)


def _result(range_m, tof_phys, speed, angle, elevation, points, max_height, config, method, dt):
    return BallisticResult(
        range_m=range_m,
        tof_phys=tof_phys,
        tof_sim=tof_phys / config.time_scale,  # the single time conversion
        impact_speed=speed,
        impact_angle=angle,
        elevation=elevation,
        points=points,
        max_height=max_height,
        time_scale=config.time_scale,
        method=method,
        dt=dt,
    )


# ---------------------------------------------------------------------------
# integrators
# ---------------------------------------------------------------------------
def _accel(kd: float, z: float, vs: float, vz: float) -> tuple[float, float]:
    temperature = T0 - L * z
    rho = 0.0 if temperature <= 0.0 else RHO0 * (temperature / T0) ** DENSITY_EXPONENT
    kr = kd * rho * math.sqrt(vs * vs + vz * vz)
    return -kr * vs, -G - kr * vz


def _hermite(p0, p1, m0, m1, u):
    u2 = u * u
    u3 = u2 * u
    return ((2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * m0
            + (-2 * u3 + 3 * u2) * p1 + (u3 - u2) * m1)


def _crossing_fraction(z0, z1, m0, m1) -> float:
    """Fraction ``u`` in (0, 1] where the cubic Hermite height reaches 0.

    ``z0 >= 0 >= z1``.  When ``z0 == 0`` (launch from the water) the trivial
    root at u=0 is divided out so the launch is never taken as the landing.
    """
    if z0 > 0.0:
        def f(u):
            return _hermite(z0, z1, m0, m1, u)
    else:
        def f(u):  # z(u)/u with z(0) = 0
            return (1 - u) * (1 - u) * m0 + u * (3 - 2 * u) * z1 + u * (u - 1) * m1
    lo, hi = 0.0, 1.0
    if f(hi) > 0.0:
        raise ValueError("no descending water crossing inside the final step")
    for _ in range(60):
        mid = 0.5 * (lo + hi)
        if f(mid) > 0.0:
            lo = mid
        else:
            hi = mid
    return hi


def _check_state(*values: float) -> None:
    for v in values:
        if not math.isfinite(v):
            raise ValueError("non-finite state during integration")


def _integrate_rk4(config, elevation, dt, max_time, record, landing):
    kd = config.drag_factor
    v0 = config.muzzle_velocity
    s, z = 0.0, config.muzzle_height
    vs, vz = v0 * math.cos(elevation), v0 * math.sin(elevation)
    t = 0.0
    n = 0
    half = 0.5 * dt
    sixth = dt / 6.0
    points = [(0.0, s, z)] if record else None
    max_height = z
    a1s, a1z = _accel(kd, z, vs, vz)
    while True:
        if t >= max_time:
            raise ValueError(f"no water impact within max_time={max_time} s")
        # RK4 stages (wows-toolkit rk4_step scheme)
        z2 = z + vz * half
        vs2 = vs + a1s * half
        vz2 = vz + a1z * half
        a2s, a2z = _accel(kd, z2, vs2, vz2)
        z3 = z + vz2 * half
        vs3 = vs + a2s * half
        vz3 = vz + a2z * half
        a3s, a3z = _accel(kd, z3, vs3, vz3)
        z4 = z + vz3 * dt
        vs4 = vs + a3s * dt
        vz4 = vz + a3z * dt
        a4s, a4z = _accel(kd, z4, vs4, vz4)
        ns = s + sixth * (vs + 2.0 * vs2 + 2.0 * vs3 + vs4)
        nz = z + sixth * (vz + 2.0 * vz2 + 2.0 * vz3 + vz4)
        nvs = vs + sixth * (a1s + 2.0 * a2s + 2.0 * a3s + a4s)
        nvz = vz + sixth * (a1z + 2.0 * a2z + 2.0 * a3z + a4z)
        n += 1
        nt = n * dt
        _check_state(ns, nz, nvs, nvz)
        if nz >= ISA_CEILING_M:
            raise ValueError("trajectory left the ISA model domain")

        if landing == "hermite":
            # Step starts above the water, or at the launch point on the water
            # with an upward velocity (root at u=0 is the launch, not a landing).
            crossed = nz <= 0.0 and (z > 0.0 or (z == 0.0 and vz > 0.0))
        else:  # wows-toolkit: accept a crossing only once state.time > DT
            crossed = nz < 0.0 and t > dt
            if crossed and z <= 0.0:
                raise ValueError("toolkit port: shell entered the water before its crossing guard")
        if crossed:
            if landing == "hermite":
                b1s, b1z = _accel(kd, nz, nvs, nvz)
                u = _crossing_fraction(z, nz, vz * dt, nvz * dt)
                ls = _hermite(s, ns, vs * dt, nvs * dt, u)
                lvs = _hermite(vs, nvs, a1s * dt, b1s * dt, u)
                lvz = _hermite(vz, nvz, a1z * dt, b1z * dt, u)
            else:
                u = z / (z - nz)
                ls = s + (ns - s) * u
                lvs = vs + (nvs - vs) * u
                lvz = vz + (nvz - vz) * u
            lt = t + u * dt
            if record:
                points.append((lt, ls, 0.0))
            speed = math.hypot(lvs, lvz)
            angle = math.atan2(-lvz, lvs)
            if lvz >= 0.0 or lvs <= 0.0:
                raise ValueError("water crossing is not descending")
            return ls, lt, speed, angle, tuple(points) if record else (), max_height

        s, z, vs, vz, t = ns, nz, nvs, nvz, nt
        if z > max_height:
            max_height = z
        if record:
            points.append((t, s, z))
        a1s, a1z = _accel(kd, z, vs, vz)


def _integrate_euler_wows_shell(config, elevation, dt, max_time, record):
    """Bit-faithful port of wows_shell 3221ac8 forward Euler (scalar path)."""
    k = 0.5 * config.drag_coefficient * (config.diameter / 2) ** 2 * math.pi / config.mass
    v0 = config.muzzle_velocity
    x, y = 0.0, config.muzzle_height
    vx, vy = v0 * math.cos(elevation), v0 * math.sin(elevation)
    t = 0.0
    points = [(0.0, x, y)] if record else None
    max_height = y
    while y >= 0.0:
        if t >= max_time:
            raise ValueError(f"no water impact within max_time={max_time} s")
        dx = dt * vx
        dy = dt * vy
        yy = y + dy  # density evaluated at the post-step height
        temperature = T0 - L * yy
        if temperature <= 0.0:
            raise ValueError("trajectory left the ISA model domain")
        pressure = P0 * math.pow(temperature / T0, GM_RL)
        rho = pressure * M_AIR / (R_GAS * temperature)
        k_rho = k * rho
        speed = math.sqrt(vx * vx + vy * vy)
        ddx = -1 * dt * k_rho * (1 * vx * speed + 0 * vx)
        ddy = -1 * dt * (G + k_rho * (1 * vy * speed))
        x += dx
        y += dy
        vx += ddx
        vy += ddy
        t += dt
        _check_state(x, y, vx, vy)
        if y > max_height:
            max_height = y
        if record:
            points.append((t, x, y))
    speed = math.sqrt(vx * vx + vy * vy)
    angle = -math.atan(vy / vx)
    return x, t, speed, angle, tuple(points) if record else (), max_height


def trajectory(elevation: float, config: ShellConfig | None = None, dt: float = SOURCE_DT, *,
               method: str = "rk4", max_time: float = DEFAULT_MAX_TIME,
               record_points: bool = True) -> BallisticResult:
    """Integrate one shell fired at ``elevation`` (rad) until it reaches the water.

    Returns a :class:`BallisticResult`; raises ValueError for invalid input,
    timeout, non-finite state, leaving the ISA domain or no descending
    water crossing.
    """
    cfg = ShellConfig() if config is None else config
    if not isinstance(cfg, ShellConfig):
        raise ValueError("config must be a ShellConfig")
    e = _real(elevation, "elevation")
    if not -math.pi / 2 < e < math.pi / 2:
        raise ValueError("elevation must lie strictly between -90 and +90 degrees")
    step = _real(dt, "dt")
    if step <= 0.0 or step > 1.0:
        raise ValueError("dt must be in (0, 1] s")
    limit = _real(max_time, "max_time")
    if limit <= 0.0:
        raise ValueError("max_time must be > 0")
    if method not in METHODS:
        raise ValueError(f"unknown method {method!r}; expected one of {METHODS}")
    if method == "euler_wows_shell":
        if cfg.muzzle_height == 0.0 and e < 0.0:
            raise ValueError("negative elevation from the water plane has no flight")
        out = _integrate_euler_wows_shell(cfg, e, step, limit, record_points)
    else:
        if cfg.muzzle_height == 0.0 and e <= 0.0:
            raise ValueError("launch from the water plane needs a positive elevation")
        landing = "hermite" if method == "rk4" else "linear"
        if method == "rk4_toolkit":
            limit = min(limit, TOOLKIT_MAX_TIME)
        out = _integrate_rk4(cfg, e, step, limit, record_points, landing)
    range_m, tof_phys, speed, angle, points, max_height = out
    if tof_phys>limit+1e-12:
        raise ValueError(f'no water impact within max_time={limit} s')
    return _result(range_m, tof_phys, speed, angle, e, points, max_height, cfg, method, step)


# ---------------------------------------------------------------------------
# table
# ---------------------------------------------------------------------------
_ROW_CACHE: dict[str, tuple] = {}


def _slopes(xs: list[float], ys: list[float]) -> list[float]:
    """Second-order three-point derivative estimates on a non-uniform grid."""
    n = len(xs)
    if n == 2:
        d = (ys[1] - ys[0]) / (xs[1] - xs[0])
        return [d, d]
    out = [0.0] * n
    for i in range(n):
        if i == 0:
            j0, j1, j2 = 0, 1, 2
        elif i == n - 1:
            j0, j1, j2 = n - 3, n - 2, n - 1
        else:
            j0, j1, j2 = i - 1, i, i + 1
        x0, x1, x2 = xs[j0], xs[j1], xs[j2]
        y0, y1, y2 = ys[j0], ys[j1], ys[j2]
        x = xs[i]
        out[i] = (y0 * (2 * x - x1 - x2) / ((x0 - x1) * (x0 - x2))
                  + y1 * (2 * x - x0 - x2) / ((x1 - x0) * (x1 - x2))
                  + y2 * (2 * x - x0 - x1) / ((x2 - x0) * (x2 - x1)))
    return out


def _monotone_limit(xs: list[float], ys: list[float], ds: list[float]) -> list[float]:
    """Fritsch-Carlson limiter so increasing data stay increasing."""
    ds = list(ds)
    for i in range(len(xs) - 1):
        delta = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i])
        if delta <= 0.0:
            ds[i] = ds[i + 1] = 0.0
            continue
        ds[i] = max(ds[i], 0.0)
        ds[i + 1] = max(ds[i + 1], 0.0)
        a, b = ds[i] / delta, ds[i + 1] / delta
        r = a * a + b * b
        if r > 9.0:
            tau = 3.0 / math.sqrt(r)
            ds[i] = tau * a * delta
            ds[i + 1] = tau * b * delta
    return ds


class _Channel:
    """Piecewise cubic Hermite interpolant y(x) on strictly increasing knots."""

    __slots__ = ("xs", "ys", "ds")

    def __init__(self, xs: list[float], ys: list[float], monotone: bool) -> None:
        self.xs, self.ys = xs, ys
        ds = _slopes(xs, ys)
        self.ds = _monotone_limit(xs, ys, ds) if monotone else ds

    def __call__(self, i: int, x: float) -> float:
        x0, x1 = self.xs[i], self.xs[i + 1]
        h = x1 - x0
        u = (x - x0) / h
        return _hermite(self.ys[i], self.ys[i + 1], self.ds[i] * h, self.ds[i + 1] * h, u)


class BallisticTable:
    """Monotone low-branch lookup table built by direct integration.

    Rows are computed for elevations ``min_elevation_deg .. max_elevation_deg``
    in ``step_deg`` increments and truncated at the first non-increasing range
    (maximum-range peak), so only the low branch is kept.  ``solve_range`` /
    ``tof`` interpolate (cubic Hermite in range) without integrating.
    Out-of-table distances raise ValueError.  The fire-control limit (e.g.
    26.63 km) is applied by the caller on top of ``range_max``.
    """

    def __init__(self, config: ShellConfig | None = None, step_deg: float = 0.25,
                 max_elevation_deg: float = 40.0, *, min_elevation_deg: float = 0.0,
                 dt: float = SOURCE_DT, method: str = "rk4") -> None:
        cfg = ShellConfig() if config is None else config
        if not isinstance(cfg, ShellConfig):
            raise ValueError("config must be a ShellConfig")
        step = _real(step_deg, "step_deg")
        hi = _real(max_elevation_deg, "max_elevation_deg")
        lo = _real(min_elevation_deg, "min_elevation_deg")
        if step <= 0.0 or step > 10.0:
            raise ValueError("step_deg must be in (0, 10]")
        if not (-89.0 <= lo < hi <= 89.0) or hi <= 0.0:
            raise ValueError("require -89 <= min_elevation_deg < max_elevation_deg <= 89 and max > 0")
        if cfg.muzzle_height == 0.0 and lo < 0.0:
            raise ValueError("negative elevations need a muzzle above the water")
        if method not in ("rk4", "rk4_toolkit"):
            raise ValueError("table method must be 'rk4' or 'rk4_toolkit'")
        step_dt = _real(dt, "dt")
        if step_dt <= 0.0 or step_dt > 1.0:
            raise ValueError("dt must be in (0, 1] s")

        self.config = cfg
        self.step_deg = step
        self.min_elevation_deg = lo
        self.max_elevation_deg = hi
        self.dt = step_dt
        self.method = method
        self.identity = {
            "algorithm_version": ALGORITHM_VERSION,
            "shell": cfg.identity(),
            "environment": {
                "model": "ISA troposphere, no wind",
                "g": G, "T0": T0, "L": L, "P0": P0, "R": R_GAS, "M": M_AIR,
            },
            "launch_height_m": cfg.muzzle_height,
            "reference_plane": "launch at (s=0, z=muzzle_height); impact at water plane z=0",
            "time_conversion": {"tof_sim": "tof_phys / time_scale", "time_scale": cfg.time_scale,
                                "applied": "once, at output"},
            "method": method,
            "landing": "cubic_hermite" if method == "rk4" else "linear",
            "dt": step_dt,
            "step_deg": step,
            "min_elevation_deg": lo,
            "max_elevation_deg": hi,
            "branch": "low (monotone increasing range)",
            "interpolation": "cubic Hermite in range; Fritsch-Carlson limited for elevation/tof",
        }
        self.identity_key = hashlib.sha256(
            json.dumps(self.identity, sort_keys=True, separators=(",", ":")).encode("utf-8")
        ).hexdigest()

        start = time.perf_counter()
        cached = _ROW_CACHE.get(self.identity_key)
        if cached is None:
            cached = self._build_rows()
            _ROW_CACHE[self.identity_key] = cached
        rows, peak = cached
        self.build_seconds = time.perf_counter() - start
        self.rows: tuple[tuple[float, float, float, float, float, float], ...] = rows
        self.peak_reached: bool = peak
        if len(rows) < 2:
            raise ValueError("table has fewer than two monotone rows")

        self.elevation_min = rows[0][0]
        self.elevation_max = rows[-1][0]
        self.range_min = rows[0][1]
        self.range_max = rows[-1][1]

        ranges = [r[1] for r in rows]
        self._ranges = ranges
        self._by_range = (
            _Channel(ranges, [r[0] for r in rows], monotone=True),   # elevation
            _Channel(ranges, [r[2] for r in rows], monotone=True),   # tof_phys
            _Channel(ranges, [r[3] for r in rows], monotone=False),  # impact speed
            _Channel(ranges, [r[4] for r in rows], monotone=False),  # impact angle
        )
        elevations = [r[0] for r in rows]
        self._elevations = elevations
        self._by_elevation = (
            _Channel(elevations, ranges, monotone=True),
            _Channel(elevations, [r[2] for r in rows], monotone=True),
            _Channel(elevations, [r[3] for r in rows], monotone=False),
            _Channel(elevations, [r[4] for r in rows], monotone=False),
        )

    # -- construction -----------------------------------------------------
    def _elevation_grid(self) -> list[float]:
        count = int(math.floor((self.max_elevation_deg - self.min_elevation_deg) / self.step_deg + 1e-9))
        degs = [self.min_elevation_deg + i * self.step_deg for i in range(count + 1)]
        if self.max_elevation_deg - degs[-1] > 1e-9:
            degs.append(self.max_elevation_deg)
        return [math.radians(d) for d in degs]

    def _build_rows(self):
        cfg = self.config
        rows = []
        peak = False
        for e in self._elevation_grid():
            if cfg.muzzle_height == 0.0 and e == 0.0:
                # Point-blank limit: zero range, zero time, flat, muzzle speed.
                row = (0.0, 0.0, 0.0, cfg.muzzle_velocity, 0.0, 0.0)
            else:
                res = trajectory(e, cfg, self.dt, method=self.method, record_points=False)
                row = (e, res.range_m, res.tof_phys, res.impact_speed, res.impact_angle, res.max_height)
            if rows and row[1] <= rows[-1][1]:
                peak = True
                break
            rows.append(row)
        return tuple(rows), peak

    # -- lookups ----------------------------------------------------------
    def _locate(self, knots: list[float], value: float) -> int:
        i = bisect.bisect_right(knots, value) - 1
        return min(max(i, 0), len(knots) - 2)

    def solve_range(self, distance: float) -> BallisticResult:
        """Low-branch solution for horizontal ``distance`` (m) by interpolation."""
        d = _real(distance, "distance")
        if d < self.range_min:
            raise ValueError(f"distance {d:.3f} m below low-branch minimum {self.range_min:.3f} m")
        if d > self.range_max:
            raise ValueError(f"distance {d:.3f} m beyond table maximum {self.range_max:.3f} m")
        i = self._locate(self._ranges, d)
        elev_c, tof_c, speed_c, angle_c = self._by_range
        return self._interpolated_result(d, elev_c(i, d), tof_c(i, d), speed_c(i, d), angle_c(i, d))

    def tof(self, distance: float) -> float:
        """Simulation-clock flight time (s) for ``distance`` (m)."""
        return self.solve_range(distance).tof_sim

    def at_elevation(self, elevation: float) -> BallisticResult:
        """Nominal impact for a muzzle ``elevation`` (rad) inside the table."""
        e = _real(elevation, "elevation")
        if e < self.elevation_min - 1e-15 or e > self.elevation_max + 1e-15:
            raise ValueError("elevation outside the table's low branch")
        e = min(max(e, self.elevation_min), self.elevation_max)
        i = self._locate(self._elevations, e)
        range_c, tof_c, speed_c, angle_c = self._by_elevation
        return self._interpolated_result(range_c(i, e), e, tof_c(i, e), speed_c(i, e), angle_c(i, e))

    def _interpolated_result(self, range_m, elevation, tof_phys, speed, angle) -> BallisticResult:
        tof_phys = max(tof_phys, 0.0)
        return _result(range_m, tof_phys, speed, angle, elevation, (), 0.0, self.config,
                       f"table:{self.method}", self.dt)

    # -- serialisation ----------------------------------------------------
    def to_dict(self) -> dict:
        return {
            "identity": self.identity,
            "identity_key": self.identity_key,
            "columns": ["elevation_rad", "range_m", "tof_phys_s", "impact_speed_mps",
                        "impact_angle_rad", "max_height_m"],
            "rows": [list(r) for r in self.rows],
            "peak_reached": self.peak_reached,
            "range_min": self.range_min,
            "range_max": self.range_max,
        }
