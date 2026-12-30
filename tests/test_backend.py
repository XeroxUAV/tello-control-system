"""Backend unit & integration tests for Tello GCS (Real Drone Mode)."""
from __future__ import annotations

import sys
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from fastapi.testclient import TestClient

from app.drone.adapter import RealTelloAdapter
from app.drone.capabilities import get_capabilities
from app.drone.parser import parse_state_packet
from app.main import app
from app.schemas.models import ConnectionState, DroneModel, TelemetryData


def test_parse_state_packet_valid():
    raw = (
        "mid:-1;x:0;y:0;z:0;mpry:0,0,0;pitch:5;roll:-3;yaw:120;"
        "vgx:10;vgy:0;vgz:-2;templ:58;temph:61;tof:85;h:80;bat:77;"
        "baro:12.34;time:15;agx:1.5;agy:-2.0;agz:-998.0;"
    )
    t = parse_state_packet(raw)
    assert t.battery == 77
    assert t.height_cm == 80
    assert t.tof_cm == 85
    assert t.pitch == 5
    assert t.roll == -3
    assert t.yaw == 120
    assert t.temp_low_c == 58
    assert t.temp_high_c == 61
    assert t.flight_time_s == 15
    assert t.mission_pad_id is None


def test_capabilities_differentiate_models():
    std13 = get_capabilities(DroneModel.STANDARD_13)
    std20 = get_capabilities(DroneModel.STANDARD_20)
    edu20 = get_capabilities(DroneModel.EDU_20)
    assert std13.supports_mission_pads is False
    assert std20.supports_mission_pads is False
    assert edu20.supports_mission_pads is True
    assert std13.supports_sdk_query is False
    assert std20.supports_sdk_query is True


def test_health_and_real_flight_lifecycle():
    client = TestClient(app)
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"

    def fake_connect(self):
        self.connection_state = ConnectionState.CONNECTED
        self.last_telemetry = TelemetryData(timestamp=1e12, battery=85, height_cm=0)
        return True, "ok"

    def fake_send_command(self, cmd: str, timeout: float = 7.0):
        self.last_command = cmd
        self.last_response = "ok"
        if cmd == "takeoff":
            self.is_flying = True
            self.connection_state = ConnectionState.FLYING
        elif cmd in ("land", "emergency"):
            self.is_flying = False
            self.connection_state = ConnectionState.CONNECTED
        return True, "ok"

    with (
        patch.object(RealTelloAdapter, "connect", fake_connect),
        patch.object(RealTelloAdapter, "send_command", fake_send_command),
        patch.object(RealTelloAdapter, "send_rc", lambda self, a, b, c, d: None),
        patch.object(RealTelloAdapter, "disconnect", lambda self: None),
    ):
        r = client.post("/api/connect", json={"model": "tello_standard_sdk20"})
        assert r.status_code == 200
        assert r.json()["ok"] is True

        # Takeoff
        r = client.post("/api/command", json={"command": "takeoff"})
        assert r.status_code == 200
        assert r.json()["ok"] is True
        assert r.json()["status"]["is_flying"] is True

        # Emergency without confirmation must be rejected
        r = client.post("/api/command", json={"command": "emergency", "confirmed": False})
        assert r.status_code == 200
        assert r.json()["ok"] is False

        # RC control
        r = client.post("/api/rc", json={"a": 20, "b": -10, "c": 0, "d": 15})
        assert r.status_code == 200
        assert r.json()["ok"] is True

        # Land & disconnect
        r = client.post("/api/command", json={"command": "land"})
        assert r.status_code == 200
        assert r.json()["status"]["is_flying"] is False

        r = client.post("/api/disconnect")
        assert r.status_code == 200
        assert r.json()["ok"] is True
