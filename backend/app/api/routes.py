"""HTTP API and WebSocket routes for Tello GCS."""
from __future__ import annotations

import asyncio
import json
import time
from typing import Any

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, StreamingResponse

from app.core.config import AppConfig, RECORDINGS_DIR, SNAPSHOTS_DIR
from app.drone.capabilities import get_capabilities
from app.schemas.models import (
    ConnectRequest,
    DroneModel,
    FlightCommandRequest,
    RCCommandRequest,
)
from app.services.manager import gcs

router = APIRouter()


@router.get("/api/health")
def health() -> dict[str, Any]:
    return {"status": "ok", "service": "tello-gcs", "timestamp": time.time()}


@router.get("/api/status")
def get_status():
    return gcs.get_status()


@router.get("/api/capabilities")
def capabilities(model: DroneModel | None = None):
    return get_capabilities(model or gcs.model)


@router.post("/api/connect")
def connect_drone(req: ConnectRequest):
    ok, msg = gcs.connect(req)
    return {"ok": ok, "message": msg, "status": gcs.get_status()}


@router.post("/api/disconnect")
def disconnect_drone():
    gcs.disconnect()
    return {"ok": True, "status": gcs.get_status()}


@router.get("/api/config")
def get_config():
    return gcs.config


@router.put("/api/config")
def update_config(cfg: AppConfig):
    gcs.config = cfg
    gcs.watchdog.config = cfg
    return {"ok": True, "config": gcs.config}


@router.post("/api/command")
def send_command(req: FlightCommandRequest):
    ok, msg = gcs.execute_command(req)
    return {"ok": ok, "message": msg, "status": gcs.get_status()}


@router.post("/api/rc")
def send_rc(req: RCCommandRequest):
    ok, msg = gcs.send_rc(req)
    return {"ok": ok, "message": msg}


@router.get("/api/video/mjpeg")
async def video_mjpeg():
    async def frame_gen():
        while True:
            jpeg = gcs.video.get_latest_jpeg()
            if jpeg is not None:
                yield (
                    b"--frame\r\n"
                    b"Content-Type: image/jpeg\r\n\r\n" + jpeg + b"\r\n"
                )
            await asyncio.sleep(0.05)

    return StreamingResponse(
        frame_gen(),
        media_type="multipart/x-mixed-replace; boundary=frame",
    )


@router.post("/api/video/snapshot")
def take_snapshot():
    ok, _path, msg = gcs.video.take_snapshot()
    if not ok:
        raise HTTPException(status_code=400, detail=msg)
    return {"ok": True, "filename": msg}


@router.post("/api/video/record/start")
def start_recording():
    ok, msg = gcs.video.start_recording()
    if not ok:
        raise HTTPException(status_code=400, detail=msg)
    return {"ok": True, "filename": msg}


@router.post("/api/video/record/stop")
def stop_recording():
    ok, filename = gcs.video.stop_recording()
    return {"ok": ok, "filename": filename}


@router.get("/api/recordings")
def list_recordings():
    return {"items": gcs.video.list_recordings()}


@router.get("/api/recordings/{filename}")
def download_recording(filename: str):
    safe = filename.replace("/", "").replace("\\", "").replace("..", "")
    for d in (RECORDINGS_DIR, SNAPSHOTS_DIR):
        p = d / safe
        if p.exists() and p.is_file():
            return FileResponse(str(p), filename=safe)
    raise HTTPException(status_code=404, detail="File not found")


@router.get("/api/logs")
def get_logs(limit: int = 150):
    return {"logs": [l.model_dump() for l in list(gcs.logs)[:limit]]}


@router.delete("/api/logs")
def clear_logs():
    gcs.logs.clear()
    return {"ok": True}


@router.websocket("/ws")
async def websocket_endpoint(ws: WebSocket):
    await ws.accept()

    async def sender() -> None:
        while True:
            status = gcs.get_status()
            await ws.send_text(
                json.dumps({
                    "type": "status_update",
                    "payload": status.model_dump(),
                })
            )
            await asyncio.sleep(0.15)

    async def receiver() -> None:
        while True:
            raw = await ws.receive_text()
            try:
                msg = json.loads(raw)
                if msg.get("type") == "rc":
                    req = RCCommandRequest(
                        a=int(msg.get("a", 0)),
                        b=int(msg.get("b", 0)),
                        c=int(msg.get("c", 0)),
                        d=int(msg.get("d", 0)),
                        owner_id=msg.get("owner_id"),
                    )
                    gcs.send_rc(req)
            except Exception:
                pass

    send_task = asyncio.create_task(sender())
    recv_task = asyncio.create_task(receiver())
    try:
        done, pending = await asyncio.wait(
            {send_task, recv_task},
            return_when=asyncio.FIRST_COMPLETED,
        )
        for t in pending:
            t.cancel()
        for t in done:
            t.exception()
    except (WebSocketDisconnect, Exception):
        send_task.cancel()
        recv_task.cancel()
