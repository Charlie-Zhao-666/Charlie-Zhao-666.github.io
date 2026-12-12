"""Bounded, standard-library browser adapter for the authoritative wowsim core.

Importing this module performs no simulation, table construction or probing.
Only explicit create_session constructs the real native Simulation. Rendering
and scientific values always come from wowsim.display.build_frame.

2026-11-22 performance revision (see Codex/2026-11-22-ballistics-performance-tutorial):
- Frames are built once in compact form: display.build_frame(tails=False) plus references to the
  append-only session logs (path, controller, virtual inputs, sight events, shot launches/settlements)
  and to values that change rarely (ballistic table, cached trajectory, last-salvo outline, salvos,
  statistics). expand_frame() turns a compact frame back into exactly the full DisplayFrame.
- Callers that pass known= (the page client) receive wire v2: compact frames plus only the log rows and
  values they do not hold yet. known=None keeps the released full-frame replies.
- The export cache keeps, whatever the request size: every step at which the controller log, sight events,
  settlements or salvo counter changed (control confirmations, manual execution/acknowledgement, launches,
  settlements); the step of each discrete input applied through set_input/pause_session (inputs rejected
  by validation or after a stop get none); the stop frame; the frame at the moment of export; and one background
  frame every 60 steps (1 simulated second). Since 2026-11-23 each step keeps only its latest saved frame. Continuous inputs queued through advance(inputs=...) are all kept in the export's inputs log, but get
  a saved frame only when they coincide with one of those frames. Saved frames are held as zlib-compressed JSON
  and MAX_CACHE_BYTES counts the bytes actually held (previously ~32 MiB of JSON was held as Python objects).
  All limit values are unchanged; the export bound still applies to the uncompressed JSON export.
- MAX_FRAME_BYTES on wire v2 (2026-11-23 note): the compact frame text and every referenced value are each checked
  against 2 MiB; the expanded frame is not serialized again per frame (that would bring back the per-frame cost).
  The expanded frame is therefore bounded by compact frame + fixed-count tails of fixed-schema log rows
  (display.TAIL_LIMITS: 600 path, 120 controller, 120 virtual-input, 120 sight-event and 180 shot rows) + the five
  referenced values. Measured over a full 600 s default session the largest expanded frame stays far below
  2 MiB (see the task's evidence/export-600s-summary.json). known=None (v1) replies still check each full frame.
- ballistics-session/1 exports (released before 2026-11-22) already hold complete frames; expand_frame is only for /2.

2026-11-23 export-bound revision (same task folder, reports/followup-result.md):
- Holding the cache compressed meant the 32 MiB cache bound no longer kept the export under its 64 MiB bound: a
  default 600 s session measured 97.6 % of it and a session with a zoom input every 5 s was refused at export.
- The export bound is measured on the compact JSON the page saves (no spaces; the page writes JSON.stringify).
- At most one saved frame per step: a later frame saved at the same step (inputs while paused, an input right after
  an event) replaces the earlier one; every input stays in the inputs log.
- Saved frames are held in export form (frame encoding compact-2): a part whose JSON text equals the copy held by
  the latest saved frame that holds that part explicitly is left out and named in "$same" with that frame's index. Saved values
  (blobs) of the same kind are held as {"$base": key, "set": {...}} against the last full value of their kind when
  that is under 1/8 of the full text. Both are lossless; expand_frame resolves them.
- The adapter keeps a running projection of the export's size (saved frames, values, logs, inputs, queued inputs,
  queued manual sight commands and the current salvo/statistics summary). When the projection reaches
  MAX_EXPORT_BYTES - EXPORT_RESERVE the session stops with export_size_limit, like the cache bound, so the export
  still fits; EXPORT_RESERVE (1 MiB) covers the fixed metadata, the active sight/plant rows and the stop/export frame
  (measured compact frames are about 24 KB; a frame and its new values may in principle reach 2 MiB each, which only
  the exact check at export then catches). The exact check at export stays as the last resort.
"""
from dataclasses import asdict, fields, is_dataclass
import copy
import itertools
import json
import math
try:
    import zlib
except ImportError:  # The packaged runtime ships zlib; without it the cache simply holds plain JSON bytes.
    zlib = None

DT = 1 / 60
MAX_STEPS = 120
MAX_SECONDS = 600
MAX_SESSIONS = 2
MAX_FRAMES = 6000
MAX_INPUTS = 12000
MAX_RECORDS = 20000
MAX_CACHE_BYTES = 32 * 1024 * 1024
MAX_FRAME_BYTES = 2 * 1024 * 1024
MAX_EXPORT_BYTES = 64 * 1024 * 1024
WIRE_VERSION = 2
BACKGROUND_EVERY = 60  # fixed steps between saved background frames (1 simulated second)
EXPORT_RESERVE = 1024 * 1024  # export bytes kept free for fixed metadata and the stop/export frame
# Upper bound of one queued manual sight command in compact JSON (8 fixed fields: an int id, five floats of at most
# 24 characters, null and "input_sent" -- at most about 225 bytes); counted per row because the queue drains in step.
_SIGHT_ROW_BOUND = 256
_LOGS = ('path', 'controller', 'virtual_inputs', 'sight_events', 'launches')
# Frame parts compared value by value for the export's "$same" (the others are compared whole).
_SPLIT = frozenset(('target', 'solution', 'preview', 'sight', 'track', 'intercept', 'dispersion', 'control',
                    'ballistics'))
_sessions = {}
_next_session = 0


def _number(value, name, lo, hi, integer=False):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f'{name} must be finite numeric')
    if integer and (not isinstance(value, int)):
        raise ValueError(f'{name} must be an integer')
    if not lo <= value <= hi or not math.isfinite(value):
        raise ValueError(f'{name} must be in {lo}..{hi}')
    return value


def _boolean(value, name):
    if not isinstance(value, bool):
        raise ValueError(f'{name} must be boolean')
    return value


def _choice(value, name, choices):
    if value not in choices:
        raise ValueError(f'unsupported {name}')
    return value


