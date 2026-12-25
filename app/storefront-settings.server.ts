// Settings the theme blocks need before the feed loads (so they can't wait
// for the app proxy): stored as app-data metafields on the app installation,
// which only this app can write. The blocks read them with
// app.metafields.instagallery.<key>.

type AdminGraphql = (query: string, options?: { variables?: Record<string, unknown> }) => Promise<Response>;

const NAMESPACE = "instagallery";

export async function saveStorefrontSettings(
  graphql: AdminGraphql,
  settings: { loadingAnimation: boolean },
) {
  try {
    const idRes = await graphql(`#graphql
      query AppInstallationId { currentAppInstallation { id } }`);
    const idJson = (await idRes.json()) as { data?: { currentAppInstallation?: { id?: string } } };
    const ownerId = idJson.data?.currentAppInstallation?.id;
    if (!ownerId) return;
    const res = await graphql(
      `#graphql
      mutation SaveStorefrontSettings($metafields: [MetafieldsSetInput!]!) {
        metafieldsSet(metafields: $metafields) {
          userErrors { field message }
        }
      }`,
      {
        variables: {
          metafields: [
            {
              ownerId,
              namespace: NAMESPACE,
              key: "loading_animation",
              type: "boolean",
              value: String(settings.loadingAnimation),
            },
          ],
        },
      },
    );
    const json = (await res.json()) as { data?: { metafieldsSet?: { userErrors?: { message: string }[] } } };
    const errors = json.data?.metafieldsSet?.userErrors ?? [];
    if (errors.length) console.error("[storefront-settings]", errors.map((e) => e.message).join("; "));
  } catch (error) {
    // Never block saving the settings page.
    console.error("[storefront-settings] save failed:", error);
  }
}
