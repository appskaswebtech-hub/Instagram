import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { useFetcher, useLoaderData, useNavigate } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";
import { getDictionary, resolveLocale } from "../i18n/resolve.server";
import { interpolate } from "../i18n/format";
import { listFeeds } from "../feed.server";
import { getInstagramAccount, getInstagramPosts } from "../instagram.server";
import { getVisibleCustomMedia } from "../custom-media.server";
import { resolveMediaUrl } from "../uploads.server";
import { getYouTubeThumbnailUrl } from "../youtube";
import { getCachedPlanHandle } from "../plan-limits.server";
import { CHANNEL_PLANS, canUseChannel, type Channel } from "../plans";
import {
  bioHandle,
  createApiKey,
  getChannelSettings,
  revokeApiKey,
  saveBioSettings,
  setChannelEnabled,
  setSeoEnabled,
} from "../channels.server";
import PlanBadge from "../components/PlanBadge";
import PageFooter from "../components/PageFooter";
import styles from "../styles/channels.module.css";
import channelsStyles from "../styles/channels.module.css?inline";

// Channels: SEO rich snippets, email snippet, embed code and the Feed API.
// Each card's plan is in CHANNEL_PLANS (app/plans.ts).

const EMAIL_MAX_POSTS = 9;

type AdminGraphql = { graphql: (query: string) => Promise<Response> };

