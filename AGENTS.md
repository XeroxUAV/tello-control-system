# AGENTS.md — TELLO GCS

- Always keep `SIMULATION MODE` and `REAL DRONE MODE` clearly distinguished.
- Never invent hardware capabilities (standard Tello has no GPS, no RTH, and no Mission Pads).
- Never allow computer vision output to automatically trigger flight commands.
- Always keep `STOP / HOVER`, `LAND`, and press-and-hold `EMERGENCY MOTOR STOP` visually and functionally separate.
- Run `python3 -m pytest tests/test_backend.py -v` and `cd frontend && npm run build` after changes.
