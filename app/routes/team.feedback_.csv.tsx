import type { LoaderFunctionArgs } from "react-router";
import prisma from "../db.server";
import { PRIVATE_HEADERS, requireTeam } from "../team-auth.server";
import { csvCell, feedbackSelect, feedbackWhere, type FeedbackRow } from "../team-feedback.server";

// /team/feedback/csv: the team feedback list (same ?rating / ?q filters) as a
// CSV download. Resource route (no page), so the file is sent as-is.

export const loader = async ({ request }: LoaderFunctionArgs) => {
  requireTeam(request);
  const url = new URL(request.url);
  const where = feedbackWhere(url.searchParams.get("rating") ?? "", (url.searchParams.get("q") ?? "").trim().slice(0, 100));
  const rows = await prisma.$queryRaw<FeedbackRow[]>`${feedbackSelect(where)}`;
  const lines = [
    ["shop", "rating", "comment", "date", "plan", "installed"].join(","),
    ...rows.map((r) =>
      [r.shop, r.rating, r.comment, r.createdAt.toISOString(), r.planHandle ?? "free", Number(r.sessions) > 0 ? "yes" : "no"]
        .map(csvCell)
        .join(","),
    ),
  ];
  return new Response(lines.join("\n"), {
    headers: {
      ...PRIVATE_HEADERS,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="instagallery-feedback-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
};
