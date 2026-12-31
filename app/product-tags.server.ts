import prisma from "./db.server";

export function canUseProductTagging(planHandle: string) {
  return planHandle === "basic" || planHandle === "pro";
}

interface ShopifyAdminClient {
  graphql: (query: string, options?: { variables?: Record<string, unknown> }) => Promise<Response>;
}

export interface ProductSearchResult {
  id: string;
  handle: string;
  title: string;
  price: string;
  currencyCode: string;
  imageUrl: string | null;
  variantId: string;
}

export async function searchShopifyProducts(
  admin: ShopifyAdminClient,
  query: string,
): Promise<ProductSearchResult[]> {
  const response = await admin.graphql(
    `#graphql
    query SearchProducts($query: String) {
      products(first: 20, query: $query) {
        nodes {
          id
          handle
          title
          featuredImage {
            url
          }
          variants(first: 1) {
            nodes {
              id
              price
            }
          }
          priceRangeV2 {
            minVariantPrice {
              amount
              currencyCode
            }
          }
        }
      }
    }`,
    { variables: { query: query ? `title:*${query}*` : undefined } },
  );

  const json = await response.json();
  const nodes = json.data?.products?.nodes ?? [];

  return nodes.map((node: any) => ({
    id: node.id,
    handle: node.handle,
    title: node.title,
    price: node.priceRangeV2?.minVariantPrice?.amount ?? node.variants?.nodes?.[0]?.price ?? "0.00",
    currencyCode: node.priceRangeV2?.minVariantPrice?.currencyCode ?? "USD",
    imageUrl: node.featuredImage?.url ?? null,
    variantId: node.variants?.nodes?.[0]?.id ?? "",
  }));
}

export interface CollectionSearchResult {
  id: string;
  handle: string;
  title: string;
  imageUrl: string | null;
  productsCount: number;
}

export async function searchShopifyCollections(
  admin: ShopifyAdminClient,
  query: string,
): Promise<CollectionSearchResult[]> {
  const response = await admin.graphql(
    `#graphql
    query SearchCollections($query: String) {
      collections(first: 20, query: $query, sortKey: TITLE) {
        nodes {
          id
          handle
          title
          image {
            url
          }
          productsCount {
            count
          }
        }
      }
    }`,
    { variables: { query: query ? `title:*${query}*` : undefined } },
  );

  const json = await response.json();
  const nodes: Array<{
    id: string;
    handle: string;
    title: string;
    image: { url: string } | null;
    productsCount: { count: number } | null;
  }> = json.data?.collections?.nodes ?? [];

  return nodes.map((node) => ({
    id: node.id,
    handle: node.handle,
    title: node.title,
    imageUrl: node.image?.url ?? null,
    productsCount: node.productsCount?.count ?? 0,
  }));
}

export function getProductTagsForPost(shop: string, postKey: string) {
  return prisma.productTag.findMany({
    where: { shop, postKey },
    orderBy: { position: "asc" },
  });
}

export async function getProductTagsForPosts(shop: string, postKeys: string[]) {
  if (postKeys.length === 0) return new Map<string, Awaited<ReturnType<typeof getProductTagsForPost>>>();

  const tags = await prisma.productTag.findMany({
    where: { shop, postKey: { in: postKeys } },
    orderBy: { position: "asc" },
  });

  const grouped = new Map<string, typeof tags>();
  for (const tag of tags) {
    const list = grouped.get(tag.postKey) ?? [];
    list.push(tag);
    grouped.set(tag.postKey, list);
  }
  return grouped;
}

export async function addProductTag(
  shop: string,
  postKey: string,
  product: ProductSearchResult,
) {
  const existing = await prisma.productTag.findFirst({
    where: { shop, postKey, kind: "product", productId: product.id },
  });
  if (existing) return existing;

  const count = await prisma.productTag.count({ where: { shop, postKey } });

  return prisma.productTag.create({
    data: {
      shop,
      postKey,
      kind: "product",
      productId: product.id,
      productHandle: product.handle,
      title: product.title,
      price: product.price,
      currencyCode: product.currencyCode,
      imageUrl: product.imageUrl,
      variantId: product.variantId,
      position: count,
    },
  });
}

export async function addCollectionTag(
  shop: string,
  postKey: string,
  collection: Pick<CollectionSearchResult, "id" | "handle" | "title" | "imageUrl">,
) {
  const existing = await prisma.productTag.findFirst({
    where: { shop, postKey, kind: "collection", productId: collection.id },
  });
  if (existing) return existing;

  const count = await prisma.productTag.count({ where: { shop, postKey } });

  return prisma.productTag.create({
    data: {
      shop,
      postKey,
      kind: "collection",
      productId: collection.id,
      productHandle: collection.handle,
      title: collection.title,
      price: "",
      currencyCode: "",
      imageUrl: collection.imageUrl,
      variantId: "",
      position: count,
    },
  });
}

export function removeProductTag(shop: string, id: string) {
  return prisma.productTag.deleteMany({ where: { shop, id } });
}

/** One product by numeric id, in the shape addProductTag takes (null when it's gone). */
export async function fetchProductForTag(
  admin: ShopifyAdminClient,
  productId: string,
): Promise<ProductSearchResult | null> {
  try {
    const response = await admin.graphql(
      `#graphql
      query ProductForTag($id: ID!) {
        product(id: $id) {
          id
          handle
          title
          featuredImage { url }
          variants(first: 1) { nodes { id price } }
          priceRangeV2 { minVariantPrice { amount currencyCode } }
        }
      }`,
      { variables: { id: `gid://shopify/Product/${productId}` } },
    );
    const json = await response.json();
    const node = json.data?.product;
    if (!node) return null;
    return {
      id: node.id,
      handle: node.handle,
      title: node.title,
      price: node.priceRangeV2?.minVariantPrice?.amount ?? node.variants?.nodes?.[0]?.price ?? "0.00",
      currencyCode: node.priceRangeV2?.minVariantPrice?.currencyCode ?? "USD",
      imageUrl: node.featuredImage?.url ?? null,
      variantId: node.variants?.nodes?.[0]?.id ?? "",
    };
  } catch {
    return null;
  }
}
