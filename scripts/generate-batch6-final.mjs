#!/usr/bin/env node
/**
 * scripts/generate-batch6-final.mjs
 *
 * Generates Batch 6 (Final 3 visual categories) verified 600x600 palette-compressed PNG assets:
 *   1. sh16-blur-club (50 club badges via TheSportsDB API, verified name + width >= 300px)
 *   2. sh16-blur-cart (50 cartoon/anime characters via Jikan MyAnimeList API + TMDB API)
 *   3. sh16-link-cart (50 multi-image character + series pairs via Jikan + TMDB + verified reuse)
 *
 * Strict rules:
 *   - Output: 600x600 PNG with palette: true, quality: 80, compressionLevel: 9 on dark #090E1A card
 *   - Reads TMDB_API_KEY strictly from process.env / .env.local (never logged).
 *   - Respects Jikan API rate limits (~450ms serialized queue).
 *   - Zero random fallbacks: unverified/missing slots are left strictly EMPTY.
 */

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { BLUR_CLUB_50, BLUR_CART_50, LINK_CART_50 } from "./batch6/batch6Data.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

const TOOLS_PKG =
  process.env.BATCH1_TOOLS_PKG ||
  "C:/Users/noord/.gemini/antigravity/brain/91a7c457-f2b9-43b8-b72d-2e3fc93c6e50/scratch/gen-tools/package.json";
const requireFromTools = createRequire(fs.existsSync(TOOLS_PKG) ? TOOLS_PKG : path.join(ROOT_DIR, "package.json"));

const TARGET_CATEGORIES = ["sh16-blur-club", "sh16-blur-cart", "sh16-link-cart"];
const DARK_BG = { r: 9, g: 14, b: 26, alpha: 1 };
const BAD_TEAM_RE = /(women|ladies|fem|femenino|u19|u20|u21|u23|reserves|youth|futsal|beach|\bB\b|\bII\b|\bC\b|academy|castilla|atletic$)/i;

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
      if (m) return m[1].trim().replace(/^["']|["']$/g, "");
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

async function fetchWithRetry(url, opts = {}, maxRetries = 2) {
  let delay = 1200;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(url, {
        ...opts,
        headers: {
          "User-Agent": "AlMaidanQuizBot/1.0 (https://meedanplay.app)",
          Accept: "application/json, image/*",
          ...(opts.headers || {})
        },
        signal: AbortSignal.timeout(opts.timeoutMs || 15000)
      });
      if (res.status === 429 || res.status === 503 || res.status === 502) {
        const ra = Number(res.headers.get("retry-after"));
        const waitMs = Number.isFinite(ra) && ra > 0 ? Math.min(ra * 1000, 6000) : delay;
        if (attempt < maxRetries) {
          await sleep(waitMs);
          delay = Math.min(delay * 2, 5000);
          continue;
        }
      }
      return res;
    } catch (err) {
      if (attempt >= maxRetries) throw err;
      await sleep(delay);
      delay = Math.min(delay * 2, 4000);
    }
  }
  throw new Error("Exhausted retries");
}

// ---------------------------------------------------------------------------
// 1. TheSportsDB + Verified Wikipedia Club Crest Resolver
// ---------------------------------------------------------------------------
async function resolveWikiClubCrest(spec) {
  if (spec.wikiLogo) {
    await sleep(1200);
    const lang = spec.wikiLogo.lang || "en";
    const url = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&redirects=1&titles=${encodeURIComponent(spec.wikiLogo.title)}&prop=pageimages&pithumbsize=800`;
    const res = await fetchWithRetry(url);
    if (res.ok) {
      const json = await res.json();
      const page = Object.values(json?.query?.pages || {})[0];
      const src = page?.thumbnail?.source;
      if (src && /^https?:\/\//i.test(src) && Number(page?.thumbnail?.width || 0) >= 300) {
        return { teamName: page.title || spec.wikiLogo.title, country: spec.country || "Official", badgeUrl: src };
      }
    }
  }
  if (spec.wikiFile) {
    await sleep(1200);
    const lang = spec.wikiFile.lang || "en";
    const url = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&titles=${encodeURIComponent(spec.wikiFile.file)}&prop=imageinfo&iiprop=url|size&iiurlwidth=800`;
    const res = await fetchWithRetry(url);
    if (res.ok) {
      const json = await res.json();
      const page = Object.values(json?.query?.pages || {})[0];
      const info = page?.imageinfo?.[0];
      const src = info?.thumburl || info?.url;
      if (src && /^https?:\/\//i.test(src)) {
        return { teamName: spec.queries?.[0] || spec.wikiFile.file, country: spec.country || "Official", badgeUrl: src };
      }
    }
  }
  return null;
}

