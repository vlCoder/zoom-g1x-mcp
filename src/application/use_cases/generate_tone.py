from typing import Any
from catalog import EFFECTS_CATALOG
from midi_bridge import ZoomMidiBridge
from validator import EffectSlotInput, PatchConfig


def patch_config_to_frontend(config: PatchConfig) -> dict[str, Any]:
    """Converte PatchConfig validado para o formato JSON da entidade Patch do front-end."""
    effects_out: list[dict[str, Any]] = []
    for idx, eff in enumerate(config.effects):
        spec = EFFECTS_CATALOG[eff.effect_id]
        effects_out.append(
            {
                "slotIndex": idx,
                "effectId": spec.id,
                "name": spec.zoom_name,
                "category": spec.category,
                "bypassed": not eff.enabled,
                "dspCost": spec.dsp_cost,
                "parameters": [
                    {
                        "id": str(p.index),
                        "name": p.name,
                        "value": eff.params[p.name],
                        "min": p.min_val,
                        "max": p.max_val,
                        "defaultValue": p.default,
                    }
                    for p in spec.params
                ],
            }
        )
    return {
        "slotNumber": config.slot,
        "name": config.name,
        "effects": effects_out,
        "isDirty": False,
    }


class GenerateToneUseCase:
    """
    Aplica receitas calibradas da skill guitar-tone-engineer (1990-2010) apenas quando
    solicitado explicitamente (nunca usa fallback destrutivo).
    """

    def __init__(self, bridge: ZoomMidiBridge) -> None:
        self._bridge = bridge

    @staticmethod
    def match_recipe(prompt: str, slot: int) -> tuple[PatchConfig, str, list[str]] | None:
        text = prompt.lower()

        if any(k in text for k in ("siamese", "pumpkins", "muff", "fuzz")):
            cfg = PatchConfig(
                slot=slot,
                name="SIAMESE DR",
                effects=[
                    EffectSlotInput(effect_id="ZNR", enabled=True, params={"DETCT": 0, "DEPTH": 100, "THRSH": 35, "DECAY": 0}),
                    EffectSlotInput(effect_id="NYC_MUFF", enabled=True, params={"SUSTAIN": 82, "TONE": 56, "BAL": 100, "VOL": 78}),
                    EffectSlotInput(effect_id="MS_800", enabled=True, params={"INPUT": 1, "BASS": 50, "MID": 74, "TREBLE": 62, "PRES": 55, "GAIN": 52, "VOL": 78}),
                    EffectSlotInput(effect_id="MS4X12", enabled=True, params={"MIC": 1, "D57_D421": 50, "HI": 55, "LO": 52}),
                ],
            )
            return (
                cfg,
                "Timbre Siamese Dream aplicado: NYC_MUFF empurrando MS_800 com MID 74 e unity gain seguro (VOL 78).",
                ["1-0", "1-1", "1-3", "2-2", "2-5", "2-6"],
            )

        if any(k in text for k in ("deftones", "linkin", "limp", "bizkit", "soad", "system", "bmth", "bring me", "nu-metal", "numetal", "drop c")):
            cfg = PatchConfig(
                slot=slot,
                name="NU METAL  ",
                effects=[
                    EffectSlotInput(effect_id="ZNR", enabled=True, params={"DETCT": 0, "DEPTH": 100, "THRSH": 40, "DECAY": 0}),
                    EffectSlotInput(effect_id="TS_DRIVE", enabled=True, params={"GAIN": 5, "BOOST": 0, "TONE": 72, "VOL": 80}),
                    EffectSlotInput(effect_id="RECTI_ORG", enabled=True, params={"MODE": 1, "BASS": 44, "MID": 62, "TREBLE": 72, "PRES": 60, "GAIN": 78, "VOL": 78}),
                    EffectSlotInput(effect_id="MS4X12", enabled=True, params={"MIC": 1, "D57_D421": 45, "HI": 60, "LO": 46}),
                    EffectSlotInput(effect_id="CHORUS", enabled=False, params={"DEPTH": 38, "RATE": 22, "TONE": 5, "MIX": 35}),
                ],
            )
            return (
                cfg,
                "Timbre Nu-Metal 2000s aplicado: ZNR firme + TS_DRIVE enxugando subgraves + RECTI_ORG (GAIN 78, BASS 44) + CHORUS em standby.",
                ["1-2", "1-3", "2-1", "2-5", "2-6"],
            )

        if any(k in text for k in ("emo", "sunny day", "sdre", "samiam", "post-hardcore")):
            cfg = PatchConfig(
                slot=slot,
                name="SDRE EMO  ",
                effects=[
                    EffectSlotInput(effect_id="ZNR", enabled=True, params={"DETCT": 0, "DEPTH": 100, "THRSH": 25, "DECAY": 0}),
                    EffectSlotInput(effect_id="TS_DRIVE", enabled=True, params={"GAIN": 12, "BOOST": 0, "TONE": 64, "VOL": 75}),
                    EffectSlotInput(effect_id="MS_800", enabled=True, params={"INPUT": 1, "BASS": 50, "MID": 74, "TREBLE": 68, "PRES": 56, "GAIN": 54, "VOL": 78}),
                    EffectSlotInput(effect_id="MS4X12", enabled=True, params={"MIC": 1, "D57_D421": 50, "HI": 56, "LO": 50}),
                    EffectSlotInput(effect_id="ANALOG_DELAY", enabled=True, params={"TIME": 320, "F_B": 30, "MIX": 24, "TAIL": 1}),
                ],
            )
            return (
                cfg,
                "Timbre Emo 90s / Post-Hardcore aplicado: MS_800 articulado (GAIN 54, MID 74) + ANALOG_DELAY sutil.",
                ["1-0", "2-2", "2-5", "4-0", "4-2"],
            )

        if any(k in text for k in ("pearl jam", "silverchair", "grunge")):
            cfg = PatchConfig(
                slot=slot,
                name="GRUNGE 90S",
                effects=[
                    EffectSlotInput(effect_id="ZNR", enabled=True, params={"DETCT": 0, "DEPTH": 100, "THRSH": 28, "DECAY": 0}),
                    EffectSlotInput(effect_id="TS_DRIVE", enabled=True, params={"GAIN": 16, "BOOST": 0, "TONE": 62, "VOL": 75}),
                    EffectSlotInput(effect_id="MS_800", enabled=True, params={"INPUT": 1, "BASS": 50, "MID": 76, "TREBLE": 62, "PRES": 54, "GAIN": 60, "VOL": 78}),
                    EffectSlotInput(effect_id="MS4X12", enabled=True, params={"MIC": 1, "D57_D421": 52, "HI": 55, "LO": 52}),
                ],
            )
            return (
                cfg,
                "Timbre Grunge Orgânico 90s aplicado: TS_DRIVE + MS_800 com médios em 76 e MS4X12 equilibrado.",
                ["1-0", "2-2", "2-5", "2-6"],
            )

        if any(
            k in text
            for k in (
                "yellowcard",
                "ocean ave",
                "blink",
                "face to face",
                "pop punk",
                "skate punk",
                "drop d",
                "paramore",
                "timbre",
                "tone",
                "recti",
                "ms 800",
                "ms_800",
                "tube screamer",
                "ts_drive",
            )
        ):
            cfg = PatchConfig(
                slot=slot,
                name="OCEAN AVE ",
                effects=[
                    EffectSlotInput(effect_id="ZNR", enabled=True, params={"DETCT": 0, "DEPTH": 100, "THRSH": 30, "DECAY": 0}),
                    EffectSlotInput(effect_id="TS_DRIVE", enabled=True, params={"GAIN": 8, "BOOST": 0, "TONE": 70, "VOL": 75}),
                    EffectSlotInput(effect_id="RECTI_ORG", enabled=True, params={"MODE": 1, "BASS": 45, "MID": 72, "TREBLE": 70, "PRES": 58, "GAIN": 65, "VOL": 78}),
                    EffectSlotInput(effect_id="MS4X12", enabled=True, params={"MIC": 1, "D57_D421": 45, "HI": 58, "LO": 50}),
                ],
            )
            return (
                cfg,
                "Timbre Pop Punk Drop D aplicado: TS_DRIVE (clean boost) + RECTI_ORG (BASS 45, MID 72, GAIN 65, VOL 78) + MS4X12.",
                ["1-2", "2-1", "2-2", "2-5", "2-6"],
            )

        return None

    def execute(self, prompt: str, slot: int) -> dict[str, Any] | None:
        matched = self.match_recipe(prompt, slot)
        if matched is None:
            return None

        config, summary, highlight_keys = matched
        deploy_result = self._bridge.deploy_patch(config, dry_run=False)
        frontend_patch = patch_config_to_frontend(config)
        return {
            "status": "success",
            "patch": frontend_patch,
            "deploy": deploy_result,
            "summary": summary,
            "updatedParamKeys": highlight_keys,
        }
