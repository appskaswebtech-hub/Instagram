import { useEffect } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { useFetcher, useLoaderData, useNavigate, useSearchParams } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";
import { getDictionary, resolveLocale } from "../i18n/resolve.server";
import { interpolate } from "../i18n/format";
import { getCachedPlanHandle } from "../plan-limits.server";
import { UGC_PLAN, canUseUgc } from "../plans";
import { getFeed } from "../feed.server";
import { normalizeMediaSource } from "../media-source";
import { addCustomMedia, deleteCustomMedia } from "../custom-media.server";
import { addProductTag, canUseProductTagging, fetchProductForTag } from "../product-tags.server";
import { resolveMediaUrl } from "../uploads.server";
import {
  countByStatus,
  deleteSubmission,
  getSubmission,
  listSubmissions,
  setSubmissionStatus,
} from "../ugc.server";
import { UGC_STATUSES, normalizeStatus } from "../ugc";
import prisma from "../db.server";
import PlanBadge from "../components/PlanBadge";
import PageFooter from "../components/PageFooter";
import styles from "../styles/customer-photos.module.css";
import pageStyles from "../styles/customer-photos.module.css?inline";

// Customer photos (UGC): what shoppers sent with the "Customer photo upload"
// theme block. Approve copies a photo into Custom media (and tags the product
// it was sent from); nothing reaches the store before that.
const THEME_BLOCK_HANDLE = "ugc_upload";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;
  const status = normalizeStatus(new URL(request.url).searchParams.get("status"));
  const locale = await resolveLocale(shop, request);
  const [plan, counts, submissions, feed] = await Promise.all([
    getCachedPlanHandle(shop),
    countByStatus(shop),
    listSubmissions(shop, status),
    getFeed(shop),
  ]);

  // eslint-disable-next-line no-undef
  const apiKey = process.env.SHOPIFY_API_KEY || "";
  const editorUrl = (template: string, target: string) =>
    `https://${shop}/admin/themes/current/editor?${new URLSearchParams({
      template,
      addAppBlockId: `${apiKey}/${THEME_BLOCK_HANDLE}`,
      target,
    }).toString()}`;

  return {
    t: getDictionary(locale, "ugc"),
    tc: getDictionary(locale, "common"),
    locale,
    status,
    counts,
    unlocked: canUseUgc(plan),
    planName: UGC_PLAN === "pro" ? "Pro" : "Basic",
    // Approved photos live in Custom media: hidden when the store shows Instagram posts only.
    instagramOnly: normalizeMediaSource(feed?.mediaSource) === "instagram",
    addHomeUrl: editorUrl("index", "newAppsSection"),
    addProductUrl: editorUrl("product", "mainSection"),
    submissions: submissions.map((item) => ({
      id: item.id,
      imageUrl: resolveMediaUrl(item.imageUrl),
      caption: item.caption,
      name: item.name,
      email: item.email,
      fromProduct: Boolean(item.productId),
      createdAt: new Date(item.createdAt).toISOString(),
    })),
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session, admin } = await authenticate.admin(request);
  const shop = session.shop;
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "");
  const submission = await getSubmission(shop, String(form.get("id") ?? ""));
  if (!submission) return { ok: false as const };

  if (intent === "approve" && submission.status !== "approved") {
    const media = await addCustomMedia(shop, {
      mediaType: "image",
      url: submission.imageUrl,
      caption: submission.caption ?? undefined,
    });
    // Sent from a product page: tag that product (when the plan has tagging).
    if (submission.productId && canUseProductTagging(await getCachedPlanHandle(shop))) {
      const product = await fetchProductForTag(admin, submission.productId);
      if (product) await addProductTag(shop, `custom-${media.id}`, product);
    }
    await setSubmissionStatus(shop, submission.id, "approved", media.id);
    return { ok: true as const, intent };
  }
  if (intent === "reject" && submission.status !== "rejected") {
    // Approved before: take it off the store (its Custom media copy and tags).
    if (submission.mediaId) {
      await deleteCustomMedia(shop, submission.mediaId);
      await prisma.productTag.deleteMany({ where: { shop, postKey: `custom-${submission.mediaId}` } });
    }
    await setSubmissionStatus(shop, submission.id, "rejected", null);
    return { ok: true as const, intent: submission.status === "approved" ? "remove" : intent };
  }
  if (intent === "delete") {
    await deleteSubmission(shop, submission.id);
    return { ok: true as const, intent };
  }
  return { ok: false as const };
};

const ICON_UPLOAD = (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="3" width="18" height="18" rx="4" />
    <circle cx="9" cy="9" r="2" />
    <path d="m21 15-5-5L5 21" />
  </svg>
);

