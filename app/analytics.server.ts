// Feed analytics: daily totals of what shoppers do with the storefront widget.
//
// The widget (extensions/instagram-feed/assets/instafeed.js) sends batches of
// events to /apps/instafeed/track (app/routes/proxy.track.tsx):
//   view           the feed was on screen (once per page view)
//   click          a post was opened
//   product_click  a tagged product's link was clicked
//   add_to_cart    a product was added to the cart from the feed (+ its value)
// Only counts are stored (AnalyticsDaily), never anything about the visitor.
// Days are UTC dates.
import { Prisma } from "@prisma/client";
import prisma from "./db.server";

export const ANALYTICS_EVENTS = ["view", "click", "product_click", "add_to_cart"] as const;
export type AnalyticsEvent = (typeof ANALYTICS_EVENTS)[number];

export type IncomingEvent = {
  e?: unknown; // event
  f?: unknown; // feed id
  p?: unknown; // post id
  pr?: unknown; // product id (numeric or gid://shopify/Product/<n>)
  v?: unknown; // cart value in cents, shop currency (add_to_cart only)
};

const MAX_EVENTS_PER_REQUEST = 50;
const MAX_VALUE_CENTS = 10_000_000; // one add-to-cart worth more than 100,000 is ignored
const ID_PATTERN = /^[\w-]{1,64}$/;

/** Numeric Shopify product id from "123" or "gid://shopify/Product/123". */
export function productNumericId(value: unknown): string {
  const match = /(\d{1,20})$/.exec(String(value ?? ""));
  return match ? match[1] : "";
}

function cleanId(value: unknown): string {
  const text = typeof value === "string" ? value.trim() : "";
  return ID_PATTERN.test(text) ? text : "";
}

/** UTC midnight of a date (the AnalyticsDaily.day value). */
export function utcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

/**
 * Adds a batch of widget events to the shop's daily totals. Invalid events are
 * dropped; at most 50 are read per request. Returns how many were stored.
 */
export async function recordEvents(shop: string, events: unknown, now = new Date()): Promise<number> {
  if (!Array.isArray(events)) return 0;
  const day = utcDay(now);
  const rows = new Map<string, { feedId: string; postId: string; productId: string; event: AnalyticsEvent; count: number; valueCents: number }>();

  for (const raw of events.slice(0, MAX_EVENTS_PER_REQUEST) as IncomingEvent[]) {
    if (!raw || typeof raw !== "object") continue;
    const event = ANALYTICS_EVENTS.find((name) => name === raw.e);
    if (!event) continue;
    const feedId = cleanId(raw.f);
    // Feed views are counted per feed only; the others per post (and product).
    const postId = event === "view" ? "" : cleanId(raw.p);
    const productId = event === "product_click" || event === "add_to_cart" ? productNumericId(raw.pr) : "";
    if (event === "click" && !postId) continue;
    if ((event === "product_click" || event === "add_to_cart") && !productId) continue;
    let valueCents = 0;
    if (event === "add_to_cart") {
      const value = Math.round(Number(raw.v));
      if (Number.isFinite(value) && value > 0 && value <= MAX_VALUE_CENTS) valueCents = value;
    }
    const key = [feedId, postId, productId, event].join("|");
    const row = rows.get(key);
    if (row) {
      row.count += 1;
      row.valueCents += valueCents;
    } else {
      rows.set(key, { feedId, postId, productId, event, count: 1, valueCents });
    }
  }
  if (!rows.size) return 0;

  // One statement: new rows are inserted, existing ones add to their totals.
  const values = [...rows.values()].map(
    (row) =>
      Prisma.sql`(${shop}, ${day}, ${row.feedId}, ${row.postId}, ${row.productId}, ${row.event}, ${row.count}, ${row.valueCents})`,
  );
  await prisma.$executeRaw`
    INSERT INTO \`AnalyticsDaily\` (\`shop\`, \`day\`, \`feedId\`, \`postId\`, \`productId\`, \`event\`, \`count\`, \`valueCents\`)
    VALUES ${Prisma.join(values)}
    ON DUPLICATE KEY UPDATE \`count\` = \`count\` + VALUES(\`count\`), \`valueCents\` = \`valueCents\` + VALUES(\`valueCents\`)`;
  return [...rows.values()].reduce((sum, row) => sum + row.count, 0);
}

