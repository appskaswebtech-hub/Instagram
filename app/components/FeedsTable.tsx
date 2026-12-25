import { useEffect, useState } from "react";
import { Link, useFetcher } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { interpolate } from "../i18n/format";
import LayoutPreview from "./LayoutPreview";
import PlanBadge from "./PlanBadge";
import { canUseLayout, layoutPlan } from "../plans";
import styles from "../styles/feeds.module.css";

export interface FeedRow {
  id: string;
  name: string;
  layout: string;
  /** Phones' layout when it differs from the desktop one. */
  mobileLayout?: string;
  status: string;
  isDefault: boolean;
}

/** Route that handles feed row actions (duplicate, delete, ...). */
export const FEED_ACTIONS_PATH = "/app/feeds?index";

type FeedActionResult = { ok: true; message: string } | { ok: false };

const svg = (path: string) => (
  <svg
    viewBox="0 0 20 20"
    width="16"
    height="16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={path} />
  </svg>
);

const ICONS = {
  edit: svg("M13.5 3.5l3 3L7 16H4v-3l9.5-9.5z"),
  copy: svg("M7 7V4.5A1.5 1.5 0 0 1 8.5 3h7A1.5 1.5 0 0 1 17 4.5v7a1.5 1.5 0 0 1-1.5 1.5H13M4.5 7h7A1.5 1.5 0 0 1 13 8.5v7a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 15.5v-7A1.5 1.5 0 0 1 4.5 7z"),
  duplicate: svg("M6 6V4.5A1.5 1.5 0 0 1 7.5 3h8A1.5 1.5 0 0 1 17 4.5v8a1.5 1.5 0 0 1-1.5 1.5H14M4.5 6h8A1.5 1.5 0 0 1 14 7.5v8a1.5 1.5 0 0 1-1.5 1.5h-8A1.5 1.5 0 0 1 3 15.5v-8A1.5 1.5 0 0 1 4.5 6zM8.5 9.5v4M6.5 11.5h4"),
  star: svg("M10 2.8l2.2 4.5 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L2.8 8l5-.7L10 2.8z"),
  pause: svg("M7 4v12M13 4v12"),
  play: svg("M6 4l10 6-10 6V4z"),
  trash: svg("M3.5 5.5h13M8 5.5V4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.5M5 5.5l.8 10.6A1.5 1.5 0 0 0 7.3 17.5h5.4a1.5 1.5 0 0 0 1.5-1.4L15 5.5"),
};

