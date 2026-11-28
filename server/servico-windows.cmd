@echo off
rem Executado pelo Agendador de Tarefas ao ligar o Windows (tarefa "Estakalc Servidor").
rem Publica o caminho no Funnel (com novas tentativas ate o Tailscale ficar pronto) e mantem o servidor rodando.
setlocal
cd /d "%~dp0.."
set "NODE=%~1"
if "%NODE%"=="" set "NODE=node"
if not defined ESTAKALC_PORTA set ESTAKALC_PORTA=8787
if not defined ESTAKALC_CAMINHO set ESTAKALC_CAMINHO=/estakalc
set ESTAKALC_SEGURO=1
if not exist dados mkdir dados
if not exist dados\usuarios.json if exist dados\senha.txt set /p ESTAKALC_SENHA=<dados\senha.txt
if exist dados\servidor.log for %%F in (dados\servidor.log) do if %%~zF GTR 5242880 move /y dados\servidor.log dados\servidor.log.antigo >nul

set /a TENTATIVAS=0
:funnel
where tailscale >nul 2>nul || goto semtailscale
tailscale funnel --bg --set-path %ESTAKALC_CAMINHO% %ESTAKALC_PORTA% >>dados\servidor.log 2>&1 && goto rodar
set /a TENTATIVAS+=1
if %TENTATIVAS% GEQ 24 goto rodar
ping -n 6 127.0.0.1 >nul
goto funnel
:semtailscale
echo [%date% %time%] tailscale nao encontrado: so acesso local >>dados\servidor.log

:rodar
echo [%date% %time%] iniciando o servidor >>dados\servidor.log
"%NODE%" server\estakalc-server.mjs >>dados\servidor.log 2>&1
echo [%date% %time%] servidor parou (codigo %errorlevel%); reiniciando em 10 s >>dados\servidor.log
ping -n 11 127.0.0.1 >nul
goto rodar
