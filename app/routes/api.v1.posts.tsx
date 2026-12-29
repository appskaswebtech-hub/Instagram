import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { getChannelSettings, shopForApiKey } from "../channels.server";
import { buildStorefrontPayload } from "../storefront-payload.server";
import { getCachedPlanHandle } from "../plan-limits.server";
import { canUseChannel } from "../plans";

// Channels > Feed API: GET /api/v1/posts?feed=<Feed ID>
// Auth: "Authorization: Bearer <key>" (or ?key=<key>). Returns the same
// posts and settings the storefront widget gets. Pro plan.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
};

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { ...CORS, "Cache-Control": "no-store" } });
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);
  const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const shop = await shopForApiKey(bearer || url.searchParams.get("key"));
  if (!shop) return json({ error: "Invalid or missing API key." }, 401);
  if (!canUseChannel("api", await getCachedPlanHandle(shop))) {
    return json({ error: "The Feed API is part of the Pro plan." }, 403);
  }
  if (!(await getChannelSettings(shop)).apiEnabled) {
    return json({ error: "The Feed API is turned off in the app's Settings." }, 403);
  }
  const data = await buildStorefrontPayload(shop, url.searchParams.get("feed"));
  if ("paused" in data && data.paused) return json({ paused: true, posts: [] });
  return json({
    feed: data.feed,
    posts: data.posts,
    mobilePosts: data.mobilePosts,
    profile: data.profile,
    stories: data.stories,
    locale: data.locale,
  });
};

// CORS preflight (browsers send OPTIONS before a request with Authorization).
export const action = async ({ request }: ActionFunctionArgs) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  return json({ error: "Method not allowed." }, 405);
};
