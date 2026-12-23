import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Beef,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Croissant,
  Flower2,
  FolderPlus,
  LayoutGrid,
  List,
  Loader2,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import {
  deleteFoodLog,
  deleteFoodPreset,
  deletePresetCategory,
  formatError,
  getFoodImage,
  listFoodPresets,
  listPresetCategories,
  quickLogPreset,
  savePresetCategory,
} from "../api";
import { useI18n } from "../i18n";
import {
  MEAL_ORDER,
  type FoodLog,
  type FoodPreset,
  type MealType,
  type PresetCategory,
} from "../types";
import { formatDateShort, inferDefaultMealType } from "../utils/date";
import { FoodThumbnail } from "./FoodThumbnail";
import { PresetFormModal } from "./PresetFormModal";
import { IconPicker, PresetIcon, type PresetIconId } from "./PresetIcon";

type CategoryFilter =
  | { kind: "all" }
  | { kind: "category"; id: number }
  | { kind: "other" };

type PresetModalState =
  | { kind: "closed" }
  | { kind: "create" }
  | { kind: "edit"; preset: FoodPreset };

type PresetViewMode = "list" | "grid";
type MacroSortMetric = "carbs" | "protein" | "fat";
type SortDirection = "asc" | "desc";

const MACRO_SORT_OPTIONS: readonly {
  key: MacroSortMetric;
  short: "C" | "P" | "F";
  icon: typeof Croissant;
  activeCls: string;
  badgeCls: string;
}[] = [
  {
    key: "carbs",
    short: "C",
    icon: Croissant,
    activeCls: "bg-amber-500 text-white border-amber-500 shadow-xs",
    badgeCls:
      "bg-amber-50 dark:bg-amber-500/15 border-amber-400 text-amber-700 dark:text-amber-300",
  },
  {
    key: "protein",
    short: "P",
    icon: Beef,
    activeCls: "bg-sky-500 text-white border-sky-500 shadow-xs",
    badgeCls:
      "bg-sky-50 dark:bg-sky-500/15 border-sky-400 text-sky-700 dark:text-sky-300",
  },
  {
    key: "fat",
    short: "F",
    icon: Flower2,
    activeCls: "bg-violet-500 text-white border-violet-500 shadow-xs",
    badgeCls:
      "bg-violet-50 dark:bg-violet-500/15 border-violet-400 text-violet-700 dark:text-violet-300",
  },
];

const PRESETS_VIEW_MODE_KEY = "calorirust.presetsViewMode";

function readSavedViewMode(): PresetViewMode {
  try {
    return window.localStorage.getItem(PRESETS_VIEW_MODE_KEY) === "grid"
      ? "grid"
      : "list";
  } catch {
    return "list";
  }
}

interface PresetGridThumbProps {
  imagePath: string | null;
  icon: string;
  alt: string;
}

function PresetGridThumb({ imagePath, icon, alt }: PresetGridThumbProps) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    if (!imagePath) {
      setSrc(null);
      return;
    }

    let cancelled = false;
    getFoodImage(imagePath)
      .then((dataUrl) => {
        if (!cancelled) setSrc(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setSrc(null);
      });

    return () => {
      cancelled = true;
    };
  }, [imagePath]);

  if (src) {
    return (
      <img
        src={src}
        alt={alt}
        loading="lazy"
        className="w-full h-full object-cover"
      />
    );
  }

  return (
    <div
      className="w-full h-full flex items-center justify-center bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
      aria-hidden="true"
    >
      <PresetIcon name={icon} className="w-6 h-6" />
    </div>
  );
}

interface PresetsViewProps {
  selectedDate: string;
  refreshKey: number;
  onPresetLogged: (log: FoodLog) => void;
}

