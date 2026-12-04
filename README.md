# zoom-g1x-mcp

Servidor **MCP (Model Context Protocol)** local em Python para criar, validar, exportar (`.zptc`) e gravar patches permanentemente na memória Flash da pedaleira **Zoom G1X Four** via USB-MIDI SysEx, integrado ao **Antigravity** e à skill de engenharia de áudio **`guitar-tone-engineer`**.

---

## Arquitetura do Projeto

```text
zoom-g1x-mcp/
├── .antigravity/
│   └── skills/
│       └── guitar-tone-engineer/
│           └── SKILL.md           # Diretrizes de engenharia de som (setup, receitas e fluxo)
├── src/
│   ├── server.py                  # Servidor MCP (MCPServer / FastMCP) via stdio
│   ├── catalog.py                 # Catálogo de efeitos com zoom_id reais (Firmware 2.00) e DSP
│   ├── validator.py               # Validação Pydantic (slots 10–59, limites de knobs e DSP ≤ 100%)
│   ├── midi_bridge.py             # Compilador binário PTCF (.zptc) e ponte USB-MIDI SysEx ZT2
│   └── test_midi.py               # Script de diagnóstico USB-MIDI (Identity Request)
├── patches/                       # Patches .zptc exportados localmente
├── mcp_config.example.json        # Modelo de registro do servidor MCP no Antigravity
├── requirements.txt               # Dependências Python do projeto
└── README.md
```

### Como os componentes trabalham juntos

1. **Servidor MCP ([src/server.py](src/server.py))**
   - Construído sobre o SDK oficial Python do MCP (`MCPServer` no `mcp 2.x`, com fallback para `FastMCP` no `mcp 1.x`), rodando em transporte `stdio`.
   - Expõe recursos (`zoom://catalog/effects`, `zoom://hardware/status`) e ferramentas (`apply_patch`, `switch_slot`) diretamente para o agente.

2. **Validação & Catálogo ([src/catalog.py](src/catalog.py), [src/validator.py](src/validator.py))**
   - Mapeia os IDs reais do firmware 2.00 da Zoom G1X Four (`ZNR`, `TS_DRIVE`, `MS_800`, `RECTI_ORG`, `MS4X12`, `CHORUS`), os limites exatos de cada parâmetro e o orçamento de DSP (máximo de 5 blocos e 100% de DSP).
   - Utiliza a numeração real do visor LCD da pedaleira (**slots `10` a `59`**), convertida internamente para índice `0–49` (`bank = (slot - 10) // 10`, `loc = (slot - 10) % 10`).

3. **Protocolo Binário PTCF & SysEx ZT2 ([src/midi_bridge.py](src/midi_bridge.py))**
   - Compila o patch para o container oficial **PTCF** (`.zptc`) da família Zoom ZT2 (`PTCF`, `TXJ1`, `TXE1`, `EDTB` bit-packed em 24 bytes por slot e `PPRM`).
   - Envia e persiste o patch diretamente na memória Flash do slot alvo via **SysEx `0x45`** (protocolo equivalente ao `zoomzt2.py -P`), com codificação 7-bit sobre o buffer de 760 bytes e trailer de 5 bytes de **CRC-32 invertido**.
   - Toda comunicação MIDI roda dentro de `_editor_session()` (`try...finally`), garantindo o envio de **`0x51`** (saída do Editor Mode) e o fechamento seguro das portas `mido` mesmo em caso de erro.

4. **Skill `guitar-tone-engineer` ([.antigravity/skills/guitar-tone-engineer/SKILL.md](.antigravity/skills/guitar-tone-engineer/SKILL.md))**
   - Ensina o agente a aplicar receitas de estúdio (noise gate `ZNR`, *clean boost* com `TS_DRIVE`, EQ ajustada para falante de 8" e simulação de caixa `MS4X12`) antes de acionar `apply_patch`.

---

## Requisitos

### Hardware
- Pedaleira **Zoom G1X Four** (firmware 2.00) conectada via cabo USB de dados.

### Software
- **Windows** (10/11) com driver USB-MIDI padrão (plug-and-play — a pedaleira aparece como `ZOOM G Series`).
- **Python 3.11+**
- **Antigravity** (para uso via MCP e skill `@guitar-tone-engineer`).

---

## Instalação e Configuração

### 1. Criar ambiente virtual e instalar dependências

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### 2. Testar a comunicação USB-MIDI (opcional)

```powershell
.\.venv\Scripts\python.exe src\test_midi.py
```

### 3. Registrar o servidor MCP no Antigravity

Copie a configuração de [mcp_config.example.json](mcp_config.example.json) para o seu arquivo global `~/.gemini/config/mcp_config.json`, substituindo `<CAMINHO_DO_PROJETO>` pelo caminho absoluto onde você clonou este repositório (usando barras invertidas escapadas `\\` no Windows):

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

Depois, recarregue os servidores MCP no Antigravity em **Additional Options (...) > MCP Servers**.

---

## Como Usar

No chat do Antigravity, invoque a skill `@guitar-tone-engineer` descrevendo o timbre desejado e o slot do visor (`10` a `59`; por padrão, `50` a `59` para testes seguros):

> *"Usando @guitar-tone-engineer, cria um timbre estilo Ocean Avenue do Yellowcard em Drop D no slot 17."*

O agente consultará o catálogo, validará o orçamento de DSP, exportará o arquivo `.zptc` em `patches/` e gravará o timbre permanentemente na memória Flash da Zoom G1X Four.

### Rodar o 16-Bit Studio (Backend FastAPI + Front-end Vite juntos)

Com o ambiente virtual Python (`.venv`) e as dependências de `web/` instalados (`yarn --cwd web install`), basta executar um único comando na raiz do repositório:

```powershell
yarn --cwd web dev
```

Esse script usa `concurrently` para subir simultaneamente a API FastAPI/WebSocket (`http://localhost:8000`) e o estúdio visual 16-bit em Vite (`http://localhost:5173`).

---

## Roadmap & Próximos Passos

As próximas etapas técnicas (calibração de índices EDTB via dump `0x29`, padronização de *gain staging*, front-end visual em `web/` e gravação da demo) estão acompanhadas em [TODO.md](TODO.md).

---

## Créditos & Engenharia Reversa Open-Source

Este projeto só foi possível graças ao trabalho de engenharia reversa da comunidade open-source em torno dos pedais Zoom — em especial ao projeto **[zoom-zt2](https://github.com/mungewell/zoom-zt2)**, criado em Python por **Simon Wood (`mungewell`)** e mantido com contribuições da comunidade.

Toda a base técnica de comunicação com a família **Zoom ZT2** implementada em [src/midi_bridge.py](src/midi_bridge.py) foi inspirada e validada a partir dessa documentação e código open-source, incluindo:

- A estrutura do container binário **PTCF** (`.zptc`) e seus blocos (`TXJ1`, `TXE1`, `EDTB`, `PPRM`);
- O empacotamento **EDTB de 192 bits** (24 bytes little-endian por slot) para estado, ID do efeito e parâmetros dos knobs;
- A **codificação 7-bit** sobre o buffer de 760 bytes para transporte seguro via MIDI SysEx;
- O protocolo **SysEx `0x45`** de gravação permanente na memória Flash com trailer de 5 bytes de **CRC-32 invertido** (equivalente ao `zoomzt2.py -P`).

Nosso agradecimento a Simon Wood (`mungewell`) e a todos os contribuidores do [mungewell/zoom-zt2](https://github.com/mungewell/zoom-zt2) por documentarem e compartilharem esse conhecimento com a comunidade.
