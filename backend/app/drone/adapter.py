"""Direct UDP SDK adapter for physical Ryze DJI Tello hardware."""
from __future__ import annotations

import abc
import socket
import threading
import time
from typing import Optional

import cv2
import numpy as np

from app.drone.parser import parse_state_packet
from app.schemas.models import (
    ConnectionState,
    DroneModel,
    TelemetryData,
)


class TelloAdapter(abc.ABC):
    """Abstract interface for Tello flight communication."""

    def __init__(self, model: DroneModel) -> None:
        self.model = model
        self.connection_state: ConnectionState = ConnectionState.DISCONNECTED
        self.is_flying: bool = False
        self.is_streaming: bool = False
        self.last_command: Optional[str] = None
        self.last_response: Optional[str] = None
        self.last_telemetry: Optional[TelemetryData] = None
        self.flight_start_time: Optional[float] = None

    @abc.abstractmethod
    def connect(self) -> tuple[bool, str]:
        ...

    @abc.abstractmethod
    def disconnect(self) -> None:
        ...

    @abc.abstractmethod
    def send_command(self, cmd: str, timeout: float = 7.0) -> tuple[bool, str]:
        ...

    @abc.abstractmethod
    def send_rc(self, a: int, b: int, c: int, d: int) -> None:
        ...

    @abc.abstractmethod
    def get_telemetry(self) -> Optional[TelemetryData]:
        ...

    @abc.abstractmethod
    def get_video_frame_if_new(self, last_seq: int) -> tuple[Optional[np.ndarray], int]:
        ...

    @property
    def flight_duration_s(self) -> float:
        if not self.is_flying or self.flight_start_time is None:
            return 0.0
        return max(0.0, time.time() - self.flight_start_time)


class RealTelloAdapter(TelloAdapter):
    """Direct UDP SDK adapter for physical Ryze Tello hardware.

    Command channel: 192.168.10.1:8889
    Telemetry state: UDP 8890
    Video stream:    UDP 11111 (decoded via OpenCV)
    """

    def __init__(
        self,
        model: DroneModel = DroneModel.STANDARD_20,
        drone_ip: str = "192.168.10.1",
        command_port: int = 8889,
        state_port: int = 8890,
        video_port: int = 11111,
    ) -> None:
        super().__init__(model)
        self.drone_ip = drone_ip
        self.command_port = command_port
        self.state_port = state_port
        self.video_port = video_port
        self._cmd_sock: Optional[socket.socket] = None
        self._state_sock: Optional[socket.socket] = None
        self._cmd_lock = threading.Lock()
        self._running = False
        self._state_thread: Optional[threading.Thread] = None
        self._video_thread: Optional[threading.Thread] = None
        self._cap: Optional[cv2.VideoCapture] = None
        self._latest_frame: Optional[np.ndarray] = None
        self._frame_seq: int = 0
        self._frame_lock = threading.Lock()
        self._telemetry_lock = threading.Lock()

    def connect(self) -> tuple[bool, str]:
        self.connection_state = ConnectionState.CONNECTING
        try:
            self._cmd_sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            self._cmd_sock.bind(("", 0))
            self._cmd_sock.settimeout(5.0)

            self._state_sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            self._state_sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            self._state_sock.bind(("", self.state_port))
            self._state_sock.settimeout(1.0)

            self._running = True
            self._state_thread = threading.Thread(target=self._state_loop, daemon=True)
            self._state_thread.start()

            ok, resp = self.send_command("command", timeout=5.0)
            if ok:
                self.connection_state = ConnectionState.CONNECTED
                return True, resp
            self.disconnect()
            self.connection_state = ConnectionState.ERROR
            return False, resp
        except OSError as exc:
            self.disconnect()
            self.connection_state = ConnectionState.ERROR
            return False, f"UDP socket error: {exc}"

    def disconnect(self) -> None:
        self._running = False
        self.is_streaming = False
        self.is_flying = False
        self.flight_start_time = None
        for sock in (self._cmd_sock, self._state_sock):
            if sock is not None:
                try:
                    sock.close()
                except OSError:
                    pass
        self._cmd_sock = None
        self._state_sock = None
        if self._cap is not None:
            try:
                self._cap.release()
            except Exception:
                pass
            self._cap = None
        self.connection_state = ConnectionState.DISCONNECTED

    def _state_loop(self) -> None:
        while self._running and self._state_sock is not None:
            try:
                data, _ = self._state_sock.recvfrom(1024)
                parsed = parse_state_packet(data.decode("utf-8", errors="ignore"))
                with self._telemetry_lock:
                    self.last_telemetry = parsed
            except socket.timeout:
                continue
            except OSError:
                break

    def _video_loop(self) -> None:
        url = f"udp://0.0.0.0:{self.video_port}"
        self._cap = cv2.VideoCapture(url, cv2.CAP_FFMPEG)
        while self._running and self.is_streaming and self._cap is not None:
            ret, frame = self._cap.read()
            if ret and frame is not None:
                with self._frame_lock:
                    self._latest_frame = frame
                    self._frame_seq += 1
            else:
                time.sleep(0.01)
        if self._cap is not None:
            try:
                self._cap.release()
            except Exception:
                pass
            self._cap = None

    def send_command(self, cmd: str, timeout: float = 7.0) -> tuple[bool, str]:
        self.last_command = cmd
        if self._cmd_sock is None:
            self.last_response = "error: not connected"
            return False, self.last_response
        with self._cmd_lock:
            try:
                self._cmd_sock.settimeout(timeout)
                self._cmd_sock.sendto(cmd.encode("utf-8"), (self.drone_ip, self.command_port))
                data, _ = self._cmd_sock.recvfrom(1024)
                resp = data.decode("utf-8", errors="ignore").strip()
                self.last_response = resp
                ok = not resp.lower().startswith("error")
                if ok and cmd == "takeoff":
                    self.is_flying = True
                    self.flight_start_time = time.time()
                    self.connection_state = ConnectionState.FLYING
                elif ok and cmd in ("land", "emergency"):
                    self.is_flying = False
                    self.flight_start_time = None
                    self.connection_state = (
                        ConnectionState.STREAMING if self.is_streaming else ConnectionState.CONNECTED
                    )
                elif ok and cmd == "streamon":
                    self.is_streaming = True
                    if self._video_thread is None or not self._video_thread.is_alive():
                        self._video_thread = threading.Thread(target=self._video_loop, daemon=True)
                        self._video_thread.start()
                    if not self.is_flying:
                        self.connection_state = ConnectionState.STREAMING
                elif ok and cmd == "streamoff":
                    self.is_streaming = False
                    if not self.is_flying:
                        self.connection_state = ConnectionState.CONNECTED
                return ok, resp
            except socket.timeout:
                self.last_response = "error: timeout"
                return False, self.last_response
            except OSError as exc:
                self.last_response = f"error: {exc}"
                return False, self.last_response

    def send_rc(self, a: int, b: int, c: int, d: int) -> None:
        if self._cmd_sock is None:
            return
        msg = f"rc {int(a)} {int(b)} {int(c)} {int(d)}"
        try:
            self._cmd_sock.sendto(msg.encode("utf-8"), (self.drone_ip, self.command_port))
        except OSError:
            pass

    def get_telemetry(self) -> Optional[TelemetryData]:
        with self._telemetry_lock:
            return self.last_telemetry

    def get_video_frame_if_new(self, last_seq: int) -> tuple[Optional[np.ndarray], int]:
        with self._frame_lock:
            if self._latest_frame is None or self._frame_seq == last_seq:
                return None, last_seq
            return self._latest_frame.copy(), self._frame_seq
