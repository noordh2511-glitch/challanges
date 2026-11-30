#!/usr/bin/env node
/**
 * scripts/generate-batch3-assets.mjs
 *
 * Generates Batch 3 verified 600x600 palette-compressed PNG assets inside assets/:
 *   1. sh16-blur-car   (50 car logos via simple-icons + exact BMW/Mercedes geometric vectors)
 *   2. sh16-zoom-car   (50 car model photos via Wikipedia REST API / Wikidata P18)
 *   3. sh16-blur-celeb (50 celebrity portraits via Wikipedia REST API / Wikidata P18 with face-safe top/attention crop)
 *   4. sh16-mem-scene  (100 exact scene images via verified local reuse, flagcdn, simple-icons, or Wikipedia/Wikidata P18)
 *
 * Strict rules:
 *   - Output: 600x600 PNG with palette: true, quality: 80, compressionLevel: 9
 *   - Rejects .svg, .gif, maps/icons/logos (for photo categories), and images < 400px wide.
 *   - Any unverified/missing slot is left strictly EMPTY and logged cleanly in the final report.
 */

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { BLUR_CAR_SLUGS, ZOOM_CAR_WIKI, BLUR_CELEB_WIKI, MEM_SCENE_SOURCES } from "./batch3/batch3Data.mjs";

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

const FORBIDDEN_PHOTO_RE =
  /(\.svg(\.png)?(\?|$)|\.gif(\?|$)|flag_of|coat_of_arms|emblem_of|seal_of|locator|location_map|range_map|distribution_map|blank_map|_map\.|_map_|orthographic|diagram|schema|(?:^|[/_-])chart(?:[._-]|$)|(?:^|[/_-])graph(?:[._-]|$)|silhouette|(?:^|[/_-])symbol(?:[._-]|$)|(?:^|[/_-])icon(?:[._-]|$)|(?:^|[/_-])logo(?:[._-]|$)|ambox|question_book|commons-logo|stub|wikipe-tan|disambig)/i;

// Special relaxations ONLY for specific sh16-mem-scene titles where the question explicitly asks about a map/clock/diagram
const ALLOW_MAP_SCENES = new Set(["67.png", "59.png", "77.png", "29.png"]);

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
  throw new Error(`Exhausted retries: ${url}`);
}

function isCleanPhotoUrl(url, allowMap = false) {
  if (!url || typeof url !== "string") return false;
  if (!/\.(jpe?g|png|webp)(\?|$)/i.test(url)) return false;
  if (!allowMap && FORBIDDEN_PHOTO_RE.test(url)) return false;
  if (allowMap && /(\.svg(\.png)?(\?|$)|\.gif(\?|$)|ambox|question_book|disambig)/i.test(url)) return false;
  return true;
}

const summaryCache = new Map();
const rawBufferCache = new Map();

async function fetchWikidataP18(qid, allowMap = false) {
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
      if (!fileName || !isCleanPhotoUrl(fileName, allowMap)) continue;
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
      if (!isCleanPhotoUrl(ii.url, allowMap)) continue;
      return { origUrl: ii.url, downloadUrl: ii.thumburl || ii.url };
    }
  } catch (_err) {}
  return null;
}

async function fetchWikipediaLeadImage(title, allowMap = false) {
  const key = `${allowMap ? "M" : "P"}::${title}`;
  if (summaryCache.has(key)) return summaryCache.get(key);

  const encoded = encodeURIComponent(title.replace(/\s+/g, "_"));
  try {
    await sleep(REQUEST_GAP_MS);
    const res = await fetchWithRetry(`https://en.wikipedia.org/api/rest_v1/page/summary/${encoded}`);
    if (!res.ok) {
      summaryCache.set(key, null);
      return null;
    }
    const data = await res.json();
    if (!data || data.type === "disambiguation") {
      summaryCache.set(key, null);
      return null;
    }

    const orig = data.originalimage;
    const thumb = data.thumbnail;
    if (orig && orig.source && (orig.width || 0) >= 400 && (orig.height || 0) >= 220 && isCleanPhotoUrl(orig.source, allowMap)) {
      let downloadUrl = orig.source;
      if (thumb && thumb.source && (orig.width || 0) > 1600) {
        const scaled = thumb.source.replace(/\/\d+px-/, "/960px-");
        if (isCleanPhotoUrl(scaled, allowMap)) downloadUrl = scaled;
      }
      const out = { origUrl: orig.source, downloadUrl };
      summaryCache.set(key, out);
      return out;
    }

    if (data.wikibase_item) {
      const wd = await fetchWikidataP18(data.wikibase_item, allowMap);
      if (wd) {
        summaryCache.set(key, wd);
        return wd;
      }
    }
  } catch (_err) {}

  summaryCache.set(key, null);
  return null;
}

