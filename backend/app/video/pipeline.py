"""Non-blocking video pipeline: snapshot capture, local MP4 recording, and MJPEG stream."""
from __future__ import annotations

import threading
import time
from pathlib import Path
from typing import Optional

import cv2
import numpy as np

from app.core.config import RECORDINGS_DIR, SNAPSHOTS_DIR
from app.schemas.models import VideoStatus


class VideoPipeline:
    """Manages latest video frame, FPS, snapshots, and local disk recording."""

    def __init__(self, recording_dir: Path = RECORDINGS_DIR, snapshot_dir: Path = SNAPSHOTS_DIR) -> None:
        self.recording_dir = Path(recording_dir)
        self.snapshot_dir = Path(snapshot_dir)
        self.recording_dir.mkdir(parents=True, exist_ok=True)
        self.snapshot_dir.mkdir(parents=True, exist_ok=True)

        self._lock = threading.Lock()
        self._latest_frame: Optional[np.ndarray] = None
        self._latest_jpeg: Optional[bytes] = None
        self._last_frame_ts: float = 0.0
        self._frame_count: int = 0
        self._fps_counter: int = 0
        self._fps_ts: float = time.time()
        self._writer: Optional[cv2.VideoWriter] = None
        self._recording_path: Optional[Path] = None
        self._recording_start: Optional[float] = None
        self.status = VideoStatus()

    def push_frame(self, frame: np.ndarray, streaming: bool = True) -> None:
        now = time.time()
        h, w = frame.shape[:2]
        ok, buf = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), 80])
        jpeg_bytes = buf.tobytes() if ok else None

        with self._lock:
            self._latest_frame = frame
            if jpeg_bytes is not None:
                self._latest_jpeg = jpeg_bytes
            self._frame_count += 1
            self._fps_counter += 1
            if self._last_frame_ts > 0:
                self.status.latency_ms = round((now - self._last_frame_ts) * 1000.0, 1)
            self._last_frame_ts = now
            self.status.streaming = streaming
            self.status.width = w
            self.status.height = h
            self.status.frames_received = self._frame_count

            elapsed = now - self._fps_ts
            if elapsed >= 0.5:
                self.status.fps = round(self._fps_counter / elapsed, 1)
                self._fps_counter = 0
                self._fps_ts = now

            if self._writer is not None and self._recording_start is not None:
                self._writer.write(frame)
                self.status.recording = True
                self.status.recording_duration_s = round(now - self._recording_start, 1)
            else:
                self.status.recording = False
                self.status.recording_duration_s = 0.0

    def get_latest_jpeg(self) -> Optional[bytes]:
        with self._lock:
            return self._latest_jpeg

    def get_status(self, streaming: bool) -> VideoStatus:
        with self._lock:
            self.status.streaming = streaming
            if not streaming:
                self.status.fps = 0.0
            return self.status.model_copy()

    def take_snapshot(self) -> tuple[bool, Optional[Path], str]:
        with self._lock:
            frame = None if self._latest_frame is None else self._latest_frame.copy()
        if frame is None:
            return False, None, "No live video frame available to capture."
        filename = f"tello_snapshot_{time.strftime('%Y%m%d_%H%M%S')}.jpg"
        path = self.snapshot_dir / filename
        cv2.imwrite(str(path), frame)
        return True, path, filename

    def start_recording(self) -> tuple[bool, str]:
        with self._lock:
            if self._writer is not None:
                return False, "Recording is already active."
            if self._latest_frame is None:
                return False, "No live video stream available to record."
            h, w = self._latest_frame.shape[:2]
            filename = f"tello_recording_{time.strftime('%Y%m%d_%H%M%S')}.mp4"
            path = self.recording_dir / filename
            fourcc = cv2.VideoWriter_fourcc(*"mp4v")
            writer = cv2.VideoWriter(str(path), fourcc, 15.0, (w, h))
            if not writer.isOpened():
                return False, "Failed to initialize video writer."
            self._writer = writer
            self._recording_path = path
            self._recording_start = time.time()
            self.status.recording = True
            self.status.recording_file = filename
            return True, filename

    def stop_recording(self) -> tuple[bool, Optional[str]]:
        with self._lock:
            if self._writer is None:
                return False, None
            name = self._recording_path.name if self._recording_path else None
            self._writer.release()
            self._writer = None
            self._recording_path = None
            self._recording_start = None
            self.status.recording = False
            self.status.recording_file = None
            self.status.recording_duration_s = 0.0
            return True, name

    def list_recordings(self) -> list[dict]:
        items: list[dict] = []
        for directory, kind in ((self.recording_dir, "video"), (self.snapshot_dir, "snapshot")):
            if not directory.exists():
                continue
            for p in sorted(directory.iterdir(), key=lambda x: x.stat().st_mtime, reverse=True):
                if p.is_file() and p.suffix.lower() in (".mp4", ".avi", ".jpg", ".jpeg", ".png"):
                    st = p.stat()
                    items.append({
                        "filename": p.name,
                        "kind": kind,
                        "size_bytes": st.st_size,
                        "created_at": st.st_mtime,
                    })
        return items
