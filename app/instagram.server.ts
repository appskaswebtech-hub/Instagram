import prisma from "./db.server";

const INSTAGRAM_OAUTH_BASE = "https://www.instagram.com/oauth/authorize";
const INSTAGRAM_TOKEN_URL = "https://api.instagram.com/oauth/access_token";
const INSTAGRAM_GRAPH_BASE = "https://graph.instagram.com";

const SCOPES = ["instagram_business_basic"].join(",");

function getAppUrl() {
  return process.env.SHOPIFY_APP_URL || "";
}

export function getInstagramRedirectUri() {
  return `${getAppUrl()}/instagram/callback`;
}

// ---- DEBUG: Instagram credentials check (remove before going live) ----
// Shows the secret masked (length + first/last 4 chars) so it can be compared
// with the Meta dashboard without printing the whole value.
function maskSecret(value: string | undefined) {
  if (!value) return "(NOT SET)";
  if (value.length <= 8) return `(set, only ${value.length} chars - too short?)`;
  return `${value.slice(0, 4)}...${value.slice(-4)} (${value.length} chars)`;
}

function debugInstagramConfig(step: string) {
  const clientId = process.env.INSTAGRAM_APP_ID;
  const clientSecret = process.env.INSTAGRAM_APP_SECRET;
  const problems: string[] = [];
  if (!clientId) problems.push("INSTAGRAM_APP_ID is missing");
  else if (!/^\d+$/.test(clientId)) problems.push("INSTAGRAM_APP_ID should be digits only (check for spaces/quotes)");
  if (!clientSecret) problems.push("INSTAGRAM_APP_SECRET is missing");
  else if (!/^[a-f0-9]{32}$/i.test(clientSecret)) problems.push("INSTAGRAM_APP_SECRET is usually 32 hex chars (check for spaces/quotes)");
  if (!getAppUrl()) problems.push("SHOPIFY_APP_URL is missing, redirect URI will be wrong");

  console.log(`[IG DEBUG] ---- ${step} ----`);
  console.log("[IG DEBUG] INSTAGRAM_APP_ID     :", clientId ?? "(NOT SET)");
  console.log("[IG DEBUG] INSTAGRAM_APP_SECRET :", maskSecret(clientSecret));
  console.log("[IG DEBUG] redirect_uri         :", getInstagramRedirectUri());
  console.log("[IG DEBUG] status               :", problems.length ? `PROBLEM -> ${problems.join("; ")}` : "OK, values look valid");
}
// ---- END DEBUG ----

export function buildInstagramAuthUrl(shop: string) {
  const clientId = process.env.INSTAGRAM_APP_ID;
  if (!clientId) {
    throw new Error("INSTAGRAM_APP_ID is not set");
  }
  debugInstagramConfig("1. Building Instagram login URL");
  console.log("Instagram auth URL client ID:", clientId);
  console.log("Instagram auth URL redirect URI:", getInstagramRedirectUri());
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getInstagramRedirectUri(),
    scope: SCOPES,
    response_type: "code",
    state: shop,
  });

  return `${INSTAGRAM_OAUTH_BASE}?${params.toString()}`;
}

async function exchangeCodeForShortLivedToken(code: string) {
  const clientId = process.env.INSTAGRAM_APP_ID;
  const clientSecret = process.env.INSTAGRAM_APP_SECRET;
  debugInstagramConfig("2. Exchanging code for token (after Allow)");
  console.log("[IG DEBUG] code received        :", code ? `${code.slice(0, 6)}... (${code.length} chars)` : "(EMPTY)");
  console.log("Exchanging code for short-lived token with client ID:", clientId);
  console.log("Exchanging code for short-lived token with client secret:", clientSecret);
  if (!clientId || !clientSecret) {
    throw new Error("INSTAGRAM_APP_ID / INSTAGRAM_APP_SECRET are not set");
  }

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: "authorization_code",
    redirect_uri: getInstagramRedirectUri(),
    code,
  });

  const response = await fetch(INSTAGRAM_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });

  if (!response.ok) {
    const errorText = await response.text();
    // "Invalid authorization code" = code expired/reused; "client secret" =
    // wrong INSTAGRAM_APP_SECRET; "redirect_uri" = URL not in Meta settings.
    console.error(`[IG DEBUG] token exchange FAILED (HTTP ${response.status}):`, errorText);
    throw new Error(`Instagram token exchange failed: ${errorText}`);
  }
  console.log("[IG DEBUG] token exchange OK -> client ID and secret are correct");

  return (await response.json()) as {
    access_token: string;
    user_id: string;
  };
}

