#!/usr/bin/env node
/**
 * scripts/generate-batch2-assets.mjs
 *
 * Fetches verified official Wikipedia lead images (REST API /page/summary/<Exact_Title>)
 * for Batch 2 (6 categories = 300 images), enforces strict photo-only & resolution guards,
 * crops/converts to 800x800 PNG (center cover) via sharp, and saves to assets/<catId>/<num>.png.
 *
 * Strict Guard Rules:
 *   - Uses curated 1-to-1 Wikipedia titles ONLY (no generic Wikimedia Commons text search).
 *   - Rejects .svg, maps, flags, coats of arms, diagrams, icons, logos, and images < 400px wide.
 *   - Leaves any unverified/non-photographic slot strictly EMPTY (never substitutes random images)
 *     and reports all missing slots cleanly at the end.
 */

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { BATCH2_WIKI_TITLES } from "./batch2/wikiTitles.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

const TOOLS_PKG =
  process.env.BATCH1_TOOLS_PKG ||
  "C:/Users/noord/.gemini/antigravity/brain/91a7c457-f2b9-43b8-b72d-2e3fc93c6e50/scratch/gen-tools/package.json";

const requireFromTools = createRequire(fs.existsSync(TOOLS_PKG) ? TOOLS_PKG : path.join(ROOT_DIR, "package.json"));

const USER_AGENT = "AlMaidanQuizBot/1.0 (https://meedanplay.app; media-audit@meedanplay.app)";
const CONCURRENCY = 4;
const REQUEST_GAP_MS = 120;

const FORBIDDEN_URL_RE =
  /(\.svg(\.png)?(\?|$)|\.gif(\?|$)|flag_of|coat_of_arms|emblem_of|seal_of|locator|location_map|range_map|distribution_map|blank_map|_map\.|_map_|orthographic|diagram|schema|(?:^|[/_-])chart(?:[._-]|$)|(?:^|[/_-])graph(?:[._-]|$)|silhouette|(?:^|[/_-])symbol(?:[._-]|$)|(?:^|[/_-])icon(?:[._-]|$)|(?:^|[/_-])logo(?:[._-]|$)|ambox|question_book|commons-logo|stub|wikipe-tan|disambig)/i;

// Extra strictness for currency category: reject pure coins/seals/emblems if page lead image isn't a banknote/currency photo
const CURRENCY_REJECT_RE = /(flag_of|coat_of_arms|map|seal|symbol|emblem|central_bank_building|headquarters)/i;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchWithRetry(url, opts = {}, maxRetries = 4) {
  let delay = 900;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(url, {
        ...opts,
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "application/json, image/*",
          ...(opts.headers || {})
        },
        signal: AbortSignal.timeout(opts.timeoutMs || 20000)
      });
      if (res.status === 429 || res.status === 503 || res.status === 502) {
        const ra = Number(res.headers.get("retry-after"));
        const waitMs = Number.isFinite(ra) && ra > 0 ? ra * 1000 : delay;
        if (attempt < maxRetries) {
          await sleep(Math.min(waitMs, 15000));
          delay = Math.min(delay * 2, 12000);
          continue;
        }
      }
      return res;
    } catch (err) {
      if (attempt >= maxRetries) throw err;
      await sleep(delay);
      delay = Math.min(delay * 2, 8000);
    }
  }
  throw new Error(`Exhausted retries for ${url}`);
}

function isCleanPhotoUrl(url, catId) {
  if (!url || typeof url !== "string") return false;
  if (FORBIDDEN_URL_RE.test(url)) return false;
  if (catId === "sh16-zoom-cur" && CURRENCY_REJECT_RE.test(url)) return false;
  // Require raster image extension in Wikimedia URL
  if (!/\.(jpe?g|png|webp)(\?|$)/i.test(url)) return false;
  return true;
}

const summaryCache = new Map();
const imageBufferCache = new Map();

