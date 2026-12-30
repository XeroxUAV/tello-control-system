"""Parse Tello UDP 8890 state packets into TelemetryData."""
from __future__ import annotations

import time
from typing import Optional
from app.schemas.models import TelemetryData


def _to_int(val: Optional[str]) -> Optional[int]:
    if val is None or val == "":
        return None
    try:
        return int(float(val))
    except ValueError:
        return None


def _to_float(val: Optional[str]) -> Optional[float]:
    if val is None or val == "":
        return None
    try:
        return float(val)
    except ValueError:
        return None


def parse_state_packet(raw: str, timestamp: Optional[float] = None) -> TelemetryData:
    """Parse semicolon-delimited Tello state packet.

    Example packet:
      mid:-1;x:0;y:0;z:0;mpry:0,0,0;pitch:0;roll:0;yaw:0;vgx:0;vgy:0;vgz:0;
      templ:60;temph:62;tof:10;h:0;bat:92;baro:12.34;time:0;agx:0.00;agy:0.00;agz:-1000.00;
    """
    ts = timestamp if timestamp is not None else time.time()
    fields: dict[str, str] = {}
    for token in raw.strip().split(";"):
        if ":" not in token:
            continue
        k, v = token.split(":", 1)
        fields[k.strip().lower()] = v.strip()

    mid = _to_int(fields.get("mid"))
    if mid is not None and mid < 0:
        mid = None

    return TelemetryData(
        timestamp=ts,
        is_stale=False,
        battery=_to_int(fields.get("bat")),
        height_cm=_to_int(fields.get("h")),
        tof_cm=_to_int(fields.get("tof")),
        barometer_cm=_to_float(fields.get("baro")),
        pitch=_to_int(fields.get("pitch")),
        roll=_to_int(fields.get("roll")),
        yaw=_to_int(fields.get("yaw")),
        vgx=_to_int(fields.get("vgx")),
        vgy=_to_int(fields.get("vgy")),
        vgz=_to_int(fields.get("vgz")),
        agx=_to_float(fields.get("agx")),
        agy=_to_float(fields.get("agy")),
        agz=_to_float(fields.get("agz")),
        temp_low_c=_to_int(fields.get("templ")),
        temp_high_c=_to_int(fields.get("temph")),
        flight_time_s=_to_int(fields.get("time")),
        wifi_snr=_to_int(fields.get("wifi")),
        mission_pad_id=mid,
        mission_pad_x=_to_int(fields.get("x")) if mid is not None else None,
        mission_pad_y=_to_int(fields.get("y")) if mid is not None else None,
        mission_pad_z=_to_int(fields.get("z")) if mid is not None else None,
    )