async function exchangeForLongLivedToken(shortLivedToken: string) {
  const clientSecret = process.env.INSTAGRAM_APP_SECRET;
  if (!clientSecret) {
    throw new Error("INSTAGRAM_APP_SECRET is not set");
  }

  const params = new URLSearchParams({
    grant_type: "ig_exchange_token",
    client_secret: clientSecret,
    access_token: shortLivedToken,
  });

  const response = await fetch(`${INSTAGRAM_GRAPH_BASE}/access_token?${params.toString()}`);

  if (!response.ok) {
    const errorText = await response.text();
    console.error(`[IG DEBUG] long-lived token exchange FAILED (HTTP ${response.status}):`, errorText);
    throw new Error(`Instagram long-lived token exchange failed: ${errorText}`);
  }
  console.log("[IG DEBUG] long-lived token exchange OK (token valid ~60 days)");

  return (await response.json()) as {
    access_token: string;
    token_type: string;
    expires_in: number;
  };
}

async function fetchInstagramProfile(accessToken: string) {
  const params = new URLSearchParams({
    fields: "user_id,username,account_type",
    access_token: accessToken,
  });

  const response = await fetch(`${INSTAGRAM_GRAPH_BASE}/v21.0/me?${params.toString()}`);

  if (!response.ok) {
    throw new Error(`Failed to fetch Instagram profile: ${await response.text()}`);
  }

  return (await response.json()) as {
    user_id: string;
    username: string;
    account_type: string;
  };
}

export async function completeInstagramConnection(shop: string, code: string) {
  const shortLived = await exchangeCodeForShortLivedToken(code);

  let accessToken = shortLived.access_token;
  let tokenExpiresAt = new Date(Date.now() + 60 * 60 * 1000);

  try {
    const longLived = await exchangeForLongLivedToken(shortLived.access_token);
    accessToken = longLived.access_token;
    tokenExpiresAt = new Date(Date.now() + longLived.expires_in * 1000);
  } catch (error) {
    console.error(
      "Instagram long-lived token exchange failed, falling back to short-lived token (valid ~1 hour):",
      error,
    );
  }

  const profile = await fetchInstagramProfile(accessToken);

  return prisma.instagramAccount.upsert({
    where: { shop },
    create: {
      shop,
      igUserId: profile.user_id,
      username: profile.username,
      accountType: profile.account_type,
      accessToken,
      tokenExpiresAt,
    },
    update: {
      igUserId: profile.user_id,
      username: profile.username,
      accountType: profile.account_type,
      accessToken,
      tokenExpiresAt,
    },
  });
}

export function getInstagramAccount(shop: string) {
  return prisma.instagramAccount.findUnique({ where: { shop } });
}

export async function disconnectInstagramAccount(shop: string) {
  await prisma.$transaction([
    prisma.instagramAccount.deleteMany({ where: { shop } }),
    prisma.instagramPost.deleteMany({ where: { shop } }),
    prisma.instagramStory.deleteMany({ where: { shop } }),
  ]);
}

interface InstagramMediaNode {
  id: string;
  caption?: string;
  media_type: string;
  // Instagram leaves this out for some videos (e.g. reels with copyrighted
  // music); only thumbnail_url is sent then.
  media_url?: string;
  thumbnail_url?: string;
  permalink: string;
  timestamp: string;
  like_count?: number;
  comments_count?: number;
  children?: { data?: CarouselChild[] };
}

async function fetchAllInstagramMedia(accessToken: string) {
  const media: InstagramMediaNode[] = [];

  const params = new URLSearchParams({
    fields:
      "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count,children{media_type,media_url,thumbnail_url}",
    access_token: accessToken,
    limit: "50",
  });

  let url: string | null = `${INSTAGRAM_GRAPH_BASE}/v21.0/me/media?${params.toString()}`;

  while (url) {
    const response: Response = await fetch(url);

    if (!response.ok) {
      throw new Error(`Failed to fetch Instagram media: ${await response.text()}`);
    }

    const json: { data: InstagramMediaNode[]; paging?: { next?: string } } =
      await response.json();

    media.push(...json.data);
    url = json.paging?.next ?? null;
  }

  return media;
}

