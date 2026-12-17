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


def test_generate_tone_with_mocked_llm_and_clamping(memory_bridge):
    from application.use_cases.generate_tone import GenerateToneUseCase, load_skill_instructions

    bridge, _mem, writes = memory_bridge
    skill_text = load_skill_instructions()
    assert "MS4X12" in skill_text
    assert "Metodologia" in skill_text

    # 1) Clean com chorus via LLM mockado
    def fake_clean_llm(prompt: str, skill: str) -> dict:
        assert "clean" in prompt.lower()
        assert len(skill) > 100
        return {
            "patch_name": "blink cln!",
            "effects": [
                {"effect_id": "TS_DRIVE", "enabled": True, "params": {"GAIN": 4, "BOOST": 0, "TONE": 68, "VOL": 76}},
                {"effect_id": "MS4X12", "enabled": True, "params": {"MIC": 1, "D57_D421": 52, "HI": 60, "LO": 48}},
                {"effect_id": "CHORUS", "enabled": True, "params": {"DEPTH": 42, "RATE": 22, "TONE": 6, "MIX": 40}},
            ],
            "explanation": "Clean cristalino com chorus modulado e gabinete MS4X12.",
        }

    uc_clean = GenerateToneUseCase(bridge, llm_synthesizer=fake_clean_llm)
    res_clean = uc_clean.execute("crie um timbre clean com chorus brilhante", slot=50)
    assert res_clean is not None
    assert res_clean["patch"]["name"] == "BLINK CLN!"
    assert [e["effectId"] for e in res_clean["patch"]["effects"]] == ["TS_DRIVE", "MS4X12", "CHORUS"]
    assert "Clean cristalino" in res_clean["summary"]

    # 2) Fuzz espacial com parâmetros fora do range e estouro de DSP -> clamp + teto 100% DSP
    def fake_clamping_llm(_prompt: str, _skill: str) -> dict:
        return {
            "patch_name": "SPACE FUZZ",
            "effects": [
                {"effect_id": "ZNR", "enabled": True, "params": {"THRSH": 999, "DEPTH": -10}},
                {"effect_id": "NYC_MUFF", "enabled": True, "params": {"SUSTAIN": 150, "VOL": 80}},
                {"effect_id": "MS_800", "enabled": True, "params": {"MID": 80, "GAIN": 55, "VOL": 78}},
                {"effect_id": "MS4X12", "enabled": True, "params": {"MIC": 1}},
                {"effect_id": "ANALOG_DELAY", "enabled": True, "params": {"TIME": 9999, "MIX": 45}},
                # Este 6º bloco (e acima de 100% DSP) deve ser descartado com segurança
                {"effect_id": "RECTI_ORG", "enabled": True, "params": {"GAIN": 80, "VOL": 78}},
            ],
            "explanation": "Fuzz espacial com delay longo.",
        }

    uc_fuzz = GenerateToneUseCase(bridge, llm_synthesizer=fake_clamping_llm)
    res_fuzz = uc_fuzz.execute("crie um timbre fuzz espacial psicodélico", slot=51)
    assert res_fuzz is not None
    assert res_fuzz["patch"]["name"] == "SPACE FUZZ"
    effects = res_fuzz["patch"]["effects"]
    assert [e["effectId"] for e in effects] == ["ZNR", "NYC_MUFF", "MS_800", "MS4X12", "ANALOG_DELAY"]
    assert sum(e["dspCost"] for e in effects) <= 100
    # Verifica clamping de THRSH=999 -> 100, DEPTH=-10 -> 0, TIME=9999 -> 3000
    znr_params = {p["name"]: p["value"] for p in effects[0]["parameters"]}
    delay_params = {p["name"]: p["value"] for p in effects[4]["parameters"]}
    assert znr_params["THRSH"] == 100
    assert znr_params["DEPTH"] == 0
    assert delay_params["TIME"] == 3000

    # 3) Fallback local sem GEMINI_API_KEY (não cai em OCEAN AVE)
    writes.clear()
    with patch.dict(os.environ, {"GEMINI_API_KEY": ""}, clear=False):
        router = IntentRouter(bridge)
        res_fallback = router.route("crie um timbre metal moderno pesado", active_slot=52)
        assert res_fallback.status == "success"
        assert res_fallback.updated_patch is not None
        assert res_fallback.updated_patch["name"] != "OCEAN AVE "
        assert "RECTI_ORG" in [e["effectId"] for e in res_fallback.updated_patch["effects"]]


