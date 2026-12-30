import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import type { PreviewProfile } from "./LayoutPreview";

// Live preview of a feed for the feed builder. Mirrors the storefront
// renderer (extensions/instagram-feed/snippets/instafeed-widget.liquid):
// same layouts, post counts, spacing, ratio, radius, fit and shape.

export interface PreviewSettings {
  layout: string;
  title: string;
  showProfile?: boolean;
  aspectRatio: string;
  postFit: string;
  postShape: string;
  cornerRadius: number;
  postSpacing: string;
  postSize: string;
  colsDesktop: number;
  rowsDesktop: number;
  colsMobile: number;
  rowsMobile: number;
  // Feed editor settings (all optional so older callers keep working).
  postsLimit?: number;
  showCounts?: boolean;
  showCaption?: boolean;
  profileAvatar?: boolean;
  profileName?: boolean;
  profileFollow?: boolean;
  profileFollowers?: boolean;
  profilePosts?: boolean;
  showTitle?: boolean;
  titleSize?: number | null;
  titleWeight?: string;
  titleColor?: string;
  titleAlign?: string;
  showSubtitle?: boolean;
  subtitle?: string;
  subtitleSize?: number | null;
  subtitleColor?: string;
  headingGap?: number;
  postGap?: number | null;
  paddingTop?: number;
  paddingBottom?: number;
  storiesColsDesktop?: number;
  storiesColsMobile?: number;
  /** Auto scroll layout. */
  marqueeSpeed?: string;
  marqueeDirection?: string;
  marqueePauseButton?: boolean;
  background?: string;
  bgColor?: string;
}

export interface PreviewPost {
  key: string;
  thumb: string | null;
  isVideo: boolean;
  productCount: number;
  caption: string | null;
  likeCount?: number | null;
  commentsCount?: number | null;
}

export type Device = "mobile" | "desktop";

/** An active Instagram story for the Stories bar. */
export interface PreviewStory {
  key: string;
  thumb: string | null;
  isVideo: boolean;
}

const SPACING: Record<string, number> = { none: 0, small: 8, medium: 16, large: 24 };
export const FONT_WEIGHTS: Record<string, number> = { normal: 400, medium: 500, semibold: 600, bold: 700 };

/** Gap between posts in px: the editor's value, or the older named preset. */
export function postGapPx(settings: Pick<PreviewSettings, "postGap" | "postSpacing">): number {
  if (typeof settings.postGap === "number") return settings.postGap;
  return SPACING[settings.postSpacing] ?? 8;
}