interface CarouselChild {
  media_type: string;
  media_url?: string;
  thumbnail_url?: string;
}

// ---------- Media URLs ----------
// Media is shown straight from Instagram's CDN (nothing is stored on our
// server). Those URLs are signed and stop working after a few days; the
// expiry is the hex unix time in their "oe" query parameter. Before they
// expire the posts are re-fetched from Instagram, which returns fresh URLs.
const URL_REFRESH_BEFORE_MS = 24 * 60 * 60 * 1000;

/** When an Instagram CDN URL stops working, or null if it never does. */
export function instagramUrlExpiresAt(url: string | null | undefined) {
  if (!url || url.startsWith("/")) return null;
  try {
    const oe = new URL(url).searchParams.get("oe");
    if (!oe || !/^[0-9a-f]+$/i.test(oe)) return null;
    return new Date(parseInt(oe, 16) * 1000);
  } catch {
    return null;
  }
}

/**
 * True when a stored media URL must be replaced: it is a copy from the old
 * local "/uploads/ig-..." storage, or an Instagram URL that expires within
 * a day.
 */
function needsNewUrl(url: string | null | undefined, now = Date.now()) {
  if (!url) return false;
  if (url.startsWith("/uploads/")) return true;
  const expiresAt = instagramUrlExpiresAt(url);
  return expiresAt !== null && expiresAt.getTime() - now < URL_REFRESH_BEFORE_MS;
}

function isExpired(url: string | null | undefined, now = Date.now()) {
  const expiresAt = instagramUrlExpiresAt(url);
  return expiresAt !== null && expiresAt.getTime() <= now;
}

function carouselUrls(json: string | null) {
  if (!json) return [] as string[];
  try {
    const children = JSON.parse(json) as Array<{ media_url?: string | null; thumbnail_url?: string | null }>;
    return children.flatMap((child) => [child.media_url, child.thumbnail_url]).filter(Boolean) as string[];
  } catch {
    return [];
  }
}

async function fetchCarouselChildren(mediaId: string, accessToken: string) {
  const params = new URLSearchParams({
    fields: "media_type,media_url,thumbnail_url",
    access_token: accessToken,
  });

  const response = await fetch(
    `${INSTAGRAM_GRAPH_BASE}/v21.0/${mediaId}/children?${params.toString()}`,
  );

  if (!response.ok) {
    throw new Error(`Failed to fetch carousel children: ${await response.text()}`);
  }

  const json: { data: CarouselChild[] } = await response.json();
  return json.data;
}

// Public profile details for feed headers. Optional: a failure here never
// blocks the post sync.
async function fetchInstagramProfileStats(accessToken: string) {
  try {
    const params = new URLSearchParams({
      fields: "username,profile_picture_url,followers_count,media_count",
      access_token: accessToken,
    });
    const response = await fetch(`${INSTAGRAM_GRAPH_BASE}/v21.0/me?${params.toString()}`);
    if (!response.ok) return null;
    return (await response.json()) as {
      username?: string;
      profile_picture_url?: string;
      followers_count?: number;
      media_count?: number;
    };
  } catch {
    return null;
  }
}

// When each shop's profile was last fetched by this server process.
const profileRefreshedAt = new Map<string, number>();
const PROFILE_REFRESH_MS = 6 * 60 * 60 * 1000;
const PROFILE_RETRY_MS = 5 * 60 * 1000;

/**
 * The connected account with fresh profile details (photo, followers, post
 * count) for feed headers. Fetches them when they are missing or older than
 * six hours, without a full post sync; failures keep the stored values.
 */
