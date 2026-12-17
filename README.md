# CaloriRust

Mobile calorie and macro tracker built with **Rust + Tauri 2.0**, local **SQLite**, and free-tier **Gemini Vision API** (`gemini-2.5-flash`).

## Features

- **Photo Calorie Analysis**: Snap or pick a food photo, optionally add a Thai/English note (e.g. "กินครึ่งจาน ไม่เอาหนัง"), review and edit AI-estimated calories, carbs, protein, and fat before saving.
- **Manual Entry & Meal Groups**: Log meals by เช้า / กลางวัน / เย็น / ของว่าง offline or without a photo.
- **Daily Goals & TDEE Helper**: Set target Calories and Carb/Protein/Fat in grams or percentage split, with an optional Mifflin-St Jeor TDEE calculator.
- **Weekly Strip & Monthly Calendar**: Color-coded daily goal status (green = within ±10%, amber = under, rose = over) with past-day viewing and editing.
- **Local-First Privacy**: All food logs, compressed photos, settings, and your free Gemini API key stay on your device.

## Prerequisites

- Node.js 18+
- Rust (`rustup`, toolchain `stable-x86_64-pc-windows-gnu` or MSVC Build Tools on Windows)
- Free Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey)

## Run on Windows (Mobile Viewport)

```powershell
.\run-dev.ps1
```

Or run the compiled debug binary directly after building:

```powershell
src-tauri\target\debug\calori-rust.exe
```

## Run Tests

```powershell
cd src-tauri
cargo +stable-x86_64-pc-windows-gnu test --lib
```

## Build for Android (APK)

1. Install Android Studio / Android SDK + NDK and set `ANDROID_HOME` and `NDK_HOME`.
2. Add Rust Android targets:
   ```powershell
   rustup target add aarch64-linux-android armv7-linux-androideabi x86_64-linux-android
   ```
3. Initialize and build:
   ```powershell
   npx tauri android init
   npx tauri android build --apk
   ```