async function downloadRawBuffer(urls) {
  for (const url of urls) {
    if (!url) continue;
    if (rawBufferCache.has(url)) return rawBufferCache.get(url);
    try {
      await sleep(REQUEST_GAP_MS);
      const res = await fetchWithRetry(url, { timeoutMs: 25000 }, 3);
      if (!res.ok) continue;
      const ct = String(res.headers.get("content-type") || "").toLowerCase();
      if (!ct.startsWith("image/jpeg") && !ct.startsWith("image/png") && !ct.startsWith("image/webp")) continue;
      const raw = Buffer.from(await res.arrayBuffer());
      if (raw.length >= 1024) {
        rawBufferCache.set(url, raw);
        return raw;
      }
    } catch (_err) {}
  }
  return null;
}

async function toCompressedPng600(rawBuf, sharp, mode = "cover") {
  const meta = await sharp(rawBuf).metadata();
  if (!meta || (meta.width || 0) < 400 || (meta.height || 0) < 200) return null;

  let pipeline = sharp(rawBuf).rotate();
  if (mode === "portrait") {
    // Keep faces unclipped: top crop for tall portraits, attention crop for landscape photos
    const pos = (meta.height || 0) > (meta.width || 0) ? "top" : "attention";
    pipeline = pipeline.resize(600, 600, { fit: "cover", position: pos });
  } else if (mode === "contain") {
    pipeline = pipeline.resize(600, 600, {
      fit: "contain",
      background: { r: 11, g: 18, b: 40, alpha: 1 }
    });
  } else {
    pipeline = pipeline.resize(600, 600, { fit: "cover", position: "centre" });
  }

  return pipeline.png({ palette: true, quality: 80, compressionLevel: 9 }).toBuffer();
}

