#Requires -Version 5.1
param(
  [switch]$WithoutPiper,
  [switch]$NoStart
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$ReleaseBase = "https://gist.githubusercontent.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d/raw"
$DownloadDir = Join-Path $env:TEMP ("ai-neural-reader-helper-" + [guid]::NewGuid().ToString("n"))

New-Item -ItemType Directory -Force -Path $DownloadDir | Out-Null
try {
  foreach ($file in @(
    "MANIFEST.sha256", "README.md", "THIRD-PARTY-NOTICES.md", "config.example.json",
    "install.ps1", "uninstall.ps1", "requirements-edge.txt", "requirements-piper.txt", "server.py"
  )) {
    curl.exe -fL --retry 3 -o (Join-Path $DownloadDir $file) "$ReleaseBase/$file"
  }
  Push-Location $DownloadDir
  $manifest = Get-Content "MANIFEST.sha256"
  foreach ($line in $manifest) {
    if ($line -match '^\s*$') { continue }
    $parts = $line -split '\s+', 2
    if ($parts.Count -lt 2) { continue }
    $hash = $parts[0].ToLower()
    $path = $parts[1].Trim()
    if (-not (Test-Path $path)) { throw "Missing file from manifest: $path" }
    $actual = (Get-FileHash $path -Algorithm SHA256).Hash.ToLower()
    if ($actual -ne $hash) { throw "SHA-256 mismatch for $path" }
  }
  $args = @()
  if ($WithoutPiper) { $args += "-WithoutPiper" }
  if ($NoStart) { $args += "-NoStart" }
  & (Join-Path $DownloadDir "install.ps1") @args
} finally {
  Pop-Location -ErrorAction SilentlyContinue
  Remove-Item -Recurse -Force $DownloadDir -ErrorAction SilentlyContinue
}
