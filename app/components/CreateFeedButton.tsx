import { Link } from "react-router";
import styles from "../styles/feeds.module.css";

// "Create new feed". A feed shows Instagram posts, so until Instagram is
// connected the button is disabled and its tooltip says why.
export default function CreateFeedButton({
  connected,
  label,
  disabledHint,
  variant = "primary",
  plus = true,
}: {
  connected: boolean;
  label: string;
  /** Tooltip while Instagram isn't connected. */
  disabledHint: string;
  variant?: "primary" | "secondary";
  plus?: boolean;
}) {
  const className = variant === "primary" ? styles.primaryButton : styles.secondaryButton;
  const content = (
    <>
      {plus && <span aria-hidden="true">+</span>}
      {label}
    </>
  );
  if (connected) {
    return (
      <Link to="/app/feeds/new" className={className}>
        {content}
      </Link>
    );
  }
  // Disabled buttons don't get hover events, so the tooltip sits on a wrapper.
  return (
    <span className={styles.disabledButtonWrap} title={disabledHint}>
      <button type="button" className={`${className} ${styles.buttonDisabled}`} disabled aria-label={`${label}. ${disabledHint}`}>
        {content}
      </button>
    </span>
  );
}
