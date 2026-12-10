#!/usr/bin/env node
/**
 * split-seen-jeem.mjs
 * ---------------------------------------------------------------------------
 * يفصل ملف بنك أسئلة «التحدي الثقافي» (seen-jeem) الرئيسي إلى:
 *   1) ملف JSON مستقل لكل فئة داخل: data/seen-jeem/categories/<categoryId>.json
 *   2) ملف فهرس خفيف داخل:          data/seen-jeem/manifest.json
 *
 * الاستخدام:
 *   node scripts/split-seen-jeem.mjs                        # يقرأ src/data/taaleelah-seen-jeem.json (أو يسحب النسخة الحية إذا لم يوجد بعد)
 *   node scripts/split-seen-jeem.mjs --input path/to.json   # يفصل ملف JSON محدد
 *   node scripts/split-seen-jeem.mjs --from-live            # يسحب أحدث نسخة حية كاملة من المشروع (الشيت + Firebase + الملف المحلي) ثم يفصلها
 */

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

const DEFAULT_BUNDLE_PATH = path.join(ROOT_DIR, "src", "data", "taaleelah-seen-jeem.json");
const DATA_DIR = path.join(ROOT_DIR, "data", "seen-jeem");
const CATEGORIES_DIR = path.join(DATA_DIR, "categories");
const MANIFEST_PATH = path.join(DATA_DIR, "manifest.json");

const DEFAULT_GROUPS = [
  { id: "arab-countries", label: "الدول العربية", icon: "🗺️", color: "#10b981", alwaysShow: true },
  { id: "jordan-arab", label: "الأردن والعالم العربي", icon: "🇯🇴", color: "#ef4444", alwaysShow: true },
  { id: "football", label: "كرة القدم", icon: "⚽", color: "#16a34a", alwaysShow: true },
  { id: "puzzles", label: "الألغاز وتحديات الذكاء", icon: "🧩", color: "#f59e0b", alwaysShow: true },
  { id: "visual", label: "التحديات البصرية والصور", icon: "👁️", color: "#6366f1", alwaysShow: true },
  { id: "culture-geo", label: "ثقافة وجغرافيا وتاريخ", icon: "🌍", color: "#06b6d4", alwaysShow: true },
  { id: "science-tech", label: "علوم وتقنية وطب", icon: "🔬", color: "#8b5cf6", alwaysShow: true },
  { id: "entertainment", label: "فنون وترفيه وذكريات", icon: "🎬", color: "#ec4899", alwaysShow: true },
  { id: "foreign-cinema", label: "مسلسلات وأفلام أجنبية", icon: "🍿", color: "#8b5cf6", alwaysShow: true },
  { id: "egyptian-art", label: "الفن المصري", icon: "🇪🇬", color: "#f59e0b", alwaysShow: true },
  { id: "syrian-art", label: "الفن السوري", icon: "🇸🇾", color: "#e11d48", alwaysShow: true },
  { id: "sports-life", label: "رياضة ولايف ستايل", icon: "🏅", color: "#10b981", alwaysShow: true },
  { id: "charades", label: "من غير كلام", icon: "🎭", color: "#f97316", alwaysShow: true },
  { id: "movies-series", label: "أفلام ومسلسلات", icon: "🎥", color: "#db2777", alwaysShow: false },
  { id: "jordan", label: "الأردن", icon: "🇯🇴", color: "#ef4444", alwaysShow: false },
  { id: "islamic", label: "إسلاميات", icon: "🕌", color: "#14b8a6", alwaysShow: false },
  { id: "sports", label: "رياضات أخرى", icon: "🏅", color: "#10b981", alwaysShow: false },
  { id: "lifestyle", label: "لايف ستايل", icon: "✨", color: "#f59e0b", alwaysShow: false },
  { id: "general-misc", label: "منوّعات عامة", icon: "📚", color: "#38bdf8", alwaysShow: false },
  { id: "uncategorized", label: "غير مصنّفة / أخرى", icon: "📂", color: "#94a3b8", alwaysShow: false, isFallback: true }
];

function parseArgs(argv) {
  const opts = {
    inputPath: "",
    fromLive: false,
    writeMaster: false,
    clean: false
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--from-live") {
      opts.fromLive = true;
    } else if (arg === "--write-master") {
      opts.writeMaster = true;
    } else if (arg === "--clean") {
      opts.clean = true;
    } else if (arg === "--input" && argv[i + 1]) {
      opts.inputPath = path.resolve(process.cwd(), argv[++i]);
    } else if (!arg.startsWith("-") && !opts.inputPath) {
      opts.inputPath = path.resolve(process.cwd(), arg);
    }
  }
  return opts;
}

