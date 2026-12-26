# UniOffice Windows Single-EXE Build Script (Zero Visual Studio required - uses Rust gnullvm)
$ErrorActionPreference = "Stop"

Write-Host "==> [1/2] Building React/Vite frontend..." -ForegroundColor Cyan
Push-Location "$PSScriptRoot\frontend"
try {
    if (-not (Test-Path "node_modules")) {
        npm install --userconfig=NUL --legacy-peer-deps --no-audit --no-fund --registry=https://registry.npmmirror.com
    }
    npm run build
} finally {
    Pop-Location
}

Write-Host "==> [2/2] Building Rust (wry + tao) release single EXE..." -ForegroundColor Cyan
$cargoBin = "$env:USERPROFILE\.cargo\bin"
$llvmBin = "$env:USERPROFILE\.rustup\toolchains\stable-x86_64-pc-windows-gnu\lib\rustlib\x86_64-pc-windows-gnu\bin"
$toolsDir = Join-Path $PSScriptRoot ".cargo\tools"
if ((Test-Path "$llvmBin\llvm-ar.exe") -and -not (Test-Path "$toolsDir\dlltool.exe")) {
    New-Item -ItemType Directory -Force $toolsDir | Out-Null
    Copy-Item "$llvmBin\llvm-ar.exe" "$toolsDir\dlltool.exe" -Force
}
if ((Test-Path "$toolsDir\ld_shim.rs") -and -not (Test-Path "$toolsDir\ld.exe")) {
    $env:PATH = "$llvmBin;$cargoBin;$env:PATH"
    rustc -O "$toolsDir\ld_shim.rs" -o "$toolsDir\ld.exe"
}

$env:PATH = "$toolsDir;$llvmBin;$cargoBin;$env:PATH"
Remove-Item Env:HTTP_PROXY,Env:HTTPS_PROXY,Env:ALL_PROXY,Env:http_proxy,Env:https_proxy,Env:all_proxy -ErrorAction SilentlyContinue
$env:NO_PROXY = "*"

cargo build --release

$exePath = Join-Path $PSScriptRoot "target\release\UniOffice.exe"
if (Test-Path $exePath) {
    $distExe = Join-Path $PSScriptRoot "UniOffice.exe"
    Copy-Item $exePath $distExe -Force
    $sizeMB = [math]::Round((Get-Item $distExe).Length / 1MB, 2)
    Write-Host "`nBuild succeeded! Single EXE ready:" -ForegroundColor Green
    Write-Host "  Path: $distExe"
    Write-Host "  Size: $sizeMB MB"
}
