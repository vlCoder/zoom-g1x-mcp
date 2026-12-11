import os
import sys
from unittest.mock import patch

import pytest

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_DIR = os.path.join(ROOT_DIR, "src")
for path in (ROOT_DIR, SRC_DIR):
    if path not in sys.path:
        sys.path.insert(0, path)

from application.intent_router import IntentRouter
from application.use_cases import (
    ClearSlotsUseCase,
    CopySlotUseCase,
    MoveSlotUseCase,
    RenameSlotUseCase,
    SwapSlotsUseCase,
)
from midi_bridge import ZoomMidiBridge, build_zptc_binary, decode_7bit, parse_ptcf_binary
from validator import EffectSlotInput, PatchConfig


def _make_raw_patch(slot: int, name: str, with_effects: bool = True) -> bytes:
    effects = (
        [
            EffectSlotInput(
                effect_id="ZNR",
                enabled=True,
                params={"DETCT": 0, "DEPTH": 100, "THRSH": 30, "DECAY": 0},
            ),
            EffectSlotInput(
                effect_id="TS_DRIVE",
                enabled=True,
                params={"GAIN": 8, "BOOST": 0, "TONE": 70, "VOL": 75},
            ),
        ]
        if with_effects
        else []
    )
    cfg = PatchConfig(slot=slot, name=name, effects=effects)
    return build_zptc_binary(cfg).ljust(760, b"\x00")


@pytest.fixture()
def memory_bridge(tmp_path):
    """Bridge com memória Flash simulada em dict validando cada pacote SysEx 0x45."""
    bridge = ZoomMidiBridge(export_dir=str(tmp_path))
    flash_mem: dict[int, bytes] = {
        12: _make_raw_patch(12, "BLINK 182 ", with_effects=True),
        17: _make_raw_patch(17, "OCEAN AVE ", with_effects=True),
    }
    writes: list[tuple[int, str, int]] = []

    def fake_write(slot: int, ptcf_bytes: bytes, select_after: bool = False) -> bool:
        pkt, _bank, _loc = bridge._build_flash_upload_packet(slot, ptcf_bytes)
        assert pkt[3] == 0x45 and len(pkt) == 886
        decoded = decode_7bit(pkt[12:881])
        parsed = parse_ptcf_binary(decoded, slot)
        flash_mem[slot] = decoded
        writes.append((slot, parsed["name"], len(parsed["effects"])))
        return True

    def fake_read(slot: int, timeout: float = 2.0) -> bytes | None:
        return flash_mem.get(slot)

    with (
        patch.object(bridge, "_write_raw_ptcf_to_slot", side_effect=fake_write),
        patch.object(bridge, "_read_raw_ptcf_from_slot", side_effect=fake_read),
        patch.object(bridge, "switch_to_slot", return_value=True),
        patch.object(bridge, "is_connected", return_value=True),
    ):
        yield bridge, flash_mem, writes


def test_clear_slots_single_and_range(memory_bridge):
    bridge, _mem, writes = memory_bridge
    uc = ClearSlotsUseCase(bridge)

    with patch.object(bridge, "switch_to_slot", return_value=True) as mock_switch:
        res_single = uc.execute([28])
        assert res_single["cleared_slots"] == [28]
        assert writes[-1] == (28, "EMPTY     ", 0)
        mock_switch.assert_called_with(28)

        writes.clear()
        mock_switch.reset_mock()
        res_range = uc.execute([10, 11, 12, 13, 14])
        assert res_range["cleared_slots"] == [10, 11, 12, 13, 14]
        assert writes == [(s, "EMPTY     ", 0) for s in range(10, 15)]
        # Confirma que nenhum byte de OCEAN AVE foi gravado e que Program Change foi disparado
        for s in range(10, 15):
            assert b"OCEAN AVE" not in _mem[s]
        mock_switch.assert_called_once_with(10)

    with pytest.raises(ValueError, match="fábrica"):
        uc.execute([5])


def test_copy_slot_use_case(memory_bridge):
    bridge, _mem, writes = memory_bridge
    uc = CopySlotUseCase(bridge)

    res = uc.execute(17, [10, 11])
    assert res["source_slot"] == 17
    assert res["target_slots"] == [10, 11]
    assert writes == [(10, "OCEAN AVE ", 2), (11, "OCEAN AVE ", 2)]


def test_move_slot_use_case(memory_bridge):
    bridge, _mem, writes = memory_bridge
    uc = MoveSlotUseCase(bridge)

    res = uc.execute(17, 20)
    assert res["source_slot"] == 17
    assert res["target_slot"] == 20
    assert writes == [(20, "OCEAN AVE ", 2), (17, "EMPTY     ", 0)]


