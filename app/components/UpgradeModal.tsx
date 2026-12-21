import { Modal, TitleBar } from "@shopify/app-bridge-react";
import { interpolate } from "../i18n/format";
import type { PlanHandle } from "../plans";
import PlanBadge from "./PlanBadge";

// Shopify-admin modal shown when a merchant picks something above their plan
// (a locked layout). Replaces the browser's confirm() box.
// Inline styles: the modal content is rendered by App Bridge outside the page.

export type UpgradePrompt = { layout: string; plan: Exclude<PlanHandle, "free"> } | null;

const CHECK = (
  <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" style={{ flex: "none", marginTop: 1 }}>
    <circle cx="10" cy="10" r="9" fill="#efe6fb" />
    <path d="m6 10.3 2.6 2.6L14 7.5" fill="none" stroke="#6a35a6" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export default function UpgradeModal({
  prompt,
  tp,
  onClose,
  onUpgrade,
}: {
  prompt: UpgradePrompt;
  /** The "plans" dictionary. */
  tp: Record<string, string>;
  onClose: () => void;
  onUpgrade: () => void;
}) {
  const plan = prompt?.plan ?? "pro";
  const planName = plan === "pro" ? tp.badgePro : tp.badgeBasic;
  const layout = prompt?.layout ?? "";
  const perks = plan === "pro" ? [tp.perkPro1, tp.perkPro2, tp.perkPro3] : [tp.perkBasic1, tp.perkBasic2, tp.perkBasic3];

  return (
    <Modal id="upgrade-modal" open={Boolean(prompt)} onHide={onClose}>
      <div style={{ fontFamily: "Inter, -apple-system, BlinkMacSystemFont, \"Segoe UI\", Roboto, sans-serif", padding: "20px 20px 22px", fontSize: 14, lineHeight: 1.5, color: "#303030" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
          <PlanBadge plan={plan} label={planName} style={{ height: 22, fontSize: 12, padding: "0 9px" }} />
        </div>
        <p style={{ margin: "0 0 16px" }}>{interpolate(tp.modalBody, { layout, plan: planName })}</p>
        <div style={{ padding: "14px 16px", borderRadius: 12, background: "#faf7fd", border: "1px solid #ece3f6" }}>
          <p style={{ margin: "0 0 10px", fontWeight: 650 }}>{interpolate(tp.modalIncludes, { plan: planName })}</p>
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8 }}>
            {perks.map((perk) => (
              <li key={perk} style={{ display: "flex", gap: 8 }}>
                {CHECK}
                <span>{perk}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <TitleBar title={interpolate(tp.modalTitle, { layout })}>
        <button {...{ variant: "primary" }} onClick={onUpgrade}>
          {interpolate(tp.upgradeTo, { plan: planName })}
        </button>
        <button onClick={onClose}>{tp.notNow}</button>
      </TitleBar>
    </Modal>
  );
}
