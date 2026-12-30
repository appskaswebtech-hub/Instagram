import { useEffect, useMemo, useRef, useState } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { redirect, useFetcher, useLoaderData, useNavigate } from "react-router";
import { SaveBar, useAppBridge } from "@shopify/app-bridge-react";
import prisma from "../db.server";
import { authenticate } from "../shopify.server";
import {
  getFeedById,
  saveFeedBuilder,
  saveFeedPostOrder,
  setDefaultFeed,
  type FeedBuilderInput,
} from "../feed.server";
import type { FeedEditorInput } from "../feed.server";
import { DEVICE_SHARED_KEYS, mergeSharedHeading } from "../feed-settings";
import {
  getAllInstagramPosts,
  ensureFreshInstagramMedia,
  refreshInstagramProfile,
  getInstagramStories,
  setInstagramPostHidden,
  setInstagramPostPinned,
} from "../instagram.server";
import {
  getCustomMedia,
  setCustomMediaHidden,
  setCustomMediaPinned,
} from "../custom-media.server";
import { getCachedPlanHandle, getPostLimitForPlan } from "../plan-limits.server";
import { ADVANCED_KEYS, canUseAdvancedSettings, canUseLayout, isComingSoon, layoutPlan, normalizePlan } from "../plans";
import PlanBadge from "../components/PlanBadge";
import UpgradeModal, { type UpgradePrompt } from "../components/UpgradeModal";
import {
  addCollectionTag,
  addProductTag,
  canUseProductTagging,
  getProductTagsForPosts,
  removeProductTag,
  type CollectionSearchResult,
  type ProductSearchResult,
} from "../product-tags.server";
import { resolveMediaUrl } from "../uploads.server";
import { getYouTubeThumbnailUrl } from "../youtube";
import { SORT_ORDERS, sortByFeedOrder, sortPostsBy } from "../feed-order";
import { instagramFeedSource } from "../media-source";
import { getDictionary, resolveLocale } from "../i18n/resolve.server";
import { interpolate } from "../i18n/format";
import FeedPreview, { postGapPx, postsNeeded, type Device, type PreviewPost } from "../components/FeedPreview";
import LayoutPreview, { type PreviewProfile } from "../components/LayoutPreview";
import ProductTagger, { type ProductTaggerDictionary } from "../components/ProductTagger";
import styles from "../styles/feed-builder.module.css";
import builderStyles from "../styles/feed-builder.module.css?inline";

const THEME_APP_BLOCK_HANDLE = "instagram_feed";
const THEME_APP_EMBED_HANDLE = "instagram_embed";
const LAYOUTS = [
  "grid",
  "slider",
  "marquee",
  "highlight",
  "coverflow",
  "masonry",
  "stories",
  "carousel",
  "stacked",
  "collage",
  "split",
  "scattered",
  "list",
  "shop_grid",
  "shop_slider",
  "floating",
  "reels",
];
const MAX_FEED_POSTS = 400;
const TITLE_WEIGHTS = ["normal", "medium", "semibold", "bold"] as const;
const ALIGNS = ["left", "center", "right"] as const;
// Choosing a layout applies its default heading, like the layout gallery:
// these show the Instagram profile row, the others the "Follow us" title.
const PROFILE_HEADING_LAYOUTS = new Set([
  "slider",
  "masonry",
  "highlight",
  "coverflow",
  "stories",
  "carousel",
  "collage",
  "split",
  "scattered",
]);
const PAGE_TEMPLATES = [
  ["index", "pageHome"],
  ["product", "pageProduct"],
  ["collection", "pageCollection"],
] as const;
const RATIOS: { value: string; key: string }[] = [
  { value: "1:1", key: "ratioSquare" },
  { value: "4:5", key: "ratioPortrait" },
  { value: "3:4", key: "ratioClassic" },
  { value: "9:16", key: "ratioVertical" },
];

type Step = "media" | "setup" | "publish";

// Layouts the Media gallery doesn't offer (they need Instagram data).
const MEDIA_HIDDEN_LAYOUTS = new Set(["stories"]);

type BuilderSettings = FeedEditorInput & Pick<
  FeedBuilderInput,
  | "name"
  | "status"
  | "layout"
  | "title"
  | "showProfile"
  | "postsToShow"
  | "onPostClick"
  | "postSpacing"
  | "postSize"
  | "aspectRatio"
  | "postFit"
  | "postShape"
  | "cornerRadius"
  | "colsDesktop"
  | "rowsDesktop"
  | "colsMobile"
  | "rowsMobile"
>;

type StoredFeed = Omit<BuilderSettings, "title" | "subtitle" | "customCss"> & {
  mobileSettings: string | null;
  title: string | null;
  subtitle: string | null;
  customCss: string | null;
};

/** One full set of settings per device; see DEVICE_SHARED_KEYS. */
type DeviceSettings = { desktop: BuilderSettings; mobile: BuilderSettings };

function toDeviceSettings(feed: StoredFeed): DeviceSettings {
  let desktop = toSettings(feed);
  let mobile = desktop;
  if (feed.mobileSettings) {
    try {
      const saved = JSON.parse(feed.mobileSettings) as Partial<BuilderSettings>;
      mobile = { ...desktop, ...saved };
      // The heading is shared now; older feeds may have it on one device only.
      desktop = { ...desktop, ...mergeSharedHeading(desktop, saved) };
    } catch {
      // Unreadable: phones use the desktop settings.
    }
  }
  return { desktop, mobile: copyShared(desktop, mobile) };
}

/** `target` with the device-independent settings taken from `source`. */
function copyShared(source: BuilderSettings, target: BuilderSettings): BuilderSettings {
  const next = { ...target } as Record<string, unknown>;
  for (const key of DEVICE_SHARED_KEYS) next[key] = source[key as keyof BuilderSettings];
  return next as unknown as BuilderSettings;
}

function toSettings(feed: StoredFeed): BuilderSettings {
  return {
    name: feed.name,
    status: feed.status,
    layout: feed.layout,
    title: feed.title ?? "",
    showProfile: feed.showProfile ?? false,
    postsToShow: feed.postsToShow,
    onPostClick: feed.onPostClick,
    postSpacing: feed.postSpacing,
    postSize: feed.postSize,
    aspectRatio: feed.aspectRatio,
    postFit: feed.postFit,
    postShape: feed.postShape,
    cornerRadius: feed.cornerRadius,
    colsDesktop: feed.colsDesktop,
    rowsDesktop: feed.rowsDesktop,
    colsMobile: feed.colsMobile,
    rowsMobile: feed.rowsMobile,
    postsLimit: feed.postsLimit,
    showCounts: feed.showCounts,
    showCaption: feed.showCaption,
    showTitle: feed.showTitle,
    titleSize: feed.titleSize,
    titleWeight: feed.titleWeight,
    titleColor: feed.titleColor,
    titleAlign: feed.titleAlign,
    showSubtitle: feed.showSubtitle,
    subtitle: feed.subtitle ?? "",
    subtitleSize: feed.subtitleSize,
    subtitleColor: feed.subtitleColor,
    headingGap: feed.headingGap,
    postGap: feed.postGap,
    paddingTop: feed.paddingTop,
    paddingBottom: feed.paddingBottom,
    storiesColsDesktop: feed.storiesColsDesktop,
    storiesColsMobile: feed.storiesColsMobile,
    background: feed.background,
    bgColor: feed.bgColor,
    profileAvatar: feed.profileAvatar,
    profileName: feed.profileName,
    profileFollow: feed.profileFollow,
    profileFollowers: feed.profileFollowers,
    profilePosts: feed.profilePosts,
    videoPlay: feed.videoPlay,
    overlayLogo: feed.overlayLogo,
    overlayContent: feed.overlayContent,
    customCss: feed.customCss ?? "",
    sortOrder: feed.sortOrder ?? "custom",
    marqueeSpeed: feed.marqueeSpeed ?? "normal",
    marqueeDirection: feed.marqueeDirection ?? "left",
    marqueePauseButton: feed.marqueePauseButton ?? true,
  };
}

const byPinnedThenPosition = <T extends { pinned: boolean; position: number }>(a: T, b: T) =>
  Number(b.pinned) - Number(a.pinned) || a.position - b.position;

