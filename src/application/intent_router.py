from dataclasses import dataclass
import re
from typing import Any
from midi_bridge import ZoomMidiBridge
from .use_cases.clear_slots import ClearSlotsUseCase
from .use_cases.copy_slot import CopySlotUseCase
from .use_cases.generate_tone import GenerateToneUseCase
from .use_cases.move_slot import MoveSlotUseCase
from .use_cases.rename_slot import RenameSlotUseCase
from .use_cases.swap_slots import SwapSlotsUseCase

HELP_MESSAGE = (
    "Comando não reconhecido — nenhuma alteração foi gravada na Zoom G1X Four. "
    "Comandos disponíveis: apagar/limpar (ex.: 'apague os slots 10 ao 14'), "
    "copiar (ex.: 'copie o slot 17 para o 12'), mover ('mova o slot 17 para o 20'), "
    "trocar ('troque o slot 12 com o 17'), renomear ('renomeie o slot 17 para BLINK 182') "
    "ou criar timbre (ex.: 'crie um timbre estilo Smashing Pumpkins Siamese Dream')."
)


@dataclass
class IntentRouteResult:
    status: str  # "success" | "unrecognized" | "error"
    operation: str
    summary: str
    payload: dict[str, Any]
    affected_slots: list[int]
    updated_patch: dict[str, Any] | None = None
    updated_param_keys: list[str] | None = None


def extract_slot_numbers(text: str) -> list[int]:
    """Extrai números de slots e expande intervalos como '10 ao 14', '10 a 14', '12-15'."""
    slots: list[int] = []
    consumed_spans: list[tuple[int, int]] = []

    for m in re.finditer(r"\b(\d{1,2})\s*(?:-|ao|até|ate|a)\s*(\d{1,2})\b", text, re.IGNORECASE):
        start, end = int(m.group(1)), int(m.group(2))
        step = 1 if start <= end else -1
        slots.extend(range(start, end + step, step))
        consumed_spans.append(m.span())

    for m in re.finditer(r"\b(\d{1,2})\b", text):
        if any(s <= m.start() and m.end() <= e for s, e in consumed_spans):
            continue
        slots.append(int(m.group(1)))

    return list(dict.fromkeys(slots))


def parse_slot_management_intent(prompt: str) -> tuple[str, dict[str, Any]] | None:
    """
    Prioridade 1 — Roteador de gerenciamento de slots/memória (sem depender de skill).
    """
    stripped = prompt.strip()
    lower = stripped.lower()

    rename_match = re.search(
        r"(?:renomei[ae]|renomear|mude\s+o\s+nome\s+d[eo]|rename)\s+(?:o\s+)?(?:slot\s+)?(\d{1,2})\s+(?:para|como|to)\s+[\"']?(.+?)[\"']?\s*$",
        stripped,
        re.IGNORECASE,
    )
    if rename_match:
        return (
            "rename",
            {"slot": int(rename_match.group(1)), "new_name": rename_match.group(2).strip()},
        )

    if re.search(r"\b(troque|trocar|inverta|inverter|swap)\b", lower):
        nums = extract_slot_numbers(lower)
        if len(nums) >= 2:
            return ("swap", {"slot_a": nums[0], "slot_b": nums[1]})

    if re.search(r"\b(mova|mover|move)\b", lower):
        nums = extract_slot_numbers(lower)
        if len(nums) >= 2:
            return ("move", {"source_slot": nums[0], "target_slot": nums[1]})

    if re.search(
        r"\b(copie|copiar|duplique|duplicar|copy)\b|(?:grave|grava|salvar|salve|coloque|bote)\s+(?:o\s+que\s+(?:está|esta)\s+no\s+)?slot",
        lower,
    ):
        nums = extract_slot_numbers(lower)
        if len(nums) >= 2:
            return ("copy", {"source_slot": nums[0], "target_slots": nums[1:]})

    if re.search(r"\b(apague|apagar|limpe|limpar|zere|zerar|delete|clear|esvazie|esvaziar)\b", lower):
        nums = extract_slot_numbers(lower)
        if nums:
            return ("clear", {"slots": nums})

    return None


