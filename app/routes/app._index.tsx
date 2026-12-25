import { useEffect, useState } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { Link, useFetcher, useLoaderData, useNavigate, useSearchParams } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";
import {
  disconnectInstagramAccount,
  isInstagramAuthError,
  markInstagramConnectionInvalid,
  refreshInstagramProfile,
  syncInstagramPosts,
} from "../instagram.server";
import prisma from "../db.server";
import { resolveMediaUrl } from "../uploads.server";
import { getThemeStatus } from "../theme-status.server";
import { getPreviewImages, getStorefrontFeed, listFeeds, phoneLayout } from "../feed.server";
import { getDictionary, resolveLocale } from "../i18n/resolve.server";
import { interpolate } from "../i18n/format";
import FeedsTable from "../components/FeedsTable";
import PageFooter from "../components/PageFooter";
import GrowFeatures from "../components/GrowFeatures";
import FeedbackModal from "../components/FeedbackModal";
import RecommendedApps from "../components/RecommendedApps";
import GoLiveSteps from "../components/GoLiveSteps";
import CreateFeedButton from "../components/CreateFeedButton";
import { hasGivenFeedback, saveFeedback } from "../feedback.server";
import { getCachedPlanHandle } from "../plan-limits.server";
import { canUseLayout, canUseProFeatures } from "../plans";
import styles from "../styles/feeds.module.css";
import feedsStyles from "../styles/feeds.module.css?inline";

// Filename (without .liquid) of the app block in extensions/instagram-feed/blocks.
const THEME_APP_BLOCK_HANDLE = "instagram_feed";
// Filename of the app embed block (extensions/instagram-feed/blocks/instagram_embed.liquid).
const THEME_APP_EMBED_HANDLE = "instagram_embed";
const DASHBOARD_FEED_LIMIT = 5;

// Every plan, including Free, lands on the app itself. Free-plan limits are
// enforced per feature (storefront post count, product tagging) rather than
// by blocking the UI - App Store requirement 1.2.2.
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session, admin } = await authenticate.admin(request);
  const locale = await resolveLocale(session.shop, request);

  const [account, feeds, images, plan, feedbackGiven, shopName, postCount, customCount, tagCount, themeStatus] = await Promise.all([
    // Also refreshes the profile picture shown on the account card (cached).
    refreshInstagramProfile(session.shop),
    listFeeds(session.shop),
    getPreviewImages(session.shop),
    getCachedPlanHandle(session.shop),
    hasGivenFeedback(session.shop),
    admin
      .graphql(`#graphql
        query DashboardShop { shop { name } }`)
      .then((res) => res.json())
      .then((json) => (json.data?.shop?.name as string | undefined) ?? null)
      .catch(() => null),
    // Stats row (read-only counts).
    prisma.instagramPost.count({ where: { shop: session.shop } }).catch(() => 0),
    prisma.customMedia.count({ where: { shop: session.shop } }).catch(() => 0),
    prisma.productTag.count({ where: { shop: session.shop } }).catch(() => 0),
    // Is the block / embed really in the live theme? null if unknown.
    getThemeStatus(admin.graphql, session.shop),
  ]);

  // eslint-disable-next-line no-undef
  const apiKey = process.env.SHOPIFY_API_KEY || "";
  const addBlockParams = new URLSearchParams({
    template: "index",
    addAppBlockId: `${apiKey}/${THEME_APP_BLOCK_HANDLE}`,
    target: "newAppsSection",
  });

  // Opens Theme settings > App embeds with our embed already switched on;
  // the merchant only has to click Save.
  const activateEmbedParams = new URLSearchParams({
    context: "apps",
    activateAppId: `${apiKey}/${THEME_APP_EMBED_HANDLE}`,
  });

  // Which feed blocks without a Feed ID actually show (not the default after a downgrade).
  const liveFeed = await getStorefrontFeed(session.shop, null, (layout) => canUseLayout(layout, plan));
  return {
    shop: session.shop,
    shopName,
    enableEmbedUrl: `https://${session.shop}/admin/themes/current/editor?${activateEmbedParams.toString()}`,
    locale,
    addBlockUrl: `https://${session.shop}/admin/themes/current/editor?${addBlockParams.toString()}`,
    storefrontUrl: `https://${session.shop}`,
    instagram: account
      ? {
          connected: true as const,
          username: account.username,
          avatar: account.profilePictureUrl ? resolveMediaUrl(account.profilePictureUrl) : null,
          lastSyncedAt: account.updatedAt.toISOString(),
          needsReconnect: account.tokenExpiresAt < new Date(),
        }
      : { connected: false as const },
    liveFeedId: liveFeed?.id ?? null,
    feeds: feeds.map((feed) => ({
      id: feed.id,
      name: feed.name,
      layout: feed.layout,
      // Phones can use another layout (feed editor, Mobile tab).
      mobileLayout: phoneLayout(feed),
      status: feed.status,
      isDefault: feed.isDefault,
    })),
    images,
    stats: { media: postCount + customCount, tagged: tagCount },
    themeStatus,
    themeEditorUrl: `https://${session.shop}/admin/themes/current/editor`,
    t: getDictionary(locale, "dashboard"),
    tf: getDictionary(locale, "feeds"),
    tl: getDictionary(locale, "layouts"),
    tc: getDictionary(locale, "common"),
    tp: getDictionary(locale, "plans"),
    plan,
    // Feedback popup: only until the shop has sent feedback.
    tfb: feedbackGiven ? null : getDictionary(locale, "feedback"),
    tm: pickDisconnectStrings(getDictionary(locale, "mainFeed")),
    tr: getDictionary(locale, "recommended"),
  };
};