def _config(config):
    from wowsim.world import SimConfig
    if not isinstance(config, dict):
        raise ValueError('config must be an object')
    # Keep this explicit even if native SimConfig later acquires filesystem or
    # telemetry fields: those must never become browser capabilities by default.
    rules = {
        'seed': (0, 2**31-1, True), 'max_range': (100, 50000, False),
        'reload': (.5, 120, False), 'pellets': (1, 64, True),
        'sigma': (.1, 10, False), 'target_length': (1, 1000, False),
        'target_width': (1, 200, False),
    }
    choices = {'scenario': ('random', 'stationary', 'straight', 'circle', 'sudden'),
               'controller': ('adaptive', 'fixed90'), 'prediction_hz': (2, 5, 10),
               'input_delay': (0, .05, .1, .2), 'observation_delay': (0, .05, .1, .2)}
    bools = ('dispersion', 'interval_jitter', 'mouse_jitter')
    allowed = set(rules) | set(choices) | set(bools) | {'dt'}
    if set(config) - allowed or set(config) - {f.name for f in fields(SimConfig)}:
        raise ValueError('unsupported browser config field')
    for name, value in config.items():
        if name in rules:
            _number(value, name, *rules[name][:2], integer=rules[name][2])
        elif name in choices:
            if isinstance(value, bool):
                raise ValueError(f'unsupported {name}')
            _choice(value, name, choices[name])
        elif name in bools:
            _boolean(value, name)
        elif name == 'dt' and value != DT:
            raise ValueError('browser dt is fixed at 1/60')
    return SimConfig(**dict(config, dt=DT))


def _new_simulation(config, table_data):
    """Constructor seam: trusted tests may replace this with a real dependency.

    BallisticTable has no native from_dict constructor. Never synthesize a
    second table implementation or accept an arbitrary browser table payload.
    """
    if table_data is not None:
        raise ValueError('table_data requires a trusted test constructor factory')
    from wowsim.world import Simulation
    return Simulation(config)


def _safe(value):
    """Copy JSON data, replacing nonfinite values with null plus path reasons."""
    reasons = {}

    def visit(item, path):
        if isinstance(item, float) and not math.isfinite(item):
            reasons[path or '$'] = 'non_finite'
            return None
        if item is None or isinstance(item, (str, bool, int, float)):
            return item
        if is_dataclass(item):
            item = asdict(item)
        if isinstance(item, dict):
            return {str(key): visit(val, f'{path}.{key}' if path else str(key)) for key, val in item.items()}
        if isinstance(item, (list, tuple)):
            return [visit(val, f'{path}[{index}]') for index, val in enumerate(item)]
        raise TypeError(f'non JSON value at {path}')

    result = visit(value, '')
    if reasons and isinstance(result, dict):
        unavailable = result.get('unavailable')
        result['unavailable'] = {**reasons, **(unavailable if isinstance(unavailable, dict) else {})}
    return result


def _sanitize(value):
    """JSON-safe copy of one log row or value and its non-finite reasons (paths relative to it)."""
    from wowsim.display import json_value
    reasons = {}
    return json_value(value, reasons=reasons), reasons


def _join(prefix, index, sub):
    base = f'{prefix}[{index}]'
    if not sub or sub == '$':
        return base
    return base + sub if sub.startswith('[') else f'{base}.{sub}'


def _text(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False)


def _size(value):
    return len(_text(value).encode('utf-8'))


def _ctext(value):
    """Compact JSON text: the form of the saved export file (the page writes JSON.stringify, without spaces)."""
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(',', ':'))


def _csize(value):
    return len(_ctext(value).encode('utf-8'))


def _pack(text):
    data = text.encode('utf-8')
    return zlib.compress(data, 6) if zlib else data


def _unpack(data):
    return json.loads((zlib.decompress(data) if zlib else data).decode('utf-8'))


def _get(session_id):
    if not isinstance(session_id, str) or session_id not in _sessions:
        raise KeyError('unknown or disposed ballistics session')
    return _sessions[session_id]


def _stop(session, reason):
    if session['stop']:
        return
    session['stop'] = reason
    session['sim'].set_paused(True)


def _limits(session):
    if session['stop']:
        return session['stop']
    sim = session['sim']
    if sim.t >= MAX_SECONDS - 1e-8:
        _stop(session, 'duration_limit')
    elif len(session['frames']) >= MAX_FRAMES - 1:
        _stop(session, 'frame_limit')
    elif session['bytes'] >= MAX_CACHE_BYTES or _projected(session) >= MAX_EXPORT_BYTES - EXPORT_RESERVE:
        _stop(session, 'export_size_limit')
    elif len(session['inputs']) + len(session['pending']) >= MAX_INPUTS:
        _stop(session, 'input_limit')
    elif any(len(rows) >= MAX_RECORDS - 128 for rows in
             (sim.events, sim.book.shots, sim.book.invalid_reasons, sim.controller.log,
              sim.plant.log, sim.input_events, sim.sight_events)):
        # Reserve room for one step (max 64 pellets) and the stop snapshot.
        _stop(session, 'record_limit')
    return session['stop']


def _projected(session):
    """Running projection of the export's compact JSON size, without the fixed parts EXPORT_RESERVE covers.

    Counts, as each item first appears: saved frames and values in their export form, every log row (path,
    controller, virtual inputs, sight events, launches twice -- launches and shots --, settlements, events,
    invalid samples), applied and queued inputs, plus the current salvo and statistics summary of the metadata and
    the queued manual sight commands (sight.pending; it grows while paused and drains in step) at their bound.
    """
    summary = sum(entry[1]['bytes'] for entry in (session['blob_latest'].get(kind) for kind in ('salvos', 'stats'))
                  if entry)
    sight_queue = len(getattr(session['sim'], '_sight_queue', ())) * _SIGHT_ROW_BOUND
    return session['export_bytes'] + session['pending_bytes'] + summary + sight_queue


def _frame(session, width=None, height=None, *, with_size=False):
    """A complete DisplayFrame built directly (diagnostic snapshots)."""
    from wowsim.display import build_frame
    result = _safe(build_frame(session['sim'], width=width or session['width'], height=height or session['height']))
    if session['stop']:
        result.setdefault('unavailable', {})['session'] = session['stop']
    size = _size(result)
    if size > MAX_FRAME_BYTES:
        _stop(session, 'frame_size_limit')
        raise RuntimeError('DisplayFrame exceeds bounded browser output; session paused')
    return (result, size) if with_size else result


