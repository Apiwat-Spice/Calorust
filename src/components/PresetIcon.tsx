import {
  Apple,
  Beef,
  Cake,
  Cherry,
  Coffee,
  Cookie,
  Croissant,
  CupSoda,
  Drumstick,
  Egg,
  Fish,
  Flame,
  IceCreamCone,
  Milk,
  Pizza,
  Salad,
  Sandwich,
  Soup,
  Utensils,
  Wheat,
  type LucideIcon,
} from "lucide-react";

export interface PresetIconEntry {
  id: PresetIconId;
  icon: LucideIcon;
  labelTh: string;
  labelEn: string;
}

export const PRESET_ICON_MAP = {
  utensils: Utensils,
  soup: Soup,
  cookie: Cookie,
  cake: Cake,
  "cup-soda": CupSoda,
  coffee: Coffee,
  salad: Salad,
  beef: Beef,
  fish: Fish,
  egg: Egg,
  apple: Apple,
  pizza: Pizza,
  sandwich: Sandwich,
  "ice-cream": IceCreamCone,
  milk: Milk,
  croissant: Croissant,
  drumstick: Drumstick,
  wheat: Wheat,
  cherry: Cherry,
  flame: Flame,
} as const satisfies Record<string, LucideIcon>;

export type PresetIconId = keyof typeof PRESET_ICON_MAP;

export const PRESET_ICONS: readonly PresetIconEntry[] = [
  { id: "utensils", icon: Utensils, labelTh: "อาหารจานหลัก", labelEn: "Meal" },
  { id: "soup", icon: Soup, labelTh: "ซุป / ก๋วยเตี๋ยว", labelEn: "Soup" },
  { id: "cookie", icon: Cookie, labelTh: "ขนม", labelEn: "Snack" },
  { id: "cake", icon: Cake, labelTh: "เค้ก / ของหวาน", labelEn: "Dessert" },
  { id: "cup-soda", icon: CupSoda, labelTh: "เครื่องดื่ม", labelEn: "Drink" },
  { id: "coffee", icon: Coffee, labelTh: "กาแฟ / ชา", labelEn: "Coffee" },
  { id: "salad", icon: Salad, labelTh: "สลัด / ผัก", labelEn: "Salad" },
  { id: "beef", icon: Beef, labelTh: "เนื้อสัตว์", labelEn: "Beef" },
  { id: "drumstick", icon: Drumstick, labelTh: "ไก่", labelEn: "Chicken" },
  { id: "fish", icon: Fish, labelTh: "ปลา / ซีฟู้ด", labelEn: "Fish" },
  { id: "egg", icon: Egg, labelTh: "ไข่", labelEn: "Egg" },
  { id: "wheat", icon: Wheat, labelTh: "ข้าว / ธัญพืช", labelEn: "Grain" },
  { id: "sandwich", icon: Sandwich, labelTh: "แซนด์วิช", labelEn: "Sandwich" },
  { id: "pizza", icon: Pizza, labelTh: "พิซซ่า / ฟาสต์ฟู้ด", labelEn: "Pizza" },
  { id: "croissant", icon: Croissant, labelTh: "เบเกอรี่", labelEn: "Bakery" },
  { id: "ice-cream", icon: IceCreamCone, labelTh: "ไอศกรีม", labelEn: "Ice Cream" },
  { id: "milk", icon: Milk, labelTh: "นม / โยเกิร์ต", labelEn: "Milk" },
  { id: "apple", icon: Apple, labelTh: "ผลไม้", labelEn: "Fruit" },
  { id: "cherry", icon: Cherry, labelTh: "เบอร์รี่", labelEn: "Berry" },
  { id: "flame", icon: Flame, labelTh: "อาหารรสจัด / ปิ้งย่าง", labelEn: "Spicy" },
];

function isPresetIconId(name: string): name is PresetIconId {
  return Object.prototype.hasOwnProperty.call(PRESET_ICON_MAP, name);
}

export function PresetIcon({
  name,
  className = "w-4 h-4",
}: {
  name: string;
  className?: string;
}) {
  const IconComponent: LucideIcon = isPresetIconId(name)
    ? PRESET_ICON_MAP[name]
    : Utensils;
  return <IconComponent className={className} aria-hidden="true" />;
}

interface IconPickerProps {
  value: string;
  onChange: (iconId: PresetIconId) => void;
  lang?: "th" | "en";
  compact?: boolean;
}

export function IconPicker({
  value,
  onChange,
  lang = "th",
  compact = false,
}: IconPickerProps) {
  return (
    <div
      className={`grid ${compact ? "grid-cols-5 gap-1.5" : "grid-cols-5 gap-2"}`}
      role="radiogroup"
    >
      {PRESET_ICONS.map((entry) => {
        const Icon = entry.icon;
        const active = value === entry.id;
        const label = lang === "en" ? entry.labelEn : entry.labelTh;
        return (
          <button
            key={entry.id}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={label}
            title={label}
            onClick={() => onChange(entry.id)}
            className={`flex items-center justify-center rounded-xl border transition-all ${
              compact ? "h-9" : "h-10"
            } ${
              active
                ? "bg-emerald-500 border-emerald-500 text-white shadow-xs scale-[1.03]"
                : "bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-400 hover:text-emerald-600 dark:hover:text-emerald-400"
            }`}
          >
            <Icon className={compact ? "w-4 h-4" : "w-4.5 h-4.5"} />
          </button>
        );
      })}
    </div>
  );
}
