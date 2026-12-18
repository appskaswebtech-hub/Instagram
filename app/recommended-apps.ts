// Our other Shopify apps, shown in "Recommended apps" on the Home page.
// Names stay in English (they're the App Store names); the descriptions and
// price labels are translated in i18n/translations-recommended.ts, keyed by
// `key` (desc_<key>) and `price` (price_<price>).

export type RecommendedApp = {
  key: string;
  name: string;
  url: string;
  icon: string;
  price: "freePlan" | "freeInstall" | "freeTrial";
  builtForShopify?: boolean;
};

export const RECOMMENDED_APPS: RecommendedApp[] = [
  {
    key: "trustReviews",
    name: "Trust Reviews",
    url: "https://apps.shopify.com/trust-reviews",
    icon: "https://cdn.shopify.com/app-store/listing_images/a9de282fd154860a2049ad3fdaaf6100/icon/COKrmIXygZcDEAE=.png",
    price: "freePlan",
    builtForShopify: true,
  },
  {
    key: "bundleKit",
    name: "Bundle Kit",
    url: "https://apps.shopify.com/bundle-kit-1",
    icon: "https://cdn.shopify.com/app-store/listing_images/8077e7ea8b4019ea709f16552d40d310/icon/CP3wy_Wfk5cDEAE=.png",
    price: "freePlan",
  },
  {
    key: "upsellify",
    name: "Smart Upsellify Pro",
    url: "https://apps.shopify.com/upsellify-4",
    icon: "https://cdn.shopify.com/app-store/listing_images/aa010260b4fcd0578d275ce4e61d3682/icon/CPeFpbKHkZcDEAE=.png",
    price: "freePlan",
  },
  {
    key: "subscriptions",
    name: "Smart Subscriptions",
    url: "https://apps.shopify.com/kas-subscription",
    icon: "https://cdn.shopify.com/app-store/listing_images/72e2c177c84e8fb0b9f4ee027fa0cafa/icon/COey0-rHs5QDEAE=.png",
    price: "freeInstall",
  },
  {
    key: "wishkeeper",
    name: "Wishkeeper",
    url: "https://apps.shopify.com/wishkeeper",
    icon: "https://cdn.shopify.com/app-store/listing_images/820be92bcc75aaf713759e752ad75226/icon/CJqdvPPEiZcDEAE=.png",
    price: "freeTrial",
  },
];
