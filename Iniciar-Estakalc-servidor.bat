@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
echo.
echo  Estakalc - servidor no seu computador, publicado pelo Funnel do Tailscale
echo.
where node >nul 2>nul || (echo  Node.js nao encontrado. Instale em https://nodejs.org e rode de novo. & pause & exit /b 1)
if not exist dados mkdir dados

rem ---- usuarios: dados\usuarios.json (node server\estakalc-server.mjs usuario adicionar NOME)
rem      ou, se nao houver nenhum, o usuario "estakalc" com a senha de ESTAKALC_SENHA / dados\senha.txt
if not exist dados\usuarios.json (
  if not defined ESTAKALC_SENHA if exist dados\senha.txt set /p ESTAKALC_SENHA=<dados\senha.txt
  if not defined ESTAKALC_SENHA (
    for /f "usebackq delims=" %%p in (`powershell -NoProfile -Command "$s=Read-Host 'Escolha a senha do usuario estakalc (minimo 8 caracteres)' -AsSecureString; [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))"`) do set "ESTAKALC_SENHA=%%p"
    >dados\senha.txt echo %ESTAKALC_SENHA%
  )
)
if not defined ESTAKALC_PORTA set ESTAKALC_PORTA=8787
if not defined ESTAKALC_CAMINHO set ESTAKALC_CAMINHO=/estakalc

rem ---- Funnel: publica em https://<computador>.<tailnet>.ts.net%ESTAKALC_CAMINHO%/  (so esse caminho: nao mexe nos outros projetos)
where tailscale >nul 2>nul && (
  set ESTAKALC_SEGURO=1
  tailscale funnel --bg --set-path %ESTAKALC_CAMINHO% %ESTAKALC_PORTA%
  tailscale funnel status
) || echo  Tailscale nao encontrado: o Estakalc ficara disponivel so neste computador (http://127.0.0.1:%ESTAKALC_PORTA%/).
echo.
echo  Projetos salvos em: %~dp0dados\projetos
echo  Para parar: feche esta janela e rode Parar-Estakalc-servidor.bat
echo.
node server\estakalc-server.mjs
pause
