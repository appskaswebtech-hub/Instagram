import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { Link, useFetcher, useLoaderData, useNavigate } from "react-router";
import { SaveBar, useAppBridge } from "@shopify/app-bridge-react";
import type { InstagramPost } from "@prisma/client";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { getDictionary, resolveLocale } from "../i18n/resolve.server";
import { resolveMediaUrl } from "../uploads.server";
import { ensureFreshInstagramMedia } from "../instagram.server";
import { getProductPageSettings, saveProductPageSettings } from "../product-page-settings.server";
import {
  PRODUCT_PAGE_SHARED_KEYS,
  TEXT_MAX,
  defaultProductPageSettings,
  type ProductPageDeviceSettings,
  type ProductPageSettings,
} from "../product-page-settings";
import {
  ColorField,
  ICON,
  Pick,
  PickContext,
  Section,
  Segmented,
  SelectField,
  SliderField,
  Switch,
  SwitchRow,
  TextField,
  WeightField,
} from "../components/EditorControls";
import PlanBadge from "../components/PlanBadge";
import UpgradeModal, { type UpgradePrompt } from "../components/UpgradeModal";
import { getCachedPlanHandle } from "../plan-limits.server";
import { canUseLayout, canUseProFeatures, normalizePlan } from "../plans";
import { interpolate } from "../i18n/format";
import styles from "../styles/product-popup.module.css";
import popupStyles from "../styles/product-popup.module.css?inline";
import pageStyles from "../styles/product-page.module.css";
import pageStylesInline from "../styles/product-page.module.css?inline";

// "Show posts on product pages": design the theme block that shows the posts
// tagged with the product being viewed (extensions/.../blocks/product_posts.liquid).

const THEME_BLOCK_HANDLE = "product_posts";

type PreviewPost = { thumb: string | null; caption: string | null; isVideo: boolean };
type PreviewProduct = { id: string; title: string; imageUrl: string | null; posts: PreviewPost[] };

