import { DEVICE_SHARED_KEYS, mergeSharedHeading } from "./feed-settings";
import prisma from "./db.server";
import { normalizeSortOrder } from "./feed-order";
export { sortByFeedOrder } from "./feed-order";
import { resolveMediaUrl } from "./uploads.server";

// A shop can have several feeds (display configurations of the same posts).
// Exactly one is the default: theme blocks without a Feed ID show it, and it
// is what older code paths that only know "the shop's feed" read.

export const FEED_LAYOUTS = [
  "grid",
  "slider",
  "marquee",
  "masonry",
  "highlight",
  "coverflow",
  "collage",
  "list",
  "stories",
  "carousel",
  "stacked",
  "split",
  "scattered",
  "shop_grid",
  "shop_slider",
  "floating",
  "reels",
] as const;

// Layouts whose gallery preview shows the Instagram profile row; new feeds
// made from them start with the profile header switched on.
export const PROFILE_LAYOUTS = new Set<string>([
  "slider",
  "highlight",
  "coverflow",
  "stories",
  "carousel",
  "collage",
  "split",
  "scattered",
]);
export type FeedLayout = (typeof FEED_LAYOUTS)[number];

export function normalizeLayout(value: unknown): FeedLayout {
  return FEED_LAYOUTS.includes(value as FeedLayout) ? (value as FeedLayout) : "grid";
}

export const FEED_STATUSES = ["active", "paused"] as const;

export const MEDIA_GALLERY_KIND = "media";

const DEFAULT_ORDER = [{ isDefault: "desc" as const }, { createdAt: "asc" as const }];

/** Feeds shown and edited as feeds; the Media gallery is kept apart. */
const FEEDS_ONLY = { kind: { not: MEDIA_GALLERY_KIND } };

export function listFeeds(shop: string) {
  return prisma.feed.findMany({ where: { shop, ...FEEDS_ONLY }, orderBy: DEFAULT_ORDER });
}

export function getDefaultFeed(shop: string) {
  return prisma.feed.findFirst({ where: { shop, ...FEEDS_ONLY }, orderBy: DEFAULT_ORDER });
}

/** The shop's Media gallery (custom media only, own editor), if created. */
export function getMediaGallery(shop: string) {
  return prisma.feed.findFirst({ where: { shop, kind: MEDIA_GALLERY_KIND } });
}

/** The shop's Media gallery, created (Grid, not the default feed) if needed. */
export async function ensureMediaGallery(shop: string, name: string, title: string) {
  const existing = await getMediaGallery(shop);
  if (existing) return existing;
  return prisma.feed.create({
    data: {
      ...(await sharedSettings(shop)),
      shop,
      kind: MEDIA_GALLERY_KIND,
      name,
      layout: "grid",
      title,
      showTitle: true,
      showProfile: false,
      isDefault: false,
    },
  });
}

/** Backwards-compatible alias: "the shop's feed" means its default feed. */
export const getFeed = getDefaultFeed;

export function getFeedById(shop: string, id: string) {
  return prisma.feed.findFirst({ where: { shop, id } });
}

/**
 * The feed a theme block shows on the storefront: the block's Feed ID, or the
 * default feed when it has none. Either way, a feed whose layout isn't in the
 * shop's plan (e.g. a Basic Slider after moving to Free) is replaced: by the
 * default feed if the plan includes its layout, otherwise by the first active
 * feed the plan includes (desktop and phone layouts). No such feed: the
 * chosen one (the proxy then shows its layout as Grid).
 */
export async function getStorefrontFeed(
  shop: string,
  id: string | null | undefined,
  allowsLayout: (layout: string) => boolean,
) {
  const fits = (feed: { layout: string; mobileSettings: string | null }) =>
    allowsLayout(feed.layout) && allowsLayout(mobileFeedSettings(feed)?.layout ?? feed.layout);
  const requested = id ? await getFeedById(shop, id) : null;
  // The Media gallery is served as chosen (the proxy shows a layout above
  // the plan as Grid).
  if (requested?.kind === MEDIA_GALLERY_KIND) return requested;
  if (requested && fits(requested)) return requested;
  const feeds = await listFeeds(shop);
  const chosen = requested ?? feeds[0] ?? null;
  if (!chosen) return null;
  return feeds.find((feed) => feed.status !== "paused" && fits(feed)) ?? chosen;
}

