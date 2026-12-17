import type { CustomMedia, InstagramPost } from "@prisma/client";
import { resolveMediaUrl } from "./uploads.server";
import { getYouTubeEmbedUrl, getYouTubeThumbnailUrl } from "./youtube";
import { getProductTagsForPosts } from "./product-tags.server";

// Post objects in the shape the storefront widget (instafeed.js) reads.
// Shared by the feed proxy (/apps/instafeed/posts) and the product page
// block's proxy (/apps/instafeed/product-posts).

export function storefrontCustomMedia(item: CustomMedia) {
  const embedUrl = item.mediaType === "video" ? getYouTubeEmbedUrl(item.url) : null;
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
}

export function storefrontInstagramPost(post: InstagramPost) {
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
          thumbnail_url: child.thumbnail_url ? resolveMediaUrl(child.thumbnail_url) : null,
        }))
      : null,
    pinned: post.pinned,
  };
}

type StorefrontPost = ReturnType<typeof storefrontCustomMedia> | ReturnType<typeof storefrontInstagramPost>;

/** Adds each post's tagged products and collections (none when tagging isn't on the plan). */
export async function withProductTags<P extends StorefrontPost>(shop: string, posts: P[], canTagProducts: boolean) {
  const tagsByPostKey: Awaited<ReturnType<typeof getProductTagsForPosts>> = canTagProducts
    ? await getProductTagsForPosts(shop, posts.map((post) => post.id))
    : new Map();

  return posts.map((post) => {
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
}
