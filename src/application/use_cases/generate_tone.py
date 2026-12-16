import json
import os
import re
import time
import unicodedata
from pathlib import Path
from typing import Any, Callable
from catalog import EFFECTS_CATALOG
from midi_bridge import ZoomMidiBridge
from validator import EffectSlotInput, PatchConfig

_PROJECT_ROOT = Path(__file__).resolve().parents[3]
_SKILL_CANDIDATE_PATHS = (
    _PROJECT_ROOT / ".agent" / "skills" / "guitar-tone-engineer" / "SKILL.md",
    _PROJECT_ROOT / ".antigravity" / "skills" / "guitar-tone-engineer" / "SKILL.md",
)

_NAME_STOPWORDS = {
    "eu",
    "voce",
    "que",
    "quero",
    "queria",
    "preciso",
    "gostaria",
    "pode",
    "poderia",
    "crie",
    "criar",
    "faca",
    "faz",
    "fazer",
    "gera",
    "gerar",
    "gere",
    "monte",
    "montar",
    "um",
    "uma",
    "uns",
    "umas",
    "o",
    "a",
    "os",
    "as",
    "de",
    "do",
    "da",
    "dos",
    "das",
    "no",
    "na",
    "nos",
    "nas",
    "para",
    "pro",
    "pra",
    "em",
    "com",
    "sem",
    "por",
    "ao",
    "aos",
    "e",
    "ou",
    "tambem",
    "igual",
    "estilo",
    "tipo",
    "parecido",
    "inspirado",
    "usando",
    "skill",
    "timbre",
    "timbres",
    "tone",
    "som",
    "sons",
    "patch",
    "patches",
    "preset",
    "presets",
    "guitarra",
    "musica",
    "song",
    "faixa",
    "album",
    "disco",
    "banda",
    "artista",
    "slot",
    "slots",
    "novo",
    "nova",
    "alto",
    "ganho",
    "gain",
    "drive",
    "distorcao",
    "limpo",
    "limpos",
    "clean",
    "modulacao",
    "modulacoes",
    "efeito",
    "efeitos",
    "grave",
    "gravar",
    "salve",
    "salvar",
}

_TONE_TRIGGER_KEYWORDS = (
    "timbre",
    "tone",
    "som",
    "patch",
    "preset",
    "estilo",
    "igual ao",
    "igual a",
    "banda",
    "música",
    "musica",
    "grunge",
    "punk",
    "fuzz",
    "clean",
    "limpo",
    "crunch",
    "metal",
    "hardcore",
    "rock",
    "indie",
    "shoegaze",
    "sertanejo",
    "country",
    "blues",
    "jazz",
    "pop",
    "chorus",
    "delay",
    "drive",
    "overdrive",
    "distortion",
    "distorção",
    "distorcao",
    "equalizador",
    "eq",
    "geq",
    "bandas",
    "amplificador",
    "amp",
    "jcm800",
    "jcm 800",
    "marshall",
    "rectifier",
    "recti",
    "ms 800",
    "ms_800",
    "tube screamer",
    "ts_drive",
    "médio",
    "medio",
    "médios",
    "medios",
    "agudo",
    "agudos",
    "grave",
    "graves",
    "ganho",
    "gain",
    "volume",
    "pedal",
    "efeito",
    "90s",
    "drop d",
    "drop c",
)


def _load_dotenv_if_present() -> None:
    """Carrega variáveis do arquivo .env na raiz do projeto sem sobrescrever o ambiente."""
    env_path = _PROJECT_ROOT / ".env"
    if not env_path.is_file():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


def load_skill_instructions() -> str:
    """Lê dinamicamente o conteúdo de guitar-tone-engineer/SKILL.md."""
    for path in _SKILL_CANDIDATE_PATHS:
        if path.is_file():
            return path.read_text(encoding="utf-8")
    return ""


