import { useState } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { Link, redirect, useLoaderData, useNavigate, useNavigation, useSubmit } from "react-router";
import { authenticate } from "../shopify.server";
import {
  PROFILE_LAYOUTS,
  createFeed,
  getPreviewImages,
  listFeeds,
  normalizeLayout,
} from "../feed.server";
import { getInstagramAccount, refreshInstagramProfile } from "../instagram.server";
import { resolveMediaUrl } from "../uploads.server";
import { getDictionary, resolveLocale } from "../i18n/resolve.server";
import { interpolate } from "../i18n/format";
import LayoutPreview, { type PreviewProfile } from "../components/LayoutPreview";
import PageFooter from "../components/PageFooter";
import PlanBadge from "../components/PlanBadge";
import UpgradeModal, { type UpgradePrompt } from "../components/UpgradeModal";
import { getCachedPlanHandle } from "../plan-limits.server";
import { canUseLayout, isComingSoon, layoutPlan, normalizePlan } from "../plans";
import styles from "../styles/feeds.module.css";
import feedsStyles from "../styles/feeds.module.css?inline";

// Gallery order follows the reference design; "list" is ours, kept last.
const TABS = {
  page: [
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
  ],
  shoppable: ["reels", "shop_grid", "shop_slider"],
  floating: ["floating"],
} as const;
type Tab = keyof typeof TABS;
const POPULAR = new Set(["grid", "slider"]);
// Layouts whose card shows a "Follow us on Instagram" title also get it as
// their default heading, so the storefront matches the card.
const TITLE_LAYOUTS = new Set(["grid", "marquee", "masonry", "stacked", "list", "shop_grid", "shop_slider", "reels"]);

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const locale = await resolveLocale(session.shop, request);
  const t = getDictionary(locale, "layouts");
  const [images, account, planHandle] = await Promise.all([
    getPreviewImages(session.shop),
    refreshInstagramProfile(session.shop),
    getCachedPlanHandle(session.shop),
  ]);
  const count = (value: number | null | undefined, word: string, sample: string) =>
    value === null || value === undefined
      ? sample
      : `${new Intl.NumberFormat(locale).format(value)} ${word}`;
  // The connected account's real profile, or sample values before connecting.
  const profile: PreviewProfile = {
    name: account?.username ?? "yourstore",
    avatar: account?.profilePictureUrl ? resolveMediaUrl(account.profilePictureUrl) : null,
    followers: count(account?.followersCount, t.followersWord, t.sampleFollowers),
    posts: count(account?.mediaCount, t.postsWord, t.samplePosts),
    follow: t.follow,
    title: t.defaultTitle,
  };
  return {
    // Feeds show Instagram posts, so a feed needs a connected account first.
    connected: Boolean(account),
    connectUrl: `/instagram/connect?shop=${encodeURIComponent(session.shop)}`,
    images,
    profile,
    t,
    tc: getDictionary(locale, "common"),
    tp: getDictionary(locale, "plans"),
    plan: normalizePlan(planHandle),
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const locale = await resolveLocale(session.shop, request);
  const t = getDictionary(locale, "layouts");
  const formData = await request.formData();
  const layout = normalizeLayout(formData.get("layout"));
  // No Instagram account yet: back to this page, which asks to connect first.
  if (!(await getInstagramAccount(session.shop))) {
    const url = new URL(request.url);
    return redirect(`/app/feeds/new${url.search}`);
  }
  // Not launched yet: stay on the gallery.
  if (isComingSoon(layout)) {
    const url = new URL(request.url);
    return redirect(`/app/feeds/new${url.search}`);
  }
  // Layouts above the shop's plan go to Billing instead.
  if (!canUseLayout(layout, await getCachedPlanHandle(session.shop))) {
    const url = new URL(request.url);
    return redirect(`/app/billing${url.search}`);
  }

  // "Grid feed", then "Grid feed 2", "Grid feed 3", ... if the name is taken.
  const baseName = interpolate(t.newFeedName, { layout: t[layout] ?? layout });
  const existing = new Set((await listFeeds(session.shop)).map((feed) => feed.name));
  let name = baseName;
  for (let n = 2; existing.has(name); n++) name = `${baseName} ${n}`;

  const feed = await createFeed(session.shop, {
    name,
    layout,
    title: TITLE_LAYOUTS.has(layout) ? t.defaultTitle : "",
    showProfile: PROFILE_LAYOUTS.has(layout),
    // Video feed cards start tall, like reels.
    ...(layout === "reels" ? { aspectRatio: "9:16" } : {}),
  });
  // Straight into the feed builder for the new feed.
  const url = new URL(request.url);
  const params = new URLSearchParams(url.search);
  params.set("created", "1");
  params.delete("index");
  return redirect(`/app/feeds/${feed.id}?${params.toString()}`);
};

