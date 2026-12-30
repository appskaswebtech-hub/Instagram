import { useMemo, useState } from "react";
import type { LoaderFunctionArgs } from "react-router";
import { useLoaderData, useNavigate } from "react-router";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { getDictionary, resolveLocale } from "../i18n/resolve.server";
import { interpolate } from "../i18n/format";
import { listFeeds } from "../feed.server";
import { getAnalyticsReport } from "../analytics.server";
import { getCachedPlanHandle } from "../plan-limits.server";
import { SALES_ANALYTICS_PLAN, canUseSalesAnalytics } from "../plans";
import { resolveMediaUrl } from "../uploads.server";
import { getYouTubeThumbnailUrl } from "../youtube";
import PlanBadge from "../components/PlanBadge";
import PageFooter from "../components/PageFooter";
import styles from "../styles/analytics.module.css";
import analyticsStyles from "../styles/analytics.module.css?inline";

// Analytics: what shoppers do with the storefront widget (app/analytics.server.ts).
// Every plan: feed views, post clicks, click rate, top posts, last 7 days.
// Pro (SALES_ANALYTICS_PLAN): product clicks, add-to-carts, cart value, top
// products and 30 / 90 day ranges. Locked numbers never leave the server.

const RANGES = [7, 30, 90] as const;
const PRODUCT_PAGE_FEED = "product_page";

type AdminGraphql = { graphql: (query: string, options?: { variables?: Record<string, unknown> }) => Promise<Response> };

/** Titles and images of the top products, plus the shop's currency. */
async function productDetails(admin: AdminGraphql, numericIds: string[]) {
  try {
    const response = await admin.graphql(
      `#graphql
        query AnalyticsProducts($ids: [ID!]!) {
          shop { currencyCode }
          nodes(ids: $ids) {
            ... on Product {
              id
              title
              featuredMedia { preview { image { url(transform: { maxWidth: 120 }) } } }
            }
          }
        }`,
      { variables: { ids: numericIds.map((id) => `gid://shopify/Product/${id}`) } },
    );
    const json = (await response.json()) as {
      data?: {
        shop?: { currencyCode?: string };
        nodes?: ({ id?: string; title?: string; featuredMedia?: { preview?: { image?: { url?: string } } } } | null)[];
      };
    };
    const products = new Map<string, { title: string; image: string | null }>();
    for (const node of json.data?.nodes ?? []) {
      if (!node?.id) continue;
      products.set(node.id.split("/").pop() ?? "", {
        title: node.title ?? "",
        image: node.featuredMedia?.preview?.image?.url ?? null,
      });
    }
    return { currency: json.data?.shop?.currencyCode ?? "USD", products };
  } catch {
    return { currency: "USD", products: new Map<string, { title: string; image: string | null }>() };
  }
}

