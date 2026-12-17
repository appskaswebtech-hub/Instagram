// Settings for "Show posts on product pages": the theme block that shows the
// posts tagged with the product being viewed. Client-safe.
//
// Stored per shop as { desktop, mobile }. Content keys are shared between
// devices; every style/size key can differ.

export type ProductPageDeviceSettings = {
  // ---- content (shared) ----
  enabled: boolean;
  /** When the product has no tagged posts: hide the block or show the latest posts. */
  fallback: "hide" | "latest";
  headingShow: boolean;
  /** Empty = the storefront's translated "Follow us on Instagram". */
  headingText: string;
  subheadingShow: boolean;
  subheadingText: string;
  layout: "slider" | "grid";
  postsLimit: number;
  videoPlay: "none" | "visible" | "hover";
  onPostClick: "popup" | "redirect" | "none";
  showCaption: boolean;
  sliderNav: "both" | "dots" | "arrows" | "none";
  autoSlide: boolean;
  autoSlideSeconds: number;

  // ---- style (per device) ----
  paddingTop: number;
  paddingBottom: number;
  background: "transparent" | "color";
  bgColor: string;
  headingGap: number;
  headingSize: number;
  headingWeight: number;
  headingAlign: "left" | "center" | "right";
  headingColor: string;
  subheadingSize: number;
  subheadingWeight: number;
  subheadingAlign: "left" | "center" | "right";
  subheadingColor: string;
  cols: number;
  rows: number;
  postGap: number;
  radius: number;
};

export type ProductPageSettings = { desktop: ProductPageDeviceSettings; mobile: ProductPageDeviceSettings };

const BASE: ProductPageDeviceSettings = {
  enabled: true,
  fallback: "hide",
  headingShow: true,
  headingText: "",
  subheadingShow: false,
  subheadingText: "",
  layout: "slider",
  postsLimit: 12,
  videoPlay: "none",
  onPostClick: "popup",
  showCaption: false,
  sliderNav: "both",
  autoSlide: false,
  autoSlideSeconds: 4,

  paddingTop: 24,
  paddingBottom: 24,
  background: "transparent",
  bgColor: "#ffffff",
  headingGap: 16,
  headingSize: 20,
  headingWeight: 700,
  headingAlign: "center",
  headingColor: "#000000",
  subheadingSize: 14,
  subheadingWeight: 400,
  subheadingAlign: "center",
  subheadingColor: "#555555",
  cols: 4,
  rows: 2,
  postGap: 8,
  radius: 0,
};

export const PRODUCT_PAGE_DEFAULTS: Record<"desktop" | "mobile", ProductPageDeviceSettings> = {
  desktop: BASE,
  mobile: { ...BASE, cols: 2, headingSize: 18, paddingTop: 16, paddingBottom: 16 },
};

export const PRODUCT_PAGE_SHARED_KEYS = [
  "enabled",
  "fallback",
  "headingShow",
  "headingText",
  "subheadingShow",
  "subheadingText",
  "layout",
  "postsLimit",
  "videoPlay",
  "onPostClick",
  "showCaption",
  "sliderNav",
  "autoSlide",
  "autoSlideSeconds",
] as const satisfies readonly (keyof ProductPageDeviceSettings)[];

export const TEXT_MAX = 65;

const RANGES: Partial<Record<keyof ProductPageDeviceSettings, [number, number]>> = {
  postsLimit: [1, 24],
  autoSlideSeconds: [2, 10],
  paddingTop: [0, 80],
  paddingBottom: [0, 80],
  headingGap: [0, 60],
  headingSize: [12, 40],
  subheadingSize: [10, 28],
  cols: [1, 6],
  rows: [1, 4],
  postGap: [0, 40],
  radius: [0, 40],
};
const CHOICES: Partial<Record<keyof ProductPageDeviceSettings, readonly string[]>> = {
  fallback: ["hide", "latest"],
  layout: ["slider", "grid"],
  videoPlay: ["none", "visible", "hover"],
  onPostClick: ["popup", "redirect", "none"],
  sliderNav: ["both", "dots", "arrows", "none"],
  background: ["transparent", "color"],
  headingAlign: ["left", "center", "right"],
  subheadingAlign: ["left", "center", "right"],
};
const WEIGHTS = [400, 500, 600, 700];
const HEX = /^#[0-9a-f]{6}$/i;

