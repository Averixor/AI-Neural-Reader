#Requires -Version 5.1
param(
  [switch]$WithoutPiper,
  [switch]$NoStart
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

function Require-Command($Name) {
  if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
    throw "Required command is missing: $Name"
  }
}

Require-Command python
Require-Command curl.exe

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
foreach ($file in @("server.py", "uninstall.ps1", "requirements-edge.txt", "requirements-piper.txt")) {
  if (-not (Test-Path (Join-Path $ScriptDir $file))) {
    throw "Installer archive is incomplete: $file is missing."
  }
}

$AppDir = Join-Path $env:USERPROFILE ".local\share\ai-neural-reader"
$ServiceDir = Join-Path $AppDir "service"
$ModelsDir = Join-Path $AppDir "models"
$EdgeVenv = Join-Path $AppDir "venv-edge"
$PiperVenv = Join-Path $AppDir "venv-piper"
$ConfigDir = Join-Path $env:USERPROFILE ".config\ai-tts-helper"
$ConfigFile = Join-Path $ConfigDir "config.json"
$TokenFile = Join-Path $ConfigDir "token"
$TaskName = "AI-Neural-Reader-Helper"
$WithPiper = -not $WithoutPiper

New-Item -ItemType Directory -Force -Path $AppDir, $ServiceDir, $ModelsDir, $ConfigDir | Out-Null
Copy-Item -Force (Join-Path $ScriptDir "server.py") (Join-Path $ServiceDir "server.py")
Copy-Item -Force (Join-Path $ScriptDir "uninstall.ps1") (Join-Path $AppDir "uninstall.ps1")
foreach ($doc in @("README.md", "THIRD-PARTY-NOTICES.md", "config.example.json")) {
  $source = Join-Path $ScriptDir $doc
  if (Test-Path $source) { Copy-Item -Force $source (Join-Path $AppDir $doc) }
}

function Test-VenvPip($VenvPython) {
  if (-not (Test-Path $VenvPython)) { return $false }
  & $VenvPython -m pip --version 2>$null | Out-Null
  return $LASTEXITCODE -eq 0
}

function Ensure-Venv($VenvPath) {
  $venvPython = Join-Path $VenvPath "Scripts\python.exe"
  if (Test-VenvPip $venvPython) { return }
  if (Test-Path $VenvPath) {
    Write-Output "Repairing incomplete virtual environment: $VenvPath"
    Remove-Item -Recurse -Force $VenvPath
  }
  python -m venv $VenvPath
  if (-not (Test-VenvPip $venvPython)) {
    if (Test-Path $VenvPath) { Remove-Item -Recurse -Force $VenvPath }
    throw "Python created a virtual environment without pip: $VenvPath"
  }
}

Ensure-Venv $EdgeVenv
& (Join-Path $EdgeVenv "Scripts\python.exe") -m pip install --disable-pip-version-check --quiet --requirement (Join-Path $ScriptDir "requirements-edge.txt")

if ($WithPiper) {
  Ensure-Venv $PiperVenv
  & (Join-Path $PiperVenv "Scripts\python.exe") -m pip install --disable-pip-version-check --quiet --requirement (Join-Path $ScriptDir "requirements-piper.txt")
  function Download-Verified($Url, $Destination, $ExpectedHash) {
    if ((Test-Path $Destination) -and ((Get-FileHash $Destination -Algorithm SHA256).Hash.ToLower() -eq $ExpectedHash.ToLower())) { return }
    $partial = "$Destination.part"
    curl.exe -fL --retry 3 -o $partial $Url
    if ((Get-FileHash $partial -Algorithm SHA256).Hash.ToLower() -ne $ExpectedHash.ToLower()) { throw "SHA-256 mismatch for $Destination" }
    Move-Item -Force $partial $Destination
  }
  Download-Verified "https://huggingface.co/rhasspy/piper-voices/resolve/main/uk/uk_UA/tetiana/high/uk_UA-tetiana-high.onnx" (Join-Path $ModelsDir "uk_UA-tetiana-high.onnx") "1206d8447b99632badeb63d6132241f76cf551874e5254eb8836db36aed7c85c"
  Download-Verified "https://huggingface.co/rhasspy/piper-voices/resolve/main/uk/uk_UA/tetiana/high/uk_UA-tetiana-high.onnx.json" (Join-Path $ModelsDir "uk_UA-tetiana-high.onnx.json") "c96a051028976afc74269f73470651384deb6872431f890cad3b6424d09e812b"
  Download-Verified "https://huggingface.co/rhasspy/piper-voices/resolve/main/ru/ru_RU/irina/medium/ru_RU-irina-medium.onnx" (Join-Path $ModelsDir "ru_RU-irina-medium.onnx") "8ff38212d23da300bbe3705c645e6e5b9475f0bfde01558eb17813e22acaaaaa"
  Download-Verified "https://huggingface.co/rhasspy/piper-voices/resolve/main/ru/ru_RU/irina/medium/ru_RU-irina-medium.onnx.json" (Join-Path $ModelsDir "ru_RU-irina-medium.onnx.json") "c2ec28bb38e2b59e93b959b3e40348c1afebbd272f30fed5d41205d08e98a9d7"
}