async function fetchWikidataP18Image(qid, catId) {
  if (!qid || !/^Q\d+$/i.test(qid)) return null;
  try {
    await sleep(REQUEST_GAP_MS);
    const wdUrl = `https://www.wikidata.org/wiki/Special:EntityData/${qid}.json`;
    const wdRes = await fetchWithRetry(wdUrl);
    if (!wdRes.ok) return null;
    const wdJson = await wdRes.json();
    const claims = wdJson?.entities?.[qid]?.claims?.P18;
    if (!Array.isArray(claims) || claims.length === 0) return null;

    for (const c of claims.slice(0, 3)) {
      const fileName = c?.mainsnak?.datavalue?.value;
      if (!fileName || typeof fileName !== "string") continue;
      if (!isCleanPhotoUrl(fileName, catId)) continue;

      await sleep(REQUEST_GAP_MS);
      const infoUrl =
        "https://commons.wikimedia.org/w/api.php?action=query&titles=" +
        encodeURIComponent("File:" + fileName) +
        "&prop=imageinfo&iiprop=url|size&iiurlwidth=960&format=json";
      const infoRes = await fetchWithRetry(infoUrl);
      if (!infoRes.ok) continue;
      const infoJson = await infoRes.json();
      const pages = Object.values(infoJson?.query?.pages || {});
      const ii = pages[0]?.imageinfo?.[0];
      if (!ii || !ii.url) continue;
      if ((ii.width || 0) < 400 || (ii.height || 0) < 220) continue;
      if (!isCleanPhotoUrl(ii.url, catId)) continue;

      return {
        title: `${qid}:${fileName}`,
        origUrl: ii.url,
        downloadUrl: ii.thumburl || ii.url,
        origWidth: ii.width,
        origHeight: ii.height
      };
    }
  } catch (_err) {}
  return null;
}