// --- Car Logo SVG Renderer (600x600) ---
function buildCarLogoSvg(slug, iconsBySlug) {
  if (slug === "mercedes") {
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 800 800">
  <rect width="800" height="800" fill="#0b1224"/>
  <circle cx="400" cy="400" r="255" fill="none" stroke="#e2e8f0" stroke-width="24"/>
  <polygon points="400,152 436,374 615,522 400,432 185,522 364,374" fill="#f1f5f9"/>
  <polygon points="400,152 436,374 400,400" fill="#cbd5e1"/>
  <polygon points="615,522 400,432 400,400" fill="#94a3b8"/>
  <polygon points="185,522 364,374 400,400" fill="#cbd5e1"/>
</svg>`;
  }

  if (slug === "bmw") {
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 800 800">
  <rect width="800" height="800" fill="#0f172a"/>
  <circle cx="400" cy="400" r="275" fill="#e2e8f0"/>
  <circle cx="400" cy="400" r="262" fill="#111827"/>
  <circle cx="400" cy="400" r="168" fill="#ffffff" stroke="#e2e8f0" stroke-width="10"/>
  <path d="M 400 400 L 400 234 A 166 166 0 0 0 234 400 Z" fill="#0066B1"/>
  <path d="M 400 400 L 566 400 A 166 166 0 0 1 400 566 Z" fill="#0066B1"/>
  <line x1="234" y1="400" x2="566" y2="400" stroke="#111827" stroke-width="6"/>
  <line x1="400" y1="234" x2="400" y2="566" stroke="#111827" stroke-width="6"/>
  <text x="400" y="206" text-anchor="middle" fill="#ffffff" font-family="Arial Black, sans-serif" font-size="62" font-weight="900">M</text>
  <text x="235" y="290" text-anchor="middle" transform="rotate(-48 235 290)" fill="#ffffff" font-family="Arial Black, sans-serif" font-size="60" font-weight="900">B</text>
  <text x="565" y="290" text-anchor="middle" transform="rotate(48 565 290)" fill="#ffffff" font-family="Arial Black, sans-serif" font-size="60" font-weight="900">W</text>
</svg>`;
  }

  const icon = iconsBySlug.get(slug);
  if (!icon) return null;

  const customPalette = {
    ferrari: { bg: "#FFF200", fg: "#111827" },
    lamborghini: { bg: "#111827", fg: "#D4AF37" },
    subaru: { bg: "#013C74", fg: "#FFFFFF" },
    volkswagen: { bg: "#001E50", fg: "#FFFFFF" },
    ford: { bg: "#003478", fg: "#FFFFFF" },
    chevrolet: { bg: "#111827", fg: "#D4AF37" },
    porsche: { bg: "#111827", fg: "#D4AF37" },
    rollsroyce: { bg: "#0f172a", fg: "#E2E8F0" },
    bentley: { bg: "#0f172a", fg: "#E2E8F0" },
    astonmartin: { bg: "#00594F", fg: "#FFFFFF" },
    bugatti: { bg: "#BE0030", fg: "#FFFFFF" },
    mclaren: { bg: "#111827", fg: "#FF8000" },
    koenigsegg: { bg: "#111827", fg: "#EAB308" },
    skoda: { bg: "#ffffff", fg: "#4BA82E" },
    renault: { bg: "#111827", fg: "#FFCC00" },
    opel: { bg: "#111827", fg: "#FACC15" },
    peugeot: { bg: "#0f172a", fg: "#FFFFFF" }
  };

  const hexUpper = String(icon.hex || "111827").toUpperCase();
  const isVeryLight = hexUpper === "FFFFFF" || hexUpper === "FFFC00" || hexUpper === "FFD500" || hexUpper === "FACC15";
  const bg = customPalette[slug]?.bg || (isVeryLight ? "#111827" : "#ffffff");
  const fg = customPalette[slug]?.fg || `#${hexUpper}`;
  const scale = 15;
  const offset = (600 - 24 * scale) / 2;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
  <rect width="600" height="600" fill="${bg}"/>
  <g transform="translate(${offset},${offset}) scale(${scale})">
    <path d="${icon.path}" fill="${fg}"/>
  </g>
</svg>`;
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\r") continue;
    else if (ch === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

async function fetchSheetMeta() {
  const cfg = fs.readFileSync(path.join(ROOT_DIR, "sheets-config.js"), "utf8");
  const qUrl = cfg.match(/questionsCsvUrl\s*:\s*["']([^"']+)["']/)[1];
  const res = await fetch(qUrl, { signal: AbortSignal.timeout(30000) });
  const rows = parseCsv(await res.text());
  const headers = rows[0].map((h) => h.trim());
  const map = new Map();
  for (let i = 1; i < rows.length; i++) {
    const obj = {};
    headers.forEach((h, idx) => (obj[h] = (rows[i][idx] || "").trim()));
    if (!["sh16-blur-car", "sh16-zoom-car", "sh16-blur-celeb", "sh16-mem-scene"].includes(obj.categoryId)) continue;
    const f = path.basename(obj.questionImage || "");
    map.set(`${obj.categoryId}/${f}`, { id: obj.id, answer: obj.answer, question: obj.question });
  }
  return map;
}

async function main() {
  console.log("=== Al-Maidan Batch 3 Asset Generator (600x600 Palette PNG) ===\n");
  const sharp = requireFromTools("sharp");
  const simpleIcons = requireFromTools("simple-icons");
  const iconsBySlug = new Map();
  for (const val of Object.values(simpleIcons)) {
    if (val && val.slug) iconsBySlug.set(val.slug.toLowerCase(), val);
  }

  const sheetMeta = await fetchSheetMeta();
  const stats = {
    "sh16-blur-car": { total: 50, generated: 0, missing: [] },
    "sh16-zoom-car": { total: 50, generated: 0, missing: [] },
    "sh16-blur-celeb": { total: 50, generated: 0, missing: [] },
    "sh16-mem-scene": { total: 100, generated: 0, missing: [] }
  };

  for (const catId of Object.keys(stats)) {
    fs.mkdirSync(path.join(ROOT_DIR, "assets", catId), { recursive: true });
  }

  // 1. sh16-blur-car (50 car logos)
  console.log("[1/4] Generating sh16-blur-car (simple-icons + official geometric car logos)...");
  for (const [fileName, slug] of Object.entries(BLUR_CAR_SLUGS)) {
    const outPath = path.join(ROOT_DIR, "assets", "sh16-blur-car", fileName);
    const meta = sheetMeta.get(`sh16-blur-car/${fileName}`) || { id: fileName, answer: slug || fileName };
    if (!slug) {
      if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
      stats["sh16-blur-car"].missing.push({ file: fileName, id: meta.id, answer: meta.answer });
      continue;
    }
    const svg = buildCarLogoSvg(slug, iconsBySlug);
    if (!svg) {
      if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
      stats["sh16-blur-car"].missing.push({ file: fileName, id: meta.id, answer: meta.answer });
      continue;
    }
    const pngBuf = await sharp(Buffer.from(svg))
      .resize(600, 600, { fit: "cover" })
      .png({ palette: true, quality: 80, compressionLevel: 9 })
      .toBuffer();
    fs.writeFileSync(outPath, pngBuf);
    stats["sh16-blur-car"].generated++;
  }
  console.log(`  -> sh16-blur-car: ${stats["sh16-blur-car"].generated}/50 generated (missing=${stats["sh16-blur-car"].missing.length})`);

  // 2. sh16-zoom-car (50 real car photos via Wikipedia/Wikidata P18)
  console.log("[2/4] Generating sh16-zoom-car (Wikipedia / Wikidata P18 car photos)...");
  const zoomCarTasks = Object.entries(ZOOM_CAR_WIKI);
  let zcIdx = 0;
  async function zoomCarWorker() {
    while (zcIdx < zoomCarTasks.length) {
      const [fileName, titles] = zoomCarTasks[zcIdx++];
      const outPath = path.join(ROOT_DIR, "assets", "sh16-zoom-car", fileName);
      const meta = sheetMeta.get(`sh16-zoom-car/${fileName}`) || { id: fileName, answer: titles[0] };
      let ok = false;
      for (const t of titles) {
        const info = await fetchWikipediaLeadImage(t, false);
        if (!info) continue;
        const raw = await downloadRawBuffer([info.downloadUrl, info.origUrl]);
        if (!raw) continue;
        const png = await toCompressedPng600(raw, sharp, "cover");
        if (png) {
          fs.writeFileSync(outPath, png);
          ok = true;
          break;
        }
      }
      if (ok) stats["sh16-zoom-car"].generated++;
      else {
        if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
        stats["sh16-zoom-car"].missing.push({ file: fileName, id: meta.id, answer: meta.answer });
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, zoomCarWorker));
  console.log(`  -> sh16-zoom-car: ${stats["sh16-zoom-car"].generated}/50 generated (missing=${stats["sh16-zoom-car"].missing.length})`);

  // 3. sh16-blur-celeb (50 celebrity portraits with face-safe top/attention framing)
  console.log("[3/4] Generating sh16-blur-celeb (Wikipedia / Wikidata P18 portraits, face-safe crop)...");
  const celebTasks = Object.entries(BLUR_CELEB_WIKI);
  let cIdx = 0;
  async function celebWorker() {
    while (cIdx < celebTasks.length) {
      const [fileName, titles] = celebTasks[cIdx++];
      const outPath = path.join(ROOT_DIR, "assets", "sh16-blur-celeb", fileName);
      const meta = sheetMeta.get(`sh16-blur-celeb/${fileName}`) || { id: fileName, answer: titles[0] };
      let ok = false;
      for (const t of titles) {
        const info = await fetchWikipediaLeadImage(t, false);
        if (!info) continue;
        const raw = await downloadRawBuffer([info.downloadUrl, info.origUrl]);
        if (!raw) continue;
        const png = await toCompressedPng600(raw, sharp, "portrait");
        if (png) {
          fs.writeFileSync(outPath, png);
          ok = true;
          break;
        }
      }
      if (ok) stats["sh16-blur-celeb"].generated++;
      else {
        if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
        stats["sh16-blur-celeb"].missing.push({ file: fileName, id: meta.id, answer: meta.answer });
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, celebWorker));
  console.log(`  -> sh16-blur-celeb: ${stats["sh16-blur-celeb"].generated}/50 generated (missing=${stats["sh16-blur-celeb"].missing.length})`);

  // 4. sh16-mem-scene (100 curated memory scenes — strict accuracy, zero guessing)
  console.log("[4/4] Generating sh16-mem-scene (100 curated scenes, paintings, landmarks, symbols)...");
  const memTasks = Object.entries(MEM_SCENE_SOURCES);
  let mIdx = 0;
  async function memWorker() {
    while (mIdx < memTasks.length) {
      const [fileName, spec] = memTasks[mIdx++];
      const outPath = path.join(ROOT_DIR, "assets", "sh16-mem-scene", fileName);
      const meta = sheetMeta.get(`sh16-mem-scene/${fileName}`) || { id: fileName, answer: "" };
      let ok = false;

      if (spec && spec.type === "copy") {
        const srcAbs = path.join(ROOT_DIR, spec.from);
        if (fs.existsSync(srcAbs)) {
          const png = await sharp(srcAbs)
            .resize(600, 600, { fit: "cover", position: "centre" })
            .png({ palette: true, quality: 80, compressionLevel: 9 })
            .toBuffer();
          fs.writeFileSync(outPath, png);
          ok = true;
        }
      } else if (spec && spec.type === "flag") {
        const raw = await downloadRawBuffer([`https://flagcdn.com/w640/${spec.iso}.png`]);
        if (raw) {
          const png = await sharp(raw)
            .resize(520, 520, { fit: "inside" })
            .extend({
              top: 40,
              bottom: 40,
              left: 40,
              right: 40,
              background: { r: 11, g: 18, b: 40, alpha: 1 }
            })
            .resize(600, 600, { fit: "contain", background: { r: 11, g: 18, b: 40, alpha: 1 } })
            .png({ palette: true, quality: 80, compressionLevel: 9 })
            .toBuffer();
          fs.writeFileSync(outPath, png);
          ok = true;
        }
      } else if (spec && spec.type === "icon") {
        const svg = buildCarLogoSvg(spec.slug, iconsBySlug);
        if (svg) {
          const png = await sharp(Buffer.from(svg))
            .resize(600, 600, { fit: "cover" })
            .png({ palette: true, quality: 80, compressionLevel: 9 })
            .toBuffer();
          fs.writeFileSync(outPath, png);
          ok = true;
        }
      } else if (spec && spec.type === "wiki") {
        const allowMap = ALLOW_MAP_SCENES.has(fileName);
        for (const t of spec.titles) {
          const info = await fetchWikipediaLeadImage(t, allowMap);
          if (!info) continue;
          const raw = await downloadRawBuffer([info.downloadUrl, info.origUrl]);
          if (!raw) continue;
          const png = await toCompressedPng600(raw, sharp, spec.contain ? "contain" : "cover");
          if (png) {
            fs.writeFileSync(outPath, png);
            ok = true;
            break;
          }
        }
      }

      if (ok) stats["sh16-mem-scene"].generated++;
      else {
        if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
        stats["sh16-mem-scene"].missing.push({ file: fileName, id: meta.id, answer: meta.answer, question: (meta.question || "").slice(0, 65) });
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, memWorker));
  console.log(`  -> sh16-mem-scene: ${stats["sh16-mem-scene"].generated}/100 generated (missing=${stats["sh16-mem-scene"].missing.length})`);

  // Compute Batch 3 disk size
  let batch3Bytes = 0;
  let batch3Count = 0;
  for (const catId of Object.keys(stats)) {
    const dir = path.join(ROOT_DIR, "assets", catId);
    for (const f of fs.readdirSync(dir)) {
      if (f.endsWith(".png")) {
        batch3Bytes += fs.statSync(path.join(dir, f)).size;
        batch3Count++;
      }
    }
  }

  console.log("\n=== BATCH 3 SUMMARY REPORT ===");
  for (const [catId, st] of Object.entries(stats)) {
    console.log(`  ${catId.padEnd(18)} | generated=${String(st.generated).padStart(3)}/${st.total} | missing=${st.missing.length}`);
  }
  console.log(`  TOTAL              | generated=${batch3Count}/250 | size=${(batch3Bytes / 1048576).toFixed(2)} MB\n`);

  console.log("=== MISSING ITEMS (LEFT EMPTY FOR MANUAL PROVISION) ===");
  for (const [catId, st] of Object.entries(stats)) {
    if (st.missing.length === 0) continue;
    console.log(`\n[${catId}] (${st.missing.length} missing):`);
    for (const m of st.missing) {
      console.log(`  - [${m.file}] (${m.id}) => ${m.answer}${m.question ? " | " + m.question : ""}`);
    }
  }
}

main().catch((err) => {
  console.error("Batch 3 generation failed:", err);
  process.exit(1);
});