export default function NewFeedPage() {
  const { connected, connectUrl, images, profile, t, tc, tp, plan } = useLoaderData<typeof loader>();
  const submit = useSubmit();
  const navigate = useNavigate();
  const navigation = useNavigation();
  const [tab, setTab] = useState<Tab>("page");
  const [upgrade, setUpgrade] = useState<UpgradePrompt>(null);
  const pendingLayout =
    navigation.state !== "idle" ? navigation.formData?.get("layout") : null;

  // Coming-soon layouts last, after the Pro ones.
  const layouts: readonly string[] = [...TABS[tab].filter((l) => !isComingSoon(l)), ...TABS[tab].filter(isComingSoon)];

  const planLabel = (p: string) => (p === "pro" ? tp.badgePro : tp.badgeBasic);
  const choose = (layout: string) => {
    if (isComingSoon(layout)) return;
    if (!canUseLayout(layout, plan)) {
      setUpgrade({ layout: t[layout] ?? layout, plan: layoutPlan(layout) as "basic" | "pro" });
      return;
    }
    submit({ layout }, { method: "POST" });
  };

  return (
    <s-page heading={t.pageTitle} inlineSize="large">
      <style>{feedsStyles}</style>
      <UpgradeModal
        prompt={upgrade}
        tp={tp}
        onClose={() => setUpgrade(null)}
        onUpgrade={() => {
          setUpgrade(null);
          navigate("/app/billing");
        }}
      />
      <div className={styles.workspace}>
        <div className={styles.pageHeader}>
          <div className={styles.titleRow}>
            <Link to="/app/feeds" className={styles.backButton} aria-label={t.backAria}>
              ←
            </Link>
            <h1>{t.heading}</h1>
          </div>
        </div>

        {!connected ? (
          <section className={styles.connectFirst} aria-labelledby="connect-first-heading">
            <img src="/app-logo.png" alt="" width={56} height={56} className={styles.connectFirstLogo} />
            <h2 id="connect-first-heading">{t.connectFirstHeading}</h2>
            <p>{t.connectFirstBody}</p>
            <div className={styles.connectFirstActions}>
              <s-button href={connectUrl} target="_top" variant="primary" icon="connect">
                {t.connectFirstButton}
              </s-button>
              <s-button href="/app/feeds">{t.connectFirstBack}</s-button>
            </div>
          </section>
        ) : (
        <>
        <div className={styles.tabs} role="tablist">
          {(
            [
              ["page", t.tabOnPage, TABS.page.length],
              ["shoppable", t.tabShoppable, TABS.shoppable.length],
              ["floating", t.tabFloating, TABS.floating.length],
            ] as const
          ).map(([value, label, count]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              className={`${styles.tab} ${tab === value ? styles.tabActive : ""}`}
              onClick={() => setTab(value)}
            >
              {label}
              <span className={styles.tabCount}>{count}</span>
            </button>
          ))}
        </div>

        <div className={styles.layoutGrid}>
          {layouts.map((layout) => {
            const isPending = pendingLayout === layout;
            const soon = isComingSoon(layout);
            const locked = !soon && !canUseLayout(layout, plan);
            const needs = layoutPlan(layout);
            return (
              <button
                key={layout}
                type="button"
                className={`${styles.layoutCard} ${soon ? styles.layoutCardSoon : ""}`}
                disabled={soon || Boolean(pendingLayout)}
                aria-disabled={soon || undefined}
                onClick={() => choose(layout)}
                title={soon ? t.comingSoon : t[`${layout}Desc`]}
              >
                <div className={styles.layoutPreview}>
                  {/* Not on the shop's plan, or not launched yet: preview faded. */}
                  <div className={locked || soon ? styles.layoutPreviewLocked : undefined}>
                    <LayoutPreview layout={layout} images={images} height={270} header profile={profile} />
                  </div>
                  {!soon && (
                    <span
                      className={`${styles.useLayout} ${isPending ? styles.useLayoutVisible : ""}`}
                    >
                      {isPending ? t.creating : locked ? interpolate(tp.upgradeTo, { plan: planLabel(needs) }) : t.useLayout}
                      {!isPending && <span aria-hidden="true">→</span>}
                    </span>
                  )}
                </div>
                <div className={styles.layoutInfo}>
                  <div className={styles.layoutName}>
                    {t[layout]}
                    {POPULAR.has(layout) && <span className={styles.badge}>{t.popular}</span>}
                    {soon && <span className={styles.soonBadge}>{t.comingSoon}</span>}
                    {locked && <PlanBadge plan={needs} label={planLabel(needs)} style={{ marginLeft: "auto" }} />}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
        </>
        )}
        <PageFooter text={tc.footerRights} />
      </div>
    </s-page>
  );
}
