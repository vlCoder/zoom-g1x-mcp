import asyncio
import json
import os
import sys
from typing import Any

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

# Garante imports irmãos independentemente do diretório de execução (raiz ou src/)
CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
if CURRENT_DIR not in sys.path:
    sys.path.insert(0, CURRENT_DIR)

from catalog import EFFECTS_CATALOG
from midi_bridge import ZoomMidiBridge, parse_ptcf_binary
from validator import EffectSlotInput, PatchConfig

BASE_DIR = os.path.dirname(CURRENT_DIR)
EXPORT_DIR = os.environ.get("ZOOM_EXPORT_DIR", os.path.join(BASE_DIR, "patches"))
MIDI_CALL_TIMEOUT_SEC = 3.0
bridge = ZoomMidiBridge(export_dir=EXPORT_DIR)


async def _run_midi(func, *args, timeout: float = MIDI_CALL_TIMEOUT_SEC):
    """Executa chamadas MIDI em thread dedicada com timeout explícito (nunca trava o event loop)."""
    try:
        return await asyncio.wait_for(asyncio.to_thread(func, *args), timeout=timeout)
    except asyncio.TimeoutError as exc:
        raise HTTPException(
            status_code=504,
            detail=f"Timeout ({timeout:.1f}s) na comunicação USB-MIDI com a Zoom G1X Four.",
        ) from exc

