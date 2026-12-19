#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_DIR"

PORT="${PORT:-5173}"
URL="http://localhost:${PORT}"

# Localiza Node.js no PATH ou nos locais comuns (nvm, fnm, volta, runtime local)
find_node_bin() {
  if command -v node >/dev/null 2>&1; then
    dirname "$(command -v node)"
    return 0
  fi

  local candidates=(
    "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin"
    "$HOME/.volta/bin"
    "$HOME/.local/share/fnm/aliases/default/bin"
    "/usr/local/bin"
  )

  # NVM (versão mais recente instalada)
  if [ -d "$HOME/.nvm/versions/node" ]; then
    local latest_nvm
    latest_nvm="$(ls -1d "$HOME/.nvm/versions/node"/*/bin 2>/dev/null | sort -V | tail -n 1 || true)"
    if [ -n "$latest_nvm" ]; then
      candidates=("$latest_nvm" "${candidates[@]}")
    fi
  fi

  for dir in "${candidates[@]}"; do
    if [ -x "$dir/node" ]; then
      echo "$dir"
      return 0
    fi
  done

  return 1
}

NODE_BIN="$(find_node_bin || true)"
if [ -z "$NODE_BIN" ]; then
  echo "============================================================"
  echo " ERRO: Node.js não encontrado no sistema."
  echo " Instale o Node.js 20+ e tente novamente."
  echo "============================================================"
  read -r -p "Pressione Enter para fechar..."
  exit 1
fi

export PATH="$NODE_BIN:$PATH"

if [ ! -x "$PROJECT_DIR/node_modules/.bin/vite" ]; then
  echo "============================================================"
  echo " ERRO: Dependências (node_modules) não encontradas."
  echo " Execute 'pnpm install' ou 'npm install' na pasta do projeto."
  echo "============================================================"
  read -r -p "Pressione Enter para fechar..."
  exit 1
fi

echo "============================================================"
echo "  AgroControl ERP — Servidor Local"
echo "  Endereço: $URL"
echo "  Node.js:  $(node -v)"
echo "  Pressione Ctrl+C nesta janela para encerrar o servidor."
echo "============================================================"
echo ""

# Abre o navegador automaticamente assim que a porta responder
(
  for _ in $(seq 1 30); do
    if curl -fsS "$URL" >/dev/null 2>&1; then
      if command -v xdg-open >/dev/null 2>&1; then
        xdg-open "$URL" >/dev/null 2>&1 &
      fi
      exit 0
    fi
    sleep 0.5
  done
) &

"$PROJECT_DIR/node_modules/.bin/vite" --host localhost --port "$PORT"