/** Thumbnails and captions of the top posts (Instagram posts and uploads). */
async function postDetails(shop: string, postIds: string[]) {
  const customIds = postIds.filter((id) => id.startsWith("custom-")).map((id) => id.slice("custom-".length));
  const instagramIds = postIds.filter((id) => !id.startsWith("custom-"));
  const [instagram, custom] = await Promise.all([
    instagramIds.length
      ? prisma.instagramPost.findMany({
          where: { shop, id: { in: instagramIds } },
          select: { id: true, mediaType: true, mediaUrl: true, thumbnailUrl: true, caption: true, permalink: true },
        })
      : [],
    customIds.length
      ? prisma.customMedia.findMany({
          where: { shop, id: { in: customIds } },
          select: { id: true, mediaType: true, url: true, caption: true },
        })
      : [],
  ]);
  const posts = new Map<string, { thumb: string | null; caption: string; link: string | null; kind: "instagram" | "upload" }>();
  for (const post of instagram) {
    posts.set(post.id, {
      thumb: post.thumbnailUrl
        ? resolveMediaUrl(post.thumbnailUrl)
        : post.mediaType === "VIDEO"
          ? null
          : resolveMediaUrl(post.mediaUrl),
      caption: post.caption ?? "",
      link: post.permalink,
      kind: "instagram",
    });
  }
  for (const item of custom) {
    posts.set(`custom-${item.id}`, {
      thumb: item.mediaType === "video" ? getYouTubeThumbnailUrl(item.url) : resolveMediaUrl(item.url),
      caption: item.caption ?? "",
      link: null,
      kind: "upload",
    });
  }
  return posts;
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session, admin } = await authenticate.admin(request);
  const shop = session.shop;
  const url = new URL(request.url);
  const [locale, plan, feeds] = await Promise.all([
    resolveLocale(shop, request),
    getCachedPlanHandle(shop),
    listFeeds(shop),
  ]);
  const t = getDictionary(locale, "analytics");
  const tp = getDictionary(locale, "plans");
  const sales = canUseSalesAnalytics(plan);

  // Longer ranges are Pro; other plans always see the last 7 days.
  const requestedDays = Number(url.searchParams.get("days"));
  const days = sales && (RANGES as readonly number[]).includes(requestedDays) ? requestedDays : 7;
  const requestedFeed = url.searchParams.get("feed") ?? "";
  const feedId =
    requestedFeed === PRODUCT_PAGE_FEED || feeds.some((feed) => feed.id === requestedFeed) ? requestedFeed : "";

  const report = await getAnalyticsReport(shop, days, feedId || null);
  const [posts, productInfo] = await Promise.all([
    postDetails(shop, report.topPosts.map((post) => post.postId)),
    sales && report.topProducts.length
      ? productDetails(admin, report.topProducts.map((product) => product.productId))
      : sales
        ? productDetails(admin, [])
        : null,
  ]);

  return {
    locale,
    t,
    tp,
    sales,
    salesPlan: SALES_ANALYTICS_PLAN,
    days,
    feedId,
    feeds: feeds.map((feed) => ({ id: feed.id, name: feed.name })),
    currency: productInfo?.currency ?? "USD",
    totals: {
      view: report.totals.view,
      click: report.totals.click,
      // Pro numbers are only sent to Pro shops.
      productClick: sales ? report.totals.product_click : null,
      addToCart: sales ? report.totals.add_to_cart : null,
      cartValueCents: sales ? report.cartValueCents : null,
    },
    daily: report.daily.map((day) => ({
      day: day.day,
      view: day.view,
      click: day.click,
      addToCart: sales ? day.add_to_cart : 0,
    })),
    topPosts: report.topPosts
      .filter((post) => sales || post.clicks > 0)
      .map((post) => {
        const info = posts.get(post.postId);
        return {
          id: post.postId,
          thumb: info?.thumb ?? null,
          caption: info?.caption ?? "",
          kind: info?.kind ?? null,
          link: info?.link ?? null,
          clicks: post.clicks,
          addToCarts: sales ? post.addToCarts : null,
          valueCents: sales ? post.valueCents : null,
        };
      }),
    topProducts: sales
      ? report.topProducts.map((product) => {
          const info = productInfo?.products.get(product.productId);
          return {
            id: product.productId,
            title: info?.title ?? null,
            image: info?.image ?? null,
            clicks: product.clicks,
            addToCarts: product.addToCarts,
            valueCents: product.valueCents,
          };
        })
      : [],
  };
};

type Metric = "view" | "click" | "addToCart";
type IconName = "eye" | "pointer" | "percent" | "tag" | "cart" | "money";

const ICON_PATHS: Record<IconName, string[]> = {
  eye: ["M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z", "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"],
  pointer: ["M5 4l6.5 16 2.3-6.7L20.5 11z"],
  percent: ["M19 5 5 19", "M7 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z", "M17 14.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z"],
  tag: ["M3 12V3h9l9 9-9 9z", "M7.5 6a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z"],
  cart: ["M2 3h3l2.6 12.2h11.2l2.2-8.2H6", "M9 18.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z", "M18 18.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z"],
  money: ["M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z", "M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z"],
};

function Icon({ name }: { name: IconName }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICON_PATHS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

type Tile = { label: string; help: string; value: string; locked: boolean; icon: IconName; featured?: boolean };

function niceMax(value: number) {
  if (value <= 4) return 4;
  const power = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 2.5, 5, 10]) {
    if (step * power >= value) return step * power;
  }
  return 10 * power;
}