export async function refreshInstagramProfile(shop: string) {
  const account = await getInstagramAccount(shop);
  if (!account) return null;

  const missing =
    account.followersCount === null ||
    account.mediaCount === null ||
    !account.profilePictureUrl ||
    needsNewUrl(account.profilePictureUrl);
  const age = Date.now() - (profileRefreshedAt.get(shop) ?? 0);
  if (age < (missing ? PROFILE_RETRY_MS : PROFILE_REFRESH_MS)) return account;
  profileRefreshedAt.set(shop, Date.now());

  const stats = await fetchInstagramProfileStats(account.accessToken);
  if (!stats) return account;
  const data = {
    username: stats.username || account.username,
    profilePictureUrl: stats.profile_picture_url || account.profilePictureUrl,
    followersCount: stats.followers_count ?? account.followersCount,
    mediaCount: stats.media_count ?? account.mediaCount,
  };
  // Raw update so updatedAt (shown as "last synced") is left alone.
  await prisma.$executeRaw`
    UPDATE \`InstagramAccount\`
    SET username = ${data.username},
        profilePictureUrl = ${data.profilePictureUrl},
        followersCount = ${data.followersCount},
        mediaCount = ${data.mediaCount}
    WHERE shop = ${shop}`;
  return { ...account, ...data };
}

// ---------- Stories (Stories bar layout) ----------
// Instagram only returns a business/creator account's active stories (last
// 24 hours); their media URLs are re-fetched regularly. Failures (no stories permission, expired token) are
// silent: the Stories bar simply stays hidden.
const STORY_LIFETIME_MS = 24 * 60 * 60 * 1000;
const STORIES_REFRESH_MS = 30 * 60 * 1000;
const storiesRefreshedAt = new Map<string, number>();

interface InstagramStoryNode {
  id: string;
  media_type: string;
  media_url?: string;
  thumbnail_url?: string;
  permalink?: string;
  timestamp: string;
}

async function fetchInstagramStories(accessToken: string): Promise<InstagramStoryNode[] | null> {
  try {
    const params = new URLSearchParams({
      fields: "id,media_type,media_url,thumbnail_url,permalink,timestamp",
      access_token: accessToken,
    });
    const response = await fetch(`${INSTAGRAM_GRAPH_BASE}/v21.0/me/stories?${params.toString()}`);
    if (!response.ok) return null;
    const json = (await response.json()) as { data?: InstagramStoryNode[] };
    return json.data ?? [];
  } catch {
    return null;
  }
}

/** Re-fetches the shop's active stories (at most every 30 minutes unless forced). */
export async function refreshInstagramStories(shop: string, force = false) {
  const last = storiesRefreshedAt.get(shop) ?? 0;
  if (!force && Date.now() - last < STORIES_REFRESH_MS) return;
  storiesRefreshedAt.set(shop, Date.now());

  const account = await getInstagramAccount(shop);
  if (!account) return;
  const stories = await fetchInstagramStories(account.accessToken);
  if (!stories) return;

  const cutoff = new Date(Date.now() - STORY_LIFETIME_MS);
  const active = stories.filter((story) => story.media_url && new Date(story.timestamp) > cutoff);
  for (const story of active) {
    const data = {
      mediaType: story.media_type,
      mediaUrl: story.media_url ?? "",
      thumbnailUrl: story.thumbnail_url ?? null,
      permalink: story.permalink ?? null,
      timestamp: new Date(story.timestamp),
    };
    await prisma.instagramStory.upsert({
      where: { shop_igMediaId: { shop, igMediaId: story.id } },
      create: { shop, igMediaId: story.id, ...data },
      update: data,
    });
  }
  // Stories that expired or were deleted on Instagram.
  await prisma.instagramStory.deleteMany({
    where: {
      shop,
      OR: [{ igMediaId: { notIn: active.map((story) => story.id) } }, { timestamp: { lt: cutoff } }],
    },
  });
}

/** Active (last 24 hours) stories, newest first. */
export function getInstagramStories(shop: string) {
  return prisma.instagramStory.findMany({
    where: { shop, timestamp: { gte: new Date(Date.now() - STORY_LIFETIME_MS) } },
    orderBy: { timestamp: "desc" },
    take: 30,
  });
}

// ---------- Revoked connections ----------
/** True for Instagram's "this token can no longer be used" errors (code 190). */
export function isInstagramAuthError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("OAuthException") || message.includes('"code":190');
}

