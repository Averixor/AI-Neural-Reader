#Requires -Version 5.1
param(
  [switch]$WithoutPiper,
  [switch]$NoStart
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$GistId = "e5b5ce0cd67d6480cd79d481f0f6de4d"
$commitsJson = curl.exe -sf "https://api.github.com/gists/$GistId/commits"
if (-not $commitsJson) { throw "Failed to fetch helper Gist commits." }
if ($commitsJson -notmatch '"version":\s*"([^"]+)"') { throw "Failed to resolve helper Gist revision." }
$GistVersion = $Matches[1]
$ReleaseBase = "https://gist.githubusercontent.com/Averixor/$GistId/raw/$GistVersion"
$DownloadDir = Join-Path $env:TEMP ("ai-neural-reader-helper-" + [guid]::NewGuid().ToString("n"))

New-Item -ItemType Directory -Force -Path $DownloadDir | Out-Null
try {
  curl.exe -fL --retry 3 -o (Join-Path $DownloadDir "MANIFEST.sha256") "$ReleaseBase/MANIFEST.sha256"

  foreach ($line in Get-Content (Join-Path $DownloadDir "MANIFEST.sha256")) {
    if ($line -match '^\s*$' -or $line -match '^\s*#') { continue }
    $parts = $line -split '\s+', 2
    if ($parts.Count -lt 2) { continue }
    $file = $parts[1].Trim()
    $dest = Join-Path $DownloadDir $file
    if (-not (Test-Path $dest)) {
      curl.exe -fL --retry 3 -o $dest "$ReleaseBase/$file"
    }
  }

  Push-Location $DownloadDir
  foreach ($line in Get-Content "MANIFEST.sha256") {
    if ($line -match '^\s*$' -or $line -match '^\s*#') { continue }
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
