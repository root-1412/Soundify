# Build Soundify Desktop on Windows.
#
# Run from the repository root in PowerShell:
#   .\scripts\build-windows.ps1
#
# Requirements: Rust stable, Node.js 20+, Visual Studio C++ Build Tools,
# WebView2 runtime.

$ErrorActionPreference = "Stop"

Write-Host "== Soundify Windows build ==" -ForegroundColor Cyan
rustc --version
node --version
npm --version

Push-Location "apps\desktop"
try {
    if (-not (Test-Path "node_modules")) {
        npm install
    }
    npm run tauri build
    Write-Host ""
    Write-Host "Built:" -ForegroundColor Green
    Write-Host "  apps\desktop\src-tauri\target\release\soundify-desktop.exe"
    Write-Host "  apps\desktop\src-tauri\target\release\bundle\nsis\ (if bundling is enabled)"
} finally {
    Pop-Location
}

Write-Host ""
Write-Host "Optional CLI build:" -ForegroundColor Cyan
cargo build --release -p soundify-cli