export default function Analytics() {
  const data = useLoaderData<typeof loader>();
  const { t, tp } = data;
  const navigate = useNavigate();
  const [metric, setMetric] = useState<Metric>("view");
  const [showTable, setShowTable] = useState(false);
  const [hover, setHover] = useState<number | null>(null);

  const numberFormat = useMemo(() => new Intl.NumberFormat(data.locale), [data.locale]);
  const dateFormat = useMemo(
    () => new Intl.DateTimeFormat(data.locale, { month: "short", day: "numeric", timeZone: "UTC" }),
    [data.locale],
  );
  const money = (cents: number) => {
    try {
      return new Intl.NumberFormat(data.locale, { style: "currency", currency: data.currency }).format(cents / 100);
    } catch {
      return `${data.currency} ${(cents / 100).toFixed(2)}`;
    }
  };
  const formatDay = (day: string) => dateFormat.format(new Date(`${day}T00:00:00Z`));
  const count = (value: number | null) => (value === null ? "—" : numberFormat.format(value));

  const setParam = (key: "days" | "feed", value: string) => {
    const params = new URLSearchParams(window.location.search);
    if (value) params.set(key, value);
    else params.delete(key);
    navigate(`/app/analytics?${params.toString()}`);
  };

  const { totals } = data;
  const clickRate = totals.view > 0 ? `${((totals.click / totals.view) * 100).toFixed(1)}%` : "—";
  const proLabel = tp.badgePro;
  const hasAnyData = totals.view > 0 || totals.click > 0 || (totals.addToCart ?? 0) > 0;

  const engagementTiles: Tile[] = [
    { label: t.views, help: t.viewsHelp, value: count(totals.view), locked: false, icon: "eye" },
    { label: t.clicks, help: t.clicksHelp, value: count(totals.click), locked: false, icon: "pointer" },
    { label: t.clickRate, help: t.clickRateHelp, value: clickRate, locked: false, icon: "percent" },
  ];
  const salesTiles: Tile[] = [
    {
      label: t.cartValue,
      help: t.cartValueHelp,
      value: totals.cartValueCents === null ? "—" : money(totals.cartValueCents),
      locked: !data.sales,
      icon: "money",
      featured: data.sales,
    },
    { label: t.addToCarts, help: t.addToCartsHelp, value: count(totals.addToCart), locked: !data.sales, icon: "cart" },
    { label: t.productClicks, help: t.productClicksHelp, value: count(totals.productClick), locked: !data.sales, icon: "tag" },
  ];
  const renderTile = (tile: Tile) => (
    <div key={tile.label} className={`${styles.tile} ${tile.featured ? styles.tileFeatured : ""}`}>
      <span className={styles.tileLabel}>
        <span className={styles.tileIcon}>
          <Icon name={tile.icon} />
        </span>
        {tile.label}
      </span>
      <span className={`${styles.tileValue} ${tile.locked ? styles.tileValueLocked : ""}`}>{tile.value}</span>
      <span className={styles.tileHelp}>{tile.help}</span>
    </div>
  );

  const metricLabels: Record<Metric, string> = { view: t.views, click: t.clicks, addToCart: t.addToCarts };
  const metrics: Metric[] = data.sales ? ["view", "click", "addToCart"] : ["view", "click"];
  const values = data.daily.map((day) => day[metric]);
  const max = niceMax(Math.max(0, ...values));
  const tickStep = max % 4 === 0 ? max / 4 : max / 2;
  const ticks = Array.from({ length: Math.round(max / tickStep) + 1 }, (_, index) => index * tickStep);
  const labelEvery = Math.max(1, Math.ceil(data.daily.length / 7));
  const fewDays = data.daily.length <= 14;
  const metricTotal = values.reduce((sum, value) => sum + value, 0);
  const rangeText =
    data.daily.length > 0 ? `${formatDay(data.daily[0].day)} – ${formatDay(data.daily[data.daily.length - 1].day)}` : "";

  const rangeLabels: Record<number, string> = { 7: t.last7, 30: t.last30, 90: t.last90 };

  return (
    <s-page heading={t.heading}>
      <style>{analyticsStyles}</style>
      <div className={styles.page}>
        <div className={styles.filters}>
          <div className={styles.filter}>
            <s-select label={t.feedLabel} value={data.feedId} onChange={(event) => setParam("feed", event.currentTarget.value)}>
              <s-option value="">{t.allFeeds}</s-option>
              {data.feeds.map((feed) => (
                <s-option key={feed.id} value={feed.id}>
                  {feed.name}
                </s-option>
              ))}
              <s-option value={PRODUCT_PAGE_FEED}>{t.productPageFeed}</s-option>
            </s-select>
          </div>
          <div className={styles.filter}>
            <s-select
              label={t.rangeLabel}
              value={String(data.days)}
              onChange={(event) => {
                const value = event.currentTarget.value;
                if (!data.sales && value !== "7") {
                  navigate("/app/billing");
                  return;
                }
                setParam("days", value === "7" ? "" : value);
              }}
            >
              {RANGES.map((range) => (
                <s-option key={range} value={String(range)}>
                  {range === 7 || data.sales ? rangeLabels[range] : interpolate(t.rangeLocked, { range: rangeLabels[range] })}
                </s-option>
              ))}
            </s-select>
          </div>
        </div>

        {!hasAnyData && (
          <s-banner heading={t.emptyHeading} tone="info">
            {t.emptyBody}
          </s-banner>
        )}

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>{t.engagementHeading}</h2>
          <div className={styles.tiles}>{engagementTiles.map(renderTile)}</div>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>
            {t.salesHeading}
            {!data.sales && <PlanBadge plan={data.salesPlan} label={proLabel} />}
          </h2>
          <div className={styles.tiles}>{salesTiles.map(renderTile)}</div>
          {!data.sales && (
            <div className={styles.upsell}>
              <div>
                <h3>{t.proHeading}</h3>
                <p>{t.proBody}</p>
              </div>
              <s-button variant="primary" onClick={() => navigate("/app/billing")}>
                {t.upgrade}
              </s-button>
            </div>
          )}
        </section>

        <div className={styles.card}>
          <div className={styles.chartHead}>
            <div>
              <h2 className={styles.cardTitle}>{t.chartHeading}</h2>
              <p className={styles.chartSub}>
                {rangeText} · {interpolate(t.chartTotal, { total: numberFormat.format(metricTotal) })}
              </p>
            </div>
            <div className={styles.metricTabs} role="group" aria-label={t.chartHeading}>
              {metrics.map((name) => (
                <button
                  key={name}
                  type="button"
                  className={styles.metricTab}
                  aria-pressed={metric === name}
                  onClick={() => setMetric(name)}
                >
                  {metricLabels[name]}
                </button>
              ))}
            </div>
          </div>
          <div
            className={styles.chart}
            role="img"
            aria-label={interpolate(t.chartAria, { metric: metricLabels[metric] })}
          >
            <div className={styles.yAxis} aria-hidden="true">
              {ticks.map((tick) => (
                <span key={tick} className={styles.yTick} style={{ bottom: `${(tick / max) * 100}%` }}>
                  {numberFormat.format(tick)}
                </span>
              ))}
            </div>
            <div className={styles.plot} onMouseLeave={() => setHover(null)}>
              {ticks.slice(1).map((tick) => (
                <div key={tick} className={styles.gridLine} style={{ bottom: `${(tick / max) * 100}%` }} />
              ))}
              <div className={styles.bars}>
                {data.daily.map((day, index) => {
                  const value = day[metric];
                  return (
                    <div key={day.day} className={styles.barCol} onMouseEnter={() => setHover(index)}>
                      {value > 0 ? (
                        <div className={styles.bar} style={{ height: `${(value / max) * 100}%` }} />
                      ) : (
                        <div className={styles.barZero} />
                      )}
                      {hover === index && (
                        <div className={styles.tooltip}>
                          {formatDay(day.day)}: <strong>{numberFormat.format(value)}</strong>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            <div className={styles.xAxis} aria-hidden="true">
              {data.daily.map((day, index) => {
                const last = index === data.daily.length - 1;
                if (index % labelEvery !== 0 && !last) return null;
                if (!last && data.daily.length - 1 - index < labelEvery / 2) return null;
                const position = ((index + 0.5) / data.daily.length) * 100;
                const edge = !fewDays && (index === 0 || last);
                return (
                  <span
                    key={day.day}
                    className={`${styles.xTick} ${edge && index === 0 ? styles.xTickFirst : ""} ${edge && last ? styles.xTickLast : ""}`}
                    style={{ left: edge ? (index === 0 ? 0 : "100%") : `${position}%` }}
                  >
                    {formatDay(day.day)}
                  </span>
                );
              })}
            </div>
          </div>
          <div className={styles.tableToggle}>
            <s-button variant="tertiary" onClick={() => setShowTable((open) => !open)}>
              {showTable ? t.hideTable : t.showTable}
            </s-button>
          </div>
          {showTable && (
            <div className={styles.dataTable}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">{t.dateCol}</th>
                    {metrics.map((name) => (
                      <th key={name} scope="col">
                        {metricLabels[name]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[...data.daily].reverse().map((day) => (
                    <tr key={day.day}>
                      <td>{formatDay(day.day)}</td>
                      {metrics.map((name) => (
                        <td key={name}>{numberFormat.format(day[name])}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className={styles.twoCol}>
          <div className={styles.card}>
            <h2 className={styles.cardTitle}>{t.topPosts}</h2>
            {data.topPosts.length === 0 ? (
              <p className={styles.empty}>{t.topPostsEmpty}</p>
            ) : (
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">{t.postCol}</th>
                    <th scope="col">{t.clicks}</th>
                    {data.sales && <th scope="col">{t.addToCarts}</th>}
                    {data.sales && <th scope="col">{t.cartValue}</th>}
                  </tr>
                </thead>
                <tbody>
                  {data.topPosts.map((post, rank) => {
                    const name =
                      post.kind === null
                        ? t.removedPost
                        : post.caption || (post.kind === "upload" ? t.uploadedPost : t.instagramPost);
                    return (
                      <tr key={post.id}>
                        <td>
                          <span className={styles.itemCell}>
                            <span className={styles.rank}>{rank + 1}</span>
                            {post.thumb ? (
                              <img className={styles.thumb} src={post.thumb} alt="" loading="lazy" />
                            ) : (
                              <span className={styles.thumb} />
                            )}
                            {post.link ? (
                              <a className={styles.itemName} href={post.link} target="_blank" rel="noopener noreferrer">
                                {name}
                              </a>
                            ) : (
                              <span className={styles.itemName}>{name}</span>
                            )}
                          </span>
                        </td>
                        <td>{numberFormat.format(post.clicks)}</td>
                        {data.sales && <td>{count(post.addToCarts)}</td>}
                        {data.sales && (
                          <td className={styles.strong}>{post.valueCents === null ? "—" : money(post.valueCents)}</td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          <div className={styles.card}>
            <h2 className={styles.cardTitle}>
              {t.topProducts}
              {!data.sales && <PlanBadge plan={data.salesPlan} label={proLabel} />}
            </h2>
            {!data.sales ? (
              <p className={styles.empty}>{t.proBody}</p>
            ) : data.topProducts.length === 0 ? (
              <p className={styles.empty}>{t.topProductsEmpty}</p>
            ) : (
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">{t.productCol}</th>
                    <th scope="col">{t.productClicks}</th>
                    <th scope="col">{t.addToCarts}</th>
                    <th scope="col">{t.cartValue}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.topProducts.map((product, rank) => (
                    <tr key={product.id}>
                      <td>
                        <span className={styles.itemCell}>
                          <span className={styles.rank}>{rank + 1}</span>
                          {product.image ? (
                            <img className={styles.thumb} src={product.image} alt="" loading="lazy" />
                          ) : (
                            <span className={styles.thumb} />
                          )}
                          <span className={styles.itemName}>{product.title ?? t.removedProduct}</span>
                        </span>
                      </td>
                      <td>{numberFormat.format(product.clicks)}</td>
                      <td>{numberFormat.format(product.addToCarts)}</td>
                      <td className={styles.strong}>{money(product.valueCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <p className={styles.note}>{t.note}</p>
      </div>
      <PageFooter />
    </s-page>
  );
}
