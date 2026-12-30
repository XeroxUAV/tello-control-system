"""Pydantic schemas for Tello GCS API and WebSocket events."""
from __future__ import annotations

from enum import Enum
from typing import Any, Literal, Optional
from pydantic import BaseModel, Field


class ConnectionState(str, Enum):
    DISCONNECTED = "disconnected"
    CONNECTING = "connecting"
    CONNECTED = "connected"
    STREAMING = "streaming"
    FLYING = "flying"
    LANDING = "landing"
    CONNECTION_LOST = "connection_lost"
    ERROR = "error"


class DroneModel(str, Enum):
    STANDARD_13 = "tello_standard_sdk13"
    STANDARD_20 = "tello_standard_sdk20"
    EDU_20 = "tello_edu_sdk20"


class AlertSeverity(str, Enum):
    INFO = "info"
    WARNING = "warning"
    CRITICAL = "critical"


class HardwareCapabilities(BaseModel):
    model: DroneModel
    model_name: str
    sdk_version: str
    supports_takeoff_land: bool = True
    supports_basic_move: bool = True
    supports_rotate: bool = True
    supports_rc: bool = True
    supports_flip: bool = True
    supports_go_xyz: bool = True
    supports_curve: bool = True
    supports_video_stream: bool = True
    supports_mission_pads: bool = False
    supports_pad_jump: bool = False
    supports_swarm_ap: bool = False
    supports_sdk_query: bool = False
    supports_wifi_config: bool = True
    notes: list[str] = Field(default_factory=list)


class TelemetryData(BaseModel):
    """Real telemetry parsed from Tello state packet (UDP 8890). None = N/A."""

    timestamp: float
    is_stale: bool = False
    battery: Optional[int] = None
    height_cm: Optional[int] = None
    tof_cm: Optional[int] = None
    barometer_cm: Optional[float] = None
    pitch: Optional[int] = None
    roll: Optional[int] = None
    yaw: Optional[int] = None
    vgx: Optional[int] = None
    vgy: Optional[int] = None
    vgz: Optional[int] = None
    agx: Optional[float] = None
    agy: Optional[float] = None
    agz: Optional[float] = None
    temp_low_c: Optional[int] = None
    temp_high_c: Optional[int] = None
    flight_time_s: Optional[int] = None
    wifi_snr: Optional[int] = None
    sdk_version: Optional[str] = None
    mission_pad_id: Optional[int] = None
    mission_pad_x: Optional[int] = None
    mission_pad_y: Optional[int] = None
    mission_pad_z: Optional[int] = None


class VideoStatus(BaseModel):
    streaming: bool = False
    recording: bool = False
    recording_file: Optional[str] = None
    recording_duration_s: float = 0.0
    fps: float = 0.0
    width: Optional[int] = None
    height: Optional[int] = None
    latency_ms: Optional[float] = None
    frames_received: int = 0
    error: Optional[str] = None


class SafetyAlert(BaseModel):
    id: str
    severity: AlertSeverity
    code: str
    message: str
    timestamp: float
    acknowledged: bool = False


class LogEntry(BaseModel):
    id: str
    timestamp: float
    level: AlertSeverity
    category: str
    message: str
    details: Optional[dict[str, Any]] = None


class ConnectRequest(BaseModel):
    model: DroneModel = DroneModel.STANDARD_20
    drone_ip: Optional[str] = None
    command_port: Optional[int] = None
    state_port: Optional[int] = None
    video_port: Optional[int] = None


class FlightCommandRequest(BaseModel):
    command: Literal[
        "takeoff",
        "land",
        "stop",
        "emergency",
        "forward",
        "back",
        "left",
        "right",
        "up",
        "down",
        "cw",
        "ccw",
        "streamon",
        "streamoff",
        "speed",
    ]
    distance_cm: Optional[int] = Field(default=None, ge=20, le=500)
    degrees: Optional[int] = Field(default=None, ge=1, le=360)
    speed_cms: Optional[int] = Field(default=None, ge=10, le=100)
    confirmed: bool = False
    owner_id: Optional[str] = None


class RCCommandRequest(BaseModel):
    a: int = Field(default=0, ge=-100, le=100, description="Left/Right roll")
    b: int = Field(default=0, ge=-100, le=100, description="Forward/Backward pitch")
    c: int = Field(default=0, ge=-100, le=100, description="Up/Down throttle")
    d: int = Field(default=0, ge=-100, le=100, description="Yaw rotation")
    owner_id: Optional[str] = None


class SystemStatus(BaseModel):
    connection_state: ConnectionState
    model: DroneModel
    backend_connected: bool = True
    control_owner_id: Optional[str] = None
    flight_duration_s: float = 0.0
    is_flying: bool = False
    last_command: Optional[str] = None
    last_response: Optional[str] = None
    video: VideoStatus
    telemetry: Optional[TelemetryData] = None
    capabilities: HardwareCapabilities
    alerts: list[SafetyAlert] = Field(default_factory=list)
