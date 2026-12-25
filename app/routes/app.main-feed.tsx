import { useEffect, useState } from "react";
import type {
  ActionFunctionArgs,
  HeadersFunction,
  LoaderFunctionArgs,
} from "react-router";
import { useFetcher, useLoaderData, useNavigate } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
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
  ensureDefaultFeed,
  getFeedByIdOrDefault,
  listFeeds,
  saveFeedPostOrder,
  saveFeed,
  updateFeedMeta,
  type FeedInput,
} from "../feed.server";
import { canUseAdvancedSettings, canUseLayout, normalizePlan } from "../plans";
import { getCachedPlanHandle, getPostLimitForPlan } from "../plan-limits.server";
import { resolveMediaUrl } from "../uploads.server";
import { getCustomMedia } from "../custom-media.server";
import { getYouTubeThumbnailUrl } from "../youtube";
import { sortByFeedOrder, sortPostsBy } from "../feed-order";
import { instagramFeedSource } from "../media-source";
import { getThemeStatus } from "../theme-status.server";
import {
  addCollectionTag,
  addProductTag,
  canUseProductTagging,
  getProductTagsForPosts,
  removeProductTag,
} from "../product-tags.server";
import { resolveLocale, getDictionary } from "../i18n/resolve.server";
import { interpolate } from "../i18n/format";
import type { ProductTaggerDictionary } from "../components/ProductTagger";
import PageFooter from "../components/PageFooter";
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

