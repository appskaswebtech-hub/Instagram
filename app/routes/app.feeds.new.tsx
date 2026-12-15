import { useState } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { Link, redirect, useLoaderData, useNavigation, useSubmit } from "react-router";
import { authenticate } from "../shopify.server";
import {
  PROFILE_LAYOUTS,
  createFeed,
  getPreviewImages,
  listFeeds,
  normalizeLayout,
} from "../feed.server";
import { refreshInstagramProfile } from "../instagram.server";
import { resolveMediaUrl } from "../uploads.server";
import { getDictionary, resolveLocale } from "../i18n/resolve.server";
import { interpolate } from "../i18n/format";
import LayoutPreview, { type PreviewProfile } from "../components/LayoutPreview";
import PageFooter from "../components/PageFooter";
import styles from "../styles/feeds.module.css";
import feedsStyles from "../styles/feeds.module.css?inline";

// Gallery order follows the reference design; "list" is ours, kept last.
const TABS = {
  page: [
    "grid",
    "slider",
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
  shoppable: ["shop_grid", "shop_slider"],
  floating: ["floating"],
} as const;
type Tab = keyof typeof TABS;
const POPULAR = new Set(["grid", "slider"]);
// Layouts whose card shows a "Follow us on Instagram" title also get it as
// their default heading, so the storefront matches the card.
const TITLE_LAYOUTS = new Set(["grid", "masonry", "stacked", "list", "shop_grid", "shop_slider"]);

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const locale = await resolveLocale(session.shop, request);
  const t = getDictionary(locale, "layouts");
  const [images, account] = await Promise.all([
    getPreviewImages(session.shop),
    refreshInstagramProfile(session.shop),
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
  return { images, profile, t, tc: getDictionary(locale, "common") };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const locale = await resolveLocale(session.shop, request);
  const t = getDictionary(locale, "layouts");
  const formData = await request.formData();
  const layout = normalizeLayout(formData.get("layout"));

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
  });
  // Straight into the feed builder for the new feed.
  const url = new URL(request.url);
  const params = new URLSearchParams(url.search);
  params.set("created", "1");
  params.delete("index");
  return redirect(`/app/feeds/${feed.id}?${params.toString()}`);
};

export default function NewFeedPage() {
  const { images, profile, t, tc } = useLoaderData<typeof loader>();
  const submit = useSubmit();
  const navigation = useNavigation();
  const [tab, setTab] = useState<Tab>("page");
  const pendingLayout =
    navigation.state !== "idle" ? navigation.formData?.get("layout") : null;

  const layouts: readonly string[] = TABS[tab];

  const choose = (layout: string) => submit({ layout }, { method: "POST" });

  return (
    <s-page heading={t.pageTitle} inlineSize="large">
      <style>{feedsStyles}</style>
      <div className={styles.workspace}>
        <div className={styles.pageHeader}>
          <div className={styles.titleRow}>
            <Link to="/app/feeds" className={styles.backButton} aria-label={t.backAria}>
              ←
            </Link>
            <h1>{t.heading}</h1>
          </div>
        </div>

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
            return (
              <button
                key={layout}
                type="button"
                className={styles.layoutCard}
                disabled={Boolean(pendingLayout)}
                onClick={() => choose(layout)}
                title={t[`${layout}Desc`]}
              >
                <div className={styles.layoutPreview}>
                  <LayoutPreview layout={layout} images={images} height={270} header profile={profile} />
                  <span
                    className={`${styles.useLayout} ${isPending ? styles.useLayoutVisible : ""}`}
                  >
                    {isPending ? t.creating : t.useLayout}
                    {!isPending && <span aria-hidden="true">→</span>}
                  </span>
                </div>
                <div className={styles.layoutInfo}>
                  <div className={styles.layoutName}>
                    {t[layout]}
                    {POPULAR.has(layout) && <span className={styles.badge}>{t.popular}</span>}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
        <PageFooter text={tc.footerRights} />
      </div>
    </s-page>
  );
}