/**
 * Remembers that Instagram refused the shop's token (revoked, app removed,
 * account checkpoint) by marking it expired, so the admin shows the
 * "Reconnect" banner and button. Reconnecting stores a new expiry date.
 */
export async function markInstagramConnectionInvalid(shop: string) {
  await prisma.$executeRaw`
    UPDATE \`InstagramAccount\`
    SET tokenExpiresAt = ${new Date(Date.now() - 1000)}
    WHERE shop = ${shop} AND tokenExpiresAt > NOW()`;
}

// ---------- Access token ----------
// Long-lived tokens last 60 days and can be extended (to a new 60 days) once
// they are at least a day old. Done during syncs so a store that keeps its
// feed visible never needs to reconnect.
const TOKEN_REFRESH_WHEN_LEFT_MS = 50 * 24 * 60 * 60 * 1000;

async function refreshAccessTokenIfNeeded(account: {
  shop: string;
  accessToken: string;
  tokenExpiresAt: Date;
}) {
  const left = account.tokenExpiresAt.getTime() - Date.now();
  if (left <= 0 || left > TOKEN_REFRESH_WHEN_LEFT_MS) return null;
  try {
    const params = new URLSearchParams({
      grant_type: "ig_refresh_token",
      access_token: account.accessToken,
    });
    const response = await fetch(`${INSTAGRAM_GRAPH_BASE}/refresh_access_token?${params.toString()}`);
    if (!response.ok) return null;
    const json = (await response.json()) as { access_token?: string; expires_in?: number };
    if (!json.access_token) return null;
    const tokenExpiresAt = new Date(Date.now() + (json.expires_in ?? 60 * 24 * 60 * 60) * 1000);
    await prisma.$executeRaw`
      UPDATE \`InstagramAccount\`
      SET accessToken = ${json.access_token}, tokenExpiresAt = ${tokenExpiresAt}
      WHERE shop = ${account.shop}`;
    return json.access_token;
  } catch {
    return null;
  }
}

// ---------- Keeping media URLs fresh ----------
const FRESHEN_RETRY_MS = 10 * 60 * 1000;
// A revoked/expired token won't fix itself until the merchant reconnects.
const FRESHEN_DEAD_TOKEN_RETRY_MS = 6 * 60 * 60 * 1000;
const freshenAttemptAt = new Map<string, number>();
const freshenRunning = new Map<string, Promise<void>>();

/**
 * Re-syncs a shop's posts when any stored media URL is old local storage or
 * expires within a day. Throttled per shop; concurrent callers share one run.
 * Resolves once the shop's URLs are usable (or the refresh gave up).
 */
export function freshenInstagramMedia(shop: string): Promise<void> {
  const running = freshenRunning.get(shop);
  if (running) return running;
  if (Date.now() - (freshenAttemptAt.get(shop) ?? 0) < FRESHEN_RETRY_MS) return Promise.resolve();

  freshenAttemptAt.set(shop, Date.now());
  const run = (async () => {
    const posts = await prisma.instagramPost.findMany({
      where: { shop },
      select: { mediaUrl: true, thumbnailUrl: true, carouselChildren: true },
    });
    const now = Date.now();
    const stale = posts.some(
      (post) =>
        needsNewUrl(post.mediaUrl, now) ||
        needsNewUrl(post.thumbnailUrl, now) ||
        carouselUrls(post.carouselChildren).some((url) => needsNewUrl(url, now)),
    );
    if (!stale) return;
    await syncInstagramPosts(shop);
  })()
    .catch(async (error) => {
      if (isInstagramAuthError(error)) {
        await markInstagramConnectionInvalid(shop).catch(() => {});
        // Retry much later; logged as one line, not a stack trace.
        freshenAttemptAt.set(shop, Date.now() + FRESHEN_DEAD_TOKEN_RETRY_MS - FRESHEN_RETRY_MS);
        console.warn(`Instagram connection for ${shop} is no longer valid; the merchant needs to reconnect.`);
        return;
      }
      console.error(`Refreshing Instagram media URLs for ${shop} failed:`, error);
    })
    .finally(() => {
      freshenRunning.delete(shop);
    });
  freshenRunning.set(shop, run);
  return run;
}