function assertSafeFilenameId(id) {
  const str = String(id || "").trim();
  if (!str) {
    throw new Error("Category ID is empty.");
  }
  if (/[<>:"/\\|?*\x00-\x1F]/.test(str) || str === "." || str === "..") {
    throw new Error(`Unsafe category ID for filename: "${str}"`);
  }
  return str;
}

function resolveCategoryStatusFields(cat) {
  const rawStatus = typeof cat.status === "string" ? cat.status.trim().toLowerCase() : "";
  if (cat.archived === true || rawStatus === "archived") {
    return { status: "archived", isActive: false, archived: true };
  }
  if (cat.isActive === false || rawStatus === "draft") {
    return { status: "draft", isActive: false, archived: false };
  }
  return { status: "published", isActive: true, archived: false };
}

function normalizeCategoryRecord(cat) {
  const groupVal = String(cat.groupId || cat.group || "").trim();
  const statusFields = resolveCategoryStatusFields(cat);
  const { questions, ...rest } = cat;
  const out = {
    ...rest,
    id: assertSafeFilenameId(cat.id),
    ...(groupVal ? { group: rest.group || groupVal, groupId: rest.groupId || groupVal } : {}),
    status: statusFields.status,
    isActive: statusFields.isActive,
    archived: statusFields.archived,
    questions: Array.isArray(questions) ? questions : []
  };
  return out;
}

/**
 * تجميع النسخة الحية الكاملة لبنك «التحدي الثقافي» باستخدام نفس محرّك اللعبة:
 * (src/data/questions.js + Google Sheets CSV + Firebase RTDB admin overrides)
 */
async function fetchLiveCanonicalBank() {
  console.log("🌐 جاري سحب النسخة الحية الكاملة لبنك التحدي الثقافي (Google Sheets + Firebase RTDB + الملف المحلي)...");

  const sheetsCfgText = fs.readFileSync(path.join(ROOT_DIR, "sheets-config.js"), "utf8");
  const fbCfgText = fs.readFileSync(path.join(ROOT_DIR, "firebaseConfig.js"), "utf8");

  const cUrlMatch = sheetsCfgText.match(/categoriesCsvUrl:\s*"([^"]+)"/);
  const qUrlMatch = sheetsCfgText.match(/questionsCsvUrl:\s*"([^"]+)"/);
  const dbUrlMatch = fbCfgText.match(/databaseURL:\s*"([^"]+)"/);

  if (!cUrlMatch || !qUrlMatch) {
    throw new Error("تعذّر العثور على روابط categoriesCsvUrl / questionsCsvUrl في sheets-config.js");
  }
  const dbBase = dbUrlMatch ? dbUrlMatch[1].replace(/\/+$/, "") : "";

  const fetches = [
    fetch(cUrlMatch[1]).then((r) => {
      if (!r.ok) throw new Error(`Sheets categories HTTP ${r.status}`);
      return r.text();
    }),
    fetch(qUrlMatch[1]).then((r) => {
      if (!r.ok) throw new Error(`Sheets questions HTTP ${r.status}`);
      return r.text();
    })
  ];

  if (dbBase) {
    fetches.push(
      fetch(`${dbBase}/admin/categoryOverrides.json`).then((r) => (r.ok ? r.json() : {})),
      fetch(`${dbBase}/admin/questionOverrides.json`).then((r) => (r.ok ? r.json() : {}))
    );
  } else {
    fetches.push(Promise.resolve({}), Promise.resolve({}));
  }

  const [catCsv, qCsv, cOv, qOv] = await Promise.all(fetches);

  // تشغيل نفس وحدات المنصة داخل سياق vm معزول لضمان التطابق 100%
  const sandbox = {
    window: {},
    console,
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    Date,
    Math,
    JSON,
    Map,
    Set,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    Promise
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);

  const browserScripts = [
    "src/data/verifiedAssetsManifest.js",
    "src/data/questions.js",
    "src/data/extra-questions.js",
    "src/utils/categoryThemes.js",
    "src/utils/sheetSanitizer.js",
    "src/utils/categoryBrowser.js",
    "src/utils/studioGameAdapters.js"
  ];
  for (const rel of browserScripts) {
    const full = path.join(ROOT_DIR, rel);
    if (fs.existsSync(full)) {
      vm.runInContext(fs.readFileSync(full, "utf8"), sandbox, { filename: rel });
    }
  }

  const sanitizer = sandbox.window.SeenJeemSheetSanitizer;
  const themes = sandbox.window.SeenJeemCategoryThemes;
  const adapters = sandbox.window.AlMaidanStudioAdapters;

  const localSeen = new Set();
  const baseCats = sanitizer.sanitizeCategoriesTree(sandbox.window.SEEN_JEEM_DATA.categories || [], {
    allowLegacyLocalVisuals: true,
    seenQuestionIds: localSeen
  }).categories;
  const extraCats = sanitizer.sanitizeCategoriesTree(sandbox.window.SEEN_JEEM_EXTRA_CATEGORIES || [], {
    allowLegacyLocalVisuals: true,
    seenQuestionIds: localSeen
  }).categories;
  const arabShells = (themes?.ARAB_COUNTRY_SUBCATEGORIES || []).map((c) => ({
    id: c.id,
    name: c.name,
    icon: c.icon,
    color: c.accent,
    description: c.description || "",
    group: "arab-countries",
    _isArabCountryShell: true,
    isArabCountrySubcategory: true,
    questions: []
  }));

  const localKnownIds = Array.from(new Set([...baseCats.map((c) => c.id), ...extraCats.map((c) => c.id)]));
  const parsedSheets = sanitizer.sanitizeSheetsCsvToCategories(catCsv, qCsv, localKnownIds);

  // نفس خوارزمية mergeCategoriesWithSheetPriority الموجودة في src/js/app.js
  const CATEGORY_ALIAS_MAP = {
    "جغرافيا": "عواصم وجغرافيا",
    "علوم": "علوم وفضاء",
    "تاريخ": "تاريخ وحضارات",
    "تقنية": "تكنولوجيا واختراعات"
  };
  const normAr = (t) =>
    typeof t === "string"
      ? t
          .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
          .replace(/[أإآ]/g, "ا")
          .trim()
          .replace(/\s+/g, " ")
      : "";
  const NORM_ALIAS = new Map(Object.entries(CATEGORY_ALIAS_MAP).map(([k, v]) => [normAr(k), normAr(v)]));
  const normCatName = (n) => {
    if (typeof n !== "string") return "";
    const tr = n.trim().replace(/\s+/g, " ");
    const al = CATEGORY_ALIAS_MAP[tr] || tr;
    const n2 = normAr(al);
    return NORM_ALIAS.get(n2) ?? n2;
  };
  const mediaKeyOf = (q) => {
    const parts = [];
    if (q.questionImage) parts.push(String(q.questionImage).trim());
    if (q.answerImage) parts.push(String(q.answerImage).trim());
    if (Array.isArray(q.images) && q.images.length) parts.push(q.images.join("|"));
    if (q.videoId) parts.push(String(q.videoId).trim());
    if (q.audioUrl) parts.push(String(q.audioUrl).trim());
    return parts.join("::");
  };

  const byId = new Map();
  const byName = new Map();
  const idRedirect = new Map();
  const mergedCats = [];

  for (const cat of [
    ...parsedSheets.categories.filter((c) => c && !c._shellOnly),
    ...baseCats,
    ...arabShells,
    ...extraCats
  ]) {
    if (!cat || typeof cat !== "object" || typeof cat.id !== "string" || !cat.id.trim()) continue;
    const cid = cat.id.trim();
    const cname = typeof cat.name === "string" ? cat.name.trim() : "";
    if (!cname) continue;
    if (byId.has(cid)) continue;
    const nn = normCatName(cname);
    if (nn && byName.has(nn)) {
      const existing = byName.get(nn);
      if (cid !== existing.id) idRedirect.set(cid, existing.id);
      continue;
    }
    const shell = { ...cat, id: cid, name: cname, questions: [] };
    byId.set(cid, shell);
    if (nn) byName.set(nn, shell);
    mergedCats.push(shell);
  }

  const seenQ = new Set();
  const seenByCat = new Map();
  const batches = [
    { label: "sheet", list: parsedSheets.categories },
    { label: "local-0", list: baseCats },
    { label: "local-1", list: arabShells },
    { label: "local-2", list: extraCats }
  ];
  for (const { label, list } of batches) {
    for (const cat of list) {
      if (!cat || !cat.id) continue;
      const originKey = `${label}:${cat.id}`;
      for (const q of cat.questions || []) {
        if (!q || !q.id) continue;
        const qid = String(q.id).trim();
        if (!qid || seenQ.has(qid)) continue;
        const rawCid = typeof q.categoryId === "string" && q.categoryId.trim() ? q.categoryId.trim() : cat.id;
        let targetId = idRedirect.get(rawCid) ?? rawCid;
        let targetCat = byId.get(targetId);
        if (!targetCat && themes && typeof themes.resolveArabCountryId === "function") {
          const resolvedCountry = themes.resolveArabCountryId(rawCid);
          if (resolvedCountry && byId.has(resolvedCountry)) {
            targetId = resolvedCountry;
            targetCat = byId.get(resolvedCountry);
          }
        }
        if (!targetCat) continue;

        const nq = normAr(q.question);
        const na = normAr(q.answer);
        const mk = mediaKeyOf(q);
        if (!seenByCat.has(targetId)) seenByCat.set(targetId, new Map());
        const cmap = seenByCat.get(targetId);
        if (nq) {
          const entries = cmap.get(nq);
          if (entries) {
            const isDup = entries.some((e) => {
              if (mk && e.mk && mk !== e.mk) return false;
              if (e.originKey === originKey) return e.na === na;
              return true;
            });
            if (isDup) continue;
            entries.push({ originKey, na, mk });
          } else {
            cmap.set(nq, [{ originKey, na, mk }]);
          }
        }
        seenQ.add(qid);
        targetCat.questions.push({ ...q, id: qid, categoryId: targetId });
      }
    }
  }

  // ربط محوّل الاستوديو الرسمي للحصول على نفس بنية taaleelah-seen-jeem.json بالضبط
  const perQMap = new Map();
  const bucketOvMap = {};
  for (const [k, v] of Object.entries(qOv || {})) {
    if (!v || typeof v !== "object") continue;
    if (v._overrideType === "question") {
      perQMap.set(String(v.id || k).trim(), v);
    } else {
      bucketOvMap[k] = v;
    }
  }

  sandbox.window.SeenJeemHostBridge = {
    getRawOfficialCategories: () => mergedCats,
    getAllCategories: () => []
  };
  sandbox.window.AlMaidanPlatform = {
    getAdminCategoryOverridesMap: () => cOv || {},
    getAdminCategoryOverride: (cid) => (cOv && (cOv[cid] || cOv[adapters.sanitizeKey(cid)])) || null,
    getPerQuestionOverridesMap: () => perQMap,
    getAdminQuestionOverridesMap: () => qOv || {},
    getAdminQuestionOverride: (cid) => bucketOvMap[cid] || bucketOvMap[adapters.sanitizeKey(cid)] || null
  };

  const exported = adapters.buildGameExportPayload("seen-jeem");
  exported.categories = exported.categories.map(normalizeCategoryRecord);
  exported.categoriesCount = exported.categories.length;
  exported.questionsCount = exported.categories.reduce((sum, c) => sum + c.questions.length, 0);
  return {
    payload: exported,
    groups: adapters.PLATFORM_GROUPS || DEFAULT_GROUPS
  };
}