function sanitizeDevice(raw: unknown, defaults: ProductPageDeviceSettings): ProductPageDeviceSettings {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = { ...defaults };
  for (const [key, fallback] of Object.entries(defaults)) {
    const value = input[key];
    if (value === undefined || value === null) continue;
    const k = key as keyof ProductPageDeviceSettings;
    if (typeof fallback === "boolean") {
      out[key] = value === true || value === "true";
    } else if (typeof fallback === "number") {
      const n = Math.round(Number(value));
      if (!Number.isFinite(n)) continue;
      if (key.endsWith("Weight")) out[key] = WEIGHTS.includes(n) ? n : fallback;
      else {
        const [min, max] = RANGES[k] ?? [0, 100];
        out[key] = Math.min(max, Math.max(min, n));
      }
    } else if (CHOICES[k]) {
      if (CHOICES[k]!.includes(String(value))) out[key] = String(value);
    } else if (key.endsWith("Text")) {
      out[key] = String(value).trim().slice(0, TEXT_MAX);
    } else if (HEX.test(String(value))) {
      out[key] = String(value).toLowerCase();
    }
  }
  return out as ProductPageDeviceSettings;
}

export function sanitizeProductPageSettings(raw: unknown): ProductPageSettings {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const desktop = sanitizeDevice(input.desktop, PRODUCT_PAGE_DEFAULTS.desktop);
  const mobile = sanitizeDevice(input.mobile, PRODUCT_PAGE_DEFAULTS.mobile);
  for (const key of PRODUCT_PAGE_SHARED_KEYS) {
    (mobile as Record<string, unknown>)[key] = desktop[key];
  }
  return { desktop, mobile };
}

export function defaultProductPageSettings(): ProductPageSettings {
  return { desktop: { ...PRODUCT_PAGE_DEFAULTS.desktop }, mobile: { ...PRODUCT_PAGE_DEFAULTS.mobile } };
}

const WEIGHT_NAMES: Record<number, string> = { 400: "normal", 500: "medium", 600: "semibold", 700: "bold" };

/**
 * One device's settings as the storefront widget's feed object (the same
 * shape /apps/instafeed/posts returns), so instafeed.js renders it unchanged.
 */
export function productPageFeed(s: ProductPageDeviceSettings, mobileCols?: number, mobileRows?: number) {
  return {
    layout: s.layout,
    postsLimit: s.postsLimit,
    onPostClick: s.onPostClick,
    showCaption: s.showCaption,
    videoPlay: s.videoPlay,
    sliderNav: s.sliderNav,
    autoSlide: s.autoSlide,
    autoSlideSeconds: s.autoSlideSeconds,
    showProfile: false,
    showCounts: false,
    showTitle: s.headingShow,
    title: s.headingText,
    titleSize: s.headingSize,
    titleWeight: WEIGHT_NAMES[s.headingWeight] ?? "bold",
    titleAlign: s.headingAlign,
    titleColor: s.headingColor,
    showSubtitle: s.subheadingShow,
    subtitle: s.subheadingText,
    subtitleSize: s.subheadingSize,
    subtitleWeight: s.subheadingWeight,
    subtitleAlign: s.subheadingAlign,
    subtitleColor: s.subheadingColor,
    headingGap: s.headingGap,
    paddingTop: s.paddingTop,
    paddingBottom: s.paddingBottom,
    background: s.background,
    bgColor: s.bgColor,
    colsDesktop: s.cols,
    rowsDesktop: s.rows,
    colsMobile: mobileCols ?? s.cols,
    rowsMobile: mobileRows ?? s.rows,
    postGap: s.postGap,
    cornerRadius: s.radius,
    postShape: "square",
    aspectRatio: "1:1",
    postFit: "cover",
    overlayLogo: true,
    overlayContent: false,
  };
}
