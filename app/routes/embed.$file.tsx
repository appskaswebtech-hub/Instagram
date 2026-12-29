import type { LoaderFunctionArgs } from "react-router";
import { readFile } from "node:fs/promises";
import path from "node:path";

// Channels > Embed code: the storefront widget's own script, styles and logo,
// so pages that can't use the theme app block (page builders, custom pages
// on the store) can load the feed. The feed data still comes from the app
// proxy (/apps/instafeed/posts), so it only works on the shop's own domain.
const FILES: Record<string, string> = {
  "instafeed.js": "application/javascript; charset=utf-8",
  "instafeed.css": "text/css; charset=utf-8",
  "app-logo.png": "image/png",
};
const ASSETS = path.join(process.cwd(), "extensions", "instagram-feed", "assets");

export const loader = async ({ params }: LoaderFunctionArgs) => {
  const file = String(params.file ?? "");
  const type = FILES[file];
  if (!type) throw new Response("Not found", { status: 404 });
  try {
    const body = await readFile(path.join(ASSETS, file));
    return new Response(body, {
      headers: {
        "Content-Type": type,
        // Short cache: these change with each app release.
        "Cache-Control": "public, max-age=3600",
        "Access-Control-Allow-Origin": "*",
      },
    });
  } catch {
    throw new Response("Not found", { status: 404 });
  }
};
