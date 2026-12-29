import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { useFetcher, useLoaderData, useNavigate } from "react-router";
import { SaveBar, useAppBridge } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { getDictionary, resolveLocale } from "../i18n/resolve.server";
import { resolveMediaUrl } from "../uploads.server";
import { getPreviewImages } from "../feed.server";
import { getPopupSettings, savePopupSettings } from "../popup-settings.server";
import {
  POPUP_SHARED_KEYS,
  defaultPopupSettings,
  type PopupDeviceSettings,
  type PopupSettings,
} from "../popup-settings";
import {
  CheckField,
  ColorField,
  ICON,
  Pick,
  PickContext,
  Section,
  Segmented,
  SliderField,
  Switch,
  TextField,
  WeightField,
} from "../components/EditorControls";
import PlanBadge from "../components/PlanBadge";
import { getCachedPlanHandle } from "../plan-limits.server";
import { canUseProFeatures, canUseReviews } from "../plans";
import { getChannelSettings } from "../channels.server";
import { interpolate } from "../i18n/format";
import styles from "../styles/product-popup.module.css";
import popupStyles from "../styles/product-popup.module.css?inline";

// "Product tagging posts": style the storefront popup's product list, cards,
// buttons and the add-to-cart options popup, separately for desktop/mobile.

type SampleProduct = { title: string; price: string; currencyCode: string; imageUrl: string | null };

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;
  const locale = await resolveLocale(shop, request);

  const [saved, account, latestTag, fallbackImages] = await Promise.all([
    getPopupSettings(shop),
    prisma.instagramAccount.findUnique({
      where: { shop },
      select: { username: true, profilePictureUrl: true },
    }),
    prisma.productTag.findFirst({
      where: { shop, kind: "product" },
      orderBy: { createdAt: "desc" },
      select: { postKey: true },
    }),
    getPreviewImages(shop, 2),
  ]);

  // Preview the most recently tagged post with its real products.
  let products: SampleProduct[] = [];
  let postImage: string | null = null;
  let caption: string | null = null;
  let likeCount: number | null = null;
  let commentsCount: number | null = null;
  if (latestTag) {
    const tags = await prisma.productTag.findMany({
      where: { shop, postKey: latestTag.postKey, kind: "product" },
      orderBy: { position: "asc" },
      take: 4,
      select: { title: true, price: true, currencyCode: true, imageUrl: true },
    });
    products = tags.map((tag) => ({
      ...tag,
      imageUrl: tag.imageUrl ? resolveMediaUrl(tag.imageUrl) : null,
    }));
    if (latestTag.postKey.startsWith("custom-")) {
      const item = await prisma.customMedia.findFirst({
        where: { shop, id: latestTag.postKey.slice("custom-".length) },
        select: { mediaType: true, url: true, caption: true },
      });
      if (item && item.mediaType !== "video") postImage = resolveMediaUrl(item.url);
      caption = item?.caption ?? null;
    } else {
      const post = await prisma.instagramPost.findFirst({
        where: { shop, id: latestTag.postKey },
        select: {
          mediaType: true,
          mediaUrl: true,
          thumbnailUrl: true,
          caption: true,
          likeCount: true,
          commentsCount: true,
        },
      });
      if (post) {
        postImage = post.thumbnailUrl
          ? resolveMediaUrl(post.thumbnailUrl)
          : post.mediaType === "VIDEO"
            ? null
            : resolveMediaUrl(post.mediaUrl);
        caption = post.caption;
        likeCount = post.likeCount;
        commentsCount = post.commentsCount;
      }
    }
  }

  const [plan, { reviewsEnabled }] = await Promise.all([getCachedPlanHandle(shop), getChannelSettings(shop)]);
  return {
    settings: saved ?? defaultPopupSettings(),
    preview: {
      isSample: products.length === 0,
      products,
      postImage: postImage ?? fallbackImages[0] ?? null,
      caption,
      likeCount,
      commentsCount,
      username: account?.username ?? null,
      avatar: account?.profilePictureUrl ? resolveMediaUrl(account.profilePictureUrl) : null,
    },
    t: getDictionary(locale, "popup"),
    tp: getDictionary(locale, "plans"),
    pro: canUseProFeatures(plan),
    // Settings > Reviews on: the preview shows sample star ratings.
    showReviews: reviewsEnabled && canUseReviews(plan),
    locale,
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
    const settings = await savePopupSettings(session.shop, JSON.parse(String(form.get("settings") ?? "{}")));
    return { ok: true as const, settings };
  } catch (error) {
    console.error("[popup-settings] save failed:", error);
    return { ok: false as const };
  }
};

