#!/usr/bin/env node
/**
 * scripts/generate-batch5a-assets.mjs
 *
 * Generates Batch 5A verified 600x600 palette-compressed PNG assets inside assets/:
 *   1. sh16-jersey    (100 pro SVG->PNG football jerseys: 01.png .. 100.png — zero crests/text)
 *   2. sh16-link-play (50 multi-image questions: player portrait via Wikipedia/Wikidata P18
 *                      + official country flag via flagcdn OR pro club jersey via jerseyRenderer)
 *
 * Strict rules:
 *   - Output: 600x600 PNG with palette: true, quality: 80, compressionLevel: 9
 *   - Reads literal paths from live Google Sheets CSV without altering filenames.
 *   - Rejects .svg, .gif, maps/icons/logos, and photos < 400px wide.
 *   - Leaves any missing/unverified slot strictly EMPTY and reports it cleanly.
 */

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { CLUB_KITS, JERSEY_100, LINK_PLAY_50 } from "./batch5a/batch5aData.mjs";
import { buildJerseySvg } from "./batch5a/jerseyRenderer.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

const TOOLS_PKG =
  process.env.BATCH1_TOOLS_PKG ||
  "C:/Users/noord/.gemini/antigravity/brain/91a7c457-f2b9-43b8-b72d-2e3fc93c6e50/scratch/gen-tools/package.json";
const requireFromTools = createRequire(fs.existsSync(TOOLS_PKG) ? TOOLS_PKG : path.join(ROOT_DIR, "package.json"));

const TARGET_CATEGORIES = ["sh16-jersey", "sh16-link-play"];
const USER_AGENT = "AlMaidanQuizBot/1.0 (https://meedanplay.app; media-audit@meedanplay.app)";
const CONCURRENCY = 5;
const REQUEST_GAP_MS = 110;

const FORBIDDEN_PHOTO_RE =
  /(\.svg(\.png)?(\?|$)|\.gif(\?|$)|flag_of|coat_of_arms|emblem_of|seal_of|locator|location_map|range_map|distribution_map|blank_map|_map\.|_map_|orthographic|diagram|schema|(?:^|[/_-])chart(?:[._-]|$)|(?:^|[/_-])graph(?:[._-]|$)|silhouette|(?:^|[/_-])symbol(?:[._-]|$)|(?:^|[/_-])icon(?:[._-]|$)|(?:^|[/_-])logo(?:[._-]|$)|ambox|question_book|commons-logo|stub|wikipe-tan|disambig)/i;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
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

