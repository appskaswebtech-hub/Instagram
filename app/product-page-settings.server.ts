import prisma from "./db.server";
import { sanitizeProductPageSettings, type ProductPageSettings } from "./product-page-settings";

// One row per shop in `ProductPageSettings` (created by scripts/migrate-db.mjs).
// Raw SQL like popup-settings.server.ts: works without regenerating the
// Prisma client, and a missing table just means "defaults".

type Row = { settings: string | null };

export async function getProductPageSettings(shop: string): Promise<ProductPageSettings | null> {
  try {
    const rows = await prisma.$queryRaw<Row[]>`
      SELECT settings FROM \`ProductPageSettings\` WHERE shop = ${shop} LIMIT 1`;
    const raw = rows[0]?.settings;
    if (!raw) return null;
    return sanitizeProductPageSettings(JSON.parse(raw));
  } catch (error) {
    console.warn("[product-page-settings] read failed, using defaults:", (error as Error).message);
    return null;
  }
}

export async function saveProductPageSettings(shop: string, raw: unknown): Promise<ProductPageSettings> {
  const settings = sanitizeProductPageSettings(raw);
  const json = JSON.stringify(settings);
  await prisma.$executeRaw`
    INSERT INTO \`ProductPageSettings\` (shop, settings, updatedAt)
    VALUES (${shop}, ${json}, CURRENT_TIMESTAMP(3))
    ON DUPLICATE KEY UPDATE settings = VALUES(settings), updatedAt = CURRENT_TIMESTAMP(3)`;
  return settings;
}

export async function deleteProductPageSettings(shop: string): Promise<void> {
  try {
    await prisma.$executeRaw`DELETE FROM \`ProductPageSettings\` WHERE shop = ${shop}`;
  } catch {
    /* table missing: nothing to delete */
  }
}
