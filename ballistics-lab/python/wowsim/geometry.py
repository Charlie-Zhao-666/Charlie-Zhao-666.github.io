"""World geometry; all angles are radians, distances metres."""
import math

def clamp(x, low, high):
    return max(low, min(high, x))

def wrap_angle(x):
    return (x + math.pi) % (2*math.pi) - math.pi

def capsule_hit(px, py, x, y, yaw, length, width):
    if not (length >= width > 0):
        raise ValueError('capsule requires length >= width > 0')
    dx, dy = px-x, py-y
    along = dx*math.cos(yaw)+dy*math.sin(yaw)
    across = -dx*math.sin(yaw)+dy*math.cos(yaw)
    excess = max(0, abs(along)-(length-width)/2)
    return excess*excess+across*across <= (width/2)**2+1e-9
