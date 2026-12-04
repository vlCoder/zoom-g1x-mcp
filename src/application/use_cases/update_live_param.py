from typing import Any
from midi_bridge import ZoomMidiBridge


class UpdateLiveParamUseCase:
    """Envia alteração de knob ou bypass em tempo real na RAM via SysEx 0x31."""

    def __init__(self, bridge: ZoomMidiBridge) -> None:
        self._bridge = bridge

    def execute_param(self, slot_index: int, param_id: int, value: int) -> dict[str, Any]:
        sent = self._bridge.set_live_parameter(slot_index, param_id, value)
        return {
            "status": "ok" if sent else "offline",
            "sent_to_hardware": sent,
            "slotIndex": slot_index,
            "paramId": param_id,
            "value": value,
        }

    def execute_bypass(self, slot_index: int, bypassed: bool) -> dict[str, Any]:
        sent = self._bridge.set_live_bypass(slot_index, bypassed)
        return {
            "status": "ok" if sent else "offline",
            "sent_to_hardware": sent,
            "slotIndex": slot_index,
            "bypassed": bypassed,
        }