export default function FeedsTable({
  feeds,
  t,
  tl,
  images,
  limit,
  plan,
  tp,
  liveFeedId,
}: {
  feeds: FeedRow[];
  t: Record<string, string>;
  tl: Record<string, string>;
  images: string[];
  limit?: number;
  /** Shop's plan: layouts above it get a lock badge. */
  plan?: string;
  tp?: Record<string, string>;
  /**
   * Feed that blocks without a Feed ID show when it isn't the default (the
   * default's layout isn't in the plan, see getStorefrontFeed).
   */
  liveFeedId?: string | null;
}) {
  const fetcher = useFetcher<FeedActionResult>();
  const shopify = useAppBridge();
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const busy = fetcher.state !== "idle";

  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.ok) {
      shopify.toast.show(fetcher.data.message);
    }
  }, [fetcher.state, fetcher.data, shopify]);

  const act = (intent: string, id: string) =>
    fetcher.submit({ intent, id }, { method: "POST", action: FEED_ACTIONS_PATH });

  const copyId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      shopify.toast.show(t.copied);
    } catch {
      window.prompt(t.copyId, id);
    }
  };

  const rows = typeof limit === "number" ? feeds.slice(0, limit) : feeds;
  const liveFeed = feeds.find((feed) => feed.id === liveFeedId && !feed.isDefault) ?? null;

  return (
    <>
    {liveFeed && (
      <p className={styles.liveFeedNote}>{interpolate(t.liveOnStoreHint, { name: liveFeed.name })}</p>
    )}
    <table className={styles.table}>
      <thead>
        <tr>
          <th>{t.colName}</th>
          <th className={styles.hideOnMobile}>{t.colLayout}</th>
          <th>{t.colStatus}</th>
          <th className={styles.hideOnMobile}>{t.colFeedId}</th>
          <th style={{ textAlign: "right" }}>{t.colActions}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((feed) =>
          confirmDeleteId === feed.id ? (
            <tr key={feed.id} className={styles.confirmRow}>
              <td colSpan={5}>
                <div className={styles.confirmInner}>
                  <strong>{interpolate(t.deleteConfirm, { name: feed.name })}</strong>
                  <div className={styles.setupActions}>
                    <s-button
                      tone="critical"
                      variant="primary"
                      disabled={busy}
                      onClick={() => {
                        act("delete", feed.id);
                        setConfirmDeleteId(null);
                      }}
                    >
                      {t.deleteYes}
                    </s-button>
                    <s-button onClick={() => setConfirmDeleteId(null)}>
                      {t.deleteCancel}
                    </s-button>
                  </div>
                </div>
              </td>
            </tr>
          ) : (
            <tr key={feed.id}>
              <td>
                <div className={styles.feedName}>
                  <Link
                    to={`/app/feeds/${feed.id}`}
                    className={`${styles.feedThumb} ${styles.hideOnMobile}`}
                    aria-hidden="true"
                    tabIndex={-1}
                  >
                    <LayoutPreview layout={feed.layout} images={images} height={44} />
                  </Link>
                  <div>
                    <Link to={`/app/feeds/${feed.id}`} className={styles.feedLink}>
                      {feed.name}
                    </Link>
                    {feed.isDefault && (
                      <span className={`${styles.badge} ${styles.badgeBrand}`} style={{ marginLeft: 8 }}>
                        {t.defaultBadge}
                      </span>
                    )}
                    {liveFeed?.id === feed.id && (
                      <span
                        className={`${styles.badge} ${styles.badgeLive}`}
                        style={{ marginLeft: 8 }}
                        title={interpolate(t.liveOnStoreHint, { name: feed.name })}
                      >
                        {t.liveOnStoreBadge}
                      </span>
                    )}
                  </div>
                </div>
              </td>
              <td className={styles.hideOnMobile}>
                {(feed.mobileLayout && feed.mobileLayout !== feed.layout
                  ? ([
                      [t.layoutMobile, feed.mobileLayout],
                      [t.layoutDesktop, feed.layout],
                    ] as const)
                  : ([[null, feed.layout]] as const)
                ).map(([device, layout]) => (
                  <div key={device ?? "all"} className={device ? styles.layoutLine : undefined}>
                    {device && <span className={styles.layoutDevice}>{device}</span>}
                    {tl[layout] ?? layout}
                    {plan && tp && !canUseLayout(layout, plan) && (
                      <PlanBadge
                        plan={layoutPlan(layout)}
                        label={layoutPlan(layout) === "pro" ? tp.badgePro : tp.badgeBasic}
                        style={{ marginLeft: 6 }}
                      />
                    )}
                  </div>
                ))}
              </td>
              <td>
                <span
                  className={`${styles.statusPill} ${
                    feed.status === "paused" ? styles.pillWarning : styles.pillSuccess
                  }`}
                  style={{ marginLeft: 0 }}
                >
                  {feed.status === "paused" ? t.statusPaused : t.statusActive}
                </span>
              </td>
              <td className={styles.hideOnMobile}>
                <span className={styles.feedId}>
                  {feed.id}
                  <button
                    type="button"
                    className={`${styles.iconButton} ${styles.smallIconButton}`}
                    aria-label={t.copyId}
                    title={t.copyId}
                    onClick={() => copyId(feed.id)}
                  >
                    {ICONS.copy}
                  </button>
                </span>
              </td>
              <td>
                <div className={styles.rowActions}>
                  <Link
                    to={`/app/feeds/${feed.id}`}
                    className={styles.iconButton}
                    aria-label={t.editAria}
                    title={t.editAria}
                  >
                    {ICONS.edit}
                  </Link>
                  <button
                    type="button"
                    className={styles.iconButton}
                    aria-label={t.duplicateAria}
                    title={t.duplicateAria}
                    disabled={busy}
                    onClick={() => act("duplicate", feed.id)}
                  >
                    {ICONS.duplicate}
                  </button>
                  <button
                    type="button"
                    className={styles.iconButton}
                    aria-label={t.setDefaultAria}
                    title={t.setDefaultAria}
                    disabled={busy || feed.isDefault}
                    onClick={() => act("setDefault", feed.id)}
                  >
                    {ICONS.star}
                  </button>
                  <button
                    type="button"
                    className={styles.iconButton}
                    aria-label={feed.status === "paused" ? t.activateAria : t.pauseAria}
                    title={feed.status === "paused" ? t.activateAria : t.pauseAria}
                    disabled={busy}
                    onClick={() =>
                      act(feed.status === "paused" ? "activate" : "pause", feed.id)
                    }
                  >
                    {feed.status === "paused" ? ICONS.play : ICONS.pause}
                  </button>
                  <button
                    type="button"
                    className={`${styles.iconButton} ${styles.iconButtonDanger}`}
                    aria-label={t.deleteAria}
                    title={t.deleteAria}
                    disabled={busy}
                    onClick={() => setConfirmDeleteId(feed.id)}
                  >
                    {ICONS.trash}
                  </button>
                </div>
              </td>
            </tr>
          ),
        )}
      </tbody>
    </table>
    </>
  );
}
