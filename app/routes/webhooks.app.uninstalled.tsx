import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, session, topic } = await authenticate.webhook(request);

  console.log(`Received ${topic} webhook for ${shop}`);

  // Webhook requests can trigger multiple times and after an app has already been uninstalled.
  // If this webhook already ran, the session may have been deleted previously.
  if (session) {
    await db.session.deleteMany({ where: { shop } });
  }

  // Shopify cancels the app subscription on uninstall. Drop the cached plan
  // too, so a reinstall starts on Free and paid limits only return after the
  // merchant approves a new charge. deleteMany is safe if this runs twice.
  await db.shopPlan.deleteMany({ where: { shop } });
  // Channels: the Feed API key stops working once the app is removed.
  await db.channelSettings.deleteMany({ where: { shop } });

  return new Response();
};
