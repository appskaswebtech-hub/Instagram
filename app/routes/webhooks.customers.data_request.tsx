import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { countSubmissionsByEmail } from "../ugc.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, topic, payload } = await authenticate.webhook(request);

  console.log(`Received ${topic} webhook for ${shop}`);

  // The only customer data this app keeps is Customer photo uploads (name,
  // email, photo, caption). The merchant sees all of it on the Customer
  // photos page, so log how many exist for the merchant to export from there.
  const email = (payload as { customer?: { email?: unknown } } | undefined)?.customer?.email;
  if (typeof email === "string" && email) {
    const count = await countSubmissionsByEmail(shop, email);
    console.log(`[ugc] data request on ${shop}: ${count} customer photo submission(s) stored for this customer`);
  }
  return new Response();
};
