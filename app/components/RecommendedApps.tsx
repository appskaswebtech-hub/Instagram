import styles from "../styles/feeds.module.css";
import { RECOMMENDED_APPS } from "../recommended-apps";

// "Recommended apps" on the Home page: our other App Store apps. Each card
// opens the App Store listing in a new tab (outside the admin iframe).
export default function RecommendedApps({ t }: { t: Record<string, string> }) {
  return (
    <section id="more-apps" className={`${styles.growSection} ${styles.recSection}`} aria-labelledby="recommended-heading">
      <h2 id="recommended-heading" className={styles.recHeading}>
        {t.heading}
      </h2>
      <p className={styles.recSubheading}>{t.subheading}</p>
      <ul className={styles.recGrid}>
        {RECOMMENDED_APPS.map((app) => (
          <li key={app.key} className={styles.recCard}>
            <div className={styles.recTop}>
              <img className={styles.recIcon} src={app.icon} alt="" width={48} height={48} loading="lazy" />
              <div className={styles.recMeta}>
                <h3 className={styles.recName}>{app.name}</h3>
                <span className={styles.recPrice}>{t[`price_${app.price}`]}</span>
              </div>
            </div>
            <p className={styles.recDesc}>{t[`desc_${app.key}`]}</p>
            <div className={styles.recFooter}>
              <a
                className={styles.secondaryButton}
                href={app.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${t.viewApp}: ${app.name} ${t.opensInNewTab}`}
              >
                {t.viewApp}
                <svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M8 4H4v12h12v-4M11 3h6v6M17 3l-8 8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </a>
              {app.builtForShopify && <span className={styles.recBfs}>{t.builtForShopify}</span>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
