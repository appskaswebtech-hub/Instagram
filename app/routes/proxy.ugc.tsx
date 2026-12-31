import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { isbot } from "isbot";
import { authenticate } from "../shopify.server";
import { getCachedPlanHandle } from "../plan-limits.server";
import { canUseUgc } from "../plans";
import { UGC_MAX_BYTES, createSubmission, isRateLimited, sniffImage } from "../ugc.server";

// Customer photo upload (theme block "Customer photo upload"):
// POST /apps/instafeed/ugc, multipart form, through the app proxy so the shop
// comes from Shopify's signature. Fields: photo (file), caption, name, email,
// product (numeric id, product pages), consent ("1"), website (honeypot).
// Always answers JSON {ok} or {ok:false, error}, never Liquid.
type UgcError = "unavailable" | "invalid" | "consent" | "too_large" | "busy" | "server";

const json = (body: { ok: true } | { ok: false; error: UgcError }, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.public.appProxy(request);
  if (!session) return json({ ok: false, error: "unavailable" }, 404);
  if (!canUseUgc(await getCachedPlanHandle(session.shop))) return json({ ok: false, error: "unavailable" }, 403);
  if (isbot(request.headers.get("user-agent") ?? "")) return json({ ok: false, error: "invalid" }, 400);

  // Refuse oversized bodies before reading them (form fields add a little).
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > UGC_MAX_BYTES + 64 * 1024) return json({ ok: false, error: "too_large" }, 413);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ ok: false, error: "invalid" }, 400);
  }
  // Honeypot: a hidden field people never fill in. Pretend it worked.
  if (String(form.get("website") ?? "")) return json({ ok: true });
  if (form.get("consent") !== "1") return json({ ok: false, error: "consent" }, 400);

  const photo = form.get("photo");
  if (!(photo instanceof File) || photo.size === 0) return json({ ok: false, error: "invalid" }, 400);
  if (photo.size > UGC_MAX_BYTES) return json({ ok: false, error: "too_large" }, 413);
  const buffer = Buffer.from(await photo.arrayBuffer());
  const extension = sniffImage(buffer);
  if (!extension) return json({ ok: false, error: "invalid" }, 400);

  const visitor = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
  if (isRateLimited(session.shop, visitor)) return json({ ok: false, error: "busy" }, 429);

  try {
    const result = await createSubmission(session.shop, {
      buffer,
      extension,
      caption: form.get("caption"),
      name: form.get("name"),
      email: form.get("email"),
      productId: form.get("product"),
    });
    if (result === "full") return json({ ok: false, error: "busy" }, 429);
  } catch (error) {
    console.error("[ugc] upload failed:", session.shop, error instanceof Error ? error.message : error);
    return json({ ok: false, error: "server" }, 500);
  }
  return json({ ok: true });
};

// GET: whether this store takes uploads (the block hides itself when not).
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.public.appProxy(request);
  const enabled = session ? canUseUgc(await getCachedPlanHandle(session.shop)) : false;
  return Response.json({ enabled }, { headers: { "Cache-Control": "no-store" } });
};
