import { useEffect, useRef, useState } from "react";
import type {
  ActionFunctionArgs,
  HeadersFunction,
  LoaderFunctionArgs,
} from "react-router";
import { useFetcher, useLoaderData, useNavigate } from "react-router";
import { SaveBar, useAppBridge } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";
import { boundary } from "@shopify/shopify-app-react-router/server";
import {
  getInstagramAccount,
  ensureFreshInstagramMedia,
  getAllInstagramPosts,
  isInstagramAuthError,
  markInstagramConnectionInvalid,
  syncInstagramPosts,
  disconnectInstagramAccount,
  setInstagramPostPinned,
  setInstagramPostHidden,
  setInstagramPostsHiddenBulk,
  reorderInstagramPosts,
  countUnsyncedInstagramPosts,
} from "../instagram.server";
import {
  getFeedByIdOrDefault,
  mobileFeedSettings,
  withSharedHeading,
  saveFeed,
  updateFeedMeta,
  type FeedInput,
} from "../feed.server";
import LayoutPreview from "../components/LayoutPreview";
import PlanBadge from "../components/PlanBadge";
import UpgradeModal, { type UpgradePrompt } from "../components/UpgradeModal";
import LayoutPreviewModal from "../components/LayoutPreviewModal";
import type { PreviewPost, PreviewSettings } from "../components/FeedPreview";
import type { PreviewProfile } from "../components/LayoutPreview";
import { canUseAdvancedSettings, canUseLayout, isComingSoon, layoutPlan, normalizePlan } from "../plans";
import { getCachedPlanHandle, getPostLimitForPlan } from "../plan-limits.server";
import { resolveMediaUrl } from "../uploads.server";
import { getCustomMedia } from "../custom-media.server";
import { getYouTubeThumbnailUrl } from "../youtube";
import { getThemeStatus } from "../theme-status.server";
import {
  addCollectionTag,
  addProductTag,
  canUseProductTagging,
  getProductTagsForPosts,
  removeProductTag,
  type CollectionSearchResult,
  type ProductSearchResult,
} from "../product-tags.server";
import { resolveLocale, getDictionary } from "../i18n/resolve.server";
import { interpolate } from "../i18n/format";
import type { ProductTaggerDictionary } from "../components/ProductTagger";
import PageFooter from "../components/PageFooter";
import ProductTagger from "../components/ProductTagger";
import styles from "../styles/main-feed.module.css";
import feedStyles from "../styles/main-feed.module.css?inline";

function relativeTime(iso: string, locale: string) {
  const diffSeconds = (new Date(iso).getTime() - Date.now()) / 1000;
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
  ];
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  for (const [unit, seconds] of units) {
    if (Math.abs(diffSeconds) >= seconds) {
      return rtf.format(Math.round(diffSeconds / seconds), unit);
    }
  }
  return rtf.format(0, "minute");
}

// Filename (without .liquid) of the app block in extensions/instagram-feed/blocks.
const THEME_APP_BLOCK_HANDLE = "instagram_feed";

const DEFAULT_FEED: FeedInput = {
  postsToShow: "own_posts",
  layout: "grid",
  title: "",
  postSpacing: "small",
  aspectRatio: "3:4",
  postFit: "cover",
  postShape: "rectangle",
  cornerRadius: 0,
  postSize: "medium",
  rowsDesktop: 2,
  colsDesktop: 4,
  rowsMobile: 2,
  colsMobile: 2,
};

