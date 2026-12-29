import { createHash, randomBytes } from "node:crypto";
import prisma from "./db.server";

// Channels page: the shop's SEO snippets switch and its Feed API key.
// The key itself is shown once when created; only its SHA-256 hash and last
// four characters are stored.

export async function getChannelSettings(shop: string) {
  const row = await prisma.channelSettings.findUnique({ where: { shop } });
  return {
    seoEnabled: row?.seoEnabled ?? false,
    // Settings > Channels switches (on until the merchant turns one off).
    embedEnabled: row?.embedEnabled ?? true,
    emailEnabled: row?.emailEnabled ?? true,
    apiEnabled: row?.apiEnabled ?? true,
    // Link-in-bio page.
    bioEnabled: row?.bioEnabled ?? false,
    bioFeedId: row?.bioFeedId ?? null,
    bioTitle: row?.bioTitle ?? "",
    bioStoreUrl: row?.bioStoreUrl ?? null,
    // Settings > Reviews: star ratings on tagged products (off until turned on).
    reviewsEnabled: row?.reviewsEnabled ?? false,
    apiKeyHint: row?.apiKeyHint ?? null,
    apiKeyCreatedAt: row?.apiKeyHash ? row.updatedAt : null,
  };
}

const SWITCH_FIELDS = {
  seo: "seoEnabled",
  embed: "embedEnabled",
  email: "emailEnabled",
  api: "apiEnabled",
  bio: "bioEnabled",
} as const;
export type ChannelSwitch = keyof typeof SWITCH_FIELDS;

export function isChannelSwitch(value: unknown): value is ChannelSwitch {
  return typeof value === "string" && value in SWITCH_FIELDS;
}

/** Settings > Channels (and the SEO card's switch): turn a channel on or off. */
export async function setChannelEnabled(shop: string, channel: ChannelSwitch, enabled: boolean) {
  const data = { [SWITCH_FIELDS[channel]]: enabled };
  await prisma.channelSettings.upsert({ where: { shop }, create: { shop, ...data }, update: data });
}

/** Settings > Reviews switch. */
export async function setReviewsEnabled(shop: string, enabled: boolean) {
  const data = { reviewsEnabled: enabled };
  await prisma.channelSettings.upsert({ where: { shop }, create: { shop, ...data }, update: data });
}

export async function setSeoEnabled(shop: string, enabled: boolean) {
  await setChannelEnabled(shop, "seo", enabled);
}

function hashKey(key: string) {
  return createHash("sha256").update(key).digest("hex");
}

/** A new Feed API key (replaces the old one). Returned only this once. */
export async function createApiKey(shop: string) {
  const key = `igk_${randomBytes(24).toString("base64url")}`;
  const data = { apiKeyHash: hashKey(key), apiKeyHint: key.slice(-4) };
  await prisma.channelSettings.upsert({ where: { shop }, create: { shop, ...data }, update: data });
  return key;
}

export async function revokeApiKey(shop: string) {
  await prisma.channelSettings.updateMany({ where: { shop }, data: { apiKeyHash: null, apiKeyHint: null } });
}

/** The shop a Feed API key belongs to, or null. */
export async function shopForApiKey(key: string | null | undefined) {
  const clean = String(key ?? "").trim();
  if (!/^igk_[A-Za-z0-9_-]{20,}$/.test(clean)) return null;
  const row = await prisma.channelSettings.findUnique({
    where: { apiKeyHash: hashKey(clean) },
    select: { shop: true },
  });
  return row?.shop ?? null;
}

/** The link-in-bio page's address part for a shop ("my-store" for my-store.myshopify.com). */
export function bioHandle(shop: string) {
  return shop.replace(/\.myshopify\.com$/, "");
}

/** The shop a /bio/<handle> address belongs to (any shop; the page checks its switch). */
export function shopForBioHandle(handle: string | undefined) {
  const clean = String(handle ?? "").toLowerCase();
  return /^[a-z0-9][a-z0-9-]{0,60}$/.test(clean) ? `${clean}.myshopify.com` : null;
}

/** Link-in-bio page: which feed it shows, its title and the store address for product links. */
export async function saveBioSettings(
  shop: string,
  values: { feedId: string | null; title: string; storeUrl: string | null },
) {
  const data = {
    bioFeedId: values.feedId,
    bioTitle: values.title.trim().slice(0, 120) || null,
    bioStoreUrl: values.storeUrl ? values.storeUrl.slice(0, 255) : null,
  };
  await prisma.channelSettings.upsert({ where: { shop }, create: { shop, ...data }, update: data });
}

export async function deleteChannelSettings(shop: string) {
  await prisma.channelSettings.deleteMany({ where: { shop } });
}
