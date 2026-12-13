#!/usr/bin/env node
/**
 * scripts/verify-visual-assets.mjs
 *
 * Verification script for Al-Maidan visual quiz assets:
 *   1. Walks physically existing local image files inside images/ and assets/ (and public/assets/ if present).
 *   2. Audits ALL visual questions across local data (src/data/questions.js) and live Google Sheets CSV (sheets-config.js).
 *   3. Reports per-category counts: total questions, physically existing vs missing local images, external HTTP status,
 *      and duplicate image path collisions (e.g., sh16-signs, sh16-jersey, sh16-map-shape, sh16-mem-scene).
 *   4. Generates src/data/verifiedAssetsManifest.js listing ONLY physically verified local visual assets so the runtime
 *      engine can guard against missing/broken images and auto-mark unready visual categories as "قريباً".
 */

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const MANIFEST_OUT = path.join(ROOT_DIR, "src", "data", "verifiedAssetsManifest.js");
const SHEETS_CONFIG_FILE = path.join(ROOT_DIR, "sheets-config.js");

const IMAGE_EXT_RE = /\.(webp|png|jpe?g|gif|svg|avif)$/i;
const VISUAL_IMAGE_TYPES = new Set(["blur", "zoom", "memory", "multi-image", "spot-diff", "differences", "invert", "silhouette"]);

function walkImageFiles(relBaseDir) {
  const absBase = path.join(ROOT_DIR, relBaseDir);
  if (!fs.existsSync(absBase)) return [];
  const results = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && IMAGE_EXT_RE.test(entry.name)) {
        const stat = fs.statSync(full);
        if (stat.size >= 64) {
          const relPosix = path.relative(ROOT_DIR, full).split(path.sep).join("/");
          results.push("/" + relPosix);
        }
      }
    }
  }
  walk(absBase);
  return results.sort();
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

function isLikelyImageValue(val) {
  if (typeof val !== "string") return false;
  const t = val.trim();
  if (!t) return false;
  return /^https?:\/\//i.test(t) || t.includes("/") || IMAGE_EXT_RE.test(t);
}

function normalizeLocalKey(raw) {
  return "/" + String(raw || "").trim().replace(/^(\.\/|\/)+/, "");
}

function extractRequiredImages(visualType, questionImage, imagesRaw) {
  const vt = String(visualType || "normal").trim().toLowerCase();
  if (vt === "multi-image" || vt === "spot-diff") {
    const arr = Array.isArray(imagesRaw)
      ? imagesRaw
      : typeof imagesRaw === "string"
        ? imagesRaw.split("|")
        : [];
    return arr.map((s) => String(s || "").trim()).filter(isLikelyImageValue);
  }
  const single = typeof questionImage === "string" ? questionImage.trim() : "";
  if (isLikelyImageValue(single)) return [single];
  return [];
}

async function checkExternalUrls(urlSet) {
  const urls = [...urlSet];
  const statusMap = new Map();
  let cursor = 0;
  async function worker() {
    while (cursor < urls.length) {
      const url = urls[cursor++];
      try {
        const res = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(10000) });
        if (res.ok) {
          statusMap.set(url, res.status);
        } else {
          const g = await fetch(url, { method: "GET", signal: AbortSignal.timeout(12000) });
          statusMap.set(url, g.status);
        }
      } catch (_err) {
        statusMap.set(url, 0);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(8, urls.length || 1) }, worker));
  return statusMap;
}

