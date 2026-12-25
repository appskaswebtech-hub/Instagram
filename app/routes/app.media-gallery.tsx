import type { LoaderFunctionArgs } from "react-router";
import { redirect } from "react-router";
import { authenticate } from "../shopify.server";
import { ensureMediaGallery } from "../feed.server";
import { getDictionary, resolveLocale } from "../i18n/resolve.server";

/**
 * Media library > Gallery editor: opens the shop's Media gallery (custom
 * media only, separate from the Instagram feeds) in the editor, creating it
 * the first time.
 */
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const locale = await resolveLocale(session.shop, request);
  const t = getDictionary(locale, "customMedia");
  const tl = getDictionary(locale, "layouts");
  const gallery = await ensureMediaGallery(session.shop, t.galleryDefaultName, tl.defaultTitle);
  const url = new URL(request.url);
  throw redirect(`/app/feeds/${gallery.id}${url.search}`);
};
