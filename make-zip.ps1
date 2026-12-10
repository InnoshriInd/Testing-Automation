# Builds ..\Testing-Automation.zip with the Playwright scripts (no node_modules, results or saved login).
$ErrorActionPreference = 'Stop'
$src = $PSScriptRoot
$zip = Join-Path (Split-Path $src -Parent) 'Testing-Automation.zip'
$tmp = Join-Path $env:TEMP 'pw-package'
$stage = Join-Path $tmp 'Testing-Automation'

$items = 'config', 'tests', '.github', 'package.json', 'package-lock.json',
         'playwright.config.ts', 'playwright.smoke.config.ts', '.gitignore', 'run-tests.bat'

if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
New-Item -ItemType Directory -Force $stage | Out-Null
foreach ($i in $items) {
  $path = Join-Path $src $i
  if (Test-Path $path) { Copy-Item $path $stage -Recurse -Force } else { Write-Warning "Skipped (not found): $i" }
}

if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path $stage -DestinationPath $zip
Remove-Item $tmp -Recurse -Force

Write-Host "Zip created: $zip ($([math]::Round((Get-Item $zip).Length / 1KB)) KB)"
