import { createContext, useContext, useMemo, type ReactNode } from "react";
import type {
  ActivityLevel,
  FitnessGoal,
  GoalStatus,
  Language,
  MealType,
  PresetCategory,
  PrimaryGoalMetric,
  ThemeMode,
} from "./types";

export interface Strings {
  common: {
    appName: string;
    today: string;
    save: string;
    saving: string;
    cancel: string;
    delete: string;
    deleting: string;
    edit: string;
    add: string;
    close: string;
    back: string;
    loading: string;
    unknownError: string;
    kcal: string;
    gramUnit: string;
    dayUnit: string;
    carbs: string;
    protein: string;
    fat: string;
    carbsShort: string;
    proteinShort: string;
    fatShort: string;
    readImageError: string;
  };
  nav: {
    ariaLabel: string;
    today: string;
    calendar: string;
    camera: string;
    presets: string;
    settings: string;
  };
  meals: Record<MealType, string>;
  status: Record<GoalStatus, string>;
  primaryMetrics: Record<PrimaryGoalMetric, string>;
  ring: {
    remaining: string;
    over: string;
    ariaLabel: (consumed: number, goal: number) => string;
    primaryGoalBadge: (metricLabel: string, statusLabel: string) => string;
  };
  todayView: {
    prevWeek: string;
    nextWeek: string;
    switchThemeTo: (next: string) => string;
    addFoodAria: string;
    addFoodButton: string;
    emptyTitle: string;
    emptySubtitle: string;
    addFirstMeal: string;
    deleteItemAria: (name: string) => string;
    increaseQtyAria: (name: string) => string;
    decreaseQtyAria: (name: string) => string;
    showDetails: string;
    hideDetails: string;
    itemNumber: (index: number) => string;
    openFullSummary: string;
    summaryModalTitle: string;
    summaryMealsTitle: string;
    summaryEmptyMeals: string;
    summarySaveImage: string;
    summarySavedImage: string;
    summaryShare: string;
    summaryShared: string;
    summaryShareFallback: string;
  };
  calendarView: {
    eyebrow: string;
    prevMonth: string;
    nextMonth: string;
    loggedDays: string;
    avgPerDay: string;
    onTarget: string;
    addFoodAria: string;
    openDay: string;
    loadingDetail: string;
    noLogs: string;
  };
  cameraTab: {
    title: string;
    subtitle: string;
    initializing: string;
    flipCamera: string;
    notePlaceholder: string;
    shutterAria: string;
    pickFromDevice: string;
    manualEntry: string;
    unavailableTitle: string;
    unavailableHint: string;
    retryCamera: string;
    noCameraSupport: string;
    permissionDenied: string;
    cameraErrorFallback: string;
    captureFailed: string;
  };
  presetsView: {
    eyebrow: string;
    title: string;
    newPreset: string;
    searchPlaceholder: string;
    allCategory: string;
    otherCategory: string;
    addCategory: string;
    manageCategories: string;
    quickAddTo: (dateLabel: string) => string;
    emptyTitle: string;
    emptySubtitle: string;
    emptySearch: string;
    createFirstPreset: string;
    addButton: string;
    addedToast: (name: string, meal: string) => string;
    usedCount: (count: number) => string;
    categoryModalTitle: string;
    newCategoryNameLabel: string;
    newCategoryNamePlaceholder: string;
    chooseIcon: string;
    createCategoryBtn: string;
    existingCategories: string;
    systemBadge: string;
    categoryNameRequired: string;
    deleteCategoryWarning: string;
    scrollLeft: string;
    scrollRight: string;
    listView: string;
    gridView: string;
    viewModeAria: string;
    sortMacroAria: string;
    sortByMacroTitle: string;
    sortLowToHigh: string;
    sortHighToLow: string;
    sortReset: string;
  };
  cropModal: {
    title: string;
    cropButton: string;
    downloadButton: string;
    downloadedButton: string;
    downloadAria: string;
    revertOriginal: string;
    hint: string;
    zoomIn: string;
    zoomOut: string;
    reset: string;
    apply: string;
  };
  presetForm: {
    createTitle: string;
    editTitle: string;
    photoLabel: string;
    photoAttachHint: string;
    takePhoto: string;
    pickGallery: string;
    removePhoto: string;
    nameLabel: string;
    namePlaceholder: string;
    categoryLabel: string;
    noCategory: string;
    iconLabel: string;
    aiEstimateTextBtn: string;
    aiEstimatePhotoBtn: string;
    aiEstimating: string;
    aiNameRequired: string;
    aiPhotoRequired: string;
    aiFilledBanner: string;
    caloriesLabel: string;
    carbsLabel: string;
    proteinLabel: string;
    fatLabel: string;
    noteLabel: string;
    notePlaceholder: string;
    nameRequired: string;
    savePreset: string;
  };
  logModal: {
    createTitle: string;
    editTitle: string;
    hintLabel: string;
    hintPlaceholder: string;
    takePhoto: string;
    pickGallery: string;
    attachPhotoHint: string;
    photoLabel: string;
    removePhoto: string;
    analyzePhotoWithAi: string;
    analyzeWithNote: string;
    analyzeTextRequired: string;
    manualEntry: string;
    quickPickTitle: string;
    quickPickEmpty: string;
    quickLogTapHint: string;
    analyzingTitle: string;
    analyzingDefaultSubtitle: string;
    analyzingNotePrefix: string;
    aiFailedPrefix: string;
    aiFailedSuffix: string;
    confidence: Record<"high" | "medium" | "low", string>;
    estimatedServing: string;
    mealLabel: string;
    nameLabel: string;
    namePlaceholder: string;
    caloriesLabel: string;
    carbsLabel: string;
    proteinLabel: string;
    fatLabel: string;
    noteLabel: string;
    notePlaceholder: string;
    reanalyzeWithNote: string;
    nameRequired: string;
    saveAsPresetLabel: string;
    saveAsPresetHint: string;
    presetCategoryOptional: string;
    presetIconOptional: string;
    autoCategoryOption: string;
  };
  settingsView: {
    eyebrow: string;
    title: string;
    geminiKeyTitle: string;
    geminiKeySubtitle: string;
    keyConfiguredInApp: string;
    keyFromEnv: string;
    keyNotSet: string;
    currentKeyPrefix: string;
    newKeyLabel: string;
    showKey: string;
    hideKey: string;
    modelLabel: string;
    models: Record<string, string>;
    testConnection: string;
    checkTokens: string;
    checkingTokens: string;
    quotaTitle: string;
    quotaInputLimit: string;
    quotaOutputLimit: string;
    quotaTodayUsage: string;
    quotaAllTimeUsage: string;
    quotaTokensUnit: string;
    quotaRequests: (count: number) => string;
    quotaPromptShort: string;
    quotaOutputShort: string;
    quotaServerNotice: string;
    openAiStudioUsage: string;
    openAiStudioKey: string;
    aiHowToTitle: string;
    aiHowToLinkPrefix: string;
    aiHowToSteps: readonly string[];
    aiHowToNoteLabel: string;
    aiHowToNoteText: string;
    copyUsageUrl: string;
    copiedUsageUrl: string;
    aiSaved: string;
    deleteKey: string;
    aiKeyDeleted: string;
    useOtherModel: string;
    otherModelActiveBadge: (provider: string) => string;
    otherProviderLabel: string;
    otherKeyLabel: string;
    otherKeyOptionalHint: string;
    otherBaseUrlLabel: string;
    otherModelLabel: string;
    otherModelPlaceholder: string;
    otherSaveAndUse: string;
    otherSaved: (provider: string) => string;
    otherKeyDeleted: string;
    switchBackToGemini: string;
    switchedToGemini: string;
    openProviderKeyPage: (provider: string) => string;
    dailyGoalTitle: string;
    ratioModeActive: string;
    switchToRatioMode: string;
    caloriesGoalLabel: string;
    ratioPresets: readonly { label: string; c: number; p: number; f: number }[];
    ratioSumLabel: (sum: number) => string;
    ratioSumMustBe100: (sum: number) => string;
    primaryMetricTitle: string;
    primaryMetricHint: string;
    primaryMetricShort: Record<PrimaryGoalMetric, string>;
    targetRangeTitle: string;
    targetRangeHint: string;
    targetMinLabel: string;
    targetMaxLabel: string;
    targetRangeInvalid: string;
    goalSaved: string;
    saveGoal: string;
    appearanceTitle: string;
    tdeeTitle: string;
    male: string;
    female: string;
    ageLabel: string;
    weightLabel: string;
    heightLabel: string;
    activityLabel: string;
    activities: Record<ActivityLevel, string>;
    fitnessGoals: Record<FitnessGoal, string>;
    calculateTdee: string;
    recommendedPrefix: string;
    applyGoal: string;
    tdeeApplied: string;
    languageTitle: string;
    languageSubtitle: string;
    themeTitle: string;
    themes: Record<ThemeMode, string>;
    mealColorsTitle: string;
    mealColorsSubtitle: string;
    resetMealColors: string;
    pickMealColorAria: (meal: string) => string;
    updateTitle: string;
    updateSubtitle: string;
    checkUpdate: string;
    checkingUpdate: string;
    openReleases: string;
    updateUpToDate: (version: string) => string;
    updateAvailableTitle: (version: string) => string;
    downloadUpdate: string;
    updatePrivateRepoTitle: string;
    updatePrivateRepoHint: string;
    openGithubDownload: string;
    githubTokenToggle: string;
    githubTokenSaved: string;
    githubTokenPlaceholder: string;
    githubTokenHint: string;
    saveAndCheckUpdate: string;
    clearDataTitle: string;
    clearDataSubtitle: string;
    clearDataConfirmTitle: string;
    clearDataConfirmBtn: string;
    clearDataDeleting: string;
    clearDataSuccess: (label: string) => string;
    clearDataActions: Record<
      "presets" | "foodLogs" | "apiKeys" | "dailyGoal" | "all",
      { title: string; desc: string; confirmBody: string }
    >;
    notifTitle: string;
    notifSubtitle: string;
    notifStatusOn: string;
    notifStatusOff: string;
    notifMasterLabel: string;
    notifMasterDesc: string;
    notifMetricsLabel: string;
    notifMode1Title: string;
    notifMode1Desc: string;
    notifMorning: string;
    notifNoon: string;
    notifEvening: string;
    notifMode2Title: string;
    notifMode2Desc: string;
    notifMode2Time: string;
    notifMode3Title: string;
    notifMode3Desc: string;
    notifInactivityHours: (hours: number) => string;
    notifTestBtn: string;
    notifTestSent: string;
    exportTitle: string;
    exportSubtitle: string;
    exportCaloriesTitle: string;
    exportCaloriesDesc: string;
    exportRanges: Record<"all" | "year" | "month" | "week", string>;
    exportCaloriesBtn: string;
    exportPresetsTitle: string;
    exportPresetsDesc: string;
    exportPresetsBtn: string;
    exporting: string;
    exportSuccess: (count: number, path: string) => string;
  };
  onboarding: {
    debugBadge: string;
    skip: string;
    back: string;
    next: string;
    finish: string;
    stepOf: (current: number, total: number) => string;
    mapSteps: readonly string[];
    brewingTitle: string;
    brewingReady: string;
    brewingNextLabel: (stepName: string) => string;
    tapToContinue: string;
    tipLabel: string;
    welcomeTitle: string;
    welcomeSubtitle: string;
    welcomeTip: string;
    apiTitle: string;
    apiSubtitle: string;
    apiTip: string;
    apiGeminiTab: string;
    apiOtherTab: string;
    apiSavedBadge: string;
    tdeeTitle: string;
    tdeeSubtitle: string;
    tdeeTip: string;
    tdeeResultNote: (bmr: number, tdee: number) => string;
    goalTitle: string;
    goalSubtitle: string;
    goalTip: string;
    goalFromTdee: string;
    goalEditableHint: string;
    photoTitle: string;
    photoSubtitle: string;
    photoTip: string;
    photoTake: string;
    photoPick: string;
    photoAnalyzeAi: string;
    photoAnalyzing: string;
    photoNoKeyHint: string;
    photoSavePreset: string;
    photoSavedPreset: string;
    photoNamePlaceholder: string;
    doneTitle: string;
    doneSubtitle: string;
    doneStartBtn: string;
    tourItems: readonly { title: string; desc: string }[];
  };
  systemCategories: Record<string, string>;
}

