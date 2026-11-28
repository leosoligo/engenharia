@echo off
chcp 65001 >nul
if not defined ESTAKALC_CAMINHO set ESTAKALC_CAMINHO=/estakalc
tailscale funnel --https=443 --set-path %ESTAKALC_CAMINHO% off
echo  Funnel do Estakalc desligado (caminho %ESTAKALC_CAMINHO%). Os outros projetos nao foram alterados.
pause