$TokenCreated = 0
$NeedToken = $true
if (Test-Path $TokenFile) {
  $Existing = ((Get-Content -Raw $TokenFile) -replace '[^A-Za-z0-9]', '').ToUpper()
  if ($Existing.Length -eq 6) { $NeedToken = $false }
}
if ($NeedToken) {
  python -c "import secrets; a='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; print(''.join(secrets.choice(a) for _ in range(6)))" | Set-Content -NoNewline -Encoding ascii $TokenFile
  $TokenCreated = 1
}

$Allowlist = Join-Path $ConfigDir "premium-allowlist.txt"
if (-not (Test-Path $Allowlist)) {
  Set-Content -Encoding utf8 $Allowlist "# Premium codes (6 letters/digits), one per line"
}

$ConfigPy = @'
import json, sys
from pathlib import Path
config_path = Path(sys.argv[1])
token_path = Path(sys.argv[2])
piper_python = Path(sys.argv[3])
models_dir = Path(sys.argv[4])
with_piper = sys.argv[5] == "1"
try:
    config = json.loads(config_path.read_text(encoding="utf-8"))
except Exception:
    config = {}
origins = config.get("allowed_extension_origins") or []
if not isinstance(origins, list):
    origins = []
config.update({
    "host": "127.0.0.1",
    "port": int(config.get("port", 8765)),
    "token_file": str(token_path),
    "premium_allowlist_file": str(token_path.parent / "premium-allowlist.txt"),
    "allowed_extension_origins": [str(o).strip() for o in origins if str(o).strip().startswith("chrome-extension://")],
    "enable_stats_endpoint": bool(config.get("enable_stats_endpoint", False)),
    "default_language": config.get("default_language", "uk"),
    "request_timeout_seconds": 22,
    "edge_attempts": 1,
    "edge_connect_timeout_seconds": 5,
    "edge_receive_timeout_seconds": 15,
    "edge_total_timeout_seconds": 12,
})
defaults = {
    "uk": "uk-UA-PolinaNeural", "ru": "ru-RU-SvetlanaNeural", "en": "en-US-AvaNeural",
    "es": "es-ES-ElviraNeural", "de": "de-DE-KatjaNeural", "fr": "fr-FR-DeniseNeural", "pl": "pl-PL-ZofiaNeural",
}
defaults.update(config.get("default_voices") or {})
config["default_voices"] = defaults
piper = dict(config.get("piper") or {})
piper["python"] = str(piper_python)
models = dict(piper.get("models") or {})
if with_piper:
    models.update({"uk": str(models_dir / "uk_UA-tetiana-high.onnx"), "ru": str(models_dir / "ru_RU-irina-medium.onnx")})
piper["models"] = models
config["piper"] = piper
tmp = config_path.with_suffix(".json.new")
tmp.write_text(json.dumps(config, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
tmp.replace(config_path)
'@
$ConfigScript = Join-Path $env:TEMP ("ai-ntts-config-" + [guid]::NewGuid().ToString("n") + ".py")
Set-Content -Encoding utf8 $ConfigScript $ConfigPy
python $ConfigScript $ConfigFile $TokenFile (Join-Path $PiperVenv "Scripts\python.exe") $ModelsDir ($(if ($WithPiper) { "1" } else { "0" }))
Remove-Item -Force $ConfigScript

$PythonExe = Join-Path $EdgeVenv "Scripts\python.exe"
$ServerPy = Join-Path $ServiceDir "server.py"
$Arguments = "`"$ServerPy`" --config `"$ConfigFile`""

if (-not $NoStart) {
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue | Out-Null
  $Action = New-ScheduledTaskAction -Execute $PythonExe -Argument $Arguments
  $Trigger = New-ScheduledTaskTrigger -AtLogOn
  $Settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
  Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger $Trigger -Settings $Settings -RunLevel Limited | Out-Null
  Start-ScheduledTask -TaskName $TaskName
  $ready = $false
  for ($i = 0; $i -lt 20; $i++) {
    try {
      Invoke-RestMethod -Uri "http://127.0.0.1:8765/health" -TimeoutSec 2 | Out-Null
      $ready = $true
      break
    } catch { Start-Sleep -Milliseconds 250 }
  }
  if (-not $ready) { throw "The helper did not become ready. Check Task Scheduler → $TaskName" }
}

$TokenValue = ((Get-Content -Raw $TokenFile) -replace '[^A-Za-z0-9]', '').ToUpper().Substring(0, [Math]::Min(6, ((Get-Content -Raw $TokenFile) -replace '[^A-Za-z0-9]', '').Length))
if ($TokenCreated -eq 1) { Write-Output "Created a new 6-character Helper token." }
else { Write-Output "Existing Helper token preserved (re-run safe)." }
Write-Output "AI Neural Reader helper 1.1.0 is installed on Windows."
Write-Output "Helper token (6 letters/digits): $TokenValue"
Write-Output "Token file: $TokenFile"
Write-Output "Show token again: Get-Content -Raw `"$TokenFile`""
Write-Output "Uninstall command: $(Join-Path $AppDir 'uninstall.ps1')"
Write-Output "Paste the 6-character code into Settings → Helper token → Connect."