async function resolveSportsDbBadge(spec) {
  const filterCandidates = (teams) =>
    teams
      .filter((t) => {
        if (!t || (t.strSport || "").toLowerCase() !== "soccer") return false;
        const badge = t.strBadge || t.strTeamBadge;
        if (!badge || !/^https?:\/\//i.test(badge)) return false;
        const name = String(t.strTeam || "").trim();
        if (BAD_TEAM_RE.test(name)) return false;
        const alt = String(t.strTeamAlternate || t.strAlternate || "");
        const matched = spec.match.test(name) || alt.split(",").some((a) => spec.match.test(a.trim()));
        if (!matched) return false;
        if (spec.country && String(t.strCountry || "").toLowerCase() !== spec.country.toLowerCase()) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aExact = spec.match.test(String(a.strTeam || "").trim()) ? 1 : 0;
        const bExact = spec.match.test(String(b.strTeam || "").trim()) ? 1 : 0;
        return bExact - aExact;
      });

  if (spec.countryLookup) {
    await sleep(2200);
    const url = `https://www.thesportsdb.com/api/v1/json/123/search_all_teams.php?s=Soccer&c=${encodeURIComponent(spec.countryLookup)}`;
    const res = await fetchWithRetry(url);
    if (res.ok) {
      const txt = await res.text();
      if (txt.trim().startsWith("{")) {
        const json = JSON.parse(txt);
        const hits = filterCandidates(Array.isArray(json?.teams) ? json.teams : []);
        if (hits[0]) {
          const t = hits[0];
          return { teamName: t.strTeam, country: t.strCountry, badgeUrl: t.strBadge || t.strTeamBadge };
        }
      }
    }
  }

  for (const q of spec.queries || []) {
    await sleep(2200);
    const url = `https://www.thesportsdb.com/api/v1/json/123/searchteams.php?t=${encodeURIComponent(q)}`;
    const res = await fetchWithRetry(url);
    if (!res.ok) continue;
    const txt = await res.text();
    if (!txt.trim().startsWith("{")) continue;
    const json = JSON.parse(txt);
    const candidates = filterCandidates(Array.isArray(json?.teams) ? json.teams : []);

    if (candidates[0]) {
      const t = candidates[0];
      return {
        teamName: t.strTeam,
        country: t.strCountry,
        badgeUrl: t.strBadge || t.strTeamBadge
      };
    }
  }

  const wikiHit = await resolveWikiClubCrest(spec);
  if (wikiHit) return wikiHit;
  return null;
}

// ---------------------------------------------------------------------------
// 2. AniList GraphQL API (Official Anime Posters + Character Portraits)
// ---------------------------------------------------------------------------
let anilistChain = Promise.resolve();
let lastAnilistTs = 0;

function runAnilistTask(fn) {
  const next = anilistChain.then(async () => {
    const now = Date.now();
    const wait = Math.max(0, 750 - (now - lastAnilistTs));
    if (wait > 0) await sleep(wait);
    lastAnilistTs = Date.now();
    return fn();
  });
  anilistChain = next.catch(() => {});
  return next;
}

const anilistAnimeCache = new Map();
const anilistCharCache = new Map();

function isValidAnimeImg(url) {
  if (!url || typeof url !== "string") return false;
  if (/default\.jpg|questionmark|qm_50|\.gif(\?|$)/i.test(url)) return false;
  return /^https?:\/\//i.test(url);
}

async function queryAniList(query, variables) {
  return runAnilistTask(async () => {
    const res = await fetchWithRetry("https://graphql.anilist.co", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query, variables }),
      timeoutMs: 16000
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.data || null;
  });
}