/** The store's primary domain (for links back to the store). */
function primaryDomainUrl(admin: AdminGraphql) {
  return admin
    .graphql(`#graphql
      query ChannelsShopUrl { shop { primaryDomain { url } } }`)
    .then((res) => res.json())
    .then((json: { data?: { shop?: { primaryDomain?: { url?: string } } } }) => json.data?.shop?.primaryDomain?.url ?? null)
    .catch(() => null);
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session, admin } = await authenticate.admin(request);
  const shop = session.shop;
  const locale = await resolveLocale(shop, request);
  const [plan, channels, feeds, account, igPosts, custom, storeUrl] = await Promise.all([
    getCachedPlanHandle(shop),
    getChannelSettings(shop),
    listFeeds(shop),
    getInstagramAccount(shop),
    getInstagramPosts(shop),
    getVisibleCustomMedia(shop),
    primaryDomainUrl(admin),
  ]);
  const shopUrl = storeUrl || `https://${shop}`;
  // Latest posts for the email snippet: uploaded media, then Instagram (same
  // order as the storefront), images only.
  const emailPosts = [
    ...custom.map((item) => ({
      key: `cm-${item.id}`,
      thumb: item.mediaType === "video" ? getYouTubeThumbnailUrl(item.url) : resolveMediaUrl(item.url),
      link: shopUrl,
    })),
    ...igPosts.map((post) => ({
      key: `ig-${post.id}`,
      thumb: post.thumbnailUrl
        ? resolveMediaUrl(post.thumbnailUrl)
        : post.mediaType === "VIDEO"
          ? null
          : resolveMediaUrl(post.mediaUrl),
      link: post.permalink,
    })),
  ]
    .filter((post): post is { key: string; thumb: string; link: string } => Boolean(post.thumb))
    .slice(0, EMAIL_MAX_POSTS);

  return {
    t: getDictionary(locale, "channels"),
    footer: getDictionary(locale, "common").footerRights,
    plan,
    channelPlans: CHANNEL_PLANS,
    unlocked: Object.fromEntries(
      (Object.keys(CHANNEL_PLANS) as Channel[]).map((channel) => [channel, canUseChannel(channel, plan)]),
    ) as Record<Channel, boolean>,
    seoEnabled: channels.seoEnabled,
    // Settings > Channels switches (SEO's is the card's own switch).
    enabled: {
      seo: true,
      bio: true,
      embed: channels.embedEnabled,
      email: channels.emailEnabled,
      api: channels.apiEnabled,
    } as Record<Channel, boolean>,
    // Link-in-bio page (its switch is on its card, like SEO's).
    bio: {
      enabled: channels.bioEnabled,
      feedId: channels.bioFeedId,
      title: channels.bioTitle,
      url: `${(process.env.SHOPIFY_APP_URL || "").replace(/\/$/, "")}/bio/${bioHandle(shop)}`,
    },
    apiKeyHint: channels.apiKeyHint,
    feeds: feeds.map((feed) => ({ id: feed.id, name: feed.name, isDefault: feed.isDefault })),
    username: account?.username ?? null,
    shopUrl,
    appUrl: (process.env.SHOPIFY_APP_URL || "").replace(/\/$/, ""),
    emailPosts,
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session, admin } = await authenticate.admin(request);
  const shop = session.shop;
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "");
  const plan = await getCachedPlanHandle(shop);

  if (intent === "seo") {
    if (!canUseChannel("seo", plan)) return { ok: false as const, locked: true as const };
    const enabled = form.get("enabled") === "true";
    await setSeoEnabled(shop, enabled);
    return { ok: true as const, intent, enabled };
  }
  if (intent === "bio" || intent === "bioSave") {
    if (!canUseChannel("bio", plan)) return { ok: false as const, locked: true as const };
    const current = await getChannelSettings(shop);
    const feeds = await listFeeds(shop);
    const requested = intent === "bioSave" ? String(form.get("feedId") ?? "") : current.bioFeedId ?? "";
    // Only this shop's feeds (none = its default feed).
    const feedId = feeds.some((feed) => feed.id === requested) ? requested : null;
    await saveBioSettings(shop, {
      feedId,
      title: intent === "bioSave" ? String(form.get("title") ?? "") : current.bioTitle,
      storeUrl: (await primaryDomainUrl(admin)) ?? current.bioStoreUrl,
    });
    if (intent === "bio") {
      const enabled = form.get("enabled") === "true";
      await setChannelEnabled(shop, "bio", enabled);
      return { ok: true as const, intent, enabled };
    }
    return { ok: true as const, intent };
  }
  if (intent === "createKey") {
    if (!canUseChannel("api", plan)) return { ok: false as const, locked: true as const };
    const key = await createApiKey(shop);
    return { ok: true as const, intent, key };
  }
  if (intent === "revokeKey") {
    await revokeApiKey(shop);
    return { ok: true as const, intent };
  }
  return { ok: false as const };
};

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Email-safe HTML (tables, inline styles) of the latest posts. */
function emailHtml(
  posts: Array<{ key: string; link: string }>,
  opts: { appUrl: string; heading: string; username: string | null; followLabel: string; shopLabel: string; shopUrl: string },
) {
  const perRow = 3;
  const rows: string[] = [];
  for (let i = 0; i < posts.length; i += perRow) {
    const cells = posts.slice(i, i + perRow).map(
      (post) =>
        `<td width="33%" valign="top" style="padding:4px;"><a href="${escapeHtml(post.link)}" target="_blank"><img src="${escapeHtml(`${opts.appUrl}/img/${post.key}`)}" width="184" alt="" style="display:block;width:100%;max-width:184px;height:auto;border:0;border-radius:6px;"></a></td>`,
    );
    while (cells.length < perRow) cells.push('<td width="33%" style="padding:4px;"></td>');
    rows.push(`    <tr>${cells.join("")}</tr>`);
  }
  const button = opts.username
    ? { href: `https://www.instagram.com/${encodeURIComponent(opts.username)}/`, label: interpolate(opts.followLabel, { username: opts.username }) }
    : { href: opts.shopUrl, label: opts.shopLabel };
  return [
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;margin:0 auto;font-family:Arial,Helvetica,sans-serif;">',
    `  <tr><td align="center" style="padding:16px 0 10px;font-size:20px;font-weight:bold;color:#111111;">${escapeHtml(opts.heading)}</td></tr>`,
    '  <tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">',
    ...rows,
    "  </table></td></tr>",
    `  <tr><td align="center" style="padding:14px 0 18px;"><a href="${escapeHtml(button.href)}" target="_blank" style="display:inline-block;background:#111111;color:#ffffff;text-decoration:none;font-size:14px;font-weight:bold;padding:10px 20px;border-radius:6px;">${escapeHtml(button.label)}</a></td></tr>`,
    "</table>",
  ].join("\n");
}

