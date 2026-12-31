import { useEffect, useState } from "react";
import type { LoaderFunctionArgs, MetaFunction } from "react-router";
import { data, useLoaderData } from "react-router";
import { getChannelSettings, shopForBioHandle } from "../channels.server";
import { buildStorefrontPayload } from "../storefront-payload.server";
import { getCachedPlanHandle } from "../plan-limits.server";
import { canUseChannel } from "../plans";
import { getDictionary } from "../i18n/resolve.server";
import { normalizeLocale, type Locale } from "../i18n/locales";

// Channels > Link-in-bio page: a public, phone-first page for the Instagram
// bio link. The shop's posts (one feed, its order) with their tagged
// products, each linking to the product on the store.
const MAX_POSTS = 60;

type BioProduct = {
  title: string;
  price: string;
  currencyCode: string;
  imageUrl: string | null;
  url: string;
  // Settings > Reviews (only when on and the plan has it).
  rating: number | null;
  ratingCount: number | null;
};
type BioPost = {
  id: string;
  image: string;
  isVideo: boolean;
  caption: string;
  permalink: string | null;
  products: BioProduct[];
};

// Settings > Language "Auto": the visitor's browser language (first supported
// one in Accept-Language). This page isn't on the storefront, so there is no
// theme language to read. Unsupported or missing: English.
function browserLocale(header: string | null): Locale {
  for (const part of (header ?? "").split(",")) {
    const tag = part.split(";")[0].trim();
    if (!tag || tag === "*") continue;
    const locale = normalizeLocale(tag);
    if (locale !== "en" || tag.toLowerCase().startsWith("en")) return locale;
  }
  return "en";
}

export const loader = async ({ params, request }: LoaderFunctionArgs) => {
  const shop = shopForBioHandle(params.handle);
  const settings = shop ? await getChannelSettings(shop) : null;
  const plan = shop ? await getCachedPlanHandle(shop) : "free";
  if (!shop || !settings?.bioEnabled || !canUseChannel("bio", plan)) {
    return data({ ok: false as const, t: getDictionary("en", "channels") }, { status: 404 });
  }

  const payload = await buildStorefrontPayload(shop, settings.bioFeedId);
  const locale =
    "autoLocale" in payload && payload.autoLocale
      ? browserLocale(request.headers.get("accept-language"))
      : normalizeLocale(payload.locale);
  const t = getDictionary(locale, "channels");
  const storeUrl = (settings.bioStoreUrl || `https://${shop}`).replace(/\/$/, "");
  const utm = "utm_source=instagram&utm_medium=link_in_bio&utm_campaign=instagallery";
  const profile = "profile" in payload ? payload.profile : null;
  const posts: BioPost[] = (payload.posts as Array<Record<string, unknown>>)
    .map((post) => {
      const mediaType = String(post.mediaType ?? "");
      const isVideo = mediaType.toUpperCase() === "VIDEO";
      const image = (post.thumbnailUrl as string | null) || (isVideo ? "" : String(post.mediaUrl ?? ""));
      const products = ((post.products as Array<Record<string, unknown>> | undefined) ?? []).map((product) => ({
        title: String(product.title ?? ""),
        price: String(product.price ?? ""),
        currencyCode: String(product.currencyCode ?? "USD"),
        imageUrl: (product.imageUrl as string | null) ?? null,
        rating: typeof product.rating === "number" ? product.rating : null,
        ratingCount: typeof product.ratingCount === "number" ? product.ratingCount : null,
        url: `${storeUrl}/products/${encodeURIComponent(String(product.handle ?? ""))}?${utm}`,
      }));
      return {
        id: String(post.id),
        image,
        isVideo,
        caption: String(post.caption ?? ""),
        permalink: (post.permalink as string | null) ?? null,
        products,
      };
    })
    .filter((post) => post.image)
    .slice(0, MAX_POSTS);

  return data(
    {
      ok: true as const,
      t,
      title: settings.bioTitle || (profile?.username ? `@${profile.username}` : shop.replace(".myshopify.com", "")),
      profile,
      storeUrl: `${storeUrl}/?${utm}`,
      posts,
    },
    { headers: { "Cache-Control": "public, max-age=300" } },
  );
};

