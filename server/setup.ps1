# Anik Helper - BiRefNet universal setup (Windows)
# Detects Python, creates venv, installs GPU or CPU PyTorch

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "=== Anik Helper: neural server setup ===" -ForegroundColor Cyan

function Stop-NeuroServer {
    Write-Host "Stopping neuro server on port 8765 (if running)..."
    try {
        $out = netstat -ano -p tcp | findstr /R /C:"8765 .*LISTENING"
        $out -split "`n" | ForEach-Object {
            $procId = ($_ -split '\s+')[-1]
            if ($procId -match '^\d+$' -and $procId -ne '0') {
                taskkill /F /PID $procId 2>$null | Out-Null
            }
        }
        Start-Sleep -Seconds 2
    } catch {}
}

Stop-NeuroServer

function Find-Python {
    $candidates = @(
        @("py", @("-3.11")),
        @("py", @("-3.10")),
        @("py", @("-3")),
        @("python", @()),
        @("python3", @())
    )

    foreach ($item in $candidates) {
        $cmd = $item[0]
        $args = $item[1]
        try {
            $version = & $cmd @args -c "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}')" 2>$null
            if ($LASTEXITCODE -ne 0 -or -not $version) { continue }
            $parts = $version.Trim().Split(".")
            $major = [int]$parts[0]
            $minor = [int]$parts[1]
            if ($major -eq 3 -and $minor -ge 10) {
                return @{ Cmd = $cmd; Args = $args; Version = $version.Trim() }
            }
        } catch {}
    }
    return $null
}

$python = Find-Python
if (-not $python) {
    Write-Host "Python 3.10+ not found. Install from https://www.python.org/downloads/" -ForegroundColor Red
    Write-Host "Enable 'Add Python to PATH' during installation."
    exit 1
}

Write-Host "Python $($python.Version) found: $($python.Cmd) $($python.Args -join ' ')"

$venvPython = Join-Path $PSScriptRoot "venv\Scripts\python.exe"
if (-not (Test-Path $venvPython)) {
    Write-Host "Creating virtual environment..."
    & $python.Cmd @($python.Args) -m venv (Join-Path $PSScriptRoot "venv")
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

$pip = Join-Path $PSScriptRoot "venv\Scripts\pip.exe"
& $venvPython -m pip install --upgrade pip

$hasNvidia = $false
try {
    $null = & nvidia-smi 2>$null
    if ($LASTEXITCODE -eq 0) { $hasNvidia = $true }
} catch {}

if ($hasNvidia) {
    $gpuName = ""
    try {
        $gpuName = (& nvidia-smi --query-gpu=name --format=csv,noheader 2>$null | Select-Object -First 1).Trim()
    } catch {}
    Write-Host "NVIDIA GPU detected: $gpuName"
    Write-Host "Installing PyTorch with CUDA 12.8 (supports RTX 20-50 series)..."
    & $pip install torch torchvision --index-url https://download.pytorch.org/whl/cu128
} else {
    Write-Host "No NVIDIA GPU detected. Installing CPU-only PyTorch (slower but works everywhere)."
    & $pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu
}

Write-Host "Installing dependencies..."
& $pip install -r (Join-Path $PSScriptRoot "requirements.txt")

$prifeDir = Join-Path $PSScriptRoot "Practical-RIFE"
if (-not (Test-Path $prifeDir)) {
    Write-Host "Cloning Practical-RIFE..."
    & git clone --depth 1 https://github.com/hzwer/Practical-RIFE.git $prifeDir
    if ($LASTEXITCODE -ne 0) {
        Write-Host "git clone failed. Install Git or clone Practical-RIFE manually into server/Practical-RIFE" -ForegroundColor Yellow
    }
}

Write-Host "Downloading RIFE models (v4.25 + v4.9, may take a few minutes)..."
& $venvPython (Join-Path $PSScriptRoot "download_rife_models.py")

$realesrDir = Join-Path $PSScriptRoot "Real-ESRGAN"
if (-not (Test-Path $realesrDir)) {
    Write-Host "Cloning Real-ESRGAN..."
    & git clone --depth 1 https://github.com/xinntao/Real-ESRGAN.git $realesrDir
    if ($LASTEXITCODE -ne 0) {
        Write-Host "git clone failed. Install Git or clone Real-ESRGAN manually into server/Real-ESRGAN" -ForegroundColor Yellow
    }
}

if (Test-Path $realesrDir) {
    Write-Host "Installing Real-ESRGAN package..."
    & $pip install basicsr facexlib gfpgan
    Push-Location $realesrDir
    & $pip install -e . --no-deps
    Pop-Location
    if ($LASTEXITCODE -ne 0) {
        Write-Host "Real-ESRGAN pip install failed - run server\install_realesrgan.ps1" -ForegroundColor Yellow
    }
}

Write-Host "Downloading Real-ESRGAN models (may take a few minutes)..."
& $venvPython (Join-Path $PSScriptRoot "download_realesrgan_models.py")

Write-Host "Downloading SPAN models (~1.3 GB archive, 4 checkpoints)..."
& $venvPython (Join-Path $PSScriptRoot "download_span_models.py")

Write-Host "Installing LaMa (simple-lama-inpainting)..."
& $pip install simple-lama-inpainting --no-deps
if ($LASTEXITCODE -ne 0) {
    Write-Host "LaMa pip install failed - run server\install_lama.ps1" -ForegroundColor Yellow
} else {
    & $pip install fire termcolor
}

Write-Host "Downloading LaMa big-lama weights..."
& $venvPython (Join-Path $PSScriptRoot "download_lama_models.py")

Write-Host "Verifying installation..."
& $venvPython -c "import torch; print('torch', torch.__version__); print('cuda', torch.cuda.is_available()); print('gpu', torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'cpu')"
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
& $venvPython -c @"
import sys
sys.path.insert(0, r'$PSScriptRoot')
from span_engine import load_model
load_model('spanx4_ch48')
print('span OK')
"@
& $venvPython -c @"
import sys, os
sys.path.insert(0, r'$PSScriptRoot')
os.environ['LAMA_MODEL'] = os.path.join(r'$PSScriptRoot', 'lama_models', 'big-lama.pt')
from lama_engine import load_lama
load_lama()
print('lama OK')
"@

Write-Host ""
Write-Host "Setup complete. Neural tools start automatically from the panel." -ForegroundColor Green
