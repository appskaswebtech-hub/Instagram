import type { HeadersFunction, LoaderFunctionArgs, MetaFunction } from "react-router";
import { Form, Link, isRouteErrorResponse, useLoaderData, useRouteError } from "react-router";
import { feedbackSelect, feedbackWhere, type FeedbackRow as Row } from "../team-feedback.server";
import prisma from "../db.server";
import { PRIVATE_HEADERS, requireTeam } from "../team-auth.server";

// Internal page for the app team: every merchant's feedback from the Home
// page popup. Protected by TEAM_USERNAME / TEAM_PASSWORD (team-auth.server.ts);
// not part of the embedded app, so merchants never see it.
//
//   /team/feedback                 list (filters: ?rating=1..5|low|high&q=shop&page=2)
//   /team/feedback/csv             download the filtered list as CSV (team.feedback_.csv.tsx)

const PAGE_SIZE = 50;

export const meta: MetaFunction = () => [
  { title: "Merchant feedback · InstaGallery team" },
  { name: "robots", content: "noindex, nofollow" },
];

// Keep the login challenge (WWW-Authenticate) from the thrown 401, otherwise
// the browser shows the error page without asking for the username/password.
export const headers: HeadersFunction = ({ errorHeaders }) => {
  const out = new Headers(PRIVATE_HEADERS);
  const challenge = errorHeaders?.get("WWW-Authenticate");
  if (challenge) out.set("WWW-Authenticate", challenge);
  return out;
};

export const loader = async ({ request }: LoaderFunctionArgs) => {
  requireTeam(request);

  const url = new URL(request.url);
  const rating = url.searchParams.get("rating") ?? "";
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 100);
  const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
  const where = feedbackWhere(rating, q);

  const select = feedbackSelect(where);

  try {
    const [rows, totals, stars] = await Promise.all([
      prisma.$queryRaw<Row[]>`${select} LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
      prisma.$queryRaw<{ total: bigint | number; average: number | string | null; filtered: bigint | number }[]>`
        SELECT
          (SELECT COUNT(*) FROM \`AppFeedback\`) AS total,
          (SELECT AVG(rating) FROM \`AppFeedback\`) AS average,
          (SELECT COUNT(*) FROM \`AppFeedback\` f ${where}) AS filtered`,
      prisma.$queryRaw<{ rating: number; n: bigint | number }[]>`
        SELECT rating, COUNT(*) AS n FROM \`AppFeedback\` GROUP BY rating`,
    ]);

    const byStar: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const s of stars) byStar[Number(s.rating)] = Number(s.n);
    const total = Number(totals[0]?.total ?? 0);
    const filtered = Number(totals[0]?.filtered ?? 0);

    return {
      error: null as string | null,
      rows: rows.map((r) => ({
        shop: r.shop,
        rating: Number(r.rating),
        comment: r.comment,
        createdAt: r.createdAt.toISOString(),
        plan: r.planHandle ?? "free",
        installed: Number(r.sessions) > 0,
      })),
      total,
      filtered,
      average: totals[0]?.average === null || totals[0]?.average === undefined ? null : Number(totals[0].average),
      byStar,
      lowCount: byStar[1] + byStar[2] + byStar[3],
      commentsOnPage: rows.filter((r) => r.comment).length,
      page,
      pages: Math.max(1, Math.ceil(filtered / PAGE_SIZE)),
      rating,
      q,
    };
  } catch (error) {
    console.error("[team/feedback] query failed:", error);
    return {
      error: "Couldn't read the AppFeedback table. Has scripts/migrate-db.mjs been run on this server?",
      rows: [],
      total: 0,
      filtered: 0,
      average: null,
      byStar: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } as Record<number, number>,
      lowCount: 0,
      commentsOnPage: 0,
      page: 1,
      pages: 1,
      rating,
      q,
    };
  }
};