async function fetchWikipediaLeadImage(title, catId) {
  const cacheKey = `${catId}::${title}`;
  if (summaryCache.has(cacheKey)) {
    return summaryCache.get(cacheKey);
  }

  const encoded = encodeURIComponent(title.replace(/\s+/g, "_"));
  const apiUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encoded}`;

  try {
    await sleep(REQUEST_GAP_MS);
    const res = await fetchWithRetry(apiUrl);
    if (!res.ok) {
      summaryCache.set(cacheKey, null);
      return null;
    }
    const data = await res.json();
    if (!data || data.type === "disambiguation") {
      summaryCache.set(cacheKey, null);
      return null;
    }

    const orig = data.originalimage;
    const thumb = data.thumbnail;

    // 1. Primary: Official Wikipedia REST summary lead photo
    if (orig && orig.source && (orig.width || 0) >= 400 && (orig.height || 0) >= 220 && isCleanPhotoUrl(orig.source, catId)) {
      let downloadUrl = orig.source;
      if (thumb && thumb.source && (orig.width || 0) > 1800) {
        const scaled = thumb.source.replace(/\/\d+px-/, "/960px-");
        if (isCleanPhotoUrl(scaled, catId)) {
          downloadUrl = scaled;
        }
      }
      const result = {
        title: data.title || title,
        origUrl: orig.source,
        downloadUrl,
        origWidth: orig.width,
        origHeight: orig.height
      };
      summaryCache.set(cacheKey, result);
      return result;
    }

    // 2. Fallback: Exact Wikidata entity's official P18 photograph (for pages whose infobox lead is an SVG logo, e.g. Eiffel Tower)
    if (data.wikibase_item) {
      const wdResult = await fetchWikidataP18Image(data.wikibase_item, catId);
      if (wdResult) {
        summaryCache.set(cacheKey, wdResult);
        return wdResult;
      }
    }

    summaryCache.set(cacheKey, null);
    return null;
  } catch (_err) {
    summaryCache.set(cacheKey, null);
    return null;
  }
}

async function downloadAndConvertToPng800(imageInfo, sharp) {
  const key = imageInfo.origUrl;
  if (imageBufferCache.has(key)) {
    return imageBufferCache.get(key);
  }

  let buf = null;
  for (const url of [imageInfo.downloadUrl, imageInfo.origUrl]) {
    try {
      await sleep(REQUEST_GAP_MS);
      const res = await fetchWithRetry(url, { timeoutMs: 25000 }, 3);
      if (!res.ok) continue;
      const ct = String(res.headers.get("content-type") || "").toLowerCase();
      if (!ct.startsWith("image/jpeg") && !ct.startsWith("image/png") && !ct.startsWith("image/webp")) {
        continue;
      }
      const raw = Buffer.from(await res.arrayBuffer());
      const meta = await sharp(raw).metadata();
      if (!meta || (meta.width || 0) < 400 || (meta.height || 0) < 200) {
        continue;
      }
      buf = await sharp(raw)
        .rotate()
        .resize(800, 800, { fit: "cover", position: "centre" })
        .png({ compressionLevel: 9, palette: true, quality: 92, effort: 8 })
        .toBuffer();
      break;
    } catch (_err) {
      // try fallback origUrl
    }
  }

  if (buf) {
    imageBufferCache.set(key, buf);
  }
  return buf;
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r") {
      continue;
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

async function fetchSheetMetadata() {
  const cfgText = fs.readFileSync(path.join(ROOT_DIR, "sheets-config.js"), "utf8");
  const qUrl = cfgText.match(/questionsCsvUrl\s*:\s*["']([^"']+)["']/)[1];
  const res = await fetch(qUrl, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`Sheets CSV returned HTTP ${res.status}`);
  const rows = parseCsv(await res.text());
  const headers = rows[0].map((h) => h.trim());
  const metaMap = new Map();
  for (let i = 1; i < rows.length; i++) {
    const obj = {};
    headers.forEach((h, idx) => (obj[h] = (rows[i][idx] || "").trim()));
    if (!BATCH2_WIKI_TITLES[obj.categoryId]) continue;
    const file = path.basename(obj.questionImage || "");
    metaMap.set(`${obj.categoryId}/${file}`, { id: obj.id, answer: obj.answer, question: obj.question });
  }
  return metaMap;
}

async function main() {
  console.log("=== Al-Maidan Batch 2 Asset Generator (Wikipedia Official Lead Images -> 800x800 PNG) ===\n");
  const sharp = requireFromTools("sharp");
  const sheetMeta = await fetchSheetMetadata();

  const tasks = [];
  for (const [catId, filesObj] of Object.entries(BATCH2_WIKI_TITLES)) {
    const outDir = path.join(ROOT_DIR, "assets", catId);
    fs.mkdirSync(outDir, { recursive: true });
    for (const [fileName, candidateTitles] of Object.entries(filesObj)) {
      tasks.push({
        catId,
        fileName,
        outPath: path.join(outDir, fileName),
        candidateTitles,
        meta: sheetMeta.get(`${catId}/${fileName}`) || { id: `${catId}-${fileName}`, answer: candidateTitles[0] }
      });
    }
  }

  console.log(`Total Batch 2 slots queued: ${tasks.length}\n`);

  const stats = {};
  for (const catId of Object.keys(BATCH2_WIKI_TITLES)) {
    stats[catId] = { total: 0, generated: 0, missing: [] };
  }

  let cursor = 0;
  let processed = 0;
  const startMs = Date.now();

  async function worker() {
    while (cursor < tasks.length) {
      const task = tasks[cursor++];
      stats[task.catId].total++;

      // Skip already-generated verified PNGs on resume so retries are fast
      if (fs.existsSync(task.outPath) && fs.statSync(task.outPath).size >= 1024) {
        stats[task.catId].generated++;
        processed++;
        continue;
      }

      let saved = false;
      let rejectReason = "No valid Wikipedia lead photo";

      for (const title of task.candidateTitles) {
        const info = await fetchWikipediaLeadImage(title, task.catId);
        if (!info) {
          rejectReason = `No clean >=400px photo on en.wikipedia (${task.candidateTitles.join(" | ")})`;
          continue;
        }
        const pngBuf = await downloadAndConvertToPng800(info, sharp);
        if (pngBuf) {
          fs.writeFileSync(task.outPath, pngBuf);
          saved = true;
          break;
        } else {
          rejectReason = `Download/decode failed or <400px (${info.origUrl})`;
        }
      }

      if (saved) {
        stats[task.catId].generated++;
      } else {
        if (fs.existsSync(task.outPath)) fs.unlinkSync(task.outPath);
        stats[task.catId].missing.push({
          file: task.fileName,
          id: task.meta.id,
          answer: task.meta.answer,
          titles: task.candidateTitles.join(" | "),
          reason: rejectReason
        });
      }

      processed++;
      if (processed % 25 === 0 || processed === tasks.length) {
        const sec = Math.max(1, Math.round((Date.now() - startMs) / 1000));
        console.log(`[Progress] ${processed}/${tasks.length} (${(processed / sec).toFixed(1)} imgs/s)`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  console.log("\n=== BATCH 2 SUMMARY REPORT ===");
  let totalGen = 0;
  let totalMiss = 0;
  for (const [catId, st] of Object.entries(stats)) {
    totalGen += st.generated;
    totalMiss += st.missing.length;
    console.log(`  ${catId.padEnd(18)} | generated=${String(st.generated).padStart(2)}/${st.total} | missing=${st.missing.length}`);
  }
  console.log(`  TOTAL              | generated=${totalGen}/${tasks.length} | missing=${totalMiss}\n`);

  console.log("=== MISSING ITEMS (LEFT EMPTY FOR MANUAL PROVISION) ===");
  for (const [catId, st] of Object.entries(stats)) {
    if (st.missing.length === 0) continue;
    console.log(`\n[${catId}] (${st.missing.length} missing):`);
    for (const m of st.missing) {
      console.log(`  - [${m.file}] (${m.id}) => ${m.answer} | tried: ${m.titles}`);
    }
  }
}

main().catch((err) => {
  console.error("Batch 2 generation failed:", err);
  process.exit(1);
});
