"""FastAPI entrypoint for TELLO GCS backend."""
from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import router
from app.services.manager import gcs


@asynccontextmanager
async def lifespan(_app: FastAPI):
    yield
    gcs.shutdown()


app = FastAPI(
    title="TELLO GCS Backend",
    version="1.0.0",
    description="Local-first Ground Control Station bridge for Ryze DJI Tello drones.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)
