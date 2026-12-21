import { useEffect, useState } from "react";
import { useFetcher } from "react-router";
import { Modal, TitleBar, useAppBridge } from "@shopify/app-bridge-react";
import { interpolate } from "../i18n/format";

// Feedback popup on the Home page: 1-5 stars and an optional comment.
// Rendered only while the shop hasn't sent feedback. "Not now" hides it for
// the rest of this browser session; it comes back the next time the app opens.
// Inline styles: App Bridge renders modal content outside the page's styles.

const LATER_KEY = "instagallery-feedback-later";
/** The action that saves it (Home page action, intent "feedback"). */
const ACTION = "/app?index";

type T = Record<string, string>;

function Star({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="36" height="36" aria-hidden="true">
      <path
        d="M12 2.8l2.8 5.7 6.3.9-4.6 4.4 1.1 6.2L12 17l-5.6 3 1.1-6.2L2.9 9.4l6.3-.9L12 2.8z"
        fill={filled ? "#f5b400" : "#ffffff"}
        stroke={filled ? "#f5b400" : "#c9c4cf"}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function FeedbackModal({ t }: { t: T }) {
  const shopify = useAppBridge();
  const fetcher = useFetcher<{ feedbackSaved?: boolean }>();
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState("");
  const sending = fetcher.state !== "idle";

  // Open shortly after the page loads, unless dismissed this session.
  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(LATER_KEY)) return;
    } catch {
      /* storage unavailable: still show */
    }
    const timer = window.setTimeout(() => setOpen(true), 1200);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data) return;
    if (fetcher.data.feedbackSaved) {
      setOpen(false);
      shopify.toast.show(t.thanks);
    } else {
      shopify.toast.show(t.failed, { isError: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetcher.state, fetcher.data]);

  const later = () => {
    try {
      window.sessionStorage.setItem(LATER_KEY, "1");
    } catch {
      /* ignore */
    }
    setOpen(false);
  };

  const submit = () => {
    if (!rating || sending) return;
    fetcher.submit({ intent: "feedback", rating: String(rating), comment }, { method: "POST", action: ACTION });
  };

  const shown = hover || rating;
  const label = shown ? t[`rating${shown}`] : " ";

  return (
    <Modal id="feedback-modal" open={open} onHide={later}>
      <div style={{ fontFamily: "Inter, -apple-system, BlinkMacSystemFont, \"Segoe UI\", Roboto, sans-serif", padding: "22px 22px 24px", fontSize: 14, lineHeight: 1.5, color: "#303030", textAlign: "center" }}>
        <p style={{ margin: "0 0 4px", fontSize: 17, fontWeight: 650 }}>{t.heading}</p>
        <p style={{ margin: "0 0 16px", color: "#616161" }}>{t.body}</p>

        <div role="radiogroup" aria-label={t.heading} style={{ display: "inline-flex", gap: 6 }} onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={rating === value}
              aria-label={interpolate(t.starAria, { count: value })}
              onClick={() => setRating(value)}
              onMouseEnter={() => setHover(value)}
              onFocus={() => setHover(value)}
              onBlur={() => setHover(0)}
              style={{
                padding: 2,
                border: 0,
                background: "none",
                cursor: "pointer",
                lineHeight: 0,
                transform: shown >= value ? "scale(1.06)" : "none",
                transition: "transform 0.12s ease",
              }}
            >
              <Star filled={shown >= value} />
            </button>
          ))}
        </div>
        <p style={{ margin: "6px 0 0", minHeight: 21, fontWeight: 600, color: shown >= 4 ? "#1a7f37" : "#303030" }}>{label}</p>

        {rating > 0 && (
          <label style={{ display: "block", marginTop: 16, textAlign: "left" }}>
            <span style={{ display: "block", marginBottom: 6, fontWeight: 500 }}>{t.commentLabel}</span>
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              maxLength={2000}
              rows={4}
              placeholder={rating <= 3 ? t.commentPlaceholderLow : t.commentPlaceholderHigh}
              style={{
                width: "100%",
                boxSizing: "border-box",
                padding: "10px 12px",
                border: "1px solid #c9cccf",
                borderRadius: 10,
                font: "inherit",
                resize: "vertical",
              }}
            />
          </label>
        )}
      </div>
      <TitleBar title={t.title}>
        <button {...{ variant: "primary" }} onClick={submit} disabled={!rating || sending}>
          {t.submit}
        </button>
        <button onClick={later}>{t.notNow}</button>
      </TitleBar>
    </Modal>
  );
}
