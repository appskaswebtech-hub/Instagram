import prisma from "./db.server";
import { sanitizePopupSettings, type PopupSettings } from "./popup-settings";

// One row per shop in `PopupSettings` (created by scripts/migrate-db.mjs).
// Raw SQL on purpose: the table works without regenerating the Prisma client,
// and a missing table (migration not run yet) just means "defaults".

type Row = { settings: string | null };

/** Saved popup settings, or null when the shop never saved any. */
export async function getPopupSettings(shop: string): Promise<PopupSettings | null> {
  try {
    const rows = await prisma.$queryRaw<Row[]>`
      SELECT settings FROM \`PopupSettings\` WHERE shop = ${shop} LIMIT 1`;
    const raw = rows[0]?.settings;
    if (!raw) return null;
    return sanitizePopupSettings(JSON.parse(raw));
  } catch (error) {
    console.warn("[popup-settings] read failed, using defaults:", (error as Error).message);
    return null;
  }
}

export async function savePopupSettings(shop: string, raw: unknown): Promise<PopupSettings> {
  const settings = sanitizePopupSettings(raw);
  const json = JSON.stringify(settings);
  await prisma.$executeRaw`
    INSERT INTO \`PopupSettings\` (shop, settings, updatedAt)
    VALUES (${shop}, ${json}, CURRENT_TIMESTAMP(3))
    ON DUPLICATE KEY UPDATE settings = VALUES(settings), updatedAt = CURRENT_TIMESTAMP(3)`;
  return settings;
}

/** Remove a shop's row (shop/redact webhook). */
export async function deletePopupSettings(shop: string): Promise<void> {
  try {
    await prisma.$executeRaw`DELETE FROM \`PopupSettings\` WHERE shop = ${shop}`;
  } catch {
    /* table missing: nothing to delete */
  }
}
