# TODO(hardware-dump): Validar os índices reais (0..7) dos parâmetros EDTB e os valores padrão
# de gain staging (VOL/Level 70-85, GAIN >= 45-50) via dump SysEx 0x29 do slot 17 ajustado
# manualmente na Zoom G1X Four (ver TODO.md).
from typing import Dict, List, Literal
from pydantic import BaseModel


class ParamSpec(BaseModel):
    """Define os limites de um knob individual dentro de um pedal."""

    name: str
    min_val: int
    max_val: int
    default: int
    index: int  # Posição do parâmetro no slot SysEx da Zoom (0 a 7)


class EffectSpec(BaseModel):
    """Define a ficha técnica completa de um pedal/amp/cabinet da Zoom G1X Four."""

    id: str  # Nome amigável (ex: "RECTI_ORG")
    zoom_name: str  # Nome exato no visor da Zoom (ex: "RECTI ORG")
    zoom_id: int  # ID hexadecimal interno do firmware 2.00 da G1X Four
    category: Literal["DYNAMICS", "DRIVE", "AMP", "CABINET", "MODULATION", "DELAY_REVERB"]
    dsp_cost: int  # Custo aproximado de processamento (máx. total do patch = 100)
    params: List[ParamSpec]


# Catálogo focado nos efeitos essenciais de Rock / Pop Punk / Clean
EFFECTS_CATALOG: Dict[str, EffectSpec] = {
    "ZNR": EffectSpec(
        id="ZNR",
        zoom_name="ZNR",
        zoom_id=0x01000040,
        category="DYNAMICS",
        dsp_cost=8,
        params=[
            ParamSpec(name="THRSH", min_val=1, max_val=25, default=4, index=0),
            ParamSpec(name="DETCT", min_val=0, max_val=1, default=0, index=1),  # 0=EFX IN, 1=GTR IN
            ParamSpec(name="DEPTH", min_val=0, max_val=100, default=100, index=2),
        ],
    ),
    # TODO(hardware-dump): Validar via dump SysEx 0x29 do slot 17 os índices exatos (0..7) dos knobs
    # do TS_DRIVE (incluindo BOOST) e confirmar os defaults seguros de gain staging (VOL 70-85).
    "TS_DRIVE": EffectSpec(
        id="TS_DRIVE",
        zoom_name="TS Drive",
        zoom_id=0x03000010,
        category="DRIVE",
        dsp_cost=14,
        params=[
            ParamSpec(name="GAIN", min_val=0, max_val=100, default=10, index=0),
            ParamSpec(name="TONE", min_val=0, max_val=100, default=60, index=1),
            ParamSpec(name="VOL", min_val=0, max_val=100, default=75, index=2),
        ],
    ),
    "NYC_MUFF": EffectSpec(
        id="NYC_MUFF",
        zoom_name="NYC Muff",
        zoom_id=0x030000D0,
        category="DRIVE",
        dsp_cost=14,
        params=[
            ParamSpec(name="SUSTAIN", min_val=0, max_val=100, default=70, index=0),
            ParamSpec(name="TONE", min_val=0, max_val=100, default=55, index=1),
            ParamSpec(name="VOL", min_val=0, max_val=100, default=75, index=2),
            ParamSpec(name="BAL", min_val=0, max_val=100, default=100, index=3),
        ],
    ),
    "MS_800": EffectSpec(
        id="MS_800",
        zoom_name="MS 800",
        zoom_id=0x04000011,
        category="AMP",
        dsp_cost=38,
        params=[
            ParamSpec(name="BASS", min_val=0, max_val=100, default=50, index=0),
            ParamSpec(name="MID", min_val=0, max_val=100, default=70, index=1),
            ParamSpec(name="TREBLE", min_val=0, max_val=100, default=62, index=2),
            ParamSpec(name="GAIN", min_val=0, max_val=100, default=60, index=3),
            ParamSpec(name="VOL", min_val=0, max_val=100, default=75, index=4),
        ],
    ),
    # TODO(hardware-dump): Validar via dump SysEx 0x29 do slot 17 os índices exatos (0..7) dos knobs
    # do RECTI_ORG (incluindo PRES) e confirmar os defaults seguros de gain staging (VOL 70-85, GAIN >= 65).
    "RECTI_ORG": EffectSpec(
        id="RECTI_ORG",
        zoom_name="RECTI ORG",
        zoom_id=0x04000071,
        category="AMP",
        dsp_cost=42,
        params=[
            ParamSpec(name="BASS", min_val=0, max_val=100, default=48, index=0),
            ParamSpec(name="MID", min_val=0, max_val=100, default=68, index=1),
            ParamSpec(name="TREBLE", min_val=0, max_val=100, default=65, index=2),
            ParamSpec(name="GAIN", min_val=0, max_val=100, default=65, index=3),
            ParamSpec(name="VOL", min_val=0, max_val=100, default=75, index=4),
        ],
    ),
    "MS4X12": EffectSpec(
        id="MS4X12",
        zoom_name="MS4x12",
        zoom_id=0x05000010,
        category="CABINET",
        dsp_cost=22,
        params=[
            ParamSpec(name="MIC", min_val=0, max_val=1, default=1, index=0),  # 0=OFF, 1=ON
            ParamSpec(name="D57_D421", min_val=0, max_val=100, default=50, index=1),
            ParamSpec(name="HI", min_val=0, max_val=100, default=55, index=2),
            ParamSpec(name="LO", min_val=0, max_val=100, default=55, index=3),
        ],
    ),
    "CHORUS": EffectSpec(
        id="CHORUS",
        zoom_name="Chorus",
        zoom_id=0x06000020,
        category="MODULATION",
        dsp_cost=12,
        params=[
            ParamSpec(name="DEPTH", min_val=0, max_val=100, default=35, index=0),
            ParamSpec(name="RATE", min_val=1, max_val=50, default=25, index=1),
            ParamSpec(name="TONE", min_val=0, max_val=100, default=60, index=2),
            ParamSpec(name="MIX", min_val=0, max_val=100, default=35, index=3),
        ],
    ),
    "ANALOG_DELAY": EffectSpec(
        id="ANALOG_DELAY",
        zoom_name="AnalogDly",
        zoom_id=0x08000021,
        category="DELAY_REVERB",
        dsp_cost=16,
        params=[
            ParamSpec(name="TIME", min_val=1, max_val=3000, default=320, index=0),
            ParamSpec(name="F_B", min_val=0, max_val=100, default=30, index=1),
            ParamSpec(name="MIX", min_val=0, max_val=100, default=25, index=2),
            ParamSpec(name="TAIL", min_val=0, max_val=1, default=1, index=3),  # 0=OFF, 1=ON
        ],
    ),
}