/**
 * For request handlers: refreshes in the background, but waits (up to
 * `waitMs`) when some URL has already expired, so visitors don't get broken
 * images.
 */
export async function ensureFreshInstagramMedia(
  shop: string,
  posts: Array<{ mediaUrl: string; thumbnailUrl: string | null }>,
  waitMs = 8000,
) {
  const run = freshenInstagramMedia(shop);
  const now = Date.now();
  const expired = posts.some((post) => isExpired(post.mediaUrl, now) || isExpired(post.thumbnailUrl, now));
  if (!expired) return false;
  await Promise.race([run, new Promise((resolve) => setTimeout(resolve, waitMs))]);
  return true;
}

const REFRESHER_INTERVAL_MS = 60 * 60 * 1000;

/**
 * Hourly background job: refreshes URLs for every connected shop that needs
 * it, so feeds stay working even on stores with no recent visitors.
 * Safe to call more than once.
 */
export function startInstagramMediaRefresher() {
  const state = globalThis as typeof globalThis & { __igMediaRefresher?: NodeJS.Timeout };
  if (state.__igMediaRefresher) return;
  const tick = async () => {
    try {
      const accounts = await prisma.instagramAccount.findMany({ select: { shop: true } });
      for (const { shop } of accounts) {
        await freshenInstagramMedia(shop);
      }
    } catch (error) {
      console.error("Instagram media refresher failed:", error);
    }
  };
  state.__igMediaRefresher = setInterval(tick, REFRESHER_INTERVAL_MS);
  state.__igMediaRefresher.unref?.();
  setTimeout(tick, 60 * 1000).unref?.();
}

// ---------- "New posts on Instagram" check ----------
// Admin pages ask whether the account has posts the app hasn't synced yet,
// to suggest a sync. One small request (newest 25 ids), cached a few
// minutes per shop; any error counts as "nothing new".
const NEW_POSTS_CACHE_MS = 3 * 60 * 1000;
const newPostsCache = new Map<string, { at: number; count: number }>();