def test_explicit_slot_parsing_and_multi_slot_generation(memory_bridge):
    from application.use_cases.generate_tone import (
        GenerateToneUseCase,
        extract_target_slots_from_prompt,
    )

    bridge, _mem, writes = memory_bridge

    # Parser singular e plural
    assert extract_target_slots_from_prompt("grave no slot 10") == [10]
    assert extract_target_slots_from_prompt("grave nos slots 10 e 11") == [10, 11]
    assert extract_target_slots_from_prompt("banco 12") == [12]
    assert extract_target_slots_from_prompt("crie um timbre clean brilhante") == []

    # 1) "grave no slot 10" -> grava estritamente no 10 (nunca no 50)
    deployed: list[tuple[int, str, int]] = []

    def fake_deploy(cfg: PatchConfig, dry_run: bool = False) -> dict:
        deployed.append((cfg.slot, cfg.name, len(cfg.effects)))
        return {"status": "success", "slot": cfg.slot, "name": cfg.name}

    with (
        patch.object(bridge, "deploy_patch", side_effect=fake_deploy),
        patch.dict(os.environ, {"GEMINI_API_KEY": ""}, clear=False),
    ):
        uc = GenerateToneUseCase(bridge)
        res_10 = uc.execute("crie um timbre punk e grave no slot 10", active_slot=17)
        assert res_10 is not None
        assert res_10["affected_slots"] == [10]
        assert "[Skill: guitar-tone-engineer]" in res_10["summary"]
        assert deployed == [(10, res_10["patch"]["name"], len(res_10["patch"]["effects"]))]

    # 2) "grave nos slots 10 e 11" (drive + clean) via LLM mockado -> grava 2 patches nos slots 10 e 11
    deployed.clear()

    def fake_multi_llm(_prompt: str, _skill: str) -> dict:
        return {
            "patches": [
                {
                    "target_slot": 10,
                    "patch_name": "BLINK DRV ",
                    "effects": [
                        {"effect_id": "ZNR", "enabled": True, "params": {"THRSH": 30}},
                        {"effect_id": "TS_DRIVE", "enabled": True, "params": {"GAIN": 10, "VOL": 78}},
                        {"effect_id": "RECTI_ORG", "enabled": True, "params": {"GAIN": 66, "MID": 72, "VOL": 78}},
                        {"effect_id": "MS4X12", "enabled": True, "params": {"MIC": 1}},
                    ],
                    "explanation": "Drive Enema of the State.",
                },
                {
                    "target_slot": 11,
                    "patch_name": "BLINK CLN ",
                    "effects": [
                        {"effect_id": "TS_DRIVE", "enabled": True, "params": {"GAIN": 4, "VOL": 75}},
                        {"effect_id": "MS4X12", "enabled": True, "params": {"MIC": 1}},
                        {"effect_id": "CHORUS", "enabled": True, "params": {"DEPTH": 38, "MIX": 36}},
                    ],
                    "explanation": "Clean cristalino com chorus.",
                },
            ]
        }

    with patch.object(bridge, "deploy_patch", side_effect=fake_deploy):
        uc_multi = GenerateToneUseCase(bridge, llm_synthesizer=fake_multi_llm)
        res_multi = uc_multi.execute(
            "Crie um timbre estilo Blink 182, faça um timbre clean tambem e grave nos slots 10 e 11",
            active_slot=17,
        )
        assert res_multi is not None
        assert res_multi["affected_slots"] == [10, 11]
        assert "[Skill: guitar-tone-engineer]" in res_multi["summary"]
        assert [d[0] for d in deployed] == [10, 11]
        assert deployed[0][1] == "BLINK DRV "
        assert deployed[1][1] == "BLINK CLN "

    # 3) Prompt sem número de slot -> usa active_slot passado pela UI (ex.: 23), nunca 50 fixo
    deployed.clear()
    with (
        patch.object(bridge, "deploy_patch", side_effect=fake_deploy),
        patch.dict(os.environ, {"GEMINI_API_KEY": ""}, clear=False),
    ):
        uc_active = GenerateToneUseCase(bridge)
        res_active = uc_active.execute("crie um timbre clean brilhante", active_slot=23)
        assert res_active is not None
        assert res_active["affected_slots"] == [23]
        assert deployed[0][0] == 23


