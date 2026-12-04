from typing import Any
from midi_bridge import ZoomMidiBridge


class CopySlotUseCase:
    """Lê source_slot (0x29 se ativo, ou 0x46) e grava cópia exata via 0x45 nos destinos."""

    def __init__(self, bridge: ZoomMidiBridge) -> None:
        self._bridge = bridge

    def execute(self, source_slot: int, target_slots: list[int]) -> dict[str, Any]:
        return self._bridge.copy_flash_slot(source_slot, target_slots)