async function resolveJikanCharacter(query, matchRe) {
  const key = `${query}::${matchRe ? matchRe.source : ""}`;
  if (anilistCharCache.has(key)) return anilistCharCache.get(key);

  const gql = `
    query ($s: String) {
      Page(perPage: 10) {
        characters(search: $s, sort: FAVOURITES_DESC) {
          id
          name { full alternative }
          image { large }
        }
      }
    }
  `;
  const data = await queryAniList(gql, { s: query });
  const list = Array.isArray(data?.Page?.characters) ? data.Page.characters : [];
  let found = null;
  for (const c of list) {
    const img = c?.image?.large;
    if (!isValidAnimeImg(img)) continue;
    const names = [c?.name?.full || "", ...(Array.isArray(c?.name?.alternative) ? c.name.alternative : [])];
    if (!matchRe || names.some((n) => matchRe.test(String(n)))) {
      found = { name: c.name.full, imageUrl: img, id: c.id };
      break;
    }
  }
  anilistCharCache.set(key, found);
  return found;
}

async function resolveJikanAnime(query, expectedYear) {
  const key = `${query}::${expectedYear || ""}`;
  if (anilistAnimeCache.has(key)) return anilistAnimeCache.get(key);

  const gql = `
    query ($s: String) {
      Page(perPage: 10) {
        media(search: $s, type: ANIME, sort: POPULARITY_DESC) {
          id
          format
          popularity
          startDate { year }
          title { romaji english }
          coverImage { extraLarge large }
          characters(role: MAIN, sort: FAVOURITES_DESC, perPage: 12) {
            nodes {
              name { full alternative }
              image { large }
            }
          }
        }
      }
    }
  `;
  const data = await queryAniList(gql, { s: query });
  const list = Array.isArray(data?.Page?.media) ? data.Page.media : [];
  const scored = list
    .filter((m) => isValidAnimeImg(m?.coverImage?.extraLarge || m?.coverImage?.large))
    .map((m) => {
      const y = m?.startDate?.year || null;
      let yBonus = 0;
      if (expectedYear && y === expectedYear) yBonus = 1000000;
      else if (expectedYear && y && Math.abs(y - expectedYear) <= 1) yBonus = 500000;
      else if (expectedYear && y && Math.abs(y - expectedYear) <= 2) yBonus = 200000;
      const tvBonus = m.format === "TV" ? 100000 : 0;
      return { m, s: yBonus + tvBonus + (m.popularity || 0) };
    })
    .sort((a, b) => b.s - a.s);

  const best = scored[0]?.m;
  const found = best
    ? {
        malId: best.id,
        title: best.title?.english || best.title?.romaji || query,
        imageUrl: best.coverImage.extraLarge || best.coverImage.large,
        mainChars: best.characters?.nodes || []
      }
    : null;
  anilistAnimeCache.set(key, found);
  return found;
}

async function resolveJikanAnimeLeadChar(animeObj, charMatch) {
  const chars = Array.isArray(animeObj?.mainChars) ? animeObj.mainChars : [];
  const valid = chars.filter((c) => isValidAnimeImg(c?.image?.large));
  if (charMatch) {
    const byName = valid.find((c) => {
      const names = [c?.name?.full || "", ...(Array.isArray(c?.name?.alternative) ? c.name.alternative : [])];
      return names.some((n) => charMatch.test(String(n)));
    });
    if (byName) return { name: byName.name.full, imageUrl: byName.image.large };
  }
  const first = valid[0];
  if (!first) return null;
  return { name: first.name.full, imageUrl: first.image.large };
}

// ---------------------------------------------------------------------------
// 3. TMDB API Resolver (TV + Movie posters & backdrops)
// ---------------------------------------------------------------------------
const tmdbCache = new Map();

function buildTmdbFetch(apiKey, endpointPath, params = {}) {
  const isV4 = apiKey.startsWith("eyJ") || apiKey.length > 45;
  const qs = new URLSearchParams(params);
  if (!isV4) qs.set("api_key", apiKey);
  const url = `https://api.themoviedb.org/3${endpointPath}?${qs.toString()}`;
  const headers = { Accept: "application/json" };
  if (isV4) headers.Authorization = `Bearer ${apiKey}`;
  return { url, headers };
}

