import { useEffect, useState } from "react";
import { Utensils } from "lucide-react";
import { getFoodImage } from "../api";

interface FoodThumbnailProps {
  imagePath: string | null;
  alt: string;
  size?: "sm" | "md";
}

export function FoodThumbnail({
  imagePath,
  alt,
  size = "md",
}: FoodThumbnailProps) {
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

  const boxClass = size === "sm" ? "w-10 h-10 rounded-xl" : "w-13 h-13 rounded-2xl";

  if (src) {
    return (
      <img
        src={src}
        alt={alt}
        loading="lazy"
        className={`${boxClass} object-cover shrink-0 bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70`}
      />
    );
  }

  return (
    <div
      className={`${boxClass} shrink-0 flex items-center justify-center bg-slate-100 dark:bg-slate-800/80 text-slate-400 dark:text-slate-500 border border-slate-200/60 dark:border-slate-700/60`}
      aria-hidden="true"
    >
      <Utensils className={size === "sm" ? "w-4 h-4" : "w-5 h-5"} />
    </div>
  );
}
