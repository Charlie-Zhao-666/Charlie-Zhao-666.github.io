"""Observation contract and offline telemetry providers.

``SimTelemetryProvider`` turns simulator truth into observations for the
interactive Demo; ``Fixture8111Provider`` replays local 8111_for_wows data
(single frozen state/meta sample, or multi-frame v1 envelopes) with the same
output contract.  Nothing here opens a socket or reads a clock: all times are
on the caller's / replay clock.

Coordinates: 8111 BigWorld ``(x, z)`` map to Demo ``(x, y)`` as
``x = s*x_bw``, ``y = s*z_bw`` with ``s = position_scale``; heading is
``yaw = wrap(yaw_sign*yaw_src + yaw_offset)``.  Scale and yaw convention must
be verified per source (see ``Codex/references/claude_8111_field_mapping.json``);
the defaults are identity and do not claim any physical BigWorld scale.

Quality vocabulary (``Observation.quality``):

``live``     fresh, visible, position present - the only usable quality
``ghost``    target not visible; position is the last seen one, ``age`` set
``missing``  target or position fields absent/invalid (x/y None)
``stale``    source stale, or data age beyond ``max_age``
``waiting``  source has no battle data yet
``ended``    source reports the battle ended
``dead``     target destroyed
``static``   frozen single sample: parse check only, no freshness evidence
"""

from __future__ import annotations

import json
import math
from dataclasses import dataclass
from numbers import Real
from pathlib import Path
from typing import Any, Iterator, Mapping

__all__ = [
    "Fixture8111Provider",
    "Observation",
    "QUALITIES",
    "SERVICE_ID",
    "SimTelemetryProvider",
]

SERVICE_ID = "8111_for_wows"
API_MAJOR = "1"
SOURCE_STATUSES = ("waiting", "live", "stale", "ended")
QUALITIES = ("live", "ghost", "missing", "stale", "waiting", "ended", "dead", "static")
DEFAULT_FRAME_INTERVAL = 0.1   # 8111 default collector poll interval, s
DEFAULT_MAX_AGE = 2.0          # 8111 stale_after = max(2 s, 5 * poll)


@dataclass(frozen=True)
class Observation:
    """One observation of one target on the simulation / replay clock.

    The first eleven fields are the locked inter-module contract.  Extra
    fields (all defaulted) carry evidence: ``status`` (source status),
    ``age`` (seconds since the position was actually measured; None if
    unknown), ``source_time`` (upstream update time mapped onto the replay
    clock), ``history_reset`` (instance/battle changed: clear tracking
    history), ``availability`` (8111 objects-domain availability) and
    ``missing`` (names among x/y/yaw that were absent or invalid).
    """

    t: float
    seq: int
    target_id: str
    x: float | None
    y: float | None
    yaw: float | None
    visible: bool = True
    source: str = "sim"
    quality: str = "live"
    instance_id: str = "sim"
    battle_id: str = "demo"
    status: str = "live"
    age: float | None = 0.0
    source_time: float | None = None
    history_reset: bool = False
    availability: str | None = None
    missing: tuple = ()

    @property
    def usable(self) -> bool:
        """True only for a fresh, visible, positioned observation."""
        return self.quality == "live" and self.visible and self.x is not None and self.y is not None


# ---------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------
def _finite(value) -> float | None:
    """Finite float or None (bool, strings, NaN and inf rejected)."""
    if isinstance(value, bool) or not isinstance(value, Real):
        return None
    out = float(value)
    return out if math.isfinite(out) else None


def _require_finite(value, name: str) -> float:
    out = _finite(value)
    if out is None:
        raise ValueError(f"{name} must be a finite real number, got {value!r}")
    return out


def _require_seq(seq) -> int:
    if isinstance(seq, bool) or not isinstance(seq, int):
        raise ValueError(f"seq must be an int, got {seq!r}")
    return seq


def _wrap(angle: float) -> float:
    return math.remainder(angle, 2.0 * math.pi)