function previewPost(post: InstagramPost): PreviewPost {
  const thumb = post.thumbnailUrl ?? (post.mediaType === "VIDEO" ? null : post.mediaUrl);
  return { thumb: thumb ? resolveMediaUrl(thumb) : null, caption: post.caption, isVideo: post.mediaType === "VIDEO" };
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session, admin } = await authenticate.admin(request);
  const shop = session.shop;
  const locale = await resolveLocale(shop, request);

  const [saved, tags, latestRaw, shopName, planHandle] = await Promise.all([
    getProductPageSettings(shop),
    prisma.productTag.findMany({
      where: { shop, kind: "product" },
      orderBy: { createdAt: "desc" },
      take: 300,
      select: { productId: true, title: true, imageUrl: true, postKey: true },
    }),
    prisma.instagramPost.findMany({
      where: { shop, hidden: false },
      orderBy: [{ pinned: "desc" }, { position: "asc" }],
      take: 12,
    }),
    admin
      .graphql(`#graphql
        query ProductPageShop { shop { name } }`)
      .then((res) => res.json())
      .then((json) => (json.data?.shop?.name as string | undefined) ?? null)
      .catch(() => null),
    getCachedPlanHandle(shop),
  ]);

  // Posts behind the tags (Instagram posts and uploaded media).
  const igIds = [...new Set(tags.map((t) => t.postKey).filter((k) => !k.startsWith("custom-")))];
  const customIds = [
    ...new Set(tags.map((t) => t.postKey).filter((k) => k.startsWith("custom-")).map((k) => k.slice(7))),
  ];
  let [igPosts, customMedia] = await Promise.all([
    igIds.length ? prisma.instagramPost.findMany({ where: { shop, hidden: false, id: { in: igIds } } }) : [],
    customIds.length ? prisma.customMedia.findMany({ where: { shop, hidden: false, id: { in: customIds } } }) : [],
  ]);
  // Instagram links expire; renew them so the preview images load.
  let latest = latestRaw;
  if (await ensureFreshInstagramMedia(shop, [...igPosts, ...latestRaw])) {
    [igPosts, latest] = await Promise.all([
      igIds.length ? prisma.instagramPost.findMany({ where: { shop, hidden: false, id: { in: igIds } } }) : [],
      prisma.instagramPost.findMany({
        where: { shop, hidden: false },
        orderBy: [{ pinned: "desc" }, { position: "asc" }],
        take: 12,
      }),
    ]);
  }
  const postByKey = new Map<string, PreviewPost>();
  for (const post of igPosts) postByKey.set(post.id, previewPost(post));
  for (const item of customMedia) {
    postByKey.set(`custom-${item.id}`, {
      thumb: item.mediaType === "video" ? null : resolveMediaUrl(item.url),
      caption: item.caption,
      isVideo: item.mediaType === "video",
    });
  }

  // One entry per tagged product, with its posts (most recent tag first).
  const products = new Map<string, PreviewProduct>();
  for (const tag of tags) {
    const post = postByKey.get(tag.postKey);
    if (!post) continue;
    let entry = products.get(tag.productId);
    if (!entry) {
      entry = {
        id: tag.productId,
        title: tag.title,
        imageUrl: tag.imageUrl ? resolveMediaUrl(tag.imageUrl) : null,
        posts: [],
      };
      products.set(tag.productId, entry);
    }
    if (entry.posts.length < 24 && !entry.posts.includes(post)) entry.posts.push(post);
  }

  // eslint-disable-next-line no-undef
  const apiKey = process.env.SHOPIFY_API_KEY || "";
  const addBlockParams = new URLSearchParams({
    template: "product",
    addAppBlockId: `${apiKey}/${THEME_BLOCK_HANDLE}`,
    target: "mainSection",
  });

  return {
    settings: saved ?? defaultProductPageSettings(),
    products: [...products.values()].slice(0, 50),
    latest: latest.map(previewPost),
    shopName: shopName ?? shop.replace(".myshopify.com", ""),
    addBlockUrl: `https://${shop}/admin/themes/current/editor?${addBlockParams.toString()}`,
    t: getDictionary(locale, "productPage"),
    tp: getDictionary(locale, "plans"),
    plan: normalizePlan(planHandle),
    pro: canUseProFeatures(planHandle),
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const form = await request.formData();
  if (form.get("intent") !== "save") return { ok: false as const };
  // Pro feature: other plans can open and preview the editor, not publish.
  if (!canUseProFeatures(await getCachedPlanHandle(session.shop))) {
    return { ok: false as const, locked: true as const };
  }
  try {
    const settings = await saveProductPageSettings(session.shop, JSON.parse(String(form.get("settings") ?? "{}")));
    return { ok: true as const, settings };
  } catch (error) {
    console.error("[product-page-settings] save failed:", error);
    return { ok: false as const };
  }
};

// ---------------------------------------------------------------------------

type NodeId = "block" | "header" | "heading" | "subheading" | "postList" | "post" | "navigation";
type Device = "desktop" | "mobile";
type T = Record<string, string>;
type S = ProductPageDeviceSettings;

