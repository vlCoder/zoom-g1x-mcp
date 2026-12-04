from typing import Any
from midi_bridge import ZoomMidiBridge


class ClearSlotsUseCase:
    """Grava patch vazio ('EMPTY     ', 0 efeitos) na Flash dos slots válidos (10..59)."""

    def __init__(self, bridge: ZoomMidiBridge) -> None:
        self._bridge = bridge

    def execute(self, slots: list[int]) -> dict[str, Any]:
        return self._bridge.clear_flash_slots(slots)
