import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Loader2, RotateCcw, X, ZoomIn, ZoomOut } from "lucide-react";
import { useI18n } from "../i18n";
import type { CropTransform } from "../types";

interface ImageCropModalProps {
  imageUrl: string;
  initialTransform?: CropTransform;
  canRevert?: boolean;
  onRevertOriginal?: () => void;
  onCancel: () => void;
  onApply: (croppedDataUrl: string, transform: CropTransform) => void;
}

type ImageLoadState =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "ready"; naturalWidth: number; naturalHeight: number };

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  origX: number;
  origY: number;
}

const VIEWPORT_SIZE = 288;
const OUTPUT_SIZE = 768;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.05;
const ZOOM_BUTTON_STEP = 0.25;

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
}

function clampOffset(
  x: number,
  y: number,
  naturalWidth: number,
  naturalHeight: number,
  zoom: number,
): { x: number; y: number } {
  const minSide = Math.max(1, Math.min(naturalWidth, naturalHeight));
  const baseScale = VIEWPORT_SIZE / minSide;
  const displayScale = baseScale * zoom;
  const maxX = Math.max(0, (naturalWidth * displayScale - VIEWPORT_SIZE) / 2);
  const maxY = Math.max(0, (naturalHeight * displayScale - VIEWPORT_SIZE) / 2);
  return {
    x: Math.min(maxX, Math.max(-maxX, x)),
    y: Math.min(maxY, Math.max(-maxY, y)),
  };
}

