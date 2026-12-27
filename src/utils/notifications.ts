import { sendOsNotificationCommand } from "../api";
import {
  PRIMARY_METRIC_ORDER,
  type DayDetail,
  type Language,
  type PrimaryGoalMetric,
} from "../types";

export interface NotificationSettings {
  enabled: boolean;
  metrics: PrimaryGoalMetric[];
  daily: {
    enabled: boolean;
    morningEnabled: boolean;
    morningTime: string;
    noonEnabled: boolean;
    noonTime: string;
    eveningEnabled: boolean;
    eveningTime: string;
  };
  endOfDay: {
    enabled: boolean;
    time: string;
  };
  inactivity: {
    enabled: boolean;
    hours: number;
  };
}

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  enabled: false,
  metrics: ["calories", "carbs", "protein", "fat"],
  daily: {
    enabled: true,
    morningEnabled: true,
    morningTime: "08:30",
    noonEnabled: true,
    noonTime: "12:30",
    eveningEnabled: true,
    eveningTime: "18:30",
  },
  endOfDay: {
    enabled: true,
    time: "20:00",
  },
  inactivity: {
    enabled: true,
    hours: 24,
  },
};

const STORAGE_KEY = "calorust_notification_settings";
const LAST_ACTIVE_KEY = "calorust_last_active_ts";
const FIRED_SLOTS_KEY = "calorust_notif_fired_slots";

function normalizeTime(raw: unknown, fallback: string): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  return /^\d{2}:\d{2}$/.test(trimmed) ? trimmed : fallback;
}

export function loadNotificationSettings(): NotificationSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_NOTIFICATION_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<NotificationSettings>;
    const metrics = Array.isArray(parsed.metrics)
      ? PRIMARY_METRIC_ORDER.filter((m) => parsed.metrics?.includes(m))
      : DEFAULT_NOTIFICATION_SETTINGS.metrics;
    return {
      enabled: Boolean(parsed.enabled),
      metrics: metrics.length > 0 ? metrics : DEFAULT_NOTIFICATION_SETTINGS.metrics,
      daily: {
        enabled: parsed.daily?.enabled ?? DEFAULT_NOTIFICATION_SETTINGS.daily.enabled,
        morningEnabled:
          parsed.daily?.morningEnabled ??
          DEFAULT_NOTIFICATION_SETTINGS.daily.morningEnabled,
        morningTime: normalizeTime(
          parsed.daily?.morningTime,
          DEFAULT_NOTIFICATION_SETTINGS.daily.morningTime,
        ),
        noonEnabled:
          parsed.daily?.noonEnabled ??
          DEFAULT_NOTIFICATION_SETTINGS.daily.noonEnabled,
        noonTime: normalizeTime(
          parsed.daily?.noonTime,
          DEFAULT_NOTIFICATION_SETTINGS.daily.noonTime,
        ),
        eveningEnabled:
          parsed.daily?.eveningEnabled ??
          DEFAULT_NOTIFICATION_SETTINGS.daily.eveningEnabled,
        eveningTime: normalizeTime(
          parsed.daily?.eveningTime,
          DEFAULT_NOTIFICATION_SETTINGS.daily.eveningTime,
        ),
      },
      endOfDay: {
        enabled:
          parsed.endOfDay?.enabled ??
          DEFAULT_NOTIFICATION_SETTINGS.endOfDay.enabled,
        time: normalizeTime(
          parsed.endOfDay?.time,
          DEFAULT_NOTIFICATION_SETTINGS.endOfDay.time,
        ),
      },
      inactivity: {
        enabled:
          parsed.inactivity?.enabled ??
          DEFAULT_NOTIFICATION_SETTINGS.inactivity.enabled,
        hours:
          typeof parsed.inactivity?.hours === "number" &&
          parsed.inactivity.hours >= 1
            ? parsed.inactivity.hours
            : DEFAULT_NOTIFICATION_SETTINGS.inactivity.hours,
      },
    };
  } catch {
    return DEFAULT_NOTIFICATION_SETTINGS;
  }
}