// No double quotes in this CSS: React escapes them inside <style>.
const CSS = `
*{box-sizing:border-box}
body{margin:0;background:#f4f2f7;color:#2f2637;font-family:Inter,-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;font-size:14px;line-height:1.45}
.wrap{max-width:1180px;margin:0 auto;padding:28px 20px 60px}
.top{display:flex;align-items:center;gap:12px;margin-bottom:22px}
.logo{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;color:#fff;background:linear-gradient(115deg,#793bb4,#b92c81 65%,#c43c61)}
.top h1{margin:0;font-size:20px;font-weight:700}
.top p{margin:0;color:#786c82;font-size:13px}
.top .csv{margin-left:auto}
.cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:14px}
.card{background:#fff;border:1px solid #e9e0ef;border-radius:14px;padding:16px 18px}
.card span{display:block;color:#786c82;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:.04em}
.card strong{display:block;margin-top:4px;font-size:26px;font-weight:700}
.card small{color:#786c82}
.panel{background:#fff;border:1px solid #e9e0ef;border-radius:14px;padding:16px 18px;margin-bottom:14px}
.bars{display:grid;gap:6px}
.bar{display:grid;grid-template-columns:54px 1fr 44px;align-items:center;gap:10px;color:inherit;text-decoration:none;border-radius:8px;padding:2px 4px}
.bar:hover{background:#f6f1fb}
.track{height:10px;border-radius:999px;background:#f0ebf5;overflow:hidden}
.fill{height:100%;border-radius:999px;background:#f5b400}
.bar em{font-style:normal;color:#786c82;text-align:right}
.filters{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.filters input,.filters select{height:36px;padding:0 10px;border:1px solid #d7cfe0;border-radius:9px;font:inherit;background:#fff}
.filters input{min-width:240px}
.btn{display:inline-flex;align-items:center;height:36px;padding:0 14px;border-radius:9px;border:1px solid #d7cfe0;background:#fff;color:#2f2637;font:inherit;font-weight:600;text-decoration:none;cursor:pointer}
.btn:hover{background:#f6f1fb}
.btn.primary{border:0;color:#fff;background:linear-gradient(115deg,#793bb4,#b92c81 65%,#c43c61)}
table{width:100%;border-collapse:collapse}
th{text-align:left;font-size:12px;color:#786c82;font-weight:600;text-transform:uppercase;letter-spacing:.04em;padding:10px 12px;border-bottom:1px solid #e9e0ef}
td{padding:12px;border-bottom:1px solid #f1ecf5;vertical-align:top}
tr:last-child td{border-bottom:0}
.shop a{color:#5b2a91;font-weight:600;text-decoration:none}
.shop a:hover{text-decoration:underline}
.stars,.card .stars{color:#f5b400;letter-spacing:1px;white-space:nowrap;display:inline;font-size:inherit;text-transform:none}
.stars i{color:#ddd6e4;font-style:normal}
.comment{max-width:460px;white-space:pre-wrap;word-break:break-word}
.muted{color:#a69bb0}
.tag{display:inline-block;padding:1px 8px;border-radius:999px;font-size:12px;font-weight:600;background:#f0ebf5;color:#5b4a6b;text-transform:capitalize}
.tag.pro{background:linear-gradient(115deg,#793bb4,#b92c81);color:#fff}
.tag.basic{background:#efe6fb;color:#6a35a6}
.tag.off{background:#fdecec;color:#b42318}
.tag.on{background:#e7f6ec;color:#1a7f37}
.low td{background:#fffafa}
.empty{padding:40px;text-align:center;color:#786c82}
.error{padding:14px 16px;border-radius:12px;background:#fdecec;color:#8a1c12;margin-bottom:14px}
.pager{display:flex;justify-content:space-between;align-items:center;margin-top:12px;color:#786c82}
@media (max-width:800px){.cards{grid-template-columns:repeat(2,minmax(0,1fr))}.hide-sm{display:none}.filters input{min-width:0;flex:1}}
`;

function Stars({ value }: { value: number }) {
  return (
    <span className="stars" aria-label={`${value} out of 5 stars`}>
      {"★".repeat(value)}
      <i>{"★".repeat(5 - value)}</i>
    </span>
  );
}