export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;
  const feed = await getFeedById(shop, String(params.id));
  if (!feed) {
    const url = new URL(request.url);
    throw redirect(`/app/feeds${url.search}`);
  }

  const locale = await resolveLocale(shop, request);
  const [account, firstIgPosts, customMedia, planHandle, stories] = await Promise.all([
    refreshInstagramProfile(shop),
    getAllInstagramPosts(shop),
    getCustomMedia(shop),
    getCachedPlanHandle(shop),
    getInstagramStories(shop),
  ]);

  const igPosts =
    account && (await ensureFreshInstagramMedia(shop, firstIgPosts))
      ? await getAllInstagramPosts(shop)
      : firstIgPosts;

  // Same order as the storefront (proxy.posts): uploaded media, then
  // Instagram posts, pinned first.
  const custom = [...customMedia].sort(byPinnedThenPosition).map((item) => {
    const isVideo = item.mediaType === "video";
    const youtubeThumb = isVideo ? getYouTubeThumbnailUrl(item.url) : null;
    return {
      key: `custom-${item.id}`,
      kind: "custom" as const,
      id: item.id,
      thumb: isVideo ? youtubeThumb : resolveMediaUrl(item.url),
      isVideo,
      caption: item.caption,
      hidden: item.hidden,
      pinned: item.pinned,
      likeCount: null as number | null,
      commentsCount: null as number | null,
      time: item.createdAt.getTime(),
    };
  });
  // The Media gallery (own editor, from the Media library) shows only the
  // custom media, in its own drag order.
  const isMediaGallery = feed.kind === "media";
  // This feed's own drag order (computers), else the shared one; phones
  // have their own (mobileOrder) once dragged on the Mobile tab.
  const igSorted = isMediaGallery ? [] : [...igPosts].sort(byPinnedThenPosition);
  const customKey = (item: (typeof custom)[number]) => item.key;
  const mobileOrder = isMediaGallery
    ? sortByFeedOrder(custom, feed.mobilePostOrder ?? feed.postOrder, customKey).map((item) => item.key)
    : sortByFeedOrder(igSorted, feed.mobilePostOrder ?? feed.postOrder).map((post) => post.id);
  const orderedCustom = isMediaGallery ? sortByFeedOrder(custom, feed.postOrder, customKey) : custom;
  const instagram = sortByFeedOrder(igSorted, feed.postOrder).map((post) => ({
    key: post.id,
    kind: "instagram" as const,
    id: post.id,
    thumb: post.thumbnailUrl
      ? resolveMediaUrl(post.thumbnailUrl)
      : post.mediaType === "VIDEO"
        ? null
        : resolveMediaUrl(post.mediaUrl),
    isVideo: post.mediaType === "VIDEO",
    caption: post.caption,
    hidden: post.hidden,
    pinned: post.pinned,
    likeCount: post.likeCount,
    commentsCount: post.commentsCount,
    time: new Date(post.timestamp).getTime(),
  }));
  const media = [...orderedCustom, ...instagram].sort((a, b) => Number(b.pinned) - Number(a.pinned));
  const tags = await getProductTagsForPosts(shop, media.map((item) => item.key));

  // Profile shown by the preview's header, like the storefront.
  const tl = getDictionary(locale, "layouts");
  const count = (value: number | null | undefined, word: string, sample: string) =>
    value === null || value === undefined
      ? sample
      : `${new Intl.NumberFormat(locale).format(value)} ${word}`;
  const profile: PreviewProfile = {
    name: account?.username ?? "yourstore",
    avatar: account?.profilePictureUrl ? resolveMediaUrl(account.profilePictureUrl) : null,
    followers: count(account?.followersCount, tl.followersWord, tl.sampleFollowers),
    posts: count(account?.mediaCount, tl.postsWord, tl.samplePosts),
    follow: tl.follow,
    title: tl.defaultTitle,
  };

  // eslint-disable-next-line no-undef
  const apiKey = process.env.SHOPIFY_API_KEY || "";
  const editorBase = `https://${shop}/admin/themes/current/editor`;

  return {
    shop,
    feed: { id: feed.id, isDefault: feed.isDefault, ...toSettings(feed), mobileSettings: feed.mobileSettings },
    justCreated: new URL(request.url).searchParams.get("created") === "1",
    instagramConnected: Boolean(account),
    canTagProducts: canUseProductTagging(planHandle),
    postLimit: getPostLimitForPlan(planHandle),
    plan: normalizePlan(planHandle),
    media: media.map((item) => ({ ...item, productTags: tags.get(item.key) ?? [] })),
    mobileOrder,
    isMediaGallery,
    // "Show in your storefront" (Settings): the preview shows the same posts.
    mediaSource: feed.mediaSource,
    hasCustomMedia: customMedia.some((item) => !item.hidden),
    addBlockUrl: `${editorBase}?${new URLSearchParams({
      template: "index",
      addAppBlockId: `${apiKey}/${THEME_APP_BLOCK_HANDLE}`,
      target: "newAppsSection",
    })}`,
    enableEmbedUrl: `${editorBase}?${new URLSearchParams({
      context: "apps",
      activateAppId: `${apiKey}/${THEME_APP_EMBED_HANDLE}`,
    })}`,
    t: getDictionary(locale, "feedBuilder"),
    tp: getDictionary(locale, "plans"),
    tl,
    stories: stories.map((story) => ({
      key: story.id,
      thumb: story.thumbnailUrl
        ? resolveMediaUrl(story.thumbnailUrl)
        : story.mediaType === "VIDEO"
          ? null
          : resolveMediaUrl(story.mediaUrl),
      isVideo: story.mediaType === "VIDEO",
    })),
    profile,
    tProduct: getDictionary<ProductTaggerDictionary>(locale, "productTagger"),
  };
};

export const action = async ({ request, params }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;
  const feedId = String(params.id);
  const formData = await request.formData();
  const intent = String(formData.get("intent"));
  const str = (key: string) => String(formData.get(key) ?? "");

  switch (intent) {
    case "save": {
      let payload: Partial<FeedBuilderInput> = {};
      try {
        payload = JSON.parse(str("payload"));
      } catch {
        throw new Response("Invalid payload", { status: 400 });
      }
      // Switching to a layout above the plan is refused; a feed that already
      // uses one (e.g. after a downgrade) can still be saved unchanged.
      const plan = await getCachedPlanHandle(shop);
      const current = await prisma.feed.findFirst({
        where: { id: feedId, shop },
        select: { layout: true, mobileSettings: true },
      });
      const currentMobileLayout = (() => {
        try {
          return (JSON.parse(current?.mobileSettings ?? "{}") as { layout?: string }).layout ?? current?.layout;
        } catch {
          return current?.layout;
        }
      })();
      const wanted = [
        [String(payload.layout ?? ""), current?.layout],
        [String((payload.mobileSettings as { layout?: string } | undefined)?.layout ?? payload.layout ?? ""), currentMobileLayout],
      ];
      const blocked = wanted.find(([layout, before]) => layout && layout !== before && !canUseLayout(layout, plan));
      if (blocked) return { intent, ok: false as const, lockedLayout: blocked[0] };
      // Advanced settings are Basic+: on Free their stored values are kept.
      const saved = await saveFeedBuilder(shop, feedId, payload, canUseAdvancedSettings(plan) ? [] : ADVANCED_KEYS);
      if (!saved) throw new Response("Feed not found", { status: 404 });
      return { intent, ok: true as const };
    }
    case "reorder": {
      // This feed's own order of Instagram posts (same as Main feed's drag
      // and drop). Only ids of this shop's posts are kept.
      const ids = str("order").split(",").filter(Boolean);
      // "both": the Mobile tab with "Use these mobile settings on desktop too".
      const orderDevices: ("mobile" | "desktop")[] =
        str("device") === "both" ? ["mobile", "desktop"] : [str("device") === "mobile" ? "mobile" : "desktop"];
      const customIds = ids.filter((id) => id.startsWith("custom-")).map((id) => id.slice("custom-".length));
      const [own, ownCustom] = await Promise.all([
        prisma.instagramPost.findMany({ where: { shop, id: { in: ids } }, select: { id: true } }),
        // Media gallery: its custom media ("custom-<id>").
        prisma.customMedia.findMany({ where: { shop, id: { in: customIds } }, select: { id: true } }),
      ]);
      const ownIds = new Set([
        ...own.map((post) => post.id),
        ...ownCustom.map((item) => `custom-${item.id}`),
      ]);
      for (const orderDevice of orderDevices) {
        await saveFeedPostOrder(shop, feedId, ids.filter((id) => ownIds.has(id)), orderDevice);
      }
      return { intent, ok: true as const };
    }
    case "setDefault":
      await setDefaultFeed(shop, feedId);
      return { intent, ok: true as const };
    case "hide":
    case "pin": {
      const value = str("value") === "true";
      const id = str("id");
      if (str("kind") === "custom") {
        if (intent === "hide") await setCustomMediaHidden(shop, id, value);
        else await setCustomMediaPinned(shop, id, value);
      } else {
        // Only touch posts that belong to this shop.
        const post = await prisma.instagramPost.findFirst({ where: { id, shop }, select: { id: true } });
        if (post) {
          if (intent === "hide") await setInstagramPostHidden(post.id, value);
          else await setInstagramPostPinned(post.id, value);
        }
      }
      return { intent, ok: true as const };
    }
    case "tagProduct":
    case "tagCollection": {
      if (!canUseProductTagging(await getCachedPlanHandle(shop))) {
        return { intent, ok: false as const };
      }
      if (intent === "tagProduct") {
        await addProductTag(shop, str("postKey"), {
          id: str("productId"),
          handle: str("productHandle"),
          title: str("productTitle"),
          price: str("productPrice"),
          currencyCode: str("productCurrencyCode"),
          imageUrl: str("productImageUrl") || null,
          variantId: str("productVariantId"),
        });
      } else {
        await addCollectionTag(shop, str("postKey"), {
          id: str("collectionId"),
          handle: str("collectionHandle"),
          title: str("collectionTitle"),
          imageUrl: str("collectionImageUrl") || null,
        });
      }
      return { intent, ok: true as const };
    }
    case "untag":
      await removeProductTag(shop, str("tagId"));
      return { intent, ok: true as const };
    default:
      throw new Response("Unknown intent", { status: 400 });
  }
};

