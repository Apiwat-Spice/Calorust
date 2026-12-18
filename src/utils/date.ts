import type { Language, MealType } from "../types";

const THAI_WEEKDAYS_SHORT = ["จ", "อ", "พ", "พฤ", "ศ", "ส", "อา"] as const;
const EN_WEEKDAYS_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

const THAI_WEEKDAYS_BY_JS_DAY = [
  "อา.",
  "จ.",
  "อ.",
  "พ.",
  "พฤ.",
  "ศ.",
  "ส.",
] as const;

const EN_WEEKDAYS_BY_JS_DAY = [
  "Sun",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
] as const;

const THAI_MONTHS_SHORT = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค.",
] as const;

const EN_MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const THAI_MONTHS_FULL = [
  "มกราคม",
  "กุมภาพันธ์",
  "มีนาคม",
  "เมษายน",
  "พฤษภาคม",
  "มิถุนายน",
  "กรกฎาคม",
  "สิงหาคม",
  "กันยายน",
  "ตุลาคม",
  "พฤศจิกายน",
  "ธันวาคม",
] as const;

const EN_MONTHS_FULL = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export function getWeekdaysShort(lang: Language): readonly string[] {
  return lang === "en" ? EN_WEEKDAYS_SHORT : THAI_WEEKDAYS_SHORT;
}

export function toIsoDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function todayIso(): string {
  return toIsoDate(new Date());
}

export function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDays(iso: string, delta: number): string {
  const d = parseIsoDate(iso);
  d.setDate(d.getDate() + delta);
  return toIsoDate(d);
}

/** Returns Monday..Sunday ISO dates for the week containing `iso`. */
export function getWeekDates(iso: string): string[] {
  const d = parseIsoDate(iso);
  const jsDay = d.getDay(); // 0=Sun .. 6=Sat
  const offsetToMonday = jsDay === 0 ? -6 : 1 - jsDay;
  d.setDate(d.getDate() + offsetToMonday);
  const result: string[] = [];
  for (let i = 0; i < 7; i++) {
    const cur = new Date(d.getFullYear(), d.getMonth(), d.getDate() + i);
    result.push(toIsoDate(cur));
  }
  return result;
}

export interface CalendarCell {
  date: string;
  dayNumber: number;
  inMonth: boolean;
}

/** Returns a Monday-first 7-column grid for the given 1-indexed year/month. */
export function getMonthGrid(year: number, month: number): CalendarCell[] {
  const first = new Date(year, month - 1, 1);
  const last = new Date(year, month, 0);
  const jsFirstDay = first.getDay();
  const leadDays = jsFirstDay === 0 ? 6 : jsFirstDay - 1;

  const cells: CalendarCell[] = [];
  for (let i = leadDays; i > 0; i--) {
    const d = new Date(year, month - 1, 1 - i);
    cells.push({ date: toIsoDate(d), dayNumber: d.getDate(), inMonth: false });
  }
  for (let day = 1; day <= last.getDate(); day++) {
    const d = new Date(year, month - 1, day);
    cells.push({ date: toIsoDate(d), dayNumber: day, inMonth: true });
  }
  while (cells.length % 7 !== 0) {
    const nextIdx = cells.length - leadDays - last.getDate() + 1;
    const d = new Date(year, month, nextIdx);
    cells.push({ date: toIsoDate(d), dayNumber: d.getDate(), inMonth: false });
  }
  return cells;
}

/** e.g. "พฤ. 17 ธ.ค." (th) or "Thu, Dec 17" (en) */
export function formatDateShort(iso: string, lang: Language = "th"): string {
  const d = parseIsoDate(iso);
  if (lang === "en") {
    const dow = EN_WEEKDAYS_BY_JS_DAY[d.getDay()];
    const month = EN_MONTHS_SHORT[d.getMonth()];
    return `${dow}, ${month} ${d.getDate()}`;
  }
  const dow = THAI_WEEKDAYS_BY_JS_DAY[d.getDay()];
  const month = THAI_MONTHS_SHORT[d.getMonth()];
  return `${dow} ${d.getDate()} ${month}`;
}

/** e.g. "17 ธ.ค. 2569" (th) or "Dec 17, 2026" (en) */
export function formatDateFull(iso: string, lang: Language = "th"): string {
  const d = parseIsoDate(iso);
  if (lang === "en") {
    const month = EN_MONTHS_SHORT[d.getMonth()];
    return `${month} ${d.getDate()}, ${d.getFullYear()}`;
  }
  const month = THAI_MONTHS_SHORT[d.getMonth()];
  return `${d.getDate()} ${month} ${d.getFullYear() + 543}`;
}

/** e.g. "ธันวาคม 2569" (th) or "December 2026" (en) */
export function formatMonthYear(
  year: number,
  month: number,
  lang: Language = "th",
): string {
  if (lang === "en") {
    const label = EN_MONTHS_FULL[month - 1] ?? "";
    return `${label} ${year}`;
  }
  const label = THAI_MONTHS_FULL[month - 1] ?? "";
  return `${label} ${year + 543}`;
}

/** Infers a sensible default meal type from the current local hour. */
export function inferDefaultMealType(): MealType {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 11) return "breakfast";
  if (hour >= 11 && hour < 15) return "lunch";
  if (hour >= 17 && hour < 22) return "dinner";
  return "snack";
}
