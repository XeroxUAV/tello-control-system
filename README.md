# TELLO GCS — Ground Control Station

A local-first web Ground Control Station for **Ryze DJI Tello** and **Tello EDU** drones, focused on low-latency real-drone flight control via **Keyboard**, **Xbox / Gamepad Controller**, and **Virtual Joysticks**.

## Features
- **Real Drone UDP Bridge** (`backend/`):
  - `RealTelloAdapter` communicating directly over UDP (`192.168.10.1:8889` command, `8890` state telemetry, `11111` video stream).
  - Low-latency WebSocket (`/ws`) for real-time telemetry updates and continuous RC control.
  - Real-time safety watchdog: battery warnings/critical alerts, telemetry freshness check, software max height & RC speed guardrails, distinct `STOP / HOVER` vs `LAND` vs press-and-hold `EMERGENCY MOTOR STOP`.
  - On-demand video pipeline (`/api/video/mjpeg`) with `Camera On / Off` (`streamon` / `streamoff`) to save drone battery, plus snapshot capture and local MP4 recording.
- **Streamlined Flight Deck** (`frontend/`):
  - **Main-page Keyboard Flight Control** while watching the live camera feed (`W/S/A/D`, `R/F` or `↑/↓`, `Q/E` or `←/→`, `Space` hover, `Esc` neutral RC) with adjustable speed (`Slow / Normal / Fast` + slider) and `window.blur` safety release.
  - **Xbox / Gamepad Controller** support (Mode 2: Left Stick = Throttle/Yaw, Right Stick = Pitch/Roll, `A` = Takeoff, `B` = Land, `X` = Hover, `Y` = Camera On/Off) with 12% stick deadzone.
  - **Artificial Horizon** attitude indicator, touch/mouse **Virtual Joysticks**, **Console** logs, and **Settings**.

---

## Quick Start (Windows)

### Prerequisites
- **Python 3.10+** (`python.org` — check "Add Python to PATH", or use `py`)
- **Node.js LTS** (`nodejs.org` or `winget install OpenJS.NodeJS.LTS`)

### 1. Install Dependencies (One-Time)

**Backend:**
```powershell
cd backend
py -m pip install -r requirements.txt
```
*(If `python` / `pip` is in your PATH, `pip install -r requirements.txt` also works.)*

**Frontend:**
```powershell
cd frontend
npm install
```

### 2. Run the Application (Two PowerShell Windows)

**Terminal 1 — Backend:**
```powershell
cd backend
py -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

**Terminal 2 — Frontend:**
```powershell
cd frontend
npm run dev
```

Open **http://localhost:5173** in your browser, connect your laptop to the Tello Wi-Fi (`TELLO-XXXXXX`), click **Connect**, and press any button on your Xbox controller if using a gamepad.

---

## Windows Troubleshooting

1. **`python` or `pip` is not recognized**
   Use Windows' `py` launcher instead:
   ```powershell
   py -m pip install -r requirements.txt
   py -m uvicorn app.main:app --host 127.0.0.1 --port 8000
   ```

2. **`npm.ps1` or `start.ps1` cannot be loaded (ExecutionPolicy / UnauthorizedAccess)**
   Use `npm.cmd` instead of `npm`:
   ```powershell
   npm.cmd install
   npm.cmd run dev
   ```
   Or allow local scripts once for your user:
   ```powershell
   Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned -Force
   ```

3. **`npm` or `node` is not recognized even after installing Node.js**
   Close and reopen PowerShell, or add Node.js to `PATH` for the current session:
   ```powershell
   $env:Path += ";C:\Program Files\nodejs"
   & "C:\Program Files\nodejs\npm.cmd" install
   & "C:\Program Files\nodejs\npm.cmd" run dev
   ```
   To add it permanently for your user:
   ```powershell
   [Environment]::SetEnvironmentVariable("Path", $env:Path + ";C:\Program Files\nodejs", "User")
   ```

---

## Testing
```bash
python -m pytest tests/test_backend.py -v
cd frontend && npm run build
```