async function fetchWithRetry(url, opts = {}, maxRetries = 4) {
  let delay = 800;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(url, {
        ...opts,
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "application/json, image/*",
          ...(opts.headers || {})
        },
        signal: AbortSignal.timeout(opts.timeoutMs || 22000)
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
  throw new Error(`Exhausted retries: ${url}`);
}

function isCleanPhotoUrl(url) {
  if (!url || typeof url !== "string") return false;
  if (!/\.(jpe?g|png|webp)(\?|$)/i.test(url)) return false;
  if (FORBIDDEN_PHOTO_RE.test(url)) return false;
  return true;
}

const summaryCache = new Map();
const rawBufferCache = new Map();
const renderedFlagCache = new Map();
const renderedKitCache = new Map();

async function fetchWikidataP18(qid) {
  if (!qid || !/^Q\d+$/i.test(qid)) return null;
  try {
    await sleep(REQUEST_GAP_MS);
    const wdRes = await fetchWithRetry(`https://www.wikidata.org/wiki/Special:EntityData/${qid}.json`);
    if (!wdRes.ok) return null;
    const wdJson = await wdRes.json();
    const claims = wdJson?.entities?.[qid]?.claims?.P18;
    if (!Array.isArray(claims) || claims.length === 0) return null;

    for (const c of claims.slice(0, 3)) {
      const fileName = c?.mainsnak?.datavalue?.value;
      if (!fileName || !isCleanPhotoUrl(fileName)) continue;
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
      if (!ii || !ii.url || (ii.width || 0) < 400 || (ii.height || 0) < 220) continue;
      if (!isCleanPhotoUrl(ii.url)) continue;
      return { origUrl: ii.url, downloadUrl: ii.thumburl || ii.url };
    }
  } catch (_err) {}
  return null;
}

async function resolveWikiPhoto(titles) {
  for (const title of titles) {
    if (summaryCache.has(title)) {
      const cached = summaryCache.get(title);
      if (cached) return cached;
      continue;
    }

    let found = null;
    try {
      await sleep(REQUEST_GAP_MS);
      const encoded = encodeURIComponent(title.replace(/ /g, "_"));
      const res = await fetchWithRetry(`https://en.wikipedia.org/api/rest_v1/page/summary/${encoded}`);
      if (res.ok) {
        const data = await res.json();
        const orig = data?.originalimage;
        const thumb = data?.thumbnail;

        if (orig?.source && isCleanPhotoUrl(orig.source) && (orig.width || 0) >= 400 && (orig.height || 0) >= 220) {
          let downloadUrl = orig.source;
          if (thumb?.source && /\/thumb\//.test(thumb.source)) {
            const targetW = Math.min(960, orig.width);
            downloadUrl = thumb.source.replace(/\/\d+px-([^/]+)$/, `/${targetW}px-$1`);
          }
          found = { title, origUrl: orig.source, downloadUrl };
        } else if (data?.wikibase_item) {
          const p18 = await fetchWikidataP18(data.wikibase_item);
          if (p18) found = { title: `${title} (${data.wikibase_item})`, ...p18 };
        }
      }
    } catch (_err) {}

    summaryCache.set(title, found);
    if (found) return found;
  }
  return null;
}

async function downloadBuffer(url, fallbackUrl = null, minBytes = 2000) {
  if (rawBufferCache.has(url)) return rawBufferCache.get(url);

  const tryFetch = async (u) => {
    await sleep(REQUEST_GAP_MS);
    const res = await fetchWithRetry(u, { timeoutMs: 28000 });
    if (!res.ok) return null;
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    if (!ct.startsWith("image/") || ct.includes("svg") || ct.includes("gif")) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < minBytes) return null;
    return buf;
  };

  let buf = await tryFetch(url);
  if (!buf && fallbackUrl && fallbackUrl !== url) {
    buf = await tryFetch(fallbackUrl);
  }
  if (buf) rawBufferCache.set(url, buf);
  return buf;
}

async function renderKitPng(sharp, kitId) {
  if (renderedKitCache.has(kitId)) return renderedKitCache.get(kitId);
  const spec = CLUB_KITS[kitId];
  if (!spec) throw new Error(`Unknown club kit: ${kitId}`);
  const svgStr = buildJerseySvg(spec);
  const buf = await sharp(Buffer.from(svgStr))
    .resize(600, 600)
    .png({ palette: true, quality: 80, compressionLevel: 9 })
    .toBuffer();
  renderedKitCache.set(kitId, buf);
  return buf;
}

async function renderFlagPng(sharp, iso2) {
  const code = iso2.toLowerCase();
  if (renderedFlagCache.has(code)) return renderedFlagCache.get(code);

  const url = `https://flagcdn.com/w640/${code}.png`;
  const raw = await downloadBuffer(url, null, 100);
  if (!raw) throw new Error(`Flag download failed for ${code}`);

  const flagResized = await sharp(raw)
    .resize(500, 340, { fit: "inside", withoutEnlargement: false })
    .png()
    .toBuffer();
  const meta = await sharp(flagResized).metadata();
  const fw = meta.width || 500;
  const fh = meta.height || 333;
  const left = Math.round((600 - fw) / 2);
  const top = Math.round((600 - fh) / 2);

  const bgSvg = Buffer.from(`
    <svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
      <defs>
        <radialGradient id="g" cx="50%" cy="45%" r="65%">
          <stop offset="0%" stop-color="#1E293B"/>
          <stop offset="100%" stop-color="#0B1120"/>
        </radialGradient>
      </defs>
      <rect width="600" height="600" fill="url(#g)"/>
      <rect x="${left - 6}" y="${top - 6}" width="${fw + 12}" height="${fh + 12}" rx="14" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="3"/>
    </svg>
  `);

  const out = await sharp(bgSvg)
    .composite([{ input: flagResized, left, top }])
    .png({ palette: true, quality: 80, compressionLevel: 9 })
    .toBuffer();

  renderedFlagCache.set(code, out);
  return out;
}