class IntentRouter:
    """
    Orquestra comandos em linguagem natural:
      1. CRUD de Slots (Prioridade 1)
      2. Engenharia de Timbre (Prioridade 2 — apenas com menção explícita)
      3. Sem fallback destrutivo (comandos desconhecidos nunca gravam na Flash).
    """

    def __init__(self, bridge: ZoomMidiBridge) -> None:
        self._bridge = bridge
        self._clear_uc = ClearSlotsUseCase(bridge)
        self._copy_uc = CopySlotUseCase(bridge)
        self._move_uc = MoveSlotUseCase(bridge)
        self._swap_uc = SwapSlotsUseCase(bridge)
        self._rename_uc = RenameSlotUseCase(bridge)
        self._tone_uc = GenerateToneUseCase(bridge)

    def route(self, prompt: str, active_slot: int | None = None) -> IntentRouteResult:
        target_slot = active_slot if active_slot is not None else self._bridge._active_slot

        slot_intent = parse_slot_management_intent(prompt)
        if slot_intent is not None:
            op, args = slot_intent
            try:
                if op == "clear":
                    res = self._clear_uc.execute(args["slots"])
                    slots = res["cleared_slots"]
                    return IntentRouteResult(
                        status="success",
                        operation="clear",
                        summary=f"Slots {slots} apagados (EMPTY) na memória Flash via SysEx 0x45.",
                        payload=res,
                        affected_slots=slots,
                    )
                if op == "copy":
                    res = self._copy_uc.execute(args["source_slot"], args["target_slots"])
                    return IntentRouteResult(
                        status="success",
                        operation="copy",
                        summary=(
                            f"Slot {res['source_slot']} ('{res['patch_name']}') copiado para "
                            f"slot(s) {res['target_slots']} na Flash via SysEx 0x45."
                        ),
                        payload=res,
                        affected_slots=res["target_slots"],
                    )
                if op == "move":
                    res = self._move_uc.execute(args["source_slot"], args["target_slot"])
                    return IntentRouteResult(
                        status="success",
                        operation="move",
                        summary=(
                            f"Slot {res['source_slot']} ('{res['patch_name']}') movido para o "
                            f"slot {res['target_slot']} (origem limpa)."
                        ),
                        payload=res,
                        affected_slots=[res["source_slot"], res["target_slot"]],
                    )
                if op == "swap":
                    res = self._swap_uc.execute(args["slot_a"], args["slot_b"])
                    return IntentRouteResult(
                        status="success",
                        operation="swap",
                        summary=(
                            f"Slots {res['slot_a']} ('{res['name_a']}') e {res['slot_b']} "
                            f"('{res['name_b']}') trocados com sucesso na Flash."
                        ),
                        payload=res,
                        affected_slots=[res["slot_a"], res["slot_b"]],
                    )
                # rename
                res = self._rename_uc.execute(args["slot"], args["new_name"])
                return IntentRouteResult(
                    status="success",
                    operation="rename",
                    summary=f"Slot {res['slot']} renomeado para '{res['new_name'].strip()}' na Flash.",
                    payload=res,
                    affected_slots=[res["slot"]],
                )
            except ValueError as exc:
                return IntentRouteResult(
                    status="error",
                    operation=op,
                    summary=str(exc),
                    payload={"status": "error", "message": str(exc)},
                    affected_slots=[],
                )

        # Prioridade 2: Engenharia de Timbre (somente se explícito)
        try:
            tone_res = self._tone_uc.execute(prompt, target_slot)
        except ValueError as exc:
            return IntentRouteResult(
                status="error",
                operation="generate_tone",
                summary=str(exc),
                payload={"status": "error", "message": str(exc)},
                affected_slots=[],
            )
        if tone_res is not None:
            return IntentRouteResult(
                status="success",
                operation="generate_tone",
                summary=tone_res["summary"],
                payload=tone_res,
                affected_slots=tone_res.get("affected_slots", [target_slot]),
                updated_patch=tone_res["patch"],
                updated_param_keys=tone_res["updatedParamKeys"],
            )

        # Sem fallback destrutivo
        return IntentRouteResult(
            status="unrecognized",
            operation="none",
            summary=HELP_MESSAGE,
            payload={"status": "unrecognized", "summary": HELP_MESSAGE},
            affected_slots=[],
        )