/**
 * Saves a feed's own order of Instagram posts: computers (postOrder, also
 * Main feed's drag and drop) or phones (mobilePostOrder).
 */
export async function saveFeedPostOrder(
  shop: string,
  feedId: string,
  orderedIds: string[],
  device: "desktop" | "mobile" = "desktop",
) {
  const value = JSON.stringify(orderedIds.slice(0, 2000));
  await prisma.feed.updateMany({
    where: { shop, id: feedId },
    data: device === "mobile" ? { mobilePostOrder: value } : { postOrder: value },
  });
}

/** The feed with this id if it belongs to the shop, otherwise the default. */
export async function getFeedByIdOrDefault(shop: string, id: string | null | undefined) {
  if (id) {
    const feed = await getFeedById(shop, id);
    if (feed) return feed;
  }
  return getDefaultFeed(shop);
}

export interface FeedInput {
  postsToShow: string;
  layout: string;
  title: string;
  showProfile?: boolean;
  postSpacing: string;
  aspectRatio: string;
  postFit: string;
  postShape: string;
  cornerRadius: number;
  postSize: string;
  rowsDesktop: number;
  colsDesktop: number;
  rowsMobile: number;
  colsMobile: number;
}

/** Heading, spacing and look settings edited in the feed builder. */
export interface FeedEditorInput {
  postsLimit: number;
  showCounts: boolean;
  showCaption: boolean;
  showTitle: boolean;
  titleSize: number | null;
  titleWeight: string;
  titleColor: string;
  titleAlign: string;
  showSubtitle: boolean;
  subtitle: string;
  subtitleSize: number | null;
  subtitleColor: string;
  headingGap: number;
  postGap: number | null;
  paddingTop: number;
  paddingBottom: number;
  storiesColsDesktop: number;
  storiesColsMobile: number;
  background: string;
  bgColor: string;
  profileAvatar: boolean;
  profileName: boolean;
  profileFollow: boolean;
  profileFollowers: boolean;
  profilePosts: boolean;
  videoPlay: string;
  overlayLogo: boolean;
  overlayContent: boolean;
  customCss: string;
  /** "Sort posts": custom, newest, oldest, most_liked, most_commented. */
  sortOrder: string;
  /** Auto scroll layout: slow, normal or fast. */
  marqueeSpeed: string;
  /** Auto scroll layout: "left" (right to left) or "right". */
  marqueeDirection: string;
  /** Auto scroll layout: the pause/play button in the corner. */
  marqueePauseButton: boolean;
}

export const MAX_FEED_POSTS = 400;
export const TITLE_WEIGHTS = ["normal", "medium", "semibold", "bold"] as const;
export const TEXT_ALIGNS = ["left", "center", "right"] as const;
export const BACKGROUNDS = ["frame", "transparent", "color"] as const;
export const VIDEO_PLAY = ["none", "visible", "hover"] as const;
export const MARQUEE_SPEEDS = ["slow", "normal", "fast"] as const;
export const MARQUEE_DIRECTIONS = ["left", "right"] as const;
/** Pixel gap for the older named spacing presets (feeds saved before postGap). */
export const SPACING_PX: Record<string, number> = { none: 0, small: 8, medium: 16, large: 24 };

// Shop-wide preferences stored on every feed row (they predate multi-feed).
// Copied onto new feeds so a new feed behaves like the shop's others.
const SHARED_SETTING_FIELDS = [
  "showLoadingAnimation",
  "linkToOriginalPost",
  "showSliderPreviews",
  "autoShowNewPosts",
  "onPostClick",
  "language",
  "mediaSource",
] as const;

async function sharedSettings(shop: string) {
  const existing = await getDefaultFeed(shop);
  if (!existing) return {};
  return Object.fromEntries(SHARED_SETTING_FIELDS.map((key) => [key, existing[key]]));
}

/**
 * Creates the shop's first feed (default, Grid) when it has none. Called
 * right after Instagram is connected so the posts show without setup.
 */
export async function ensureDefaultFeed(shop: string) {
  if ((await prisma.feed.count({ where: { shop, ...FEEDS_ONLY } })) > 0) return null;
  return createFeed(shop, { name: "Main feed", layout: "grid" });
}

