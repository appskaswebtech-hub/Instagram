import type { CSSProperties, ReactNode } from "react";

// Miniature, CSS-only illustration of a storefront layout. Uses the shop's own
// post thumbnails when available, otherwise soft placeholder tiles.

const PALETTE = [
  "#e9d8c8",
  "#c9a98e",
  "#dcc6ad",
  "#b8957d",
  "#efe4d6",
  "#a98d79",
  "#d9c4b2",
  "#c6b3a1",
  "#e3d0bd",
  "#bfa38c",
];

/** Profile details drawn in the preview header (real account or samples). */
export interface PreviewProfile {
  name: string;
  avatar: string | null;
  followers: string;
  posts: string;
  follow: string;
  title: string;
}

// Which header each layout's card shows, like the storefront defaults.
const PROFILE_HEADER = new Set(["slider", "highlight", "coverflow", "stories", "carousel", "collage"]);
const TITLE_HEADER = new Set(["grid", "marquee", "masonry", "stacked", "list", "shop_grid", "shop_slider", "reels"]);

function Tile({
  images,
  index,
  style,
  children,
}: {
  images: string[];
  index: number;
  style?: CSSProperties;
  children?: ReactNode;
}) {
  const image = images.length > 0 ? images[index % images.length] : null;
  return (
    <div
      style={{
        position: "relative",
        borderRadius: 6,
        backgroundColor: PALETTE[index % PALETTE.length],
        backgroundImage: image ? `url("${image}")` : undefined,
        backgroundSize: "cover",
        backgroundPosition: "center",
        minWidth: 0,
        minHeight: 0,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

function Arrow({ side }: { side: "left" | "right" }) {
  return (
    <span
      aria-hidden="true"
      style={{
        position: "absolute",
        top: "50%",
        [side]: -2,
        transform: "translateY(-50%)",
        width: 18,
        height: 18,
        borderRadius: "50%",
        background: "rgba(255,255,255,0.97)",
        boxShadow: "0 1px 4px rgba(0,0,0,0.22)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: 12,
        lineHeight: 1,
        color: "#303030",
        zIndex: 20,
      }}
    >
      {side === "left" ? "‹" : "›"}
    </span>
  );
}

function Dots({ count = 5 }: { count?: number }) {
  return (
    <div style={{ display: "flex", justifyContent: "center", gap: 3, marginTop: 8 }}>
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          style={{
            width: i === 0 ? 10 : 3,
            height: 3,
            borderRadius: 3,
            background: i === 0 ? "#303030" : "#cfcfcf",
          }}
        />
      ))}
    </div>
  );
}

function Line({ width, dark }: { width: string; dark?: boolean }) {
  return (
    <div style={{ height: 6, width, borderRadius: 3, background: dark ? "#cfcfcf" : "#e6e6e6" }} />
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
        background: profile?.avatar
          ? `center / cover url("${profile.avatar}")`
          : "linear-gradient(45deg,#f9ce34,#ee2a7b 55%,#6228d7)",
        boxShadow: "0 0 0 2px #fff, 0 0 0 3px #e4e4e4",
      }}
    />
  );
}

function ProfileRow({ profile, dark }: { profile?: PreviewProfile; dark?: boolean }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10, marginBottom: 12 }}>
      <Avatar profile={profile} size={30} />
      <div style={{ display: "grid", gridTemplateColumns: "auto auto", columnGap: 14, fontSize: 8.5, lineHeight: 1.35, color: "#303030" }}>
        <strong style={{ fontWeight: 700 }}>{profile?.name ?? "yourstore"}</strong>
        {dark ? <span /> : <span style={{ color: "#2463eb", fontWeight: 600 }}>{profile?.follow ?? "Follow"}</span>}
        <span style={{ opacity: 0.75 }}>{profile?.followers ?? "1,257 Followers"}</span>
        <span style={{ opacity: 0.75 }}>{profile?.posts ?? "3,047 Posts"}</span>
      </div>
      {dark && (
        <span style={{ fontSize: 8, fontWeight: 700, color: "#fff", background: "#303030", borderRadius: 4, padding: "3px 8px" }}>
          {profile?.follow ?? "Follow"}
        </span>
      )}
    </div>
  );
}

function Title({ profile }: { profile?: PreviewProfile }) {
  return (
    <div style={{ textAlign: "center", fontWeight: 700, fontSize: 13, color: "#202020", marginBottom: 12 }}>
      {profile?.title ?? "Follow us on Instagram"}
    </div>
  );
}

