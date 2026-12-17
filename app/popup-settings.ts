// Settings for the storefront product popup ("Product tagging posts" editor).
// Client-safe: used by the editor route, the server and the app proxy.
//
// Stored per shop as { desktop, mobile }. Content keys (what is shown, texts,
// layout) are the same on both devices; every style key can differ.
// Defaults match the popup's look before this editor existed, so shops that
// never save keep exactly what they have.

export type PopupDeviceSettings = {
  // ---- content (shared between devices) ----
  layout: "list" | "grid";
  titleShow: boolean;
  /** Empty = the storefront's translated "Shop the look". */
  titleText: string;
  titleCount: boolean;
  priceShow: boolean;
  priceDisplay: "price" | "compare";
  viewShow: boolean;
  cartShow: boolean;
  /** Empty = translated "Add to cart". */
  cartText: string;
  /** Open a size/quantity picker before adding, instead of adding the first variant. */
  cartPopup: boolean;
  cartPopupText: string;

  // ---- style (per device) ----
  titleSize: number;
  titleWeight: number;
  titleColor: string;
  cardBg: string;
  cardBorder: string;
  cardRadius: number;
  nameSize: number;
  nameWeight: number;
  nameColor: string;
  priceSize: number;
  priceWeight: number;
  priceColor: string;
  cartSize: number;
  cartWeight: number;
  cartRadius: number;
  cartColor: string;
  cartBg: string;
  cartHover: string;
  popupSize: number;
  popupWeight: number;
  popupRadius: number;
  popupColor: string;
  popupBg: string;
  popupHover: string;
};

export type PopupSettings = { desktop: PopupDeviceSettings; mobile: PopupDeviceSettings };

export const POPUP_DEFAULTS: PopupDeviceSettings = {
  layout: "list",
  titleShow: true,
  titleText: "",
  titleCount: true,
  priceShow: true,
  priceDisplay: "price",
  viewShow: true,
  cartShow: true,
  cartText: "",
  cartPopup: false,
  cartPopupText: "",

  titleSize: 12,
  titleWeight: 700,
  titleColor: "#111111",
  cardBg: "#ffffff",
  cardBorder: "#ececec",
  cardRadius: 12,
  nameSize: 14,
  nameWeight: 600,
  nameColor: "#111111",
  priceSize: 13,
  priceWeight: 400,
  priceColor: "#555555",
  cartSize: 12,
  cartWeight: 600,
  cartRadius: 16,
  cartColor: "#ffffff",
  cartBg: "#111111",
  cartHover: "#333333",
  popupSize: 13,
  popupWeight: 600,
  popupRadius: 8,
  popupColor: "#ffffff",
  popupBg: "#111111",
  popupHover: "#333333",
};

/** Keys that are the same on desktop and mobile. */
export const POPUP_SHARED_KEYS = [
  "layout",
  "titleShow",
  "titleText",
  "titleCount",
  "priceShow",
  "priceDisplay",
  "viewShow",
  "cartShow",
  "cartText",
  "cartPopup",
  "cartPopupText",
] as const satisfies readonly (keyof PopupDeviceSettings)[];

export const FONT_WEIGHTS = [400, 500, 600, 700] as const;

const NUMBER_RANGES: Partial<Record<keyof PopupDeviceSettings, [number, number]>> = {
  titleSize: [10, 28],
  nameSize: [10, 28],
  priceSize: [10, 28],
  cartSize: [10, 24],
  popupSize: [10, 24],
  cardRadius: [0, 24],
  cartRadius: [0, 16],
  popupRadius: [0, 24],
};
const WEIGHT_KEYS = ["titleWeight", "nameWeight", "priceWeight", "cartWeight", "popupWeight"];
const TEXT_KEYS = ["titleText", "cartText", "cartPopupText"];
const HEX = /^#[0-9a-f]{6}$/i;

/** Clamp one device's settings to valid values, filling gaps with defaults. */
function sanitizeDevice(raw: unknown): PopupDeviceSettings {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = { ...POPUP_DEFAULTS };
  for (const [key, fallback] of Object.entries(POPUP_DEFAULTS)) {
    const value = input[key];
    if (value === undefined || value === null) continue;
    if (typeof fallback === "boolean") {
      out[key] = value === true || value === "true";
    } else if (typeof fallback === "number") {
      const n = Math.round(Number(value));
      if (!Number.isFinite(n)) continue;
      if (WEIGHT_KEYS.includes(key)) {
        out[key] = (FONT_WEIGHTS as readonly number[]).includes(n) ? n : fallback;
      } else {
        const [min, max] = NUMBER_RANGES[key as keyof PopupDeviceSettings] ?? [0, 100];
        out[key] = Math.min(max, Math.max(min, n));
      }
    } else if (TEXT_KEYS.includes(key)) {
      out[key] = String(value).trim().slice(0, 60);
    } else if (key === "layout") {
      out[key] = value === "grid" ? "grid" : "list";
    } else if (key === "priceDisplay") {
      out[key] = value === "compare" ? "compare" : "price";
    } else if (HEX.test(String(value))) {
      out[key] = String(value).toLowerCase();
    }
  }
  return out as PopupDeviceSettings;
}

/** Validate both devices; shared keys always come from desktop. */
export function sanitizePopupSettings(raw: unknown): PopupSettings {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const desktop = sanitizeDevice(input.desktop);
  const mobile = sanitizeDevice(input.mobile ?? input.desktop);
  for (const key of POPUP_SHARED_KEYS) {
    (mobile as Record<string, unknown>)[key] = desktop[key];
  }
  return { desktop, mobile };
}

export function defaultPopupSettings(): PopupSettings {
  return { desktop: { ...POPUP_DEFAULTS }, mobile: { ...POPUP_DEFAULTS } };
}
