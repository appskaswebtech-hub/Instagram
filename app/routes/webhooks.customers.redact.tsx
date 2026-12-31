import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { deleteSubmissionsByEmail } from "../ugc.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, topic, payload } = await authenticate.webhook(request);

  console.log(`Received ${topic} webhook for ${shop}`);

  // The only customer data this app keeps is what a shopper typed into the
  // Customer photo upload form (name, email, photo). Remove it all.
  const email = (payload as { customer?: { email?: unknown } } | undefined)?.customer?.email;
  if (typeof email === "string" && email) {
    const removed = await deleteSubmissionsByEmail(shop, email);
    if (removed) console.log(`[ugc] removed ${removed} customer photo(s) for a redact request on ${shop}`);
  }
  return new Response();
};