export async function createFeed(
  shop: string,
  data: { name: string; layout: string } & Partial<FeedInput>,
) {
  const hasDefault = (await prisma.feed.count({ where: { shop, isDefault: true, ...FEEDS_ONLY } })) > 0;
  return prisma.feed.create({
    data: {
      ...(await sharedSettings(shop)),
      ...data,
      layout: normalizeLayout(data.layout),
      showProfile: data.showProfile ?? PROFILE_LAYOUTS.has(normalizeLayout(data.layout)),
      // Layouts created without a heading start with "Show custom text" off.
      ...(data.title !== undefined ? { showTitle: Boolean(data.title) } : {}),
      shop,
      isDefault: !hasDefault,
    },
  });
}

/**
 * Saves layout/appearance settings. With a feedId, updates that feed (if it
 * belongs to the shop). Without one, updates the default feed, creating it on
 * first save, which is how single-feed shops have always worked.
 */
export async function saveFeed(shop: string, input: FeedInput, feedId?: string | null) {
  const data = { ...input, layout: normalizeLayout(input.layout) };
  const target = await getFeedByIdOrDefault(shop, feedId);
  if (target) {
    return prisma.feed.update({ where: { id: target.id }, data });
  }
  return createFeed(shop, { name: "Main feed", ...data });
}

export async function updateFeedMeta(
  shop: string,
  id: string,
  data: { name?: string; status?: string },
) {
  const update: { name?: string; status?: string } = {};
  if (data.name !== undefined) update.name = data.name.trim().slice(0, 120) || "Untitled feed";
  if (data.status !== undefined) {
    update.status = (FEED_STATUSES as readonly string[]).includes(data.status)
      ? data.status
      : "active";
  }
  await prisma.feed.updateMany({ where: { shop, id }, data: update });
}

export async function setDefaultFeed(shop: string, id: string) {
  const feed = await getFeedById(shop, id);
  // The Media gallery is never the default feed.
  if (!feed || feed.kind === MEDIA_GALLERY_KIND) return;
  await prisma.$transaction([
    prisma.feed.updateMany({ where: { shop }, data: { isDefault: false } }),
    prisma.feed.update({ where: { id }, data: { isDefault: true } }),
  ]);
}

export async function duplicateFeed(shop: string, id: string, copySuffix = "(copy)") {
  const feed = await getFeedById(shop, id);
  if (!feed) return null;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { id: _id, createdAt: _c, updatedAt: _u, isDefault: _d, ...rest } = feed;
  return prisma.feed.create({
    data: { ...rest, name: `${feed.name} ${copySuffix}`.slice(0, 120), isDefault: false },
  });
}

/** Deletes a feed. If it was the default, the oldest remaining feed takes over. */
export async function deleteFeed(shop: string, id: string) {
  const feed = await getFeedById(shop, id);
  if (!feed) return;
  await prisma.feed.delete({ where: { id: feed.id } });
  if (feed.isDefault) {
    const next = await prisma.feed.findFirst({
      where: { shop, ...FEEDS_ONLY },
      orderBy: { createdAt: "asc" },
    });
    if (next) {
      await prisma.feed.update({ where: { id: next.id }, data: { isDefault: true } });
    }
  }
}

export interface FeedDesignSettingsInput {
  showLoadingAnimation: boolean;
  linkToOriginalPost: boolean;
  showSliderPreviews: boolean;
  autoShowNewPosts: boolean;
  onPostClick: string;
  language: string;
  /** "Show in your storefront": both, instagram or custom. */
  mediaSource: string;
}

/** Shop-wide settings (Settings page) apply to every feed of the shop. */
export async function saveFeedDesignSettings(
  shop: string,
  input: FeedDesignSettingsInput,
) {
  const { count } = await prisma.feed.updateMany({ where: { shop }, data: input });
  if (count === 0) {
    return createFeed(shop, { name: "Main feed", layout: "grid", ...input });
  }
  return getDefaultFeed(shop);
}

/**
 * A few of the shop's own post images for layout previews (dashboard, feeds
 * list, layout gallery). Videos without a thumbnail are skipped.
 */