def test_swap_slots_use_case(memory_bridge):
    bridge, _mem, writes = memory_bridge
    uc = SwapSlotsUseCase(bridge)

    res = uc.execute(12, 17)
    assert res["name_a"] == "BLINK 182"
    assert res["name_b"] == "OCEAN AVE"
    assert writes == [(17, "BLINK 182 ", 2), (12, "OCEAN AVE ", 2)]


def test_swap_slots_filled_and_empty_roundtrip(memory_bridge):
    """Regressão: permutar slot preenchido (TESTE QA) com slot EMPTY e vice-versa."""
    bridge, flash_mem, writes = memory_bridge
    flash_mem[10] = _make_raw_patch(10, "TESTE QA  ", with_effects=True)
    flash_mem[11] = _make_raw_patch(11, "EMPTY     ", with_effects=False)
    uc = SwapSlotsUseCase(bridge)

    # 1) Preenchido (10) <-> Vazio (11)
    res_1 = uc.execute(10, 11)
    assert res_1["name_a"] == "TESTE QA"
    assert res_1["name_b"] == "EMPTY"
    assert writes == [(11, "TESTE QA  ", 2), (10, "EMPTY     ", 0)]
    assert parse_ptcf_binary(flash_mem[10], 10)["name"] == "EMPTY     "
    assert len(parse_ptcf_binary(flash_mem[10], 10)["effects"]) == 0
    assert parse_ptcf_binary(flash_mem[11], 11)["name"] == "TESTE QA  "
    assert len(parse_ptcf_binary(flash_mem[11], 11)["effects"]) == 2

    # 2) Vice-versa: Vazio (10) <-> Preenchido (11)
    writes.clear()
    res_2 = uc.execute(10, 11)
    assert res_2["name_a"] == "EMPTY"
    assert res_2["name_b"] == "TESTE QA"
    assert writes == [(11, "EMPTY     ", 0), (10, "TESTE QA  ", 2)]
    assert parse_ptcf_binary(flash_mem[10], 10)["name"] == "TESTE QA  "
    assert len(parse_ptcf_binary(flash_mem[10], 10)["effects"]) == 2
    assert parse_ptcf_binary(flash_mem[11], 11)["name"] == "EMPTY     "
    assert len(parse_ptcf_binary(flash_mem[11], 11)["effects"]) == 0


def test_rename_slot_use_case(memory_bridge):
    bridge, _mem, writes = memory_bridge
    uc = RenameSlotUseCase(bridge)

    res = uc.execute(17, "siamese!")
    assert res["new_name"] == "SIAMESE!  "
    assert writes == [(17, "SIAMESE!  ", 2)]


def test_intent_router_crud_and_no_destructive_fallback(memory_bridge):
    bridge, _mem, writes = memory_bridge
    router = IntentRouter(bridge)

    # 1. Clear range 10..14
    r1 = router.route("apague os slots 10 ao 14")
    assert r1.status == "success"
    assert r1.operation == "clear"
    assert writes == [(s, "EMPTY     ", 0) for s in range(10, 15)]

    # 2. Copy slot 17 -> 12
    writes.clear()
    r2 = router.route("grave o que está no slot 17 no slot 12")
    assert r2.status == "success"
    assert r2.operation == "copy"
    assert writes == [(12, "OCEAN AVE ", 2)]

    # 3. Unknown command -> NEVER calls 0x45!
    writes.clear()
    r3 = router.route("comando aleatório qualquer sem sentido")
    assert r3.status == "unrecognized"
    assert r3.operation == "none"
    assert len(writes) == 0


def test_generate_tone_foo_fighters_and_unlisted_bands(memory_bridge):
    bridge, _mem, _writes = memory_bridge
    router = IntentRouter(bridge)

    # 1) Receita dedicada Foo Fighters / Monkey Wrench
    res_foo = router.route(
        "crie um timbre igual ao do Foo Fighters na música Monkey Wrench",
        active_slot=50,
    )
    assert res_foo.status == "success"
    assert res_foo.operation == "generate_tone"
    assert res_foo.updated_patch is not None
    assert res_foo.updated_patch["name"] == "MONKEY WRN"
    effect_ids = [e["effectId"] for e in res_foo.updated_patch["effects"]]
    assert effect_ids == ["ZNR", "TS_DRIVE", "RECTI_ORG", "MS4X12"]

    # 2) Banda inédita NÃO deve cair em OCEAN AVE
    res_custom = router.route(
        "crie um timbre estilo Arctic Monkeys indie rock",
        active_slot=51,
    )
    assert res_custom.status == "success"
    assert res_custom.updated_patch is not None
    assert res_custom.updated_patch["name"] != "OCEAN AVE "
    assert "ARCTIC" in res_custom.updated_patch["name"]


def test_src_api_entrypoint_compatibility():
    from src.api import app

    assert app.title == "zoom-g1x-mcp Live Studio API"
