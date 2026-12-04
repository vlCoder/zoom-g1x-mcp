from typing import Any
from midi_bridge import ZoomMidiBridge


class SwapSlotsUseCase:
    """Lê dois slots válidos (10..59) e grava um no lugar do outro via 0x45."""

    def __init__(self, bridge: ZoomMidiBridge) -> None:
        self._bridge = bridge

    def execute(self, slot_a: int, slot_b: int) -> dict[str, Any]:
        return self._bridge.swap_flash_slots(slot_a, slot_b)
