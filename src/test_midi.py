import time
import mido

# Cabeçalho oficial SysEx da Zoom para a família G1 Four / G1X Four
# F0 (início SysEx - adicionado pelo mido) | 52 (ID Zoom) | 00 (Device ID) | 6E (Modelo G1/G1X Four)
ZOOM_G1X_HEADER = [0x52, 0x00, 0x6E]


def listar_portas():
    """Lista todas as portas MIDI que o Windows está enxergando no momento."""
    print("=== Portas MIDI de Entrada (Input) ===")
    for nome in mido.get_input_names():
        print(f"  -> {nome}")

    print("\n=== Portas MIDI de Saída (Output) ===")
    for nome in mido.get_output_names():
        print(f"  -> {nome}")


def testar_comunicacao():
    """Encontra a Zoom G1X Four, envia um 'Oi' (Identity Request) e lê a resposta."""
    portas_saida = [p for p in mido.get_output_names() if "ZOOM" in p.upper()]
    portas_entrada = [p for p in mido.get_input_names() if "ZOOM" in p.upper()]

    if not portas_saida or not portas_entrada:
        print(
            "\n[ERRO] Zoom G1X Four não encontrada! Verifique o cabo USB e se ela está ligada."
        )
        return

    nome_out = portas_saida[0]
    nome_in = portas_entrada[0]
    print(f"\n[OK] Conectando em: {nome_out}")

    # Abre os dois canais simultaneamente e garante saída do Editor Mode (0x51) e fechamento seguro
    outport = None
    inport = None
    try:
        outport = mido.open_output(nome_out)
        inport = mido.open_input(nome_in)

        # Comando Universal MIDI Identity Request: pergunta "Quem é você e qual seu firmware?"
        # Bytes: 7E (Universal Non-Real Time), 7F (Todos os canais), 06 (General Info), 01 (Identity Request)
        identity_req = mido.Message("sysex", data=[0x7E, 0x7F, 0x06, 0x01])
        outport.send(identity_req)
        print("[ENVIADO] Pedido de identificação para a pedaleira...")

        # Aguarda até 2 segundos pela resposta da pedaleira
        inicio = time.time()
        while time.time() - inicio < 2.0:
            for msg in inport.iter_pending():
                if msg.type == "sysex":
                    # Converte os bytes recebidos para formato hexadecimal legível (ex: 52 00 6E ...)
                    hex_bytes = " ".join(f"{b:02X}" for b in msg.data)
                    print(f"[RECEBIDO] Resposta da Zoom: F0 {hex_bytes} F7")
                    return
            time.sleep(0.05)

        print(
            "[AVISO] A porta abriu, mas a pedaleira não respondeu ao Identity Request."
        )
    finally:
        if outport is not None:
            try:
                outport.send(mido.Message("sysex", data=ZOOM_G1X_HEADER + [0x51]))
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


if __name__ == "__main__":
    listar_portas()
    testar_comunicacao()