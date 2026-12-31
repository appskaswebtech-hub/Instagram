// The feed data the storefront widget renders: posts (in the feed's order),
// the feed's settings for both devices, profile, stories and popup settings.
// Used by the app proxy (theme blocks, embed code) and the Feed API.
import {
  ensureFreshInstagramMedia,
  getInstagramAccount,
  getInstagramPosts,
  getInstagramStories,
  refreshInstagramProfile,
  refreshInstagramStories,
} from "./instagram.server";
import { getVisibleCustomMedia } from "./custom-media.server";
import { getMediaGallery, getStorefrontFeed, mobileFeedSettings, withSharedHeading } from "./feed.server";
import { sortByFeedOrder, sortPostsBy } from "./feed-order";
import { effectiveMediaSource, normalizeMediaSource } from "./media-source";
import { resolveMediaUrl } from "./uploads.server";
import { getCachedPlanHandle, getPostLimitForPlan } from "./plan-limits.server";
import { canUseProductTagging } from "./product-tags.server";
import { storefrontCustomMedia, storefrontInstagramPost, withProductTags } from "./storefront-posts.server";
import { normalizeLocale } from "./i18n/locales";
import { getPopupSettings } from "./popup-settings.server";
import { getChannelSettings } from "./channels.server";
import { getProductRatings } from "./reviews.server";
import {
  ADVANCED_DEFAULTS,
  ALL_LAYOUTS,
  allowedLayouts,
  canUseAdvancedSettings,
  canUseChannel,
  canUseLayout,
  canUseProFeatures,
  canUseReviews,
  layoutForPlan,
} from "./plans";