# ---------------------------------------------------------------- compact frames
def _sync(session):
    """Mirror new native log rows as JSON-safe rows (each row is converted once, when it first appears)."""
    from wowsim.display import frame_logs
    sim = session['sim']
    logs = frame_logs(sim)
    sources = [(name, logs[name], None) for name in ('path', 'controller', 'virtual_inputs', 'sight_events')]
    sources.append(('launches', sim.book.shots, lambda shot: dict(asdict(shot), status='inflight')))
    for name, source, convert in sources:
        rows, flags = session['rows'][name], session['flags'][name]
        if len(source) < len(rows):
            raise RuntimeError(f'native {name} log shrank; compact frames require append-only logs')
        # Export: each row once in its own list; launch rows once more for the shots list.
        weight = 2 if name == 'launches' else 1
        for index in range(len(rows), len(source)):
            row, reasons = _sanitize(convert(source[index]) if convert else source[index])
            rows.append(row)
            session['export_bytes'] += weight * (_csize(row) + 1)
            if reasons:
                flags[index] = reasons
    results, order = sim.book.results, session['settled_order']
    new = len(results) - len(order)
    if new > 0:
        for shot_id in list(itertools.islice(reversed(results), new))[::-1]:
            row, reasons = _sanitize(dict(results[shot_id]))
            session['settled'][shot_id] = row
            order.append(shot_id)
            session['export_bytes'] += _csize(row) + _csize(shot_id) + 2
            if reasons:
                session['settled_flags'][shot_id] = reasons
    # Logs the export carries whole but frames do not reference (events, invalid samples): counted, not mirrored.
    for name, source in (('events', sim.events), ('invalid', sim.book.invalid_reasons)):
        counted = session['counted'][name]
        for index in range(counted, len(source)):
            session['export_bytes'] += _csize(_sanitize(source[index])[0]) + 1
        session['counted'][name] = max(counted, len(source))


def _blob(session, kind, key, compute):
    """A rarely changing value referenced by key; returns (entry, reference)."""
    entry = session['blob_pending'].get((kind, key))
    latest = session['blob_latest'].get(kind)
    if entry is None and latest and latest[0] == key:
        entry = latest[1]
    if entry is None:
        value, reasons = compute()
        entry = {'value': value, 'reasons': reasons, 'bytes': _size(value)}
        if entry['bytes'] > MAX_FRAME_BYTES:
            _stop(session, 'frame_size_limit')
            raise RuntimeError('DisplayFrame exceeds bounded browser output; session paused')
    session['blob_latest'][kind] = (key, entry)
    session['blob_pending'][(kind, key)] = entry
    return entry, {'$blob': kind, 'key': key}


def _compact(session, width=None, height=None):
    """Build the current frame once: scalar state plus log ends and value references."""
    from wowsim.display import build_frame, TAIL_LIMITS, table_rows, last_salvo_ellipse, _ballistic_curve
    sim = session['sim']
    frame = _safe(build_frame(sim, width=width or session['width'], height=height or session['height'], tails=False))
    if session['stop']:
        frame.setdefault('unavailable', {})['session'] = session['stop']
    _sync(session)
    unavailable = frame['unavailable']
    refs = []

    def tail(name, prefix, limit):
        end = len(session['rows'][name])
        start = max(0, end - limit)
        for index, reasons in session['flags'][name].items():
            if start <= index < end:
                for sub, reason in reasons.items():
                    unavailable.setdefault(_join(prefix, index - start, sub), reason)
        return {'$log': name, 'end': end}

    frame['path'] = tail('path', 'path', TAIL_LIMITS['path'])
    control = frame['control']
    control['log'] = tail('controller', 'control.log', TAIL_LIMITS['controller'])
    control['inputs'] = tail('virtual_inputs', 'control.inputs', TAIL_LIMITS['virtual_inputs'])
    control['sight_events'] = tail('sight_events', 'control.sight_events', TAIL_LIMITS['sight_events'])

    launches = session['rows']['launches']
    end = len(launches)
    start = max(0, end - TAIL_LIMITS['shots'])
    inflight = []
    for index in range(start, end):
        shot_id = launches[index]['shot_id']
        settled = shot_id in session['settled']
        if not settled:
            inflight.append(shot_id)
        reasons = session['settled_flags'].get(shot_id) if settled else session['flags']['launches'].get(index)
        for sub, reason in (reasons or {}).items():
            unavailable.setdefault(_join('shots', index - start, sub), reason)
    frame['shots'] = {'$shots': {'end': end, 'inflight': inflight}}

    book = sim.book
    version = f'{len(book.shots)}:{len(book.results)}:{book.invalid}'
    for key in ('salvos', 'stats'):
        value = frame.pop(key)
        entry, frame[key] = _blob(session, key, version, lambda value=value: (value, {}))
        refs.append((key, version))

    def referenced(holder, key, kind, blob_key, compute, prefix):
        entry, holder[key] = _blob(session, kind, blob_key, compute)
        refs.append((kind, blob_key))
        for sub, reason in entry['reasons'].items():
            unavailable.setdefault(prefix if sub == '$' else f'{prefix}.{sub}' if not sub.startswith('[') else prefix + sub, reason)

    ballistics = frame['ballistics']
    table = getattr(sim.table, 'rows', ())
    referenced(ballistics, 'rows', 'rows', f'{getattr(sim.table, "identity_key", None)}:{len(table)}',
               lambda: _sanitize(table_rows(sim)), 'ballistics.rows')
    try:
        curve = _ballistic_curve(sim)  # the display cache build_frame just used; never a new solve here
    except ValueError:
        curve = None
    if curve is None:
        ballistics['curve'] = None
    else:
        referenced(ballistics, 'curve', 'curve', f'{curve["t"]!r}:{curve["elevation"]!r}', lambda: _sanitize(curve),
                   'ballistics.curve')
    last = next((event for event in reversed(sim.events) if event.get('event') == 'salvo'), None)
    if last is None:
        frame['dispersion']['last_salvo'] = None
    else:
        referenced(frame['dispersion'], 'last_salvo', 'last_salvo', str(last['salvo_id']),
                   lambda: _sanitize(last_salvo_ellipse(sim)), 'dispersion.last_salvo')
    text = _text(frame)
    if len(text.encode('utf-8')) > MAX_FRAME_BYTES:
        _stop(session, 'frame_size_limit')
        raise RuntimeError('DisplayFrame exceeds bounded browser output; session paused')
    return frame, text, refs


