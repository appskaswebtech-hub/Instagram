import type { LoaderFunctionArgs } from "react-router";
import prisma from "../db.server";
import { ensureFreshInstagramMedia } from "../instagram.server";
import { resolveMediaUrl } from "../uploads.server";
import { getYouTubeThumbnailUrl } from "../youtube";

// Channels > Email snippet: a lasting image address for a post. Instagram's
// own image links expire after a while, so emails point here and this sends
// the reader on to the post's current image. "ig-<id>" or "cm-<id>".
export const loader = async ({ params }: LoaderFunctionArgs) => {
  const key = String(params.key ?? "");
  const id = key.slice(3);
  if (!/^[a-z0-9]{10,40}$/i.test(id)) throw new Response("Not found", { status: 404 });

  let target: string | null = null;
  if (key.startsWith("ig-")) {
    const post = await prisma.instagramPost.findUnique({ where: { id } });
    if (post && !post.hidden) {
      const fresh = (await ensureFreshInstagramMedia(post.shop, [post]))
        ? await prisma.instagramPost.findUnique({ where: { id } })
        : post;
      if (fresh) target = fresh.thumbnailUrl || (fresh.mediaType === "VIDEO" ? null : fresh.mediaUrl);
    }
  } else if (key.startsWith("cm-")) {
    const item = await prisma.customMedia.findUnique({ where: { id } });
    if (item && !item.hidden) {
      target = item.mediaType === "video" ? getYouTubeThumbnailUrl(item.url) : resolveMediaUrl(item.url);
    }
  }
  if (!target) throw new Response("Not found", { status: 404 });
  return new Response(null, {
    status: 302,
    headers: { Location: resolveMediaUrl(target), "Cache-Control": "public, max-age=3600" },
  });
};
