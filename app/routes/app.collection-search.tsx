import type { LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { searchShopifyCollections } from "../product-tags.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  const url = new URL(request.url);
  const query = url.searchParams.get("q") ?? "";

  const collections = await searchShopifyCollections(admin, query);
  return { collections };
};