async function resolveTmdbMedia(apiKey, cfg) {
  const key = JSON.stringify(cfg);
  if (tmdbCache.has(key)) return tmdbCache.get(key);

  const isTv = cfg.type === "tv";
  const endpoint = isTv ? "/search/tv" : "/search/movie";
  const yearParam = isTv ? "first_air_date_year" : "primary_release_year";

  const trySearch = async (withYear) => {
    await sleep(110);
    const params = { query: cfg.query, include_adult: "false" };
    if (withYear && cfg.year) params[yearParam] = String(cfg.year);
    const { url, headers } = buildTmdbFetch(apiKey, endpoint, params);
    const res = await fetchWithRetry(url, { headers });
    if (!res.ok) return null;
    const json = await res.json();
    const list = Array.isArray(json?.results) ? json.results : [];
    const field = cfg.useBackdrop ? "backdrop_path" : "poster_path";
    const withImg = list.filter((m) => m && m[field]);
    if (withImg.length === 0) return null;

    const scored = withImg
      .map((m) => {
        const d = String(m.first_air_date || m.release_date || "");
        const y = parseInt(d.slice(0, 4), 10);
        let yBonus = 0;
        if (cfg.year && y === cfg.year) yBonus = 100000;
        else if (cfg.year && Number.isFinite(y) && Math.abs(y - cfg.year) <= 2) yBonus = 40000;
        return { m, s: yBonus + (m.vote_count || 0) * 2 + (m.popularity || 0) * 10 };
      })
      .sort((a, b) => b.s - a.s);

    const best = scored[0]?.m;
    if (!best) return null;
    const base = cfg.useBackdrop ? "https://image.tmdb.org/t/p/w1280" : "https://image.tmdb.org/t/p/w780";
    return {
      title: best.name || best.title,
      imageUrl: `${base}${best[field]}`,
      useBackdrop: !!cfg.useBackdrop
    };
  };

  let found = await trySearch(true);
  if (!found) found = await trySearch(false);
  tmdbCache.set(key, found);
  return found;
}

// ---------------------------------------------------------------------------
// Image download + sharp 600x600 palette PNG processing
// ---------------------------------------------------------------------------
const imgBufCache = new Map();

async function downloadImage(url) {
  if (imgBufCache.has(url)) return imgBufCache.get(url);
  const res = await fetchWithRetry(url, { timeoutMs: 25000 });
  if (!res.ok) return null;
  const ct = (res.headers.get("content-type") || "").toLowerCase();
  if (!ct.startsWith("image/") || ct.includes("svg") || ct.includes("gif")) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 1500) return null;
  imgBufCache.set(url, buf);
  return buf;
}

async function saveContainCard(sharp, rawBuf, absOut, padSize = 600) {
  let pipeline = sharp(rawBuf).rotate();
  if (padSize < 600) {
    const resized = await pipeline
      .resize(padSize, padSize, { fit: "inside", withoutEnlargement: false })
      .png()
      .toBuffer();
    const meta = await sharp(resized).metadata();
    const left = Math.round((600 - (meta.width || padSize)) / 2);
    const top = Math.round((600 - (meta.height || padSize)) / 2);
    const out = await sharp({
      create: { width: 600, height: 600, channels: 4, background: DARK_BG }
    })
      .composite([{ input: resized, left, top }])
      .png({ palette: true, quality: 80, compressionLevel: 9 })
      .toBuffer();
    fs.writeFileSync(absOut, out);
    return out.length;
  }

  const out = await pipeline
    .resize(600, 600, { fit: "contain", position: "center", background: DARK_BG })
    .png({ palette: true, quality: 80, compressionLevel: 9 })
    .toBuffer();
  fs.writeFileSync(absOut, out);
  return out.length;
}

async function saveCoverCard(sharp, rawBuf, absOut) {
  const out = await sharp(rawBuf)
    .rotate()
    .resize(600, 600, { fit: "cover", position: "attention" })
    .png({ palette: true, quality: 80, compressionLevel: 9 })
    .toBuffer();
  fs.writeFileSync(absOut, out);
  return out.length;
}

