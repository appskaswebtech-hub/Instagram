import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";
import type {
  CollectionSearchResult,
  ProductSearchResult,
} from "../product-tags.server";
import { interpolate } from "../i18n/format";

export interface TaggedProduct {
  id: string;
  kind: string;
  productId: string;
  productHandle: string;
  title: string;
  price: string;
  currencyCode: string;
  imageUrl: string | null;
}

export interface ProductTaggerDictionary {
  [key: string]: string;
  tagProductsButton: string;
  tagProductsButtonWithCount: string;
  tagProductsAriaDisabled: string;
  tagProductsAria: string;
  upgradeHeading: string;
  upgradeBody: string;
  removeProductAria: string;
  searchLabel: string;
  searchPlaceholder: string;
  addProductAria: string;
  productsTab: string;
  collectionsTab: string;
  collectionBadge: string;
  removeCollectionAria: string;
  searchCollectionsLabel: string;
  searchCollectionsPlaceholder: string;
  addCollectionAria: string;
  collectionProductsCount: string;
  noResults: string;
}

type SearchMode = "product" | "collection";

function Thumb({ src }: { src: string | null }) {
  return src ? (
    <img
      src={src}
      alt=""
      style={{ width: 28, height: 28, borderRadius: 4, objectFit: "cover" }}
    />
  ) : (
    <div style={{ width: 28, height: 28, borderRadius: 4, background: "#f1f2f4" }} />
  );
}

export default function ProductTagger({
  tags,
  open,
  onToggleOpen,
  onTag,
  onTagCollection,
  onUntag,
  disabled,
  t,
}: {
  tags: TaggedProduct[];
  open: boolean;
  onToggleOpen: () => void;
  onTag: (product: ProductSearchResult) => void;
  onTagCollection: (collection: CollectionSearchResult) => void;
  onUntag: (tagId: string) => void;
  disabled?: boolean;
  t: ProductTaggerDictionary;
}) {
  const searchFetcher = useFetcher<{ products: ProductSearchResult[] }>();
  const collectionFetcher = useFetcher<{ collections: CollectionSearchResult[] }>();
  const [mode, setMode] = useState<SearchMode>("product");
  const [query, setQuery] = useState("");
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = (searchMode: SearchMode, value: string) => {
    const q = encodeURIComponent(value);
    if (searchMode === "product") {
      searchFetcher.load(`/app/product-search?q=${q}`);
    } else {
      collectionFetcher.load(`/app/collection-search?q=${q}`);
    }
  };

  useEffect(() => {
    if (!open || disabled) return;
    load(mode, query);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode]);

  useEffect(
    () => () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    },
    [],
  );

  const runSearch = (value: string) => {
    setQuery(value);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => load(mode, value), 350);
  };

  const taggedKeys = new Set(
    tags.map((tag) => `${tag.kind ?? "product"}:${tag.productId}`),
  );
  const productResults = (searchFetcher.data?.products ?? []).filter(
    (product) => !taggedKeys.has(`product:${product.id}`),
  );
  const collectionResults = (collectionFetcher.data?.collections ?? []).filter(
    (collection) => !taggedKeys.has(`collection:${collection.id}`),
  );
  const isLoading =
    mode === "product"
      ? searchFetcher.state === "loading"
      : collectionFetcher.state === "loading";
  const hasData =
    mode === "product" ? searchFetcher.data != null : collectionFetcher.data != null;
  const resultCount =
    mode === "product" ? productResults.length : collectionResults.length;

  return (
    <s-stack direction="block" gap="small-100">
      <s-button
        variant="tertiary"
        icon="product"
        accessibilityLabel={disabled ? t.tagProductsAriaDisabled : t.tagProductsAria}
        onClick={onToggleOpen}
      >
        {tags.length > 0
          ? interpolate(t.tagProductsButtonWithCount, { count: tags.length })
          : t.tagProductsButton}
      </s-button>

      {disabled && open && (
        <s-banner tone="warning" heading={t.upgradeHeading}>
          {t.upgradeBody}
        </s-banner>
      )}

      {!disabled && open && (
        <s-stack direction="block" gap="small-100">
          {tags.length > 0 && (
            <s-stack direction="block" gap="small-100">
              {tags.map((tag) => {
                const isCollection = tag.kind === "collection";
                return (
                  <div
                    key={tag.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      border: "1px solid #e3e4e6",
                      borderRadius: 8,
                      padding: "6px 8px",
                    }}
                  >
                    <Thumb src={tag.imageUrl} />
                    <s-text type="strong">{tag.title}</s-text>
                    {isCollection && <s-badge tone="info">{t.collectionBadge}</s-badge>}
                    <div style={{ flex: 1 }}></div>
                    <s-button
                      variant="tertiary"
                      tone="critical"
                      icon="x-circle"
                      accessibilityLabel={
                        isCollection ? t.removeCollectionAria : t.removeProductAria
                      }
                      onClick={() => onUntag(tag.id)}
                    ></s-button>
                  </div>
                );
              })}
            </s-stack>
          )}

          <s-button-group>
            <s-button
              slot="secondary-actions"
              variant={mode === "product" ? "primary" : "secondary"}
              onClick={() => setMode("product")}
            >
              {t.productsTab}
            </s-button>
            <s-button
              slot="secondary-actions"
              variant={mode === "collection" ? "primary" : "secondary"}
              onClick={() => setMode("collection")}
            >
              {t.collectionsTab}
            </s-button>
          </s-button-group>

          <s-text-field
            label={mode === "product" ? t.searchLabel : t.searchCollectionsLabel}
            labelAccessibilityVisibility="exclusive"
            placeholder={
              mode === "product" ? t.searchPlaceholder : t.searchCollectionsPlaceholder
            }
            value={query}
            onChange={(event) => runSearch(event.currentTarget.value)}
          ></s-text-field>

          {isLoading && <s-spinner size="base" accessibilityLabel="Loading" />}

          {!isLoading && hasData && resultCount === 0 && (
            <s-text color="subdued">{t.noResults}</s-text>
          )}

          <s-stack direction="block" gap="small-100">
            {mode === "product" &&
              productResults.slice(0, 8).map((product) => (
                <div
                  key={product.id}
                  style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 0" }}
                >
                  <Thumb src={product.imageUrl} />
                  <s-text>{product.title}</s-text>
                  <div style={{ flex: 1 }}></div>
                  <s-button
                    variant="tertiary"
                    icon="plus-circle"
                    accessibilityLabel={t.addProductAria}
                    onClick={() => onTag(product)}
                  ></s-button>
                </div>
              ))}

            {mode === "collection" &&
              collectionResults.slice(0, 8).map((collection) => (
                <div
                  key={collection.id}
                  style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 0" }}
                >
                  <Thumb src={collection.imageUrl} />
                  <s-stack direction="block" gap="none">
                    <s-text>{collection.title}</s-text>
                    <s-text color="subdued">
                      {interpolate(t.collectionProductsCount, {
                        count: collection.productsCount,
                      })}
                    </s-text>
                  </s-stack>
                  <div style={{ flex: 1 }}></div>
                  <s-button
                    variant="tertiary"
                    icon="plus-circle"
                    accessibilityLabel={t.addCollectionAria}
                    onClick={() => onTagCollection(collection)}
                  ></s-button>
                </div>
              ))}
          </s-stack>
        </s-stack>
      )}
    </s-stack>
  );
}
