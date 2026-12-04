from typing import Any
from fastapi import APIRouter
from catalog import EFFECTS_CATALOG
from ..dependencies import bridge, run_midi

router = APIRouter(prefix="/api", tags=["status"])


@router.get("/status")
async def get_status() -> dict[str, Any]:
    """Status USB-MIDI, firmware, slot ativo e leitura SysEx 0x29 dos 5 slots atuais."""
    return await run_midi(bridge.get_device_status)


@router.get("/catalog")
async def get_catalog() -> dict[str, Any]:
    """Catálogo calibrado de efeitos (IDs firmware 2.00, DSP e índices EDTB)."""
    return {k: v.model_dump() for k, v in EFFECTS_CATALOG.items()}
