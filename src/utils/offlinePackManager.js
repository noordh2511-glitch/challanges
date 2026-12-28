/**
 * وحدة إدارة «حزمة الرحلات والأوفلاين» (Offline Road-Trip Pack Downloader — Phase I4)
 * - تختار ديناميكياً 20 فئة نصية متنوعة وموثّقة من data/seen-jeem/categories-meta.json
 *   موزّعة بالتساوي عبر المجموعات التسع الرئيسية (الأردن، إسلاميات، جغرافيا وتاريخ،
 *   علوم وتكنولوجيا، كرة قدم ورياضة، دراما وسينما، ألغاز وذكاء، أكلات ومطابخ، أمثال وثقافة عامة).
 * - تخزّن الفهرس والـ 20 فئة وملفات أطوار السهرة الأوفلاين داخل Cache Storage باسم taaleelah-offline-pack-v1
 *   وتحفظ ملخص الحزمة في localStorage تحت مفتاح taaleelah_offline_pack_v1.
 */
(function (global) {
  "use strict";

  const CACHE_NAME = "taaleelah-offline-pack-v1";
  const STORAGE_KEY = "taaleelah_offline_pack_v1";
  const PACK_VERSION = "v6.0.83";
  const TARGET_CATEGORY_COUNT = 20;
  const BATCH_SIZE = 4;

  const META_REL_URL = "data/seen-jeem/categories-meta.json";
  const MANIFEST_REL_URL = "data/seen-jeem/manifest.json";
  const COMPANION_ASSETS = Object.freeze([
    { path: "src/js/olympiadMode.js", label: "أولمبياد تعليلة" },
    { path: "src/js/dailyChallengeMode.js", label: "التحدي اليومي" },
    { path: "src/data/familyFeudQuestions.js", label: "تحدي الجمهور" }
  ]);

  const BUCKET_ORDER = Object.freeze([
    "jordan",
    "islamic",
    "geo-history",
    "science-tech",
    "football-sports",
    "drama-cinema",
    "puzzles",
    "food",
    "proverbs-culture"
  ]);

  const BUCKET_LABELS = Object.freeze({
    jordan: "الأردن",
    islamic: "إسلاميات",
    "geo-history": "جغرافيا وتاريخ",
    "science-tech": "علوم وتكنولوجيا",
    "football-sports": "كرة قدم ورياضة",
    "drama-cinema": "دراما وسينما",
    puzzles: "ألغاز وذكاء",
    food: "أكلات ومطابخ",
    "proverbs-culture": "أمثال وثقافة عامة"
  });

  // Regexات تصنيف خفيفة لتوزيع الفئات بدقة عبر المجموعات التسع الرئيسية
  const RE_FOOD = /أكل|أطباق|مطبخ|مطابخ|طعام|حلويات|قهوة|مشروبات|food|dish|sweets|coffee/i;
  const RE_JORDAN = /أردن|الأردن|عمّان|عمان|بادية|jordan|amman|badia|sh2-jo|sh8-jo|sh12-amman|sh18-jo|^jo-/i;
  const RE_GEO_HIST = /جغرافي|عواصم|تاريخ|حضار|معالم|عجائب|وطن عربي|دول|مدن|سفر|سياح|فلسطين|سعودي|خليج|مصر|شام|عراق|geo|hist|landmark|travel|arab-geo/i;
  const RE_PROVERBS_CULTURE = /أمثال|مثل|حكم|أدب|لغة|شعر|أقوال|قائل|ثقاف|عادات|أوائل|أرقام|عملات|اقتصاد|شركات|علامات|prov|arab-lit|quote|culture|first|record|cur|brand/i;
  const RE_CLASSIC_PRIORITY = /^(sh1-|sh2-|sh3-|sh6-|sh7-|sh8-|sh9-|sh10-|sh11-|sh12-|sh13-|sh18-)/i;

  let activeDownloadPromise = null;

  function toCanonicalUrl(relPath) {
    const clean = String(relPath || "").trim().replace(/^\/+/, "");
    if (!clean) return "";
    if (/^https?:\/\//i.test(clean)) return clean;
    return `./${clean}`;
  }

  function isSupported() {
    try {
      return (
        typeof global !== "undefined" &&
        typeof global.caches !== "undefined" &&
        global.caches !== null &&
        typeof global.caches.open === "function" &&
        typeof global.fetch === "function" &&
        typeof global.localStorage !== "undefined"
      );
    } catch (_err) {
      return false;
    }
  }

  function isOnlineNow() {
    try {
      if (typeof navigator === "undefined" || typeof navigator.onLine !== "boolean") {
        return true;
      }
      return navigator.onLine !== false;
    } catch (_err) {
      return true;
    }
  }

  function isEligibleTextCategory(cat) {
    if (!cat || typeof cat !== "object") return false;
    const id = String(cat.id || "").trim();
    if (!id) return false;
    if (cat.isActive === false || cat.archived === true) return false;
    if (cat.status && String(cat.status).toLowerCase() !== "published") return false;
    if (cat.hasVisual === true) return false;

    const group = String(cat.groupId || cat.group || "").trim().toLowerCase();
    if (group === "charades" || group === "visual") return false;
    if (/^mgk-/i.test(id)) return false;

    if (Array.isArray(cat.contentTypes) && cat.contentTypes.length > 0) {
      const normalizedTypes = cat.contentTypes.map((t) => String(t || "").trim().toLowerCase());
      const hasMedia = normalizedTypes.some(
        (t) => t === "image" || t === "audio" || t === "video" || t === "visual"
      );
      if (hasMedia) return false;
      if (!normalizedTypes.includes("text")) return false;
    }

    const qCount = Number(cat.questionCount) || 0;
    if (qCount < 18) return false;

    return true;
  }

  function classifyCategoryBucket(cat) {
    const id = String(cat.id || "").trim();
    const name = String(cat.name || "").trim();
    const desc = String(cat.description || "").trim();
    const group = String(cat.groupId || cat.group || "").trim().toLowerCase();
    const haystack = `${id} ${name} ${desc}`;

    if (RE_FOOD.test(haystack) && group !== "puzzles") {
      return "food";
    }
    if (group === "jordan-arab" || id === "jordan" || RE_JORDAN.test(`${id} ${name}`)) {
      return "jordan";
    }
    if (group === "islamic") {
      return "islamic";
    }
    if (group === "science-tech") {
      return "science-tech";
    }
    if (group === "football" || group === "sports-life") {
      return "football-sports";
    }
    if (
      group === "movies-series" ||
      group === "foreign-cinema" ||
      group === "syrian-art" ||
      group === "egyptian-art" ||
      group === "entertainment"
    ) {
      return "drama-cinema";
    }
    if (group === "puzzles") {
      return "puzzles";
    }
    if (group === "culture-geo") {
      if (RE_PROVERBS_CULTURE.test(`${id} ${name}`) && !/جغرافي|عواصم|تاريخ|حضار|معالم|سفر/i.test(name)) {
        return "proverbs-culture";
      }
      if (RE_GEO_HIST.test(`${id} ${name}`)) {
        return "geo-history";
      }
      return "proverbs-culture";
    }
    if (group === "arab-countries") {
      return "geo-history";
    }
    return "proverbs-culture";
  }

  function scoreCategoryCandidate(cat) {
    const id = String(cat.id || "").trim();
    const qCount = Math.min(Number(cat.questionCount) || 0, 350);
    const pts = cat.pointsCounts && typeof cat.pointsCounts === "object" ? cat.pointsCounts : {};
    const c200 = Number(pts["200"]) || 0;
    const c400 = Number(pts["400"]) || 0;
    const c600 = Number(pts["600"]) || 0;
    const minTier = Math.min(c200, c400, c600);

    let score = qCount;
    // تفضيل الفئات المتوازنة عبر جميع المستويات (200 / 400 / 600)
    if (minTier >= 60) score += 90;
    else if (minTier >= 20) score += 50;
    else if (minTier >= 6) score += 20;

    // تفضيل الفئات الموثّقة الرسمية على الفئات المجتمعية غير المصنفة
    if (/^pub_jeopardy_/i.test(id)) {
      score -= 120;
    }

    // أفضلية طفيفة للفئات الأساسية الكلاسيكية الواسعة والغنية بالأسئلة
    if (RE_CLASSIC_PRIORITY.test(id) && qCount >= 240) {
      score += 45;
    }

    return score;
  }

  /**
   * اختيار 20 فئة نصية متنوعة وموثّقة ديناميكياً موزّعة بالتساوي عبر المجموعات الرئيسية التسع
   */
  function selectDiverseTextCategories(rawCategories, targetCount = TARGET_CATEGORY_COUNT) {
    const limit = Math.max(1, Math.floor(Number(targetCount) || TARGET_CATEGORY_COUNT));
    const list = Array.isArray(rawCategories) ? rawCategories : [];
    const eligible = list.filter(isEligibleTextCategory);

    if (eligible.length === 0) return [];

    const buckets = new Map();
    BUCKET_ORDER.forEach((key) => buckets.set(key, []));

    eligible.forEach((cat) => {
      const bucketKey = classifyCategoryBucket(cat);
      const arr = buckets.get(bucketKey) || buckets.get("proverbs-culture");
      arr.push({
        cat,
        bucket: bucketKey,
        score: scoreCategoryCandidate(cat)
      });
    });

    buckets.forEach((arr) => {
      arr.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        const qDiff = (Number(b.cat.questionCount) || 0) - (Number(a.cat.questionCount) || 0);
        if (qDiff !== 0) return qDiff;
        return String(a.cat.id).localeCompare(String(b.cat.id));
      });
    });

    const selected = [];
    const seenIds = new Set();
    let round = 0;

    // توزيع متساوٍ بالتناوب (Round-Robin) على جميع المجموعات التسع
    while (selected.length < limit) {
      let pickedInRound = false;
      for (const bucketKey of BUCKET_ORDER) {
        if (selected.length >= limit) break;
        const arr = buckets.get(bucketKey);
        if (!arr || round >= arr.length) continue;
        const item = arr[round];
        const cid = String(item.cat.id).trim();
        if (seenIds.has(cid)) continue;
        seenIds.add(cid);
        selected.push({
          ...item.cat,
          _offlineBucket: bucketKey
        });
        pickedInRound = true;
      }
      if (!pickedInRound) break;
      round++;
    }

    // إكمال العدد من أعلى الفئات المتبقية في حال نقص أي مجموعة
    if (selected.length < limit) {
      const remaining = eligible
        .filter((c) => !seenIds.has(String(c.id).trim()))
        .sort((a, b) => scoreCategoryCandidate(b) - scoreCategoryCandidate(a));
      for (const cat of remaining) {
        if (selected.length >= limit) break;
        const cid = String(cat.id).trim();
        seenIds.add(cid);
        selected.push({
          ...cat,
          _offlineBucket: classifyCategoryBucket(cat)
        });
      }
    }

    return selected;
  }

  function readStoredRecord() {
    try {
      if (typeof global.localStorage === "undefined") return null;
      const raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return null;
      const ids = Array.isArray(parsed.categoryIds)
        ? parsed.categoryIds.map((id) => String(id || "").trim()).filter(Boolean)
        : [];
      if (ids.length === 0) return null;
      return {
        downloadedAt: Number(parsed.downloadedAt) || 0,
        version: String(parsed.version || PACK_VERSION),
        categoryIds: Array.from(new Set(ids)),
        categoryCount: Number(parsed.categoryCount) || ids.length,
        totalQuestions: Number(parsed.totalQuestions) || 0,
        approxBytes: Number(parsed.approxBytes) || 0,
        categoryBuckets:
          parsed.categoryBuckets && typeof parsed.categoryBuckets === "object"
            ? parsed.categoryBuckets
            : {}
      };
    } catch (_err) {
      return null;
    }
  }

  function writeStoredRecord(record) {
    try {
      if (typeof global.localStorage === "undefined") return;
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
    } catch (_err) {}
  }

  function formatBytesArabic(bytes) {
    const num = Math.max(0, Number(bytes) || 0);
    if (num < 1024 * 1024) {
      const kb = Math.max(1, Math.round(num / 1024));
      return `${kb} ك.ب`;
    }
    const mb = num / (1024 * 1024);
    const formatted = mb >= 10 ? mb.toFixed(0) : mb.toFixed(1);
    return `${formatted} م.ب`;
  }

  function getStatus() {
    const supported = isSupported();
    const online = isOnlineNow();
    const record = readStoredRecord();
    if (!record) {
      return {
        ready: false,
        supported,
        online,
        downloading: Boolean(activeDownloadPromise),
        downloadedAt: null,
        version: null,
        categoryIds: [],
        categoryCount: 0,
        totalQuestions: 0,
        approxBytes: 0,
        approxSizeLabel: "0 ك.ب"
      };
    }
    return {
      ready: true,
      supported,
      online,
      downloading: Boolean(activeDownloadPromise),
      downloadedAt: record.downloadedAt,
      version: record.version,
      categoryIds: record.categoryIds.slice(),
      categoryCount: record.categoryCount,
      totalQuestions: record.totalQuestions,
      approxBytes: record.approxBytes,
      approxSizeLabel: formatBytesArabic(record.approxBytes)
    };
  }

  function getOfflineCategoryIds() {
    const record = readStoredRecord();
    return record ? record.categoryIds.slice() : [];
  }

  function isCategoryOfflineReady(catId) {
    const clean = String(catId || "").trim();
    if (!clean) return false;
    const record = readStoredRecord();
    return Boolean(record && record.categoryIds.includes(clean));
  }

  function shuffleCopy(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  /**
   * اختيار count فئة (الافتراضي 6) عشوائية ومتنوعة المجموعات من الحزمة المحفوظة لمباراة سريعة أوفلاين
   */
  function pickOfflineMatchCategories(count = 6, opts = null) {
    const target = Math.max(1, Math.floor(Number(count) || 6));
    const record = readStoredRecord();
    const savedIds =
      opts && Array.isArray(opts.overrideIds) && opts.overrideIds.length > 0
        ? opts.overrideIds.map((id) => String(id || "").trim()).filter(Boolean)
        : record
          ? record.categoryIds
          : [];

    if (savedIds.length === 0) return [];

    const excludeSet = new Set(
      opts && Array.isArray(opts.excludeIds)
        ? opts.excludeIds.map((id) => String(id || "").trim()).filter(Boolean)
        : []
    );

    const bucketMap =
      opts && opts.categoryBuckets && typeof opts.categoryBuckets === "object"
        ? opts.categoryBuckets
        : (record && record.categoryBuckets) || {};

    let pool = savedIds.filter((id) => !excludeSet.has(id));
    if (pool.length < target) {
      pool = savedIds.slice();
    }

    // تجميع حسب المجموعة لضمان تنوّع الفئات الـ 6 في كل جولة أوفلاين
    const byBucket = new Map();
    pool.forEach((id) => {
      const b = String(bucketMap[id] || "general");
      if (!byBucket.has(b)) byBucket.set(b, []);
      byBucket.get(b).push(id);
    });

    const bucketKeys = shuffleCopy(Array.from(byBucket.keys()));
    bucketKeys.forEach((k) => {
      byBucket.set(k, shuffleCopy(byBucket.get(k)));
    });

    const picked = [];
    const seen = new Set();
    let pass = 0;

    while (picked.length < Math.min(target, pool.length)) {
      let added = false;
      for (const k of bucketKeys) {
        if (picked.length >= target) break;
        const arr = byBucket.get(k);
        if (!arr || pass >= arr.length) continue;
        const id = arr[pass];
        if (seen.has(id)) continue;
        seen.add(id);
        picked.push(id);
        added = true;
      }
      if (!added) break;
      pass++;
    }

    return picked;
  }

  async function fetchAndCacheItem(cache, relPath) {
    const canonicalUrl = toCanonicalUrl(relPath);
    const response = await global.fetch(canonicalUrl, { cache: "no-store" });
    if (!response || !response.ok) {
      throw new Error(`HTTP ${response ? response.status : "ERR"}: ${relPath}`);
    }
    const buf = await response.clone().arrayBuffer();
    const bytes = buf ? buf.byteLength : 0;
    const headers = new Headers(response.headers);
    if (!headers.has("content-type")) {
      headers.set(
        "content-type",
        /\.json$/i.test(relPath) ? "application/json; charset=utf-8" : "application/javascript; charset=utf-8"
      );
    }
    const cleanResponse = new Response(buf, {
      status: response.status,
      statusText: response.statusText,
      headers
    });
    await cache.put(canonicalUrl, cleanResponse);
    return { bytes, buffer: buf };
  }

  function decodeJsonFromBuffer(buffer) {
    const decoder = new TextDecoder("utf-8");
    return JSON.parse(decoder.decode(buffer));
  }

  async function downloadPack(onProgress) {
    if (!isSupported()) {
      return {
        ok: false,
        error: "not_supported",
        message: "متصفحك الحالي لا يدعم تخزين حزمة الأوفلاين (Cache Storage)."
      };
    }
    if (!isOnlineNow()) {
      return {
        ok: false,
        error: "offline",
        message: "يلزم الاتصال بالإنترنت لتحميل حزمة الأوفلاين أول مرة."
      };
    }
    if (activeDownloadPromise) {
      return activeDownloadPromise;
    }

    const report = (loaded, total, currentLabel) => {
      if (typeof onProgress !== "function") return;
      const safeTotal = Math.max(1, total);
      const safeLoaded = Math.min(safeTotal, Math.max(0, loaded));
      const percent = Math.min(100, Math.round((safeLoaded / safeTotal) * 100));
      try {
        onProgress({
          loaded: safeLoaded,
          total: safeTotal,
          percent,
          currentLabel: String(currentLabel || "")
        });
      } catch (_cbErr) {}
    };

    activeDownloadPromise = (async () => {
      let approxBytes = 0;
      let loaded = 0;
      let total = 2 + TARGET_CATEGORY_COUNT + COMPANION_ASSETS.length;

      report(0, total, "جاري تجهيز فهرس الفئات...");

      const cache = await global.caches.open(CACHE_NAME);

      // 1) جلب وتخزين categories-meta.json و manifest.json
      const metaRes = await fetchAndCacheItem(cache, META_REL_URL);
      approxBytes += metaRes.bytes;
      loaded += 1;

      const metaJson = decodeJsonFromBuffer(metaRes.buffer);
      const rawCategories = Array.isArray(metaJson)
        ? metaJson
        : metaJson && Array.isArray(metaJson.categories)
          ? metaJson.categories
          : [];

      const selectedCategories = selectDiverseTextCategories(rawCategories, TARGET_CATEGORY_COUNT);
      if (selectedCategories.length === 0) {
        throw new Error("لم يتم العثور على فئات نصية صالحة داخل فهرس الأسئلة.");
      }

      total = 2 + selectedCategories.length + COMPANION_ASSETS.length;
      report(loaded, total, "تم تحميل فهرس الفئات");

      try {
        const manifestRes = await fetchAndCacheItem(cache, MANIFEST_REL_URL);
        approxBytes += manifestRes.bytes;
      } catch (_manifestErr) {
        // استمرار التحميل حتى لو تعذّر manifest الثانوي
      }
      loaded += 1;
      report(loaded, total, "تم تحميل بيانات النسخة");

      // 2) جلب ملفات الـ 20 فئة بالتوازي على دفعات صغيرة (4 ملفات لكل دفعة)
      const cachedCategoryIds = [];
      const categoryBuckets = {};
      let totalQuestions = 0;

      for (let i = 0; i < selectedCategories.length; i += BATCH_SIZE) {
        const batch = selectedCategories.slice(i, i + BATCH_SIZE);
        const settled = await Promise.allSettled(
          batch.map(async (cat) => {
            const relFile =
              typeof cat.file === "string" && cat.file.trim()
                ? cat.file.trim()
                : `data/seen-jeem/categories/${encodeURIComponent(cat.id)}.json`;
            const res = await fetchAndCacheItem(cache, relFile);
            let qCount = Number(cat.questionCount) || 0;
            try {
              const parsedCat = decodeJsonFromBuffer(res.buffer);
              if (parsedCat && Array.isArray(parsedCat.questions)) {
                qCount = parsedCat.questions.length;
              }
            } catch (_parseErr) {}
            return {
              id: String(cat.id).trim(),
              name: String(cat.name || cat.id),
              bucket: String(cat._offlineBucket || classifyCategoryBucket(cat)),
              bytes: res.bytes,
              qCount
            };
          })
        );

        settled.forEach((entry, idx) => {
          loaded += 1;
          const fallbackCat = batch[idx];
          if (entry.status === "fulfilled" && entry.value) {
            cachedCategoryIds.push(entry.value.id);
            categoryBuckets[entry.value.id] = entry.value.bucket;
            approxBytes += entry.value.bytes;
            totalQuestions += entry.value.qCount;
            report(loaded, total, entry.value.name);
          } else {
            report(loaded, total, (fallbackCat && fallbackCat.name) || "جاري التحميل...");
          }
        });
      }

      if (cachedCategoryIds.length < 6) {
        throw new Error("تعذّر حفظ عدد كافٍ من فئات الأسئلة — تحقق من اتصالك وحاول مجدداً.");
      }

      // 3) جلب ملفات أطوار السهرة الأوفلاين
      const companionSettled = await Promise.allSettled(
        COMPANION_ASSETS.map(async (asset) => {
          const res = await fetchAndCacheItem(cache, asset.path);
          return { label: asset.label, bytes: res.bytes };
        })
      );

      companionSettled.forEach((entry, idx) => {
        loaded += 1;
        const label =
          (entry.status === "fulfilled" && entry.value && entry.value.label) ||
          COMPANION_ASSETS[idx].label;
        if (entry.status === "fulfilled" && entry.value) {
          approxBytes += entry.value.bytes;
        }
        report(loaded, total, label);
      });

      const summary = {
        downloadedAt: Date.now(),
        version: PACK_VERSION,
        categoryIds: cachedCategoryIds,
        categoryCount: cachedCategoryIds.length,
        totalQuestions,
        approxBytes,
        categoryBuckets
      };
      writeStoredRecord(summary);

      report(total, total, "الحزمة جاهزة للعب بدون إنترنت");

      return {
        ok: true,
        summary,
        status: getStatus()
      };
    })();

    try {
      return await activeDownloadPromise;
    } catch (err) {
      return {
        ok: false,
        error: "download_failed",
        message: (err && err.message) || "تعذّر إكمال تحميل حزمة الأوفلاين."
      };
    } finally {
      activeDownloadPromise = null;
    }
  }

  async function clearPack() {
    try {
      if (typeof global.caches !== "undefined" && typeof global.caches.delete === "function") {
        await global.caches.delete(CACHE_NAME);
      }
    } catch (_cacheErr) {}
    try {
      if (typeof global.localStorage !== "undefined") {
        global.localStorage.removeItem(STORAGE_KEY);
      }
    } catch (_lsErr) {}
    return { ok: true, status: getStatus() };
  }

  /**
   * قراءة ملف JSON محفوظ داخل كاش حزمة الأوفلاين مباشرة (Fallback مضمون حتى قبل تفعيل SW)
   */
  async function readCachedJson(relPath) {
    if (!isSupported()) return null;
    const canonicalUrl = toCanonicalUrl(relPath);
    if (!canonicalUrl) return null;
    try {
      const cache = await global.caches.open(CACHE_NAME);
      const match =
        (await cache.match(canonicalUrl)) ||
        (await cache.match(canonicalUrl, { ignoreSearch: true }));
      if (!match) return null;
      return await match.json();
    } catch (_err) {
      return null;
    }
  }

  const api = Object.freeze({
    CACHE_NAME,
    STORAGE_KEY,
    PACK_VERSION,
    TARGET_CATEGORY_COUNT,
    BATCH_SIZE,
    BUCKET_ORDER,
    BUCKET_LABELS,
    isSupported,
    getStatus,
    getOfflineCategoryIds,
    isCategoryOfflineReady,
    pickOfflineMatchCategories,
    selectDiverseTextCategories,
    downloadPack,
    clearPack,
    readCachedJson,
    formatBytesArabic
  });

  if (typeof global !== "undefined") {
    global.TaaleelahOfflinePack = api;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