app = FastAPI(
    title="zoom-g1x-mcp Live Studio API",
    version="1.0.0",
    description="Camada de serviços FastAPI + WebSocket para controle ao vivo da Zoom G1X Four.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ConnectionManager:
    """Gerencia clientes WebSocket conectados em /ws para broadcast em tempo real."""

    def __init__(self) -> None:
        self._connections: set[WebSocket] = set()

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self._connections.add(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        self._connections.discard(websocket)

    async def broadcast(self, event: dict[str, Any]) -> None:
        stale: list[WebSocket] = []
        payload = json.dumps(event)
        for ws in list(self._connections):
            try:
                await ws.send_text(payload)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self._connections.discard(ws)


ws_manager = ConnectionManager()


# ---------------------------------------------------------------------------
# Schemas Pydantic de entrada
# ---------------------------------------------------------------------------


class LiveParamRequest(BaseModel):
    slot_index: int = Field(..., ge=0, le=4, alias="slotIndex")
    param_id: int = Field(..., ge=0, le=7, alias="paramId")
    value: int = Field(..., ge=0, le=3000)

    model_config = {"populate_by_name": True}


class FrontendParamPayload(BaseModel):
    id: str
    name: str
    value: int
    min: int = 0
    max: int = 100
    defaultValue: int = 0


class FrontendEffectSlotPayload(BaseModel):
    slotIndex: int = Field(..., ge=0, le=4)
    effectId: str
    name: str | None = None
    category: str | None = None
    bypassed: bool = False
    dspCost: int | None = None
    parameters: list[FrontendParamPayload] = Field(default_factory=list)


class FrontendPatchPayload(BaseModel):
    slotNumber: int = Field(..., ge=10, le=59)
    name: str = Field(..., min_length=1, max_length=10)
    effects: list[FrontendEffectSlotPayload] = Field(default_factory=list, max_length=5)
    isDirty: bool | None = None


class AiPromptRequest(BaseModel):
    prompt: str = Field(..., min_length=1)
    slot: int | None = Field(default=None, ge=10, le=59)


# ---------------------------------------------------------------------------
# Helpers de conversão e receitas do guitar-tone-engineer
# ---------------------------------------------------------------------------


def _frontend_patch_to_config(payload: FrontendPatchPayload) -> PatchConfig:
    effect_inputs: list[EffectSlotInput] = []
    for eff in payload.effects:
        if eff.effectId not in EFFECTS_CATALOG:
            raise ValueError(
                f"Efeito '{eff.effectId}' não cadastrado em EFFECTS_CATALOG. "
                f"Disponíveis: {', '.join(EFFECTS_CATALOG.keys())}"
            )
        spec = EFFECTS_CATALOG[eff.effectId]
        valid_names = {p.name for p in spec.params}
        params_map = {p.name: p.value for p in eff.parameters if p.name in valid_names}
        effect_inputs.append(
            EffectSlotInput(
                effect_id=eff.effectId,
                enabled=not eff.bypassed,
                params=params_map,
            )
        )
    return PatchConfig(slot=payload.slotNumber, name=payload.name, effects=effect_inputs)


def _patch_config_to_frontend(config: PatchConfig) -> dict[str, Any]:
    effects_out: list[dict[str, Any]] = []
    for idx, eff in enumerate(config.effects):
        spec = EFFECTS_CATALOG[eff.effect_id]
        effects_out.append(
            {
                "slotIndex": idx,
                "effectId": spec.id,
                "name": spec.zoom_name,
                "category": spec.category,
                "bypassed": not eff.enabled,
                "dspCost": spec.dsp_cost,
                "parameters": [
                    {
                        "id": str(p.index),
                        "name": p.name,
                        "value": eff.params[p.name],
                        "min": p.min_val,
                        "max": p.max_val,
                        "defaultValue": p.default,
                    }
                    for p in spec.params
                ],
            }
        )
    return {
        "slotNumber": config.slot,
        "name": config.name,
        "effects": effects_out,
        "isDirty": False,
    }


def _synthesize_tone_from_prompt(prompt: str, slot: int) -> tuple[PatchConfig, str, list[str]]:
    """
    Aplica as receitas calibradas da skill guitar-tone-engineer (1990-2010) respeitando
    unity gain seguro (VOL 70-85), MS4X12 obrigatório e controle de graves no falante de 8".
    """
    text = prompt.lower()

    if any(k in text for k in ("siamese", "pumpkins", "muff", "fuzz")):
        cfg = PatchConfig(
            slot=slot,
            name="SIAMESE DR",
            effects=[
                EffectSlotInput(effect_id="ZNR", enabled=True, params={"DETCT": 0, "DEPTH": 100, "THRSH": 35, "DECAY": 0}),
                EffectSlotInput(effect_id="NYC_MUFF", enabled=True, params={"SUSTAIN": 82, "TONE": 56, "BAL": 100, "VOL": 78}),
                EffectSlotInput(effect_id="MS_800", enabled=True, params={"INPUT": 1, "BASS": 50, "MID": 74, "TREBLE": 62, "PRES": 55, "GAIN": 52, "VOL": 78}),
                EffectSlotInput(effect_id="MS4X12", enabled=True, params={"MIC": 1, "D57_D421": 50, "HI": 55, "LO": 52}),
            ],
        )
        return (
            cfg,
            "Timbre Siamese Dream aplicado: NYC_MUFF empurrando MS_800 com MID 74 e unity gain seguro (VOL 78).",
            ["1-0", "1-1", "1-3", "2-2", "2-5", "2-6"],
        )

    if any(k in text for k in ("deftones", "linkin", "limp", "bizkit", "soad", "system", "bmth", "bring me", "nu-metal", "numetal", "drop c")):
        cfg = PatchConfig(
            slot=slot,
            name="NU METAL  ",
            effects=[
                EffectSlotInput(effect_id="ZNR", enabled=True, params={"DETCT": 0, "DEPTH": 100, "THRSH": 40, "DECAY": 0}),
                EffectSlotInput(effect_id="TS_DRIVE", enabled=True, params={"GAIN": 5, "BOOST": 0, "TONE": 72, "VOL": 80}),
                EffectSlotInput(effect_id="RECTI_ORG", enabled=True, params={"MODE": 1, "BASS": 44, "MID": 62, "TREBLE": 72, "PRES": 60, "GAIN": 78, "VOL": 78}),
                EffectSlotInput(effect_id="MS4X12", enabled=True, params={"MIC": 1, "D57_D421": 45, "HI": 60, "LO": 46}),
                EffectSlotInput(effect_id="CHORUS", enabled=False, params={"DEPTH": 38, "RATE": 22, "TONE": 5, "MIX": 35}),
            ],
        )
        return (
            cfg,
            "Timbre Nu-Metal 2000s aplicado: ZNR firme + TS_DRIVE enxugando subgraves + RECTI_ORG (GAIN 78, BASS 44) + CHORUS em standby.",
            ["1-2", "1-3", "2-1", "2-5", "2-6"],
        )

    if any(k in text for k in ("emo", "sunny day", "sdre", "samiam", "post-hardcore")):
        cfg = PatchConfig(
            slot=slot,
            name="SDRE EMO  ",
            effects=[
                EffectSlotInput(effect_id="ZNR", enabled=True, params={"DETCT": 0, "DEPTH": 100, "THRSH": 25, "DECAY": 0}),
                EffectSlotInput(effect_id="TS_DRIVE", enabled=True, params={"GAIN": 12, "BOOST": 0, "TONE": 64, "VOL": 75}),
                EffectSlotInput(effect_id="MS_800", enabled=True, params={"INPUT": 1, "BASS": 50, "MID": 74, "TREBLE": 68, "PRES": 56, "GAIN": 54, "VOL": 78}),
                EffectSlotInput(effect_id="MS4X12", enabled=True, params={"MIC": 1, "D57_D421": 50, "HI": 56, "LO": 50}),
                EffectSlotInput(effect_id="ANALOG_DELAY", enabled=True, params={"TIME": 320, "F_B": 30, "MIX": 24, "TAIL": 1}),
            ],
        )
        return (
            cfg,
            "Timbre Emo 90s / Post-Hardcore aplicado: MS_800 articulado (GAIN 54, MID 74) + ANALOG_DELAY sutil.",
            ["1-0", "2-2", "2-5", "4-0", "4-2"],
        )

    if any(k in text for k in ("pearl jam", "silverchair", "grunge")):
        cfg = PatchConfig(
            slot=slot,
            name="GRUNGE 90S",
            effects=[
                EffectSlotInput(effect_id="ZNR", enabled=True, params={"DETCT": 0, "DEPTH": 100, "THRSH": 28, "DECAY": 0}),
                EffectSlotInput(effect_id="TS_DRIVE", enabled=True, params={"GAIN": 16, "BOOST": 0, "TONE": 62, "VOL": 75}),
                EffectSlotInput(effect_id="MS_800", enabled=True, params={"INPUT": 1, "BASS": 50, "MID": 76, "TREBLE": 62, "PRES": 54, "GAIN": 60, "VOL": 78}),
                EffectSlotInput(effect_id="MS4X12", enabled=True, params={"MIC": 1, "D57_D421": 52, "HI": 55, "LO": 52}),
            ],
        )
        return (
            cfg,
            "Timbre Grunge Orgânico 90s aplicado: TS_DRIVE + MS_800 com médios em 76 e MS4X12 equilibrado.",
            ["1-0", "2-2", "2-5", "2-6"],
        )

    # Default: Pop Punk / Drop D (Yellowcard / Blink-182 / Face to Face)
    cfg = PatchConfig(
        slot=slot,
        name="OCEAN AVE ",
        effects=[
            EffectSlotInput(effect_id="ZNR", enabled=True, params={"DETCT": 0, "DEPTH": 100, "THRSH": 30, "DECAY": 0}),
            EffectSlotInput(effect_id="TS_DRIVE", enabled=True, params={"GAIN": 8, "BOOST": 0, "TONE": 70, "VOL": 75}),
            EffectSlotInput(effect_id="RECTI_ORG", enabled=True, params={"MODE": 1, "BASS": 45, "MID": 72, "TREBLE": 70, "PRES": 58, "GAIN": 65, "VOL": 78}),
            EffectSlotInput(effect_id="MS4X12", enabled=True, params={"MIC": 1, "D57_D421": 45, "HI": 58, "LO": 50}),
        ],
    )
    return (
        cfg,
        "Timbre Pop Punk Drop D aplicado: TS_DRIVE (clean boost) + RECTI_ORG (BASS 45, MID 72, GAIN 65, VOL 78) + MS4X12.",
        ["1-2", "2-1", "2-2", "2-5", "2-6"],
    )


# ---------------------------------------------------------------------------
# Endpoints REST
# ---------------------------------------------------------------------------


@app.get("/api/status")
async def get_status() -> dict[str, Any]:
    """Status USB-MIDI, firmware, slot ativo e leitura SysEx 0x29 dos 5 slots atuais."""
    return await _run_midi(bridge.get_device_status)


@app.get("/api/catalog")
async def get_catalog() -> dict[str, Any]:
    """Catálogo calibrado de efeitos (IDs firmware 2.00, DSP e índices EDTB)."""
    return {k: v.model_dump() for k, v in EFFECTS_CATALOG.items()}


@app.get("/api/patches")
async def list_saved_patches() -> list[dict[str, Any]]:
    """Lista os presets .zptc salvos localmente."""
    return await _run_midi(bridge.list_saved_patches)


@app.get("/api/presets")
async def list_presets() -> list[dict[str, Any]]:
    """Retorna lista de slots 10..59 para o Preset Quick-Selector do LivePedalboardGateway."""
    saved = await _run_midi(bridge.list_saved_patches)
    names_by_slot: dict[int, str] = {item["slotNumber"]: item["name"] for item in saved}

    if bridge.is_connected():
        active = await _run_midi(bridge.read_current_patch)
        if active:
            names_by_slot[active["slotNumber"]] = active["name"]

    return [
        {
            "slotNumber": slot,
            "name": names_by_slot.get(slot, "EMPTY     "),
        }
        for slot in range(10, 60)
    ]


@app.get("/api/patches/{slot_number}")
async def get_patch(slot_number: int) -> dict[str, Any]:
    """Carrega um slot (10..59) da Zoom G1X Four via 0x29/0x46 ou fallback .zptc local."""
    if not (10 <= slot_number <= 59):
        raise HTTPException(status_code=400, detail="Slot deve estar entre 10 e 59.")

    if bridge.is_connected():
        patch = await _run_midi(bridge.read_current_patch, slot_number)
        if patch is None:
            patch = await _run_midi(bridge.read_flash_patch, slot_number)
        if patch is not None:
            return patch

    # Fallback para arquivo .zptc salvo localmente
    for item in await _run_midi(bridge.list_saved_patches):
        if item["slotNumber"] == slot_number:
            with open(item["path"], "rb") as f:
                return parse_ptcf_binary(f.read(), slot_number)

    return {
        "slotNumber": slot_number,
        "name": "EMPTY     ",
        "effects": [],
        "isDirty": False,
    }


@app.post("/api/live-param")
async def post_live_param(body: LiveParamRequest) -> dict[str, Any]:
    """Envia atualização ao vivo SysEx 0x31 para a RAM ao girar knobs/switches no React."""
    sent = await _run_midi(
        bridge.set_live_parameter, body.slot_index, body.param_id, body.value
    )
    await ws_manager.broadcast(
        {
            "type": "PARAMETER_CHANGED",
            "payload": {
                "slotIndex": body.slot_index,
                "paramId": body.param_id,
                "value": body.value,
                "fromAi": False,
            },
        }
    )
    return {
        "status": "ok" if sent else "offline",
        "sent_to_hardware": sent,
        "slotIndex": body.slot_index,
        "paramId": body.param_id,
        "value": body.value,
    }


@app.post("/api/patches/flash")
async def save_patch_to_flash(payload: FrontendPatchPayload) -> dict[str, Any]:
    """Grava permanentemente o patch na memória Flash via SysEx 0x45."""
    try:
        config = _frontend_patch_to_config(payload)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    result = await _run_midi(bridge.deploy_patch, config, False)
    frontend_patch = _patch_config_to_frontend(config)

    await ws_manager.broadcast(
        {
            "type": "FLASH_SAVED",
            "payload": {"slotNumber": config.slot, "name": config.name},
        }
    )
    await ws_manager.broadcast(
        {
            "type": "PATCH_UPDATED",
            "payload": {"patch": frontend_patch},
        }
    )
    return result


@app.post("/api/patches/{slot_number}/flash")
async def save_slot_patch_to_flash(
    slot_number: int, payload: FrontendPatchPayload
) -> dict[str, Any]:
    """Rota compatível com LivePedalboardGateway.saveToFlash(patch)."""
    payload.slotNumber = slot_number
    return await save_patch_to_flash(payload)


@app.post("/api/ai/prompt")
async def run_ai_prompt(body: AiPromptRequest) -> dict[str, Any]:
    """
    Hook do AiMcpAssistant: aplica receitas da skill guitar-tone-engineer,
    grava na Zoom G1X Four via 0x45 e sincroniza em tempo real via WebSocket /ws.
    """
    target_slot = body.slot if body.slot is not None else bridge._active_slot

    await ws_manager.broadcast(
        {
            "type": "AI_LOG",
            "payload": {
                "source": "SYSTEM",
                "text": "Carregando skill guitar-tone-engineer (Epiphone LP + Borne Strike 30)...",
                "activeSkill": "guitar-tone-engineer",
                "isProcessing": True,
            },
        }
    )

    try:
        config, summary, highlight_keys = _synthesize_tone_from_prompt(
            body.prompt, target_slot
        )
        deploy_result = await _run_midi(bridge.deploy_patch, config, False)
        frontend_patch = _patch_config_to_frontend(config)

        await ws_manager.broadcast(
            {
                "type": "PATCH_UPDATED",
                "payload": {
                    "patch": frontend_patch,
                    "updatedParamKeys": highlight_keys,
                },
            }
        )
        await ws_manager.broadcast(
            {
                "type": "AI_LOG",
                "payload": {
                    "source": "AI",
                    "text": summary,
                    "activeSkill": None,
                    "isProcessing": False,
                },
            }
        )
        return {
            "status": "success",
            "patch": frontend_patch,
            "deploy": deploy_result,
            "summary": summary,
        }
    except Exception as exc:
        await ws_manager.broadcast(
            {
                "type": "AI_LOG",
                "payload": {
                    "source": "SYSTEM",
                    "text": f"Erro ao sintetizar timbre: {exc}",
                    "activeSkill": None,
                    "isProcessing": False,
                },
            }
        )
        raise HTTPException(status_code=500, detail=str(exc)) from exc


# ---------------------------------------------------------------------------
# WebSocket /ws
# ---------------------------------------------------------------------------


@app.websocket("/ws")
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
                        asyncio.to_thread(bridge.set_live_parameter, slot_idx, param_id, value),
                        timeout=MIDI_CALL_TIMEOUT_SEC,
                    )
                except asyncio.TimeoutError:
                    pass
            elif msg_type == "TOGGLE_BYPASS":
                slot_idx = int(payload.get("slotIndex", 0))
                bypassed = bool(payload.get("bypassed", False))
                try:
                    await asyncio.wait_for(
                        asyncio.to_thread(bridge.set_live_bypass, slot_idx, bypassed),
                        timeout=MIDI_CALL_TIMEOUT_SEC,
                    )
                except asyncio.TimeoutError:
                    pass
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
    except Exception:
        ws_manager.disconnect(websocket)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8000)
