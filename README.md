# zoom-g1x-mcp

![Python 3.12+](https://img.shields.io/badge/Python-3.12%2B-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-REST%20%2B%20WS-009688?logo=fastapi&logoColor=white)
![MCP](https://img.shields.io/badge/MCP-Model%20Context%20Protocol-111827)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-45%20tests-6E9F18?logo=vitest&logoColor=white)
![Pytest](https://img.shields.io/badge/Pytest-Backend-0A9EDC?logo=pytest&logoColor=white)

Plataforma completa para controlar a pedaleira **Zoom G1X Four** via **Model Context Protocol (MCP)**, API **FastAPI/WebSocket** e interface visual **16-Bit Studio** em tempo real — com suporte a gravação permanente em Flash (`SysEx 0x45`), edição de parâmetros ao vivo (`SysEx 0x31`), codec binário `.zptc` puro e simulação offline completa.

![Zoom G1X Four 16-Bit Studio](docs/images/studio-16bit-preview.png)

---

## Principais Funcionalidades

### 16-Bit Studio Web UI (`web/`)
- **Cabeçalho em 2 Decks (`StudioHeader`):** Top Deck dedicado a status de saúde da conexão, seletor de modo e ações (`IMPORT .ZPTC`, `EXPORT .ZPTC`, `PUSH TO PEDAL`, `SAVE TO FLASH`, `? Help`); Bottom Deck dedicado à navegação de slots e ao visor LCD verde fosforescente com nome editável (10 caracteres ASCII) e medidor segmentado de **DSP %**.
- **Cadeia de Sinal Interativa (5 Slots):** Pedais com skins paramétricas 16-bit, **Rotary Knobs** (arraste vertical, `Shift+Drag` para ajuste fino, duplo clique para reset e scroll wheel), **Toggle Switches** automáticos para parâmetros binários (`0/1` como `BOOST`, `MODE`, `MIC`, `TAIL`) e botão de bypass individual.
- **Modo `OFFLINE SIM` + Staging `PENDING SYNC`:** Permite editar timbres, executar CRUD de slots e importar `.zptc` sem a pedaleira conectada, salvando automaticamente em `localStorage`. Ao conectar a Zoom G1X Four em modo **`USB LIVE`**, o botão **`PUSH TO PEDAL`** grava toda a fila pendente na Flash via `SysEx 0x45`.

### Importação & Exportação `.zptc`
- **Codec Binário `PTCF` Puro em TypeScript (`web/src/domain/zptcCodec.ts`):** Serializa e faz parse do container oficial de 220 bytes da Zoom G1X Four (`PTCF`, `TXJ1`, `TXE1`, `EDTB` bit-packed de 192 bits por slot e `PPRM`), byte-compatível com `src/midi_bridge.py`.
- **Integridade & Checksum:** Validação defensiva de cabeçalho/tamanho/EDTB, cálculo de **CRC-32 invertido** e checksum de 5 bytes 7-bit little-endian para backup e compartilhamento de presets.

### Gerenciador Completo de Slots (CRUD via Linguagem Natural & MCP)
Paridade funcional entre o backend (`src/application/intent_router.py`) e o modo `OFFLINE SIM` (`web/src/domain/rules/intentRouter.ts`) nos slots graváveis **`10..59`**, com bloqueio explícito dos slots de fábrica **`0..9`**:
- **Apagar / Limpar (`clear`):** `"apague o slot 28"`, `"limpe os slots 10 ao 14"`, `"zerar 12-15"` → grava `EMPTY     ` com 0 efeitos.
- **Copiar / Clonar (`copy`):** `"copie o slot 17 para o slot 12"`, `"grave o que está no slot 17 no slot 10 e 11"`.
- **Mover (`move`):** `"mova o slot 17 para o slot 20"` → clona para o destino e limpa a origem.
- **Trocar (`swap`):** `"troque o slot 12 com o 17"` → permuta o conteúdo dos dois slots.
- **Renomear (`rename`):** `"renomeie o slot 17 para BLINK 182"` → normaliza para 10 caracteres ASCII maiúsculos mantendo a cadeia de efeitos intacta.
- **Sem fallback destrutivo:** Prompts não reconhecidos nunca sobrescrevem o slot ativo — retornam orientação clara dos comandos disponíveis.
- **Refresh Físico do LCD:** Após cada gravação em Flash (`0x45`), envia `Program Change` para atualizar imediatamente o visor LCD físico da Zoom G1X Four.

### Engenharia de Timbres com IA (`guitar-tone-engineer`)
- Chat **AI MCP Assistant** integrado ao backend (`POST /api/ai/prompt`) e à skill `.antigravity/skills/guitar-tone-engineer/SKILL.md`, aplicando receitas de estúdio com *gain staging* seguro (`VOL`/`Level` em *unity gain* e DSP ≤ 100%) e atualização ao vivo via `SysEx 0x31` (RAM) e `0x45` (Flash).

---

## Arquitetura do Projeto

```text
zoom-g1x-mcp/
├── .antigravity/
│   └── skills/
│       └── guitar-tone-engineer/
│           └── SKILL.md                   # Diretrizes e receitas de engenharia de timbre
├── src/                                   # Backend Python (Clean Architecture + MCP + FastAPI)
│   ├── application/
│   │   ├── intent_router.py               # Roteador de intenções (CRUD > Timbre > Help sem fallback destrutivo)
│   │   └── use_cases/                     # Casos de uso puros reutilizados pela API REST e MCP
│   │       ├── clear_slots.py
│   │       ├── copy_slot.py
│   │       ├── move_slot.py
│   │       ├── swap_slots.py
│   │       ├── rename_slot.py
│   │       ├── update_live_param.py
│   │       └── generate_tone.py
│   ├── api/
│   │   ├── app.py                         # Aplicação FastAPI + CORS + WebSocket /ws
│   │   ├── dependencies.py                # Injeção de dependências (bridge, router, ws manager)
│   │   ├── routes/                        # status_routes.py, patch_routes.py, ai_routes.py
│   │   └── ws/connection_manager.py       # Broadcast de eventos em tempo real
│   ├── server.py                          # Servidor MCP local via stdio (MCPServer / FastMCP)
│   ├── midi_bridge.py                     # Compilador PTCF (.zptc) e ponte USB-MIDI SysEx ZT2
│   ├── catalog.py                         # Catálogo calibrado (Firmware 2.00, índices EDTB e DSP)
│   ├── validator.py                       # Validação Pydantic (slots 10..59, limites e unity gain)
│   └── test_midi.py                       # Diagnóstico USB-MIDI (Identity Request)
├── web/                                   # Front-end 16-Bit Studio (React 19 + TypeScript + Vite)
│   └── src/
│       ├── domain/                        # Regras puras (entidades, DSP, cadeia, intentRouter, zptcCodec, skins)
│       ├── services/                      # Porta IPedalboardGateway, Live/Mock adapters, offlinePatchStorage
│       ├── store/                         # Estado global Zustand (usePedalboardStore) + staging PENDING SYNC
│       └── components/                    # StudioHeader (2 decks), SignalChain, PedalChassis, RotaryKnob,
│                                          # ToggleSwitch, AiMcpAssistant, StudioHelpModal, TelemetryFooter
├── patches/                               # Arquivos .zptc exportados localmente
├── mcp_config.example.json                # Modelo de registro do servidor MCP
├── requirements.txt                       # Dependências Python
└── TODO.md                                # Roadmap e histórico de entregas
```

---

## Como Executar

### Pré-requisitos
- **Python 3.12+**
- **Node.js 20+** e **Yarn**
- **Zoom G1X Four** (firmware 2.00) conectada via cabo USB de dados *(opcional — necessária apenas para o modo `USB LIVE`; o modo `OFFLINE SIM` funciona 100% no navegador)*.

### 1. Instalar dependências Python (`.venv`)

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### 2. Instalar dependências do Front-end (`web/`)

```powershell
yarn --cwd web install
```

### 3. Comandos Principais

| Comando | Descrição |
| :--- | :--- |
| `yarn --cwd web dev` | Sobe **FastAPI/WebSocket (`:8000`) + Vite (`:5173`)** juntos via `concurrently` (ideal para `USB LIVE`). |
| `yarn --cwd web dev:web` | Sobe apenas o front-end Vite (`:5173`) para uso em modo **`OFFLINE SIM`**. |
| `yarn --cwd web dev:api` | Sobe apenas o backend FastAPI (`:8000`). |
| `yarn --cwd web commands` | Lista rápida de todos os scripts disponíveis no `web/package.json`. |

### 4. Registrar o Servidor MCP Local (`src/server.py`)

Copie o modelo de [mcp_config.example.json](mcp_config.example.json) para a configuração MCP do seu cliente/IDE (ex.: `~/.gemini/config/mcp_config.json`), substituindo `<CAMINHO_DO_PROJETO>` pelo caminho absoluto do repositório:

```json
{
  "mcpServers": {
    "zoom-g1x-four": {
      "command": "<CAMINHO_DO_PROJETO>\\.venv\\Scripts\\python.exe",
      "args": [
        "<CAMINHO_DO_PROJETO>\\src\\server.py"
      ],
      "env": {
        "ZOOM_EXPORT_DIR": "<CAMINHO_DO_PROJETO>\\patches"
      }
    }
  }
}
```

---

## Testes & Qualidade

### Backend (Python / Pytest)
```powershell
.\.venv\Scripts\python.exe -m pytest -v
```

### Front-end (Vitest, Oxlint & Build)
```powershell
yarn --cwd web test
yarn --cwd web lint
yarn --cwd web build
```

---

## Roadmap

Consulte [TODO.md](TODO.md) para o histórico detalhado de entregas concluídas e as próximas evoluções planejadas (testes de CRUD em hardware físico, expansão de módulos `.ZD2` e demo em vídeo).