export function PresetsView({
  selectedDate,
  refreshKey,
  onPresetLogged,
}: PresetsViewProps) {
  const { lang, t, categoryLabel } = useI18n();

  const [categories, setCategories] = useState<PresetCategory[]>([]);
  const [presets, setPresets] = useState<FoodPreset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<CategoryFilter>({ kind: "all" });
  const [viewMode, setViewMode] = useState<PresetViewMode>(readSavedViewMode);
  const [quickMeal, setQuickMeal] = useState<MealType>(() =>
    inferDefaultMealType(),
  );

  const [loggingPresetId, setLoggingPresetId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingPresetId, setDeletingPresetId] = useState<number | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    log: FoodLog;
    presetId: number;
  } | null>(null);
  const [undoingToast, setUndoingToast] = useState(false);

  const [presetModal, setPresetModal] = useState<PresetModalState>({
    kind: "closed",
  });
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);

  // Category modal local state
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryIcon, setNewCategoryIcon] =
    useState<PresetIconId>("utensils");
  const [savingCategory, setSavingCategory] = useState(false);
  const [confirmDeleteCatId, setConfirmDeleteCatId] = useState<number | null>(
    null,
  );
  const [deletingCatId, setDeletingCatId] = useState<number | null>(null);
  const [categoryError, setCategoryError] = useState<string | null>(null);

  const categoryBarRef = useRef<HTMLDivElement | null>(null);
  const categoryDragRef = useRef<{
    pointerId: number;
    startX: number;
    startScrollLeft: number;
    dragging: boolean;
  } | null>(null);
  const suppressCategoryClickRef = useRef(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const [sortMetric, setSortMetric] = useState<MacroSortMetric | null>(null);
  const [sortDir, setSortDir] = useState<SortDirection>("desc");
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const sortMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!sortMenuOpen) return;
    function handlePointerDown(e: MouseEvent) {
      if (
        sortMenuRef.current &&
        !sortMenuRef.current.contains(e.target as Node)
      ) {
        setSortMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [sortMenuOpen]);

  const updateCategoryScrollState = useCallback(() => {
    const el = categoryBarRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 2);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cats, items] = await Promise.all([
        listPresetCategories(),
        listFoodPresets(null, null),
      ]);
      setCategories(cats);
      setPresets(items);
    } catch (err: unknown) {
      setError(formatError(err, t.common.unknownError));
    } finally {
      setLoading(false);
    }
  }, [t.common.unknownError]);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshKey]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const categoryById = useMemo(() => {
    const map = new Map<number, PresetCategory>();
    for (const cat of categories) {
      map.set(cat.id, cat);
    }
    return map;
  }, [categories]);

  const hasUncategorized = useMemo(
    () =>
      presets.some(
        (p) => p.categoryId === null || !categoryById.has(p.categoryId),
      ),
    [presets, categoryById],
  );

  useEffect(() => {
    const el = categoryBarRef.current;
    if (!el) return;

    updateCategoryScrollState();

    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => updateCategoryScrollState())
        : null;
    observer?.observe(el);

    function handleWheel(e: WheelEvent) {
      if (!el || el.scrollWidth <= el.clientWidth) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    }

    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      observer?.disconnect();
      el.removeEventListener("wheel", handleWheel);
    };
  }, [updateCategoryScrollState]);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(updateCategoryScrollState);
    return () => window.cancelAnimationFrame(rafId);
  }, [categories, hasUncategorized, lang, updateCategoryScrollState]);

  function handleCategoryPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    categoryDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startScrollLeft: e.currentTarget.scrollLeft,
      dragging: false,
    };
  }

  function handleCategoryPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const drag = categoryDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    if (!drag.dragging && Math.abs(dx) > 5) {
      drag.dragging = true;
      suppressCategoryClickRef.current = true;
      e.currentTarget.setPointerCapture(drag.pointerId);
    }
    if (drag.dragging) {
      e.currentTarget.scrollLeft = drag.startScrollLeft - dx;
    }
  }

  function handleCategoryPointerEnd(e: React.PointerEvent<HTMLDivElement>) {
    const drag = categoryDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (drag.dragging) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      window.setTimeout(() => {
        suppressCategoryClickRef.current = false;
      }, 0);
    }
    categoryDragRef.current = null;
  }

  function handleCategoryClickCapture(e: React.MouseEvent<HTMLDivElement>) {
    if (suppressCategoryClickRef.current) {
      e.preventDefault();
      e.stopPropagation();
      suppressCategoryClickRef.current = false;
    }
  }

  function scrollCategoryBar(delta: number) {
    categoryBarRef.current?.scrollBy({ left: delta, behavior: "smooth" });
  }

  function handleChangeViewMode(mode: PresetViewMode) {
    setViewMode(mode);
    setConfirmDeleteId(null);
    try {
      window.localStorage.setItem(PRESETS_VIEW_MODE_KEY, mode);
    } catch {
      // Storage may be unavailable in restricted contexts.
    }
  }

  const filteredPresets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = presets.filter((preset) => {
      if (filter.kind === "category" && preset.categoryId !== filter.id) {
        return false;
      }
      if (
        filter.kind === "other" &&
        preset.categoryId !== null &&
        categoryById.has(preset.categoryId)
      ) {
        return false;
      }
      if (q.length > 0) {
        const matchName = preset.name.toLowerCase().includes(q);
        const matchNote = preset.note.toLowerCase().includes(q);
        if (!matchName && !matchNote) return false;
      }
      return true;
    });

    if (!sortMetric) return list;

    const getVal = (p: FoodPreset) => {
      if (sortMetric === "carbs") return p.carbsG;
      if (sortMetric === "protein") return p.proteinG;
      return p.fatG;
    };

    return [...list].sort((a, b) => {
      const diff = getVal(a) - getVal(b);
      return sortDir === "asc" ? diff : -diff;
    });
  }, [presets, filter, searchQuery, categoryById, sortMetric, sortDir]);

  async function handleQuickLog(preset: FoodPreset) {
    setLoggingPresetId(preset.id);
    setError(null);
    try {
      const log = await quickLogPreset(preset.id, selectedDate, quickMeal);
      setPresets((prev) =>
        prev.map((item) =>
          item.id === preset.id
            ? { ...item, usageCount: item.usageCount + 1 }
            : item,
        ),
      );
      setToast({
        message: t.presetsView.addedToast(preset.name, t.meals[quickMeal]),
        log,
        presetId: preset.id,
      });
      onPresetLogged(log);
    } catch (err: unknown) {
      setError(formatError(err, t.common.unknownError));
    } finally {
      setLoggingPresetId(null);
    }
  }

  async function handleUndoQuickLog() {
    if (!toast || undoingToast) return;
    const current = toast;
    setUndoingToast(true);
    setError(null);
    try {
      await deleteFoodLog(current.log.id);
      setPresets((prev) =>
        prev.map((item) =>
          item.id === current.presetId
            ? { ...item, usageCount: Math.max(0, item.usageCount - 1) }
            : item,
        ),
      );
      setToast(null);
      onPresetLogged(current.log);
    } catch (err: unknown) {
      setError(formatError(err, t.common.unknownError));
    } finally {
      setUndoingToast(false);
    }
  }

  async function handleDeletePreset(id: number) {
    setDeletingPresetId(id);
    try {
      await deleteFoodPreset(id);
      setPresets((prev) => prev.filter((item) => item.id !== id));
    } catch (err: unknown) {
      setError(formatError(err, t.common.unknownError));
    } finally {
      setDeletingPresetId(null);
      setConfirmDeleteId(null);
    }
  }

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newCategoryName.trim();
    if (!trimmed) {
      setCategoryError(t.presetsView.categoryNameRequired);
      return;
    }

    setSavingCategory(true);
    setCategoryError(null);
    try {
      const created = await savePresetCategory({
        name: trimmed,
        icon: newCategoryIcon,
      });
      setCategories((prev) => [...prev, created]);
      setNewCategoryName("");
      setNewCategoryIcon("utensils");
    } catch (err: unknown) {
      setCategoryError(formatError(err, t.common.unknownError));
    } finally {
      setSavingCategory(false);
    }
  }

  async function handleDeleteCategory(id: number) {
    setDeletingCatId(id);
    setCategoryError(null);
    try {
      await deletePresetCategory(id);
      setCategories((prev) => prev.filter((c) => c.id !== id));
      setPresets((prev) =>
        prev.map((p) => (p.categoryId === id ? { ...p, categoryId: null } : p)),
      );
      if (filter.kind === "category" && filter.id === id) {
        setFilter({ kind: "all" });
      }
    } catch (err: unknown) {
      setCategoryError(formatError(err, t.common.unknownError));
    } finally {
      setDeletingCatId(null);
      setConfirmDeleteCatId(null);
    }
  }

  const defaultCategoryIdForNew =
    filter.kind === "category" ? filter.id : (categories[0]?.id ?? null);

  return (
    <div className="pb-28">
      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed top-[calc(1rem+env(safe-area-inset-top,0px))] left-1/2 -translate-x-1/2 z-50 max-w-sm w-[calc(100%-2rem)] rounded-2xl bg-slate-900 dark:bg-emerald-600 text-white pl-3.5 pr-2 py-2 text-xs font-semibold shadow-lg flex items-center gap-2"
        >
          <span className="w-5 h-5 rounded-full bg-emerald-500 dark:bg-white/20 flex items-center justify-center shrink-0">
            <Check className="w-3 h-3 text-white" />
          </span>
          <span className="flex-1 min-w-0 truncate">{toast.message}</span>
          <button
            type="button"
            disabled={undoingToast}
            onClick={() => void handleUndoQuickLog()}
            className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-white/15 hover:bg-white/25 active:scale-95 px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-50 transition-all"
          >
            {undoingToast ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Undo2 className="w-3 h-3" />
            )}
            <span>{lang === "en" ? "Undo" : "ย้อนกลับ"}</span>
          </button>
        </div>
      )}

      {/* Sticky Header */}
      <header className="sticky top-0 z-20 bg-slate-50/95 dark:bg-slate-950/95 backdrop-blur-md border-b border-slate-200/70 dark:border-slate-800/70 px-4 safe-top pb-3 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              {t.presetsView.eyebrow}
            </p>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              {t.presetsView.title}
            </h1>
          </div>

          <button
            type="button"
            onClick={() => setPresetModal({ kind: "create" })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-emerald-500 hover:bg-emerald-600 active:scale-95 text-white text-xs font-bold shadow-xs shadow-emerald-500/25 transition-all"
          >
            <Plus className="w-4 h-4" />
            {t.presetsView.newPreset}
          </button>
        </div>

        {/* Search Bar + View Mode Toggle */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.presetsView.searchPlaceholder}
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-9 pr-3.5 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {/* Macro Sort/Filter Dropdown Trigger (between Search & List/Grid) */}
          <div ref={sortMenuRef} className="relative shrink-0">
            {(() => {
              const activeOpt = sortMetric
                ? MACRO_SORT_OPTIONS.find((o) => o.key === sortMetric)
                : null;
              return (
                <button
                  type="button"
                  onClick={() => setSortMenuOpen((o) => !o)}
                  aria-label={t.presetsView.sortMacroAria}
                  aria-expanded={sortMenuOpen}
                  title={t.presetsView.sortMacroAria}
                  className={`h-8 px-2.5 rounded-2xl border inline-flex items-center justify-center gap-1 text-xs font-bold transition-all ${
                    activeOpt
                      ? activeOpt.badgeCls
                      : sortMenuOpen
                        ? "bg-white dark:bg-slate-800 border-emerald-400 text-emerald-600 dark:text-emerald-400"
                        : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  {activeOpt ? (
                    <>
                      <span>{activeOpt.short}</span>
                      {sortDir === "asc" ? (
                        <ArrowUp className="w-3.5 h-3.5 stroke-[2.5]" />
                      ) : (
                        <ArrowDown className="w-3.5 h-3.5 stroke-[2.5]" />
                      )}
                    </>
                  ) : (
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                  )}
                </button>
              );
            })()}

            {sortMenuOpen && (
              <div className="absolute right-0 mt-2 w-72 z-30 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    {t.presetsView.sortByMacroTitle}
                  </span>
                  {sortMetric && (
                    <button
                      type="button"
                      onClick={() => {
                        setSortMetric(null);
                        setSortMenuOpen(false);
                      }}
                      className="text-xs font-semibold text-rose-500 hover:text-rose-600"
                    >
                      {t.presetsView.sortReset}
                    </button>
                  )}
                </div>

                {/* Carb / Protein / Fat single-select */}
                <div className="grid grid-cols-3 gap-2">
                  {MACRO_SORT_OPTIONS.map((opt) => {
                    const active = sortMetric === opt.key;
                    const MacroIcon = opt.icon;
                    const fullLabel =
                      opt.key === "carbs"
                        ? t.common.carbs
                        : opt.key === "protein"
                          ? t.common.protein
                          : t.common.fat;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() =>
                          setSortMetric((prev) =>
                            prev === opt.key ? null : opt.key,
                          )
                        }
                        className={`flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-2xl border text-xs font-bold transition-all ${
                          active
                            ? opt.activeCls
                            : "bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                        }`}
                      >
                        <MacroIcon className="w-4 h-4 shrink-0" />
                        <span className="truncate max-w-full">{fullLabel}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Low -> High / High -> Low */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSortDir("asc");
                      if (!sortMetric) setSortMetric("protein");
                    }}
                    className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-2xl border text-xs font-semibold transition-all ${
                      sortDir === "asc"
                        ? "bg-emerald-500 text-white border-emerald-500 shadow-xs"
                        : "bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                  >
                    <ArrowUp className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t.presetsView.sortLowToHigh}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSortDir("desc");
                      if (!sortMetric) setSortMetric("protein");
                    }}
                    className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-2xl border text-xs font-semibold transition-all ${
                      sortDir === "desc"
                        ? "bg-emerald-500 text-white border-emerald-500 shadow-xs"
                        : "bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                  >
                    <ArrowDown className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t.presetsView.sortHighToLow}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div
            role="group"
            aria-label={t.presetsView.viewModeAria}
            className="shrink-0 inline-flex items-center p-0.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900"
          >
            <button
              type="button"
              onClick={() => handleChangeViewMode("list")}
              aria-label={t.presetsView.listView}
              aria-pressed={viewMode === "list"}
              title={t.presetsView.listView}
              className={`w-8 h-7 rounded-xl flex items-center justify-center transition-all ${
                viewMode === "list"
                  ? "bg-white dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 shadow-xs"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <List className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleChangeViewMode("grid")}
              aria-label={t.presetsView.gridView}
              aria-pressed={viewMode === "grid"}
              title={t.presetsView.gridView}
              className={`w-8 h-7 rounded-xl flex items-center justify-center transition-all ${
                viewMode === "grid"
                  ? "bg-white dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 shadow-xs"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Horizontal Category Chips */}
        <div className="relative flex items-center">
          {canScrollLeft && (
            <div className="absolute left-0 top-0 bottom-0.5 z-10 flex items-center pr-3 bg-gradient-to-r from-slate-50 via-slate-50/90 to-transparent dark:from-slate-950 dark:via-slate-950/90 pointer-events-none">
              <button
                type="button"
                onClick={() => scrollCategoryBar(-160)}
                aria-label={t.presetsView.scrollLeft}
                className="pointer-events-auto w-7 h-7 rounded-full flex items-center justify-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 shadow-xs hover:text-emerald-600 dark:hover:text-emerald-400 active:scale-95 transition-all"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>
          )}

          <div
            ref={categoryBarRef}
            onScroll={updateCategoryScrollState}
            onPointerDown={handleCategoryPointerDown}
            onPointerMove={handleCategoryPointerMove}
            onPointerUp={handleCategoryPointerEnd}
            onPointerCancel={handleCategoryPointerEnd}
            onClickCapture={handleCategoryClickCapture}
            className="flex items-center gap-1.5 w-full overflow-x-auto no-scrollbar pb-0.5 touch-pan-x select-none cursor-grab active:cursor-grabbing"
          >
            <button
              type="button"
              onClick={() => setFilter({ kind: "all" })}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                filter.kind === "all"
                  ? "bg-emerald-500 text-white shadow-xs"
                  : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-emerald-400"
              }`}
            >
              {t.presetsView.allCategory}
            </button>

            {categories.map((cat) => {
              const active = filter.kind === "category" && filter.id === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setFilter({ kind: "category", id: cat.id })}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                    active
                      ? "bg-emerald-500 text-white shadow-xs"
                      : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-emerald-400"
                  }`}
                >
                  <PresetIcon name={cat.icon} className="w-3.5 h-3.5" />
                  <span>{categoryLabel(cat)}</span>
                </button>
              );
            })}

            {hasUncategorized && (
              <button
                type="button"
                onClick={() => setFilter({ kind: "other" })}
                className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                  filter.kind === "other"
                    ? "bg-emerald-500 text-white shadow-xs"
                    : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-emerald-400"
                }`}
              >
                {t.presetsView.otherCategory}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setCategoryError(null);
                setConfirmDeleteCatId(null);
                setCategoryModalOpen(true);
              }}
              className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-500/30 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 transition-colors"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>+ {t.presetsView.addCategory}</span>
            </button>
          </div>

          {canScrollRight && (
            <div className="absolute right-0 top-0 bottom-0.5 z-10 flex items-center pl-3 bg-gradient-to-l from-slate-50 via-slate-50/90 to-transparent dark:from-slate-950 dark:via-slate-950/90 pointer-events-none">
              <button
                type="button"
                onClick={() => scrollCategoryBar(160)}
                aria-label={t.presetsView.scrollRight}
                className="pointer-events-auto w-7 h-7 rounded-full flex items-center justify-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 shadow-xs hover:text-emerald-600 dark:hover:text-emerald-400 active:scale-95 transition-all"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="px-4 pt-3.5 space-y-3.5">
        {error && (
          <div className="rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        {/* Quick-Add Target Meal Selector Bar */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3 shadow-xs space-y-2">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {t.presetsView.quickAddTo(formatDateShort(selectedDate, lang))}
          </p>
          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
            {MEAL_ORDER.map((meal) => {
              const active = quickMeal === meal;
              return (
                <button
                  key={meal}
                  type="button"
                  onClick={() => setQuickMeal(meal)}
                  className={`py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    active
                      ? "bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-xs"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  {t.meals[meal]}
                </button>
              );
            })}
          </div>
        </section>

        {/* Preset List */}
        {loading && presets.length === 0 ? (
          <div className="py-12 flex items-center justify-center text-sm text-slate-400">
            {t.common.loading}
          </div>
        ) : filteredPresets.length === 0 ? (
          <section className="rounded-3xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
              <BookOpen className="w-6 h-6" />
            </div>
            <h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-white">
              {searchQuery.trim()
                ? t.presetsView.emptySearch
                : t.presetsView.emptyTitle}
            </h2>
            {!searchQuery.trim() && (
              <>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {t.presetsView.emptySubtitle}
                </p>
                <button
                  type="button"
                  onClick={() => setPresetModal({ kind: "create" })}
                  className="mt-4 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 active:scale-[0.98] text-white text-sm font-semibold shadow-sm shadow-emerald-500/25 transition-all"
                >
                  <Plus className="w-4 h-4" />
                  {t.presetsView.createFirstPreset}
                </button>
              </>
            )}
          </section>
        ) : viewMode === "grid" ? (
          <section className="grid grid-cols-4 gap-1.5">
            {filteredPresets.map((preset) => {
              const isLogging = loggingPresetId === preset.id;
              const isConfirming = confirmDeleteId === preset.id;
              const isDeleting = deletingPresetId === preset.id;

              return (
                <article
                  key={preset.id}
                  className="min-w-0 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-1 shadow-xs flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => setPresetModal({ kind: "edit", preset })}
                    aria-label={`${t.common.edit} ${preset.name}`}
                    title={`${t.common.edit} ${preset.name}`}
                    className="relative aspect-square w-full rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200/60 dark:border-slate-700/60 cursor-pointer active:scale-[0.98] transition-transform block text-left"
                  >
                    <PresetGridThumb
                      imagePath={preset.imagePath}
                      icon={preset.icon}
                      alt={preset.name}
                    />
                    <span className="absolute bottom-1 left-1 max-w-[calc(100%-0.5rem)] truncate bg-slate-950/70 text-white text-[9px] font-bold leading-none px-1.5 py-0.5 rounded-md tabular-nums">
                      {Math.round(preset.calories)}
                    </span>
                  </button>

                  <h3
                    title={preset.name}
                    className="mt-1 px-0.5 text-[10px] font-bold text-slate-900 dark:text-white truncate text-center leading-tight"
                  >
                    {preset.name}
                  </h3>

                  <div className="mt-1 pt-1 border-t border-slate-100 dark:border-slate-800/80 flex items-center gap-0.5">
                    {isConfirming ? (
                      <>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => handleDeletePreset(preset.id)}
                          aria-label={`${t.common.delete} ${preset.name}`}
                          title={t.common.delete}
                          className="flex-1 min-w-0 h-6 rounded-md bg-rose-500 hover:bg-rose-600 text-white flex items-center justify-center disabled:opacity-50 transition-colors"
                        >
                          {isDeleting ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Check className="w-3 h-3 stroke-[2.5]" />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => setConfirmDeleteId(null)}
                          aria-label={t.common.cancel}
                          title={t.common.cancel}
                          className="flex-1 min-w-0 h-6 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center disabled:opacity-50 transition-colors"
                        >
                          <X className="w-3 h-3 stroke-[2.5]" />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setPresetModal({ kind: "edit", preset })
                          }
                          aria-label={`${t.common.edit} ${preset.name}`}
                          title={t.common.edit}
                          className="flex-1 min-w-0 h-6 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(preset.id)}
                          aria-label={`${t.common.delete} ${preset.name}`}
                          title={t.common.delete}
                          className="flex-1 min-w-0 h-6 rounded-md flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={isLogging}
                          onClick={() => handleQuickLog(preset)}
                          aria-label={`${t.presetsView.addButton} ${preset.name}`}
                          title={t.presetsView.addButton}
                          className="flex-[1.2] min-w-0 h-6 rounded-md bg-emerald-500 hover:bg-emerald-600 active:scale-95 text-white flex items-center justify-center disabled:opacity-60 transition-all"
                        >
                          {isLogging ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Plus className="w-3 h-3 stroke-[2.5]" />
                          )}
                        </button>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </section>
        ) : (
          <section className="space-y-1.5">
            {filteredPresets.map((preset) => {
              const isLogging = loggingPresetId === preset.id;
              const isConfirming = confirmDeleteId === preset.id;
              const isDeleting = deletingPresetId === preset.id;
              const cat =
                preset.categoryId !== null
                  ? categoryById.get(preset.categoryId)
                  : undefined;

              return (
                <article
                  key={preset.id}
                  className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-2 shadow-xs"
                >
                  <div className="flex items-center gap-2">
                    {preset.imagePath ? (
                      <FoodThumbnail
                        imagePath={preset.imagePath}
                        alt={preset.name}
                        size="sm"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-xl shrink-0 flex items-center justify-center bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-500/20">
                        <PresetIcon name={preset.icon} className="w-4 h-4" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-1.5">
                        <h3 className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {preset.name}
                        </h3>
                        <span className="shrink-0 text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                          {Math.round(preset.calories).toLocaleString()}
                          <span className="text-[10px] font-medium text-slate-400 ml-0.5">
                            {t.common.kcal}
                          </span>
                        </span>
                      </div>

                      <div className="flex items-center gap-1 mt-0.5 text-[10px] font-medium tabular-nums overflow-hidden">
                        <span className="shrink-0 px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300">
                          {t.common.carbsShort} {Math.round(preset.carbsG)}g
                        </span>
                        <span className="shrink-0 px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300">
                          {t.common.proteinShort} {Math.round(preset.proteinG)}g
                        </span>
                        <span className="shrink-0 px-1.5 py-0.5 rounded bg-violet-50 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300">
                          {t.common.fatShort} {Math.round(preset.fatG)}g
                        </span>
                        {cat && (
                          <span className="min-w-0 truncate px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                            {categoryLabel(cat)}
                          </span>
                        )}
                        {preset.usageCount > 0 && (
                          <span
                            title={t.presetsView.usedCount(preset.usageCount)}
                            className="shrink-0 text-emerald-600 dark:text-emerald-400 font-semibold"
                          >
                            ×{preset.usageCount}
                          </span>
                        )}
                      </div>

                      {preset.note.trim().length > 0 && (
                        <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {preset.note}
                        </p>
                      )}
                    </div>

                    <div className="shrink-0 flex items-center gap-1">
                      {isConfirming ? (
                        <>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => handleDeletePreset(preset.id)}
                            className="h-7 px-2 rounded-lg bg-rose-500 text-white text-[11px] font-semibold hover:bg-rose-600 disabled:opacity-50"
                          >
                            {isDeleting ? t.common.deleting : t.common.delete}
                          </button>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => setConfirmDeleteId(null)}
                            className="h-7 px-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-medium"
                          >
                            {t.common.cancel}
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setPresetModal({ kind: "edit", preset })
                            }
                            aria-label={`${t.common.edit} ${preset.name}`}
                            title={t.common.edit}
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(preset.id)}
                            aria-label={`${t.common.delete} ${preset.name}`}
                            title={t.common.delete}
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isLogging}
                            onClick={() => handleQuickLog(preset)}
                            aria-label={`${t.presetsView.addButton} ${preset.name}`}
                            title={t.presetsView.addButton}
                            className="h-7 px-2 rounded-lg bg-emerald-500 hover:bg-emerald-600 active:scale-95 text-white flex items-center justify-center shadow-xs shadow-emerald-500/25 disabled:opacity-60 transition-all"
                          >
                            {isLogging ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                            )}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </main>

      {/* Preset Create / Edit Modal */}
      {presetModal.kind !== "closed" && (
        <PresetFormModal
          categories={categories}
          editingPreset={
            presetModal.kind === "edit" ? presetModal.preset : null
          }
          defaultCategoryId={defaultCategoryIdForNew}
          onClose={() => setPresetModal({ kind: "closed" })}
          onSaved={(saved) => {
            setPresets((prev) => {
              const exists = prev.some((p) => p.id === saved.id);
              return exists
                ? prev.map((p) => (p.id === saved.id ? saved : p))
                : [saved, ...prev];
            });
            setPresetModal({ kind: "closed" });
          }}
        />
      )}

      {/* Add / Manage Category Modal */}
      {categoryModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={t.presetsView.categoryModalTitle}
        >
          <div className="w-full max-w-md max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {t.presetsView.categoryModalTitle}
              </h2>
              <button
                type="button"
                onClick={() => setCategoryModalOpen(false)}
                aria-label={t.common.close}
                className="w-8 h-8 rounded-full flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto safe-bottom space-y-5">
              {categoryError && (
                <div className="rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                  {categoryError}
                </div>
              )}

              {/* Create New Category Form */}
              <form onSubmit={handleCreateCategory} className="space-y-3">
                <div>
                  <label
                    htmlFor="new-cat-name"
                    className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5"
                  >
                    {t.presetsView.newCategoryNameLabel}
                  </label>
                  <input
                    id="new-cat-name"
                    type="text"
                    value={newCategoryName}
                    onChange={(e) => {
                      setNewCategoryName(e.target.value);
                      setCategoryError(null);
                    }}
                    placeholder={t.presetsView.newCategoryNamePlaceholder}
                    className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    {t.presetsView.chooseIcon}
                  </span>
                  <IconPicker
                    value={newCategoryIcon}
                    onChange={setNewCategoryIcon}
                    lang={lang}
                    compact
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingCategory}
                  className="w-full flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white py-2.5 text-xs font-bold shadow-xs disabled:opacity-50 transition-colors"
                >
                  {savingCategory ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                  {t.presetsView.createCategoryBtn}
                </button>
              </form>

              {/* Existing Categories List */}
              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    {t.presetsView.existingCategories}
                  </h3>
                  <span className="text-[11px] text-slate-400">
                    {t.presetsView.deleteCategoryWarning}
                  </span>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800/80 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                  {categories.map((cat) => {
                    const isConfirming = confirmDeleteCatId === cat.id;
                    const isDeleting = deletingCatId === cat.id;
                    return (
                      <div
                        key={cat.id}
                        className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-50/50 dark:bg-slate-800/30"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                            <PresetIcon name={cat.icon} className="w-4 h-4" />
                          </span>
                          <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {categoryLabel(cat)}
                          </span>
                          {cat.isSystem && (
                            <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                              {t.presetsView.systemBadge}
                            </span>
                          )}
                        </div>

                        {!cat.isSystem && (
                          <div className="shrink-0">
                            {isConfirming ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => handleDeleteCategory(cat.id)}
                                  className="px-2 py-1 rounded-lg bg-rose-500 text-white text-[11px] font-semibold hover:bg-rose-600 disabled:opacity-50"
                                >
                                  {isDeleting ? t.common.deleting : t.common.delete}
                                </button>
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => setConfirmDeleteCatId(null)}
                                  className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-medium"
                                >
                                  {t.common.cancel}
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteCatId(cat.id)}
                                aria-label={`${t.common.delete} ${categoryLabel(cat)}`}
                                className="p-1.5 rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