export function saveNotificationSettings(next: NotificationSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

export function clearNotificationSettingsStorage(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    window.localStorage.removeItem(FIRED_SLOTS_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function touchLastActiveTimestamp(): void {
  try {
    window.localStorage.setItem(LAST_ACTIVE_KEY, String(Date.now()));
  } catch {
    // Ignore
  }
}

export function getLastActiveTimestamp(): number {
  try {
    const raw = window.localStorage.getItem(LAST_ACTIVE_KEY);
    const parsed = raw ? Number.parseInt(raw, 10) : NaN;
    return Number.isFinite(parsed) ? parsed : Date.now();
  } catch {
    return Date.now();
  }
}

export function buildDeficitSummary(
  detail: DayDetail | null,
  metrics: readonly PrimaryGoalMetric[],
  lang: Language,
): { hasDeficit: boolean; body: string } {
  const activeMetrics =
    metrics.length > 0 ? metrics : DEFAULT_NOTIFICATION_SETTINGS.metrics;

  if (!detail) {
    return {
      hasDeficit: true,
      body:
        lang === "en"
          ? "Log your meals today to stay on top of your calorie & macro goals."
          : "อย่าลืมบันทึกอาหารวันนี้เพื่อติดตามแคลอรี่และสารอาหารให้ครบเป้านะครับ",
    };
  }

  const { summary } = detail;
  const parts: string[] = [];

  if (activeMetrics.includes("calories")) {
    const rem = Math.round(summary.goal.calories - summary.totalCalories);
    if (rem > 0) {
      parts.push(
        lang === "en"
          ? `Calories ${rem.toLocaleString()} kcal`
          : `แคลอรี่ ${rem.toLocaleString()} kcal`,
      );
    }
  }
  if (activeMetrics.includes("protein")) {
    const rem = Math.round(summary.goal.proteinG - summary.totalProteinG);
    if (rem > 0) {
      parts.push(lang === "en" ? `Protein ${rem}g` : `โปรตีน ${rem} ก.`);
    }
  }
  if (activeMetrics.includes("carbs")) {
    const rem = Math.round(summary.goal.carbsG - summary.totalCarbsG);
    if (rem > 0) {
      parts.push(lang === "en" ? `Carbs ${rem}g` : `คาร์บ ${rem} ก.`);
    }
  }
  if (activeMetrics.includes("fat")) {
    const rem = Math.round(summary.goal.fatG - summary.totalFatG);
    if (rem > 0) {
      parts.push(lang === "en" ? `Fat ${rem}g` : `ไขมัน ${rem} ก.`);
    }
  }

  if (parts.length === 0) {
    return {
      hasDeficit: false,
      body:
        lang === "en"
          ? "Great job! You've hit all your selected nutrition targets today."
          : "เยี่ยมมาก! วันนี้คุณกินครบทุกเป้าหมายที่เลือกไว้แล้ว",
    };
  }

  const prefix = lang === "en" ? "Still needed today: " : "วันนี้ยังขาด: ";
  return {
    hasDeficit: true,
    body: `${prefix}${parts.join(" · ")}`,
  };
}

export async function requestOsNotificationPermission(): Promise<void> {
  if (
    typeof window !== "undefined" &&
    typeof window.CaloriRustNative?.requestNotificationPermission === "function"
  ) {
    window.CaloriRustNative.requestNotificationPermission();
    return;
  }
  if (typeof Notification !== "undefined" && Notification.permission === "default") {
    try {
      await Notification.requestPermission();
    } catch {
      // Ignore permission errors
    }
  }
}

export async function sendOsNotification(
  title: string,
  body: string,
): Promise<void> {
  if (
    typeof window !== "undefined" &&
    typeof window.CaloriRustNative?.sendNotificationNow === "function"
  ) {
    window.CaloriRustNative.sendNotificationNow(title, body);
    return;
  }

  const inTauri =
    typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
  if (inTauri) {
    await sendOsNotificationCommand(title, body);
    return;
  }

  if (typeof Notification !== "undefined") {
    if (Notification.permission === "default") {
      await Notification.requestPermission();
    }
    if (Notification.permission === "granted") {
      new Notification(title, { body });
    }
  }
}

function parseHourMinute(hhmm: string): { hour: number; minute: number } {
  const [hStr, mStr] = hhmm.split(":");
  const hour = Math.max(0, Math.min(23, Number.parseInt(hStr, 10) || 0));
  const minute = Math.max(0, Math.min(59, Number.parseInt(mStr, 10) || 0));
  return { hour, minute };
}

export function syncAndroidNotificationSchedule(
  settings: NotificationSettings,
  todayDetail: DayDetail | null,
  lang: Language,
): void {
  if (
    typeof window === "undefined" ||
    typeof window.CaloriRustNative?.scheduleNotifications !== "function"
  ) {
    return;
  }

  if (!settings.enabled) {
    window.CaloriRustNative.scheduleNotifications(
      JSON.stringify({ enabled: false, items: [] }),
    );
    return;
  }

  const now = new Date();
  const todayLocalIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const activeMetrics =
    settings.metrics.length > 0
      ? settings.metrics
      : DEFAULT_NOTIFICATION_SETTINGS.metrics;
  const deficit = buildDeficitSummary(todayDetail, activeMetrics, lang);
  const items: Array<Record<string, unknown>> = [];

  if (settings.daily.enabled) {
    if (settings.daily.morningEnabled) {
      const { hour, minute } = parseHourMinute(settings.daily.morningTime);
      items.push({
        id: 2001,
        hour,
        minute,
        repeatingDaily: true,
        dynamicDeficit: true,
        onlyIfDeficit: false,
        title: lang === "en" ? "Calorust · Morning Check-in" : "Calorust · เตือนมื้อเช้า",
        body: deficit.body,
      });
    }
    if (settings.daily.noonEnabled) {
      const { hour, minute } = parseHourMinute(settings.daily.noonTime);
      items.push({
        id: 2002,
        hour,
        minute,
        repeatingDaily: true,
        dynamicDeficit: true,
        onlyIfDeficit: false,
        title: lang === "en" ? "Calorust · Midday Check-in" : "Calorust · เตือนมื้อเที่ยง",
        body: deficit.body,
      });
    }
    if (settings.daily.eveningEnabled) {
      const { hour, minute } = parseHourMinute(settings.daily.eveningTime);
      items.push({
        id: 2003,
        hour,
        minute,
        repeatingDaily: true,
        dynamicDeficit: true,
        onlyIfDeficit: false,
        title: lang === "en" ? "Calorust · Dinner Check-in" : "Calorust · เตือนมื้อเย็น",
        body: deficit.body,
      });
    }
  }

  if (settings.endOfDay.enabled) {
    const { hour, minute } = parseHourMinute(settings.endOfDay.time);
    items.push({
      id: 2004,
      hour,
      minute,
      repeatingDaily: true,
      dynamicDeficit: true,
      onlyIfDeficit: true,
      title:
        lang === "en"
          ? "Calorust · End-of-Day Reminder"
          : "Calorust · สรุปสารอาหารที่ยังขาด",
      body: deficit.body,
    });
  }

  if (settings.inactivity.enabled) {
    items.push({
      id: 2005,
      delayHours: settings.inactivity.hours,
      repeatingDaily: false,
      dynamicDeficit: false,
      onlyIfDeficit: false,
      title:
        lang === "en" ? "Calorust · We Miss You!" : "Calorust · อย่าลืมบันทึกอาหารนะ",
      body:
        lang === "en"
          ? "You haven't logged a meal in a while. Tap to update today's nutrition."
          : "ไม่ได้เข้าแอปมาบันทึกอาหารสักพักแล้ว มาอัปเดตมื้อวันนี้กันเถอะ!",
    });
  }

  const context = {
    lang,
    scheduledDate: todayDetail?.summary.date ?? todayLocalIso,
    metrics: activeMetrics,
    goal: todayDetail
      ? {
          calories: todayDetail.summary.goal.calories,
          carbsG: todayDetail.summary.goal.carbsG,
          proteinG: todayDetail.summary.goal.proteinG,
          fatG: todayDetail.summary.goal.fatG,
        }
      : null,
    totals: todayDetail
      ? {
          calories: todayDetail.summary.totalCalories,
          carbsG: todayDetail.summary.totalCarbsG,
          proteinG: todayDetail.summary.totalProteinG,
          fatG: todayDetail.summary.totalFatG,
        }
      : null,
  };

  window.CaloriRustNative.scheduleNotifications(
    JSON.stringify({ enabled: true, context, items }),
  );
}

function getFiredSlots(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(FIRED_SLOTS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function markSlotFired(slotKey: string, dateIso: string): void {
  try {
    const map = getFiredSlots();
    map[slotKey] = dateIso;
    window.localStorage.setItem(FIRED_SLOTS_KEY, JSON.stringify(map));
  } catch {
    // Ignore
  }
}

export async function checkAndFireScheduledNotifications(
  settings: NotificationSettings,
  todayDetail: DayDetail | null,
  lang: Language,
): Promise<void> {
  if (!settings.enabled) return;

  const now = new Date();
  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const currentHHMM = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const fired = getFiredSlots();
  const deficit = buildDeficitSummary(todayDetail, settings.metrics, lang);

  if (settings.daily.enabled) {
    const dailySlots = [
      {
        key: "morning",
        enabled: settings.daily.morningEnabled,
        time: settings.daily.morningTime,
        title:
          lang === "en" ? "Calorust · Morning Check-in" : "Calorust · เตือนมื้อเช้า",
      },
      {
        key: "noon",
        enabled: settings.daily.noonEnabled,
        time: settings.daily.noonTime,
        title:
          lang === "en" ? "Calorust · Midday Check-in" : "Calorust · เตือนมื้อเที่ยง",
      },
      {
        key: "evening",
        enabled: settings.daily.eveningEnabled,
        time: settings.daily.eveningTime,
        title:
          lang === "en" ? "Calorust · Dinner Check-in" : "Calorust · เตือนมื้อเย็น",
      },
    ];

    for (const slot of dailySlots) {
      if (
        slot.enabled &&
        currentHHMM === slot.time &&
        fired[slot.key] !== todayKey
      ) {
        markSlotFired(slot.key, todayKey);
        await sendOsNotification(slot.title, deficit.body);
      }
    }
  }

  if (
    settings.endOfDay.enabled &&
    deficit.hasDeficit &&
    currentHHMM === settings.endOfDay.time &&
    fired.endOfDay !== todayKey
  ) {
    markSlotFired("endOfDay", todayKey);
    await sendOsNotification(
      lang === "en"
        ? "Calorust · End-of-Day Reminder"
        : "Calorust · สรุปสารอาหารที่ยังขาด",
      deficit.body,
    );
  }
}
