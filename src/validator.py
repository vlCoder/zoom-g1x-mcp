from typing import Dict, List
from pydantic import BaseModel, Field, field_validator, model_validator
from catalog import EFFECTS_CATALOG


class EffectSlotInput(BaseModel):
    """Representa um pedal configurado dentro de um dos 5 slots."""

    effect_id: str = Field(..., description="ID do efeito no catálogo (ex: RECTI_ORG)")
    enabled: bool = Field(default=True, description="Se o bloco começa ligado ou em bypass")
    params: Dict[str, int] = Field(default_factory=dict, description="Mapa de knob -> valor")

    @model_validator(mode="after")
    def validate_effect_and_params(self) -> "EffectSlotInput":
        spec = EFFECTS_CATALOG.get(self.effect_id)
        if not spec:
            validos = ", ".join(EFFECTS_CATALOG.keys())
            raise ValueError(f"Efeito '{self.effect_id}' desconhecido. Disponíveis: {validos}")

        # Preenche parâmetros ausentes com o valor padrão e valida os limites
        param_specs = {p.name: p for p in spec.params}
        resolved_params: Dict[str, int] = {}

        for p_name, p_spec in param_specs.items():
            val = self.params.get(p_name, p_spec.default)
            if not (p_spec.min_val <= val <= p_spec.max_val):
                raise ValueError(
                    f"Parâmetro '{p_name}' do {self.effect_id} deve estar entre "
                    f"{p_spec.min_val} e {p_spec.max_val} (recebido: {val})."
                )
            resolved_params[p_name] = val

        # Verifica se a IA inventou algum parâmetro que não existe nesse pedal
        unknown = set(self.params.keys()) - set(param_specs.keys())
        if unknown:
            raise ValueError(
                f"Parâmetros inválidos para {self.effect_id}: {unknown}. "
                f"Válidos: {list(param_specs.keys())}"
            )

        # Trava de Gain Staging Seguro (evita patches mudos em drives e amps ativos)
        if self.enabled and spec.category in ("DRIVE", "AMP") and "VOL" in resolved_params:
            vol = resolved_params["VOL"]
            if not (70 <= vol <= 85):
                raise ValueError(
                    f"Gain staging inválido para {self.effect_id}: 'VOL' deve estar entre 70 e 85 "
                    f"(unity gain seguro; recebido: {vol})."
                )

        if self.enabled and spec.category == "AMP" and "GAIN" in resolved_params:
            gain = resolved_params["GAIN"]
            if gain < 45:
                raise ValueError(
                    f"Gain staging inválido para {self.effect_id}: 'GAIN' em amps de rock/metal "
                    f"deve ser >= 45 (recebido: {gain})."
                )

        self.params = resolved_params
        return self


class PatchConfig(BaseModel):
    """Representa um patch completo pronto para ser compilado e enviado à G1X Four."""

    slot: int = Field(..., ge=10, le=59, description="Número do slot no visor da pedaleira (10 a 59)")
    name: str = Field(..., min_length=1, max_length=10, description="Nome no visor (máx 10 chars)")
    effects: List[EffectSlotInput] = Field(..., max_length=5, description="Cadeia de até 5 pedais")

    @field_validator("name")
    @classmethod
    def sanitize_name(cls, v: str) -> str:
        # O visor da Zoom aceita apenas caracteres ASCII básicos
        return v.encode("ascii", errors="ignore").decode("ascii").ljust(10)[:10]

    @model_validator(mode="after")
    def validate_dsp_budget(self) -> "PatchConfig":
        total_dsp = sum(EFFECTS_CATALOG[e.effect_id].dsp_cost for e in self.effects)
        if total_dsp > 100:
            raise ValueError(
                f"DSP Overflow! Esta cadeia consome {total_dsp}% de processamento (máximo: 100%). "
                "Remova um efeito ou substitua o Amp/Cabinet por uma opção mais leve."
            )
        return self