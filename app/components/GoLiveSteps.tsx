import { useEffect, useState } from "react";
import { interpolate } from "../i18n/format";
import styles from "../styles/feeds.module.css";

// "Get InstaGallery live in 2 steps" on Home: connect Instagram, then add the
// block to the theme. One step is open at a time (the first unfinished one by
// default); finished steps collapse to a ticked row. A feed is optional: the
// block shows a default grid until the merchant creates one.

type StepId = "connect" | "theme";

const DONE_ICON = (
  <svg viewBox="0 0 20 20" width="18" height="18" fill="none" aria-hidden="true">
    <circle cx="10" cy="10" r="8.25" stroke="currentColor" strokeWidth="1.5" />
    <path d="m6.6 10.2 2.3 2.3 4.5-4.6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const TODO_ICON = (
  <svg viewBox="0 0 20 20" width="18" height="18" fill="none" aria-hidden="true">
    <circle cx="10" cy="10" r="8.25" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2.6 2.4" />
  </svg>
);

export default function GoLiveSteps({
  t,
  connected,
  needsReconnect,
  username,
  themeDone,
  canMarkDone = true,
  connectUrl,
  addBlockUrl,
  themeEditorUrl,
  onThemeDone,
}: {
  /** The "dashboard" dictionary. */
  t: Record<string, string>;
  connected: boolean;
  /** Connected, but the Instagram token has expired. */
  needsReconnect: boolean;
  username: string | null;
  themeDone: boolean;
  /** Show "I've added it" (only when the theme can't be checked). */
  canMarkDone?: boolean;
  connectUrl: string;
  addBlockUrl: string;
  /** Opens the live theme in the editor (once the block is added). */
  themeEditorUrl: string;
  onThemeDone: () => void;
}) {
  const steps: { id: StepId; done: boolean; title: string; body: string }[] = [
    {
      id: "connect",
      done: connected && !needsReconnect,
      title: t.liveConnectTitle,
      body: needsReconnect
        ? t.liveReconnectBody
        : connected
          ? interpolate(t.liveConnectedAs, { username: username ?? "" })
          : t.liveConnectBody,
    },
    {
      id: "theme",
      done: themeDone,
      title: t.liveThemeTitle,
      body: themeDone ? t.liveThemeDoneBody : t.liveThemeBody,
    },
  ];
  const doneCount = steps.filter((step) => step.done).length;
  const firstOpen = steps.find((step) => !step.done)?.id ?? null;
  const [open, setOpen] = useState<StepId | null>(firstOpen);
  // Move on to the next step when one is finished.
  useEffect(() => setOpen(firstOpen), [firstOpen]);

  return (
    <section className={styles.liveSection} aria-labelledby="go-live-heading">
      <h2 id="go-live-heading" className={styles.liveHeading}>{t.liveHeading}</h2>
      <p className={styles.liveSubheading}>{t.liveSubheading}</p>
      <div className={styles.liveCard}>
        <span className={styles.liveProgress}>
          {interpolate(t.liveProgress, { done: doneCount, total: steps.length })}
        </span>
        <ol className={styles.liveSteps}>
          {steps.map((step) => {
            const isOpen = open === step.id;
            return (
              <li key={step.id} className={`${styles.liveStep} ${isOpen ? styles.liveStepOpen : ""}`}>
                <button
                  type="button"
                  className={styles.liveStepHeader}
                  aria-expanded={isOpen}
                  aria-controls={`go-live-${step.id}`}
                  onClick={() => setOpen(isOpen ? null : step.id)}
                >
                  <span className={step.done ? styles.liveIconDone : styles.liveIconTodo}>
                    {step.done ? DONE_ICON : TODO_ICON}
                  </span>
                  <span className={step.done && !isOpen ? styles.liveTitleDone : undefined}>{step.title}</span>
                </button>
                {isOpen && (
                  <div id={`go-live-${step.id}`} className={styles.liveStepBody}>
                    <p>{step.body}</p>
                    <div className={styles.liveActions}>
                      {step.id === "connect" &&
                        (connected && !needsReconnect ? (
                          <s-button href="/app/main-feed" icon="image">
                            {t.managePostsButton}
                          </s-button>
                        ) : (
                          <s-button href={connectUrl} target="_top" variant="primary" icon="connect">
                            {needsReconnect ? t.reconnectButton : t.liveConnectButton}
                          </s-button>
                        ))}
                      {step.id === "theme" &&
                        (step.done ? (
                          <s-button href={themeEditorUrl} target="_top" icon="theme-edit">
                            {t.openThemeEditorButton}
                          </s-button>
                        ) : (
                          <>
                            <s-button href={addBlockUrl} target="_top" variant="primary" icon="theme-edit" onClick={onThemeDone}>
                              {t.addToThemeButton}
                            </s-button>
                            {canMarkDone && <s-button onClick={onThemeDone}>{t.step3MarkDone}</s-button>}
                          </>
                        ))}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
