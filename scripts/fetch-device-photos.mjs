#!/usr/bin/env node
// Downloads manufacturer product photos for app/lib/industry-products-extended.json.
//
//   npm run photos:fetch                 fetch photos that are not downloaded yet
//   npm run photos:fetch -- --force      re-download everything
//   npm run photos:fetch -- --only id1,id2
//   npm run photos:fetch -- --catalog app/lib/network-catalog.json   (rack/network equipment)
//
// For each entry it uses, in order:
//   1. `imageSource`, if set (a direct image URL);
//   2. the og:image / twitter:image of the model's own `photoPage`;
//   3. an image on `photoPage` whose file name contains the model number (see `photoTokens`);
//   4. an image on one of `photoFallbackPages` (manufacturer listing pages) whose file name contains the
//      model number. Listing pages' own og:image is never used, since it is a generic banner.
// Files are saved to public/device-models/expanded-<id>.<ext> and recorded in app/lib/device-photos.json,
// which is what makes the photo tile appear in the app. Review the images, then commit both.
import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const catalogIndex = process.argv.indexOf("--catalog");
const catalogPath = path.resolve(root, catalogIndex >= 0 ? process.argv[catalogIndex + 1] : "app/lib/industry-products-extended.json");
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

async function get(url, accept = "text/html,application/xhtml+xml,*/*;q=0.8") {
  const res = await fetch(url, { headers: { "user-agent": UA, accept }, redirect: "follow", signal: AbortSignal.timeout(25000) });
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

const SKIP = /accessor|spec|icon|logo|favicon|sprite|avatar|badge|flag|placeholder|background|pattern/i;
const pageCache = new Map();

async function loadPage(url) {
  if (!pageCache.has(url)) {
    pageCache.set(url, (async () => {
      const res = await get(url);
      const html = (await res.text()).replace(/\\u002F/gi, "/").replace(/\\\//g, "/");
      return { html, finalUrl: res.url || url };
    })());
  }
  return pageCache.get(url);
}

function defaultTokens(entry) {
  const first = entry.model.split(/\s+/)[0].toLowerCase();
  return [...new Set([first, first.replace(/-/g, "")])];
}

// Product image size/format for CDNs that support URL transforms (Cloudinary, used by Verkada).
function normalizeImageUrl(url) {
  if (!url.includes("/image/upload/")) return url;
  return url.replace(/f_auto/g, "f_jpg").replace(/\bw_\d+/g, "w_800");
}

function imageCandidates(page) {
  const found = [];
  const pattern = /(?:https?:)?\/\/[^\s"'<>()\\]+|["'(]\/[^\s"'<>()\\]+?\.(?:jpe?g|png|webp)(?:\?[^\s"'<>()\\]*)?/gi;
  for (const raw of page.html.match(pattern) || []) {
    const cleaned = decode(raw.replace(/^["'(]/, "").replace(/,+$/, ""));
    let url;
    try { url = new URL(cleaned, page.finalUrl); } catch { continue; }
    let pathName;
    try { pathName = decodeURIComponent(url.pathname).toLowerCase(); } catch { pathName = url.pathname.toLowerCase(); }
    const isImage = /\.(?:jpe?g|png|webp)$/.test(pathName) || pathName.includes("/image/upload/");
    if (!isImage || SKIP.test(pathName)) continue;
    found.push({ href: url.href, pathName });
  }
  return found;
}

function matchToken(page, token) {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const bounded = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`);
  return imageCandidates(page).find((c) => bounded.test(c.pathName))?.href ?? null;
}

async function resolveImageUrl(entry) {
  if (entry.imageSource) return { url: entry.imageSource, how: "imageSource" };
  const tokens = (entry.photoTokens || defaultTokens(entry)).map((t) => t.toLowerCase()).filter((t) => t.length >= 3);
  const problems = [];
  if (entry.photoPage) {
    try {
      const page = await loadPage(entry.photoPage);
      const og = metaImage(page.html);
      if (og) return { url: normalizeImageUrl(new URL(og, page.finalUrl).href), how: "product page" };
      for (const token of tokens) {
        const hit = matchToken(page, token);
        if (hit) return { url: normalizeImageUrl(hit), how: "product page" };
      }
      problems.push(`no product image on ${entry.photoPage}`);
    } catch (error) {
      problems.push(error.message);
    }
  }
  const fallbacks = entry.photoFallbackPages || [];
  const pages = [];
  for (const url of fallbacks) {
    try { pages.push(await loadPage(url)); } catch (error) { problems.push(error.message); }
  }
  for (const token of tokens) {
    for (const page of pages) {
      const hit = matchToken(page, token);
      if (hit) return { url: normalizeImageUrl(hit), how: `listing page ${page.finalUrl}` };
    }
  }
  if (!entry.photoPage && !fallbacks.length) return null;
  throw new Error(`${problems.join("; ") || "no matching image"}${tokens.length ? ` (looked for: ${tokens.join(", ")})` : ""}`);
}

async function download(url, id) {
  const res = await get(url, "image/jpeg,image/png,image/webp;q=0.8,*/*;q=0.5");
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
const report = { downloaded: [], reused: [], kept: [], noSource: [], failed: [], fromListing: [] };

for (const entry of catalog) {
  if (only && !only.has(entry.id)) continue;
  // Entries that already point at a bundled photo need nothing.
  if (entry.photo && !force && (await exists(path.join(root, "public", entry.photo)))) { report.kept.push(entry.id); continue; }
  const current = manifest[entry.id];
  if (current && !force && (await exists(path.join(root, "public", current.photo)))) { report.kept.push(entry.id); continue; }
  try {
    const resolved = await resolveImageUrl(entry);
    if (!resolved) { report.noSource.push(entry.id); continue; }
    const imageUrl = resolved.url;
    if (resolved.how.startsWith("listing")) report.fromListing.push(`${entry.id} (${resolved.how})`);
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
if (report.noSource.length) console.log(`\nNo photoPage/imageSource yet (${report.noSource.length}) — add one in ${path.relative(root, catalogPath)}:\n  ${report.noSource.join("\n  ")}`);
if (report.failed.length) console.log(`\nFailed (${report.failed.length}) — fix the photoPage or set imageSource directly:\n  ${report.failed.join("\n  ")}`);
if (report.fromListing.length) console.log(`\nFound on a listing page rather than the product's own page (${report.fromListing.length}) — double-check these:\n  ${report.fromListing.join("\n  ")}`);
console.log("\nReview the new images in public/device-models/, then commit them with app/lib/device-photos.json.");
