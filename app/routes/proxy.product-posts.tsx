import type { LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { ensureFreshInstagramMedia, getInstagramPosts } from "../instagram.server";
import { getCachedPlanHandle, getPostLimitForPlan } from "../plan-limits.server";
import { canUseProductTagging } from "../product-tags.server";
import { storefrontCustomMedia, storefrontInstagramPost, withProductTags } from "../storefront-posts.server";
import { getPopupSettings } from "../popup-settings.server";
import { getProductPageSettings } from "../product-page-settings.server";
import { defaultProductPageSettings, productPageFeed } from "../product-page-settings";
import { normalizeLocale } from "../i18n/locales";
import { canUseProFeatures, layoutForPlan } from "../plans";

// /apps/instafeed/product-posts?product=<numeric product id>
// Posts tagged with one product, for the "Instagram product posts" theme
// block on product pages. Same response shape as /apps/instafeed/posts.
// `paused: true` tells the widget to hide itself.

const HIDDEN = { posts: [], locale: "en", feed: {}, paused: true };

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.public.appProxy(request);
  if (!session) return Response.json(HIDDEN);
  const shop = session.shop;

  const productParam = new URL(request.url).searchParams.get("product") ?? "";
  const numericId = productParam.replace(/\D/g, "");

  const [saved, planHandle, popup, defaultFeed] = await Promise.all([
    getProductPageSettings(shop),
    getCachedPlanHandle(shop),
    getPopupSettings(shop),
    prisma.feed.findFirst({
      where: { shop },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
      select: { language: true },
    }),
  ]);
  const settings = saved ?? defaultProductPageSettings();
  const { desktop, mobile } = settings;
  // Pro feature; also hidden when switched off in the editor.
  if (!desktop.enabled || !canUseProFeatures(planHandle)) return Response.json(HIDDEN);

  const canTag = canUseProductTagging(planHandle);
  const limit = Math.min(getPostLimitForPlan(planHandle), desktop.postsLimit);

  // Posts tagged with this product (newest tag first).
  let postKeys: string[] = [];
  if (canTag && numericId) {
    const tags = await prisma.productTag.findMany({
      where: { shop, kind: "product", productId: `gid://shopify/Product/${numericId}` },
      orderBy: { createdAt: "desc" },
      select: { postKey: true },
    });
    postKeys = [...new Set(tags.map((tag) => tag.postKey))];
  }

  const igIds = postKeys.filter((key) => !key.startsWith("custom-"));
  const customIds = postKeys.filter((key) => key.startsWith("custom-")).map((key) => key.slice("custom-".length));
  let [igPosts, customMedia] = await Promise.all([
    igIds.length
      ? prisma.instagramPost.findMany({ where: { shop, hidden: false, id: { in: igIds } } })
      : Promise.resolve([]),
    customIds.length
      ? prisma.customMedia.findMany({ where: { shop, hidden: false, id: { in: customIds } } })
      : Promise.resolve([]),
  ]);

  // Nothing tagged: hide the block, or show the latest posts if chosen.
  if (igPosts.length === 0 && customMedia.length === 0) {
    if (desktop.fallback !== "latest") return Response.json(HIDDEN);
    igPosts = (await getInstagramPosts(shop)).slice(0, limit);
    if (igPosts.length === 0) return Response.json(HIDDEN);
  }

  // Instagram CDN links expire; renew them if needed (waits only if expired).
  if (igPosts.length && (await ensureFreshInstagramMedia(shop, igPosts))) {
    const ids = igPosts.map((post) => post.id);
    igPosts = await prisma.instagramPost.findMany({ where: { shop, id: { in: ids } } });
  }

  // Keep the tag order (most recently tagged first).
  const order = new Map(postKeys.map((key, index) => [key, index]));
  const posts = [...customMedia.map(storefrontCustomMedia), ...igPosts.map(storefrontInstagramPost)]
    .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
    .slice(0, limit);

  // "auto": the widget uses the store language the shopper is viewing.
  const autoLocale = !defaultFeed?.language || defaultFeed.language === "auto";
  const locale = autoLocale ? "en" : normalizeLocale(defaultFeed!.language!);

  return Response.json({
    posts: await withProductTags(shop, posts, canTag),
    locale,
    autoLocale,
    profile: null,
    popup: canUseProFeatures(planHandle) ? popup : null,
    feed: {
      ...productPageFeed(desktop, mobile.cols, mobile.rows),
      layout: layoutForPlan(desktop.layout, planHandle),
      mobile: { ...productPageFeed(mobile), layout: layoutForPlan(mobile.layout, planHandle) },
    },
  });
};
