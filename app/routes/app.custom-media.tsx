import { useEffect, useRef, useState } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { useFetcher, useLoaderData, useNavigate } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";
import {
  addCustomMedia,
  deleteCustomMedia,
  getCustomMedia,
  reorderCustomMedia,
  setCustomMediaHidden,
  setCustomMediaPinned,
  updateCustomMediaCaption,
} from "../custom-media.server";
import { saveUploadedFile, resolveMediaUrl } from "../uploads.server";
import { getYouTubeThumbnailUrl } from "../youtube";
import { getCachedPlanHandle } from "../plan-limits.server";
import {
  addCollectionTag,
  addProductTag,
  canUseProductTagging,
  getProductTagsForPosts,
  removeProductTag,
  type CollectionSearchResult,
  type ProductSearchResult,
} from "../product-tags.server";
import { resolveLocale, getDictionary } from "../i18n/resolve.server";
import { interpolate } from "../i18n/format";
import type { ProductTaggerDictionary } from "../components/ProductTagger";
import PageFooter from "../components/PageFooter";
import ProductTagger from "../components/ProductTagger";
import { getFeed, getMediaGallery } from "../feed.server";
import { normalizeMediaSource } from "../media-source";
import prisma from "../db.server";
import styles from "../styles/custom-media.module.css";
import mediaStyles from "../styles/custom-media.module.css?inline";

