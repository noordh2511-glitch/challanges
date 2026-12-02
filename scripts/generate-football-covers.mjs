#!/usr/bin/env node
/**
 * scripts/generate-football-covers.mjs
 *
 * Generates and optimizes 21 crisp, subject-matched 600x400 WebP category covers
 * inside images/categories/ for sh16-jersey + all 20 fb-* football categories.
 * - Natural vivid photography (no baked double-darkening; CSS .cat-card-cover-overlay handles text contrast)
 * - Zero text on covers
 * - Uses Wikipedia REST API (/page/summary) & Wikimedia Commons verified photos + studio jersey showcase
 */

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { CLUB_KITS } from "./batch5a/batch5aData.mjs";
import { buildJerseySvg } from "./batch5a/jerseyRenderer.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const CATS_DIR = path.join(ROOT_DIR, "images", "categories");

const TOOLS_PKG =
  "C:/Users/noord/.gemini/antigravity/brain/91a7c457-f2b9-43b8-b72d-2e3fc93c6e50/scratch/gen-tools/package.json";
const requireFromTools = createRequire(fs.existsSync(TOOLS_PKG) ? TOOLS_PKG : path.join(ROOT_DIR, "package.json"));
const sharp = requireFromTools("sharp");

const USER_AGENT = "AlMaidanQuizBot/1.0 (https://meedanplay.app; covers@meedanplay.app)";
const W = 600;
const H = 400;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchBuf(url) {
  const res = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "image/*,*/*" },
    signal: AbortSignal.timeout(20000)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

async function fetchWikiPageImage(title) {
  const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
  const res = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(15000)
  });
  if (!res.ok) return null;
  const data = await res.json();
  const imgUrl = data?.originalimage?.source || data?.thumbnail?.source || "";
  if (!imgUrl || /\.svg(\.png)?(\?|$)/i.test(imgUrl)) return null;
  // Prefer 800-1000px thumbnail for faster, reliable downloads from Wikimedia
  const thumb = data?.thumbnail?.source || imgUrl;
  const sized = thumb.replace(/\/\d+px-/, "/960px-");
  return { url: sized, fallback: imgUrl, w: data?.originalimage?.width || 0, h: data?.originalimage?.height || 0 };
}

async function fetchCommonsFileUrl(fileTitle) {
  const url =
    `https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent(fileTitle)}` +
    "&prop=imageinfo&iiprop=url&iiurlwidth=960&format=json&origin=*";
  const res = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(15000)
  });
  if (!res.ok) return null;
  const data = await res.json();
  const pages = Object.values(data?.query?.pages || {});
  const ii = pages[0]?.imageinfo?.[0];
  if (!ii) return null;
  return { url: ii.thumburl || ii.url, fallback: ii.url };
}

async function saveCoverWebp(inputBuf, id, { position = "attention" } = {}) {
  const outPath = path.join(CATS_DIR, `${id}.webp`);
  await sharp(inputBuf)
    .resize(W, H, { fit: "cover", position })
    .modulate({ saturation: 1.08 })
    .webp({ quality: 82, effort: 5 })
    .toFile(outPath);
  return fs.statSync(outPath).size;
}

