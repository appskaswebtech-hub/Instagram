// Which plan unlocks what. Client-safe: used by admin pages (lock badges),
// the server (saving feeds) and the app proxy (storefront fallback).
//
//   Free  - 20 posts, Grid, Slider, Auto scroll
//   Basic - 50 posts, + Highlight, Coverflow, Masonry
//   Pro   - unlimited posts, every layout

export type PlanHandle = "free" | "basic" | "pro";

export const PLAN_RANK: Record<PlanHandle, number> = { free: 0, basic: 1, pro: 2 };

export const PLAN_POST_LIMITS: Record<PlanHandle, number> = {
  free: 20,
  basic: 50,
  pro: Infinity,
};

const FREE_LAYOUTS = new Set(["grid", "slider", "marquee"]);
const BASIC_LAYOUTS = new Set(["highlight", "coverflow", "masonry"]);

/** Lowest plan that includes a layout. Unknown layouts need Pro. */
export function layoutPlan(layout: string): PlanHandle {
  if (FREE_LAYOUTS.has(layout)) return "free";
  if (BASIC_LAYOUTS.has(layout)) return "basic";
  return "pro";
}

export function normalizePlan(plan: string | null | undefined): PlanHandle {
  return plan === "basic" || plan === "pro" ? plan : "free";
}

export function canUseLayout(layout: string, plan: string | null | undefined): boolean {
  return PLAN_RANK[normalizePlan(plan)] >= PLAN_RANK[layoutPlan(layout)];
}

/** The layout a store actually gets: its own, or Grid when the plan doesn't include it. */
export function layoutForPlan(layout: string, plan: string | null | undefined): string {
  return canUseLayout(layout, plan) ? layout : "grid";
}

/** Every layout name the plan includes (sent to the storefront widget). */
export function allowedLayouts(plan: string | null | undefined, all: readonly string[]): string[] {
  return all.filter((layout) => canUseLayout(layout, plan));
}

export const ALL_LAYOUTS = [
  "grid",
  "slider",
  "marquee",
  "highlight",
  "coverflow",
  "masonry",
  "stories",
  "carousel",
  "stacked",
  "collage",
  "split",
  "scattered",
  "list",
  "shop_grid",
  "shop_slider",
  "floating",
  // Shoppable video feed (Pro: not in the Free/Basic sets above).
  "reels",
] as const;

/**
 * Layouts shown with a "Coming soon" label in the admin and not selectable
 * for new choices. Feeds that already use one keep working on the storefront.
 * Remove a layout from this list to launch it.
 */
const COMING_SOON_LAYOUTS = new Set(["split", "scattered", "shop_grid", "shop_slider", "floating"]);

export function isComingSoon(layout: string): boolean {
  return COMING_SOON_LAYOUTS.has(layout);
}

/** Lowest plan for each card on the Channels page. */
export const CHANNEL_PLANS = {
  embed: "free",
  seo: "basic",
  email: "basic",
  api: "pro",
  bio: "basic",
} as const satisfies Record<string, PlanHandle>;
export type Channel = keyof typeof CHANNEL_PLANS;

/** Settings > Reviews (star ratings on tagged products): lowest plan. */
export const REVIEWS_PLAN: PlanHandle = "pro";

export function canUseReviews(plan: string | null | undefined): boolean {
  return PLAN_RANK[normalizePlan(plan)] >= PLAN_RANK[REVIEWS_PLAN];
}

/** Customer photos (UGC: shoppers upload, the merchant approves): lowest plan. */
export const UGC_PLAN: PlanHandle = "basic";

export function canUseUgc(plan: string | null | undefined): boolean {
  return PLAN_RANK[normalizePlan(plan)] >= PLAN_RANK[UGC_PLAN];
}

export function canUseChannel(channel: Channel, plan: string | null | undefined): boolean {
  return PLAN_RANK[normalizePlan(plan)] >= PLAN_RANK[CHANNEL_PLANS[channel]];
}

/**
 * "Advanced settings" in the feed editor (background, video autoplay, media
 * overlay, posts options, custom CSS): Basic and Pro. On Free the storefront
 * uses these defaults instead of the saved values, which are kept for when
 * the merchant upgrades again.
 */
export function canUseAdvancedSettings(plan: string | null | undefined): boolean {
  return PLAN_RANK[normalizePlan(plan)] >= PLAN_RANK.basic;
}

export const ADVANCED_DEFAULTS = {
  postsToShow: "own_posts",
  postFit: "cover",
  postShape: "rectangle",
  postSize: "medium",
  background: "transparent",
  bgColor: "#ffffff",
  videoPlay: "hover",
  overlayLogo: true,
  overlayContent: false,
  customCss: "",
} as const;

export const ADVANCED_KEYS = Object.keys(ADVANCED_DEFAULTS) as (keyof typeof ADVANCED_DEFAULTS)[];

/**
 * Pro-only features: the product popup editor ("Product tagging posts") and
 * the product page posts block ("Show posts on product pages").
 */
/**
 * Analytics: every plan sees feed views and post clicks (last 7 days). Sales
 * numbers (product clicks, add-to-carts, cart value, top products) and the
 * 30 / 90 day ranges need this plan.
 */
export const SALES_ANALYTICS_PLAN: PlanHandle = "pro";

export function canUseSalesAnalytics(plan: string | null | undefined): boolean {
  return PLAN_RANK[normalizePlan(plan)] >= PLAN_RANK[SALES_ANALYTICS_PLAN];
}

export function canUseProFeatures(plan: string | null | undefined): boolean {
  return normalizePlan(plan) === "pro";
}
