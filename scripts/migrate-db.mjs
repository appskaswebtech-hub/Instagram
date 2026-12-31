// Idempotent, additive schema migration for live databases.
//
//   node --env-file=.env scripts/migrate-db.mjs            # apply
//   node --env-file=.env scripts/migrate-db.mjs --dry-run  # only print the plan
//
// Why not `prisma db push`: the support-chat tables (prisma/support/schema.prisma)
// live in the same database but are unknown to the main schema, so push would
// DROP them. This script only ever adds columns/indexes, back-fills values and
// replaces Feed's unique(shop) constraint with a plain index. No rows are
// deleted and no column is removed. Every step checks the current state first,
// so running it again is a no-op.
import { PrismaClient } from "@prisma/client";

const dryRun = process.argv.includes("--dry-run");
const prisma = new PrismaClient();

async function columnExists(table, column) {
  const rows = await prisma.$queryRawUnsafe(
    "SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?",
    table,
    column,
  );
  return Number(rows[0].n) > 0;
}

async function indexExists(table, index) {
  const rows = await prisma.$queryRawUnsafe(
    "SELECT COUNT(*) AS n FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?",
    table,
    index,
  );
  return Number(rows[0].n) > 0;
}

async function tableExists(table) {
  const rows = await prisma.$queryRawUnsafe(
    "SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?",
    table,
  );
  return Number(rows[0].n) > 0;
}

async function run(description, sql) {
  console.log(`${dryRun ? "[dry-run] would run" : "->"} ${description}`);
  if (!dryRun) await prisma.$executeRawUnsafe(sql);
}

