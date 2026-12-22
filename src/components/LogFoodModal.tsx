import { useCallback, useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Camera,
  Check,
  Crop,
  Download,
  ImagePlus,
  Loader2,
  PenLine,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  analyzeFoodPhoto,
  estimateFoodText,
  formatError,
  getFoodImage,
  listFoodPresets,
  listPresetCategories,
  quickLogPreset,
  saveFoodLog,
} from "../api";
import { useI18n } from "../i18n";
import {
  MEAL_ORDER,
  type FoodLog,
  type FoodPreset,
  type MealType,
  type PhotoAttachment,
  type PresetCategory,
} from "../types";
import { formatDateShort, inferDefaultMealType } from "../utils/date";
import {
  applyPhotoCrop,
  createNewPhoto,
  downloadPhotoDataUrl,
  getPhotoCropSourceUrl,
  getPhotoCropTransform,
  getPhotoPreviewUrl,
  isPhotoCropped,
  readAndCompressImage,
  revertPhotoCrop,
} from "../utils/image";
import { FoodThumbnail } from "./FoodThumbnail";
import { ImageCropModal } from "./ImageCropModal";
import { IconPicker, PresetIcon, type PresetIconId } from "./PresetIcon";

interface FoodFormState {
  name: string;
  mealType: MealType;
  calories: string;
  carbsG: string;
  proteinG: string;
  fatG: string;
  note: string;
  saveAsPreset: boolean;
  presetCategoryId: number | null;
  presetIcon: string | null;
}

interface AiMeta {
  servingDescription: string;
  confidence: "high" | "medium" | "low";
  notes: string;
}

type LogFlowState =
  | { kind: "chooseSource"; hint: string; error?: string }
  | {
      kind: "analyzing";
      photo: PhotoAttachment;
      previewUrl: string | null;
      form: FoodFormState;
    }
  | {
      kind: "review";
      form: FoodFormState;
      photo: PhotoAttachment;
      aiMeta?: AiMeta;
      error?: string;
    }
  | {
      kind: "saving";
      form: FoodFormState;
      photo: PhotoAttachment;
    };

export interface InitialPhotoPayload {
  imageDataUrl: string;
  hint: string;
}

interface LogFoodModalProps {
  date: string;
  editingLog: FoodLog | null;
  initialPhoto?: InitialPhotoPayload | null;
  initialManualNote?: string | null;
  onClose: () => void;
  onSaved: () => void;
}

const CONFIDENCE_BADGE_CLASS: Record<AiMeta["confidence"], string> = {
  high: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
  medium: "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300",
  low: "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300",
};

function makeEmptyForm(note = ""): FoodFormState {
  return {
    name: "",
    mealType: inferDefaultMealType(),
    calories: "",
    carbsG: "",
    proteinG: "",
    fatG: "",
    note,
    saveAsPreset: false,
    presetCategoryId: null,
    presetIcon: null,
  };
}

function makeEditForm(log: FoodLog): FoodFormState {
  return {
    name: log.name,
    mealType: log.mealType,
    calories: String(Math.round(log.calories)),
    carbsG: String(Math.round(log.carbsG * 10) / 10),
    proteinG: String(Math.round(log.proteinG * 10) / 10),
    fatG: String(Math.round(log.fatG * 10) / 10),
    note: log.note,
    saveAsPreset: false,
    presetCategoryId: null,
    presetIcon: null,
  };
}

function makeFormFromPreset(
  preset: FoodPreset,
  mealType: MealType,
): FoodFormState {
  return {
    name: preset.name,
    mealType,
    calories: String(Math.round(preset.calories)),
    carbsG: String(Math.round(preset.carbsG * 10) / 10),
    proteinG: String(Math.round(preset.proteinG * 10) / 10),
    fatG: String(Math.round(preset.fatG * 10) / 10),
    note: preset.note,
    saveAsPreset: false,
    presetCategoryId: preset.categoryId,
    presetIcon: preset.icon,
  };
}

function parseNonNegative(raw: string): number {
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return parsed;
}

