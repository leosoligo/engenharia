@echo off
chcp 65001 >nul
net session >nul 2>nul && goto admin
powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
exit /b
:admin
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server\remover-servico-windows.ps1"
pause