function formatCount(value: number) {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (value >= 10_000) return `${Math.round(value / 1000)}K`;
  if (value >= 1000) return `${(value / 1000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(value);
}

const SIZE: Record<string, number> = { small: 80, medium: 140, large: 220, xlarge: 300 };

/** How many posts a layout shows; mirrors the storefront. */
export function postsNeeded(settings: PreviewSettings, device: Device): number | null {
  const cols = device === "mobile" ? settings.colsMobile : settings.colsDesktop;
  const rows = device === "mobile" ? settings.rowsMobile : settings.rowsDesktop;
  switch (settings.layout) {
    case "grid":
    case "masonry":
    case "stories":
    case "shop_grid":
      return cols * rows;
    case "scattered":
      return device === "mobile" ? cols * 2 : 6;
    case "highlight":
      // Phones: featured post + a cols x rows grid. Desktop scrolls through all.
      return device === "mobile" ? 1 + cols * rows : null;
    default:
      return null;
  }
}

function ratioCss(value: string) {
  return (value || "3:4").replace(":", " / ");
}

const BAG = (
  <svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
    <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
    <path d="M3 6h18M16 10a4 4 0 0 1-8 0" />
  </svg>
);

function Tile({
  post,
  ratio,
  radius,
  fit,
  natural,
  style,
  showCounts,
}: {
  post: PreviewPost;
  ratio: string;
  radius: string;
  fit: string;
  natural?: boolean;
  style?: CSSProperties;
  showCounts?: boolean;
}) {
  const hasCounts = showCounts && (typeof post.likeCount === "number" || typeof post.commentsCount === "number");
  return (
    <div
      style={{
        position: "relative",
        borderRadius: radius,
        overflow: "hidden",
        background: post.isVideo ? "#2a2a2a" : "#ececec",
        aspectRatio: natural && post.thumb ? undefined : ratio,
        minWidth: 0,
        ...style,
      }}
    >
      {post.thumb ? (
        <img
          src={post.thumb}
          alt=""
          style={{
            display: "block",
            width: "100%",
            height: natural ? "auto" : "100%",
            objectFit: fit === "contain" ? "contain" : "cover",
          }}
        />
      ) : null}
      {post.isVideo && (
        <span
          style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            transform: "translate(-50%,-50%)",
            width: 24,
            height: 24,
            borderRadius: "50%",
            background: "rgba(0,0,0,0.45)",
            color: "#fff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 10,
          }}
        >
          ▶
        </span>
      )}
      {post.productCount > 0 && (
        <span
          style={{
            position: "absolute",
            left: 6,
            bottom: 6,
            display: "inline-flex",
            alignItems: "center",
            gap: 3,
            height: 18,
            padding: "0 6px",
            borderRadius: 999,
            background: "rgba(255,255,255,0.95)",
            color: "#111",
            fontSize: 10,
            fontWeight: 700,
            boxShadow: "0 1px 4px rgba(0,0,0,0.2)",
          }}
        >
          {BAG}
          {post.productCount}
        </span>
      )}
      {hasCounts && (
        <span
          style={{
            position: "absolute",
            top: 6,
            right: 6,
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            height: 18,
            padding: "0 6px",
            borderRadius: 999,
            background: "rgba(0,0,0,0.55)",
            color: "#fff",
            fontSize: 10,
            fontWeight: 600,
          }}
        >
          {typeof post.likeCount === "number" && <span>♥ {formatCount(post.likeCount)}</span>}
          {typeof post.commentsCount === "number" && <span>💬 {formatCount(post.commentsCount)}</span>}
        </span>
      )}
    </div>
  );
}

function Skeleton({ width, height = 8 }: { width: string | number; height?: number }) {
  return <div style={{ width, height, borderRadius: 4, background: "#ededed" }} />;
}

function Frame({ device, children }: { device: Device; children: ReactNode }) {
  if (device === "mobile") {
    return (
      <div
        style={{
          width: 340,
          height: 660,
          margin: "0 auto",
          borderRadius: 40,
          border: "10px solid #f0f0f0",
          boxShadow: "0 0 0 1px #e1e1e1, 0 20px 50px rgba(0,0,0,0.08)",
          background: "#fff",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 22px 6px", fontSize: 10, fontWeight: 600 }}>
          <span>9:41</span>
          <span style={{ width: 70, height: 16, borderRadius: 10, background: "#ececec" }} />
          <span>●●●</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 16px 12px" }}>
          <Skeleton width={56} height={14} />
          <div style={{ display: "flex", gap: 6 }}>
            <Skeleton width={22} />
            <Skeleton width={22} />
            <Skeleton width={22} />
          </div>
          <span style={{ width: 16, height: 16, borderRadius: "50%", background: "#ececec" }} />
        </div>
        <div style={{ flex: 1, overflowY: "auto", overflowX: "hidden", padding: "4px 12px 16px" }}>{children}</div>
      </div>
    );
  }
  return (
    <div
      style={{
        width: "100%",
        maxWidth: 980,
        margin: "0 auto",
        borderRadius: 12,
        border: "1px solid #e1e1e1",
        background: "#fff",
        overflow: "hidden",
        boxShadow: "0 20px 50px rgba(0,0,0,0.08)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "10px 14px", background: "#f6f6f6", borderBottom: "1px solid #e8e8e8" }}>
        {["#ff5f57", "#febc2e", "#28c840"].map((c) => (
          <span key={c} style={{ width: 10, height: 10, borderRadius: "50%", background: c }} />
        ))}
        <span style={{ flex: 1, height: 18, marginLeft: 12, borderRadius: 6, background: "#fff", border: "1px solid #e6e6e6" }} />
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 24px" }}>
        <Skeleton width={90} height={14} />
        <div style={{ display: "flex", gap: 14 }}>
          <Skeleton width={40} />
          <Skeleton width={40} />
          <Skeleton width={40} />
        </div>
        <Skeleton width={60} />
      </div>
      <div style={{ padding: "8px 24px 28px", maxHeight: 620, overflowY: "auto" }}>{children}</div>
    </div>
  );
}

function Arrow({
  side,
  onClick,
  disabled,
}: {
  side: "left" | "right";
  /** Pages the preview like the storefront's arrows. */
  onClick?: () => void;
  disabled?: boolean;
}) {
  const Tag = onClick ? "button" : "span";
  return (
    <Tag
      {...(onClick
        ? { type: "button" as const, onClick, disabled, "aria-label": side === "left" ? "Previous" : "Next" }
        : { "aria-hidden": true })}
      style={{
        border: "none",
        padding: 0,
        color: "#303030",
        cursor: onClick && !disabled ? "pointer" : "default",
        opacity: disabled ? 0.45 : 1,
        position: "absolute",
        top: "50%",
        [side]: 4,
        transform: "translateY(-50%)",
        width: 24,
        height: 24,
        borderRadius: "50%",
        background: "rgba(255,255,255,0.92)",
        boxShadow: "0 2px 8px rgba(0,0,0,0.2)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: 14,
        zIndex: 20,
      }}
    >
      {side === "left" ? "‹" : "›"}
    </Tag>
  );
}

function Avatar({ profile, size }: { profile?: PreviewProfile; size: number }) {
  return (
    <span
      style={{
        flex: "none",
        width: size,
        height: size,
        borderRadius: "50%",
        overflow: "hidden",
        background: "#dcdcdc",
        display: "inline-flex",
      }}
    >
      {profile?.avatar ? <img src={profile.avatar} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : null}
    </span>
  );
}

type ProfileParts = Pick<
  PreviewSettings,
  "profileAvatar" | "profileName" | "profileFollow" | "profileFollowers" | "profilePosts"
>;

function ProfileHeader({
  profile,
  device,
  parts,
  pill,
}: {
  profile?: PreviewProfile;
  device: Device;
  parts: ProfileParts;
  /** Stories bar: "Follow" as a black pill button. */
  pill?: boolean;
}) {
  if (!profile) return null;
  const small = device === "mobile";
  const on = (value: boolean | undefined) => value !== false;
  // Fixed cells (like the storefront) so hiding one part doesn't shuffle the rest.
  const cell = (column: number, row: number): CSSProperties => ({ gridColumn: column, gridRow: row });
  const hasText = on(parts.profileName) || on(parts.profileFollow) || on(parts.profileFollowers) || on(parts.profilePosts);
  // Phones (like the storefront): avatar left, details across the full width
  // with the right column right-aligned. Desktop: a compact centred row.
  const nowrap: CSSProperties = { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };
  const right: CSSProperties = small ? { textAlign: "right" } : {};
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: small ? "flex-start" : "center", gap: small ? 10 : 14, textAlign: "left" }}>
      {on(parts.profileAvatar) && <Avatar profile={profile} size={small ? 38 : 48} />}
      {hasText && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: small ? "minmax(0, 1fr) auto" : "auto auto",
            columnGap: small ? 12 : 22,
            rowGap: 2,
            alignItems: "baseline",
            flex: small ? 1 : undefined,
            minWidth: 0,
          }}
        >
          {on(parts.profileName) && (
            <strong style={{ ...cell(1, 1), ...nowrap, fontSize: small ? 13 : 13, color: "#111" }}>{profile.name}</strong>
          )}
          {on(parts.profileFollow) && !pill && (
            <span style={{ ...cell(2, 1), ...right, fontSize: 13, fontWeight: 600, color: "#0064e0" }}>{profile.follow}</span>
          )}
          {on(parts.profileFollowers) && (
            <span style={{ ...cell(1, 2), ...nowrap, fontSize: 12, color: "#444" }}>{profile.followers}</span>
          )}
          {on(parts.profilePosts) && (
            <span style={{ ...cell(2, 2), ...right, fontSize: 12, color: "#444" }}>{profile.posts}</span>
          )}
        </div>
      )}
      {pill && on(parts.profileFollow) && (
        <span
          style={{
            flex: "none",
            padding: small ? "5px 12px" : "6px 16px",
            borderRadius: 8,
            background: "#262626",
            color: "#fff",
            fontSize: 12,
            fontWeight: 600,
          }}
        >
          {profile.follow}
        </span>
      )}
    </div>
  );
}

function Dots({ count, active = 0, onSelect }: { count: number; active?: number; onSelect?: (index: number) => void }) {
  return (
    <div style={{ display: "flex", justifyContent: "center", gap: 5, marginTop: 10 }}>
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          onClick={onSelect ? () => onSelect(i) : undefined}
          aria-hidden="true"
          style={{
            width: i === active ? 16 : 6,
            height: 6,
            borderRadius: 999,
            background: i === active ? "#303030" : "#d4d4d4",
            cursor: onSelect ? "pointer" : "default",
            transition: "width 200ms",
          }}
        />
      ))}
    </div>
  );
}

// Layouts whose posts can show their caption underneath (same as the storefront).
// Masonry's repeating mix of post shapes (same order as instafeed.css).
const MASONRY_RATIOS = ["4 / 5", "2 / 3", "1 / 1", "3 / 4", "2 / 3", "1 / 1", "4 / 5"];

export const CAPTION_LAYOUTS = new Set(["grid", "slider", "marquee", "masonry", "stories", "stacked", "shop_grid", "shop_slider", "reels"]);

function ProfileCard({
  profile,
  title,
  style,
  hideTitle,
}: {
  profile?: PreviewProfile;
  title: string;
  style?: CSSProperties;
  hideTitle?: boolean;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 4,
        padding: "18px 14px",
        borderRadius: 12,
        background: "linear-gradient(180deg, #ffffff 0%, #f7f3ee 100%)",
        border: "1px solid #eeeae4",
        boxShadow: "0 4px 14px rgba(0,0,0,0.06)",
        textAlign: "center",
        color: "#111",
        minWidth: 0,
        ...style,
      }}
    >
      <Avatar profile={profile} size={48} />
      {profile && <strong style={{ fontSize: 12, marginTop: 4 }}>{profile.name}</strong>}
      {!hideTitle && <span style={{ fontSize: 16, fontWeight: 700, margin: "8px 0 6px" }}>{title || profile?.title}</span>}
      {profile && <span style={{ fontSize: 11, color: "#444" }}>{profile.followers}</span>}
      {profile && <span style={{ fontSize: 11, color: "#444" }}>{profile.posts}</span>}
      {profile && (
        <span style={{ marginTop: 8, padding: "5px 14px", borderRadius: 999, background: "#111", color: "#fff", fontSize: 11, fontWeight: 600 }}>
          {profile.follow}
        </span>
      )}
    </div>
  );
}

function ProductStrip() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, padding: 6, marginTop: 6, border: "1px solid #ececec", borderRadius: 8 }}>
      <span style={{ width: 22, height: 22, borderRadius: 4, background: "#ead7c3", flex: "none" }} />
      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
        <Skeleton width="80%" height={6} />
        <Skeleton width="45%" height={6} />
      </div>
      <span style={{ width: 22, height: 12, borderRadius: 4, background: "#222", flex: "none" }} />
    </div>
  );
}

export default function FeedPreview({
  settings,
  device,
  posts,
  emptyText,
  profile,
  stories = [],
}: {
  settings: PreviewSettings;
  device: Device;
  posts: PreviewPost[];
  emptyText: string;
  profile?: PreviewProfile;
  stories?: PreviewStory[];
}) {
  const isCircle = settings.postShape === "circle";
  const ratio = isCircle ? "1 / 1" : ratioCss(settings.aspectRatio);
  const radius = isCircle ? "9999px" : `${settings.cornerRadius || 0}px`;
  const gap = postGapPx(settings);
  const cols = Math.max(1, device === "mobile" ? settings.colsMobile : settings.colsDesktop);
  const rows = Math.max(1, device === "mobile" ? settings.rowsMobile : settings.rowsDesktop);
  const needed = postsNeeded(settings, device);
  // Shoppable layouts lead with posts that have tagged products.
  // The feed's "Number of posts" caps what the storefront loads.
  const pool = posts.slice(0, Math.max(1, settings.postsLimit ?? posts.length));
  // The video feed leads with videos, like the storefront.
  const ordered = settings.layout === "shop_grid" || settings.layout === "shop_slider"
    ? [...pool.filter((p) => p.productCount > 0), ...pool.filter((p) => p.productCount === 0)]
    : settings.layout === "reels"
      ? [...pool.filter((p) => p.isVideo), ...pool.filter((p) => !p.isVideo)]
      : pool;
  const shown = needed === null ? ordered.slice(0, 12) : ordered.slice(0, needed);
  const withCaption = Boolean(settings.showCaption) && CAPTION_LAYOUTS.has(settings.layout);
  // Arrows and dots page through the posts, like the storefront. Back to
  // the first page when the layout, device or columns change.
  const [page, setPage] = useState(0);
  // Auto scroll: paused by its button, or while the pointer is over it.
  const [marqueePaused, setMarqueePaused] = useState(false);
  const [marqueeHover, setMarqueeHover] = useState(false);
  useEffect(() => setPage(0), [settings.layout, device, cols, shown.length]);
  /** Arrows + dots for `pages` pages (the current one clamped). */
  const pager = (pages: number) => {
    const current = Math.min(page, Math.max(0, pages - 1));
    return {
      current,
      arrows: (
        <>
          <Arrow side="left" disabled={current === 0} onClick={() => setPage(Math.max(0, current - 1))} />
          <Arrow side="right" disabled={current >= pages - 1} onClick={() => setPage(Math.min(pages - 1, current + 1))} />
        </>
      ),
      dots: <Dots count={Math.min(pages, 8)} active={Math.min(current, 7)} onSelect={(i) => setPage(i)} />,
    };
  };
  /**
   * A sliding track showing page `current` of `slots` posts. The last page
   * stops at the last post, so it is always full (no empty space after it).
   */
  const trackStyle = (current: number, slots: number, total: number): CSSProperties => {
    const first = Math.max(0, Math.min(current * slots, total - slots));
    return {
      display: "flex",
      gap,
      transform: `translateX(calc(${-first} * (100% + ${gap}px) / ${slots}))`,
      transition: "transform 350ms ease",
    };
  };
  const tile = (post: PreviewPost, style?: CSSProperties, natural?: boolean, ownRatio?: string) => {
    const tileRatio = ownRatio ?? ratio;
    if (withCaption && post.caption) {
      // The layout style moves to a wrapper; the caption sits under the image.
      return (
        <div key={post.key} style={{ minWidth: 0, ...style }}>
          <Tile post={post} ratio={tileRatio} radius={radius} fit={settings.postFit} natural={natural} showCounts={settings.showCounts} />
          <p
            style={{
              margin: "6px 2px 0",
              fontSize: 11,
              lineHeight: 1.4,
              color: "#444",
              overflow: "hidden",
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
            }}
          >
            {post.caption}
          </p>
        </div>
      );
    }
    return (
      <Tile key={post.key} post={post} ratio={tileRatio} radius={radius} fit={settings.postFit} natural={natural} style={style} showCounts={settings.showCounts} />
    );
  };

  let body: ReactNode;
  if (posts.length === 0) {
    body = (
      <div style={{ padding: "40px 12px", textAlign: "center", color: "#8a8a8a", fontSize: 13 }}>{emptyText}</div>
    );
  } else {
    switch (settings.layout) {
      case "slider": {
        // Same rule as the storefront: every post is one column wide (with
        // fewer posts than columns the rest of the row stays empty); more
        // posts than columns get arrows and page dots.
        const slots = Math.max(1, cols);
        const pages = Math.ceil(shown.length / slots);
        const nav = pager(pages);
        body = (
          <div>
            <div style={{ position: "relative" }}>
              <div style={{ overflow: "hidden" }}>
                <div style={trackStyle(nav.current, slots, shown.length)}>
                  {shown.map((post) =>
                    tile(post, {
                      flex: "none",
                      width: `calc((100% - ${gap * (slots - 1)}px) / ${slots})`,
                    }),
                  )}
                </div>
              </div>
              {pages > 1 && nav.arrows}
            </div>
            {pages > 1 && nav.dots}
          </div>
        );
        break;
      }
      case "marquee": {
        // Same as the storefront: `cols` posts in view, the row glides on its
        // own and loops (two copies, the second picks up where the first ends).
        const slots = Math.max(1, cols);
        const loop: PreviewPost[] = [];
        while (loop.length < Math.max(slots, shown.length)) loop.push(...shown);
        const seconds = { slow: 6, normal: 4, fast: 2.5 }[settings.marqueeSpeed ?? "normal"] ?? 4;
        const width = `calc((100cqw - ${gap * (slots - 1)}px) / ${slots})`;
        body = (
          <div
            style={{ position: "relative", overflow: "hidden", containerType: "inline-size" }}
            onMouseEnter={() => setMarqueeHover(true)}
            onMouseLeave={() => setMarqueeHover(false)}
          >
            <style>{"@keyframes instafeedPreviewMarquee{from{transform:translateX(0)}to{transform:translateX(-50%)}}"}</style>
            <div
              style={{
                display: "flex",
                width: "max-content",
                animation: `instafeedPreviewMarquee ${loop.length * seconds}s linear infinite`,
                animationDirection: settings.marqueeDirection === "right" ? "reverse" : "normal",
                animationPlayState: marqueePaused || marqueeHover ? "paused" : "running",
              }}
            >
              {[0, 1].flatMap((copy) =>
                loop.map((post, i) => (
                  <div key={`${copy}-${i}-${post.key}`} style={{ flex: "none", width, marginRight: gap }}>
                    {tile(post)}
                  </div>
                )),
              )}
            </div>
            {settings.marqueePauseButton !== false && (
              <button
                type="button"
                onClick={() => setMarqueePaused((value) => !value)}
                aria-label={marqueePaused ? "Play" : "Pause"}
                style={{
                  position: "absolute",
                  right: 8,
                  bottom: 8,
                  zIndex: 20,
                  width: 26,
                  height: 26,
                  border: "none",
                  padding: 0,
                  borderRadius: "50%",
                  background: "rgba(255,255,255,0.95)",
                  boxShadow: "0 2px 8px rgba(0,0,0,0.2)",
                  color: "#303030",
                  fontSize: 11,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {marqueePaused ? "▶" : "❚❚"}
              </button>
            )}
          </div>
        );
        break;
      }
      case "masonry":
        body = (
          <div style={{ columnCount: Math.max(1, Math.min(cols, shown.length)), columnGap: gap }}>
            {/* Posts of different heights, like the storefront (most photos
                share one shape, so their own shape would look like a grid). */}
            {shown.map((post, i) =>
              tile(post, { breakInside: "avoid", marginBottom: gap }, false, isCircle ? ratio : MASONRY_RATIOS[i % MASONRY_RATIOS.length]),
            )}
          </div>
        );
        break;
      case "highlight": {
        if (device === "mobile") {
          // Featured post full width, then the grid.
          body = (
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap }}>
              {shown.map((post, i) => tile(post, i === 0 ? { gridColumn: "1 / -1" } : undefined))}
            </div>
          );
          break;
        }
        // Desktop, like the storefront: pages of one featured post (2x2) plus
        // two rows of (columns - 1) small posts; the first page is shown.
        const smallCols = Math.max(1, cols - 1);
        const perPage = 1 + smallCols * 2;
        const pages = Math.ceil(shown.length / perPage);
        const hlNav = pager(pages);
        const shadow = "0 6px 14px rgba(0,0,0,0.1)";
        body = (
          <div>
            <div style={{ position: "relative" }}>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: `repeat(${smallCols + 2}, minmax(0, 1fr))`,
                  gap,
                  alignItems: "start",
                  padding: "4px 0 10px",
                }}
              >
                {shown.slice(hlNav.current * perPage, (hlNav.current + 1) * perPage).map((post, i) =>
                  tile(post, i === 0 ? { gridColumn: "span 2", gridRow: "span 2", boxShadow: shadow } : { boxShadow: shadow }),
                )}
              </div>
              {pages > 1 && hlNav.arrows}
            </div>
            {pages > 1 && hlNav.dots}
          </div>
        );
        break;
      }
      case "collage": {
        // Same as the storefront: big post in the centre, small posts on both
        // sides (nearest first, alternating), 9 per page; the first page shown.
        const pages = Math.ceil(shown.length / 9);
        const clNav = pager(pages);
        const pagePosts = shown.slice(clNav.current * 9, clNav.current * 9 + 9);
        const sides = pagePosts.length - 1 > 4 ? 2 : 1;
        const clCols = sides * 2 + 2;
        const slots = [
          [sides, 1], [sides + 3, 1], [sides, 2], [sides + 3, 2],
          [sides - 1, 1], [sides + 4, 1], [sides - 1, 2], [sides + 4, 2],
        ];
        body = (
          <div>
            <div style={{ position: "relative", display: "flex", justifyContent: "center" }}>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: `repeat(${clCols}, minmax(0, 1fr))`,
                  gap,
                  alignItems: "start",
                  width: `${(clCols / 6) * 100}%`,
                }}
              >
                {pagePosts.map((post, i) =>
                  tile(
                    post,
                    i === 0
                      ? { gridColumn: `${sides + 1} / span 2`, gridRow: "1 / span 2" }
                      : { gridColumn: String(slots[i - 1][0]), gridRow: String(slots[i - 1][1]) },
                  ),
                )}
              </div>
              {pages > 1 && clNav.arrows}
            </div>
            {pages > 1 && clNav.dots}
          </div>
        );
        break;
      }
      case "coverflow": {
        // Same geometry as the storefront: centre post full size, neighbours
        // scaled to 0.9 and tilted 14deg toward it.
        // Arrows move the centre post (starting where the storefront does).
        const start = Math.min(Math.floor((shown.length - 1) / 2), 2);
        const cfNav = pager(shown.length);
        const center = Math.min(shown.length - 1, (start + cfNav.current) % Math.max(1, shown.length));
        const visible = [center - 1, center, center + 1].filter((i) => i >= 0 && i < shown.length);
        const width = device === "mobile" ? "33%" : "34%";
        body = (
          <div style={{ position: "relative", overflow: "hidden", padding: "6px 0" }}>
            <div style={{ display: "grid", justifyItems: "center", alignItems: "center", perspective: 1400 }}>
              {visible.map((i) => {
                const offset = i - center;
                return tile(shown[i], {
                  gridArea: "1 / 1",
                  width,
                  zIndex: 10 - Math.abs(offset),
                  transform:
                    offset === 0
                      ? "none"
                      : `translateX(calc(${offset * 96}% + ${offset * gap}px)) scale(0.9) rotateY(${-offset * 14}deg)`,
                });
              })}
            </div>
            {shown.length > 1 && (
              <>
                <Arrow
                  side="left"
                  disabled={center === 0}
                  onClick={() => setPage(Math.max(-start, cfNav.current - 1))}
                />
                <Arrow
                  side="right"
                  disabled={center >= shown.length - 1}
                  onClick={() => setPage(cfNav.current + 1)}
                />
              </>
            )}
          </div>
        );
        break;
      }
      case "list": {
        const size = Math.min(SIZE[settings.postSize] ?? 140, device === "mobile" ? 110 : 220);
        body = (
          <div style={{ display: "flex", flexDirection: "column", gap }}>
            {shown.slice(0, 6).map((post) => (
              <div key={post.key} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                {tile(post, { width: size, flex: "none" })}
                <p style={{ margin: 0, fontSize: 12, lineHeight: 1.4, color: "#333", overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical" }}>
                  {post.caption || ""}
                </p>
              </div>
            ))}
          </div>
        );
        break;
      }
      case "floating":
        body = (
          <div style={{ position: "relative", minHeight: device === "mobile" ? 480 : 420 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <Skeleton width="60%" height={14} />
              <Skeleton width="90%" />
              <Skeleton width="80%" />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 10 }}>
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} style={{ aspectRatio: "1 / 1", borderRadius: 8, background: "#f2f2f2" }} />
                ))}
              </div>
            </div>
            <div style={{ position: "absolute", right: 4, bottom: 4, width: device === "mobile" ? 68 : 90 }}>
              {tile(posts[0], {
                aspectRatio: "1 / 1",
                border: "3px solid #fff",
                boxShadow: "0 6px 20px rgba(0,0,0,0.28)",
              })}
            </div>
          </div>
        );
        break;
      case "stories": {
        // Real active stories (last 24 hours); no bar when there are none,
        // like the storefront. "Stories > Columns" sets circles per row.
        const storyCols = Math.max(3, (device === "mobile" ? settings.storiesColsMobile : settings.storiesColsDesktop) ?? (device === "mobile" ? 5 : 6));
        body = (
          <>
            {stories.length > 0 && (
              <div
                style={{
                  display: "flex",
                  gap: 12,
                  overflow: "hidden",
                  marginBottom: 14,
                  padding: 3,
                  justifyContent: stories.length < storyCols ? "center" : "flex-start",
                }}
              >
                {stories.map((story) => (
                  <span
                    key={`story-${story.key}`}
                    style={{
                      flex: "none",
                      width: `min(72px, calc((100% - ${(storyCols - 1) * 12}px) / ${storyCols}))`,
                      aspectRatio: "1 / 1",
                      borderRadius: "50%",
                      padding: 2,
                      background: "linear-gradient(45deg,#f9ce34,#ee2a7b,#6228d7)",
                    }}
                  >
                    <span style={{ display: "block", width: "100%", height: "100%", borderRadius: "50%", border: "2px solid #fff", overflow: "hidden", background: story.isVideo ? "#2a2a2a" : "#ececec" }}>
                      {story.thumb ? <img src={story.thumb} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : null}
                    </span>
                  </span>
                ))}
              </div>
            )}
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap }}>
              {shown.map((post) => tile(post))}
            </div>
          </>
        );
        break;
      }
      case "carousel": {
        // Same as the storefront: big post + the next two at 2 : 1 : 1, height
        // = the big post's height at the feed's ratio (phones and desktop).
        const items = shown.slice(0, 3);
        const [rw, rh] = (isCircle ? "1:1" : settings.aspectRatio || "3:4").split(":").map(Number);
        const heroShare = 2 / (2 + Math.max(0, items.length - 1));
        const trackRatio = ((rw || 3) / (rh || 4)) / heroShare;
        body = (
          <div style={{ position: "relative" }}>
            <div style={{ display: "flex", gap, aspectRatio: String(trackRatio) }}>
              {items.map((post, i) =>
                tile(post, { flex: `${i === 0 ? 2 : 1} 1 0`, minWidth: 0, aspectRatio: "auto", height: "100%" }),
              )}
            </div>
            {/* First post is the big one, so only "next" shows (like the storefront). */}
            {shown.length > 1 && <Arrow side="right" />}
          </div>
        );
        break;
      }
      case "stacked": {
        const rowHeightGuess = device === "mobile" ? 150 : 200;
        body = (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
              gap,
              maxHeight: rowHeightGuess * rows + gap * (rows - 1),
              overflowY: "auto",
            }}
          >
            {shown.map((post) => tile(post))}
          </div>
        );
        break;
      }
      case "split": {
        // Same as the storefront: desktop = card + (Columns - 1) columns,
        // phones = profile-row card on top + Columns; 2 rows only when needed.
        const isPhone = device === "mobile";
        const base = isPhone ? Math.max(1, cols) : Math.max(2, cols - 1);
        const rowsN = shown.length > base ? 2 : 1;
        const perRow = Math.max(1, Math.min(base, Math.ceil(shown.length / rowsN)));
        const overflow = shown.length > perRow * rowsN;
        const titleText = (settings.showTitle !== false && settings.title) || profile?.title || "";
        body = (
          <div style={{ display: "flex", gap: gap + 4, flexDirection: isPhone ? "column" : "row", alignItems: "stretch" }}>
            {isPhone ? (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                  padding: "12px 14px",
                  borderRadius: 12,
                  background: "linear-gradient(180deg, #ffffff 0%, #f7f3ee 100%)",
                  border: "1px solid #eeeae4",
                  boxShadow: "0 4px 14px rgba(0,0,0,0.06)",
                }}
              >
                <ProfileHeader profile={profile} device={device} parts={settings} />
                <strong style={{ textAlign: "center", fontSize: 16 }}>{titleText}</strong>
              </div>
            ) : (
              <ProfileCard profile={profile} title={settings.showTitle !== false ? settings.title : ""} style={{ flex: "0 0 34%" }} />
            )}
            <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
              <div
                style={{
                  display: "grid",
                  gridTemplateRows: `repeat(${rowsN}, auto)`,
                  gridAutoFlow: "column",
                  gridAutoColumns: `calc((100% - ${gap * (perRow - 1)}px) / ${perRow})`,
                  gap,
                  overflow: "hidden",
                }}
              >
                {shown.map((post) => tile(post))}
              </div>
              {overflow && <Arrow side="right" />}
            </div>
          </div>
        );
        break;
      }
      case "scattered": {
        if (device === "mobile") {
          // Same as the storefront: a row of posts, the profile bar, another row.
          const row = (items: PreviewPost[]) => (
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap }}>
              {items.map((post) => tile(post))}
            </div>
          );
          const top = shown.slice(0, cols);
          const bottom = shown.slice(cols, cols * 2);
          body = (
            <div style={{ display: "flex", flexDirection: "column", gap }}>
              {row(top)}
              <div
                style={{
                  padding: "12px 14px",
                  borderRadius: 12,
                  background: "linear-gradient(180deg, #ffffff 0%, #f7f3ee 100%)",
                  border: "1px solid #eeeae4",
                  boxShadow: "0 4px 14px rgba(0,0,0,0.06)",
                }}
              >
                <ProfileHeader profile={profile} device={device} parts={settings} />
              </div>
              {bottom.length > 0 && row(bottom)}
            </div>
          );
          break;
        }
        // Desktop: three equal columns, the profile card under the middle post.
        const scCols: PreviewPost[][] = [[], [], []];
        const slots = [0, 1, 2, 0, 2, 1];
        shown.slice(0, 6).forEach((post, i) => scCols[slots[i]].push(post));
        body = (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap, alignItems: "start" }}>
            {scCols.map((items, c) => (
              <div key={c} style={{ display: "flex", flexDirection: "column", gap }}>
                {items[0] && tile(items[0])}
                {c === 1 && <ProfileCard profile={profile} title="" hideTitle />}
                {items.slice(1).map((post) => tile(post))}
              </div>
            ))}
          </div>
        );
        break;
      }
      case "shop_grid":
        body = (
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap }}>
            {shown.map((post) => (
              <div key={post.key} style={{ minWidth: 0 }}>
                {tile(post)}
                {post.productCount > 0 && <ProductStrip />}
              </div>
            ))}
          </div>
        );
        break;
      case "shop_slider": {
        const slots = Math.max(1, Math.min(cols, shown.length));
        const ssNav = pager(Math.ceil(shown.length / slots));
        body = (
          <div style={{ position: "relative" }}>
            <div style={{ overflow: "hidden" }}>
              <div style={trackStyle(ssNav.current, slots, shown.length)}>
                {shown.map((post) => (
                  <div key={post.key} style={{ flex: "none", minWidth: 0, width: `calc((100% - ${gap * (slots - 1)}px) / ${slots})` }}>
                    {tile(post)}
                    {post.productCount > 0 && <ProductStrip />}
                  </div>
                ))}
              </div>
            </div>
            {shown.length > slots && ssNav.arrows}
          </div>
        );
        break;
      }
      case "reels": {
        // Shoppable video feed: tall cards in a sideways row, the caption and
        // first product on the card (the storefront opens a full-screen player).
        const slots = Math.max(1, Math.min(cols, shown.length));
        const reelsNav = pager(Math.ceil(shown.length / slots));
        body = (
          <div>
            <div style={{ position: "relative" }}>
              <div style={{ overflow: "hidden" }}>
                <div style={trackStyle(reelsNav.current, slots, shown.length)}>
                  {shown.map((post) => (
                    <div
                      key={post.key}
                      style={{ position: "relative", flex: "none", minWidth: 0, width: `calc((100% - ${gap * (slots - 1)}px) / ${slots})` }}
                    >
                      <Tile post={{ ...post, productCount: 0 }} ratio={ratio} radius={radius} fit={settings.postFit} />
                      {(withCaption && post.caption) || post.productCount > 0 ? (
                        <div
                          style={{
                            position: "absolute",
                            left: 0,
                            right: 0,
                            bottom: 0,
                            padding: "28px 8px 8px",
                            borderRadius: `0 0 ${radius} ${radius}`,
                            background: "linear-gradient(to top, rgba(0,0,0,0.7), rgba(0,0,0,0))",
                            display: "flex",
                            flexDirection: "column",
                            gap: 6,
                          }}
                        >
                          {withCaption && post.caption && (
                            <span
                              style={{
                                color: "#fff",
                                fontSize: 10,
                                lineHeight: 1.35,
                                overflow: "hidden",
                                display: "-webkit-box",
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: "vertical",
                              }}
                            >
                              {post.caption}
                            </span>
                          )}
                          {post.productCount > 0 && (
                            <div style={{ background: "rgba(255,255,255,0.95)", borderRadius: 8 }}>
                              <ProductStrip />
                            </div>
                          )}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
              {shown.length > slots && reelsNav.arrows}
            </div>
            {shown.length > slots && reelsNav.dots}
          </div>
        );
        break;
      }
      case "grid":
      default: {
        // Same as the storefront: never more columns than posts.
        const gridCols = Math.max(1, Math.min(cols, shown.length));
        body = (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${gridCols}, minmax(0, 1fr))`,
              gap,
              margin: "0 auto",
              maxWidth: gridCols < cols ? `calc(${gridCols} * 340px + ${(gridCols - 1) * gap}px)` : undefined,
            }}
          >
            {shown.map((post) => tile(post))}
          </div>
        );
      }
    }
  }

  const isFloating = settings.layout === "floating";
  // Split profile and Scattered collage show the profile inside the layout.
  const hasProfileCard = settings.layout === "split" || settings.layout === "scattered";

  const mobile = device === "mobile";
  const background = settings.background ?? "transparent";
  const sidePad = background === "transparent" ? 0 : mobile ? 14 : 24;
  const vPad = (value: number | undefined) => value ?? 28;
  const boxStyle: CSSProperties | undefined = isFloating
    ? undefined
    : {
        paddingTop: vPad(settings.paddingTop),
        paddingBottom: vPad(settings.paddingBottom),
        paddingLeft: sidePad,
        paddingRight: sidePad,
        borderRadius: 14,
        ...(background === "frame"
          ? { border: "1.5px solid #e6cf8f", boxShadow: "0 8px 30px rgba(0,0,0,0.06)" }
          : background === "color"
            ? { background: settings.bgColor || "#ffffff" }
            : {}),
      };
  // Same as the storefront: "Show title" with no text shows the default heading.
  const titleText = settings.title || profile?.title || "";
  const showTitle = settings.showTitle !== false && Boolean(titleText);
  const showSubtitle = Boolean(settings.showSubtitle && settings.subtitle);
  const showHeader = Boolean(settings.showProfile) && !hasProfileCard && posts.length > 0;
  const hasHeading = !isFloating && (showHeader || ((showTitle || showSubtitle) && !hasProfileCard));
  const align = (settings.titleAlign as CSSProperties["textAlign"]) || "center";

  return (
    <Frame device={device}>
      <div style={boxStyle}>
        {hasHeading && (
          <div style={{ marginBottom: settings.headingGap ?? 12, textAlign: align }}>
            {showHeader && (
              <div style={{ marginBottom: (showTitle || showSubtitle) && !hasProfileCard ? 12 : 0 }}>
                <ProfileHeader profile={profile} device={device} parts={settings} pill={settings.layout === "stories"} />
              </div>
            )}
            {showTitle && !hasProfileCard && (
              <h3
                style={{
                  margin: 0,
                  fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
                  fontSize: settings.titleSize ?? (mobile ? 18 : 20),
                  lineHeight: 1.3,
                  fontWeight: FONT_WEIGHTS[settings.titleWeight ?? "bold"] ?? 700,
                  color: settings.titleColor || "#111",
                }}
              >
                {titleText}
              </h3>
            )}
            {showSubtitle && !hasProfileCard && (
              <p
                style={{
                  margin: showTitle ? "4px 0 0" : 0,
                  fontSize: settings.subtitleSize ?? (mobile ? 12 : 14),
                  color: settings.subtitleColor || "#555",
                }}
              >
                {settings.subtitle}
              </p>
            )}
          </div>
        )}
        {body}
      </div>
      {!isFloating && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 20 }}>
          {[0, 1].map((i) => (
            <div key={i} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ aspectRatio: "4 / 3", borderRadius: 8, background: "#f2f2f2" }} />
              <Skeleton width="80%" />
              <Skeleton width="50%" />
            </div>
          ))}
        </div>
      )}
    </Frame>
  );
}