/** Posts shown in the "Your posts" overview (the editor shows them all). */
const OVERVIEW_POSTS = 12;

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
  let feed = await getFeedByIdOrDefault(session.shop, requestedFeedId);
  // Connected but no feed yet (e.g. connected before this existed): create
  // the default feed so the posts show right away.
  if (!feed && instagramAccount) {
    await ensureDefaultFeed(session.shop);
    feed = await getFeedByIdOrDefault(session.shop, null);
  }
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

  // "Your posts": what the feed shows on computers - uploaded media then
  // Instagram posts (visible only, the feed's drag order and "Sort posts",
  // pinned first), capped by the plan. Editing happens in the feed editor.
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
        time: item.createdAt.getTime(),
        likes: null as number | null,
        comments: null as number | null,
      };
    });
  const previewInstagram = sortByFeedOrder([...posts].sort(byPinnedThenPosition), feed?.postOrder)
    .filter((post) => !post.hidden)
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
      time: new Date(post.timestamp).getTime(),
      likes: post.likeCount,
      comments: post.commentsCount,
    }));
  // "Show in your storefront" (Settings): Instagram, custom media or both.
  const source = instagramFeedSource(feed?.mediaSource, previewCustom.length > 0, previewInstagram.length > 0);
  const previewMedia = sortPostsBy(
    [...(source.custom ? previewCustom : []), ...(source.instagram ? previewInstagram : [])],
    feed?.sortOrder,
    (item) => item,
  )
    .slice(0, getPostLimitForPlan(planHandle))
    .map((item) => ({
      key: item.key,
      thumb: item.thumb,
      isVideo: item.isVideo,
      caption: item.caption,
    }));

  return {
    shop: session.shop,
    previewMedia,
    locale,
    t,
    tc,
    tProduct,
    tSetup,
    tEditor,
    plan: normalizePlan(planHandle),
    // Every feed of the shop, for the "Your posts" feed picker.
    feedOptions: (await listFeeds(session.shop)).map((item) => ({
      id: item.id,
      name: item.name,
      isDefault: item.isDefault,
      paused: item.status === "paused",
    })),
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
    // Each feed has its own order; without a feed id (old clients) the
    // shared order is updated as before.
    const orderFeedId = formData.get("feedId") ? String(formData.get("feedId")) : null;
    if (orderFeedId) await saveFeedPostOrder(session.shop, orderFeedId, order);
    else await reorderInstagramPosts(session.shop, order);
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
  const {
    shop,
    instagram,
    locale,
    t,
    tc,
    tSetup,
    tEditor,
    feedMeta,
    feedOptions,
    justCreated,
    themeSetup,
    previewMedia,
  } = useLoaderData<typeof loader>();

  const shopify = useAppBridge();
  const navigate = useNavigate();
  const isSubmitting = ["loading", "submitting"].includes(fetcher.state);
  const isSyncing = isSubmitting && fetcher.formData?.get("intent") === "sync";
  const isDisconnecting =
    isSubmitting && fetcher.formData?.get("intent") === "disconnectInstagram";
  const [confirmingDisconnect, setConfirmingDisconnect] = useState(false);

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
    if (fetcher.data?.type === "disconnect") {
      shopify.toast.show(t.toastDisconnected);
    }
  }, [fetcher.data, shopify, t.toastSynced, t.toastDisconnected, t.syncReconnectToast, t.syncFailedToast]);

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

  const syncPosts = () =>
    fetcher.submit({ intent: "sync" }, { method: "POST" });

  const disconnectInstagram = () => {
    setConfirmingDisconnect(false);
    fetcher.submit({ intent: "disconnectInstagram" }, { method: "POST" });
  };

  return (
    <s-page heading={t.pageTitle} inlineSize="large">
      <style>{feedStyles}</style>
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

        <section className={`${styles.gallery} ${styles.postsOverview}`} aria-labelledby="posts-heading">
          <div className={styles.galleryHeader}>
            <div>
              <div className={styles.galleryTitle}>
                <h2 id="posts-heading">{t.yourPostsHeading}</h2>
                <span className={styles.count}>{previewMedia.length}</span>
              </div>
              <p>{t.yourPostsSubtitle}</p>
            </div>
            {feedMeta && (
              <div className={styles.feedPicker}>
                {feedOptions.length > 1 && (
                  <label className={styles.feedPickerField}>
                    <span>{t.chooseFeedLabel}</span>
                    <select
                      value={feedMeta.id}
                      onChange={(event) =>
                        navigate(`/app/main-feed?feed=${encodeURIComponent(event.currentTarget.value)}`)
                      }
                    >
                      {feedOptions.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.name}
                          {option.isDefault ? ` (${tEditor.defaultBadge})` : ""}
                          {option.paused ? ` (${tEditor.pausedBadge})` : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <button
                  type="button"
                  className={styles.editFeedButton}
                  onClick={() => navigate(`/app/feeds/${feedMeta.id}`)}
                >
                  <s-icon type="edit" size="small" />
                  {feedOptions.length > 1
                    ? interpolate(t.editThisFeedButton, { name: feedMeta.name })
                    : t.editFeedButton}
                </button>
              </div>
            )}
          </div>
          {previewMedia.length > 0 ? (
            <>
              <div className={styles.overviewGrid}>
                {previewMedia.slice(0, OVERVIEW_POSTS).map((post, index) => (
                  <div key={post.key} className={styles.overviewTile}>
                    {post.thumb ? (
                      <img src={post.thumb} alt={post.caption || `${t.photoLabel} ${index + 1}`} loading="lazy" />
                    ) : (
                      <span className={styles.overviewTileEmpty}>
                        <s-icon type="video" />
                      </span>
                    )}
                    {post.isVideo && (
                      <span className={styles.mediaBadge} aria-label={t.reelLabel}>
                        <s-icon type="video" size="small" />
                      </span>
                    )}
                  </div>
                ))}
              </div>
              {previewMedia.length > OVERVIEW_POSTS && (
                <p className={styles.overviewMore}>
                  {interpolate(t.yourPostsMore, { count: previewMedia.length - OVERVIEW_POSTS })}
                </p>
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
                {instagram.connected ? t.emptyConnectedHeading : t.emptyDisconnectedHeading}
              </h3>
              <p>
                {instagram.connected ? t.emptyConnectedBody : t.emptyDisconnectedBody}
              </p>
            </div>
          )}
        </section>
      </div>
      <PageFooter text={tc.footerRights} />
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