export async function getPreviewImages(shop: string, take = 8): Promise<string[]> {
  const posts = await prisma.instagramPost.findMany({
    where: { shop, hidden: false },
    orderBy: [{ pinned: "desc" }, { position: "asc" }],
    take: take * 2,
    select: { mediaType: true, mediaUrl: true, thumbnailUrl: true },
  });
  return posts
    .map((post) =>
      post.thumbnailUrl
        ? resolveMediaUrl(post.thumbnailUrl)
        : post.mediaType === "VIDEO"
          ? null
          : resolveMediaUrl(post.mediaUrl),
    )
    .filter((url): url is string => Boolean(url))
    .slice(0, take);
}

const ON_POST_CLICK = ["popup", "redirect"] as const;
const SPACINGS = ["none", "small", "medium", "large"] as const;
const SIZES = ["small", "medium", "large", "xlarge"] as const;
const RATIOS = ["1:1", "3:4", "4:5", "9:16", "1:2", "1:3", "1:4"] as const;

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}
function clampInt(value: unknown, min: number, max: number, fallback: number) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function hexColor(value: unknown, fallback = "") {
  const text = String(value ?? "").trim();
  return /^#[0-9a-f]{6}$/i.test(text) ? text.toLowerCase() : fallback;
}
function optionalInt(value: unknown, min: number, max: number) {
  if (value === null || value === undefined || value === "") return null;
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null;
}

export interface FeedBuilderInput extends FeedInput, Partial<FeedEditorInput> {
  name: string;
  status: string;
  onPostClick: string;
  /** Phone values of the same settings (see DEVICE_SHARED_KEYS). */
  mobileSettings?: Partial<FeedBuilderInput> | null;
}

export { DEVICE_SHARED_KEYS };

function withoutSharedKeys<T extends Record<string, unknown>>(values: T) {
  const copy: Record<string, unknown> = { ...values };
  for (const key of DEVICE_SHARED_KEYS) delete copy[key];
  return copy as Partial<T>;
}

/**
 * The feed with its heading (title/subtitle text and switches) shared by both
 * devices: feeds saved before the heading was shared may still have it set
 * on one device only (see mergeSharedHeading).
 */
export function withSharedHeading<F extends { mobileSettings: string | null; title: string | null; showTitle: boolean; subtitle: string | null; showSubtitle: boolean }>(feed: F): F {
  let mobile: Record<string, unknown> | null = null;
  try {
    mobile = feed.mobileSettings ? (JSON.parse(feed.mobileSettings) as Record<string, unknown>) : null;
  } catch {
    mobile = null;
  }
  return { ...feed, ...mergeSharedHeading(feed, mobile as Parameters<typeof mergeSharedHeading>[1]) };
}

/**
 * The feed's phone settings as a complete, validated settings object, or
 * null when the feed has none (phones then use the desktop settings).
 */
export function mobileFeedSettings<F extends { mobileSettings: string | null }>(feed: F): F | null {
  if (!feed.mobileSettings) return null;
  try {
    const parsed = JSON.parse(feed.mobileSettings) as Partial<FeedBuilderInput>;
    const clean = withoutSharedKeys(sanitizeBuilderFields({ ...(feed as object), ...parsed } as Partial<FeedBuilderInput>));
    return { ...feed, ...clean };
  } catch {
    return null;
  }
}

/** The layout phones show (their own, else the desktop one). */
export function phoneLayout<F extends { layout: string; mobileSettings: string | null }>(feed: F): string {
  return mobileFeedSettings(feed)?.layout ?? feed.layout;
}