# ---------------------------------------------------------------------------
# simulator provider
# ---------------------------------------------------------------------------
class SimTelemetryProvider:
    """Builds observations from simulator truth for the interactive Demo.

    A target that is not visible is reported as a *ghost* of its last visible
    observation (with ``age``), never with the true current position.
    """

    def __init__(self, source: str = "sim", instance_id: str = "sim", battle_id: str = "demo") -> None:
        self.source = source
        self.instance_id = instance_id
        self.battle_id = battle_id
        self._last_seen: dict[str, tuple[float, float, float, float | None]] = {}

    def reset(self) -> None:
        self._last_seen.clear()

    def observe(self, t, seq, target_id, x, y, yaw, visible=True) -> Observation:
        t = _require_finite(t, "t")
        seq = _require_seq(seq)
        if not isinstance(target_id, str) or not target_id:
            raise ValueError("target_id must be a non-empty string")
        values = {}
        for name, value in (("x", x), ("y", y), ("yaw", yaw)):
            if value is None:
                values[name] = None
            else:
                values[name] = _require_finite(value, name)
        common = dict(t=t, seq=seq, target_id=target_id, source=self.source,
                      instance_id=self.instance_id, battle_id=self.battle_id, status="live")
        if not visible:
            seen = self._last_seen.get(target_id)
            if seen is None:
                return Observation(x=None, y=None, yaw=None, visible=False, quality="missing", age=None,
                                   missing=("x", "y", "yaw"), **common)
            seen_t, sx, sy, syaw = seen
            return Observation(x=sx, y=sy, yaw=syaw, visible=False, quality="ghost", age=t - seen_t,
                               source_time=seen_t, **common)
        missing = tuple(n for n in ("x", "y", "yaw") if values[n] is None)
        if values["x"] is None or values["y"] is None:
            return Observation(x=values["x"], y=values["y"], yaw=values["yaw"], visible=True,
                               quality="missing", age=None, missing=missing, **common)
        yaw_value = None if values["yaw"] is None else values["yaw"]
        self._last_seen[target_id] = (t, values["x"], values["y"], yaw_value)
        return Observation(x=values["x"], y=values["y"], yaw=yaw_value, visible=True, quality="live",
                           age=0.0, source_time=t, missing=missing, **common)


# ---------------------------------------------------------------------------
# 8111 offline adapter
# ---------------------------------------------------------------------------
class _Rejected(Exception):
    def __init__(self, counter: str, reason: str) -> None:
        super().__init__(reason)
        self.counter = counter
        self.reason = reason


_STAT_KEYS = ("frames_read", "accepted", "corrupt", "rejected_service", "rejected_api",
              "invalid_envelope", "missing_envelope", "duplicate", "out_of_order", "seq_gaps",
              "history_resets")