def test_gt_geq7_sysex_roundtrip_and_conversational_editing(memory_bridge):
    from application.use_cases.generate_tone import GenerateToneUseCase
    from catalog import EFFECTS_CATALOG

    bridge, _mem, _writes = memory_bridge

    # Confirma ausência de colisão de zoom_id entre AUTO_WAH (0x02000010) e GT_GEQ7 (0x02000054)
    assert EFFECTS_CATALOG["AUTO_WAH"].zoom_id == 0x02000010
    assert EFFECTS_CATALOG["GT_GEQ7"].zoom_id == 0x02000054

    # 1) GT_GEQ7 com boost em 800Hz (+4) e 1.6kHz (+5) e cortes negativos (-2) -> round-trip binário PTCF/SysEx 0x45
    geq_cfg = PatchConfig(
        slot=50,
        name="MID BOOST ",
        effects=[
            EffectSlotInput(
                effect_id="GT_GEQ7",
                enabled=True,
                params={
                    "100Hz": 0,
                    "200Hz": -2,
                    "400Hz": 0,
                    "800Hz": 4,
                    "1.6kHz": 5,
                    "3.2kHz": 0,
                    "6.4kHz": -2,
                    "VOL": 80,
                },
            )
        ],
    )
    pkt, _bank, _loc = bridge._build_flash_upload_packet(50, build_zptc_binary(geq_cfg))
    assert pkt[3] == 0x45 and len(pkt) == 886
    decoded = parse_ptcf_binary(decode_7bit(pkt[12:881]), 50)
    assert decoded["effects"][0]["effectId"] == "GT_GEQ7"
    geq_params = {p["name"]: p["value"] for p in decoded["effects"][0]["parameters"]}
    assert geq_params["800Hz"] == 4
    assert geq_params["1.6kHz"] == 5
    assert geq_params["200Hz"] == -2
    assert geq_params["6.4kHz"] == -2
    assert geq_params["VOL"] == 80

    # 2) "Troque o amplificador por um JCM800" -> NÃO cai em swap, preserva demais pedais e troca só RECTI_ORG -> MS_800
    current_slot_17 = {
        "slotNumber": 17,
        "name": "OCEAN AVE ",
        "effects": [
            {"slotIndex": 0, "effectId": "ZNR", "bypassed": False, "parameters": []},
            {"slotIndex": 1, "effectId": "TS_DRIVE", "bypassed": False, "parameters": []},
            {"slotIndex": 2, "effectId": "RECTI_ORG", "bypassed": False, "parameters": []},
            {"slotIndex": 3, "effectId": "MS4X12", "bypassed": False, "parameters": []},
        ],
    }

    def fake_incremental_llm(prompt: str, _skill: str) -> dict:
        assert "jcm800" in prompt.lower()
        return {
            "patch_name": "OCEAN 800 ",
            "effects": [
                {"effect_id": "ZNR", "enabled": True, "params": {"THRSH": 30}},
                {"effect_id": "TS_DRIVE", "enabled": True, "params": {"GAIN": 8, "VOL": 75}},
                {"effect_id": "MS_800", "enabled": True, "params": {"GAIN": 60, "MID": 72, "VOL": 78}},
                {"effect_id": "MS4X12", "enabled": True, "params": {"MIC": 1}},
            ],
            "explanation": "Substituído apenas RECTI_ORG por MS_800 mantendo ZNR, TS_DRIVE e MS4X12.",
        }

    router = IntentRouter(bridge)
    router._tone_uc = GenerateToneUseCase(bridge, llm_synthesizer=fake_incremental_llm)
    with patch.object(bridge, "read_flash_patch", return_value=current_slot_17):
        res_swap_amp = router.route("Troque o amplificador por um JCM800", active_slot=17)
        assert res_swap_amp.status == "success"
        assert res_swap_amp.operation == "generate_tone"
        assert [e["effectId"] for e in res_swap_amp.updated_patch["effects"]] == [
            "ZNR",
            "TS_DRIVE",
            "MS_800",
            "MS4X12",
        ]

    # 3) "Crie um timbre do Rio Negro e Solimões" -> roteia para Gemini sem cair em "Comando não reconhecido"
    def fake_sertanejo_llm(prompt: str, _skill: str) -> dict:
        assert "rio negro" in prompt.lower()
        return {
            "patch_name": "RIONEGRO  ",
            "effects": [
                {"effect_id": "TS_DRIVE", "enabled": True, "params": {"GAIN": 6, "VOL": 76}},
                {"effect_id": "MS4X12", "enabled": True, "params": {"MIC": 1}},
                {
                    "effect_id": "GT_GEQ7",
                    "enabled": True,
                    "params": {"400Hz": -2, "1.6kHz": 3, "3.2kHz": 2, "VOL": 80},
                },
                {"effect_id": "CHORUS", "enabled": True, "params": {"DEPTH": 28, "MIX": 28}},
            ],
            "explanation": "Clean estalado sertanejo com GT_GEQ7 e chorus sutil.",
        }

    router._tone_uc = GenerateToneUseCase(bridge, llm_synthesizer=fake_sertanejo_llm)
    res_sertanejo = router.route("Crie um timbre do Rio Negro e Solimões", active_slot=15)
    assert res_sertanejo.status == "success"
    assert res_sertanejo.operation == "generate_tone"
    assert res_sertanejo.updated_patch["name"] == "RIONEGRO  "
    assert "GT_GEQ7" in [e["effectId"] for e in res_sertanejo.updated_patch["effects"]]


