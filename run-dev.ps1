$ErrorActionPreference = "Stop"

$cargoBin = Join-Path $env:USERPROFILE ".cargo\bin"
if (Test-Path $cargoBin) {
    $env:PATH = "$cargoBin;$env:PATH"
}

$mingwCandidates = @(
    "$env:LOCALAPPDATA\Microsoft\WinGet\Links",
    "$env:LOCALAPPDATA\Programs\mingw64\bin",
    "$env:USERPROFILE\mingw64\bin",
    "C:\mingw64\bin"
) + (Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages" -Directory -ErrorAction SilentlyContinue | ForEach-Object { Join-Path $_.FullName "mingw64\bin" })

foreach ($dir in $mingwCandidates) {
    if (Test-Path (Join-Path $dir "gcc.exe")) {
        $env:PATH = "$dir;$env:PATH"
        break
    }
}

$env:RUSTUP_TOOLCHAIN = "stable-x86_64-pc-windows-gnu"

Write-Host "Starting CaloriRust (Tauri 2.0 Mobile Viewport)..." -ForegroundColor Green
npx tauri dev -- --bin calori-rust
