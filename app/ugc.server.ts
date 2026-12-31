// Customer photos (UGC). Shoppers upload a photo with the "Customer photo
// upload" theme block (POST /apps/instafeed/ugc, app/routes/proxy.ugc.tsx);
// it waits in `UgcSubmission` until the merchant approves it on the Customer
// photos page (app/routes/app.customer-photos.tsx). Approving copies it into
// Custom media, so it shows in feeds like any uploaded photo.
//
// The table is created by scripts/migrate-db.mjs and read with raw SQL, like
// the other newer tables, so the Prisma schema doesn't change.
import { randomUUID } from "crypto";
import prisma from "./db.server";
import { deleteUploadedFile, saveUploadedBuffer } from "./uploads.server";

import { normalizeStatus, type UgcStatus } from "./ugc";

export { UGC_STATUSES, normalizeStatus, type UgcStatus } from "./ugc";

export type UgcSubmission = {
  id: string;
  status: UgcStatus;
  imageUrl: string;
  caption: string | null;
  name: string | null;
  email: string | null;
  productId: string | null;
  mediaId: string | null;
  createdAt: Date;
  reviewedAt: Date | null;
};

/** Largest photo accepted (the block shrinks photos to about 0.5 MB first). */
export const UGC_MAX_BYTES = 5 * 1024 * 1024;
/** Pending photos a shop can hold before new uploads are refused. */
const MAX_PENDING_PER_SHOP = 300;
/** Uploads per shop per hour, and per shopper (IP) per shop per 10 minutes. */
const SHOP_PER_HOUR = 60;
const VISITOR_PER_10_MIN = 5;

const LIMITS = {
  caption: 500,
  name: 80,
  email: 191,
};

/** The image type from the file's first bytes (not its name or the browser's claim). */
export function sniffImage(buffer: Buffer): "jpg" | "png" | "webp" | null {
  if (buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "jpg";
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") return "webp";
  return null;
}

function clean(value: unknown, max: number): string | null {
  // Drops control characters (keeps tab and newlines) from shopper text.
  // eslint-disable-next-line no-control-regex
  const text = typeof value === "string" ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim() : "";
  return text ? text.slice(0, max) : null;
}

export function cleanEmail(value: unknown): string | null {
  const text = clean(value, LIMITS.email)?.toLowerCase() ?? null;
  return text && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text) ? text : null;
}

/** Numeric Shopify product id from "123" or "gid://shopify/Product/123". */
export function cleanProductId(value: unknown): string | null {
  const match = /^(?:gid:\/\/shopify\/Product\/)?(\d{1,20})$/.exec(String(value ?? "").trim());
  return match ? match[1] : null;
}

// In-memory rate limits (per server process; enough to stop floods).
const hits = new Map<string, number[]>();
function overLimit(key: string, max: number, windowMs: number, now: number): boolean {
  const recent = (hits.get(key) ?? []).filter((time) => now - time < windowMs);
  if (recent.length >= max) {
    hits.set(key, recent);
    return true;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) {
    for (const [entry, times] of hits) {
      if (!times.some((time) => now - time < 60 * 60 * 1000)) hits.delete(entry);
    }
  }
  return false;
}

/** True when this shop, or this shopper on this shop, has uploaded too much lately. */
export function isRateLimited(shop: string, visitor: string, now = Date.now()): boolean {
  if (visitor && overLimit(`v:${shop}:${visitor}`, VISITOR_PER_10_MIN, 10 * 60 * 1000, now)) return true;
  return overLimit(`s:${shop}`, SHOP_PER_HOUR, 60 * 60 * 1000, now);
}

export async function countByStatus(shop: string): Promise<Record<UgcStatus, number>> {
  const counts: Record<UgcStatus, number> = { pending: 0, approved: 0, rejected: 0 };
  try {
    const rows = await prisma.$queryRaw<{ status: string; n: bigint | number }[]>`
      SELECT status, COUNT(*) AS n FROM \`UgcSubmission\` WHERE shop = ${shop} GROUP BY status`;
    for (const row of rows) counts[normalizeStatus(row.status)] += Number(row.n);
  } catch (error) {
    // Table not created yet (migration not run): the page shows nothing.
    console.warn("[ugc] count failed:", (error as Error).message);
  }
  return counts;
}