const ICONS = {
  back: ICON("M8 5 3 10l5 5M3.5 10H13a4 4 0 0 1 4 4v1"),
  block: ICON("M3 4h14M3 8h14M3 12h14M3 16h14"),
  header: ICON("M3 3.5h14v4H3zM3 11h9M3 14.5h6"),
  heading: ICON("M4 5h12M10 5v11"),
  subheading: ICON("M3 15 6.5 5 10 15M4.3 12h4.4M12 9h5M12 12.5h5M12 16h3"),
  postList: ICON("M3 3h6v6H3zM11 3h6v6h-6zM3 11h6v6H3zM11 11h6v6h-6z"),
  post: ICON("M10 2.5v3M10 14.5v3M2.5 10h3M14.5 10h3M4.7 4.7l2.1 2.1M13.2 13.2l2.1 2.1M4.7 15.3l2.1-2.1M13.2 6.8l2.1-2.1"),
  navigation: ICON("M4.5 10h.01M10 10h.01M15.5 10h.01", 18),
  chevron: ICON("m6 8 4 4 4-4", 14),
  eye: ICON("M1.5 10S4.5 4 10 4s8.5 6 8.5 6-3 6-8.5 6S1.5 10 1.5 10zM10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"),
  eyeOff: ICON("M3 3l14 14M8.6 8.6a2 2 0 0 0 2.8 2.8M6.2 6.3C3.4 7.8 1.5 10 1.5 10s3 6 8.5 6c1.5 0 2.8-.4 3.9-1M10 4c5.5 0 8.5 6 8.5 6s-.7 1.4-2 2.8"),
  close: ICON("M5 5l10 10M15 5L5 15"),
  select: ICON("M3 7V4a1 1 0 0 1 1-1h3M13 3h3a1 1 0 0 1 1 1v3M3 13v3a1 1 0 0 0 1 1h3M9 9l7 3-3 1-1 3-3-7z"),
  desktop: ICON("M3 4h14v9H3zM7 16.5h6M10 13v3.5"),
  mobile: ICON("M6.5 2.5h7a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1zM9.5 15h1"),
  info: ICON("M10 2.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15zM10 9v5M10 6.5h.01"),
  menu: ICON("M3 6h14M3 10h14M3 14h14", 14),
  search: ICON("M9 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM13 13l3.5 3.5", 13),
  cart: ICON("M2.5 3.5h2l1.8 9h9.2l1.5-6.5H6M8 16.5h.01M14 16.5h.01", 13),
  prev: ICON("M12 5l-5 5 5 5", 14),
  next: ICON("M8 5l5 5-5 5", 14),
  play: (
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
      <path d="M7 5l8 5-8 5z" fill="currentColor" />
    </svg>
  ),
  bag: (
    <svg viewBox="0 0 64 64" width="64" height="64" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M14 22h36l-3 32H17z" />
      <path d="M24 22v-4a8 8 0 0 1 16 0v4" />
      <rect x="26" y="32" width="12" height="10" rx="2" />
    </svg>
  ),
};

const TREE: { id: NodeId; depth: number; label: string; toggle?: keyof S }[] = [
  { id: "block", depth: 0, label: "postsBlock", toggle: "enabled" },
  { id: "header", depth: 1, label: "header" },
  { id: "heading", depth: 2, label: "heading", toggle: "headingShow" },
  { id: "subheading", depth: 2, label: "subheading", toggle: "subheadingShow" },
  { id: "postList", depth: 1, label: "postList" },
  { id: "post", depth: 2, label: "post" },
  { id: "navigation", depth: 2, label: "navigation" },
];
const LABEL: Record<NodeId, string> = Object.fromEntries(TREE.map((n) => [n.id, n.label])) as Record<NodeId, string>;

