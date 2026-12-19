# Build Soundify Desktop on Windows.
#
# Run from the repository root in PowerShell:
#   .\scripts\build-windows.ps1
#
# Requirements: Rust stable, Node.js 20+, Visual Studio C++ Build Tools,
# WebView2 runtime, and FFmpeg/FFprobe (on PATH, or SOUNDIFY_FFMPEG /
# SOUNDIFY_FFPROBE set to the executables).

$ErrorActionPreference = "Stop"

Write-Host "== Soundify Windows build ==" -ForegroundColor Cyan
rustc --version
node --version
npm --version

$ffmpeg = if ($env:SOUNDIFY_FFMPEG) { $env:SOUNDIFY_FFMPEG } else { "ffmpeg" }
$ffprobe = if ($env:SOUNDIFY_FFPROBE) { $env:SOUNDIFY_FFPROBE } else { "ffprobe" }
foreach ($tool in @($ffmpeg, $ffprobe)) {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        throw "Missing $tool. Install FFmpeg and add ffmpeg/ffprobe to PATH, or set SOUNDIFY_FFMPEG and SOUNDIFY_FFPROBE."
    }
}

Push-Location "apps\desktop"
try {
    if (-not (Test-Path "node_modules")) {
        npm install
    }
    npm run tauri -- build --bundles nsis
    Write-Host ""
    Write-Host "Built:" -ForegroundColor Green
    Write-Host "  apps\desktop\src-tauri\target\release\soundify-desktop.exe"
    Write-Host "  apps\desktop\src-tauri\target\release\bundle\nsis\Soundify_<version>_x64-setup.exe"
} finally {
    Pop-Location
}

Write-Host ""
Write-Host "Optional CLI build:" -ForegroundColor Cyan
cargo build --release -p soundify-cli
