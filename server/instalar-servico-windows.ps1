# Registra a tarefa "Estakalc Servidor" no Agendador de Tarefas: o servidor inicia sempre com o Windows.
# Modo Sistema (padrão): inicia ao ligar o computador, sem ninguém logado (conta SYSTEM).
# Modo Usuario: inicia quando você entra no Windows (use se o Node.js foi instalado só para o seu usuário).
param([string]$Modo = 'Sistema', [string]$Node = '')
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$nome = 'Estakalc Servidor'
if (-not $Node) { $Node = (Get-Command node -ErrorAction Stop).Source }
Write-Host "Node.js: $Node"
$dados = Join-Path $repo 'dados'
New-Item -ItemType Directory -Force $dados | Out-Null

# senha do usuário "estakalc" (só se ainda não houver usuários nem senha)
if (-not (Test-Path (Join-Path $dados 'usuarios.json')) -and -not (Test-Path (Join-Path $dados 'senha.txt'))) {
  $s = Read-Host 'Escolha a senha do usuario estakalc (minimo 8 caracteres)' -AsSecureString
  $plano = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
  if ($plano.Length -lt 8) { throw 'A senha deve ter pelo menos 8 caracteres.' }
  Set-Content -Path (Join-Path $dados 'senha.txt') -Value $plano -NoNewline -Encoding ASCII
}
# a pasta de dados (senhas, projetos) só para o sistema, administradores e você
& icacls $dados /inheritance:r /grant:r 'SYSTEM:(OI)(CI)F' 'Administrators:(OI)(CI)F' "${env:USERNAME}:(OI)(CI)F" | Out-Null

$cmd = Join-Path $repo 'server\servico-windows.cmd'
$acao = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/c `"`"$cmd`" `"$Node`"`"" -WorkingDirectory $repo
$conf = New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew
if ($Modo -eq 'Usuario') {
  $gatilho = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
  $principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
} else {
  $gatilho = New-ScheduledTaskTrigger -AtStartup
  $principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
}
Register-ScheduledTask -TaskName $nome -Action $acao -Trigger $gatilho -Settings $conf -Principal $principal -Force | Out-Null
Start-ScheduledTask -TaskName $nome
Write-Host ""
Write-Host "Pronto: a tarefa '$nome' foi criada ($Modo) e já foi iniciada. Ela inicia sempre com o Windows."
Write-Host "Log: $dados\servidor.log"
Write-Host "Veja o endereço com:  tailscale funnel status"
