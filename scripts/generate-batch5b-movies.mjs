#!/usr/bin/env node
/**
 * scripts/generate-batch5b-movies.mjs
 *
 * Fetches official TMDB movie posters for `sh16-blur-movie` (50 films: 01.png .. 50.png).
 *
 * Security:
 *   - Reads key EXCLUSIVELY from `process.env.TMDB_API_KEY` (or local gitignored `.env.local` / `.env`).
 *   - Supports both TMDB v3 API Key (`api_key=...`) and TMDB v4 Read Access Token (`Authorization: Bearer ...`).
 *   - Never prints or logs the API key.
 *
 * Output:
 *   - Official w780 poster from `https://image.tmdb.org/t/p/w780<poster_path>`
 *   - Processed via sharp to 600x600 PNG (`fit: "contain"`, dark cinema backdrop `#090E1A`,
 *     `png({ palette: true, quality: 80, compressionLevel: 9 })`) to preserve full poster landmarks
 *     without clipping heads/ships/icons.
 *   - Any film without an official poster is left strictly EMPTY and logged cleanly.
 */

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { BLUR_MOVIE_50 } from "./batch5b/moviesData.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

const TOOLS_PKG =
  process.env.BATCH1_TOOLS_PKG ||
  "C:/Users/noord/.gemini/antigravity/brain/91a7c457-f2b9-43b8-b72d-2e3fc93c6e50/scratch/gen-tools/package.json";
const requireFromTools = createRequire(fs.existsSync(TOOLS_PKG) ? TOOLS_PKG : path.join(ROOT_DIR, "package.json"));

