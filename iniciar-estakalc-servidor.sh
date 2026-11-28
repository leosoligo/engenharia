#!/usr/bin/env bash
# Estakalc no seu computador (Linux/macOS), acessível pelo Funnel do Tailscale.
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null || { echo "Node.js não encontrado (https://nodejs.org)."; exit 1; }
mkdir -p dados
if [ -z "$ESTAKALC_SENHA" ] && [ -f dados/senha.txt ]; then ESTAKALC_SENHA="$(cat dados/senha.txt)"; fi
if [ -z "$ESTAKALC_SENHA" ]; then
  read -r -s -p "Escolha a senha de acesso (mínimo 6 caracteres): " ESTAKALC_SENHA; echo
  printf '%s' "$ESTAKALC_SENHA" > dados/senha.txt; chmod 600 dados/senha.txt
fi
export ESTAKALC_SENHA
PORTA="${ESTAKALC_PORTA:-8787}"; FPORTA="${ESTAKALC_FUNNEL_PORTA:-8443}"
if command -v tailscale >/dev/null; then
  tailscale funnel --bg --https="$FPORTA" "$PORTA" && tailscale funnel status
else
  echo "Tailscale não encontrado: o Estakalc ficará só neste computador (http://127.0.0.1:$PORTA)."
fi
echo "Usuário: estakalc | projetos em: $(pwd)/dados/projetos | parar: tailscale funnel --https=$FPORTA off"
exec node server/estakalc-server.mjs