def test_dual_slot_inference_and_musical_naming_without_explicit_slots(memory_bridge):
    from application.use_cases.generate_tone import GenerateToneUseCase

    bridge, _mem, _writes = memory_bridge
    deployed: list[tuple[int, str, list[str]]] = []

    def fake_deploy(cfg: PatchConfig, dry_run: bool = False) -> dict:
        deployed.append((cfg.slot, cfg.name, [e.effect_id for e in cfg.effects]))
        return {"status": "success", "slot": cfg.slot, "name": cfg.name}

    prompt = (
        "Eu quero que você crie os timbres da música Roller Coaster com alto ganho "
        "e os limpos com as modulações"
    )
    with (
        patch.object(bridge, "deploy_patch", side_effect=fake_deploy),
        patch.dict(os.environ, {"GEMINI_API_KEY": ""}, clear=False),
    ):
        uc = GenerateToneUseCase(bridge)
        res = uc.execute(prompt, active_slot=13)
        assert res is not None
        assert res["affected_slots"] == [13, 14]
        assert [d[0] for d in deployed] == [13, 14]
        assert deployed[0][1] == "ROLLER DRV"
        assert deployed[1][1] == "ROLLER CLN"
        assert "EU QUE" not in deployed[0][1]
        # Clean fallback sempre inclui amp (MS_800) antes do MS4X12 + CHORUS
        assert deployed[1][2] == ["MS_800", "MS4X12", "CHORUS"]


def test_gemini_retry_and_cloud_model_fallback_on_503(memory_bridge):
    import json as _json
    from types import SimpleNamespace
    from application.use_cases import generate_tone as gt_mod

    bridge, _mem, _writes = memory_bridge
    called_models: list[str] = []

    class FakeModels:
        def generate_content(self, model: str, contents: str, config: object):
            called_models.append(model)
            if len(called_models) == 1:
                raise RuntimeError("503 UNAVAILABLE: This model is currently experiencing high demand.")
            return SimpleNamespace(
                text=_json.dumps(
                    {
                        "patch_name": "TOYPAJ DRV",
                        "effects": [
                            {"effect_id": "ZNR", "enabled": True, "params": {"THRSH": 30}},
                            {"effect_id": "TS_DRIVE", "enabled": True, "params": {"GAIN": 12, "VOL": 78}},
                            {"effect_id": "RECTI_ORG", "enabled": True, "params": {"GAIN": 66, "MID": 72, "VOL": 78}},
                            {"effect_id": "MS4X12", "enabled": True, "params": {"MIC": 1}},
                            {"effect_id": "GT_GEQ7", "enabled": True, "params": {"800Hz": 3, "1.6kHz": 3, "6.4kHz": -2, "VOL": 80}},
                        ],
                        "explanation": "Timbre sintetizado em nuvem após retry no gemini-3.5-flash.",
                    }
                )
            )

    class FakeClient:
        def __init__(self, api_key: str) -> None:
            self.models = FakeModels()

    with (
        patch.dict(os.environ, {"GEMINI_API_KEY": "fake-key", "GEMINI_MODEL": "gemini-3.5-flash-lite"}, clear=False),
        patch("google.genai.Client", FakeClient),
        patch.object(gt_mod.time, "sleep", return_value=None) as mock_sleep,
        patch.object(bridge, "deploy_patch", return_value={"status": "success"}),
    ):
        uc = gt_mod.GenerateToneUseCase(bridge)
        res = uc.execute("crie um timbre estilo Blink 182 TOYPAJ", active_slot=15)
        assert res is not None
        assert called_models == ["gemini-3.5-flash-lite", "gemini-3.5-flash"]
        mock_sleep.assert_called_once_with(1.5)
        assert "modo local" not in res["summary"].lower()
        assert "Fallback local" not in res["summary"]
        assert res["patch"]["name"] == "TOYPAJ DRV"


def test_src_api_entrypoint_compatibility():
    from src.api import app

    assert app.title == "zoom-g1x-mcp Live Studio API"