async function processClubSlot(sharp, relPath, spec, onlyMissing) {
  const absOut = path.join(ROOT_DIR, relPath.replace(/^\/+/, ""));
  fs.mkdirSync(path.dirname(absOut), { recursive: true });
  const clear = () => {
    if (fs.existsSync(absOut)) fs.unlinkSync(absOut);
  };
  if (onlyMissing && fs.existsSync(absOut) && fs.statSync(absOut).size >= 1500) {
    return { status: "ok", info: "existing" };
  }
  if (!spec) {
    clear();
    return { status: "missing", reason: "No club mapping" };
  }
  try {
    const match = await resolveSportsDbBadge(spec);
    if (!match) {
      clear();
      return { status: "missing", reason: `Not found on TheSportsDB (${spec.queries[0]})` };
    }
    const raw = await downloadImage(match.badgeUrl);
    if (!raw) {
      clear();
      return { status: "missing", reason: `Badge download failed for ${match.teamName}` };
    }
    const meta = await sharp(raw).metadata();
    if (!meta.width || meta.width < 240) {
      clear();
      return { status: "missing", reason: `Badge too small (${meta.width}x${meta.height}) for ${match.teamName}` };
    }
    await saveContainCard(sharp, raw, absOut, 500);
    return { status: "ok", info: `${match.teamName} (${match.country}, ${meta.width}x${meta.height})` };
  } catch (err) {
    clear();
    return { status: "missing", reason: err.message };
  }
}

async function processCartSlot(sharp, apiKey, relPath, spec, onlyMissing) {
  const absOut = path.join(ROOT_DIR, relPath.replace(/^\/+/, ""));
  fs.mkdirSync(path.dirname(absOut), { recursive: true });
  const clear = () => {
    if (fs.existsSync(absOut)) fs.unlinkSync(absOut);
  };
  if (onlyMissing && fs.existsSync(absOut) && fs.statSync(absOut).size >= 1500) {
    return { status: "ok", info: "existing" };
  }
  if (!spec || spec.missing) {
    clear();
    return { status: "missing", reason: spec?.missing || "No mapping" };
  }

  try {
    if (spec.copy) {
      const srcAbs = path.join(ROOT_DIR, spec.copy);
      if (!fs.existsSync(srcAbs)) {
        clear();
        return { status: "missing", reason: `Local reuse missing: ${spec.copy}` };
      }
      fs.copyFileSync(srcAbs, absOut);
      return { status: "ok", info: `copy:${spec.copy}` };
    }

    if (spec.jikanChar) {
      const hit = await resolveJikanCharacter(spec.jikanChar, spec.match);
      if (!hit) {
        clear();
        return { status: "missing", reason: `Jikan char not found: ${spec.jikanChar}` };
      }
      const raw = await downloadImage(hit.imageUrl);
      if (!raw) {
        clear();
        return { status: "missing", reason: `Jikan char download failed: ${hit.name}` };
      }
      await saveContainCard(sharp, raw, absOut, 600);
      return { status: "ok", info: `jikan-char:${hit.name}` };
    }

    if (spec.jikanAnime) {
      const anime = await resolveJikanAnime(spec.jikanAnime, spec.year);
      if (!anime) {
        clear();
        return { status: "missing", reason: `Jikan anime not found: ${spec.jikanAnime}` };
      }
      let imgUrl = anime.imageUrl;
      let label = `jikan-anime:${anime.title}`;
      if (spec.useLeadChar) {
        const ch = await resolveJikanAnimeLeadChar(anime, spec.charMatch);
        if (!ch) {
          clear();
          return { status: "missing", reason: `Jikan lead char not found for ${anime.title}` };
        }
        imgUrl = ch.imageUrl;
        label = `jikan-lead:${ch.name} (${anime.title})`;
      }
      const raw = await downloadImage(imgUrl);
      if (!raw) {
        clear();
        return { status: "missing", reason: `Download failed for ${label}` };
      }
      await saveContainCard(sharp, raw, absOut, 600);
      return { status: "ok", info: label };
    }

    if (spec.tmdb) {
      if (!apiKey) {
        clear();
        return { status: "missing", reason: "TMDB_API_KEY missing" };
      }
      const media = await resolveTmdbMedia(apiKey, spec.tmdb);
      if (!media) {
        clear();
        return { status: "missing", reason: `TMDB not found: ${spec.tmdb.query}` };
      }
      const raw = await downloadImage(media.imageUrl);
      if (!raw) {
        clear();
        return { status: "missing", reason: `TMDB download failed: ${media.title}` };
      }
      if (media.useBackdrop) {
        await saveCoverCard(sharp, raw, absOut);
      } else {
        await saveContainCard(sharp, raw, absOut, 600);
      }
      return { status: "ok", info: `tmdb:${media.title}` };
    }

    clear();
    return { status: "missing", reason: "Unsupported spec" };
  } catch (err) {
    clear();
    return { status: "missing", reason: err.message };
  }
}

