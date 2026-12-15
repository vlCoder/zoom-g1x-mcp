from contextlib import contextmanager
import copy
import os
import re
import struct
import threading
import time
import zlib
from typing import Any
import mido
from catalog import EFFECTS_CATALOG
from validator import PatchConfig

# Cabeçalho SysEx da família Zoom G1/G1X Four (ZT2)
ZOOM_SYSEX_HEADER = [0x52, 0x00, 0x6E]
SYSEX_EDITOR_ON = ZOOM_SYSEX_HEADER + [0x50]
SYSEX_EDITOR_OFF = ZOOM_SYSEX_HEADER + [0x51]

# Tamanho fixo do buffer de patch e tamanho de banco no protocolo zoom-zt2 (G1/G1X Four)
ZT2_PATCH_BUFFER_SIZE = 760
ZT2_BANK_SIZE = 10
# Timeouts explícitos para evitar travamento da interface USB-MIDI
MIDI_LOCK_TIMEOUT_SEC = 2.5
MIDI_READ_TIMEOUT_SEC = 2.0
# Máscara de dispositivo alvo no cabeçalho PTCF (0x20 = Zoom G1X Four)
G1X_FOUR_TARGET_MASK = 0x00000020
# Bloco PPRM padrão de fábrica da G1X Four (volume 100, tempo 120, sem roteamento extra)
DEFAULT_PPRM_DATA = bytes.fromhex("0000000000000000b20c0100")
# Largura em bits dos 8 parâmetros dentro de cada entrada EDTB de 24 bytes (little-endian)
EDTB_PARAM_BIT_WIDTHS = (12, 12, 12, 12, 12, 8, 8, 8)


def encode_7bit(data: bytes) -> list[int]:
    """
    Codifica dados binários 8-bit para o formato SysEx 7-bit da família Zoom ZT2.
    A cada grupo de até 7 bytes, um byte de cabeçalho precede o bloco carregando os
    MSBs (bit 7) de cada byte nas posições 6..0, seguido pelos bytes mascarados com 0x7F.
    """
    encoded: list[int] = []
    for i in range(0, len(data), 7):
        chunk = data[i : i + 7]
        high_bits = 0
        payload = []
        for idx, byte in enumerate(chunk):
            if byte & 0x80:
                high_bits |= 1 << (6 - idx)
            payload.append(byte & 0x7F)
        encoded.append(high_bits)
        encoded.extend(payload)
    return encoded


def decode_7bit(data: list[int] | bytes) -> bytes:
    """Decodifica payload SysEx 7-bit da família Zoom ZT2 de volta para bytes 8-bit."""
    decoded = bytearray()
    i = 0
    total = len(data)
    while i < total:
        high_bits = data[i]
        i += 1
        for idx in range(7):
            if i >= total:
                break
            byte = data[i] | (((high_bits >> (6 - idx)) & 1) << 7)
            decoded.append(byte)
            i += 1
    return bytes(decoded)


def _pack_edtb_entry(effect_id: int, enabled: bool, param_values: list[int]) -> bytes:
    """
    Empacota uma entrada EDTB de 24 bytes (192 bits little-endian) da família Zoom ZT2:
      - bit 0: enabled (1 bit)
      - bits 1..28: effect_id (28 bits)
      - bit 29: reservado (0)
      - bits 30..113: param1..param8 (12, 12, 12, 12, 12, 8, 8, 8 bits)
      - bits 114..191: padding (0)
    """
    value = 1 if enabled else 0
    value |= (effect_id & 0x0FFFFFFF) << 1

    bit_pos = 30
    for idx, width in enumerate(EDTB_PARAM_BIT_WIDTHS):
        p_val = param_values[idx] if idx < len(param_values) else 0
        mask = (1 << width) - 1
        value |= (p_val & mask) << bit_pos
        bit_pos += width

    return value.to_bytes(24, byteorder="little")


