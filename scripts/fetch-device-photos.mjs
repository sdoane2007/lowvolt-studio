#!/usr/bin/env node
// Downloads manufacturer product photos for app/lib/industry-products-extended.json.
//
//   npm run photos:fetch                 fetch photos that are not downloaded yet
//   npm run photos:fetch -- --force      re-download everything
//   npm run photos:fetch -- --only id1,id2
//
// For each entry it uses `imageSource` if set, otherwise the og:image / twitter:image of `photoPage`.
// Files are saved to public/device-models/expanded-<id>.<ext> and recorded in app/lib/device-photos.json,
// which is what makes the photo tile appear in the app. Review the images, then commit both.
import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const catalogPath = path.join(root, "app/lib/industry-products-extended.json");
const manifestPath = path.join(root, "app/lib/device-photos.json");
const outDir = path.join(root, "public/device-models");

const args = process.argv.slice(2);
const force = args.includes("--force");
const onlyIndex = args.indexOf("--only");
const only = onlyIndex >= 0 ? new Set((args[onlyIndex + 1] || "").split(",").filter(Boolean)) : null;

const UA = "Mozilla/5.0 (compatible; LowVoltStudioPhotoFetcher/1.0)";
const EXT = { "image/jpeg": "jpg", "image/jpg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif" };
const MAX_BYTES = 8 * 1024 * 1024;
const MIN_BYTES = 1024;

const exists = (file) => access(file).then(() => true, () => false);
const decode = (s) => s.replace(/&amp;/g, "&").replace(/&#x2F;/gi, "/").replace(/&#47;/g, "/").replace(/&quot;/g, '"').trim();

async function get(url) {
  const res = await fetch(url, { headers: { "user-agent": UA, accept: "*/*" }, redirect: "follow", signal: AbortSignal.timeout(25000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res;
}

function metaImage(html) {
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const key = /(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
    if (key !== "og:image" && key !== "og:image:url" && key !== "og:image:secure_url" && key !== "twitter:image") continue;
    const content = /content\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    if (content) return decode(content);
  }
  return null;
}

async function resolveImageUrl(entry) {
  if (entry.imageSource) return entry.imageSource;
  if (!entry.photoPage) return null;
  const res = await get(entry.photoPage);
  const finalUrl = res.url || entry.photoPage;
  const image = metaImage(await res.text());
  if (!image) throw new Error(`no og:image on ${entry.photoPage}`);
  return new URL(image, finalUrl).href;
}

async function download(url, id) {
  const res = await get(url);
  const type = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  const ext = EXT[type];
  if (!ext) throw new Error(`not an image (${type || "no content-type"}) at ${url}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length < MIN_BYTES || bytes.length > MAX_BYTES) throw new Error(`unexpected size ${bytes.length} bytes at ${url}`);
  const file = `expanded-${id}.${ext}`;
  await writeFile(path.join(outDir, file), bytes);
  return `/device-models/${file}`;
}

const catalog = JSON.parse(await readFile(catalogPath, "utf8"));
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
await mkdir(outDir, { recursive: true });

const byImageUrl = new Map(Object.values(manifest).map((r) => [r.imageSource, r.photo]));
const report = { downloaded: [], reused: [], kept: [], noSource: [], failed: [] };

for (const entry of catalog) {
  if (only && !only.has(entry.id)) continue;
  const current = manifest[entry.id];
  if (current && !force && (await exists(path.join(root, "public", current.photo)))) { report.kept.push(entry.id); continue; }
  try {
    const imageUrl = await resolveImageUrl(entry);
    if (!imageUrl) { report.noSource.push(entry.id); continue; }
    let photo = byImageUrl.get(imageUrl);
    if (photo && !force && (await exists(path.join(root, "public", photo)))) report.reused.push(entry.id);
    else { photo = await download(imageUrl, entry.id); byImageUrl.set(imageUrl, photo); report.downloaded.push(entry.id); }
    manifest[entry.id] = { photo, imageSource: imageUrl };
  } catch (error) {
    report.failed.push(`${entry.id}: ${error.message}`);
  }
}

const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)));
await writeFile(manifestPath, JSON.stringify(sorted, null, 2) + "\n");

console.log(`Downloaded ${report.downloaded.length}, reused ${report.reused.length}, already present ${report.kept.length}.`);
if (report.noSource.length) console.log(`\nNo photoPage/imageSource yet (${report.noSource.length}) — add one in industry-products-extended.json:\n  ${report.noSource.join("\n  ")}`);
if (report.failed.length) console.log(`\nFailed (${report.failed.length}) — fix the photoPage or set imageSource directly:\n  ${report.failed.join("\n  ")}`);
console.log("\nReview the new images in public/device-models/, then commit them with app/lib/device-photos.json.");