function embedCode(appUrl: string, feedId: string) {
  const id = `instagallery-${feedId.slice(-6)}`;
  return [
    `<div id="${id}" class="instafeed-widget" data-feed-id="${feedId}" data-instagallery-embed></div>`,
    `<link rel="stylesheet" href="${appUrl}/embed/instafeed.css">`,
    "<script>",
    `  window.InstafeedLogo = window.InstafeedLogo || "${appUrl}/embed/app-logo.png";`,
    "  window.InstafeedQueue = window.InstafeedQueue || [];",
    `  window.InstafeedQueue.push(["${id}", ""]);`,
    "</script>",
    `<script src="${appUrl}/embed/instafeed.js" defer></script>`,
  ].join("\n");
}

const ICONS: Record<Channel, ReactNode> = {
  bio: (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
      <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
      <path d="M9.5 7h5M9 11h2.5v2.5H9zM12.5 11H15v2.5h-2.5zM9 15h2.5v2.5H9zM12.5 15H15v2.5h-2.5z" />
    </svg>
  ),
  seo: (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4.2-4.2" />
    </svg>
  ),
  email: (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3.5 6 8.5 7 8.5-7" />
    </svg>
  ),
  embed: (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m8 7-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14" />
    </svg>
  ),
  api: (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="8" cy="15" r="4" />
      <path d="m11 12 9-9M16 7l3 3M14 9l2 2" />
    </svg>
  ),
};

