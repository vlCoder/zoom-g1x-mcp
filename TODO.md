# Roadmap & Pendências Técnicas — `zoom-g1x-mcp`

Checklist das próximas entregas e calibrações planejadas para a evolução do projeto (com foco na próxima sessão com a **Zoom G1X Four** conectada via USB-MIDI).

---

## Hardware & Protocolo (Próxima Sessão com a G1X Four)

- [ ] **Calibração de Índices EDTB & Gain Staging (`src/catalog.py`)**: Fazer dump SysEx `0x29` do slot `17` ajustado manualmente na pedaleira para mapear os índices exatos (`0..7`) de todos os parâmetros de `RECTI_ORG` (incluindo `PRES`), `TS_DRIVE` (incluindo `BOOST`), `MS_800`, `ZNR`, `MS4X12`, `CHORUS`, `NYC_MUFF` e `ANALOG_DELAY`.
- [ ] **Padronização de Volume/Ganho**: Definir `default_value` seguros de *unity gain* (`VOL`/`Level` entre `70` e `85`, e `GAIN >= 45–50` em amps de rock/metal) após validar os índices reais na placa, evitando qualquer risco de patches mudos.

---

## Produto, Interface & Demonstração

- [ ] **Fase 4 — Front-end Visual (`web/`)**: Criar interface em **React + TypeScript + Vite + Tailwind + Zustand** integrada via **FastAPI/WebSocket** para controle visual de pedais e knobs em tempo real.
- [ ] **Fase 5 — Demo & Documentação**: Gravar vídeo curto mostrando o fluxo completo: *prompt em linguagem natural → knobs sincronizando em tempo real → riff na Epiphone Les Paul Special + Borne Strike 30*.