export default function ProductPagePostsEditor() {
  const data = useLoaderData<typeof loader>();
  const { t, tp } = data;
  const shopify = useAppBridge();
  const navigate = useNavigate();
  const fetcher = useFetcher<typeof action>();

  const [baseline, setBaseline] = useState<ProductPageSettings>(data.settings);
  const [both, setBoth] = useState<ProductPageSettings>(data.settings);
  const [device, setDevice] = useState<Device>("desktop");
  const [selected, setSelected] = useState<NodeId | null>("block");
  const [selectMode, setSelectMode] = useState(true);
  const [upgrade, setUpgrade] = useState<UpgradePrompt>(null);
  const [collapsed, setCollapsed] = useState<Set<NodeId>>(new Set());
  const [productId, setProductId] = useState<string>(data.products[0]?.id ?? "");

  const settings = both[device];
  const dirty = useMemo(() => JSON.stringify(both) !== JSON.stringify(baseline), [both, baseline]);
  const saving = fetcher.state !== "idle";
  const product = data.products.find((p) => p.id === productId) ?? null;
  const posts = product ? product.posts : data.latest;
  const isSample = !product && data.latest.length > 0;

  const set = <K extends keyof S>(key: K, value: S[K]) =>
    setBoth((prev) => {
      const shared = (PRODUCT_PAGE_SHARED_KEYS as readonly string[]).includes(key);
      const apply = (d: Device) => (shared || d === device ? { ...prev[d], [key]: value } : prev[d]);
      return { desktop: apply("desktop"), mobile: apply("mobile") };
    });

  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data) return;
    if (fetcher.data.ok) {
      setBaseline(fetcher.data.settings);
      setBoth(fetcher.data.settings);
      shopify.toast.show(t.saved);
    } else if ("locked" in fetcher.data) {
      shopify.toast.show(tp.proSaveLocked, { isError: true });
    } else {
      shopify.toast.show(t.saveFailed, { isError: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetcher.state, fetcher.data]);

  const save = () => fetcher.submit({ intent: "save", settings: JSON.stringify(both) }, { method: "POST" });
  const discard = () => setBoth(baseline);
  const leave = () => {
    if (dirty && !window.confirm(t.unsavedLeave)) return;
    navigate("/app");
  };

  const visibleTree = TREE.filter((node, index) => {
    for (let i = index - 1, depth = node.depth; i >= 0 && depth > 0; i--) {
      if (TREE[i].depth < depth) {
        if (collapsed.has(TREE[i].id)) return false;
        depth = TREE[i].depth;
      }
    }
    return true;
  });
  const hasChildren = (id: NodeId) => {
    const i = TREE.findIndex((n) => n.id === id);
    return Boolean(TREE[i + 1] && TREE[i + 1].depth > TREE[i].depth);
  };

  const deviceNote = (
    <p className={styles.deviceNote}>
      {device === "mobile" ? ICONS.mobile : ICONS.desktop}
      {device === "mobile" ? t.editingMobile : t.editingDesktop}
    </p>
  );
  const alignOptions: ["left" | "center" | "right", string][] = [
    ["left", t.left],
    ["center", t.center],
    ["right", t.right],
  ];

  // Slider needs Basic: on Free it asks to open Billing instead.
  const sliderLocked = !canUseLayout("slider", data.plan);
  const chooseLayout = (layout: "slider" | "grid") => {
    if (layout === "slider" && sliderLocked) {
      setUpgrade({ layout: t.slider, plan: "basic" });
      return;
    }
    set("layout", layout);
  };

  const textPanel = (prefix: "heading" | "subheading") => (
    <>
      {deviceNote}
      <Section title={t.content}>
        <TextField
          label={t.content}
          value={settings[`${prefix}Text`]}
          placeholder={prefix === "heading" ? t.headingPlaceholder : t.subheadingPlaceholder}
          maxLength={TEXT_MAX}
          showCount
          onChange={(v) => set(`${prefix}Text`, v)}
        />
      </Section>
      <Section title={t.typography}>
        <SliderField
          label={t.textSize}
          value={settings[`${prefix}Size`]}
          min={prefix === "heading" ? 12 : 10}
          max={prefix === "heading" ? 40 : 28}
          onChange={(n) => set(`${prefix}Size`, n)}
        />
        <WeightField label={t.fontWeight} value={settings[`${prefix}Weight`]} t={t} onChange={(n) => set(`${prefix}Weight`, n)} />
        <span className={styles.label}>{t.textAlignment}</span>
        <Segmented value={settings[`${prefix}Align`]} options={alignOptions} onChange={(v) => set(`${prefix}Align`, v)} />
        <ColorField label={t.textColor} value={settings[`${prefix}Color`]} onChange={(v) => set(`${prefix}Color`, v)} />
      </Section>
    </>
  );

  // Arrows/dots only show when there are more posts than columns.
  const shownCount = Math.min(posts.length, settings.postsLimit);
  const navFits = settings.layout === "slider" && shownCount <= settings.cols;

  const panel = (() => {
    switch (selected) {
      case "block":
        return (
          <>
            {!settings.enabled && <p className={pageStyles.note}>{t.disabledNote}</p>}
            {deviceNote}
            <Section title={t.padding}>
              <SliderField label={t.topPadding} value={settings.paddingTop} min={0} max={80} onChange={(n) => set("paddingTop", n)} />
              <SliderField label={t.bottomPadding} value={settings.paddingBottom} min={0} max={80} onChange={(n) => set("paddingBottom", n)} />
            </Section>
            <Section title={t.background}>
              <span className={styles.label}>{t.backgroundFor}</span>
              <Segmented
                value={settings.background}
                options={[["transparent", t.transparent], ["color", t.backgroundColor]]}
                onChange={(v) => set("background", v)}
              />
              {settings.background === "color" && (
                <ColorField label={t.backgroundColor} value={settings.bgColor} onChange={(v) => set("bgColor", v)} />
              )}
            </Section>
            <Section title={t.noTaggedHeading}>
              <Segmented
                value={settings.fallback}
                options={[["hide", t.fallbackHide], ["latest", t.fallbackLatest]]}
                onChange={(v) => set("fallback", v)}
              />
            </Section>
          </>
        );
      case "header":
        return (
          <>
            {deviceNote}
            <Section title={t.gap}>
              <SliderField label={t.headerGap} value={settings.headingGap} min={0} max={60} onChange={(n) => set("headingGap", n)} />
            </Section>
          </>
        );
      case "heading":
        return textPanel("heading");
      case "subheading":
        return textPanel("subheading");
      case "postList":
        return (
          <>
            {deviceNote}
            <Section title={t.layout}>
              <span className={styles.label}>
                {t.layout}
                {sliderLocked && (
                  <>
                    {" "}
                    <span style={{ fontWeight: 400, color: "#6f6578" }}>· {t.slider}</span>{" "}
                    <PlanBadge plan="basic" label={tp.badgeBasic} />
                  </>
                )}
              </span>
              <Segmented value={settings.layout} options={[["slider", t.slider], ["grid", t.grid]]} onChange={chooseLayout} />
              {settings.layout === "slider" && sliderLocked && (
                <p className={pageStyles.note} style={{ margin: 0 }}>
                  {ICONS.info}
                  <span>
                    {interpolate(tp.lockedCurrent, { layout: t.slider, plan: tp.badgeBasic })}{" "}
                    <button type="button" className={pageStyles.linkButton} onClick={() => navigate("/app/billing")}>
                      {tp.upgradeButton}
                    </button>
                  </span>
                </p>
              )}
              <SliderField label={t.columns} value={settings.cols} min={1} max={6} unit="" onChange={(n) => set("cols", n)} />
              {settings.layout === "grid" && (
                <SliderField label={t.rows} value={settings.rows} min={1} max={4} unit="" onChange={(n) => set("rows", n)} />
              )}
              <SliderField label={t.postsLimit} value={settings.postsLimit} min={1} max={24} unit="" onChange={(n) => set("postsLimit", n)} />
            </Section>
            <Section title={t.gap}>
              <SliderField label={t.postSpacing} value={settings.postGap} min={0} max={40} onChange={(n) => set("postGap", n)} />
            </Section>
            <Section>
              <SelectField
                label={t.videoAutoplay}
                value={settings.videoPlay}
                options={[["none", t.videoNone], ["visible", t.videoVisible], ["hover", t.videoHover]]}
                onChange={(v) => set("videoPlay", v)}
              />
            </Section>
          </>
        );
      case "post":
        return (
          <>
            {deviceNote}
            <Section>
              <SelectField
                label={t.onClick}
                value={settings.onPostClick}
                options={[["popup", t.clickPopup], ["redirect", t.clickRedirect], ["none", t.clickNone]]}
                onChange={(v) => set("onPostClick", v)}
              />
              <SliderField label={t.radius} value={settings.radius} min={0} max={40} onChange={(n) => set("radius", n)} />
              <SwitchRow label={t.showCaption} checked={settings.showCaption} onChange={(v) => set("showCaption", v)} />
            </Section>
          </>
        );
      case "navigation":
        return (
          <>
            {settings.layout !== "slider" ? (
              <p className={pageStyles.note}>
                {ICONS.info}
                {t.navGridNote}
              </p>
            ) : navFits ? (
              <p className={pageStyles.note}>
                {ICONS.info}
                {t.navFitNote}
              </p>
            ) : null}
            <Section title={t.arrowsDots}>
              <div className={pageStyles.navChoices}>
                {(
                  [
                    ["both", t.navBoth],
                    ["dots", t.navDots],
                    ["arrows", t.navArrows],
                    ["none", t.navNone],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={`${pageStyles.navChoice} ${settings.sliderNav === value ? pageStyles.navChoiceActive : ""}`}
                    aria-pressed={settings.sliderNav === value}
                    onClick={() => set("sliderNav", value)}
                  >
                    <span className={pageStyles.navArt} aria-hidden="true">
                      <span className={pageStyles.navTiles}>
                        <i />
                        <i />
                        <i />
                        {(value === "both" || value === "arrows") && (
                          <>
                            <b className={pageStyles.navArtPrev}>‹</b>
                            <b className={pageStyles.navArtNext}>›</b>
                          </>
                        )}
                      </span>
                      {(value === "both" || value === "dots") && (
                        <span className={pageStyles.navArtDots}>
                          <i />
                          <i />
                          <i />
                        </span>
                      )}
                    </span>
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </Section>
            <Section>
              <SwitchRow label={t.autoSlide} checked={settings.autoSlide} onChange={(v) => set("autoSlide", v)} />
              {settings.autoSlide && (
                <SliderField
                  label={t.autoSlideSpeed}
                  value={settings.autoSlideSeconds}
                  min={2}
                  max={10}
                  unit="s"
                  onChange={(n) => set("autoSlideSeconds", n)}
                />
              )}
            </Section>
          </>
        );
      default:
        return <p className={styles.emptyPanel}>{t.selectPrompt}</p>;
    }
  })();

  const toggleFor = selected ? TREE.find((n) => n.id === selected)?.toggle : undefined;

  return (
    <div className={styles.editor}>
      <style>{popupStyles}</style>
      <style>{pageStylesInline}</style>
      <UpgradeModal
        prompt={upgrade}
        tp={tp}
        onClose={() => setUpgrade(null)}
        onUpgrade={() => {
          setUpgrade(null);
          navigate("/app/billing");
        }}
      />
      <SaveBar id="product-page-save-bar" open={dirty}>
        <button {...{ variant: "primary" }} onClick={save} disabled={saving}>
          {t.save}
        </button>
        <button onClick={discard}>{t.discard}</button>
      </SaveBar>

      <header className={styles.topBar}>
        <button type="button" className={styles.iconButton} onClick={leave} aria-label={t.back}>
          {ICONS.back}
        </button>
        <h1 className={styles.pageTitle}>{t.pageTitle}</h1>
        <div className={styles.topActions}>
          <a className={pageStyles.themeButton} href={data.addBlockUrl} target="_top" title={t.installHelp}>
            {t.addToTheme}
          </a>
          <button
            type="button"
            className={`${styles.iconButton} ${selectMode ? styles.iconButtonActive : ""}`}
            aria-pressed={selectMode}
            title={t.selectMode}
            aria-label={t.selectMode}
            onClick={() => setSelectMode((v) => !v)}
          >
            {ICONS.select}
          </button>
          <div className={styles.deviceToggle} role="tablist">
            {(["desktop", "mobile"] as const).map((d) => (
              <button key={d} type="button" role="tab" aria-selected={device === d} title={t[d]} aria-label={t[d]} className={device === d ? styles.deviceActive : undefined} onClick={() => setDevice(d)}>
                {ICONS[d]}
              </button>
            ))}
          </div>
          <button type="button" className={styles.saveButton} onClick={save} disabled={!dirty || saving}>
            {t.save}
          </button>
        </div>
      </header>
      {!data.pro && (
        <div className={styles.proBanner}>
          <PlanBadge plan="pro" label={tp.badgePro} />
          <span>{tp.proFeatureNote}</span>
          <button type="button" className={styles.saveButton} onClick={() => navigate("/app/billing")}>
            {interpolate(tp.upgradeTo, { plan: tp.badgePro })}
          </button>
        </div>
      )}

      <div className={styles.body}>
        {/* ---------- Left: product picker + element tree ---------- */}
        <aside className={styles.treePanel}>
          <h2 className={styles.panelHeading}>{t.panelHeading}</h2>
          <label className={pageStyles.productPicker}>
            {product?.imageUrl ? <img src={product.imageUrl} alt="" /> : <span className={pageStyles.productPickerThumb}>{ICONS.bag}</span>}
            <span className={pageStyles.productPickerText}>
              <span>{t.previewLabel}</span>
              <strong>{product?.title ?? t.noTaggedProducts}</strong>
            </span>
            {data.products.length > 0 && (
              <select value={productId} onChange={(e) => setProductId(e.target.value)} aria-label={t.previewLabel}>
                {data.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            )}
            <span className={pageStyles.productPickerEdit} aria-hidden="true">
              {ICON("M13.5 3.5l3 3L7 16H4v-3z")}
            </span>
          </label>
          <div className={styles.treeScroll}>
            <p className={styles.groupLabel}>{t.template}</p>
            <ul className={styles.tree}>
              {visibleTree.map((node) => {
                const off = node.toggle ? !settings[node.toggle] : false;
                const expandable = hasChildren(node.id);
                return (
                  <li key={node.id}>
                    <div
                      className={`${styles.treeRow} ${selected === node.id ? styles.treeRowActive : ""} ${off ? styles.treeRowOff : ""}`}
                      style={{ paddingLeft: 8 + node.depth * 18 }}
                    >
                      {expandable ? (
                        <button
                          type="button"
                          className={`${styles.chevron} ${collapsed.has(node.id) ? styles.chevronClosed : ""}`}
                          aria-label={t[node.label]}
                          aria-expanded={!collapsed.has(node.id)}
                          onClick={() =>
                            setCollapsed((prev) => {
                              const next = new Set(prev);
                              if (next.has(node.id)) next.delete(node.id);
                              else next.add(node.id);
                              return next;
                            })
                          }
                        >
                          {ICONS.chevron}
                        </button>
                      ) : (
                        <span className={styles.chevronSpacer} />
                      )}
                      <button type="button" className={styles.treeLabel} onClick={() => setSelected(node.id)}>
                        {ICONS[node.id]}
                        <span>{t[node.label]}</span>
                      </button>
                      {node.toggle && (
                        <button
                          type="button"
                          className={styles.eyeButton}
                          aria-label={off ? t.show : t.hide}
                          title={off ? t.show : t.hide}
                          onClick={() => set(node.toggle!, off as never)}
                        >
                          {off ? ICONS.eyeOff : ICONS.eye}
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </aside>

        {/* ---------- Middle: product page preview ---------- */}
        <section className={styles.previewPanel} aria-label="Preview">
          <ProductPagePreview
            settings={settings}
            device={device}
            posts={posts}
            product={product}
            shopName={data.shopName}
            t={t}
            selected={selected}
            selectMode={selectMode}
            onSelect={setSelected}
          />
          {isSample && <p className={styles.previewNote}>{t.samplePreview}</p>}
        </section>

        {/* ---------- Right: settings ---------- */}
        <aside className={styles.settingsPanel}>
          {selected ? (
            <>
              <div className={styles.settingsHeader}>
                {ICONS[selected]}
                <h2>{t[LABEL[selected]]}</h2>
                {toggleFor && (
                  <Switch
                    checked={Boolean(settings[toggleFor])}
                    label={settings[toggleFor] ? t.hide : t.show}
                    onChange={(v) => set(toggleFor, v as never)}
                  />
                )}
                <button type="button" className={styles.iconButton} aria-label={t.back} onClick={() => setSelected(null)}>
                  {ICONS.close}
                </button>
              </div>
              <div className={styles.settingsScroll}>{panel}</div>
            </>
          ) : (
            <p className={styles.emptyPanel}>{t.selectPrompt}</p>
          )}
        </aside>
      </div>
    </div>
  );
}

// ---------- Preview ----------

function ProductPagePreview({
  settings: s,
  device,
  posts,
  product,
  shopName,
  t,
  selected,
  selectMode,
  onSelect,
}: {
  settings: S;
  device: Device;
  posts: PreviewPost[];
  product: PreviewProduct | null;
  shopName: string;
  t: T;
  selected: NodeId | null;
  selectMode: boolean;
  onSelect: (id: NodeId) => void;
}) {
  const labels = Object.fromEntries(Object.entries(LABEL).map(([id, key]) => [id, t[key]]));
  const isSlider = s.layout === "slider";
  const limit = isSlider ? s.postsLimit : Math.min(s.postsLimit, s.cols * s.rows);
  const shown = posts.slice(0, limit);
  const visible = isSlider ? shown.slice(0, s.cols) : shown;
  const hasMore = isSlider && shown.length > s.cols;
  const pages = Math.min(10, Math.ceil(shown.length / Math.max(1, s.cols)));
  const showArrows = hasMore && (s.sliderNav === "both" || s.sliderNav === "arrows");
  const showDots = hasMore && (s.sliderNav === "both" || s.sliderNav === "dots");

  const blockStyle = {
    paddingTop: s.paddingTop,
    paddingBottom: s.paddingBottom,
    background: s.background === "color" ? s.bgColor : "transparent",
    "--pp-gap": `${s.postGap}px`,
    "--pp-cols": s.cols,
    "--pp-radius": `${s.radius}px`,
  } as CSSProperties;

  const block: ReactNode =
    posts.length === 0 ? (
      <div className={pageStyles.emptyBlock}>
        <p>{t.emptyPreview}</p>
        <Link className={pageStyles.emptyButton} to="/app/feeds">
          {t.createFeed}
        </Link>
      </div>
    ) : (
      <Pick id="block" className={`${pageStyles.block} ${!s.enabled ? pageStyles.blockOff : ""}`} style={blockStyle}>
        {(s.headingShow || (s.subheadingShow && s.subheadingText)) && (
          <Pick id="header" className={pageStyles.blockHeader} style={{ marginBottom: s.headingGap }}>
            {s.headingShow && (
              <Pick id="heading">
                <h3
                  className={pageStyles.heading}
                  style={{ fontSize: s.headingSize, fontWeight: s.headingWeight, color: s.headingColor, textAlign: s.headingAlign }}
                >
                  {s.headingText || t.headingPlaceholder}
                </h3>
              </Pick>
            )}
            {s.subheadingShow && (
              <Pick id="subheading">
                <p
                  className={pageStyles.subheading}
                  style={{ fontSize: s.subheadingSize, fontWeight: s.subheadingWeight, color: s.subheadingColor, textAlign: s.subheadingAlign }}
                >
                  {s.subheadingText || t.subheadingPlaceholder}
                </p>
              </Pick>
            )}
          </Pick>
        )}
        <Pick id="postList" className={pageStyles.postListWrap}>
          <div className={pageStyles.postList}>
            {visible.map((post, index) => (
              <Pick key={index} id="post" label={index === 0} className={pageStyles.post}>
                <span className={pageStyles.postMedia}>
                  {post.thumb ? <img src={post.thumb} alt="" /> : <span className={pageStyles.postEmpty} />}
                  {post.isVideo && <span className={pageStyles.playBadge}>{ICONS.play}</span>}
                </span>
                {s.showCaption && post.caption && <span className={pageStyles.caption}>{post.caption}</span>}
              </Pick>
            ))}
          </div>
          {showArrows && (
            <Pick id="navigation" label={false} as="span" className={pageStyles.arrows}>
              <span className={pageStyles.arrow}>{ICONS.prev}</span>
              <span className={pageStyles.arrow}>{ICONS.next}</span>
            </Pick>
          )}
        </Pick>
        {showDots && (
          <Pick id="navigation" className={pageStyles.dots}>
            {Array.from({ length: pages }, (_, i) => (
              <i key={i} className={i === 0 ? pageStyles.dotActive : undefined} />
            ))}
          </Pick>
        )}
      </Pick>
    );

  return (
    <PickContext.Provider value={{ selected, selectMode, onSelect: onSelect as (id: string) => void, labels }}>
      <div className={`${styles.browser} ${device === "mobile" ? styles.browserMobile : ""}`}>
        <div className={styles.browserBar} aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
        <div className={pageStyles.store}>
          <div className={pageStyles.storeHeader}>
            {ICONS.menu}
            <strong>{shopName}</strong>
            <span>
              {ICONS.search}
              {ICONS.cart}
            </span>
          </div>
          <div className={`${pageStyles.productArea} ${device === "mobile" ? pageStyles.productAreaMobile : ""}`}>
            <div className={pageStyles.gallery}>
              <div className={pageStyles.mainImage}>
                {product?.imageUrl ? <img src={product.imageUrl} alt="" /> : ICONS.bag}
              </div>
              <div className={pageStyles.thumbs}>
                <i />
                <i />
                <i />
              </div>
            </div>
            <div className={pageStyles.info}>
              {product ? <p className={pageStyles.productTitle}>{product.title}</p> : <span className={pageStyles.line} style={{ width: "100%" }} />}
              <span className={pageStyles.line} style={{ width: "80%" }} />
              <span className={pageStyles.line} style={{ width: "30%", height: 10 }} />
              <span className={pageStyles.cartBar}>{t.addToCart}</span>
              {block}
            </div>
          </div>
        </div>
      </div>
    </PickContext.Provider>
  );
}
