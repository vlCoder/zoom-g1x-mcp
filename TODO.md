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

## [x] Concluído — UX & Offline Sync (`web/`)

- [x] **Chave Seletora 16-bit (`ToggleSwitch`) para parâmetros binários (`0/1`):**
  - *Implementação:* Função pura `isBinaryParameter` (`src/domain/rules/parameterRules.ts`), componente `ToggleSwitch.tsx` (alavanca vertical 16-bit `ON/OFF` + LED + destaque IA) integrado automaticamente no `PedalChassis` para parâmetros `param.max - param.min === 1` (ex.: `BOOST`, `MODE`, `INPUT`, `DETCT`, `MIC`, `TAIL`).
- [x] **Offline Staging & Sync Queue (`localStorage` + `PUSH TO PEDAL`):**
  - *Implementação:* Repositório `offlinePatchStorage.ts`, fila `pendingSyncSlots` + ação `pushPendingPatchesToPedal()` no `usePedalboardStore`, badge `PENDING SYNC` no seletor de presets e botão `PUSH TO PEDAL` no `StudioHeader` quando em modo `LIVE` com MIDI conectado.
- [x] **Guia Interativo / Onboarding (`? HELP / TOUR`):**
  - *Implementação:* Modal 16-bit `StudioHelpModal.tsx` (passos `1/4` a `4/4` cobrindo LCD/DSP, 5 slots/`RotaryKnob`/`ToggleSwitch`, `MOCK` vs `LIVE`/`0x45` e `AI MCP Assistant`) acionado pelo botão `[ ? ]` no `StudioHeader`.

---

## [x] Concluído — Integração End-to-End (Backend FastAPI + MCP + Web)

- [x] Expor os endpoints REST (`/api/status`, `/api/catalog`, `/api/patches`, `/api/presets`, `/api/patches/{slot}`, `/api/live-param`, `/api/patches/flash`, `/api/patches/{slot}/flash`, `/api/ai/prompt`) e o canal WebSocket (`/ws`) no servidor Python/FastAPI (`src/api.py`) compatíveis com o contrato `IPedalboardGateway` (com CORS para `http://localhost:5173` e timeouts explícitos de 2–3s + `0x51` no `finally`).
- [x] Testar o fluxo completo em modo `LIVE` com a Zoom G1X Four conectada via USB (`GET /api/status` lendo `0x29` do slot `17: OCEAN AVE`, `POST /api/live-param` enviando `0x31` e `WS /ws` validado via `TestClient`).
- [x] **Dev Experience & Scripts:** Script unificado `yarn --cwd web dev` (`concurrently`) subindo FastAPI/WebSocket (`:8000`) e Vite (`:5173`) juntos (`db502f8`).
- [x] **UX & Status da Conexão:** Seletor `OFFLINE SIM` / `USB LIVE`, deduplicação de erros no store, alinhamento do slot 17 (`OCEAN AVE`) aos 4 efeitos reais (`ZNR`, `TS_DRIVE`, `RECTI_ORG`, `MS4X12`) e enquadramento da `SignalChain` (`4f49b23` / `db502f8`).
- [x] **Arquitetura Backend (Use Cases & Routers):** Desmembramento do monolito `src/api.py` em `src/application/use_cases/` (`ClearSlotsUseCase`, `CopySlotUseCase`, `MoveSlotUseCase`, `SwapSlotsUseCase`, `RenameSlotUseCase`, `UpdateLiveParamUseCase`, `GenerateToneUseCase`), `IntentRouter` sem fallback destrutivo, routers modulares em `src/api/` e reuso direto no servidor MCP `src/server.py` (`e53fbfc`).
- [x] **Integração Ponta-a-Ponta & Refresh Físico:** Conexão do chat `AI MCP ASSISTANT` em modo `USB LIVE` com `POST /api/ai/prompt`, correção do binário `.zptc` vazio (`EMPTY     `) e envio de `Program Change` pós-gravação Flash (`0x45`) para atualizar o LCD físico da Zoom G1X Four imediatamente (`bec339c`).

---

## [ ] Próximos Passos & Evoluções Pendentes

- [x] **Testes em Hardware Físico (CRUD de Slots):** Validado ao vivo na Zoom G1X Four (Firmware 2.00, slots `58` e `59`) o fluxo completo: handshake USB-MIDI, `generate_tone` (`FOO FIGHT`), `copy_slot`, `rename_slot` (`SMOKE QA`), `swap_slots` (com isolamento de snapshot `2d4ebf5`) e `clear_slots` (`EMPTY     `).
- [x] **Paridade Offline de CRUD de Slots (`OFFLINE SIM`):** Roteador de intenções puro (`web/src/domain/rules/intentRouter.ts`) + `MockPedalboardGateway` suportando `clear`, `copy`, `move`, `swap` e `rename` (slots `10..59`, bloqueio `0..9`, sem fallback destrutivo) com persistência automática em `PENDING SYNC`.
- [x] **Importação & Exportação de Arquivos `.zptc`:** Codec binário `PTCF` puro em TypeScript (`web/src/domain/zptcCodec.ts`) com testes unitários (`zptcCodec.test.ts`), ações `exportCurrentPatchZptc()` / `importPatchFromZptc()` no store com staging `PENDING SYNC` e botões `IMPORT .ZPTC` / `EXPORT .ZPTC` no `StudioHeader` (100% funcional em modo `OFFLINE SIM`).
- [ ] **Expansão do Catálogo & Receitas de Timbres:** Adicionar novos módulos `.ZD2` (ex.: `HALL`, `SPRING`, `FD_TWR`, `COMP`, `DIST_1`) com calibração EDTB real e novas receitas de bandas/estilos no `GenerateToneUseCase` e na skill `guitar-tone-engineer`.
- [ ] **Fase 5 — Demo em Vídeo & Documentação:** Gravar vídeo curto mostrando o fluxo completo: *prompt em linguagem natural → knobs sincronizando em tempo real → riff na Epiphone Les Paul Special + Borne Strike 30*.