const CONCURRENCY = 4;
const REQUEST_GAP_MS = 120;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function loadTmdbKey() {
  if (process.env.TMDB_API_KEY && process.env.TMDB_API_KEY.trim()) {
    return process.env.TMDB_API_KEY.trim();
  }
  for (const envFile of [".env.local", ".env"]) {
    const abs = path.join(ROOT_DIR, envFile);
    if (!fs.existsSync(abs)) continue;
    const lines = fs.readFileSync(abs, "utf8").split(/\r?\n/);
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      const m = line.match(/^TMDB_API_KEY\s*=\s*(.+)$/);
      if (m) {
        return m[1].trim().replace(/^["']|["']$/g, "");
      }
    }
  }
  return "";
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
  throw new Error("Exhausted retries");
}

function buildTmdbFetch(apiKey, endpointPath, params = {}) {
  const isV4Bearer = apiKey.startsWith("eyJ") || apiKey.length > 45;
  const qs = new URLSearchParams(params);
  if (!isV4Bearer) qs.set("api_key", apiKey);
  const url = `https://api.themoviedb.org/3${endpointPath}?${qs.toString()}`;
  const headers = { Accept: "application/json" };
  if (isV4Bearer) headers.Authorization = `Bearer ${apiKey}`;
  return { url, headers };
}

function pickBestMovieMatch(results, expectedYear) {
  if (!Array.isArray(results) || results.length === 0) return null;
  const withPoster = results.filter((m) => m && m.poster_path);
  if (withPoster.length === 0) return null;

  const yearOf = (m) => {
    const d = String(m.release_date || "");
    const y = parseInt(d.slice(0, 4), 10);
    return Number.isFinite(y) ? y : null;
  };

  // Prefer exact year match, then ±1 year, ranked by vote_count + popularity
  const score = (m) => {
    const y = yearOf(m);
    let yearBonus = 0;
    if (expectedYear && y === expectedYear) yearBonus = 100000;
    else if (expectedYear && y !== null && Math.abs(y - expectedYear) === 1) yearBonus = 50000;
    else if (expectedYear && y !== null && Math.abs(y - expectedYear) > 2) return -1;
    return yearBonus + (m.vote_count || 0) * 2 + (m.popularity || 0) * 10;
  };

  const ranked = withPoster
    .map((m) => ({ m, s: score(m) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => b.s - a.s);

  return ranked[0]?.m || null;
}

async function resolveTmdbPoster(apiKey, spec) {
  if (spec.tmdbId) {
    await sleep(REQUEST_GAP_MS);
    const { url, headers } = buildTmdbFetch(apiKey, `/movie/${spec.tmdbId}`, { language: "en-US" });
    const res = await fetchWithRetry(url, { headers });
    if (res.ok) {
      const m = await res.json();
      if (m?.poster_path) {
        return { tmdbId: m.id, title: m.title, releaseDate: m.release_date, posterPath: m.poster_path };
      }
    }
  }

  const queries = [spec.query, ...(spec.altQueries || [])];
  for (const q of queries) {
    // 1. Try with exact primary_release_year first
    if (spec.year) {
      await sleep(REQUEST_GAP_MS);
      const { url, headers } = buildTmdbFetch(apiKey, "/search/movie", {
        query: q,
        primary_release_year: String(spec.year),
        include_adult: "false"
      });
      const res = await fetchWithRetry(url, { headers });
      if (res.ok) {
        const json = await res.json();
        const best = pickBestMovieMatch(json?.results, spec.year);
        if (best) {
          return { tmdbId: best.id, title: best.title, releaseDate: best.release_date, posterPath: best.poster_path };
        }
      }
    }

    // 2. Fallback: search without year filter, still strictly validating release year (±1/±2)
    await sleep(REQUEST_GAP_MS);
    const { url, headers } = buildTmdbFetch(apiKey, "/search/movie", {
      query: q,
      include_adult: "false"
    });
    const res = await fetchWithRetry(url, { headers });
    if (res.ok) {
      const json = await res.json();
      const best = pickBestMovieMatch(json?.results, spec.year);
      if (best) {
        return { tmdbId: best.id, title: best.title, releaseDate: best.release_date, posterPath: best.poster_path };
      }
    }
  }

  return null;
}

async function fetchSheetMovies() {
  const cfgText = fs.readFileSync(path.join(ROOT_DIR, "sheets-config.js"), "utf8");
  const qUrl = cfgText.match(/questionsCsvUrl\s*:\s*["']([^"']+)["']/)[1];
  const res = await fetchWithRetry(qUrl, { timeoutMs: 30000 });
  if (!res.ok) throw new Error(`Failed to fetch Google Sheets CSV: HTTP ${res.status}`);
  const rows = parseCsv(await res.text());
  const headers = rows[0].map((h) => h.trim());

  const out = [];
  for (let i = 1; i < rows.length; i++) {
    const obj = {};
    headers.forEach((h, idx) => (obj[h] = (rows[i][idx] || "").trim()));
    if (obj.categoryId !== "sh16-blur-movie") continue;
    out.push({
      id: obj.id,
      answer: obj.answer,
      relPath: obj.questionImage
    });
  }
  return out;
}

async function main() {
  const apiKey = loadTmdbKey();
  if (!apiKey) {
    console.error("ERROR: TMDB_API_KEY is missing. Set process.env.TMDB_API_KEY or place TMDB_API_KEY=... in .env.local");
    process.exit(1);
  }

  const sharp = requireFromTools("sharp");
  const onlyMissing = process.argv.includes("--only-missing");

  console.log(`=== Al-Maidan Batch 5B TMDB Movie Posters Generator (600x600 Palette PNG)${onlyMissing ? " [--only-missing]" : ""} ===\n`);

  const rows = await fetchSheetMovies();
  console.log(`Loaded ${rows.length} sh16-blur-movie questions from Google Sheets.\n`);

  const results = [];
  let cursor = 0;

  async function worker() {
    while (cursor < rows.length) {
      const row = rows[cursor++];
      const fileName = path.posix.basename(row.relPath);
      const absOut = path.join(ROOT_DIR, row.relPath.replace(/^\/+/, ""));
      fs.mkdirSync(path.dirname(absOut), { recursive: true });

      const removeIfExists = () => {
        if (fs.existsSync(absOut)) fs.unlinkSync(absOut);
      };

      if (onlyMissing && fs.existsSync(absOut) && fs.statSync(absOut).size >= 2000) {
        results.push({ ...row, fileName, status: "ok", info: "existing" });
        continue;
      }

      const spec = BLUR_MOVIE_50[fileName];
      if (!spec) {
        removeIfExists();
        results.push({ ...row, fileName, status: "missing", reason: "No curated spec" });
        continue;
      }

      try {
        const match = await resolveTmdbPoster(apiKey, spec);
        if (!match || !match.posterPath) {
          removeIfExists();
          results.push({ ...row, fileName, status: "missing", reason: `Not found on TMDB (${spec.query} ${spec.year})` });
          continue;
        }

        const posterUrl = `https://image.tmdb.org/t/p/w780${match.posterPath}`;
        await sleep(REQUEST_GAP_MS);
        const imgRes = await fetchWithRetry(posterUrl, { timeoutMs: 25000 });
        if (!imgRes.ok) {
          removeIfExists();
          results.push({ ...row, fileName, status: "missing", reason: `Poster download HTTP ${imgRes.status}` });
          continue;
        }

        const raw = Buffer.from(await imgRes.arrayBuffer());
        const out = await sharp(raw)
          .rotate()
          .resize(600, 600, {
            fit: "contain",
            position: "center",
            background: { r: 9, g: 14, b: 26, alpha: 1 }
          })
          .png({ palette: true, quality: 80, compressionLevel: 9 })
          .toBuffer();

        fs.writeFileSync(absOut, out);
        results.push({
          ...row,
          fileName,
          status: "ok",
          info: `${match.title} (${(match.releaseDate || "").slice(0, 4)}) [tmdb:${match.tmdbId}]`,
          bytes: out.length
        });
      } catch (err) {
        removeIfExists();
        results.push({ ...row, fileName, status: "missing", reason: err.message });
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  results.sort((a, b) => a.fileName.localeCompare(b.fileName));

  let okCount = 0;
  let missCount = 0;
  let totalBytes = 0;
  const missing = [];

  for (const r of results) {
    if (r.status === "ok") {
      okCount++;
      const absOut = path.join(ROOT_DIR, r.relPath.replace(/^\/+/, ""));
      if (fs.existsSync(absOut)) totalBytes += fs.statSync(absOut).size;
      console.log(`  [OK]   ${r.fileName} -> ${r.info}`);
    } else {
      missCount++;
      missing.push(r);
      console.log(`  [MISS] ${r.fileName} (${r.answer}) -> ${r.reason}`);
    }
  }

  console.log(`\n=== Batch 5B (sh16-blur-movie) Summary ===`);
  console.log(`  Activated: ${okCount}/${rows.length} | Missing: ${missCount} | Total Size: ${(totalBytes / (1024 * 1024)).toFixed(2)} MB`);
}

main().catch((err) => {
  console.error("FATAL:", err.message || err);
  process.exit(1);
});
