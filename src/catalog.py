from typing import Dict, List, Literal
from pydantic import BaseModel


class ParamSpec(BaseModel):
    """Define os limites de um knob individual dentro de um pedal."""

    name: str
    min_val: int
    max_val: int
    default: int
    index: int  # Posição exata do parâmetro no bloco EDTB da Zoom G1X Four (0 a 7)


class EffectSpec(BaseModel):
    """Define a ficha técnica completa de um pedal/amp/cabinet da Zoom G1X Four."""

    id: str  # Nome amigável (ex: "RECTI_ORG")
    zoom_name: str  # Nome exato no visor da Zoom (ex: "RECTI ORG")
    zoom_id: int  # ID hexadecimal real do firmware 2.00 da G1X Four
    category: Literal["DYNAMICS", "DRIVE", "AMP", "CABINET", "MODULATION", "DELAY_REVERB"]
    dsp_cost: int  # Custo aproximado de processamento (máx. total do patch = 100)
    params: List[ParamSpec]


# Catálogo calibrado via dump SysEx 0x29/0x46 direto da Zoom G1X Four (Firmware 2.00)
EFFECTS_CATALOG: Dict[str, EffectSpec] = {
    "ZNR": EffectSpec(
        id="ZNR",
        zoom_name="ZNR",
        zoom_id=0x01000040,
        category="DYNAMICS",
        dsp_cost=8,
        params=[
            ParamSpec(name="DETCT", min_val=0, max_val=1, default=0, index=0),  # 0=GTRIN, 1=EFXIN
            ParamSpec(name="DEPTH", min_val=0, max_val=100, default=100, index=1),
            ParamSpec(name="THRSH", min_val=0, max_val=100, default=30, index=2),
            ParamSpec(name="DECAY", min_val=0, max_val=100, default=0, index=3),
        ],
    ),
    "TS_DRIVE": EffectSpec(
        id="TS_DRIVE",
        zoom_name="TS Drive",
        zoom_id=0x03000010,
        category="DRIVE",
        dsp_cost=14,
        params=[
            ParamSpec(name="GAIN", min_val=0, max_val=100, default=10, index=0),
            ParamSpec(name="BOOST", min_val=0, max_val=1, default=0, index=1),  # 0=OFF, 1=ON
            ParamSpec(name="TONE", min_val=0, max_val=100, default=65, index=2),
            ParamSpec(name="VOL", min_val=0, max_val=100, default=75, index=3),
        ],
    ),
    "NYC_MUFF": EffectSpec(
        id="NYC_MUFF",
        zoom_name="NYC Muff",
        zoom_id=0x030000D0,
        category="DRIVE",
        dsp_cost=14,
        params=[
            ParamSpec(name="SUSTAIN", min_val=0, max_val=100, default=75, index=0),
            ParamSpec(name="TONE", min_val=0, max_val=100, default=55, index=1),
            ParamSpec(name="BAL", min_val=0, max_val=100, default=100, index=2),
            ParamSpec(name="VOL", min_val=0, max_val=100, default=75, index=3),
        ],
    ),
    "MS_800": EffectSpec(
        id="MS_800",
        zoom_name="MS 800",
        zoom_id=0x04000011,
        category="AMP",
        dsp_cost=38,
        params=[
            ParamSpec(name="INPUT", min_val=0, max_val=1, default=1, index=0),  # 0=LO, 1=HI
            ParamSpec(name="BASS", min_val=0, max_val=100, default=50, index=1),
            ParamSpec(name="MID", min_val=0, max_val=100, default=70, index=2),
            ParamSpec(name="TREBLE", min_val=0, max_val=100, default=62, index=3),
            ParamSpec(name="PRES", min_val=0, max_val=100, default=55, index=4),
            ParamSpec(name="GAIN", min_val=0, max_val=100, default=60, index=5),
            ParamSpec(name="VOL", min_val=0, max_val=100, default=75, index=6),
        ],
    ),
    "RECTI_ORG": EffectSpec(
        id="RECTI_ORG",
        zoom_name="RECTI ORG",
        zoom_id=0x04000071,
        category="AMP",
        dsp_cost=42,
        params=[
            ParamSpec(name="MODE", min_val=0, max_val=1, default=1, index=0),  # 0=VNTG, 1=MDRN
            ParamSpec(name="BASS", min_val=0, max_val=100, default=46, index=1),
            ParamSpec(name="MID", min_val=0, max_val=100, default=70, index=2),
            ParamSpec(name="TREBLE", min_val=0, max_val=100, default=68, index=3),
            ParamSpec(name="PRES", min_val=0, max_val=100, default=55, index=4),
            ParamSpec(name="GAIN", min_val=0, max_val=100, default=65, index=5),
            ParamSpec(name="VOL", min_val=0, max_val=100, default=75, index=6),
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
            ParamSpec(name="LO", min_val=0, max_val=100, default=52, index=3),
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
            ParamSpec(name="TONE", min_val=0, max_val=10, default=5, index=2),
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
    "AUTO_WAH": EffectSpec(
        id="AUTO_WAH",
        zoom_name="AutoWah",
        zoom_id=0x02000010,
        category="MODULATION",
        dsp_cost=10,
        params=[
            ParamSpec(name="MODE", min_val=0, max_val=1, default=0, index=0),
            ParamSpec(name="SENSE", min_val=1, max_val=10, default=5, index=1),
            ParamSpec(name="RESO", min_val=0, max_val=10, default=5, index=2),
            ParamSpec(name="LEVEL", min_val=0, max_val=100, default=80, index=3),
        ],
    ),
    "GT_GEQ7": EffectSpec(
        id="GT_GEQ7",
        zoom_name="GT GEQ7",
        zoom_id=0x02000054,
        category="DYNAMICS",
        dsp_cost=9,
        params=[
            ParamSpec(name="100Hz", min_val=-12, max_val=12, default=0, index=0),
            ParamSpec(name="200Hz", min_val=-12, max_val=12, default=0, index=1),
            ParamSpec(name="400Hz", min_val=-12, max_val=12, default=0, index=2),
            ParamSpec(name="800Hz", min_val=-12, max_val=12, default=0, index=3),
            ParamSpec(name="1.6kHz", min_val=-12, max_val=12, default=0, index=4),
            ParamSpec(name="3.2kHz", min_val=-12, max_val=12, default=0, index=5),
            ParamSpec(name="6.4kHz", min_val=-12, max_val=12, default=0, index=6),
            ParamSpec(name="VOL", min_val=0, max_val=100, default=80, index=7),
        ],
    ),
}