async function generateOneSlot(sharp, { relPath, spec }, onlyMissing = false, refreshKits = false) {
  const absOut = path.join(ROOT_DIR, relPath.replace(/^\/+/, ""));
  fs.mkdirSync(path.dirname(absOut), { recursive: true });

  const removeIfExists = () => {
    if (fs.existsSync(absOut)) fs.unlinkSync(absOut);
  };

  if (!spec || spec.missing) {
    removeIfExists();
    return { status: "missing", reason: spec?.missing || "لا يوجد تعيين معتمد" };
  }

  if (onlyMissing && !(refreshKits && spec.kit) && fs.existsSync(absOut) && fs.statSync(absOut).size >= 1000) {
    return { status: "ok", source: "existing" };
  }

  try {
    if (spec.kit) {
      const buf = await renderKitPng(sharp, spec.kit);
      fs.writeFileSync(absOut, buf);
      return { status: "ok", source: `kit:${spec.kit}` };
    }

    if (spec.flag) {
      const buf = await renderFlagPng(sharp, spec.flag);
      fs.writeFileSync(absOut, buf);
      return { status: "ok", source: `flag:${spec.flag}` };
    }

    if (spec.copy) {
      const srcAbs = path.join(ROOT_DIR, spec.copy);
      if (!fs.existsSync(srcAbs)) {
        removeIfExists();
        return { status: "missing", reason: `Local source missing: ${spec.copy}` };
      }
      fs.copyFileSync(srcAbs, absOut);
      return { status: "ok", source: `copy:${spec.copy}` };
    }

    if (spec.wiki) {
      const resolved = await resolveWikiPhoto(spec.wiki);
      if (!resolved) {
        removeIfExists();
        return { status: "missing", reason: `No clean Wikipedia/Wikidata photo >=400px for [${spec.wiki.join(", ")}]` };
      }
      const raw = await downloadBuffer(resolved.downloadUrl, resolved.origUrl);
      if (!raw) {
        removeIfExists();
        return { status: "missing", reason: `Download failed for ${resolved.title}` };
      }

      const meta = await sharp(raw).metadata();
      if (!meta.width || meta.width < 320) {
        removeIfExists();
        return { status: "missing", reason: `Image too small (${meta.width}x${meta.height}) for ${resolved.title}` };
      }

      const position = spec.crop === "top" && meta.height >= meta.width ? "top" : "attention";
      const out = await sharp(raw)
        .rotate()
        .resize(600, 600, { fit: "cover", position })
        .png({ palette: true, quality: 80, compressionLevel: 9 })
        .toBuffer();
      fs.writeFileSync(absOut, out);
      return { status: "ok", source: `wiki:${resolved.title}` };
    }

    removeIfExists();
    return { status: "missing", reason: "Unsupported spec" };
  } catch (err) {
    removeIfExists();
    return { status: "missing", reason: `Error: ${err.message}` };
  }
}

async function fetchSheetBatch5a() {
  const cfgText = fs.readFileSync(path.join(ROOT_DIR, "sheets-config.js"), "utf8");
  const qUrl = cfgText.match(/questionsCsvUrl\s*:\s*["']([^"']+)["']/)[1];
  const res = await fetchWithRetry(qUrl, { timeoutMs: 30000 });
  if (!res.ok) throw new Error(`Failed to fetch Google Sheets CSV: HTTP ${res.status}`);
  const rows = parseCsv(await res.text());
  const headers = rows[0].map((h) => h.trim());

  const byCat = new Map(TARGET_CATEGORIES.map((c) => [c, []]));
  for (let i = 1; i < rows.length; i++) {
    const obj = {};
    headers.forEach((h, idx) => (obj[h] = (rows[i][idx] || "").trim()));
    if (!byCat.has(obj.categoryId)) continue;
    const imgs =
      obj.visualType === "multi-image"
        ? (obj.images || "")
            .split("|")
            .map((s) => s.trim())
            .filter(Boolean)
        : [obj.questionImage].filter(Boolean);
    byCat.get(obj.categoryId).push({
      id: obj.id,
      question: obj.question,
      answer: obj.answer,
      images: imgs
    });
  }
  return byCat;
}