export const DEFAULT_FEED = {
  postsToShow: "own_posts",
  layout: "grid",
  title: "",
  onPostClick: "popup",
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

type StoredFeed = NonNullable<Awaited<ReturnType<typeof getStorefrontFeed>>>;

export async function buildStorefrontPayload(
  shop: string,
  requestedFeedId: string | null,
  /** The request comes from Channels > Embed code (hidden when it's off). */
  options: { embed?: boolean } = {},
) {
  if (options.embed && !(await getChannelSettings(shop)).embedEnabled) {
    return { posts: [], locale: "en", feed: DEFAULT_FEED, paused: true as const };
  }
  const planHandle = await getCachedPlanHandle(shop);
  const [customMedia, firstPosts, chosenFeed, account, popup, channels] = await Promise.all([
    getVisibleCustomMedia(shop),
    getInstagramPosts(shop),
    getStorefrontFeed(shop, requestedFeedId, (layout) => canUseLayout(layout, planHandle)),
    getInstagramAccount(shop),
    getPopupSettings(shop),
    getChannelSettings(shop),
  ]);
  // Settings "Show in your storefront: Custom media only": Instagram feeds'
  // blocks show the Media gallery (its own design) when it exists.
  let storedFeed = chosenFeed;
  if (
    chosenFeed &&
    chosenFeed.kind !== "media" &&
    normalizeMediaSource(chosenFeed.mediaSource) === "custom" &&
    customMedia.length > 0
  ) {
    const gallery = await getMediaGallery(shop);
    if (gallery && gallery.status !== "paused") storedFeed = gallery;
  }
  // Title/subtitle are shared by both devices (older feeds may have them on one only).
  const feed = storedFeed ? withSharedHeading(storedFeed) : storedFeed;

  // Media is served from Instagram's CDN; renew its expiring URLs (waits
  // briefly only if some have already expired).
  let instagramPosts = firstPosts;
  if (account && (await ensureFreshInstagramMedia(shop, firstPosts))) {
    instagramPosts = await getInstagramPosts(shop);
  }
  // The feed's own drag order: computers, and phones (their own, if set).
  const desktopInstagram = sortByFeedOrder(instagramPosts, storedFeed?.postOrder);
  const mobileInstagram = sortByFeedOrder(
    instagramPosts,
    storedFeed?.mobilePostOrder ?? storedFeed?.postOrder,
  );

  // Keep follower/post counts fresh in the background (at most every few hours).
  if (account) void refreshInstagramProfile(shop).catch(() => {});
  // Stories bar: keep the 24-hour stories fresh in the background.
  // (Only when the plan includes the Stories layout.)
  const wantsStories =
    canUseLayout("stories", planHandle) &&
    (feed?.layout === "stories" || Boolean(feed?.mobileSettings?.includes('"layout":"stories"')));
  if (account && wantsStories) void refreshInstagramStories(shop).catch(() => {});
  const stories = wantsStories ? await getInstagramStories(shop) : [];

  if (feed?.status === "paused") {
    return { posts: [], locale: "en", feed: DEFAULT_FEED, paused: true as const };
  }
  const postLimit = getPostLimitForPlan(planHandle);
  const mobileFeed = feed ? mobileFeedSettings(feed) : null;
  // The settings the widget reads, for one device.
  const storefrontFeed = (f: StoredFeed) => ({
    postsToShow: f.postsToShow,
    // Layouts above the shop's plan (e.g. after a downgrade) show as Grid.
    layout: layoutForPlan(f.layout, planHandle),
    title: f.title,
    showProfile: f.showProfile,
    onPostClick: f.onPostClick,
    postSpacing: f.postSpacing,
    aspectRatio: f.aspectRatio,
    postsLimit: Math.min(postLimit, f.postsLimit),
    postFit: f.postFit,
    postShape: f.postShape,
    cornerRadius: f.cornerRadius,
    postSize: f.postSize,
    rowsDesktop: f.rowsDesktop,
    colsDesktop: f.colsDesktop,
    rowsMobile: f.rowsMobile,
    colsMobile: f.colsMobile,
    showCounts: f.showCounts,
    showCaption: f.showCaption,
    showTitle: f.showTitle,
    titleSize: f.titleSize,
    titleWeight: f.titleWeight,
    titleColor: f.titleColor,
    titleAlign: f.titleAlign,
    showSubtitle: f.showSubtitle,
    subtitle: f.subtitle,
    subtitleSize: f.subtitleSize,
    subtitleColor: f.subtitleColor,
    headingGap: f.headingGap,
    postGap: f.postGap,
    paddingTop: f.paddingTop,
    paddingBottom: f.paddingBottom,
    storiesColsDesktop: f.storiesColsDesktop,
    storiesColsMobile: f.storiesColsMobile,
    background: f.background,
    bgColor: f.bgColor,
    profileAvatar: f.profileAvatar,
    profileName: f.profileName,
    profileFollow: f.profileFollow,
    profileFollowers: f.profileFollowers,
    profilePosts: f.profilePosts,
    videoPlay: f.videoPlay,
    overlayLogo: f.overlayLogo,
    overlayContent: f.overlayContent,
    customCss: f.customCss,
    marqueeSpeed: f.marqueeSpeed,
    marqueeDirection: f.marqueeDirection,
    marqueePauseButton: f.marqueePauseButton,
    // Advanced settings are Basic+: on Free the saved values are ignored.
    ...(canUseAdvancedSettings(planHandle) ? {} : ADVANCED_DEFAULTS),
  });

  // "Show in your storefront" (Settings): Instagram posts, custom media or
  // both; a source with nothing to show falls back to the other one.
  // The Media gallery shows only custom media, whatever Settings says.
  const isMediaGallery = storedFeed?.kind === "media";
  const source = isMediaGallery
    ? { custom: true, instagram: false }
    : effectiveMediaSource(
        feed?.mediaSource,
        customMedia.length > 0,
        instagramPosts.some((post) => !post.hidden),
      );
  // The Media gallery's own drag order of its custom media, per device.
  const customKey = (item: (typeof customMedia)[number]) => `custom-${item.id}`;
  const desktopCustom = isMediaGallery
    ? sortByFeedOrder(customMedia, storedFeed?.postOrder, customKey)
    : customMedia;
  const mobileCustom = isMediaGallery
    ? sortByFeedOrder(customMedia, storedFeed?.mobilePostOrder ?? storedFeed?.postOrder, customKey)
    : customMedia;
  const postsFrom = (instagram: typeof instagramPosts, custom: typeof customMedia) => [
    ...(source.custom ? custom : []).map((item) => ({
      out: storefrontCustomMedia(item),
      pinned: item.pinned,
      time: item.createdAt.getTime(),
      likes: null as number | null,
      comments: null as number | null,
    })),
    ...(source.instagram ? instagram : []).map((post) => ({
      out: storefrontInstagramPost(post),
      pinned: post.pinned,
      time: new Date(post.timestamp).getTime(),
      likes: post.likeCount,
      comments: post.commentsCount,
    })),
  ];
  // The plan's limit, and the feed's own "Number of posts" (the larger of
  // its desktop and phone values; the widget trims to the visitor's device).
  const listLimit = Math.min(
    postLimit,
    Math.max(feed?.postsLimit ?? postLimit, mobileFeed?.postsLimit ?? 0),
  );
  // "Sort posts" (feed editor), per device; pinned posts always lead.
  const listFor = (
    instagram: typeof instagramPosts,
    custom: typeof customMedia,
    sortOrder: string | undefined,
  ) =>
    sortPostsBy(postsFrom(instagram, custom), sortOrder, (item) => item)
      .slice(0, listLimit)
      .map((item) => item.out);
  const desktopSort = feed?.sortOrder ?? "custom";
  const mobileSort = mobileFeed?.sortOrder ?? desktopSort;
  const posts = listFor(desktopInstagram, desktopCustom, desktopSort);
  // Phones get their own list only when it differs (own sort or drag order).
  const mobileList = listFor(mobileInstagram, mobileCustom, mobileSort);
  const sameOrder =
    mobileList.length === posts.length && mobileList.every((post, i) => post.id === posts[i].id);
  const mobileOnly = sameOrder ? null : mobileList;

  const canTagProducts = canUseProductTagging(planHandle);
  const desktopIds = new Set(posts.map((post) => post.id));
  const tagged = await withProductTags(
    shop,
    [...posts, ...(mobileOnly ?? []).filter((post) => !desktopIds.has(post.id))],
    canTagProducts,
  );
  // Settings > Reviews: star ratings from the shop's reviews app (Shopify's
  // standard reviews.rating / reviews.rating_count product metafields).
  if (canTagProducts && channels.reviewsEnabled && canUseReviews(planHandle)) {
    const ratings = await getProductRatings(
      shop,
      tagged.flatMap((post) => post.products.map((product) => product.id)),
    );
    for (const post of tagged) {
      post.products = post.products.map((product) => {
        const found = ratings.get(product.id);
        return found ? { ...product, rating: found.rating, ratingCount: found.count } : product;
      });
    }
  }
  const taggedById = new Map(tagged.map((post) => [post.id, post]));
  const postsWithProducts = posts.map((post) => taggedById.get(post.id)!);
  const mobilePosts = mobileOnly ? mobileOnly.map((post) => taggedById.get(post.id)!) : null;

  // Settings > Language. An explicit choice wins. On "auto"/unset the widget
  // uses the language the shopper is viewing the store in (autoLocale), and
  // `locale` is the fallback when that language isn't supported.
  const autoLocale = !feed?.language || feed.language === "auto";
  const locale = autoLocale ? "en" : normalizeLocale(feed!.language!);

  return {
    // Analytics: which feed the widget's events belong to.
    feedId: storedFeed?.id ?? null,
    posts: postsWithProducts,
    // Phones' list when their "Sort posts" differs from desktop (else null).
    mobilePosts,
    // Active Instagram stories (Stories bar layout only).
    stories: stories.map((story) => ({
      id: story.id,
      mediaType: story.mediaType,
      mediaUrl: resolveMediaUrl(story.mediaUrl),
      thumbnailUrl: story.thumbnailUrl ? resolveMediaUrl(story.thumbnailUrl) : null,
      permalink: story.permalink,
      timestamp: story.timestamp,
    })),
    locale,
    autoLocale,
    // Public Instagram profile for the optional header row.
    profile: account
      ? {
          username: account.username,
          profilePictureUrl: account.profilePictureUrl
            ? resolveMediaUrl(account.profilePictureUrl)
            : null,
          followersCount: account.followersCount,
          mediaCount: account.mediaCount,
          url: `https://www.instagram.com/${encodeURIComponent(account.username)}/`,
        }
      : null,
    // Product popup editor settings ({ desktop, mobile }); null = default look.
    // Pro feature: other plans get the default popup.
    popup: canUseProFeatures(planHandle) ? popup : null,
    // Channels > SEO rich snippets: the widget adds schema.org data for the posts.
    seo: channels.seoEnabled && canUseChannel("seo", planHandle),
    // Layouts this shop's plan includes (checked for theme-forced layouts).
    allowedLayouts: allowedLayouts(planHandle, ALL_LAYOUTS),
    // Phones use the feed's mobile settings (the widget swaps them in).
    feed: feed
      ? {
          ...storefrontFeed(feed),
          mobile: mobileFeed ? storefrontFeed(mobileFeed) : null,
        }
      : DEFAULT_FEED,
  };
}