// Only the disconnect strings from the mainFeed namespace, so the dashboard
// doesn't ship that page's whole dictionary.
function pickDisconnectStrings(dict: Record<string, string>) {
  return {
    disconnectLink: dict.disconnectLink,
    disconnectConfirmHeading: dict.disconnectConfirmHeading,
    disconnectConfirmBody: dict.disconnectConfirmBody,
    disconnectConfirmYes: dict.disconnectConfirmYes,
    disconnectConfirmCancel: dict.disconnectConfirmCancel,
    toastDisconnected: dict.toastDisconnected,
    syncButton: dict.syncButton,
    syncTip: dict.syncTip,
    toastSynced: dict.toastSynced,
    syncFailedToast: dict.syncFailedToast,
    syncReconnectToast: dict.syncReconnectToast,
  };
}

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const formData = await request.formData();
  if (formData.get("intent") === "disconnectInstagram") {
    // Removes the account and its synced posts only; custom media, feeds
    // and product tags on custom media are kept.
    await disconnectInstagramAccount(session.shop);
    return { disconnected: true as const };
  }
  if (formData.get("intent") === "syncInstagram") {
    try {
      return { disconnected: false as const, synced: await syncInstagramPosts(session.shop) };
    } catch (error) {
      if (isInstagramAuthError(error)) {
        await markInstagramConnectionInvalid(session.shop);
        return { disconnected: false as const, syncError: "reconnect" as const };
      }
      console.error("Instagram sync failed:", error);
      return { disconnected: false as const, syncError: "failed" as const };
    }
  }
  if (formData.get("intent") === "feedback") {
    const rating = Number(formData.get("rating"));
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) return { disconnected: false as const, feedbackSaved: false };
    try {
      await saveFeedback(session.shop, rating, String(formData.get("comment") ?? ""));
      return { disconnected: false as const, feedbackSaved: true };
    } catch (error) {
      console.error("[feedback] save failed:", error);
      return { disconnected: false as const, feedbackSaved: false };
    }
  }
  return { disconnected: false as const };
};

function relativeTime(iso: string, locale: string) {
  const diffSeconds = (new Date(iso).getTime() - Date.now()) / 1000;
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
  ];
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  for (const [unit, seconds] of units) {
    if (Math.abs(diffSeconds) >= seconds) {
      return rtf.format(Math.round(diffSeconds / seconds), unit);
    }
  }
  return rtf.format(0, "minute");
}