const TH_STRINGS: Strings = {
  common: {
    appName: "Calorust",
    today: "วันนี้",
    save: "บันทึก",
    saving: "กำลังบันทึก...",
    cancel: "ยกเลิก",
    delete: "ลบ",
    deleting: "กำลังลบ",
    edit: "แก้ไข",
    add: "เพิ่ม",
    close: "ปิดหน้าต่าง",
    back: "ย้อนกลับ",
    loading: "กำลังโหลดข้อมูล...",
    unknownError: "เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ",
    kcal: "kcal",
    gramUnit: "ก.",
    dayUnit: "วัน",
    carbs: "คาร์บ",
    protein: "โปรตีน",
    fat: "ไขมัน",
    carbsShort: "C",
    proteinShort: "P",
    fatShort: "F",
    readImageError: "ไม่สามารถอ่านไฟล์รูปภาพได้",
  },
  nav: {
    ariaLabel: "เมนูหลัก",
    today: "วันนี้",
    calendar: "ปฏิทิน",
    camera: "กล้อง",
    presets: "เมนูประจำ",
    settings: "ตั้งค่า",
  },
  meals: {
    breakfast: "เช้า",
    lunch: "กลางวัน",
    dinner: "เย็น",
    snack: "ของว่าง",
  },
  status: {
    onTarget: "ถึงเป้า",
    under: "ยังไม่ถึงเป้า",
    over: "เกินเป้า",
    empty: "ยังไม่มีข้อมูล",
  },
  primaryMetrics: {
    calories: "แคลอรี่",
    carbs: "คาร์บ",
    protein: "โปรตีน",
    fat: "ไขมัน",
  },
  ring: {
    remaining: "คงเหลือ",
    over: "เกินเป้า",
    ariaLabel: (consumed, goal) =>
      `แคลอรี่ที่ทาน ${Math.round(consumed)} จากเป้าหมาย ${Math.round(goal)} กิโลแคลอรี่`,
    primaryGoalBadge: (metricLabel, statusLabel) =>
      `เป้าหลัก: ${metricLabel} · ${statusLabel}`,
  },
  todayView: {
    prevWeek: "สัปดาห์ก่อนหน้า",
    nextWeek: "สัปดาห์ถัดไป",
    switchThemeTo: (next) => `สลับเป็นธีม${next}`,
    addFoodAria: "เพิ่มรายการอาหาร",
    addFoodButton: "เพิ่ม",
    emptyTitle: "ยังไม่มีรายการอาหารวันนี้",
    emptySubtitle:
      "ถ่ายรูปอาหารให้ Gemini ช่วยคำนวณแคลอรี่และสารอาหาร หรือเลือกจากเมนูประจำได้เลย",
    addFirstMeal: "เพิ่มอาหารมื้อแรก",
    deleteItemAria: (name) => `ลบ ${name}`,
    increaseQtyAria: (name) => `เพิ่ม ${name} 1 ชิ้น`,
    decreaseQtyAria: (name) => `ลด ${name} 1 ชิ้น`,
    showDetails: "ดูรายการย่อย",
    hideDetails: "ซ่อนรายการย่อย",
    itemNumber: (index) => `#${index}`,
    openFullSummary: "ดูสรุปเต็มหน้าจอ",
    summaryModalTitle: "สรุปแคลอรี่ประจำวัน",
    summaryMealsTitle: "อาหารที่ทานวันนี้",
    summaryEmptyMeals: "ยังไม่มีรายการอาหารในวันนี้",
    summarySaveImage: "บันทึกภาพ",
    summarySavedImage: "บันทึกแล้ว",
    summaryShare: "แชร์",
    summaryShared: "แชร์แล้ว",
    summaryShareFallback: "บันทึกภาพและคัดลอกสรุปแล้ว",
  },
  calendarView: {
    eyebrow: "ปฏิทินการกิน",
    prevMonth: "เดือนก่อนหน้า",
    nextMonth: "เดือนถัดไป",
    loggedDays: "วันที่บันทึก",
    avgPerDay: "เฉลี่ย/วัน",
    onTarget: "ถึงเป้า",
    addFoodAria: "เพิ่มอาหารวันนี้",
    openDay: "เปิดดูวันนี้",
    loadingDetail: "กำลังโหลดรายละเอียด...",
    noLogs: "ยังไม่มีรายการอาหารในวันนี้",
  },
  cameraTab: {
    title: "ถ่ายรูปอาหาร",
    subtitle: "เล็งอาหารให้อยู่ในกรอบ แล้วกดชัตเตอร์เพื่อถ่ายรูป",
    initializing: "กำลังเปิดกล้อง...",
    flipCamera: "สลับกล้องหน้า/หลัง",
    notePlaceholder: "ใส่โน้ต เช่น กินครึ่งจาน, ไม่เอาหนัง, หวาน 25%",
    shutterAria: "ถ่ายรูปอาหาร",
    pickFromDevice: "เลือกรูปจากเครื่อง",
    manualEntry: "กรอกเอง",
    unavailableTitle: "ไม่สามารถเปิดกล้องได้",
    unavailableHint:
      "คุณยังสามารถเลือกรูปอาหารจากเครื่อง หรือกรอกรายการอาหารเองได้ทันที",
    retryCamera: "ลองเปิดกล้องอีกครั้ง",
    noCameraSupport: "เบราว์เซอร์หรืออุปกรณ์นี้ไม่รองรับการเปิดกล้องโดยตรง",
    permissionDenied: "ยังไม่ได้รับอนุญาตให้เข้าถึงกล้อง กรุณาอนุญาตสิทธิ์กล้องหรือเลือกรูปจากเครื่อง",
    cameraErrorFallback: "ไม่พบกล้องที่พร้อมใช้งานบนอุปกรณ์นี้",
    captureFailed: "ไม่สามารถจับภาพจากกล้องได้ ลองใหม่อีกครั้ง",
  },
  presetsView: {
    eyebrow: "บันทึกด่วน",
    title: "เมนูประจำ",
    newPreset: "สร้างเมนู",
    searchPlaceholder: "ค้นหาเมนูประจำ...",
    allCategory: "ทั้งหมด",
    otherCategory: "อื่นๆ",
    addCategory: "หมวดหมู่",
    manageCategories: "จัดการหมวดหมู่",
    quickAddTo: (dateLabel) => `กด + เพื่อเพิ่มลง ${dateLabel} มื้อ:`,
    emptyTitle: "ยังไม่มีเมนูประจำ",
    emptySubtitle:
      "สร้างเมนูที่กินบ่อย หรือติ๊ก \"บันทึกเป็นเมนูประจำด้วย\" ตอนบันทึกอาหารเพื่อกดเพิ่มใน 1 แตะ",
    emptySearch: "ไม่พบเมนูประจำที่ตรงกับคำค้นหา",
    createFirstPreset: "สร้างเมนูประจำแรก",
    addButton: "เพิ่ม",
    addedToast: (name, meal) => `เพิ่ม ${name} ลงมื้อ${meal}แล้ว`,
    usedCount: (count) => `ใช้ ${count} ครั้ง`,
    categoryModalTitle: "จัดการหมวดหมู่",
    newCategoryNameLabel: "ชื่อหมวดหมู่ใหม่",
    newCategoryNamePlaceholder: "เช่น อาหารคลีน, ผลไม้, กาแฟ",
    chooseIcon: "เลือกไอคอน",
    createCategoryBtn: "เพิ่มหมวดหมู่",
    existingCategories: "หมวดหมู่ที่มีอยู่",
    systemBadge: "ค่าเริ่มต้น",
    categoryNameRequired: "กรุณาระบุชื่อหมวดหมู่",
    deleteCategoryWarning: "ลบแล้วเมนูในหมวดนี้จะย้ายไปอยู่ที่ อื่นๆ",
    scrollLeft: "เลื่อนหมวดหมู่ไปทางซ้าย",
    scrollRight: "เลื่อนหมวดหมู่ไปทางขวา",
    listView: "รายการ",
    gridView: "กริด",
    viewModeAria: "สลับมุมมองรายการและกริด",
    sortMacroAria: "กรองและเรียงลำดับตามสารอาหาร",
    sortByMacroTitle: "เรียงตามสารอาหาร",
    sortLowToHigh: "น้อยไปมาก",
    sortHighToLow: "มากไปน้อย",
    sortReset: "รีเซ็ต",
  },
  cropModal: {
    title: "ครอปรูปอาหาร",
    cropButton: "ครอป",
    downloadButton: "โหลดรูป",
    downloadedButton: "โหลดแล้ว",
    downloadAria: "ดาวน์โหลดรูปภาพ",
    revertOriginal: "กลับเป็นรูปเดิม",
    hint: "ลากเพื่อจัดตำแหน่ง และซูมให้พอดีกรอบสี่เหลี่ยม",
    zoomIn: "ซูมเข้า",
    zoomOut: "ซูมออก",
    reset: "รีเซ็ต",
    apply: "ใช้รูปนี้",
  },
  presetForm: {
    createTitle: "สร้างเมนูประจำ",
    editTitle: "แก้ไขเมนูประจำ",
    photoLabel: "รูปภาพอาหาร (ไม่บังคับ)",
    photoAttachHint: "แนบรูปเพื่อแสดงในเมนูประจำและหน้าวันนี้ หรือกดให้ AI อ่านรูปได้ภายหลัง",
    takePhoto: "ถ่ายรูป",
    pickGallery: "เลือกรูป",
    removePhoto: "ลบรูป",
    nameLabel: "ชื่อเมนู",
    namePlaceholder: "เช่น อกไก่ย่างข้าวกล้อง",
    categoryLabel: "หมวดหมู่",
    noCategory: "ไม่ระบุหมวดหมู่ (อื่นๆ)",
    iconLabel: "ไอคอน",
    aiEstimateTextBtn: "AI ช่วยคำนวณจากชื่อ",
    aiEstimatePhotoBtn: "ให้ AI อ่านรูป",
    aiEstimating: "AI กำลังประเมิน...",
    aiNameRequired: "กรุณาพิมพ์ชื่อเมนูก่อนให้ AI ช่วยคำนวณ",
    aiPhotoRequired: "กรุณาแนบรูปภาพก่อนให้ AI อ่านรูป",
    aiFilledBanner: "AI กรอกค่าสารอาหารให้แล้ว สามารถปรับแก้ก่อนบันทึกได้",
    caloriesLabel: "แคลอรี่ (kcal)",
    carbsLabel: "คาร์บ (ก.)",
    proteinLabel: "โปรตีน (ก.)",
    fatLabel: "ไขมัน (ก.)",
    noteLabel: "โน้ตเพิ่มเติม",
    notePlaceholder: "เช่น 1 จานมาตรฐาน, หวานน้อย",
    nameRequired: "กรุณาระบุชื่อเมนู",
    savePreset: "บันทึกเมนูประจำ",
  },
  logModal: {
    createTitle: "บันทึกอาหาร",
    editTitle: "แก้ไขรายการอาหาร",
    hintLabel: "โน้ตเพิ่มเติม (ไม่บังคับ)",
    hintPlaceholder: "เช่น กินครึ่งจาน, ไม่เอาหนัง, ข้าวน้อย, หวาน 25%",
    takePhoto: "ถ่ายรูปอาหาร",
    pickGallery: "เลือกรูปจากเครื่อง",
    attachPhotoHint: "แนบรูปก่อน ค่อยให้ AI อ่านได้",
    photoLabel: "รูปภาพอาหาร",
    removePhoto: "ลบรูป",
    analyzePhotoWithAi: "ให้ AI อ่านรูป",
    analyzeWithNote: "ให้ AI วิเคราะห์จากโน้ต",
    analyzeTextRequired: "กรุณากรอกชื่ออาหารหรือโน้ตก่อนให้ AI วิเคราะห์",
    manualEntry: "กรอกอาหารเอง",
    quickPickTitle: "เลือกจากเมนูประจำ",
    quickPickEmpty: "ยังไม่มีเมนูประจำ",
    quickLogTapHint: "แตะ + เพื่อเพิ่มทันที หรือแตะชื่อเพื่อแก้ไขก่อน",
    analyzingTitle: "Gemini กำลังวิเคราะห์อาหาร...",
    analyzingDefaultSubtitle: "กำลังประเมินแคลอรี่ คาร์บ โปรตีน และไขมัน",
    analyzingNotePrefix: "โน้ต:",
    aiFailedPrefix: "AI วิเคราะห์ไม่สำเร็จ:",
    aiFailedSuffix: "(คุณสามารถกรอกเองหรือลองวิเคราะห์ใหม่ได้)",
    confidence: {
      high: "ความมั่นใจสูง",
      medium: "ความมั่นใจปานกลาง",
      low: "ความมั่นใจต่ำ · ควรตรวจแก้",
    },
    estimatedServing: "ปริมาณที่ประเมิน:",
    mealLabel: "มื้ออาหาร",
    nameLabel: "ชื่ออาหาร",
    namePlaceholder: "เช่น ข้าวกะเพราไก่ไข่ดาว",
    caloriesLabel: "แคลอรี่ (kcal)",
    carbsLabel: "คาร์บ (ก.)",
    proteinLabel: "โปรตีน (ก.)",
    fatLabel: "ไขมัน (ก.)",
    noteLabel: "โน้ตเพิ่มเติม",
    notePlaceholder: "เช่น กินครึ่งจาน ไม่เอาหนัง",
    reanalyzeWithNote: "วิเคราะห์ใหม่พร้อมโน้ต",
    nameRequired: "กรุณาระบุชื่ออาหาร",
    saveAsPresetLabel: "บันทึกเป็นเมนูประจำด้วย",
    saveAsPresetHint: "ติ๊กเพื่อเก็บไว้ในเมนูประจำสำหรับกดเพิ่มครั้งถัดไป",
    presetCategoryOptional: "หมวดหมู่เมนูประจำ (ไม่บังคับ)",
    presetIconOptional: "ไอคอนเมนูประจำ",
    autoCategoryOption: "อัตโนมัติ (ตามค่าเริ่มต้น)",
  },
  settingsView: {
    eyebrow: "การตั้งค่า",
    title: "เป้าหมาย · ภาษา · ธีม · AI",
    geminiKeyTitle: "Gemini API Key",
    geminiKeySubtitle: "รับคีย์ฟรีได้ที่ aistudio.google.com/api-keys",
    keyConfiguredInApp: "ตั้งค่าแล้วในแอป",
    keyFromEnv: "ใช้จาก .env",
    keyNotSet: "ยังไม่ได้ตั้งค่า",
    currentKeyPrefix: "คีย์ปัจจุบัน:",
    newKeyLabel: "ใส่ Gemini API Key ใหม่",
    showKey: "แสดงคีย์",
    hideKey: "ซ่อนคีย์",
    modelLabel: "โมเดล AI",
    models: {
      "gemini-3.5-flash-lite": "Gemini 3.5 Flash Lite (แนะนำ · เร็วและฟรี)",
      "gemini-flash-lite-latest": "Gemini Flash Lite Latest (อัปเดตอัตโนมัติ)",
      "gemini-3.1-flash-lite": "Gemini 3.1 Flash Lite (สำรอง)",
    },
    testConnection: "ทดสอบการเชื่อมต่อ",
    checkTokens: "ตรวจสอบ Token",
    checkingTokens: "กำลังตรวจสอบ...",
    quotaTitle: "ข้อมูลโมเดลและการใช้ Token",
    quotaInputLimit: "ลิมิตอินพุต",
    quotaOutputLimit: "ลิมิตเอาต์พุต",
    quotaTodayUsage: "ใช้งานวันนี้ (ในแอป)",
    quotaAllTimeUsage: "สะสมทั้งหมด (ในแอป)",
    quotaTokensUnit: "tokens",
    quotaRequests: (count) => `${count.toLocaleString()} ครั้ง`,
    quotaPromptShort: "เข้า",
    quotaOutputShort: "ออก",
    quotaServerNotice:
      "Google Gemini API ไม่เปิดเผยโควต้าฟรีคงเหลือผ่าน API Key กรุณาดูโควต้าจริงที่ AI Studio",
    openAiStudioUsage: "ดูโควต้าที่ AI Studio",
    openAiStudioKey: "รับคีย์ที่ Google AI Studio",
    aiHowToTitle: "วิธีใส่ Gemini API Key",
    aiHowToLinkPrefix: "กดที่ไอคอนด้านบนหรือเข้าไปที่",
    aiHowToSteps: [
      "Dashboard > API keys > Import Project > Create API keys",
      "คัดลอกคีย์มาวางในช่องข้างบน แล้วกดบันทึก",
    ],
    aiHowToNoteLabel: "หมายเหตุ",
    aiHowToNoteText: "API key จะถูกเก็บแค่ในเครื่องของผู้ใช้เท่านั้น",
    copyUsageUrl: "คัดลอกลิงก์",
    copiedUsageUrl: "คัดลอกแล้ว",
    aiSaved: "บันทึกการตั้งค่า Gemini เรียบร้อยแล้ว",
    deleteKey: "ลบ API Key",
    aiKeyDeleted: "ลบ Gemini API Key เรียบร้อยแล้ว",
    useOtherModel: "ใช้โมเดลอื่น (Use Other Model)",
    otherModelActiveBadge: (provider) => `กำลังใช้งาน: ${provider}`,
    otherProviderLabel: "เลือกผู้ให้บริการ AI",
    otherKeyLabel: "API Key",
    otherKeyOptionalHint: "ไม่บังคับสำหรับ Local (เช่น Ollama / LM Studio)",
    otherBaseUrlLabel: "Base URL (OpenAI-compatible)",
    otherModelLabel: "ชื่อโมเดล (Model ID)",
    otherModelPlaceholder: "พิมพ์หรือเลือกชื่อโมเดล...",
    otherSaveAndUse: "บันทึก",
    otherSaved: (provider) => `บันทึกและเปลี่ยนไปใช้ ${provider} แล้ว`,
    otherKeyDeleted: "ลบ API Key ของโมเดลอื่นเรียบร้อยแล้ว",
    switchBackToGemini: "กลับไปใช้ Gemini",
    switchedToGemini: "เปลี่ยนกลับไปใช้ Gemini แล้ว",
    openProviderKeyPage: (provider) => `รับคีย์ของ ${provider}`,
    dailyGoalTitle: "เป้าหมายรายวัน",
    ratioModeActive: "โหมดสัดส่วน %",
    switchToRatioMode: "สลับเป็นโหมด %",
    caloriesGoalLabel: "เป้าหมายแคลอรี่ (kcal/วัน)",
    ratioPresets: [
      { label: "สมดุล 45/30/25", c: 45, p: 30, f: 25 },
      { label: "โปรตีนสูง 35/40/25", c: 35, p: 40, f: 25 },
      { label: "คาร์บต่ำ 20/35/45", c: 20, p: 35, f: 45 },
    ],
    ratioSumLabel: (sum) => `รวม ${sum}% ${sum === 100 ? "✓" : "(ต้องเท่ากับ 100%)"}`,
    ratioSumMustBe100: (sum) => `ผลรวมสัดส่วนต้องเท่ากับ 100% (ตอนนี้ ${sum}%)`,
    primaryMetricTitle: "เกณฑ์หลักวัดผลถึงเป้า",
    primaryMetricHint:
      "เลือกได้มากกว่า 1 ข้อ · ต้องถึงเป้าครบทุกข้อที่เลือกจึงจะแสดงสีเขียวในปฏิทินและแถบสัปดาห์",
    primaryMetricShort: {
      calories: "Cal",
      carbs: "C",
      protein: "P",
      fat: "F",
    },
    targetRangeTitle: "ช่วงถึงเป้าสีเขียว (%)",
    targetRangeHint: "แคลอรี่และสารอาหารที่อยู่ในช่วง Min–Max% จะแสดงสถานะถึงเป้า (สีเขียว)",
    targetMinLabel: "ต่ำสุด Min (%)",
    targetMaxLabel: "สูงสุด Max (%)",
    targetRangeInvalid: "กรุณาตั้งค่า Min 50–100% และ Max 100–200% (Min ต้องไม่เกิน Max)",
    goalSaved: "บันทึกเป้าหมายรายวันแล้ว",
    saveGoal: "บันทึกเป้าหมาย",
    appearanceTitle: "ภาษา · ธีม · สีมื้ออาหาร",
    tdeeTitle: "ตัวช่วยคำนวณ TDEE",
    male: "ชาย",
    female: "หญิง",
    ageLabel: "อายุ (ปี)",
    weightLabel: "น้ำหนัก (กก.)",
    heightLabel: "ส่วนสูง (ซม.)",
    activityLabel: "ระดับกิจกรรม",
    activities: {
      sedentary: "นั่งทำงานเป็นหลัก (ไม่ออกกำลังกาย)",
      light: "ออกกำลังกายเบาๆ (1–3 วัน/สัปดาห์)",
      moderate: "ออกกำลังกายปานกลาง (3–5 วัน/สัปดาห์)",
      active: "ออกกำลังกายหนัก (6–7 วัน/สัปดาห์)",
      veryActive: "ออกกำลังกายหนักมาก / งานใช้แรง",
    },
    fitnessGoals: {
      lose: "ลดไขมัน",
      maintain: "คงน้ำหนัก",
      gain: "เพิ่มกล้ามเนื้อ",
    },
    calculateTdee: "คำนวณ TDEE",
    recommendedPrefix: "แนะนำ:",
    applyGoal: "ใช้เป้าหมายนี้",
    tdeeApplied: "นำเป้าหมายจาก TDEE มาใช้งานแล้ว",
    languageTitle: "ภาษา",
    languageSubtitle: "เปลี่ยนภาษาการแสดงผลทั้งแอป",
    themeTitle: "ธีมสี",
    themes: {
      light: "สว่าง",
      latte: "ลาเต้",
      matcha: "มัทฉะ",
      lavender: "ลาเวนเดอร์",
      dark: "มืด",
      system: "ตามระบบ",
    },
    mealColorsTitle: "สีหัวข้อมื้ออาหาร",
    mealColorsSubtitle: "ปรับแต่งสีแถบหัวข้อมื้ออาหารและป้ายมื้อในปฏิทิน",
    resetMealColors: "รีเซ็ตสีเริ่มต้น",
    pickMealColorAria: (meal) => `เลือกสีมื้อ${meal}`,
    updateTitle: "อัปเดตแอป",
    updateSubtitle: "ตรวจสอบเวอร์ชันใหม่จาก GitHub Releases",
    checkUpdate: "ตรวจสอบอัปเดต",
    checkingUpdate: "กำลังตรวจสอบ...",
    openReleases: "เปิดหน้า Releases",
    updateUpToDate: (version) => `คุณใช้เวอร์ชันล่าสุดแล้ว (v${version})`,
    updateAvailableTitle: (version) => `พบเวอร์ชันใหม่ v${version}`,
    downloadUpdate: "ดาวน์โหลดเวอร์ชันใหม่",
    updatePrivateRepoTitle: "Repository นี้เป็นแบบส่วนตัว",
    updatePrivateRepoHint:
      "ไม่สามารถตรวจสอบอัตโนมัติได้โดยไม่ใช้ GitHub Token คุณสามารถเปิดหน้า Releases เพื่อดาวน์โหลดเอง หรือใส่ Token ด้านล่าง",
    openGithubDownload: "เปิดหน้าดาวน์โหลด GitHub",
    githubTokenToggle: "ใส่ GitHub Token (สำหรับ Repo ส่วนตัว)",
    githubTokenSaved: "บันทึก Token แล้ว",
    githubTokenPlaceholder: "ghp_... หรือ github_pat_...",
    githubTokenHint:
      "ใช้ Personal Access Token แบบอ่านอย่างเดียว (Contents: Read) เพื่อให้ตรวจสอบอัปเดตอัตโนมัติได้",
    saveAndCheckUpdate: "บันทึกและตรวจสอบ",
    clearDataTitle: "ลบข้อมูล",
    clearDataSubtitle: "ลบข้อมูลเฉพาะส่วนหรือรีเซ็ตแอปกลับไปหน้าต้อนรับ",
    clearDataConfirmTitle: "ยืนยันการลบข้อมูล",
    clearDataConfirmBtn: "ยืนยันลบ",
    clearDataDeleting: "กำลังลบ...",
    clearDataSuccess: (label) => `ลบข้อมูล "${label}" เรียบร้อยแล้ว`,
    clearDataActions: {
      presets: {
        title: "ลบ Preset อาหาร",
        desc: "ลบเมนูประจำที่บันทึกไว้ทั้งหมด",
        confirmBody:
          "เมนูประจำ (Preset) ทั้งหมดจะถูกลบถาวรและไม่สามารถกู้คืนได้ คุณแน่ใจหรือไม่?",
      },
      foodLogs: {
        title: "ลบประวัติอาหารที่บันทึกแคลแต่ละวัน",
        desc: "ลบรายการอาหารที่กินทุกวันทั้งหมด",
        confirmBody:
          "ประวัติการบันทึกอาหารและแคลอรี่ทุกวันจะถูกลบถาวรและไม่สามารถกู้คืนได้ คุณแน่ใจหรือไม่?",
      },
      apiKeys: {
        title: "ลบ API Key",
        desc: "ลบ Gemini API Key และคีย์โมเดลอื่นทั้งหมด",
        confirmBody:
          "API Key ทั้งหมด (Gemini และโมเดลอื่น) รวมถึงสถิติการใช้ Token จะถูกลบออกจากเครื่อง คุณแน่ใจหรือไม่?",
      },
      dailyGoal: {
        title: "ลบ Daily Goals",
        desc: "รีเซ็ตเป้าหมายแคลอรี่และมาโครกลับเป็นค่าเริ่มต้น",
        confirmBody:
          "เป้าหมายรายวัน (Daily Goals) จะถูกรีเซ็ตกลับเป็นค่าเริ่มต้น (2,000 kcal) คุณแน่ใจหรือไม่?",
      },
      all: {
        title: "ลบข้อมูลทั้งหมดและกลับไปหน้า Welcome",
        desc: "ล้างประวัติอาหาร, Preset, API Key, เป้าหมาย และการตั้งค่าทั้งหมด",
        confirmBody:
          "ข้อมูลทั้งหมดในแอปจะถูกลบถาวร (ประวัติอาหาร, Preset, API Key, เป้าหมาย, ธีม) และกลับไปหน้า Welcome เริ่มต้นใหม่ คุณแน่ใจหรือไม่?",
      },
    },
    notifTitle: "การแจ้งเตือน",
    notifSubtitle: "แจ้งเตือน OS เมื่อยังขาดแคลอรี่ โปรตีน คาร์บ หรือไขมัน",
    notifStatusOn: "เปิดอยู่",
    notifStatusOff: "ปิดอยู่",
    notifMasterLabel: "เปิด/ปิดการแจ้งเตือนทั้งหมด",
    notifMasterDesc: "ปิดสวิตช์นี้เพื่อหยุดการแจ้งเตือนทุกรูปแบบ",
    notifMetricsLabel: "สารอาหารที่ให้แจ้งเตือน",
    notifMode1Title: "1. เตือนประจำช่วงวัน (เช้า / เที่ยง / เย็น)",
    notifMode1Desc: "แจ้งเตือนยอดที่ยังขาดตามเวลามื้ออาหาร",
    notifMorning: "ตอนเช้า",
    notifNoon: "ตอนเที่ยง",
    notifEvening: "ตอนเย็น",
    notifMode2Title: "2. เตือนสรุปก่อนปิดวัน (เฉพาะวันที่ยังขาด)",
    notifMode2Desc: "เด้งเตือนเฉพาะเมื่อยังกินไม่ถึงเป้าที่เลือกไว้",
    notifMode2Time: "เวลาแจ้งเตือน",
    notifMode3Title: "3. เตือนเมื่อไม่เข้าแอปนาน",
    notifMode3Desc: "ชวนกลับมาบันทึกอาหารเมื่อไม่ได้เปิดแอปเกินกำหนด",
    notifInactivityHours: (hours) =>
      hours >= 24 ? `${Math.round(hours / 24)} วัน` : `${hours} ชม.`,
    notifTestBtn: "ทดสอบส่งแจ้งเตือน OS",
    notifTestSent: "ส่งการแจ้งเตือนทดสอบแล้ว",
    exportTitle: "Export ข้อมูล (CSV)",
    exportSubtitle: "ส่งออกประวัติแคลอรี่หรือเมนูประจำเป็นไฟล์ CSV",
    exportCaloriesTitle: "Export แคลอรี่และประวัติอาหาร",
    exportCaloriesDesc: "เลือกช่วงเวลาที่ต้องการส่งออก (เปิดใน Excel ได้ทันที)",
    exportRanges: {
      all: "ทั้งหมด",
      year: "ปีนี้",
      month: "เดือนนี้",
      week: "สัปดาห์นี้",
    },
    exportCaloriesBtn: "Export แคลอรี่ (.csv)",
    exportPresetsTitle: "Export เมนูประจำ (Preset)",
    exportPresetsDesc: "ส่งออกรายการอาหารทั้งหมดที่อยู่ในเมนูประจำ",
    exportPresetsBtn: "Export Preset ทั้งหมด (.csv)",
    exporting: "กำลังส่งออก...",
    exportSuccess: (count, path) =>
      `ส่งออกสำเร็จ ${count.toLocaleString()} รายการ · บันทึกที่ ${path}`,
  },
  onboarding: {
    debugBadge: "โหมด Debug",
    skip: "ข้าม",
    back: "ย้อนกลับ",
    next: "ถัดไป",
    finish: "เริ่มใช้งาน Calorust",
    stepOf: (current, total) => `ขั้นตอนที่ ${current}/${total}`,
    mapSteps: [
      "ภาษา & ธีม",
      "ตั้งค่า AI",
      "คำนวณ TDEE",
      "เป้าหมาย",
      "ลองถ่ายรูป",
    ],
    brewingTitle: "กำลังเติมกาแฟ...",
    brewingReady: "กาแฟเต็มแก้วแล้ว พร้อมลุย!",
    brewingNextLabel: (stepName) => `ต่อไป: ${stepName}`,
    tapToContinue: "แตะเพื่อไปต่อทันที",
    tipLabel: "คำแนะนำการใช้งาน",
    welcomeTitle: "ยินดีต้อนรับสู่ Calorust",
    welcomeSubtitle: "ตั้งค่าเริ่มต้นในไม่กี่ขั้นตอน เพื่อเริ่มติดตามแคลอรี่และสารอาหารแบบง่ายๆ",
    welcomeTip: "เปลี่ยนธีมด่วนได้ตลอดเวลาจากปุ่มมุมขวาบนในหน้า วันนี้ (Today)",
    apiTitle: "เชื่อมต่อ AI ช่วยวิเคราะห์อาหาร",
    apiSubtitle: "ใส่ API Key เพื่อให้ AI อ่านรูปอาหารหรือโน้ตแล้วคำนวณแคลอรี่ให้อัตโนมัติ (ข้ามไปตั้งค่าทีหลังได้)",
    apiTip: "API Key จะถูกเก็บไว้ในเครื่องของคุณเท่านั้น และยังใช้โหมดวิเคราะห์จากโน้ตโดยไม่ต้องมีรูปได้ด้วย",
    apiGeminiTab: "Gemini (ฟรี)",
    apiOtherTab: "โมเดลอื่น",
    apiSavedBadge: "ตั้งค่าคีย์แล้ว",
    tdeeTitle: "คำนวณพลังงานต่อวัน (TDEE)",
    tdeeSubtitle: "กรอกข้อมูลร่างกายเพื่อให้แอปแนะนำเป้าหมายแคลอรี่และมาโครที่เหมาะสม",
    tdeeTip: "TDEE คือพลังงานที่ร่างกายใช้จริงต่อวัน ใช้เป็นฐานคำนวณเป้าลดไขมัน คงน้ำหนัก หรือเพิ่มกล้ามเนื้อ",
    tdeeResultNote: (bmr, tdee) => `BMR ${Math.round(bmr).toLocaleString()} · TDEE ${Math.round(tdee).toLocaleString()} kcal/วัน`,
    goalTitle: "สรุปเป้าหมายรายวัน",
    goalSubtitle: "ตรวจสอบและปรับแก้แคลอรี่ คาร์บ โปรตีน และไขมันได้ตามต้องการ",
    goalTip: "หน้า ปฏิทิน จะแสดงสีเขียวเมื่อกินถึงช่วงเป้าหมาย และแตะปุ่มขยายบนการ์ดหน้าวันนี้เพื่อบันทึกหรือแชร์สรุปได้",
    goalFromTdee: "คำนวณจาก TDEE แล้ว",
    goalEditableHint: "แตะตัวเลขเพื่อแก้ไขได้ทันที",
    photoTitle: "ลองถ่ายรูป & เพิ่มเมนูประจำ",
    photoSubtitle: "ลองถ่ายหรือเลือกรูปอาหาร แล้วบันทึกเก็บไว้ในเมนูประจำ (Preset) เพื่อกดเพิ่มครั้งหน้าใน 1 แตะ",
    photoTip: "ในหน้า เมนูประจำ (Preset) สามารถกรองเรียงตาม Carb / Protein / Fat และแตะรูปในโหมด Grid เพื่อแก้ไขได้ทันที",
    photoTake: "ถ่ายรูป",
    photoPick: "เลือกรูป",
    photoAnalyzeAi: "ให้ AI อ่านรูป",
    photoAnalyzing: "AI กำลังวิเคราะห์...",
    photoNoKeyHint: "ยังไม่ได้ใส่ API Key — สามารถกรอกชื่อและแคลอรี่เองเพื่อบันทึกเป็นเมนูประจำได้",
    photoSavePreset: "เพิ่มลงเมนูประจำ (Preset)",
    photoSavedPreset: "บันทึกเข้าเมนูประจำแล้ว!",
    photoNamePlaceholder: "เช่น กาแฟดำเย็น, ข้าวกะเพราไก่",
    doneTitle: "พร้อมใช้งานแล้ว!",
    doneSubtitle: "ตั้งค่าครบเรียบร้อย เริ่มบันทึกมื้ออาหารแรกของคุณได้เลย",
    doneStartBtn: "เริ่มใช้งาน Calorust",
    tourItems: [
      { title: "วันนี้ (Today)", desc: "ดูแคลอรี่คงเหลือ แถบมาโคร และกดขยายเพื่อบันทึก/แชร์รูปสรุปประจำวัน" },
      { title: "กล้อง (Camera)", desc: "ถ่ายรูปหรือแนบโน้ตให้ AI ช่วยคำนวณสารอาหารให้อัตโนมัติ" },
      { title: "เมนูประจำ (Presets)", desc: "กด + เพื่อบันทึกอาหารที่กินบ่อยใน 1 แตะ พร้อมกรองตามสารอาหาร" },
      { title: "ปฏิทิน (Calendar)", desc: "ติดตามความสม่ำเสมอรายเดือนด้วยสีสถานะเป้าหมาย" },
    ],
  },
  systemCategories: {
    main: "อาหาร",
    soup: "ซุป",
    snack: "ขนม",
    dessert: "ของหวาน",
    drink: "เครื่องดื่ม",
  },
};

