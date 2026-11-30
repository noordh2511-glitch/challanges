#!/usr/bin/env node
/**
 * scripts/generate-batch4-assets.mjs
 *
 * Generates Batch 4 verified 600x600 palette-compressed PNG assets inside assets/
 * for the 4 multi-image categories by reading literal `images` paths from Google Sheets:
 *   1. sh16-link-city  (50 questions × 2 = 100 images)
 *   2. sh16-link-inv   (50 questions × 2 = 100 images)
 *   3. sh16-link-word  (50 questions × 2 = 100 images)
 *   4. sh16-link-3pic  (50 questions × 3 = 150 images)
 *
 * Strict rules:
 *   - Output: 600x600 PNG with palette: true, quality: 80, compressionLevel: 9
 *   - Official sources ONLY: verified local reuse, flagcdn, simple-icons, Wikipedia REST /page/summary, Wikidata P18,
 *     and clean geometric/typographic SVG ONLY for explicit colors/numbers/formulas/universal symbols.
 *   - Rejects .svg, .gif, maps/icons/logos (for photos), and images < 400px wide.
 *   - Any unverified/copyrighted slot is left strictly EMPTY and logged cleanly.
 */

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { BATCH4_SPECS } from "./batch4/batch4Data.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

const TOOLS_PKG =
  process.env.BATCH1_TOOLS_PKG ||
  "C:/Users/noord/.gemini/antigravity/brain/91a7c457-f2b9-43b8-b72d-2e3fc93c6e50/scratch/gen-tools/package.json";
const requireFromTools = createRequire(fs.existsSync(TOOLS_PKG) ? TOOLS_PKG : path.join(ROOT_DIR, "package.json"));

const TARGET_CATEGORIES = ["sh16-link-city", "sh16-link-inv", "sh16-link-word", "sh16-link-3pic"];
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

function isCleanPhotoUrl(url, allowMap = false) {
  if (!url || typeof url !== "string") return false;
  if (!/\.(jpe?g|png|webp)(\?|$)/i.test(url)) return false;
  if (!allowMap && FORBIDDEN_PHOTO_RE.test(url)) return false;
  if (allowMap && /(\.svg(\.png)?(\?|$)|\.gif(\?|$)|ambox|question_book|disambig)/i.test(url)) return false;
  return true;
}

const summaryCache = new Map();
const rawBufferCache = new Map();
const renderedFlagCache = new Map();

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

