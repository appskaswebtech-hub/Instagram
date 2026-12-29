import styles from "../styles/feeds.module.css";
import PlanBadge from "./PlanBadge";

type Strings = {
  growHeading: string;
  featureTaggingTitle: string;
  featureTaggingBody: string;
  featureProductPagesTitle: string;
  featureProductPagesBody: string;
  featureSetUpButton: string;
};

type Props = {
  t: Strings;
  /** Translated "Pro" and "Upgrade to Pro". */
  proLabel: string;
  upgradeLabel: string;
  /** False when the shop isn't on Pro: the buttons say Upgrade instead. */
  unlocked: boolean;
  onUpgrade?: () => void;
  /** Synced post thumbnails, used to make the mockups look like the merchant's own feed. */
  images: string[];
  onSetUpTagging?: () => void;
  onSetUpProductPages?: () => void;
};

const SHIRT = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="currentColor"
      d="M8.5 3 4 5.2 2.5 9.5l3 1.3V21h13V10.8l3-1.3L20 5.2 15.5 3c-.6 1.4-1.9 2.2-3.5 2.2S9.1 4.4 8.5 3Z"
    />
  </svg>
);

function Photo({ src }: { src?: string }) {
  return src ? (
    <img className={styles.mockPhoto} src={src} alt="" loading="lazy" />
  ) : (
    <span className={`${styles.mockPhoto} ${styles.mockPhotoEmpty}`} />
  );
}

/** Product page with an Instagram post popup that tags the product. */
function TaggingMockup({ images }: { images: string[] }) {
  return (
    <div className={styles.mockFrame} aria-hidden="true">
      <div className={styles.mockProductImage}>{SHIRT}</div>
      <div className={styles.mockProductInfo}>
        <span className={styles.mockLine} style={{ width: "70%" }} />
        <span className={styles.mockLine} style={{ width: "45%" }} />
        <span className={styles.mockLabel}>Tagged products</span>
        <div className={styles.mockTagged}>
          <Photo src={images[0]} />
          <span className={styles.mockLine} style={{ width: "80%" }} />
          <span className={styles.mockLine} style={{ width: "40%" }} />
        </div>
        <span className={styles.mockCartButton}>Add to cart</span>
        <span className={styles.mockSwatches}>
          <i style={{ background: "#e8573f" }} />
          <i style={{ background: "#f5b83d" }} />
          <i style={{ background: "#4caf6a" }} />
          <i style={{ background: "#3d7bf5" }} />
        </span>
      </div>
      <div className={styles.mockPopup}>
        <Photo src={images[1] ?? images[0]} />
        <div className={styles.mockPopupBody}>
          <span className={styles.mockStars}>★★★★★</span>
          <span className={styles.mockLine} style={{ width: "60%" }} />
          <span className={styles.mockMiniButton}>Add to cart</span>
        </div>
      </div>
    </div>
  );
}

/** Product page with a "Follow us on Instagram" row of posts underneath. */
function ProductPagesMockup({ images }: { images: string[] }) {
  return (
    <div className={`${styles.mockFrame} ${styles.mockFrameColumn}`} aria-hidden="true">
      <div className={styles.mockProductRow}>
        <div className={styles.mockProductImage}>{SHIRT}</div>
        <div className={styles.mockProductInfo}>
          <span className={styles.mockLine} style={{ width: "85%", height: 8 }} />
          <span className={styles.mockLine} style={{ width: "100%" }} />
          <span className={styles.mockLine} style={{ width: "90%" }} />
          <span className={styles.mockLine} style={{ width: "60%" }} />
        </div>
      </div>
      <span className={styles.mockFollow}>Follow us on Instagram</span>
      <div className={styles.mockPostRow}>
        {[0, 1, 2].map((i) => (
          <Photo key={i} src={images[i]} />
        ))}
      </div>
      <span className={styles.mockDots}>
        <i className={styles.mockDotActive} />
        <i />
        <i />
      </span>
    </div>
  );
}

/**
 * Dashboard section advertising the product-page features. The Set up
 * buttons are placeholders until each feature's settings page exists.
 */
export default function GrowFeatures({
  t,
  images,
  proLabel,
  upgradeLabel,
  unlocked,
  onUpgrade,
  onSetUpTagging,
  onSetUpProductPages,
}: Props) {
  const cards = [
    {
      id: "tagging",
      title: t.featureTaggingTitle,
      body: t.featureTaggingBody,
      mockup: <TaggingMockup images={images} />,
      onClick: onSetUpTagging,
    },
    {
      id: "product-pages",
      title: t.featureProductPagesTitle,
      body: t.featureProductPagesBody,
      mockup: <ProductPagesMockup images={images} />,
      onClick: onSetUpProductPages,
    },
  ];

  return (
    <section className={styles.growSection} aria-labelledby="grow-heading">
      <h2 id="grow-heading" className={styles.growHeading}>
        {t.growHeading}
      </h2>
      <div className={styles.growGrid}>
        {cards.map((card) => (
          <article key={card.id} className={styles.growCard}>
            {card.mockup}
            <div className={styles.growBody}>
              <h3 className={styles.growTitle}>
                {card.title}
                {/* Only when the plan doesn't include it (like the Channels page). */}
                {!unlocked && <PlanBadge plan="pro" label={proLabel} />}
              </h3>
              <p>{card.body}</p>
              <button
                type="button"
                className={unlocked ? styles.secondaryButton : styles.primaryButton}
                onClick={unlocked ? card.onClick : onUpgrade}
              >
                {unlocked ? t.featureSetUpButton : upgradeLabel}
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
