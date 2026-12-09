# Cria (ou atualiza) a tarefa agendada que roda o coletor a cada hora.
# Uso, na pasta do projeto:  powershell -ExecutionPolicy Bypass -File agendar.ps1
# Para remover:              Unregister-ScheduledTask -TaskName "AI CREDO FC - Coletor"

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$script = Join-Path $root "coletor\coletar.py"

# pythonw roda sem abrir janela (não atrapalha enquanto você joga).
$pythonw = (Get-Command pythonw.exe -ErrorAction SilentlyContinue).Source
if (-not $pythonw) {
    Write-Error "pythonw.exe não encontrado. Reinstale o Python marcando 'Add python.exe to PATH'."
}

$action = New-ScheduledTaskAction -Execute $pythonw -Argument "`"$script`" --log" -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Hours 1)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit (New-TimeSpan -Minutes 10) -MultipleInstances IgnoreNew

Register-ScheduledTask -TaskName "AI CREDO FC - Coletor" -Action $action -Trigger $trigger -Settings $settings `
    -Description "Busca as partidas do AI CREDO FC na EA e publica no GitHub Pages" -Force | Out-Null

Write-Host "Tarefa criada: roda a cada 1 hora (primeira execução em ~1 minuto)."
Write-Host "Log: $root\coletor\coletor.log"