// ---------------------------------------------------------------------------

type NodeId = "list" | "title" | "card" | "name" | "price" | "cart" | "cartPopup";
type Device = "desktop" | "mobile";
type T = Record<string, string>;

const ICONS = {
  back: ICON("M8 5 3 10l5 5M3.5 10H13a4 4 0 0 1 4 4v1"),
  list: ICON("M7 5h10M7 10h10M7 15h10M3 5h.01M3 10h.01M3 15h.01"),
  title: ICON("M4 5h12M10 5v11"),
  card: ICON("M3 9.5V4a1 1 0 0 1 1-1h5.5l7.5 7.5-6.5 6.5L3 9.5zM7 7h.01"),
  name: ICON("M3 15 6.5 5 10 15M4.3 12h4.4M12 9h5M12 12.5h5M12 16h3"),
  price: ICON("M10 2.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15zM12.2 7.6c-.4-.8-1.3-1.2-2.2-1.2-1.3 0-2.2.7-2.2 1.7 0 2.4 4.6 1.3 4.6 3.8 0 1-1 1.8-2.4 1.8-1 0-1.9-.5-2.3-1.3M10 5v1.4M10 13.6V15"),
  cart: ICON("M2.5 3.5h2l1.8 9h9.2l1.5-6.5H6M8 16.5h.01M14 16.5h.01"),
  chevron: ICON("m6 8 4 4 4-4", 14),
  eye: ICON("M1.5 10S4.5 4 10 4s8.5 6 8.5 6-3 6-8.5 6S1.5 10 1.5 10zM10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"),
  eyeOff: ICON("M3 3l14 14M8.6 8.6a2 2 0 0 0 2.8 2.8M6.2 6.3C3.4 7.8 1.5 10 1.5 10s3 6 8.5 6c1.5 0 2.8-.4 3.9-1M10 4c5.5 0 8.5 6 8.5 6s-.7 1.4-2 2.8"),
  close: ICON("M5 5l10 10M15 5L5 15"),
  select: ICON("M3 7V4a1 1 0 0 1 1-1h3M13 3h3a1 1 0 0 1 1 1v3M3 13v3a1 1 0 0 0 1 1h3M9 9l7 3-3 1-1 3-3-7z"),
  desktop: ICON("M3 4h14v9H3zM7 16.5h6M10 13v3.5"),
  mobile: ICON("M6.5 2.5h7a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1zM9.5 15h1"),
  heart: ICON("M10 16.5S3 12.4 3 7.6A3.6 3.6 0 0 1 10 6a3.6 3.6 0 0 1 7 1.6c0 4.8-7 8.9-7 8.9z", 12),
  comment: ICON("M3.5 15.5 4.6 12A6.5 6.5 0 1 1 7 15l-3.5.5z", 12),
  star: ICON("M10 2.5l2.3 4.7 5.2.7-3.8 3.7.9 5.1L10 14.3l-4.6 2.4.9-5.1-3.8-3.7 5.2-.7z", 14),
  heartOutline: ICON("M10 16.5S3 12.4 3 7.6A3.6 3.6 0 0 1 10 6a3.6 3.6 0 0 1 7 1.6c0 4.8-7 8.9-7 8.9z", 14),
  quote: ICON("M4 3.5h12v10H8l-4 3v-13zM7 7.5h6M7 10h4", 14),
  ruler: ICON("M3 13 13 3l4 4L7 17zM6 10l1.5 1.5M8.5 7.5 10 9M11 5l1.5 1.5", 14),
};

