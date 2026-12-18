$ErrorActionPreference = "Stop"

$jdk = Get-ChildItem "C:\Program Files\Microsoft" -Directory -Filter "jdk-17*" | Sort-Object Name -Descending | Select-Object -First 1
if (-not $jdk) { throw "OpenJDK 17 not found under C:\Program Files\Microsoft" }

$mingwCandidates = @(
    "$env:LOCALAPPDATA\Microsoft\WinGet\Links",
    "$env:LOCALAPPDATA\Programs\mingw64\bin",
    "$env:USERPROFILE\mingw64\bin",
    "C:\mingw64\bin"
) + (Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages" -Directory -ErrorAction SilentlyContinue | ForEach-Object { Join-Path $_.FullName "mingw64\bin" })

$mingwBin = $mingwCandidates | Where-Object { Test-Path (Join-Path $_ "gcc.exe") } | Select-Object -First 1

$env:JAVA_HOME = $jdk.FullName
$env:ANDROID_HOME = "D:\DevCache\Android\Sdk"
$env:NDK_HOME = "D:\DevCache\Android\Sdk\ndk\27.2.12479018"
$env:RUSTUP_TOOLCHAIN = "stable-x86_64-pc-windows-gnu"
$env:PATH = "$env:USERPROFILE\.cargo\bin;$mingwBin;$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:PATH"

Write-Host "Building CaloriRust Android APK (arm64)..." -ForegroundColor Green
npx tauri android build --apk --target aarch64
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$buildTools = Get-ChildItem "$env:ANDROID_HOME\build-tools" -Directory | Sort-Object Name -Descending | Select-Object -First 1
$ksPath = "D:\DevCache\Android\calorirust-release.jks"
$unsignedApk = "src-tauri\gen\android\app\build\outputs\apk\universal\release\app-universal-release-unsigned.apk"
$alignedApk = "D:\DevCache\Android\app-aligned.apk"
$signedApk = "CaloriRust-v0.1.0-android-arm64.apk"

& "$($buildTools.FullName)\zipalign.exe" -f -p 4 $unsignedApk $alignedApk
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

cmd /c "`"$($buildTools.FullName)\apksigner.bat`" sign --ks `"$ksPath`" --ks-key-alias calorirust --ks-pass pass:calorirust123 --key-pass pass:calorirust123 --out `"$signedApk`" `"$alignedApk`""
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Remove-Item -Force $alignedApk -ErrorAction SilentlyContinue

Write-Host "Signed APK ready: $signedApk" -ForegroundColor Cyan