/** Synced posts shown per page in the posts manager. */
const POSTS_PER_PAGE = 6;

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin, session } = await authenticate.admin(request);

  const themeStatusPromise = getThemeStatus(admin.graphql, session.shop);
  // Posts on Instagram that aren't synced yet (suggests "Sync now").
  const newPostsPromise = countUnsyncedInstagramPosts(session.shop);
  const instagramAccount = await getInstagramAccount(session.shop);
  let posts = instagramAccount ? await getAllInstagramPosts(session.shop) : [];
  // Renew Instagram's expiring media URLs (waits briefly only if some expired).
  if (instagramAccount && (await ensureFreshInstagramMedia(session.shop, posts))) {
    posts = await getAllInstagramPosts(session.shop);
  }
  // ?feed=<id> selects which feed to edit; without it (old links, the
  // Instagram OAuth callback) the shop's default feed is edited.
  const requestedFeedId = new URL(request.url).searchParams.get("feed");
  const feed = await getFeedByIdOrDefault(session.shop, requestedFeedId);
  const planHandle = await getCachedPlanHandle(session.shop);
  const canTagProducts = canUseProductTagging(planHandle);

  const tagsByPostKey = await getProductTagsForPosts(
    session.shop,
    posts.map((post) => post.id),
  );

  const locale = await resolveLocale(session.shop, request);
  const t = getDictionary(locale, "mainFeed");
  const tc = getDictionary(locale, "common");
  const tProduct = getDictionary<ProductTaggerDictionary>(locale, "productTagger");
  const tSetup = getDictionary(locale, "themeSetup");
  const tEditor = getDictionary(locale, "feedEditor");
  const tLayouts = getDictionary(locale, "layouts");
  const tPlans = getDictionary(locale, "plans");
  // null = couldn't read the theme (read_themes not approved yet): keep the steps.
  const themeStatus = await themeStatusPromise;
  const newPostCount = await newPostsPromise;

  // Theme editor deep link: opens the merchant's live theme on the home page
  // with our app block (extensions/instagram-feed/blocks/instagram_feed.liquid)
  // already inserted into a new Apps section, ready to position and save.
  // eslint-disable-next-line no-undef
  const apiKey = process.env.SHOPIFY_API_KEY || "";
  const addBlockParams = new URLSearchParams({
    template: "index",
    addAppBlockId: `${apiKey}/${THEME_APP_BLOCK_HANDLE}`,
    target: "newAppsSection",
  });

  // Layout preview popup: the same data as the feed editor's preview -
  // uploaded media then Instagram posts (pinned first, visible only, capped
  // by the plan) and the feed's desktop / phone settings.
  const byPinnedThenPosition = <T extends { pinned: boolean; position: number }>(a: T, b: T) =>
    Number(b.pinned) - Number(a.pinned) || a.position - b.position;
  const customMedia = await getCustomMedia(session.shop);
  const previewCustom = [...customMedia]
    .filter((item) => !item.hidden)
    .sort(byPinnedThenPosition)
    .map((item) => {
      const isVideo = item.mediaType === "video";
      return {
        key: `custom-${item.id}`,
        thumb: isVideo ? getYouTubeThumbnailUrl(item.url) : resolveMediaUrl(item.url),
        isVideo,
        caption: item.caption,
        pinned: item.pinned,
        likeCount: null as number | null,
        commentsCount: null as number | null,
      };
    });
  const previewInstagram = [...posts]
    .filter((post) => !post.hidden)
    .sort(byPinnedThenPosition)
    .map((post) => ({
      key: post.id,
      thumb: post.thumbnailUrl
        ? resolveMediaUrl(post.thumbnailUrl)
        : post.mediaType === "VIDEO"
          ? null
          : resolveMediaUrl(post.mediaUrl),
      isVideo: post.mediaType === "VIDEO",
      caption: post.caption,
      pinned: post.pinned,
      likeCount: post.likeCount,
      commentsCount: post.commentsCount,
    }));
  const previewTags = await getProductTagsForPosts(
    session.shop,
    previewCustom.map((item) => item.key),
  );
  const previewMedia = [...previewCustom, ...previewInstagram]
    .sort((a, b) => Number(b.pinned) - Number(a.pinned))
    .slice(0, getPostLimitForPlan(planHandle))
    .map((item) => ({
      key: item.key,
      thumb: item.thumb,
      isVideo: item.isVideo,
      caption: item.caption,
      likeCount: item.likeCount,
      commentsCount: item.commentsCount,
      productCount: (previewTags.get(item.key) ?? tagsByPostKey.get(item.key) ?? []).length,
    }));
  const sharedFeed = feed ? withSharedHeading(feed) : null;
  // No feed saved yet: preview the look a new feed starts with.
  const starterLook = {
    ...DEFAULT_FEED,
    title: tLayouts.defaultTitle,
    showTitle: true,
    profileAvatar: true,
    profileName: true,
    profileFollow: true,
    profileFollowers: true,
    profilePosts: true,
  };
  const previewDesktop = sharedFeed
    ? { ...sharedFeed, title: sharedFeed.title ?? "", subtitle: sharedFeed.subtitle ?? "" }
    : starterLook;
  const phone = sharedFeed ? mobileFeedSettings(sharedFeed) : null;
  const previewMobile = phone ? { ...phone, title: phone.title ?? "", subtitle: phone.subtitle ?? "" } : previewDesktop;

  // Header of the layout preview popup, like the storefront's profile row.
  const count = (value: number | null | undefined, word: string, sample: string) =>
    value === null || value === undefined ? sample : `${new Intl.NumberFormat(locale).format(value)} ${word}`;
  const previewProfile: PreviewProfile = {
    name: instagramAccount?.username ?? "yourstore",
    avatar: instagramAccount?.profilePictureUrl ? resolveMediaUrl(instagramAccount.profilePictureUrl) : null,
    followers: count(instagramAccount?.followersCount, tLayouts.followersWord, tLayouts.sampleFollowers),
    posts: count(instagramAccount?.mediaCount, tLayouts.postsWord, tLayouts.samplePosts),
    follow: tLayouts.follow,
    title: tLayouts.defaultTitle,
  };

  return {
    shop: session.shop,
    previewProfile,
    previewMedia,
    previewDesktop,
    previewMobile,
    locale,
    t,
    tc,
    tProduct,
    tSetup,
    tEditor,
    tLayouts,
    tPlans,
    plan: normalizePlan(planHandle),
    feedMeta: feed
      ? {
          id: feed.id,
          name: feed.name,
          status: feed.status,
          isDefault: feed.isDefault,
        }
      : null,
    justCreated: new URL(request.url).searchParams.get("created") === "1",
    themeSetup: {
      addBlockUrl: `https://${session.shop}/admin/themes/current/editor?${addBlockParams.toString()}`,
      storefrontUrl: `https://${session.shop}`,
      editorUrl: `https://${session.shop}/admin/themes/current/editor`,
      blockAdded: themeStatus?.blockAdded === true,
    },
    instagram: instagramAccount
      ? {
          connected: true as const,
          username: instagramAccount.username,
          lastSyncedAt: instagramAccount.updatedAt.toISOString(),
          needsReconnect: instagramAccount.tokenExpiresAt < new Date(),
          newPostCount,
        }
      : { connected: false as const },
    posts: posts.map((post) => ({
      ...post,
      mediaUrl: resolveMediaUrl(post.mediaUrl),
      thumbnailUrl: post.thumbnailUrl ? resolveMediaUrl(post.thumbnailUrl) : null,
      productTags: tagsByPostKey.get(post.id) ?? [],
    })),
    feed: feed ?? DEFAULT_FEED,
    canTagProducts,
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const formData = await request.formData();
  const intent = formData.get("intent");
  const locale = await resolveLocale(session.shop, request);
  const t = getDictionary(locale, "mainFeed");

  if (intent === "sync") {
    try {
      const syncedCount = await syncInstagramPosts(session.shop);
      return { type: "sync" as const, syncedCount };
    } catch (error) {
      // Instagram refused the token: show the reconnect message instead of
      // an error page, and keep showing the Reconnect banner from now on.
      if (isInstagramAuthError(error)) {
        await markInstagramConnectionInvalid(session.shop);
        return { type: "syncError" as const, reason: "reconnect" as const };
      }
      console.error("Instagram sync failed:", error);
      return { type: "syncError" as const, reason: "failed" as const };
    }
  }

  if (intent === "disconnectInstagram") {
    await disconnectInstagramAccount(session.shop);
    return { type: "disconnect" as const };
  }

  if (intent === "pinPost") {
    const id = String(formData.get("id"));
    const pinned = formData.get("pinned") === "true";
    await setInstagramPostPinned(id, pinned);
    return { type: "updated" as const };
  }

  if (intent === "hidePost") {
    const id = String(formData.get("id"));
    const hidden = formData.get("hidden") === "true";
    await setInstagramPostHidden(id, hidden);
    return { type: "updated" as const };
  }

  if (intent === "bulkHidePosts") {
    const ids = String(formData.get("ids") ?? "")
      .split(",")
      .filter(Boolean);
    const hidden = formData.get("hidden") === "true";
    await setInstagramPostsHiddenBulk(session.shop, ids, hidden);
    return { type: "updated" as const };
  }

  if (intent === "reorderPosts") {
    const order = String(formData.get("order") ?? "")
      .split(",")
      .filter(Boolean);
    await reorderInstagramPosts(session.shop, order);
    return { type: "updated" as const };
  }

  if (intent === "tagProduct") {
    const planHandle = await getCachedPlanHandle(session.shop);
    if (!canUseProductTagging(planHandle)) {
      return { type: "error" as const, error: t.errorProductPlanRequired };
    }

    const postId = String(formData.get("id"));
    await addProductTag(session.shop, postId, {
      id: String(formData.get("productId")),
      handle: String(formData.get("productHandle")),
      title: String(formData.get("productTitle")),
      price: String(formData.get("productPrice")),
      currencyCode: String(formData.get("productCurrencyCode")),
      imageUrl: formData.get("productImageUrl")
        ? String(formData.get("productImageUrl"))
        : null,
      variantId: String(formData.get("productVariantId")),
    });
    return { type: "updated" as const };
  }

  if (intent === "tagCollection") {
    const planHandle = await getCachedPlanHandle(session.shop);
    if (!canUseProductTagging(planHandle)) {
      return { type: "error" as const, error: t.errorProductPlanRequired };
    }

    const postId = String(formData.get("id"));
    await addCollectionTag(session.shop, postId, {
      id: String(formData.get("collectionId")),
      handle: String(formData.get("collectionHandle")),
      title: String(formData.get("collectionTitle")),
      imageUrl: formData.get("collectionImageUrl")
        ? String(formData.get("collectionImageUrl"))
        : null,
    });
    return { type: "updated" as const };
  }

  if (intent === "untagProduct") {
    const tagId = String(formData.get("tagId"));
    await removeProductTag(session.shop, tagId);
    return { type: "updated" as const };
  }

  if (intent === "saveFeed") {
    const feedId = formData.get("feedId") ? String(formData.get("feedId")) : null;
    const feedName = formData.get("feedName");
    const planHandle = await getCachedPlanHandle(session.shop);
    const current = await getFeedByIdOrDefault(session.shop, feedId);
    const layout = String(formData.get("layout"));
    // A layout above the plan can't be chosen (a feed already using one, e.g.
    // after a downgrade, can still be saved unchanged).
    if (layout !== current?.layout && !canUseLayout(layout, planHandle)) {
      return { type: "error" as const, error: t.errorLayoutLocked };
    }
    // Advanced settings (posts to show, size, fit, shape) are Basic+: on Free
    // the stored values are kept.
    const advanced = canUseAdvancedSettings(planHandle);
    const keep = (key: "postsToShow" | "postFit" | "postShape" | "postSize", fallback: string) =>
      advanced || !current ? String(formData.get(key) ?? fallback) : current[key];
    const feed = await saveFeed(session.shop, {
      postsToShow: keep("postsToShow", "own_posts"),
      layout,
      title: String(formData.get("title") ?? ""),
      postSpacing: String(formData.get("postSpacing")),
      aspectRatio: String(formData.get("aspectRatio")),
      postFit: keep("postFit", "cover"),
      postShape: keep("postShape", "rectangle"),
      cornerRadius: Number(formData.get("cornerRadius")),
      postSize: keep("postSize", "medium"),
      rowsDesktop: Number(formData.get("rowsDesktop")),
      colsDesktop: Number(formData.get("colsDesktop")),
      rowsMobile: Number(formData.get("rowsMobile")),
      colsMobile: Number(formData.get("colsMobile")),
    }, feedId);
    if (typeof feedName === "string") {
      await updateFeedMeta(session.shop, feed.id, { name: feedName });
    }
    return { type: "saveFeed" as const, feed };
  }

  throw new Response("Unknown intent", { status: 400 });
};

