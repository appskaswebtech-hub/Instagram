import { Prisma } from "@prisma/client";

// Queries shared by the team feedback page and its CSV download.

export type FeedbackRow = {
  shop: string;
  rating: number;
  comment: string | null;
  createdAt: Date;
  planHandle: string | null;
  sessions: bigint | number;
};

/** ?rating=1..5|low|high and ?q=<part of the shop domain>. */
export function feedbackWhere(rating: string, q: string) {
  const parts: Prisma.Sql[] = [];
  if (/^[1-5]$/.test(rating)) parts.push(Prisma.sql`f.rating = ${Number(rating)}`);
  else if (rating === "low") parts.push(Prisma.sql`f.rating <= 3`);
  else if (rating === "high") parts.push(Prisma.sql`f.rating >= 4`);
  if (q) parts.push(Prisma.sql`f.shop LIKE ${`%${q}%`}`);
  return parts.length ? Prisma.sql`WHERE ${Prisma.join(parts, " AND ")}` : Prisma.empty;
}

/** Feedback rows with the shop's plan and whether the app is still installed (has a session). */
export function feedbackSelect(where: Prisma.Sql) {
  return Prisma.sql`
    SELECT f.shop, f.rating, f.comment, f.createdAt, p.planHandle,
      (SELECT COUNT(*) FROM \`Session\` s WHERE s.shop = f.shop) AS sessions
    FROM \`AppFeedback\` f
    LEFT JOIN \`ShopPlan\` p ON p.shop = f.shop
    ${where}
    ORDER BY f.createdAt DESC`;
}

export function csvCell(value: unknown) {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
