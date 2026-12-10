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

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

const DATA_DIR = path.join(ROOT_DIR, "data", "seen-jeem");
const CATEGORIES_DIR = path.join(DATA_DIR, "categories");
const MANIFEST_PATH = path.join(DATA_DIR, "manifest.json");
const DEFAULT_OUTPUT_PATH = path.join(ROOT_DIR, "src", "data", "taaleelah-seen-jeem.json");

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

  const bundle = {
    schemaVersion: Number(manifest.schemaVersion) || 3,
    gameId: manifest.gameId || "seen-jeem",
    gameName: manifest.gameName || "التحدي الثقافي",
    exportedAt: manifest.exportedAt || new Date().toISOString(),
    builtAt: new Date().toISOString(),
    exportedBy: manifest.exportedBy || "Taaleelah Master Content Studio",
    categoriesCount: orderedCategories.length,
    questionsCount: totalQuestions,
    categories: orderedCategories
  };

  if (!opts.checkOnly) {
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    const serialized = opts.pretty ? `${JSON.stringify(bundle, null, 2)}\n` : JSON.stringify(bundle);
    fs.writeFileSync(outputPath, serialized, "utf8");
  }

  const elapsedMs = Date.now() - startedAt;
  const sizeMB = !opts.checkOnly
    ? (fs.statSync(outputPath).size / (1024 * 1024)).toFixed(2)
    : "0.00";

  console.log("───────────────────────────────────────────────────────────");
  console.log(
    opts.checkOnly
      ? "✅ اكتمل فحص سلامة بنك «التحدي الثقافي» بنجاح (بدون أخطاء)!"
      : "✅ اكتمل التحقق وتجميع بنك «التحدي الثقافي» بنجاح!"
  );
  console.log(`   • عدد الفئات:          ${orderedCategories.length}`);
  console.log(`   • إجمالي الأسئلة:      ${totalQuestions.toLocaleString("en-US")}`);
  if (autoDiscoveredIds.length > 0) {
    console.log(`   • فئات جديدة أُدرجت تلقائياً (${autoDiscoveredIds.length}): ${autoDiscoveredIds.join(", ")}`);
  }
  if (!opts.checkOnly) {
    console.log(`   • الملف النهائي:       ${path.relative(ROOT_DIR, outputPath)} (${sizeMB} MB)`);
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