export async function createSubmission(
  shop: string,
  input: { buffer: Buffer; extension: string; caption?: unknown; name?: unknown; email?: unknown; productId?: unknown },
): Promise<"ok" | "full"> {
  const pending = (await countByStatus(shop)).pending;
  if (pending >= MAX_PENDING_PER_SHOP) return "full";
  const { url } = await saveUploadedBuffer(input.buffer, input.extension, "ugc");
  const id = randomUUID().replace(/-/g, "");
  try {
    await prisma.$executeRaw`
      INSERT INTO \`UgcSubmission\` (id, shop, status, imageUrl, caption, name, email, productId, createdAt)
      VALUES (${id}, ${shop}, 'pending', ${url}, ${clean(input.caption, LIMITS.caption)}, ${clean(input.name, LIMITS.name)},
              ${cleanEmail(input.email)}, ${cleanProductId(input.productId)}, CURRENT_TIMESTAMP(3))`;
  } catch (error) {
    await deleteUploadedFile(url);
    throw error;
  }
  return "ok";
}

export async function listSubmissions(shop: string, status: UgcStatus, limit = 200): Promise<UgcSubmission[]> {
  try {
    const rows = await prisma.$queryRaw<UgcSubmission[]>`
      SELECT id, status, imageUrl, caption, name, email, productId, mediaId, createdAt, reviewedAt
      FROM \`UgcSubmission\` WHERE shop = ${shop} AND status = ${status}
      ORDER BY createdAt DESC LIMIT ${limit}`;
    return rows.map((row) => ({ ...row, status: normalizeStatus(row.status) }));
  } catch (error) {
    console.warn("[ugc] list failed:", (error as Error).message);
    return [];
  }
}

export async function getSubmission(shop: string, id: string): Promise<UgcSubmission | null> {
  const rows = await prisma.$queryRaw<UgcSubmission[]>`
    SELECT id, status, imageUrl, caption, name, email, productId, mediaId, createdAt, reviewedAt
    FROM \`UgcSubmission\` WHERE shop = ${shop} AND id = ${id} LIMIT 1`;
  return rows[0] ? { ...rows[0], status: normalizeStatus(rows[0].status) } : null;
}

export async function setSubmissionStatus(shop: string, id: string, status: UgcStatus, mediaId: string | null) {
  await prisma.$executeRaw`
    UPDATE \`UgcSubmission\` SET status = ${status}, mediaId = ${mediaId}, reviewedAt = CURRENT_TIMESTAMP(3)
    WHERE shop = ${shop} AND id = ${id}`;
}

/** Deletes a submission and its file (not while its photo is in Custom media). */
export async function deleteSubmission(shop: string, id: string) {
  const submission = await getSubmission(shop, id);
  if (!submission || submission.status === "approved") return;
  await prisma.$executeRaw`DELETE FROM \`UgcSubmission\` WHERE shop = ${shop} AND id = ${id}`;
  await deleteUploadedFile(submission.imageUrl);
}

/**
 * customers/redact: removes everything a shopper sent with this email,
 * including approved photos and the Custom media made from them.
 * Returns how many submissions were removed.
 */
export async function deleteSubmissionsByEmail(shop: string, email: string): Promise<number> {
  const address = cleanEmail(email);
  if (!address) return 0;
  let rows: { id: string; imageUrl: string; mediaId: string | null }[] = [];
  try {
    rows = await prisma.$queryRaw`
      SELECT id, imageUrl, mediaId FROM \`UgcSubmission\` WHERE shop = ${shop} AND email = ${address}`;
  } catch {
    return 0; // table missing
  }
  for (const row of rows) {
    if (row.mediaId) {
      await prisma.customMedia.deleteMany({ where: { shop, id: row.mediaId } });
      await prisma.productTag.deleteMany({ where: { shop, postKey: `custom-${row.mediaId}` } });
    }
    await prisma.$executeRaw`DELETE FROM \`UgcSubmission\` WHERE shop = ${shop} AND id = ${row.id}`;
    await deleteUploadedFile(row.imageUrl);
  }
  return rows.length;
}

/** customers/data_request: how many submissions are stored for this email. */
export async function countSubmissionsByEmail(shop: string, email: string): Promise<number> {
  const address = cleanEmail(email);
  if (!address) return 0;
  try {
    const rows = await prisma.$queryRaw<{ n: bigint | number }[]>`
      SELECT COUNT(*) AS n FROM \`UgcSubmission\` WHERE shop = ${shop} AND email = ${address}`;
    return Number(rows[0]?.n ?? 0);
  } catch {
    return 0;
  }
}

/** shop/redact: every submission and the files not used by Custom media. */
export async function deleteShopSubmissions(shop: string) {
  try {
    const rows = await prisma.$queryRaw<{ imageUrl: string; status: string }[]>`
      SELECT imageUrl, status FROM \`UgcSubmission\` WHERE shop = ${shop}`;
    await prisma.$executeRaw`DELETE FROM \`UgcSubmission\` WHERE shop = ${shop}`;
    for (const row of rows) {
      if (row.status !== "approved") await deleteUploadedFile(row.imageUrl);
    }
  } catch {
    /* table missing */
  }
}