def normalize_patch_name(raw_name: str, fallback: str = "CUSTOM TNE") -> str:
    """Normaliza um nome para exatamente 10 caracteres ASCII maiúsculos."""
    normalized = unicodedata.normalize("NFKD", raw_name or "")
    ascii_text = normalized.encode("ascii", "ignore").decode("ascii").upper()
    cleaned = "".join(ch if 0x20 <= ord(ch) <= 0x7E else " " for ch in ascii_text).strip()
    if not cleaned:
        cleaned = fallback
    return cleaned[:10].ljust(10)


def derive_patch_name(prompt: str, fallback: str = "CUSTOM TNE") -> str:
    """Deriva um nome ASCII de 10 caracteres a partir da música/artista citado no prompt."""
    normalized = unicodedata.normalize("NFKD", prompt)
    ascii_text = normalized.encode("ascii", "ignore").decode("ascii")

    # Prioriza trecho após âncoras explícitas como "da musica X", "estilo X", "banda X"
    anchor = re.search(
        r"\b(?:da\s+musica|na\s+musica|musica|estilo|banda|artista)\s+([A-Za-z0-9][A-Za-z0-9\s'-]{1,40})",
        ascii_text,
        re.IGNORECASE,
    )
    source_text = anchor.group(1) if anchor else ascii_text

    tokens = re.findall(r"[A-Za-z0-9]+", source_text)
    meaningful = [
        tok.upper()
        for tok in tokens
        if tok.lower() not in _NAME_STOPWORDS and not tok.isdigit()
    ]
    if not meaningful:
        return normalize_patch_name(fallback, fallback)
    return normalize_patch_name(" ".join(meaningful), fallback)


def wants_dual_tone(prompt: str) -> bool:
    """Detecta pedido simultâneo de timbre com ganho/drive + timbre limpo/clean."""
    text = prompt.lower()
    has_clean = any(k in text for k in ("clean", "limpo", "limpos", "dedilhado"))
    has_drive = any(
        k in text
        for k in (
            "alto ganho",
            "high gain",
            "high-gain",
            "drive",
            "distorção",
            "distorcao",
            "pesado",
            "crunch",
            "também",
            "tambem",
        )
    )
    return has_clean and has_drive


def infer_dual_target_slots(active_slot: int) -> list[int]:
    """Atribui [active_slot, active_slot + 1] evitando invadir o slot reservado 50."""
    first = max(10, min(59, active_slot))
    second = first + 1
    if second == 50:
        second = 51
    if second > 59:
        second = first - 1
    return [first, second]


def sanitize_and_validate_llm_payload(
    payload: dict[str, Any], slot: int, prompt: str
) -> tuple[PatchConfig, str, list[str]]:
    """
    Valida e aplica clamp automático em todos os módulos e parâmetros retornados pelo LLM
    contra EFFECTS_CATALOG, respeitando o limite de 5 slots e o teto de 100% de DSP.
    """
    raw_name = str(payload.get("patch_name") or "").strip()
    patch_name = (
        normalize_patch_name(raw_name) if raw_name else derive_patch_name(prompt)
    )

    raw_effects = payload.get("effects") or []
    validated_effects: list[EffectSlotInput] = []
    highlight_keys: list[str] = []
    total_dsp = 0

    for item in raw_effects:
        if len(validated_effects) >= 5 or not isinstance(item, dict):
            continue
        effect_id = str(item.get("effect_id") or "").strip().upper()
        spec = EFFECTS_CATALOG.get(effect_id)
        if spec is None:
            continue
        if total_dsp + spec.dsp_cost > 100:
            continue

        raw_params = item.get("params") if isinstance(item.get("params"), dict) else {}
        clamped_params: dict[str, int] = {}
        slot_idx = len(validated_effects)
        for p_spec in spec.params:
            raw_val = raw_params.get(p_spec.name, p_spec.default)
            try:
                num_val = int(round(float(raw_val)))
            except (TypeError, ValueError):
                num_val = p_spec.default
            clamped = max(p_spec.min_val, min(p_spec.max_val, num_val))
            enabled_flag = bool(item.get("enabled", True))
            if enabled_flag and spec.category in ("DRIVE", "AMP") and p_spec.name == "VOL":
                clamped = max(70, min(85, clamped))
            if enabled_flag and spec.category == "AMP" and p_spec.name == "GAIN":
                clamped = max(45, clamped)
            clamped_params[p_spec.name] = clamped
            if p_spec.name in raw_params and len(highlight_keys) < 6:
                highlight_keys.append(f"{slot_idx}-{p_spec.index}")

        validated_effects.append(
            EffectSlotInput(
                effect_id=spec.id,
                enabled=bool(item.get("enabled", True)),
                params=clamped_params,
            )
        )
        total_dsp += spec.dsp_cost

    if not validated_effects:
        raise ValueError("LLM não retornou nenhum efeito válido do catálogo.")

    cfg = PatchConfig(slot=slot, name=patch_name, effects=validated_effects)
    explanation = str(
        payload.get("explanation")
        or f"Timbre '{patch_name.strip()}' sintetizado via IA ({len(validated_effects)} módulos, {total_dsp}% DSP)."
    )
    return cfg, explanation, highlight_keys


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