const ICON = (d: string, size = 16) => (
  <svg viewBox="0 0 20 20" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
const ICONS = {
  close: ICON("M5 5l10 10M15 5L5 15", 18),
  eye: ICON("M1.5 10S4.5 4 10 4s8.5 6 8.5 6-3 6-8.5 6S1.5 10 1.5 10zM10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"),
  eyeOff: ICON("M3 3l14 14M8.6 8.6a2 2 0 0 0 2.8 2.8M6.2 6.3C3.4 7.8 1.5 10 1.5 10s3 6 8.5 6c1.5 0 2.8-.4 3.9-1M10 4c5.5 0 8.5 6 8.5 6s-.7 1.4-2 2.8"),
  pin: ICON("M12 2.5l5.5 5.5-2.5 1-3 3 .5 4L8 11.5 3.5 16M8 11.5L4.5 8l4-.5 3-3 .5-2"),
  check: ICON("m5 10.5 3 3 7-7", 11),
  warning: ICON("M10 3l8 14H2L10 3zM10 8v4M10 14.5v.5", 18),
};

function SliderField({
  label,
  value,
  min,
  max,
  unit,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  unit?: string;
  onChange: (value: number) => void;
}) {
  const clamp = (n: number) => Math.min(max, Math.max(min, Number.isFinite(n) ? Math.round(n) : min));
  return (
    <div className={styles.field}>
      <span className={styles.label}>{label}</span>
      <div className={styles.sliderRow}>
        <input
          type="range"
          min={min}
          max={max}
          value={value}
          aria-label={label}
          onChange={(event) => onChange(clamp(Number(event.currentTarget.value)))}
        />
        <label className={styles.numberBox}>
          <input
            type="number"
            min={min}
            max={max}
            value={value}
            aria-label={label}
            onChange={(event) => onChange(clamp(Number(event.currentTarget.value)))}
          />
          {unit && <span>{unit}</span>}
        </label>
      </div>
    </div>
  );
}

function ColorField({
  label,
  value,
  fallback,
  emptyLabel,
  onChange,
}: {
  label: string;
  value: string;
  fallback: string;
  emptyLabel?: string;
  onChange: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <div className={styles.field}>
      <span className={styles.label}>{label}</span>
      <div className={styles.colorField}>
        <input
          type="color"
          aria-label={label}
          value={value || fallback}
          onChange={(event) => onChange(event.currentTarget.value)}
        />
        <input
          className={styles.colorText}
          value={draft}
          placeholder={emptyLabel}
          maxLength={7}
          aria-label={label}
          onChange={(event) => {
            const next = event.currentTarget.value.trim();
            setDraft(next);
            if (/^#[0-9a-f]{6}$/i.test(next)) onChange(next.toLowerCase());
            else if (next === "" && emptyLabel) onChange("");
          }}
        />
        {emptyLabel && value && (
          <button type="button" className={styles.colorReset} aria-label={emptyLabel} title={emptyLabel} onClick={() => onChange("")}>
            ×
          </button>
        )}
      </div>
    </div>
  );
}

function NumberInput({
  label,
  value,
  min,
  max,
  placeholder,
  onChange,
}: {
  label: string;
  value: number | null;
  min: number;
  max: number;
  placeholder?: string;
  onChange: (value: number | null) => void;
}) {
  return (
    <div className={styles.field}>
      <span className={styles.label}>{label}</span>
      <input
        type="number"
        className={styles.input}
        min={min}
        max={max}
        value={value ?? ""}
        placeholder={placeholder}
        aria-label={label}
        onChange={(event) => {
          const raw = event.currentTarget.value;
          if (raw === "") return onChange(placeholder ? null : min);
          const n = Math.round(Number(raw));
          if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
        }}
      />
    </div>
  );
}

export default function FeedBuilder() {
  const data = useLoaderData<typeof loader>();
  const { feed, media, t, tl, tp, tProduct, profile } = data;
  const shopify = useAppBridge();
  const navigate = useNavigate();
  const saveFetcher = useFetcher<typeof action>();
  const mediaFetcher = useFetcher<typeof action>();

  const initial = useMemo(() => toDeviceSettings(feed), [feed]);
  const [baseline, setBaseline] = useState<DeviceSettings>(initial);
  const [both, setBoth] = useState<DeviceSettings>(initial);
  const [step, setStep] = useState<Step>("setup");
  const [device, setDevice] = useState<Device>("mobile");
  const [mirrorMobile, setMirrorMobile] = useState(false);
  // Set when the merchant tries more posts than their plan allows.
  const [postsCapped, setPostsCapped] = useState(false);
  const [upgrade, setUpgrade] = useState<UpgradePrompt>(null);
  // Every setting below is edited for the device picked in the Mobile /
  // Desktop switch; switching shows that device's own values.
  const settings = both[device];
  const setSettings = (change: BuilderSettings | ((prev: BuilderSettings) => BuilderSettings)) =>
    setBoth((prev) => {
      const current = prev[device];
      const next = typeof change === "function" ? change(current) : change;
      const other = device === "mobile" ? "desktop" : "mobile";
      // "Use mobile settings on desktop too": desktop follows every change.
      const otherNext = device === "mobile" && mirrorMobile ? next : copyShared(next, prev[other]);
      return { ...prev, [device]: next, [other]: otherNext } as DeviceSettings;
    });
  const [mediaFilter, setMediaFilter] = useState<"all" | "shown" | "hidden">("all");
  const [taggingKey, setTaggingKey] = useState<string | null>(null);
  const [pageTemplate, setPageTemplate] = useState<string>("index");
  const afterSave = useRef<null | (() => void)>(null);

  const dirty = JSON.stringify(both) !== JSON.stringify(baseline);
  const saving = saveFetcher.state !== "idle";

  // A different feed (or a fresh load) replaces the editor state.
  useEffect(() => {
    setBaseline(initial);
    setBoth(initial);
  }, [feed.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (data.justCreated) shopify.toast.show(t.toastCreated);
  }, [data.justCreated, shopify, t.toastCreated]);

  useEffect(() => {
    if (saveFetcher.state !== "idle" || !saveFetcher.data) return;
    if (saveFetcher.data.intent === "save" && !saveFetcher.data.ok && "lockedLayout" in saveFetcher.data) {
      const layout = String(saveFetcher.data.lockedLayout);
      afterSave.current = null;
      shopify.toast.show(
        interpolate(tp.lockedSave, { layout: tl[layout] ?? layout, plan: planLabel(layoutPlan(layout)) }),
        { isError: true },
      );
      return;
    }
    if (saveFetcher.data.intent === "save" && saveFetcher.data.ok) {
      shopify.toast.show(t.toastSaved);
      const next = afterSave.current;
      afterSave.current = null;
      next?.();
    }
  }, [saveFetcher.state, saveFetcher.data, shopify, t.toastSaved]);

  const planLabel = (p: string) => (p === "pro" ? tp.badgePro : tp.badgeBasic);

  const update = <K extends keyof BuilderSettings>(key: K, value: BuilderSettings[K]) =>
    setSettings((prev) => {
      return { ...prev, [key]: value };
    });

  const save = (then?: () => void) => {
    const snapshot = both;
    afterSave.current = () => {
      setBaseline(snapshot);
      then?.();
    };
    const payload = { ...snapshot.desktop, mobileSettings: snapshot.mobile };
    saveFetcher.submit({ intent: "save", payload: JSON.stringify(payload) }, { method: "POST" });
  };
  const discard = () => setBoth(baseline);

  // Switch layout and apply that layout's default heading (profile row or title).
  // Layouts above the plan ask to open Billing instead.
  const chooseLayout = (layout: string) => {
    if (!canUseLayout(layout, data.plan)) {
      setUpgrade({ layout: tl[layout] ?? layout, plan: layoutPlan(layout) as "basic" | "pro" });
      return;
    }
    applyLayout(layout);
  };
  const applyLayout = (layout: string) =>
    setSettings((prev) => {
      if (prev.layout === layout) return prev;
      const next = { ...prev, layout };
      if (layout === "floating") return next;
      // Video feed cards start tall, like reels.
      if (layout === "reels") next.aspectRatio = "9:16";
      if (isMedia) {
        // Media gallery: no Instagram profile row, the title instead.
        next.showProfile = false;
        next.showTitle = true;
        if (!next.title.trim()) next.title = tl.defaultTitle;
        return next;
      }
      if (layout === "collage") {
        // Collage shows both: the profile row and a light "Follow us" title.
        next.showProfile = true;
        next.showTitle = true;
        next.titleWeight = "normal";
      } else if (PROFILE_HEADING_LAYOUTS.has(layout)) {
        next.showProfile = true;
        next.showTitle = false;
        next.showSubtitle = false;
      } else {
        next.showProfile = false;
        next.showTitle = true;
        // Title layouts start with "Follow us on Instagram", like a new feed.
        if (!next.title.trim()) next.title = tl.defaultTitle;
      }
      return next;
    });

  const leave = () => {
    if (dirty && !window.confirm(t.unsavedLeave)) return;
    setBoth(baseline);
    navigate(isMedia ? "/app/custom-media" : "/app/feeds");
  };

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(feed.id);
      shopify.toast.show(t.copied);
    } catch {
      window.prompt(t.feedIdLabel, feed.id);
    }
  };

  const submitMedia = (fields: Record<string, string>) =>
    mediaFetcher.submit(fields, { method: "POST" });

  const isMedia = data.isMediaGallery;
  const orderKind = isMedia ? "custom" : "instagram";
  // Custom order (drag and drop): the Instagram posts' order shown right
  // away while it saves; cleared when the saved data comes back.
  // Each device has its own drag order.
  const [orderOverride, setOrderOverride] = useState<Partial<Record<Device, string[]>>>({});
  const dragKeyRef = useRef<string | null>(null);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [dropKey, setDropKey] = useState<string | null>(null);
  useEffect(() => setOrderOverride({}), [media, data.mobileOrder]);
  const orderedMedia = useMemo(() => {
    const keys = orderOverride[device] ?? (device === "mobile" ? data.mobileOrder : null);
    if (!keys) return media;
    const byKey = new Map(media.map((item) => [item.key, item]));
    // The dragged kind: Instagram posts, or the Media gallery's custom media.
    const fixed = media.filter((item) => item.kind !== orderKind);
    const ordered = keys
      .map((key) => byKey.get(key))
      .filter((item): item is (typeof media)[number] => Boolean(item));
    return [...fixed, ...ordered].sort((a, b) => Number(b.pinned) - Number(a.pinned));
  }, [media, orderOverride, device, data.mobileOrder, orderKind]);
  const instagramOrder = orderedMedia.filter((item) => item.kind === orderKind);
  const orderablePosts = instagramOrder.filter((item) => !item.hidden);

  // Moves a post to another post's place; pinned posts always stay first.
  const movePost = (movedKey: string, targetKey: string) => {
    if (movedKey === targetKey) return;
    const next = [...instagramOrder];
    const from = next.findIndex((item) => item.key === movedKey);
    const to = next.findIndex((item) => item.key === targetKey);
    if (from === -1 || to === -1) return;
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    const sorted = [...next.filter((item) => item.pinned), ...next.filter((item) => !item.pinned)];
    if (sorted.every((item, i) => item.key === instagramOrder[i]?.key)) {
      shopify.toast.show(t.pinnedStayFirst);
      return;
    }
    const keys = sorted.map((item) => item.key);
    // Mobile settings mirrored on desktop: computers get the same order.
    const mirrored = device === "mobile" && mirrorMobile;
    setOrderOverride((prev) => (mirrored ? { mobile: keys, desktop: keys } : { ...prev, [device]: keys }));
    submitMedia({ intent: "reorder", order: keys.join(","), device: mirrored ? "both" : device });
  };
  const movePostBy = (key: string, direction: -1 | 1) => {
    const index = orderablePosts.findIndex((item) => item.key === key);
    const neighbor = orderablePosts[index + direction];
    if (index !== -1 && neighbor) movePost(key, neighbor.key);
  };
  const endDrag = () => {
    dragKeyRef.current = null;
    setDragKey(null);
    setDropKey(null);
  };

  useEffect(() => {
    if (mediaFetcher.state === "idle" && mediaFetcher.data?.intent === "reorder") {
      shopify.toast.show(t.orderSaved);
    }
  }, [mediaFetcher.state, mediaFetcher.data, shopify, t.orderSaved]);

  const tagProduct = (postKey: string, product: ProductSearchResult) =>
    submitMedia({
      intent: "tagProduct",
      postKey,
      productId: product.id,
      productHandle: product.handle,
      productTitle: product.title,
      productPrice: product.price,
      productCurrencyCode: product.currencyCode,
      productImageUrl: product.imageUrl ?? "",
      productVariantId: product.variantId,
    });
  const tagCollection = (postKey: string, collection: CollectionSearchResult) =>
    submitMedia({
      intent: "tagCollection",
      postKey,
      collectionId: collection.id,
      collectionHandle: collection.handle,
      collectionTitle: collection.title,
      collectionImageUrl: collection.imageUrl ?? "",
    });

  // Posts the storefront would show: visible media, capped by the plan.
  // Sorted by this device's "Sort posts", like the storefront.
  const visibleMedia = orderedMedia.filter((item) => !item.hidden);
  const source = isMedia
    ? { custom: true, instagram: false }
    : instagramFeedSource(
        data.mediaSource,
        visibleMedia.some((item) => item.kind === "custom"),
        visibleMedia.some((item) => item.kind === "instagram"),
      );
  const previewPosts: PreviewPost[] = sortPostsBy(
    visibleMedia.filter((item) => (item.kind === "custom" ? source.custom : source.instagram)),
    settings.sortOrder,
    (item) => ({ time: item.time, likes: item.likeCount, comments: item.commentsCount }),
  )
    .slice(0, data.postLimit)
    .map((item) => ({
      key: item.key,
      thumb: item.thumb,
      isVideo: item.isVideo,
      productCount: item.productTags.length,
      caption: item.caption,
      likeCount: item.likeCount,
      commentsCount: item.commentsCount,
    }));
  const layoutImages = previewPosts.map((post) => post.thumb).filter((url): url is string => Boolean(url));

  const needed = postsNeeded(settings, device);
  const notEnough = needed !== null && previewPosts.length > 0 && previewPosts.length < needed;
  const colsKey = device === "mobile" ? "colsMobile" : "colsDesktop";
  const rowsKey = device === "mobile" ? "rowsMobile" : "rowsDesktop";
  const usesGrid =
    [
      "grid",
      "masonry",
      "highlight",
      "slider",
      "marquee",
      "stories",
      "carousel",
      "stacked",
      "split",
      "shop_grid",
      "shop_slider",
      "reels",
    ].includes(settings.layout) ||
    // Scattered: posts per row on phones; desktop is a fixed 3-column design.
    (settings.layout === "scattered" && device === "mobile");
  const maxPosts = Math.min(MAX_FEED_POSTS, data.postLimit);
  // The plan that raises the post limit (Free -> Basic, Basic -> Pro).
  const currentPlan = normalizePlan(data.plan);
  const nextPlan = currentPlan === "free" ? "basic" : currentPlan === "basic" ? "pro" : null;
  // Advanced settings come with Basic and Pro.
  const advancedLocked = currentPlan === "free";
  const showCustomText = settings.showTitle || settings.showSubtitle;
  // Highlight rows only apply on phones; on desktop it scrolls sideways.
  const usesRows =
    ["grid", "masonry", "stories", "stacked", "shop_grid"].includes(settings.layout) ||
    (settings.layout === "highlight" && device === "mobile");

  const counts = {
    all: media.length,
    shown: media.filter((item) => !item.hidden).length,
    hidden: media.filter((item) => item.hidden).length,
  };
  const filteredMedia = media.filter((item) =>
    mediaFilter === "shown" ? !item.hidden : mediaFilter === "hidden" ? item.hidden : true,
  );

  const DeviceToggle = ({ inline }: { inline?: boolean }) => (
    <div className={`${styles.segmented} ${inline ? styles.segmentedInline : ""}`} role="tablist">
      {(["mobile", "desktop"] as const).map((value) => (
        <button
          key={value}
          type="button"
          role="tab"
          aria-selected={device === value}
          className={device === value ? styles.segmentActive : undefined}
          onClick={() => setDevice(value)}
        >
          {value === "mobile" ? t.mobile : t.desktop}
        </button>
      ))}
    </div>
  );

  const steps: [Step, string][] = [
    ["media", t.stepMedia],
    ["setup", t.stepSetup],
    ["publish", t.stepPublish],
  ];
  const stepIndex = steps.findIndex(([value]) => value === step);

  const goNext = () => {
    if (step === "publish") {
      const done = isMedia ? "/app/custom-media" : "/app/feeds";
      if (dirty) save(() => navigate(done));
      else navigate(done);
      return;
    }
    const next = steps[stepIndex + 1][0];
    if (dirty) save(() => setStep(next));
    else setStep(next);
  };

  return (
    <div className={styles.builder}>
      <style>{builderStyles}</style>
      <UpgradeModal
        prompt={upgrade}
        tp={tp}
        onClose={() => setUpgrade(null)}
        onUpgrade={() => {
          setUpgrade(null);
          navigate("/app/billing");
        }}
      />
      <SaveBar id="feed-builder-save-bar" open={dirty}>
        <button {...{ variant: "primary" }} onClick={() => save()} disabled={saving}>
          {t.save}
        </button>
        <button onClick={discard}>{t.discard}</button>
      </SaveBar>

      <header className={styles.topBar}>
        <div className={styles.feedTitle}>
          <img className={styles.logo} src="/app-logo.png" alt="" width={26} height={26} />
          <span>{settings.name}</span>
        </div>
        <nav className={styles.steps} aria-label={t.pageTitle}>
          {steps.map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={`${styles.step} ${step === value ? styles.stepActive : ""}`}
              aria-current={step === value ? "step" : undefined}
              onClick={() => setStep(value)}
            >
              {label}
            </button>
          ))}
        </nav>
        <button type="button" className={styles.closeButton} aria-label={t.closeAria} onClick={leave}>
          {ICONS.close}
        </button>
      </header>

      <div className={styles.body}>
        <aside className={styles.panel}>
          <div className={styles.panelScroll}>
            {/* ---------------- Step 1: media ---------------- */}
            {step === "media" && (
              <>
                <h2 className={styles.sectionTitle}>{t.mediaHeading}</h2>
                <p className={styles.help}>{t.mediaSubtitle}</p>
                {media.length === 0 ? (
                  <div className={styles.emptyMedia} style={{ marginTop: 16 }}>
                    <p>{t.mediaEmpty}</p>
                    <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
                      {!data.instagramConnected && !isMedia && (
                        <a className={styles.primaryButton} href={`/instagram/connect?shop=${encodeURIComponent(data.shop)}`} target="_top">
                          {t.connectInstagram}
                        </a>
                      )}
                      <button type="button" className={styles.secondaryButton} onClick={() => navigate("/app/custom-media")}>
                        {t.openMediaLibrary}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className={styles.filterRow}>
                      {(["all", "shown", "hidden"] as const).map((value) => (
                        <button
                          key={value}
                          type="button"
                          className={`${styles.filterChip} ${mediaFilter === value ? styles.filterChipActive : ""}`}
                          onClick={() => setMediaFilter(value)}
                        >
                          {interpolate(
                            value === "all" ? t.filterAll : value === "shown" ? t.filterShown : t.filterHidden,
                            { count: counts[value] },
                          )}
                        </button>
                      ))}
                    </div>
                    <div className={styles.mediaList}>
                      {filteredMedia.map((item) => (
                        <div key={item.key} className={`${styles.mediaCard} ${item.hidden ? styles.mediaCardHidden : ""}`}>
                          <div className={styles.mediaRow}>
                            {item.thumb ? (
                              <img className={styles.mediaThumb} src={item.thumb} alt="" loading="lazy" />
                            ) : (
                              <span className={styles.mediaThumb} />
                            )}
                            <div className={styles.mediaInfo}>
                              <div className={styles.badges}>
                                {item.kind === "custom" && <span className={styles.badge}>{t.customBadge}</span>}
                                {item.pinned && <span className={`${styles.badge} ${styles.badgeBrand}`}>{t.pinnedBadge}</span>}
                                {item.hidden && <span className={styles.badge}>{t.hiddenBadge}</span>}
                              </div>
                              <div className={styles.mediaCaption}>{item.caption || "—"}</div>
                            </div>
                            <button
                              type="button"
                              className={`${styles.iconButton} ${item.pinned ? styles.iconButtonActive : ""}`}
                              aria-label={item.pinned ? t.unpinPost : t.pinPost}
                              title={item.pinned ? t.unpinPost : t.pinPost}
                              onClick={() => submitMedia({ intent: "pin", kind: item.kind, id: item.id, value: String(!item.pinned) })}
                            >
                              {ICONS.pin}
                            </button>
                            <button
                              type="button"
                              className={styles.iconButton}
                              aria-label={item.hidden ? t.showPost : t.hidePost}
                              title={item.hidden ? t.showPost : t.hidePost}
                              onClick={() => submitMedia({ intent: "hide", kind: item.kind, id: item.id, value: String(!item.hidden) })}
                            >
                              {item.hidden ? ICONS.eyeOff : ICONS.eye}
                            </button>
                          </div>
                          <div className={styles.mediaTagger}>
                            <ProductTagger
                              tags={item.productTags}
                              open={taggingKey === item.key}
                              onToggleOpen={() => setTaggingKey(taggingKey === item.key ? null : item.key)}
                              onTag={(product) => tagProduct(item.key, product)}
                              onTagCollection={(collection) => tagCollection(item.key, collection)}
                              onUntag={(tagId) => submitMedia({ intent: "untag", tagId })}
                              disabled={!data.canTagProducts}
                              t={tProduct}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </>
            )}

            {/* ---------------- Step 2: setup ---------------- */}
            {step === "setup" && (
              <>
                <div className={styles.deviceBar}>
                  <DeviceToggle />
                  <span className={styles.help}>{device === "mobile" ? t.editingMobile : t.editingDesktop}</span>
                </div>
                {!isMedia && data.mediaSource === "custom" && data.hasCustomMedia && (
                  <div className={styles.sourceNotice} role="note">
                    <strong>{t.customOnlyNoticeTitle}</strong>
                    <span>{t.customOnlyNoticeBody}</span>
                    <span className={styles.sourceNoticeLinks}>
                      <button type="button" onClick={() => navigate("/app/settings")}>{t.customOnlyNoticeSettings}</button>
                      <button type="button" onClick={() => navigate("/app/media-gallery")}>{t.customOnlyNoticeGallery}</button>
                    </span>
                  </div>
                )}
                {device === "mobile" && (
                  <label className={styles.checkbox} style={{ marginTop: 12 }}>
                    <input
                      type="checkbox"
                      checked={mirrorMobile}
                      onChange={(event) => {
                        const on = event.currentTarget.checked;
                        setMirrorMobile(on);
                        if (on) {
                          setBoth((prev) => ({ ...prev, desktop: prev.mobile }));
                        }
                      }}
                    />
                    {t.applyMobileToDesktop}
                  </label>
                )}

                {/* ----- Layout ----- */}
                <details className={`${styles.section} ${styles.collapsible}`} open>
                  <summary>{t.layoutHeading}</summary>
                  <div className={styles.collapsibleBody}>
                    <div>
                      <div className={styles.currentLayoutName} style={{ marginBottom: 8 }}>{tl[settings.layout] ?? settings.layout}</div>
                      {!canUseLayout(settings.layout, data.plan) && (
                        <div className={styles.warning} style={{ marginBottom: 10 }}>
                          {ICONS.warning}
                          <div>
                            {interpolate(tp.lockedCurrent, {
                              layout: tl[settings.layout] ?? settings.layout,
                              plan: planLabel(layoutPlan(settings.layout)),
                            })}{" "}
                            <button type="button" className={styles.linkButton} onClick={() => navigate("/app/billing")}>
                              {tp.upgradeButton}
                            </button>
                          </div>
                        </div>
                      )}
                      <div className={styles.currentLayout}>
                        <LayoutPreview
                          layout={settings.layout}
                          images={layoutImages.length >= 6 ? layoutImages : undefined}
                          height={170}
                          header
                          profile={profile}
                        />
                      </div>
                    </div>
                    <span className={styles.label}>{t.moreLayouts}</span>
                    <div className={styles.layoutStrip}>
                      {/* Coming-soon layouts last, after the Pro ones. */}
                      {[...LAYOUTS.filter((l) => !isComingSoon(l)), ...LAYOUTS.filter(isComingSoon)]
                        .filter((layout) => !(isMedia && MEDIA_HIDDEN_LAYOUTS.has(layout)))
                        .map((layout) => {
                        // Not launched yet: labelled and not selectable (a feed that
                        // already uses it keeps it).
                        const soon = isComingSoon(layout) && settings.layout !== layout;
                        const locked = !soon && !canUseLayout(layout, data.plan);
                        const needs = layoutPlan(layout);
                        return (
                          <button
                            key={layout}
                            type="button"
                            className={`${styles.layoutChoice} ${settings.layout === layout ? styles.layoutChoiceActive : ""} ${soon ? styles.layoutChoiceSoon : ""}`}
                            aria-pressed={settings.layout === layout}
                            disabled={soon}
                            title={soon ? tl.comingSoon : undefined}
                            onClick={() => chooseLayout(layout)}
                          >
                            {soon && <span className={styles.layoutSoonBadge}>{tl.comingSoon}</span>}
                            {/* Plan badge on the same top-right corner of every locked
                                card, outside the thumbnail so it covers none of the preview. */}
                            {locked && (
                              <PlanBadge
                                plan={needs}
                                label={planLabel(needs)}
                                style={{ position: "absolute", top: -7, right: -5, zIndex: 25, boxShadow: "0 0 0 2px #fff" }}
                              />
                            )}
                            <span className={styles.layoutChoiceThumb}>
                              {settings.layout === layout && <span className={styles.layoutCheck}>{ICONS.check}</span>}
                              <LayoutPreview layout={layout} height={72} />
                            </span>
                            {tl[layout] ?? layout}
                          </button>
                        );
                      })}
                    </div>

                    <div className={styles.subsection}>
                      <h4 className={styles.subheading}>{t.sortHeading}</h4>
                      <div className={styles.field}>
                        <label className={styles.label} htmlFor="sort-order">
                          {device === "mobile" ? t.sortLabelMobile : t.sortLabelDesktop}
                        </label>
                        <select
                          id="sort-order"
                          className={styles.select}
                          value={settings.sortOrder}
                          onChange={(event) => update("sortOrder", event.currentTarget.value)}
                        >
                          {SORT_ORDERS.filter(
                            (value) => !(isMedia && (value === "most_liked" || value === "most_commented")),
                          ).map((value) => (
                            <option key={value} value={value}>
                              {t[`sort_${value}`]}
                            </option>
                          ))}
                        </select>
                        <span className={styles.help}>
                          {settings.sortOrder === "custom" ? t.sortHelpCustom : t.sortHelp}
                        </span>
                      </div>

                      {settings.sortOrder === "custom" && (
                        <div className={styles.dragOrder}>
                          <div className={styles.dragOrderHead}>
                            <strong>{device === "mobile" ? t.dragOrderHeadingMobile : t.dragOrderHeadingDesktop}</strong>
                            <span>{t.dragOrderHelp}</span>
                          </div>
                          {orderablePosts.length === 0 ? (
                            <p className={styles.help}>{isMedia ? t.mediaDragEmpty : t.dragOrderEmpty}</p>
                          ) : (
                            <div className={styles.dragOrderGrid}>
                              {orderablePosts.map((item, index) => (
                                <div
                                  key={item.key}
                                  className={[
                                    styles.dragTile,
                                    dragKey === item.key ? styles.dragTileDragging : "",
                                    dropKey === item.key && dragKey !== item.key ? styles.dragTileTarget : "",
                                  ].join(" ")}
                                  draggable={mediaFetcher.state === "idle"}
                                  onDragStart={(event) => {
                                    dragKeyRef.current = item.key;
                                    setDragKey(item.key);
                                    event.dataTransfer.setData("text/plain", item.key);
                                    event.dataTransfer.effectAllowed = "move";
                                  }}
                                  onDragOver={(event) => {
                                    event.preventDefault();
                                    if (dragKeyRef.current && dropKey !== item.key) setDropKey(item.key);
                                  }}
                                  onDragEnd={endDrag}
                                  onDrop={(event) => {
                                    event.preventDefault();
                                    const moved = dragKeyRef.current;
                                    endDrag();
                                    if (moved) movePost(moved, item.key);
                                  }}
                                >
                                  <div className={styles.dragThumb}>
                                    {item.thumb ? (
                                      <img src={item.thumb} alt={item.caption ?? ""} draggable={false} loading="lazy" />
                                    ) : (
                                      <span className={styles.dragThumbEmpty} />
                                    )}
                                    <span className={styles.dragNumber}>{index + 1}</span>
                                    {item.pinned && (
                                      <span className={styles.dragPinned} title={t.pinnedLabel}>★</span>
                                    )}
                                  </div>
                                  <div className={styles.dragArrows}>
                                    <button
                                      type="button"
                                      aria-label={t.moveEarlier}
                                      title={t.moveEarlier}
                                      disabled={mediaFetcher.state !== "idle" || index === 0}
                                      onClick={() => movePostBy(item.key, -1)}
                                    >
                                      ‹
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={t.moveLater}
                                      title={t.moveLater}
                                      disabled={mediaFetcher.state !== "idle" || index === orderablePosts.length - 1}
                                      onClick={() => movePostBy(item.key, 1)}
                                    >
                                      ›
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {settings.layout !== "masonry" && settings.postShape !== "circle" && (
                      <div className={styles.subsection}>
                        <h4 className={styles.subheading}>{t.postRatio}</h4>
                        <div className={styles.ratioGrid}>
                          {RATIOS.map((ratio) => (
                            <button
                              key={ratio.value}
                              type="button"
                              className={`${styles.ratioCard} ${settings.aspectRatio === ratio.value ? styles.ratioCardActive : ""}`}
                              aria-pressed={settings.aspectRatio === ratio.value}
                              onClick={() => update("aspectRatio", ratio.value)}
                            >
                              <span className={styles.ratioCheck} aria-hidden="true">
                                <svg viewBox="0 0 20 20" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="m5 10.5 3.2 3.2L15 6.8" />
                                </svg>
                              </span>
                              <span>
                                <strong>{ratio.value}</strong>
                                <small>{t[ratio.key]}</small>
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className={styles.subsection}>
                      <h4 className={styles.subheading}>{t.displayHeading}</h4>
                      <div className={styles.field}>
                        <label className={styles.label} htmlFor="posts-limit">{t.numberOfPosts}</label>
                        <input
                          id="posts-limit"
                          type="number"
                          className={styles.input}
                          min={1}
                          // No max attribute below the app cap, so the arrow keys can
                          // go past the plan limit and show the upgrade suggestion.
                          max={nextPlan ? undefined : maxPosts}
                          value={settings.postsLimit}
                          onChange={(event) => {
                            const n = Math.round(Number(event.currentTarget.value));
                            if (!Number.isFinite(n)) return;
                            if (nextPlan) setPostsCapped(n > maxPosts);
                            update("postsLimit", Math.min(maxPosts, Math.max(1, n)));
                          }}
                        />
                        <span className={styles.help}>{interpolate(t.numberOfPostsHelp, { max: maxPosts })}</span>
                        {nextPlan && (postsCapped || settings.postsLimit > maxPosts) && (
                          <div className={styles.upsell} role="status">
                            <div>
                              <strong>{t.postsUpgradeTitle}</strong>
                              {interpolate(nextPlan === "basic" ? t.postsUpgradeBasic : t.postsUpgradePro, { max: maxPosts })}
                            </div>
                            <button type="button" className={styles.upsellButton} onClick={() => navigate("/app/billing")}>
                              {interpolate(tp.upgradeTo, { plan: planLabel(nextPlan) })}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className={styles.subsection}>
                      <h4 className={styles.subheading}>{t.postsSubheading}</h4>
                      {usesGrid && (
                        <SliderField
                          label={t.columns}
                          value={settings[colsKey]}
                          min={1}
                          max={device === "mobile" ? 4 : 8}
                          onChange={(value) => update(colsKey, value)}
                        />
                      )}
                      {usesRows && (
                        <SliderField
                          label={t.rows}
                          value={settings[rowsKey]}
                          min={1}
                          max={10}
                          onChange={(value) => update(rowsKey, value)}
                        />
                      )}
                      {notEnough && (
                        <div className={styles.warning} style={{ margin: "12px 0" }}>
                          {ICONS.warning}
                          <div>
                            <strong>{t.notEnoughTitle}</strong>
                            {interpolate(t.notEnoughBody, { count: previewPosts.length })}
                          </div>
                        </div>
                      )}
                      {settings.postShape !== "circle" && (
                        <SliderField
                          label={t.borderRadius}
                          value={settings.cornerRadius}
                          min={0}
                          max={50}
                          unit="px"
                          onChange={(value) => update("cornerRadius", value)}
                        />
                      )}
                      {settings.layout === "marquee" && (
                        <div style={{ marginTop: 8 }}>
                          <h4 className={styles.subheading}>{t.marqueeHeading}</h4>
                          <div className={styles.field}>
                            <label className={styles.label} htmlFor="marquee-speed">{t.marqueeSpeed}</label>
                            <select
                              id="marquee-speed"
                              className={styles.select}
                              value={settings.marqueeSpeed}
                              onChange={(event) => update("marqueeSpeed", event.currentTarget.value)}
                            >
                              <option value="slow">{t.marqueeSlow}</option>
                              <option value="normal">{t.marqueeNormal}</option>
                              <option value="fast">{t.marqueeFast}</option>
                            </select>
                          </div>
                          <div className={styles.field}>
                            <label className={styles.label} htmlFor="marquee-direction">{t.marqueeDirection}</label>
                            <select
                              id="marquee-direction"
                              className={styles.select}
                              value={settings.marqueeDirection}
                              onChange={(event) => update("marqueeDirection", event.currentTarget.value)}
                            >
                              <option value="left">{t.marqueeLeft}</option>
                              <option value="right">{t.marqueeRight}</option>
                            </select>
                          </div>
                          <label className={styles.checkbox}>
                            <input
                              type="checkbox"
                              checked={settings.marqueePauseButton}
                              onChange={(event) => update("marqueePauseButton", event.currentTarget.checked)}
                            />
                            {t.marqueePauseButton}
                          </label>
                          <span className={styles.help}>{t.marqueeHelp}</span>
                        </div>
                      )}
                      {settings.layout === "stories" && (
                        <div style={{ marginTop: 8 }}>
                          <h4 className={styles.subheading}>{t.storiesHeading}</h4>
                          <SliderField
                            label={t.columns}
                            value={device === "mobile" ? settings.storiesColsMobile : settings.storiesColsDesktop}
                            min={3}
                            max={device === "mobile" ? 8 : 12}
                            onChange={(value) =>
                              update(device === "mobile" ? "storiesColsMobile" : "storiesColsDesktop", value)
                            }
                          />
                          <span className={styles.help}>{t.storiesHelp}</span>
                        </div>
                      )}
                      <label className={styles.checkbox} style={{ marginTop: 12 }}>
                        <input
                          type="checkbox"
                          checked={settings.showCounts}
                          onChange={(event) => update("showCounts", event.currentTarget.checked)}
                        />
                        {t.showCounts}
                      </label>
                      {settings.layout !== "floating" && (
                        <label className={styles.checkbox} style={{ marginTop: 8 }}>
                          <input
                            type="checkbox"
                            checked={settings.showCaption}
                            onChange={(event) => update("showCaption", event.currentTarget.checked)}
                          />
                          {t.showCaption}
                        </label>
                      )}
                    </div>

                    <div className={styles.subsection}>
                      <h4 className={styles.subheading}>{t.behaviorHeading}</h4>
                      <div className={styles.field}>
                        <label className={styles.label} htmlFor="on-click">{t.onClick}</label>
                        <select
                          id="on-click"
                          className={styles.select}
                          value={settings.onPostClick}
                          onChange={(event) => update("onPostClick", event.currentTarget.value)}
                        >
                          <option value="popup">{t.onClickPopup}</option>
                          <option value="redirect">{t.onClickRedirect}</option>
                        </select>
                      </div>
                    </div>
                  </div>
                </details>

                {/* ----- Heading ----- */}
                {settings.layout !== "floating" && (
                  <details className={`${styles.section} ${styles.collapsible}`}>
                    <summary>{t.headingSection}</summary>
                    <div className={styles.collapsibleBody}>
                      <div className={styles.subsection} style={{ borderTop: "none", paddingTop: 0 }}>
                        <h4 className={styles.subheading}>{t.headingType}</h4>
                        <label className={styles.checkbox}>
                          <input
                            type="checkbox"
                            checked={showCustomText}
                            onChange={(event) => {
                              const on = event.currentTarget.checked;
                              setSettings((prev) => ({
                                ...prev,
                                showTitle: on,
                                showSubtitle: on ? prev.showSubtitle : false,
                                title: on && !prev.title ? t.headingPlaceholder : prev.title,
                              }));
                            }}
                          />
                          {t.showCustomText}
                        </label>
                        {!isMedia && (
                          <label className={styles.checkbox} style={{ marginTop: 8 }}>
                            <input
                              type="checkbox"
                              checked={settings.showProfile}
                              onChange={(event) => update("showProfile", event.currentTarget.checked)}
                            />
                            {t.showAccountInfo}
                          </label>
                        )}
                      </div>

                      {!isMedia && settings.showProfile && !["split", "scattered"].includes(settings.layout) && (
                        <div className={styles.subsection}>
                          <h4 className={styles.subheading}>{t.moreSettings}</h4>
                          {(
                            [
                              ["profileAvatar", t.showAvatar],
                              ["profileName", t.showAccountName],
                              ["profileFollow", t.showFollowButton],
                              ["profileFollowers", t.showFollowersCount],
                              ["profilePosts", t.showPostsCount],
                            ] as const
                          ).map(([key, label]) => (
                            <label key={key} className={styles.checkbox}>
                              <input
                                type="checkbox"
                                checked={settings[key]}
                                onChange={(event) => update(key, event.currentTarget.checked)}
                              />
                              {label}
                            </label>
                          ))}
                        </div>
                      )}

                      {showCustomText && (
                        <>
                          <div className={styles.subsection}>
                            <h4 className={styles.subheading}>{t.titleHeading}</h4>
                            <label className={styles.checkbox}>
                              <input
                                type="checkbox"
                                checked={settings.showTitle}
                                onChange={(event) => update("showTitle", event.currentTarget.checked)}
                              />
                              {t.showTitle}
                            </label>
                            {settings.showTitle && (
                              <div className={styles.fieldGrid}>
                                <div className={styles.field}>
                                  <label className={styles.label} htmlFor="feed-heading">{t.content}</label>
                                  <input
                                    id="feed-heading"
                                    className={styles.input}
                                    value={settings.title}
                                    placeholder={t.headingPlaceholder}
                                    maxLength={200}
                                    onChange={(event) => update("title", event.currentTarget.value)}
                                  />
                                </div>
                                <NumberInput
                                  label={t.textSize}
                                  value={settings.titleSize}
                                  min={10}
                                  max={60}
                                  placeholder={t.auto}
                                  onChange={(value) => update("titleSize", value)}
                                />
                                <div className={styles.field}>
                                  <label className={styles.label} htmlFor="title-weight">{t.fontWeight}</label>
                                  <select
                                    id="title-weight"
                                    className={styles.select}
                                    value={settings.titleWeight}
                                    onChange={(event) => update("titleWeight", event.currentTarget.value)}
                                  >
                                    {TITLE_WEIGHTS.map((weight) => (
                                      <option key={weight} value={weight}>
                                        {t[`weight${weight[0].toUpperCase()}${weight.slice(1)}`]}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <ColorField
                                  label={t.textColor}
                                  value={settings.titleColor}
                                  fallback="#000000"
                                  emptyLabel={t.themeColor}
                                  onChange={(value) => update("titleColor", value)}
                                />
                              </div>
                            )}
                          </div>

                          <div className={styles.subsection}>
                            <h4 className={styles.subheading}>{t.subtitleHeading}</h4>
                            <label className={styles.checkbox}>
                              <input
                                type="checkbox"
                                checked={settings.showSubtitle}
                                onChange={(event) => update("showSubtitle", event.currentTarget.checked)}
                              />
                              {t.showSubtitle}
                            </label>
                            {settings.showSubtitle && (
                              <div className={styles.fieldGrid}>
                                <div className={styles.field}>
                                  <label className={styles.label} htmlFor="feed-subtitle">{t.content}</label>
                                  <input
                                    id="feed-subtitle"
                                    className={styles.input}
                                    value={settings.subtitle}
                                    placeholder={t.subtitlePlaceholder}
                                    maxLength={500}
                                    onChange={(event) => update("subtitle", event.currentTarget.value)}
                                  />
                                </div>
                                <NumberInput
                                  label={t.textSize}
                                  value={settings.subtitleSize}
                                  min={10}
                                  max={40}
                                  placeholder={t.auto}
                                  onChange={(value) => update("subtitleSize", value)}
                                />
                                <ColorField
                                  label={t.textColor}
                                  value={settings.subtitleColor}
                                  fallback="#555555"
                                  emptyLabel={t.themeColor}
                                  onChange={(value) => update("subtitleColor", value)}
                                />
                              </div>
                            )}
                          </div>

                          <div className={styles.subsection}>
                            <h4 className={styles.subheading}>{t.alignment}</h4>
                            <div className={styles.segmented}>
                              {ALIGNS.map((align) => (
                                <button
                                  key={align}
                                  type="button"
                                  className={settings.titleAlign === align ? styles.segmentActive : undefined}
                                  onClick={() => update("titleAlign", align)}
                                >
                                  {t[`align${align[0].toUpperCase()}${align.slice(1)}`]}
                                </button>
                              ))}
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  </details>
                )}

                {/* ----- Spacing ----- */}
                <details className={`${styles.section} ${styles.collapsible}`}>
                  <summary>{t.spacingSection}</summary>
                  <div className={styles.collapsibleBody}>
                    {settings.layout !== "floating" && (
                      <SliderField
                        label={t.headingGap}
                        value={settings.headingGap}
                        min={0}
                        max={80}
                        unit="px"
                        onChange={(value) => update("headingGap", value)}
                      />
                    )}
                    <SliderField
                      label={t.postGap}
                      value={postGapPx(settings)}
                      min={0}
                      max={60}
                      unit="px"
                      onChange={(value) => update("postGap", value)}
                    />
                    {settings.layout !== "floating" && (
                      <>
                        <SliderField
                          label={t.paddingTop}
                          value={settings.paddingTop}
                          min={0}
                          max={120}
                          unit="px"
                          onChange={(value) => update("paddingTop", value)}
                        />
                        <SliderField
                          label={t.paddingBottom}
                          value={settings.paddingBottom}
                          min={0}
                          max={120}
                          unit="px"
                          onChange={(value) => update("paddingBottom", value)}
                        />
                      </>
                    )}
                  </div>
                </details>

                {/* ----- Advanced ----- */}
                {/* Basic and Pro only: Free shops see the options but can't change them. */}
                <details className={`${styles.section} ${styles.collapsible}`}>
                  <summary>
                    <span className={styles.summaryTitle}>
                      {t.advancedSection}
                      {advancedLocked && <PlanBadge plan="basic" label={planLabel("basic")} />}
                    </span>
                  </summary>
                  {advancedLocked && (
                    <div className={styles.upsell} style={{ margin: "12px 0 4px" }} role="status">
                      <div>{t.advancedLocked}</div>
                      <button type="button" className={styles.upsellButton} onClick={() => navigate("/app/billing")}>
                        {interpolate(tp.upgradeTo, { plan: planLabel("basic") })}
                      </button>
                    </div>
                  )}
                  <fieldset
                    className={`${styles.collapsibleBody} ${styles.plainFieldset} ${advancedLocked ? styles.lockedFields : ""}`}
                    disabled={advancedLocked}
                  >
                    {settings.layout !== "floating" && (
                      <div className={styles.subsection} style={{ borderTop: "none", paddingTop: 0 }}>
                        <h4 className={styles.subheading}>{t.backgroundHeading}</h4>
                        {(["transparent", "color", "frame"] as const).map((value) => (
                          <label key={value} className={styles.checkbox} style={{ marginTop: 6 }}>
                            <input
                              type="radio"
                              name="feed-background"
                              checked={settings.background === value}
                              onChange={() => update("background", value)}
                            />
                            {value === "frame" ? t.bgFrame : value === "transparent" ? t.bgTransparent : t.bgColor}
                          </label>
                        ))}
                        {settings.background === "color" && (
                          <div style={{ marginTop: 10 }}>
                            <ColorField
                              label={t.bgColor}
                              value={settings.bgColor}
                              fallback="#ffffff"
                              onChange={(value) => update("bgColor", value)}
                            />
                          </div>
                        )}
                      </div>
                    )}

                    <div className={styles.subsection}>
                      <h4 className={styles.subheading}>{t.videoAutoplayHeading}</h4>
                      {(
                        [
                          ["none", t.videoNone],
                          ["visible", t.videoAutoplay],
                          ["hover", t.videoHover],
                        ] as const
                      ).map(([value, label]) => (
                        <label key={value} className={styles.checkbox}>
                          <input
                            type="radio"
                            name="video-play"
                            checked={settings.videoPlay === value}
                            onChange={() => update("videoPlay", value)}
                          />
                          {label}
                        </label>
                      ))}
                    </div>

                    <div className={styles.subsection}>
                      <h4 className={styles.subheading}>{t.mediaOverlay}</h4>
                      <span className={styles.help} style={{ marginTop: -4 }}>{t.mediaOverlayHelp}</span>
                      <label className={styles.checkbox}>
                        <input
                          type="checkbox"
                          checked={settings.overlayLogo}
                          onChange={(event) => update("overlayLogo", event.currentTarget.checked)}
                        />
                        {t.showLogo}
                      </label>
                      <label className={styles.checkbox}>
                        <input
                          type="checkbox"
                          checked={settings.overlayContent}
                          onChange={(event) => update("overlayContent", event.currentTarget.checked)}
                        />
                        {t.showContent}
                      </label>
                    </div>

                    <div className={styles.subsection}>
                      <h4 className={styles.subheading}>{t.postsSubheading}</h4>
                      {!isMedia && (
                        <div className={styles.field}>
                          <label className={styles.label} htmlFor="posts-to-show">{t.postsToShow}</label>
                          <select id="posts-to-show" className={styles.select} value={settings.postsToShow} onChange={(event) => update("postsToShow", event.currentTarget.value)}>
                            <option value="own_posts">{t.ownPosts}</option>
                            <option value="reels">{t.reels}</option>
                          </select>
                        </div>
                      )}
                      <div className={styles.field}>
                        <label className={styles.label} htmlFor="image-fit">{t.imageFit}</label>
                        <select id="image-fit" className={styles.select} value={settings.postFit} onChange={(event) => update("postFit", event.currentTarget.value)}>
                          <option value="cover">{t.fitCover}</option>
                          <option value="contain">{t.fitContain}</option>
                        </select>
                      </div>
                      <div className={styles.field}>
                        <label className={styles.label} htmlFor="post-shape">{t.shape}</label>
                        <select id="post-shape" className={styles.select} value={settings.postShape} onChange={(event) => update("postShape", event.currentTarget.value)}>
                          <option value="rectangle">{t.shapeRectangle}</option>
                          <option value="circle">{t.shapeCircle}</option>
                        </select>
                      </div>
                      {settings.layout === "list" && (
                        <div className={styles.field}>
                          <label className={styles.label} htmlFor="post-size">{t.postSize}</label>
                          <select id="post-size" className={styles.select} value={settings.postSize} onChange={(event) => update("postSize", event.currentTarget.value)}>
                            <option value="small">{t.sizeSmall}</option>
                            <option value="medium">{t.sizeMedium}</option>
                            <option value="large">{t.sizeLarge}</option>
                            <option value="xlarge">{t.sizeXLarge}</option>
                          </select>
                        </div>
                      )}
                    </div>

                    <div className={styles.subsection}>
                      <h4 className={styles.subheading}>{t.customCss}</h4>
                      <textarea
                        className={styles.textarea}
                        rows={5}
                        value={settings.customCss}
                        placeholder={t.customCssPlaceholder}
                        maxLength={20000}
                        spellCheck={false}
                        onChange={(event) => update("customCss", event.currentTarget.value)}
                      />
                      <span className={styles.help}>{t.customCssHelp}</span>
                    </div>
                  </fieldset>
                </details>
              </>
            )}

            {/* ---------------- Step 3: publish ---------------- */}
            {step === "publish" && (
              <>
                <div className={styles.field}>
                  <label className={styles.label} htmlFor="feed-name">{t.feedName}</label>
                  <input
                    id="feed-name"
                    className={styles.input}
                    value={settings.name}
                    maxLength={120}
                    onChange={(event) => update("name", event.currentTarget.value)}
                  />
                </div>
                <div className={styles.statusRow}>
                  <span className={styles.label} style={{ margin: 0 }}>{t.statusLabel}</span>
                  <span className={`${styles.badge} ${settings.status === "active" ? styles.badgeSuccess : ""}`}>
                    {settings.status === "active" ? t.statusActive : t.statusPaused}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.status === "active"}
                    aria-label={t.statusLabel}
                    title={t.statusHelp}
                    className={`${styles.switch} ${settings.status === "active" ? styles.switchOn : ""}`}
                    onClick={() => update("status", settings.status === "active" ? "paused" : "active")}
                  >
                    <span />
                  </button>
                </div>

                <div className={styles.section}>
                  <h3 className={styles.sectionTitle}>{t.pageToDisplay}</h3>
                  {PAGE_TEMPLATES.map(([template, key]) => (
                    <label key={template} className={styles.checkbox} style={{ marginTop: 8 }}>
                      <input
                        type="radio"
                        name="publish-page"
                        checked={pageTemplate === template}
                        onChange={() => setPageTemplate(template)}
                      />
                      {t[key]}
                      {template === "index" && <span className={`${styles.badge} ${styles.badgeInfo}`}>{t.mostPopular}</span>}
                    </label>
                  ))}
                  <a
                    className={`${styles.primaryButton} ${styles.publishButton}`}
                    href={data.addBlockUrl.replace("template=index", `template=${pageTemplate}`)}
                    target="_top"
                  >
                    {t.publishToStore} →
                  </a>
                  <div className={styles.publishPerks}>
                    <span>⚡ {t.publishNoSpeed}</span>
                    <span>◷ {t.publishTime}</span>
                    <span>▣ {t.publishSafe}</span>
                  </div>
                  {!feed.isDefault && (
                    <div className={styles.feedIdNote}>
                      <span>{t.publishFeedIdNote}</span>
                      <div className={styles.feedIdValue}>
                        <code>{feed.id}</code>
                        <button type="button" className={styles.secondaryButton} onClick={copyId}>
                          {t.copy}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className={`${styles.section} ${styles.sectionNoDivider}`}>
                  <h3 className={styles.sectionTitle}>{t.howItWorks}</h3>
                  <ol className={styles.howSteps}>
                    <li>{t.howStep1}</li>
                    <li>{t.howStep2}</li>
                    <li>{t.howStep3}</li>
                  </ol>
                </div>

                {!isMedia && (
                <div className={styles.publishCard}>
                  <h3>{t.defaultLabel}</h3>
                  <p>{t.defaultHelp}</p>
                  {feed.isDefault ? (
                    <span className={`${styles.badge} ${styles.badgeBrand}`}>{t.isDefault}</span>
                  ) : (
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      disabled={mediaFetcher.state !== "idle"}
                      onClick={() => submitMedia({ intent: "setDefault" })}
                    >
                      {t.makeDefault}
                    </button>
                  )}
                </div>
                )}

                {!isMedia && (
                <div className={styles.publishCard}>
                  <h3>{t.option2Title}</h3>
                  <p>{t.option2Body}</p>
                  <a className={styles.secondaryButton} href={data.enableEmbedUrl} target="_top">
                    {t.enableEmbed}
                  </a>
                </div>
                )}
              </>
            )}
          </div>

          <div className={styles.panelFooter}>
            {stepIndex > 0 ? (
              <button type="button" className={styles.secondaryButton} onClick={() => setStep(steps[stepIndex - 1][0])}>
                {t.back}
              </button>
            ) : (
              <span />
            )}
            <button type="button" className={styles.primaryButton} onClick={goNext} disabled={saving}>
              {step === "publish" ? t.complete : t.next}
            </button>
          </div>
        </aside>

        <section className={styles.preview} aria-label="Preview">
          <div className={styles.previewToolbar}>
            <DeviceToggle inline />
          </div>
          <div className={styles.previewStage}>
            <FeedPreview
              settings={settings}
              device={device}
              posts={previewPosts}
              emptyText={t.previewEmpty}
              profile={profile}
              stories={data.stories}
            />
          </div>
        </section>
      </div>
    </div>
  );
}
