import { downloadFoodImage } from "../api";
import type { CropTransform, PhotoAttachment } from "../types";

export function createNewPhoto(dataUrl: string): PhotoAttachment {
  return {
    kind: "new",
    dataUrl,
    originalDataUrl: dataUrl,
  };
}

export function getPhotoPreviewUrl(photo: PhotoAttachment): string | null {
  switch (photo.kind) {
    case "none":
      return null;
    case "existing":
      return photo.previewUrl;
    case "new":
      return photo.dataUrl;
    default: {
      const _exhaustive: never = photo;
      return _exhaustive;
    }
  }
}

export function getPhotoCropSourceUrl(photo: PhotoAttachment): string | null {
  switch (photo.kind) {
    case "none":
      return null;
    case "existing":
      return photo.previewUrl;
    case "new":
      return photo.originalDataUrl;
    default: {
      const _exhaustive: never = photo;
      return _exhaustive;
    }
  }
}

export function getPhotoCropTransform(
  photo: PhotoAttachment,
): CropTransform | undefined {
  return photo.kind === "new" ? photo.cropTransform : undefined;
}

export function isPhotoCropped(photo: PhotoAttachment): boolean {
  return photo.kind === "new" && photo.cropTransform !== undefined;
}

export function applyPhotoCrop(
  photo: PhotoAttachment,
  croppedDataUrl: string,
  transform: CropTransform,
): PhotoAttachment {
  if (photo.kind === "new") {
    return {
      kind: "new",
      dataUrl: croppedDataUrl,
      originalDataUrl: photo.originalDataUrl,
      cropTransform: transform,
      originalExistingPath: photo.originalExistingPath,
    };
  }
  if (photo.kind === "existing" && photo.previewUrl) {
    return {
      kind: "new",
      dataUrl: croppedDataUrl,
      originalDataUrl: photo.previewUrl,
      cropTransform: transform,
      originalExistingPath: photo.path,
    };
  }
  return {
    kind: "new",
    dataUrl: croppedDataUrl,
    originalDataUrl: croppedDataUrl,
    cropTransform: transform,
  };
}

export function revertPhotoCrop(photo: PhotoAttachment): PhotoAttachment {
  if (photo.kind !== "new") return photo;
  if (photo.originalExistingPath) {
    return {
      kind: "existing",
      path: photo.originalExistingPath,
      previewUrl: photo.originalDataUrl,
    };
  }
  return {
    kind: "new",
    dataUrl: photo.originalDataUrl,
    originalDataUrl: photo.originalDataUrl,
  };
}

function buildFallbackFilename(suggestedName?: string): string {
  const slug = (suggestedName ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `calorirust-${slug || "photo"}-${stamp}.jpg`;
}

export async function downloadPhotoDataUrl(
  dataUrl: string,
  suggestedName?: string,
): Promise<string> {
  if (
    typeof window !== "undefined" &&
    typeof window.CaloriRustNative?.saveImageToGallery === "function"
  ) {
    const raw = window.CaloriRustNative.saveImageToGallery(
      dataUrl,
      suggestedName ?? "",
    );
    const parsed = JSON.parse(raw) as {
      ok?: boolean;
      path?: string;
      error?: string;
    };
    if (!parsed.ok) {
      throw new Error(parsed.error || "Failed to save image to gallery");
    }
    return parsed.path || "Pictures/Calorust";
  }

  const inTauri =
    typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
  if (inTauri) {
    return downloadFoodImage(dataUrl, suggestedName ?? null);
  }

  const filename = buildFallbackFilename(suggestedName);
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return filename;
}

export function shareImageNative(
  dataUrl: string,
  suggestedName: string,
  title: string,
  text: string,
): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.CaloriRustNative?.shareImage !== "function"
  ) {
    return false;
  }
  const raw = window.CaloriRustNative.shareImage(
    dataUrl,
    suggestedName,
    title,
    text,
  );
  const parsed = JSON.parse(raw) as { ok?: boolean; error?: string };
  if (!parsed.ok) {
    throw new Error(parsed.error || "Failed to open share sheet");
  }
  return true;
}

/** Resizes an image file to at most `maxDim` px on the longest edge as JPEG data URL. */
export async function readAndCompressImage(
  file: File,
  maxDim = 1280,
  readErrorMessage = "Cannot read image file",
): Promise<string> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error(readErrorMessage));
      }
    };
    reader.onerror = () => reject(new Error(readErrorMessage));
    reader.readAsDataURL(file);
  });

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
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
