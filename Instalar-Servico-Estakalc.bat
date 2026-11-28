@echo off
chcp 65001 >nul
rem Pede permissao de administrador e registra a tarefa que inicia o Estakalc com o Windows.
net session >nul 2>nul && goto admin
if "%~1"=="" (powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs") else (powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -ArgumentList '%~1' -Verb RunAs")
exit /b
:admin
cd /d "%~dp0"
where node >nul 2>nul || (echo  Node.js nao encontrado. Instale em https://nodejs.org e rode de novo. & pause & exit /b 1)
set "MODO=Sistema"
if /i "%~1"=="usuario" set "MODO=Usuario"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server\instalar-servico-windows.ps1" -Modo %MODO%
pause
