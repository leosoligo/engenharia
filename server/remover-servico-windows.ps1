# Remove a tarefa "Estakalc Servidor", encerra o servidor e desliga o caminho do Estakalc no Funnel.
$ErrorActionPreference = 'Continue'
$nome = 'Estakalc Servidor'
if (Get-ScheduledTask -TaskName $nome -ErrorAction SilentlyContinue) {
  Stop-ScheduledTask -TaskName $nome -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $nome -Confirm:$false
  Write-Host "Tarefa '$nome' removida."
} else { Write-Host "A tarefa '$nome' não existe." }
Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'estakalc-server\.mjs|servico-windows\.cmd' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
$caminho = if ($env:ESTAKALC_CAMINHO) { $env:ESTAKALC_CAMINHO } else { '/estakalc' }
if (Get-Command tailscale -ErrorAction SilentlyContinue) { & tailscale funnel --https=443 --set-path $caminho off }
Write-Host "Servidor encerrado. Os dados em 'dados' foram mantidos."
