#Requires -Version 5.1
param([switch]$Purge)

$ErrorActionPreference = "Stop"
$AppDir = Join-Path $env:USERPROFILE ".local\share\ai-neural-reader"
$ConfigDir = Join-Path $env:USERPROFILE ".config\ai-tts-helper"
$TaskName = "AI-Neural-Reader-Helper"

Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue | Out-Null
Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue | Out-Null
Remove-Item -Recurse -Force $AppDir -ErrorAction SilentlyContinue
if ($Purge) {
  Remove-Item -Recurse -Force $ConfigDir -ErrorAction SilentlyContinue
  Write-Output "AI Neural Reader helper, models, configuration and pairing token were removed."
} else {
  Write-Output "AI Neural Reader helper and models were removed. Configuration and token were kept in $ConfigDir."
}
