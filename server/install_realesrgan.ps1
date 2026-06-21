# Install / repair Real-ESRGAN without full setup
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "=== Real-ESRGAN install ===" -ForegroundColor Cyan

$venvPython = Join-Path $PSScriptRoot "venv\Scripts\python.exe"
$pip = Join-Path $PSScriptRoot "venv\Scripts\pip.exe"

if (-not (Test-Path $venvPython)) {
    Write-Host "venv not found. Run setup.bat first." -ForegroundColor Red
    exit 1
}

Write-Host "Stopping neuro server on port 8765 (if running)..."
try {
    $out = netstat -ano -p tcp | findstr /R /C:"8765 .*LISTENING"
    $out -split "`n" | ForEach-Object {
        $pid = ($_ -split '\s+')[-1]
        if ($pid -match '^\d+$' -and $pid -ne '0') {
            taskkill /F /PID $pid 2>$null | Out-Null
        }
    }
    Start-Sleep -Seconds 2
} catch {}

$realesrDir = Join-Path $PSScriptRoot "Real-ESRGAN"
if (-not (Test-Path $realesrDir)) {
    Write-Host "Cloning Real-ESRGAN..."
    & git clone --depth 1 https://github.com/xinntao/Real-ESRGAN.git $realesrDir
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

Write-Host "Installing basicsr, facexlib, gfpgan..."
& $pip install basicsr facexlib gfpgan
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Installing realesrgan package (editable)..."
Push-Location $realesrDir
& $pip install -e . --no-deps
Pop-Location
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Downloading model weights..."
& $venvPython (Join-Path $PSScriptRoot "download_realesrgan_models.py")
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Verifying import..."
& $venvPython -c @"
import sys, types
try:
    import torchvision.transforms.functional_tensor
except ImportError:
    import torchvision.transforms.functional as functional
    mod = types.ModuleType('torchvision.transforms.functional_tensor')
    mod.rgb_to_grayscale = functional.rgb_to_grayscale
    sys.modules['torchvision.transforms.functional_tensor'] = mod
from realesrgan import RealESRGANer
print('realesrgan OK')
"@

if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host ""
Write-Host "Real-ESRGAN ready. Reload the AE panel." -ForegroundColor Green