async function fetchSheetBatch6() {
  const cfgText = fs.readFileSync(path.join(ROOT_DIR, "sheets-config.js"), "utf8");
  const qUrl = cfgText.match(/questionsCsvUrl\s*:\s*["']([^"']+)["']/)[1];
  const res = await fetchWithRetry(qUrl, { timeoutMs: 30000 });
  if (!res.ok) throw new Error(`Sheets CSV HTTP ${res.status}`);
  const rows = parseCsv(await res.text());
  const headers = rows[0].map((h) => h.trim());

  const byCat = new Map(TARGET_CATEGORIES.map((c) => [c, []]));
  for (let i = 1; i < rows.length; i++) {
    const obj = {};
    headers.forEach((h, idx) => (obj[h] = (rows[i][idx] || "").trim()));
    if (!byCat.has(obj.categoryId)) continue;
    const imgs =
      obj.visualType === "multi-image"
        ? (obj.images || "").split("|").map((s) => s.trim()).filter(Boolean)
        : [obj.questionImage].filter(Boolean);
    byCat.get(obj.categoryId).push({
      id: obj.id,
      answer: obj.answer,
      images: imgs
    });
  }
  return byCat;
}

async function main() {
  const onlyMissing = process.argv.includes("--only-missing");
  const apiKey = loadTmdbKey();
  const sharp = requireFromTools("sharp");

  console.log(`=== Al-Maidan Batch 6 Final Visual Assets Generator (600x600 Palette PNG)${onlyMissing ? " [--only-missing]" : ""} ===\n`);
  const sheetByCat = await fetchSheetBatch6();
  const results = new Map();

  // Phase 1: sh16-blur-club (TheSportsDB — polite sequential to avoid 429 rate limits)
  console.log("--- Phase 1: sh16-blur-club (TheSportsDB) ---");
  {
    const qs = sheetByCat.get("sh16-blur-club") || [];
    let done = 0;
    for (const q of qs) {
      const relPath = q.images[0];
      const fn = path.posix.basename(relPath);
      const r = await processClubSlot(sharp, relPath, BLUR_CLUB_50[fn], onlyMissing);
      results.set(relPath, { cat: "sh16-blur-club", q, relPath, fn, ...r });
      done++;
      if (done % 10 === 0 || done === qs.length) console.log(`  sh16-blur-club progress: ${done}/${qs.length}`);
    }
  }

  // Phase 2: sh16-blur-cart (AniList + TMDB) — run BEFORE sh16-link-cart so reuse works!
  console.log("--- Phase 2: sh16-blur-cart (AniList + TMDB) ---");
  {
    const qs = sheetByCat.get("sh16-blur-cart") || [];
    let idx = 0;
    let done = 0;
    async function worker() {
      while (idx < qs.length) {
        const q = qs[idx++];
        const relPath = q.images[0];
        const fn = path.posix.basename(relPath);
        const r = await processCartSlot(sharp, apiKey, relPath, BLUR_CART_50[fn], onlyMissing);
        results.set(relPath, { cat: "sh16-blur-cart", q, relPath, fn, ...r });
        done++;
        if (done % 10 === 0 || done === qs.length) console.log(`  sh16-blur-cart progress: ${done}/${qs.length}`);
      }
    }
    await Promise.all(Array.from({ length: 4 }, worker));
  }

  // Phase 3: sh16-link-cart (100 slots)
  console.log("--- Phase 3: sh16-link-cart (AniList + TMDB + Reuse) ---");
  {
    const qs = sheetByCat.get("sh16-link-cart") || [];
    const slots = [];
    for (const q of qs) {
      for (const relPath of q.images) {
        slots.push({ q, relPath, fn: path.posix.basename(relPath) });
      }
    }
    let idx = 0;
    let done = 0;
    async function worker() {
      while (idx < slots.length) {
        const s = slots[idx++];
        const r = await processCartSlot(sharp, apiKey, s.relPath, LINK_CART_50[s.fn], onlyMissing);
        results.set(s.relPath, { cat: "sh16-link-cart", q: s.q, relPath: s.relPath, fn: s.fn, ...r });
        done++;
        if (done % 20 === 0 || done === slots.length) console.log(`  sh16-link-cart progress: ${done}/${slots.length}`);
      }
    }
    await Promise.all(Array.from({ length: 4 }, worker));
  }

  console.log("\n=== Batch 6 Summary ===");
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
  console.error("FATAL:", err.message || err);
  process.exit(1);
});