async function main() {
  const onlyMissing = process.argv.includes("--only-missing");
  const refreshKits = process.argv.includes("--refresh-kits");
  const sharp = requireFromTools("sharp");

  console.log(`=== Al-Maidan Batch 5A Assets Generator (600x600 Palette PNG)${onlyMissing ? " [--only-missing]" : ""} ===\n`);
  const sheetByCat = await fetchSheetBatch5a();

  const tasks = [];
  for (const cat of TARGET_CATEGORIES) {
    const qs = sheetByCat.get(cat) || [];
    for (const q of qs) {
      for (const relPath of q.images) {
        const fileName = path.posix.basename(relPath);
        let spec = null;
        if (cat === "sh16-jersey") {
          const kitId = JERSEY_100[fileName];
          spec = kitId ? { kit: kitId } : null;
        } else if (cat === "sh16-link-play") {
          spec = LINK_PLAY_50[fileName] || null;
        }
        tasks.push({ categoryId: cat, questionId: q.id, answer: q.answer, relPath, fileName, spec });
      }
    }
  }

  console.log(`Total literal image slots from Google Sheets: ${tasks.length}\n`);

  const results = new Map();
  let cursor = 0;
  let done = 0;

  async function worker() {
    while (cursor < tasks.length) {
      const t = tasks[cursor++];
      const r = await generateOneSlot(sharp, t, onlyMissing, refreshKits);
      results.set(t.relPath, { ...t, ...r });
      done++;
      if (done % 40 === 0 || done === tasks.length) {
        console.log(`  Progress: ${done}/${tasks.length}`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  console.log("\n=== Batch 5A Summary ===");
  let totalOkFiles = 0;
  let totalMissFiles = 0;
  let totalOkQs = 0;
  let totalQs = 0;
  let totalBytes = 0;
  const missingReport = [];

  for (const cat of TARGET_CATEGORIES) {
    const qs = sheetByCat.get(cat) || [];
    let catOkFiles = 0;
    let catMissFiles = 0;
    let catOkQs = 0;
    let catBytes = 0;

    for (const q of qs) {
      totalQs++;
      let allOk = q.images.length > 0;
      for (const p of q.images) {
        const r = results.get(p);
        if (r?.status === "ok") {
          catOkFiles++;
          totalOkFiles++;
          const absP = path.join(ROOT_DIR, p.replace(/^\/+/, ""));
          if (fs.existsSync(absP)) {
            const sz = fs.statSync(absP).size;
            catBytes += sz;
            totalBytes += sz;
          }
        } else {
          allOk = false;
          catMissFiles++;
          totalMissFiles++;
          missingReport.push({ cat, relPath: p, questionId: q.id, answer: q.answer, reason: r?.reason || "unknown" });
        }
      }
      if (allOk) {
        catOkQs++;
        totalOkQs++;
      }
    }

    console.log(
      `  ${cat.padEnd(16)} | questions=${catOkQs}/${qs.length} complete | files=${catOkFiles}/${catOkFiles + catMissFiles} | missingFiles=${catMissFiles} | size=${(catBytes / (1024 * 1024)).toFixed(2)} MB`
    );
  }

  console.log(
    `\nTOTAL: ${totalOkQs}/${totalQs} complete questions | ${totalOkFiles}/${totalOkFiles + totalMissFiles} files | ${(totalBytes / (1024 * 1024)).toFixed(2)} MB`
  );

  if (missingReport.length > 0) {
    console.log(`\n--- Missing / Manual Slots (${missingReport.length}) ---`);
    for (const m of missingReport) {
      console.log(`  ${m.relPath} | ${m.questionId} (${m.answer}) -> ${m.reason}`);
    }
  }
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
