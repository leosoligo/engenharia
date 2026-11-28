@echo off
chcp 65001 >nul
if not defined ESTAKALC_FUNNEL_PORTA set ESTAKALC_FUNNEL_PORTA=8443
tailscale funnel --https=%ESTAKALC_FUNNEL_PORTA% off
echo  Funnel do Estakalc desligado (porta %ESTAKALC_FUNNEL_PORTA%). Outros funnels nao foram alterados.
pause