function customMediaPostKey(id: string) {
  return `custom-${id}`;
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const media = await getCustomMedia(session.shop);
  const planHandle = await getCachedPlanHandle(session.shop);
  const canTagProducts = canUseProductTagging(planHandle);

  const tagsByPostKey = await getProductTagsForPosts(
    session.shop,
    media.map((item) => customMediaPostKey(item.id)),
  );

  const locale = await resolveLocale(session.shop, request);
  const t = getDictionary(locale, "customMedia");
  const tc = getDictionary(locale, "common");
  const tProduct = getDictionary<ProductTaggerDictionary>(locale, "productTagger");
  // "Show in your storefront" note: only when the shop has both kinds.
  const [feed, instagramCount, gallery] = await Promise.all([
    getFeed(session.shop),
    prisma.instagramPost.count({ where: { shop: session.shop, hidden: false } }),
    getMediaGallery(session.shop),
  ]);

  return {
    t,
    tc,
    tProduct,
    canTagProducts,
    mediaSource: normalizeMediaSource(feed?.mediaSource),
    hasInstagramPosts: instagramCount > 0,
    // The Media gallery's Feed ID (once created in the Gallery editor).
    galleryId: gallery?.id ?? null,
    media: media.map((item) => ({
      ...item,
      url: resolveMediaUrl(item.url),
      youtubeThumbnailUrl:
        item.mediaType === "video" ? getYouTubeThumbnailUrl(item.url) : null,
      productTags: tagsByPostKey.get(customMediaPostKey(item.id)) ?? [],
    })),
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const formData = await request.formData();
  const intent = formData.get("intent");
  const locale = await resolveLocale(session.shop, request);
  const t = getDictionary(locale, "customMedia");

  if (intent === "add") {
    const url = String(formData.get("url") ?? "").trim();
    const mediaType = String(formData.get("mediaType") ?? "image");

    if (!url) {
      return { error: t.errorEnterUrl };
    }

    await addCustomMedia(session.shop, { mediaType, url });
    return { added: true };
  }

  if (intent === "upload") {
    const files = formData
      .getAll("file")
      .filter((f): f is File => f instanceof File && f.size > 0);

    if (files.length === 0) {
      return { error: t.errorChooseFile };
    }

    for (const file of files.slice(0, 10)) {
      const mediaType = file.type.startsWith("video/") ? "video" : "image";
      const { url } = await saveUploadedFile(file);
      await addCustomMedia(session.shop, { mediaType, url });
    }
    return { added: true, count: files.length };
  }

  if (intent === "delete") {
    const id = String(formData.get("id"));
    await deleteCustomMedia(session.shop, id);
    return { deleted: true };
  }

  if (intent === "pin") {
    const id = String(formData.get("id"));
    const pinned = formData.get("pinned") === "true";
    await setCustomMediaPinned(session.shop, id, pinned);
    return { updated: true };
  }

  if (intent === "hide") {
    const id = String(formData.get("id"));
    const hidden = formData.get("hidden") === "true";
    await setCustomMediaHidden(session.shop, id, hidden);
    return { updated: true };
  }

  if (intent === "caption") {
    const id = String(formData.get("id"));
    const caption = String(formData.get("caption") ?? "");
    await updateCustomMediaCaption(session.shop, id, caption);
    return { updated: true };
  }

  if (intent === "reorder") {
    const order = String(formData.get("order") ?? "")
      .split(",")
      .filter(Boolean);
    await reorderCustomMedia(session.shop, order);
    return { updated: true };
  }

  if (intent === "tagProduct") {
    const planHandle = await getCachedPlanHandle(session.shop);
    if (!canUseProductTagging(planHandle)) {
      return { error: t.errorProductPlanRequired };
    }

    const id = String(formData.get("id"));
    await addProductTag(session.shop, customMediaPostKey(id), {
      id: String(formData.get("productId")),
      handle: String(formData.get("productHandle")),
      title: String(formData.get("productTitle")),
      price: String(formData.get("productPrice")),
      currencyCode: String(formData.get("productCurrencyCode")),
      imageUrl: formData.get("productImageUrl")
        ? String(formData.get("productImageUrl"))
        : null,
      variantId: String(formData.get("productVariantId")),
    });
    return { tagged: true };
  }

  if (intent === "tagCollection") {
    const planHandle = await getCachedPlanHandle(session.shop);
    if (!canUseProductTagging(planHandle)) {
      return { error: t.errorProductPlanRequired };
    }

    const id = String(formData.get("id"));
    await addCollectionTag(session.shop, customMediaPostKey(id), {
      id: String(formData.get("collectionId")),
      handle: String(formData.get("collectionHandle")),
      title: String(formData.get("collectionTitle")),
      imageUrl: formData.get("collectionImageUrl")
        ? String(formData.get("collectionImageUrl"))
        : null,
    });
    return { tagged: true };
  }

  if (intent === "untagProduct") {
    const tagId = String(formData.get("tagId"));
    await removeProductTag(session.shop, tagId);
    return { tagged: true };
  }

  throw new Response("Unknown intent", { status: 400 });
};

type MediaGlyphName =
  | "upload"
  | "link"
  | "image"
  | "video"
  | "youtube"
  | "star"
  | "eye"
  | "hide"
  | "trash"
  | "grip"
  | "plus"
  | "edit";

function MediaGlyph({
  name,
  size = 20,
  filled = false,
}: {
  name: MediaGlyphName;
  size?: number;
  filled?: boolean;
}) {
  const paths: Record<MediaGlyphName, string> = {
    upload: "M12 16V3m-4 4 4-4 4 4M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3",
    link: "m10 13 4-4m-6 6-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m2 3 1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0",
    image:
      "M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Zm-3 13 5-5 5 5 3-3 5 5M9 8h.01",
    video:
      "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm5 4 6 4-6 4V8Z",
    youtube:
      "M6 5h12a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V9a4 4 0 0 1 4-4Zm4 4 5 3-5 3V9Z",
    star: "m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z",
    eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Zm10-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
    hide: "m3 3 18 18M10.6 5.1 12 5c6.5 0 10 7 10 7a20 20 0 0 1-3 3.8M6.2 6.2A20 20 0 0 0 2 12s3.5 7 10 7a11 11 0 0 0 5.8-1.8M9.9 9.9a3 3 0 0 0 4.2 4.2",
    trash: "M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
    grip: "M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01",
    plus: "M12 5v14M5 12h14",
    edit: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z",
  };
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={name === "grip" ? 3 : 1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}

export default function CustomMedia() {
  const { media, canTagProducts, t, tc, tProduct, mediaSource, hasInstagramPosts, galleryId } =
    useLoaderData<typeof loader>();
  const navigate = useNavigate();
  const fetcher = useFetcher<typeof action>();
  const uploadFetcher = useFetcher<typeof action>();
  const itemFetcher = useFetcher<typeof action>();
  const shopify = useAppBridge();
  const formRef = useRef<HTMLFormElement>(null);
  const uploadFormRef = useRef<HTMLFormElement>(null);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(
    null,
  );
  const [selectedFileCount, setSelectedFileCount] = useState(0);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewIsVideo, setPreviewIsVideo] = useState(false);
  const [orderedMedia, setOrderedMedia] = useState(media);
  const dragIdRef = useRef<string | null>(null);
  const [editingCaption, setEditingCaption] = useState<{
    id: string;
    caption: string;
  } | null>(null);
  const [taggingId, setTaggingId] = useState<string | null>(null);

  useEffect(() => {
    setOrderedMedia(media);
  }, [media]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    if (fetcher.data?.added) {
      shopify.toast.show(t.toastAdded);
      formRef.current?.reset();
    }
    if (fetcher.data?.error) {
      shopify.toast.show(fetcher.data.error, { isError: true });
    }
  }, [fetcher.data, shopify, t.toastAdded]);

  useEffect(() => {
    if (uploadFetcher.data?.added) {
      const count = "count" in uploadFetcher.data ? uploadFetcher.data.count : 1;
      shopify.toast.show(
        count && count > 1
          ? interpolate(t.toastFilesUploaded, { count })
          : t.toastUploaded,
      );
      uploadFormRef.current?.reset();
      setSelectedFileName(null);
      setSelectedFileCount(0);
      setPreviewUrl(null);
    }
    if (uploadFetcher.data?.error) {
      shopify.toast.show(uploadFetcher.data.error, { isError: true });
    }
  }, [uploadFetcher.data, shopify, t.toastFilesUploaded, t.toastUploaded]);

  useEffect(() => {
    if (itemFetcher.data?.deleted) {
      shopify.toast.show(t.toastRemoved);
    }
  }, [itemFetcher.data, shopify, t.toastRemoved]);

  useEffect(() => {
    if (itemFetcher.data?.updated && itemFetcher.state === "idle") {
      setEditingCaption(null);
    }
  }, [itemFetcher.data, itemFetcher.state]);

  const isSubmitting = ["loading", "submitting"].includes(fetcher.state);
  const isUploading = ["loading", "submitting"].includes(uploadFetcher.state);
  const isBusy = itemFetcher.state !== "idle";

  const deleteMedia = (id: string) =>
    itemFetcher.submit({ intent: "delete", id }, { method: "POST" });

  const togglePin = (id: string, pinned: boolean) =>
    itemFetcher.submit(
      { intent: "pin", id, pinned: String(!pinned) },
      { method: "POST" },
    );

  const toggleHide = (id: string, hidden: boolean) =>
    itemFetcher.submit(
      { intent: "hide", id, hidden: String(!hidden) },
      { method: "POST" },
    );

  const saveCaption = (id: string, caption: string) =>
    itemFetcher.submit({ intent: "caption", id, caption }, { method: "POST" });

  const tagProduct = (id: string, product: ProductSearchResult) =>
    itemFetcher.submit(
      {
        intent: "tagProduct",
        id,
        productId: product.id,
        productHandle: product.handle,
        productTitle: product.title,
        productPrice: product.price,
        productCurrencyCode: product.currencyCode,
        productImageUrl: product.imageUrl ?? "",
        productVariantId: product.variantId,
      },
      { method: "POST" },
    );

  const tagCollection = (id: string, collection: CollectionSearchResult) =>
    itemFetcher.submit(
      {
        intent: "tagCollection",
        id,
        collectionId: collection.id,
        collectionHandle: collection.handle,
        collectionTitle: collection.title,
        collectionImageUrl: collection.imageUrl ?? "",
      },
      { method: "POST" },
    );

  const untagProduct = (tagId: string) =>
    itemFetcher.submit({ intent: "untagProduct", tagId }, { method: "POST" });

  const handleDragStart = (id: string) => (event: React.DragEvent) => {
    dragIdRef.current = id;
    event.dataTransfer.setData("text/plain", id);
    event.dataTransfer.effectAllowed = "move";
  };

  const handleDragOver = (event: React.DragEvent) => {
    event.preventDefault();
  };

  const handleDrop = (targetId: string) => (event: React.DragEvent) => {
    event.preventDefault();
    const draggedId = dragIdRef.current;
    dragIdRef.current = null;
    if (!draggedId || draggedId === targetId) return;

    setOrderedMedia((prev) => {
      const next = [...prev];
      const fromIndex = next.findIndex((item) => item.id === draggedId);
      const toIndex = next.findIndex((item) => item.id === targetId);
      if (fromIndex === -1 || toIndex === -1) return prev;

      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);

      itemFetcher.submit(
        { intent: "reorder", order: next.map((item) => item.id).join(",") },
        { method: "POST" },
      );

      return next;
    });
  };

  return (
    <s-page heading={t.pageTitle} inlineSize="large">
      <style>{mediaStyles}</style>
      <div className={styles.workspace}>
        <header className={styles.pageHeader}>
          <div>
            <h1>{t.heroHeading}</h1>
            <p>{t.heroSubtitle}</p>
          </div>
          <div className={styles.pageMark} aria-hidden="true">
            <MediaGlyph name="image" size={25} />
          </div>
        </header>

        {hasInstagramPosts && media.some((item) => !item.hidden) && (
          <div className={styles.sourceNote} role="note">
            <div>
              <strong>
                {interpolate(t.sourceNoteTitle, {
                  source:
                    mediaSource === "instagram"
                      ? t.sourceNameInstagram
                      : mediaSource === "custom"
                        ? t.sourceNameCustom
                        : t.sourceNameBoth,
                })}
              </strong>
              <span>{t.sourceNoteBody}</span>
            </div>
            <button type="button" className={styles.sourceNoteLink} onClick={() => navigate("/app/settings")}>
              {t.sourceNoteLink}
            </button>
          </div>
        )}

        <section className={styles.galleryEditorCard} aria-labelledby="gallery-editor-heading">
          <div className={styles.galleryEditorIcon} aria-hidden="true">
            <MediaGlyph name="image" size={20} />
          </div>
          <div className={styles.galleryEditorCopy}>
            <h2 id="gallery-editor-heading">{t.galleryEditorHeading}</h2>
            <p>{t.galleryEditorBody}</p>
            {galleryId && (
              <div className={styles.galleryEditorId}>
                <span>{t.galleryFeedIdLabel}</span>
                <code>{galleryId}</code>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(galleryId);
                      shopify.toast.show(t.galleryIdCopied);
                    } catch {
                      window.prompt(t.galleryFeedIdLabel, galleryId);
                    }
                  }}
                >
                  {t.galleryCopy}
                </button>
              </div>
            )}
          </div>
          <button
            type="button"
            className={styles.galleryEditorButton}
            onClick={() => navigate("/app/media-gallery")}
          >
            {t.galleryEditorButton}
          </button>
        </section>

        <div className={styles.addMethods}>
          <section
            className={styles.methodCard}
            aria-labelledby="upload-heading"
          >
            <div className={styles.cardHeader}>
              <div className={styles.headingIcon}>
                <MediaGlyph name="upload" />
              </div>
              <div>
                <h2 id="upload-heading">{t.uploadHeading}</h2>
                <p>{t.uploadSubtitle}</p>
              </div>
            </div>
            <form
              ref={uploadFormRef}
              className={styles.mediaForm}
              onSubmit={(event) => {
                event.preventDefault();
                const formData = new FormData(event.currentTarget);
                formData.set("intent", "upload");
                uploadFetcher.submit(formData, {
                  method: "POST",
                  encType: "multipart/form-data",
                });
              }}
            >
              <label className={styles.dropZone}>
                {previewUrl ? (
                  <>
                    {previewIsVideo ? (
                      <video
                        className={styles.filePreview}
                        src={previewUrl}
                        muted
                        playsInline
                      />
                    ) : (
                      <img
                        className={styles.filePreview}
                        src={previewUrl}
                        alt={t.selectedFilePreviewAlt}
                      />
                    )}
                    <span className={styles.fileName} aria-live="polite">
                      {selectedFileCount > 1
                        ? `${selectedFileName} ${interpolate(t.moreFilesSuffix, { count: selectedFileCount - 1 })}`
                        : selectedFileName}
                    </span>
                    <span className={styles.dropHint}>
                      {t.dropHintChangeFiles}
                    </span>
                  </>
                ) : (
                  <>
                    <span className={styles.uploadMark}>
                      <MediaGlyph name="upload" size={25} />
                    </span>
                    <strong>{t.dropTitle}</strong>
                    <span className={styles.dropHint}>
                      {t.dropHintBrowsePrefix}{" "}
                      <span className={styles.browseText}>{t.browseFiles}</span>{" "}
                      {t.dropHintBrowseSuffix}
                    </span>
                    <span className={styles.fileTypes}>
                      <span>
                        <MediaGlyph name="image" size={13} />
                        {t.imagesLabel}
                      </span>
                      <span>
                        <MediaGlyph name="video" size={13} />
                        {t.videosLabel}
                      </span>
                    </span>
                  </>
                )}
                <input
                  className={styles.fileInput}
                  type="file"
                  name="file"
                  accept="image/*,video/*"
                  multiple
                  aria-label={t.chooseFileAria}
                  disabled={isUploading}
                  onChange={(event) => {
                    const files = Array.from(event.currentTarget.files ?? []);
                    const firstFile = files[0] ?? null;
                    setSelectedFileName(firstFile?.name ?? null);
                    setSelectedFileCount(files.length);
                    if (previewUrl) URL.revokeObjectURL(previewUrl);
                    if (firstFile) {
                      setPreviewUrl(URL.createObjectURL(firstFile));
                      setPreviewIsVideo(firstFile.type.startsWith("video/"));
                    } else {
                      setPreviewUrl(null);
                    }
                  }}
                />
                {isUploading && (
                  <span className={styles.uploadOverlay} role="status">
                    <span className={styles.spinner} />
                    <strong>
                      {selectedFileCount > 1
                        ? interpolate(t.uploadingMultiple, {
                            count: selectedFileCount,
                          })
                        : t.uploadingSingle}
                    </strong>
                  </span>
                )}
              </label>
              <div className={styles.formActions}>
                <button
                  className={styles.primaryButton}
                  type="submit"
                  disabled={isUploading || !selectedFileName}
                  aria-busy={isUploading}
                >
                  <MediaGlyph name="upload" size={16} />
                  {isUploading ? t.uploadButtonUploading : t.uploadButton}
                </button>
              </div>
            </form>
          </section>

          <section
            className={`${styles.methodCard} ${styles.linkCard}`}
            aria-labelledby="link-heading"
          >
            <div className={styles.cardHeader}>
              <div className={styles.headingIcon}>
                <MediaGlyph name="link" />
              </div>
              <div>
                <h2 id="link-heading">{t.linkHeading}</h2>
                <p>{t.linkSubtitle}</p>
              </div>
            </div>
            <form
              ref={formRef}
              className={styles.mediaForm}
              onSubmit={(event) => {
                event.preventDefault();
                const formData = new FormData(event.currentTarget);
                formData.set("intent", "add");
                fetcher.submit(formData, { method: "POST" });
              }}
            >
              <div className={styles.urlFields}>
                <s-select
                  label={t.typeLabel}
                  name="mediaType"
                  value="image"
                  icon="image"
                >
                  <s-option value="image">{t.imageOption}</s-option>
                  <s-option value="video">{t.videoOption}</s-option>
                </s-select>
                <s-text-field
                  label={t.urlLabel}
                  name="url"
                  icon="link"
                  placeholder={t.urlPlaceholder}
                  details={t.urlDetails}
                ></s-text-field>
              </div>
              <div className={styles.linkNote}>
                <MediaGlyph name="link" size={16} />
                <span>{t.linkNote}</span>
              </div>
              <div className={styles.formActions}>
                <button
                  className={styles.secondaryButton}
                  type="submit"
                  disabled={isSubmitting}
                  aria-busy={isSubmitting}
                >
                  {isSubmitting ? (
                    <span className={styles.buttonSpinner} aria-hidden="true" />
                  ) : (
                    <MediaGlyph name="plus" size={16} />
                  )}
                  {isSubmitting ? t.addButtonAdding : t.addButton}
                </button>
              </div>
            </form>
          </section>
        </div>

        <section className={styles.gallery} aria-labelledby="gallery-heading">
          <div className={styles.galleryHeader}>
            <div>
              <div className={styles.galleryTitle}>
                <h2 id="gallery-heading">{t.galleryHeading}</h2>
                <span className={styles.count}>{media.length}</span>
              </div>
              <p>{t.gallerySubtitle}</p>
            </div>
            {media.length > 0 && (
              <span className={styles.reorderHint}>
                <MediaGlyph name="grip" size={15} />
                {t.reorderHint}
              </span>
            )}
          </div>
          {media.length > 0 ? (
            <div className={styles.mediaGrid}>
              {orderedMedia.map((item) => {
                const mediaLabel = item.youtubeThumbnailUrl
                  ? t.youtubeLabel
                  : item.mediaType === "video"
                    ? t.videoLabel
                    : t.imageLabel;
                const mediaIcon = item.youtubeThumbnailUrl
                  ? "youtube"
                  : item.mediaType === "video"
                    ? "video"
                    : "image";
                const isEditingThis = editingCaption?.id === item.id;

                return (
                  <div
                    key={item.id}
                    className={styles.mediaCard}
                    draggable={!isBusy}
                    onDragStart={handleDragStart(item.id)}
                    onDragOver={handleDragOver}
                    onDrop={handleDrop(item.id)}
                    onDragEnd={() => {
                      dragIdRef.current = null;
                    }}
                  >
                    <div
                      className={`${styles.mediaVisual} ${item.hidden ? styles.hiddenMedia : ""}`}
                    >
                      {item.mediaType === "video" &&
                      !item.youtubeThumbnailUrl ? (
                        <video
                          src={item.url}
                          muted
                          playsInline
                          preload="metadata"
                          draggable={false}
                        />
                      ) : (
                        <img
                          src={item.youtubeThumbnailUrl ?? item.url}
                          alt={item.caption || mediaLabel}
                          loading="lazy"
                          draggable={false}
                        />
                      )}
                      <span className={styles.typeBadge}>
                        <MediaGlyph name={mediaIcon} size={13} />
                        {mediaLabel}
                      </span>
                      {item.mediaType === "video" && (
                        <span className={styles.videoMark} aria-hidden="true">
                          <svg
                            viewBox="0 0 24 24"
                            width="23"
                            height="23"
                            fill="currentColor"
                          >
                            <path d="m9 5 11 7-11 7V5Z" />
                          </svg>
                        </span>
                      )}
                      <div className={styles.mediaBadges}>
                        {item.pinned && (
                          <span className={styles.pinnedBadge}>{t.pinnedBadge}</span>
                        )}
                        {item.hidden && (
                          <span className={styles.hiddenBadge}>{t.hiddenBadge}</span>
                        )}
                      </div>
                    </div>

                    {isEditingThis ? (
                      <div className={styles.captionEditRow}>
                        <input
                          className={styles.captionInput}
                          value={editingCaption.caption}
                          placeholder={t.captionPlaceholder}
                          onChange={(event) =>
                            setEditingCaption({
                              id: item.id,
                              caption: event.currentTarget.value,
                            })
                          }
                        />
                        <div className={styles.captionActions}>
                          <button
                            type="button"
                            className={styles.captionSaveButton}
                            onClick={() =>
                              saveCaption(item.id, editingCaption.caption)
                            }
                          >
                            {t.save}
                          </button>
                          <button
                            type="button"
                            className={styles.captionCancelButton}
                            onClick={() => setEditingCaption(null)}
                          >
                            {t.cancel}
                          </button>
                        </div>
                      </div>
                    ) : (
                      item.caption && (
                        <div className={styles.captionRow}>
                          <span className={styles.captionText}>
                            {item.caption}
                          </span>
                          <button
                            type="button"
                            className={styles.captionEditButton}
                            aria-label={t.editCaptionAria}
                            title={t.editCaptionAria}
                            disabled={isBusy}
                            onClick={() =>
                              setEditingCaption({
                                id: item.id,
                                caption: item.caption ?? "",
                              })
                            }
                          >
                            <MediaGlyph name="edit" size={14} />
                          </button>
                        </div>
                      )
                    )}

                    <div className={styles.mediaToolbar}>
                      <span
                        className={styles.dragHandle}
                        title={t.reorderHint}
                      >
                        <MediaGlyph name="grip" size={17} />
                      </span>
                      <div className={styles.mediaActions}>
                        <button
                          type="button"
                          className={
                            item.pinned
                              ? styles.activeAction
                              : styles.iconButton
                          }
                          aria-label={item.pinned ? t.unpinMedia : t.pinMedia}
                          title={item.pinned ? t.unpinMedia : t.pinMedia}
                          aria-pressed={item.pinned}
                          disabled={isBusy}
                          onClick={() => togglePin(item.id, item.pinned)}
                        >
                          <MediaGlyph
                            name="star"
                            size={17}
                            filled={item.pinned}
                          />
                        </button>
                        <button
                          type="button"
                          className={
                            item.hidden
                              ? styles.activeAction
                              : styles.iconButton
                          }
                          aria-label={
                            item.hidden ? t.unhideMedia : t.hideMedia
                          }
                          title={item.hidden ? t.unhideMedia : t.hideMedia}
                          aria-pressed={item.hidden}
                          disabled={isBusy}
                          onClick={() => toggleHide(item.id, item.hidden)}
                        >
                          <MediaGlyph
                            name={item.hidden ? "hide" : "eye"}
                            size={17}
                          />
                        </button>
                        {!item.caption && !isEditingThis && (
                          <button
                            type="button"
                            className={styles.iconButton}
                            aria-label={t.addCaptionAria}
                            title={t.addCaptionAria}
                            disabled={isBusy}
                            onClick={() =>
                              setEditingCaption({ id: item.id, caption: "" })
                            }
                          >
                            <MediaGlyph name="edit" size={16} />
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        className={styles.removeButton}
                        disabled={isBusy}
                        onClick={() => deleteMedia(item.id)}
                      >
                        <MediaGlyph name="trash" size={14} />
                        {t.remove}
                      </button>
                    </div>

                    <div className={styles.productSection}>
                      <ProductTagger
                        tags={item.productTags}
                        open={taggingId === item.id}
                        onToggleOpen={() =>
                          setTaggingId(taggingId === item.id ? null : item.id)
                        }
                        onTag={(product) => tagProduct(item.id, product)}
                        onTagCollection={(collection) =>
                          tagCollection(item.id, collection)
                        }
                        onUntag={untagProduct}
                        disabled={!canTagProducts}
                        t={tProduct}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className={styles.emptyState}>
              <div className={styles.emptyIllustration} aria-hidden="true">
                <span>
                  <MediaGlyph name="image" size={26} />
                </span>
                <span>
                  <MediaGlyph name="video" size={26} />
                </span>
              </div>
              <h3>{t.emptyHeading}</h3>
              <p>{t.emptyDetails}</p>
            </div>
          )}
        </section>
      </div>
      <PageFooter text={tc.footerRights} />
    </s-page>
  );
}