/** Validated values of every look setting the builder edits. */
function sanitizeBuilderFields(raw: Partial<FeedBuilderInput>) {
  return {
      layout: normalizeLayout(raw.layout),
      title: String(raw.title ?? "").slice(0, 200),
      showProfile: raw.showProfile === true,
      postsToShow: pick(raw.postsToShow, ["own_posts", "reels"] as const, "own_posts"),
      onPostClick: pick(raw.onPostClick, ON_POST_CLICK, "popup"),
      postSpacing: pick(raw.postSpacing, SPACINGS, "small"),
      postSize: pick(raw.postSize, SIZES, "medium"),
      aspectRatio: pick(raw.aspectRatio, RATIOS, "3:4"),
      postFit: pick(raw.postFit, ["cover", "contain"] as const, "cover"),
      postShape: pick(raw.postShape, ["rectangle", "circle"] as const, "rectangle"),
      cornerRadius: clampInt(raw.cornerRadius, 0, 50, 0),
      colsDesktop: clampInt(raw.colsDesktop, 1, 8, 4),
      rowsDesktop: clampInt(raw.rowsDesktop, 1, 10, 2),
      colsMobile: clampInt(raw.colsMobile, 1, 4, 2),
      rowsMobile: clampInt(raw.rowsMobile, 1, 10, 2),
      postsLimit: clampInt(raw.postsLimit, 1, MAX_FEED_POSTS, MAX_FEED_POSTS),
      showCounts: raw.showCounts === true,
      showCaption: raw.showCaption === true,
      showTitle: raw.showTitle !== false,
      titleSize: optionalInt(raw.titleSize, 10, 60),
      titleWeight: pick(raw.titleWeight, TITLE_WEIGHTS, "bold"),
      titleColor: hexColor(raw.titleColor),
      titleAlign: pick(raw.titleAlign, TEXT_ALIGNS, "center"),
      showSubtitle: raw.showSubtitle === true,
      subtitle: String(raw.subtitle ?? "").slice(0, 500),
      subtitleSize: optionalInt(raw.subtitleSize, 10, 40),
      subtitleColor: hexColor(raw.subtitleColor),
      headingGap: clampInt(raw.headingGap, 0, 80, 12),
      postGap: optionalInt(raw.postGap, 0, 60),
      paddingTop: clampInt(raw.paddingTop, 0, 120, 28),
      paddingBottom: clampInt(raw.paddingBottom, 0, 120, 28),
      storiesColsDesktop: clampInt(raw.storiesColsDesktop, 3, 12, 6),
      storiesColsMobile: clampInt(raw.storiesColsMobile, 3, 8, 5),
      background: pick(raw.background, BACKGROUNDS, "transparent"),
      bgColor: hexColor(raw.bgColor, "#ffffff"),
      profileAvatar: raw.profileAvatar !== false,
      profileName: raw.profileName !== false,
      profileFollow: raw.profileFollow !== false,
      profileFollowers: raw.profileFollowers !== false,
      profilePosts: raw.profilePosts !== false,
      videoPlay: pick(raw.videoPlay, VIDEO_PLAY, "hover"),
      overlayLogo: raw.overlayLogo !== false,
      overlayContent: raw.overlayContent === true,
      customCss: String(raw.customCss ?? "").slice(0, 20000),
      sortOrder: normalizeSortOrder(raw.sortOrder),
      marqueeSpeed: pick(raw.marqueeSpeed, MARQUEE_SPEEDS, "normal"),
      marqueeDirection: pick(raw.marqueeDirection, MARQUEE_DIRECTIONS, "left"),
      marqueePauseButton: raw.marqueePauseButton !== false,
  };
}

/** Saves everything the feed builder edits, validating every field. */
export async function saveFeedBuilder(
  shop: string,
  id: string,
  raw: Partial<FeedBuilderInput>,
  /** Keys the plan doesn't allow changing: their stored values are kept. */
  lockedKeys: readonly string[] = [],
) {
  const feed = await getFeedById(shop, id);
  if (!feed) return null;
  const desktop = sanitizeBuilderFields(raw);
  // Phone settings: the desktop values with the phone changes on top.
  const mobile =
    raw.mobileSettings && typeof raw.mobileSettings === "object"
      ? withoutSharedKeys(sanitizeBuilderFields({ ...raw, ...raw.mobileSettings }))
      : null;
  if (lockedKeys.length) {
    const storedMobile = mobileFeedSettings(feed) ?? feed;
    const d = desktop as Record<string, unknown>;
    const m = mobile as Record<string, unknown> | null;
    for (const key of lockedKeys) {
      if (key in d) d[key] = (feed as Record<string, unknown>)[key];
      if (m && key in m) m[key] = (storedMobile as Record<string, unknown>)[key];
    }
  }
  return prisma.feed.update({
    where: { id: feed.id },
    data: {
      name: String(raw.name ?? feed.name).trim().slice(0, 120) || feed.name,
      status: pick(raw.status, FEED_STATUSES, "active"),
      ...desktop,
      mobileSettings: mobile ? JSON.stringify(mobile) : feed.mobileSettings,
    },
  });
}
