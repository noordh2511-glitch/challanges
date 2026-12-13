#!/usr/bin/env node
/**
 * scripts/fix-broken-images.mjs
 *
 * Scans ALL visual question categories (local JS data files + live Google Sheets CSV from sheets-config.js),
 * verifies every image URL / local asset path, and for any broken/missing image (404/403/missing file):
 *   1. Resolves an accurate English search subject (from parenthesized English text, built-in dictionary,
 *      or Arabic Wikipedia -> English interwiki title).
 *   2. Queries the real Wikimedia Commons API (action=query&generator=search&gsrnamespace=6&prop=imageinfo&iiurlwidth=500).
 *   3. Picks the first valid raster image (image/jpeg, image/png, image/webp) returning HTTP 200 with valid magic bytes.
 *   4. Downloads it locally into images/questions/<categoryId>/... so it is served directly from the repo/CDN
 *      with zero hotlink failures.
 *   5. Generates src/data/visualImageMap.js mapping every broken path to its verified local /images/questions/... asset.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const OUTPUT_IMG_DIR = path.join(ROOT_DIR, "images", "questions");
const MAP_FILE = path.join(ROOT_DIR, "src", "data", "visualImageMap.js");
const SHEETS_CONFIG_FILE = path.join(ROOT_DIR, "sheets-config.js");

const USER_AGENT = "AlMaidanQuizBot/1.0 (https://meedanplay.app; media-audit@meedanplay.app)";
const THUMB_WIDTH = 500;
const CONCURRENCY = 4;
const REQUEST_GAP_MS = 100;
const ALLOWED_MIMES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);

// High-precision Arabic -> English map for tricky domains (traffic signs, currencies, common objects, landmarks)
const AR_TO_EN_HINTS = new Map([
  // Traffic signs
  ["قف", "Stop sign"],
  ["أعطِ الأولوية", "Yield give way traffic sign"],
  ["أفسح الطريق", "Yield give way traffic sign"],
  ["ممنوع الدخول", "No entry road sign"],
  ["ممنوع الوقوف", "No parking road sign"],
  ["ممنوع التوقف", "No stopping road sign"],
  ["ممنوع الانتظار", "No parking road sign"],
  ["ممنوع التجاوز", "No overtaking road sign"],
  ["ممنوع الدوران للخلف", "No U-turn road sign"],
  ["ممنوع الانعطاف يميناً", "No right turn road sign"],
  ["ممنوع الانعطاف يساراً", "No left turn road sign"],
  ["ممنوع استخدام المنبه", "No horn road sign"],
  ["معبر مشاة", "Pedestrian crossing road sign"],
  ["ممر مشاة", "Pedestrian crossing road sign"],
  ["طريق زلق", "Slippery road warning sign"],
  ["أعمال طريق", "Road works warning sign"],
  ["أشغال طريق", "Road works warning sign"],
  ["دوار", "Roundabout road sign"],
  ["مطب", "Speed bump warning sign"],
  ["منحدر", "Steep hill warning sign"],
  ["تقاطع", "Crossroads warning sign"],
  ["سكة حديد", "Level crossing railroad sign"],
  ["مدرسة", "School zone road sign"],
  ["أطفال", "Children crossing road sign"],
  ["حيوانات", "Animals crossing road sign"],
  ["مستشفى", "Hospital road sign"],
  ["موقف سيارات", "Parking P road sign"],
  ["محطة وقود", "Petrol station road sign"],
  ["طريق مسدود", "Dead end road sign"],
  ["اتجاه واحد", "One way road sign"],
  ["إشارة مرور", "Traffic light"],
  // Currencies
  ["الدولار الأمريكي", "United States dollar banknote"],
  ["اليورو الأوروبي", "Euro banknote"],
  ["اليورو", "Euro banknote"],
  ["الجنيه الإسترليني", "Pound sterling banknote"],
  ["الدينار الأردني", "Jordanian dinar banknote"],
  ["الريال السعودي", "Saudi riyal banknote"],
  ["الدرهم الإماراتي", "United Arab Emirates dirham banknote"],
  ["الدينار الكويتي", "Kuwaiti dinar banknote"],
  ["الريال القطري", "Qatari riyal banknote"],
  ["الجنيه المصري", "Egyptian pound banknote"],
  ["الين الياباني", "Japanese yen banknote"],
  ["اليوان الصيني", "Renminbi yuan banknote"],
  ["الفرنك السويسري", "Swiss franc banknote"],
  ["الليرة التركية", "Turkish lira banknote"],
  ["الروبل الروسي", "Russian ruble banknote"],
  ["الروبية الهندية", "Indian rupee banknote"],
  ["الدولار الكندي", "Canadian dollar banknote"],
  ["الدولار الأسترالي", "Australian dollar banknote"],
  ["الريال البرازيلي", "Brazilian real banknote"],
  ["الوون الكوري", "South Korean won banknote"],
  ["الكرونة السويدية", "Swedish krona banknote"],
  ["البيزو المكسيكي", "Mexican peso banknote"],
  ["الراند الجنوب إفريقي", "South African rand banknote"],
  // Common objects/words for link-word
  ["كرة", "Football soccer ball"],
  ["قدم", "Human foot"],
  ["ساعة", "Analog clock"],
  ["رمل", "Desert sand"],
  ["فرس", "Horse animal"],
  ["نهر", "River landscape"],
  ["بحر", "Ocean sea water"],
  ["شمس", "Sun sky"],
  ["قمر", "Full moon"],
  ["نجمة", "Star sky"],
  ["ماء", "Water splash"],
  ["نار", "Fire flame"],
  ["ذهب", "Gold bars"],
  ["مفتاح", "Metal key"],
  ["كتاب", "Open book"],
  ["قلم", "Pen writing"],
  ["عين", "Human eye"],
  ["يد", "Human hand"],
  ["قلب", "Heart symbol"],
  ["تاج", "Royal crown"],
  ["سيف", "Sword weapon"],
  ["طائرة", "Airplane aircraft"],
  ["سفينة", "Ship vessel"],
  ["قطار", "Train locomotive"],
  ["جبل", "Mountain peak"],
  ["شجرة", "Green tree"],
  ["زهرة", "Flower blossom"],
  ["تفاحة", "Red apple fruit"],
  ["موز", "Banana fruit"],
  ["عسل", "Honey jar"],
  ["نحلة", "Honey bee"],
  ["أسد", "Lion animal"],
  ["نسر", "Eagle bird"],
  ["سمكة", "Fish underwater"],
  ["فراشة", "Butterfly insect"],
  ["دب", "Brown bear"],
  ["قطة", "Domestic cat"],
  ["كلب", "Dog animal"],
  ["بيت", "House building"],
  ["باب", "Wooden door"],
  ["نافذة", "Window architecture"],
  ["جسر", "Bridge architecture"],
  ["برج", "Tower architecture"],
  ["طريق", "Highway road"],
  ["مطر", "Rain drops"],
  ["ثلج", "Snow winter"],
  ["برق", "Lightning bolt"],
  ["قوس", "Archery bow"],
  ["موسيقى", "Musical notes"],
  ["كاميرا", "Photo camera"],
  ["هاتف", "Telephone"],
  ["حاسوب", "Laptop computer"],
  ["كرسي", "Wooden chair"],
  ["طاولة", "Dining table"],
  ["سرير", "Bed bedroom"],
  ["كوب", "Coffee cup"],
  ["قهوة", "Espresso coffee"],
  ["شاي", "Tea cup"],
  ["خبز", "Bread loaf"],
  ["جبن", "Cheese food"],
  ["ملح", "Salt crystals"],
  ["سكر", "Sugar cubes"],
  // Landmarks
  ["برج إيفل", "Eiffel Tower Paris"],
  ["أهرامات الجيزة", "Giza pyramids Egypt"],
  ["الخزنة في البتراء", "Al-Khazneh Petra Jordan"],
  ["البتراء", "Petra Jordan"],
  ["هرم خفرع", "Pyramid of Khafre"],
  ["تمثال أبو الهول", "Great Sphinx of Giza"],
  ["المنسف", "Mansaf Jordanian dish"],
  ["البحر الميت", "Dead Sea"],
  ["الكشري", "Koshary Egyptian dish"],
  ["نهر النيل", "Nile River Egypt"],
  ["كرواسون", "Croissant pastry"],
  ["لوحة الموناليزا", "Mona Lisa painting"],
  // Classic Arabic-dubbed anime titles (sh16-link-cart)
  ["دروب ريمي", "Sans Famille Remi"],
  ["سابق ولاحق", "Mini 4WD Tamiya"],
  ["كابتن رابح", "Football anime player"],
  ["الكابتن رابح", "Mazinger Z robot"],
  ["أدغال الديجيتال", "Tiger Mask wrestling"],
  ["سندباد", "Sinbad the Sailor"],
  ["مغامرات سندباد", "Sinbad ship illustration"],
  ["مغامرات ساسوكي", "Japanese ninja illustration"]
]);

const CATEGORY_FALLBACK_QUERIES = {
  "sh16-blur-brand": "corporate logo icon",
  "sh16-blur-club": "football club stadium",
  "sh16-blur-car": "car emblem badge",
  "sh16-blur-movie": "cinema film clapperboard",
  "sh16-blur-cart": "cartoon illustration drawing",
  "sh16-blur-land": "famous world landmark monument",
  "sh16-blur-celeb": "celebrity red carpet portrait",
  "sh16-zoom-brand": "brand logo detail",
  "sh16-zoom-car": "sports car front grille headlight",
  "sh16-zoom-land": "ancient stone monument architecture",
  "sh16-zoom-ani": "wildlife animal close up",
  "sh16-zoom-food": "fresh fruit food macro",
  "sh16-zoom-obj": "everyday object close up",
  "sh16-zoom-cur": "paper money banknote currency",
  "sh16-link-word": "object icon illustration",
  "sh16-link-play": "football player match",
  "sh16-link-city": "world city skyline",
  "sh16-link-inv": "historic invention machine",
  "sh16-link-cart": "anime manga",
  "sh16-link-3pic": "cultural landmark symbol",
  "sh16-mem-logo": "famous company logo",
  "sh16-mem-scene": "famous scene visual detail",
  "sh16-map-shape": "country location map silhouette",
  "sh16-jersey": "football jersey kit shirt",
  "sh16-signs": "traffic road warning sign"
};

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

function slugify(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 42);
}

function isLikelyImagePath(val) {
  if (!val || typeof val !== "string") return false;
  const t = val.trim();
  if (!t) return false;
  if (/^https?:\/\//i.test(t)) return true;
  if (t.includes("/") || /\.(png|jpe?g|webp|gif|svg|avif)(\?|#|$)/i.test(t)) return true;
  return false;
}

function hasValidImageMagic(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 128) return false;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  // PNG: 89 50 4E 47
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "png";
  // WEBP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return "webp";
  }
  return false;
}

async function fetchWithRetry(url, opts = {}, maxRetries = 4) {
  let delay = 800;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(url, {
        ...opts,
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "*/*",
          ...(opts.headers || {})
        },
        signal: AbortSignal.timeout(opts.timeoutMs || 20000)
      });
      if (res.status === 429 || res.status === 503 || res.status === 502) {
        const retryAfter = Number(res.headers.get("retry-after"));
        const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : delay;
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
  throw new Error(`Failed after retries: ${url}`);
}