SKILL_LABEL = "[Skill: guitar-tone-engineer]"


def extract_target_slots_from_prompt(prompt: str) -> list[int]:
    """
    Extrai slots alvo mencionados explicitamente no prompt (singular ou plural):
    ex.: 'slot 10', 'no slot 10', 'slots 10 e 11', 'nos slots 10, 11', 'slots 10 ao 12',
    'banco 10', 'grave no 10'.
    """
    slots: list[int] = []
    # 1) Captura cláusulas com 'slot(s)' ou 'banco(s)' seguidas de números/listas/intervalos
    clause_pattern = re.compile(
        r"\b(?:nos?\s+)?(?:slots?|bancos?)\s+(\d{1,2}(?:\s*(?:,|e|ao|até|ate|a|-)\s*\d{1,2})*)",
        re.IGNORECASE,
    )
    for match in clause_pattern.finditer(prompt):
        segment = match.group(1)
        consumed: list[tuple[int, int]] = []
        for rng in re.finditer(r"\b(\d{1,2})\s*(?:-|ao|até|ate|a)\s*(\d{1,2})\b", segment, re.IGNORECASE):
            start, end = int(rng.group(1)), int(rng.group(2))
            step = 1 if start <= end else -1
            slots.extend(range(start, end + step, step))
            consumed.append(rng.span())
        for num in re.finditer(r"\b(\d{1,2})\b", segment):
            if any(s <= num.start() and num.end() <= e for s, e in consumed):
                continue
            slots.append(int(num.group(1)))

    # 2) Captura forma curta 'grave/salve/aplique no 10' quando não há palavra 'slot'
    if not slots:
        short_pattern = re.compile(
            r"\b(?:grave|gravar|salve|salvar|coloque|aplique)\s+(?:no|nos|em)\s+(\d{1,2}(?:\s*(?:,|e)\s*\d{1,2})*)\b",
            re.IGNORECASE,
        )
        for match in short_pattern.finditer(prompt):
            for num in re.finditer(r"\b(\d{1,2})\b", match.group(1)):
                slots.append(int(num.group(1)))

    return list(dict.fromkeys(slots))


def validate_target_slots(slots: list[int]) -> list[int]:
    """Garante que todos os slots alvo estejam na faixa gravável 10..59 (protegendo 0..9)."""
    for s in slots:
        if 0 <= s < 10:
            raise ValueError(
                f"Slot de fábrica ({s}) é protegido contra gravação (0..9). Use slots entre 10 e 59."
            )
        if not (10 <= s <= 59):
            raise ValueError(
                f"Slot {s} fora do intervalo suportado (10..59) da Zoom G1X Four."
            )
    return slots


