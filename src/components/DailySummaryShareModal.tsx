import { useEffect, useMemo, useState } from "react";
import {
  Check,
  Coffee,
  Cookie,
  Download,
  Loader2,
  Share2,
  Sunset,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { getFoodImage } from "../api";
import appLogoUrl from "../assets/app-logo.png";
import { useI18n } from "../i18n";
import {
  DEFAULT_MEAL_COLORS,
  isDefaultPrimaryMetrics,
  MEAL_ORDER,
  normalizePrimaryMetrics,
  type DayDetail,
  type MealColors,
  type MealType,
  type ResolvedTheme,
} from "../types";
import { getMealHeaderStyle, normalizeHexColor } from "../utils/color";
import { formatDateFull } from "../utils/date";
import { groupFoodLogs, type FoodLogGroup } from "../utils/foodGroups";
import { downloadPhotoDataUrl, shareImageNative } from "../utils/image";
import { CalorieRing } from "./CalorieRing";
import { FoodThumbnail } from "./FoodThumbnail";
import { MacroBars } from "./MacroBars";

interface DailySummaryShareModalProps {
  selectedDate: string;
  dayDetail: DayDetail;
  resolvedTheme: ResolvedTheme;
  mealColors: MealColors;
  onClose: () => void;
}

const MEAL_ICON: Record<MealType, typeof Coffee> = {
  breakfast: Coffee,
  lunch: UtensilsCrossed,
  dinner: Sunset,
  snack: Cookie,
};

interface CanvasPalette {
  bg: string;
  cardBg: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  pillBg: string;
  trackBg: string;
  accent: string;
  statusOnTarget: string;
  statusUnder: string;
  statusOver: string;
}

const CANVAS_PALETTES: Record<ResolvedTheme, CanvasPalette> = {
  light: {
    bg: "#f1f5f9",
    cardBg: "#ffffff",
    border: "#e2e8f0",
    textPrimary: "#0f172a",
    textSecondary: "#475569",
    textMuted: "#94a3b8",
    pillBg: "#f1f5f9",
    trackBg: "#e2e8f0",
    accent: "#10b981",
    statusOnTarget: "#10b981",
    statusUnder: "#f59e0b",
    statusOver: "#f43f5e",
  },
  latte: {
    bg: "#efe4d6",
    cardBg: "#fffcf7",
    border: "#e2d2be",
    textPrimary: "#2e1f16",
    textSecondary: "#634c3a",
    textMuted: "#9d836b",
    pillBg: "#f6eadf",
    trackBg: "#e2d2be",
    accent: "#b06437",
    statusOnTarget: "#b06437",
    statusUnder: "#d97706",
    statusOver: "#e11d48",
  },
  matcha: {
    bg: "#e7dfd1",
    cardBg: "#ffffff",
    border: "#c0cfb2",
    textPrimary: "#1f3023",
    textSecondary: "#44624a",
    textMuted: "#768f76",
    pillBg: "#eef3ea",
    trackBg: "#dbe6d3",
    accent: "#44624a",
    statusOnTarget: "#44624a",
    statusUnder: "#d97706",
    statusOver: "#e11d48",
  },
  lavender: {
    bg: "#ede5f7",
    cardBg: "#fdfbff",
    border: "#dccce9",
    textPrimary: "#1a0c59",
    textSecondary: "#5c36a8",
    textMuted: "#9f7ed4",
    pillBg: "#f3ecfb",
    trackBg: "#e5d7f5",
    accent: "#7d52cc",
    statusOnTarget: "#7d52cc",
    statusUnder: "#d97706",
    statusOver: "#e11d48",
  },
  dark: {
    bg: "#020617",
    cardBg: "#0f172a",
    border: "#1e293b",
    textPrimary: "#f8fafc",
    textSecondary: "#cbd5e1",
    textMuted: "#64748b",
    pillBg: "#1e293b",
    trackBg: "#1e293b",
    accent: "#10b981",
    statusOnTarget: "#10b981",
    statusUnder: "#fbbf24",
    statusOver: "#fb7185",
  },
};

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut}…`;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  size: number,
  radius: number,
) {
  const srcSize = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
  const sx = ((img.naturalWidth || img.width) - srcSize) / 2;
  const sy = ((img.naturalHeight || img.height) - srcSize) / 2;
  ctx.save();
  drawRoundRect(ctx, x, y, size, size, radius);
  ctx.clip();
  ctx.drawImage(img, sx, sy, srcSize, srcSize, x, y, size, size);
  ctx.restore();
}

export function DailySummaryShareModal({
  selectedDate,
  dayDetail,
  resolvedTheme,
  mealColors,
  onClose,
}: DailySummaryShareModalProps) {
  const { lang, t } = useI18n();
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const { summary, logs } = dayDetail;

  const groupedByMeal = useMemo(() => {
    const map: Record<
      MealType,
      { groups: FoodLogGroup[]; totalCalories: number }
    > = {
      breakfast: { groups: [], totalCalories: 0 },
      lunch: { groups: [], totalCalories: 0 },
      dinner: { groups: [], totalCalories: 0 },
      snack: { groups: [], totalCalories: 0 },
    };
    for (const mealType of MEAL_ORDER) {
      const items = logs.filter((l) => l.mealType === mealType);
      map[mealType] = {
        groups: groupFoodLogs(items),
        totalCalories: items.reduce((acc, item) => acc + item.calories, 0),
      };
    }
    return map;
  }, [logs]);

  const activeMeals = useMemo(
    () => MEAL_ORDER.filter((m) => groupedByMeal[m].groups.length > 0),
    [groupedByMeal],
  );

  const dateLabel = formatDateFull(selectedDate, lang);

  async function renderSummaryCanvas(): Promise<string> {
    const pal = CANVAS_PALETTES[resolvedTheme];
    const scale = 2;
    const width = 440;
    const pad = 24;
    const cardX = 16;
    const cardW = width - cardX * 2;
    const innerX = cardX + pad;
    const innerW = cardW - pad * 2;

    // Preload food thumbnails for canvas rendering
    const thumbMap = new Map<string, HTMLImageElement>();
    const uniquePaths = new Set<string>();
    for (const meal of activeMeals) {
      for (const group of groupedByMeal[meal].groups) {
        if (group.representativeImagePath) {
          uniquePaths.add(group.representativeImagePath);
        }
      }
    }
    await Promise.all(
      Array.from(uniquePaths).map(async (path) => {
        try {
          const dataUrl = await getFoodImage(path);
          const img = await loadImage(dataUrl);
          if (img) thumbMap.set(path, img);
        } catch {
          // Ignore thumbnail load error
        }
      }),
    );

    // Pre-calculate height based on meals
    const headerH = 60;
    const ringSectionH = 235;
    const macroSectionH = 132;
    const mealsTitleH = 34;
    let mealsBodyH = 0;
    if (activeMeals.length === 0) {
      mealsBodyH = 44;
    } else {
      for (const meal of activeMeals) {
        mealsBodyH += 34 + groupedByMeal[meal].groups.length * 48 + 10;
      }
    }
    const footerH = 28;
    const cardH =
      pad +
      headerH +
      ringSectionH +
      macroSectionH +
      mealsTitleH +
      mealsBodyH +
      footerH +
      pad;
    const height = cardH + 32;

    const canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas context unavailable");
    }
    ctx.scale(scale, scale);

    const fontStack =
      '"Segoe UI", "Noto Sans Thai", "Sarabun", -apple-system, BlinkMacSystemFont, sans-serif';

    // Outer background
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, width, height);

    // Main card
    drawRoundRect(ctx, cardX, 16, cardW, cardH, 26);
    ctx.fillStyle = pal.cardBg;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = pal.border;
    ctx.stroke();

    let y = 16 + pad;

    // Brand Header (Logo + Calorust + Date)
    const logoImg = await loadImage(appLogoUrl);
    if (logoImg) {
      ctx.save();
      drawRoundRect(ctx, innerX, y, 38, 38, 10);
      ctx.clip();
      ctx.drawImage(logoImg, innerX, y, 38, 38);
      ctx.restore();
    }

    ctx.fillStyle = pal.textPrimary;
    ctx.font = `800 18px ${fontStack}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(t.common.appName, innerX + 48, y + 2);

    ctx.fillStyle = pal.textMuted;
    ctx.font = `600 11px ${fontStack}`;
    ctx.fillText(t.todayView.summaryModalTitle, innerX + 48, y + 24);

    ctx.fillStyle = pal.textSecondary;
    ctx.font = `700 12px ${fontStack}`;
    ctx.textAlign = "right";
    ctx.fillText(dateLabel, innerX + innerW, y + 12);

    y += headerH;

    // Divider
    ctx.strokeStyle = pal.border;
    ctx.beginPath();
    ctx.moveTo(innerX, y - 8);
    ctx.lineTo(innerX + innerW, y - 8);
    ctx.stroke();

    // Calorie Ring
    const cx = width / 2;
    const cy = y + 92;
    const radius = 78;
    const strokeW = 14;
    const ratio = summary.goal.calories > 0 ? summary.totalCalories / summary.goal.calories : 0;
    const progress = Math.max(0, Math.min(ratio, 1));
    const diff = Math.round(summary.goal.calories - summary.totalCalories);
    const isOver = diff < 0;

    let ringColor = pal.accent;
    if (summary.status === "over") ringColor = pal.statusOver;
    else if (summary.status === "under") ringColor = pal.accent;
    else if (summary.status === "onTarget") ringColor = pal.statusOnTarget;

    // Ring track
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = pal.trackBg;
    ctx.lineWidth = strokeW;
    ctx.stroke();

    // Ring progress arc
    if (progress > 0) {
      ctx.beginPath();
      ctx.arc(
        cx,
        cy,
        radius,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * progress,
      );
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = strokeW;
      ctx.lineCap = "round";
      ctx.stroke();
    }

    // Ring center text
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = pal.textMuted;
    ctx.font = `600 12px ${fontStack}`;
    ctx.fillText(isOver ? t.ring.over : t.ring.remaining, cx, cy - 34);

    ctx.fillStyle = isOver ? pal.statusOver : pal.textPrimary;
    ctx.font = `800 32px ${fontStack}`;
    ctx.fillText(Math.abs(diff).toLocaleString(), cx, cy - 4);

    ctx.fillStyle = pal.textMuted;
    ctx.font = `600 11px ${fontStack}`;
    ctx.fillText(t.common.kcal.toUpperCase(), cx, cy + 20);

    // Consumed / Goal pill inside ring
    const consumedLabel = `${Math.round(summary.totalCalories).toLocaleString()} / ${Math.round(summary.goal.calories).toLocaleString()}`;
    ctx.font = `600 11px ${fontStack}`;
    const pillW = Math.max(88, ctx.measureText(consumedLabel).width + 20);
    drawRoundRect(ctx, cx - pillW / 2, cy + 32, pillW, 20, 10);
    ctx.fillStyle = pal.pillBg;
    ctx.fill();
    ctx.fillStyle = pal.textSecondary;
    ctx.fillText(consumedLabel, cx, cy + 42);

    // Primary metrics badge below ring
    const normalizedMetrics = normalizePrimaryMetrics(
      summary.goal.primaryMetrics,
    );
    const badgeText = isDefaultPrimaryMetrics(normalizedMetrics)
      ? t.status[summary.status]
      : t.ring.primaryGoalBadge(
          normalizedMetrics.map((m) => t.primaryMetrics[m]).join(" + "),
          t.status[summary.status],
        );
    ctx.font = `600 11px ${fontStack}`;
    const badgeW = Math.min(innerW, ctx.measureText(badgeText).width + 32);
    const badgeY = cy + radius + 18;
    drawRoundRect(ctx, cx - badgeW / 2, badgeY, badgeW, 24, 12);
    ctx.fillStyle = pal.pillBg;
    ctx.fill();
    ctx.fillStyle = pal.textSecondary;
    ctx.fillText(truncateText(ctx, badgeText, badgeW - 18), cx, badgeY + 12);

    y += ringSectionH;

    // Macro Bars
    const macros = [
      {
        label: t.common.carbs,
        consumed: summary.totalCarbsG,
        goal: summary.goal.carbsG,
        color: "#f59e0b",
      },
      {
        label: t.common.protein,
        consumed: summary.totalProteinG,
        goal: summary.goal.proteinG,
        color: "#0ea5e9",
      },
      {
        label: t.common.fat,
        consumed: summary.totalFatG,
        goal: summary.goal.fatG,
        color: "#8b5cf6",
      },
    ];

    for (const m of macros) {
      const pct = m.goal > 0 ? Math.round((m.consumed / m.goal) * 100) : 0;
      const barRatio = m.goal > 0 ? Math.min(m.consumed / m.goal, 1) : 0;

      // Color dot
      ctx.beginPath();
      ctx.arc(innerX + 5, y + 7, 4, 0, Math.PI * 2);
      ctx.fillStyle = m.color;
      ctx.fill();

      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillStyle = pal.textPrimary;
      ctx.font = `600 12px ${fontStack}`;
      ctx.fillText(m.label, innerX + 15, y);

      ctx.textAlign = "right";
      ctx.fillStyle = m.color;
      ctx.font = `700 12px ${fontStack}`;
      ctx.fillText(`${pct}%`, innerX + innerW, y);

      ctx.fillStyle = pal.textSecondary;
      ctx.font = `600 12px ${fontStack}`;
      ctx.fillText(
        `${Math.round(m.consumed)} / ${Math.round(m.goal)} ${t.common.gramUnit}`,
        innerX + innerW - 44,
        y,
      );

      // Bar track
      drawRoundRect(ctx, innerX, y + 20, innerW, 8, 4);
      ctx.fillStyle = pal.trackBg;
      ctx.fill();

      if (barRatio > 0) {
        drawRoundRect(ctx, innerX, y + 20, Math.max(8, innerW * barRatio), 8, 4);
        ctx.fillStyle = m.color;
        ctx.fill();
      }

      y += 42;
    }

    y += 6;

    // Meals Section Header
    ctx.strokeStyle = pal.border;
    ctx.beginPath();
    ctx.moveTo(innerX, y);
    ctx.lineTo(innerX + innerW, y);
    ctx.stroke();

    y += 12;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = pal.textPrimary;
    ctx.font = `700 13px ${fontStack}`;
    ctx.fillText(t.todayView.summaryMealsTitle, innerX, y);

    ctx.textAlign = "right";
    ctx.fillStyle = pal.textMuted;
    ctx.font = `600 11px ${fontStack}`;
    ctx.fillText(
      `${Math.round(summary.totalCalories).toLocaleString()} ${t.common.kcal}`,
      innerX + innerW,
      y + 1,
    );

    y += 24;

    if (activeMeals.length === 0) {
      ctx.textAlign = "center";
      ctx.fillStyle = pal.textMuted;
      ctx.font = `500 12px ${fontStack}`;
      ctx.fillText(t.todayView.summaryEmptyMeals, width / 2, y + 12);
      y += 44;
    } else {
      for (const mealType of activeMeals) {
        const mealData = groupedByMeal[mealType];
        const headerStyle = getMealHeaderStyle(
          normalizeHexColor(mealColors[mealType], DEFAULT_MEAL_COLORS[mealType]),
        );

        // Meal bar
        drawRoundRect(ctx, innerX, y, innerW, 26, 9);
        ctx.fillStyle = headerStyle.backgroundColor;
        ctx.fill();

        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = headerStyle.color;
        ctx.font = `700 11px ${fontStack}`;
        ctx.fillText(t.meals[mealType], innerX + 10, y + 13);

        ctx.textAlign = "right";
        ctx.fillText(
          `${Math.round(mealData.totalCalories).toLocaleString()} ${t.common.kcal}`,
          innerX + innerW - 10,
          y + 13,
        );

        y += 32;

        for (const group of mealData.groups) {
          const thumbImg = group.representativeImagePath
            ? thumbMap.get(group.representativeImagePath)
            : undefined;
          const textX = thumbImg ? innerX + 46 : innerX + 6;
          const maxTitleW = thumbImg ? innerW - 126 : innerW - 86;
          const title =
            group.count > 1 ? `${group.name} ×${group.count}` : group.name;
          const kcalStr = `${Math.round(group.totalCalories).toLocaleString()} ${t.common.kcal}`;
          const macroStr = `${t.common.carbsShort} ${Math.round(group.totalCarbsG)}g · ${t.common.proteinShort} ${Math.round(group.totalProteinG)}g · ${t.common.fatShort} ${Math.round(group.totalFatG)}g`;

          if (thumbImg) {
            drawCoverImage(ctx, thumbImg, innerX + 4, y + 3, 36, 9);
          }

          ctx.textAlign = "left";
          ctx.textBaseline = "top";
          ctx.fillStyle = pal.textPrimary;
          ctx.font = `600 12px ${fontStack}`;
          ctx.fillText(truncateText(ctx, title, maxTitleW), textX, y + 5);

          ctx.textAlign = "right";
          ctx.fillStyle = pal.accent;
          ctx.font = `700 12px ${fontStack}`;
          ctx.fillText(kcalStr, innerX + innerW - 6, y + 5);

          ctx.textAlign = "left";
          ctx.fillStyle = pal.textMuted;
          ctx.font = `500 10px ${fontStack}`;
          ctx.fillText(macroStr, textX, y + 23);

          y += 48;
        }

        y += 8;
      }
    }

    // Footer watermark
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillStyle = pal.textMuted;
    ctx.font = `600 10px ${fontStack}`;
    ctx.fillText(`${t.common.appName} · ${dateLabel}`, width / 2, 16 + cardH - 12);

    return canvas.toDataURL("image/png");
  }

  function buildShareText(): string {
    const lines: string[] = [
      `${t.common.appName} — ${dateLabel}`,
      `${Math.round(summary.totalCalories).toLocaleString()} / ${Math.round(summary.goal.calories).toLocaleString()} ${t.common.kcal} (${t.status[summary.status]})`,
      `${t.common.carbsShort} ${Math.round(summary.totalCarbsG)}g · ${t.common.proteinShort} ${Math.round(summary.totalProteinG)}g · ${t.common.fatShort} ${Math.round(summary.totalFatG)}g`,
    ];
    for (const mealType of activeMeals) {
      lines.push(`\n${t.meals[mealType]}:`);
      for (const group of groupedByMeal[mealType].groups) {
        const suffix = group.count > 1 ? ` ×${group.count}` : "";
        lines.push(
          `- ${group.name}${suffix} (${Math.round(group.totalCalories)} ${t.common.kcal})`,
        );
      }
    }
    return lines.join("\n");
  }

  async function handleSaveImage() {
    if (saving || sharing) return;
    setSaving(true);
    setFeedback(null);
    try {
      const dataUrl = await renderSummaryCanvas();
      await downloadPhotoDataUrl(dataUrl, `calorust-summary-${selectedDate}`);
      setFeedback(t.todayView.summarySavedImage);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleShare() {
    if (saving || sharing) return;
    setSharing(true);
    setFeedback(null);
    try {
      const dataUrl = await renderSummaryCanvas();
      const shareText = buildShareText();
      const shareTitle = `${t.common.appName} — ${dateLabel}`;

      if (
        shareImageNative(
          dataUrl,
          `calorust-summary-${selectedDate}`,
          shareTitle,
          shareText,
        )
      ) {
        setFeedback(t.todayView.summaryShared);
        return;
      }

      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const file = new File([blob], `calorust-summary-${selectedDate}.png`, {
        type: "image/png",
      });

      const nav = navigator as Navigator & {
        canShare?: (data?: ShareData) => boolean;
      };

      if (typeof nav.share === "function") {
        if (typeof nav.canShare === "function" && nav.canShare({ files: [file] })) {
          await nav.share({ files: [file], title: shareTitle, text: shareText });
          setFeedback(t.todayView.summaryShared);
          return;
        }
        try {
          await nav.share({ title: shareTitle, text: shareText });
          setFeedback(t.todayView.summaryShared);
          return;
        } catch (err: unknown) {
          if (err instanceof DOMException && err.name === "AbortError") {
            return;
          }
        }
      }

      // Fallback (e.g. Windows desktop WebView): save image & copy text
      await downloadPhotoDataUrl(dataUrl, `calorust-summary-${selectedDate}`);
      try {
        await navigator.clipboard.writeText(shareText);
      } catch {
        // Ignore clipboard restrictions
      }
      setFeedback(t.todayView.summaryShareFallback);
    } catch {
      // Ignore abort / cancel
    } finally {
      setSharing(false);
    }
  }

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t.todayView.summaryModalTitle}
    >
      <div className="w-full max-w-md max-h-[90dvh] flex flex-col">
        {/* Floating Close Button at Top-Right */}
        <div className="flex justify-end mb-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="w-9 h-9 rounded-full flex items-center justify-center bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700 text-slate-600 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white shadow-lg active:scale-95 transition-all"
          >
            <X className="w-4 h-4 stroke-[2.2]" />
          </button>
        </div>

        {/* Single Floating White Card */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex flex-col min-h-0 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xl overflow-hidden"
        >
          {/* Scrollable Summary Content */}
          <div className="p-5 overflow-y-auto flex-1 space-y-5 no-scrollbar">
            {/* Brand Header */}
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={appLogoUrl}
                  alt={t.common.appName}
                  className="w-9 h-9 rounded-xl object-cover shadow-xs shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight truncate">
                    {t.common.appName}
                  </p>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                    {t.todayView.summaryModalTitle}
                  </p>
                </div>
              </div>
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300 shrink-0 text-right">
                {dateLabel}
              </span>
            </div>

            {/* Calorie Ring + Macro Bars */}
            <CalorieRing
              consumed={summary.totalCalories}
              goal={summary.goal.calories}
              status={summary.status}
              targetMinPct={summary.goal.targetMinPct}
              targetMaxPct={summary.goal.targetMaxPct}
              primaryMetrics={summary.goal.primaryMetrics}
            />

            <MacroBars
              carbsG={summary.totalCarbsG}
              proteinG={summary.totalProteinG}
              fatG={summary.totalFatG}
              goal={summary.goal}
            />

            {/* Meals Eaten Today */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                  {t.todayView.summaryMealsTitle}
                </h3>
                <span className="text-xs font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                  {Math.round(summary.totalCalories).toLocaleString()}{" "}
                  {t.common.kcal}
                </span>
              </div>

              {activeMeals.length === 0 ? (
                <p className="text-xs text-center text-slate-400 dark:text-slate-500 py-3">
                  {t.todayView.summaryEmptyMeals}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {activeMeals.map((mealType) => {
                    const MealIcon = MEAL_ICON[mealType];
                    const mealData = groupedByMeal[mealType];
                    const headerStyle = getMealHeaderStyle(
                      normalizeHexColor(
                        mealColors[mealType],
                        DEFAULT_MEAL_COLORS[mealType],
                      ),
                    );
                    return (
                      <div key={mealType} className="space-y-1.5">
                        <div
                          style={{
                            backgroundColor: headerStyle.backgroundColor,
                            color: headerStyle.color,
                          }}
                          className="flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs font-bold"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <MealIcon className="w-3.5 h-3.5" />
                            <span>{t.meals[mealType]}</span>
                          </span>
                          <span className="tabular-nums">
                            {Math.round(mealData.totalCalories).toLocaleString()}{" "}
                            {t.common.kcal}
                          </span>
                        </div>

                        <ul className="divide-y divide-slate-100 dark:divide-slate-800/70 px-1">
                          {mealData.groups.map((group) => (
                            <li
                              key={group.key}
                              className="py-1.5 flex items-center justify-between gap-2.5"
                            >
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                {group.representativeImagePath && (
                                  <FoodThumbnail
                                    imagePath={group.representativeImagePath}
                                    alt={group.name}
                                    size="sm"
                                  />
                                )}
                                <div className="min-w-0 flex-1">
                                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                                    {group.name}
                                    {group.count > 1 && (
                                      <span className="ml-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                                        ×{group.count}
                                      </span>
                                    )}
                                  </p>
                                  <p className="text-[10px] text-slate-400 dark:text-slate-500 tabular-nums">
                                    {t.common.carbsShort}{" "}
                                    {Math.round(group.totalCarbsG)}g ·{" "}
                                    {t.common.proteinShort}{" "}
                                    {Math.round(group.totalProteinG)}g ·{" "}
                                    {t.common.fatShort}{" "}
                                    {Math.round(group.totalFatG)}g
                                  </p>
                                </div>
                              </div>
                              <span className="text-xs font-bold tabular-nums text-emerald-600 dark:text-emerald-400 shrink-0">
                                {Math.round(
                                  group.totalCalories,
                                ).toLocaleString()}{" "}
                                <span className="text-[10px] font-medium text-slate-400">
                                  {t.common.kcal}
                                </span>
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Sticky Bottom Action Bar (Save + Share) */}
          <div className="px-4 py-3 bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 space-y-2 shrink-0">
          {feedback && (
            <div className="flex items-center justify-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              <Check className="w-3.5 h-3.5" />
              <span>{feedback}</span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={saving || sharing}
              onClick={() => void handleSaveImage()}
              className="flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 disabled:opacity-50 transition-colors"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>{t.todayView.summarySaveImage}</span>
            </button>

            <button
              type="button"
              disabled={saving || sharing}
              onClick={() => void handleShare()}
              className="flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 active:scale-[0.98] text-white py-2.5 text-xs font-bold shadow-sm shadow-emerald-500/25 disabled:opacity-50 transition-all"
            >
              {sharing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Share2 className="w-4 h-4" />
              )}
              <span>{t.todayView.summaryShare}</span>
            </button>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
}