class Fixture8111Provider:
    """Offline replay of 8111_for_wows data with the Observation contract.

    ``path`` may be:

    * a directory with ``frames.jsonl`` (multi-frame) or ``state.json``
      (+ optional ``meta.json``) - the upstream single-frame sample;
    * a ``.jsonl`` file: one frame per line, either a bare v1 envelope or
      ``{"replayT": <s>, "frame": <envelope>}``;
    * a ``.json`` file: a list of such frames, one envelope, or a flat
      collector ``state`` (a sibling ``meta.json`` is read if present).

    Multi-frame data must carry the v1 envelope: ``serviceId`` must be
    ``8111_for_wows`` and the ``apiVersion`` major ``1``.  Frames are
    de-duplicated by ``(instanceId, seq)``; older seq within an instance are
    dropped as out-of-order.  An ``instanceId`` or ``battleId`` change sets
    ``history_reset`` on the next observation.  ``source.updatedAt`` is mapped
    onto the replay clock (anchored per instance, clamped to the arrival
    time) as ``source_time``; it is never used as ``t``.  ``t`` is the frame's
    ``replayT`` or ``previous + frame_interval``.

    ``target_id`` selects by ``vehicleId`` (``"9"``) or an explicit field
    (``"playerId:901"``, ``"uiId:9"``).
    """

    def __init__(self, path, target_id, position_scale=1.0, yaw_sign=1.0, yaw_offset=0.0, *,
                 frame_interval: float = DEFAULT_FRAME_INTERVAL, max_age: float = DEFAULT_MAX_AGE) -> None:
        scale = _finite(position_scale)
        if scale is None or scale <= 0.0:
            raise ValueError("position_scale must be a finite positive number")
        if yaw_sign not in (1, -1, 1.0, -1.0) or isinstance(yaw_sign, bool):
            raise ValueError("yaw_sign must be +1 or -1")
        offset = _finite(yaw_offset)
        if offset is None:
            raise ValueError("yaw_offset must be finite")
        interval = _finite(frame_interval)
        if interval is None or interval <= 0.0:
            raise ValueError("frame_interval must be > 0")
        age = _finite(max_age)
        if age is None or age <= 0.0:
            raise ValueError("max_age must be > 0")
        if not isinstance(target_id, str) or not target_id:
            raise ValueError("target_id must be a non-empty string")

        self.path = Path(path)
        self.target_id = target_id
        self.id_field, self.id_value = self._parse_target(target_id)
        self.position_scale = scale
        self.yaw_sign = float(yaw_sign)
        self.yaw_offset = offset
        self.frame_interval = interval
        self.max_age = age
        self.meta: dict = {}
        self.single_sample = False
        self._resolved_player_id = None
        self._raw_frames: list[Any] = []
        self._load()
        self.reset()

    # -- loading ---------------------------------------------------------
    @staticmethod
    def _parse_target(target_id: str) -> tuple[str, str]:
        if ":" in target_id:
            field, _, value = target_id.partition(":")
            if field not in ("vehicleId", "playerId", "uiId") or not value:
                raise ValueError(f"unsupported target selector {target_id!r}")
            return field, value
        return "vehicleId", target_id

    def _load(self) -> None:
        path = self.path
        if path.is_dir():
            if (path / "frames.jsonl").is_file():
                path = path / "frames.jsonl"
            elif (path / "state.json").is_file():
                path = path / "state.json"
            else:
                raise ValueError(f"no frames.jsonl or state.json in {path}")
        if not path.is_file():
            raise ValueError(f"fixture not found: {path}")
        self._source_file = path
        if path.suffix.lower() == ".jsonl":
            self._raw_frames = path.read_text(encoding="utf-8").splitlines()
            self._raw_frames = [line for line in self._raw_frames if line.strip()]
            return
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            raise ValueError(f"cannot parse {path}: {exc}") from exc
        if isinstance(data, list):
            self._raw_frames = data
        elif isinstance(data, Mapping) and "serviceId" in data:
            self._raw_frames = [data]
        elif isinstance(data, Mapping) and isinstance(data.get("ships"), list):
            self.single_sample = True
            self._raw_frames = [data]
            meta_path = self._sibling_meta(path)
            if meta_path is not None:
                try:
                    meta = json.loads(meta_path.read_text(encoding="utf-8"))
                except json.JSONDecodeError as exc:
                    raise ValueError(f"cannot parse {meta_path}: {exc}") from exc
                if isinstance(meta, Mapping):
                    self.meta = dict(meta)
        else:
            raise ValueError(f"unrecognised 8111 fixture format: {path}")

    @staticmethod
    def _sibling_meta(state_path: Path) -> Path | None:
        candidates = [state_path.with_name("meta.json")]
        if "state" in state_path.name:
            candidates.insert(0, state_path.with_name(state_path.name.replace("state", "meta")))
        for c in candidates:
            if c.is_file() and c != state_path:
                return c
        return None

    # -- public API ------------------------------------------------------
    def reset(self) -> None:
        """Rewind to the first frame and clear cursor, clock and history state."""
        self._index = 0
        self._t: float | None = None
        self._last_key: tuple[str, str | None] | None = None
        self._last_seq: dict[str, int] = {}
        self._clock_anchor: dict[str, float] = {}
        self._last_seen: tuple[float, float, float, float | None] | None = None
        self.stats = {k: 0 for k in _STAT_KEYS}
        self.events: list[dict] = []
        self.last_frame: dict | None = None

    def next_frame(self) -> Observation | None:
        """Next observation of the target, skipping rejected frames; None at end."""
        return self._advance(math.inf)

    @property
    def exhausted(self) -> bool:
        return self._index >= len(self._raw_frames)

    def _peek_time(self) -> float | None:
        """Replay time the next raw frame would get, or None if it cannot be decoded."""
        try:
            replay_t, _ = self._decode(self._raw_frames[self._index])
        except _Rejected:
            return None
        if replay_t is not None:
            return replay_t
        return 0.0 if self._t is None else self._t + self.frame_interval

    def poll(self, now: float) -> Observation | None:
        """Next observation whose replay time is <= ``now`` (sim clock), else None.

        Lets a simulation release fixture frames on its own clock instead of
        one frame per call.  Undecodable/rejected frames are consumed and
        counted as with :meth:`next_frame`.
        """
        return self._advance(_require_finite(now, "now"))

    def _advance(self, now: float) -> Observation | None:
        while not self.exhausted:
            due = self._peek_time()
            if due is not None and due > now:
                return None
            raw = self._raw_frames[self._index]
            self._index += 1
            self.stats["frames_read"] += 1
            try:
                obs = self._process(raw)
            except _Rejected as rej:
                self.stats[rej.counter] += 1
                self.events.append({"frame": self._index - 1, "reason": rej.reason, "counter": rej.counter})
                continue
            self.stats["accepted"] += 1
            return obs
        return None

    def frames(self) -> Iterator[Observation]:
        while True:
            obs = self.next_frame()
            if obs is None:
                return
            yield obs

    @property
    def target_info(self) -> dict:
        """Roster entry for the target from meta (by playerId), if any."""
        roster = self.meta.get("roster") if isinstance(self.meta, Mapping) else None
        if not isinstance(roster, list):
            return {}
        player_id = self._target_player_id
        for entry in roster:
            if isinstance(entry, Mapping) and player_id is not None and str(entry.get("playerId")) == str(player_id):
                return dict(entry)
        return {}

    # -- frame processing -----------------------------------------------
    def _decode(self, raw) -> tuple[float | None, Any]:
        if isinstance(raw, str):
            try:
                raw = json.loads(raw)
            except json.JSONDecodeError:
                raise _Rejected("corrupt", "undecodable JSON line") from None
        if not isinstance(raw, Mapping):
            raise _Rejected("corrupt", "frame is not a JSON object")
        if "frame" in raw and isinstance(raw.get("frame"), Mapping):
            replay_t = raw.get("replayT")
            if replay_t is not None and _finite(replay_t) is None:
                raise _Rejected("corrupt", "replayT not finite")
            return (None if replay_t is None else float(replay_t)), raw["frame"]
        return None, raw

    def _next_time(self, replay_t: float | None) -> float:
        if replay_t is None:
            t = 0.0 if self._t is None else self._t + self.frame_interval
        else:
            t = replay_t
            if self._t is not None and t < self._t:
                raise _Rejected("corrupt", "replay clock went backwards")
        return t

    def _process(self, raw) -> Observation:
        replay_t, frame = self._decode(raw)
        if self.single_sample:
            return self._process_sample(frame)
        env = self._validate_envelope(frame)
        instance, seq, battle, status, updated, mode = env
        last = self._last_seq.get(instance)
        if last is not None:
            if seq == last:
                raise _Rejected("duplicate", f"duplicate cursor ({instance}, {seq})")
            if seq < last:
                raise _Rejected("out_of_order", f"seq {seq} older than {last} in {instance}")
        t = self._next_time(replay_t)
        # Accept: advance cursor and clock.
        if last is not None and seq > last + 1:
            self.stats["seq_gaps"] += 1
        self._last_seq[instance] = seq
        self._t = t
        key = (instance, battle)
        history_reset = self._last_key is not None and key != self._last_key
        if history_reset:
            self.stats["history_resets"] += 1
            self._last_seen = None
        self._last_key = key

        source_time = None
        if updated is not None:
            anchor = self._clock_anchor.setdefault(instance, t - updated)
            source_time = min(updated + anchor, t)
        availability = None
        av = frame.get("availability")
        if isinstance(av, Mapping):
            value = av.get("objects")
            availability = value if isinstance(value, str) else None
        self.last_frame = {"instanceId": instance, "seq": seq, "battleId": battle, "status": status,
                           "updatedAt": updated, "replayT": t, "ts": frame.get("ts"),
                           "availability": availability, "mode": mode}
        source = "8111:demo" if mode == "demo" else "8111:file"
        common = dict(t=t, seq=seq, target_id=self.target_id, source=source, instance_id=instance,
                      battle_id=battle if battle is not None else "unknown", status=status,
                      source_time=source_time, history_reset=history_reset, availability=availability)
        if status == "waiting":
            return Observation(x=None, y=None, yaw=None, visible=False, quality="waiting", age=None,
                               missing=("x", "y", "yaw"), **common)
        data_age = None if source_time is None else t - source_time
        stale = status == "stale" or availability == "stale" or (data_age is not None and data_age > self.max_age)
        quality_override = "ended" if status == "ended" else ("stale" if stale else None)
        return self._target_observation(frame, common, data_age, quality_override)

    def _validate_envelope(self, frame: Mapping):
        if "serviceId" not in frame or "apiVersion" not in frame:
            raise _Rejected("missing_envelope", "frame lacks the v1 envelope (legacy flat snapshot)")
        if frame.get("serviceId") != SERVICE_ID:
            raise _Rejected("rejected_service", f"unknown serviceId {frame.get('serviceId')!r}")
        api = frame.get("apiVersion")
        if not isinstance(api, str) or api.split(".", 1)[0] != API_MAJOR:
            raise _Rejected("rejected_api", f"unsupported apiVersion {api!r}")
        instance = frame.get("instanceId")
        seq = frame.get("seq")
        if not isinstance(instance, str) or not instance:
            raise _Rejected("invalid_envelope", "instanceId missing")
        if isinstance(seq, bool) or not isinstance(seq, int) or seq < 0:
            raise _Rejected("invalid_envelope", "seq must be a non-negative int")
        battle = frame.get("battleId")
        if battle is not None and not isinstance(battle, str):
            battle = str(battle)
        source = frame.get("source")
        if not isinstance(source, Mapping) or source.get("status") not in SOURCE_STATUSES:
            raise _Rejected("invalid_envelope", "source.status missing or unknown")
        updated = source.get("updatedAt")
        updated = None if updated is None else _finite(updated)
        mode = source.get("mode") if isinstance(source.get("mode"), str) else None
        if source.get("kind") == "demo":
            mode = "demo"
        return instance, seq, battle, source["status"], updated, mode

    def _process_sample(self, frame: Mapping) -> Observation:
        if self._t is not None:
            raise _Rejected("duplicate", "single sample already emitted")
        self._t = 0.0
        battle = frame.get("battleId") or (self.meta.get("battleId") if self.meta else None)
        self.last_frame = {"instanceId": "fixture", "seq": 0, "battleId": battle, "status": "static",
                           "updatedAt": None, "replayT": 0.0, "ts": frame.get("ts"),
                           "availability": None, "mode": "sample"}
        common = dict(t=0.0, seq=0, target_id=self.target_id, source="8111:sample",
                      instance_id="fixture", battle_id=str(battle) if battle else "unknown",
                      status="static", source_time=None, history_reset=False, availability=None)
        return self._target_observation(frame, common, None, "static")

    # -- target extraction ----------------------------------------------
    @property
    def _target_player_id(self):
        if self.id_field == "playerId":
            return self.id_value
        return self._resolved_player_id

    def _find_target(self, frame: Mapping) -> Mapping | None:
        lists = []
        for key in ("objects", "ships"):
            value = frame.get(key)
            if isinstance(value, list):
                lists.append(value)
        for items in lists:
            for item in items:
                if isinstance(item, Mapping) and str(item.get(self.id_field)) == self.id_value:
                    if item.get("playerId") is not None:
                        self._resolved_player_id = item.get("playerId")
                    return item
        return None

    @staticmethod
    def _is_dead(item: Mapping) -> bool:
        """Same rule as 8111 server ``is_ship_dead``: alive False/0 or health <= 0."""
        alive = item.get("alive")
        if alive is False or (not isinstance(alive, bool) and isinstance(alive, Real) and alive == 0):
            return True
        for key in ("health", "lastHealth"):
            value = _finite(item.get(key))
            if value is not None and value <= 0.0:
                return True
        return False

    def _position(self, item: Mapping, ghost: bool) -> tuple[float | None, float | None, float | None]:
        if ghost:
            x, z, yaw = item.get("lastX"), item.get("lastZ"), item.get("lastYaw")
            pos = item.get("lastPosition")
        else:
            x, z, yaw = item.get("x"), item.get("z"), item.get("yaw")
            pos = item.get("position")
        if (x is None or z is None) and isinstance(pos, list) and len(pos) == 3:
            x, z = pos[0], pos[2]
        x, z, yaw = _finite(x), _finite(z), _finite(yaw)
        sx = None if x is None else x * self.position_scale
        sy = None if z is None else z * self.position_scale
        syaw = None if yaw is None else _wrap(self.yaw_sign * yaw + self.yaw_offset)
        return sx, sy, syaw

    def _target_observation(self, frame: Mapping, common: dict, data_age, quality_override) -> Observation:
        item = self._find_target(frame)
        if item is None:
            quality = quality_override if quality_override in ("ended", "stale") else "missing"
            return Observation(x=None, y=None, yaw=None, visible=False, quality=quality, age=None,
                               missing=("x", "y", "yaw"), **common)
        if self._is_dead(item):
            return Observation(x=None, y=None, yaw=None, visible=False,
                               quality="ended" if quality_override == "ended" else "dead",
                               age=None, missing=("x", "y", "yaw"), **common)
        visible = item.get("visible", True) is True
        if not visible:
            x, y, yaw = self._position(item, ghost=True)
            missing = tuple(n for n, v in (("x", x), ("y", y), ("yaw", yaw)) if v is None)
            if x is None or y is None:
                return Observation(x=None, y=None, yaw=None, visible=False,
                                   quality=quality_override or "missing",
                                   age=None, missing=("x", "y", "yaw"), **common)
            age = _finite(item.get("staleSeconds"))
            if age is None and self._last_seen is not None:
                age = common["t"] - self._last_seen[0]
            quality = quality_override or "ghost"
            return Observation(x=x, y=y, yaw=yaw, visible=False, quality=quality, age=age,
                               missing=missing, **common)
        x, y, yaw = self._position(item, ghost=False)
        missing = tuple(n for n, v in (("x", x), ("y", y), ("yaw", yaw)) if v is None)
        if x is None or y is None:
            quality = quality_override if quality_override in ("ended", "stale") else "missing"
            return Observation(x=x, y=y, yaw=yaw, visible=True, quality=quality, age=None,
                               missing=missing, **common)
        quality = quality_override or "live"
        if quality == "live":
            self._last_seen = (common["t"], x, y, yaw)
        return Observation(x=x, y=y, yaw=yaw, visible=True, quality=quality, age=data_age,
                           missing=missing, **common)
