# Registers (or updates) the daily data refresh in Windows Task Scheduler.
#
#   powershell -ExecutionPolicy Bypass -File scripts\data\install-schedule.ps1            daily at 07:00
#   powershell -ExecutionPolicy Bypass -File scripts\data\install-schedule.ps1 -At 18:30   another time
#   powershell -ExecutionPolicy Bypass -File scripts\data\install-schedule.ps1 -Remove     delete the task
#
# The task runs as the current user, only while that user is logged in, and needs
# no administrator rights. If the PC was off at the scheduled time it runs at the
# next opportunity.
param(
  [string]$At = '07:00',
  [switch]$Remove
)
$name = 'Third Man data refresh'
if ($Remove) {
  Unregister-ScheduledTask -TaskName $name -Confirm:$false
  Write-Output "Removed scheduled task '$name'."
  exit 0
}
$script = Join-Path $PSScriptRoot 'refresh-scheduled.ps1'
$action = New-ScheduledTaskAction -Execute 'powershell.exe' `
  -Argument "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$script`""
$trigger = New-ScheduledTaskTrigger -Daily -At $At
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit (New-TimeSpan -Hours 1) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings `
  -Description 'Refreshes Third Man player stats and headshots and publishes them to Supabase.' -Force | Out-Null
$info = Get-ScheduledTaskInfo -TaskName $name
Write-Output "Scheduled '$name' daily at $At. Next run: $($info.NextRunTime)"
