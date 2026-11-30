#!/usr/bin/env node
/**
 * scripts/generate-batch1-assets.mjs
 *
 * Generates Batch 1 high-accuracy 800x800 PNG visual assets inside assets/:
 *   1. sh16-map-shape  (100 country silhouettes from world-atlas/countries-50m.json + d3-geo)
 *   2. sh16-signs      (100 standard Vienna Convention traffic signs in SVG -> PNG)
 *   3. sh16-blur-brand (50 brand logos from simple-icons + official geometric vectors)
 *   4. sh16-zoom-brand (50 brand logos from simple-icons + official geometric vectors)
 *   5. sh16-mem-logo   (50 brand logos from simple-icons + official geometric vectors)
 *
 * Strict rule: Any brand not authentically available in simple-icons / exact vector is left empty
 * (NEVER substituted with a random image) and reported clearly for manual upload.
 */

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { generateMapShapes } from "./batch1/mapGenerator.mjs";
import { generateTrafficSigns } from "./batch1/signsGenerator.mjs";
import { generateBrandCategory } from "./batch1/brandsGenerator.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

const TOOLS_PKG =
  process.env.BATCH1_TOOLS_PKG ||
  "C:/Users/noord/.gemini/antigravity/brain/91a7c457-f2b9-43b8-b72d-2e3fc93c6e50/scratch/gen-tools/package.json";

const requireFromTools = createRequire(fs.existsSync(TOOLS_PKG) ? TOOLS_PKG : path.join(ROOT_DIR, "package.json"));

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

async function fetchBatch1Rows() {
  const cfgText = fs.readFileSync(path.join(ROOT_DIR, "sheets-config.js"), "utf8");
  const qUrl = cfgText.match(/questionsCsvUrl\s*:\s*["']([^"']+)["']/)[1];
  const res = await fetch(qUrl, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`Sheets CSV returned HTTP ${res.status}`);
  const rows = parseCsv(await res.text());
  const headers = rows[0].map((h) => h.trim());

  const targets = new Set(["sh16-map-shape", "sh16-signs", "sh16-blur-brand", "sh16-zoom-brand", "sh16-mem-logo"]);
  const byCat = new Map();

  for (let i = 1; i < rows.length; i++) {
    const obj = {};
    headers.forEach((h, idx) => (obj[h] = (rows[i][idx] || "").trim()));
    if (!targets.has(obj.categoryId)) continue;
    if (!byCat.has(obj.categoryId)) byCat.set(obj.categoryId, []);
    byCat.get(obj.categoryId).push({
      id: obj.id,
      img: obj.questionImage,
      q: obj.question,
      a: obj.answer,
      exp: obj.explanation
    });
  }

  return byCat;
}

async function main() {
  console.log("=== Al-Maidan Batch 1 Asset Generator (800x800 PNG) ===\n");

  const sharp = requireFromTools("sharp");
  const d3Geo = requireFromTools("d3-geo");
  const topojson = requireFromTools("topojson-client");
  const world50m = requireFromTools("world-atlas/countries-50m.json");
  const simpleIcons = requireFromTools("simple-icons");

  console.log("[1/4] Fetching live Google Sheets questions...");
  const byCat = await fetchBatch1Rows();

  console.log("[2/4] Generating sh16-map-shape (100 country silhouettes)...");
  const mapRes = await generateMapShapes({
    rows: byCat.get("sh16-map-shape") || [],
    rootDir: ROOT_DIR,
    sharp,
    d3Geo,
    topojson,
    world50m
  });
  console.log(`  -> sh16-map-shape: ${mapRes.generated}/${mapRes.total} generated (missing=${mapRes.missing.length})`);

  console.log("[3/4] Generating sh16-signs (100 standard traffic signs)...");
  const signsRes = await generateTrafficSigns({
    rows: byCat.get("sh16-signs") || [],
    rootDir: ROOT_DIR,
    sharp
  });
  console.log(`  -> sh16-signs:     ${signsRes.generated}/${signsRes.total} generated (missing=${signsRes.missing.length})`);

  console.log("[4/4] Generating brand logos (sh16-blur-brand, sh16-zoom-brand, sh16-mem-logo)...");
  const brandResults = [];
  for (const catId of ["sh16-blur-brand", "sh16-zoom-brand", "sh16-mem-logo"]) {
    const res = await generateBrandCategory({
      catId,
      rows: byCat.get(catId) || [],
      rootDir: ROOT_DIR,
      sharp,
      simpleIcons
    });
    brandResults.push(res);
    console.log(`  -> ${catId.padEnd(16)}: ${res.generated}/${res.total} generated (manual needed=${res.missing.length})`);
  }

  console.log("\n=== MISSING / MANUAL ITEMS REPORT ===");
  for (const r of [mapRes, signsRes, ...brandResults]) {
    if (r.missing.length === 0) continue;
    console.log(`\n[${r.category}] (${r.missing.length} missing):`);
    for (const m of r.missing) {
      console.log(`  - #${m.num || ""} [${m.file || m.img}] (${m.id}) => ${m.brand || m.answer}`);
    }
  }
}

main().catch((err) => {
  console.error("Batch 1 generation failed:", err);
  process.exit(1);
});
