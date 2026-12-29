import type { LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { buildStorefrontPayload, DEFAULT_FEED } from "../storefront-payload.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.public.appProxy(request);

  if (!session) {
    return Response.json({ posts: [], locale: "en", feed: DEFAULT_FEED });
  }

  // Theme blocks pass ?feed=<id> (their "Feed ID" setting). Blocks without
  // one, including every block added before multi-feed support, get the
  // shop's default feed - or, when the default's layout isn't in the plan,
  // a feed whose layout is (see getStorefrontFeed).
  const url = new URL(request.url);
  const requestedFeedId = url.searchParams.get("feed");
  // embed=1: a feed added with Channels > Embed code.
  return Response.json(
    await buildStorefrontPayload(session.shop, requestedFeedId, { embed: url.searchParams.get("embed") === "1" }),
  );
};
