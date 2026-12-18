import type { CSSProperties } from "react";
import type { PlanHandle } from "../plans";

// Small "🔒 Basic" / "🔒 Pro" label on features the shop's plan doesn't include.
// Inline styles so it looks the same on every page (no stylesheet to share).

const BASE: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 3,
  flex: "none",
  height: 18,
  padding: "0 6px",
  borderRadius: 999,
  fontSize: 10,
  fontWeight: 700,
  lineHeight: 1,
  letterSpacing: 0.2,
  whiteSpace: "nowrap",
  verticalAlign: "middle",
};
const LOOK: Record<Exclude<PlanHandle, "free">, CSSProperties> = {
  basic: { background: "#efe6fb", color: "#6a35a6" },
  pro: { background: "linear-gradient(115deg, #793bb4, #b92c81 65%, #c43c61)", color: "#fff" },
};

export default function PlanBadge({
  plan,
  label,
  style,
}: {
  plan: PlanHandle;
  /** Translated plan name ("Basic" / "Pro"). */
  label: string;
  style?: CSSProperties;
}) {
  if (plan === "free") return null;
  return (
    <span style={{ ...BASE, ...LOOK[plan], ...style }} title={label}>
      <svg viewBox="0 0 20 20" width="9" height="9" fill="currentColor" aria-hidden="true">
        <path d="M6 8V6a4 4 0 1 1 8 0v2h1a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1h1zm2 0h4V6a2 2 0 1 0-4 0v2z" />
      </svg>
      {label}
    </span>
  );
}