export default function Index() {
  const fetcher = useFetcher<typeof action>();
  const postFetcher = useFetcher<typeof action>();
  const {
    shop,
    instagram,
    posts,
    feed,
    canTagProducts,
    locale,
    t,
    tc,
    tProduct,
    tSetup,
    tEditor,
    tLayouts,
    tPlans,
    plan,
    feedMeta,
    justCreated,
    themeSetup,
    previewProfile,
    previewMedia,
    previewDesktop,
    previewMobile,
  } = useLoaderData<typeof loader>();

  const shopify = useAppBridge();
  const navigate = useNavigate();
  // Clicking a layout above the plan opens the "Unlock <layout>" popup.
  const [upgrade, setUpgrade] = useState<UpgradePrompt>(null);
  // Clicking an available layout also opens a storefront preview of it.
  const [previewLayout, setPreviewLayout] = useState<string | null>(null);
  // Posts to show / size / fit / shape are Basic+ ("Advanced settings").
  const advancedAllowed = canUseAdvancedSettings(plan);
  const isSubmitting = ["loading", "submitting"].includes(fetcher.state);
  const isSyncing = isSubmitting && fetcher.formData?.get("intent") === "sync";
  const isSaving =
    isSubmitting && fetcher.formData?.get("intent") === "saveFeed";
  const isDisconnecting =
    isSubmitting && fetcher.formData?.get("intent") === "disconnectInstagram";
  const [postShape, setPostShape] = useState(feed.postShape);
  const [cornerRadius, setCornerRadius] = useState(String(feed.cornerRadius));
  const [confirmingDisconnect, setConfirmingDisconnect] = useState(false);
  // Shopify's "Unsaved changes" bar (Discard / Save) replaces the Save feed
  // button: it opens on the first edit in the feed settings form.
  const formRef = useRef<HTMLFormElement>(null);
  const [formDirty, setFormDirty] = useState(false);
  // Bumped by Discard to remount the form with the saved values.
  const [formVersion, setFormVersion] = useState(0);
  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    const markDirty = () => setFormDirty(true);
    // Capture phase: Polaris fields' change events may not bubble.
    form.addEventListener("input", markDirty, true);
    form.addEventListener("change", markDirty, true);
    return () => {
      form.removeEventListener("input", markDirty, true);
      form.removeEventListener("change", markDirty, true);
    };
  }, [formVersion]);
  const discardFormChanges = () => {
    setPostShape(feed.postShape);
    setCornerRadius(String(feed.cornerRadius));
    setFormVersion((version) => version + 1);
    setFormDirty(false);
  };
  const [postFilter, setPostFilter] = useState<"all" | "shown" | "hidden">(
    "all",
  );
  const [postPage, setPostPage] = useState(1);
  const [selectedPostIds, setSelectedPostIds] = useState<Set<string>>(
    new Set(),
  );
  const [taggingId, setTaggingId] = useState<string | null>(null);

  const togglePostPin = (id: string, pinned: boolean) =>
    postFetcher.submit(
      { intent: "pinPost", id, pinned: String(!pinned) },
      { method: "POST" },
    );

  const togglePostHide = (id: string, hidden: boolean) =>
    postFetcher.submit(
      { intent: "hidePost", id, hidden: String(!hidden) },
      { method: "POST" },
    );

  const tagProduct = (id: string, product: ProductSearchResult) =>
    postFetcher.submit(
      {
        intent: "tagProduct",
        id,
        productId: product.id,
        productHandle: product.handle,
        productTitle: product.title,
        productPrice: product.price,
        productCurrencyCode: product.currencyCode,
        productImageUrl: product.imageUrl ?? "",
        productVariantId: product.variantId,
      },
      { method: "POST" },
    );

  const tagCollection = (id: string, collection: CollectionSearchResult) =>
    postFetcher.submit(
      {
        intent: "tagCollection",
        id,
        collectionId: collection.id,
        collectionHandle: collection.handle,
        collectionTitle: collection.title,
        collectionImageUrl: collection.imageUrl ?? "",
      },
      { method: "POST" },
    );

  const untagProduct = (tagId: string) =>
    postFetcher.submit({ intent: "untagProduct", tagId }, { method: "POST" });

  const togglePostSelected = (id: string) =>
    setSelectedPostIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const applyBulkHide = (hidden: boolean) => {
    postFetcher.submit(
      {
        intent: "bulkHidePosts",
        ids: [...selectedPostIds].join(","),
        hidden: String(hidden),
      },
      { method: "POST" },
    );
    setSelectedPostIds(new Set());
  };

  const [orderedPosts, setOrderedPosts] = useState(() =>
    [...posts].sort((a, b) => a.position - b.position),
  );
  const dragIdRef = useRef<string | null>(null);

  useEffect(() => {
    setOrderedPosts([...posts].sort((a, b) => a.position - b.position));
  }, [posts]);

  const handleDragStart = (id: string) => (event: React.DragEvent) => {
    dragIdRef.current = id;
    event.dataTransfer.setData("text/plain", id);
    event.dataTransfer.effectAllowed = "move";
  };

  const handleDragOver = (event: React.DragEvent) => {
    event.preventDefault();
  };

  const handleDrop = (targetId: string) => (event: React.DragEvent) => {
    event.preventDefault();
    const draggedId = dragIdRef.current;
    dragIdRef.current = null;
    if (!draggedId || draggedId === targetId) return;

    const next = [...orderedPosts];
    const fromIndex = next.findIndex((item) => item.id === draggedId);
    const toIndex = next.findIndex((item) => item.id === targetId);
    if (fromIndex === -1 || toIndex === -1) return;

    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    setOrderedPosts(next);
    postFetcher.submit(
      { intent: "reorderPosts", order: next.map((item) => item.id).join(",") },
      { method: "POST" },
    );
  };

  useEffect(() => {
    if (fetcher.data?.type === "sync") {
      shopify.toast.show(
        interpolate(t.toastSynced, { count: fetcher.data.syncedCount }),
      );
    }
    if (fetcher.data?.type === "syncError") {
      shopify.toast.show(fetcher.data.reason === "reconnect" ? t.syncReconnectToast : t.syncFailedToast, {
        isError: true,
      });
    }
    if (fetcher.data?.type === "error") {
      shopify.toast.show(fetcher.data.error, { isError: true });
    }
    if (fetcher.data?.type === "saveFeed") {
      setFormDirty(false);
      shopify.toast.show(t.toastFeedSaved);
    }
    if (fetcher.data?.type === "disconnect") {
      shopify.toast.show(t.toastDisconnected);
    }
  }, [fetcher.data, shopify, t.toastSynced, t.toastFeedSaved, t.toastDisconnected, t.syncReconnectToast, t.syncFailedToast]);

  useEffect(() => {
    if (justCreated) shopify.toast.show(tEditor.toastCreated);
  }, [justCreated, shopify, tEditor.toastCreated]);

  const copyFeedId = async () => {
    if (!feedMeta) return;
    try {
      await navigator.clipboard.writeText(feedMeta.id);
      shopify.toast.show(tEditor.copied);
    } catch {
      window.prompt(tEditor.feedIdLabel, feedMeta.id);
    }
  };

  const previewImages = posts
    .filter((post) => !post.hidden)
    .map((post) => post.thumbnailUrl ?? (post.mediaType === "VIDEO" ? null : post.mediaUrl))
    .filter((url): url is string => Boolean(url))
    .slice(0, 8);

  // Layout preview popup: the feed's saved look (as in the feed editor)
  // with the clicked layout.
  const previewPosts: PreviewPost[] = previewMedia;
  const previewSettingsFor = (layout: string | null, mobile: boolean): PreviewSettings | null => {
    const base = mobile ? previewMobile : previewDesktop;
    if (!layout || !base) return null;
    return { ...(base as unknown as PreviewSettings), layout };
  };

  const syncPosts = () =>
    fetcher.submit({ intent: "sync" }, { method: "POST" });

  const disconnectInstagram = () => {
    setConfirmingDisconnect(false);
    fetcher.submit({ intent: "disconnectInstagram" }, { method: "POST" });
  };

  const saveFeedForm = (formData: FormData) => {
    formData.set("intent", "saveFeed");
    fetcher.submit(formData, { method: "POST" });
  };

  const filteredPosts = orderedPosts.filter((post) =>
    postFilter === "shown"
      ? !post.hidden
      : postFilter === "hidden"
        ? post.hidden
        : true,
  );
  // 6 posts per page; the page is kept in range when posts are hidden,
  // filtered or removed by a sync.
  const pageCount = Math.max(1, Math.ceil(filteredPosts.length / POSTS_PER_PAGE));
  const currentPage = Math.min(postPage, pageCount);
  const visiblePosts = filteredPosts.slice(
    (currentPage - 1) * POSTS_PER_PAGE,
    currentPage * POSTS_PER_PAGE,
  );

  return (
    <s-page heading={t.pageTitle} inlineSize="large">
      <style>{feedStyles}</style>
      <SaveBar id="main-feed-save-bar" open={formDirty}>
        <button
          {...{ variant: "primary", loading: isSaving ? "" : undefined }}
          disabled={isSubmitting}
          onClick={() => formRef.current?.requestSubmit()}
        >
          {t.saveBarSave}
        </button>
        <button disabled={isSubmitting} onClick={discardFormChanges}>
          {t.discardButton}
        </button>
      </SaveBar>
      <LayoutPreviewModal
        layoutName={previewLayout ? interpolate(t.layoutPreviewTitle, { layout: tLayouts[previewLayout] ?? previewLayout }) : null}
        desktop={previewSettingsFor(previewLayout, false)}
        mobile={previewSettingsFor(previewLayout, true)}
        posts={previewPosts}
        profile={previewProfile}
        t={t}
        onClose={() => setPreviewLayout(null)}
      />
      <UpgradeModal
        prompt={upgrade}
        tp={tPlans}
        onClose={() => setUpgrade(null)}
        onUpgrade={() => {
          setUpgrade(null);
          navigate("/app/billing");
        }}
      />
      <div className={styles.workspace}>
        <div className={styles.pageHeader}>
          <div>
            <a
              href="/app/feeds"
              onClick={(event) => {
                event.preventDefault();
                navigate("/app/feeds");
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                marginBottom: 6,
                color: "#786c82",
                fontWeight: 600,
                textDecoration: "none",
              }}
            >
              <span aria-hidden="true">←</span> {tEditor.backToFeeds}
            </a>
            <h1>
              {feedMeta?.name ?? t.heroHeading}
              {feedMeta?.isDefault && (
                <span className={styles.feedBadge}>{tEditor.defaultBadge}</span>
              )}
              {feedMeta?.status === "paused" && (
                <span className={`${styles.feedBadge} ${styles.feedBadgeMuted}`}>
                  {tEditor.pausedBadge}
                </span>
              )}
            </h1>
            <p>{t.heroSubtitle}</p>
          </div>
        </div>

        <section
          className={styles.connection}
          aria-label={t.connectionAriaLabel}
        >
          <div className={styles.connectionInfo}>
            <img className={styles.instagramMark} src="/app-logo.png" alt="" width={48} height={48} />
            <div className={styles.connectionCopy}>
              <div className={styles.connectionTitle}>
                <h2>
                  {instagram.connected
                    ? `@${instagram.username}`
                    : t.connectTitle}
                </h2>
                <span
                  className={
                    instagram.connected ? styles.connected : styles.disconnected
                  }
                >
                  <span aria-hidden="true" />
                  {instagram.connected ? t.connectedBadge : t.disconnectedBadge}
                </span>
              </div>
              <p>
                {instagram.connected
                  ? t.connectedSubtitle
                  : t.disconnectedSubtitle}
              </p>
              {instagram.connected && (
                <p className={styles.connectionSyncedAt}>
                  {t.syncedPrefix} {relativeTime(instagram.lastSyncedAt, locale)}
                </p>
              )}
            </div>
          </div>
          <div className={styles.connectionAction}>
            {instagram.connected ? (
              <div className={styles.connectionActions}>
                {instagram.needsReconnect ? (
                  <s-button
                    href={`/instagram/connect?shop=${encodeURIComponent(shop)}`}
                    target="_top"
                    icon="connect"
                  >
                    {t.reconnectButton}
                  </s-button>
                ) : (
                  <s-button
                    onClick={syncPosts}
                    icon="refresh"
                    accessibilityLabel={t.syncButtonAria}
                    disabled={isSubmitting}
                    {...(isSyncing ? { loading: true } : {})}
                  >
                    {t.syncButton}
                  </s-button>
                )}
                <button
                  type="button"
                  className={styles.disconnectLink}
                  disabled={isSubmitting}
                  onClick={() => setConfirmingDisconnect(true)}
                >
                  {t.disconnectLink}
                </button>
              </div>
            ) : (
              <div className="nr-instagram-btn">
                <s-button
                  href={`/instagram/connect?shop=${encodeURIComponent(shop)}`}
                  target="_top"
                  variant="primary"
                  icon="connect"
                >
                  {t.connectButton}
                </s-button>
              </div>
            )}
          </div>
        </section>

        {/* Always a reminder to sync; the bigger banner below when new posts are found. */}
        {instagram.connected &&
          !instagram.needsReconnect &&
          (instagram.newPostCount === 0 || fetcher.data?.type === "sync") && (
            <div className={styles.syncTip} role="note">
              <s-icon type="info" size="small" />
              <span>{t.syncTip}</span>
              <button type="button" className={styles.syncTipButton} onClick={syncPosts} disabled={isSubmitting}>
                {isSyncing ? "…" : t.syncButton}
              </button>
            </div>
          )}

        {instagram.connected &&
          !instagram.needsReconnect &&
          instagram.newPostCount > 0 &&
          fetcher.data?.type !== "sync" && (
            <div className={`${styles.inlineBanner} ${styles.infoBanner}`} role="status">
              <strong>{t.newPostsHeading}</strong>
              <span>
                {interpolate(t.newPostsBody, {
                  count: instagram.newPostCount,
                  username: instagram.username,
                })}
              </span>
              <div className={styles.bannerActions}>
                <s-button
                  variant="primary"
                  icon="refresh"
                  onClick={syncPosts}
                  disabled={isSubmitting}
                  {...(isSyncing ? { loading: true } : {})}
                >
                  {t.newPostsButton}
                </s-button>
              </div>
            </div>
          )}

        {instagram.connected && instagram.needsReconnect && (
          <div className={`${styles.inlineBanner} ${styles.warningBanner}`}>
            <strong>{t.reconnectBannerHeading}</strong>
            <span>{t.reconnectBannerBody}</span>
            <div className={styles.bannerActions}>
              <s-button
                href={`/instagram/connect?shop=${encodeURIComponent(shop)}`}
                target="_top"
                variant="primary"
                icon="connect"
              >
                {t.reconnectButton}
              </s-button>
            </div>
          </div>
        )}

        {confirmingDisconnect && (
          <div className={`${styles.inlineBanner} ${styles.criticalBanner}`}>
            <strong>{t.disconnectConfirmHeading}</strong>
            <span>{t.disconnectConfirmBody}</span>
            <div className={styles.bannerActions}>
              <button
                type="button"
                className={styles.bannerConfirmButton}
                disabled={isDisconnecting}
                onClick={disconnectInstagram}
              >
                {t.disconnectConfirmYes}
              </button>
              <button
                type="button"
                className={styles.bannerCancelButton}
                onClick={() => setConfirmingDisconnect(false)}
              >
                {t.disconnectConfirmCancel}
              </button>
            </div>
          </div>
        )}

        <section
          className={styles.themeSetup}
          aria-labelledby="theme-setup-heading"
        >
          <div className={styles.themeSetupHeader}>
            <div>
              <h2 id="theme-setup-heading" className={styles.themeSetupTitle}>
                {tSetup.heading}
                {themeSetup.blockAdded && (
                  <span className={styles.themeAddedPill}>{tSetup.addedPill}</span>
                )}
              </h2>
              <p>{themeSetup.blockAdded ? tSetup.addedSubtitle : tSetup.subtitle}</p>
            </div>
            <div className={styles.themeSetupActions}>
              {themeSetup.blockAdded ? (
                <s-button href={themeSetup.editorUrl} target="_top" icon="theme-edit">
                  {tSetup.openEditorButton}
                </s-button>
              ) : (
                <s-button
                  href={themeSetup.addBlockUrl}
                  target="_top"
                  variant="primary"
                  icon="theme-edit"
                >
                  {tSetup.addButton}
                </s-button>
              )}
              <s-button
                href={themeSetup.storefrontUrl}
                target="_blank"
                icon="view"
              >
                {tSetup.previewButton}
              </s-button>
            </div>
          </div>

          {feedMeta && (
            <div className={styles.feedIdBox}>
              <div>
                <strong>{tEditor.feedIdLabel}</strong>
                <span>{tEditor.feedIdHelp}</span>
              </div>
              <div className={styles.feedIdValue}>
                <code>{feedMeta.id}</code>
                <s-button icon="clipboard" onClick={copyFeedId}>
                  {tEditor.copy}
                </s-button>
              </div>
            </div>
          )}

          {!themeSetup.blockAdded && (
            <ol className={styles.themeSetupSteps}>
              {[1, 2, 3, 4].map((step) => (
                <li key={step}>
                  <span className={styles.themeSetupStepNumber} aria-hidden="true">
                    {step}
                  </span>
                  <div>
                    <strong>{tSetup[`step${step}Title`]}</strong>
                    <span>{tSetup[`step${step}Body`]}</span>
                  </div>
                </li>
              ))}
            </ol>
          )}

          <details className={styles.themeSetupManual}>
            <summary>{tSetup.manualHeading}</summary>
            <ol>
              <li>{tSetup.manual1}</li>
              <li>{tSetup.manual2}</li>
              <li>{tSetup.manual3}</li>
              <li>{tSetup.manual4}</li>
            </ol>
            <p>{tSetup.helpNote}</p>
          </details>
        </section>

        <div className={styles.editor}>
          <form
            key={formVersion}
            ref={formRef}
            id="feed-form"
            className={styles.settings}
            onSubmit={(event) => {
              event.preventDefault();
              saveFeedForm(new FormData(event.currentTarget));
            }}
          >
            <div className={styles.panelHeader}>
              <div className={styles.headingIcon} aria-hidden="true">
                <s-icon type="settings" size="small" />
              </div>
              <div>
                <h2>{t.feedSettingsHeading}</h2>
                <p>{t.feedSettingsSubtitle}</p>
              </div>
            </div>

            <section
              className={styles.settingsSection}
              aria-labelledby="layout-heading"
            >
              <h3 id="layout-heading">{t.layoutSectionHeading}</h3>
              {feedMeta && <input type="hidden" name="feedId" value={feedMeta.id} />}
              <div className={styles.fieldGrid}>
                {feedMeta && (
                  <div className={styles.fullWidth}>
                    <s-text-field
                      label={tEditor.feedNameLabel}
                      name="feedName"
                      defaultValue={feedMeta.name}
                      maxLength={120}
                    />
                  </div>
                )}
                <s-select
                  label={t.postsToShowLabel}
                  name="postsToShow"
                  value={feed.postsToShow}
                  disabled={!advancedAllowed || undefined}
                  details={advancedAllowed ? undefined : t.advancedPlanDetail}
                >
                  <s-option value="own_posts">{t.ownPostsOption}</s-option>
                  <s-option value="reels">{t.reelsOption}</s-option>
                </s-select>
                <s-text-field
                  label={t.feedTitleLabel}
                  name="title"
                  defaultValue={feed.title ?? ""}
                  placeholder={t.feedTitlePlaceholder}
                />
                <fieldset
                  className={`${styles.layoutField} ${styles.fullWidth}`}
                >
                  <legend>{t.layoutLegend}</legend>
                  <div className={styles.layoutOptions}>
                    {(
                      [
                        "grid",
                        "slider",
                        "masonry",
                        "highlight",
                        "coverflow",
                        "collage",
                        "list",
                        "floating",
                      ] as const
                    ).map((layout) => {
                      // Same labels as the feed builder: Basic/Pro on layouts above
                      // the plan, "Coming soon" on unreleased ones. Neither can be
                      // picked, except the layout the feed already uses.
                      const current = feed.layout === layout;
                      const soon = isComingSoon(layout) && !current;
                      const needs = layoutPlan(layout);
                      const needsLabel = needs === "pro" ? tPlans.badgePro : tPlans.badgeBasic;
                      const locked = !soon && !canUseLayout(layout, plan);
                      return (
                      // Locked tiles: the radio is disabled, so the label takes the click
                      // that opens the upgrade popup (keyboard users get the title hint).
                      // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
                      <label
                        key={layout}
                        className={`${styles.layoutOption} ${soon || (locked && !current) ? styles.layoutOptionLocked : ""} ${locked && !current ? styles.layoutOptionUpgrade : ""}`}
                        title={soon ? tLayouts.comingSoon : locked ? interpolate(tPlans.upgradeTo, { plan: needsLabel }) : undefined}
                        onClick={
                          locked && !current && needs !== "free"
                            ? (event) => {
                                event.preventDefault();
                                setUpgrade({ layout: tLayouts[layout] ?? layout, plan: needs });
                              }
                            : undefined
                        }
                      >
                        <input
                          type="radio"
                          name="layout"
                          value={layout}
                          defaultChecked={current}
                          disabled={!current && (soon || locked)}
                          // A click (or Space) on an available layout also opens its preview.
                          onClick={() => setPreviewLayout(layout)}
                        />
                        {soon ? (
                          <span className={styles.layoutSoonBadge}>{tLayouts.comingSoon}</span>
                        ) : (
                          locked && (
                            <PlanBadge
                              plan={needs}
                              label={needsLabel}
                              style={{ position: "absolute", top: -7, right: -5, zIndex: 2, boxShadow: "0 0 0 2px #fff" }}
                            />
                          )
                        )}
                        <span className={styles.layoutTile}>
                          <span className={styles.layoutPreviewMini} aria-hidden="true">
                            <LayoutPreview
                              layout={layout}
                              images={previewImages}
                              height={64}
                            />
                          </span>
                          <span>{tLayouts[layout]}</span>
                        </span>
                      </label>
                      );
                    })}
                  </div>
                </fieldset>
                <s-select
                  label={t.postSpacingLabel}
                  name="postSpacing"
                  value={feed.postSpacing}
                >
                  <s-option value="none">{t.spacingNone}</s-option>
                  <s-option value="small">{t.spacingSmall}</s-option>
                  <s-option value="medium">{t.spacingMedium}</s-option>
                  <s-option value="large">{t.spacingLarge}</s-option>
                </s-select>
                <s-select
                  label={t.postSizeLabel}
                  name="postSize"
                  value={feed.postSize}
                  disabled={!advancedAllowed || undefined}
                  details={advancedAllowed ? undefined : t.advancedPlanDetail}
                >
                  <s-option value="small">{t.sizeSmall}</s-option>
                  <s-option value="medium">{t.sizeMedium}</s-option>
                  <s-option value="large">{t.sizeLarge}</s-option>
                  <s-option value="xlarge">{t.sizeXLarge}</s-option>
                </s-select>
              </div>
            </section>

            <section
              className={styles.settingsSection}
              aria-labelledby="appearance-heading"
            >
              <h3 id="appearance-heading">{t.appearanceSectionHeading}</h3>
              <div className={styles.fieldGrid}>
                <s-select
                  label={t.formatLabel}
                  name="aspectRatio"
                  value={feed.aspectRatio}
                >
                  <s-option value="1:1">1:1</s-option>
                  <s-option value="3:4">3:4</s-option>
                  <s-option value="4:5">4:5</s-option>
                  <s-option value="9:16">9:16</s-option>
                  <s-option value="1:2">1:2</s-option>
                  <s-option value="1:3">1:3</s-option>
                  <s-option value="1:4">1:4</s-option>
                </s-select>
                <s-select
                  label={t.imageFitLabel}
                  name="postFit"
                  value={feed.postFit}
                  disabled={!advancedAllowed || undefined}
                  details={advancedAllowed ? undefined : t.advancedPlanDetail}
                >
                  <s-option value="cover">{t.fitCover}</s-option>
                  <s-option value="contain">{t.fitContain}</s-option>
                </s-select>
                <s-select
                  label={t.shapeLabel}
                  name="postShape"
                  value={postShape}
                  onChange={(event) => setPostShape(event.currentTarget.value)}
                  disabled={!advancedAllowed || undefined}
                  details={advancedAllowed ? undefined : t.advancedPlanDetail}
                >
                  <s-option value="rectangle">{t.shapeRectangle}</s-option>
                  <s-option value="circle">{t.shapeCircle}</s-option>
                </s-select>
                <div>
                  {postShape === "circle" && (
                    <input
                      type="hidden"
                      name="cornerRadius"
                      value={cornerRadius}
                    />
                  )}
                  <s-number-field
                    label={t.cornerRadiusLabel}
                    name="cornerRadius"
                    value={cornerRadius}
                    onChange={(event) =>
                      setCornerRadius(event.currentTarget.value)
                    }
                    min={0}
                    max={50}
                    disabled={postShape === "circle"}
                  />
                </div>
              </div>
            </section>

            <section
              className={styles.settingsSection}
              aria-labelledby="dimensions-heading"
            >
              <h3 id="dimensions-heading">{t.dimensionsSectionHeading}</h3>
              <div className={styles.dimensions}>
                <div className={styles.dimensionGroup}>
                  <div className={styles.deviceLabel}>
                    <s-icon type="desktop" size="small" />
                    <span>{t.desktopLabel}</span>
                  </div>
                  <div className={styles.fieldGrid}>
                    <s-number-field
                      label={t.rowsLabel}
                      name="rowsDesktop"
                      defaultValue={String(feed.rowsDesktop)}
                    />
                    <s-number-field
                      label={t.columnsLabel}
                      name="colsDesktop"
                      defaultValue={String(feed.colsDesktop)}
                    />
                  </div>
                </div>
                <div className={styles.dimensionGroup}>
                  <div className={styles.deviceLabel}>
                    <s-icon type="mobile" size="small" />
                    <span>{t.mobileLabel}</span>
                  </div>
                  <div className={styles.fieldGrid}>
                    <s-number-field
                      label={t.rowsLabel}
                      name="rowsMobile"
                      defaultValue={String(feed.rowsMobile)}
                    />
                    <s-number-field
                      label={t.columnsLabel}
                      name="colsMobile"
                      defaultValue={String(feed.colsMobile)}
                    />
                  </div>
                </div>
              </div>
            </section>
          </form>

          <section className={styles.gallery} aria-labelledby="posts-heading">
            <div className={styles.galleryHeader}>
              <div>
                <div className={styles.galleryTitle}>
                  <h2 id="posts-heading">{t.postsHeading}</h2>
                  <span className={styles.count}>{posts.length}</span>
                </div>
                <p>{t.postsSubtitle}</p>
                <p className={styles.sharedNote}>{tEditor.sharedPostsNote}</p>
              </div>
              <span className={styles.gallerySource}>
                <s-icon type="image" size="small" />
                {t.instagramSourceLabel}
              </span>
            </div>
            {posts.length > 0 ? (
              <>
                <div className={styles.galleryHint}>
                  <s-icon type="drag-handle" size="small" />
                  <span>{t.galleryHint}</span>
                </div>

                <div className={styles.filterTabs}>
                  {(
                    [
                      ["all", interpolate(t.filterAll, { count: posts.length })],
                      [
                        "shown",
                        interpolate(t.filterShown, {
                          count: posts.filter((p) => !p.hidden).length,
                        }),
                      ],
                      [
                        "hidden",
                        interpolate(t.filterHidden, {
                          count: posts.filter((p) => p.hidden).length,
                        }),
                      ],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      className={
                        postFilter === value
                          ? styles.filterTabActive
                          : styles.filterTab
                      }
                      onClick={() => {
                        setPostFilter(value);
                        setPostPage(1);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {selectedPostIds.size > 0 && (
                  <div className={styles.bulkBar}>
                    <span>
                      {interpolate(t.selectedCount, { count: selectedPostIds.size })}
                    </span>
                    <button
                      type="button"
                      className={styles.bulkButton}
                      onClick={() => applyBulkHide(false)}
                    >
                      {t.showSelected}
                    </button>
                    <button
                      type="button"
                      className={styles.bulkButton}
                      onClick={() => applyBulkHide(true)}
                    >
                      {t.hideSelected}
                    </button>
                    <button
                      type="button"
                      className={styles.bulkButton}
                      onClick={() => setSelectedPostIds(new Set())}
                    >
                      {t.clearSelection}
                    </button>
                  </div>
                )}

                <div className={styles.postGrid}>
                  {visiblePosts.map((post, index) => {
                    const mediaIcon =
                      post.mediaType === "VIDEO"
                        ? "video"
                        : post.mediaType === "CAROUSEL_ALBUM"
                          ? "images"
                          : "image";
                    const mediaLabel =
                      post.mediaType === "VIDEO"
                        ? t.reelLabel
                        : post.mediaType === "CAROUSEL_ALBUM"
                          ? t.carouselLabel
                          : t.photoLabel;
                    return (
                      <div
                        key={post.id}
                        className={styles.postCard}
                        draggable={postFetcher.state === "idle"}
                        onDragStart={handleDragStart(post.id)}
                        onDragEnd={() => {
                          dragIdRef.current = null;
                        }}
                        onDragOver={handleDragOver}
                        onDrop={handleDrop(post.id)}
                      >
                        <div className={styles.postImage}>
                          <input
                            type="checkbox"
                            className={styles.postCheckbox}
                            checked={selectedPostIds.has(post.id)}
                            onChange={() => togglePostSelected(post.id)}
                            aria-label={t.selectPostAria}
                          />
                          <img
                            src={post.thumbnailUrl ?? post.mediaUrl}
                            alt={post.caption || `${mediaLabel} ${index + 1}`}
                            className={
                              post.hidden ? styles.hiddenImage : undefined
                            }
                            loading="lazy"
                            draggable={false}
                            onError={(event) => {
                              const img = event.currentTarget;
                              img.onerror = null;
                              const fallback =
                                "data:image/svg+xml;utf8," +
                                encodeURIComponent(
                                  '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="300" viewBox="0 0 240 300"><rect width="240" height="300" fill="#f1f2f3"/><rect x="92" y="128" width="56" height="44" rx="4" fill="none" stroke="#b5b8bd" stroke-width="2"/><circle cx="107" cy="141" r="5" fill="#b5b8bd"/><path d="m93 164 18-15 14 11 12-10 10 12" fill="none" stroke="#b5b8bd" stroke-width="2"/></svg>',
                                );
                              if (img.src !== fallback) img.src = fallback;
                            }}
                          />
                          <span
                            className={styles.mediaBadge}
                            aria-label={mediaLabel}
                          >
                            <s-icon type={mediaIcon} size="small" />
                          </span>
                          <div className={styles.postBadges}>
                            {post.pinned && (
                              <span className={styles.pinnedBadge}>{t.pinnedBadge}</span>
                            )}
                            {post.hidden && (
                              <span className={styles.hiddenBadge}>{t.hiddenBadge}</span>
                            )}
                          </div>
                        </div>
                        <div className={styles.postToolbar}>
                          <span className={styles.postType}>
                            <s-icon type="drag-handle" size="small" />
                            {mediaLabel}
                          </span>
                          <div className={styles.postActions}>
                            <button
                              type="button"
                              className={
                                post.pinned
                                  ? styles.activeAction
                                  : styles.postAction
                              }
                              aria-label={
                                post.pinned ? t.unpinPost : t.pinPost
                              }
                              aria-pressed={post.pinned}
                              title={post.pinned ? t.unpinPost : t.pinPost}
                              disabled={postFetcher.state !== "idle"}
                              onClick={() =>
                                togglePostPin(post.id, post.pinned)
                              }
                            >
                              <s-icon
                                type={post.pinned ? "star-filled" : "star"}
                                size="small"
                              />
                            </button>
                            <button
                              type="button"
                              className={
                                post.hidden
                                  ? styles.activeAction
                                  : styles.postAction
                              }
                              aria-label={
                                post.hidden ? t.unhidePost : t.hidePost
                              }
                              aria-pressed={post.hidden}
                              title={post.hidden ? t.unhidePost : t.hidePost}
                              disabled={postFetcher.state !== "idle"}
                              onClick={() =>
                                togglePostHide(post.id, post.hidden)
                              }
                            >
                              <s-icon
                                type={
                                  post.hidden ? "eye-check-mark" : "eye-first"
                                }
                                size="small"
                              />
                            </button>
                          </div>
                        </div>

                        <div className={styles.productSection}>
                          <ProductTagger
                            tags={post.productTags}
                            open={taggingId === post.id}
                            onToggleOpen={() =>
                              setTaggingId(
                                taggingId === post.id ? null : post.id,
                              )
                            }
                            onTag={(product) => tagProduct(post.id, product)}
                            onTagCollection={(collection) =>
                              tagCollection(post.id, collection)
                            }
                            onUntag={untagProduct}
                            disabled={!canTagProducts}
                            t={tProduct}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {pageCount > 1 && (
                  <nav className={styles.pagination} aria-label={t.paginationLabel}>
                    <button
                      type="button"
                      className={styles.pageButton}
                      disabled={currentPage <= 1}
                      onClick={() => setPostPage(currentPage - 1)}
                      aria-label={t.previousPage}
                    >
                      <s-icon type="chevron-left" size="small" />
                    </button>
                    {Array.from({ length: pageCount }, (_, i) => i + 1).map((page) => (
                      <button
                        key={page}
                        type="button"
                        className={page === currentPage ? styles.pageButtonActive : styles.pageButton}
                        aria-current={page === currentPage ? "page" : undefined}
                        onClick={() => setPostPage(page)}
                      >
                        {page}
                      </button>
                    ))}
                    <button
                      type="button"
                      className={styles.pageButton}
                      disabled={currentPage >= pageCount}
                      onClick={() => setPostPage(currentPage + 1)}
                      aria-label={t.nextPage}
                    >
                      <s-icon type="chevron-right" size="small" />
                    </button>
                  </nav>
                )}
              </>
            ) : (
              <div className={styles.emptyState}>
                <div className={styles.emptyIllustration} aria-hidden="true">
                  <span />
                  <span />
                  <span />
                  <span />
                  <div>
                    <s-icon type="image" />
                  </div>
                </div>
                <h3>
                  {instagram.connected
                    ? t.emptyConnectedHeading
                    : t.emptyDisconnectedHeading}
                </h3>
                <p>
                  {instagram.connected
                    ? t.emptyConnectedBody
                    : t.emptyDisconnectedBody}
                </p>
              </div>
            )}
          </section>
        </div>
      </div>
      <PageFooter text={tc.footerRights} />
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
