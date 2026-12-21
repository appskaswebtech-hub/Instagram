import { useEffect, useState } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { Link, useFetcher, useLoaderData, useNavigate, useSearchParams } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";
import {
  disconnectInstagramAccount,
  getInstagramAccount,
} from "../instagram.server";
import { getPreviewImages, listFeeds } from "../feed.server";
import { getDictionary, resolveLocale } from "../i18n/resolve.server";
import { interpolate } from "../i18n/format";
import FeedsTable from "../components/FeedsTable";
import PageFooter from "../components/PageFooter";
import GrowFeatures from "../components/GrowFeatures";
import FeedbackModal from "../components/FeedbackModal";
import RecommendedApps from "../components/RecommendedApps";
import { hasGivenFeedback, saveFeedback } from "../feedback.server";
import { getCachedPlanHandle } from "../plan-limits.server";
import { canUseProFeatures } from "../plans";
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

  const [account, feeds, images, plan, feedbackGiven, shopName] = await Promise.all([
    getInstagramAccount(session.shop),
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
          lastSyncedAt: account.updatedAt.toISOString(),
          needsReconnect: account.tokenExpiresAt < new Date(),
        }
      : { connected: false as const },
    feeds: feeds.map(({ id, name, layout, status, isDefault }) => ({
      id,
      name,
      layout,
      status,
      isDefault,
    })),
    images,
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

const CHECK = (
  <svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
    <path d="m5 10.5 3 3 7-7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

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
    t,
    tf,
    tl,
    tc,
    tp,
    plan,
    tfb,
    tm,
    tr,
  } = useLoaderData<typeof loader>();
  const shopify = useAppBridge();
  const navigate = useNavigate();
  const disconnectFetcher = useFetcher<typeof action>();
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
  const steps = [
    // Order: connect, add the block to the theme, then create a feed.
    { id: "connect", done: instagram.connected, title: t.step1Title, body: t.step1Body },
    { id: "theme", done: themeStepDone, title: t.step3Title, body: t.step3Body },
    { id: "feed", done: feeds.length > 0, title: t.step2Title, body: t.step2Body },
  ];
  const doneCount = steps.filter((step) => step.done).length;
  const activeIndex = steps.findIndex((step) => !step.done);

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
            <Link to="/app/feeds/new" className={styles.primaryButton}>
              <span aria-hidden="true">+</span>
              {t.createFeedButton}
            </Link>
          </div>
        </div>

        {/* ---------- Account setup ---------- */}
        <section className={styles.card} aria-labelledby="setup-heading">
          <div className={styles.cardHeader}>
            <div className={styles.cardTitle}>
              <span className={styles.cardIcon} aria-hidden="true">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="3" width="18" height="18" rx="5" />
                  <circle cx="12" cy="12" r="4" />
                  <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
                </svg>
              </span>
              <h2 id="setup-heading">{t.setupAccountHeading}</h2>
            </div>
          </div>

          <div className={styles.setupRow}>
            <div>
              <strong>
                {t.instagramLabel}
                {instagram.connected && (
                  <span
                    className={`${styles.statusPill} ${
                      instagram.needsReconnect ? styles.pillWarning : styles.pillSuccess
                    }`}
                  >
                    {instagram.needsReconnect ? t.reconnectButton : `@${instagram.username}`}
                  </span>
                )}
              </strong>
              <span>
                {!instagram.connected
                  ? t.notConnected
                  : instagram.needsReconnect
                    ? t.reconnectNeeded
                    : interpolate(t.syncedAgo, {
                        time: relativeTime(instagram.lastSyncedAt, locale),
                      })}
              </span>
            </div>
            <div className={styles.setupActions}>
              {instagram.connected && !instagram.needsReconnect ? (
                <s-button href="/app/main-feed" icon="image">
                  {t.managePostsButton}
                </s-button>
              ) : (
                <s-button href={connectUrl} target="_top" variant="primary" icon="connect">
                  {instagram.connected ? t.reconnectButton : t.connectButton}
                </s-button>
              )}
              {instagram.connected && !confirmDisconnect && (
                <s-button tone="critical" onClick={() => setConfirmDisconnect(true)}>
                  {tm.disconnectLink}
                </s-button>
              )}
            </div>
            {instagram.connected && confirmDisconnect && (
              <div className={styles.disconnectConfirm} role="alertdialog" aria-labelledby="disconnect-heading">
                <div>
                  <strong id="disconnect-heading">{tm.disconnectConfirmHeading}</strong>
                  <span>{tm.disconnectConfirmBody}</span>
                </div>
                <div className={styles.setupActions}>
                  <s-button
                    onClick={() => setConfirmDisconnect(false)}
                    disabled={disconnecting || undefined}
                  >
                    {tm.disconnectConfirmCancel}
                  </s-button>
                  <s-button
                    variant="primary"
                    tone="critical"
                    loading={disconnecting || undefined}
                    onClick={() =>
                      disconnectFetcher.submit(
                        { intent: "disconnectInstagram" },
                        { method: "POST" },
                      )
                    }
                  >
                    {tm.disconnectConfirmYes}
                  </s-button>
                </div>
              </div>
            )}
          </div>

          <div className={styles.setupRow}>
            <div>
              <strong>{t.themeLabel}</strong>
              <span>{t.themeBody}</span>
            </div>
            <div className={styles.setupActions}>
              <s-button href={storefrontUrl} target="_blank" icon="view">
                {t.previewStoreButton}
              </s-button>
              <s-button
                href={addBlockUrl}
                target="_top"
                icon="theme-edit"
                onClick={markThemeStepDone}
              >
                {t.addToThemeButton}
              </s-button>
            </div>
          </div>

          <div className={styles.setupRow}>
            <div>
              <strong>{t.embedLabel}</strong>
              <span>{t.embedBody}</span>
            </div>
            <div className={styles.setupActions}>
              <s-button href={enableEmbedUrl} target="_top" icon="toggle-on">
                {t.enableEmbedButton}
              </s-button>
            </div>
          </div>
        </section>

        {/* ---------- Setup guide ---------- */}
        <section className={styles.card} aria-labelledby="guide-heading">
          <div className={styles.cardHeader}>
            <h2 id="guide-heading">{t.guideHeading}</h2>
            <span className={styles.progress}>
              {interpolate(t.guideProgress, { done: doneCount, total: steps.length })}
              <span className={styles.progressBar} aria-hidden="true">
                <span style={{ width: `${(doneCount / steps.length) * 100}%` }} />
              </span>
            </span>
          </div>
          <ol className={styles.steps}>
            {steps.map((step, index) => (
              <li
                key={step.title}
                className={`${styles.step} ${step.done ? styles.stepDone : ""} ${
                  index === activeIndex ? styles.stepActive : ""
                }`}
              >
                <span className={styles.stepCheck}>{step.done ? CHECK : null}</span>
                <div className={styles.stepBody}>
                  <strong>{step.title}</strong>
                  <p>{step.body}</p>
                  {index === activeIndex && (
                    <div className={styles.stepActions}>
                      {step.id === "connect" && (
                        <s-button href={connectUrl} target="_top" variant="primary" icon="connect">
                          {t.connectButton}
                        </s-button>
                      )}
                      {step.id === "feed" && (
                        <Link to="/app/feeds/new" className={styles.primaryButton}>
                          {t.step2Title}
                        </Link>
                      )}
                      {step.id === "theme" && (
                        <>
                          <s-button
                            href={addBlockUrl}
                            target="_top"
                            variant="primary"
                            icon="theme-edit"
                            onClick={markThemeStepDone}
                          >
                            {t.addToThemeButton}
                          </s-button>
                          <s-button onClick={markThemeStepDone}>{t.step3MarkDone}</s-button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </section>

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
              <Link to="/app/feeds/new" className={styles.secondaryButton}>
                + {t.createFeedButton}
              </Link>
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
            />
          ) : (
            <div className={styles.emptyState}>
              <h2>{tf.emptyHeading}</h2>
              <p>{tf.emptyBody}</p>
              <Link to="/app/feeds/new" className={styles.primaryButton}>
                {tf.createFeedButton}
              </Link>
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
