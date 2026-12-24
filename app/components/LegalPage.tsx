import type { ReactNode } from "react";

// Public legal pages (privacy policy, terms, data deletion), styled like the
// admin app: soft purple/pink background, white card, brand gradient accents.
// The CSS is injected as raw HTML: React would escape its quotes as text.
const LEGAL_CSS = `
.legal-page {
  min-height: 100vh;
  padding: 48px 20px 40px;
  background:
    radial-gradient(ellipse at 0% 0%, #ece2ff, transparent 50%),
    radial-gradient(ellipse at 100% 0%, #ffe5ec, transparent 45%),
    linear-gradient(160deg, #f8f5ff, #fff8f5);
  color: #33283e;
  font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  box-sizing: border-box;
}
.legal-page * { box-sizing: border-box; }
.legal-wrap { max-width: 780px; margin: 0 auto; }
.legal-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 22px;
  color: #33283e;
  font-size: 17px;
  font-weight: 650;
  letter-spacing: -0.2px;
  text-decoration: none;
}
.legal-brand img {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  box-shadow: 0 4px 12px rgba(150, 47, 191, 0.18);
}
.legal-card {
  position: relative;
  overflow: hidden;
  padding: 40px 44px;
  border: 1px solid #e9e0ef;
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.94);
  box-shadow: 0 10px 34px rgba(81, 45, 116, 0.08);
}
.legal-card::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 4px;
  background: linear-gradient(90deg, #962fbf, #d62976, #fa7e1e);
}
.legal-card h1 {
  margin: 0;
  font-size: 28px;
  font-weight: 650;
  letter-spacing: -0.7px;
  line-height: 1.25;
}
.legal-card h1::after {
  content: '';
  display: block;
  width: 42px;
  height: 3px;
  margin-top: 12px;
  border-radius: 3px;
  background: linear-gradient(90deg, #962fbf, #d62976, #fa7e1e);
}
.legal-updated {
  display: inline-block;
  margin: 14px 0 26px;
  padding: 3px 10px;
  border-radius: 999px;
  background: #f3e8fb;
  color: #7840ad;
  font-size: 12px;
  font-weight: 600;
}
.legal-content {
  color: #4d4257;
  font-size: 15px;
  line-height: 1.75;
}
.legal-content h2 {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 30px 0 10px;
  color: #33283e;
  font-size: 18px;
  font-weight: 650;
  letter-spacing: -0.3px;
}
.legal-content h2::before {
  content: '';
  width: 4px;
  height: 18px;
  flex: none;
  border-radius: 3px;
  background: linear-gradient(180deg, #962fbf, #d62976);
}
.legal-content p { margin: 0 0 14px; }
.legal-content ul { margin: 0 0 14px; padding-left: 20px; }
.legal-content li { margin-bottom: 8px; }
.legal-content li::marker { color: #b12e76; }
.legal-content strong { color: #33283e; }
.legal-content a {
  color: #8a2fc4;
  font-weight: 600;
  text-decoration: none;
}
.legal-content a:hover { text-decoration: underline; }
.legal-content code {
  padding: 2px 6px;
  border-radius: 5px;
  background: #f3e8fb;
  color: #7840ad;
  font-size: 13px;
}
.legal-footer {
  margin-top: 24px;
  color: #786c82;
  font-size: 12.5px;
  text-align: center;
}
@media (max-width: 600px) {
  .legal-page { padding: 24px 12px 32px; }
  .legal-card { padding: 28px 20px; border-radius: 14px; }
  .legal-card h1 { font-size: 23px; }
  .legal-content { font-size: 14.5px; }
  .legal-content h2 { font-size: 16.5px; }
}
`;

export default function LegalPage({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: ReactNode;
}) {
  return (
    <div className="legal-page">
      {/* Static CSS from this file (no user input). */}
      <style dangerouslySetInnerHTML={{ __html: LEGAL_CSS }} />
      <div className="legal-wrap">
        <div className="legal-brand">
          <img src="/app-logo.png" alt="" width={36} height={36} />
          InstaGallery
        </div>

        <main className="legal-card">
          <h1>{title}</h1>
          <span className="legal-updated">Last updated: {updated}</span>
          <div className="legal-content">{children}</div>
        </main>

        <p className="legal-footer">
          © {new Date().getFullYear()} InstaGallery · A Shopify app for shoppable Instagram feeds
        </p>
      </div>
    </div>
  );
}
