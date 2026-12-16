# Regras de Workspace — `zoom-g1x-mcp`

## Fluxo Obrigatório de Git (Commit + Push Automático)
- Sempre que uma implementação, refatoração ou correção passar nas suítes de testes (`.\.venv\Scripts\python.exe -m pytest -v` e/ou `yarn --cwd web test`):
  1. Rode `git status --short` para confirmar que nenhum arquivo sensível ou temporário (`.env`, `*.zptc`, `__pycache__`, `node_modules`) está sendo incluído.
  2. Execute `git add <arquivos_do_escopo>`.
  3. Execute `git commit -m "<tipo>(<escopo>): <descrição>"` seguindo **Conventional Commits**.
  4. Execute **`git push origin main`** imediatamente após o commit — nunca pare apenas no commit local.
  5. Confirme via `git status` que o branch está sincronizado (`Your branch is up to date with 'origin/main'`).
