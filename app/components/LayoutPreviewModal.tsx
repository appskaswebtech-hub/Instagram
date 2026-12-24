import { useState } from "react";
import { Modal, TitleBar } from "@shopify/app-bridge-react";
import FeedPreview, { type Device, type PreviewPost, type PreviewSettings } from "./FeedPreview";
import type { PreviewProfile } from "./LayoutPreview";

// "How will this layout look on my store?" popup: the same storefront preview
// as the feed editor, with a Mobile / Desktop switch. Inline styles: App
// Bridge renders modal content outside the page's CSS.

const FONT = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

export default function LayoutPreviewModal({
  layoutName,
  desktop,
  mobile,
  posts,
  profile,
  t,
  onClose,
}: {
  /** Display name of the layout being previewed; null = closed. */
  layoutName: string | null;
  desktop: PreviewSettings | null;
  mobile: PreviewSettings | null;
  posts: PreviewPost[];
  profile: PreviewProfile;
  t: Record<string, string>;
  onClose: () => void;
}) {
  const [device, setDevice] = useState<Device>("desktop");
  const settings = device === "mobile" ? mobile : desktop;
  const tab = (value: Device, label: string) => (
    <button
      type="button"
      onClick={() => setDevice(value)}
      aria-pressed={device === value}
      style={{
        height: 30,
        padding: "0 14px",
        border: "none",
        borderRadius: 8,
        background: device === value ? "#fff" : "transparent",
        boxShadow: device === value ? "0 1px 3px rgba(0,0,0,0.12)" : "none",
        color: device === value ? "#303030" : "#616161",
        font: "inherit",
        fontSize: 13,
        fontWeight: 600,
        cursor: "pointer",
      }}
    >
      {label}
    </button>
  );

  return (
    <Modal id="layout-preview-modal" variant="large" open={Boolean(layoutName)} onHide={onClose}>
      <div style={{ fontFamily: FONT, padding: "16px 20px 24px", color: "#303030", fontSize: 13 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
          <span style={{ color: "#616161" }}>{t.layoutPreviewNote}</span>
          <div style={{ display: "inline-flex", gap: 2, padding: 3, borderRadius: 10, background: "#f1f1f1" }}>
            {tab("desktop", t.layoutPreviewDesktop)}
            {tab("mobile", t.layoutPreviewMobile)}
          </div>
        </div>
        <div style={{ padding: "20px 12px", borderRadius: 14, background: "#f7f5fa", minHeight: 300 }}>
          {settings && (
            <FeedPreview settings={settings} device={device} posts={posts} emptyText={t.layoutPreviewEmpty} profile={profile} />
          )}
        </div>
      </div>
      <TitleBar title={layoutName ?? ""}>
        <button {...{ variant: "primary" }} onClick={onClose}>
          {t.layoutPreviewDone}
        </button>
      </TitleBar>
    </Modal>
  );
}