export const meta: MetaFunction<typeof loader> = ({ data: loaded }) => {
  if (!loaded || !loaded.ok) return [{ title: "Not available" }, { name: "robots", content: "noindex" }];
  const image = loaded.posts[0]?.image;
  return [
    { title: loaded.title },
    { name: "description", content: loaded.t.bioMetaDescription },
    { property: "og:title", content: loaded.title },
    ...(image ? [{ property: "og:image", content: image }] : []),
  ];
};

function money(amount: string, currency: string) {
  const value = Number(amount);
  if (!Number.isFinite(value)) return amount;
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(value);
  } catch {
    return `${value.toFixed(2)} ${currency}`;
  }
}

const CSS = `
html,body{margin:0;padding:0}
.bio,.bio *{box-sizing:border-box}
.bio{min-height:100vh;background:#faf8fc;color:#1f1a24;font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
.bio-wrap{max-width:520px;margin:0 auto;padding:28px 14px 40px}
.bio-head{text-align:center;margin-bottom:18px}
.bio-avatar{width:84px;height:84px;border-radius:50%;object-fit:cover;display:block;margin:0 auto 10px;border:3px solid #fff;box-shadow:0 0 0 2px #d6249f}
.bio-title{margin:0 0 4px;font-size:20px;font-weight:700}
.bio-sub{margin:0 0 14px;color:#6f6578;font-size:13px}
.bio-store{display:block;text-align:center;margin:0 auto;max-width:320px;padding:12px 16px;border-radius:12px;background:#1f1a24;color:#fff;text-decoration:none;font-weight:600;font-size:15px}
.bio-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3px;border-radius:12px;overflow:hidden}
.bio-tile{position:relative;padding:0;border:0;background:#eee;aspect-ratio:1/1;cursor:pointer;overflow:hidden}
.bio-tile img{width:100%;height:100%;object-fit:cover;display:block}
.bio-bag{position:absolute;top:6px;right:6px;width:22px;height:22px;border-radius:50%;background:rgba(255,255,255,.92);display:flex;align-items:center;justify-content:center;font-size:12px}
.bio-play{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#fff;font-size:22px;text-shadow:0 1px 6px rgba(0,0,0,.5)}
.bio-empty{text-align:center;color:#6f6578;padding:40px 0}
.bio-sheet{position:fixed;inset:0;background:rgba(15,10,20,.6);display:flex;align-items:flex-end;justify-content:center;z-index:10}
.bio-backdrop{position:absolute;inset:0;border:0;padding:0;background:transparent;cursor:pointer}
.bio-card{position:relative;background:#fff;width:100%;max-width:520px;max-height:92vh;overflow:auto;border-radius:18px 18px 0 0;padding-bottom:18px}
.bio-card img.bio-photo{width:100%;display:block;max-height:60vh;object-fit:contain;background:#111}
.bio-body{padding:14px 16px 0}
.bio-caption{margin:0 0 12px;font-size:13px;line-height:1.5;color:#3d3545;white-space:pre-line;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
.bio-product{display:flex;align-items:center;gap:10px;padding:10px;border:1px solid #eee4f2;border-radius:12px;margin-bottom:8px;text-decoration:none;color:inherit}
.bio-product img{width:48px;height:48px;border-radius:8px;object-fit:cover;flex:none}
.bio-pname{font-weight:600;font-size:14px;margin:0 0 2px}
.bio-price{font-size:13px;color:#6f6578;margin:0}
.bio-rating{display:flex;align-items:center;gap:5px;margin:0 0 2px;font-size:12px;color:#6f6578;line-height:1}
.bio-stars{position:relative;display:inline-block;color:#d9d9d9;font-size:13px;letter-spacing:1px;white-space:nowrap}
.bio-stars span{position:absolute;top:0;left:0;overflow:hidden;color:#f5a623;white-space:nowrap}
.bio-shop{margin-left:auto;flex:none;background:#1f1a24;color:#fff;border-radius:8px;padding:8px 12px;font-size:13px;font-weight:600}
.bio-actions{display:flex;gap:8px;margin-top:6px}
.bio-link{flex:1;text-align:center;padding:11px;border-radius:10px;border:1px solid #e3d8ea;color:#1f1a24;text-decoration:none;font-weight:600;font-size:14px;background:#fff;cursor:pointer;font-family:inherit}
.bio-foot{text-align:center;margin-top:22px;font-size:11px;color:#a59bad}
@media (min-width:600px){.bio-sheet{align-items:center}.bio-card{border-radius:18px}}
`;