export function LogFoodModal({
  date,
  editingLog,
  initialPhoto = null,
  initialManualNote = null,
  onClose,
  onSaved,
}: LogFoodModalProps) {
  const { lang, t, categoryLabel } = useI18n();

  const [flow, setFlow] = useState<LogFlowState>(() => {
    if (editingLog) {
      return {
        kind: "review",
        form: makeEditForm(editingLog),
        photo: editingLog.imagePath
          ? { kind: "existing", path: editingLog.imagePath, previewUrl: null }
          : { kind: "none" },
      };
    }
    if (initialPhoto) {
      return {
        kind: "review",
        form: makeEmptyForm(initialPhoto.hint.trim()),
        photo: createNewPhoto(initialPhoto.imageDataUrl),
      };
    }
    if (initialManualNote !== null) {
      return {
        kind: "review",
        form: makeEmptyForm(initialManualNote),
        photo: { kind: "none" },
      };
    }
    return { kind: "chooseSource", hint: "" };
  });

  const [quickPresets, setQuickPresets] = useState<FoodPreset[]>([]);
  const [quickMeal, setQuickMeal] = useState<MealType>(() =>
    inferDefaultMealType(),
  );
  const [quickLoggingId, setQuickLoggingId] = useState<number | null>(null);

  const [categories, setCategories] = useState<PresetCategory[]>([]);
  const [cropOpen, setCropOpen] = useState(false);
  const [downloadingPhoto, setDownloadingPhoto] = useState(false);
  const [downloadedPhoto, setDownloadedPhoto] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const downloadTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (downloadTimerRef.current !== null) {
        window.clearTimeout(downloadTimerRef.current);
      }
    };
  }, []);

  // Load categories (for both create & edit) and quick-pick presets (for create)
  useEffect(() => {
    let cancelled = false;
    listPresetCategories()
      .then((cats) => {
        if (!cancelled) {
          setCategories(cats);
        }
      })
      .catch(() => {
        // Non-fatal: modal still works without categories
      });

    if (!editingLog) {
      listFoodPresets(null, null)
        .then((presets) => {
          if (cancelled) return;
          const sorted = [...presets].sort((a, b) => b.usageCount - a.usageCount);
          setQuickPresets(sorted.slice(0, 6));
        })
        .catch(() => {
          // Non-fatal: modal still works without presets
        });
    }
    return () => {
      cancelled = true;
    };
  }, [editingLog]);

  const pendingExistingPath =
    (flow.kind === "review" || flow.kind === "saving") &&
    flow.photo.kind === "existing" &&
    flow.photo.previewUrl === null
      ? flow.photo.path
      : null;

  useEffect(() => {
    if (!pendingExistingPath) return;
    let cancelled = false;
    getFoodImage(pendingExistingPath)
      .then((dataUrl) => {
        if (cancelled) return;
        setFlow((prev) => {
          if (prev.kind !== "review" && prev.kind !== "saving") return prev;
          if (
            prev.photo.kind !== "existing" ||
            prev.photo.path !== pendingExistingPath
          ) {
            return prev;
          }
          return {
            ...prev,
            photo: { ...prev.photo, previewUrl: dataUrl },
          };
        });
      })
      .catch(() => {
        // Ignore thumbnail load error
      });
    return () => {
      cancelled = true;
    };
  }, [pendingExistingPath]);

  const runPhotoAnalysis = useCallback(
    async (photo: PhotoAttachment, currentForm: FoodFormState) => {
      if (photo.kind === "none") return;

      let dataUrl: string;
      let resolvedPhoto: PhotoAttachment = photo;
      try {
        if (photo.kind === "new") {
          dataUrl = photo.dataUrl;
        } else {
          dataUrl = photo.previewUrl ?? (await getFoodImage(photo.path));
          if (photo.previewUrl === null) {
            resolvedPhoto = { ...photo, previewUrl: dataUrl };
          }
        }
      } catch (err: unknown) {
        setFlow({
          kind: "review",
          photo,
          form: currentForm,
          error: formatError(err, t.common.readImageError),
        });
        return;
      }

      setFlow({
        kind: "analyzing",
        photo: resolvedPhoto,
        previewUrl: dataUrl,
        form: currentForm,
      });

      try {
        const trimmedHint = currentForm.note.trim();
        const result = await analyzeFoodPhoto(
          dataUrl,
          trimmedHint.length > 0 ? trimmedHint : null,
        );
        setFlow({
          kind: "review",
          photo: resolvedPhoto,
          form: {
            name: result.name,
            mealType: currentForm.mealType,
            calories: String(Math.round(result.calories)),
            carbsG: String(Math.round(result.carbsG * 10) / 10),
            proteinG: String(Math.round(result.proteinG * 10) / 10),
            fatG: String(Math.round(result.fatG * 10) / 10),
            note: trimmedHint || currentForm.note,
            saveAsPreset: currentForm.saveAsPreset,
            presetCategoryId: currentForm.presetCategoryId,
            presetIcon: currentForm.presetIcon,
          },
          aiMeta: {
            servingDescription: result.servingDescription,
            confidence: result.confidence,
            notes: result.notes,
          },
        });
      } catch (err: unknown) {
        setFlow({
          kind: "review",
          photo: resolvedPhoto,
          form: currentForm,
          error: `${t.logModal.aiFailedPrefix} ${formatError(err, t.common.unknownError)} ${t.logModal.aiFailedSuffix}`,
        });
      }
    },
    [
      t.common.readImageError,
      t.common.unknownError,
      t.logModal.aiFailedPrefix,
      t.logModal.aiFailedSuffix,
    ],
  );

  const runTextAnalysis = useCallback(
    async (
      currentForm: FoodFormState,
      source: "chooseSource" | "review" = "review",
    ) => {
      const trimmedName = currentForm.name.trim();
      const trimmedNote = currentForm.note.trim();

      if (!trimmedName && !trimmedNote) {
        if (source === "chooseSource") {
          setFlow({
            kind: "chooseSource",
            hint: currentForm.note,
            error: t.logModal.analyzeTextRequired,
          });
        } else {
          setFlow({
            kind: "review",
            photo: { kind: "none" },
            form: currentForm,
            error: t.logModal.analyzeTextRequired,
          });
        }
        return;
      }

      setFlow({
        kind: "analyzing",
        photo: { kind: "none" },
        previewUrl: null,
        form: currentForm,
      });

      try {
        const foodQuery = trimmedName || trimmedNote;
        const extraNote =
          trimmedName && trimmedNote ? trimmedNote : null;
        const result = await estimateFoodText(foodQuery, extraNote);
        setFlow({
          kind: "review",
          photo: { kind: "none" },
          form: {
            name: result.name || trimmedName || trimmedNote,
            mealType: currentForm.mealType,
            calories: String(Math.round(result.calories)),
            carbsG: String(Math.round(result.carbsG * 10) / 10),
            proteinG: String(Math.round(result.proteinG * 10) / 10),
            fatG: String(Math.round(result.fatG * 10) / 10),
            note: trimmedNote || currentForm.note,
            saveAsPreset: currentForm.saveAsPreset,
            presetCategoryId: currentForm.presetCategoryId,
            presetIcon: currentForm.presetIcon,
          },
          aiMeta: {
            servingDescription: result.servingDescription,
            confidence: result.confidence,
            notes: result.notes,
          },
        });
      } catch (err: unknown) {
        setFlow({
          kind: "review",
          photo: { kind: "none" },
          form: currentForm,
          error: `${t.logModal.aiFailedPrefix} ${formatError(err, t.common.unknownError)} ${t.logModal.aiFailedSuffix}`,
        });
      }
    },
    [
      t.common.unknownError,
      t.logModal.aiFailedPrefix,
      t.logModal.aiFailedSuffix,
      t.logModal.analyzeTextRequired,
    ],
  );

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    try {
      const dataUrl = await readAndCompressImage(
        file,
        1280,
        t.common.readImageError,
      );
      setFlow((prev) => {
        if (prev.kind === "chooseSource") {
          return {
            kind: "review",
            form: makeEmptyForm(prev.hint.trim()),
            photo: createNewPhoto(dataUrl),
          };
        }
        if (prev.kind === "review") {
          return {
            ...prev,
            photo: createNewPhoto(dataUrl),
            aiMeta: undefined,
            error: undefined,
          };
        }
        return prev;
      });
    } catch (err: unknown) {
      const message = formatError(err, t.common.unknownError);
      setFlow((prev) => {
        if (prev.kind === "chooseSource") {
          return { ...prev, error: message };
        }
        if (prev.kind === "review") {
          return { ...prev, error: message };
        }
        return prev;
      });
    }
  }

  async function handleQuickLogPreset(preset: FoodPreset) {
    setQuickLoggingId(preset.id);
    try {
      await quickLogPreset(preset.id, date, quickMeal);
      onSaved();
    } catch (err: unknown) {
      setFlow((prev) =>
        prev.kind === "chooseSource"
          ? { ...prev, error: formatError(err, t.common.unknownError) }
          : prev,
      );
      setQuickLoggingId(null);
    }
  }

  function updateFormField<K extends keyof FoodFormState>(
    key: K,
    value: FoodFormState[K],
  ) {
    setFlow((prev) => {
      if (prev.kind !== "review") return prev;
      return {
        ...prev,
        form: { ...prev.form, [key]: value },
        error: undefined,
      };
    });
  }

  async function handleDownloadPhoto(dataUrl: string, suggestedName: string) {
    if (downloadingPhoto) return;
    setDownloadingPhoto(true);
    try {
      await downloadPhotoDataUrl(dataUrl, suggestedName.trim() || undefined);
      setDownloadedPhoto(true);
      if (downloadTimerRef.current !== null) {
        window.clearTimeout(downloadTimerRef.current);
      }
      downloadTimerRef.current = window.setTimeout(() => {
        setDownloadedPhoto(false);
        downloadTimerRef.current = null;
      }, 1800);
    } catch (err: unknown) {
      setFlow((prev) =>
        prev.kind === "review"
          ? { ...prev, error: formatError(err, t.common.unknownError) }
          : prev,
      );
    } finally {
      setDownloadingPhoto(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (flow.kind !== "review") return;

    const trimmedName = flow.form.name.trim();
    if (!trimmedName) {
      setFlow({ ...flow, error: t.logModal.nameRequired });
      return;
    }

    const calories = parseNonNegative(flow.form.calories);
    const carbsG = parseNonNegative(flow.form.carbsG);
    const proteinG = parseNonNegative(flow.form.proteinG);
    const fatG = parseNonNegative(flow.form.fatG);

    const { form, photo } = flow;

    let imageBase64: string | null = null;
    let keepExistingImage = false;
    let existingImagePath: string | null = null;
    switch (photo.kind) {
      case "none":
        imageBase64 = null;
        keepExistingImage = false;
        existingImagePath = null;
        break;
      case "new":
        imageBase64 = photo.dataUrl;
        keepExistingImage = false;
        existingImagePath = null;
        break;
      case "existing":
        imageBase64 = null;
        keepExistingImage = true;
        existingImagePath = photo.path;
        break;
      default: {
        const _exhaustive: never = photo;
        return _exhaustive;
      }
    }

    setFlow({ kind: "saving", form, photo });

    try {
      await saveFoodLog({
        id: editingLog?.id ?? null,
        date: editingLog?.date ?? date,
        mealType: form.mealType,
        name: trimmedName,
        calories,
        carbsG,
        proteinG,
        fatG,
        note: form.note.trim(),
        imageBase64,
        keepExistingImage,
        existingImagePath,
        presetCategoryId: form.presetCategoryId,
        presetIcon: form.presetIcon,
        saveAsPreset: form.saveAsPreset,
      });
      onSaved();
    } catch (err: unknown) {
      setFlow({
        kind: "review",
        form,
        photo,
        error: formatError(err, t.common.unknownError),
      });
    }
  }

  function renderBody() {
    switch (flow.kind) {
      case "chooseSource":
        return (
          <div className="space-y-4">
            {flow.error && (
              <div className="rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                {flow.error}
              </div>
            )}

            <div>
              <label
                htmlFor="photo-hint-input"
                className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5"
              >
                {t.logModal.hintLabel}
              </label>
              <input
                id="photo-hint-input"
                type="text"
                value={flow.hint}
                onChange={(e) =>
                  setFlow({ kind: "chooseSource", hint: e.target.value })
                }
                placeholder={t.logModal.hintPlaceholder}
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="flex flex-col items-center justify-center gap-2 rounded-3xl bg-emerald-500 hover:bg-emerald-600 active:scale-[0.98] text-white p-5 shadow-md shadow-emerald-500/20 transition-all"
              >
                <div className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center">
                  <Camera className="w-6 h-6" />
                </div>
                <span className="text-sm font-bold">{t.logModal.takePhoto}</span>
                <span className="text-[11px] text-emerald-50/90">
                  {t.logModal.attachPhotoHint}
                </span>
              </button>

              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="flex flex-col items-center justify-center gap-2 rounded-3xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 active:scale-[0.98] text-white p-5 transition-all"
              >
                <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center">
                  <ImagePlus className="w-6 h-6" />
                </div>
                <span className="text-sm font-bold">
                  {t.logModal.pickGallery}
                </span>
                <span className="text-[11px] text-slate-300">
                  {t.logModal.attachPhotoHint}
                </span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() =>
                  void runTextAnalysis(
                    makeEmptyForm(flow.hint.trim()),
                    "chooseSource",
                  )
                }
                className="flex items-center justify-center gap-1.5 rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 py-3.5 px-3 text-xs font-bold text-emerald-700 dark:text-emerald-300 transition-colors"
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span className="truncate">{t.logModal.analyzeWithNote}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setFlow({
                    kind: "review",
                    form: makeEmptyForm(flow.hint.trim()),
                    photo: { kind: "none" },
                  })
                }
                className="flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 py-3.5 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
              >
                <PenLine className="w-4 h-4 shrink-0" />
                <span className="truncate">{t.logModal.manualEntry}</span>
              </button>
            </div>

            {/* Quick Pick from Presets */}
            {quickPresets.length > 0 && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      {t.logModal.quickPickTitle}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    {MEAL_ORDER.map((meal) => {
                      const active = quickMeal === meal;
                      return (
                        <button
                          key={meal}
                          type="button"
                          onClick={() => setQuickMeal(meal)}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold transition-colors ${
                            active
                              ? "bg-emerald-500 text-white"
                              : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                          }`}
                        >
                          {t.meals[meal]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  {t.logModal.quickLogTapHint}
                </p>

                <div className="space-y-1.5">
                  {quickPresets.map((preset) => {
                    const isLogging = quickLoggingId === preset.id;
                    return (
                      <div
                        key={preset.id}
                        className="flex items-center gap-2.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-2"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setFlow({
                              kind: "review",
                              form: makeFormFromPreset(preset, quickMeal),
                              photo: preset.imagePath
                                ? {
                                    kind: "existing",
                                    path: preset.imagePath,
                                    previewUrl: null,
                                  }
                                : { kind: "none" },
                            })
                          }
                          className="flex items-center gap-2.5 flex-1 min-w-0 text-left"
                        >
                          {preset.imagePath ? (
                            <FoodThumbnail
                              imagePath={preset.imagePath}
                              alt={preset.name}
                              size="sm"
                            />
                          ) : (
                            <span className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                              <PresetIcon
                                name={preset.icon}
                                className="w-4 h-4"
                              />
                            </span>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                              {preset.name}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {Math.round(preset.calories)} {t.common.kcal} ·{" "}
                              {t.common.carbsShort} {Math.round(preset.carbsG)}g ·{" "}
                              {t.common.proteinShort}{" "}
                              {Math.round(preset.proteinG)}g ·{" "}
                              {t.common.fatShort} {Math.round(preset.fatG)}g
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          disabled={quickLoggingId !== null}
                          onClick={() => handleQuickLogPreset(preset)}
                          aria-label={`${t.common.add} ${preset.name}`}
                          className="w-8 h-8 rounded-xl bg-emerald-500 hover:bg-emerald-600 active:scale-95 text-white flex items-center justify-center shrink-0 disabled:opacity-50 transition-all"
                        >
                          {isLogging ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Plus className="w-4 h-4 stroke-[2.5]" />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );

      case "analyzing":
        return (
          <div className="space-y-4">
            {flow.previewUrl ? (
              <div className="relative rounded-3xl overflow-hidden bg-slate-900 aspect-[4/3] border border-slate-200 dark:border-slate-800">
                <img
                  src={flow.previewUrl}
                  alt={t.logModal.analyzingTitle}
                  className="w-full h-full object-cover opacity-80"
                />
                <div className="absolute inset-0 bg-gradient-to-b from-emerald-500/10 via-transparent to-slate-950/70" />
                <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-emerald-400/40 to-transparent animate-scan pointer-events-none" />
                <div className="absolute inset-x-4 bottom-4 flex items-center gap-3 rounded-2xl bg-slate-950/80 backdrop-blur-md px-4 py-3 text-white">
                  <Sparkles className="w-5 h-5 text-emerald-400 animate-pulse shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">
                      {t.logModal.analyzingTitle}
                    </p>
                    <p className="text-[11px] text-slate-300 truncate">
                      {flow.form.note.trim()
                        ? `${t.logModal.analyzingNotePrefix} ${flow.form.note.trim()}`
                        : t.logModal.analyzingDefaultSubtitle}
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="relative rounded-3xl overflow-hidden bg-gradient-to-br from-emerald-500/15 via-slate-100 to-emerald-500/10 dark:from-emerald-500/20 dark:via-slate-900 dark:to-emerald-500/10 border border-emerald-200/80 dark:border-emerald-500/30 p-6 flex flex-col items-center justify-center text-center gap-3 min-h-[180px]">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 dark:bg-emerald-500/25 flex items-center justify-center">
                  <Sparkles className="w-6 h-6 text-emerald-600 dark:text-emerald-400 animate-pulse" />
                </div>
                <div className="space-y-1 max-w-full">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {t.logModal.analyzingTitle}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                    {flow.form.note.trim()
                      ? `${t.logModal.analyzingNotePrefix} ${flow.form.note.trim()}`
                      : flow.form.name.trim() || t.logModal.analyzingDefaultSubtitle}
                  </p>
                </div>
              </div>
            )}
          </div>
        );

      case "review":
      case "saving": {
        const isSaving = flow.kind === "saving";
        const aiMeta = flow.kind === "review" ? flow.aiMeta : undefined;
        const reviewError = flow.kind === "review" ? flow.error : undefined;
        const photoPreviewUrl = getPhotoPreviewUrl(flow.photo);

        return (
          <form onSubmit={handleSave} className="space-y-4">
            {/* Photo Attachment + Explicit AI Analysis Controls */}
            {flow.photo.kind !== "none" ? (
              <div className="space-y-2.5">
                <div className="relative w-44 h-44 mx-auto rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-center shadow-xs">
                  {photoPreviewUrl ? (
                    <img
                      src={photoPreviewUrl}
                      alt={flow.form.name || t.logModal.createTitle}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
                  )}
                  {photoPreviewUrl && !isSaving && (
                    <div className="absolute top-2 right-2 flex items-center gap-1">
                      <button
                        type="button"
                        disabled={downloadingPhoto}
                        onClick={() =>
                          void handleDownloadPhoto(
                            photoPreviewUrl,
                            flow.form.name,
                          )
                        }
                        aria-label={t.cropModal.downloadAria}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-slate-900/75 hover:bg-slate-900/90 active:scale-95 disabled:opacity-60 text-white text-[11px] font-semibold backdrop-blur-xs shadow-sm transition-all"
                      >
                        {downloadingPhoto ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : downloadedPhoto ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Download className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {downloadedPhoto
                            ? t.cropModal.downloadedButton
                            : t.cropModal.downloadButton}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setCropOpen(true)}
                        aria-label={t.cropModal.cropButton}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-slate-900/75 hover:bg-slate-900/90 active:scale-95 text-white text-[11px] font-semibold backdrop-blur-xs shadow-sm transition-all"
                      >
                        <Crop className="w-3.5 h-3.5" />
                        <span>{t.cropModal.cropButton}</span>
                      </button>
                    </div>
                  )}
                  {aiMeta && (
                    <span
                      className={`absolute bottom-2 left-2 px-2.5 py-1 rounded-full text-[11px] font-semibold backdrop-blur-sm ${CONFIDENCE_BADGE_CLASS[aiMeta.confidence]}`}
                    >
                      {t.logModal.confidence[aiMeta.confidence]}
                    </span>
                  )}
                </div>

                {!isSaving && (
                  <>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => cameraInputRef.current?.click()}
                        className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 px-2.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                      >
                        <Camera className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
                        <span className="truncate">{t.logModal.takePhoto}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => galleryInputRef.current?.click()}
                        className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 px-2.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                      >
                        <ImagePlus className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
                        <span className="truncate">{t.logModal.pickGallery}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setFlow((prev) =>
                            prev.kind === "review"
                              ? {
                                  ...prev,
                                  photo: { kind: "none" },
                                  aiMeta: undefined,
                                  error: undefined,
                                }
                              : prev,
                          )
                        }
                        className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 px-2.5 py-2 text-xs font-semibold text-rose-600 dark:text-rose-300 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{t.logModal.removePhoto}</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        void runPhotoAnalysis(flow.photo, flow.form);
                      }}
                      className="w-full flex items-center justify-center gap-2 rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 py-2.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 transition-colors"
                    >
                      {aiMeta ? (
                        <RefreshCw className="w-3.5 h-3.5" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      {aiMeta
                        ? t.logModal.reanalyzeWithNote
                        : t.logModal.analyzePhotoWithAi}
                    </button>
                  </>
                )}
              </div>
            ) : (
              !isSaving && (
                <div className="space-y-2.5">
                  <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2">
                    <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      {t.logModal.photoLabel}
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => cameraInputRef.current?.click()}
                        className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                      >
                        <Camera className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
                        <span className="truncate">{t.logModal.takePhoto}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => galleryInputRef.current?.click()}
                        className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                      >
                        <ImagePlus className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
                        <span className="truncate">{t.logModal.pickGallery}</span>
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      void runTextAnalysis(flow.form, "review");
                    }}
                    className="w-full flex items-center justify-center gap-2 rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 py-2.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 transition-colors"
                  >
                    {aiMeta ? (
                      <RefreshCw className="w-3.5 h-3.5" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    {aiMeta
                      ? t.logModal.reanalyzeWithNote
                      : t.logModal.analyzeWithNote}
                  </button>
                </div>
              )
            )}

            {aiMeta && (aiMeta.servingDescription || aiMeta.notes) && (
              <div className="rounded-2xl bg-emerald-50/80 dark:bg-emerald-500/10 border border-emerald-200/70 dark:border-emerald-500/20 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
                {aiMeta.servingDescription && (
                  <p className="font-semibold">
                    {t.logModal.estimatedServing} {aiMeta.servingDescription}
                  </p>
                )}
                {aiMeta.notes && (
                  <p className="text-emerald-800/80 dark:text-emerald-300/80">
                    {aiMeta.notes}
                  </p>
                )}
              </div>
            )}

            {reviewError && (
              <div className="rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                {reviewError}
              </div>
            )}

            {/* Meal Type Segmented Pills */}
            <div>
              <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                {t.logModal.mealLabel}
              </span>
              <div className="grid grid-cols-4 gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800">
                {MEAL_ORDER.map((meal) => {
                  const active = flow.form.mealType === meal;
                  return (
                    <button
                      key={meal}
                      type="button"
                      disabled={isSaving}
                      onClick={() => updateFormField("mealType", meal)}
                      className={`py-2 rounded-xl text-xs font-semibold transition-all ${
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
            </div>

            {/* Food Name */}
            <div>
              <label
                htmlFor="food-name"
                className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5"
              >
                {t.logModal.nameLabel}
              </label>
              <input
                id="food-name"
                type="text"
                required
                disabled={isSaving}
                value={flow.form.name}
                onChange={(e) => updateFormField("name", e.target.value)}
                placeholder={t.logModal.namePlaceholder}
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            {/* Calories + Macros Grid */}
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label
                  htmlFor="food-calories"
                  className="block text-xs font-semibold text-emerald-700 dark:text-emerald-400 mb-1"
                >
                  {t.logModal.caloriesLabel}
                </label>
                <input
                  id="food-calories"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  disabled={isSaving}
                  value={flow.form.calories}
                  onChange={(e) => updateFormField("calories", e.target.value)}
                  placeholder="0"
                  className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 text-base font-bold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label
                  htmlFor="food-carbs"
                  className="block text-xs font-semibold text-amber-600 dark:text-amber-400 mb-1"
                >
                  {t.logModal.carbsLabel}
                </label>
                <input
                  id="food-carbs"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  disabled={isSaving}
                  value={flow.form.carbsG}
                  onChange={(e) => updateFormField("carbsG", e.target.value)}
                  placeholder="0"
                  className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2 text-sm font-semibold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label
                  htmlFor="food-protein"
                  className="block text-xs font-semibold text-sky-600 dark:text-sky-400 mb-1"
                >
                  {t.logModal.proteinLabel}
                </label>
                <input
                  id="food-protein"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  disabled={isSaving}
                  value={flow.form.proteinG}
                  onChange={(e) => updateFormField("proteinG", e.target.value)}
                  placeholder="0"
                  className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2 text-sm font-semibold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="col-span-2">
                <label
                  htmlFor="food-fat"
                  className="block text-xs font-semibold text-violet-600 dark:text-violet-400 mb-1"
                >
                  {t.logModal.fatLabel}
                </label>
                <input
                  id="food-fat"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  disabled={isSaving}
                  value={flow.form.fatG}
                  onChange={(e) => updateFormField("fatG", e.target.value)}
                  placeholder="0"
                  className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2 text-sm font-semibold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-violet-500"
                />
              </div>
            </div>

            {/* Note */}
            <div>
              <label
                htmlFor="food-note"
                className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5"
              >
                {t.logModal.noteLabel}
              </label>
              <input
                id="food-note"
                type="text"
                disabled={isSaving}
                value={flow.form.note}
                onChange={(e) => updateFormField("note", e.target.value)}
                placeholder={t.logModal.notePlaceholder}
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            {/* Optional Save as Preset Checkbox */}
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-3.5 py-2.5">
              <label
                htmlFor="log-save-as-preset"
                className="flex items-start gap-2.5 cursor-pointer select-none"
              >
                <input
                  id="log-save-as-preset"
                  type="checkbox"
                  disabled={isSaving}
                  checked={flow.form.saveAsPreset}
                  onChange={(e) =>
                    updateFormField("saveAsPreset", e.target.checked)
                  }
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-600 accent-emerald-500 cursor-pointer shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {t.logModal.saveAsPresetLabel}
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    {t.logModal.saveAsPresetHint}
                  </span>
                </div>
              </label>

              {flow.form.saveAsPreset && (
                <div className="mt-3 pt-2.5 border-t border-slate-200/70 dark:border-slate-700/70 space-y-3">
                  <div>
                    <label
                      htmlFor="log-preset-cat"
                      className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1"
                    >
                      {t.logModal.presetCategoryOptional}
                    </label>
                    <select
                      id="log-preset-cat"
                      disabled={isSaving}
                      value={
                        flow.form.presetCategoryId === null
                          ? ""
                          : String(flow.form.presetCategoryId)
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        updateFormField(
                          "presetCategoryId",
                          val === "" ? null : Number(val),
                        );
                      }}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
                    >
                      <option value="">{t.logModal.autoCategoryOption}</option>
                      {categories.map((cat) => (
                        <option key={cat.id} value={String(cat.id)}>
                          {categoryLabel(cat)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <span className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                      {t.logModal.presetIconOptional}
                    </span>
                    <IconPicker
                      value={flow.form.presetIcon ?? "utensils"}
                      onChange={(nextIcon: PresetIconId) =>
                        updateFormField("presetIcon", nextIcon)
                      }
                      lang={lang}
                      compact
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 pt-1">
              {!editingLog && !isSaving && (
                <button
                  type="button"
                  onClick={() =>
                    setFlow({ kind: "chooseSource", hint: flow.form.note })
                  }
                  className="px-4 py-3 rounded-2xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  {t.common.back}
                </button>
              )}
              <button
                type="submit"
                disabled={isSaving}
                className="flex-1 flex items-center justify-center gap-2 rounded-2xl bg-emerald-500 hover:bg-emerald-600 active:scale-[0.99] disabled:opacity-60 text-white py-3 text-sm font-bold shadow-sm shadow-emerald-500/25 transition-all"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {t.common.saving}
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    {t.common.save}
                  </>
                )}
              </button>
            </div>
          </form>
        );
      }

      default: {
        const _exhaustive: never = flow;
        return _exhaustive;
      }
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={editingLog ? t.logModal.editTitle : t.logModal.createTitle}
    >
      <div className="w-full max-w-md max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {editingLog ? t.logModal.editTitle : t.logModal.createTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {formatDateShort(editingLog?.date ?? date, lang)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="w-8 h-8 rounded-full flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto safe-bottom">{renderBody()}</div>

        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFileSelected}
          className="hidden"
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileSelected}
          className="hidden"
        />
      </div>

      {cropOpen &&
        flow.kind === "review" &&
        (() => {
          const cropSourceUrl = getPhotoCropSourceUrl(flow.photo);
          if (!cropSourceUrl) return null;
          return (
            <ImageCropModal
              imageUrl={cropSourceUrl}
              initialTransform={getPhotoCropTransform(flow.photo)}
              canRevert={isPhotoCropped(flow.photo)}
              onRevertOriginal={() => {
                setFlow((prev) =>
                  prev.kind === "review"
                    ? {
                        ...prev,
                        photo: revertPhotoCrop(prev.photo),
                        aiMeta: undefined,
                        error: undefined,
                      }
                    : prev,
                );
                setCropOpen(false);
              }}
              onCancel={() => setCropOpen(false)}
              onApply={(croppedUrl, transform) => {
                setFlow((prev) =>
                  prev.kind === "review"
                    ? {
                        ...prev,
                        photo: applyPhotoCrop(prev.photo, croppedUrl, transform),
                        aiMeta: undefined,
                        error: undefined,
                      }
                    : prev,
                );
                setCropOpen(false);
              }}
            />
          );
        })()}
    </div>
  );
}
