"""Central GCS manager coordinating real Tello adapter, telemetry, video, and safety."""
from __future__ import annotations

import collections
import threading
import time
import uuid
from typing import Optional

from app.core.config import AppConfig, RECORDINGS_DIR, SNAPSHOTS_DIR
from app.drone.adapter import RealTelloAdapter, TelloAdapter
from app.drone.capabilities import get_capabilities
from app.safety.watchdog import SafetyWatchdog
from app.schemas.models import (
    AlertSeverity,
    ConnectRequest,
    ConnectionState,
    DroneModel,
    FlightCommandRequest,
    LogEntry,
    RCCommandRequest,
    SystemStatus,
)
from app.video.pipeline import VideoPipeline


class GCSManager:
    """Thread-safe orchestrator for the Tello Ground Control Station."""

    def __init__(self) -> None:
        self.config = AppConfig()
        self.model: DroneModel = DroneModel.STANDARD_20
        self.adapter: Optional[TelloAdapter] = None
        self.watchdog = SafetyWatchdog(self.config)
        self.video = VideoPipeline(RECORDINGS_DIR, SNAPSHOTS_DIR)
        self.control_owner_id: Optional[str] = None
        self.logs: collections.deque[LogEntry] = collections.deque(maxlen=400)
        self._lock = threading.Lock()
        self._running = True
        self._last_frame_seq = 0
        self._video_worker = threading.Thread(target=self._video_loop, daemon=True)
        self._video_worker.start()
        self.log(AlertSeverity.INFO, "system", "TELLO GCS backend initialized (real drone mode).")

    def log(self, level: AlertSeverity, category: str, message: str, details: Optional[dict] = None) -> None:
        entry = LogEntry(
            id=str(uuid.uuid4())[:8],
            timestamp=time.time(),
            level=level,
            category=category,
            message=message,
            details=details,
        )
        self.logs.appendleft(entry)

    def _video_loop(self) -> None:
        while self._running:
            adapter = self.adapter
            if adapter is not None and adapter.is_streaming:
                frame, self._last_frame_seq = adapter.get_video_frame_if_new(self._last_frame_seq)
                if frame is not None:
                    self.video.push_frame(frame, streaming=True)
                else:
                    time.sleep(0.015)
            else:
                time.sleep(0.1)

    def connect(self, req: ConnectRequest) -> tuple[bool, str]:
        with self._lock:
            if self.adapter is not None:
                self.adapter.disconnect()
            self.model = req.model
            self._last_frame_seq = 0
            self.adapter = RealTelloAdapter(
                model=req.model,
                drone_ip=req.drone_ip or self.config.drone_ip,
                command_port=req.command_port or self.config.command_port,
                state_port=req.state_port or self.config.state_port,
                video_port=req.video_port or self.config.video_port,
            )
            ok, msg = self.adapter.connect()
            if ok:
                self.log(
                    AlertSeverity.INFO,
                    "connection",
                    f"Connected to Tello ({req.model.value}): {msg}",
                )
            else:
                self.log(AlertSeverity.CRITICAL, "connection", f"Connection failed: {msg}")
            return ok, msg

    def disconnect(self) -> None:
        with self._lock:
            self.video.stop_recording()
            if self.adapter is not None:
                self.adapter.send_rc(0, 0, 0, 0)
                self.adapter.disconnect()
                self.adapter = None
            self.control_owner_id = None
            self.log(AlertSeverity.INFO, "connection", "Disconnected from drone.")

    def get_status(self) -> SystemStatus:
        adapter = self.adapter
        connected = adapter is not None and adapter.connection_state not in (
            ConnectionState.DISCONNECTED,
            ConnectionState.ERROR,
        )
        telemetry = adapter.get_telemetry() if adapter is not None else None
        alerts = self.watchdog.evaluate(connected, telemetry, bool(adapter and adapter.is_flying))
        return SystemStatus(
            connection_state=adapter.connection_state if adapter else ConnectionState.DISCONNECTED,
            model=self.model,
            backend_connected=True,
            control_owner_id=self.control_owner_id,
            flight_duration_s=adapter.flight_duration_s if adapter else 0.0,
            is_flying=adapter.is_flying if adapter else False,
            last_command=adapter.last_command if adapter else None,
            last_response=adapter.last_response if adapter else None,
            video=self.video.get_status(bool(adapter and adapter.is_streaming)),
            telemetry=telemetry,
            capabilities=get_capabilities(self.model),
            alerts=alerts,
        )

    def execute_command(self, req: FlightCommandRequest) -> tuple[bool, str]:
        adapter = self.adapter
        if adapter is None:
            return False, "Drone is not connected."

        cmd = req.command

        if cmd == "takeoff":
            allowed, reason = self.watchdog.check_takeoff_allowed(adapter.get_telemetry())
            if not allowed:
                self.log(AlertSeverity.WARNING, "safety", reason)
                return False, reason
        if cmd == "emergency" and not req.confirmed:
            return False, "Emergency motor stop requires explicit press-and-hold confirmation."

        if cmd in ("forward", "back", "left", "right", "up", "down"):
            dist = req.distance_cm or self.config.default_move_cm
            sdk_cmd = f"{cmd} {dist}"
        elif cmd in ("cw", "ccw"):
            deg = req.degrees or self.config.default_rotate_deg
            sdk_cmd = f"{cmd} {deg}"
        elif cmd == "speed":
            sdk_cmd = f"speed {req.speed_cms or self.config.default_speed_cms}"
        else:
            sdk_cmd = cmd

        if req.owner_id:
            self.control_owner_id = req.owner_id

        ok, resp = adapter.send_command(sdk_cmd, timeout=self.config.command_timeout_s)
        level = AlertSeverity.INFO if ok else AlertSeverity.WARNING
        if cmd == "emergency":
            level = AlertSeverity.CRITICAL
        self.log(level, "command", f"CMD '{sdk_cmd}' -> {resp}")
        return ok, resp

    def send_rc(self, req: RCCommandRequest) -> tuple[bool, str]:
        adapter = self.adapter
        if adapter is None:
            return False, "Not connected."
        cap = self.config.max_rc_speed
        scale = self.config.rc_sensitivity
        clamp = lambda v: max(-cap, min(cap, int(round(v * scale))))
        adapter.send_rc(clamp(req.a), clamp(req.b), clamp(req.c), clamp(req.d))
        if req.owner_id:
            self.control_owner_id = req.owner_id
        return True, "ok"

    def shutdown(self) -> None:
        self._running = False
        self.disconnect()


gcs = GCSManager()
