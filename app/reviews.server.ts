import { unauthenticated } from "./shopify.server";

// Settings > Reviews: star ratings on tagged products. Review apps (Trust
// Reviews, Judge.me, Loox, Okendo…) write Shopify's standard product
// metafields reviews.rating and reviews.rating_count; we read those with the
// app's own product access. No review app API is involved.

export type ProductRating = { rating: number; count: number };

// Ratings change slowly: keep them a few minutes so feeds stay fast.
const CACHE_MS = 10 * 60 * 1000;
// After a failed lookup, wait a minute before asking Shopify again.
const ERROR_CACHE_MS = 60 * 1000;
// Never hold the feed up for ratings.
const TIMEOUT_MS = 3000;
// Shopify's nodes() takes up to 250 ids.
const BATCH = 100;

const cache = new Map<string, { value: ProductRating | null; expires: number }>();

/** "4.6" / {"value":"4.6","scale_max":"5.0"} → a rating out of 5 (null if unusable). */
export function parseRating(raw: string | null | undefined): number | null {
  if (!raw) return null;
  let value: number;
  let max = 5;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      value = Number(parsed.value);
      if (parsed.scale_max != null && Number(parsed.scale_max) > 0) max = Number(parsed.scale_max);
    } else {
      value = Number(parsed);
    }
  } catch {
    value = Number(raw);
  }
  if (!Number.isFinite(value) || value <= 0) return null;
  // Other scales (e.g. out of 10) shown out of 5.
  const outOfFive = max === 5 ? value : (value / max) * 5;
  return Math.min(5, Math.round(outOfFive * 10) / 10);
}

type NodesResponse = {
  data?: {
    nodes?: Array<{
      id?: string;
      rating?: { value?: string } | null;
      ratingCount?: { value?: string } | null;
    } | null>;
  };
};

async function fetchRatings(shop: string, ids: string[]) {
  const { admin } = await unauthenticated.admin(shop);
  const found = new Map<string, ProductRating | null>();
  for (let i = 0; i < ids.length; i += BATCH) {
    const res = await admin.graphql(
      `#graphql
      query ProductRatings($ids: [ID!]!) {
        nodes(ids: $ids) {
          ... on Product {
            id
            rating: metafield(namespace: "reviews", key: "rating") { value }
            ratingCount: metafield(namespace: "reviews", key: "rating_count") { value }
          }
        }
      }`,
      { variables: { ids: ids.slice(i, i + BATCH) } },
    );
    const json = (await res.json()) as NodesResponse;
    for (const node of json.data?.nodes ?? []) {
      if (!node?.id) continue;
      const rating = parseRating(node.rating?.value);
      const count = Math.max(0, Math.floor(Number(node.ratingCount?.value ?? 0)) || 0);
      // A product with no reviews shows nothing.
      found.set(node.id, rating && count > 0 ? { rating, count } : null);
    }
  }
  return found;
}

/** Ratings for these products (product GIDs), from cache or Shopify. Never throws. */
export async function getProductRatings(shop: string, productIds: string[]) {
  const now = Date.now();
  const result = new Map<string, ProductRating>();
  const missing: string[] = [];
  for (const id of new Set(productIds)) {
    if (!id.startsWith("gid://shopify/Product/")) continue;
    const hit = cache.get(`${shop}|${id}`);
    if (hit && hit.expires > now) {
      if (hit.value) result.set(id, hit.value);
    } else {
      missing.push(id);
    }
  }
  if (!missing.length) return result;

  try {
    const found = await Promise.race([
      fetchRatings(shop, missing),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS)),
    ]);
    for (const id of missing) {
      const value = found.get(id) ?? null;
      cache.set(`${shop}|${id}`, { value, expires: now + CACHE_MS });
      if (value) result.set(id, value);
    }
  } catch (error) {
    console.error("[reviews] rating lookup failed:", shop, error instanceof Error ? error.message : error);
    for (const id of missing) cache.set(`${shop}|${id}`, { value: null, expires: now + ERROR_CACHE_MS });
  }
  // Keep the cache from growing without limit.
  if (cache.size > 50000) {
    for (const [key, entry] of cache) if (entry.expires <= now) cache.delete(key);
  }
  return result;
}

/**
 * Settings page hint: do any of the shop's tagged products have a rating yet?
 * (The rating fields themselves are enabled on every shop by shopify.app.toml,
 * so we look for values.) null = nothing tagged yet, or the check failed.
 */
export async function hasRatingsOnTaggedProducts(
  graphql: (query: string, options?: { variables?: Record<string, unknown> }) => Promise<Response>,
  productIds: string[],
): Promise<boolean | null> {
  const ids = [...new Set(productIds)].filter((id) => id.startsWith("gid://shopify/Product/")).slice(0, 50);
  if (!ids.length) return null;
  try {
    const res = await graphql(
      `#graphql
      query TaggedProductRatings($ids: [ID!]!) {
        nodes(ids: $ids) {
          ... on Product {
            ratingCount: metafield(namespace: "reviews", key: "rating_count") { value }
          }
        }
      }`,
      { variables: { ids } },
    );
    const json = (await res.json()) as NodesResponse;
    return (json.data?.nodes ?? []).some((node) => Number(node?.ratingCount?.value ?? 0) > 0);
  } catch {
    return null;
  }
}
