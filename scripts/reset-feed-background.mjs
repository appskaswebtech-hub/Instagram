// One-time data fix: feeds whose Background is "Bordered card" ("frame", the
// old default) become "Transparent". Covers the desktop column and the mobile
// settings JSON. Nothing else is touched; running it again changes nothing.
//
//   node --env-file=.env scripts/reset-feed-background.mjs --dry-run  # list only
//   node --env-file=.env scripts/reset-feed-background.mjs            # apply
//
// Floating feeds are unaffected on the storefront (the bubble always uses its
// own style).
import { PrismaClient } from "@prisma/client";

const dryRun = process.argv.includes("--dry-run");
const prisma = new PrismaClient();

async function main() {
  const desktop = await prisma.feed.findMany({
    where: { background: "frame" },
    select: { id: true, shop: true, name: true },
  });
  console.log(`Desktop: ${desktop.length} feed(s) with "Bordered card"`);
  for (const feed of desktop) console.log(`  ${feed.shop} | ${feed.name} | ${feed.id}`);
  if (!dryRun && desktop.length > 0) {
    const result = await prisma.feed.updateMany({
      where: { background: "frame" },
      data: { background: "transparent" },
    });
    console.log(`  -> updated ${result.count}`);
  }

  const withMobile = await prisma.feed.findMany({
    where: { mobileSettings: { contains: '"background":"frame"' } },
    select: { id: true, shop: true, name: true, mobileSettings: true },
  });
  let mobileCount = 0;
  for (const feed of withMobile) {
    let settings;
    try {
      settings = JSON.parse(feed.mobileSettings);
    } catch {
      continue;
    }
    if (!settings || settings.background !== "frame") continue;
    mobileCount++;
    console.log(`  mobile: ${feed.shop} | ${feed.name} | ${feed.id}`);
    if (!dryRun) {
      settings.background = "transparent";
      await prisma.feed.update({
        where: { id: feed.id },
        data: { mobileSettings: JSON.stringify(settings) },
      });
    }
  }
  console.log(`Mobile: ${mobileCount} feed(s) with "Bordered card"${dryRun || mobileCount === 0 ? "" : " -> updated"}`);
  if (dryRun) console.log("\nDry run: nothing was changed. Run without --dry-run to apply.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
