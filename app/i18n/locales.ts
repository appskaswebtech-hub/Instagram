// Every language the app (admin pages, storefront widget, link-in-bio page)
// is translated into, in the order the Settings language picker lists them.
export const SUPPORTED_LOCALES = [
  "en",
  "es",
  "pt-BR",
  "pt-PT",
  "ja",
  "fr",
  "de",
  "it",
  "sv",
  "da",
  "nl",
  "nb",
  "zh-CN",
  "ko",
  "tr",
] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];

// The first five languages keep their strings beside English in the
// translations-*.ts files; the others have one file each in ./extra.
export type BaseLocale = "en" | "de" | "es" | "fr" | "it";

// Each language's own name, as shown in the language picker.
export const LOCALE_LABELS: Record<Locale, string> = {
  en: "English",
  es: "Español",
  "pt-BR": "Português (Brasil)",
  "pt-PT": "Português (Portugal)",
  ja: "日本語",
  fr: "Français",
  de: "Deutsch",
  it: "Italiano",
  sv: "Svenska",
  da: "Dansk",
  nl: "Nederlands",
  nb: "Norsk (bokmål)",
  "zh-CN": "简体中文",
  ko: "한국어",
  tr: "Türkçe",
};

export function isSupportedLocale(code: string): code is Locale {
  return (SUPPORTED_LOCALES as readonly string[]).includes(code);
}

// Shopify locales look like "en", "de-DE", "pt-BR", "zh-CN", "nb" etc.
// Exact matches win; otherwise the language part decides, with Portuguese
// split by region (Brazil vs. the rest), every Chinese variant using
// Simplified Chinese and every Norwegian variant using Bokmål.
export function normalizeLocale(code: string | null | undefined): Locale {
  if (!code) return "en";
  const lower = code.trim().replace("_", "-").toLowerCase();
  const exact = SUPPORTED_LOCALES.find((locale) => locale.toLowerCase() === lower);
  if (exact) return exact;
  const [base, region] = lower.split("-");
  if (base === "pt") return !region || region === "br" ? "pt-BR" : "pt-PT";
  if (base === "zh") return "zh-CN";
  if (base === "no" || base === "nn" || base === "nb") return "nb";
  return isSupportedLocale(base) ? base : "en";
}