// The editor tree. `toggle` is the setting the row's eye button switches.
const TREE: { id: NodeId; depth: number; icon: ReactNode; label: string; toggle?: keyof PopupDeviceSettings }[] = [
  { id: "list", depth: 0, icon: ICONS.list, label: "productList" },
  { id: "title", depth: 1, icon: ICONS.title, label: "featuredTitle", toggle: "titleShow" },
  { id: "card", depth: 1, icon: ICONS.card, label: "productCard" },
  { id: "name", depth: 2, icon: ICONS.name, label: "productName" },
  { id: "price", depth: 2, icon: ICONS.price, label: "price", toggle: "priceShow" },
  { id: "cart", depth: 2, icon: ICONS.cart, label: "addToCart", toggle: "cartShow" },
  { id: "cartPopup", depth: 3, icon: ICONS.cart, label: "addToCartPopup", toggle: "cartPopup" },
];
const NODE_LABEL: Record<NodeId, string> = {
  list: "productList",
  title: "featuredTitle",
  card: "productCard",
  name: "productName",
  price: "price",
  cart: "addToCart",
  cartPopup: "addToCartPopup",
};

const PICK_LABELS = (t: T) =>
  Object.fromEntries(Object.entries(NODE_LABEL).map(([id, key]) => [id, t[key]]));

function formatMoney(amount: string, currencyCode: string, locale: string) {
  const value = Number(amount);
  if (!Number.isFinite(value)) return amount;
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency: currencyCode || "USD" }).format(value);
  } catch {
    return `${currencyCode} ${value.toFixed(2)}`;
  }
}

// ---------- Page ----------

