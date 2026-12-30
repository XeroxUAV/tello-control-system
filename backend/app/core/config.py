"""Application configuration and defaults for Tello GCS."""
from __future__ import annotations

import os
from pathlib import Path
from pydantic import BaseModel, Field


BASE_DIR = Path(__file__).resolve().parent.parent.parent
DATA_DIR = Path(os.environ.get("TELLO_GCS_DATA_DIR", BASE_DIR / "data"))
RECORDINGS_DIR = Path(os.environ.get("TELLO_GCS_RECORDINGS_DIR", DATA_DIR / "recordings"))
SNAPSHOTS_DIR = Path(os.environ.get("TELLO_GCS_SNAPSHOTS_DIR", DATA_DIR / "snapshots"))

for _d in (DATA_DIR, RECORDINGS_DIR, SNAPSHOTS_DIR):
    _d.mkdir(parents=True, exist_ok=True)


class AppConfig(BaseModel):
    """Runtime-editable configuration for drone communication and safety."""

    drone_ip: str = Field(default="192.168.10.1")
    command_port: int = Field(default=8889, ge=1, le=65535)
    state_port: int = Field(default=8890, ge=1, le=65535)
    video_port: int = Field(default=11111, ge=1, le=65535)
    command_timeout_s: float = Field(default=7.0, ge=1.0, le=30.0)
    telemetry_stale_s: float = Field(default=2.5, ge=0.5, le=15.0)
    rc_rate_hz: int = Field(default=15, ge=5, le=30)
    default_move_cm: int = Field(default=50, ge=20, le=500)
    default_rotate_deg: int = Field(default=90, ge=1, le=360)
    default_speed_cms: int = Field(default=50, ge=10, le=100)
    rc_sensitivity: float = Field(default=1.0, ge=0.1, le=1.0)
    max_rc_speed: int = Field(default=80, ge=10, le=100)
    max_height_cm: int = Field(default=300, ge=50, le=1000)
    battery_warn_pct: int = Field(default=25, ge=5, le=60)
    battery_critical_pct: int = Field(default=15, ge=5, le=40)
    min_takeoff_battery_pct: int = Field(default=15, ge=10, le=50)
    recording_dir: str = Field(default=str(RECORDINGS_DIR))
    units: str = Field(default="metric")  # metric | imperial
    language: str = Field(default="en")
    theme: str = Field(default="aerospace-dark")
