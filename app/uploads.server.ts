import { randomUUID } from "crypto";
import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";

const UPLOADS_DIR = path.join(process.cwd(), "uploads");

function getAppUrl() {
  return process.env.SHOPIFY_APP_URL || "";
}

export async function saveUploadedFile(file: File) {
  await mkdir(UPLOADS_DIR, { recursive: true });

  const extension = path.extname(file.name) || "";
  const filename = `${randomUUID()}${extension}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  await writeFile(path.join(UPLOADS_DIR, filename), buffer);

  return {
    url: `/uploads/${filename}`,
    filename,
  };
}

export function getUploadedFilePath(filename: string) {
  return path.join(UPLOADS_DIR, filename);
}

// Uploaded files are stored as a relative path so they keep working even if
// the app's domain (e.g. a local dev tunnel URL) changes after upload.
// URLs added directly by merchants are already absolute and pass through.
export function resolveMediaUrl(url: string) {
  if (url.startsWith("/")) {
    return `${getAppUrl()}${url}`;
  }
  return url;
}

// Customer photos (UGC): bytes that were already checked, saved as
// /uploads/<prefix>-<uuid>.<ext>.
export async function saveUploadedBuffer(buffer: Buffer, extension: string, prefix: string) {
  await mkdir(UPLOADS_DIR, { recursive: true });
  const filename = `${prefix}-${randomUUID()}.${extension}`;
  await writeFile(path.join(UPLOADS_DIR, filename), buffer);
  return { url: `/uploads/${filename}`, filename };
}

/** Deletes a file saved by this app (a "/uploads/<name>" URL); anything else is ignored. */
export async function deleteUploadedFile(url: string) {
  const match = /^\/uploads\/([\w-]+\.[a-z0-9]+)$/i.exec(url);
  if (!match) return;
  try {
    await unlink(path.join(UPLOADS_DIR, match[1]));
  } catch {
    // Already gone.
  }
}