function ProfileCard({ profile, compact }: { profile?: PreviewProfile; compact?: boolean }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 3,
        padding: 8,
        borderRadius: 8,
        background: "#fff",
        boxShadow: "0 2px 10px rgba(0,0,0,0.08)",
        fontSize: 7.5,
        color: "#303030",
        textAlign: "center",
        height: "100%",
        boxSizing: "border-box",
      }}
    >
      <Avatar profile={profile} size={compact ? 20 : 24} />
      <strong style={{ fontSize: 8 }}>{profile?.name ?? "yourstore"}</strong>
      {!compact && <strong style={{ fontSize: 9 }}>{profile?.title ?? "Follow us on Instagram"}</strong>}
      <span style={{ opacity: 0.7 }}>{profile?.followers ?? "1,257 Followers"}</span>
      <span style={{ opacity: 0.7 }}>{profile?.posts ?? "3,047 Posts"}</span>
      <span style={{ marginTop: 3, fontWeight: 700, color: "#fff", background: "#303030", borderRadius: 4, padding: "2px 8px" }}>
        {profile?.follow ?? "Follow"}
      </span>
    </div>
  );
}

function ProductStrip() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 4, padding: 3, borderRadius: 4, border: "1px solid #ececec", background: "#fff" }}>
      <span style={{ width: 14, height: 14, borderRadius: 3, background: "#e9d8c8", flex: "none" }} />
      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2 }}>
        <Line width="80%" dark />
        <Line width="45%" />
      </div>
      <span style={{ width: 16, height: 8, borderRadius: 3, background: "#303030", flex: "none" }} />
    </div>
  );
}