export function ImageCropModal({
  imageUrl,
  initialTransform,
  canRevert = false,
  onRevertOriginal,
  onCancel,
  onApply,
}: ImageCropModalProps) {
  const { t } = useI18n();

  const [loadState, setLoadState] = useState<ImageLoadState>({
    kind: "loading",
  });
  const [transform, setTransform] = useState<CropTransform>({
    zoom: 1,
    x: 0,
    y: 0,
  });
  const [isDragging, setIsDragging] = useState(false);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);

  const initZoom = initialTransform?.zoom;
  const initX = initialTransform?.x;
  const initY = initialTransform?.y;

  useEffect(() => {
    let cancelled = false;
    setLoadState({ kind: "loading" });
    setTransform({ zoom: 1, x: 0, y: 0 });
    imgRef.current = null;

    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      if (img.naturalWidth <= 0 || img.naturalHeight <= 0) {
        setLoadState({ kind: "error" });
        return;
      }
      imgRef.current = img;
      if (
        initZoom !== undefined &&
        initX !== undefined &&
        initY !== undefined
      ) {
        const clampedZoom = clampZoom(initZoom);
        const clamped = clampOffset(
          initX,
          initY,
          img.naturalWidth,
          img.naturalHeight,
          clampedZoom,
        );
        setTransform({ zoom: clampedZoom, x: clamped.x, y: clamped.y });
      } else {
        setTransform({ zoom: 1, x: 0, y: 0 });
      }
      setLoadState({
        kind: "ready",
        naturalWidth: img.naturalWidth,
        naturalHeight: img.naturalHeight,
      });
    };
    img.onerror = () => {
      if (!cancelled) {
        setLoadState({ kind: "error" });
      }
    };
    img.src = imageUrl;

    return () => {
      cancelled = true;
    };
  }, [imageUrl, initZoom, initX, initY]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onCancel();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onCancel]);

  const updateZoom = useCallback(
    (computeNext: (prevZoom: number) => number) => {
      if (loadState.kind !== "ready") return;
      const { naturalWidth, naturalHeight } = loadState;
      setTransform((prev) => {
        const nextZoom = clampZoom(computeNext(prev.zoom));
        const ratio = nextZoom / prev.zoom;
        const clamped = clampOffset(
          prev.x * ratio,
          prev.y * ratio,
          naturalWidth,
          naturalHeight,
          nextZoom,
        );
        return { zoom: nextZoom, x: clamped.x, y: clamped.y };
      });
    },
    [loadState],
  );

  useEffect(() => {
    const el = viewportRef.current;
    if (!el || loadState.kind !== "ready") return;

    function handleWheel(e: WheelEvent) {
      e.preventDefault();
      updateZoom((prev) => prev - e.deltaY * 0.0015);
    }

    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => el.removeEventListener("wheel", handleWheel);
  }, [loadState, updateZoom]);

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (loadState.kind !== "ready") return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: transform.x,
      origY: transform.y,
    };
    setIsDragging(true);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId || loadState.kind !== "ready") {
      return;
    }
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const { naturalWidth, naturalHeight } = loadState;
    setTransform((prev) => {
      const clamped = clampOffset(
        drag.origX + dx,
        drag.origY + dy,
        naturalWidth,
        naturalHeight,
        prev.zoom,
      );
      return { ...prev, x: clamped.x, y: clamped.y };
    });
  }

  function handlePointerEnd(e: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragRef.current = null;
    setIsDragging(false);
  }

  function handleApply() {
    const img = imgRef.current;
    if (!img || loadState.kind !== "ready") return;

    const { naturalWidth, naturalHeight } = loadState;
    const minSide = Math.max(1, Math.min(naturalWidth, naturalHeight));
    const displayScale = (VIEWPORT_SIZE / minSide) * transform.zoom;
    const renderedW = naturalWidth * displayScale;
    const renderedH = naturalHeight * displayScale;

    const viewLeft = renderedW / 2 - VIEWPORT_SIZE / 2 - transform.x;
    const viewTop = renderedH / 2 - VIEWPORT_SIZE / 2 - transform.y;

    const srcSize = Math.min(
      naturalWidth,
      naturalHeight,
      VIEWPORT_SIZE / displayScale,
    );
    const srcX = Math.max(
      0,
      Math.min(naturalWidth - srcSize, viewLeft / displayScale),
    );
    const srcY = Math.max(
      0,
      Math.min(naturalHeight - srcSize, viewTop / displayScale),
    );

    const canvas = document.createElement("canvas");
    canvas.width = OUTPUT_SIZE;
    canvas.height = OUTPUT_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      onApply(imageUrl, transform);
      return;
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(
      img,
      srcX,
      srcY,
      srcSize,
      srcSize,
      0,
      0,
      OUTPUT_SIZE,
      OUTPUT_SIZE,
    );
    onApply(canvas.toDataURL("image/jpeg", 0.88), transform);
  }

  const readyMetrics =
    loadState.kind === "ready"
      ? (() => {
          const minSide = Math.max(
            1,
            Math.min(loadState.naturalWidth, loadState.naturalHeight),
          );
          const displayScale = (VIEWPORT_SIZE / minSide) * transform.zoom;
          return {
            width: loadState.naturalWidth * displayScale,
            height: loadState.naturalHeight * displayScale,
          };
        })()
      : null;

  const isModified =
    transform.zoom > 1.001 ||
    Math.abs(transform.x) > 0.5 ||
    Math.abs(transform.y) > 0.5;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={t.cropModal.title}
    >
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {t.cropModal.title}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label={t.common.close}
            className="w-8 h-8 rounded-full flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 safe-bottom space-y-4">
          <p className="text-xs text-center text-slate-500 dark:text-slate-400">
            {t.cropModal.hint}
          </p>

          {/* Square Interactive Viewport */}
          <div className="flex justify-center">
            <div
              ref={viewportRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerEnd}
              onPointerCancel={handlePointerEnd}
              className={`relative w-72 h-72 rounded-2xl overflow-hidden bg-slate-900 border-2 border-emerald-500/70 shadow-inner select-none touch-none ${
                loadState.kind === "ready"
                  ? isDragging
                    ? "cursor-grabbing"
                    : "cursor-grab"
                  : ""
              }`}
            >
              {loadState.kind === "loading" && (
                <div className="absolute inset-0 flex items-center justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
                </div>
              )}

              {loadState.kind === "error" && (
                <div className="absolute inset-0 flex items-center justify-center px-4 text-center text-xs text-rose-300">
                  {t.common.readImageError}
                </div>
              )}

              {readyMetrics && (
                <>
                  <img
                    src={imageUrl}
                    alt={t.cropModal.title}
                    draggable={false}
                    className="absolute max-w-none pointer-events-none select-none"
                    style={{
                      width: `${readyMetrics.width}px`,
                      height: `${readyMetrics.height}px`,
                      left: "50%",
                      top: "50%",
                      transform: `translate(-50%, -50%) translate(${transform.x}px, ${transform.y}px)`,
                    }}
                  />

                  {/* Subtle 3x3 Rule-of-Thirds Guides */}
                  <div
                    className="absolute inset-0 pointer-events-none"
                    aria-hidden="true"
                  >
                    <div className="absolute top-0 bottom-0 left-1/3 w-px bg-white/35 shadow-[0_0_2px_rgba(0,0,0,0.45)]" />
                    <div className="absolute top-0 bottom-0 left-2/3 w-px bg-white/35 shadow-[0_0_2px_rgba(0,0,0,0.45)]" />
                    <div className="absolute left-0 right-0 top-1/3 h-px bg-white/35 shadow-[0_0_2px_rgba(0,0,0,0.45)]" />
                    <div className="absolute left-0 right-0 top-2/3 h-px bg-white/35 shadow-[0_0_2px_rgba(0,0,0,0.45)]" />
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Zoom Controls */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={loadState.kind !== "ready" || transform.zoom <= MIN_ZOOM}
              onClick={() => updateZoom((z) => z - ZOOM_BUTTON_STEP)}
              aria-label={t.cropModal.zoomOut}
              className="w-8 h-8 rounded-xl flex items-center justify-center border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 transition-colors shrink-0"
            >
              <ZoomOut className="w-4 h-4" />
            </button>

            <input
              type="range"
              min={MIN_ZOOM}
              max={MAX_ZOOM}
              step={ZOOM_STEP}
              disabled={loadState.kind !== "ready"}
              value={transform.zoom}
              onChange={(e) => {
                const next = Number.parseFloat(e.target.value);
                if (Number.isFinite(next)) {
                  updateZoom(() => next);
                }
              }}
              aria-label={t.cropModal.zoomIn}
              className="flex-1 accent-emerald-500 cursor-pointer disabled:opacity-40"
            />

            <button
              type="button"
              disabled={loadState.kind !== "ready" || transform.zoom >= MAX_ZOOM}
              onClick={() => updateZoom((z) => z + ZOOM_BUTTON_STEP)}
              aria-label={t.cropModal.zoomIn}
              className="w-8 h-8 rounded-xl flex items-center justify-center border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 transition-colors shrink-0"
            >
              <ZoomIn className="w-4 h-4" />
            </button>

            <button
              type="button"
              disabled={loadState.kind !== "ready" || !isModified}
              onClick={() => setTransform({ zoom: 1, x: 0, y: 0 })}
              aria-label={t.cropModal.reset}
              title={t.cropModal.reset}
              className="w-8 h-8 rounded-xl flex items-center justify-center border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 transition-colors shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="px-3.5 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {t.common.cancel}
            </button>
            {canRevert && onRevertOriginal && (
              <button
                type="button"
                onClick={onRevertOriginal}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {t.cropModal.revertOriginal}
              </button>
            )}
            <button
              type="button"
              disabled={loadState.kind !== "ready"}
              onClick={handleApply}
              className="flex-1 flex items-center justify-center gap-2 rounded-2xl bg-emerald-500 hover:bg-emerald-600 active:scale-[0.99] disabled:opacity-50 text-white py-2.5 text-sm font-bold shadow-sm shadow-emerald-500/25 transition-all"
            >
              <Check className="w-4 h-4" />
              {t.cropModal.apply}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
