#!/usr/bin/env bash
# Estakalc no seu computador (Linux/macOS), publicado pelo Funnel do Tailscale.
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null || { echo "Node.js não encontrado (https://nodejs.org)."; exit 1; }
mkdir -p dados
if [ ! -f dados/usuarios.json ]; then
  if [ -z "$ESTAKALC_SENHA" ] && [ -f dados/senha.txt ]; then ESTAKALC_SENHA="$(cat dados/senha.txt)"; fi
  if [ -z "$ESTAKALC_SENHA" ]; then
    read -r -s -p "Escolha a senha do usuário estakalc (mínimo 8 caracteres): " ESTAKALC_SENHA; echo
    printf '%s' "$ESTAKALC_SENHA" > dados/senha.txt; chmod 600 dados/senha.txt
  fi
  export ESTAKALC_SENHA
fi
export ESTAKALC_PORTA="${ESTAKALC_PORTA:-8787}" ESTAKALC_CAMINHO="${ESTAKALC_CAMINHO:-/estakalc}"
if command -v tailscale >/dev/null; then
  export ESTAKALC_SEGURO=1
  tailscale funnel --bg --set-path "$ESTAKALC_CAMINHO" "$ESTAKALC_PORTA" && tailscale funnel status
else
  echo "Tailscale não encontrado: o Estakalc ficará só neste computador (http://127.0.0.1:$ESTAKALC_PORTA/)."
fi
echo "Projetos em: $(pwd)/dados/projetos | parar: tailscale funnel --https=443 --set-path $ESTAKALC_CAMINHO off"
exec node server/estakalc-server.mjs
