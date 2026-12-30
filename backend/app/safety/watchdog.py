"""Flight safety monitoring and battery alert watchdog."""
from __future__ import annotations

import time
import uuid
from typing import Optional

from app.core.config import AppConfig
from app.schemas.models import AlertSeverity, SafetyAlert, TelemetryData


class SafetyWatchdog:
    """Monitors battery, telemetry freshness, and software safety limits."""

    def __init__(self, config: AppConfig) -> None:
        self.config = config
        self._active_alerts: dict[str, SafetyAlert] = {}

    def _set_alert(self, code: str, severity: AlertSeverity, message: str) -> None:
        if code not in self._active_alerts:
            self._active_alerts[code] = SafetyAlert(
                id=str(uuid.uuid4())[:8],
                severity=severity,
                code=code,
                message=message,
                timestamp=time.time(),
            )
        else:
            existing = self._active_alerts[code]
            existing.severity = severity
            existing.message = message

    def _clear_alert(self, code: str) -> None:
        self._active_alerts.pop(code, None)

    def evaluate(
        self,
        connected: bool,
        telemetry: Optional[TelemetryData],
        is_flying: bool,
    ) -> list[SafetyAlert]:
        now = time.time()
        if not connected:
            self._active_alerts.clear()
            return []

        if telemetry is None:
            self._set_alert("NO_TELEMETRY", AlertSeverity.WARNING, "Waiting for telemetry state packets.")
            return list(self._active_alerts.values())

        age = now - telemetry.timestamp
        if age > self.config.telemetry_stale_s:
            telemetry.is_stale = True
            self._set_alert(
                "STALE_TELEMETRY",
                AlertSeverity.CRITICAL,
                f"Telemetry stale ({age:.1f}s since last packet). Values are not current.",
            )
        else:
            telemetry.is_stale = False
            self._clear_alert("NO_TELEMETRY")
            self._clear_alert("STALE_TELEMETRY")

        if telemetry.battery is not None:
            if telemetry.battery <= self.config.battery_critical_pct:
                self._set_alert(
                    "BATTERY_CRITICAL",
                    AlertSeverity.CRITICAL,
                    f"Critical battery: {telemetry.battery}%. Land immediately.",
                )
                self._clear_alert("BATTERY_LOW")
            elif telemetry.battery <= self.config.battery_warn_pct:
                self._set_alert(
                    "BATTERY_LOW",
                    AlertSeverity.WARNING,
                    f"Low battery warning: {telemetry.battery}%.",
                )
                self._clear_alert("BATTERY_CRITICAL")
            else:
                self._clear_alert("BATTERY_LOW")
                self._clear_alert("BATTERY_CRITICAL")

        if is_flying and telemetry.height_cm is not None and telemetry.height_cm > self.config.max_height_cm:
            self._set_alert(
                "MAX_HEIGHT",
                AlertSeverity.WARNING,
                f"Height ({telemetry.height_cm} cm) exceeds software guardrail ({self.config.max_height_cm} cm).",
            )
        else:
            self._clear_alert("MAX_HEIGHT")

        return list(self._active_alerts.values())

    def check_takeoff_allowed(self, telemetry: Optional[TelemetryData]) -> tuple[bool, str]:
        if telemetry is None:
            return False, "Cannot take off: no telemetry available."
        if telemetry.is_stale:
            return False, "Cannot take off: telemetry is stale."
        if telemetry.battery is not None and telemetry.battery < self.config.min_takeoff_battery_pct:
            return (
                False,
                f"Cannot take off: battery {telemetry.battery}% is below minimum threshold ({self.config.min_takeoff_battery_pct}%).",
            )
        return True, "ok"
