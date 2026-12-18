import prisma from "./db.server";

// Merchant feedback (star rating + optional comment), one row per shop in
// `AppFeedback` (created by scripts/migrate-db.mjs). Raw SQL like the other
// settings tables, so it works without regenerating the Prisma client.

/** True once the shop has sent feedback. Errors count as "given" so a missing table never nags. */
export async function hasGivenFeedback(shop: string): Promise<boolean> {
  try {
    const rows = await prisma.$queryRaw<{ n: bigint | number }[]>`
      SELECT COUNT(*) AS n FROM \`AppFeedback\` WHERE shop = ${shop}`;
    return Number(rows[0]?.n ?? 0) > 0;
  } catch (error) {
    console.warn("[feedback] lookup failed:", (error as Error).message);
    return true;
  }
}

export async function saveFeedback(shop: string, rating: number, comment: string) {
  const stars = Math.min(5, Math.max(1, Math.round(rating)));
  const text = comment.trim().slice(0, 2000) || null;
  await prisma.$executeRaw`
    INSERT INTO \`AppFeedback\` (shop, rating, comment, createdAt)
    VALUES (${shop}, ${stars}, ${text}, CURRENT_TIMESTAMP(3))
    ON DUPLICATE KEY UPDATE rating = VALUES(rating), comment = VALUES(comment), createdAt = CURRENT_TIMESTAMP(3)`;
}

export async function deleteFeedback(shop: string) {
  try {
    await prisma.$executeRaw`DELETE FROM \`AppFeedback\` WHERE shop = ${shop}`;
  } catch {
    /* table missing */
  }
}