async function main() {
  // 1. Collection tagging (ProductTag.kind). Existing rows become "product".
  if (!(await columnExists("ProductTag", "kind"))) {
    await run(
      "add ProductTag.kind",
      "ALTER TABLE `ProductTag` ADD COLUMN `kind` VARCHAR(191) NOT NULL DEFAULT 'product'",
    );
  }

  // 2. Multi-feed columns on Feed.
  if (!(await columnExists("Feed", "name"))) {
    await run(
      "add Feed.name",
      "ALTER TABLE `Feed` ADD COLUMN `name` VARCHAR(191) NOT NULL DEFAULT 'Main feed'",
    );
  }
  if (!(await columnExists("Feed", "isDefault"))) {
    await run(
      "add Feed.isDefault",
      "ALTER TABLE `Feed` ADD COLUMN `isDefault` BOOLEAN NOT NULL DEFAULT false",
    );
  }
  if (!(await columnExists("Feed", "status"))) {
    await run(
      "add Feed.status",
      "ALTER TABLE `Feed` ADD COLUMN `status` VARCHAR(191) NOT NULL DEFAULT 'active'",
    );
  }

  // 2b. Profile header: feed toggle + cached Instagram profile details.
  //     Existing feeds keep showProfile = false, so they look the same.
  if (!(await columnExists("Feed", "showProfile"))) {
    await run(
      "add Feed.showProfile",
      "ALTER TABLE `Feed` ADD COLUMN `showProfile` BOOLEAN NOT NULL DEFAULT false",
    );
  }
  if (!(await columnExists("InstagramAccount", "profilePictureUrl"))) {
    await run(
      "add InstagramAccount.profilePictureUrl",
      "ALTER TABLE `InstagramAccount` ADD COLUMN `profilePictureUrl` TEXT NULL",
    );
  }
  if (!(await columnExists("InstagramAccount", "followersCount"))) {
    await run(
      "add InstagramAccount.followersCount",
      "ALTER TABLE `InstagramAccount` ADD COLUMN `followersCount` INTEGER NULL",
    );
  }
  if (!(await columnExists("InstagramAccount", "mediaCount"))) {
    await run(
      "add InstagramAccount.mediaCount",
      "ALTER TABLE `InstagramAccount` ADD COLUMN `mediaCount` INTEGER NULL",
    );
  }

  // 2c. Feed editor settings (heading, spacing, background, counts...).
  //     Every default reproduces the current storefront look.
  const editorColumns = [
    ["Feed", "postsLimit", "INTEGER NOT NULL DEFAULT 400"],
    ["Feed", "showCounts", "BOOLEAN NOT NULL DEFAULT false"],
    ["Feed", "showCaption", "BOOLEAN NOT NULL DEFAULT false"],
    ["Feed", "showTitle", "BOOLEAN NOT NULL DEFAULT true"],
    ["Feed", "titleSize", "INTEGER NULL"],
    ["Feed", "titleWeight", "VARCHAR(191) NOT NULL DEFAULT 'bold'"],
    ["Feed", "titleColor", "VARCHAR(191) NOT NULL DEFAULT ''"],
    ["Feed", "titleAlign", "VARCHAR(191) NOT NULL DEFAULT 'center'"],
    ["Feed", "showSubtitle", "BOOLEAN NOT NULL DEFAULT false"],
    ["Feed", "subtitle", "TEXT NULL"],
    ["Feed", "subtitleSize", "INTEGER NULL"],
    ["Feed", "subtitleColor", "VARCHAR(191) NOT NULL DEFAULT ''"],
    ["Feed", "headingGap", "INTEGER NOT NULL DEFAULT 12"],
    ["Feed", "postGap", "INTEGER NULL"],
    ["Feed", "paddingTop", "INTEGER NOT NULL DEFAULT 28"],
    ["Feed", "paddingBottom", "INTEGER NOT NULL DEFAULT 28"],
    ["Feed", "storiesColsDesktop", "INTEGER NOT NULL DEFAULT 6"],
    ["Feed", "storiesColsMobile", "INTEGER NOT NULL DEFAULT 5"],
    ["Feed", "mobileSettings", "TEXT NULL"],
    ["Feed", "background", "VARCHAR(191) NOT NULL DEFAULT 'transparent'"],
    ["Feed", "bgColor", "VARCHAR(191) NOT NULL DEFAULT '#ffffff'"],
    ["Feed", "profileAvatar", "BOOLEAN NOT NULL DEFAULT true"],
    ["Feed", "profileName", "BOOLEAN NOT NULL DEFAULT true"],
    ["Feed", "profileFollow", "BOOLEAN NOT NULL DEFAULT true"],
    ["Feed", "profileFollowers", "BOOLEAN NOT NULL DEFAULT true"],
    ["Feed", "profilePosts", "BOOLEAN NOT NULL DEFAULT true"],
    ["Feed", "videoPlay", "VARCHAR(191) NOT NULL DEFAULT 'hover'"],
    ["Feed", "overlayLogo", "BOOLEAN NOT NULL DEFAULT true"],
    ["Feed", "overlayContent", "BOOLEAN NOT NULL DEFAULT false"],
    ["Feed", "customCss", "TEXT NULL"],
    // Per-feed order of Instagram posts (JSON array of post ids; NULL = the
    // shared order). Added for "each feed has its own order".
    ["Feed", "postOrder", "TEXT NULL"],
    // Phones' own drag order (feed editor, Mobile tab); NULL = postOrder.
    ["Feed", "mobilePostOrder", "TEXT NULL"],
    // "Show in your storefront" (Settings, shop-wide): both, instagram, custom.
    ["Feed", "mediaSource", "VARCHAR(191) NOT NULL DEFAULT 'both'"],
    // "instagram" (normal feed) or "media" (Media gallery: custom media only).
    ["Feed", "kind", "VARCHAR(191) NOT NULL DEFAULT 'instagram'"],
    // "Sort posts" (feed editor, desktop; phones keep theirs in mobileSettings).
    ["Feed", "sortOrder", "VARCHAR(191) NOT NULL DEFAULT 'custom'"],
    // Auto scroll layout (desktop; phones keep theirs in mobileSettings).
    ["Feed", "marqueeSpeed", "VARCHAR(191) NOT NULL DEFAULT 'normal'"],
    ["Feed", "marqueeDirection", "VARCHAR(191) NOT NULL DEFAULT 'left'"],
    ["Feed", "marqueePauseButton", "BOOLEAN NOT NULL DEFAULT true"],
    ["InstagramPost", "likeCount", "INTEGER NULL"],
    ["InstagramPost", "commentsCount", "INTEGER NULL"],
  ];
  for (const [table, column, definition] of editorColumns) {
    if (!(await columnExists(table, column))) {
      await run(
        `add ${table}.${column}`,
        `ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`,
      );
    }
  }

  // 2d. Instagram stories for the Stories bar layout (new table).
  if (!(await tableExists("InstagramStory"))) {
    await run(
      "create table InstagramStory",
      `CREATE TABLE \`InstagramStory\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`shop\` VARCHAR(191) NOT NULL,
        \`igMediaId\` VARCHAR(191) NOT NULL,
        \`mediaType\` VARCHAR(191) NOT NULL,
        \`mediaUrl\` TEXT NOT NULL,
        \`thumbnailUrl\` TEXT NULL,
        \`permalink\` TEXT NULL,
        \`timestamp\` DATETIME(3) NOT NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        UNIQUE INDEX \`InstagramStory_shop_igMediaId_key\`(\`shop\`, \`igMediaId\`),
        INDEX \`InstagramStory_shop_idx\`(\`shop\`),
        PRIMARY KEY (\`id\`)
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
  }

  // 2d. Product popup editor ("Product tagging posts"): one JSON row per shop.
  if (!(await tableExists("PopupSettings"))) {
    await run(
      "create table PopupSettings",
      `CREATE TABLE \`PopupSettings\` (
        \`shop\` VARCHAR(191) NOT NULL,
        \`settings\` TEXT NOT NULL,
        \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`shop\`)
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
  }

  // 2e. "Show posts on product pages" block settings: one JSON row per shop.
  if (!(await tableExists("ProductPageSettings"))) {
    await run(
      "create table ProductPageSettings",
      `CREATE TABLE \`ProductPageSettings\` (
        \`shop\` VARCHAR(191) NOT NULL,
        \`settings\` TEXT NOT NULL,
        \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`shop\`)
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
  }

  // 2g. Channels page: SEO snippets switch and Feed API key, one row per shop.
  if (!(await tableExists("ChannelSettings"))) {
    await run(
      "create table ChannelSettings",
      `CREATE TABLE \`ChannelSettings\` (
        \`shop\` VARCHAR(191) NOT NULL,
        \`seoEnabled\` BOOLEAN NOT NULL DEFAULT false,
        \`embedEnabled\` BOOLEAN NOT NULL DEFAULT true,
        \`emailEnabled\` BOOLEAN NOT NULL DEFAULT true,
        \`apiEnabled\` BOOLEAN NOT NULL DEFAULT true,
        \`bioEnabled\` BOOLEAN NOT NULL DEFAULT false,
        \`bioFeedId\` VARCHAR(191) NULL,
        \`bioTitle\` VARCHAR(120) NULL,
        \`bioStoreUrl\` VARCHAR(255) NULL,
        \`reviewsEnabled\` BOOLEAN NOT NULL DEFAULT false,
        \`apiKeyHash\` VARCHAR(64) NULL,
        \`apiKeyHint\` VARCHAR(8) NULL,
        \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`shop\`),
        UNIQUE INDEX \`ChannelSettings_apiKeyHash_key\` (\`apiKeyHash\`)
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
  }

  // Channel switches added after the table first shipped (no-op on new tables).
  for (const [column, definition] of [
    ["embedEnabled", "BOOLEAN NOT NULL DEFAULT true"],
    ["emailEnabled", "BOOLEAN NOT NULL DEFAULT true"],
    ["apiEnabled", "BOOLEAN NOT NULL DEFAULT true"],
    ["bioEnabled", "BOOLEAN NOT NULL DEFAULT false"],
    ["bioFeedId", "VARCHAR(191) NULL"],
    ["bioTitle", "VARCHAR(120) NULL"],
    ["bioStoreUrl", "VARCHAR(255) NULL"],
    // Settings > Reviews: star ratings on tagged products.
    ["reviewsEnabled", "BOOLEAN NOT NULL DEFAULT false"],
  ]) {
    if (!(await columnExists("ChannelSettings", column))) {
      await run(
        `add ChannelSettings.${column}`,
        `ALTER TABLE \`ChannelSettings\` ADD COLUMN \`${column}\` ${definition}`,
      );
    }
  }

  // 2f. Merchant feedback popup (star rating + comment), one row per shop.
  if (!(await tableExists("AppFeedback"))) {
    await run(
      "create table AppFeedback",
      `CREATE TABLE \`AppFeedback\` (
        \`shop\` VARCHAR(191) NOT NULL,
        \`rating\` INT NOT NULL,
        \`comment\` TEXT NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`shop\`)
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
  }

  // 2g. Analytics: daily totals of storefront widget events (new table).
  if (!(await tableExists("AnalyticsDaily"))) {
    await run(
      "create table AnalyticsDaily",
      `CREATE TABLE \`AnalyticsDaily\` (
        \`id\` INT NOT NULL AUTO_INCREMENT,
        \`shop\` VARCHAR(191) NOT NULL,
        \`day\` DATE NOT NULL,
        \`feedId\` VARCHAR(64) NOT NULL DEFAULT '',
        \`postId\` VARCHAR(64) NOT NULL DEFAULT '',
        \`productId\` VARCHAR(32) NOT NULL DEFAULT '',
        \`event\` VARCHAR(24) NOT NULL,
        \`count\` INT NOT NULL DEFAULT 0,
        \`valueCents\` INT NOT NULL DEFAULT 0,
        UNIQUE INDEX \`AnalyticsDaily_key\`(\`shop\`, \`day\`, \`feedId\`, \`postId\`, \`productId\`, \`event\`),
        INDEX \`AnalyticsDaily_shop_day_idx\`(\`shop\`, \`day\`),
        PRIMARY KEY (\`id\`)
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
  }

  // 2h. Customer photos (UGC): shopper uploads waiting for the merchant's
  //     approval (app/ugc.server.ts, raw SQL). New table only.
  if (!(await tableExists("UgcSubmission"))) {
    await run(
      "create table UgcSubmission",
      `CREATE TABLE \`UgcSubmission\` (
        \`id\` VARCHAR(32) NOT NULL,
        \`shop\` VARCHAR(191) NOT NULL,
        \`status\` VARCHAR(16) NOT NULL DEFAULT 'pending',
        \`imageUrl\` VARCHAR(255) NOT NULL,
        \`caption\` TEXT NULL,
        \`name\` VARCHAR(80) NULL,
        \`email\` VARCHAR(191) NULL,
        \`productId\` VARCHAR(32) NULL,
        \`mediaId\` VARCHAR(191) NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`reviewedAt\` DATETIME(3) NULL,
        INDEX \`UgcSubmission_shop_status_idx\`(\`shop\`, \`status\`, \`createdAt\`),
        INDEX \`UgcSubmission_shop_email_idx\`(\`shop\`, \`email\`),
        PRIMARY KEY (\`id\`)
      ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
  }

  // 3. Every shop's oldest feed becomes its default if it has none, so theme
  //    blocks that don't name a feed keep showing exactly what they show today.
  if (dryRun && !(await columnExists("Feed", "isDefault"))) {
    console.log("[dry-run] would mark each shop's existing feed as default");
  } else {
    await run(
      "mark each shop's oldest feed as default (shops without one)",
      `UPDATE \`Feed\` f
         JOIN (
           SELECT shop, MIN(createdAt) AS firstCreated
           FROM \`Feed\`
           WHERE kind <> 'media'
           GROUP BY shop
           HAVING SUM(isDefault) = 0
         ) d ON d.shop = f.shop AND d.firstCreated = f.createdAt AND f.kind <> 'media'
       SET f.isDefault = true`,
    );
  }

  // 4. Replace unique(shop) with a plain index. Add the new index first so
  //    lookups by shop never lose their index.
  if (!(await indexExists("Feed", "Feed_shop_idx"))) {
    await run("create index Feed_shop_idx", "CREATE INDEX `Feed_shop_idx` ON `Feed`(`shop`)");
  }
  if (await indexExists("Feed", "Feed_shop_key")) {
    await run("drop unique constraint Feed_shop_key", "DROP INDEX `Feed_shop_key` ON `Feed`");
  }

  const [feeds, defaults] = await Promise.all([
    prisma.$queryRawUnsafe("SELECT COUNT(*) AS n FROM `Feed`"),
    (await columnExists("Feed", "isDefault"))
      ? prisma.$queryRawUnsafe("SELECT COUNT(*) AS n FROM `Feed` WHERE isDefault = true")
      : [{ n: "n/a" }],
  ]);
  console.log(`Done. Feeds: ${feeds[0].n}, default feeds: ${defaults[0].n}`);
}

main()
  .catch((error) => {
    console.error("Migration failed:", error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
