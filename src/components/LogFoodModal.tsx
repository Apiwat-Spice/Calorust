import { useEffect, useRef, useState } from "react";
import {
  Camera,
  Check,
  ImagePlus,
  Loader2,
  PenLine,
  RefreshCw,
  Sparkles,
  X,
} from "lucide-react";
import { analyzeFoodPhoto, formatError, getFoodImage, saveFoodLog } from "../api";
import {
  MEAL_LABELS,
  MEAL_ORDER,
  type FoodLog,
  type MealType,
} from "../types";
import { formatThaiDateShort, inferDefaultMealType } from "../utils/date";

interface FoodFormState {
  name: string;
  mealType: MealType;
  calories: string;
  carbsG: string;
  proteinG: string;
  fatG: string;
  note: string;
}

interface AiMeta {
  servingDescription: string;
  confidence: "high" | "medium" | "low";
  notes: string;
}

type LogFlowState =
  | { kind: "chooseSource"; hint: string; error?: string }
  | { kind: "analyzing"; imageDataUrl: string; hint: string }
  | {
      kind: "review";
      form: FoodFormState;
      imageDataUrl: string | null;
      keepExistingImage: boolean;
      aiMeta?: AiMeta;
      error?: string;
    }
  | {
      kind: "saving";
      form: FoodFormState;
      imageDataUrl: string | null;
      keepExistingImage: boolean;
    };

interface LogFoodModalProps {
  date: string;
  editingLog: FoodLog | null;
  onClose: () => void;
  onSaved: () => void;
}

const CONFIDENCE_LABELS: Record<AiMeta["confidence"], { text: string; badgeClass: string }> = {
  high: {
    text: "ความมั่นใจสูง",
    badgeClass: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
  },
  medium: {
    text: "ความมั่นใจปานกลาง",
    badgeClass: "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300",
  },
  low: {
    text: "ความมั่นใจต่ำ · ควรตรวจแก้",
    badgeClass: "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300",
  },
};

function makeEmptyForm(): FoodFormState {
  return {
    name: "",
    mealType: inferDefaultMealType(),
    calories: "",
    carbsG: "",
    proteinG: "",
    fatG: "",
    note: "",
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
  };
}

function parseNonNegative(raw: string): number {
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return parsed;
}

/** Resizes an image file to at most 1280px on the longest edge as JPEG data URL. */
async function readAndCompressImage(file: File): Promise<string> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("ไม่สามารถอ่านไฟล์รูปภาพได้"));
      }
    };
    reader.onerror = () => reject(new Error("ไม่สามารถอ่านไฟล์รูปภาพได้"));
    reader.readAsDataURL(file);
  });

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1280;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