export default function TeamFeedback() {
  const d = useLoaderData<typeof loader>();
  const query = (extra: Record<string, string | number>) => {
    const params = new URLSearchParams();
    if (d.rating) params.set("rating", d.rating);
    if (d.q) params.set("q", d.q);
    for (const [k, v] of Object.entries(extra)) {
      if (v === "" || v === undefined) params.delete(k);
      else params.set(k, String(v));
    }
    const s = params.toString();
    return s ? `?${s}` : "?";
  };
  const date = (iso: string) =>
    new Date(iso).toLocaleString("en", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  const maxStar = Math.max(1, ...Object.values(d.byStar));

  return (
    <div className="wrap">
      <style>{CSS}</style>
      <header className="top">
        <span className="logo" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2">
            <rect x="3" y="3" width="18" height="18" rx="5" />
            <circle cx="12" cy="12" r="4" />
          </svg>
        </span>
        <div>
          <h1>Merchant feedback</h1>
          <p>InstaGallery team only · ratings from the Home page popup</p>
        </div>
        <a className="btn csv" href={`/team/feedback/csv${query({ page: "" })}`}>
          Download CSV
        </a>
      </header>

      {d.error && <div className="error">{d.error}</div>}

      <section className="cards">
        <div className="card">
          <span>Average rating</span>
          <strong>{d.average === null ? "–" : d.average.toFixed(2)}</strong>
          {d.average !== null && <Stars value={Math.round(d.average)} />}
        </div>
        <div className="card">
          <span>Responses</span>
          <strong>{d.total}</strong>
          <small>stores gave feedback</small>
        </div>
        <div className="card">
          <span>Happy (4–5★)</span>
          <strong>{d.byStar[4] + d.byStar[5]}</strong>
          <small>{d.total ? Math.round(((d.byStar[4] + d.byStar[5]) / d.total) * 100) : 0}% of responses</small>
        </div>
        <div className="card">
          <span>Need attention (1–3★)</span>
          <strong style={{ color: d.lowCount ? "#b42318" : undefined }}>{d.lowCount}</strong>
          <Link to={query({ rating: "low", page: "" })} style={{ color: "#5b2a91", fontSize: 13 }}>
            Show them →
          </Link>
        </div>
      </section>

      <section className="panel">
        <div className="bars">
          {[5, 4, 3, 2, 1].map((star) => (
            <Link key={star} className="bar" to={query({ rating: String(star), page: "" })} title={`Show ${star}-star feedback`}>
              <span>
                {star} <span className="stars">★</span>
              </span>
              <span className="track">
                <span className="fill" style={{ display: "block", width: `${(d.byStar[star] / maxStar) * 100}%` }} />
              </span>
              <em>{d.byStar[star]}</em>
            </Link>
          ))}
        </div>
      </section>

      <section className="panel">
        <Form method="get" className="filters">
          <input type="search" name="q" defaultValue={d.q} placeholder="Search store, e.g. my-shop.myshopify.com" />
          <select name="rating" defaultValue={d.rating}>
            <option value="">All ratings</option>
            <option value="low">Needs attention (1–3★)</option>
            <option value="high">Happy (4–5★)</option>
            {[5, 4, 3, 2, 1].map((s) => (
              <option key={s} value={s}>
                {s} star{s > 1 ? "s" : ""}
              </option>
            ))}
          </select>
          <button className="btn primary" type="submit">
            Filter
          </button>
          {(d.rating || d.q) && (
            <Link className="btn" to="?">
              Clear
            </Link>
          )}
          <span style={{ marginLeft: "auto", color: "#786c82" }}>
            {d.filtered} result{d.filtered === 1 ? "" : "s"}
          </span>
        </Form>
      </section>

      <section className="panel" style={{ padding: 0, overflow: "hidden" }}>
        {d.rows.length === 0 ? (
          <p className="empty">{d.total === 0 ? "No feedback yet." : "No feedback matches these filters."}</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Store</th>
                <th>Rating</th>
                <th>Comment</th>
                <th className="hide-sm">Plan</th>
                <th className="hide-sm">Status</th>
                <th className="hide-sm">Date</th>
              </tr>
            </thead>
            <tbody>
              {d.rows.map((r) => (
                <tr key={r.shop} className={r.rating <= 3 ? "low" : undefined}>
                  <td className="shop">
                    <a href={`https://${r.shop}`} target="_blank" rel="noopener noreferrer">
                      {r.shop.replace(".myshopify.com", "")}
                    </a>
                    <div className="muted" style={{ fontSize: 12 }}>
                      {r.shop}
                    </div>
                  </td>
                  <td>
                    <Stars value={r.rating} />
                  </td>
                  <td className="comment">{r.comment || <span className="muted">No comment</span>}</td>
                  <td className="hide-sm">
                    <span className={`tag ${r.plan}`}>{r.plan}</span>
                  </td>
                  <td className="hide-sm">
                    <span className={`tag ${r.installed ? "on" : "off"}`}>{r.installed ? "Installed" : "Uninstalled"}</span>
                  </td>
                  <td className="hide-sm" style={{ whiteSpace: "nowrap" }}>
                    {date(r.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {d.pages > 1 && (
        <nav className="pager" aria-label="Pages">
          <span>
            Page {d.page} of {d.pages}
          </span>
          <span style={{ display: "flex", gap: 8 }}>
            {d.page > 1 && (
              <Link className="btn" to={query({ page: d.page - 1 })}>
                ← Newer
              </Link>
            )}
            {d.page < d.pages && (
              <Link className="btn" to={query({ page: d.page + 1 })}>
                Older →
              </Link>
            )}
          </span>
        </nav>
      )}
    </div>
  );
}

// Rendering the error here (not in root) makes React Router use this route's
// `headers`, which keeps the WWW-Authenticate login challenge on the 401.
export function ErrorBoundary() {
  const error = useRouteError();
  const status = isRouteErrorResponse(error) ? error.status : 500;
  const text =
    status === 401
      ? "Login required. Reload the page and enter the team username and password."
      : status === 404
        ? "Not found."
        : "Something went wrong.";
  return (
    <div style={{ fontFamily: "system-ui, sans-serif", padding: 40, color: "#2f2637" }}>
      <h1 style={{ fontSize: 20, margin: "0 0 8px" }}>{status}</h1>
      <p style={{ margin: 0 }}>{text}</p>
    </div>
  );
}