def build_zptc_binary(patch: PatchConfig) -> bytes:
    """
    Compila um PatchConfig para o formato binário oficial PTCF (.zptc) da Zoom G1X Four,
    compatível com o projeto zoom-zt2 e com o comando SysEx 0x28.
    Sempre empacota os 5 slots nativos (preenchendo slots vazios com 0x00000000).
    """
    max_slots = 5

    # Lista de 5 IDs reais de 32-bit (little-endian) e 5 entradas EDTB bit-packed de 24 bytes
    effect_ids_buf = bytearray()
    edtb_buf = bytearray()

    for i in range(max_slots):
        if i < len(patch.effects):
            slot_cfg = patch.effects[i]
            spec = EFFECTS_CATALOG[slot_cfg.effect_id]
            effect_ids_buf.extend(struct.pack("<I", spec.zoom_id))

            param_values = [0] * 8
            for p_spec in spec.params:
                raw_val = slot_cfg.params[p_spec.name]
                # Parâmetros com faixa negativa (ex.: -12..12 do GT_GEQ7) são armazenados com offset no EDTB
                encoded_val = raw_val - p_spec.min_val if p_spec.min_val < 0 else raw_val
                param_values[p_spec.index] = encoded_val

            edtb_buf.extend(_pack_edtb_entry(spec.zoom_id, slot_cfg.enabled, param_values))
        else:
            effect_ids_buf.extend(struct.pack("<I", 0))
            edtb_buf.extend(b"\x00" * 24)

    # Nome do patch em exatamente 10 caracteres ASCII (espaço à direita)
    name_bytes = patch.name.encode("ascii", errors="ignore")[:10].ljust(10, b" ")

    # Sub-blocos após a lista de IDs: TXJ1, TXE1, EDTB, PPRM
    chunks = bytearray()
    chunks.extend(b"TXJ1" + struct.pack("<I", 0))
    chunks.extend(b"TXE1" + struct.pack("<I", 0))
    chunks.extend(b"EDTB" + struct.pack("<I", len(edtb_buf)) + edtb_buf)
    chunks.extend(b"PPRM" + struct.pack("<I", len(DEFAULT_PPRM_DATA)) + DEFAULT_PPRM_DATA)

    # Corpo após os 8 primeiros bytes ("PTCF" + total_size)
    ptcf_body = bytearray()
    ptcf_body.extend(struct.pack("<I", 1))  # Versão do container PTCF
    ptcf_body.extend(struct.pack("<I", max_slots))  # Sempre 5 slots nativos na G1X Four
    ptcf_body.extend(struct.pack("<I", G1X_FOUR_TARGET_MASK))  # Target G1X Four (0x20)
    ptcf_body.extend(b"\x00" * 6)  # Padding/reservado (6 bytes)
    ptcf_body.extend(name_bytes)  # Nome do patch (10 bytes ASCII)
    ptcf_body.extend(effect_ids_buf)  # IDs dos efeitos (5 * 4 = 20 bytes)
    ptcf_body.extend(chunks)

    total_size = 8 + len(ptcf_body)
    return b"PTCF" + struct.pack("<I", total_size) + bytes(ptcf_body)


_CATALOG_BY_ZOOM_ID = {spec.zoom_id: spec for spec in EFFECTS_CATALOG.values()}


def _unpack_edtb_entry(entry: bytes) -> tuple[bool, int, list[int]]:
    """Desempacota uma entrada EDTB de 24 bytes (192 bits little-endian)."""
    value = int.from_bytes(entry, byteorder="little")
    enabled = bool(value & 1)
    effect_id = (value >> 1) & 0x0FFFFFFF

    params: list[int] = []
    bit_pos = 30
    for width in EDTB_PARAM_BIT_WIDTHS:
        mask = (1 << width) - 1
        params.append((value >> bit_pos) & mask)
        bit_pos += width

    return enabled, effect_id, params


