# Roadmap & Pendências Técnicas — `zoom-g1x-mcp`

Checklist de entregas concluídas e próximas evoluções técnicas do projeto (hardware **Zoom G1X Four** via USB-MIDI, servidor **MCP/FastAPI** e estúdio visual **16-Bit Studio** em `web/`).

---

## [x] Concluído — Hardware & Protocolo (Zoom G1X Four)

- [x] **Calibração de Índices EDTB & Gain Staging (`src/catalog.py`)**: Dump SysEx `0x29`/`0x46` do slot `17` e slots de referência mapeando os índices exatos (`0..7`) de todos os parâmetros de `RECTI_ORG` (incluindo `MODE` e `PRES`), `TS_DRIVE` (incluindo `BOOST`), `MS_800`, `ZNR`, `MS4X12`, `CHORUS`, `NYC_MUFF` e `ANALOG_DELAY`.
- [x] **Padronização de Volume/Ganho (`src/validator.py`)**: Travas e `default_value` seguros de *unity gain* (`VOL`/`Level` entre `70` e `85`, e `GAIN >= 45–50` em amps de rock/metal) para evitar patches mudos.

---

## [x] Concluído — Front-end 16-Bit Studio (`web/`)

- [x] **Etapa 1:** Bootstrap Vite + React + TypeScript + Tailwind CSS v4 + Vitest (`yarn`) e Design Tokens 16-bit (`.wood-panel`, `.pixel-bevel`, `.lcd-screen`, fontes `Press Start 2P` e `JetBrains Mono`).
- [x] **Etapa 2:** Camada de Domínio Pura (`web/src/domain/`) — entidades (`Patch`, `EffectSlot`, `EffectParameter`), cálculo de DSP (`NORMAL`/`WARNING`/`OVERLOAD`), regras de cadeia de 5 slots, normalização de 10 caracteres e sistema paramétrico de skins (`NYC_MUFF`, `TS_DRIVE`, etc.) com 100% de cobertura unitária.
- [x] **Etapa 3:** Camada de Infraestrutura (`web/src/services/`) — porta `IPedalboardGateway`, adaptador offline `MockPedalboardGateway` (slot `17: OCEAN AVE ` + simulação da skill `guitar_tone_engine` para `NYC_MUFF`) e `LivePedalboardGateway` (HTTP + WebSocket `/ws` com reconexão e throttle de 40ms para MIDI `0x31`).
- [x] **Etapa 4:** Camada de Aplicação/Estado (`web/src/store/usePedalboardStore.ts`) — estado otimista, telemetria em tempo real e highlight visual de 800ms nos parâmetros alterados pela IA.
- [x] **Etapa 5:** Camada de Apresentação 16-bit (`web/src/components/`) — `StudioHeader` com visor LCD editável, `SignalChain` com cabos P10 e regra estrita de 5 slots, `PedalChassis`, `RotaryKnob` (arraste vertical + `Shift` fine-tune + duplo clique reset), `AiMcpAssistant` e `TelemetryFooter`.

---

## [ ] Próximos Passos — UX & Offline Sync (`web/`)

- [ ] **Chave Seletora 16-bit (`ToggleSwitch`) para parâmetros binários (`0/1`):**
  - *Contexto:* Parâmetros de liga/desliga (`param.max - param.min === 1`, como o `BOOST` no `TS_DRIVE`) têm UX ruim em knobs rotativos contínuos.
  - *Spec:* Criar o componente `ToggleSwitch.tsx` (alavanca metálica 16-bit para cima = `ON` / para baixo = `OFF` com clique simples) e renderizá-lo automaticamente no `PedalChassis` sempre que `param.max - param.min === 1`.
- [ ] **Offline Staging & Sync Queue (`localStorage` + `PUSH TO PEDAL`):**
  - *Contexto:* Permitir criar e editar timbres no modo `MOCK` sem a pedaleira conectada (ex.: montar um preset do Bring Me The Horizon no slot `19`) e descarregar para a Zoom G1X Four depois.
  - *Spec:* Persistir patches editados offline no `localStorage` com flag `pendingSync: true` e badge `PENDING SYNC` no seletor de presets. Ao alternar para o modo `LIVE` com a pedaleira conectada na USB, exibir botão `PUSH TO PEDAL` no `StudioHeader` para gravar o patch pendente via SysEx `0x45` (`saveToFlash`).
- [ ] **Guia Interativo / Onboarding (`? HELP / TOUR`):**
  - *Contexto:* Facilitar o entendimento do estúdio para novos usuários e contribuidores open-source.
  - *Spec:* Adicionar botão `?` no `StudioHeader` que abre um overlay/tour guiado 16-bit explicando: (1) Visor LCD & Medidor DSP, (2) Cadeia de 5 Slots & Controles (`RotaryKnob` / `ToggleSwitch`), (3) `MOCK` vs `LIVE` e `SAVE TO FLASH (0x45)`, e (4) `AI MCP Assistant`.

---

## [x] Concluído — Integração End-to-End (Backend FastAPI + MCP + Web)

- [x] Expor os endpoints REST (`/api/status`, `/api/catalog`, `/api/patches`, `/api/presets`, `/api/patches/{slot}`, `/api/live-param`, `/api/patches/flash`, `/api/patches/{slot}/flash`, `/api/ai/prompt`) e o canal WebSocket (`/ws`) no servidor Python/FastAPI (`src/api.py`) compatíveis com o contrato `IPedalboardGateway` (com CORS para `http://localhost:5173` e timeouts explícitos de 2–3s + `0x51` no `finally`).
- [x] Testar o fluxo completo em modo `LIVE` com a Zoom G1X Four conectada via USB (`GET /api/status` lendo `0x29` do slot `17: OCEAN AVE`, `POST /api/live-param` enviando `0x31` e `WS /ws` validado via `TestClient`).

---

## [ ] Fase 5 — Demo & Documentação

- [ ] **Demo em Vídeo:** Gravar vídeo curto mostrando o fluxo completo: *prompt em linguagem natural → knobs sincronizando em tempo real → riff na Epiphone Les Paul Special + Borne Strike 30*.