const EN_STRINGS: Strings = {
  common: {
    appName: "Calorust",
    today: "Today",
    save: "Save",
    saving: "Saving...",
    cancel: "Cancel",
    delete: "Delete",
    deleting: "Deleting",
    edit: "Edit",
    add: "Add",
    close: "Close",
    back: "Back",
    loading: "Loading...",
    unknownError: "An unknown error occurred",
    kcal: "kcal",
    gramUnit: "g",
    dayUnit: "d",
    carbs: "Carbs",
    protein: "Protein",
    fat: "Fat",
    carbsShort: "C",
    proteinShort: "P",
    fatShort: "F",
    readImageError: "Unable to read image file",
  },
  nav: {
    ariaLabel: "Main navigation",
    today: "Today",
    calendar: "Calendar",
    camera: "Camera",
    presets: "Presets",
    settings: "Settings",
  },
  meals: {
    breakfast: "Breakfast",
    lunch: "Lunch",
    dinner: "Dinner",
    snack: "Snack",
  },
  status: {
    onTarget: "On target",
    under: "Under goal",
    over: "Over goal",
    empty: "No logs",
  },
  primaryMetrics: {
    calories: "Calories",
    carbs: "Carbs",
    protein: "Protein",
    fat: "Fat",
  },
  ring: {
    remaining: "Remaining",
    over: "Over goal",
    ariaLabel: (consumed, goal) =>
      `Consumed ${Math.round(consumed)} of ${Math.round(goal)} kcal goal`,
    primaryGoalBadge: (metricLabel, statusLabel) =>
      `Primary: ${metricLabel} · ${statusLabel}`,
  },
  todayView: {
    prevWeek: "Previous week",
    nextWeek: "Next week",
    switchThemeTo: (next) => `Switch to ${next} theme`,
    addFoodAria: "Log food",
    addFoodButton: "Log",
    emptyTitle: "No meals logged yet",
    emptySubtitle:
      "Snap a food photo for Gemini AI analysis, pick from your presets, or enter manually.",
    addFirstMeal: "Log first meal",
    deleteItemAria: (name) => `Delete ${name}`,
    increaseQtyAria: (name) => `Add 1 ${name}`,
    decreaseQtyAria: (name) => `Remove 1 ${name}`,
    showDetails: "Show items",
    hideDetails: "Hide items",
    itemNumber: (index) => `#${index}`,
    openFullSummary: "Full summary view",
    summaryModalTitle: "Daily Calorie Summary",
    summaryMealsTitle: "Meals Eaten Today",
    summaryEmptyMeals: "No meals logged for this day",
    summarySaveImage: "Save Image",
    summarySavedImage: "Saved",
    summaryShare: "Share",
    summaryShared: "Shared",
    summaryShareFallback: "Saved image & copied summary",
  },
  calendarView: {
    eyebrow: "Food Calendar",
    prevMonth: "Previous month",
    nextMonth: "Next month",
    loggedDays: "Logged Days",
    avgPerDay: "Avg / Day",
    onTarget: "On Target",
    addFoodAria: "Add food for this date",
    openDay: "Open Day",
    loadingDetail: "Loading details...",
    noLogs: "No meals logged on this day",
  },
  cameraTab: {
    title: "Food Camera",
    subtitle: "Frame your meal and tap shutter to capture a photo",
    initializing: "Starting camera...",
    flipCamera: "Switch camera",
    notePlaceholder: "Optional note e.g. half portion, no skin, 25% sweet",
    shutterAria: "Capture food photo",
    pickFromDevice: "Choose Photo",
    manualEntry: "Manual",
    unavailableTitle: "Camera Unavailable",
    unavailableHint:
      "You can still choose a food photo from your device or enter it manually.",
    retryCamera: "Retry Camera",
    noCameraSupport: "This browser or device does not support live camera capture.",
    permissionDenied: "Camera permission was denied. Allow camera access or pick a photo.",
    cameraErrorFallback: "No available camera was found on this device.",
    captureFailed: "Could not capture frame from camera. Please try again.",
  },
  presetsView: {
    eyebrow: "Quick Log",
    title: "Presets",
    newPreset: "New Preset",
    searchPlaceholder: "Search presets...",
    allCategory: "All",
    otherCategory: "Other",
    addCategory: "Category",
    manageCategories: "Manage categories",
    quickAddTo: (dateLabel) => `Tap + to log to ${dateLabel} as:`,
    emptyTitle: "No presets yet",
    emptySubtitle:
      "Create your favorite foods or check \"Save as preset\" when logging a meal for 1-tap logging.",
    emptySearch: "No presets match your search",
    createFirstPreset: "Create first preset",
    addButton: "Add",
    addedToast: (name, meal) => `Added ${name} to ${meal}`,
    usedCount: (count) => `${count}x`,
    categoryModalTitle: "Manage Categories",
    newCategoryNameLabel: "New Category Name",
    newCategoryNamePlaceholder: "e.g. Clean Food, Fruit, Coffee",
    chooseIcon: "Choose Icon",
    createCategoryBtn: "Add Category",
    existingCategories: "Existing Categories",
    systemBadge: "Default",
    categoryNameRequired: "Please enter a category name",
    deleteCategoryWarning: "Deleting moves its presets to Other",
    scrollLeft: "Scroll categories left",
    scrollRight: "Scroll categories right",
    listView: "List",
    gridView: "Grid",
    viewModeAria: "Switch between list and grid view",
    sortMacroAria: "Filter and sort by macro",
    sortByMacroTitle: "Sort by Macro",
    sortLowToHigh: "Low to High",
    sortHighToLow: "High to Low",
    sortReset: "Reset",
  },
  cropModal: {
    title: "Crop Food Photo",
    cropButton: "Crop",
    downloadButton: "Save",
    downloadedButton: "Saved",
    downloadAria: "Download photo",
    revertOriginal: "Original",
    hint: "Drag to reposition and zoom to fit the square frame",
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
    reset: "Reset",
    apply: "Apply",
  },
  presetForm: {
    createTitle: "New Preset",
    editTitle: "Edit Preset",
    photoLabel: "Food Photo (optional)",
    photoAttachHint:
      "Attach a photo for Presets & Today view, or analyze it with AI later",
    takePhoto: "Take Photo",
    pickGallery: "Choose Photo",
    removePhoto: "Remove Photo",
    nameLabel: "Food Name",
    namePlaceholder: "e.g. Grilled Chicken & Rice",
    categoryLabel: "Category",
    noCategory: "Uncategorized (Other)",
    iconLabel: "Icon",
    aiEstimateTextBtn: "AI Estimate by Name",
    aiEstimatePhotoBtn: "Analyze Photo with AI",
    aiEstimating: "AI estimating...",
    aiNameRequired: "Enter a food name first for AI estimation",
    aiPhotoRequired: "Attach a photo first to analyze with AI",
    aiFilledBanner: "AI filled nutrition values — feel free to tweak before saving.",
    caloriesLabel: "Calories (kcal)",
    carbsLabel: "Carbs (g)",
    proteinLabel: "Protein (g)",
    fatLabel: "Fat (g)",
    noteLabel: "Note",
    notePlaceholder: "e.g. 1 regular bowl, less sweet",
    nameRequired: "Please enter a food name",
    savePreset: "Save Preset",
  },
  logModal: {
    createTitle: "Log Food",
    editTitle: "Edit Food Log",
    hintLabel: "Note (optional)",
    hintPlaceholder: "e.g. half portion, no skin, less rice, 25% sweet",
    takePhoto: "Take Photo",
    pickGallery: "Choose Photo",
    attachPhotoHint: "Attach photo · AI optional",
    photoLabel: "Food Photo",
    removePhoto: "Remove Photo",
    analyzePhotoWithAi: "Analyze Photo with AI",
    analyzeWithNote: "Analyze with Note",
    analyzeTextRequired: "Please enter a food name or note to analyze with AI",
    manualEntry: "Enter Manually",
    quickPickTitle: "Quick Pick from Presets",
    quickPickEmpty: "No presets saved yet",
    quickLogTapHint: "Tap + to log instantly, or tap item to review",
    analyzingTitle: "Gemini is analyzing your meal...",
    analyzingDefaultSubtitle: "Estimating calories, carbs, protein, and fat",
    analyzingNotePrefix: "Note:",
    aiFailedPrefix: "AI analysis failed:",
    aiFailedSuffix: "(You can enter manually or retry analysis)",
    confidence: {
      high: "High confidence",
      medium: "Medium confidence",
      low: "Low confidence · please review",
    },
    estimatedServing: "Estimated serving:",
    mealLabel: "Meal",
    nameLabel: "Food Name",
    namePlaceholder: "e.g. Chicken Basil with Fried Egg",
    caloriesLabel: "Calories (kcal)",
    carbsLabel: "Carbs (g)",
    proteinLabel: "Protein (g)",
    fatLabel: "Fat (g)",
    noteLabel: "Note",
    notePlaceholder: "e.g. half portion, no skin",
    reanalyzeWithNote: "Re-analyze with Note",
    nameRequired: "Please enter a food name",
    saveAsPresetLabel: "Save as preset",
    saveAsPresetHint: "Check to keep this meal in Presets for 1-tap logging",
    presetCategoryOptional: "Preset Category (optional)",
    presetIconOptional: "Preset Icon",
    autoCategoryOption: "Auto (default)",
  },
  settingsView: {
    eyebrow: "Settings",
    title: "Goals · Language · Theme · AI",
    geminiKeyTitle: "Gemini API Key",
    geminiKeySubtitle: "Get a free key at aistudio.google.com/api-keys",
    keyConfiguredInApp: "Saved in app",
    keyFromEnv: "From .env",
    keyNotSet: "Not set",
    currentKeyPrefix: "Current key:",
    newKeyLabel: "Enter new Gemini API Key",
    showKey: "Show key",
    hideKey: "Hide key",
    modelLabel: "AI Model",
    models: {
      "gemini-3.5-flash-lite": "Gemini 3.5 Flash Lite (Recommended · Fast & Free)",
      "gemini-flash-lite-latest": "Gemini Flash Lite Latest (Auto-updated)",
      "gemini-3.1-flash-lite": "Gemini 3.1 Flash Lite (Fallback)",
    },
    testConnection: "Test Connection",
    checkTokens: "Check Tokens",
    checkingTokens: "Checking...",
    quotaTitle: "Model Limits & Token Usage",
    quotaInputLimit: "Input Limit",
    quotaOutputLimit: "Output Limit",
    quotaTodayUsage: "Today (in-app)",
    quotaAllTimeUsage: "All-time (in-app)",
    quotaTokensUnit: "tokens",
    quotaRequests: (count) => `${count.toLocaleString()} req`,
    quotaPromptShort: "In",
    quotaOutputShort: "Out",
    quotaServerNotice:
      "Google Gemini API does not expose server-side remaining free-tier quota via API key. View live quota in AI Studio.",
    openAiStudioUsage: "Open AI Studio Usage",
    openAiStudioKey: "Get API key in Google AI Studio",
    aiHowToTitle: "How to add Gemini API Key",
    aiHowToLinkPrefix: "Tap the icon above or go to",
    aiHowToSteps: [
      "Dashboard > API keys > Import Project > Create API keys",
      "Paste the key into the box above and tap Save",
    ],
    aiHowToNoteLabel: "Note",
    aiHowToNoteText: "Your API key is stored locally on your device only.",
    copyUsageUrl: "Copy Link",
    copiedUsageUrl: "Copied",
    aiSaved: "Gemini settings saved",
    deleteKey: "Delete API Key",
    aiKeyDeleted: "Gemini API key removed",
    useOtherModel: "Use Other Model",
    otherModelActiveBadge: (provider) => `Active: ${provider}`,
    otherProviderLabel: "Choose AI Provider",
    otherKeyLabel: "API Key",
    otherKeyOptionalHint: "Optional for local endpoints (e.g. Ollama / LM Studio)",
    otherBaseUrlLabel: "Base URL (OpenAI-compatible)",
    otherModelLabel: "Model ID",
    otherModelPlaceholder: "Type or pick a model ID...",
    otherSaveAndUse: "Save",
    otherSaved: (provider) => `Saved & switched to ${provider}`,
    otherKeyDeleted: "Other model API key removed",
    switchBackToGemini: "Switch back to Gemini",
    switchedToGemini: "Switched back to Gemini",
    openProviderKeyPage: (provider) => `Get ${provider} API key`,
    dailyGoalTitle: "Daily Goal",
    ratioModeActive: "Ratio % Mode",
    switchToRatioMode: "Switch to % Mode",
    caloriesGoalLabel: "Daily Calories Goal (kcal/day)",
    ratioPresets: [
      { label: "Balanced 45/30/25", c: 45, p: 30, f: 25 },
      { label: "High Protein 35/40/25", c: 35, p: 40, f: 25 },
      { label: "Low Carb 20/35/45", c: 20, p: 35, f: 45 },
    ],
    ratioSumLabel: (sum) => `Total ${sum}% ${sum === 100 ? "✓" : "(must equal 100%)"}`,
    ratioSumMustBe100: (sum) => `Macro percentages must total 100% (currently ${sum}%)`,
    primaryMetricTitle: "Primary Goal Metrics",
    primaryMetricHint:
      "Select one or more · all selected metrics must be on target for green status",
    primaryMetricShort: {
      calories: "Cal",
      carbs: "C",
      protein: "P",
      fat: "F",
    },
    targetRangeTitle: "On-Target Green Range (%)",
    targetRangeHint: "Calories and macros inside Min–Max% show as On Target (green).",
    targetMinLabel: "Min (%)",
    targetMaxLabel: "Max (%)",
    targetRangeInvalid: "Min must be 50–100% and Max must be 100–200% (Min <= Max)",
    goalSaved: "Daily goal saved",
    saveGoal: "Save Goal",
    appearanceTitle: "Language · Theme · Meal Colors",
    tdeeTitle: "TDEE Calculator",
    male: "Male",
    female: "Female",
    ageLabel: "Age (yrs)",
    weightLabel: "Weight (kg)",
    heightLabel: "Height (cm)",
    activityLabel: "Activity Level",
    activities: {
      sedentary: "Sedentary (little or no exercise)",
      light: "Lightly active (1–3 days/week)",
      moderate: "Moderately active (3–5 days/week)",
      active: "Very active (6–7 days/week)",
      veryActive: "Extra active / physical job",
    },
    fitnessGoals: {
      lose: "Fat Loss",
      maintain: "Maintain",
      gain: "Lean Bulk",
    },
    calculateTdee: "Calculate TDEE",
    recommendedPrefix: "Recommended:",
    applyGoal: "Use This Goal",
    tdeeApplied: "Applied TDEE recommended goal",
    languageTitle: "Language",
    languageSubtitle: "Switch display language across the app",
    themeTitle: "Theme",
    themes: {
      light: "Light",
      latte: "Latte",
      matcha: "Matcha",
      lavender: "Lavender",
      dark: "Dark",
      system: "System",
    },
    mealColorsTitle: "Meal Colors",
    mealColorsSubtitle: "Customize meal section headers and calendar badges",
    resetMealColors: "Reset colors",
    pickMealColorAria: (meal) => `Choose color for ${meal}`,
    updateTitle: "App Update",
    updateSubtitle: "Check for new versions on GitHub Releases",
    checkUpdate: "Check for Updates",
    checkingUpdate: "Checking...",
    openReleases: "Open Releases",
    updateUpToDate: (version) => `You are on the latest version (v${version})`,
    updateAvailableTitle: (version) => `New version v${version} available`,
    downloadUpdate: "Download Update",
    updatePrivateRepoTitle: "Private Repository",
    updatePrivateRepoHint:
      "Cannot auto-check releases without a GitHub token. Open the Releases page directly or enter a token below.",
    openGithubDownload: "Open GitHub Releases",
    githubTokenToggle: "Use GitHub Token (for Private Repo)",
    githubTokenSaved: "Token saved",
    githubTokenPlaceholder: "ghp_... or github_pat_...",
    githubTokenHint:
      "Use a read-only Personal Access Token (Contents: Read) to enable automatic update checks.",
    saveAndCheckUpdate: "Save & Check",
    clearDataTitle: "Clear Data",
    clearDataSubtitle: "Delete specific data or reset the app back to Welcome",
    clearDataConfirmTitle: "Confirm Deletion",
    clearDataConfirmBtn: "Delete",
    clearDataDeleting: "Deleting...",
    clearDataSuccess: (label) => `Cleared "${label}" successfully`,
    clearDataActions: {
      presets: {
        title: "Delete Food Presets",
        desc: "Remove all saved food presets",
        confirmBody:
          "All saved food presets will be permanently deleted and cannot be recovered. Continue?",
      },
      foodLogs: {
        title: "Delete Daily Food History",
        desc: "Remove all logged meals and daily calorie history",
        confirmBody:
          "All daily food logs and calorie history will be permanently deleted and cannot be recovered. Continue?",
      },
      apiKeys: {
        title: "Delete API Keys",
        desc: "Remove Gemini and other AI model API keys",
        confirmBody:
          "All saved API keys (Gemini and other providers) and token usage logs will be removed from this device. Continue?",
      },
      dailyGoal: {
        title: "Reset Daily Goals",
        desc: "Reset daily calorie and macro targets to defaults",
        confirmBody:
          "Your daily calorie and macro goals will be reset back to default values (2,000 kcal). Continue?",
      },
      all: {
        title: "Delete All Data & Return to Welcome",
        desc: "Wipe food history, presets, API keys, goals, and all settings",
        confirmBody:
          "All app data will be permanently deleted (food logs, presets, API keys, goals, theme) and the app will restart at the Welcome screen. Continue?",
      },
    },
    notifTitle: "Notifications",
    notifSubtitle: "OS reminders for missing Calories, Protein, Carbs & Fat",
    notifStatusOn: "On",
    notifStatusOff: "Off",
    notifMasterLabel: "Enable All Notifications",
    notifMasterDesc: "Turn off to mute all reminder types at once",
    notifMetricsLabel: "Nutrients to Remind",
    notifMode1Title: "1. Daily Meal Reminders (Morning / Noon / Evening)",
    notifMode1Desc: "Notify remaining targets at your chosen meal times",
    notifMorning: "Morning",
    notifNoon: "Noon",
    notifEvening: "Evening",
    notifMode2Title: "2. End-of-Day Deficit Alert",
    notifMode2Desc: "Only alerts when selected nutrients are still below target",
    notifMode2Time: "Alert time",
    notifMode3Title: "3. Inactivity Reminder",
    notifMode3Desc: "Nudge you to log meals when away from the app",
    notifInactivityHours: (hours) =>
      hours >= 24
        ? `${Math.round(hours / 24)} ${hours >= 48 ? "days" : "day"}`
        : `${hours} hrs`,
    notifTestBtn: "Send Test OS Notification",
    notifTestSent: "Test notification sent",
    exportTitle: "Export Data (CSV)",
    exportSubtitle: "Export calorie history or food presets as CSV files",
    exportCaloriesTitle: "Export Calorie & Food History",
    exportCaloriesDesc: "Choose a time range to export (UTF-8 Excel compatible)",
    exportRanges: {
      all: "All",
      year: "Year",
      month: "Month",
      week: "Week",
    },
    exportCaloriesBtn: "Export Calories (.csv)",
    exportPresetsTitle: "Export Food Presets",
    exportPresetsDesc: "Export all saved meals in your Presets list",
    exportPresetsBtn: "Export All Presets (.csv)",
    exporting: "Exporting...",
    exportSuccess: (count, path) =>
      `Exported ${count.toLocaleString()} rows · Saved to ${path}`,
  },
  onboarding: {
    debugBadge: "Debug Mode",
    skip: "Skip",
    back: "Back",
    next: "Next",
    finish: "Start Using Calorust",
    stepOf: (current, total) => `Step ${current}/${total}`,
    mapSteps: [
      "Language & Theme",
      "AI Setup",
      "TDEE",
      "Daily Goal",
      "Try Photo",
    ],
    brewingTitle: "Brewing your setup...",
    brewingReady: "Cup is full. You're all set!",
    brewingNextLabel: (stepName) => `Up next: ${stepName}`,
    tapToContinue: "Tap to continue now",
    tipLabel: "Quick Tip",
    welcomeTitle: "Welcome to Calorust",
    welcomeSubtitle: "Let's set up your preferences in a few quick steps so tracking stays effortless.",
    welcomeTip: "You can switch themes anytime from the top-right button on the Today tab.",
    apiTitle: "Connect AI Food Analysis",
    apiSubtitle: "Add an API key so AI can estimate calories & macros from photos or notes (you can skip for now).",
    apiTip: "Your API key stays on your device only. You can also analyze meals from notes without a photo.",
    apiGeminiTab: "Gemini (Free)",
    apiOtherTab: "Other Model",
    apiSavedBadge: "Key configured",
    tdeeTitle: "Calculate Your TDEE",
    tdeeSubtitle: "Enter your body stats to get a personalized daily calorie and macro recommendation.",
    tdeeTip: "TDEE estimates your daily energy burn to guide fat loss, maintenance, or lean bulk goals.",
    tdeeResultNote: (bmr, tdee) => `BMR ${Math.round(bmr).toLocaleString()} · TDEE ${Math.round(tdee).toLocaleString()} kcal/day`,
    goalTitle: "Review Your Daily Goal",
    goalSubtitle: "Review and fine-tune your daily calories, carbs, protein, and fat targets.",
    goalTip: "Calendar days turn green when you hit your target range. Tap the expand icon on Today to share your summary card.",
    goalFromTdee: "Calculated from TDEE",
    goalEditableHint: "Tap any number to edit",
    photoTitle: "Try a Photo & Save to Presets",
    photoSubtitle: "Snap or pick a meal photo and save it as a Preset for 1-tap logging later.",
    photoTip: "In Presets, filter/sort by Carb, Protein, or Fat, and tap any photo in Grid view to edit it.",
    photoTake: "Take Photo",
    photoPick: "Pick Photo",
    photoAnalyzeAi: "Analyze with AI",
    photoAnalyzing: "AI is analyzing...",
    photoNoKeyHint: "No API key set yet — you can still enter name & macros manually to save a preset.",
    photoSavePreset: "Add to Presets",
    photoSavedPreset: "Saved to Presets!",
    photoNamePlaceholder: "e.g. Iced Americano, Chicken Rice",
    doneTitle: "You're All Set!",
    doneSubtitle: "Your Calorust workspace is ready. Start logging your first meal.",
    doneStartBtn: "Start Using Calorust",
    tourItems: [
      { title: "Today", desc: "Track remaining calories, macro bars, and export/share your daily summary card." },
      { title: "Camera", desc: "Snap a food photo or add a note for instant AI nutrition estimates." },
      { title: "Presets", desc: "Log frequent meals in 1 tap and sort by Carb, Protein, or Fat." },
      { title: "Calendar", desc: "Review monthly streaks with color-coded goal status." },
    ],
  },
  systemCategories: {
    main: "Food",
    soup: "Soup",
    snack: "Snack",
    dessert: "Dessert",
    drink: "Drink",
  },
};

export function getStrings(lang: Language): Strings {
  return lang === "en" ? EN_STRINGS : TH_STRINGS;
}

interface I18nContextValue {
  lang: Language;
  t: Strings;
  categoryLabel: (category: Pick<PresetCategory, "slug" | "name">) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: "th",
  t: TH_STRINGS,
  categoryLabel: (cat) =>
    (cat.slug && TH_STRINGS.systemCategories[cat.slug]) || cat.name,
});

export function I18nProvider({
  language,
  children,
}: {
  language: Language;
  children: ReactNode;
}) {
  const value = useMemo<I18nContextValue>(() => {
    const t = getStrings(language);
    return {
      lang: language,
      t,
      categoryLabel: (cat) =>
        (cat.slug && t.systemCategories[cat.slug]) || cat.name,
    };
  }, [language]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