def _splittable(top, value):
    return top in _SPLIT and isinstance(value, dict) and not any(str(key).startswith('$') for key in value)


def _delta(frame, holders, index):
    """Export form of compact frame number `index`, and the holders after it.

    holders maps a part -- (top,) or (top, sub) -- to (index, JSON text) of the latest saved frame holding it
    explicitly. A part whose text equals its holder's is left out and named in "$same" with the holder's index;
    t and step are always kept. Comparing JSON text keeps the form exact (1 and 1.0, true and 1 stay distinct).
    """
    holders = dict(holders)
    out, same = {}, {}
    for top, value in frame.items():
        if top in ('t', 'step'):
            out[top] = value
        elif _splittable(top, value):
            kept, inherited = {}, {}
            for sub, item in value.items():
                text = _ctext(item)
                held = holders.get((top, sub))
                if held is not None and held[1] == text:
                    inherited[sub] = held[0]
                else:
                    kept[sub] = item
                    holders[(top, sub)] = (index, text)
            out[top] = kept
            if inherited:
                same[top] = inherited
        else:
            text = _ctext(value)
            held = holders.get((top,))
            if held is not None and held[1] == text:
                same[top] = held[0]
            else:
                out[top] = value
                holders[(top,)] = (index, text)
    if same:
        out['$same'] = same
    return out, holders


def _blob_form(key, value, keyframe):
    """Export text of a saved value: {"$base": k, "set": {...}} against `keyframe` (key, value, texts) -- the last
    full value of its kind -- when that is under 1/8 of the full text; else the full text, which becomes the new
    keyframe. Returns (text, new keyframe or None)."""
    full = _ctext(value)
    if (keyframe is not None and isinstance(value, dict) and isinstance(keyframe[1], dict)
            and set(keyframe[1]) <= set(value)):
        texts = keyframe[2]
        changed = {}
        for name, item in value.items():
            if name not in texts or _ctext(item) != texts[name]:
                changed[name] = item
        delta = _ctext({'$base': keyframe[0], 'set': changed})
        if len(delta) * 8 < len(full):
            return delta, None
    texts = {name: _ctext(item) for name, item in value.items()} if isinstance(value, dict) else {}
    return full, (key, value, texts)


def _held_blob(session, kind, key):
    """A saved value from the export cache, with a "$base" form resolved against its full value."""
    value = _unpack(session['cache_blobs'][(kind, key)])
    if isinstance(value, dict) and '$base' in value:
        base = _unpack(session['cache_blobs'][(kind, value['$base'])])
        if isinstance(base, dict) and '$base' in base:
            raise RuntimeError(f'{kind} value {key}: "$base" must name a full value')
        value = {**base, **value['set']}
    return value


def _produce(session, cache):
    """Build the current compact frame; save it in the export cache when asked (bounded).

    At most one saved frame per step: a later frame of the same step replaces the earlier one. Frames and values
    are held in their export form (see _delta and _blob_form) and counted in the export projection."""
    frame, text, refs = _compact(session)
    frames = session['frames']
    replace = bool(frames) and frames[-1]['step'] == frame['step']
    if not cache or (not replace and len(frames) >= MAX_FRAMES):
        return frame
    old = frames[-1] if replace else {'held': 0, 'export': 0}

    def holding(frame, refs):
        holders = session['holders_before'] if replace else session['holders']
        delta, after = _delta(frame, holders, len(frames) - 1 if replace else len(frames))
        dtext = _ctext(delta)
        packed = _pack(dtext)
        keyframes = dict(session['blob_keyframes'])
        new, blob_export = {}, 0
        for kind, key in dict.fromkeys(refs):
            if (kind, key) in session['cache_blobs']:
                continue
            btext, keyframe = _blob_form(key, session['blob_pending'][(kind, key)]['value'], keyframes.get(kind))
            if keyframe is not None:
                keyframes[kind] = keyframe
            new[(kind, key)] = _pack(btext)
            blob_export += len(btext.encode('utf-8')) + _csize(key) + 2
        held = len(packed) + sum(len(data) for data in new.values())
        export = len(dtext.encode('utf-8')) + 1
        return {'delta': delta, 'holders': after, 'packed': packed, 'new': new, 'keyframes': keyframes,
                'held': held, 'frame_held': len(packed), 'export': export, 'blob_export': blob_export}

    saved = holding(frame, refs)
    over_cache = session['bytes'] - old['held'] + saved['held'] >= MAX_CACHE_BYTES
    over_export = (_projected(session) - old['export'] + saved['export'] + saved['blob_export']
                   >= MAX_EXPORT_BYTES - EXPORT_RESERVE)
    if (over_cache or over_export) and not session['stop']:
        _stop(session, 'export_size_limit')
        # A single final frame may cross the cache byte cap (bounded by 2 MiB) or reach into EXPORT_RESERVE.
        frame, text, refs = _compact(session)
        saved = holding(frame, refs)
    session['cache_blobs'].update(saved['new'])
    session['blob_keyframes'] = saved['keyframes']
    entry = {'step': frame['step'], 't': frame['t'], 'stop': frame['unavailable'].get('session'),
             'data': saved['packed'], 'held': saved['frame_held'], 'export': saved['export']}
    if replace:
        frames[-1] = entry
    else:
        session['holders_before'] = session['holders']
        frames.append(entry)
    session['holders'] = saved['holders']
    session['last_saved'] = frame
    session['bytes'] += saved['held'] - old['held']
    session['export_bytes'] += saved['export'] + saved['blob_export'] - old['export']
    return frame


class _LiveSource:
    def __init__(self, session):
        self.session = session

    def rows(self, name):
        return self.session['rows'][name]

    def settled(self, shot_id):
        return self.session['settled'][shot_id]

    def blob(self, kind, key):
        entry = self.session['blob_pending'].get((kind, key))
        if entry is None:
            latest = self.session['blob_latest'].get(kind)
            entry = latest[1] if latest and latest[0] == key else None
        if entry is not None:
            return entry['value']
        if (kind, key) in self.session['cache_blobs']:
            return _held_blob(self.session, kind, key)
        raise KeyError(f'{kind} value {key} is not held')


