#!/usr/bin/env node
/**
 * build-seen-jeem.mjs
 * ---------------------------------------------------------------------------
 * يقرأ جميع ملفات الفئات المنفصلة من: data/seen-jeem/categories/*.json
 * وفق الترتيب المحفوظ في:              data/seen-jeem/manifest.json
 * (مع إضافة أي ملف فئة جديد تلقائياً حتى لو لم يُضف يدوياً للفهرس).
 *
 * يجري فحص تحقق شامل (Validation) قبل التجميع:
 *   1) سلامة صيغة JSON في الفهرس وكل ملف فئة.
 *   2) وجود حقول الفئة الأساسية (id, name, questions).
 *   3) عدم وجود categoryId مكرر أو question.id مكرر عبر كامل البنك.
 *   4) ضبط الحالة الافتراضية لأي فئة غير محددة إلى published (isActive: true, archived: false).
 *   5) مزامنة group / groupId عند تحديد أحدهما فقط.
 *
 * ثم يدمج كل الفئات في ملف واحد نهائي: src/data/taaleelah-seen-jeem.json
 * لتقرأه اللعبة بسرعة فائقة عبر طلب واحد فقط.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

const DATA_DIR = path.join(ROOT_DIR, "data", "seen-jeem");
const CATEGORIES_DIR = path.join(DATA_DIR, "categories");
const CHUNKS_DIR = path.join(DATA_DIR, "chunks");
const MANIFEST_PATH = path.join(DATA_DIR, "manifest.json");
const CATEGORIES_META_PATH = path.join(DATA_DIR, "categories-meta.json");
const CATEGORIES_META_REL = "data/seen-jeem/categories-meta.json";
const DEFAULT_OUTPUT_PATH = path.join(ROOT_DIR, "src", "data", "taaleelah-seen-jeem.json");

// حد Cloudflare Pages للملف الواحد هو 25 MiB — نُبقي الحد الآمن عند 24 MiB ونقسّم لحزم < 12 MiB عند التجاوز
const MAX_SINGLE_BUNDLE_BYTES = 24 * 1024 * 1024;
const MAX_CHUNK_BYTES = 11.5 * 1024 * 1024;

const IMAGE_VISUAL_TYPES = new Set(["blur", "zoom", "invert", "silhouette", "memory", "multi-image", "image"]);
const VISUAL_CHECK_TYPES = new Set(["blur", "zoom", "memory", "multi-image", "spot-diff", "differences", "invert", "silhouette"]);

const CATEGORIES_COVERS_DIR = path.join(ROOT_DIR, "images", "categories");

function resolveMetaCoverUrl(catId, rawCover, { writeExtracted = false } = {}) {
  const val = typeof rawCover === "string" ? rawCover.trim() : "";
  if (!val) return "";
  if (!/^data:image\/(webp|png|jpe?g);base64,/i.test(val)) {
    return val;
  }
  const m = val.match(/^data:image\/(webp|png|jpe?g);base64,([\s\S]+)$/i);
  if (!m) return "";
  const rawExt = m[1].toLowerCase() === "jpeg" ? "jpg" : m[1].toLowerCase();
  const safeId = String(catId || "").trim().replace(/[^a-zA-Z0-9_-]/g, "_");
  if (!safeId) return "";

  // إذا وُجدت صورة webp/png/jpg محفوظة مسبقاً على القرص نستخدمها مباشرة
  for (const ext of ["webp", "png", "jpg", "jpeg"]) {
    const existingPath = path.join(CATEGORIES_COVERS_DIR, `${safeId}.${ext}`);
    if (fs.existsSync(existingPath)) {
      return `/images/categories/${safeId}.${ext}`;
    }
  }

  const targetFilename = `${safeId}.${rawExt}`;
  const targetPath = path.join(CATEGORIES_COVERS_DIR, targetFilename);
  if (writeExtracted) {
    fs.mkdirSync(CATEGORIES_COVERS_DIR, { recursive: true });
    fs.writeFileSync(targetPath, Buffer.from(m[2], "base64"));
  }
  return `/images/categories/${targetFilename}`;
}

function buildCategoryMetaEntry(cat, filename, { writeExtractedCovers = false } = {}) {
  const qs = Array.isArray(cat.questions) ? cat.questions : [];
  const pointsCounts = { "200": 0, "400": 0, "600": 0 };
  let validCount = 0;
  let hasVisual = false;
  let hasText = false;
  let hasImage = false;
  let hasDiff = false;
  let hasAudio = false;
  let all600 = qs.length > 0;

  for (let i = 0; i < qs.length; i++) {
    const q = qs[i];
    if (!q || typeof q !== "object") continue;
    if (q.disabled === true) continue;
    const hasQText =
      (typeof q.question === "string" && q.question.trim().length > 0) ||
      (typeof q.answer === "string" && q.answer.trim().length > 0);
    if (!hasQText) continue;

    validCount++;
    const ptsNum = Number(q.points);
    const pts = ptsNum === 200 || ptsNum === 400 || ptsNum === 600 ? ptsNum : 200;
    pointsCounts[String(pts)] += 1;
    if (pts !== 600) all600 = false;

    const vt = typeof q.visualType === "string" ? q.visualType.trim().toLowerCase() : "normal";
    const audioUrl = typeof q.audioUrl === "string" && q.audioUrl.trim();
    const qImg = typeof q.questionImage === "string" && q.questionImage.trim();
    const imgs = Array.isArray(q.images) && q.images.length > 0;
    const diffCount = Number(q.differencesCount) || 0;

    if (!hasVisual) {
      if (VISUAL_CHECK_TYPES.has(vt) || qImg || q.image || q.imageUrl || q.answerImage || imgs) {
        hasVisual = true;
      }
    }

    if (vt === "audio" || audioUrl) {
      hasAudio = true;
    } else if (vt === "differences" || vt === "spot-diff" || diffCount > 0) {
      hasDiff = true;
    } else if (qImg || imgs || IMAGE_VISUAL_TYPES.has(vt)) {
      hasImage = true;
    } else {
      hasText = true;
    }
  }

  const contentTypes = [];
  if (hasText) contentTypes.push("text");
  if (hasImage) contentTypes.push("image");
  if (hasDiff) contentTypes.push("diff");
  if (hasAudio) contentTypes.push("audio");
  if (contentTypes.length === 0) contentTypes.push("text");

  const { questions: _ignoredQuestions, ...restMeta } = cat;
  const relFile = `data/seen-jeem/categories/${filename || `${cat.id}.json`}`;
  const rawCover = restMeta.coverPhoto || restMeta.image || restMeta.coverImage || "";
  const resolvedCover = resolveMetaCoverUrl(cat.id, rawCover, { writeExtracted: writeExtractedCovers });

  const entry = {
    ...restMeta,
    ...(resolvedCover ? { coverPhoto: resolvedCover, image: resolvedCover } : {}),
    questionCount: validCount,
    pointsCounts,
    file: relFile,
    contentTypes,
    ...(hasVisual ? { hasVisual: true } : {}),
    ...(all600 && validCount > 0 ? { isAll600: true } : {})
  };
  if (entry.coverImage && /^data:image\//i.test(String(entry.coverImage))) {
    entry.coverImage = resolvedCover;
  }
  return entry;
}

function parseArgs(argv) {
  const opts = {
    outputPath: "",
    pretty: false,
    checkOnly: false
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--pretty") {
      opts.pretty = true;
    } else if (arg === "--check" || arg === "--validate-only") {
      opts.checkOnly = true;
    } else if ((arg === "--output" || arg === "-o") && argv[i + 1]) {
      opts.outputPath = path.resolve(process.cwd(), argv[++i]);
    }
  }
  return opts;
}

function readJsonStrict(filePath, label) {
  let raw;
  try {
    raw = fs.readFileSync(filePath, "utf8");
  } catch (err) {
    throw new Error(`تعذّر قراءة ${label} (${path.relative(ROOT_DIR, filePath)}): ${err.message}`);
  }
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new Error(`خطأ JSON في ${label} (${path.relative(ROOT_DIR, filePath)}): ${err.message}`);
  }
}

function resolveDefaultStatus(cat) {
  const rawStatus = typeof cat.status === "string" ? cat.status.trim().toLowerCase() : "";
  if (cat.archived === true || rawStatus === "archived") {
    return { status: "archived", isActive: false, archived: true };
  }
  if (cat.isActive === false || rawStatus === "draft") {
    return { status: "draft", isActive: false, archived: false };
  }
  return { status: "published", isActive: true, archived: false };
}

function main() {
  const startedAt = Date.now();
  const opts = parseArgs(process.argv.slice(2));

  if (!fs.existsSync(CATEGORIES_DIR)) {
    throw new Error(
      `مجلد الفئات غير موجود: ${path.relative(ROOT_DIR, CATEGORIES_DIR)}. شغّل أولاً: npm run questions:split`
    );
  }

  let manifest = {
    schemaVersion: 3,
    gameId: "seen-jeem",
    gameName: "التحدي الثقافي",
    exportedBy: "Taaleelah Master Content Studio",
    bundlePath: "src/data/taaleelah-seen-jeem.json",
    categoryOrder: []
  };

  if (fs.existsSync(MANIFEST_PATH)) {
    const parsedManifest = readJsonStrict(MANIFEST_PATH, "ملف الفهرس manifest.json");
    if (!parsedManifest || typeof parsedManifest !== "object" || Array.isArray(parsedManifest)) {
      throw new Error("بنية data/seen-jeem/manifest.json غير صالحة (يجب أن يكون كائن JSON).");
    }
    manifest = { ...manifest, ...parsedManifest };
  }

  const outputPath =
    opts.outputPath ||
    (manifest.bundlePath ? path.resolve(ROOT_DIR, manifest.bundlePath) : DEFAULT_OUTPUT_PATH);

  const files = fs
    .readdirSync(CATEGORIES_DIR)
    .filter((f) => f.toLowerCase().endsWith(".json"))
    .sort((a, b) => a.localeCompare(b, "en"));

  if (files.length === 0) {
    throw new Error(`لا توجد ملفات JSON داخل ${path.relative(ROOT_DIR, CATEGORIES_DIR)}.`);
  }

  const errors = [];
  const warnings = [];
  const loadedById = new Map();
  const seenQuestionIds = new Map(); // qid -> { catId, filename }

  for (const filename of files) {
    const fullPath = path.join(CATEGORIES_DIR, filename);
    const expectedId = filename.slice(0, -".json".length);

    let rawCat;
    try {
      rawCat = readJsonStrict(fullPath, `ملف الفئة ${filename}`);
    } catch (err) {
      errors.push(err.message);
      continue;
    }

    // دعم مرن إذا احتوى الملف على { categories: [oneCat] } بالخطأ أو كائن الفئة مباشرة
    let catObj = rawCat;
    if (
      rawCat &&
      typeof rawCat === "object" &&
      !Array.isArray(rawCat) &&
      Array.isArray(rawCat.categories) &&
      rawCat.categories.length === 1 &&
      !Array.isArray(rawCat.questions)
    ) {
      catObj = rawCat.categories[0];
    }

    if (!catObj || typeof catObj !== "object" || Array.isArray(catObj)) {
      errors.push(`[${filename}] يجب أن يحتوي ملف الفئة على كائن JSON صالح.`);
      continue;
    }

    const catId = String(catObj.id || "").trim();
    const catName = String(catObj.name || "").trim();

    if (!catId) {
      errors.push(`[${filename}] حقل "id" مفقود أو فارغ.`);
      continue;
    }
    if (!catName) {
      errors.push(`[${filename}] حقل "name" مفقود أو فارغ للفئة "${catId}".`);
      continue;
    }
    if (!Array.isArray(catObj.questions)) {
      errors.push(`[${filename}] حقل "questions" يجب أن يكون مصفوفة للفئة "${catId}".`);
      continue;
    }

    if (catId !== expectedId) {
      warnings.push(`[${filename}] اسم الملف لا يطابق category.id ("${catId}"). يُفضّل تسميته "${catId}.json".`);
    }

    if (loadedById.has(catId)) {
      const prev = loadedById.get(catId);
      errors.push(`❌ تكرار categoryId "${catId}" بين الملفين: "${prev.filename}" و "${filename}".`);
      continue;
    }

    // التحقق من الأسئلة داخل الفئة وعدم تكرار question.id عالمياً
    const validatedQuestions = [];
    for (let i = 0; i < catObj.questions.length; i++) {
      const q = catObj.questions[i];
      if (!q || typeof q !== "object" || Array.isArray(q)) {
        errors.push(`[${filename}] السؤال رقم #${i + 1} ليس كائناً صالحاً.`);
        continue;
      }
      const qid = String(q.id || "").trim();
      if (!qid) {
        errors.push(`[${filename}] السؤال رقم #${i + 1} يفتقد حقل "id".`);
        continue;
      }
      if (seenQuestionIds.has(qid)) {
        const dup = seenQuestionIds.get(qid);
        errors.push(
          `❌ تكرار question.id "${qid}" في "${filename}" (موجود مسبقاً في "${dup.filename}" / فئة "${dup.catId}").`
        );
        continue;
      }
      seenQuestionIds.set(qid, { catId, filename });

      const qText = String(q.question || "").trim();
      const aText = String(q.answer || "").trim();
      if (!qText || !aText) {
        errors.push(`[${filename}] السؤال "${qid}" يفتقد نص السؤال أو الإجابة.`);
        continue;
      }

      validatedQuestions.push(q);
    }

    // ضبط الحالة الافتراضية لأي فئة غير محددة إلى published + مزامنة group / groupId
    const statusFields = resolveDefaultStatus(catObj);
    const groupVal = String(catObj.groupId || catObj.group || "").trim();
    const { questions: _ignoredQs, ...catMeta } = catObj;

    const normalizedCat = {
      ...catMeta,
      id: catId,
      name: catName,
      ...(groupVal ? { group: catMeta.group || groupVal, groupId: catMeta.groupId || groupVal } : {}),
      status: statusFields.status,
      isActive: statusFields.isActive,
      archived: statusFields.archived,
      questions: validatedQuestions
    };

    loadedById.set(catId, { filename, category: normalizedCat });
  }

  if (errors.length > 0) {
    console.error(`\n❌ فشل التحقق من ملفات بنك الأسئلة (${errors.length} خطأ):`);
    errors.slice(0, 40).forEach((e) => console.error(`   • ${e}`));
    if (errors.length > 40) {
      console.error(`   ... و ${errors.length - 40} أخطاء إضافية.`);
    }
    process.exit(1);
  }

  // ترتيب الفئات وفق manifest.json ثم إضافة أي فئة جديدة غير مدرجة في الفهرس تلقائياً
  const orderedCategories = [];
  const placedIds = new Set();
  const manifestOrder = Array.isArray(manifest.categoryOrder) ? manifest.categoryOrder : [];
  const autoDiscoveredIds = [];

  for (const rawId of manifestOrder) {
    const cid = String(rawId || "").trim();
    if (!cid || placedIds.has(cid)) continue;
    const entry = loadedById.get(cid);
    if (!entry) {
      warnings.push(`الفئة "${cid}" مدرجة في manifest.json لكن ملفها غير موجود داخل data/seen-jeem/categories/.`);
      continue;
    }
    orderedCategories.push(entry.category);
    placedIds.add(cid);
  }

  // إضافة أي ملف فئة جديد تلقائياً بترتيب أبجدي ثابت
  const remainingIds = Array.from(loadedById.keys())
    .filter((cid) => !placedIds.has(cid))
    .sort((a, b) => a.localeCompare(b, "en"));

  for (const cid of remainingIds) {
    orderedCategories.push(loadedById.get(cid).category);
    placedIds.add(cid);
    autoDiscoveredIds.push(cid);
  }

  const totalQuestions = orderedCategories.reduce((sum, c) => sum + c.questions.length, 0);
  const builtAt = new Date().toISOString();
  const contentHash = crypto
    .createHash("sha256")
    .update(JSON.stringify(orderedCategories))
    .digest("hex")
    .slice(0, 16);
  const bankContentVersion = `${Number(manifest.schemaVersion) || 3}.${orderedCategories.length}.${totalQuestions}.${contentHash}`;

  const bundle = {
    schemaVersion: Number(manifest.schemaVersion) || 3,
    version: bankContentVersion,
    contentHash,
    gameId: manifest.gameId || "seen-jeem",
    gameName: manifest.gameName || "التحدي الثقافي",
    exportedAt: manifest.exportedAt || builtAt,
    builtAt,
    exportedBy: manifest.exportedBy || "Taaleelah Master Content Studio",
    categoriesCount: orderedCategories.length,
    questionsCount: totalQuestions,
    categories: orderedCategories
  };

  const serializedBundle = opts.pretty ? `${JSON.stringify(bundle, null, 2)}\n` : JSON.stringify(bundle);
  const bundleBytes = Buffer.byteLength(serializedBundle, "utf8");
  const shouldChunk = bundleBytes > MAX_SINGLE_BUNDLE_BYTES;

  // توليد فهرس الفئات الخفيف (categories-meta.json) بدون مصفوفة questions
  const categoriesMetaEntries = orderedCategories.map((cat) => {
    const entry = loadedById.get(cat.id);
    return buildCategoryMetaEntry(cat, entry ? entry.filename : `${cat.id}.json`, {
      writeExtractedCovers: !opts.checkOnly
    });
  });
  const categoriesMetaPayload = {
    schemaVersion: bundle.schemaVersion,
    version: bankContentVersion,
    contentHash,
    gameId: bundle.gameId,
    gameName: bundle.gameName,
    builtAt,
    categoriesCount: categoriesMetaEntries.length,
    questionsCount: totalQuestions,
    categories: categoriesMetaEntries
  };
  const serializedMeta = opts.pretty
    ? `${JSON.stringify(categoriesMetaPayload, null, 2)}\n`
    : JSON.stringify(categoriesMetaPayload);
  const metaBytes = Buffer.byteLength(serializedMeta, "utf8");

  let writtenChunksInfo = [];

  if (!opts.checkOnly) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(CATEGORIES_META_PATH, serializedMeta, "utf8");

    if (!shouldChunk) {
      fs.mkdirSync(path.dirname(outputPath), { recursive: true });
      fs.writeFileSync(outputPath, serializedBundle, "utf8");

      // تنظيف أي حزم قديمة غير مستخدمة
      if (fs.existsSync(CHUNKS_DIR)) {
        for (const f of fs.readdirSync(CHUNKS_DIR)) {
          if (f.endsWith(".json")) {
            fs.unlinkSync(path.join(CHUNKS_DIR, f));
          }
        }
      }

      const nextManifest = {
        ...manifest,
        version: bankContentVersion,
        contentHash,
        metaFile: CATEGORIES_META_REL,
        bundlePath: path.relative(ROOT_DIR, outputPath).replace(/\\/g, "/"),
        categoryOrder: orderedCategories.map((c) => c.id),
        categoriesCount: orderedCategories.length,
        questionsCount: totalQuestions,
        builtAt
      };
      delete nextManifest.chunks;
      delete nextManifest.chunksDir;
      fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(nextManifest, null, 2)}\n`, "utf8");
    } else {
      // تقسيم الفئات إلى حزم مضغوطة (< 12 MiB لكل حزمة) لضمان التوافق التام مع حد Cloudflare Pages (25 MiB)
      fs.mkdirSync(CHUNKS_DIR, { recursive: true });

      const chunkGroups = [];
      let currentGroup = [];
      let currentBytes = 256; // هامش لرأس الكائن JSON لكل حزمة

      for (const cat of orderedCategories) {
        const catStr = JSON.stringify(cat);
        const catBytes = Buffer.byteLength(catStr, "utf8") + 1;
        if (currentGroup.length > 0 && currentBytes + catBytes > MAX_CHUNK_BYTES) {
          chunkGroups.push(currentGroup);
          currentGroup = [];
          currentBytes = 256;
        }
        currentGroup.push(cat);
        currentBytes += catBytes;
      }
      if (currentGroup.length > 0) {
        chunkGroups.push(currentGroup);
      }

      const writtenChunkFilenames = new Set();
      const manifestChunks = [];

      for (let idx = 0; idx < chunkGroups.length; idx++) {
        const groupCats = chunkGroups[idx];
        const chunkNum = String(idx + 1).padStart(2, "0");
        const chunkFilename = `chunk-${chunkNum}.json`;
        const chunkFullPath = path.join(CHUNKS_DIR, chunkFilename);
        const chunkRelPath = `data/seen-jeem/chunks/${chunkFilename}`;
        const chunkQCount = groupCats.reduce((sum, c) => sum + c.questions.length, 0);

        const chunkPayload = {
          schemaVersion: bundle.schemaVersion,
          version: bankContentVersion,
          contentHash,
          gameId: bundle.gameId,
          gameName: bundle.gameName,
          builtAt,
          chunkIndex: idx + 1,
          chunksTotal: chunkGroups.length,
          categoriesCount: groupCats.length,
          questionsCount: chunkQCount,
          categories: groupCats
        };

        const chunkSerialized = JSON.stringify(chunkPayload);
        const chunkSizeBytes = Buffer.byteLength(chunkSerialized, "utf8");
        if (chunkSizeBytes >= 12 * 1024 * 1024) {
          throw new Error(
            `❌ تجاوزت الحزمة ${chunkFilename} حد 12 MiB (${(chunkSizeBytes / (1024 * 1024)).toFixed(2)} MiB).`
          );
        }

        fs.writeFileSync(chunkFullPath, chunkSerialized, "utf8");
        writtenChunkFilenames.add(chunkFilename);
        manifestChunks.push(chunkRelPath);
        writtenChunksInfo.push({
          relPath: chunkRelPath,
          sizeMiB: (chunkSizeBytes / (1024 * 1024)).toFixed(2),
          categoriesCount: groupCats.length,
          questionsCount: chunkQCount
        });
      }

      // حذف أي حزم قديمة فائضة من بناء سابق
      for (const existing of fs.readdirSync(CHUNKS_DIR)) {
        if (existing.endsWith(".json") && !writtenChunkFilenames.has(existing)) {
          fs.unlinkSync(path.join(CHUNKS_DIR, existing));
        }
      }

      // تحديث manifest.json بقائمة الحزم وإصدار المحتوى التلقائي (version + contentHash + metaFile)
      const nextManifest = {
        ...manifest,
        version: bankContentVersion,
        contentHash,
        metaFile: CATEGORIES_META_REL,
        bundlePath: "",
        chunksDir: "data/seen-jeem/chunks",
        chunks: manifestChunks,
        categoryOrder: orderedCategories.map((c) => c.id),
        categoriesCount: orderedCategories.length,
        questionsCount: totalQuestions,
        builtAt
      };
      fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(nextManifest, null, 2)}\n`, "utf8");

      // حذف الملف الموحّد الضخم حتى لا يفشل نشر Cloudflare Pages (حد 25 MiB)
      const candidatesToDelete = new Set([outputPath, DEFAULT_OUTPUT_PATH]);
      for (const p of candidatesToDelete) {
        if (p && fs.existsSync(p)) {
          fs.unlinkSync(p);
        }
      }
    }
  } else {
    if (fs.existsSync(CATEGORIES_META_PATH)) {
      const parsedMeta = readJsonStrict(CATEGORIES_META_PATH, "فهرس الفئات الخفيف categories-meta.json");
      const metaCats = Array.isArray(parsedMeta && parsedMeta.categories) ? parsedMeta.categories : [];
      if (metaCats.length !== orderedCategories.length || parsedMeta.contentHash !== contentHash) {
        warnings.push(
          `ملف categories-meta.json (${metaCats.length} فئة) غير متطابق مع أحدث نسخة — يُنصح بتشغيل node scripts/build-seen-jeem.mjs.`
        );
      }
    }
    if (shouldChunk) {
      // في وضع الفحص فقط (--check): التحقق من عدم وجود ملف موحّد ضخم ومن سلامة الحزم إن كانت مبنية
      if (fs.existsSync(DEFAULT_OUTPUT_PATH)) {
        const staleSize = fs.statSync(DEFAULT_OUTPUT_PATH).size;
        if (staleSize > MAX_SINGLE_BUNDLE_BYTES) {
          throw new Error(
            `❌ الملف الموحّد ${path.relative(ROOT_DIR, DEFAULT_OUTPUT_PATH)} ما زال موجوداً وحجمه ${(staleSize / (1024 * 1024)).toFixed(2)} MiB (يتجاوز حد 24 MiB). شغّل npm run questions:build لتقسيمه وحذفه.`
          );
        }
      }
      if (Array.isArray(manifest.chunks) && manifest.chunks.length > 0) {
        let chunkCatsTotal = 0;
        let chunkQsTotal = 0;
        for (const relChunk of manifest.chunks) {
          const fullChunkPath = path.resolve(ROOT_DIR, relChunk);
          if (!fs.existsSync(fullChunkPath)) {
            throw new Error(`❌ الحزمة المسجلة في manifest.json غير موجودة: ${relChunk}`);
          }
          const st = fs.statSync(fullChunkPath);
          if (st.size > MAX_SINGLE_BUNDLE_BYTES) {
            throw new Error(`❌ الحزمة ${relChunk} تتجاوز 24 MiB (${(st.size / (1024 * 1024)).toFixed(2)} MiB).`);
          }
          const parsedChunk = readJsonStrict(fullChunkPath, `الحزمة ${relChunk}`);
          const cArr = Array.isArray(parsedChunk && parsedChunk.categories) ? parsedChunk.categories : [];
          chunkCatsTotal += cArr.length;
          chunkQsTotal += cArr.reduce((s, c) => s + (Array.isArray(c.questions) ? c.questions.length : 0), 0);
        }
        if (chunkCatsTotal !== orderedCategories.length || chunkQsTotal !== totalQuestions) {
          warnings.push(
            `الحزم الحالية تحتوي على ${chunkCatsTotal} فئة / ${chunkQsTotal} سؤال مقابل ${orderedCategories.length} فئة / ${totalQuestions} سؤال في categories/ — يُنصح بتشغيل npm run questions:build.`
          );
        }
      }
    }
  }

  const elapsedMs = Date.now() - startedAt;
  const bundleSizeMiB = (bundleBytes / (1024 * 1024)).toFixed(2);
  const metaSizeKiB = (metaBytes / 1024).toFixed(1);

  console.log("───────────────────────────────────────────────────────────");
  console.log(
    opts.checkOnly
      ? "✅ اكتمل فحص سلامة بنك «التحدي الثقافي» بنجاح (بدون أخطاء)!"
      : "✅ اكتمل التحقق وتجميع بنك «التحدي الثقافي» بنجاح!"
  );
  console.log(`   • عدد الفئات:          ${orderedCategories.length}`);
  console.log(`   • إجمالي الأسئلة:      ${totalQuestions.toLocaleString("en-US")}`);
  console.log(`   • إصدار البنك:         ${bankContentVersion}`);
  console.log(`   • بصمة المحتوى:        ${contentHash}`);
  if (autoDiscoveredIds.length > 0) {
    console.log(`   • فئات جديدة أُدرجت تلقائياً (${autoDiscoveredIds.length}): ${autoDiscoveredIds.join(", ")}`);
  }
  if (!opts.checkOnly) {
    console.log(`   • فهرس الفئات الخفيف:  ${CATEGORIES_META_REL} (${metaSizeKiB} KB)`);
    if (!shouldChunk) {
      console.log(`   • الملف النهائي:       ${path.relative(ROOT_DIR, outputPath)} (${bundleSizeMiB} MiB)`);
    } else {
      console.log(
        `   • وضع الحزم المقسّمة:  ${writtenChunksInfo.length} حزم داخل data/seen-jeem/chunks/ (الحجم الإجمالي ${bundleSizeMiB} MiB > 24 MiB — تم حذف الملف الموحّد الضخم)`
      );
      writtenChunksInfo.forEach((ch) => {
        console.log(
          `      - ${ch.relPath}: ${ch.sizeMiB} MiB (${ch.categoriesCount} فئة • ${ch.questionsCount.toLocaleString("en-US")} سؤال)`
        );
      });
    }
  }
  console.log(`   • زمن التنفيذ:         ${elapsedMs} ms`);
  if (warnings.length > 0) {
    console.log(`   ⚠️ تنبيهات (${warnings.length}):`);
    warnings.slice(0, 10).forEach((w) => console.log(`      - ${w}`));
  }
  console.log("───────────────────────────────────────────────────────────");
}

try {
  main();
} catch (err) {
  console.error(`❌ فشل تنفيذ build-seen-jeem.mjs:`, err && err.message ? err.message : err);
  process.exit(1);
}
