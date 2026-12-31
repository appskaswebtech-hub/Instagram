import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { deletePopupSettings } from "../popup-settings.server";
import { deleteProductPageSettings } from "../product-page-settings.server";
import { deleteFeedback } from "../feedback.server";
import { deleteAnalytics } from "../analytics.server";
import { deleteShopSubmissions } from "../ugc.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, topic } = await authenticate.webhook(request);

  console.log(`Received ${topic} webhook for ${shop}`);

  await prisma.instagramPost.deleteMany({ where: { shop } });
  await prisma.instagramAccount.deleteMany({ where: { shop } });
  await prisma.channelSettings.deleteMany({ where: { shop } });
  await deletePopupSettings(shop);
  await deleteProductPageSettings(shop);
  await deleteFeedback(shop);
  await deleteAnalytics(shop);
  await deleteShopSubmissions(shop);

  return new Response();
};
