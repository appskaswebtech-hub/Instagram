import { createHash, timingSafeEqual } from "node:crypto";

// Login for the internal team pages (/team/...). Not Shopify auth: these
// pages are for the app team, never shown to merchants.
//
// Set both in the server's .env to turn the pages on:
//   TEAM_USERNAME=...
//   TEAM_PASSWORD=...   (long and random)
// Without them every /team page answers 404, as if it didn't exist.

const PRIVATE_HEADERS = {
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow",
};

function sameText(a: string, b: string) {
  // Hash first so lengths always match and the compare takes constant time.
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

/**
 * Throws a 404 (not configured) or 401 (asks the browser for the login)
 * unless the request carries the team username and password.
 */
export function requireTeam(request: Request) {
  // eslint-disable-next-line no-undef
  const username = process.env.TEAM_USERNAME ?? "";
  // eslint-disable-next-line no-undef
  const password = process.env.TEAM_PASSWORD ?? "";
  if (!username || !password) {
    throw new Response("Not found", { status: 404, headers: PRIVATE_HEADERS });
  }

  const header = request.headers.get("Authorization") ?? "";
  if (header.startsWith("Basic ")) {
    try {
      const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
      const split = decoded.indexOf(":");
      const user = decoded.slice(0, split);
      const pass = decoded.slice(split + 1);
      if (split > 0 && sameText(user, username) && sameText(pass, password)) return;
    } catch {
      /* malformed header: ask again */
    }
  }
  throw new Response("Login required", {
    status: 401,
    headers: { ...PRIVATE_HEADERS, "WWW-Authenticate": 'Basic realm="InstaGallery team", charset="UTF-8"' },
  });
}

export { PRIVATE_HEADERS };