// Custom studio 3-jersey showcase (no text, no crests) for sh16-jersey and fb-shirt-nums
async function buildThreeJerseyCover(id, kitKeys, bgColors) {
  const [c1, c2] = bgColors;
  const bgSvg = Buffer.from(`
    <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      <defs>
        <radialGradient id="s1" cx="25%" cy="18%" r="65%">
          <stop offset="0%" stop-color="${c1}" stop-opacity="0.72"/>
          <stop offset="100%" stop-color="#0b1328" stop-opacity="0"/>
        </radialGradient>
        <radialGradient id="s2" cx="78%" cy="22%" r="65%">
          <stop offset="0%" stop-color="${c2}" stop-opacity="0.65"/>
          <stop offset="100%" stop-color="#0b1328" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#111d3a"/>
          <stop offset="100%" stop-color="#091124"/>
        </linearGradient>
      </defs>
      <rect width="${W}" height="${H}" fill="url(#floor)"/>
      <rect width="${W}" height="${H}" fill="url(#s1)"/>
      <rect width="${W}" height="${H}" fill="url(#s2)"/>
      <line x1="0" y1="74" x2="${W}" y2="74" stroke="rgba(255,255,255,0.16)" stroke-width="3"/>
      <ellipse cx="300" cy="340" rx="250" ry="34" fill="rgba(0,0,0,0.42)"/>
    </svg>
  `);

  const renders = [];
  const specs = [
    { key: kitKeys[0], size: 220, left: 26, top: 68 },
    { key: kitKeys[2], size: 220, left: 354, top: 68 },
    { key: kitKeys[1], size: 264, left: 168, top: 44 } // center hero jersey slightly larger
  ];

  for (const s of specs) {
    const kit = CLUB_KITS[s.key];
    // Strip the dark square background rect from buildJerseySvg so jersey composites transparently!
    let svgStr = buildJerseySvg(kit);
    svgStr = svgStr.replace(/<rect width="600" height="600" fill="url\(#stageBg\)"\/>/g, "");
    svgStr = svgStr.replace(/<rect width="600" height="600" fill="url\(#spotGlow\)"\/>/g, "");
    svgStr = svgStr.replace(/<ellipse cx="300" cy="542"[^>]*\/>/g, "");
    const pngBuf = await sharp(Buffer.from(svgStr))
      .resize(s.size, s.size, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();
    renders.push({ input: pngBuf, left: s.left, top: s.top });
  }

  const outPath = path.join(CATS_DIR, `${id}.webp`);
  await sharp(bgSvg).composite(renders).webp({ quality: 84, effort: 5 }).toFile(outPath);
  return fs.statSync(outPath).size;
}

// Studio football tactical pitch formation board (zero text) for fb-managers
async function buildTacticsBoardCover(id) {
  const svg = Buffer.from(`
    <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      <defs>
        <linearGradient id="pitch" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#064e3b"/>
          <stop offset="50%" stop-color="#065f46"/>
          <stop offset="100%" stop-color="#042f2e"/>
        </linearGradient>
        <radialGradient id="gl" cx="50%" cy="35%" r="60%">
          <stop offset="0%" stop-color="#34d399" stop-opacity="0.32"/>
          <stop offset="100%" stop-color="#022c22" stop-opacity="0"/>
        </radialGradient>
        <marker id="arrGold" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#fbbf24"/>
        </marker>
        <marker id="arrCyan" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#38bdf8"/>
        </marker>
      </defs>
      <rect width="${W}" height="${H}" fill="url(#pitch)"/>
      <rect width="${W}" height="${H}" fill="url(#gl)"/>
      <!-- Pitch markings -->
      <g stroke="rgba(255,255,255,0.28)" stroke-width="2.5" fill="none">
        <rect x="34" y="26" width="532" height="348" rx="6"/>
        <line x1="300" y1="26" x2="300" y2="374"/>
        <circle cx="300" cy="200" r="56"/>
        <circle cx="300" cy="200" r="4" fill="rgba(255,255,255,0.45)"/>
        <rect x="34" y="108" width="84" height="184"/>
        <rect x="482" y="108" width="84" height="184"/>
        <rect x="34" y="152" width="32" height="96"/>
        <rect x="534" y="152" width="32" height="96"/>
      </g>
      <!-- Tactical movement arrows -->
      <g fill="none" stroke-width="3.5" stroke-dasharray="8 6" stroke-linecap="round">
        <path d="M 195 112 Q 290 66 405 104" stroke="#fbbf24" marker-end="url(#arrGold)"/>
        <path d="M 225 200 Q 320 184 422 198" stroke="#38bdf8" marker-end="url(#arrCyan)"/>
        <path d="M 195 288 Q 295 330 405 280" stroke="#fbbf24" marker-end="url(#arrGold)"/>
      </g>
      <!-- Home team nodes (cyan/white) -->
      <g stroke="#ffffff" stroke-width="2.5">
        <circle cx="88" cy="200" r="11" fill="#0ea5e9"/>
        <circle cx="178" cy="112" r="11" fill="#38bdf8"/>
        <circle cx="164" cy="172" r="11" fill="#38bdf8"/>
        <circle cx="164" cy="228" r="11" fill="#38bdf8"/>
        <circle cx="178" cy="288" r="11" fill="#38bdf8"/>
        <circle cx="268" cy="144" r="11" fill="#fbbf24"/>
        <circle cx="246" cy="200" r="11" fill="#fbbf24"/>
        <circle cx="268" cy="256" r="11" fill="#fbbf24"/>
        <circle cx="355" cy="122" r="11" fill="#f97316"/>
        <circle cx="378" cy="200" r="11" fill="#f97316"/>
        <circle cx="355" cy="278" r="11" fill="#f97316"/>
      </g>
      <!-- Opponent X markers -->
      <g stroke="#f43f5e" stroke-width="4" stroke-linecap="round" opacity="0.88">
        <path d="M 442 132 l 16 16 m 0 -16 l -16 16"/>
        <path d="M 456 192 l 16 16 m 0 -16 l -16 16"/>
        <path d="M 442 252 l 16 16 m 0 -16 l -16 16"/>
        <path d="M 505 192 l 16 16 m 0 -16 l -16 16"/>
      </g>
    </svg>
  `);
  const outPath = path.join(CATS_DIR, `${id}.webp`);
  await sharp(svg).webp({ quality: 84, effort: 5 }).toFile(outPath);
  return fs.statSync(outPath).size;
}

const PHOTO_PLAN = [
  { id: "fb-career", sources: [{ commons: "File:Players Tunnel - Wembley - geograph.org.uk - 4624479.jpg" }, { wiki: "Wembley_Stadium" }] },
  { id: "fb-commentators", sources: [{ unsplash: "https://images.unsplash.com/photo-1590602847861-f357a9332bbc?w=900&h=600&fit=crop&q=85" }, { wiki: "Sports_commentator" }] },
  { id: "fb-nicknames", sources: [{ wiki: "Tifo" }, { wiki: "Ultras" }] },
  { id: "fb-moments", sources: [{ wiki: "Goal_celebration" }, { commons: "File:Montreal Impact goal Stade Saputo 2013-04-27.jpg" }] },
  { id: "fb-rules", sources: [{ wiki: "Penalty_card" }, { wiki: "Video_assistant_referee" }, { wiki: "Referee_(association_football)" }] },
  { id: "fb-who-am-i", position: "top", sources: [{ unsplash: "https://images.unsplash.com/photo-1579952363873-27f3bade9f55?w=900&h=600&fit=crop&q=85" }, { wiki: "Floodlight" }] },
  { id: "fb-epl", sources: [{ wiki: "Wembley_Stadium" }, { wiki: "Tottenham_Hotspur_Stadium" }] },
  { id: "fb-laliga", sources: [{ wiki: "Metropolitano_Stadium" }, { wiki: "Mestalla_Stadium" }] },
  { id: "fb-calcio", sources: [{ wiki: "San_Siro" }, { wiki: "Allianz_Arena" }] },
  { id: "fb-euro-copa", sources: [{ wiki: "Maracanã_Stadium" }, { wiki: "Olympiastadion_(Berlin)" }] },
  { id: "fb-jordan", sources: [{ commons: "File:Staad Amman Aldowali.jpeg" }, { wiki: "Amman_International_Stadium" }] },
  { id: "fb-roshn", sources: [{ wiki: "King_Abdullah_Sports_City" }, { commons: "File:Jawhara Stadium.jpg" }] },
  { id: "fb-arab-clubs", sources: [{ wiki: "Cairo_International_Stadium" }, { wiki: "Stade_Mohammed_V" }] },
  { id: "fb-real-madrid", sources: [{ wiki: "Santiago_Bernabéu_Stadium" }, { commons: "File:Panoramica 002 - Estadio Santiago Bernabeu.jpg" }] },
  { id: "fb-barcelona", sources: [{ wiki: "Camp_Nou" }, { commons: "File:Camp Nou - Interior (2005).jpg" }] },
  { id: "fb-eng-giants", sources: [{ wiki: "Old_Trafford" }, { wiki: "Anfield" }] },
  { id: "fb-legends", position: "top", sources: [{ wiki: "Ballon_d'Or" }, { wiki: "FIFA_World_Cup_Trophy" }] },
  { id: "fb-stadiums", sources: [{ wiki: "Allianz_Arena" }, { wiki: "Emirates_Stadium" }] }
];

let totalBytes = 0;
const results = [];

// 1. Studio 3-Jersey Showcase for sh16-jersey & fb-shirt-nums
const szJersey = await buildThreeJerseyCover("sh16-jersey", ["barcelona", "real_madrid", "ac_milan"], ["#0284c7", "#d97706"]);
totalBytes += szJersey;
results.push({ id: "sh16-jersey", src: "studio-3-jerseys (Barcelona / Real Madrid / AC Milan)", bytes: szJersey });
console.log(`OK | sh16-jersey.webp       | ${(szJersey / 1024).toFixed(1)} KB | studio-3-jerseys`);

const szShirtNums = await buildThreeJerseyCover("fb-shirt-nums", ["juventus", "liverpool", "boca"], ["#dc2626", "#f59e0b"]);
totalBytes += szShirtNums;
results.push({ id: "fb-shirt-nums", src: "studio-3-jerseys (Juventus / Liverpool / Boca Juniors)", bytes: szShirtNums });
console.log(`OK | fb-shirt-nums.webp     | ${(szShirtNums / 1024).toFixed(1)} KB | studio-3-jerseys`);

const szManagers = await buildTacticsBoardCover("fb-managers");
totalBytes += szManagers;
results.push({ id: "fb-managers", src: "studio-tactics-board", bytes: szManagers });
console.log(`OK | fb-managers.webp       | ${(szManagers / 1024).toFixed(1)} KB | studio-tactics-board`);

// 2. Fetch & compress all 19 verified photo covers
for (const item of PHOTO_PLAN) {
  let done = false;
  for (const s of item.sources) {
    try {
      let buf = null;
      let label = "";
      if (s.wiki) {
        const info = await fetchWikiPageImage(s.wiki);
        if (!info) continue;
        try { buf = await fetchBuf(info.url); } catch { buf = await fetchBuf(info.fallback); }
        label = `wiki:${s.wiki}`;
      } else if (s.commons) {
        const info = await fetchCommonsFileUrl(s.commons);
        if (!info) continue;
        try { buf = await fetchBuf(info.url); } catch { buf = await fetchBuf(info.fallback); }
        label = `commons:${s.commons}`;
      } else if (s.unsplash) {
        buf = await fetchBuf(s.unsplash);
        label = `unsplash`;
      }
      if (!buf || buf.length < 2000) continue;
      const sz = await saveCoverWebp(buf, item.id, { position: item.position || "attention" });
      totalBytes += sz;
      results.push({ id: item.id, src: label, bytes: sz });
      console.log(`OK | ${(item.id + ".webp").padEnd(22)} | ${(sz / 1024).toFixed(1).padStart(5)} KB | ${label}`);
      done = true;
      break;
    } catch (err) {
      // try next source
    }
  }
  if (!done) {
    console.error(`FAIL | ${item.id}`);
  }
  await sleep(160);
}

console.log(`\n=== SUMMARY: ${results.length}/21 covers generated | Total size: ${(totalBytes / 1024).toFixed(1)} KB ===`);
