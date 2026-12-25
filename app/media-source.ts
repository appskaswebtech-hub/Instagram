// Client-safe: "Show in your storefront" (Settings page), shop-wide.

export const MEDIA_SOURCES = ["both", "instagram", "custom"] as const;
export type MediaSource = (typeof MEDIA_SOURCES)[number];

export function normalizeMediaSource(value: unknown): MediaSource {
  return (MEDIA_SOURCES as readonly string[]).includes(String(value)) ? (value as MediaSource) : "both";
}

/**
 * Which posts a feed shows. The chosen source falls back to the other one
 * when it has nothing to show, so the feed is never empty: e.g. "Custom
 * media" with no uploads yet shows the Instagram posts.
 */
export function effectiveMediaSource(
  value: unknown,
  hasCustom: boolean,
  hasInstagram: boolean,
): { custom: boolean; instagram: boolean } {
  const source = normalizeMediaSource(value);
  if (source === "custom") return hasCustom ? { custom: true, instagram: false } : { custom: false, instagram: true };
  if (source === "instagram") return hasInstagram ? { custom: false, instagram: true } : { custom: true, instagram: false };
  return { custom: true, instagram: true };
}

/**
 * What an Instagram feed's editor and admin previews show: its Instagram
 * posts, plus the custom media only when Settings says "Both". With
 * "Custom media only" the storefront shows the Media gallery instead (see
 * proxy.posts), so the Instagram feed keeps showing Instagram posts here.
 * No Instagram posts at all: the custom media, so it's never empty.
 */
export function instagramFeedSource(
  value: unknown,
  hasCustom: boolean,
  hasInstagram: boolean,
): { custom: boolean; instagram: boolean } {
  if (!hasInstagram) return { custom: hasCustom, instagram: false };
  return { custom: normalizeMediaSource(value) === "both", instagram: true };
}
