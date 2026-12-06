# Runs the full data refresh unattended and appends the output to logs\data-refresh.log.
# Registered with Windows Task Scheduler by scripts\data\install-schedule.ps1.
$ErrorActionPreference = 'Continue'
$root = Resolve-Path (Join-Path $PSScriptRoot '..\..')
Set-Location $root

$logDir = Join-Path $root 'logs'
New-Item -ItemType Directory -Force $logDir | Out-Null
$log = Join-Path $logDir 'data-refresh.log'
# Keep the log from growing without bound: start over once it passes 2 MB.
if ((Test-Path $log) -and ((Get-Item $log).Length -gt 2MB)) { Remove-Item $log -Force -Confirm:$false }

"`n===== $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') refresh started =====" | Out-File $log -Append -Encoding utf8
cmd /c "npm run -s data:refresh 2>&1" | Out-File $log -Append -Encoding utf8
$code = $LASTEXITCODE
"===== $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') finished with exit code $code =====" | Out-File $log -Append -Encoding utf8
exit $code
