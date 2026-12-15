import type { LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import {
  getInstagramAccount,
  getInstagramPosts,
  getInstagramStories,
  refreshInstagramProfile,
  refreshInstagramStories,
} from "../instagram.server";
import { getVisibleCustomMedia } from "../custom-media.server";
import { getFeedByIdOrDefault } from "../feed.server";
import { resolveMediaUrl } from "../uploads.server";
import { getYouTubeEmbedUrl, getYouTubeThumbnailUrl } from "../youtube";
import { getCachedPlanHandle, getPostLimitForPlan } from "../plan-limits.server";
import { canUseProductTagging, getProductTagsForPosts } from "../product-tags.server";
import { normalizeLocale } from "../i18n/locales";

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

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.public.appProxy(request);

  if (!session) {
    return Response.json({ posts: [], locale: "en", feed: DEFAULT_FEED });
  }

  // Theme blocks pass ?feed=<id> (their "Feed ID" setting). Blocks without
  // one, including every block added before multi-feed support, get the
  // shop's default feed.
  const requestedFeedId = new URL(request.url).searchParams.get("feed");
  const [customMedia, instagramPosts, feed, planHandle, account] = await Promise.all([
    getVisibleCustomMedia(session.shop),
    getInstagramPosts(session.shop),
    getFeedByIdOrDefault(session.shop, requestedFeedId),
    getCachedPlanHandle(session.shop),
    getInstagramAccount(session.shop),
  ]);

  // Keep follower/post counts fresh in the background (at most every few hours).
  if (account) void refreshInstagramProfile(session.shop).catch(() => {});
  // Stories bar: keep the 24-hour stories fresh in the background.
  const wantsStories = feed?.layout === "stories";
  if (account && wantsStories) void refreshInstagramStories(session.shop).catch(() => {});
  const stories = wantsStories ? await getInstagramStories(session.shop) : [];

  if (feed?.status === "paused") {
    return Response.json({ posts: [], locale: "en", feed: DEFAULT_FEED, paused: true });
  }
  const postLimit = getPostLimitForPlan(planHandle);

  const posts = [
    ...customMedia.map((item) => {
      const embedUrl =
        item.mediaType === "video" ? getYouTubeEmbedUrl(item.url) : null;

      if (embedUrl) {
        return {
          id: `custom-${item.id}`,
          mediaType: "YOUTUBE",
          mediaUrl: embedUrl,
          thumbnailUrl: getYouTubeThumbnailUrl(item.url),
          permalink: item.url,
          caption: item.caption,
          pinned: item.pinned,
        };
      }

      const url = resolveMediaUrl(item.url);
      return {
        id: `custom-${item.id}`,
        mediaType: item.mediaType.toUpperCase(),
        mediaUrl: url,
        thumbnailUrl: item.mediaType === "video" ? null : url,
        permalink: url,
        caption: item.caption,
        pinned: item.pinned,
      };
    }),
    ...instagramPosts.map((post) => {
      const children = post.carouselChildren
        ? (JSON.parse(post.carouselChildren) as Array<{
            media_type: string;
            media_url: string | null;
            thumbnail_url: string | null;
          }>)
        : null;

      return {
        id: post.id,
        mediaType: post.mediaType,
        mediaUrl: resolveMediaUrl(post.mediaUrl),
        thumbnailUrl: post.thumbnailUrl ? resolveMediaUrl(post.thumbnailUrl) : null,
        permalink: post.permalink,
        caption: post.caption,
        likeCount: post.likeCount,
        commentsCount: post.commentsCount,
        carouselChildren: children
          ? children.map((child) => ({
              ...child,
              media_url: child.media_url ? resolveMediaUrl(child.media_url) : null,
              thumbnail_url: child.thumbnail_url
                ? resolveMediaUrl(child.thumbnail_url)
                : null,
            }))
          : null,
        pinned: post.pinned,
      };
    }),
  ]
    .sort((a, b) => Number(b.pinned) - Number(a.pinned))
    // The plan's limit, and the feed's own "Number of posts".
    .slice(0, Math.min(postLimit, feed?.postsLimit ?? postLimit));

  const canTagProducts = canUseProductTagging(planHandle);
  const tagsByPostKey: Awaited<ReturnType<typeof getProductTagsForPosts>> =
    canTagProducts
      ? await getProductTagsForPosts(session.shop, posts.map((post) => post.id))
      : new Map();

  const postsWithProducts = posts.map((post) => {
    const tags = tagsByPostKey.get(post.id) ?? [];
    return {
      ...post,
      products: tags
        .filter((tag) => tag.kind !== "collection")
        .map((tag) => ({
          id: tag.productId,
          handle: tag.productHandle,
          title: tag.title,
          price: tag.price,
          currencyCode: tag.currencyCode,
          imageUrl: tag.imageUrl,
          variantId: tag.variantId,
        })),
      collections: tags
        .filter((tag) => tag.kind === "collection")
        .map((tag) => ({
          id: tag.productId,
          handle: tag.productHandle,
          title: tag.title,
          imageUrl: tag.imageUrl,
        })),
    };
  });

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
    feed: feed
      ? {
          postsToShow: feed.postsToShow,
          layout: feed.layout,
          title: feed.title,
          showProfile: feed.showProfile,
          onPostClick: feed.onPostClick,
          postSpacing: feed.postSpacing,
          aspectRatio: feed.aspectRatio,
          postFit: feed.postFit,
          postShape: feed.postShape,
          cornerRadius: feed.cornerRadius,
          postSize: feed.postSize,
          rowsDesktop: feed.rowsDesktop,
          colsDesktop: feed.colsDesktop,
          rowsMobile: feed.rowsMobile,
          colsMobile: feed.colsMobile,
          showCounts: feed.showCounts,
          showCaption: feed.showCaption,
          showTitle: feed.showTitle,
          titleSize: feed.titleSize,
          titleWeight: feed.titleWeight,
          titleColor: feed.titleColor,
          titleAlign: feed.titleAlign,
          showSubtitle: feed.showSubtitle,
          subtitle: feed.subtitle,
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
          customCss: feed.customCss,
        }
      : DEFAULT_FEED,
  });
};