function loadBankFromFile(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`الملف غير موجود: ${filePath}`);
  }
  const raw = fs.readFileSync(filePath, "utf8");
  const parsed = JSON.parse(raw);

  if (Array.isArray(parsed)) {
    return {
      payload: {
        schemaVersion: 3,
        gameId: "seen-jeem",
        gameName: "التحدي الثقافي",
        exportedAt: new Date().toISOString(),
        exportedBy: "Taaleelah Master Content Studio",
        categories: parsed
      },
      groups: DEFAULT_GROUPS
    };
  }
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.categories)) {
    throw new Error(`صيغة الملف غير مدعومة (يجب أن يحتوي على مصفوفة categories): ${filePath}`);
  }
  return {
    payload: parsed,
    groups: Array.isArray(parsed.groups) && parsed.groups.length > 0 ? parsed.groups : DEFAULT_GROUPS
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const targetInputPath = opts.inputPath || DEFAULT_BUNDLE_PATH;

  let loaded;
  let usedLiveBootstrap = false;

  if (opts.fromLive || (!opts.inputPath && !fs.existsSync(DEFAULT_BUNDLE_PATH))) {
    loaded = await fetchLiveCanonicalBank();
    usedLiveBootstrap = true;
  } else {
    console.log(`📖 قراءة الملف الرئيسي: ${path.relative(ROOT_DIR, targetInputPath)}`);
    loaded = loadBankFromFile(targetInputPath);
  }

  const { payload, groups } = loaded;
  const categories = payload.categories.map(normalizeCategoryRecord);

  // فحص عدم تكرار categoryId قبل الكتابة
  const seenCatIds = new Set();
  const seenQuestionIds = new Set();
  let totalQuestions = 0;

  for (const cat of categories) {
    if (seenCatIds.has(cat.id)) {
      throw new Error(`❌ معرّف فئة مكرر أثناء الفصل: "${cat.id}"`);
    }
    seenCatIds.add(cat.id);

    for (const q of cat.questions) {
      if (!q || typeof q !== "object") continue;
      const qid = String(q.id || "").trim();
      if (qid) {
        if (seenQuestionIds.has(qid)) {
          throw new Error(`❌ معرّف سؤال مكرر أثناء الفصل: "${qid}" داخل الفئة "${cat.id}"`);
        }
        seenQuestionIds.add(qid);
      }
      totalQuestions++;
    }
  }

  fs.mkdirSync(CATEGORIES_DIR, { recursive: true });

  if (opts.clean) {
    for (const existing of fs.readdirSync(CATEGORIES_DIR)) {
      if (existing.endsWith(".json")) {
        fs.unlinkSync(path.join(CATEGORIES_DIR, existing));
      }
    }
  }

  const writtenFiles = new Set();
  for (const cat of categories) {
    const filename = `${cat.id}.json`;
    const outPath = path.join(CATEGORIES_DIR, filename);
    fs.writeFileSync(outPath, `${JSON.stringify(cat, null, 2)}\n`, "utf8");
    writtenFiles.add(filename);
  }

  // الحفاظ على الترتيب العام للمجموعات والفئات والبيانات الوصفية على مستوى البنك
  const manifest = {
    schemaVersion: Number(payload.schemaVersion) || 3,
    gameId: payload.gameId || "seen-jeem",
    gameName: payload.gameName || "التحدي الثقافي",
    exportedBy: payload.exportedBy || "Taaleelah Master Content Studio",
    bundlePath: "src/data/taaleelah-seen-jeem.json",
    categoriesDir: "data/seen-jeem/categories",
    groups: groups.map((g) => ({ ...g })),
    categoryOrder: categories.map((c) => c.id),
    categoriesCount: categories.length,
    questionsCount: totalQuestions,
    exportedAt: payload.exportedAt || new Date().toISOString()
  };

  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

  // إذا كان السحب من المصدر الحي أو طُلب --write-master، نحفظ نسخة الماستر الأولية في المسار المعتمد
  if (usedLiveBootstrap || opts.writeMaster) {
    const masterPayload = {
      schemaVersion: manifest.schemaVersion,
      gameId: manifest.gameId,
      gameName: manifest.gameName,
      exportedAt: manifest.exportedAt,
      exportedBy: manifest.exportedBy,
      categoriesCount: categories.length,
      questionsCount: totalQuestions,
      categories
    };
    fs.mkdirSync(path.dirname(DEFAULT_BUNDLE_PATH), { recursive: true });
    fs.writeFileSync(DEFAULT_BUNDLE_PATH, JSON.stringify(masterPayload), "utf8");
    console.log(`💾 تم حفظ الملف الرئيسي المعتمد: ${path.relative(ROOT_DIR, DEFAULT_BUNDLE_PATH)}`);
  }

  const extraFiles = fs
    .readdirSync(CATEGORIES_DIR)
    .filter((f) => f.endsWith(".json") && !writtenFiles.has(f));

  console.log("───────────────────────────────────────────────────────────");
  console.log(`✅ اكتمل فصل بنك «التحدي الثقافي» بنجاح!`);
  console.log(`   • عدد الفئات المفصولة:  ${categories.length}`);
  console.log(`   • إجمالي الأسئلة:       ${totalQuestions.toLocaleString("en-US")}`);
  console.log(`   • مجلد الفئات:          ${path.relative(ROOT_DIR, CATEGORIES_DIR)}`);
  console.log(`   • ملف الفهرس:           ${path.relative(ROOT_DIR, MANIFEST_PATH)}`);
  if (extraFiles.length > 0) {
    console.log(`   ⚠️ ملاحظة: توجد ${extraFiles.length} ملفات إضافية قديمة داخل مجلد الفئات لم تُحذف (استخدم --clean لتنظيفها).`);
  }
  console.log("───────────────────────────────────────────────────────────");
}

main().catch((err) => {
  console.error(`❌ فشل تنفيذ split-seen-jeem.mjs:`, err && err.message ? err.message : err);
  process.exit(1);
});
