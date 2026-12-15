import type { Config } from "@react-router/dev/config";

// React Router 7.18.7+ rejects actions (form posts / fetcher.submit) with
// "400 Bad Request" when the browser's Origin header doesn't exactly match
// request.url's origin - including the scheme. Behind the Cloudflare dev
// tunnel or a production HTTPS proxy, Node receives the request over plain
// http while the browser sends `Origin: https://...`, so every action fails.
// List the app's own hosts here so those submissions are accepted.
function hostOf(url: string | undefined) {
  if (!url) return null;
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

const allowedActionOrigins = [
  "instavo.kaswebtechsolutions.com",
  hostOf(process.env.SHOPIFY_APP_URL),
  hostOf(process.env.HOST),
  // `shopify app dev` quick tunnels get a new random subdomain each run.
  ...(process.env.NODE_ENV === "production" ? [] : ["*.trycloudflare.com"]),
].filter((host, index, list): host is string =>
  Boolean(host) && list.indexOf(host) === index,
);

export default {
  allowedActionOrigins,
} satisfies Config;
