# โครงสร้างโฟลเดอร์หลัก (Calorust)

```text
Calorust/
├── src/                      # Frontend (React + TypeScript)
│   ├── main.tsx              # Entry point ของ React
│   ├── App.tsx               # Shell หลัก, Navigation 5 แท็บ, จัดการธีม/ภาษา/สีมื้ออาหาร
│   ├── api.ts                # ตัวกลางเรียก Tauri IPC (`invoke`) พร้อม imageCache
│   ├── types.ts              # Type definitions ฝั่ง TS ให้ตรงกับ Rust models
│   ├── i18n.tsx              # ระบบแปลภาษา (รองรับ TH / EN)
│   ├── index.css             # สไตล์หลักและธีม (light, dark, latte, matcha, lavender)
│   ├── components/           # หน้าจอและ UI components ต่างๆ
│   └── utils/                # ฟังก์ชันช่วยคำนวณวันที่ สี รูปภาพ และจัดกลุ่มอาหาร
│
├── src-tauri/                # Backend (Rust + Tauri v2)
│   ├── tauri.conf.json       # คอนฟิกแอป หน้าต่าง CSP และ bundle
│   ├── Cargo.toml            # Dependencies ของ Rust
│   ├── capabilities/         # สิทธิ์ (ACL) ของ Tauri v2
│   ├── icons/                # ไอคอนสำหรับ Desktop / Android / iOS
│   ├── gen/android/          # โปรเจค Android (Gradle/Kotlin) ที่ Tauri generate ไว้
│   └── src/
│       ├── main.rs           # Entry point ฝั่ง Desktop
│       ├── lib.rs            # Entry point หลัก (Desktop + Mobile), init DB & register commands
│       ├── commands.rs       # Tauri command handlers ที่ Frontend เรียกผ่าน IPC
│       ├── db.rs             # จัดการฐานข้อมูล SQLite (`calorirust.db`) และตารางทั้งหมด
│       ├── models.rs         # Structs/Enums สำหรับ Request, Response และ AppError
│       ├── gemini.rs         # เชื่อมต่อ Gemini Vision/Text API วิเคราะห์อาหารและเช็กโควตา
│       ├── images.rs         # ถอดรหัส Base64, ย่อขนาด/บีบอัด JPEG และจัดการไฟล์รูปในเครื่อง
│       └── nutrition.rs      # คำนวณ TDEE และประเมินสถานะเป้าหมายแคลอรี/สารอาหารรายวัน
│
├── run-dev.ps1               # สคริปต์รันโหมดพัฒนาบน Windows
├── build-android.ps1         # สคริปต์บิลด์ APK สำหรับ Android
├── vite.config.ts            # คอนฟิก Vite
└── tsconfig.json             # คอนฟิก TypeScript
```