export type AnalyticsReport = {
  totals: Record<AnalyticsEvent, number>;
  cartValueCents: number;
  /** One entry per day in the range, oldest first (YYYY-MM-DD). */
  daily: { day: string; view: number; click: number; product_click: number; add_to_cart: number }[];
  topPosts: { postId: string; clicks: number; addToCarts: number; valueCents: number }[];
  topProducts: { productId: string; clicks: number; addToCarts: number; valueCents: number }[];
};

/** Daily totals for the last `days` days (today included), optionally one feed. */
export async function getAnalyticsReport(
  shop: string,
  days: number,
  feedId: string | null,
  now = new Date(),
): Promise<AnalyticsReport> {
  const to = utcDay(now);
  const from = new Date(to.getTime() - (days - 1) * 86_400_000);
  const where = { shop, day: { gte: from, lte: to }, ...(feedId ? { feedId } : {}) };

  const [byDay, byPost, byProduct] = await Promise.all([
    prisma.analyticsDaily.groupBy({
      by: ["day", "event"],
      where,
      _sum: { count: true, valueCents: true },
    }),
    prisma.analyticsDaily.groupBy({
      by: ["postId", "event"],
      where: { ...where, postId: { not: "" }, event: { in: ["click", "add_to_cart"] } },
      _sum: { count: true, valueCents: true },
    }),
    prisma.analyticsDaily.groupBy({
      by: ["productId", "event"],
      where: { ...where, productId: { not: "" }, event: { in: ["product_click", "add_to_cart"] } },
      _sum: { count: true, valueCents: true },
    }),
  ]);

  const totals: Record<AnalyticsEvent, number> = { view: 0, click: 0, product_click: 0, add_to_cart: 0 };
  let cartValueCents = 0;
  const dayIndex = new Map<string, AnalyticsReport["daily"][number]>();
  const daily: AnalyticsReport["daily"] = [];
  for (let i = 0; i < days; i += 1) {
    const day = new Date(from.getTime() + i * 86_400_000).toISOString().slice(0, 10);
    const entry = { day, view: 0, click: 0, product_click: 0, add_to_cart: 0 };
    daily.push(entry);
    dayIndex.set(day, entry);
  }
  for (const row of byDay) {
    const event = row.event as AnalyticsEvent;
    if (!(event in totals)) continue;
    const count = row._sum.count ?? 0;
    totals[event] += count;
    if (event === "add_to_cart") cartValueCents += row._sum.valueCents ?? 0;
    const entry = dayIndex.get(row.day.toISOString().slice(0, 10));
    if (entry) entry[event] += count;
  }

  type Ranked = { id: string; clicks: number; addToCarts: number; valueCents: number };
  const rank = (
    rows: { id: string; event: string; count: number; valueCents: number }[],
    clickEvent: string,
  ): Ranked[] => {
    const map = new Map<string, Ranked>();
    for (const row of rows) {
      const item = map.get(row.id) ?? { id: row.id, clicks: 0, addToCarts: 0, valueCents: 0 };
      if (row.event === clickEvent) item.clicks += row.count;
      if (row.event === "add_to_cart") {
        item.addToCarts += row.count;
        item.valueCents += row.valueCents;
      }
      map.set(row.id, item);
    }
    return [...map.values()]
      .sort((a, b) => b.valueCents - a.valueCents || b.addToCarts - a.addToCarts || b.clicks - a.clicks)
      .slice(0, 5);
  };
  const flat = <T extends { event: string; _sum: { count: number | null; valueCents: number | null } }>(
    rows: T[],
    id: (row: T) => string,
  ) => rows.map((row) => ({ id: id(row), event: row.event, count: row._sum.count ?? 0, valueCents: row._sum.valueCents ?? 0 }));

  return {
    totals,
    cartValueCents,
    daily,
    topPosts: rank(flat(byPost, (row) => row.postId), "click").map(({ id, ...rest }) => ({ postId: id, ...rest })),
    topProducts: rank(flat(byProduct, (row) => row.productId), "product_click").map(({ id, ...rest }) => ({
      productId: id,
      ...rest,
    })),
  };
}

/** GDPR shop/redact: remove the shop's analytics. */
export function deleteAnalytics(shop: string) {
  return prisma.analyticsDaily.deleteMany({ where: { shop } });
}
