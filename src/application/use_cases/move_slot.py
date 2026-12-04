from typing import Any
from midi_bridge import ZoomMidiBridge


class MoveSlotUseCase:
    """Copia source_slot para target_slot e limpa source_slot ('EMPTY     ')."""

    def __init__(self, bridge: ZoomMidiBridge) -> None:
        self._bridge = bridge

    def execute(self, source_slot: int, target_slot: int) -> dict[str, Any]:
        return self._bridge.move_flash_slot(source_slot, target_slot)