class _BundleSource:
    def __init__(self, bundle):
        self.bundle = bundle
        self.logs = {'path': bundle['path'], 'controller': bundle['controller'],
                     'virtual_inputs': bundle['virtual_inputs'], 'sight_events': bundle['sight']['events'],
                     'launches': bundle['launches']}
        self.final = {row['shot_id']: row for row in bundle['shots'] if row.get('status') in ('hit', 'miss')}

    def rows(self, name):
        return self.logs[name]

    def settled(self, shot_id):
        return self.final[shot_id]

    def blob(self, kind, key):
        value = self.bundle['blobs'][kind][key]
        if isinstance(value, dict) and '$base' in value:
            base = self.bundle['blobs'][kind][value['$base']]
            if isinstance(base, dict) and '$base' in base:
                raise ValueError(f'{kind} value {key}: "$base" must name a full value')
            value = {**base, **value['set']}
        return value


def _inherit(frames, frame):
    """Resolve a saved export frame's "$same" parts from the frames holding them (compact-2)."""
    same = frame.get('$same')
    out = {key: value for key, value in frame.items() if key != '$same'}
    for top, spec in (same or {}).items():
        try:
            if isinstance(spec, dict):
                out[top] = dict(out.get(top) or {})
                for sub, index in spec.items():
                    out[top][sub] = frames[index][top][sub]
            else:
                out[top] = frames[spec][top]
        except (KeyError, IndexError, TypeError) as exc:
            raise ValueError(f'frame step {frame.get("step")}: "$same" part {top} is not held where it points') from exc
    return out


def _expand(frame, source):
    from wowsim.display import TAIL_LIMITS
    full = copy.deepcopy(frame)

    def tail(name, ref, limit):
        end = ref['end']
        return copy.deepcopy(source.rows(name)[max(0, end - limit):end])

    full['path'] = tail('path', full['path'], TAIL_LIMITS['path'])
    for key, name in (('log', 'controller'), ('inputs', 'virtual_inputs'), ('sight_events', 'sight_events')):
        full['control'][key] = tail(name, full['control'][key], TAIL_LIMITS[name])
    shots = full['shots']['$shots']
    inflight = set(shots['inflight'])
    full['shots'] = [copy.deepcopy(row if row['shot_id'] in inflight else source.settled(row['shot_id']))
                     for row in source.rows('launches')[max(0, shots['end'] - TAIL_LIMITS['shots']):shots['end']]]
    for holder, key in ((full, 'salvos'), (full, 'stats'), (full['ballistics'], 'rows'),
                        (full['ballistics'], 'curve'), (full['dispersion'], 'last_salvo')):
        ref = holder.get(key)
        if isinstance(ref, dict) and '$blob' in ref:
            holder[key] = copy.deepcopy(source.blob(ref['$blob'], ref['key']))
    return full


def expand_frame(bundle, frame):
    """Expand one saved frame of a ballistics-session/2 export into its complete DisplayFrame.

    `frame` is an element of bundle['frames'] (or its index there). Its "$same" parts are taken from the frames
    they name, then log ends and value references are expanded. The result equals, value for value, the frame
    the page displayed at that step (key order inside objects is not significant)."""
    if not isinstance(bundle, dict) or bundle.get('format') != 'ballistics-session/2':
        raise ValueError('expand_frame needs a ballistics-session/2 export')
    if isinstance(frame, int) and not isinstance(frame, bool):
        frame = bundle['frames'][frame]
    return _expand(_inherit(bundle['frames'], frame), _BundleSource(bundle))


def _known(known):
    """Validate what a v2 client already holds; None selects full-frame (v1) replies."""
    if known is None:
        return None
    if not isinstance(known, dict) or set(known) - {'logs', 'blobs'}:
        raise ValueError('known must be an object with logs and blobs')
    logs, blobs = known.get('logs', {}), known.get('blobs', {})
    if not isinstance(logs, dict) or not isinstance(blobs, dict):
        raise ValueError('known logs and blobs must be objects')
    for name, count in logs.items():
        if name not in _LOGS + ('settled',) or isinstance(count, bool) or not isinstance(count, int) or count < 0:
            raise ValueError('known log counts must be non-negative integers')
    for kind, key in blobs.items():
        if kind not in ('rows', 'curve', 'last_salvo', 'salvos', 'stats') or not isinstance(key, str) or len(key) > 256:
            raise ValueError('known values must be identified by string keys')
    return {'logs': dict(logs), 'blobs': dict(blobs)}


def _wire(session, known, frames):
    """Log rows and values the client lacks for these compact frames (wire v2)."""
    from wowsim.display import TAIL_LIMITS
    limits = dict(TAIL_LIMITS, launches=TAIL_LIMITS['shots'])
    logs = {}
    for name in _LOGS:
        rows = session['rows'][name]
        ends = [(f['shots']['$shots']['end'] if name == 'launches' else
                 f['path']['end'] if name == 'path' else
                 f['control'][{'controller': 'log', 'virtual_inputs': 'inputs', 'sight_events': 'sight_events'}[name]]['end'])
                for f in frames]
        need = min(max(0, end - limits[name]) for end in ends)
        have = known['logs'].get(name, 0)
        start = need if have > len(rows) or have < need else have
        if start < len(rows):
            logs[name] = {'start': start, 'rows': rows[start:]}
    have = known['logs'].get('settled', 0)
    order = session['settled_order']
    start = 0 if have > len(order) else have
    if start < len(order) or have > len(order):
        logs['settled'] = {'start': start, 'rows': [session['settled'][shot_id] for shot_id in order[start:]]}
    blobs = {}
    source = _LiveSource(session)
    for frame in frames:
        for holder in (frame, frame['ballistics'], frame['dispersion']):
            for value in holder.values():
                if isinstance(value, dict) and '$blob' in value:
                    kind, key = value['$blob'], value['key']
                    if known['blobs'].get(kind) != key:
                        blobs.setdefault(kind, {})[key] = source.blob(kind, key)
    return {'wire': WIRE_VERSION, 'tails': limits, 'logs': logs, 'blobs': blobs}


def _finish(session, known, frames, extra):
    """Assemble a reply from compact frames: full frames (v1) or compact frames plus deltas (v2)."""
    try:
        if known is None:
            source = _LiveSource(session)
            full = [_expand(frame, source) for frame in frames]
            for frame in full:
                if _size(frame) > MAX_FRAME_BYTES:
                    _stop(session, 'frame_size_limit')
                    raise RuntimeError('DisplayFrame exceeds bounded browser output; session paused')
            return extra(full, None)
        return extra(frames, _wire(session, known, frames))
    finally:
        session['blob_pending'] = {}


