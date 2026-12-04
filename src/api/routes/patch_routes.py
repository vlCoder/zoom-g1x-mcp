from typing import Any
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from application.use_cases.generate_tone import patch_config_to_frontend
from catalog import EFFECTS_CATALOG
from midi_bridge import parse_ptcf_binary
from validator import EffectSlotInput, PatchConfig
from ..dependencies import (
    bridge,
    clear_slots_uc,
    run_midi,
    update_live_param_uc,
    ws_manager,
)

router = APIRouter(prefix="/api", tags=["patches"])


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


@router.get("/patches")
async def list_saved_patches() -> list[dict[str, Any]]:
    """Lista os presets .zptc salvos localmente."""
    return await run_midi(bridge.list_saved_patches)


@router.get("/presets")
async def list_presets() -> list[dict[str, Any]]:
    """Retorna lista de slots 10..59 para o Preset Quick-Selector."""
    saved = await run_midi(bridge.list_saved_patches)
    names_by_slot: dict[int, str] = {item["slotNumber"]: item["name"] for item in saved}

    if bridge.is_connected():
        active = await run_midi(bridge.read_current_patch)
        if active:
            names_by_slot[active["slotNumber"]] = active["name"]

    return [
        {"slotNumber": slot, "name": names_by_slot.get(slot, "EMPTY     ")}
        for slot in range(10, 60)
    ]


@router.get("/patches/{slot_number}")
async def get_patch(slot_number: int) -> dict[str, Any]:
    """Carrega um slot (10..59) da Zoom G1X Four via 0x29/0x46 ou fallback .zptc local."""
    if not (10 <= slot_number <= 59):
        raise HTTPException(status_code=400, detail="Slot deve estar entre 10 e 59.")

    if bridge.is_connected():
        patch = await run_midi(bridge.read_current_patch, slot_number)
        if patch is None:
            patch = await run_midi(bridge.read_flash_patch, slot_number)
        if patch is not None:
            return patch

    for item in await run_midi(bridge.list_saved_patches):
        if item["slotNumber"] == slot_number:
            with open(item["path"], "rb") as f:
                return parse_ptcf_binary(f.read(), slot_number)

    return {
        "slotNumber": slot_number,
        "name": "EMPTY     ",
        "effects": [],
        "isDirty": False,
    }


@router.delete("/patches/{slot_number}")
async def delete_patch(slot_number: int) -> dict[str, Any]:
    """Limpa um slot gravável (10..59) na memória Flash gravando 'EMPTY     ' via 0x45."""
    try:
        res = await run_midi(clear_slots_uc.execute, [slot_number], timeout=5.0)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if bridge._active_slot == slot_number:
        await ws_manager.broadcast(
            {
                "type": "PATCH_UPDATED",
                "payload": {
                    "patch": {
                        "slotNumber": slot_number,
                        "name": "EMPTY     ",
                        "effects": [],
                        "isDirty": False,
                    }
                },
            }
        )
    return res


@router.post("/live-param")
async def post_live_param(body: LiveParamRequest) -> dict[str, Any]:
    """Envia atualização ao vivo SysEx 0x31 para a RAM ao girar knobs/switches no React."""
    res = await run_midi(
        update_live_param_uc.execute_param, body.slot_index, body.param_id, body.value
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
    return res


@router.post("/patches/flash")
async def save_patch_to_flash(payload: FrontendPatchPayload) -> dict[str, Any]:
    """Grava permanentemente o patch na memória Flash via SysEx 0x45."""
    try:
        config = _frontend_patch_to_config(payload)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    result = await run_midi(bridge.deploy_patch, config, False)
    frontend_patch = patch_config_to_frontend(config)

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


@router.post("/patches/{slot_number}/flash")
async def save_slot_patch_to_flash(
    slot_number: int, payload: FrontendPatchPayload
) -> dict[str, Any]:
    """Rota compatível com LivePedalboardGateway.saveToFlash(patch)."""
    payload.slotNumber = slot_number
    return await save_patch_to_flash(payload)