export default function CustomerPhotos() {
  const data = useLoaderData<typeof loader>();
  const { t } = data;
  const shopify = useAppBridge();
  const navigate = useNavigate();
  const [, setSearchParams] = useSearchParams();
  const fetcher = useFetcher<typeof action>();
  const busyId = fetcher.state !== "idle" ? String(fetcher.formData?.get("id") ?? "") : "";

  useEffect(() => {
    const result = fetcher.data;
    if (!result) return;
    if (!result.ok) {
      shopify.toast.show(t.errorFailed, { isError: true });
      return;
    }
    const messages: Record<string, string> = {
      approve: t.toastApproved,
      reject: t.toastRejected,
      remove: t.toastRemoved,
      delete: t.toastDeleted,
    };
    shopify.toast.show(messages[result.intent] ?? t.toastRejected);
  }, [fetcher.data, shopify, t]);

  const act = (intent: string, id: string) => fetcher.submit({ intent, id }, { method: "post" });
  const dateFormat = new Intl.DateTimeFormat(data.locale, { dateStyle: "medium" });
  const tabLabel = { pending: t.tabPending, approved: t.tabApproved, rejected: t.tabRejected };
  const emptyText = { pending: t.emptyPending, approved: t.emptyApproved, rejected: t.emptyRejected };

  return (
    <s-page heading={t.heading} inlineSize="large">
      <style>{pageStyles}</style>
      <div className={styles.page}>
        <p className={styles.intro}>{t.subheading}</p>

        <section className={styles.setup}>
          <span className={styles.icon}>{ICON_UPLOAD}</span>
          <div className={styles.setupBody}>
            <div className={styles.titleRow}>
              <h3 className={styles.title}>{data.unlocked ? t.setupTitle : t.lockedTitle}</h3>
              {!data.unlocked && <PlanBadge plan="basic" label={data.planName} />}
            </div>
            <p className={styles.desc}>
              {data.unlocked ? t.setupBody : interpolate(t.lockedBody, { plan: data.planName })}
            </p>
            <div className={styles.actions}>
              {data.unlocked ? (
                <>
                  <button type="button" className={`${styles.button} ${styles.primary}`} onClick={() => window.open(data.addProductUrl, "_top")}>
                    {t.addProduct}
                  </button>
                  <button type="button" className={styles.button} onClick={() => window.open(data.addHomeUrl, "_top")}>
                    {t.addHome}
                  </button>
                  <span className={styles.note}>{t.setupNote}</span>
                </>
              ) : (
                <button type="button" className={`${styles.button} ${styles.primary}`} onClick={() => navigate("/app/billing")}>
                  {interpolate(t.upgradeTo, { plan: data.planName })}
                </button>
              )}
            </div>
            <p className={styles.note}>{t.permissionNote}</p>
          </div>
        </section>

        {data.instagramOnly && (
          <div className={styles.warning} role="status">
            <span>{t.sourceWarning}</span>
            <button type="button" className={styles.button} onClick={() => navigate("/app/settings")}>
              {t.openSettings}
            </button>
          </div>
        )}

        <div className={styles.tabs} role="tablist">
          {UGC_STATUSES.map((status) => (
            <button
              key={status}
              type="button"
              role="tab"
              aria-selected={data.status === status}
              className={`${styles.tab} ${data.status === status ? styles.tabActive : ""}`}
              onClick={() => setSearchParams(status === "pending" ? {} : { status })}
            >
              {interpolate(tabLabel[status], { count: data.counts[status] })}
            </button>
          ))}
        </div>

        {data.status === "approved" && data.submissions.length > 0 && (
          <div className={styles.info}>
            <span>{t.approvedNote}</span>
            <button type="button" className={styles.button} onClick={() => navigate("/app/custom-media")}>
              {t.openMediaLibrary}
            </button>
          </div>
        )}

        {data.submissions.length === 0 ? (
          <div className={styles.empty}>{emptyText[data.status]}</div>
        ) : (
          <div className={styles.grid}>
            {data.submissions.map((item) => {
              const busy = busyId === item.id;
              return (
                <article key={item.id} className={styles.card} aria-busy={busy}>
                  <a className={styles.photo} href={item.imageUrl} target="_blank" rel="noopener noreferrer" title={t.viewFull}>
                    <img src={item.imageUrl} alt={item.caption ?? ""} loading="lazy" />
                    {item.fromProduct && <span className={styles.badge}>{t.productPhoto}</span>}
                  </a>
                  <div className={styles.cardBody}>
                    <p className={item.caption ? styles.caption : `${styles.caption} ${styles.muted}`}>
                      {item.caption ?? t.noCaption}
                    </p>
                    <p className={styles.meta}>
                      {item.name ? interpolate(t.fromName, { name: item.name }) : t.anonymous}
                      {item.email && (
                        <>
                          {" · "}
                          <a href={`mailto:${item.email}`}>{item.email}</a>
                        </>
                      )}
                    </p>
                    <p className={styles.meta}>{interpolate(t.submittedOn, { date: dateFormat.format(new Date(item.createdAt)) })}</p>
                  </div>
                  <div className={styles.cardActions}>
                    {data.status !== "approved" && (
                      <button type="button" className={`${styles.button} ${styles.primary}`} disabled={busy} onClick={() => act("approve", item.id)}>
                        {t.approve}
                      </button>
                    )}
                    {data.status === "pending" && (
                      <button type="button" className={styles.button} disabled={busy} onClick={() => act("reject", item.id)}>
                        {t.reject}
                      </button>
                    )}
                    {data.status === "approved" && (
                      <button type="button" className={styles.button} disabled={busy} onClick={() => act("reject", item.id)}>
                        {t.remove}
                      </button>
                    )}
                    {data.status === "rejected" && (
                      <button
                        type="button"
                        className={`${styles.button} ${styles.danger}`}
                        disabled={busy}
                        onClick={() => window.confirm(t.deleteConfirm) && act("delete", item.id)}
                      >
                        {t.delete}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
      <PageFooter text={data.tc.footerRights} />
    </s-page>
  );
}
