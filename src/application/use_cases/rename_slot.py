from typing import Any
from midi_bridge import ZoomMidiBridge


class RenameSlotUseCase:
    """Normaliza o nome (uppercase, ASCII válido, 10 chars) e regrava o slot via 0x45."""

    def __init__(self, bridge: ZoomMidiBridge) -> None:
        self._bridge = bridge

    def execute(self, slot: int, new_name: str) -> dict[str, Any]:
        return self._bridge.rename_flash_slot(slot, new_name)
