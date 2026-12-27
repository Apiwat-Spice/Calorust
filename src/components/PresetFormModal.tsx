import { useEffect, useRef, useState } from "react";
import {
  Camera,
  Check,
  Crop,
  Download,
  ImagePlus,
  Loader2,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  analyzeFoodPhoto,
  estimateFoodText,
  formatError,
  getFoodImage,
  saveFoodPreset,
} from "../api";
import { useI18n } from "../i18n";
import type {
  FoodPreset,
  GeminiAnalysisResult,
  PhotoAttachment,
  PresetCategory,
} from "../types";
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
import { ImageCropModal } from "./ImageCropModal";
import { IconPicker, type PresetIconId } from "./PresetIcon";

interface PresetFormModalProps {
  categories: PresetCategory[];
  editingPreset: FoodPreset | null;
  defaultCategoryId: number | null;
  onClose: () => void;
  onSaved: (preset: FoodPreset) => void;
}

type AiActionState =
  | { kind: "idle" }
  | { kind: "estimatingText" }
  | { kind: "analyzingPhoto" }
  | { kind: "filled"; text: string }
  | { kind: "error"; text: string };

function parseNonNegative(raw: string): number {
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return parsed;
}

export function PresetFormModal({
  categories,
  editingPreset,
  defaultCategoryId,
  onClose,
  onSaved,
}: PresetFormModalProps) {
  const { lang, t, categoryLabel } = useI18n();
  const [name, setName] = useState(editingPreset?.name ?? "");
  const [categoryId, setCategoryId] = useState<number | null>(
    editingPreset ? editingPreset.categoryId : defaultCategoryId,
  );
  const [icon, setIcon] = useState<string>(editingPreset?.icon ?? "utensils");
  const [calories, setCalories] = useState(
    editingPreset ? String(Math.round(editingPreset.calories)) : "",
  );
  const [carbsG, setCarbsG] = useState(
    editingPreset ? String(Math.round(editingPreset.carbsG * 10) / 10) : "",
  );
  const [proteinG, setProteinG] = useState(
    editingPreset ? String(Math.round(editingPreset.proteinG * 10) / 10) : "",
  );
  const [fatG, setFatG] = useState(
    editingPreset ? String(Math.round(editingPreset.fatG * 10) / 10) : "",
  );
  const [note, setNote] = useState(editingPreset?.note ?? "");
  const [photo, setPhoto] = useState<PhotoAttachment>(() =>
    editingPreset?.imagePath
      ? { kind: "existing", path: editingPreset.imagePath, previewUrl: null }
      : { kind: "none" },
  );

  const [aiState, setAiState] = useState<AiActionState>({ kind: "idle" });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const [downloadingPhoto, setDownloadingPhoto] = useState(false);
  const [downloadedPhoto, setDownloadedPhoto] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const downloadTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (downloadTimerRef.current !== null) {
        window.clearTimeout(downloadTimerRef.current);
      }
    };
  }, []);

  const aiBusy =
    aiState.kind === "estimatingText" || aiState.kind === "analyzingPhoto";
  const photoPreviewUrl = getPhotoPreviewUrl(photo);

  useEffect(() => {
    const existingPath = editingPreset?.imagePath;
    if (!existingPath) return;
    let cancelled = false;
    getFoodImage(existingPath)
      .then((dataUrl) => {
        if (cancelled) return;
        setPhoto((prev) =>
          prev.kind === "existing" && prev.path === existingPath
            ? { ...prev, previewUrl: dataUrl }
            : prev,
        );
      })
      .catch(() => {
        // Keep existing image path even if preview fails to load
      });
    return () => {
      cancelled = true;
    };
  }, [editingPreset?.imagePath]);

  function applyAiResult(result: GeminiAnalysisResult, trimmedNote: string) {
    if (result.name.trim()) {
      setName(result.name.trim());
    }
    setCalories(String(Math.round(result.calories)));
    setCarbsG(String(Math.round(result.carbsG * 10) / 10));
    setProteinG(String(Math.round(result.proteinG * 10) / 10));
    setFatG(String(Math.round(result.fatG * 10) / 10));
    if (!trimmedNote && result.servingDescription.trim()) {
      setNote(result.servingDescription.trim());
    }
    setAiState({ kind: "filled", text: t.presetForm.aiFilledBanner });
  }

  async function handleEstimateByName() {
    const trimmed = name.trim();
    if (!trimmed) {
      setAiState({ kind: "error", text: t.presetForm.aiNameRequired });
      return;
    }

    setAiState({ kind: "estimatingText" });
    setFormError(null);
    try {
      const trimmedNote = note.trim();
      const result = await estimateFoodText(
        trimmed,
        trimmedNote.length > 0 ? trimmedNote : null,
      );
      applyAiResult(result, trimmedNote);
    } catch (err: unknown) {
      setAiState({
        kind: "error",
        text: formatError(err, t.common.unknownError),
      });
    }
  }

  async function handlePhotoSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setFormError(null);
    try {
      const dataUrl = await readAndCompressImage(
        file,
        1024,
        t.common.readImageError,
      );
      setPhoto(createNewPhoto(dataUrl));
      setAiState((prev) => (prev.kind === "error" ? { kind: "idle" } : prev));
    } catch (err: unknown) {
      setFormError(formatError(err, t.common.unknownError));
    }
  }

  async function handleAnalyzePhoto() {
    if (photo.kind === "none") {
      setAiState({ kind: "error", text: t.presetForm.aiPhotoRequired });
      return;
    }

    setAiState({ kind: "analyzingPhoto" });
    setFormError(null);
    try {
      let dataUrl: string;
      if (photo.kind === "new") {
        dataUrl = photo.dataUrl;
      } else {
        const existingPath = photo.path;
        dataUrl = photo.previewUrl ?? (await getFoodImage(existingPath));
        if (photo.previewUrl === null) {
          setPhoto((prev) =>
            prev.kind === "existing" && prev.path === existingPath
              ? { ...prev, previewUrl: dataUrl }
              : prev,
          );
        }
      }

      const trimmedNote = note.trim();
      const result = await analyzeFoodPhoto(
        dataUrl,
        trimmedNote.length > 0 ? trimmedNote : null,
      );
      applyAiResult(result, trimmedNote);
    } catch (err: unknown) {
      setAiState({
        kind: "error",
        text: formatError(err, t.common.unknownError),
      });
    }
  }

  async function handleDownloadPhoto(dataUrl: string) {
    if (downloadingPhoto) return;
    setDownloadingPhoto(true);
    setFormError(null);
    try {
      await downloadPhotoDataUrl(dataUrl, name.trim() || undefined);
      setDownloadedPhoto(true);
      if (downloadTimerRef.current !== null) {
        window.clearTimeout(downloadTimerRef.current);
      }
      downloadTimerRef.current = window.setTimeout(() => {
        setDownloadedPhoto(false);
        downloadTimerRef.current = null;
      }, 1800);
    } catch (err: unknown) {
      setFormError(formatError(err, t.common.unknownError));
    } finally {
      setDownloadingPhoto(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError(t.presetForm.nameRequired);
      return;
    }

    let imageBase64: string | null = null;
    let keepExistingImage = false;
    switch (photo.kind) {
      case "none":
        imageBase64 = null;
        keepExistingImage = false;
        break;
      case "existing":
        imageBase64 = null;
        keepExistingImage = true;
        break;
      case "new":
        imageBase64 = photo.dataUrl;
        keepExistingImage = false;
        break;
      default: {
        const _exhaustive: never = photo;
        return _exhaustive;
      }
    }

    setSaving(true);
    setFormError(null);
    try {
      const saved = await saveFoodPreset({
        id: editingPreset?.id ?? null,
        categoryId,
        name: trimmedName,
        icon,
        calories: parseNonNegative(calories),
        carbsG: parseNonNegative(carbsG),
        proteinG: parseNonNegative(proteinG),
        fatG: parseNonNegative(fatG),
        note: note.trim(),
        imageBase64,
        keepExistingImage,
      });
      onSaved(saved);
    } catch (err: unknown) {
      setFormError(formatError(err, t.common.unknownError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={editingPreset ? t.presetForm.editTitle : t.presetForm.createTitle}
    >
      <div className="w-full max-w-md max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {editingPreset ? t.presetForm.editTitle : t.presetForm.createTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="w-8 h-8 rounded-full flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="p-5 overflow-y-auto safe-bottom space-y-4"
        >
          {formError && (
            <div className="rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
              {formError}
            </div>
          )}

          {/* Photo Attachment Card (never auto-calls AI) */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              {t.presetForm.photoLabel}
            </span>

            {photo.kind !== "none" ? (
              <div className="space-y-2.5">
                <div className="relative w-44 h-44 mx-auto rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-center shadow-xs">
                  {photoPreviewUrl ? (
                    <img
                      src={photoPreviewUrl}
                      alt={name || t.presetForm.photoLabel}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
                  )}
                  {photoPreviewUrl && !saving && !aiBusy && (
                    <div className="absolute top-2 right-2 flex items-center gap-1">
                      <button
                        type="button"
                        disabled={downloadingPhoto}
                        onClick={() => void handleDownloadPhoto(photoPreviewUrl)}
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
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={saving || aiBusy}
                    onClick={() => cameraInputRef.current?.click()}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 px-2.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-50 transition-colors"
                  >
                    <Camera className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
                    <span className="truncate">{t.presetForm.takePhoto}</span>
                  </button>

                  <button
                    type="button"
                    disabled={saving || aiBusy}
                    onClick={() => galleryInputRef.current?.click()}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 px-2.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-50 transition-colors"
                  >
                    <ImagePlus className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
                    <span className="truncate">{t.presetForm.pickGallery}</span>
                  </button>

                  <button
                    type="button"
                    disabled={saving || aiBusy}
                    onClick={() => {
                      setPhoto({ kind: "none" });
                      setAiState((prev) =>
                        prev.kind === "error" ? { kind: "idle" } : prev,
                      );
                    }}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 px-2.5 py-2 text-xs font-semibold text-rose-600 dark:text-rose-300 disabled:opacity-50 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t.presetForm.removePhoto}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2.5">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t.presetForm.photoAttachHint}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={saving || aiBusy}
                    onClick={() => cameraInputRef.current?.click()}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-50 transition-colors"
                  >
                    <Camera className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
                    <span className="truncate">{t.presetForm.takePhoto}</span>
                  </button>

                  <button
                    type="button"
                    disabled={saving || aiBusy}
                    onClick={() => galleryInputRef.current?.click()}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-50 transition-colors"
                  >
                    <ImagePlus className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
                    <span className="truncate">{t.presetForm.pickGallery}</span>
                  </button>
                </div>
              </div>
            )}

            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handlePhotoSelected}
              className="hidden"
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              onChange={handlePhotoSelected}
              className="hidden"
            />
          </div>

          {/* Food Name */}
          <div>
            <label
              htmlFor="preset-name"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5"
            >
              {t.presetForm.nameLabel}
            </label>
            <input
              id="preset-name"
              type="text"
              required
              disabled={saving || aiBusy}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setFormError(null);
              }}
              placeholder={t.presetForm.namePlaceholder}
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {/* Note (for AI & user reference) */}
          <div>
            <label
              htmlFor="preset-note"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5"
            >
              {t.presetForm.noteLabel}
            </label>
            <input
              id="preset-note"
              type="text"
              disabled={saving}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t.presetForm.notePlaceholder}
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {/* AI Helpers */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={saving || aiBusy || photo.kind === "none"}
              onClick={handleAnalyzePhoto}
              className="flex items-center justify-center gap-1.5 rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 px-3 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 disabled:opacity-50 transition-colors"
            >
              {aiState.kind === "analyzingPhoto" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate">
                {aiState.kind === "analyzingPhoto"
                  ? t.presetForm.aiEstimating
                  : t.presetForm.aiEstimatePhotoBtn}
              </span>
            </button>

            <button
              type="button"
              disabled={saving || aiBusy}
              onClick={handleEstimateByName}
              className="flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 px-3 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-50 transition-colors"
            >
              {aiState.kind === "estimatingText" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
              )}
              <span className="truncate">
                {aiState.kind === "estimatingText"
                  ? t.presetForm.aiEstimating
                  : t.presetForm.aiEstimateTextBtn}
              </span>
            </button>
          </div>

          {(aiState.kind === "filled" || aiState.kind === "error") && (
            <div
              className={`rounded-2xl px-3.5 py-2.5 text-xs ${
                aiState.kind === "filled"
                  ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30"
                  : "bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30"
              }`}
            >
              {aiState.text}
            </div>
          )}

          {/* Category */}
          <div>
            <label
              htmlFor="preset-category"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5"
            >
              {t.presetForm.categoryLabel}
            </label>
            <select
              id="preset-category"
              disabled={saving}
              value={categoryId === null ? "" : String(categoryId)}
              onChange={(e) => {
                const val = e.target.value;
                setCategoryId(val === "" ? null : Number(val));
              }}
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">{t.presetForm.noCategory}</option>
              {categories.map((cat) => (
                <option key={cat.id} value={String(cat.id)}>
                  {categoryLabel(cat)}
                </option>
              ))}
            </select>
          </div>

          {/* Icon Picker */}
          <div>
            <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              {t.presetForm.iconLabel}
            </span>
            <IconPicker
              value={icon}
              onChange={(nextIcon: PresetIconId) => setIcon(nextIcon)}
              lang={lang}
              compact
            />
          </div>

          {/* Calories + Macros */}
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label
                htmlFor="preset-calories"
                className="block text-xs font-semibold text-emerald-700 dark:text-emerald-400 mb-1"
              >
                {t.presetForm.caloriesLabel}
              </label>
              <input
                id="preset-calories"
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                disabled={saving}
                value={calories}
                onChange={(e) => setCalories(e.target.value)}
                placeholder="0"
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 text-base font-bold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label
                htmlFor="preset-carbs"
                className="block text-xs font-semibold text-amber-600 dark:text-amber-400 mb-1"
              >
                {t.presetForm.carbsLabel}
              </label>
              <input
                id="preset-carbs"
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                disabled={saving}
                value={carbsG}
                onChange={(e) => setCarbsG(e.target.value)}
                placeholder="0"
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2 text-sm font-semibold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label
                htmlFor="preset-protein"
                className="block text-xs font-semibold text-sky-600 dark:text-sky-400 mb-1"
              >
                {t.presetForm.proteinLabel}
              </label>
              <input
                id="preset-protein"
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                disabled={saving}
                value={proteinG}
                onChange={(e) => setProteinG(e.target.value)}
                placeholder="0"
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2 text-sm font-semibold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div className="col-span-2">
              <label
                htmlFor="preset-fat"
                className="block text-xs font-semibold text-violet-600 dark:text-violet-400 mb-1"
              >
                {t.presetForm.fatLabel}
              </label>
              <input
                id="preset-fat"
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                disabled={saving}
                value={fatG}
                onChange={(e) => setFatG(e.target.value)}
                placeholder="0"
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2 text-sm font-semibold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving || aiBusy}
            className="w-full flex items-center justify-center gap-2 rounded-2xl bg-emerald-500 hover:bg-emerald-600 active:scale-[0.99] disabled:opacity-60 text-white py-3 text-sm font-bold shadow-sm shadow-emerald-500/25 transition-all"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {t.common.saving}
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                {t.presetForm.savePreset}
              </>
            )}
          </button>
        </form>
      </div>

      {cropOpen &&
        (() => {
          const cropSourceUrl = getPhotoCropSourceUrl(photo);
          if (!cropSourceUrl) return null;
          return (
            <ImageCropModal
              imageUrl={cropSourceUrl}
              initialTransform={getPhotoCropTransform(photo)}
              canRevert={isPhotoCropped(photo)}
              onRevertOriginal={() => {
                setPhoto((prev) => revertPhotoCrop(prev));
                setAiState((prev) =>
                  prev.kind === "error" ? { kind: "idle" } : prev,
                );
                setCropOpen(false);
              }}
              onCancel={() => setCropOpen(false)}
              onApply={(croppedUrl, transform) => {
                setPhoto((prev) => applyPhotoCrop(prev, croppedUrl, transform));
                setAiState((prev) =>
                  prev.kind === "error" ? { kind: "idle" } : prev,
                );
                setCropOpen(false);
              }}
            />
          );
        })()}
    </div>
  );
}