def parse_ptcf_binary(raw: bytes, slot_number: int) -> dict[str, Any]:
    """
    Converte um buffer binário PTCF (de SysEx 0x29, 0x46 ou arquivo .zptc) para o
    formato JSON compatível com a entidade Patch do front-end 16-Bit Studio.
    """
    if len(raw) < 40 or raw[:4] != b"PTCF":
        raise ValueError("Buffer PTCF inválido ou truncado.")

    name = raw[26:36].decode("ascii", errors="replace").ljust(10)[:10]
    edtb_pos = raw.find(b"EDTB")
    effects: list[dict[str, Any]] = []

    if edtb_pos != -1 and len(raw) >= edtb_pos + 8:
        edtb_len = struct.unpack("<I", raw[edtb_pos + 4 : edtb_pos + 8])[0]
        edtb_data = raw[edtb_pos + 8 : edtb_pos + 8 + edtb_len]
        num_entries = min(5, len(edtb_data) // 24)

        for idx in range(num_entries):
            entry = edtb_data[idx * 24 : (idx + 1) * 24]
            enabled, zoom_id, raw_params = _unpack_edtb_entry(entry)
            # Ignora slots vazios (0x0) e placeholders internos de 1U amp (0x1)
            if zoom_id in (0x00000000, 0x00000001):
                continue

            spec = _CATALOG_BY_ZOOM_ID.get(zoom_id)
            slot_idx = len(effects)
            if slot_idx >= 5:
                break

            if spec is not None:
                parameters = [
                    {
                        "id": str(p.index),
                        "name": p.name,
                        "value": (
                            (raw_params[p.index] + p.min_val if p.min_val < 0 else raw_params[p.index])
                            if p.index < len(raw_params)
                            else p.default
                        ),
                        "min": p.min_val,
                        "max": p.max_val,
                        "defaultValue": p.default,
                    }
                    for p in spec.params
                ]
                effects.append(
                    {
                        "slotIndex": slot_idx,
                        "effectId": spec.id,
                        "name": spec.zoom_name,
                        "category": spec.category,
                        "bypassed": not enabled,
                        "dspCost": spec.dsp_cost,
                        "parameters": parameters,
                    }
                )
            else:
                effects.append(
                    {
                        "slotIndex": slot_idx,
                        "effectId": f"FX_{zoom_id:08X}",
                        "name": f"FX {zoom_id:08X}",
                        "category": "DYNAMICS",
                        "bypassed": not enabled,
                        "dspCost": 10,
                        "parameters": [
                            {
                                "id": str(i),
                                "name": f"P{i + 1}",
                                "value": raw_params[i],
                                "min": 0,
                                "max": 100,
                                "defaultValue": raw_params[i],
                            }
                            for i in range(4)
                        ],
                    }
                )

    return {
        "slotNumber": slot_number,
        "name": name,
        "effects": effects,
        "isDirty": False,
    }


class ZoomMidiBridge:
    """Gerencia a comunicação USB-MIDI e a exportação de patches."""

    def __init__(self, export_dir: str = "patches"):
        self.export_dir = export_dir
        self._midi_lock = threading.Lock()
        self._active_slot = 17
        os.makedirs(self.export_dir, exist_ok=True)

    def _find_zoom_ports(self):
        outs = [p for p in mido.get_output_names() if "ZOOM" in p.upper()]
        ins = [p for p in mido.get_input_names() if "ZOOM" in p.upper()]
        return (outs[0] if outs else None), (ins[0] if ins else None)

    def is_connected(self) -> bool:
        out_p, _ = self._find_zoom_ports()
        return out_p is not None

    @contextmanager
    def _editor_session(self):
        """
        Abre a porta MIDI de saída da Zoom G1X Four em Editor Mode (0x50) com timeout
        explícito de lock e garante, via try...finally, o envio de saída do Editor Mode
        (0x51) e o fechamento seguro da porta mesmo em caso de erro.
        """
        if not self._midi_lock.acquire(timeout=MIDI_LOCK_TIMEOUT_SEC):
            raise TimeoutError("Timeout aguardando lock da porta USB-MIDI da Zoom G1X Four.")
        try:
            out_p, _ = self._find_zoom_ports()
            if not out_p:
                raise RuntimeError("Zoom G1X Four não encontrada nas portas MIDI de saída.")

            port = mido.open_output(out_p)
            try:
                port.send(mido.Message("sysex", data=SYSEX_EDITOR_ON))
                time.sleep(0.06)
                yield port
            finally:
                try:
                    port.send(mido.Message("sysex", data=SYSEX_EDITOR_OFF))
                    time.sleep(0.05)
                except Exception:
                    pass
                finally:
                    try:
                        port.close()
                    except Exception:
                        pass
        finally:
            self._midi_lock.release()

    @contextmanager
    def _editor_duplex_session(self):
        """
        Abre portas MIDI de entrada e saída em Editor Mode (0x50) com timeout explícito
        de lock, garantindo saída do Editor Mode (0x51) e fechamento seguro no finally.
        """
        if not self._midi_lock.acquire(timeout=MIDI_LOCK_TIMEOUT_SEC):
            raise TimeoutError("Timeout aguardando lock bidirecional da porta USB-MIDI.")
        try:
            out_p, in_p = self._find_zoom_ports()
            if not out_p or not in_p:
                raise RuntimeError("Portas MIDI bidirecionais da Zoom G1X Four não encontradas.")

            outport = None
            inport = None
            try:
                outport = mido.open_output(out_p)
                inport = mido.open_input(in_p)
                while inport.poll() is not None:
                    pass
                outport.send(mido.Message("sysex", data=SYSEX_EDITOR_ON))
                time.sleep(0.06)
                yield outport, inport
            finally:
                if outport is not None:
                    try:
                        outport.send(mido.Message("sysex", data=SYSEX_EDITOR_OFF))
                        time.sleep(0.05)
                    except Exception:
                        pass
                    try:
                        outport.close()
                    except Exception:
                        pass
                if inport is not None:
                    try:
                        inport.close()
                    except Exception:
                        pass
        finally:
            self._midi_lock.release()

    @staticmethod
    def _wait_for_sysex(inport, predicate, timeout: float = MIDI_READ_TIMEOUT_SEC):
        """Aguarda uma mensagem SysEx compatível até o timeout explícito sem bloquear indefinidamente."""
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            msg = inport.poll()
            if msg is not None:
                if msg.type == "sysex" and predicate(msg.data):
                    return msg
            else:
                time.sleep(0.01)
        return None

    @staticmethod
    def _validate_writable_slot(slot: int) -> None:
        if 0 <= slot <= 9:
            raise ValueError(
                f"Slot {slot} é um slot de fábrica (0–9) protegido contra gravação. "
                "Use slots graváveis da Zoom G1X Four (10 a 59)."
            )
        if not (10 <= slot <= 59):
            raise ValueError(
                f"Slot {slot} inválido: use a numeração real gravável do visor (10 a 59)."
            )

    @staticmethod
    def _slot_to_bank_loc(slot: int) -> tuple[int, int, int]:
        """
        Converte a numeração real do visor da G1X Four (10 a 59) para o índice interno
        (0 a 49), banco (0 a 4) e posição no banco (0 a 9).
        """
        ZoomMidiBridge._validate_writable_slot(slot)
        internal_index = slot - 10
        bank = internal_index // ZT2_BANK_SIZE
        loc = internal_index % ZT2_BANK_SIZE
        return internal_index, bank, loc

    @staticmethod
    def _normalize_patch_name(raw_name: str) -> str:
        """Normaliza o nome do patch para exatamente 10 caracteres ASCII maiúsculos."""
        cleaned = re.sub(r"[^A-Z0-9 _\-/.+#&!()']", "", raw_name.upper())
        return cleaned[:10].ljust(10, " ")

    def _build_flash_upload_packet(
        self, slot: int, ptcf_bytes: bytes
    ) -> tuple[list[int], int, int]:
        """Monta o pacote SysEx 0x45 (886 bytes) com codificação 7-bit e CRC-32 invertido."""
        _, bank, loc = self._slot_to_bank_loc(slot)
        padded_ptcf = ptcf_bytes[:ZT2_PATCH_BUFFER_SIZE].ljust(ZT2_PATCH_BUFFER_SIZE, b"\x00")
        encoded_payload = encode_7bit(padded_ptcf)
        crc = (~zlib.crc32(padded_ptcf)) & 0xFFFFFFFF
        crc_bytes = [(crc >> (7 * i)) & 0x7F for i in range(5)]
        psize = ZT2_PATCH_BUFFER_SIZE

        packet = (
            ZOOM_SYSEX_HEADER
            + [
                0x45,
                0x00,
                0x00,
                bank & 0x7F,
                (bank >> 7) & 0x7F,
                loc & 0x7F,
                (loc >> 7) & 0x7F,
                psize & 0x7F,
                (psize >> 7) & 0x7F,
            ]
            + encoded_payload
            + crc_bytes
        )
        return packet, bank, loc

    def _write_raw_ptcf_to_slot(
        self, slot: int, ptcf_bytes: bytes, select_after: bool = False
    ) -> bool:
        """Grava um buffer PTCF diretamente na memória Flash do slot via SysEx 0x45."""
        self._validate_writable_slot(slot)
        if not self.is_connected():
            return False

        flash_upload_packet, bank, loc = self._build_flash_upload_packet(slot, ptcf_bytes)
        with self._editor_session() as port:
            temp_loc = (loc + 1) % ZT2_BANK_SIZE
            port.send(mido.Message("control_change", control=32, value=bank))
            port.send(mido.Message("program_change", program=temp_loc))
            time.sleep(0.1)

            port.send(mido.Message("sysex", data=flash_upload_packet))
            time.sleep(0.22)

            if select_after or slot == self._active_slot:
                port.send(mido.Message("control_change", control=32, value=bank))
                port.send(mido.Message("program_change", program=loc))
                time.sleep(0.1)
                self._active_slot = slot
        return True

    def _read_raw_ptcf_from_slot(
        self, slot: int, timeout: float = MIDI_READ_TIMEOUT_SEC
    ) -> bytes | None:
        """Lê o buffer binário PTCF bruto diretamente da memória Flash do slot via SysEx 0x46."""
        self._validate_writable_slot(slot)
        if not self.is_connected():
            return None

        _, bank, loc = self._slot_to_bank_loc(slot)
        with self._editor_duplex_session() as (outport, inport):
            while inport.poll() is not None:
                pass
            outport.send(
                mido.Message(
                    "sysex",
                    data=ZOOM_SYSEX_HEADER
                    + [0x46, 0x00, 0x00, bank & 0x7F, (bank >> 7) & 0x7F, loc & 0x7F, (loc >> 7) & 0x7F],
                )
            )
            msg = self._wait_for_sysex(
                inport,
                lambda d: len(d) == 886 and d[3] == 0x45,
                timeout=timeout,
            )
            if msg is not None:
                return decode_7bit(list(msg.data)[12:881])
        return None

    def switch_to_slot(self, slot: int) -> bool:
        """Envia Bank Select (CC 32) + Program Change para mudar o patch ativo no visor (10 a 59)."""
        if not self.is_connected():
            return False

        _, bank, loc = self._slot_to_bank_loc(slot)
        with self._editor_session() as port:
            port.send(mido.Message("control_change", control=32, value=bank))
            port.send(mido.Message("program_change", program=loc))
            time.sleep(0.08)
        return True

    def deploy_patch(self, patch: PatchConfig, dry_run: bool = False) -> dict:
        """
        Salva o .zptc localmente e grava o patch PTCF permanentemente na memória Flash
        do slot alvo (numeração do visor: 10 a 59) usando o protocolo oficial zoom-zt2
        (SysEx 0x45 + CRC-32 invertido).
        """
        zptc_bytes = build_zptc_binary(patch)
        safe_filename = f"slot_{patch.slot:02d}_{patch.name.strip().replace(' ', '_')}.zptc"
        file_path = os.path.join(self.export_dir, safe_filename)

        with open(file_path, "wb") as f:
            f.write(zptc_bytes)

        sent_live = False
        if not dry_run and self.is_connected():
            # Preenche o buffer PTCF para 760 bytes e aplica codificação 7-bit do protocolo ZT2
            padded_ptcf = zptc_bytes.ljust(ZT2_PATCH_BUFFER_SIZE, b"\x00")
            encoded_payload = encode_7bit(padded_ptcf)

            # Checksum oficial zoom-zt2: CRC-32 invertido sobre os 760 bytes em 5 bytes 7-bit LE
            crc = (~zlib.crc32(padded_ptcf)) & 0xFFFFFFFF
            crc_bytes = [(crc >> (7 * i)) & 0x7F for i in range(5)]

            _, bank, loc = self._slot_to_bank_loc(patch.slot)
            psize = ZT2_PATCH_BUFFER_SIZE

            # Pacote SysEx 0x45 oficial (equivalente ao zoomzt2.py -P)
            flash_upload_packet = (
                ZOOM_SYSEX_HEADER
                + [
                    0x45,
                    0x00,
                    0x00,
                    bank & 0x7F,
                    (bank >> 7) & 0x7F,
                    loc & 0x7F,
                    (loc >> 7) & 0x7F,
                    psize & 0x7F,
                    (psize >> 7) & 0x7F,
                ]
                + encoded_payload
                + crc_bytes
            )

            with self._editor_session() as port:
                # 1. Muda brevemente para um slot vizinho antes do 0x45 para evitar que o
                #    Auto-Save/RAM do slot ativo ignore ou sobrescreva a gravação em Flash.
                temp_loc = (loc + 1) % ZT2_BANK_SIZE
                port.send(mido.Message("control_change", control=32, value=bank))
                port.send(mido.Message("program_change", program=temp_loc))
                time.sleep(0.12)

                # 2. Grava o patch PTCF diretamente na memória Flash do slot (SysEx 0x45)
                port.send(mido.Message("sysex", data=flash_upload_packet))
                time.sleep(0.25)

                # 3. Seleciona o slot recém-gravado para recarregar da Flash e exibir no LCD
                port.send(mido.Message("control_change", control=32, value=bank))
                port.send(mido.Message("program_change", program=loc))
                time.sleep(0.12)

            sent_live = True
            self._active_slot = patch.slot

        return {
            "status": "success",
            "slot": patch.slot,
            "patch_name": patch.name.strip(),
            "saved_file": file_path,
            "sent_to_hardware": sent_live,
            "dsp_usage_percent": sum(EFFECTS_CATALOG[e.effect_id].dsp_cost for e in patch.effects),
        }

    def read_current_patch(
        self, slot_number: int | None = None, timeout: float = MIDI_READ_TIMEOUT_SEC
    ) -> dict[str, Any] | None:
        """Lê o patch ativo na RAM da G1X Four via SysEx 0x29 com timeout explícito e saída 0x51."""
        if not self.is_connected():
            return None

        target_slot = slot_number if slot_number is not None else self._active_slot
        with self._editor_duplex_session() as (outport, inport):
            if slot_number is not None:
                _, bank, loc = self._slot_to_bank_loc(slot_number)
                outport.send(mido.Message("control_change", control=32, value=bank))
                outport.send(mido.Message("program_change", program=loc))
                time.sleep(0.1)
                self._active_slot = slot_number

            while inport.poll() is not None:
                pass
            outport.send(mido.Message("sysex", data=ZOOM_SYSEX_HEADER + [0x29]))
            msg = self._wait_for_sysex(
                inport,
                lambda d: len(d) > 10 and d[3] == 0x28,
                timeout=timeout,
            )
            if msg is not None:
                raw = decode_7bit(list(msg.data)[4:])
                return parse_ptcf_binary(raw, target_slot)
        return None

    def read_flash_patch(
        self, slot: int, timeout: float = MIDI_READ_TIMEOUT_SEC
    ) -> dict[str, Any] | None:
        """Lê um slot diretamente da memória Flash via SysEx 0x46 com timeout explícito."""
        if not self.is_connected():
            return None

        _, bank, loc = self._slot_to_bank_loc(slot)
        with self._editor_duplex_session() as (outport, inport):
            while inport.poll() is not None:
                pass
            outport.send(
                mido.Message(
                    "sysex",
                    data=ZOOM_SYSEX_HEADER
                    + [0x46, 0x00, 0x00, bank & 0x7F, (bank >> 7) & 0x7F, loc & 0x7F, (loc >> 7) & 0x7F],
                )
            )
            msg = self._wait_for_sysex(
                inport,
                lambda d: len(d) == 886 and d[3] == 0x45,
                timeout=timeout,
            )
            if msg is not None:
                raw = decode_7bit(list(msg.data)[12:881])
                return parse_ptcf_binary(raw, slot)
        return None

    def set_live_parameter(self, slot_index: int, param_id: int, value: int) -> bool:
        """Envia atualização ao vivo de parâmetro na RAM via SysEx 0x31 (com saída 0x51 segura)."""
        if not self.is_connected():
            return False

        clamped_slot = max(0, min(4, int(slot_index)))
        clamped_val = max(0, min(3000, int(value)))
        with self._editor_session() as port:
            port.send(
                mido.Message(
                    "sysex",
                    data=ZOOM_SYSEX_HEADER
                    + [
                        0x31,
                        clamped_slot,
                        (int(param_id) + 2) & 0x7F,
                        clamped_val & 0x7F,
                        (clamped_val >> 7) & 0x7F,
                    ],
                )
            )
            time.sleep(0.03)
        return True

    def set_live_bypass(self, slot_index: int, bypassed: bool) -> bool:
        """Liga/desliga (bypass) um bloco de efeito ao vivo na RAM via SysEx 0x31."""
        if not self.is_connected():
            return False

        clamped_slot = max(0, min(4, int(slot_index)))
        with self._editor_session() as port:
            port.send(
                mido.Message(
                    "sysex",
                    data=ZOOM_SYSEX_HEADER + [0x31, clamped_slot, 0x00, 0x00 if bypassed else 0x01, 0x00],
                )
            )
            time.sleep(0.03)
        return True

    def list_saved_patches(self) -> list[dict[str, Any]]:
        """Lista os arquivos .zptc exportados localmente em export_dir."""
        results: list[dict[str, Any]] = []
        if not os.path.isdir(self.export_dir):
            return results

        for fname in sorted(os.listdir(self.export_dir)):
            if not fname.lower().endswith(".zptc"):
                continue
            fpath = os.path.join(self.export_dir, fname)
            match = re.match(r"^slot_(\d+)_", fname)
            slot_num = int(match.group(1)) if match else 17
            try:
                with open(fpath, "rb") as f:
                    raw = f.read()
                parsed = parse_ptcf_binary(raw, slot_num)
                results.append(
                    {
                        "filename": fname,
                        "path": fpath,
                        "slotNumber": slot_num,
                        "name": parsed["name"],
                        "effectCount": len(parsed["effects"]),
                    }
                )
            except Exception:
                results.append(
                    {
                        "filename": fname,
                        "path": fpath,
                        "slotNumber": slot_num,
                        "name": fname[:10].ljust(10),
                        "effectCount": 0,
                    }
                )
        return results

    def get_device_status(self) -> dict[str, Any]:
        """Retorna status USB-MIDI, firmware, slot ativo e leitura 0x29 do patch atual."""
        out_p, in_p = self._find_zoom_ports()
        connected = out_p is not None and in_p is not None
        current_patch = self.read_current_patch(self._active_slot) if connected else None
        return {
            "device": "Zoom G1X Four",
            "firmware": "2.00",
            "connected": connected,
            "midi_output": out_p,
            "midi_input": in_p,
            "active_slot": self._active_slot,
            "current_patch": current_patch,
        }

    def clear_flash_slots(self, slots: list[int]) -> dict[str, Any]:
        """Grava patch vazio ('EMPTY     ', 0 efeitos) na Flash dos slots válidos (10..59)."""
        if not slots:
            raise ValueError("Informe ao menos um slot entre 10 e 59 para limpar.")
        unique_slots = sorted(set(slots))
        for s in unique_slots:
            self._validate_writable_slot(s)

        empty_patch = PatchConfig(slot=unique_slots[0], name="EMPTY     ", effects=[])
        empty_ptcf = build_zptc_binary(empty_patch)

        sent_any = False
        for s in unique_slots:
            if self._write_raw_ptcf_to_slot(s, empty_ptcf, select_after=False):
                sent_any = True

        # Force refresh do visor LCD físico da Zoom G1X Four via Program Change
        if sent_any:
            refresh_slot = (
                self._active_slot if self._active_slot in unique_slots else unique_slots[0]
            )
            self.switch_to_slot(refresh_slot)
            self._active_slot = refresh_slot

        return {
            "status": "success",
            "operation": "clear",
            "cleared_slots": unique_slots,
            "sent_to_hardware": sent_any,
        }

    def copy_flash_slot(self, source_slot: int, target_slots: list[int]) -> dict[str, Any]:
        """Lê o patch de source_slot (0x29 se ativo, senão 0x46) e grava cópia exata via 0x45."""
        self._validate_writable_slot(source_slot)
        if not target_slots:
            raise ValueError("Informe ao menos um slot de destino entre 10 e 59.")
        unique_targets = [s for s in dict.fromkeys(target_slots) if s != source_slot]
        for s in unique_targets:
            self._validate_writable_slot(s)

        raw_ptcf = self._read_raw_ptcf_from_slot(source_slot)
        if raw_ptcf is None:
            raise RuntimeError(
                f"Não foi possível ler o slot {source_slot} da Zoom G1X Four (verifique a conexão USB-MIDI)."
            )

        patch_name = raw_ptcf[26:36].decode("ascii", errors="replace")
        sent_any = False
        for dst in unique_targets:
            if self._write_raw_ptcf_to_slot(dst, raw_ptcf, select_after=False):
                sent_any = True

        return {
            "status": "success",
            "operation": "copy",
            "source_slot": source_slot,
            "target_slots": unique_targets,
            "patch_name": patch_name.strip(),
            "sent_to_hardware": sent_any,
        }

    def move_flash_slot(self, source_slot: int, target_slot: int) -> dict[str, Any]:
        """Copia source_slot para target_slot e limpa source_slot ('EMPTY     ')."""
        self._validate_writable_slot(source_slot)
        self._validate_writable_slot(target_slot)
        if source_slot == target_slot:
            raise ValueError("Slot de origem e destino são iguais.")

        copy_res = self.copy_flash_slot(source_slot, [target_slot])
        self.clear_flash_slots([source_slot])
        return {
            "status": "success",
            "operation": "move",
            "source_slot": source_slot,
            "target_slot": target_slot,
            "patch_name": copy_res["patch_name"],
            "sent_to_hardware": copy_res["sent_to_hardware"],
        }

    def swap_flash_slots(self, slot_a: int, slot_b: int) -> dict[str, Any]:
        """Lê ambos os slots (10..59) e grava um no lugar do outro via 0x45."""
        self._validate_writable_slot(slot_a)
        self._validate_writable_slot(slot_b)
        if slot_a == slot_b:
            raise ValueError("Os dois slots para troca devem ser diferentes.")

        raw_a = self._read_raw_ptcf_from_slot(slot_a)
        raw_b = self._read_raw_ptcf_from_slot(slot_b)
        if raw_a is None or raw_b is None:
            raise RuntimeError(
                f"Não foi possível ler os slots {slot_a} e {slot_b} da Zoom G1X Four."
            )

        # Isola snapshots profundos antes de qualquer gravação em Flash (0x45)
        snapshot_a = bytes(copy.deepcopy(raw_a))
        snapshot_b = bytes(copy.deepcopy(raw_b))

        name_a = snapshot_a[26:36].decode("ascii", errors="replace").strip()
        name_b = snapshot_b[26:36].decode("ascii", errors="replace").strip()

        ok_a = self._write_raw_ptcf_to_slot(slot_b, snapshot_a, select_after=False)
        ok_b = self._write_raw_ptcf_to_slot(slot_a, snapshot_b, select_after=False)
        if ok_a and ok_b and self._active_slot in (slot_a, slot_b):
            self.switch_to_slot(self._active_slot)
        return {
            "status": "success",
            "operation": "swap",
            "slot_a": slot_a,
            "slot_b": slot_b,
            "name_a": name_a,
            "name_b": name_b,
            "sent_to_hardware": ok_a and ok_b,
        }

    def rename_flash_slot(self, slot: int, new_name: str) -> dict[str, Any]:
        """Lê o slot, normaliza new_name (10 chars ASCII maiúsculos) e regrava via 0x45."""
        self._validate_writable_slot(slot)
        normalized = self._normalize_patch_name(new_name)
        if not normalized.strip():
            raise ValueError("Novo nome inválido: informe ao menos 1 caractere ASCII válido.")

        raw_ptcf = self._read_raw_ptcf_from_slot(slot)
        if raw_ptcf is None:
            raise RuntimeError(
                f"Não foi possível ler o slot {slot} da Zoom G1X Four para renomear."
            )

        updated = bytearray(raw_ptcf)
        updated[26:36] = normalized.encode("ascii")
        sent = self._write_raw_ptcf_to_slot(slot, bytes(updated), select_after=False)
        return {
            "status": "success",
            "operation": "rename",
            "slot": slot,
            "new_name": normalized,
            "sent_to_hardware": sent,
        }