def _is_retryable_gemini_error(exc: Exception) -> bool:
    """Identifica erros transitórios da API Gemini (503 UNAVAILABLE / 429 RESOURCE_EXHAUSTED)."""
    code = getattr(exc, "code", None)
    if code in (429, 503):
        return True
    msg = str(exc).upper()
    return any(tok in msg for tok in ("503", "UNAVAILABLE", "429", "RESOURCE_EXHAUSTED"))


def _call_gemini_json(
    prompt: str,
    skill_text: str,
    target_slots: list[int] | None = None,
    current_patch_state: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Consulta o Google Gemini (google-genai) com retry/backoff e fallback de modelo em nuvem."""
    from google import genai
    from google.genai import types

    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    primary_model = os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite").strip() or "gemini-3.5-flash-lite"
    client = genai.Client(api_key=api_key)

    slots_hint = (
        f"Slots alvo solicitados pelo usuário: {target_slots}.\n"
        if target_slots
        else ""
    )
    state_block = (
        f"CURRENT_PATCH_STATE (slot ativo atual na Zoom G1X Four):\n"
        f"{json.dumps(current_patch_state, ensure_ascii=False)}\n\n"
        "REGRAS DE MODO:\n"
        "- MODO EDIÇÃO INCREMENTAL: se o pedido for uma alteração pontual no timbre atual "
        "(ex.: trocar o amplificador por JCM800/MS_800, adicionar GT_GEQ7 subindo médios, "
        "tirar agudo, ajustar ganho), PRESERVE os demais pedais e knobs do CURRENT_PATCH_STATE "
        "e aplique apenas a mudança solicitada (máx. 5 efeitos, DSP <= 100%).\n"
        "- MODO CRIAÇÃO LIVRE: se o pedido for criar um timbre novo para qualquer gênero ou artista "
        "(rock, sertanejo, country, blues, metal, pop, etc.), sintetize uma cadeia original seguindo a SKILL.md.\n"
        if current_patch_state is not None
        else ""
    )
    if target_slots and len(target_slots) > 1:
        schema_hint = (
            'Retorne APENAS um objeto JSON válido (sem markdown) no formato:\n'
            '{"patches": [{"target_slot": 10, "patch_name": "MAX10CHARS", "effects": '
            '[{"effect_id": "ZNR", "enabled": true, "params": {"DETCT": 0, "DEPTH": 100, "THRSH": 30, "DECAY": 0}}], '
            '"explanation": "Resumo técnico curto em português."}]}'
        )
    else:
        schema_hint = (
            'Retorne APENAS um objeto JSON válido (sem markdown) no formato:\n'
            '{"patch_name": "MAX10CHARS", "effects": [{"effect_id": "ZNR", "enabled": true, '
            '"params": {"DETCT": 0, "DEPTH": 100, "THRSH": 30, "DECAY": 0}}], '
            '"explanation": "Resumo técnico curto em português."}'
        )

    user_instruction = f"Pedido do guitarrista: {prompt}\n{slots_hint}{state_block}\n{schema_hint}"

    attempts: list[tuple[str, float]] = [
        (primary_model, 0.0),
        ("gemini-3.5-flash", 1.5),
        ("gemini-3.5-flash-lite", 2.5),
    ]
    last_exc: Exception | None = None
    for model_name, delay_sec in attempts:
        if delay_sec > 0:
            time.sleep(delay_sec)
        try:
            response = client.models.generate_content(
                model=model_name,
                contents=user_instruction,
                config=types.GenerateContentConfig(
                    system_instruction=skill_text,
                    response_mime_type="application/json",
                    temperature=0.4,
                ),
            )
            raw_text = (response.text or "").strip()
            if raw_text.startswith("```"):
                raw_text = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw_text, flags=re.DOTALL).strip()
            return json.loads(raw_text)
        except Exception as exc:
            last_exc = exc
            if not _is_retryable_gemini_error(exc):
                raise

    assert last_exc is not None
    raise last_exc


class GenerateToneUseCase:
    """
    Motor de síntese de timbres guiado dinamicamente por guitar-tone-engineer/SKILL.md
    via LLM (Google Gemini), com validação/clamping rigoroso contra EFFECTS_CATALOG e
    fallback estilístico local apenas quando GEMINI_API_KEY não estiver configurada.
    """

    def __init__(
        self,
        bridge: ZoomMidiBridge,
        llm_synthesizer: Callable[[str, str], dict[str, Any]] | None = None,
    ) -> None:
        _load_dotenv_if_present()
        self._bridge = bridge
        self._llm_synthesizer = llm_synthesizer

    @staticmethod
    def is_tone_request(prompt: str) -> bool:
        text = prompt.lower()
        return any(k in text for k in _TONE_TRIGGER_KEYWORDS)

    @staticmethod
    def _synthesize_local_fallback(
        prompt: str, slot: int
    ) -> tuple[PatchConfig, str, list[str]]:
        """Fallback estilístico genérico (sem receitas fixas de bandas) usado sem GEMINI_API_KEY."""
        text = prompt.lower()
        patch_name = derive_patch_name(prompt, "CUSTOM TNE")

        if any(k in text for k in ("clean", "limpo", "limpos", "dedilhado", "arpejo", "indie")):
            effects = [
                EffectSlotInput(effect_id="MS_800", enabled=True, params={"INPUT": 0, "BASS": 48, "MID": 62, "TREBLE": 66, "PRES": 54, "GAIN": 45, "VOL": 76}),
                EffectSlotInput(effect_id="MS4X12", enabled=True, params={"MIC": 1, "D57_D421": 52, "HI": 58, "LO": 50}),
                EffectSlotInput(effect_id="CHORUS", enabled=True, params={"DEPTH": 36, "RATE": 24, "TONE": 5, "MIX": 36}),
                EffectSlotInput(effect_id="ANALOG_DELAY", enabled=True, params={"TIME": 340, "F_B": 30, "MIX": 24, "TAIL": 1}),
            ]
            return (
                PatchConfig(slot=slot, name=patch_name, effects=effects),
                f"Timbre Clean ({patch_name.strip()}) sintetizado em modo local: MS_800 (INPUT 0, GAIN 45) + MS4X12 + CHORUS + ANALOG_DELAY.",
                ["0-5", "2-0", "2-3", "3-0", "3-2"],
            )

        if any(k in text for k in ("fuzz", "muff", "shoegaze")):
            effects = [
                EffectSlotInput(effect_id="ZNR", enabled=True, params={"DETCT": 0, "DEPTH": 100, "THRSH": 35, "DECAY": 0}),
                EffectSlotInput(effect_id="NYC_MUFF", enabled=True, params={"SUSTAIN": 82, "TONE": 56, "BAL": 100, "VOL": 78}),
                EffectSlotInput(effect_id="MS_800", enabled=True, params={"INPUT": 1, "BASS": 50, "MID": 74, "TREBLE": 62, "PRES": 55, "GAIN": 52, "VOL": 78}),
                EffectSlotInput(effect_id="MS4X12", enabled=True, params={"MIC": 1, "D57_D421": 50, "HI": 55, "LO": 52}),
            ]
            return (
                PatchConfig(slot=slot, name=patch_name, effects=effects),
                f"Timbre Fuzz ({patch_name.strip()}) sintetizado em modo local: NYC_MUFF + MS_800 (MID 74) + MS4X12.",
                ["1-0", "1-1", "2-2", "2-5"],
            )

        if any(k in text for k in ("metal", "hardcore", "heavy", "pesado", "punk", "drop d", "drop c", "recti")):
            effects = [
                EffectSlotInput(effect_id="ZNR", enabled=True, params={"DETCT": 0, "DEPTH": 100, "THRSH": 34, "DECAY": 0}),
                EffectSlotInput(effect_id="TS_DRIVE", enabled=True, params={"GAIN": 10, "BOOST": 0, "TONE": 70, "VOL": 78}),
                EffectSlotInput(effect_id="RECTI_ORG", enabled=True, params={"MODE": 1, "BASS": 46, "MID": 68, "TREBLE": 70, "PRES": 58, "GAIN": 72, "VOL": 78}),
                EffectSlotInput(effect_id="MS4X12", enabled=True, params={"MIC": 1, "D57_D421": 46, "HI": 58, "LO": 48}),
            ]
            return (
                PatchConfig(slot=slot, name=patch_name, effects=effects),
                f"Timbre High-Gain ({patch_name.strip()}) sintetizado em modo local: ZNR + TS_DRIVE + RECTI_ORG (GAIN 72) + MS4X12.",
                ["1-2", "2-1", "2-2", "2-5", "2-6"],
            )

        effects = [
            EffectSlotInput(effect_id="ZNR", enabled=True, params={"DETCT": 0, "DEPTH": 100, "THRSH": 28, "DECAY": 0}),
            EffectSlotInput(effect_id="TS_DRIVE", enabled=True, params={"GAIN": 14, "BOOST": 0, "TONE": 65, "VOL": 76}),
            EffectSlotInput(effect_id="MS_800", enabled=True, params={"INPUT": 1, "BASS": 50, "MID": 72, "TREBLE": 64, "PRES": 56, "GAIN": 58, "VOL": 78}),
            EffectSlotInput(effect_id="MS4X12", enabled=True, params={"MIC": 1, "D57_D421": 50, "HI": 56, "LO": 50}),
        ]
        return (
            PatchConfig(slot=slot, name=patch_name, effects=effects),
            f"Timbre Crunch/Rock ({patch_name.strip()}) sintetizado em modo local: TS_DRIVE + MS_800 (MID 72, GAIN 58) + MS4X12.",
            ["1-0", "2-2", "2-5", "2-6"],
        )

    def _read_current_patch_state(self, slot: int) -> dict[str, Any] | None:
        try:
            return self._bridge.read_flash_patch(slot)
        except Exception:
            return None

    def synthesize_many(
        self,
        prompt: str,
        target_slots: list[int],
        current_patch_state: dict[str, Any] | None = None,
    ) -> list[tuple[PatchConfig, str, list[str]]] | None:
        if not self.is_tone_request(prompt):
            return None

        validate_target_slots(target_slots)
        _load_dotenv_if_present()
        skill_text = load_skill_instructions()
        api_key = os.environ.get("GEMINI_API_KEY", "").strip()

        synthesizer = self._llm_synthesizer
        if synthesizer is None and api_key:
            synthesizer = lambda p, s: _call_gemini_json(
                p, s, target_slots, current_patch_state
            )

        llm_error_note = ""
        if synthesizer is not None:
            try:
                llm_payload = synthesizer(prompt, skill_text)
                if isinstance(llm_payload, dict) and isinstance(llm_payload.get("patches"), list):
                    results: list[tuple[PatchConfig, str, list[str]]] = []
                    for idx, item in enumerate(llm_payload["patches"]):
                        if not isinstance(item, dict):
                            continue
                        raw_slot = item.get("target_slot")
                        slot = (
                            int(raw_slot)
                            if isinstance(raw_slot, int) and 10 <= raw_slot <= 59
                            else target_slots[min(idx, len(target_slots) - 1)]
                        )
                        results.append(sanitize_and_validate_llm_payload(item, slot, prompt))
                    if results:
                        return results
                return [sanitize_and_validate_llm_payload(llm_payload, target_slots[0], prompt)]
            except Exception as exc:
                llm_error_note = f"[Fallback local — erro Gemini: {type(exc).__name__}: {str(exc)[:140]}] "

        # Fallback local multi-slot (ex.: drive + clean nos slots [active, active+1] ou explícitos)
        text = prompt.lower()
        wants_clean = any(k in text for k in ("clean", "limpo", "limpos", "dedilhado"))
        if len(target_slots) >= 2 and wants_clean:
            drive_prompt = re.sub(r"\b(clean|limpos?|dedilhado)\b", "", prompt, flags=re.IGNORECASE)
            base_word = derive_patch_name(drive_prompt, "CUSTOM").strip().split(" ")[0][:6]
            drv_cfg, drv_summary, drv_keys = self._synthesize_local_fallback(drive_prompt, target_slots[0])
            drv_name = normalize_patch_name(f"{base_word} DRV", "CUSTOM DRV")
            drv_cfg = PatchConfig(slot=target_slots[0], name=drv_name, effects=drv_cfg.effects)
            drive_res = (drv_cfg, f"{llm_error_note}{drv_summary}", drv_keys)

            clean_name = normalize_patch_name(f"{base_word} CLN", "CUSTOM CLN")
            clean_effects = [
                EffectSlotInput(effect_id="MS_800", enabled=True, params={"INPUT": 0, "BASS": 48, "MID": 62, "TREBLE": 66, "PRES": 54, "GAIN": 45, "VOL": 76}),
                EffectSlotInput(effect_id="MS4X12", enabled=True, params={"MIC": 1, "D57_D421": 52, "HI": 58, "LO": 50}),
                EffectSlotInput(effect_id="CHORUS", enabled=True, params={"DEPTH": 36, "RATE": 24, "TONE": 5, "MIX": 36}),
            ]
            clean_cfg = PatchConfig(
                slot=target_slots[1],
                name=clean_name,
                effects=clean_effects,
            )
            clean_res = (
                clean_cfg,
                f"Timbre Clean ({clean_cfg.name.strip()}) sintetizado para o slot {target_slots[1]}: MS_800 (INPUT 0, GAIN 45) + MS4X12 + CHORUS.",
                ["0-5", "2-0", "2-3"],
            )
            return [drive_res, clean_res]

        fallback_results: list[tuple[PatchConfig, str, list[str]]] = []
        for idx, s in enumerate(target_slots):
            cfg, summary, keys = self._synthesize_local_fallback(prompt, s)
            prefix = llm_error_note if idx == 0 else ""
            fallback_results.append((cfg, f"{prefix}{summary}", keys))
        return fallback_results

    def synthesize(self, prompt: str, slot: int) -> tuple[PatchConfig, str, list[str]] | None:
        results = self.synthesize_many(prompt, [slot])
        return results[0] if results else None

    def execute(
        self,
        prompt: str,
        slot: int | None = None,
        *,
        active_slot: int | None = None,
    ) -> dict[str, Any] | None:
        resolved_active = active_slot if active_slot is not None else slot
        if resolved_active is None:
            resolved_active = self._bridge._active_slot
        explicit_slots = extract_target_slots_from_prompt(prompt)
        if explicit_slots:
            target_slots = explicit_slots
        elif wants_dual_tone(prompt):
            target_slots = infer_dual_target_slots(resolved_active)
        else:
            target_slots = [resolved_active]
        current_state = self._read_current_patch_state(resolved_active)
        synthesized = self.synthesize_many(
            prompt, target_slots, current_patch_state=current_state
        )
        if not synthesized:
            return None

        deploys: list[dict[str, Any]] = []
        frontend_patches: list[dict[str, Any]] = []
        summaries: list[str] = []
        affected_slots: list[int] = []
        first_highlights: list[str] = []

        for idx, (config, explanation, highlight_keys) in enumerate(synthesized):
            deploy_result = self._bridge.deploy_patch(config, dry_run=False)
            deploys.append(deploy_result)
            frontend_patches.append(patch_config_to_frontend(config))
            affected_slots.append(config.slot)
            summaries.append(f"Slot {config.slot} ('{config.name.strip()}'): {explanation}")
            if idx == 0:
                first_highlights = highlight_keys

        combined_summary = f"{SKILL_LABEL} " + " | ".join(summaries)
        return {
            "status": "success",
            "patch": frontend_patches[0],
            "patches": frontend_patches,
            "affected_slots": affected_slots,
            "deploy": deploys[0],
            "deploys": deploys,
            "summary": combined_summary,
            "updatedParamKeys": first_highlights,
        }
