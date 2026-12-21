import type { LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";
import { getDictionary, resolveLocale } from "../i18n/resolve.server";
import RecommendedApps from "../components/RecommendedApps";
import PageFooter from "../components/PageFooter";
import styles from "../styles/feeds.module.css";
import feedsStyles from "../styles/feeds.module.css?inline";

// "More apps" in the app menu. It has its own path so the admin only marks
// it active on this page (a "/app?section=..." link matched every page).
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const locale = await resolveLocale(session.shop, request);
  return {
    tr: getDictionary(locale, "recommended"),
    tc: getDictionary(locale, "common"),
  };
};

export default function MoreApps() {
  const { tr, tc } = useLoaderData<typeof loader>();
  return (
    <s-page heading={tr.moreApps} inlineSize="large">
      <style>{feedsStyles}</style>
      <div className={styles.workspace}>
        <RecommendedApps t={tr} />
        <PageFooter text={tc.footerRights} />
      </div>
    </s-page>
  );
}
