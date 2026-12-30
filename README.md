# TELLO GCS — Ground Control Station

A local-first, aerospace-grade web Ground Control Station for the **Ryze DJI Tello** and **Tello EDU** drones.

## Features Implemented
- **Local FastAPI Backend Bridge** (`backend/`):
  - Replaceable adapter architecture: `MockTelloAdapter` (simulation mode) and `RealTelloAdapter` (direct UDP SDK: `192.168.10.1:8889` command, `8890` state telemetry, `11111` video stream).
  - Hardware capability matrix differentiating **Tello SDK 1.3**, **Tello SDK 2.0**, and **Tello EDU** (Mission Pads disabled when unsupported).
  - Real-time safety watchdog: battery warnings/critical alerts, telemetry freshness check, software max height & RC speed guardrails, distinct `STOP/HOVER` vs `LAND` vs press-and-hold `E-STOP MOTORS`.
  - Non-blocking video pipeline with MJPEG streaming (`/api/video/mjpeg`), snapshot capture, and local MP4 recording library.
  - Observational OpenCV Computer Vision pipeline (motion detection, color detection, target tracking) strictly decoupled from flight control.
  - Mission planner & executor with confirmation, cancellation, and EDU Mission Pad panel.
  - WebSocket real-time updates (`/ws`) and CSV/JSON telemetry export.
- **Aerospace React + TypeScript Frontend** (`frontend/`):
  - Deep graphite & midnight navy design with cyan/emerald/amber/red semantics.
  - Dashboard, Camera, Flight Control, Telemetry Analytics (Recharts), Missions, Vision/AI, Console Logs, and Settings.
  - Artificial Horizon SVG attitude indicator, touch/mouse Virtual Joysticks, direct RC sliders, Gamepad API detection, and W/S/A/D/R/F/Q/E/Space/Esc keyboard controls with `window.blur` safety release.

## Quick Start

### Backend
```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```

On Windows, run `.\start.ps1` and `.\stop.ps1`.

## Testing
```bash
python3 -m pytest tests/test_backend.py -v
cd frontend && npm run build
```

> **Note on Hardware Verification:** Automated tests and the default simulator mode run without a physical Tello connected. Real hardware flight testing requires connecting to the Tello Wi-Fi access point (`192.168.10.1`) and selecting **Real Drone** mode.
