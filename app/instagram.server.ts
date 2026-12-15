import { createHash } from "node:crypto";
import prisma from "./db.server";
import { cacheRemoteFile } from "./uploads.server";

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
  media_url: string;
  thumbnail_url?: string;
  permalink: string;
  timestamp: string;
  like_count?: number;
  comments_count?: number;
}

async function fetchAllInstagramMedia(accessToken: string) {
  const media: InstagramMediaNode[] = [];

  const params = new URLSearchParams({
    fields: "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count",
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
  media_url: string;
  thumbnail_url?: string;
}

function extensionFromUrl(url: string, isVideo: boolean) {
  try {
    const pathname = new URL(url).pathname;
    const match = pathname.match(/\.(jpg|jpeg|png|webp|mp4|mov|webm)$/i);
    if (match) return `.${match[1].toLowerCase()}`;
  } catch {
    // Not a parseable URL - fall through to the type-based default.
  }
  return isVideo ? ".mp4" : ".jpg";
}

// Downloads an Instagram-hosted media URL into our own storage, keyed by a
// name derived from the Instagram media id so re-syncing the same post skips
// the re-download. Falls back to the original URL if the fetch fails (it's
// still fresh right after an Instagram API call, just not long-term stable).
async function cacheInstagramMedia(
  key: string,
  url: string | undefined,
  mediaType: string,
) {
  if (!url) return url;

  const isVideo = mediaType === "VIDEO";
  const filename = `ig-${key}${extensionFromUrl(url, isVideo)}`;
  const cachedUrl = await cacheRemoteFile(url, filename);
  return cachedUrl ?? url;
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

// Instagram's picture URLs expire, so keep our own copy like post media.
// The file name changes when the photo changes (its CDN path changes).
async function cacheProfilePicture(igUserId: string, url: string | undefined) {
  if (!url) return undefined;
  try {
    const hash = createHash("sha1").update(new URL(url).pathname).digest("hex").slice(0, 10);
    return (await cacheInstagramMedia(`profile-${igUserId}-${hash}`, url, "IMAGE")) ?? undefined;
  } catch {
    return undefined;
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
    account.followersCount === null || account.mediaCount === null || !account.profilePictureUrl;
  const age = Date.now() - (profileRefreshedAt.get(shop) ?? 0);
  if (age < (missing ? PROFILE_RETRY_MS : PROFILE_REFRESH_MS)) return account;
  profileRefreshedAt.set(shop, Date.now());

  const stats = await fetchInstagramProfileStats(account.accessToken);
  if (!stats) return account;
  const data = {
    username: stats.username || account.username,
    profilePictureUrl:
      (await cacheProfilePicture(account.igUserId, stats.profile_picture_url)) ??
      account.profilePictureUrl,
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
// 24 hours), and their media URLs expire, so they are cached like posts and
// refreshed regularly. Failures (no stories permission, expired token) are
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
    const [mediaUrl, thumbnailUrl] = await Promise.all([
      cacheInstagramMedia(`story-${story.id}`, story.media_url, story.media_type),
      cacheInstagramMedia(`story-${story.id}-thumb`, story.thumbnail_url, "IMAGE"),
    ]);
    const data = {
      mediaType: story.media_type,
      mediaUrl: mediaUrl ?? story.media_url ?? "",
      thumbnailUrl: thumbnailUrl ?? null,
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

export async function syncInstagramPosts(shop: string) {
  const account = await getInstagramAccount(shop);
  if (!account) {
    throw new Error(`No Instagram account connected for shop ${shop}`);
  }

  const feed = await prisma.feed.findFirst({
    where: { shop },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
  });
  const autoShowNewPosts = feed?.autoShowNewPosts ?? true;

  const media = await fetchAllInstagramMedia(account.accessToken);
  const stats = await fetchInstagramProfileStats(account.accessToken);
  const profilePictureUrl = await cacheProfilePicture(account.igUserId, stats?.profile_picture_url);
  if (stats) profileRefreshedAt.set(shop, Date.now());

  await Promise.all(
    media.map(async (node) => {
      const carouselChildren =
        node.media_type === "CAROUSEL_ALBUM"
          ? await fetchCarouselChildren(node.id, account.accessToken)
          : null;

      const [cachedMediaUrl, cachedThumbnailUrl, cachedChildren] =
        await Promise.all([
          cacheInstagramMedia(node.id, node.media_url, node.media_type),
          cacheInstagramMedia(`${node.id}-thumb`, node.thumbnail_url, "IMAGE"),
          carouselChildren
            ? Promise.all(
                carouselChildren.map(async (child, index) => ({
                  media_type: child.media_type,
                  media_url: await cacheInstagramMedia(
                    `${node.id}-c${index}`,
                    child.media_url,
                    child.media_type,
                  ),
                  thumbnail_url: await cacheInstagramMedia(
                    `${node.id}-c${index}-thumb`,
                    child.thumbnail_url,
                    "IMAGE",
                  ),
                })),
              )
            : null,
        ]);

      const data = {
        mediaType: node.media_type,
        mediaUrl: cachedMediaUrl ?? node.media_url,
        thumbnailUrl: cachedThumbnailUrl,
        permalink: node.permalink,
        caption: node.caption,
        carouselChildren: cachedChildren
          ? JSON.stringify(cachedChildren)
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
      accessToken: account.accessToken,
      ...(stats
        ? {
            username: stats.username || account.username,
            profilePictureUrl: profilePictureUrl ?? account.profilePictureUrl,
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
