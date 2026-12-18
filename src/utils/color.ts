export interface MealHeaderStyle {
  backgroundColor: string;
  color: string;
  mutedColor: string;
  iconBg: string;
}

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

const FALLBACK_HEX = "#9EDBED";

function parseHexRgb(hex: string): RgbColor | null {
  const cleaned = hex.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const r = Number.parseInt(cleaned[0] + cleaned[0], 16);
    const g = Number.parseInt(cleaned[1] + cleaned[1], 16);
    const b = Number.parseInt(cleaned[2] + cleaned[2], 16);
    return { r, g, b };
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    const r = Number.parseInt(cleaned.slice(0, 2), 16);
    const g = Number.parseInt(cleaned.slice(2, 4), 16);
    const b = Number.parseInt(cleaned.slice(4, 6), 16);
    return { r, g, b };
  }
  return null;
}

export function normalizeHexColor(
  hex: string,
  fallback = FALLBACK_HEX,
): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return fallback;
  const toHex = (value: number) =>
    value.toString(16).padStart(2, "0").toUpperCase();
  return `#${toHex(rgb.r)}${toHex(rgb.g)}${toHex(rgb.b)}`;
}

function linearizeChannel(channel: number): number {
  const srgb = channel / 255;
  return srgb <= 0.03928
    ? srgb / 12.92
    : Math.pow((srgb + 0.055) / 1.055, 2.4);
}

function relativeLuminance({ r, g, b }: RgbColor): number {
  return (
    0.2126 * linearizeChannel(r) +
    0.7152 * linearizeChannel(g) +
    0.0722 * linearizeChannel(b)
  );
}

export function getMealHeaderStyle(hex: string): MealHeaderStyle {
  const normalized = normalizeHexColor(hex, FALLBACK_HEX);
  const rgb = parseHexRgb(normalized) ?? { r: 158, g: 219, b: 237 };
  const luminance = relativeLuminance(rgb);
  const useDarkInk = luminance > 0.25;

  if (useDarkInk) {
    return {
      backgroundColor: normalized,
      color: "#0F172A",
      mutedColor: "rgba(15, 23, 42, 0.7)",
      iconBg: "rgba(15, 23, 42, 0.12)",
    };
  }

  return {
    backgroundColor: normalized,
    color: "#FFFFFF",
    mutedColor: "rgba(255, 255, 255, 0.82)",
    iconBg: "rgba(255, 255, 255, 0.2)",
  };
}