def create_session(config, table_data=None):
    global _next_session
    validated = _config(config)
    if len(_sessions) >= MAX_SESSIONS:
        raise RuntimeError('session registry full; dispose an existing session first')
    sim = _new_simulation(validated, table_data)
    # Fail clearly against an unsynchronized native package, never emulate its
    # manual fire or sight behavior in this adapter.
    required = ('apply_event', 'set_paused', 'set_aiming_mode', 'set_fire_mode',
                'apply_sight_input', 'request_fire', 'sight_snapshot')
    missing = [name for name in required if not callable(getattr(sim, name, None))]
    if missing:
        raise RuntimeError('native core contract missing: ' + ', '.join(missing))
    sim.context = 'live'
    sim.set_paused(False)
    _next_session += 1
    session_id = f'ballistics-{_next_session}'
    session = {'sim': sim, 'config': asdict(validated), 'frames': [], 'bytes': 0,
               'inputs': [], 'pending': [], 'input_seq': 0, 'queue_seq': 0, 'seq': 0,
               'stop': None, 'width': 1100, 'height': 650,
               'rows': {name: [] for name in _LOGS}, 'flags': {name: {} for name in _LOGS},
               'settled': {}, 'settled_order': [], 'settled_flags': {},
               'blob_latest': {}, 'blob_pending': {}, 'cache_blobs': {}, 'last_saved': None,
               # export form and size projection (2026-11-23)
               'holders': {}, 'holders_before': {}, 'blob_keyframes': {},
               'export_bytes': 0, 'pending_bytes': 0, 'counted': {'events': 0, 'invalid': 0}}
    _limits(session)
    frame = _finish(session, None, [_produce(session, cache=True)], lambda frames, _: frames[0])
    _sessions[session_id] = session
    return {'session_id': session_id, 'config': copy.deepcopy(session['config']),
            'capabilities': {'fixed_dt': DT, 'max_steps': MAX_STEPS, 'max_seconds': MAX_SECONDS,
                             'max_frames': MAX_FRAMES, 'manual_aiming': True, 'manual_fire': True,
                             'external_telemetry': False, 'tutorial_live_compute': False,
                             'wire': WIRE_VERSION}, 'frame': frame}


def _event(event, now):
    if not isinstance(event, dict) or not isinstance(event.get('type'), str):
        raise ValueError('input must have a type')
    result = copy.deepcopy(event)
    kind = result['type']
    # Timing is in simulation seconds; sequence is assigned by this adapter.
    t = _number(result.pop('t', now), 'input time', 0, MAX_SECONDS)
    result.pop('seq', None)
    # Our exported audit fields describe prior application, not new commands.
    for key in ('accepted', 'reason', 'camera', 'requested_t', 'result'):
        result.pop(key, None)
    if t < now - 1e-8:
        raise ValueError('stale_input')
    fields_by_type = {
        'aiming_mode': ('value',), 'fire_mode': ('value',), 'fire_request': ('event_id',),
        'pause': ('value',), 'sight_drag': ('dx', 'dy', 'sensitivity', 'event_id'),
        'sight_zoom': ('value',), 'sight_camera': ('yaw', 'pitch', 'height'),
        'sight_viewport': ('width', 'height'), 'sight_end': (),
        'mode': ('value',), 'manual': ('throttle', 'rudder'), 'prediction_hz': ('value',),
        'observations': ('enabled',), 'mouse_jitter': ('enabled',),
        'options': ('dispersion', 'mouse_jitter', 'interval_jitter', 'input_delay', 'observations'),
    }
    if kind not in fields_by_type or set(result) - {'type', *fields_by_type[kind]}:
        raise ValueError('unsupported input fields or type')
    if kind in ('aiming_mode', 'fire_mode'):
        _choice(result.get('value'), kind, ('automatic', 'manual'))
    elif kind == 'mode':
        _choice(result.get('value'), kind, ('ai', 'manual'))
    elif kind == 'pause':
        _boolean(result.get('value'), kind)
    elif kind == 'sight_drag':
        _number(result.get('dx'), 'dx', -2, 2)
        _number(result.get('dy'), 'dy', -2, 2)
        _number(result.setdefault('sensitivity', 1), 'sensitivity', .05, 5)
    elif kind == 'sight_zoom':
        _number(result.get('value'), 'zoom', 1, 8)
    elif kind == 'sight_camera':
        if not set(result) - {'type'}:
            raise ValueError('camera input needs a parameter')
        for key, lo, hi in (('yaw', -2*math.pi, 2*math.pi), ('pitch', -.8, .8), ('height', 1, 100)):
            if key in result:
                _number(result[key], key, lo, hi)
    elif kind == 'sight_viewport':
        _number(result.get('width'), 'width', 1, 8192, True)
        _number(result.get('height'), 'height', 1, 8192, True)
    elif kind == 'manual':
        if not set(result) - {'type'}:
            raise ValueError('manual input needs throttle or rudder')
        for key, lo, hi in (('throttle', 0, 1), ('rudder', -1, 1)):
            if key in result:
                _number(result[key], key, lo, hi)
    elif kind == 'prediction_hz':
        _number(result.get('value'), 'prediction_hz', 2, 10)
        _choice(result['value'], kind, (2, 5, 10))
    elif kind in ('observations', 'mouse_jitter'):
        _boolean(result.get('enabled'), kind)
    elif kind == 'options':
        for key in ('dispersion', 'mouse_jitter', 'interval_jitter', 'observations'):
            _boolean(result.get(key), key)
        _number(result.get('input_delay'), 'input_delay', 0, .2)
        _choice(result['input_delay'], 'input_delay', (0, .05, .1, .2))
    if kind == 'fire_request' or 'event_id' in result:
        event_id = result.get('event_id')
        if not isinstance(event_id, str) or not 1 <= len(event_id) <= 128:
            raise ValueError('event_id must be a nonempty string of at most 128 characters')
    result['t'] = t
    return result


