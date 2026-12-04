import asyncio
import os
import sys

from fastapi import HTTPException

SRC_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if SRC_DIR not in sys.path:
    sys.path.insert(0, SRC_DIR)

from application.intent_router import IntentRouter
from application.use_cases import ClearSlotsUseCase, UpdateLiveParamUseCase
from midi_bridge import ZoomMidiBridge
from .ws.connection_manager import ConnectionManager

BASE_DIR = os.path.dirname(SRC_DIR)
EXPORT_DIR = os.environ.get("ZOOM_EXPORT_DIR", os.path.join(BASE_DIR, "patches"))
MIDI_CALL_TIMEOUT_SEC = 3.0

bridge = ZoomMidiBridge(export_dir=EXPORT_DIR)
ws_manager = ConnectionManager()
intent_router = IntentRouter(bridge)
clear_slots_uc = ClearSlotsUseCase(bridge)
update_live_param_uc = UpdateLiveParamUseCase(bridge)


async def run_midi(func, *args, timeout: float = MIDI_CALL_TIMEOUT_SEC):
    """Executa chamadas MIDI em thread dedicada com timeout explícito (nunca trava o event loop)."""
    try:
        return await asyncio.wait_for(asyncio.to_thread(func, *args), timeout=timeout)
    except asyncio.TimeoutError as exc:
        raise HTTPException(
            status_code=504,
            detail=f"Timeout ({timeout:.1f}s) na comunicação USB-MIDI com a Zoom G1X Four.",
        ) from exc
