import { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  CameraOff,
  ImagePlus,
  Loader2,
  PenLine,
  RefreshCw,
  SwitchCamera,
} from "lucide-react";
import { formatError } from "../api";
import { useI18n } from "../i18n";
import { formatDateShort } from "../utils/date";
import { readAndCompressImage } from "../utils/image";

type FacingMode = "environment" | "user";

type CameraState =
  | { kind: "initializing"; facing: FacingMode }
  | { kind: "live"; facing: FacingMode }
  | { kind: "unavailable"; facing: FacingMode; reason: string }
  | { kind: "captured"; imageDataUrl: string };

interface CameraTabViewProps {
  selectedDate: string;
  onCapturedPhoto: (imageDataUrl: string, note: string) => void;
  onManualEntry: (note: string) => void;
}

export function CameraTabView({
  selectedDate,
  onCapturedPhoto,
  onManualEntry,
}: CameraTabViewProps) {
  const { lang, t } = useI18n();
  const [cameraState, setCameraState] = useState<CameraState>({
    kind: "initializing",
    facing: "environment",
  });
  const [note, setNote] = useState("");
  const [retryToken, setRetryToken] = useState(0);
  const [fileError, setFileError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopStream = useCallback(() => {
    const stream = streamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const activeFacing: FacingMode =
    cameraState.kind === "captured" ? "environment" : cameraState.facing;
  const shouldRunCamera = cameraState.kind !== "captured";

  useEffect(() => {
    if (!shouldRunCamera) return;

    let cancelled = false;
    stopStream();

    async function startCamera() {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== "function"
      ) {
        if (!cancelled) {
          setCameraState({
            kind: "unavailable",
            facing: activeFacing,
            reason: t.cameraTab.noCameraSupport,
          });
        }
        return;
      }

      setCameraState({ kind: "initializing", facing: activeFacing });

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: activeFacing } },
          audio: false,
        });

        if (cancelled) {
          for (const track of stream.getTracks()) {
            track.stop();
          }
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {
            // Autoplay may still proceed once metadata loads
          });
        }
        setCameraState({ kind: "live", facing: activeFacing });
      } catch (err: unknown) {
        if (cancelled) return;
        let reason = t.cameraTab.cameraErrorFallback;
        if (err instanceof DOMException) {
          if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
            reason = t.cameraTab.permissionDenied;
          } else if (err.message) {
            reason = err.message;
          }
        }
        setCameraState({
          kind: "unavailable",
          facing: activeFacing,
          reason,
        });
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [
    activeFacing,
    retryToken,
    shouldRunCamera,
    stopStream,
    t.cameraTab.cameraErrorFallback,
    t.cameraTab.noCameraSupport,
    t.cameraTab.permissionDenied,
  ]);

  function handleFlipCamera() {
    if (cameraState.kind === "captured") return;
    const nextFacing: FacingMode =
      cameraState.facing === "environment" ? "user" : "environment";
    setCameraState({ kind: "initializing", facing: nextFacing });
  }

  function handleShutter() {
    if (cameraState.kind !== "live") return;
    const video = videoRef.current;
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) {
      setFileError(t.cameraTab.captureFailed);
      return;
    }

    const maxDim = 1024;
    const scale = Math.min(
      1,
      maxDim / Math.max(video.videoWidth, video.videoHeight),
    );
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setFileError(t.cameraTab.captureFailed);
      return;
    }

    ctx.drawImage(video, 0, 0, width, height);
    const imageDataUrl = canvas.toDataURL("image/jpeg", 0.85);

    stopStream();
    setFileError(null);
    setCameraState({ kind: "captured", imageDataUrl });
    onCapturedPhoto(imageDataUrl, note.trim());
  }

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setFileError(null);
    try {
      const imageDataUrl = await readAndCompressImage(
        file,
        1024,
        t.common.readImageError,
      );
      stopStream();
      setCameraState({ kind: "captured", imageDataUrl });
      onCapturedPhoto(imageDataUrl, note.trim());
    } catch (err: unknown) {
      setFileError(formatError(err, t.common.unknownError));
    }
  }

  return (
    <div className="relative flex flex-col min-h-dvh pb-24 bg-slate-950 text-white">
      {/* Top Overlay Header */}
      <header className="relative z-20 flex items-center justify-between gap-2 px-4 safe-top pb-3 bg-gradient-to-b from-slate-950/90 to-slate-950/30">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
            {formatDateShort(selectedDate, lang)}
          </p>
          <h1 className="text-base font-bold text-white truncate">
            {t.cameraTab.title}
          </h1>
        </div>

        <button
          type="button"
          onClick={handleFlipCamera}
          disabled={cameraState.kind === "captured"}
          aria-label={t.cameraTab.flipCamera}
          className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-white/10 hover:bg-white/20 active:scale-95 text-xs font-semibold text-white backdrop-blur-md transition-all disabled:opacity-40"
        >
          <SwitchCamera className="w-4 h-4" />
          <span>{t.cameraTab.flipCamera}</span>
        </button>
      </header>

      {/* Live Viewfinder Area */}
      <div className="relative flex-1 mx-3 rounded-3xl overflow-hidden bg-slate-900 border border-white/10 flex items-center justify-center min-h-[340px]">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`w-full h-full object-cover ${
            cameraState.kind === "live" ? "opacity-100" : "opacity-0 absolute inset-0"
          } ${
            cameraState.kind === "live" && cameraState.facing === "user"
              ? "-scale-x-100"
              : ""
          }`}
        />

        {/* Framing Guides when Live */}
        {cameraState.kind === "live" && (
          <div className="pointer-events-none absolute inset-6">
            <span className="absolute top-0 left-0 w-7 h-7 border-t-2 border-l-2 border-white/70 rounded-tl-xl" />
            <span className="absolute top-0 right-0 w-7 h-7 border-t-2 border-r-2 border-white/70 rounded-tr-xl" />
            <span className="absolute bottom-0 left-0 w-7 h-7 border-b-2 border-l-2 border-white/70 rounded-bl-xl" />
            <span className="absolute bottom-0 right-0 w-7 h-7 border-b-2 border-r-2 border-white/70 rounded-br-xl" />
          </div>
        )}

        {/* Initializing Overlay */}
        {cameraState.kind === "initializing" && (
          <div className="flex flex-col items-center justify-center gap-3 px-6 text-center">
            <div className="w-14 h-14 rounded-2xl bg-white/10 flex items-center justify-center">
              <Loader2 className="w-7 h-7 text-emerald-400 animate-spin" />
            </div>
            <p className="text-sm font-semibold text-white">
              {t.cameraTab.initializing}
            </p>
            <p className="text-xs text-slate-400 max-w-[240px]">
              {t.cameraTab.subtitle}
            </p>
          </div>
        )}

        {/* Unavailable Fallback Card */}
        {cameraState.kind === "unavailable" && (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-8 text-center max-w-xs">
            <div className="w-14 h-14 rounded-2xl bg-rose-500/15 text-rose-400 flex items-center justify-center">
              <CameraOff className="w-7 h-7" />
            </div>
            <h2 className="text-base font-bold text-white">
              {t.cameraTab.unavailableTitle}
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              {cameraState.reason}
            </p>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              {t.cameraTab.unavailableHint}
            </p>

            <div className="w-full space-y-2 pt-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full flex items-center justify-center gap-2 rounded-2xl bg-emerald-500 hover:bg-emerald-600 active:scale-[0.98] py-3 text-sm font-bold text-white shadow-md shadow-emerald-500/25 transition-all"
              >
                <ImagePlus className="w-4 h-4" />
                {t.cameraTab.pickFromDevice}
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRetryToken((n) => n + 1)}
                  className="flex items-center justify-center gap-1.5 rounded-2xl bg-white/10 hover:bg-white/15 py-2.5 text-xs font-semibold text-white transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {t.cameraTab.retryCamera}
                </button>
                <button
                  type="button"
                  onClick={() => onManualEntry(note.trim())}
                  className="flex items-center justify-center gap-1.5 rounded-2xl bg-white/10 hover:bg-white/15 py-2.5 text-xs font-semibold text-white transition-colors"
                >
                  <PenLine className="w-3.5 h-3.5" />
                  {t.cameraTab.manualEntry}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Captured Snapshot Preview */}
        {cameraState.kind === "captured" && (
          <img
            src={cameraState.imageDataUrl}
            alt={t.cameraTab.title}
            className="w-full h-full object-cover"
          />
        )}
      </div>

      {/* Bottom Controls: Note Pill + Shutter Row */}
      <div className="relative z-20 px-4 pt-3 pb-2 space-y-3">
        {fileError && (
          <div className="rounded-2xl bg-rose-500/15 border border-rose-500/30 px-3.5 py-2 text-xs text-rose-200">
            {fileError}
          </div>
        )}

        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t.cameraTab.notePlaceholder}
          className="w-full rounded-full bg-white/10 border border-white/15 px-4 py-2.5 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-400 backdrop-blur-md"
        />

        <div className="flex items-center justify-between px-4 pt-1">
          {/* Gallery / File Picker */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex flex-col items-center gap-1 text-slate-300 hover:text-white transition-colors w-16"
          >
            <span className="w-11 h-11 rounded-2xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors">
              <ImagePlus className="w-5 h-5" />
            </span>
            <span className="text-[10px] font-medium truncate max-w-full">
              {t.cameraTab.pickFromDevice}
            </span>
          </button>

          {/* Main Shutter Button */}
          <button
            type="button"
            onClick={handleShutter}
            disabled={cameraState.kind !== "live"}
            aria-label={t.cameraTab.shutterAria}
            className="group relative w-18 h-18 rounded-full border-4 border-white flex items-center justify-center disabled:opacity-40 active:scale-95 transition-transform"
          >
            <span className="w-14 h-14 rounded-full bg-emerald-500 group-hover:bg-emerald-400 flex items-center justify-center shadow-lg shadow-emerald-500/30 transition-colors">
              <Camera className="w-6 h-6 text-white" />
            </span>
          </button>

          {/* Manual Entry Shortcut */}
          <button
            type="button"
            onClick={() => onManualEntry(note.trim())}
            className="flex flex-col items-center gap-1 text-slate-300 hover:text-white transition-colors w-16"
          >
            <span className="w-11 h-11 rounded-2xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors">
              <PenLine className="w-5 h-5" />
            </span>
            <span className="text-[10px] font-medium truncate max-w-full">
              {t.cameraTab.manualEntry}
            </span>
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileSelected}
          className="hidden"
        />
      </div>
    </div>
  );
}