def _queue_inputs(session, inputs):
    if not isinstance(inputs, list) or len(inputs) > 240:
        raise ValueError('at most 240 inputs per request')
    if len(session['inputs']) + len(session['pending']) + len(inputs) > MAX_INPUTS:
        _stop(session, 'input_limit')
        raise ValueError('input_limit')
    # Validate the complete batch before changing simulation or queue state.
    normalized = [_event(event, session['sim'].t) for event in inputs]
    for event in normalized:
        session['queue_seq'] += 1
        event['seq'] = session['queue_seq']
        session['pending'].append(event)
        session['pending_bytes'] += _csize(event) + 1
    session['pending'].sort(key=lambda event: (event['t'], event['seq']))


def _apply(session, event):
    event = dict(event)
    session['input_seq'] += 1
    event['seq'] = session['input_seq']
    requested_t = event['t']
    event['t'] = session['sim'].t
    try:
        result = session['sim'].apply_event(copy.deepcopy(event))
    except ValueError as exc:
        result = {'accepted': False, 'reason': str(exc)}
    if result is None:
        # Existing native driving/options events have no return value.
        if event['type'] in ('pause', 'mode', 'manual', 'options', 'observations', 'mouse_jitter', 'prediction_hz'):
            result = {'accepted': True, 'reason': None}
        else:
            raise RuntimeError('native apply_event must return the frozen acceptance result')
    if not isinstance(result, dict) or not isinstance(result.get('accepted'), bool):
        raise RuntimeError('native apply_event acceptance contract mismatch')
    result = _safe(result)
    if result['accepted'] and event['type'] == 'sight_viewport':
        session['width'], session['height'] = event['width'], event['height']
    logged = dict(event, accepted=result['accepted'], reason=result.get('reason'),
                  camera=session['sim'].sight_snapshot(width=session['width'], height=session['height'])['camera'])
    if abs(requested_t - event['t']) > 1e-8:
        logged['requested_t'] = requested_t
    session['inputs'].append(logged)
    session['export_bytes'] += _csize(_sanitize(logged)[0]) + 1
    return result


def _due(session):
    count = 0
    while session['pending'] and session['pending'][0]['t'] <= session['sim'].t + 1e-8:
        if _limits(session):
            break
        event = session['pending'].pop(0)
        session['pending_bytes'] -= _csize(event) + 1
        _apply(session, event)
        count += 1
    return count


def advance(session_id, steps, inputs=None, known=None):
    session = _get(session_id)
    _number(steps, 'steps', 0, MAX_STEPS, True)
    known = _known(known)
    if session['stop']:
        if inputs:
            raise ValueError('session limit reached; create a new session')
        session['seq'] += 1
        current = _produce(session, cache=False)
        return _finish(session, known, [current], lambda frames, wire: {
            'session_id': session_id, 'seq': session['seq'], 'frames': [],
            'frame': frames[-1], 'done': True, **(wire or {})})
    _queue_inputs(session, [] if inputs is None else inputs)
    _due(session)
    frames = []
    sim = session['sim']
    for _ in range(steps):
        if _limits(session) or sim.paused:
            break
        before_events = (len(sim.controller.log), len(sim.sight_events), len(sim.book.results), sim.salvo_id)
        sim.step(DT)
        if not _limits(session):
            _due(session)
        after_events = (len(sim.controller.log), len(sim.sight_events), len(sim.book.results), sim.salvo_id)
        event = before_events != after_events
        # Displayed every 6 steps (10 Hz) and at every event; saved for export at events and once per second.
        if sim.step_index % 6 == 0 or event:
            frames.append(_produce(session, cache=event or sim.step_index % BACKGROUND_EVERY == 0))
        if session['stop']:
            break
    _limits(session)
    saved = session['frames'][-1] if session['frames'] else None
    if session['stop']:
        if not (saved and saved['step'] == sim.step_index and saved['stop'] == session['stop']):
            frames.append(_produce(session, cache=True))
        elif not frames or frames[-1] is not session['last_saved']:
            frames.append(session['last_saved'])
    elif not frames or frames[-1]['step'] != sim.step_index:
        # The display always receives the final state; it is saved only by the rules above.
        frames.append(_produce(session, cache=False))
    session['seq'] += 1
    if known is None:
        return _finish(session, None, frames, lambda full, _: {
            'session_id': session_id, 'seq': session['seq'], 'frames': full,
            'frame': copy.deepcopy(full[-1]), 'done': bool(session['stop'])})
    return _finish(session, known, frames, lambda compact, wire: {
        'session_id': session_id, 'seq': session['seq'], 'frames': compact, 'frame': None,
        'done': bool(session['stop']), **wire})


def snapshot_session(session_id, width=1100, height=650):
    _number(width, 'width', 1, 8192, True)
    _number(height, 'height', 1, 8192, True)
    return _frame(_get(session_id), width, height)


def set_input(session_id, event, known=None):
    session = _get(session_id)
    known = _known(known)

    def reply(result, cache):
        frame = _produce(session, cache=cache)
        return _finish(session, known, [frame], lambda frames, wire: dict(result, frame=frames[0], **(wire or {})))

    if _limits(session):
        return reply({'accepted': False, 'reason': session['stop']}, False)
    try:
        normalized = _event(event, session['sim'].t)
        if normalized['t'] > session['sim'].t + 1e-8:
            raise ValueError('future_input_requires_advance')
    except ValueError as exc:
        return reply({'accepted': False, 'reason': str(exc)}, False)
    result = _apply(session, normalized)
    return reply(result, True)


def pause_session(session_id, paused=True, known=None):
    _boolean(paused, 'paused')
    return set_input(session_id, {'type': 'pause', 'value': paused}, known)


def seek_recording(recording, time):
    _number(time, 'recording time', 0, MAX_SECONDS)
    if not isinstance(recording, dict) or recording.get('format') != 'ballistics-tutorial/1':
        raise ValueError('tutorial recording unavailable or invalid')
    if not isinstance(recording.get('config'),dict) or not isinstance(recording.get('chapters'),list) or not isinstance(recording.get('branches'),dict):
        raise ValueError('tutorial recording metadata is incomplete')
    frames = recording.get('frames')
    if not isinstance(frames, list) or not 1 <= len(frames) <= MAX_FRAMES:
        raise ValueError('tutorial recording has no bounded frames')
    selected = None
    previous = -1
    for frame in frames:
        if not isinstance(frame, dict):
            raise ValueError('invalid tutorial frame')
        _number(frame.get('step'),'frame step',0,36000,True)
        if any(not isinstance(frame.get(key),dict) for key in ('target','sight','stats','solution','control','modes','ballistics')):
            raise ValueError('tutorial frame is incomplete')
        t = _number(frame.get('t'), 'frame time', 0, MAX_SECONDS)
        if t < previous:
            raise ValueError('tutorial frame times must be ordered')
        previous = t
        if t <= time:
            selected = frame
    if selected is None:
        raise ValueError('tutorial has no frame at or before requested time')
    result=_safe(selected)
    if len(json.dumps(result,ensure_ascii=False,allow_nan=False).encode('utf-8'))>MAX_FRAME_BYTES:
        raise ValueError('tutorial frame exceeds output bound')
    return result