async function resolveWikiPhoto(titles, allowMap = false) {
  for (const title of titles) {
    const cacheKey = `${title}::${allowMap ? "map" : "photo"}`;
    if (summaryCache.has(cacheKey)) {
      const cached = summaryCache.get(cacheKey);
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

        if (orig?.source && isCleanPhotoUrl(orig.source, allowMap) && (orig.width || 0) >= 400 && (orig.height || 0) >= 220) {
          let downloadUrl = orig.source;
          if (thumb?.source && /\/thumb\//.test(thumb.source)) {
            const targetW = Math.min(960, orig.width);
            downloadUrl = thumb.source.replace(/\/\d+px-([^/]+)$/, `/${targetW}px-$1`);
          }
          found = { title, origUrl: orig.source, downloadUrl };
        } else if (data?.wikibase_item) {
          const p18 = await fetchWikidataP18(data.wikibase_item, allowMap);
          if (p18) found = { title: `${title} (${data.wikibase_item})`, ...p18 };
        }
      }
    } catch (_err) {}

    summaryCache.set(cacheKey, found);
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

async function encodeCompressedPng(sharp, input, { fit = "cover", position = "attention", background = { r: 15, g: 23, b: 42, alpha: 1 } } = {}) {
  return sharp(input)
    .rotate()
    .resize(600, 600, { fit, position, background })
    .png({ palette: true, quality: 80, compressionLevel: 9 })
    .toBuffer();
}

async function renderFlagPng(sharp, iso2) {
  const code = iso2.toLowerCase();
  if (renderedFlagCache.has(code)) return renderedFlagCache.get(code);

  const url = `https://flagcdn.com/w640/${code}.png`;
  const raw = await downloadBuffer(url, null, 250);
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

function getLuminance(hex) {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

async function renderSimpleIconPng(sharp, simpleIcons, slug) {
  const key = "si" + slug.charAt(0).toUpperCase() + slug.slice(1);
  const icon = simpleIcons[key] || Object.values(simpleIcons).find((i) => i && i.slug === slug);
  if (!icon) throw new Error(`simple-icons slug not found: ${slug}`);

  const brandHex = "#" + icon.hex;
  const isDark = getLuminance(brandHex) < 0.3;
  const bgA = isDark ? "#F8FAFC" : "#0F172A";
  const bgB = isDark ? "#E2E8F0" : "#1E293B";
  const fill = isDark ? "#0F172A" : brandHex;

  const svg = Buffer.from(`
    <svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
      <defs>
        <radialGradient id="bg" cx="50%" cy="45%" r="70%">
          <stop offset="0%" stop-color="${bgA}"/>
          <stop offset="100%" stop-color="${bgB}"/>
        </radialGradient>
      </defs>
      <rect width="600" height="600" fill="url(#bg)"/>
      <g transform="translate(135, 135) scale(13.75)">
        <path d="${icon.path}" fill="${fill}"/>
      </g>
    </svg>
  `);

  return sharp(svg).png({ palette: true, quality: 80, compressionLevel: 9 }).toBuffer();
}

function buildCustomSvg(cfg) {
  switch (cfg.type) {
    case "colorSwatch":
      return `
        <svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
          <rect width="600" height="600" fill="#0F172A"/>
          <rect x="65" y="65" width="470" height="470" rx="56" fill="${cfg.color}" stroke="${cfg.border || "#FFFFFF"}" stroke-width="10"/>
          <rect x="95" y="95" width="410" height="170" rx="34" fill="rgba(255,255,255,0.12)"/>
        </svg>`;

    case "badge": {
      const len = String(cfg.text || "").length;
      const fontSize = len <= 2 ? 230 : len <= 4 ? 155 : 105;
      return `
        <svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
          <defs>
            <radialGradient id="g" cx="50%" cy="40%" r="70%">
              <stop offset="0%" stop-color="${cfg.bg || "#1E293B"}"/>
              <stop offset="100%" stop-color="#090E1A"/>
            </radialGradient>
          </defs>
          <rect width="600" height="600" fill="url(#g)"/>
          <rect x="55" y="55" width="490" height="490" rx="48" fill="none" stroke="${cfg.accent || "#38BDF8"}" stroke-width="10" stroke-opacity="0.75"/>
          <text x="300" y="325" text-anchor="middle" dominant-baseline="middle"
                font-family="Segoe UI, Arial, sans-serif" font-weight="800" font-size="${fontSize}"
                fill="${cfg.fg || "#F8FAFC"}">${cfg.text}</text>
        </svg>`;
    }

    case "formula":
      return `
        <svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
          <rect width="600" height="600" fill="#0F291E"/>
          <rect x="36" y="36" width="528" height="528" rx="28" fill="#133A2A" stroke="#C5A059" stroke-width="12"/>
          <text x="300" y="315" text-anchor="middle" dominant-baseline="middle"
                font-family="Georgia, Times New Roman, serif" font-style="italic" font-weight="700" font-size="112"
                fill="#F8FAFC">${cfg.text}</text>
        </svg>`;

    case "elementTile":
      return `
        <svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
          <rect width="600" height="600" fill="#0B1120"/>
          <rect x="90" y="90" width="420" height="420" rx="34" fill="#1E293B" stroke="#38BDF8" stroke-width="12"/>
          <text x="135" y="175" font-family="Segoe UI, Arial, sans-serif" font-weight="700" font-size="68" fill="#38BDF8">${cfg.number}</text>
          <text x="300" y="360" text-anchor="middle" dominant-baseline="middle"
                font-family="Segoe UI, Arial, sans-serif" font-weight="800" font-size="220" fill="#F8FAFC">${cfg.symbol}</text>
        </svg>`;

    case "rightAngle":
      return `
        <svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
          <rect width="600" height="600" fill="#0F172A"/>
          <g stroke="#1E293B" stroke-width="2">
            <line x1="0" y1="150" x2="600" y2="150"/><line x1="0" y1="300" x2="600" y2="300"/><line x1="0" y1="450" x2="600" y2="450"/>
            <line x1="150" y1="0" x2="150" y2="600"/><line x1="300" y1="0" x2="300" y2="600"/><line x1="450" y1="0" x2="450" y2="600"/>
          </g>
          <path d="M 140 110 L 140 460 L 490 460" fill="none" stroke="#38BDF8" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M 140 375 L 225 375 L 225 460" fill="rgba(245,158,11,0.22)" stroke="#F59E0B" stroke-width="10"/>
          <circle cx="182" cy="418" r="7" fill="#F59E0B"/>
          <text x="275" y="385" font-family="Segoe UI, Arial, sans-serif" font-weight="800" font-size="78" fill="#F8FAFC">90°</text>
        </svg>`;

    case "twoWayArrows":
      return `
        <svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
          <rect width="600" height="600" fill="#0F172A"/>
          <g fill="none" stroke-width="26" stroke-linecap="round" stroke-linejoin="round">
            <line x1="120" y1="220" x2="480" y2="220" stroke="#22C55E"/>
            <polyline points="405,150 480,220 405,290" stroke="#22C55E"/>
            <line x1="480" y1="380" x2="120" y2="380" stroke="#EF4444"/>
            <polyline points="195,310 120,380 195,450" stroke="#EF4444"/>
          </g>
        </svg>`;

    case "atomModel":
      return `
        <svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
          <rect width="600" height="600" fill="#0B1120"/>
          <g fill="none" stroke="#38BDF8" stroke-width="10" opacity="0.9">
            <ellipse cx="300" cy="300" rx="220" ry="82"/>
            <ellipse cx="300" cy="300" rx="220" ry="82" transform="rotate(60 300 300)"/>
            <ellipse cx="300" cy="300" rx="220" ry="82" transform="rotate(120 300 300)"/>
          </g>
          <circle cx="300" cy="300" r="38" fill="#F59E0B"/>
          <circle cx="520" cy="300" r="16" fill="#E0F2FE"/>
          <circle cx="190" cy="110" r="16" fill="#E0F2FE"/>
          <circle cx="190" cy="490" r="16" fill="#E0F2FE"/>
        </svg>`;

    case "cyberVirus":
      return `
        <svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
          <rect width="600" height="600" fill="#090E1A"/>
          <rect x="80" y="95" width="440" height="310" rx="24" fill="#1E293B" stroke="#475569" stroke-width="10"/>
          <rect x="105" y="120" width="390" height="260" rx="12" fill="#0F172A"/>
          <rect x="245" y="405" width="110" height="45" fill="#475569"/>
          <rect x="180" y="450" width="240" height="22" rx="11" fill="#64748B"/>
          <circle cx="300" cy="250" r="78" fill="#DC2626" opacity="0.92"/>
          <g stroke="#EF4444" stroke-width="12" stroke-linecap="round">
            <line x1="300" y1="145" x2="300" y2="172"/><line x1="300" y1="328" x2="300" y2="355"/>
            <line x1="195" y1="250" x2="222" y2="250"/><line x1="378" y1="250" x2="405" y2="250"/>
            <line x1="226" y1="176" x2="245" y2="195"/><line x1="355" y1="305" x2="374" y2="324"/>
            <line x1="374" y1="176" x2="355" y2="195"/><line x1="245" y1="305" x2="226" y2="324"/>
          </g>
          <circle cx="274" cy="236" r="14" fill="#0F172A"/><circle cx="326" cy="236" r="14" fill="#0F172A"/>
          <path d="M 272 278 Q 300 260 328 278" fill="none" stroke="#0F172A" stroke-width="10" stroke-linecap="round"/>
        </svg>`;

    case "wizardHat":
      return `
        <svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
          <rect width="600" height="600" fill="#0B1026"/>
          <ellipse cx="300" cy="450" rx="220" ry="52" fill="#312E81" stroke="#6366F1" stroke-width="8"/>
          <path d="M 155 440 L 295 105 L 445 440 Z" fill="#4338CA" stroke="#818CF8" stroke-width="6"/>
          <path d="M 188 375 Q 300 412 412 375 L 424 415 Q 300 452 176 415 Z" fill="#F59E0B"/>
          <g fill="#FDE047">
            <polygon points="300,210 310,235 336,238 316,255 322,280 300,266 278,280 284,255 264,238 290,235"/>
            <polygon points="150,180 156,196 173,198 160,209 164,225 150,216 136,225 140,209 127,198 144,196"/>
            <polygon points="455,220 462,238 480,240 466,252 470,270 455,260 440,270 444,252 430,240 448,238"/>
            <circle cx="215" cy="145" r="7"/><circle cx="405" cy="140" r="8"/><circle cx="485" cy="340" r="6"/>
          </g>
        </svg>`;

    case "redCard":
      return `
        <svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
          <rect width="600" height="600" fill="#0F291E"/>
          <g transform="rotate(-12 300 300)">
            <rect x="175" y="95" width="250" height="390" rx="22" fill="#DC2626" stroke="#FEE2E2" stroke-width="8"/>
            <rect x="195" y="115" width="210" height="120" rx="12" fill="rgba(255,255,255,0.14)"/>
          </g>
        </svg>`;

    case "olympicRings":
      return `
        <svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
          <rect width="600" height="600" fill="#F8FAFC"/>
          <g fill="none" stroke-width="18">
            <circle cx="155" cy="260" r="76" stroke="#0081C8"/>
            <circle cx="300" cy="260" r="76" stroke="#111827"/>
            <circle cx="445" cy="260" r="76" stroke="#EE334E"/>
            <circle cx="227" cy="338" r="76" stroke="#FCB131"/>
            <circle cx="372" cy="338" r="76" stroke="#00A651"/>
          </g>
        </svg>`;

    case "brazil10Jersey":
      return `
        <svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
          <rect width="600" height="600" fill="#0B1120"/>
          <path d="M 195 115 L 245 100 Q 300 135 355 100 L 405 115 L 495 190 L 445 275 L 405 245 L 405 495 L 195 495 L 195 245 L 155 275 L 105 190 Z"
                fill="#FACC15" stroke="#15803D" stroke-width="14" stroke-linejoin="round"/>
          <path d="M 245 100 Q 300 148 355 100" fill="none" stroke="#15803D" stroke-width="16"/>
          <text x="300" y="345" text-anchor="middle" dominant-baseline="middle"
                font-family="Segoe UI, Arial, sans-serif" font-weight="900" font-size="165" fill="#15803D">10</text>
        </svg>`;

    case "trafficColors":
      return `
        <svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
          <rect width="600" height="600" fill="#0F172A"/>
          <rect x="200" y="55" width="200" height="490" rx="44" fill="#1E293B" stroke="#475569" stroke-width="10"/>
          <circle cx="300" cy="155" r="56" fill="#EF4444" stroke="#FCA5A5" stroke-width="6"/>
          <circle cx="300" cy="300" r="56" fill="#FACC15" stroke="#FEF08A" stroke-width="6"/>
          <circle cx="300" cy="445" r="56" fill="#22C55E" stroke="#86EFAC" stroke-width="6"/>
        </svg>`;

    case "toxicGas":
      return `
        <svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
          <rect width="600" height="600" fill="#0F172A"/>
          <polygon points="300,75 525,485 75,485" fill="#FACC15" stroke="#111827" stroke-width="24" stroke-linejoin="round"/>
          <circle cx="300" cy="275" r="52" fill="#111827"/>
          <circle cx="280" cy="268" r="13" fill="#FACC15"/><circle cx="320" cy="268" r="13" fill="#FACC15"/>
          <rect x="282" y="315" width="36" height="24" rx="4" fill="#111827"/>
          <g stroke="#111827" stroke-width="16" stroke-linecap="round">
            <line x1="215" y1="365" x2="385" y2="430"/><line x1="385" y1="365" x2="215" y2="430"/>
          </g>
        </svg>`;

    case "fingerprint":
      return `
        <svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
          <rect width="600" height="600" fill="#0B1120"/>
          <g fill="none" stroke="#38BDF8" stroke-width="13" stroke-linecap="round">
            <path d="M 150 250 C 150 135, 450 135, 450 250"/>
            <path d="M 125 320 C 118 165, 200 105, 300 105 C 400 105, 482 165, 475 320"/>
            <path d="M 165 395 C 152 295, 165 180, 300 180 C 435 180, 448 295, 435 395"/>
            <path d="M 200 450 C 188 350, 195 220, 300 220 C 405 220, 412 350, 400 450"/>
            <path d="M 235 480 C 228 380, 232 260, 300 260 C 368 260, 372 380, 360 475"/>
            <path d="M 272 490 C 266 405, 270 300, 300 300 C 330 300, 334 395, 322 485"/>
            <path d="M 300 340 C 300 405, 298 455, 296 495"/>
          </g>
        </svg>`;

    default:
      throw new Error(`Unknown SVG template: ${cfg.type}`);
  }
}

async function generateOneSlot(sharp, simpleIcons, { categoryId, relPath, fileName, spec }, onlyMissing = false) {
  const absOut = path.join(ROOT_DIR, relPath.replace(/^\/+/, ""));
  fs.mkdirSync(path.dirname(absOut), { recursive: true });

  const removeIfExists = () => {
    if (fs.existsSync(absOut)) fs.unlinkSync(absOut);
  };

  if (!spec || spec.missing) {
    removeIfExists();
    return { status: "missing", reason: spec?.missing || "لا يوجد تعيين معتمد" };
  }

  if (onlyMissing && fs.existsSync(absOut) && fs.statSync(absOut).size >= 1000) {
    return { status: "ok", source: "existing" };
  }

  try {
    if (spec.copy) {
      const srcAbs = path.join(ROOT_DIR, spec.copy);
      if (!fs.existsSync(srcAbs)) {
        removeIfExists();
        return { status: "missing", reason: `Local source missing: ${spec.copy}` };
      }
      const meta = await sharp(srcAbs).metadata();
      if (meta.width === 600 && meta.height === 600) {
        fs.copyFileSync(srcAbs, absOut);
      } else {
        const buf = await encodeCompressedPng(sharp, srcAbs, { fit: "cover", position: "center" });
        fs.writeFileSync(absOut, buf);
      }
      return { status: "ok", source: `copy:${spec.copy}` };
    }

    if (spec.flag) {
      const buf = await renderFlagPng(sharp, spec.flag);
      fs.writeFileSync(absOut, buf);
      return { status: "ok", source: `flag:${spec.flag}` };
    }

    if (spec.icon) {
      const buf = await renderSimpleIconPng(sharp, simpleIcons, spec.icon);
      fs.writeFileSync(absOut, buf);
      return { status: "ok", source: `icon:${spec.icon}` };
    }

    if (spec.svg) {
      const svgStr = buildCustomSvg(spec.svg);
      const buf = await sharp(Buffer.from(svgStr))
        .png({ palette: true, quality: 80, compressionLevel: 9 })
        .toBuffer();
      fs.writeFileSync(absOut, buf);
      return { status: "ok", source: `svg:${spec.svg.type}` };
    }

    if (spec.wiki) {
      const resolved = await resolveWikiPhoto(spec.wiki, !!spec.allowMap);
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

      let fit = "cover";
      let position = "attention";
      if (spec.crop === "contain") {
        fit = "contain";
        position = "center";
      } else if (spec.crop === "top") {
        position = meta.height >= meta.width ? "top" : "attention";
      } else if (spec.crop === "center") {
        position = "center";
      }

      const out = await encodeCompressedPng(sharp, raw, { fit, position });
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

async function fetchSheetBatch4Questions() {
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
    const imgs = (obj.images || "")
      .split("|")
      .map((s) => s.trim())
      .filter(Boolean);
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
  const sharp = requireFromTools("sharp");
  const simpleIcons = requireFromTools("simple-icons");

  console.log(`=== Al-Maidan Batch 4 Multi-Image Assets Generator (600x600 Palette PNG)${onlyMissing ? " [--only-missing]" : ""} ===\n`);
  const sheetByCat = await fetchSheetBatch4Questions();

  const tasks = [];
  for (const cat of TARGET_CATEGORIES) {
    const qs = sheetByCat.get(cat) || [];
    const specs = BATCH4_SPECS[cat] || {};
    for (const q of qs) {
      for (const relPath of q.images) {
        const fileName = path.posix.basename(relPath);
        tasks.push({
          categoryId: cat,
          questionId: q.id,
          question: q.question,
          answer: q.answer,
          relPath,
          fileName,
          spec: specs[fileName]
        });
      }
    }
  }

  console.log(`Total literal image slots from Google Sheets: ${tasks.length}\n`);

  const results = new Map();
  let cursor = 0;
  let doneCount = 0;

  async function worker() {
    while (cursor < tasks.length) {
      const t = tasks[cursor++];
      const r = await generateOneSlot(sharp, simpleIcons, t, onlyMissing);
      results.set(t.relPath, { ...t, ...r });
      doneCount++;
      if (doneCount % 50 === 0 || doneCount === tasks.length) {
        console.log(`  Progress: ${doneCount}/${tasks.length}`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  console.log("\n=== Batch 4 Summary ===");
  let totalOkFiles = 0;
  let totalMissingFiles = 0;
  let totalOkQuestions = 0;
  let totalQuestions = 0;
  let totalBytes = 0;
  const missingReport = [];

  for (const cat of TARGET_CATEGORIES) {
    const qs = sheetByCat.get(cat) || [];
    let catOkFiles = 0;
    let catMissFiles = 0;
    let catOkQs = 0;
    let catBytes = 0;

    for (const q of qs) {
      totalQuestions++;
      let qAllOk = q.images.length > 0;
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
          qAllOk = false;
          catMissFiles++;
          totalMissingFiles++;
          missingReport.push({
            cat,
            relPath: p,
            questionId: q.id,
            answer: q.answer,
            reason: r?.reason || "unknown"
          });
        }
      }
      if (qAllOk) {
        catOkQs++;
        totalOkQuestions++;
      }
    }

    console.log(
      `  ${cat.padEnd(16)} | questions=${catOkQs}/${qs.length} complete | files=${catOkFiles}/${catOkFiles + catMissFiles} | missingFiles=${catMissFiles} | size=${(catBytes / (1024 * 1024)).toFixed(2)} MB`
    );
  }

  console.log(
    `\nTOTAL: ${totalOkQuestions}/${totalQuestions} complete questions | ${totalOkFiles}/${totalOkFiles + totalMissingFiles} files | ${(totalBytes / (1024 * 1024)).toFixed(2)} MB`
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