export default function LayoutPreview({
  layout,
  images = [],
  height = 200,
  header = false,
  profile,
}: {
  layout: string;
  images?: string[];
  height?: number;
  /** Draw the profile row / title above the posts (layout gallery cards). */
  header?: boolean;
  profile?: PreviewProfile;
}) {
  const frame: CSSProperties = {
    position: "relative",
    height,
    padding: header ? "14px 16px" : 12,
    boxSizing: "border-box",
    overflow: "hidden",
    background: "#fff",
    display: "flex",
    flexDirection: "column",
  };
  const t = (index: number, style?: CSSProperties, children?: ReactNode) => (
    <Tile key={index} images={images} index={index} style={style}>
      {children}
    </Tile>
  );
  const body = (content: ReactNode, style?: CSSProperties) => (
    <div style={{ position: "relative", flex: 1, minHeight: 0, ...style }}>{content}</div>
  );
  const headerNode = header
    ? PROFILE_HEADER.has(layout)
      ? <ProfileRow profile={profile} dark={layout === "stories"} />
      : TITLE_HEADER.has(layout)
        ? <Title profile={profile} />
        : null
    : null;

  let content: ReactNode;
  switch (layout) {
    case "slider":
      content = (
        <>
          {body(
            <>
              <Arrow side="left" />
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6, height: "100%" }}>
                {[0, 1, 2].map((i) => t(i, { boxShadow: "0 2px 6px rgba(0,0,0,0.12)" }))}
              </div>
              <Arrow side="right" />
            </>,
          )}
          <Dots />
        </>
      );
      break;

    case "marquee":
      // A row running off both edges (it scrolls by itself) with the
      // pause button in the corner.
      content = body(
        <>
          <div style={{ display: "flex", gap: 6, height: "100%", marginLeft: "-14%", marginRight: "-14%" }}>
            {[0, 1, 2, 3, 4].map((i) => t(i, { flex: 1 }))}
          </div>
          <span
            style={{
              position: "absolute",
              right: 4,
              bottom: 4,
              width: 14,
              height: 14,
              borderRadius: "50%",
              background: "rgba(255,255,255,0.95)",
              boxShadow: "0 1px 4px rgba(0,0,0,0.2)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 1.5,
            }}
          >
            <span style={{ width: 1.5, height: 5, background: "#303030" }} />
            <span style={{ width: 1.5, height: 5, background: "#303030" }} />
          </span>
        </>,
        { overflow: "hidden" },
      );
      break;

    case "masonry":
      content = body(
        <div style={{ display: "flex", gap: 6, height: "100%" }}>
          {[
            ["58%", "42%"],
            ["38%", "62%"],
            ["66%", "34%"],
          ].map((heights, col) => (
            <div key={col} style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
              {heights.map((h, row) => t(col * 2 + row, { height: h, flex: "none" }))}
            </div>
          ))}
        </div>,
      );
      break;

    case "highlight":
      content = (
        <>
          {body(
            <>
              <Arrow side="left" />
              <div style={{ display: "grid", gridTemplateColumns: "1.6fr 1fr 1fr 1fr", gridTemplateRows: "1fr 1fr", gap: 6, height: "100%" }}>
                {t(0, { gridRow: "1 / span 2" })}
                {[1, 2, 3, 4, 5, 6].map((i) => t(i))}
              </div>
              <Arrow side="right" />
            </>,
          )}
          <Dots count={2} />
        </>
      );
      break;

    case "coverflow":
      content = (
        <>
          {body(
            <>
              <Arrow side="left" />
              <div style={{ display: "grid", justifyItems: "center", alignItems: "center", height: "100%", perspective: 500 }}>
                {[-1, 0, 1].map((offset) =>
                  t(offset + 1, {
                    gridArea: "1 / 1",
                    width: "38%",
                    height: offset === 0 ? "100%" : "80%",
                    zIndex: offset === 0 ? 2 : 1,
                    boxShadow: offset === 0 ? "0 6px 16px rgba(0,0,0,0.25)" : undefined,
                    transform: offset === 0 ? "none" : `translateX(${offset * 78}%) scale(0.86) rotateY(${-offset * 14}deg)`,
                  }),
                )}
              </div>
              <Arrow side="right" />
            </>,
          )}
          <Dots />
        </>
      );
      break;

    case "collage":
      content = (
        <>
          {header && <Title profile={profile} />}
          {body(
            <>
              <Arrow side="left" />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1.6fr 1fr 1fr", gridTemplateRows: "1fr 1fr", gap: 6, height: "100%" }}>
                {t(1)}
                {t(2)}
                {t(0, { gridColumn: 3, gridRow: "1 / span 2" })}
                {t(3)}
                {t(4)}
                {t(5)}
                {t(6)}
                {t(7)}
                {t(8)}
              </div>
              <Arrow side="right" />
            </>,
          )}
          <Dots count={2} />
        </>
      );
      break;

    case "stories":
      content = (
        <>
          <div style={{ display: "flex", justifyContent: "center", gap: 5, marginBottom: 8 }}>
            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) =>
              t(i, {
                width: 18,
                height: 18,
                flex: "none",
                borderRadius: "50%",
                boxShadow: "0 0 0 1.5px #fff, 0 0 0 3px #e1306c",
              }),
            )}
          </div>
          {body(
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gridTemplateRows: "1fr 1fr", gap: 6, height: "100%", maxWidth: 220, margin: "0 auto" }}>
              {[2, 3, 4, 5, 6, 7].map((i) => t(i))}
            </div>,
          )}
        </>
      );
      break;

    case "carousel":
      content = (
        <>
          {body(
            <>
              <Arrow side="left" />
              <div style={{ display: "flex", gap: 6, height: "100%" }}>
                {t(0, { flex: 2, borderRadius: 10 })}
                {t(1, { flex: 1, borderRadius: 10 })}
                {t(2, { flex: 1, borderRadius: 10 })}
              </div>
              <Arrow side="right" />
            </>,
          )}
          <Dots count={4} />
        </>
      );
      break;

    case "stacked":
      content = body(
        <div style={{ display: "flex", gap: 6, height: "100%" }}>
          <div style={{ flex: 1, display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gridAutoRows: "48%", gap: 6, overflow: "hidden" }}>
            {[0, 1, 2, 3, 4, 5].map((i) => t(i, { borderRadius: 8, boxShadow: "0 2px 6px rgba(0,0,0,0.12)" }))}
          </div>
          <span style={{ width: 3, height: "30%", borderRadius: 3, background: "#d6d6d6", flex: "none" }} />
        </div>,
      );
      break;

    case "split":
      content = (
        <>
          {body(
            <div style={{ display: "flex", gap: 6, height: "100%", background: "#f7f3ee", margin: "-14px -16px", padding: "14px 16px" }}>
              <div style={{ width: "34%", flex: "none" }}>
                <ProfileCard profile={profile} />
              </div>
              <div style={{ position: "relative", flex: 1, display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gridTemplateRows: "1fr 1fr", gap: 6 }}>
                {[0, 1, 2, 3, 4, 5].map((i) => t(i))}
                <Arrow side="right" />
              </div>
            </div>,
          )}
        </>
      );
      break;

    case "scattered":
      content = body(
        <>
          <Arrow side="left" />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6, height: "100%" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, paddingTop: 8 }}>
              {t(0, { flex: 1 })}
              {t(1, { flex: 1 })}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {t(2, { height: "22%", flex: "none" })}
              <div style={{ flex: 1, minHeight: 0 }}>
                <ProfileCard profile={profile} compact />
              </div>
              {t(3, { height: "22%", flex: "none" })}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, paddingTop: 8 }}>
              {t(4, { flex: 1 })}
              {t(5, { flex: 1 })}
            </div>
          </div>
          <Arrow side="right" />
        </>,
      );
      break;

    case "shop_grid":
      content = body(
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, height: "100%" }}>
          {[0, 1, 2].map((i) => (
            <div key={i} style={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
              {t(i, { flex: 1 })}
              <ProductStrip />
            </div>
          ))}
        </div>,
      );
      break;

    case "shop_slider":
      content = (
        <>
          {body(
            <>
              <Arrow side="left" />
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, height: "100%" }}>
                {[0, 1, 2].map((i) => (
                  <div key={i} style={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
                    {t(i, { flex: 1 })}
                    <ProductStrip />
                  </div>
                ))}
              </div>
              <Arrow side="right" />
            </>,
          )}
          <Dots count={3} />
        </>
      );
      break;

    case "reels":
      // Shoppable video feed: tall cards with a play badge and a product chip.
      content = body(
        <>
          <Arrow side="right" />
          <div style={{ display: "flex", gap: 6, height: "100%", justifyContent: "center" }}>
            {[0, 1, 2].map((i) =>
              t(i, { height: "100%", aspectRatio: "9 / 16", flex: "none", borderRadius: 8, overflow: "hidden" }, (
                <>
                  <span
                    style={{
                      position: "absolute",
                      top: 4,
                      right: 4,
                      width: 12,
                      height: 12,
                      borderRadius: "50%",
                      background: "rgba(0,0,0,0.45)",
                      color: "#fff",
                      fontSize: 6,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    ▶
                  </span>
                  {i % 2 === 0 && (
                    <span style={{ position: "absolute", left: 3, right: 3, bottom: 3 }}>
                      <ProductStrip />
                    </span>
                  )}
                </>
              )),
            )}
          </div>
        </>,
      );
      break;

    case "list":
      content = body(
        <div style={{ display: "flex", flexDirection: "column", gap: 10, justifyContent: "center", height: "100%" }}>
          {[0, 1, 2].map((i) => (
            <div key={i} style={{ display: "flex", gap: 10, alignItems: "center" }}>
              {t(i, { width: 40, height: 40, flex: "none" })}
              <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
                <Line width="70%" dark />
                <Line width="45%" />
              </div>
            </div>
          ))}
        </div>,
      );
      break;

    case "floating":
      content = body(
        <div
          style={{
            height: "100%",
            borderRadius: 8,
            background: "#fafafa",
            border: "1px solid #ececec",
            padding: 14,
            boxSizing: "border-box",
            display: "flex",
            flexDirection: "column",
            gap: 8,
            position: "relative",
          }}
        >
          <Line width="40%" dark />
          <Line width="85%" />
          <Line width="75%" />
          <Line width="60%" />
          <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
            <div style={{ flex: 1, height: 36, borderRadius: 6, background: "#f1f1f1" }} />
            <div style={{ flex: 1, height: 36, borderRadius: 6, background: "#f1f1f1" }} />
          </div>
          {t(0, {
            position: "absolute",
            right: 12,
            bottom: 12,
            width: 54,
            height: 54,
            borderRadius: 12,
            boxShadow: "0 6px 16px rgba(0,0,0,0.25)",
            border: "2px solid #fff",
          })}
        </div>,
      );
      break;

    case "grid":
    default:
      content = body(
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
            gridTemplateRows: "repeat(2, 1fr)",
            gap: 6,
            height: "100%",
            maxWidth: header ? 250 : 300,
            margin: "0 auto",
          }}
        >
          {[0, 1, 2, 3, 4, 5].map((i) => t(i))}
        </div>,
      );
  }

  return (
    <div style={frame}>
      {headerNode}
      {content}
    </div>
  );
}