def export_session(session_id):
    session = _get(session_id)
    sim = session['sim']
    # Save the state at the moment of export so the frame history runs through now. Always (2026-11-23): inputs
    # applied at the current step after its frame was saved (advance with 0 steps, or while paused) would otherwise
    # be missing; a frame already saved at this step is replaced, so repeated exports add nothing.
    if not session['stop']:
        _produce(session, cache=True)
        session['blob_pending'] = {}
    _sync(session)
    shots = [copy.deepcopy(sim.book.results.get(shot.shot_id, dict(asdict(shot), status='inflight')))
             for shot in sim.book.shots]
    # Never call native metadata()/export(): they include platform identity or
    # write files. Build an explicit browser metadata allowlist in memory.
    metadata = {'adapter': 'ballistics-browser/2', 'fixed_dt': DT, 't_sim': sim.t,
                'step': sim.step_index, 'last_stop_reason': session['stop'],
                'ballistic_identity_key': getattr(sim.table, 'identity_key', None),
                'stats': sim.book.summary(), 'salvos': sim.book.salvos(),
                'current_config': asdict(sim.config),
                'invalid_samples': sim.book.invalid_reasons,
                'pending_inputs': copy.deepcopy(session['pending']),
                'limits': {'seconds': MAX_SECONDS, 'frames': MAX_FRAMES,
                           'inputs': MAX_INPUTS, 'records': MAX_RECORDS,
                           'frame_cache_bytes': MAX_CACHE_BYTES, 'max_frame_bytes': MAX_FRAME_BYTES,
                           'export_bytes': MAX_EXPORT_BYTES,
                           'frame_cache_counts': 'bytes held: saved frames and values as '
                                                 + ('zlib-compressed JSON' if zlib else 'JSON'),
                           'frame_cache_bytes_held': session['bytes'],
                           'export_bytes_counts': 'UTF-8 bytes of this export as compact JSON (no spaces), the '
                                                  'form the page saves',
                           'export_reserve_bytes': EXPORT_RESERVE,
                           'export_stop': 'the session stops with export_size_limit when the running projection of '
                                          'this export reaches export_bytes - export_reserve_bytes'},
                'frame_sampling': {
                    'saved': 'every step with a control confirmation, manual execution or acknowledgement, launch or '
                             'settlement; the step of each discrete input (set_input/pause); the stop frame; the '
                             'frame at export; and one background frame every '
                             f'{BACKGROUND_EVERY} fixed steps (1 simulated second). At most one frame per step: a '
                             'frame saved later at the same step (for example inputs while paused) replaces the '
                             'earlier one. Every input is in inputs; continuous inputs sent with advance have a saved '
                             'frame only when they coincide with one of these. The live display also showed frames '
                             'every 6 steps that are not saved here',
                    'background_every_steps': BACKGROUND_EVERY, 'fixed_dt': DT},
                'frame_encoding': {
                    'format': 'compact-2',
                    'rules': ['"$same": {part: i} or {part: {sub: i}} = that part (or frame[part][sub]) is the one held '
                              'explicitly by frames[i]; resolve this first. Parts compared value by value: '
                              + ', '.join(sorted(_SPLIT)),
                              'path/control.log/control.inputs/control.sight_events = {"$log": name, "end": n}: the '
                              'last tails[name] rows before index n of path/controller/virtual_inputs/sight.events',
                              'shots = {"$shots": {"end": n, "inflight": ids}}: the last tails.shots launches before n; '
                              'ids in flight use their launches row, others their final row in shots',
                              '{"$blob": kind, "key": k} = blobs[kind][k] (salvos, stats, ballistics rows/curve, '
                              'last-salvo outline); a blobs[kind][k] of the form {"$base": b, "set": {...}} is '
                              'blobs[kind][b] (always a full value) with the entries of set added or replaced',
                              'browser_api.expand_frame(bundle, frame) performs exactly this expansion']}}
    through=session['frames'][-1]['t'] if session['frames'] else None
    metadata['frame_history_through_t']=through
    metadata['frame_history_complete']=session['stop']!='frame_size_limit' and through is not None and abs(through-sim.t)<=1e-8
    if not metadata['frame_history_complete']:
        metadata['frame_history_reason']='terminal_frame_exceeds_output_bound' if session['stop']=='frame_size_limit' else 'no_saved_frame_at_current_time'
    virtual = list(sim.plant.log)
    if sim.plant.pending:
        virtual.append(dict(sim.plant.pending))
    from wowsim.display import TAIL_LIMITS
    blobs = {}
    for (kind, key), data in session['cache_blobs'].items():
        blobs.setdefault(kind, {})[key] = _unpack(data)
    bundle = _safe({'format': 'ballistics-session/2', 'config': session['config'], 'metadata': metadata,
                    'inputs': session['inputs'], 'events': sim.events, 'shots': shots,
                    'controller': sim.controller.log, 'virtual_inputs': virtual,
                    'path': session['rows']['path'], 'launches': session['rows']['launches'],
                    'settled_order': session['settled_order'],
                    'tails': dict(TAIL_LIMITS), 'blobs': blobs,
                    'frames': [_unpack(entry['data']) for entry in session['frames']],
                    'sight': {'camera':sim.sight_camera.to_dict(),'aiming_mode':sim.aiming_mode,
                              'fire_mode':sim.fire_mode,'events':sim.sight_events,
                              'pending':sim._sight_queue,'active':sim._manual_active}})
    if _csize(bundle) > MAX_EXPORT_BYTES:
        _stop(session, 'export_size_limit')
        raise RuntimeError('export_size_limit: session paused; full history retained, export refused without truncation')
    return bundle


def dispose_session(session_id):
    session = _sessions.pop(session_id, None)
    if session:
        session['sim'].set_paused(True)