export default function ProductTaggingEditor() {
  const data = useLoaderData<typeof loader>();
  const { t, tp, preview, locale, showReviews } = data;
  const shopify = useAppBridge();
  const navigate = useNavigate();
  const fetcher = useFetcher<typeof action>();

  const [baseline, setBaseline] = useState<PopupSettings>(data.settings);
  const [both, setBoth] = useState<PopupSettings>(data.settings);
  const [device, setDevice] = useState<Device>("desktop");
  const [selected, setSelected] = useState<NodeId | null>("title");
  const [selectMode, setSelectMode] = useState(true);
  const [collapsed, setCollapsed] = useState<Set<NodeId>>(new Set());

  const settings = both[device];
  const dirty = useMemo(() => JSON.stringify(both) !== JSON.stringify(baseline), [both, baseline]);
  const saving = fetcher.state !== "idle";

  // Shared keys change on both devices; style keys only on the one being edited.
  const set = <K extends keyof PopupDeviceSettings>(key: K, value: PopupDeviceSettings[K]) =>
    setBoth((prev) => {
      const shared = (POPUP_SHARED_KEYS as readonly string[]).includes(key);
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

  // Rows hidden under a collapsed parent.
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
    return TREE[i + 1] && TREE[i + 1].depth > TREE[i].depth;
  };

  const deviceNote = (
    <p className={styles.deviceNote}>
      {device === "mobile" ? ICONS.mobile : ICONS.desktop}
      {device === "mobile" ? t.editingMobile : t.editingDesktop}
    </p>
  );

  const typography = (prefix: "title" | "name" | "price" | "cart" | "popup", max = 28) => (
    <Section title={t.typography}>
      <SliderField label={t.textSize} value={settings[`${prefix}Size`]} min={10} max={max} onChange={(n) => set(`${prefix}Size`, n)} />
      <WeightField label={t.fontWeight} value={settings[`${prefix}Weight`]} t={t} onChange={(n) => set(`${prefix}Weight`, n)} />
      {(prefix === "cart" || prefix === "popup") && (
        <SliderField
          label={t.borderRadius}
          value={settings[`${prefix}Radius`]}
          min={0}
          max={prefix === "cart" ? 16 : 24}
          onChange={(n) => set(`${prefix}Radius`, n)}
        />
      )}
      {prefix !== "cart" && prefix !== "popup" && (
        <ColorField label={t.textColor} value={settings[`${prefix}Color`]} onChange={(v) => set(`${prefix}Color`, v)} />
      )}
    </Section>
  );

  const buttonColors = (prefix: "cart" | "popup") => (
    <Section title={t.color}>
      <ColorField label={t.textColor} value={settings[`${prefix}Color`]} onChange={(v) => set(`${prefix}Color`, v)} />
      <ColorField label={t.background} value={settings[`${prefix}Bg`]} onChange={(v) => set(`${prefix}Bg`, v)} />
      <ColorField label={t.backgroundHover} value={settings[`${prefix}Hover`]} onChange={(v) => set(`${prefix}Hover`, v)} />
    </Section>
  );

  const toggleFor = selected ? TREE.find((n) => n.id === selected)?.toggle : undefined;

  const panel = (() => {
    switch (selected) {
      case "list":
        return (
          <Section title={t.cardLayout}>
            <Segmented value={settings.layout} options={[["list", t.layoutList], ["grid", t.layoutGrid]]} onChange={(v) => set("layout", v)} />
            <p className={styles.help}>{t.layoutHelp}</p>
          </Section>
        );
      case "title":
        return (
          <>
            <Section title={t.content}>
              <TextField label={t.content} value={settings.titleText} placeholder={t.titlePlaceholder} onChange={(v) => set("titleText", v)} />
              <CheckField label={t.showCount} checked={settings.titleCount} onChange={(v) => set("titleCount", v)} />
            </Section>
            {deviceNote}
            {typography("title")}
          </>
        );
      case "card":
        return (
          <>
            <Section title={t.display}>
              <CheckField label={t.showView} checked={settings.viewShow} onChange={(v) => set("viewShow", v)} />
            </Section>
            {deviceNote}
            <Section title={t.color}>
              <ColorField label={t.background} value={settings.cardBg} onChange={(v) => set("cardBg", v)} />
              <ColorField label={t.borderColor} value={settings.cardBorder} onChange={(v) => set("cardBorder", v)} />
              <SliderField label={t.borderRadius} value={settings.cardRadius} min={0} max={24} onChange={(n) => set("cardRadius", n)} />
            </Section>
          </>
        );
      case "name":
        return (
          <>
            {deviceNote}
            {typography("name")}
          </>
        );
      case "price":
        return (
          <>
            <Section title={t.display}>
              <span className={styles.label}>{t.priceDisplay}</span>
              <Segmented value={settings.priceDisplay} options={[["price", t.priceOnly], ["compare", t.compareAt]]} onChange={(v) => set("priceDisplay", v)} />
              <p className={styles.help}>{t.compareHelp}</p>
            </Section>
            {deviceNote}
            {typography("price")}
          </>
        );
      case "cart":
        return (
          <>
            <Section title={t.content}>
              <TextField label={t.buttonText} value={settings.cartText} placeholder={t.addToCart} onChange={(v) => set("cartText", v)} />
            </Section>
            {deviceNote}
            {typography("cart", 24)}
            {buttonColors("cart")}
          </>
        );
      case "cartPopup":
        return (
          <>
            <Section title={t.content}>
              <p className={styles.help} style={{ marginTop: 0 }}>{t.cartPopupHelp}</p>
              <TextField label={t.buttonText} value={settings.cartPopupText} placeholder={t.addToCart} onChange={(v) => set("cartPopupText", v)} />
            </Section>
            {deviceNote}
            {typography("popup", 24)}
            {buttonColors("popup")}
          </>
        );
      default:
        return <p className={styles.emptyPanel}>{t.selectPrompt}</p>;
    }
  })();

  return (
    <div className={styles.editor}>
      <style>{popupStyles}</style>
      <SaveBar id="popup-editor-save-bar" open={dirty}>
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
        {/* ---------- Left: element tree ---------- */}
        <aside className={styles.treePanel}>
          <h2 className={styles.panelHeading}>{t.panelHeading}</h2>
          <div className={styles.treeScroll}>
            <p className={styles.groupLabel}>{t.popupContent}</p>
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
                        {node.icon}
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

            <div className={styles.groupHeader}>
              <p className={styles.groupLabel}>{t.integrations}</p>
              <span className={styles.soonBadge}>{t.comingSoon}</span>
            </div>
            <ul className={styles.tree}>
              {([
                [ICONS.star, t.reviews],
                [ICONS.heartOutline, t.wishlist],
                [ICONS.quote, t.quote],
                [ICONS.ruler, t.sizeChart],
              ] as const).map(([icon, label]) => (
                <li key={label}>
                  <div className={`${styles.treeRow} ${styles.treeRowDisabled}`} title={t.comingSoon}>
                    <span className={styles.chevronSpacer} />
                    <span className={styles.treeLabel}>
                      {icon}
                      <span>{label}</span>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </aside>

        {/* ---------- Middle: live preview ---------- */}
        <section className={styles.previewPanel} aria-label="Preview">
          <PopupPreview
            settings={settings}
            device={device}
            preview={preview}
            showReviews={showReviews}
            t={t}
            locale={locale}
            selected={selected}
            selectMode={selectMode}
            onSelect={setSelected}
          />
          <p className={styles.previewNote}>{preview.isSample ? t.previewSampleNote : t.previewNote}</p>
        </section>

        {/* ---------- Right: settings for the selected element ---------- */}
        <aside className={styles.settingsPanel}>
          {selected ? (
            <>
              <div className={styles.settingsHeader}>
                {TREE.find((n) => n.id === selected)?.icon}
                <h2>{t[NODE_LABEL[selected]]}</h2>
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

// Popup preview: sample star ratings ([rating, count]) when Show reviews is on.
const SAMPLE_RATINGS: [number, number][] = [
  [4.6, 128],
  [4.8, 54],
];

type PreviewData = ReturnType<typeof useLoaderData<typeof loader>>["preview"];

function PopupPreview({
  settings: s,
  device,
  preview,
  showReviews,
  t,
  locale,
  selected,
  selectMode,
  onSelect,
}: {
  settings: PopupDeviceSettings;
  device: Device;
  preview: PreviewData;
  showReviews: boolean;
  t: T;
  locale: string;
  selected: NodeId | null;
  selectMode: boolean;
  onSelect: (id: NodeId) => void;
}) {
  const products: SampleProduct[] = preview.isSample
    ? [
        { title: t.sampleProduct1, price: "68.00", currencyCode: "USD", imageUrl: null },
        { title: t.sampleProduct2, price: "29.00", currencyCode: "USD", imageUrl: null },
      ]
    : preview.products;

  const vars = {
    "--p-title-size": `${s.titleSize}px`,
    "--p-title-weight": s.titleWeight,
    "--p-title-color": s.titleColor,
    "--p-card-bg": s.cardBg,
    "--p-card-border": s.cardBorder,
    "--p-card-radius": `${s.cardRadius}px`,
    "--p-name-size": `${s.nameSize}px`,
    "--p-name-weight": s.nameWeight,
    "--p-name-color": s.nameColor,
    "--p-price-size": `${s.priceSize}px`,
    "--p-price-weight": s.priceWeight,
    "--p-price-color": s.priceColor,
    "--p-cart-size": `${s.cartSize}px`,
    "--p-cart-weight": s.cartWeight,
    "--p-cart-radius": `${s.cartRadius}px`,
    "--p-cart-color": s.cartColor,
    "--p-cart-bg": s.cartBg,
    "--p-cart-hover": s.cartHover,
    "--p-popup-size": `${s.popupSize}px`,
    "--p-popup-weight": s.popupWeight,
    "--p-popup-radius": `${s.popupRadius}px`,
    "--p-popup-color": s.popupColor,
    "--p-popup-bg": s.popupBg,
    "--p-popup-hover": s.popupHover,
  } as CSSProperties;

  const cartLabel = s.cartText || t.addToCart;
  const showCartPopup = selected === "cartPopup";
  const first = products[0];

  const photo = (url: string | null, className: string) =>
    url ? <img className={className} src={url} alt="" /> : <span className={`${className} ${styles.pvPhotoEmpty}`} />;

  const priceNode = (p: SampleProduct, index: number) => (
    <Pick id="price" label={index === 0}>
      <p className={styles.pvPrice}>
        {formatMoney(p.price, p.currencyCode, locale)}
        {s.priceDisplay === "compare" && (
          <s className={styles.pvCompare}>{formatMoney(String(Number(p.price) * 1.3), p.currencyCode, locale)}</s>
        )}
      </p>
    </Pick>
  );

  return (
    <PickContext.Provider value={{ selected, selectMode, onSelect: onSelect as (id: string) => void, labels: PICK_LABELS(t) }}>
    <div className={`${styles.browser} ${device === "mobile" ? styles.browserMobile : ""}`}>
      <div className={styles.browserBar} aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <div className={styles.pvOverlay} style={vars}>
        <div className={`${styles.pvModal} ${device === "mobile" ? styles.pvModalMobile : ""}`}>
          <div className={styles.pvMedia}>
            {preview.postImage ? <img src={preview.postImage} alt="" /> : <span className={styles.pvPhotoEmpty} />}
          </div>
          <div className={styles.pvSide}>
            <div className={styles.pvHeader}>
              {preview.avatar ? <img className={styles.pvAvatar} src={preview.avatar} alt="" /> : <span className={styles.pvAvatar} />}
              <strong>{preview.username ? `@${preview.username}` : "Instagram"}</strong>
            </div>
            <div className={styles.pvBody}>
              {(preview.likeCount != null || preview.commentsCount != null) && (
                <p className={styles.pvStats}>
                  {preview.likeCount != null && (
                    <span>
                      {ICONS.heart} {preview.likeCount.toLocaleString(locale)}
                    </span>
                  )}
                  {preview.commentsCount != null && (
                    <span>
                      {ICONS.comment} {preview.commentsCount.toLocaleString(locale)}
                    </span>
                  )}
                </p>
              )}
              <p className={styles.pvCaption}>{preview.caption || t.sampleCaption}</p>

              <Pick id="list" className={styles.pvList}>
                {s.titleShow ? (
                  <Pick id="title">
                    <p className={styles.pvTitle}>
                      <span>{s.titleText || t.titlePlaceholder}</span>
                      {s.titleCount && <span className={styles.pvCount}>{products.length}</span>}
                    </p>
                  </Pick>
                ) : null}
                <div className={s.layout === "grid" ? styles.pvGrid : styles.pvRows}>
                  {products.map((p, index) => (
                    <Pick key={index} id="card" label={index === 0} className={styles.pvCard}>
                      {photo(p.imageUrl, styles.pvThumb)}
                      <div className={styles.pvInfo}>
                        <Pick id="name" label={index === 0}>
                          <p className={styles.pvName}>{p.title}</p>
                        </Pick>
                        {showReviews && (
                          // Sample rating (the storefront shows the real one).
                          <p className={styles.pvRating} aria-hidden="true">
                            <span className={styles.pvStars}>
                              ★★★★★<span style={{ width: `${(SAMPLE_RATINGS[index % 2][0] / 5) * 100}%` }}>★★★★★</span>
                            </span>
                            {SAMPLE_RATINGS[index % 2][0].toFixed(1)} ({SAMPLE_RATINGS[index % 2][1]})
                          </p>
                        )}
                        {s.priceShow && priceNode(p, index)}
                        {(s.cartShow || s.viewShow) && (
                          <div className={styles.pvActions}>
                            {s.cartShow && (
                              <Pick id="cart" label={index === 0} as="span">
                                <span className={styles.pvCartButton}>{cartLabel}</span>
                              </Pick>
                            )}
                            {s.viewShow && <span className={styles.pvViewButton}>{t.view}</span>}
                          </div>
                        )}
                      </div>
                    </Pick>
                  ))}
                </div>
              </Pick>
            </div>
          </div>

          {/* Add to cart popup: shown while its row is selected. */}
          {showCartPopup && first && (
            <div className={styles.pvCartPopup}>
              <div className={styles.pvCartPopupMedia}>{photo(first.imageUrl, styles.pvCartPopupImage)}</div>
              <div className={styles.pvCartPopupInfo}>
                <p className={styles.pvCartPopupTitle}>{first.title}</p>
                <p className={styles.pvCartPopupPrice}>{formatMoney(first.price, first.currencyCode, locale)}</p>
                <span className={styles.pvFieldLabel}>{t.size}</span>
                <span className={styles.pvSelect}>S {ICONS.chevron}</span>
                <span className={styles.pvFieldLabel}>{t.quantity}</span>
                <span className={styles.pvQty}>1</span>
                <Pick id="cartPopup">
                  <span className={styles.pvPopupButton}>{s.cartPopupText || t.addToCart}</span>
                </Pick>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
    </PickContext.Provider>
  );
}