export default function Dashboard() {
  const {
    shop,
    shopName,
    locale,
    addBlockUrl,
    enableEmbedUrl,
    storefrontUrl,
    instagram,
    feeds,
    images,
    stats,
    themeStatus,
    themeEditorUrl,
    t,
    tf,
    tl,
    tc,
    tp,
    plan,
    liveFeedId,
    tfb,
    tm,
    tr,
  } = useLoaderData<typeof loader>();
  const shopify = useAppBridge();
  const navigate = useNavigate();
  const disconnectFetcher = useFetcher<typeof action>();
  const syncFetcher = useFetcher<typeof action>();
  const syncing = syncFetcher.state !== "idle";
  useEffect(() => {
    const data = syncFetcher.data;
    if (syncFetcher.state !== "idle" || !data) return;
    if ("synced" in data && typeof data.synced === "number") {
      shopify.toast.show(interpolate(tm.toastSynced, { count: data.synced }));
    } else if ("syncError" in data) {
      shopify.toast.show(data.syncError === "reconnect" ? tm.syncReconnectToast : tm.syncFailedToast, { isError: true });
    }
  }, [syncFetcher.state, syncFetcher.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const disconnecting = disconnectFetcher.state !== "idle";

  useEffect(() => {
    if (disconnectFetcher.state === "idle" && disconnectFetcher.data?.disconnected) {
      setConfirmDisconnect(false);
      shopify.toast.show(tm.toastDisconnected);
    }
  }, [disconnectFetcher.state, disconnectFetcher.data, shopify, tm.toastDisconnected]);

  // Greeting and "block added" flag depend on the browser (merchant's local
  // time, localStorage), so they're resolved after hydration.
  const [greeting, setGreeting] = useState<string | null>(null);
  const [themeStepDone, setThemeStepDone] = useState(false);
  // Becomes true once localStorage has been read (avoids a flash of the steps).
  const [themeStepChecked, setThemeStepChecked] = useState(false);
  const themeStepKey = `instagallery:theme-block-added:${shop}`;

  useEffect(() => {
    const hour = new Date().getHours();
    setGreeting(
      hour < 12 ? t.greetingMorning : hour < 18 ? t.greetingAfternoon : t.greetingEvening,
    );
    try {
      setThemeStepDone(window.localStorage.getItem(themeStepKey) === "1");
    } catch {
      /* storage unavailable */
    }
    setThemeStepChecked(true);
  }, [t, themeStepKey]);

  // "More apps" (header button and the app menu link /app?section=more-apps)
  // scrolls down to the Recommended apps section.
  const [searchParams] = useSearchParams();
  const scrollToMoreApps = () => {
    const el = document.getElementById("more-apps");
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  };
  useEffect(() => {
    if (searchParams.get("section") !== "more-apps") return;
    // Wait a frame so the page (and the admin iframe height) has settled.
    const id = window.setTimeout(scrollToMoreApps, 150);
    return () => window.clearTimeout(id);
  }, [searchParams]);

  const markThemeStepDone = () => {
    setThemeStepDone(true);
    try {
      window.localStorage.setItem(themeStepKey, "1");
    } catch {
      /* storage unavailable */
    }
  };

  const connectUrl = `/instagram/connect?shop=${encodeURIComponent(shop)}`;
  // "Get InstaGallery live in 2 steps" shows until both steps are done.
  // The live theme tells us whether the block is added; without read_themes
  // (not approved yet) we fall back to the merchant's "I've added it" click.
  const themeKnown = themeStatus !== null;
  const blockAdded = themeKnown ? themeStatus.blockAdded : themeStepDone;
  const embedEnabled = themeKnown && themeStatus.embedEnabled;
  const goLiveDone = instagram.connected && blockAdded;
  const stepsReady = themeKnown || themeStepChecked;

  return (
    <s-page heading="InstaGallery" inlineSize="large">
      <style>{feedsStyles}</style>
      <div className={styles.workspace}>
        <div className={styles.pageHeader}>
          <div>
            <h1>
              {greeting ?? " "}
              {greeting && shopName ? `, ${shopName}` : ""}
              {greeting ? " 👋" : ""}
            </h1>
            <p>{t.subtitle}</p>
          </div>
          <div className={styles.headerActions}>
            <button type="button" className={styles.secondaryButton} onClick={scrollToMoreApps}>
              <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <rect x="3" y="3" width="5.5" height="5.5" rx="1.5" />
                <rect x="11.5" y="3" width="5.5" height="5.5" rx="1.5" />
                <rect x="3" y="11.5" width="5.5" height="5.5" rx="1.5" />
                <path d="M14.25 11.5v5.5M11.5 14.25H17" strokeLinecap="round" />
              </svg>
              {tr.moreApps}
            </button>
          </div>
        </div>

        {/* ---------- Get live in 2 steps (until done) ---------- */}
        {stepsReady && !goLiveDone && (
          <GoLiveSteps
            t={t}
            connected={instagram.connected}
            needsReconnect={instagram.connected && instagram.needsReconnect}
            username={instagram.connected ? instagram.username : null}
            themeDone={blockAdded}
            canMarkDone={!themeKnown}
            connectUrl={connectUrl}
            addBlockUrl={addBlockUrl}
            themeEditorUrl={themeEditorUrl}
            onThemeDone={markThemeStepDone}
          />
        )}

        {/* ---------- Connected: stats, account and store (Instafeed-style) ---------- */}
        {instagram.connected && (
          <>
            <section className={styles.statsRow} aria-label={t.instagramLabel}>
              {(
                [
                  [t.statMedia, String(stats.media)],
                  [t.statFeeds, String(feeds.length)],
                  [t.statTagged, String(stats.tagged)],
                  [t.statLastSync, relativeTime(instagram.lastSyncedAt, locale)],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className={styles.stat}>
                  <span>{label}</span>
                  <strong>{value}</strong>
                </div>
              ))}
            </section>

            <div className={styles.overviewGrid}>
              <section className={styles.overviewCard} aria-labelledby="account-heading">
                <div className={styles.accountRow}>
                  <img
                    className={styles.accountAvatar}
                    src={instagram.avatar ?? "/app-logo.png"}
                    alt=""
                    width={44}
                    height={44}
                  />
                  <div className={styles.accountMeta}>
                    <strong id="account-heading">
                      @{instagram.username}
                      {instagram.needsReconnect && (
                        <span className={`${styles.statusPill} ${styles.pillWarning}`}>{t.reconnectButton}</span>
                      )}
                    </strong>
                    <span>
                      {t.accountSource} ·{" "}
                      {instagram.needsReconnect
                        ? t.reconnectNeeded
                        : interpolate(t.syncedAgo, { time: relativeTime(instagram.lastSyncedAt, locale) })}
                    </span>
                  </div>
                </div>
                {!instagram.needsReconnect && (
                  <p className={styles.syncTip}>{tm.syncTip}</p>
                )}
                {!confirmDisconnect ? (
                  <div className={styles.setupActions}>
                    {instagram.needsReconnect ? (
                      <s-button href={connectUrl} target="_top" variant="primary" icon="connect">
                        {t.reconnectButton}
                      </s-button>
                    ) : (
                      <>
                        <s-button
                          icon="refresh"
                          onClick={() => syncFetcher.submit({ intent: "syncInstagram" }, { method: "POST" })}
                          disabled={syncing || undefined}
                          loading={syncing || undefined}
                        >
                          {tm.syncButton}
                        </s-button>
                        <s-button href="/app/main-feed" icon="image">
                          {t.managePostsButton}
                        </s-button>
                      </>
                    )}
                    <s-button tone="critical" onClick={() => setConfirmDisconnect(true)}>
                      {tm.disconnectLink}
                    </s-button>
                  </div>
                ) : (
                  <div className={styles.disconnectConfirm} role="alertdialog" aria-labelledby="disconnect-heading">
                    <div>
                      <strong id="disconnect-heading">{tm.disconnectConfirmHeading}</strong>
                      <span>{tm.disconnectConfirmBody}</span>
                    </div>
                    <div className={styles.setupActions}>
                      <s-button onClick={() => setConfirmDisconnect(false)} disabled={disconnecting || undefined}>
                        {tm.disconnectConfirmCancel}
                      </s-button>
                      <s-button
                        variant="primary"
                        tone="critical"
                        loading={disconnecting || undefined}
                        onClick={() => disconnectFetcher.submit({ intent: "disconnectInstagram" }, { method: "POST" })}
                      >
                        {tm.disconnectConfirmYes}
                      </s-button>
                    </div>
                  </div>
                )}
              </section>

              <section className={styles.overviewCard} aria-labelledby="theme-heading">
                <div className={styles.accountMeta}>
                  <strong id="theme-heading">
                    {t.themeLabel}
                    {themeKnown && (
                      <span className={`${styles.statusPill} ${blockAdded ? styles.pillSuccess : styles.pillWarning}`}>
                        {blockAdded ? t.themeAddedPill : t.themeNotAddedPill}
                      </span>
                    )}
                  </strong>
                  <span>{t.themeBody}</span>
                </div>
                <div className={styles.setupActions}>
                  {/* Added: open the editor to move or edit it. Not added: add it. */}
                  {blockAdded && themeKnown ? (
                    <s-button href={themeEditorUrl} target="_top" icon="theme-edit">
                      {t.openThemeEditorButton}
                    </s-button>
                  ) : (
                    <s-button href={addBlockUrl} target="_top" variant="primary" icon="theme-edit" onClick={markThemeStepDone}>
                      {t.addToThemeButton}
                    </s-button>
                  )}
                  <s-button href={storefrontUrl} target="_blank" icon="view">
                    {t.previewStoreButton}
                  </s-button>
                </div>
                <div className={styles.embedRow}>
                  <div className={styles.accountMeta}>
                    <strong>
                      {t.embedLabel}
                      {embedEnabled && (
                        <span className={`${styles.statusPill} ${styles.pillSuccess}`}>{t.embedOnPill}</span>
                      )}
                    </strong>
                    <span>{t.embedBody}</span>
                  </div>
                  {embedEnabled ? (
                    <s-button href={themeEditorUrl + "?context=apps"} target="_top" icon="settings">
                      {t.openThemeEditorButton}
                    </s-button>
                  ) : (
                    <s-button href={enableEmbedUrl} target="_top" icon="toggle-on">
                      {t.enableEmbedButton}
                    </s-button>
                  )}
                </div>
              </section>
            </div>
          </>
        )}

        {/* ---------- Feeds ---------- */}
        <section className={styles.card} aria-labelledby="feeds-heading">
          <div className={styles.cardHeader}>
            <h2 id="feeds-heading">{t.feedsHeading}</h2>
            <div className={styles.setupActions}>
              {feeds.length > DASHBOARD_FEED_LIMIT && (
                <Link to="/app/feeds" className={styles.secondaryButton}>
                  {t.viewAllFeeds}
                </Link>
              )}
              <CreateFeedButton
                connected={instagram.connected}
                label={t.createFeedButton}
                disabledHint={tl.connectFirstHeading}
                variant="secondary"
              />
            </div>
          </div>
          {feeds.length > 0 ? (
            <FeedsTable
              feeds={feeds}
              t={tf}
              tl={tl}
              images={images}
              limit={DASHBOARD_FEED_LIMIT}
              plan={plan}
              tp={tp}
              liveFeedId={liveFeedId}
            />
          ) : (
            <div className={styles.emptyState}>
              <h2>{tf.emptyHeading}</h2>
              <p>{tf.emptyBody}</p>
              <CreateFeedButton
                connected={instagram.connected}
                label={tf.createFeedButton}
                disabledHint={tl.connectFirstHeading}
                plus={false}
              />
            </div>
          )}
        </section>

        {tfb && <FeedbackModal t={tfb} />}

        {/* ---------- Grow sales: product-page features ---------- */}
        <GrowFeatures
          t={{
            growHeading: t.growHeading,
            featureTaggingTitle: t.featureTaggingTitle,
            featureTaggingBody: t.featureTaggingBody,
            featureProductPagesTitle: t.featureProductPagesTitle,
            featureProductPagesBody: t.featureProductPagesBody,
            featureSetUpButton: t.featureSetUpButton,
          }}
          images={images}
          proLabel={tp.badgePro}
          upgradeLabel={interpolate(tp.upgradeTo, { plan: tp.badgePro })}
          unlocked={canUseProFeatures(plan)}
          onUpgrade={() => navigate("/app/billing")}
          onSetUpTagging={() => navigate("/app/product-tagging")}
          onSetUpProductPages={() => navigate("/app/product-page-posts")}
        />

        {/* ---------- Our other apps ---------- */}
        <RecommendedApps t={tr} />

        <PageFooter text={tc.footerRights} />
      </div>
    </s-page>
  );
}
