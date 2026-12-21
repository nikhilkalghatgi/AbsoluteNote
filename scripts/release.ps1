# Build a signed release: installer + latest.json (update feed) in the project root.
# Usage (from the project root):  powershell -ExecutionPolicy Bypass -File scripts\release.ps1 -Notes "What changed"
# Before a new release, bump "version" in src-tauri/tauri.conf.json (and package.json).
param([string]$Notes = "")
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
Set-Location $root

$repo = "nikhilkalghatgi/AbsoluteNote-releases"   # public downloads repo (must match the updater endpoint)
$keyFile = Join-Path $env:USERPROFILE ".tauri\absolutenote-updater.key"
if (-not (Test-Path $keyFile)) { throw "Updater signing key not found: $keyFile" }

$conf = Get-Content "src-tauri\tauri.conf.json" -Raw | ConvertFrom-Json
$version = $conf.version
$name = "$($conf.productName)_${version}_x64_en-US.msi"

$env:PATH = "$env:USERPROFILE\.cargo\bin;$env:PATH"
$env:TAURI_SIGNING_PRIVATE_KEY = Get-Content $keyFile -Raw
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = ""
npm run tauri build
if ($LASTEXITCODE -ne 0) { throw "tauri build failed" }

$msi = "src-tauri\target\release\bundle\msi\$name"
$sig = "$msi.sig"
if (-not (Test-Path $sig)) { throw "Signature not produced: $sig" }

# Installer next to the README; older copies removed.
Get-ChildItem $root -Filter "$($conf.productName)_*.msi" | Remove-Item
Copy-Item $msi $root

$feed = [ordered]@{
  version   = $version
  notes     = $Notes
  pub_date  = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
  platforms = @{
    "windows-x86_64" = @{
      signature = (Get-Content $sig -Raw).Trim()
      url       = "https://github.com/$repo/releases/download/v$version/$name"
    }
  }
}
# UTF-8 without BOM (the updater's JSON parser rejects a BOM)
[IO.File]::WriteAllText((Join-Path $root "latest.json"), ($feed | ConvertTo-Json -Depth 5), (New-Object Text.UTF8Encoding $false))

Write-Host ""
Write-Host "Release v$version ready:"
Write-Host "  $root\$name"
Write-Host "  $root\latest.json"
Write-Host "Upload BOTH to a new release tagged v$version in https://github.com/$repo"
