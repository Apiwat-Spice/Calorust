# Calorust

Mobile calorie and macro tracker built with **Rust + Tauri 2.0**, local **SQLite**, and free-tier **Gemini Vision API** (`gemini-3.5-flash-lite`).

## Features

- **Photo Calorie Analysis**: Snap or pick a food photo, optionally add a Thai/English note (e.g. "กินครึ่งจาน ไม่เอาหนัง"), review and edit AI-estimated calories, carbs, protein, and fat before saving.
- **Manual Entry & Meal Groups**: Log meals by เช้า / กลางวัน / เย็น / ของว่าง offline or without a photo.
- **Daily Goals & TDEE Helper**: Set target Calories and Carb/Protein/Fat in grams or percentage split, with an optional Mifflin-St Jeor TDEE calculator.
- **Weekly Strip & Monthly Calendar**: Color-coded daily goal status (green = within ±10%, amber = under, rose = over) with past-day viewing and editing.
- **Local-First Privacy**: All food logs, compressed photos, settings, and your free Gemini API key stay on your device.

## Prerequisites

- Node.js 18+
- Rust (`rustup`, toolchain `stable-x86_64-pc-windows-gnu` or MSVC Build Tools on Windows)
- Free Gemini API key from [Google AI Studio](https://aistudio.google.com/api-keys) (or OpenAI / OpenRouter / Claude / Groq / Custom endpoint)

## Run on Windows (Mobile Viewport)

```powershell
.\run-dev.ps1
```

To build a standalone `.exe` that runs without the Vite dev server (keep `WebView2Loader.dll` next to it, or build an installer with `npx tauri build`):

```powershell
$env:RUSTUP_TOOLCHAIN = "stable-x86_64-pc-windows-gnu"
npx tauri build --no-bundle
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

## Release Summary

### v0.6
- **Live Daily Notifications on Android**: Fixed stale previous-day notification text when crossing midnight without opening the app. `ReminderReceiver` now computes today's calorie and macro deficit dynamically at alarm fire time from SQLite (`calorirust.db`) with automatic zero-reset on date rollover, and schedules the End-of-Day reminder daily while skipping it when targets are already met.
- **AI Note Placement**: Moved the extra note field for AI above the **Analyze with AI** / **Analyze with Note** buttons in both the Log Food and Preset forms for faster note-assisted analysis.

### v0.5
- **Android Gallery Save & Social Share**: Fixed image download on Android to save directly to the device gallery (`Pictures/Calorust` via MediaStore) and added native Android Share Sheet (`FileProvider`) for sharing daily summary cards to Instagram Stories, Facebook, Messenger, LINE, and other apps.
- **Export CSV Save-As & Date Labels**: Added native Save-As file pickers on Windows (`SaveFileDialog`) and Android (SAF `CreateDocument`) for CSV exports, and added explicit period labels on the Export Calories button (`Year`, `Month + Year`, `DD/MM/YYYY-DD/MM/YYYY` for Week).
- **On-Target Range Flexibility**: Added **No Minimum** and **No Maximum** checkboxes in Daily Goal (locks the corresponding input and skips under/over checks when enabled).
- **Quick-Log Undo & Layout Polish**: Added an **Undo** button to the top "Added" toast in Presets with an extended `5.5s` auto-dismiss delay; aligned stacked food thumbnails and single-line sub-item rows (`#1 · C/P/F · kcal`) across both Today and Calendar views.

### v0.4
- **Welcome Onboarding + Coffee Map**: First-run setup for language, theme, AI key, TDEE, editable goal (% or g), and sample photo preset, with animated Coffee Map progress and in-app tips.
- **Multi-Provider AI**: Added OpenAI, OpenRouter, Claude, Groq, and Custom OpenAI-compatible endpoints alongside Gemini, plus text-only **Analyze with Note**, collapsible API How-To, delete key button, and missing-key badge.
- **OS Notifications**: Master toggle + 3 modes (morning/noon/evening, end-of-day deficit alert, inactivity nudge) for selected nutrients (`Cal`, `C`, `P`, `F`) on Windows and Android.
- **Export CSV & Clear Data**: Export calorie history (All / Year / Month / Week) or all Presets to UTF-8 BOM CSV; added Clear Data tab with confirmation popups (including full reset to Welcome).
- **UI & UX**: Rebranded to **Calorust** with mobile logo, full-screen Daily Summary Save/Share card, **Lavender** theme, `-1%/+1%` percentage goal slider, fixed stuck-`0` numeric inputs, Preset macro filter/sort and Grid tap-to-edit, 1-day week stepper, and Settings cards closed by default unless AI/Goal is unset.

### v0.3
- **Matcha Theme**: Added Matcha green-cream theme in Settings and quick theme cycler.
- **Reversible Crop & Photo Download**: Preserved original image when cropping (up to 4x zoom, revert to original), AI analysis on cropped area, and Download Photo button.
- **Opt-in Preset Saving**: Changed automatic preset saving to an opt-in checkbox with category and icon picker.
