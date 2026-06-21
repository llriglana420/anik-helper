# Install / repair LaMa (simple-lama-inpainting + big-lama weights)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "=== LaMa install ===" -ForegroundColor Cyan

$venvPython = Join-Path $PSScriptRoot "venv\Scripts\python.exe"
$pip = Join-Path $PSScriptRoot "venv\Scripts\pip.exe"
if (-not (Test-Path $venvPython)) {
    Write-Host "venv not found. Run setup.bat first." -ForegroundColor Red
    exit 1
}

Write-Host "Installing simple-lama-inpainting..."
& $pip install simple-lama-inpainting --no-deps
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& $pip install fire termcolor
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Downloading big-lama weights..."
& $venvPython (Join-Path $PSScriptRoot "download_lama_models.py")
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Verifying LaMa..."
& $venvPython -c @"
import sys, os
sys.path.insert(0, r'$PSScriptRoot')
os.environ['LAMA_MODEL'] = os.path.join(r'$PSScriptRoot', 'lama_models', 'big-lama.pt')
from lama_engine import load_lama
load_lama()
print('lama OK')
"@
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host ""
Write-Host "LaMa ready. Reload the AE panel." -ForegroundColor Green
