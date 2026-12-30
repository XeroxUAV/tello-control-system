"""Hardware capability definitions for Tello models and SDK versions.

Never invent capabilities: features unavailable on the selected model/SDK
are marked False so both backend validation and frontend UI disable them.
"""
from __future__ import annotations

from app.schemas.models import DroneModel, HardwareCapabilities


CAPABILITIES_MAP: dict[DroneModel, HardwareCapabilities] = {
    DroneModel.STANDARD_13: HardwareCapabilities(
        model=DroneModel.STANDARD_13,
        model_name="Ryze Tello (SDK 1.3)",
        sdk_version="1.3",
        supports_takeoff_land=True,
        supports_basic_move=True,
        supports_rotate=True,
        supports_rc=True,
        supports_flip=True,
        supports_go_xyz=True,
        supports_curve=True,
        supports_video_stream=True,
        supports_mission_pads=False,
        supports_pad_jump=False,
        supports_swarm_ap=False,
        supports_sdk_query=False,
        supports_wifi_config=True,
        notes=[
            "SDK 1.3 does not support Mission Pads or multi-drone AP mode.",
            "Distance commands require 20–500 cm; speed requires 10–100 cm/s.",
            "No GPS or Return-to-Home hardware is present.",
        ],
    ),
    DroneModel.STANDARD_20: HardwareCapabilities(
        model=DroneModel.STANDARD_20,
        model_name="Ryze Tello (SDK 2.0)",
        sdk_version="2.0",
        supports_takeoff_land=True,
        supports_basic_move=True,
        supports_rotate=True,
        supports_rc=True,
        supports_flip=True,
        supports_go_xyz=True,
        supports_curve=True,
        supports_video_stream=True,
        supports_mission_pads=False,
        supports_pad_jump=False,
        supports_swarm_ap=False,
        supports_sdk_query=True,
        supports_wifi_config=True,
        notes=[
            "Standard Tello supports SDK 2.0 core flight, RC, flip, go, and curve commands.",
            "Mission Pads (mon/moff/jump) require Tello EDU hardware.",
            "No GPS or Return-to-Home hardware is present.",
        ],
    ),
    DroneModel.EDU_20: HardwareCapabilities(
        model=DroneModel.EDU_20,
        model_name="Ryze Tello EDU (SDK 2.0)",
        sdk_version="2.0",
        supports_takeoff_land=True,
        supports_basic_move=True,
        supports_rotate=True,
        supports_rc=True,
        supports_flip=True,
        supports_go_xyz=True,
        supports_curve=True,
        supports_video_stream=True,
        supports_mission_pads=True,
        supports_pad_jump=True,
        supports_swarm_ap=True,
        supports_sdk_query=True,
        supports_wifi_config=True,
        notes=[
            "Tello EDU supports Mission Pad detection (IDs 1–8), go/curve to pad, and jump between pads.",
            "Multi-drone swarm AP mode is available in hardware; single-drone control is active here.",
            "No GPS or Return-to-Home hardware is present.",
        ],
    ),
}


def get_capabilities(model: DroneModel) -> HardwareCapabilities:
    return CAPABILITIES_MAP[model]