export async function countUnsyncedInstagramPosts(shop: string): Promise<number> {
  const cached = newPostsCache.get(shop);
  if (cached && Date.now() - cached.at < NEW_POSTS_CACHE_MS) return cached.count;
  try {
    const account = await getInstagramAccount(shop);
    if (!account || account.tokenExpiresAt < new Date()) return 0;
    const params = new URLSearchParams({ fields: "id", limit: "25", access_token: account.accessToken });
    const response = await fetch(`${INSTAGRAM_GRAPH_BASE}/v21.0/me/media?${params.toString()}`, {
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) return 0;
    const json = (await response.json()) as { data?: { id: string }[] };
    const ids = (json.data ?? []).map((node) => node.id);
    const known = ids.length
      ? await prisma.instagramPost.count({ where: { shop, igMediaId: { in: ids } } })
      : 0;
    const count = Math.max(0, ids.length - known);
    newPostsCache.set(shop, { at: Date.now(), count });
    return count;
  } catch {
    return 0;
  }
}

export async function syncInstagramPosts(shop: string) {
  newPostsCache.delete(shop);
  const account = await getInstagramAccount(shop);
  if (!account) {
    throw new Error(`No Instagram account connected for shop ${shop}`);
  }

  const feed = await prisma.feed.findFirst({
    where: { shop },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
  });
  const autoShowNewPosts = feed?.autoShowNewPosts ?? true;

  const accessToken = (await refreshAccessTokenIfNeeded(account)) ?? account.accessToken;
  const media = await fetchAllInstagramMedia(accessToken);
  const stats = await fetchInstagramProfileStats(accessToken);
  if (stats) profileRefreshedAt.set(shop, Date.now());

  await Promise.all(
    media.map(async (node) => {
      // A video without a playable URL is shown as its thumbnail image (a
      // click still opens it on Instagram). Nothing at all to show: skip it.
      const mediaUrl = node.media_url || node.thumbnail_url;
      if (!mediaUrl) return null;
      const mediaType = node.media_url ? node.media_type : "IMAGE";

      // Albums normally come with their children expanded; fetch them
      // separately only when Instagram left them out.
      let children: CarouselChild[] | null = null;
      if (node.media_type === "CAROUSEL_ALBUM") {
        children = node.children?.data?.length
          ? node.children.data
          : await fetchCarouselChildren(node.id, accessToken).catch(() => null);
      }

      const data = {
        mediaType,
        mediaUrl,
        thumbnailUrl: node.thumbnail_url ?? null,
        permalink: node.permalink,
        caption: node.caption,
        carouselChildren: children
          ? JSON.stringify(
              children
                .filter((child) => child.media_url || child.thumbnail_url)
                .map((child) => ({
                  // Same fallback as above for slides without a video URL.
                  media_type: child.media_url ? child.media_type : "IMAGE",
                  media_url: child.media_url || child.thumbnail_url,
                  thumbnail_url: child.thumbnail_url ?? null,
                })),
            )
          : null,
        timestamp: new Date(node.timestamp),
        // Shown when a feed turns on "Show like and comment counts".
        likeCount: typeof node.like_count === "number" ? node.like_count : null,
        commentsCount: typeof node.comments_count === "number" ? node.comments_count : null,
      };

      return prisma.instagramPost.upsert({
        where: { shop_igMediaId: { shop, igMediaId: node.id } },
        create: { shop, igMediaId: node.id, hidden: !autoShowNewPosts, ...data },
        update: data,
      });
    }),
  );

  // Stories are optional: never let them fail the post sync.
  await refreshInstagramStories(shop, true).catch(() => {});

  const currentMediaIds = media.map((node) => node.id);
  await prisma.instagramPost.deleteMany({
    where: { shop, igMediaId: { notIn: currentMediaIds } },
  });

  // Bump updatedAt so the admin can show a "last synced" time, without
  // adding a dedicated column for it.
  await prisma.instagramAccount.update({
    where: { shop },
    data: {
      accessToken,
      ...(stats
        ? {
            username: stats.username || account.username,
            profilePictureUrl: stats.profile_picture_url || account.profilePictureUrl,
            followersCount: stats.followers_count ?? account.followersCount,
            mediaCount: stats.media_count ?? account.mediaCount,
          }
        : {}),
    },
  });

  return media.length;
}

export async function getInstagramPosts(shop: string) {
  const posts = await prisma.instagramPost.findMany({
    where: { shop, hidden: false },
    orderBy: { timestamp: "desc" },
  });
  return [...posts].sort(
    (a, b) => Number(b.pinned) - Number(a.pinned) || a.position - b.position,
  );
}

export function getAllInstagramPosts(shop: string) {
  return prisma.instagramPost.findMany({
    where: { shop },
    orderBy: { timestamp: "desc" },
  });
}

export function setInstagramPostPinned(id: string, pinned: boolean) {
  return prisma.instagramPost.update({ where: { id }, data: { pinned } });
}

export function setInstagramPostHidden(id: string, hidden: boolean) {
  return prisma.instagramPost.update({ where: { id }, data: { hidden } });
}

export function setInstagramPostsHiddenBulk(
  shop: string,
  ids: string[],
  hidden: boolean,
) {
  return prisma.instagramPost.updateMany({
    where: { shop, id: { in: ids } },
    data: { hidden },
  });
}

export async function reorderInstagramPosts(shop: string, orderedIds: string[]) {
  await prisma.$transaction(
    orderedIds.map((id, index) =>
      prisma.instagramPost.updateMany({
        where: { shop, id },
        data: { position: index },
      }),
    ),
  );
}

export async function moveInstagramPost(
  shop: string,
  id: string,
  direction: "up" | "down",
) {
  const items = await prisma.instagramPost.findMany({
    where: { shop },
    orderBy: { timestamp: "desc" },
  });
  const index = items.findIndex((item) => item.id === id);
  if (index === -1) return;

  const swapIndex = direction === "up" ? index - 1 : index + 1;
  if (swapIndex < 0 || swapIndex >= items.length) return;

  const current = items[index];
  const swapWith = items[swapIndex];

  await prisma.$transaction([
    prisma.instagramPost.update({
      where: { id: current.id },
      data: { position: swapWith.position },
    }),
    prisma.instagramPost.update({
      where: { id: swapWith.id },
      data: { position: current.position },
    }),
  ]);
}
