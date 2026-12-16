import asyncio
import json
from typing import Any
from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field

from ..dependencies import (
    MIDI_CALL_TIMEOUT_SEC,
    bridge,
    intent_router,
    run_midi,
    update_live_param_uc,
    ws_manager,
)

router = APIRouter(tags=["ai-ws"])


class AiPromptRequest(BaseModel):
    prompt: str = Field(..., min_length=1)
    active_slot: int | None = Field(default=None, ge=10, le=59)
    slot: int | None = Field(default=None, ge=10, le=59)


@router.post("/api/ai/prompt")
async def run_ai_prompt(body: AiPromptRequest) -> dict[str, Any]:
    """Delega comandos em linguagem natural ao IntentRouter (CRUD de slots -> Timbre -> Orientação)."""
    requested_slot = body.active_slot if body.active_slot is not None else body.slot
    try:
        route_res = await run_midi(
            intent_router.route, body.prompt, requested_slot, timeout=30.0
        )
    except Exception as exc:
        await ws_manager.broadcast(
            {
                "type": "AI_LOG",
                "payload": {
                    "source": "SYSTEM",
                    "text": f"Erro ao processar comando: {exc}",
                    "activeSkill": None,
                    "isProcessing": False,
                },
            }
        )
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    if route_res.operation == "clear" and route_res.status == "success":
        for cleared_slot in route_res.affected_slots:
            await ws_manager.broadcast(
                {
                    "type": "FLASH_SAVED",
                    "payload": {"slotNumber": cleared_slot, "name": "EMPTY     "},
                }
            )
    elif route_res.operation == "generate_tone" and route_res.status == "success":
        for written_patch in route_res.payload.get("patches", []):
            await ws_manager.broadcast(
                {
                    "type": "FLASH_SAVED",
                    "payload": {
                        "slotNumber": written_patch["slotNumber"],
                        "name": written_patch["name"],
                    },
                }
            )

    if route_res.updated_patch is not None:
        await ws_manager.broadcast(
            {
                "type": "PATCH_UPDATED",
                "payload": {
                    "patch": route_res.updated_patch,
                    "updatedParamKeys": route_res.updated_param_keys or [],
                },
            }
        )
    elif bridge._active_slot in route_res.affected_slots:
        if route_res.operation == "clear":
            updated_patch = {
                "slotNumber": bridge._active_slot,
                "name": "EMPTY     ",
                "effects": [],
                "isDirty": False,
            }
        else:
            updated_patch = await run_midi(
                bridge.read_flash_patch, bridge._active_slot, timeout=5.0
            )
        if updated_patch is not None:
            await ws_manager.broadcast(
                {"type": "PATCH_UPDATED", "payload": {"patch": updated_patch}}
            )

    await ws_manager.broadcast(
        {
            "type": "AI_LOG",
            "payload": {
                "source": "SYSTEM" if route_res.status == "error" else "AI",
                "text": route_res.summary,
                "activeSkill": None,
                "isProcessing": False,
            },
        }
    )

    return {
        "status": route_res.status,
        "operation": route_res.operation,
        "summary": route_res.summary,
        "result": route_res.payload,
    }


@router.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket) -> None:
    await ws_manager.connect(websocket)
    try:
        connected = bridge.is_connected()
        await websocket.send_text(
            json.dumps(
                {
                    "type": "MIDI_STATUS",
                    "payload": {
                        "midiConnected": connected,
                        "wsConnected": True,
                        "message": "ZOOM G1X FOUR LIVE" if connected else "MIDI OFFLINE",
                    },
                }
            )
        )

        while True:
            raw_msg = await websocket.receive_text()
            try:
                msg = json.loads(raw_msg)
            except json.JSONDecodeError:
                continue

            msg_type = msg.get("type")
            payload = msg.get("payload") or {}

            if msg_type == "SET_PARAMETER":
                slot_idx = int(payload.get("slotIndex", 0))
                param_id = int(payload.get("paramId", 0))
                value = int(payload.get("value", 0))
                try:
                    await asyncio.wait_for(
                        asyncio.to_thread(
                            update_live_param_uc.execute_param, slot_idx, param_id, value
                        ),
                        timeout=MIDI_CALL_TIMEOUT_SEC,
                    )
                except asyncio.TimeoutError:
                    pass
            elif msg_type == "TOGGLE_BYPASS":
                slot_idx = int(payload.get("slotIndex", 0))
                bypassed = bool(payload.get("bypassed", False))
                try:
                    await asyncio.wait_for(
                        asyncio.to_thread(
                            update_live_param_uc.execute_bypass, slot_idx, bypassed
                        ),
                        timeout=MIDI_CALL_TIMEOUT_SEC,
                    )
                except asyncio.TimeoutError:
                    pass
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
    except Exception:
        ws_manager.disconnect(websocket)