export function LogFoodModal({
  date,
  editingLog,
  onClose,
  onSaved,
}: LogFoodModalProps) {
  const [flow, setFlow] = useState<LogFlowState>(() =>
    editingLog
      ? {
          kind: "review",
          form: makeEditForm(editingLog),
          imageDataUrl: null,
          keepExistingImage: editingLog.imagePath !== null,
        }
      : { kind: "chooseSource", hint: "" },
  );

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editingLog?.imagePath) return;
    let cancelled = false;
    getFoodImage(editingLog.imagePath)
      .then((dataUrl) => {
        if (cancelled) return;
        setFlow((prev) =>
          prev.kind === "review" ? { ...prev, imageDataUrl: dataUrl } : prev,
        );
      })
      .catch(() => {
        // Ignore thumbnail load error during edit
      });
    return () => {
      cancelled = true;
    };
  }, [editingLog]);

  async function runPhotoAnalysis(
    imageDataUrl: string,
    hint: string,
    previousForm?: FoodFormState,
  ) {
    setFlow({ kind: "analyzing", imageDataUrl, hint });
    try {
      const trimmedHint = hint.trim();
      const result = await analyzeFoodPhoto(
        imageDataUrl,
        trimmedHint.length > 0 ? trimmedHint : null,
      );
      setFlow({
        kind: "review",
        imageDataUrl,
        keepExistingImage: false,
        form: {
          name: result.name,
          mealType: previousForm?.mealType ?? inferDefaultMealType(),
          calories: String(Math.round(result.calories)),
          carbsG: String(Math.round(result.carbsG * 10) / 10),
          proteinG: String(Math.round(result.proteinG * 10) / 10),
          fatG: String(Math.round(result.fatG * 10) / 10),
          note: trimmedHint || previousForm?.note || "",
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
        imageDataUrl,
        keepExistingImage: false,
        form: previousForm ?? {
          ...makeEmptyForm(),
          note: hint.trim(),
        },
        error: `AI วิเคราะห์ไม่สำเร็จ: ${formatError(err)} (คุณสามารถกรอกเองหรือลองวิเคราะห์ใหม่ได้)`,
      });
    }
  }

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const currentHint = flow.kind === "chooseSource" ? flow.hint : "";
    try {
      const dataUrl = await readAndCompressImage(file);
      await runPhotoAnalysis(dataUrl, currentHint);
    } catch (err: unknown) {
      setFlow({
        kind: "chooseSource",
        hint: currentHint,
        error: formatError(err),
      });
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

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (flow.kind !== "review") return;

    const trimmedName = flow.form.name.trim();
    if (!trimmedName) {
      setFlow({ ...flow, error: "กรุณาระบุชื่ออาหาร" });
      return;
    }

    const calories = parseNonNegative(flow.form.calories);
    const carbsG = parseNonNegative(flow.form.carbsG);
    const proteinG = parseNonNegative(flow.form.proteinG);
    const fatG = parseNonNegative(flow.form.fatG);

    const { form, imageDataUrl, keepExistingImage } = flow;
    setFlow({ kind: "saving", form, imageDataUrl, keepExistingImage });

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
        imageBase64: keepExistingImage ? null : imageDataUrl,
        keepExistingImage,
      });
      onSaved();
    } catch (err: unknown) {
      setFlow({
        kind: "review",
        form,
        imageDataUrl,
        keepExistingImage,
        error: formatError(err),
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
                โน้ตเพิ่มเติมให้ AI (ไม่บังคับ)
              </label>
              <input
                id="photo-hint-input"
                type="text"
                value={flow.hint}
                onChange={(e) =>
                  setFlow({ kind: "chooseSource", hint: e.target.value })
                }
                placeholder="เช่น กินครึ่งจาน, ไม่เอาหนัง, ข้าวน้อย, หวาน 25%"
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
                <span className="text-sm font-bold">ถ่ายรูปอาหาร</span>
                <span className="text-[11px] text-emerald-50/90">
                  ให้ AI วิเคราะห์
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
                <span className="text-sm font-bold">เลือกรูปจากเครื่อง</span>
                <span className="text-[11px] text-slate-300">
                  ให้ AI วิเคราะห์
                </span>
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                setFlow({
                  kind: "review",
                  form: { ...makeEmptyForm(), note: flow.hint.trim() },
                  imageDataUrl: null,
                  keepExistingImage: false,
                })
              }
              className="w-full flex items-center justify-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 py-3.5 text-sm font-semibold text-slate-700 dark:text-slate-200 transition-colors"
            >
              <PenLine className="w-4 h-4" />
              กรอกอาหารเอง
            </button>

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
        );

      case "analyzing":
        return (
          <div className="space-y-4">
            <div className="relative rounded-3xl overflow-hidden bg-slate-900 aspect-[4/3] border border-slate-200 dark:border-slate-800">
              <img
                src={flow.imageDataUrl}
                alt="กำลังวิเคราะห์"
                className="w-full h-full object-cover opacity-80"
              />
              <div className="absolute inset-0 bg-gradient-to-b from-emerald-500/10 via-transparent to-slate-950/70" />
              <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-emerald-400/40 to-transparent animate-scan pointer-events-none" />
              <div className="absolute inset-x-4 bottom-4 flex items-center gap-3 rounded-2xl bg-slate-950/80 backdrop-blur-md px-4 py-3 text-white">
                <Sparkles className="w-5 h-5 text-emerald-400 animate-pulse shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold">
                    Gemini กำลังวิเคราะห์อาหาร...
                  </p>
                  <p className="text-[11px] text-slate-300 truncate">
                    {flow.hint.trim()
                      ? `โน้ต: ${flow.hint.trim()}`
                      : "กำลังประเมินแคลอรี่ คาร์บ โปรตีน และไขมัน"}
                  </p>
                </div>
              </div>
            </div>
          </div>
        );

      case "review":
      case "saving": {
        const isSaving = flow.kind === "saving";
        const aiMeta = flow.kind === "review" ? flow.aiMeta : undefined;
        const reviewError = flow.kind === "review" ? flow.error : undefined;

        return (
          <form onSubmit={handleSave} className="space-y-4">
            {flow.imageDataUrl && (
              <div className="relative rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800 h-44 border border-slate-200/80 dark:border-slate-700/80">
                <img
                  src={flow.imageDataUrl}
                  alt="รูปอาหาร"
                  className="w-full h-full object-cover"
                />
                {aiMeta && (
                  <span
                    className={`absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full text-[11px] font-semibold backdrop-blur-sm ${CONFIDENCE_LABELS[aiMeta.confidence].badgeClass}`}
                  >
                    {CONFIDENCE_LABELS[aiMeta.confidence].text}
                  </span>
                )}
              </div>
            )}

            {aiMeta && (aiMeta.servingDescription || aiMeta.notes) && (
              <div className="rounded-2xl bg-emerald-50/80 dark:bg-emerald-500/10 border border-emerald-200/70 dark:border-emerald-500/20 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
                {aiMeta.servingDescription && (
                  <p className="font-semibold">
                    ปริมาณที่ประเมิน: {aiMeta.servingDescription}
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
                มื้ออาหาร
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
                      {MEAL_LABELS[meal]}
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
                ชื่ออาหาร
              </label>
              <input
                id="food-name"
                type="text"
                required
                disabled={isSaving}
                value={flow.form.name}
                onChange={(e) => updateFormField("name", e.target.value)}
                placeholder="เช่น ข้าวกะเพราไก่ไข่ดาว"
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
                  แคลอรี่ (kcal)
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
                  คาร์บ (ก.)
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
                  โปรตีน (ก.)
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
                  ไขมัน (ก.)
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

            {/* Note + Re-analyze */}
            <div>
              <label
                htmlFor="food-note"
                className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5"
              >
                โน้ตเพิ่มเติม
              </label>
              <input
                id="food-note"
                type="text"
                disabled={isSaving}
                value={flow.form.note}
                onChange={(e) => updateFormField("note", e.target.value)}
                placeholder="เช่น กินครึ่งจาน ไม่เอาหนัง"
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            {flow.imageDataUrl !== null && !isSaving && (
              <button
                type="button"
                onClick={() => {
                  const currentImg = flow.imageDataUrl;
                  if (currentImg !== null) {
                    void runPhotoAnalysis(currentImg, flow.form.note, flow.form);
                  }
                }}
                className="w-full flex items-center justify-center gap-2 rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                วิเคราะห์ใหม่พร้อมโน้ต
              </button>
            )}

            <div className="flex items-center gap-2 pt-1">
              {!editingLog && !isSaving && (
                <button
                  type="button"
                  onClick={() =>
                    setFlow({ kind: "chooseSource", hint: flow.form.note })
                  }
                  className="px-4 py-3 rounded-2xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  ย้อนกลับ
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
                    กำลังบันทึก...
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    บันทึก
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
      aria-label={editingLog ? "แก้ไขรายการอาหาร" : "เพิ่มรายการอาหาร"}
    >
      <div className="w-full max-w-md max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {editingLog ? "แก้ไขรายการอาหาร" : "บันทึกอาหาร"}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {formatThaiDateShort(editingLog?.date ?? date)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="w-8 h-8 rounded-full flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto safe-bottom">{renderBody()}</div>
      </div>
    </div>
  );
}
