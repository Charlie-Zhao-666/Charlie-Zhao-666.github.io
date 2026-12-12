"""Deterministic stationary-target benchmark hit probability (no RNG).

Model, identical to ``shots.sample_dispersion``: phi ~ U[0, 2pi) and |r| with CDF
``shots.radial_cdf(q, sigma)`` on [0, 1], independent of phi; the local impact offset is
``cross = a*r*cos(phi)``, ``along = b*r*sin(phi)``. The aim point is the capsule centre.
The capsule long axis is rotated by ``relative_yaw`` from the along (firing) direction
towards +cross, matching world.py, i.e. ``relative_yaw = target_yaw - bearing`` at launch.
(The result is even and pi-periodic in relative_yaw, so the sign convention cannot bias it.)

For a fixed phi the impact lies on the ray t*d(phi), d = (a cos phi, b sin phi), t = |r|
(r < 0 is the opposite ray, which has the same law because r is symmetric). The capsule is
convex and contains its centre, so the ray is inside exactly for t <= t_max(phi), giving

    P = (1/2pi) * integral_0^{2pi} radial_cdf(min(1, t_max(phi)), sigma) dphi,

evaluated by the composite midpoint rule with ``angular_samples`` nodes on the full circle.
The capsule is centrally symmetric, so t_max(phi + pi) = t_max(phi); with an even node count
only the first half of the nodes is evaluated (the same sum, half the work). The quadrature
error is a numerical approximation: it is checked by refinement, not bounded rigorously.
"""
import math
import numbers
import operator
from functools import lru_cache

from .shots import radial_cdf

__all__ = ['stationary_hit_probability']


def _real(value, name):
    if isinstance(value, bool) or not isinstance(value, numbers.Real):
        raise ValueError(f'{name} must be a real number')
    x = float(value)
    if not math.isfinite(x):
        raise ValueError(f'{name} must be finite')
    return x


def _samples(value):
    if isinstance(value, bool) or isinstance(value, float):
        raise ValueError('angular_samples must be a positive integer')
    try:
        n = operator.index(value)
    except TypeError:
        raise ValueError('angular_samples must be a positive integer') from None
    if n < 1:
        raise ValueError('angular_samples must be a positive integer')
    return n


@lru_cache(maxsize=8)
def _nodes(n):
    """(cos, sin) of midpoint nodes (k + 1/2) * 2pi/n; first half only when n is even."""
    step = 2 * math.pi / n
    count = n // 2 if n % 2 == 0 else n
    return tuple((math.cos((k + .5) * step), math.sin((k + .5) * step)) for k in range(count))


def stationary_hit_probability(sigma, a_cross, b_along, length, width, relative_yaw,
                               angular_samples=4096):
    """Probability that one shell aimed at a stationary capsule's centre hits it.

    Inputs in metres / radians: ``a_cross``/``b_along`` are the dispersion semi-axes
    (``cross = a*r*cos(phi)``, ``along = b*r*sin(phi)``), ``length``/``width`` the capsule,
    ``relative_yaw`` the hull long axis angle from the firing direction. Returns a float
    in [0, 1]; no dispersion (a = b = 0) returns 1.0. Invalid input raises ValueError.
    """
    sigma = _real(sigma, 'sigma')
    a = _real(a_cross, 'a_cross')
    b = _real(b_along, 'b_along')
    length = _real(length, 'length')
    width = _real(width, 'width')
    yaw = _real(relative_yaw, 'relative_yaw')
    n = _samples(angular_samples)
    if sigma <= 0:
        raise ValueError('sigma must be positive')
    if a < 0 or b < 0:
        raise ValueError('dispersion semi-axes must be non-negative')
    if not length >= width > 0:
        raise ValueError('capsule requires length >= width > 0')
    if a == 0 and b == 0:
        return 1.0

    psi = math.fmod(yaw, math.pi)
    sp, cp = math.sin(psi), math.cos(psi)
    # Ray direction in the hull frame: u along the hull axis, v across it.
    au, bu = a * sp, b * cp      # u = a*cos(phi)*sin(psi) + b*sin(phi)*cos(psi)
    av, bv = a * cp, b * sp      # v = a*cos(phi)*cos(psi) - b*sin(phi)*sin(psi)
    rho = width / 2              # cap radius / half-width
    h = (length - width) / 2     # half-length of the straight segment
    rho2, h2 = rho * rho, h * h

    nodes = _nodes(n)
    total = 0.0
    for c, s in nodes:
        u = abs(au * c + bu * s)
        v = abs(av * c - bv * s)
        dd = u * u + v * v
        if dd == 0.0:
            total += 1.0
            continue
        if rho * u <= h * v:
            t = rho / v  # leaves through a flat side at |v_hull| = rho
        else:            # leaves through an end cap: (t*u - h)^2 + (t*v)^2 = rho^2
            t = (h * u + math.sqrt(rho2 * dd - h2 * v * v)) / dd
        total += 1.0 if t >= 1.0 else radial_cdf(t, sigma)
    return min(1.0, max(0.0, total / len(nodes)))
