import type { LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import {
  ensureFreshInstagramMedia,
  getInstagramAccount,
  getInstagramPosts,
  getInstagramStories,
  refreshInstagramProfile,
  refreshInstagramStories,
} from "../instagram.server";
import { getVisibleCustomMedia } from "../custom-media.server";
import { getStorefrontFeed, mobileFeedSettings, withSharedHeading } from "../feed.server";
import { resolveMediaUrl } from "../uploads.server";
import { getCachedPlanHandle, getPostLimitForPlan } from "../plan-limits.server";
import { canUseProductTagging } from "../product-tags.server";
import { storefrontCustomMedia, storefrontInstagramPost, withProductTags } from "../storefront-posts.server";
import { normalizeLocale } from "../i18n/locales";
import { getPopupSettings } from "../popup-settings.server";
import {
  ADVANCED_DEFAULTS,
  ALL_LAYOUTS,
  allowedLayouts,
  canUseAdvancedSettings,
  canUseLayout,
  canUseProFeatures,
  layoutForPlan,
} from "../plans";

const DEFAULT_FEED = {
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

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.public.appProxy(request);

  if (!session) {
    return Response.json({ posts: [], locale: "en", feed: DEFAULT_FEED });
  }

  // Theme blocks pass ?feed=<id> (their "Feed ID" setting). Blocks without
  // one, including every block added before multi-feed support, get the
  // shop's default feed - or, when the default's layout isn't in the plan,
  // a feed whose layout is (see getStorefrontFeed).
  const requestedFeedId = new URL(request.url).searchParams.get("feed");
  const planHandle = await getCachedPlanHandle(session.shop);
  const [customMedia, firstPosts, storedFeed, account, popup] = await Promise.all([
    getVisibleCustomMedia(session.shop),
    getInstagramPosts(session.shop),
    getStorefrontFeed(session.shop, requestedFeedId, (layout) => canUseLayout(layout, planHandle)),
    getInstagramAccount(session.shop),
    getPopupSettings(session.shop),
  ]);
  // Title/subtitle are shared by both devices (older feeds may have them on one only).
  const feed = storedFeed ? withSharedHeading(storedFeed) : storedFeed;

  // Media is served from Instagram's CDN; renew its expiring URLs (waits
  // briefly only if some have already expired).
  let instagramPosts = firstPosts;
  if (account && (await ensureFreshInstagramMedia(session.shop, firstPosts))) {
    instagramPosts = await getInstagramPosts(session.shop);
  }

  // Keep follower/post counts fresh in the background (at most every few hours).
  if (account) void refreshInstagramProfile(session.shop).catch(() => {});
  // Stories bar: keep the 24-hour stories fresh in the background.
  // (Only when the plan includes the Stories layout.)
  const wantsStories =
    canUseLayout("stories", planHandle) &&
    (feed?.layout === "stories" || Boolean(feed?.mobileSettings?.includes('"layout":"stories"')));
  if (account && wantsStories) void refreshInstagramStories(session.shop).catch(() => {});
  const stories = wantsStories ? await getInstagramStories(session.shop) : [];

  if (feed?.status === "paused") {
    return Response.json({ posts: [], locale: "en", feed: DEFAULT_FEED, paused: true });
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
    // Advanced settings are Basic+: on Free the saved values are ignored.
    ...(canUseAdvancedSettings(planHandle) ? {} : ADVANCED_DEFAULTS),
  });

  const posts = [
    ...customMedia.map(storefrontCustomMedia),
    ...instagramPosts.map(storefrontInstagramPost),
  ]
    .sort((a, b) => Number(b.pinned) - Number(a.pinned))
    // The plan's limit, and the feed's own "Number of posts" (the larger of
    // its desktop and phone values; the widget trims to the visitor's device).
    .slice(
      0,
      Math.min(postLimit, Math.max(feed?.postsLimit ?? postLimit, mobileFeed?.postsLimit ?? 0)),
    );

  const canTagProducts = canUseProductTagging(planHandle);
  const postsWithProducts = await withProductTags(session.shop, posts, canTagProducts);

  // The storefront has no merchant-admin-locale signal to auto-detect from,
  // so it only honors an explicit override (Settings page); "auto"/unset
  // falls back to English here, matching the admin's own fallback.
  const locale =
    feed?.language && feed.language !== "auto"
      ? normalizeLocale(feed.language)
      : "en";

  return Response.json({
    posts: postsWithProducts,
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
    // Layouts this shop's plan includes (checked for theme-forced layouts).
    allowedLayouts: allowedLayouts(planHandle, ALL_LAYOUTS),
    // Phones use the feed's mobile settings (the widget swaps them in).
    feed: feed
      ? {
          ...storefrontFeed(feed),
          mobile: mobileFeed ? storefrontFeed(mobileFeed) : null,
        }
      : DEFAULT_FEED,
  });
};
