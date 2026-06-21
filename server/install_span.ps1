# Install / repair SPAN weights
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "=== SPAN install ===" -ForegroundColor Cyan

$venvPython = Join-Path $PSScriptRoot "venv\Scripts\python.exe"
if (-not (Test-Path $venvPython)) {
    Write-Host "venv not found. Run setup.bat first." -ForegroundColor Red
    exit 1
}

Write-Host "Downloading SPAN model weights..."
& $venvPython (Join-Path $PSScriptRoot "download_span_models.py")
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Verifying SPAN..."
& $venvPython -c @"
import sys
sys.path.insert(0, r'$PSScriptRoot')
from span_engine import load_model
load_model('spanx4_ch48')
print('span OK')
"@
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host ""
Write-Host "SPAN ready. Reload the AE panel." -ForegroundColor Green