export default function BioPage() {
  const loaded = useLoaderData<typeof loader>();
  const [open, setOpen] = useState<number | null>(null);
  // Escape closes the post sheet.
  useEffect(() => {
    if (open === null) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!loaded.ok) {
    return (
      <main className="bio">
        <style>{CSS}</style>
        <div className="bio-wrap bio-empty">
          <h1 className="bio-title">{loaded.t.bioNotFoundTitle}</h1>
          <p className="bio-sub">{loaded.t.bioNotFoundBody}</p>
        </div>
      </main>
    );
  }

  const { t, title, profile, storeUrl, posts } = loaded;
  const post = open === null ? null : posts[open];
  return (
    <main className="bio">
      <style>{CSS}</style>
      <div className="bio-wrap">
        <header className="bio-head">
          {profile?.profilePictureUrl && <img className="bio-avatar" src={profile.profilePictureUrl} alt="" />}
          <h1 className="bio-title">{title}</h1>
          <p className="bio-sub">{t.bioTapHint}</p>
          <a className="bio-store" href={storeUrl}>{t.bioVisitStore}</a>
        </header>

        {posts.length === 0 ? (
          <p className="bio-empty">{t.bioNoPosts}</p>
        ) : (
          <div className="bio-grid">
            {posts.map((item, index) => (
              <button key={item.id} type="button" className="bio-tile" onClick={() => setOpen(index)} aria-label={item.caption.slice(0, 80) || title}>
                <img src={item.image} alt="" loading={index < 9 ? "eager" : "lazy"} />
                {item.isVideo && <span className="bio-play" aria-hidden="true">▶</span>}
                {item.products.length > 0 && <span className="bio-bag" aria-hidden="true">🛍</span>}
              </button>
            ))}
          </div>
        )}
        <p className="bio-foot">InstaGallery</p>
      </div>

      {post && (
        <div className="bio-sheet" role="dialog" aria-modal="true">
          <button type="button" className="bio-backdrop" aria-label={t.bioClose} onClick={() => setOpen(null)} />
          <div className="bio-card">
            <img className="bio-photo" src={post.image} alt="" />
            <div className="bio-body">
              {post.caption && <p className="bio-caption">{post.caption}</p>}
              {post.products.map((product) => (
                <a key={product.url} className="bio-product" href={product.url}>
                  {product.imageUrl && <img src={product.imageUrl} alt="" />}
                  <span>
                    <p className="bio-pname">{product.title}</p>
                    {product.rating && product.ratingCount ? (
                      <p
                        className="bio-rating"
                        role="img"
                        aria-label={t.bioRatingLabel
                          .replace("{rating}", String(product.rating))
                          .replace("{count}", String(product.ratingCount))}
                      >
                        <span className="bio-stars" aria-hidden="true">
                          ★★★★★<span style={{ width: `${Math.min(100, (product.rating / 5) * 100)}%` }}>★★★★★</span>
                        </span>
                        <span aria-hidden="true">
                          {product.rating.toFixed(1)} ({product.ratingCount})
                        </span>
                      </p>
                    ) : null}
                    {product.price && <p className="bio-price">{money(product.price, product.currencyCode)}</p>}
                  </span>
                  <span className="bio-shop">{t.bioShopNow}</span>
                </a>
              ))}
              <div className="bio-actions">
                {post.permalink && (
                  <a className="bio-link" href={post.permalink} target="_blank" rel="noreferrer">
                    {t.bioViewOnInstagram}
                  </a>
                )}
                <button type="button" className="bio-link" onClick={() => setOpen(null)}>
                  {t.bioClose}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