async function main() {
  console.log("=== Al-Maidan Visual Assets Verification Audit ===\n");

  // 1. Enumerate physically existing local image files
  const localVisualDirs = [
    "images/blur",
    "images/zoom",
    "images/memory",
    "images/multi-image",
    "images/spot-diff",
    "src/assets/visuals",
    "assets",
    "public/assets"
  ];
  const verifiedLocalFiles = [];
  for (const dir of localVisualDirs) {
    verifiedLocalFiles.push(...walkImageFiles(dir));
  }
  const verifiedSet = new Set(verifiedLocalFiles);

  const localCoverDirs = ["images/categories", "images/groups", "images/games"];
  const verifiedCoverFiles = [];
  for (const dir of localCoverDirs) {
    verifiedCoverFiles.push(...walkImageFiles(dir));
  }

  console.log(`Physically existing local visual question assets: ${verifiedLocalFiles.length}`);
  console.log(`Physically existing local cover assets:           ${verifiedCoverFiles.length}`);
  console.log(`  assets/ exists:        ${fs.existsSync(path.join(ROOT_DIR, "assets"))}`);
  console.log(`  public/assets/ exists: ${fs.existsSync(path.join(ROOT_DIR, "public", "assets"))}\n`);

  // 2. Write verifiedAssetsManifest.js
  const manifestContent =
    "/**\n" +
    " * قائمة ملفات الصور المحلية الموجودة فعلياً والمتحقق منها (تولّد عبر scripts/verify-visual-assets.mjs)\n" +
    " * تُستخدم كطبقة حماية لمنع عرض أي سؤال بصري أو غلاف فئة تشير صورته إلى ملف محلي غير موجود.\n" +
    " */\n" +
    "(function () {\n" +
    '  "use strict";\n' +
    "  var VERIFIED_LIST = " +
    JSON.stringify(verifiedLocalFiles, null, 2) +
    ";\n" +
    "  var VERIFIED_SET = new Set(VERIFIED_LIST);\n" +
    "  var VERIFIED_COVERS_LIST = " +
    JSON.stringify(verifiedCoverFiles, null, 2) +
    ";\n" +
    "  var VERIFIED_COVERS_SET = new Set(VERIFIED_COVERS_LIST);\n" +
    "  window.SEEN_JEEM_VERIFIED_LOCAL_ASSETS = VERIFIED_SET;\n" +
    "  window.SEEN_JEEM_VERIFIED_LOCAL_ASSETS_LIST = VERIFIED_LIST;\n" +
    "  window.SEEN_JEEM_VERIFIED_COVER_ASSETS = VERIFIED_COVERS_SET;\n" +
    "  window.SEEN_JEEM_VERIFIED_COVER_ASSETS_LIST = VERIFIED_COVERS_LIST;\n" +
    "})();\n";
  fs.writeFileSync(MANIFEST_OUT, manifestContent, "utf8");

  // 3. Audit local seed categories (src/data/questions.js)
  const qSand = { window: {} };
  vm.createContext(qSand);
  vm.runInContext(fs.readFileSync(path.join(ROOT_DIR, "src", "data", "questions.js"), "utf8"), qSand);
  const localCats = qSand.window.SEEN_JEEM_DATA?.categories || [];

  console.log("--- 1) Local Seed Visual Categories (src/data/questions.js) ---");
  for (const cat of localCats) {
    const qs = (cat.questions || []).filter((q) => {
      const vt = String(q.visualType || "normal").toLowerCase();
      return VISUAL_IMAGE_TYPES.has(vt) || isLikelyImageValue(q.questionImage) || (Array.isArray(q.images) && q.images.length > 0);
    });
    if (qs.length === 0) continue;
    let ready = 0;
    let missing = 0;
    for (const q of qs) {
      const imgs = extractRequiredImages(q.visualType, q.questionImage, q.images);
      const ok = imgs.length > 0 && imgs.every((p) => /^https?:\/\//i.test(p) || verifiedSet.has(normalizeLocalKey(p)));
      if (ok) ready++;
      else missing++;
    }
    console.log(`  ${cat.id.padEnd(22)} | total=${String(qs.length).padStart(2)} | ready=${String(ready).padStart(2)} | missing=${String(missing).padStart(2)} | status=${missing === 0 ? "READY 100%" : "INCOMPLETE"}`);
  }

  // 4. Audit live Google Sheets CSV
  const cfgText = fs.readFileSync(SHEETS_CONFIG_FILE, "utf8");
  const qUrl = cfgText.match(/questionsCsvUrl\s*:\s*["']([^"']+)["']/)[1];
  const csvRes = await fetch(qUrl, { signal: AbortSignal.timeout(30000) });
  if (!csvRes.ok) throw new Error(`Failed to fetch Google Sheets CSV: HTTP ${csvRes.status}`);
  const rows = parseCsv(await csvRes.text());
  const headers = rows[0].map((h) => h.trim());

  const externalUrls = new Set();
  const sheetCats = new Map();

  for (let i = 1; i < rows.length; i++) {
    const obj = {};
    headers.forEach((h, idx) => (obj[h] = (rows[i][idx] || "").trim()));
    const catId = obj.categoryId || "";
    const vt = (obj.visualType || "normal").toLowerCase();
    const imgs = extractRequiredImages(vt, obj.questionImage, obj.images);
    if (!VISUAL_IMAGE_TYPES.has(vt) && imgs.length === 0) continue;

    if (!sheetCats.has(catId)) {
      sheetCats.set(catId, {
        totalQs: 0,
        totalImgRefs: 0,
        uniquePaths: new Set(),
        pathToAnswers: new Map(),
        rows: []
      });
    }
    const entry = sheetCats.get(catId);
    entry.totalQs++;
    entry.rows.push({ id: obj.id, vt, imgs, answer: obj.answer });
    for (const img of imgs) {
      entry.totalImgRefs++;
      entry.uniquePaths.add(img);
      if (/^https?:\/\//i.test(img)) externalUrls.add(img);
      if (!entry.pathToAnswers.has(img)) entry.pathToAnswers.set(img, new Set());
      entry.pathToAnswers.get(img).add(obj.answer);
    }
  }

  const extStatus = await checkExternalUrls(externalUrls);
  let extOk = 0;
  for (const code of extStatus.values()) {
    if (code >= 200 && code < 300) extOk++;
  }
  console.log(`\nExternal HTTP image URLs verified: ${extOk}/${externalUrls.size}\n`);

  console.log("--- 2) Google Sheets Visual Categories ---");
  const readyCats = [];
  const comingSoonCats = [];

  for (const [catId, entry] of sheetCats.entries()) {
    let existingImgRefs = 0;
    let missingImgRefs = 0;
    let playableQs = 0;
    let dupPathCollisions = 0;

    for (const ansSet of entry.pathToAnswers.values()) {
      if (ansSet.size > 1) dupPathCollisions++;
    }

    for (const r of entry.rows) {
      let qOk = r.imgs.length > 0;
      for (const img of r.imgs) {
        const ok = /^https?:\/\//i.test(img)
          ? (extStatus.get(img) || 0) >= 200 && (extStatus.get(img) || 0) < 300
          : verifiedSet.has(normalizeLocalKey(img));
        if (ok) existingImgRefs++;
        else {
          missingImgRefs++;
          qOk = false;
        }
      }
      if (qOk) playableQs++;
    }

    const status = playableQs >= 6 ? "READY 100%" : "COMING SOON (MISSING ASSETS)";
    if (playableQs >= 6) readyCats.push(catId);
    else comingSoonCats.push(catId);

    console.log(
      `  ${catId.padEnd(18)} | qs=${String(entry.totalQs).padStart(3)} | playable=${String(playableQs).padStart(3)} | imgOk=${String(existingImgRefs).padStart(3)} | imgMissing=${String(missingImgRefs).padStart(3)} | dupCollisions=${String(dupPathCollisions).padStart(2)} | ${status}`
    );
  }

  console.log(`\nSummary:`);
  console.log(`  Manifest written: ${path.relative(ROOT_DIR, MANIFEST_OUT)} (${verifiedLocalFiles.length} verified local files)`);
  console.log(`  Sheets visual categories READY:       ${readyCats.length} (${readyCats.join(", ")})`);
  console.log(`  Sheets visual categories COMING SOON: ${comingSoonCats.length}`);
}

main().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});