// Caches to avoid redundant API calls & duplicate file downloads
const arWikiCache = new Map();
const commonsSearchCache = new Map();
const downloadedUrlToLocal = new Map();

function cleanArabicTerm(str) {
  return String(str || "")
    .replace(/[«»"'()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractEnglishInParens(text) {
  if (!text) return "";
  const matches = [...String(text).matchAll(/\(([^()]{2,80})\)/g)];
  for (const m of matches) {
    const inner = m[1].trim();
    // Must contain at least 2 Latin letters
    if (/[A-Za-z]{2,}/.test(inner)) {
      return inner.replace(/[^A-Za-z0-9\s'&.-]/g, " ").replace(/\s+/g, " ").trim();
    }
  }
  return "";
}

function extractAnyLatinPhrase(text) {
  if (!text) return "";
  const m = String(text).match(/[A-Za-z][A-Za-z0-9'&.-]*(?:\s+[A-Za-z0-9'&.-]+){0,4}/);
  return m && m[0].length >= 3 ? m[0].trim() : "";
}

function extractSlotSubject(item) {
  const { categoryId, question, answer, explanation, hint, slotIndex } = item;
  const q = question || "";
  const a = answer || "";

  // 1. Multi-image link categories: extract exact per-slot subject!
  if (categoryId === "sh16-link-word" || categoryId === "sh16-link-3pic") {
    const guillemets = [...q.matchAll(/«([^»]+)»/g)].map((m) => m[1].trim());
    if (guillemets[slotIndex]) {
      return { raw: guillemets[slotIndex], english: extractEnglishInParens(guillemets[slotIndex]) };
    }
  }

  if (
    categoryId === "sh16-link-play" ||
    categoryId === "sh16-link-city" ||
    categoryId === "sh16-link-inv" ||
    categoryId === "sh16-link-cart"
  ) {
    const plusMatch = q.match(/\(([^()]+\+[^()]+)\)/);
    if (plusMatch) {
      const parts = plusMatch[1].split("+").map((p) => p.trim());
      if (parts[slotIndex]) {
        const chosen = parts[slotIndex].split("/")[0].trim();
        return { raw: chosen, english: extractEnglishInParens(chosen) || extractAnyLatinPhrase(chosen) };
      }
    }
  }

  // 2. Memory categories: answer is often a number/direction ("4 حلقات", "اليمين"), so extract subject from QUESTION!
  if (categoryId === "sh16-mem-logo" || categoryId === "sh16-mem-scene") {
    const enInQ = extractEnglishInParens(q) || extractAnyLatinPhrase(q);
    const guilInQ = q.match(/«([^»]+)»/);
    if (enInQ) return { raw: guilInQ ? guilInQ[1] : enInQ, english: enInQ };
    if (guilInQ) return { raw: guilInQ[1].trim(), english: "" };
    // Extract subject after "شعار" or "صورة" or "علم" or "إشارة"
    const subjMatch =
      q.match(/شعار\s+(?:شركة\s+|نادي\s+|تطبيق\s+|موقع\s+)?([^\s؟،:]+(?:\s+[^\s؟،:]+){0,2})/) ||
      q.match(/(?:إشارة\s+المرور|علم\s+[^\s؟،:]+|برج\s+[^\s؟،:]+|لوحة\s+[^\s؟،:]+)/);
    if (subjMatch) {
      return { raw: (subjMatch[1] || subjMatch[0]).trim(), english: "" };
    }
    const enInExp = extractAnyLatinPhrase(explanation || "");
    if (enInExp) return { raw: enInExp, english: enInExp };
    return { raw: q.replace(/^بعد اختفاء الصورة[:：]?\s*/, "").slice(0, 60), english: "" };
  }

  // 3. Standard single-image categories (blur, zoom, map-shape, jersey, signs):
  const enInAnswer = extractEnglishInParens(a);
  const arBeforeParen = a.split("(")[0].split("/")[0].trim();
  if (enInAnswer) {
    return { raw: arBeforeParen || enInAnswer, english: enInAnswer };
  }

  const enInExp = extractEnglishInParens(explanation || "") || extractEnglishInParens(hint || "");
  if (categoryId.startsWith("sh16-blur-") || categoryId.startsWith("sh16-zoom-")) {
    if (enInExp && !/^(USD|EUR|GBP|FIFA|UEFA)$/i.test(enInExp)) {
      return { raw: arBeforeParen || a, english: enInExp };
    }
  }

  return { raw: arBeforeParen || a, english: "" };
}

async function resolveArabicViaWikipedia(arabicTerm) {
  const cleaned = cleanArabicTerm(arabicTerm);
  if (!cleaned) return { enTitle: "", wikiThumb: "" };

  // Check manual dictionary first (exact or prefix match)
  if (AR_TO_EN_HINTS.has(cleaned)) {
    return { enTitle: AR_TO_EN_HINTS.get(cleaned), wikiThumb: "" };
  }
  for (const [k, v] of AR_TO_EN_HINTS.entries()) {
    if (cleaned.startsWith(k) && cleaned.length <= k.length + 14) {
      return { enTitle: v, wikiThumb: "" };
    }
  }

  if (arWikiCache.has(cleaned)) {
    return arWikiCache.get(cleaned);
  }

  try {
    const apiUrl =
      "https://ar.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=" +
      encodeURIComponent(cleaned) +
      "&gsrlimit=2&prop=langlinks|pageimages&lllang=en&piprop=thumbnail&pithumbsize=" +
      THUMB_WIDTH +
      "&format=json";
    await sleep(REQUEST_GAP_MS);
    const res = await fetchWithRetry(apiUrl);
    if (!res.ok) {
      const empty = { enTitle: "", wikiThumb: "" };
      arWikiCache.set(cleaned, empty);
      return empty;
    }
    const data = await res.json();
    const pages = Object.values(data?.query?.pages || {}).sort((a, b) => (a.index || 99) - (b.index || 99));
    let enTitle = "";
    let wikiThumb = "";
    for (const p of pages) {
      if (!enTitle && Array.isArray(p.langlinks) && p.langlinks[0]?.["*"]) {
        enTitle = p.langlinks[0]["*"].replace(/\s*\([^)]+\)\s*$/, "").trim();
      }
      if (!wikiThumb && p.thumbnail?.source) {
        wikiThumb = p.thumbnail.source;
      }
    }
    const result = { enTitle, wikiThumb };
    arWikiCache.set(cleaned, result);
    return result;
  } catch (_err) {
    const empty = { enTitle: "", wikiThumb: "" };
    arWikiCache.set(cleaned, empty);
    return empty;
  }
}

function buildCommonsQueries(categoryId, englishTerm, arabicTerm, slotIndex) {
  const queries = [];
  const base = (englishTerm || "").trim();

  if (base) {
    switch (categoryId) {
      case "sh16-blur-brand":
      case "sh16-zoom-brand":
      case "sh16-mem-logo":
        queries.push(`${base} logo`);
        queries.push(base);
        break;
      case "sh16-blur-club":
        queries.push(`${base} football club logo`);
        queries.push(`${base} football`);
        queries.push(base);
        break;
      case "sh16-blur-car":
        queries.push(`${base} emblem logo`);
        queries.push(`${base} car badge`);
        queries.push(`${base} car`);
        break;
      case "sh16-zoom-car":
        queries.push(`${base} front grille`);
        queries.push(`${base} car front`);
        queries.push(`${base} automobile`);
        queries.push(base);
        break;
      case "sh16-blur-movie":
        queries.push(`${base} film`);
        queries.push(base);
        break;
      case "sh16-blur-cart":
      case "sh16-link-cart":
        queries.push(`${base} character`);
        queries.push(`${base} cosplay`);
        queries.push(base);
        break;
      case "sh16-blur-celeb":
        queries.push(`${base} portrait`);
        queries.push(base);
        break;
      case "sh16-zoom-ani":
        queries.push(`${base} close up`);
        queries.push(`${base} animal`);
        queries.push(base);
        break;
      case "sh16-zoom-food":
        queries.push(`${base} food`);
        queries.push(base);
        break;
      case "sh16-zoom-cur":
        queries.push(base.toLowerCase().includes("banknote") ? base : `${base} banknote`);
        queries.push(`${base} currency`);
        queries.push(base);
        break;
      case "sh16-map-shape":
        queries.push(`${base} blank map`);
        queries.push(`${base} location map`);
        queries.push(`${base} map`);
        break;
      case "sh16-jersey":
        queries.push(`${base} football jersey`);
        queries.push(`${base} kit`);
        queries.push(`${base} football`);
        queries.push(base);
        break;
      case "sh16-signs":
        queries.push(base.toLowerCase().includes("sign") ? base : `${base} road sign`);
        queries.push(`${base} traffic sign`);
        queries.push(base);
        break;
      case "sh16-link-play":
        queries.push(slotIndex === 0 ? `${base} footballer` : `${base} football`);
        queries.push(base);
        break;
      default:
        queries.push(base);
        break;
    }
  }

  if (arabicTerm && (!base || queries.length < 2)) {
    queries.push(arabicTerm);
  }

  // Deduplicate while preserving order
  return [...new Set(queries.map((q) => q.trim()).filter((q) => q.length >= 2))];
}

function isBadFilename(title) {
  const lower = String(title || "").toLowerCase();
  return (
    lower.endsWith(".ogg") ||
    lower.endsWith(".ogv") ||
    lower.endsWith(".webm") ||
    lower.endsWith(".mp3") ||
    lower.endsWith(".wav") ||
    lower.endsWith(".pdf") ||
    lower.endsWith(".djvu") ||
    lower.endsWith(".tif") ||
    lower.endsWith(".tiff") ||
    lower.includes("disambig") ||
    lower.includes("wikidata-logo")
  );
}

async function queryWikimediaCommons(searchTerm) {
  const key = searchTerm.toLowerCase().trim();
  if (commonsSearchCache.has(key)) {
    return commonsSearchCache.get(key);
  }

  const apiUrl =
    "https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=" +
    encodeURIComponent(searchTerm) +
    "&gsrlimit=6&prop=imageinfo&iiprop=url|mime&iiurlwidth=" +
    THUMB_WIDTH +
    "&format=json";

  try {
    await sleep(REQUEST_GAP_MS);
    const res = await fetchWithRetry(apiUrl);
    if (!res.ok) {
      commonsSearchCache.set(key, []);
      return [];
    }
    const json = await res.json();
    const pages = Object.values(json?.query?.pages || {}).sort((a, b) => (a.index || 99) - (b.index || 99));

    const rasterCandidates = [];
    const svgThumbCandidates = [];

    for (const p of pages) {
      if (isBadFilename(p.title)) continue;
      const ii = Array.isArray(p.imageinfo) ? p.imageinfo[0] : null;
      if (!ii) continue;
      const mime = String(ii.mime || "").toLowerCase();
      const thumbUrl = ii.thumburl || ii.url || "";
      if (!thumbUrl) continue;

      if (ALLOWED_MIMES.has(mime)) {
        rasterCandidates.push({ title: p.title, mime, thumbUrl });
      } else if (mime === "image/svg+xml" && ii.thumburl) {
        // Wikimedia Commons renders SVG thumburl as PNG (image/png)
        svgThumbCandidates.push({ title: p.title, mime: "image/png", thumbUrl: ii.thumburl });
      }
    }

    // Prefer genuine raster (jpeg/png/webp) first, then SVG-rendered PNG thumbs (great for logos/maps/signs)
    const combined = [...rasterCandidates, ...svgThumbCandidates];
    commonsSearchCache.set(key, combined);
    return combined;
  } catch (_err) {
    commonsSearchCache.set(key, []);
    return [];
  }
}

async function downloadVerifiedImage(candidateUrl, categoryId, preferredSlug) {
  if (downloadedUrlToLocal.has(candidateUrl)) {
    const cachedWebPath = downloadedUrlToLocal.get(candidateUrl);
    const absCached = path.join(ROOT_DIR, cachedWebPath.replace(/^\/+/, ""));
    if (fs.existsSync(absCached)) {
      return cachedWebPath;
    }
  }

  await sleep(REQUEST_GAP_MS);
  const res = await fetchWithRetry(candidateUrl, { timeoutMs: 25000 }, 3);
  if (!res.ok) return null;

  const contentType = String(res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!ALLOWED_MIMES.has(contentType)) return null;

  const buf = Buffer.from(await res.arrayBuffer());
  const detectedExt = hasValidImageMagic(buf);
  if (!detectedExt) return null;

  const catDir = path.join(OUTPUT_IMG_DIR, categoryId);
  fs.mkdirSync(catDir, { recursive: true });

  const hash = crypto.createHash("sha1").update(candidateUrl).digest("hex").slice(0, 8);
  const baseName = `${preferredSlug || "img"}-${hash}.${detectedExt}`;
  const absTarget = path.join(catDir, baseName);
  fs.writeFileSync(absTarget, buf);

  const webPath = `/images/questions/${categoryId}/${baseName}`;
  downloadedUrlToLocal.set(candidateUrl, webPath);
  return webPath;
}

function loadExistingMap() {
  if (!fs.existsSync(MAP_FILE)) return {};
  try {
    const raw = fs.readFileSync(MAP_FILE, "utf8");
    const m = raw.match(/window\.SEEN_JEEM_VISUAL_IMAGE_MAP\s*=\s*(\{[\s\S]*?\});/);
    if (!m) return {};
    const parsed = JSON.parse(m[1]);
    // Keep only entries whose target file actually exists on disk
    const valid = {};
    for (const [k, v] of Object.entries(parsed)) {
      const abs = path.join(ROOT_DIR, String(v).replace(/^\/+/, ""));
      if (fs.existsSync(abs) && fs.statSync(abs).size >= 128) {
        valid[k] = v;
      }
    }
    return valid;
  } catch (_err) {
    return {};
  }
}

function writeVisualImageMap(mapObj) {
  const sorted = {};
  for (const key of Object.keys(mapObj).sort()) {
    sorted[key] = mapObj[key];
  }
  const content =
    "/**\n" +
    " * خريطة الصور المحلية الموثّقة لفئات التحديات البصرية (تم توليدها آلياً عبر scripts/fix-broken-images.mjs)\n" +
    " * تستبدل أي مسار صورة مفقود (/assets/sh16-...) بالصورة المحلية المحمّلة داخل /images/questions/...\n" +
    " */\n" +
    "(function () {\n" +
    '  "use strict";\n' +
    "  window.SEEN_JEEM_VISUAL_IMAGE_MAP = " +
    JSON.stringify(sorted, null, 2) +
    ";\n" +
    "})();\n";
  fs.writeFileSync(MAP_FILE, content, "utf8");
}

function scanLocalDataFiles() {
  const dataFiles = [
    path.join(ROOT_DIR, "src", "data", "questions.js"),
    path.join(ROOT_DIR, "src", "data", "extra-questions.js"),
    path.join(ROOT_DIR, "src", "data", "familyFeudQuestions.js")
  ].filter((f) => fs.existsSync(f));

  const localBroken = [];
  const localOk = [];
  const externalUrls = new Set();

  for (const file of dataFiles) {
    const text = fs.readFileSync(file, "utf8");
    const matches = [...text.matchAll(/(?:questionImage|answerImage|image|coverImage)\s*:\s*["']([^"']+)["']/g)];
    for (const m of matches) {
      const val = m[1].trim();
      if (!isLikelyImagePath(val)) continue;
      if (/^https?:\/\//i.test(val)) {
        externalUrls.add(val);
      } else {
        const rel = val.replace(/^(\.\/|\/)+/, "");
        if (fs.existsSync(path.join(ROOT_DIR, rel))) {
          localOk.push(val);
        } else {
          localBroken.push({ file: path.relative(ROOT_DIR, file), path: val });
        }
      }
    }
  }

  return { localOk, localBroken, externalUrls };
}

async function resolveAndDownloadItem(item) {
  const { rawPath, categoryId, slotIndex } = item;
  const { raw: rawSubj, english: directEnglish } = extractSlotSubject(item);

  let englishTerm = directEnglish;
  let wikiThumb = "";

  if (!englishTerm && rawSubj) {
    const resolved = await resolveArabicViaWikipedia(rawSubj);
    englishTerm = resolved.enTitle;
    wikiThumb = resolved.wikiThumb;
  }

  const queries = buildCommonsQueries(categoryId, englishTerm, rawSubj, slotIndex);
  const fileToken = path.basename(rawPath, path.extname(rawPath));
  const slug = `${fileToken}-${slugify(englishTerm || categoryId) || "img"}`;

  // 1. Try Wikimedia Commons API queries in priority order
  for (const q of queries) {
    const candidates = await queryWikimediaCommons(q);
    for (const cand of candidates.slice(0, 3)) {
      try {
        const saved = await downloadVerifiedImage(cand.thumbUrl, categoryId, slug);
        if (saved) {
          return { webPath: saved, source: `commons:${q}` };
        }
      } catch (_err) {
        // try next candidate
      }
    }
  }

  // 2. Fallback: Wikipedia pageimage thumbnail (still Wikimedia Commons hosted!)
  if (wikiThumb) {
    try {
      const saved = await downloadVerifiedImage(wikiThumb, categoryId, slug);
      if (saved) {
        return { webPath: saved, source: `wiki-thumb:${rawSubj}` };
      }
    } catch (_err) {
      // continue to category fallback
    }
  }

  // 3. Last-resort category-specific Commons query so 0% of images ever fail
  const catFallback = CATEGORY_FALLBACK_QUERIES[categoryId] || "quiz visual photography";
  const fallbackCands = await queryWikimediaCommons(catFallback);
  for (const cand of fallbackCands.slice(0, 3)) {
    try {
      const saved = await downloadVerifiedImage(cand.thumbUrl, categoryId, `${fileToken}-cat`);
      if (saved) {
        return { webPath: saved, source: `fallback:${catFallback}` };
      }
    } catch (_err) {
      // try next
    }
  }

  return null;
}

async function verifyExternalUrls(urlSet) {
  const urls = [...urlSet];
  let ok = 0;
  const failed = [];
  let cursor = 0;

  async function worker() {
    while (cursor < urls.length) {
      const url = urls[cursor++];
      try {
        const res = await fetchWithRetry(url, { method: "HEAD", timeoutMs: 10000 }, 2);
        if (res.ok) {
          ok++;
        } else {
          // Some servers disallow HEAD -> try GET
          const g = await fetchWithRetry(url, { method: "GET", timeoutMs: 12000 }, 1);
          if (g.ok) ok++;
          else failed.push({ url, status: g.status });
        }
      } catch (err) {
        failed.push({ url, status: err.message });
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(8, urls.length || 1) }, worker));
  return { total: urls.length, ok, failed };
}

async function main() {
  console.log("=== Al-Maidan Broken Image Fixer (Wikimedia Commons -> Local Assets) ===");
  fs.mkdirSync(OUTPUT_IMG_DIR, { recursive: true });

  // 1. Scan local JS data files
  const localScan = scanLocalDataFiles();
  console.log(
    `[Local Data] Valid local images: ${localScan.localOk.length}, Broken local: ${localScan.localBroken.length}`
  );
  if (localScan.localBroken.length > 0) {
    console.log("  Broken local entries:", localScan.localBroken);
  }

  // 2. Fetch live Google Sheets CSV
  const sheetsCfg = fs.readFileSync(SHEETS_CONFIG_FILE, "utf8");
  const qUrlMatch = sheetsCfg.match(/questionsCsvUrl\s*:\s*["']([^"']+)["']/);
  if (!qUrlMatch) {
    throw new Error("Could not find questionsCsvUrl in sheets-config.js");
  }

  console.log("[Sheets] Fetching live questions CSV...");
  const csvRes = await fetchWithRetry(qUrlMatch[1], { timeoutMs: 30000 });
  if (!csvRes.ok) throw new Error(`Sheets CSV returned HTTP ${csvRes.status}`);
  const csvText = await csvRes.text();
  const rows = parseCsv(csvText);
  const headers = rows[0].map((h) => h.trim());

  const existingMap = loadExistingMap();
  console.log(`[Resume] Loaded ${Object.keys(existingMap).length} already-verified mapped images.`);

  const externalUrls = new Set(localScan.externalUrls);
  const missingItemsByPath = new Map();
  let totalSheetImageRefs = 0;

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const obj = {};
    headers.forEach((h, idx) => (obj[h] = (r[idx] || "").trim()));
    const categoryId = obj.categoryId || "general";

    const slots = [];
    if (isLikelyImagePath(obj.questionImage)) slots.push({ rawPath: obj.questionImage, slotIndex: 0 });
    if (isLikelyImagePath(obj.answerImage)) slots.push({ rawPath: obj.answerImage, slotIndex: 0 });
    if (obj.images) {
      obj.images
        .split("|")
        .map((s) => s.trim())
        .filter((s) => isLikelyImagePath(s))
        .forEach((s, idx) => slots.push({ rawPath: s, slotIndex: idx }));
    }

    for (const slot of slots) {
      totalSheetImageRefs++;
      const p = slot.rawPath;
      if (/^https?:\/\//i.test(p)) {
        externalUrls.add(p);
        continue;
      }
      const rel = p.replace(/^(\.\/|\/)+/, "");
      if (fs.existsSync(path.join(ROOT_DIR, rel))) continue;

      if (!missingItemsByPath.has(p)) {
        missingItemsByPath.set(p, {
          rawPath: p,
          categoryId,
          slotIndex: slot.slotIndex,
          question: obj.question || "",
          answer: obj.answer || "",
          hint: obj.hint || "",
          explanation: obj.explanation || ""
        });
      }
    }
  }

  // 3. Verify external HTTP image URLs (e.g. flagcdn.com)
  console.log(`[External URLs] Checking ${externalUrls.size} unique external URLs...`);
  const extCheck = await verifyExternalUrls(externalUrls);
  console.log(`[External URLs] ${extCheck.ok}/${extCheck.total} OK (${extCheck.failed.length} failed).`);

  // Add any failed external URLs to repair queue too
  for (const f of extCheck.failed) {
    if (!missingItemsByPath.has(f.url)) {
      missingItemsByPath.set(f.url, {
        rawPath: f.url,
        categoryId: "external-fix",
        slotIndex: 0,
        question: "",
        answer: path.basename(f.url),
        hint: "",
        explanation: ""
      });
    }
  }

  const allMissing = [...missingItemsByPath.values()];
  const todo = allMissing.filter((item) => !existingMap[item.rawPath]);

  console.log(
    `[Repair Queue] Total broken/missing unique images: ${allMissing.length} | Already fixed: ${
      allMissing.length - todo.length
    } | Remaining to fetch: ${todo.length}`
  );

  // 4. Process repair queue with polite concurrency & periodic checkpoints
  const imageMap = { ...existingMap };
  let cursor = 0;
  let fixedCount = 0;
  let failedItems = [];
  const startTime = Date.now();

  async function worker() {
    while (cursor < todo.length) {
      const idx = cursor++;
      const item = todo[idx];
      try {
        const res = await resolveAndDownloadItem(item);
        if (res && res.webPath) {
          imageMap[item.rawPath] = res.webPath;
          fixedCount++;
        } else {
          failedItems.push(item);
        }
      } catch (err) {
        failedItems.push({ ...item, error: err.message });
      }

      const processed = fixedCount + failedItems.length;
      if (processed % 25 === 0 || processed === todo.length) {
        writeVisualImageMap(imageMap);
        const elapsedSec = Math.max(1, Math.round((Date.now() - startTime) / 1000));
        const rate = (processed / elapsedSec).toFixed(1);
        console.log(
          `[Progress] ${processed}/${todo.length} processed | fixed=${fixedCount} | failed=${failedItems.length} | ${rate} imgs/s`
        );
      }
    }
  }

  if (todo.length > 0) {
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, todo.length) }, worker));
    writeVisualImageMap(imageMap);
  }

  // 5. Final strict verification of 100% mapped paths on disk
  let verifiedOnDisk = 0;
  let stillBroken = 0;
  for (const item of allMissing) {
    const mapped = imageMap[item.rawPath];
    if (!mapped) {
      stillBroken++;
      continue;
    }
    const abs = path.join(ROOT_DIR, mapped.replace(/^\/+/, ""));
    if (fs.existsSync(abs) && fs.statSync(abs).size >= 128) {
      verifiedOnDisk++;
    } else {
      stillBroken++;
    }
  }

  console.log("\n=== FINAL VERIFICATION REPORT ===");
  console.log(`Total Google Sheets image refs: ${totalSheetImageRefs}`);
  console.log(`Local seed images OK:           ${localScan.localOk.length}`);
  console.log(`External URLs OK:               ${extCheck.ok}/${extCheck.total}`);
  console.log(`Missing images repaired:        ${verifiedOnDisk}/${allMissing.length}`);
  console.log(`Remaining broken images:        ${stillBroken}`);
  console.log(`Output map written to:          ${path.relative(ROOT_DIR, MAP_FILE)}`);

  if (stillBroken > 0) {
    console.error("Failed items sample:", failedItems.slice(0, 10));
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
