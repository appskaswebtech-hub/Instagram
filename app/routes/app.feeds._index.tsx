import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";
import {
  deleteFeed,
  duplicateFeed,
  getPreviewImages,
  getStorefrontFeed,
  listFeeds,
  phoneLayout,
  setDefaultFeed,
  updateFeedMeta,
} from "../feed.server";
import { getDictionary, resolveLocale } from "../i18n/resolve.server";
import FeedsTable from "../components/FeedsTable";
import CreateFeedButton from "../components/CreateFeedButton";
import { getInstagramAccount } from "../instagram.server";
import PageFooter from "../components/PageFooter";
import { getCachedPlanHandle } from "../plan-limits.server";
import { canUseLayout } from "../plans";
import styles from "../styles/feeds.module.css";
import feedsStyles from "../styles/feeds.module.css?inline";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const locale = await resolveLocale(session.shop, request);
  const [feeds, images, plan, account] = await Promise.all([
    listFeeds(session.shop),
    getPreviewImages(session.shop),
    getCachedPlanHandle(session.shop),
    getInstagramAccount(session.shop),
  ]);
  // Which feed blocks without a Feed ID actually show (not the default after a downgrade).
  const liveFeed = await getStorefrontFeed(session.shop, null, (layout) => canUseLayout(layout, plan));

  return {
    liveFeedId: liveFeed?.id ?? null,
    // A feed needs Instagram connected first (see CreateFeedButton).
    connected: Boolean(account),
    connectUrl: `/instagram/connect?shop=${encodeURIComponent(session.shop)}`,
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
    t: getDictionary(locale, "feeds"),
    tl: getDictionary(locale, "layouts"),
    tc: getDictionary(locale, "common"),
    tp: getDictionary(locale, "plans"),
    plan,
  };
};

// Row actions from FeedsTable (also used on the dashboard).
export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const locale = await resolveLocale(session.shop, request);
  const t = getDictionary(locale, "feeds");
  const formData = await request.formData();
  const intent = String(formData.get("intent"));
  const id = String(formData.get("id") ?? "");

  switch (intent) {
    case "duplicate":
      await duplicateFeed(session.shop, id, t.copySuffix);
      return { ok: true as const, message: t.toastDuplicated };
    case "delete":
      await deleteFeed(session.shop, id);
      return { ok: true as const, message: t.toastDeleted };
    case "setDefault":
      await setDefaultFeed(session.shop, id);
      return { ok: true as const, message: t.toastDefault };
    case "pause":
      await updateFeedMeta(session.shop, id, { status: "paused" });
      return { ok: true as const, message: t.toastPaused };
    case "activate":
      await updateFeedMeta(session.shop, id, { status: "active" });
      return { ok: true as const, message: t.toastActivated };
    default:
      throw new Response("Unknown intent", { status: 400 });
  }
};

export default function FeedsPage() {
  const { feeds, images, t, tl, tc, tp, plan, liveFeedId, connected, connectUrl } = useLoaderData<typeof loader>();

  return (
    <s-page heading={t.pageTitle} inlineSize="large">
      <style>{feedsStyles}</style>
      <div className={styles.workspace}>
        <div className={styles.pageHeader}>
          <div>
            <h1>{t.pageTitle}</h1>
            <p>{t.subtitle}</p>
          </div>
          <CreateFeedButton connected={connected} label={t.createFeedButton} disabledHint={tl.connectFirstHeading} />
        </div>

        <div className={styles.card}>
          {feeds.length > 0 ? (
            <FeedsTable feeds={feeds} t={t} tl={tl} images={images} plan={plan} tp={tp} liveFeedId={liveFeedId} />
          ) : (
            <div className={styles.emptyState}>
              {connected ? (
                <>
                  <h2>{t.emptyHeading}</h2>
                  <p>{t.emptyBody}</p>
                  <CreateFeedButton connected label={t.createFeedButton} disabledHint={tl.connectFirstHeading} plus={false} />
                </>
              ) : (
                <>
                  <h2>{tl.connectFirstHeading}</h2>
                  <p>{tl.connectFirstBody}</p>
                  <s-button href={connectUrl} target="_top" variant="primary" icon="connect">
                    {tl.connectFirstButton}
                  </s-button>
                </>
              )}
            </div>
          )}

          <div className={styles.help}>
            <s-icon type="info" />
            <div>
              <strong>{t.howToHeading}</strong>
              {t.howToBody1} {t.howToBody2}
            </div>
          </div>
        </div>
        <PageFooter text={tc.footerRights} />
      </div>
    </s-page>
  );
}
