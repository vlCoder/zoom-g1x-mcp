import os
import sys
import json
from typing import List, Dict, Any

# Garante que imports irmãos (catalog, validator, midi_bridge) funcionem quando chamado pelo Antigravity
CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
if CURRENT_DIR not in sys.path:
    sys.path.insert(0, CURRENT_DIR)

try:
    from mcp.server.mcpserver import MCPServer
except ImportError:
    from mcp.server.fastmcp import FastMCP as MCPServer
from catalog import EFFECTS_CATALOG
from validator import PatchConfig, EffectSlotInput
from midi_bridge import ZoomMidiBridge

# Inicializa o servidor MCP
mcp = MCPServer("zoom-g1x-four")

# Define pasta de exportação com caminho absoluto para evitar erro quando o MCP rodar de outro diretório
BASE_DIR = os.path.dirname(CURRENT_DIR)
EXPORT_DIR = os.environ.get("ZOOM_EXPORT_DIR", os.path.join(BASE_DIR, "patches"))
bridge = ZoomMidiBridge(export_dir=EXPORT_DIR)


@mcp.resource("zoom://hardware/status")
def get_hardware_status() -> str:
    """Verifica se a Zoom G1X Four está conectada via USB-MIDI no Windows."""
    connected = bridge.is_connected()
    return json.dumps(
        {
            "device": "Zoom G1X Four",
            "connected": connected,
            "mode": "LIVE_USB_MIDI" if connected else "OFFLINE_ZPTC_EXPORT",
            "export_dir": EXPORT_DIR,
        },
        indent=2,
    )


@mcp.resource("zoom://catalog/effects")
def get_effects_catalog() -> str:
    """Retorna o catálogo de efeitos suportados, seus parâmetros válidos e custo de DSP."""
    serialized = {k: v.model_dump() for k, v in EFFECTS_CATALOG.items()}
    return json.dumps(serialized, indent=2)


@mcp.tool()
def apply_patch(
    slot: int,
    name: str,
    effects: List[Dict[str, Any]],
    dry_run: bool = False,
) -> str:
    """
    Cria, valida e envia um patch completo de até 5 efeitos para a Zoom G1X Four.

    Args:
        slot: Número do slot no visor da pedaleira (10 a 59). Use slots 50-59 para testes seguros.
        name: Nome curto do timbre no visor LCD (máximo 10 caracteres).
        effects: Lista ordenada de até 5 objetos no formato:
                 {"effect_id": "RECTI_ORG", "enabled": True, "params": {"GAIN": 60, "MID": 70}}
        dry_run: Se True, apenas valida e salva o arquivo .zptc sem enviar via USB.
    """
    try:
        parsed_effects = [EffectSlotInput(**item) for item in effects]
        patch = PatchConfig(slot=slot, name=name, effects=parsed_effects)
        result = bridge.deploy_patch(patch, dry_run=dry_run)
        return json.dumps(result, indent=2)
    except Exception as exc:
        # Retorna erro semântico para que o agente possa corrigir os parâmetros sozinho
        return json.dumps({"status": "error", "message": str(exc)}, indent=2)


@mcp.tool()
def switch_slot(slot: int) -> str:
    """Muda imediatamente o patch ativo na Zoom G1X Four para o slot informado no visor (10 a 59)."""
    if not (10 <= slot <= 59):
        return json.dumps(
            {"status": "error", "message": "Slot deve estar entre 10 e 59 (numeração do visor da G1X Four)."}
        )

    ok = bridge.switch_to_slot(slot)
    return json.dumps(
        {
            "status": "success" if ok else "offline",
            "active_slot": slot,
            "sent_to_hardware": ok,
        },
        indent=2,
    )


if __name__ == "__main__":
    # Roda o servidor MCP via transporte padrão stdio (usado pelo Antigravity)
    mcp.run(transport="stdio")