export default function Channels() {
  const data = useLoaderData<typeof loader>();
  const { t } = data;
  const shopify = useAppBridge();
  const navigate = useNavigate();
  const fetcher = useFetcher<typeof action>();
  const busy = fetcher.state !== "idle";

  const [open, setOpen] = useState<Channel | null>(null);
  const [emailCount, setEmailCount] = useState(Math.min(6, data.emailPosts.length));
  const defaultFeed = data.feeds.find((feed) => feed.isDefault) ?? data.feeds[0];
  const [embedFeed, setEmbedFeed] = useState(defaultFeed?.id ?? "");
  const [newKey, setNewKey] = useState<string | null>(null);
  const [bioFeed, setBioFeed] = useState(data.bio.feedId ?? defaultFeed?.id ?? "");
  const [bioTitle, setBioTitle] = useState(data.bio.title);

  useEffect(() => {
    const result = fetcher.data;
    if (!result?.ok) return;
    if (result.intent === "seo") shopify.toast.show(result.enabled ? t.seoToastOn : t.seoToastOff);
    if (result.intent === "bio") shopify.toast.show(result.enabled ? t.bioToastOn : t.bioToastOff);
    if (result.intent === "bioSave") shopify.toast.show(t.bioSaved);
    if (result.intent === "createKey") {
      setNewKey("key" in result ? (result.key ?? null) : null);
      shopify.toast.show(t.apiCreated);
    }
    if (result.intent === "revokeKey") {
      setNewKey(null);
      shopify.toast.show(t.apiRevoked);
    }
  }, [fetcher.data, shopify, t]);

  const planName = (channel: Channel) => (data.channelPlans[channel] === "pro" ? "Pro" : "Basic");
  const copy = async (text: string, message: string) => {
    try {
      await navigator.clipboard.writeText(text);
      shopify.toast.show(message);
    } catch {
      // Clipboard blocked: the text stays selectable in its box.
    }
  };
  const toggle = (channel: Channel) => setOpen((current) => (current === channel ? null : channel));

  const html = useMemo(
    () =>
      emailHtml(data.emailPosts.slice(0, emailCount), {
        appUrl: data.appUrl,
        heading: t.emailHeadingText,
        username: data.username,
        followLabel: t.emailFollow,
        shopLabel: t.emailShop,
        shopUrl: data.shopUrl,
      }),
    [data, emailCount, t],
  );
  const code = embedFeed ? embedCode(data.appUrl, embedFeed) : "";
  const apiExample = `curl -H "Authorization: Bearer ${newKey ?? "YOUR_API_KEY"}" \\\n  "${data.appUrl}/api/v1/posts${defaultFeed ? `?feed=${defaultFeed.id}` : ""}"`;

  const seoOn = fetcher.formData?.get("intent") === "seo" ? fetcher.formData.get("enabled") === "true" : data.seoEnabled;
  const bioOn = fetcher.formData?.get("intent") === "bio" ? fetcher.formData.get("enabled") === "true" : data.bio.enabled;
  // The page reloads its data after each action, so apiKeyHint is current.
  const hasKey = Boolean(newKey) || Boolean(data.apiKeyHint);

  const card = (channel: Channel, title: string, desc: string, actions: ReactNode, panel?: ReactNode) => {
    const locked = !data.unlocked[channel];
    const off = !locked && !data.enabled[channel];
    return (
      <section className={`${styles.card} ${open === channel && panel ? styles.cardWide : ""}`}>
        <div className={styles.cardHead}>
          <span className={styles.icon}>{ICONS[channel]}</span>
          <div style={{ minWidth: 0 }}>
            <div className={styles.titleRow}>
              <h3 className={styles.title}>{title}</h3>
              {/* Only on channels the plan doesn't include (like the layout picker). */}
              {locked && <PlanBadge plan={data.channelPlans[channel]} label={planName(channel)} />}
            </div>
            <p className={styles.desc}>{desc}</p>
          </div>
        </div>
        <div className={styles.actions}>
          {locked ? (
            <>
              <button type="button" className={`${styles.button} ${styles.primary}`} onClick={() => navigate("/app/billing")}>
                {interpolate(t.upgradeTo, { plan: planName(channel) })}
              </button>
              <span className={styles.note}>{interpolate(t.lockedNote, { plan: planName(channel) })}</span>
            </>
          ) : off ? (
            // Turned off in Settings > Channels.
            <>
              <button type="button" className={styles.button} onClick={() => navigate("/app/settings#channels")}>
                {t.openSettings}
              </button>
              <span className={styles.note}>{t.offNote}</span>
            </>
          ) : (
            actions
          )}
        </div>
        {!locked && !off && open === channel && panel && <div className={styles.panel}>{panel}</div>}
      </section>
    );
  };

  return (
    <s-page heading={t.heading} inlineSize="large">
      <style>{channelsStyles}</style>
      <div className={styles.page}>
        <p className={styles.intro}>{t.subheading}</p>
        <div className={styles.grid}>
          {card(
            "seo",
            t.seoTitle,
            t.seoDesc,
            <>
              <label className={styles.switch}>
                <input
                  type="checkbox"
                  role="switch"
                  checked={seoOn}
                  disabled={busy}
                  onChange={(event) =>
                    fetcher.submit({ intent: "seo", enabled: String(event.currentTarget.checked) }, { method: "post" })
                  }
                />
                {seoOn ? t.seoOn : t.seoOff}
              </label>
              <span className={styles.note}>{t.seoHelp}</span>
            </>,
          )}

          {card(
            "bio",
            t.bioTitle,
            t.bioDesc,
            <>
              <label className={styles.switch}>
                <input
                  type="checkbox"
                  role="switch"
                  checked={bioOn}
                  disabled={busy}
                  onChange={(event) =>
                    fetcher.submit({ intent: "bio", enabled: String(event.currentTarget.checked) }, { method: "post" })
                  }
                />
                {bioOn ? t.seoOn : t.seoOff}
              </label>
              <button type="button" className={styles.button} onClick={() => toggle("bio")}>
                {open === "bio" ? t.hide : t.bioSetup}
              </button>
              {bioOn && (
                <button type="button" className={styles.button} onClick={() => window.open(data.bio.url, "_blank", "noopener")}>
                  {t.bioOpen}
                </button>
              )}
            </>,
            <>
              <div className={styles.field}>
                <span className={styles.label}>{t.bioLink}</span>
                <div className={styles.keyBox}>{data.bio.url}</div>
                <div className={styles.actions}>
                  <button type="button" className={`${styles.button} ${styles.primary}`} onClick={() => copy(data.bio.url, t.bioCopied)}>
                    {t.bioCopy}
                  </button>
                  <button type="button" className={styles.button} onClick={() => window.open(data.bio.url, "_blank", "noopener")}>
                    {t.bioOpen}
                  </button>
                  {!bioOn && <span className={styles.note}>{t.bioOffNote}</span>}
                </div>
              </div>
              <div className={styles.field}>
                <label className={styles.label} htmlFor="bio-feed">{t.embedFeed}</label>
                <select id="bio-feed" className={styles.select} value={bioFeed} onChange={(event) => setBioFeed(event.currentTarget.value)}>
                  {data.feeds.map((feed) => (
                    <option key={feed.id} value={feed.id}>{feed.name}</option>
                  ))}
                </select>
              </div>
              <div className={styles.field}>
                <label className={styles.label} htmlFor="bio-title">{t.bioPageTitle}</label>
                <input
                  id="bio-title"
                  className={styles.select}
                  value={bioTitle}
                  maxLength={120}
                  placeholder={data.username ? `@${data.username}` : ""}
                  onChange={(event) => setBioTitle(event.currentTarget.value)}
                />
              </div>
              <div className={styles.actions}>
                <button
                  type="button"
                  className={`${styles.button} ${styles.primary}`}
                  disabled={busy}
                  onClick={() => fetcher.submit({ intent: "bioSave", feedId: bioFeed, title: bioTitle }, { method: "post" })}
                >
                  {t.bioSave}
                </button>
              </div>
              <p className={styles.note}>{t.bioHelp}</p>
            </>,
          )}

          {card(
            "embed",
            t.embedTitle,
            t.embedDesc,
            <button type="button" className={styles.button} onClick={() => toggle("embed")} disabled={!data.feeds.length}>
              {open === "embed" ? t.hide : t.embedButton}
            </button>,
            <>
              <div className={styles.field}>
                <label className={styles.label} htmlFor="embed-feed">{t.embedFeed}</label>
                <select id="embed-feed" className={styles.select} value={embedFeed} onChange={(event) => setEmbedFeed(event.currentTarget.value)}>
                  {data.feeds.map((feed) => (
                    <option key={feed.id} value={feed.id}>{feed.name}</option>
                  ))}
                </select>
              </div>
              <textarea className={styles.code} readOnly value={code} rows={8} onFocus={(event) => event.currentTarget.select()} />
              <div className={styles.actions}>
                <button type="button" className={`${styles.button} ${styles.primary}`} onClick={() => copy(code, t.embedCopied)}>
                  {t.embedCopy}
                </button>
              </div>
              <p className={styles.note}>{t.embedHelp}</p>
            </>,
          )}

          {card(
            "email",
            t.emailTitle,
            t.emailDesc,
            <button type="button" className={styles.button} onClick={() => toggle("email")}>
              {open === "email" ? t.hide : t.emailButton}
            </button>,
            data.emailPosts.length === 0 ? (
              <p className={styles.note}>{t.emailNoPosts}</p>
            ) : (
              <>
                <div className={styles.field}>
                  <label className={styles.label} htmlFor="email-count">{t.emailPosts}</label>
                  <select id="email-count" className={styles.select} value={emailCount} onChange={(event) => setEmailCount(Number(event.currentTarget.value))}>
                    {[3, 6, 9].filter((n) => n <= Math.max(3, data.emailPosts.length)).map((n) => (
                      <option key={n} value={n}>{Math.min(n, data.emailPosts.length)}</option>
                    ))}
                  </select>
                </div>
                <span className={styles.label}>{t.emailPreview}</span>
                {/* The admin shows the posts' current images; the copied HTML
                    uses lasting /img/ links instead. */}
                <div
                  className={styles.preview}
                  dangerouslySetInnerHTML={{
                    __html: data.emailPosts
                      .slice(0, emailCount)
                      .reduce((out, post) => out.split(`${data.appUrl}/img/${post.key}`).join(post.thumb), html),
                  }}
                />
                <textarea className={styles.code} readOnly value={html} rows={8} onFocus={(event) => event.currentTarget.select()} />
                <div className={styles.actions}>
                  <button type="button" className={`${styles.button} ${styles.primary}`} onClick={() => copy(html, t.emailCopied)}>
                    {t.emailCopy}
                  </button>
                </div>
                <p className={styles.note}>{t.emailHelp}</p>
              </>
            ),
          )}

          {card(
            "api",
            t.apiTitle,
            t.apiDesc,
            <>
              {hasKey ? (
                <button
                  type="button"
                  className={styles.button}
                  disabled={busy}
                  onClick={() => window.confirm(t.apiConfirmNew) && fetcher.submit({ intent: "createKey" }, { method: "post" })}
                >
                  {t.apiNew}
                </button>
              ) : (
                <button
                  type="button"
                  className={`${styles.button} ${styles.primary}`}
                  disabled={busy}
                  onClick={() => {
                    setOpen("api");
                    fetcher.submit({ intent: "createKey" }, { method: "post" });
                  }}
                >
                  {t.apiCreate}
                </button>
              )}
              {hasKey && (
                <button
                  type="button"
                  className={`${styles.button} ${styles.danger}`}
                  disabled={busy}
                  onClick={() => window.confirm(t.apiConfirmRevoke) && fetcher.submit({ intent: "revokeKey" }, { method: "post" })}
                >
                  {t.apiRevoke}
                </button>
              )}
              <button type="button" className={styles.button} onClick={() => toggle("api")}>
                {open === "api" ? t.hide : t.apiUsage}
              </button>
              <span className={styles.note}>
                {newKey
                  ? interpolate(t.apiCurrent, { hint: newKey.slice(-4) })
                  : hasKey && data.apiKeyHint
                    ? interpolate(t.apiCurrent, { hint: data.apiKeyHint })
                    : t.apiNone}
              </span>
            </>,
            <>
              {newKey && (
                <>
                  <span className={styles.label}>{t.apiKeyLabel}</span>
                  <div className={styles.keyBox}>{newKey}</div>
                  <div className={styles.actions}>
                    <button type="button" className={`${styles.button} ${styles.primary}`} onClick={() => copy(newKey, t.apiCopied)}>
                      {t.apiCopy}
                    </button>
                    <span className={styles.note}>{t.apiKeyOnce}</span>
                  </div>
                </>
              )}
              <span className={styles.label}>{t.apiUsage}</span>
              <textarea className={styles.code} readOnly value={apiExample} rows={3} onFocus={(event) => event.currentTarget.select()} />
              <div className={styles.actions}>
                <button type="button" className={styles.button} onClick={() => copy(apiExample, t.apiExampleCopied)}>
                  {t.apiCopyExample}
                </button>
              </div>
              <p className={styles.note}>{t.apiDocs}</p>
            </>,
          )}
        </div>
        <PageFooter text={data.footer} />
      </div>
    </s-page>
  );
}
