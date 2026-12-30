import type { ActionFunctionArgs } from "react-router";
import { isbot } from "isbot";
import { authenticate } from "../shopify.server";
import { recordEvents } from "../analytics.server";

// Storefront widget analytics: POST /apps/instafeed/track (app proxy, so the
// shop comes from Shopify's signature). Body: {"events":[...]}, sent with
// navigator.sendBeacon as text. See app/analytics.server.ts.
const MAX_BODY_BYTES = 16_384;

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.public.appProxy(request);
  // Not installed, crawlers, or an oversized body: accept and ignore.
  if (!session || isbot(request.headers.get("user-agent") ?? "")) {
    return new Response(null, { status: 204 });
  }
  let body: { events?: unknown } | null = null;
  try {
    const text = await request.text();
    if (text.length > 0 && text.length <= MAX_BODY_BYTES) body = JSON.parse(text);
  } catch {
    // Not JSON: ignore quietly (anyone can post junk here).
  }
  if (body) {
    try {
      await recordEvents(session.shop, body.events);
    } catch (error) {
      // A DB hiccup must never show up on the storefront.
      console.error("[analytics] track failed:", session.shop, error instanceof Error ? error.message : error);
    }
  }
  return new Response(null, { status: 204 });
};

// Anything but POST.
export const loader = () => new Response(null, { status: 405 });
