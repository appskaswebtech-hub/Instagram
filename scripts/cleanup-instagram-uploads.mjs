// Frees disk space taken by the old Instagram media copies in ./uploads.
//
//   node --env-file=.env scripts/cleanup-instagram-uploads.mjs           # only list
//   node --env-file=.env scripts/cleanup-instagram-uploads.mjs --apply   # delete
//
// Instagram posts, stories and profile pictures used to be downloaded into
// ./uploads as "ig-<id>.<ext>". The app now shows them straight from
// Instagram's CDN, and each shop's stored URLs are switched over the next time
// its feed is viewed (or by the hourly refresher). This script deletes an
// "ig-*" file only when no database row still points to it, so it is safe to
// run at any time and again later. Merchant uploads (custom media, UUID file
// names) are never touched.
import { readdir, stat, unlink } from "fs/promises";
import path from "path";
import { PrismaClient } from "@prisma/client";

const apply = process.argv.includes("--apply");
const UPLOADS_DIR = path.join(process.cwd(), "uploads");
const prisma = new PrismaClient();

async function referencedFiles() {
  const texts = [];
  const add = (value) => value && texts.push(value);

  const posts = await prisma.instagramPost.findMany({
    select: { mediaUrl: true, thumbnailUrl: true, carouselChildren: true },
  });
  posts.forEach((p) => [p.mediaUrl, p.thumbnailUrl, p.carouselChildren].forEach(add));

  const stories = await prisma.instagramStory.findMany({ select: { mediaUrl: true, thumbnailUrl: true } });
  stories.forEach((s) => [s.mediaUrl, s.thumbnailUrl].forEach(add));

  const accounts = await prisma.instagramAccount.findMany({ select: { profilePictureUrl: true } });
  accounts.forEach((a) => add(a.profilePictureUrl));

  const custom = await prisma.customMedia.findMany({ select: { url: true } });
  custom.forEach((c) => add(c.url));

  const names = new Set();
  for (const text of texts) {
    for (const match of text.matchAll(/\/uploads\/([^"'\s?]+)/g)) names.add(match[1]);
  }
  return names;
}

async function main() {
  let files;
  try {
    files = await readdir(UPLOADS_DIR);
  } catch {
    console.log(`No uploads folder at ${UPLOADS_DIR}, nothing to do.`);
    return;
  }

  const referenced = await referencedFiles();
  const candidates = files.filter((name) => name.startsWith("ig-"));
  const stillUsed = candidates.filter((name) => referenced.has(name));
  const removable = candidates.filter((name) => !referenced.has(name));

  let bytes = 0;
  for (const name of removable) {
    const file = path.join(UPLOADS_DIR, name);
    bytes += (await stat(file)).size;
    if (apply) await unlink(file);
  }

  const mb = (bytes / 1024 / 1024).toFixed(1);
  console.log(`Instagram copies in uploads: ${candidates.length}`);
  console.log(`Still used by the database (kept): ${stillUsed.length}`);
  console.log(
    apply
      ? `Deleted: ${removable.length} files (${mb} MB freed)`
      : `Would delete: ${removable.length} files (${mb} MB). Run again with --apply to delete.`,
  );
  if (stillUsed.length) {
    console.log(
      "Kept files belong to shops whose feeds have not refreshed yet (or whose Instagram " +
        "connection is broken). Run this again in a day or two.",
    );
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
