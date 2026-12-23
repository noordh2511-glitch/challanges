/**
 * خدمة المنصة الموحّدة لمنصة «تعليلة» (meedanplay.app)
 * - إدارة إعدادات الموقع والاتصال (appConfig/siteInfo) والربح/كليك (appConfig/monetization)
 * - إدارة رصيد الألعاب الخالية من الإعلانات (userCredits/{uid}/unlockedGames)
 * - طلبات الدفع عبر كليك (paymentRequests/{id})
 * - التبليغ عن المشاكل مع إرفاق صورة للبريد الإلكتروني (FormSubmit) + حفظ في (bugReports/{id})
 * - اقتراحات الفئات (categorySuggestions/{id}) وإشعارات اللاعبين اللحظية (userNotifications/{uid})
 * - عمليات لوحة تحكم الأدمن (محمية بالتحقق من بريد الأدمن المعتمد في adminConfig.js)
 */
(function () {
  "use strict";

  const FIREBASE_SDK_VER = "10.14.1";
  const CONFIG_CACHE_KEY = "al_maidan_config_cache_v1";
  const CREDITS_LOCAL_KEY = "al_maidan_unlocked_games_v1";
  const BANK_VERSION_LOCAL_KEY = "al_maidan_bank_version_v1";
  const LIVE_OVERRIDES_CACHE_KEY = "almaidan_live_overrides_cache_v1";
  const OVERRIDES_IDB_NAME = "almaidan_overrides_cache_db_v1";
  const OVERRIDES_IDB_STORE = "kv";
  const DEFAULT_SYNC_BATCH_SIZE = 75;
  const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024; // 5MB

  const DEFAULT_SITE_INFO = Object.freeze({
    email: "noor.dh2511@gmail.com",
    reportEmail: "noor.dh2511@gmail.com",
    phone: "",
    whatsapp: "",
    instagram: "https://www.instagram.com/taaleelahplay",
    twitter: "",
    tiktok: "",
    facebook: "",
    contactNote: "نسعد بتواصلك معنا لأي استفسار، ملاحظة، أو اقتراح لتطوير منصة «تعليلة»."
  });

  const DEFAULT_MONETIZATION = Object.freeze({
    cliqAlias: "MEEDANPLAY",
    cliqBank: "البنك العربي",
    cliqHolderName: "منصة تعليلة",
    adsenseClient: "ca-pub-8453095755766051",
    singleGamePrice: 0.5,
    pack5Price: 2.0,
    pack5Count: 5
  });

  const DEFAULT_SITE_SETTINGS = Object.freeze({
    maintenanceMode: false,
    maintenanceMessage: "المنصة تحت الصيانة المؤقتة لتحسين التجربة وإضافة فئات جديدة — سنعود خلال دقائق!",
    introEnabled: true,
    adsEnabled: true,
    dataVersion: 1,
    dataVersionUpdatedAt: 0,
    categoryOverrides: {}
  });

  const ROOM_COLLECTIONS = Object.freeze([
    { path: "rooms", label: "التحدي الثقافي", icon: "🎯" },
    { path: "baraRooms", label: "برا السالفة", icon: "🕵️" },
    { path: "mafiaRooms", label: "المافيا", icon: "🕶️" },
    { path: "quickRooms", label: "البرق / من غير كلام / الصوت", icon: "⚡" },
    { path: "quizRaceRooms", label: "تحدي الكل", icon: "🏁" },
    { path: "feudRooms", label: "تحدي الجمهور", icon: "🎤" }
  ]);

  function sanitizeKey(raw) {
    return (
      String(raw || "")
        .trim()
        .replace(/[.#$\[\]\/\s]+/g, "_")
        .slice(0, 48) || "default"
    );
  }

  function sanitizeOverrideKey(raw) {
    return (
      String(raw || "")
        .trim()
        .replace(/[.#$\[\]\/\s]+/g, "_")
        .slice(0, 120) || "default"
    );
  }

  function isPerQuestionOverrideEntry(entry) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return false;
    if (entry._overrideType === "question") return true;
    if (
      Array.isArray(entry.added) ||
      (entry.edited && typeof entry.edited === "object") ||
      (entry.deleted && typeof entry.deleted === "object")
    ) {
      return false;
    }
    return typeof entry.question === "string" && typeof entry.answer === "string";
  }

  function isCategoryBucketOverrideEntry(entry) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return false;
    if (isPerQuestionOverrideEntry(entry)) return false;
    return Boolean(
      Array.isArray(entry.added) ||
        (entry.edited && typeof entry.edited === "object") ||
        (entry.deleted && typeof entry.deleted === "object")
    );
  }

  function toFiniteNumberOrNull(v) {
    if (v === undefined || v === null || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  function normalizeQuestionForDiff(q, fallbackCategoryId = "") {
    const src = q && typeof q === "object" ? q : {};
    const pts = Number(src.points);
    const validPts = [200, 400, 600].includes(pts) ? pts : 200;
    const rawImages = Array.isArray(src.images)
      ? src.images.map((s) => String(s || "").trim()).filter(Boolean)
      : [];
    const rawClues = Array.isArray(src.clues)
      ? src.clues.map((s) => String(s || "").trim()).filter(Boolean).slice(0, 6)
      : src.clues && typeof src.clues === "object"
        ? Object.keys(src.clues)
            .sort((a, b) => Number(a) - Number(b))
            .map((k) => String(src.clues[k] || "").trim())
            .filter(Boolean)
            .slice(0, 6)
        : typeof src.clues === "string" && src.clues.trim()
          ? src.clues.split(/\s*\|\s*/).map((s) => s.trim()).filter(Boolean).slice(0, 6)
          : [];
    const resolvedCatId = String(src.categoryId || fallbackCategoryId || "").trim();
    let vType = String(src.visualType || "normal").trim().toLowerCase() || "normal";
    if (vType === "normal" && (rawClues.length > 0 || resolvedCatId.toLowerCase() === "fb-who-am-i-pro")) {
      vType = "who-am-i";
    }
    return {
      categoryId: resolvedCatId,
      points: vType === "who-am-i" ? 600 : validPts,
      visualType: vType,
      question: String(src.question || "").trim(),
      answer: String(src.answer || "").trim(),
      hint: String(src.hint || "").trim(),
      explanation: String(src.explanation || "").trim(),
      clues: rawClues,
      cluePenalty: toFiniteNumberOrNull(src.cluePenalty),
      disabled: src.disabled === true,
      questionImage: String(src.questionImage || "").trim(),
      answerImage: String(src.answerImage || "").trim(),
      images: rawImages,
      blurLevel: toFiniteNumberOrNull(src.blurLevel),
      differencesCount: toFiniteNumberOrNull(src.differencesCount),
      zoomLevel: toFiniteNumberOrNull(src.zoomLevel),
      zoomOrigin: String(src.zoomOrigin || "").trim(),
      memorySeconds: toFiniteNumberOrNull(src.memorySeconds),
      showPlus: src.showPlus === true,
      audioUrl: String(src.audioUrl || "").trim(),
      audioStart: toFiniteNumberOrNull(src.audioStart),
      audioEnd: toFiniteNumberOrNull(src.audioEnd),
      mediaId: String(src.mediaId || "").trim(),
      videoType: String(src.videoType || "").trim().toLowerCase(),
      videoUrl: String(src.videoUrl || "").trim(),
      videoId: String(src.videoId || "").trim(),
      videoMode: String(src.videoMode || "").trim().toLowerCase(),
      startTime: toFiniteNumberOrNull(src.startTime),
      questionEndTime: toFiniteNumberOrNull(src.questionEndTime !== undefined ? src.questionEndTime : src.stopBeforeAnswer),
      stopBeforeAnswer: toFiniteNumberOrNull(src.stopBeforeAnswer),
      endTime: toFiniteNumberOrNull(src.endTime),
      answerStartTime: toFiniteNumberOrNull(src.answerStartTime),
      answerEndTime: toFiniteNumberOrNull(src.answerEndTime),
      revealEndTime: toFiniteNumberOrNull(src.revealEndTime),
      options: Array.isArray(src.options)
        ? src.options.map((s) => String(s || "").trim()).filter(Boolean).slice(0, 6)
        : Array.isArray(src.choices)
          ? src.choices.map((s) => String(s || "").trim()).filter(Boolean).slice(0, 6)
          : []
    };
  }

  function canonicalQuestionDiffSignature(q, fallbackCategoryId = "") {
    return JSON.stringify(normalizeQuestionForDiff(q, fallbackCategoryId));
  }

  function normalizeCategoryForDiff(cat, fallbackCat = null) {
    const src = cat && typeof cat === "object" ? cat : {};
    const fb = fallbackCat && typeof fallbackCat === "object" ? fallbackCat : {};
    const rawGroup = src.groupId || src.group || src.mainCategory || "";
    const fbGroup = fb.groupId || fb.group || fb.mainCategory || "";
    const rawCover = src.coverPhoto || src.coverImage || src.image || "";
    const fbCover = fb.coverPhoto || fb.coverImage || fb.image || "";
    return {
      name: String(src.name || fb.name || src.id || src.categoryId || "").trim(),
      description: String(src.description !== undefined ? src.description : fb.description || "").trim(),
      icon: String(src.icon || fb.icon || "🎯").trim(),
      color: String(src.color || fb.color || "#06b6d4").trim().toLowerCase(),
      groupId: String(rawGroup || fbGroup || "").trim().toLowerCase(),
      coverPhoto: String(rawCover || fbCover || "").trim(),
      isActive: src.isActive !== undefined ? src.isActive !== false : fb.isActive !== false
    };
  }

  function canonicalCategoryDiffSignature(cat, fallbackCat = null) {
    return JSON.stringify(normalizeCategoryForDiff(cat, fallbackCat));
  }

  function buildFirebaseSafeQuestionPayload(q, categoryId, action, now) {
    const norm = normalizeQuestionForDiff(q, categoryId);
    const payload = {
      id: String(q.id || "").trim(),
      categoryId: norm.categoryId,
      points: norm.points,
      visualType: norm.visualType,
      question: norm.question,
      answer: norm.answer,
      hint: norm.hint,
      explanation: norm.explanation,
      questionImage: norm.questionImage,
      answerImage: norm.answerImage,
      _overrideType: "question",
      _action: action === "added" ? "added" : "updated",
      updatedAt: now
    };
    if (norm.clues.length > 0) payload.clues = norm.clues;
    if (norm.cluePenalty !== null && norm.cluePenalty > 0) payload.cluePenalty = Math.round(norm.cluePenalty);
    if (norm.disabled === true) payload.disabled = true;
    if (norm.images.length > 0) payload.images = norm.images;
    if (norm.blurLevel !== null) payload.blurLevel = norm.blurLevel;
    if (norm.differencesCount !== null) payload.differencesCount = norm.differencesCount;
    if (norm.zoomLevel !== null) payload.zoomLevel = norm.zoomLevel;
    if (norm.zoomOrigin) payload.zoomOrigin = norm.zoomOrigin;
    if (norm.memorySeconds !== null) payload.memorySeconds = norm.memorySeconds;
    if (norm.showPlus === true) payload.showPlus = true;
    if (norm.audioUrl) payload.audioUrl = norm.audioUrl;
    if (norm.audioStart !== null) payload.audioStart = norm.audioStart;
    if (norm.audioEnd !== null) payload.audioEnd = norm.audioEnd;
    if (norm.mediaId) payload.mediaId = norm.mediaId;
    if (norm.videoType) payload.videoType = norm.videoType;
    if (norm.videoUrl) payload.videoUrl = norm.videoUrl;
    if (norm.videoId) payload.videoId = norm.videoId;
    if (norm.videoMode) payload.videoMode = norm.videoMode;
    if (norm.startTime !== null) payload.startTime = norm.startTime;
    if (norm.questionEndTime !== null) payload.questionEndTime = norm.questionEndTime;
    if (norm.stopBeforeAnswer !== null) payload.stopBeforeAnswer = norm.stopBeforeAnswer;
    if (norm.endTime !== null) payload.endTime = norm.endTime;
    if (norm.answerStartTime !== null) payload.answerStartTime = norm.answerStartTime;
    if (norm.answerEndTime !== null) payload.answerEndTime = norm.answerEndTime;
    if (norm.revealEndTime !== null) payload.revealEndTime = norm.revealEndTime;
    if (Array.isArray(norm.options) && norm.options.length > 0) payload.options = norm.options;
    return payload;
  }

  /**
   * تحديد حالة الفئة بشكل موحّد وآمن:
   * - الحالة الافتراضية لأي فئة غير محددة الحالة (undefined / null / غياب الحقول) هي «published» (منشورة وظاهرة).
   * - لا تُعتبر أي فئة «archived» إلا إذا كانت مؤرشفة صراحةً (archived === true أو status === "archived").
   */
  function resolveCategoryStatus(rawObj, fallbackObj = null) {
    const src = rawObj && typeof rawObj === "object" ? rawObj : null;
    const fb = fallbackObj && typeof fallbackObj === "object" ? fallbackObj : null;

    const readExplicitStatus = (obj) => {
      if (!obj) return null;
      const st = typeof obj.status === "string" ? obj.status.trim().toLowerCase() : "";
      if (obj.archived === true || st === "archived") {
        return { status: "archived", isActive: false, archived: true };
      }
      if (obj.archived === false && obj.isActive !== false && st !== "draft") {
        return { status: "published", isActive: true, archived: false };
      }
      if (st === "published") {
        return { status: "published", isActive: true, archived: false };
      }
      if (st === "draft" || obj.isActive === false) {
        return { status: "draft", isActive: false, archived: false };
      }
      if (obj.isActive === true) {
        return { status: "published", isActive: true, archived: false };
      }
      return null;
    };

    const primary = readExplicitStatus(src);
    if (primary) return primary;
    const secondary = readExplicitStatus(fb);
    if (secondary) return secondary;
    return { status: "published", isActive: true, archived: false };
  }

  function formatFirebaseSyncError(err) {
    const code = String((err && err.code) || "").toUpperCase();
    const msg = String((err && err.message) || "");
    const combined = `${code} ${msg}`.toUpperCase();
    if (combined.includes("PERMISSION_DENIED") || combined.includes("PERMISSION-DENIED")) {
      return "❌ تم رفض الرفع من Firebase (PERMISSION_DENIED): تأكد من تسجيل الدخول بحساب الأدمن المعتمد في Google وأن قواعد database.rules.json منشورة على السيرفر. لم يتم نشر أي تعديلات للاعبين.";
    }
    if (
      combined.includes("NETWORK") ||
      combined.includes("DISCONNECTED") ||
      combined.includes("FAILED TO FETCH") ||
      combined.includes("OFFLINE") ||
      (typeof navigator !== "undefined" && navigator.onLine === false)
    ) {
      return "❌ فشل الاتصال بسيرفر Firebase بسبب انقطاع الشبكة أو الإنترنت. لم يتم نشر التعديلات للاعبين — تحقق من اتصالك وأعد المحاولة.";
    }
    return `❌ تعذّر الرفع إلى Firebase Realtime Database: ${msg || "خطأ غير متوقع"}. لم يتم الاكتفاء بالحفظ المحلي.`;
  }

  function openOverridesIdb() {
    if (typeof indexedDB === "undefined") return Promise.resolve(null);
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open(OVERRIDES_IDB_NAME, 1);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(OVERRIDES_IDB_STORE)) {
            db.createObjectStore(OVERRIDES_IDB_STORE);
          }
        };
        req.onsuccess = (e) => resolve(e.target.result);
        req.onerror = () => resolve(null);
      } catch (_err) {
        resolve(null);
      }
    });
  }

  async function idbGetOverrides(key) {
    const db = await openOverridesIdb();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(OVERRIDES_IDB_STORE, "readonly");
        const req = tx.objectStore(OVERRIDES_IDB_STORE).get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch (_err) {
        resolve(null);
      }
    });
  }

  async function idbSetOverrides(key, value) {
    const db = await openOverridesIdb();
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(OVERRIDES_IDB_STORE, "readwrite");
        tx.objectStore(OVERRIDES_IDB_STORE).put(value, key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (_err) {
        resolve(false);
      }
    });
  }

  async function idbDeleteOverrides(key) {
    const db = await openOverridesIdb();
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(OVERRIDES_IDB_STORE, "readwrite");
        tx.objectStore(OVERRIDES_IDB_STORE).delete(key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (_err) {
        resolve(false);
      }
    });
  }

  /**
   * محرك المقارنة الذكية بالفروقات (Smart Diff) بين الملف المرفوع والبنك الأساسي وتعديلات Firebase الحالية
   */
  function computeSmartBankFirebaseDiff(parsedUpload, baseCategories, serverCatOverrides, serverQOverrides) {
    const now = Date.now();
    const safeBaseCats = Array.isArray(baseCategories) ? baseCategories : [];
    const safeServerCatOv = serverCatOverrides && typeof serverCatOverrides === "object" ? serverCatOverrides : {};
    const safeServerQOv = serverQOverrides && typeof serverQOverrides === "object" ? serverQOverrides : {};

    // 1) فهرسة البنك الأساسي (Base Bank)
    const baseCatMap = new Map();
    const baseQMap = new Map();
    const existingIdsSet = new Set();

    safeBaseCats.forEach((cat) => {
      if (!cat || !cat.id) return;
      const cid = String(cat.id).trim();
      baseCatMap.set(cid, cat);
      (Array.isArray(cat.questions) ? cat.questions : []).forEach((q) => {
        if (!q || !q.id) return;
        const qid = String(q.id).trim();
        existingIdsSet.add(qid);
        baseQMap.set(qid, { ...q, id: qid, categoryId: cid });
      });
    });

    // 2) بناء الحالة الفعّالة الحالية (Base Bank + تعديلات Firebase الحالية)
    const effectiveCatMap = new Map();
    baseCatMap.forEach((cat, cid) => {
      effectiveCatMap.set(cid, normalizeCategoryForDiff(cat));
    });

    const serverCatByOrigId = new Map();
    Object.keys(safeServerCatOv).forEach((k) => {
      const ov = safeServerCatOv[k];
      if (!ov || typeof ov !== "object") return;
      if (ov.gameMode && ov.gameMode !== "jeopardy" && ov.gameMode !== "blitz") return;
      const cid = String(ov.categoryId || k).trim();
      if (!cid) return;
      serverCatByOrigId.set(cid, { key: k, data: ov });
      const base = baseCatMap.get(cid) || null;
      effectiveCatMap.set(cid, normalizeCategoryForDiff(ov, base));
    });

    const effectiveQMap = new Map();
    baseQMap.forEach((q, qid) => {
      effectiveQMap.set(qid, { ...q });
    });

    // تطبيق الطبقة القديمة (Category Buckets) في admin/questionOverrides أولاً
    const legacyEditedByQId = new Map();
    Object.keys(safeServerQOv).forEach((k) => {
      const entry = safeServerQOv[k];
      if (!isCategoryBucketOverrideEntry(entry)) return;
      if (entry.gameMode && entry.gameMode !== "jeopardy" && entry.gameMode !== "blitz") return;
      const cid = String(entry.categoryId || k).trim();
      const delMap = entry.deleted && typeof entry.deleted === "object" ? entry.deleted : {};
      const edMap = entry.edited && typeof entry.edited === "object" ? entry.edited : {};
      const addedList = Array.isArray(entry.added) ? entry.added : [];

      baseQMap.forEach((bq, qid) => {
        if (bq.categoryId !== cid) return;
        const sk = sanitizeOverrideKey(qid);
        const skShort = sanitizeKey(qid);
        if (delMap[qid] || delMap[sk] || delMap[skShort]) {
          effectiveQMap.delete(qid);
          return;
        }
        const ed = edMap[qid] || edMap[sk] || edMap[skShort];
        if (ed && typeof ed === "object") {
          const merged = { ...bq, ...ed, id: qid, categoryId: cid };
          effectiveQMap.set(qid, merged);
          legacyEditedByQId.set(qid, merged);
        }
      });

      addedList.forEach((aq, idx) => {
        if (!aq || typeof aq !== "object") return;
        const qid = String(aq.id || `ov_${cid}_${idx + 1}`).trim();
        existingIdsSet.add(qid);
        const merged = { ...aq, id: qid, categoryId: cid };
        effectiveQMap.set(qid, merged);
        legacyEditedByQId.set(qid, merged);
      });
    });

    // تطبيق طبقة السؤال المفرد (Per-Question Overrides) كأولوية عليا
    const serverPerQByOrigId = new Map();
    let existingServerPerQCount = 0;
    Object.keys(safeServerQOv).forEach((k) => {
      const entry = safeServerQOv[k];
      if (!isPerQuestionOverrideEntry(entry)) return;
      existingServerPerQCount++;
      const qid = String(entry.id || k).trim();
      if (!qid) return;
      existingIdsSet.add(qid);
      serverPerQByOrigId.set(qid, { key: k, data: entry });
      if (entry.deleted === true) {
        effectiveQMap.delete(qid);
      } else {
        const base = baseQMap.get(qid) || {};
        effectiveQMap.set(qid, { ...base, ...entry, id: qid, categoryId: String(entry.categoryId || base.categoryId || "").trim() });
      }
    });

    // 3) مقارنة الفئات المرفوعة مع الحالة الفعّالة
    const categoryUpdates = {};
    let addedCategoriesCount = 0;
    let updatedCategoriesCount = 0;
    let unchangedCategoriesCount = 0;
    const sampleCategories = [];
    const seenUploadedCatIds = new Set();

    const incomingCats = Array.isArray(parsedUpload && parsedUpload.incomingCategories)
      ? parsedUpload.incomingCategories
      : [];

    incomingCats.forEach((inCat) => {
      if (!inCat || !inCat.id) return;
      const cid = String(inCat.id).trim();
      if (!cid || seenUploadedCatIds.has(cid)) return;
      seenUploadedCatIds.add(cid);

      const baseCat = baseCatMap.get(cid) || null;
      const effCat = effectiveCatMap.get(cid) || null;
      const nextNorm = normalizeCategoryForDiff(inCat, effCat || baseCat);

      if (!baseCat && !effCat) {
        const key = sanitizeOverrideKey(cid);
        categoryUpdates[key] = {
          categoryId: cid,
          gameMode: "jeopardy",
          name: nextNorm.name.slice(0, 90),
          description: nextNorm.description.slice(0, 240),
          icon: nextNorm.icon.slice(0, 8),
          color: nextNorm.color.slice(0, 20),
          groupId: nextNorm.groupId.slice(0, 60),
          coverPhoto: nextNorm.coverPhoto,
          isActive: nextNorm.isActive,
          _isNewCategory: true,
          updatedAt: now
        };
        addedCategoriesCount++;
        if (sampleCategories.length < 10) {
          sampleCategories.push({ id: cid, name: nextNorm.name, action: "added" });
        }
      } else {
        const prevSig = JSON.stringify(effCat || normalizeCategoryForDiff(baseCat));
        const nextSig = JSON.stringify(nextNorm);
        if (prevSig === nextSig) {
          unchangedCategoriesCount++;
        } else {
          const existingServerEntry = serverCatByOrigId.get(cid);
          const key = existingServerEntry ? existingServerEntry.key : sanitizeOverrideKey(cid);
          categoryUpdates[key] = {
            categoryId: cid,
            gameMode: "jeopardy",
            name: nextNorm.name.slice(0, 90),
            description: nextNorm.description.slice(0, 240),
            icon: nextNorm.icon.slice(0, 8),
            color: nextNorm.color.slice(0, 20),
            groupId: nextNorm.groupId.slice(0, 60),
            coverPhoto: nextNorm.coverPhoto,
            isActive: nextNorm.isActive,
            updatedAt: now
          };
          updatedCategoriesCount++;
          if (sampleCategories.length < 10) {
            sampleCategories.push({ id: cid, name: nextNorm.name, action: "updated" });
          }
        }
      }
    });

    // 4) مقارنة الأسئلة المرفوعة مع الحالة الفعّالة (Base Bank + Firebase Overrides)
    const questionUpdates = {};
    let addedQuestionsCount = 0;
    let updatedQuestionsCount = 0;
    let unchangedQuestionsCount = 0;
    const sampleAdded = [];
    const sampleUpdated = [];
    const seenUploadedQIds = new Set();

    const lbs = typeof window !== "undefined" ? window.AlMaidanLocalBankStore : null;
    const sanitizedQuestions = Array.isArray(parsedUpload && parsedUpload.sanitizedQuestions)
      ? parsedUpload.sanitizedQuestions
      : [];

    sanitizedQuestions.forEach((item) => {
      if (!item || !item.question) return;
      const inQ = item.question;
      const catId = String(inQ.categoryId || "").trim();
      if (!catId) return;

      // إنشاء فئة تلقائياً إن لم تكن موجودة في البنك ولا في الفئات المرفوعة
      if (!baseCatMap.has(catId) && !effectiveCatMap.has(catId) && !seenUploadedCatIds.has(catId)) {
        seenUploadedCatIds.add(catId);
        const key = sanitizeOverrideKey(catId);
        categoryUpdates[key] = {
          categoryId: catId,
          gameMode: "jeopardy",
          name: catId.slice(0, 90),
          description: "",
          icon: "✨",
          color: "#06b6d4",
          groupId: "general-misc",
          coverPhoto: "",
          isActive: true,
          _isNewCategory: true,
          updatedAt: now
        };
        addedCategoriesCount++;
      }

      let finalId = item.hadExplicitId ? String(inQ.id || "").trim() : "";
      if (!finalId) {
        finalId =
          lbs && typeof lbs.generateUniqueQuestionId === "function"
            ? lbs.generateUniqueQuestionId(catId, inQ.points, existingIdsSet)
            : `${sanitizeOverrideKey(catId).slice(0, 18)}-${Number(inQ.points) || 200}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      }
      if (seenUploadedQIds.has(finalId)) {
        // مكرر داخل نفس الملف المرفوع
        unchangedQuestionsCount++;
        return;
      }
      seenUploadedQIds.add(finalId);
      existingIdsSet.add(finalId);

      const candidateQ = { ...inQ, id: finalId, categoryId: catId };
      const nextSig = canonicalQuestionDiffSignature(candidateQ, catId);
      const effQ = effectiveQMap.get(finalId);
      const baseQ = baseQMap.get(finalId);
      const existingServerPerQ = serverPerQByOrigId.get(finalId);

      if (!effQ && !baseQ) {
        // سؤال جديد لم يكن موجوداً مسبقاً
        const fbKey = sanitizeOverrideKey(finalId);
        questionUpdates[fbKey] = buildFirebaseSafeQuestionPayload(candidateQ, catId, "added", now);
        addedQuestionsCount++;
        if (sampleAdded.length < 10) {
          sampleAdded.push({ id: finalId, categoryId: catId, question: candidateQ.question, answer: candidateQ.answer });
        }
        return;
      }

      const currentSig = effQ ? canonicalQuestionDiffSignature(effQ, effQ.categoryId) : "";
      if (effQ && currentSig === nextSig) {
        // متطابق تماماً مع النسخة الفعّالة (البنك الأساسي أو التعديل المنشور حالياً) -> تجاهل دون رفع!
        unchangedQuestionsCount++;
        return;
      }

      // يوجد تعديل فعلي في أي حقل من حقول السؤال!
      const fbKey = existingServerPerQ ? existingServerPerQ.key : sanitizeOverrideKey(finalId);
      const baseSig = baseQ ? canonicalQuestionDiffSignature(baseQ, baseQ.categoryId) : "";
      if (baseQ && baseSig === nextSig && existingServerPerQ && !legacyEditedByQId.has(finalId)) {
        // السؤال عاد مطابقاً تماماً للبنك الأساسي -> إزالة الـ override القديم بنظافة
        questionUpdates[fbKey] = null;
      } else {
        questionUpdates[fbKey] = buildFirebaseSafeQuestionPayload(candidateQ, catId, "updated", now);
      }
      updatedQuestionsCount++;
      if (sampleUpdated.length < 10) {
        sampleUpdated.push({ id: finalId, categoryId: catId, question: candidateQ.question, answer: candidateQ.answer });
      }
    });

    // 4b) رصد وحذف الأسئلة القديمة التي أُزيلت أو تغيّر معرّفها داخل الفئات المرفوعة فعلياً فقط (دون المساس بباقي الفئات)
    let deletedQuestionsCount = 0;
    const sampleDeleted = [];
    effectiveQMap.forEach((effQ, qid) => {
      if (!effQ) return;
      const cid = String(effQ.categoryId || "").trim();
      if (!cid || !seenUploadedCatIds.has(cid)) return;
      if (seenUploadedQIds.has(qid)) return;
      const existingServerPerQ = serverPerQByOrigId.get(qid);
      const fbKey = existingServerPerQ ? existingServerPerQ.key : sanitizeOverrideKey(qid);
      questionUpdates[fbKey] = {
        id: qid,
        categoryId: cid,
        deleted: true,
        _overrideType: "question",
        _action: "deleted",
        updatedAt: now
      };
      deletedQuestionsCount++;
      if (sampleDeleted.length < 10) {
        sampleDeleted.push({
          id: qid,
          categoryId: cid,
          question: effQ.question || "",
          answer: effQ.answer || ""
        });
      }
    });

    const categoriesChangedCount = addedCategoriesCount + updatedCategoriesCount;
    const totalUploadItems = Object.keys(categoryUpdates).length + Object.keys(questionUpdates).length;

    return {
      summary: {
        addedQuestionsCount,
        updatedQuestionsCount,
        deletedQuestionsCount,
        unchangedQuestionsCount,
        addedCategoriesCount,
        updatedCategoriesCount,
        unchangedCategoriesCount,
        categoriesChangedCount,
        totalIncomingQuestions: sanitizedQuestions.length,
        totalUploadItems,
        rejectedCount: Array.isArray(parsedUpload && parsedUpload.rejectedRows) ? parsedUpload.rejectedRows.length : 0
      },
      categoryUpdates,
      questionUpdates,
      sampleAdded,
      sampleUpdated,
      sampleDeleted,
      sampleCategories,
      rejectedRows: (parsedUpload && parsedUpload.rejectedRows) || [],
      baseCategoriesCount: baseCatMap.size,
      baseQuestionsCount: baseQMap.size,
      existingServerOverridesCount: existingServerPerQCount
    };
  }

  /**
   * تصنيف انتقائي وآمن لمفاتيح admin/questionOverrides لتنظيف تعديلات «سين جيم» المدمجة فقط:
   * - يُحدَّد للحذف فقط المفتاح الذي يحقق الشرطين معاً:
   *   1) entry._overrideType === "question"
   *   2) entry.categoryId موجود ضمن قائمة فئات «سين جيم» المدمجة في data/seen-jeem/manifest.json
   *      ولا يبدأ المفتاح أو الفئة بـ bs_ أو crowd- أو mafia_، ولا يحمل gameMode من bara_salfa / family_feud / mafia.
   * - تُحفظ كافة مفاتيح الأطوار الأخرى وCategory Buckets بنسبة 100%.
   */
  function classifySeenJeemOverridesForCleanup(serverQOverrides, bundledCategoryIds) {
    const safeMap = serverQOverrides && typeof serverQOverrides === "object" ? serverQOverrides : {};
    const bundledSet = new Set(
      (Array.isArray(bundledCategoryIds) ? bundledCategoryIds : Array.from(bundledCategoryIds || []))
        .map((id) => String(id || "").trim())
        .filter((id) => id && !/^(bs_|crowd-|mafia_)/i.test(id))
    );

    const keysToDelete = [];
    const preservedKeys = [];
    const preservedBreakdown = {
      bara_salfa: 0,
      family_feud: 0,
      mafia: 0,
      other: 0
    };

    const allKeys = Object.keys(safeMap);
    for (let i = 0; i < allKeys.length; i++) {
      const key = allKeys[i];
      const safeKey = String(key || "").trim();
      const entry = safeMap[key];

      if (!entry || typeof entry !== "object") {
        preservedKeys.push(key);
        preservedBreakdown.other++;
        continue;
      }

      const mode = String(entry.gameMode || "").trim().toLowerCase();
      const cid = String(entry.categoryId || "").trim();
      const isProtectedMode = Boolean(mode) && mode !== "jeopardy" && mode !== "blitz";
      const isProtectedPrefix = /^(bs_|crowd-|mafia_)/i.test(safeKey) || /^(bs_|crowd-|mafia_)/i.test(cid);

      if (
        entry._overrideType === "question" &&
        !isProtectedMode &&
        !isProtectedPrefix &&
        cid &&
        bundledSet.has(cid)
      ) {
        keysToDelete.push(key);
      } else {
        preservedKeys.push(key);
        if (mode === "bara_salfa" || /^bs_/i.test(safeKey) || /^bs_/i.test(cid)) {
          preservedBreakdown.bara_salfa++;
        } else if (mode === "family_feud" || /^crowd-/i.test(safeKey) || /^crowd-/i.test(cid)) {
          preservedBreakdown.family_feud++;
        } else if (mode === "mafia" || /^mafia_/i.test(safeKey) || /^mafia_/i.test(cid)) {
          preservedBreakdown.mafia++;
        } else {
          preservedBreakdown.other++;
        }
      }
    }

    return {
      bundledCategoriesCount: bundledSet.size,
      totalKeysCount: allKeys.length,
      keysToDelete,
      deleteCount: keysToDelete.length,
      preservedKeysCount: preservedKeys.length,
      preservedBreakdown
    };
  }

  function makeId(prefix = "id") {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function getDefaultAdminEmail() {
    try {
      const list = window.SeenJeemAdminConfig && window.SeenJeemAdminConfig.getConfiguredAdminEmails();
      if (Array.isArray(list) && list.length > 0) return list[0];
    } catch (_err) {}
    return DEFAULT_SITE_INFO.reportEmail;
  }

  function formatJod(amount) {
    const n = Number(amount);
    if (!Number.isFinite(n) || n < 0) return "0.50";
    return n.toFixed(2);
  }

  class AlMaidanPlatformService {
    constructor() {
      this._sdk = null;
      this._app = null;
      this._auth = null;
      this._db = null;
      this._uid = null;
      this._unsubs = [];
      this._initialized = false;

      this.siteInfo = { ...DEFAULT_SITE_INFO, email: getDefaultAdminEmail(), reportEmail: getDefaultAdminEmail() };
      this.monetization = { ...DEFAULT_MONETIZATION };
      this.siteSettings = { ...DEFAULT_SITE_SETTINGS, categoryOverrides: {} };
      this.disabledQuestions = {};
      this.unlockedGames = this._loadLocalCredits();
      this.notifications = [];
      this.pendingSubmissionsCount = 0;
      this.publicCommunityCategories = [];
      this.mySubmissions = [];
      this.adminCategoryOverrides = {};
      this.adminQuestionOverrides = {};
      this.bankVersion = this._loadLocalBankVersion();
      this._hasCachedOverrides = false;
      this._initialBankVersionChecked = false;
      this._bankSyncPromise = null;
      this._bankSyncInFlight = false;
      this._isAdminUploading = false;
      this._idbHydrationPromise = null;
      this.heroPromoSlide = {
        isActive: false,
        badge: "📢 تحدي الأسبوع",
        title: "",
        subtitle: "",
        ctaText: "اكتشف الآن",
        ctaAction: "family_feud",
        ctaUrl: "",
        bgImage: ""
      };
      this.trendingCategories = [];
      this._seenNotifIds = new Set();
      this._notifInitialLoaded = false;

      this._listeners = {
        config: new Set(),
        siteSettings: new Set(),
        disabledQuestions: new Set(),
        credits: new Set(),
        notifications: new Set(),
        pendingSubmissions: new Set(),
        publicCommunityCategories: new Set(),
        mySubmissions: new Set(),
        liveOverrides: new Set(),
        bankVersion: new Set(),
        heroPromo: new Set(),
        trending: new Set()
      };

      this._loadCachedConfig();
      this._loadCachedLiveOverrides();
    }

    _loadCachedConfig() {
      try {
        const raw = localStorage.getItem(CONFIG_CACHE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (parsed && parsed.siteInfo) {
          this.siteInfo = { ...this.siteInfo, ...parsed.siteInfo };
        }
        if (parsed && parsed.monetization) {
          this.monetization = { ...this.monetization, ...parsed.monetization };
        }
        if (parsed && parsed.siteSettings && typeof parsed.siteSettings === "object") {
          this.siteSettings = this._normalizeSiteSettings(parsed.siteSettings);
        }
        if (parsed && parsed.disabledQuestions && typeof parsed.disabledQuestions === "object") {
          this.disabledQuestions = { ...parsed.disabledQuestions };
        }
      } catch (_err) {}
    }

    _saveCachedConfig() {
      try {
        localStorage.setItem(
          CONFIG_CACHE_KEY,
          JSON.stringify({
            siteInfo: this.siteInfo,
            monetization: this.monetization,
            siteSettings: this.siteSettings,
            disabledQuestions: this.disabledQuestions,
            updatedAt: Date.now()
          })
        );
      } catch (_err) {}
    }

    _normalizeSiteSettings(raw) {
      const src = raw && typeof raw === "object" ? raw : {};
      const rawOverrides = src.categoryOverrides && typeof src.categoryOverrides === "object" ? src.categoryOverrides : {};
      const cleanOverrides = {};
      Object.keys(rawOverrides).forEach((k) => {
        const v = String(rawOverrides[k] || "").trim().toLowerCase();
        if (v === "hidden" || v === "coming_soon" || v === "active") {
          cleanOverrides[k] = v;
        }
      });
      return {
        maintenanceMode: Boolean(src.maintenanceMode),
        maintenanceMessage:
          typeof src.maintenanceMessage === "string" && src.maintenanceMessage.trim()
            ? src.maintenanceMessage.trim().slice(0, 400)
            : DEFAULT_SITE_SETTINGS.maintenanceMessage,
        introEnabled: src.introEnabled !== false,
        adsEnabled: src.adsEnabled !== false,
        dataVersion: Math.max(1, Math.floor(Number(src.dataVersion) || 1)),
        dataVersionUpdatedAt: Number(src.dataVersionUpdatedAt) || 0,
        categoryOverrides: cleanOverrides
      };
    }

    _loadLocalBankVersion() {
      try {
        const raw = localStorage.getItem(BANK_VERSION_LOCAL_KEY);
        if (!raw) return 0;
        const n = Number(raw);
        return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
      } catch (_err) {
        return 0;
      }
    }

    _saveLocalBankVersion(ver) {
      const clean = Number.isFinite(Number(ver)) && Number(ver) > 0 ? Math.floor(Number(ver)) : 0;
      this.bankVersion = clean;
      try {
        if (clean > 0) {
          localStorage.setItem(BANK_VERSION_LOCAL_KEY, String(clean));
        } else {
          localStorage.removeItem(BANK_VERSION_LOCAL_KEY);
        }
      } catch (_err) {}
    }

    getBankVersion() {
      return this.bankVersion || 0;
    }

    async readBankOverridesCache() {
      const idbData = await idbGetOverrides("liveOverridesPayload");
      if (idbData && typeof idbData === "object") {
        return {
          storage: "indexeddb",
          bankVersion: Number(idbData.bankVersion) || 0,
          categoryOverrides: idbData.categoryOverrides && typeof idbData.categoryOverrides === "object" ? idbData.categoryOverrides : {},
          questionOverrides: idbData.questionOverrides && typeof idbData.questionOverrides === "object" ? idbData.questionOverrides : {},
          syncedAt: Number(idbData.syncedAt) || 0
        };
      }
      // Fallback آمن من localStorage فقط عند عدم توفر IndexedDB أو لترحيل نسخة قديمة
      try {
        const raw = localStorage.getItem(LIVE_OVERRIDES_CACHE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object" || parsed._storedInIdb === true) return null;
        return {
          storage: "localstorage",
          bankVersion: Number(parsed.bankVersion) || 0,
          categoryOverrides: parsed.categoryOverrides && typeof parsed.categoryOverrides === "object" ? parsed.categoryOverrides : {},
          questionOverrides: parsed.questionOverrides && typeof parsed.questionOverrides === "object" ? parsed.questionOverrides : {},
          syncedAt: Number(parsed.syncedAt) || 0
        };
      } catch (_err) {
        return null;
      }
    }

    async writeBankOverridesCache(payload) {
      const safe = payload && typeof payload === "object" ? payload : {};
      const idbPayload = {
        bankVersion: Number(safe.bankVersion) || 0,
        categoryOverrides: safe.categoryOverrides && typeof safe.categoryOverrides === "object" ? safe.categoryOverrides : {},
        questionOverrides: safe.questionOverrides && typeof safe.questionOverrides === "object" ? safe.questionOverrides : {},
        syncedAt: Number(safe.syncedAt) || Date.now()
      };
      const metaPointer = {
        _storedInIdb: true,
        bankVersion: idbPayload.bankVersion,
        heroPromoSlide: safe.heroPromoSlide && typeof safe.heroPromoSlide === "object" ? safe.heroPromoSlide : {},
        syncedAt: idbPayload.syncedAt
      };

      // التخزين الأساسي والموحّد في IndexedDB مباشرة (بدون JSON.stringify ثقيل على localStorage بسعة 5MB)
      const savedToIdb = await idbSetOverrides("liveOverridesPayload", idbPayload);
      if (savedToIdb) {
        try {
          localStorage.setItem(LIVE_OVERRIDES_CACHE_KEY, JSON.stringify(metaPointer));
        } catch (_e) {}
        return { ok: true, storage: "indexeddb" };
      }

      // Fallback آمن إلى localStorage فقط عند غياب IndexedDB وبحجم محدود
      const totalKeys =
        Object.keys(idbPayload.categoryOverrides).length + Object.keys(idbPayload.questionOverrides).length;
      if (totalKeys <= 1200) {
        try {
          localStorage.setItem(
            LIVE_OVERRIDES_CACHE_KEY,
            JSON.stringify({
              ...idbPayload,
              heroPromoSlide: metaPointer.heroPromoSlide
            })
          );
          return { ok: true, storage: "localstorage" };
        } catch (_err) {}
      }
      try {
        localStorage.setItem(LIVE_OVERRIDES_CACHE_KEY, JSON.stringify(metaPointer));
      } catch (_e2) {}
      return { ok: false, storage: "none" };
    }

    async clearBankOverridesCache({ resetVersion = false } = {}) {
      this._hasCachedOverrides = false;
      this.adminCategoryOverrides = {};
      this.adminQuestionOverrides = {};
      if (resetVersion) {
        this._saveLocalBankVersion(0);
      }
      try {
        localStorage.removeItem(LIVE_OVERRIDES_CACHE_KEY);
      } catch (_e) {}
      await idbDeleteOverrides("liveOverridesPayload").catch(() => false);
      return { ok: true };
    }

    _loadCachedLiveOverrides() {
      const expectedLocalVer = this._loadLocalBankVersion();
      // 1) قراءة المؤشر الخفيف من localStorage (للشريحة الترويجية وترحيل الكاش القديم إن وُجد بعد التحقق من bankVersion)
      let legacyLocalPayload = null;
      try {
        const raw = localStorage.getItem(LIVE_OVERRIDES_CACHE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object") {
            if (parsed.heroPromoSlide && typeof parsed.heroPromoSlide === "object") {
              this.heroPromoSlide = { ...this.heroPromoSlide, ...parsed.heroPromoSlide };
            }
            const parsedVer = Number.isFinite(Number(parsed.bankVersion)) ? Math.floor(Number(parsed.bankVersion)) : 0;
            const versionValid = expectedLocalVer === 0 || parsedVer === expectedLocalVer;
            if (parsed._storedInIdb !== true && versionValid && parsedVer > 0) {
              legacyLocalPayload = parsed;
              if (parsed.categoryOverrides && typeof parsed.categoryOverrides === "object") {
                this.adminCategoryOverrides = parsed.categoryOverrides;
                this._hasCachedOverrides = true;
              }
              if (parsed.questionOverrides && typeof parsed.questionOverrides === "object") {
                this.adminQuestionOverrides = parsed.questionOverrides;
                this._hasCachedOverrides = true;
              }
            }
          }
        }
      } catch (_err) {}

      // 2) القراءة الموحّدة من IndexedDB (المصدر الأساسي لجميع الشاشات) مع التحقق من bankVersion
      this._idbHydrationPromise = idbGetOverrides("liveOverridesPayload")
        .then((idbData) => {
          if (idbData && typeof idbData === "object") {
            const idbVer = Number.isFinite(Number(idbData.bankVersion)) ? Math.floor(Number(idbData.bankVersion)) : 0;
            if (expectedLocalVer > 0 && idbVer !== expectedLocalVer) {
              // نسخة الكاش لا تطابق bankVersion المسجّل — ننتظر الجلب الحي من Firebase
              this._hasCachedOverrides = false;
              idbDeleteOverrides("liveOverridesPayload").catch(() => {});
              return;
            }
            if (idbData.categoryOverrides && typeof idbData.categoryOverrides === "object") {
              this.adminCategoryOverrides = idbData.categoryOverrides;
            }
            if (idbData.questionOverrides && typeof idbData.questionOverrides === "object") {
              this.adminQuestionOverrides = idbData.questionOverrides;
            }
            this._hasCachedOverrides = true;
            this._emit("liveOverrides", {
              categoryOverrides: this.adminCategoryOverrides,
              questionOverrides: this.adminQuestionOverrides
            });
            if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.refreshCustomPacks === "function") {
              try {
                window.SeenJeemHostBridge.refreshCustomPacks();
              } catch (_e) {}
            }
          } else if (legacyLocalPayload) {
            // ترحيل الكاش القديم من localStorage إلى IndexedDB لتفريغ حصة 5MB
            this.writeBankOverridesCache({
              bankVersion: legacyLocalPayload.bankVersion || this.bankVersion || 0,
              categoryOverrides: legacyLocalPayload.categoryOverrides || {},
              questionOverrides: legacyLocalPayload.questionOverrides || {},
              heroPromoSlide: this.heroPromoSlide || {},
              syncedAt: legacyLocalPayload.syncedAt || Date.now()
            }).catch(() => {});
          }
        })
        .catch(() => {});
    }

    _saveCachedLiveOverrides() {
      this._hasCachedOverrides = true;
      this.writeBankOverridesCache({
        bankVersion: this.bankVersion || 0,
        categoryOverrides: this.adminCategoryOverrides || {},
        questionOverrides: this.adminQuestionOverrides || {},
        heroPromoSlide: this.heroPromoSlide || {},
        syncedAt: Date.now()
      }).catch(() => {});
    }

    _loadLocalCredits() {
      try {
        const n = Number(localStorage.getItem(CREDITS_LOCAL_KEY));
        return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
      } catch (_err) {
        return 0;
      }
    }

    _saveLocalCredits(val) {
      const clean = Math.max(0, Math.floor(Number(val) || 0));
      this.unlockedGames = clean;
      try {
        localStorage.setItem(CREDITS_LOCAL_KEY, String(clean));
      } catch (_err) {}
      this._emit("credits", clean);
    }

    on(event, fn) {
      if (this._listeners[event] && typeof fn === "function") {
        this._listeners[event].add(fn);
        return () => this._listeners[event].delete(fn);
      }
      return () => {};
    }

    _emit(event, payload) {
      const set = this._listeners[event];
      if (!set) return;
      set.forEach((fn) => {
        try {
          fn(payload);
        } catch (_err) {}
      });
    }

    getSiteInfo() {
      return { ...this.siteInfo };
    }

    getMonetization() {
      return { ...this.monetization };
    }

    getSiteSettings() {
      return {
        ...this.siteSettings,
        categoryOverrides: { ...(this.siteSettings.categoryOverrides || {}) }
      };
    }

    getCategoryOverride(categoryId) {
      const id = String(categoryId || "").trim();
      if (!id) return null;
      const map = this.siteSettings && this.siteSettings.categoryOverrides ? this.siteSettings.categoryOverrides : {};
      return map[id] || map[sanitizeKey(id)] || null;
    }

    getDisabledQuestionsMap() {
      return { ...(this.disabledQuestions || {}) };
    }

    isQuestionDisabled(questionId) {
      const raw = String(questionId || "").trim();
      if (!raw) return false;
      const map = this.disabledQuestions || {};
      return Boolean(map[raw] || map[sanitizeKey(raw)]);
    }

    getUnlockedGames() {
      return Math.max(0, Math.floor(Number(this.unlockedGames) || 0));
    }

    getNotifications() {
      return this.notifications.slice();
    }

    getUnreadNotificationsCount() {
      return this.notifications.filter((n) => n && n.read !== true).length;
    }

    isAdmin() {
      return Boolean(
        window.SeenJeemAdminConfig &&
          typeof window.SeenJeemAdminConfig.isCurrentUserAdmin === "function" &&
          window.SeenJeemAdminConfig.isCurrentUserAdmin()
      );
    }

    async _loadSdk() {
      if (this._sdk) return this._sdk;
      const base = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VER}`;
      const [appMod, authMod, dbMod] = await Promise.all([
        import(`${base}/firebase-app.js`),
        import(`${base}/firebase-auth.js`),
        import(`${base}/firebase-database.js`)
      ]);
      this._sdk = { appMod, authMod, dbMod };
      return this._sdk;
    }

    async ensureReady({ requireAuth = true } = {}) {
      const cfg = window.SeenJeemFirebaseConfig ? window.SeenJeemFirebaseConfig.getConfig() : null;
      if (!window.SeenJeemFirebaseConfig || !window.SeenJeemFirebaseConfig.isValidConfig(cfg)) {
        throw new Error("خدمة المنصة غير متوفرة حالياً، يرجى المحاولة لاحقاً.");
      }
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        throw new Error("لا يوجد اتصال بالإنترنت حالياً.");
      }

      const sdk = await this._loadSdk();
      this._sdk = sdk;

      if (!this._app) {
        // مشاركة تطبيق المضيف لحماية جلسة تسجيل الدخول بحساب Google
        const appName = `seen-jeem-host-${sanitizeKey(cfg.projectId)}`;
        const existingApp = sdk.appMod.getApps().find((a) => a.name === appName);
        this._app = existingApp || sdk.appMod.initializeApp(cfg, appName);
        this._auth = sdk.authMod.getAuth(this._app);
        this._db = sdk.dbMod.getDatabase(this._app);
      }

      if (typeof this._auth.authStateReady === "function") {
        await this._auth.authStateReady();
      }

      if (requireAuth && this._auth.currentUser === null) {
        await sdk.authMod.signInAnonymously(this._auth);
      }

      const uid = this._auth.currentUser ? this._auth.currentUser.uid : null;
      if (requireAuth && !uid) {
        throw new Error("تعذّر التحقق من الجلسة حالياً، يرجى المحاولة مرة أخرى.");
      }
      if (uid) this._uid = uid;

      return { sdk, db: this._db, auth: this._auth, uid };
    }

    _clearUserListeners() {
      this._unsubs.forEach((fn) => {
        try {
          if (typeof fn === "function") fn();
        } catch (_err) {}
      });
      this._unsubs = [];
    }

    /**
     * بدء المراقبة اللحظية لإعدادات المنصة ورصيد اللاعب والإشعارات
     */
    async startRealtimeSync() {
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      try {
        const { sdk, db, auth } = await this.ensureReady({ requireAuth: false });
        const { ref, onValue } = sdk.dbMod;

        if (!this._initialized) {
          this._initialized = true;

          // 1) مراقبة appConfig/siteInfo
          onValue(
            ref(db, "appConfig/siteInfo"),
            (snap) => {
              const val = snap.val();
              if (val && typeof val === "object") {
                this.siteInfo = { ...this.siteInfo, ...val };
                this._saveCachedConfig();
                this._emit("config", { siteInfo: this.siteInfo, monetization: this.monetization });
              }
            },
            () => {}
          );

          // 2) مراقبة appConfig/monetization
          onValue(
            ref(db, "appConfig/monetization"),
            (snap) => {
              const val = snap.val();
              if (val && typeof val === "object") {
                this.monetization = {
                  ...this.monetization,
                  ...val,
                  singleGamePrice: Number(val.singleGamePrice) > 0 ? Number(val.singleGamePrice) : DEFAULT_MONETIZATION.singleGamePrice,
                  pack5Price: Number(val.pack5Price) > 0 ? Number(val.pack5Price) : DEFAULT_MONETIZATION.pack5Price,
                  pack5Count: Number(val.pack5Count) > 0 ? Math.floor(Number(val.pack5Count)) : DEFAULT_MONETIZATION.pack5Count
                };
                this._saveCachedConfig();
                this._emit("config", { siteInfo: this.siteInfo, monetization: this.monetization });
              }
            },
            () => {}
          );

          // 2.5) مراقبة config/siteSettings (مفاتيح التحكم، الصيانة، الفئات، ونسخة البيانات)
          onValue(
            ref(db, "config/siteSettings"),
            (snap) => {
              const val = snap.val();
              if (val && typeof val === "object") {
                this.siteSettings = this._normalizeSiteSettings(val);
                this._saveCachedConfig();
                this._emit("siteSettings", this.getSiteSettings());
              }
            },
            () => {}
          );

          // 2.6) مراقبة config/disabledQuestions (الأسئلة المخفية مؤقتاً من الإدارة)
          onValue(
            ref(db, "config/disabledQuestions"),
            (snap) => {
              const val = snap.val();
              this.disabledQuestions = val && typeof val === "object" ? { ...val } : {};
              this._saveCachedConfig();
              this._emit("disabledQuestions", this.getDisabledQuestionsMap());
            },
            () => {}
          );

          // 2.7) مراقبة publicCommunityCategories (فئات اللاعبين المعتمدة والمنشورة للجميع)
          onValue(
            ref(db, "publicCommunityCategories"),
            (snap) => {
              const raw = snap.val();
              const flat = [];
              if (raw && typeof raw === "object") {
                Object.keys(raw).forEach((modeKey) => {
                  const bucket = raw[modeKey];
                  if (!bucket || typeof bucket !== "object") return;
                  Object.keys(bucket).forEach((catId) => {
                    const entry = bucket[catId];
                    if (entry && typeof entry === "object" && Array.isArray(entry.questions)) {
                      flat.push({ id: catId, gameMode: entry.gameMode || modeKey, ...entry });
                    }
                  });
                });
              }
              this.publicCommunityCategories = flat;
              if (
                window.AlMaidanAICategoryStudio &&
                window.AlMaidanAICategoryStudio.manager &&
                typeof window.AlMaidanAICategoryStudio.manager.setPublicCommunityCategories === "function"
              ) {
                window.AlMaidanAICategoryStudio.manager.setPublicCommunityCategories(flat);
              }
              this._emit("publicCommunityCategories", flat);
            },
            () => {}
          );

          // 2.8) نظام كسر الكاش الذكي والمزامنة الفورية عبر config/bankVersion
          // قراءة config/bankVersion من Firebase أولاً (دون كاش) ثم المراقبة اللحظية لأي إصدار جديد
          this._bankSyncPromise = this.syncBankOverridesByVersion({
            source: "startup",
            forceFetchIfUncached: true
          }).catch(() => ({ ok: false, updated: false }));

          onValue(
            ref(db, "config/bankVersion"),
            (snap) => {
              // منع إعادة الجلب التلقائي للبنك الكامل أثناء قيام الأدمن بالرفع أو تحديث bankVersion
              if (this._isAdminUploading) return;
              const rawVal = snap.val();
              const remoteVer = Number.isFinite(Number(rawVal)) && Number(rawVal) > 0 ? Math.floor(Number(rawVal)) : 0;
              const localVer = this._loadLocalBankVersion();
              if (remoteVer > 0 && remoteVer !== localVer) {
                const notifyPlayer = this._initialBankVersionChecked || localVer > 0;
                this._fetchAndApplyLatestBankOverrides(remoteVer, {
                  notifyPlayer,
                  source: "realtime"
                }).catch(() => {});
              }
              this._initialBankVersionChecked = true;
            },
            () => {}
          );

          // 2.10) مراقبة config/heroPromoSlide (الشريحة الإعلانية الديناميكية في البنر الرئيسي)
          onValue(
            ref(db, "config/heroPromoSlide"),
            (snap) => {
              const val = snap.val();
              if (val && typeof val === "object") {
                this.heroPromoSlide = {
                  isActive: Boolean(val.isActive),
                  badge: String(val.badge || "📢 تحدي الأسبوع").trim(),
                  title: String(val.title || "").trim(),
                  subtitle: String(val.subtitle || "").trim(),
                  ctaText: String(val.ctaText || "اكتشف الآن").trim(),
                  ctaAction: String(val.ctaAction || "family_feud").trim(),
                  ctaUrl: String(val.ctaUrl || "").trim(),
                  bgImage: String(val.bgImage || "").trim(),
                  updatedAt: Number(val.updatedAt) || 0
                };
              } else {
                this.heroPromoSlide = { ...this.heroPromoSlide, isActive: false };
              }
              this._saveCachedLiveOverrides();
              this._emit("heroPromo", this.getHeroPromoSlide());
            },
            () => {}
          );

          // 2.11) مراقبة analyticsStats/categorySelections (أعلى الفئات لعباً لشريحة Trending)
          onValue(
            ref(db, "analyticsStats/categorySelections"),
            (snap) => {
              const statsMap = snap.val();
              if (statsMap && typeof statsMap === "object") {
                const top = Object.keys(statsMap)
                  .map((k) => {
                    const entry = statsMap[k] || {};
                    return {
                      id: String(entry.id || k).trim(),
                      name: String(entry.name || entry.id || k).trim(),
                      count: Math.max(0, Math.floor(Number(entry.count) || 0))
                    };
                  })
                  .filter((x) => x.id && x.count > 0)
                  .sort((a, b) => b.count - a.count)
                  .slice(0, 6);
                this.trendingCategories = top;
                this._emit("trending", top);
              }
            },
            () => {}
          );

          // 3) إعادة ربط مستمعي المستخدم عند تبديل الحساب أو تسجيل الخروج
          if (sdk.authMod && typeof sdk.authMod.onAuthStateChanged === "function") {
            sdk.authMod.onAuthStateChanged(auth, (user) => {
              if (user && user.uid) {
                this._bindUserStreams(sdk, db, user.uid);
              } else {
                this._clearUserListeners();
                this._boundUid = null;
                this._uid = null;
                this.notifications = [];
                this.mySubmissions = [];
                this.pendingSubmissionsCount = 0;
                this._updateAdminPendingBadgeDom(0);
                this._emit("notifications", []);
                this._emit("mySubmissions", []);
              }
            });
          }
        }

        if (auth.currentUser && auth.currentUser.uid) {
          this._bindUserStreams(sdk, db, auth.currentUser.uid);
        }
      } catch (_err) {
        // يعمل التطبيق بسلاسة بالقيم الافتراضية والمحفوظة عند ضعف الاتصال
      }
    }

    _bindUserStreams(sdk, db, uid) {
      if (!uid) return;
      if (this._boundUid === uid && this._unsubs.length > 0) return;
      this._clearUserListeners();
      this._boundUid = uid;
      this._uid = uid;
      this._notifInitialLoaded = false;
      this._seenNotifIds = new Set();

      const { ref, onValue } = sdk.dbMod;

      // رصيد الألعاب المدفوعة بدون إعلانات
      this._unsubs.push(
        onValue(
          ref(db, `userCredits/${uid}/unlockedGames`),
          (snap) => {
            const val = snap.val();
            if (typeof val === "number" && Number.isFinite(val)) {
              this._saveLocalCredits(val);
            }
          },
          () => {}
        )
      );

      // الإشعارات اللحظية للاعب
      this._unsubs.push(
        onValue(
          ref(db, `userNotifications/${uid}`),
          (snap) => {
            const raw = snap.val() || {};
            const list = Object.keys(raw)
              .map((k) => ({ id: k, ...(raw[k] || {}) }))
              .filter((item) => item && typeof item.message === "string")
              .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));

            if (this._notifInitialLoaded) {
              list.forEach((n) => {
                if (!this._seenNotifIds.has(n.id) && n.read !== true) {
                  if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.showToast === "function") {
                    window.SeenJeemHostBridge.showToast(`🔔 ${n.message}`, "success");
                  }
                }
              });
            }

            list.forEach((n) => this._seenNotifIds.add(n.id));
            this._notifInitialLoaded = true;
            this.notifications = list;
            this._emit("notifications", list);
          },
          () => {}
        )
      );

      // فئات اللاعب الخاصة المحفوظة في حسابه (users/{uid}/customCategories) وطلبات النشر (users/{uid}/mySubmissions)
      const curUser = this.getCurrentUser();
      if (curUser && !curUser.isAnonymous) {
        this._unsubs.push(
          onValue(
            ref(db, `users/${uid}/customCategories`),
            (snap) => {
              const raw = snap.val() || {};
              const list = Object.keys(raw)
                .map((k) => ({ id: k, ...(raw[k] || {}) }))
                .filter((x) => x && x.id && Array.isArray(x.questions));
              if (
                window.AlMaidanAICategoryStudio &&
                window.AlMaidanAICategoryStudio.manager &&
                typeof window.AlMaidanAICategoryStudio.manager.setCloudPrivateCategories === "function"
              ) {
                window.AlMaidanAICategoryStudio.manager.setCloudPrivateCategories(list);
              }
            },
            () => {}
          )
        );

        this._unsubs.push(
          onValue(
            ref(db, `users/${uid}/mySubmissions`),
            (snap) => {
              const raw = snap.val() || {};
              const entries = Object.keys(raw)
                .map((k) => ({ id: k, ...(raw[k] || {}) }))
                .filter((x) => x && x.id)
                .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
              this.mySubmissions = entries;
              this._emit("mySubmissions", entries);
              this.refreshMySubmissions().catch(() => {});
            },
            () => {}
          )
        );
      } else {
        this.mySubmissions = [];
        this._emit("mySubmissions", []);
        if (
          window.AlMaidanAICategoryStudio &&
          window.AlMaidanAICategoryStudio.manager &&
          typeof window.AlMaidanAICategoryStudio.manager.setCloudPrivateCategories === "function"
        ) {
          window.AlMaidanAICategoryStudio.manager.setCloudPrivateCategories([]);
        }
      }

      // مراقبة فورية لعدد طلبات فئات اللاعبين المعلّقة للأدمن فقط لتحديث الشارة الحمراء
      if (this.isAdmin()) {
        this._unsubs.push(
          onValue(
            ref(db, "admin/pendingSubmissions"),
            (snap) => {
              const raw = snap.val() || {};
              let pendingCount = 0;
              Object.keys(raw).forEach((k) => {
                if (raw[k] && raw[k].status === "pending") pendingCount += 1;
              });
              this.pendingSubmissionsCount = pendingCount;
              this._updateAdminPendingBadgeDom(pendingCount);
              this._emit("pendingSubmissions", pendingCount);
            },
            () => {}
          )
        );
      } else {
        this.pendingSubmissionsCount = 0;
        this._updateAdminPendingBadgeDom(0);
      }
    }

    _updateAdminPendingBadgeDom(count) {
      try {
        const badge = document.getElementById("admin-pending-badge");
        if (!badge) return;
        const n = Math.max(0, Math.floor(Number(count) || 0));
        badge.textContent = n > 99 ? "99+" : String(n);
        badge.hidden = n === 0;
      } catch (_err) {}
    }

    getCurrentUser() {
      const u = (this._auth && this._auth.currentUser) || null;
      if (u && u.uid) {
        return {
          uid: u.uid,
          email: u.email || "",
          displayName: u.displayName || "",
          isAnonymous: Boolean(u.isAnonymous)
        };
      }
      const cloud = window.SeenJeemCloudSync;
      if (cloud && typeof cloud.getUser === "function") {
        const cu = cloud.getUser();
        if (cu && cu.uid) {
          return {
            uid: cu.uid,
            email: cu.email || "",
            displayName: cu.displayName || "",
            isAnonymous: Boolean(cu.isAnonymous)
          };
        }
      }
      return null;
    }

    /**
     * خصم لعبة واحدة تلقائياً عند وجود رصيد unlockedGames > 0
     */
    async consumeOneUnlockedGame() {
      const currentLocal = this.getUnlockedGames();
      if (currentLocal <= 0) return { ok: false, remaining: 0 };

      const nextLocal = Math.max(0, currentLocal - 1);
      this._saveLocalCredits(nextLocal);

      try {
        const { sdk, db, uid } = await this.ensureReady({ requireAuth: true });
        const creditRef = sdk.dbMod.ref(db, `userCredits/${uid}/unlockedGames`);
        const tx = await sdk.dbMod.runTransaction(creditRef, (cur) => {
          const n = Math.floor(Number(cur) || 0);
          if (n <= 0) return 0;
          return n - 1;
        });
        const finalVal = tx && tx.snapshot ? Math.max(0, Math.floor(Number(tx.snapshot.val()) || 0)) : nextLocal;
        this._saveLocalCredits(finalVal);
        return { ok: true, remaining: finalVal };
      } catch (_err) {
        return { ok: true, remaining: nextLocal };
      }
    }

    /**
     * إرسال طلب دفع عبر كليك (CliQ) -> paymentRequests/{id}
     */
    async submitPaymentRequest({ packageKey = "single", gamesCount = 1, amount = 0.5, senderName = "", referenceNote = "" }) {
      const cleanSender = String(senderName || "").trim().slice(0, 80);
      if (cleanSender.length < 2) {
        throw new Error("يرجى كتابة اسم المحوّل كما يظهر في تطبيق البنك.");
      }

      const { sdk, db, auth, uid } = await this.ensureReady({ requireAuth: true });
      const id = makeId("pay");
      const user = auth.currentUser || {};
      const profileName =
        (window.SeenJeemProfile && window.SeenJeemProfile.getProfile().displayName) ||
        user.displayName ||
        "لاعب";

      const payload = {
        id,
        uid,
        playerName: String(profileName).slice(0, 60),
        playerEmail: String(user.email || "").slice(0, 120),
        packageKey: packageKey === "pack5" ? "pack5" : "single",
        gamesCount: Math.max(1, Math.floor(Number(gamesCount) || 1)),
        amount: Number(Number(amount).toFixed(2)) || 0.5,
        senderName: cleanSender,
        referenceNote: String(referenceNote || "").trim().slice(0, 180),
        status: "pending",
        createdAt: Date.now()
      };

      await sdk.dbMod.set(sdk.dbMod.ref(db, `paymentRequests/${id}`), payload);
      return { ok: true, id, payload };
    }

    /**
     * إرسال بلاغ عن مشكلة:
     * 1) إرسال البلاغ + الصورة المرفقة (<= 5MB) عبر FormSubmit إلى بريد الأدمن
     * 2) حفظ سجل البلاغ في bugReports/{id}
     */
    async submitBugReport({ gameName = "عام", description = "", playerEmail = "", screenshotFile = null }) {
      const cleanDesc = String(description || "").trim().slice(0, 1500);
      if (cleanDesc.length < 5) {
        throw new Error("يرجى كتابة وصف واضح للمشكلة (5 أحرف على الأقل).");
      }
      if (screenshotFile) {
        if (screenshotFile.size > MAX_SCREENSHOT_BYTES) {
          throw new Error("حجم الصورة المرفقة يتجاوز الحد المسموح (5 ميجابايت).");
        }
        if (screenshotFile.type && !screenshotFile.type.startsWith("image/")) {
          throw new Error("يرجى اختيار ملف صورة صالح فقط.");
        }
      }

      const cleanGame = String(gameName || "عام").trim().slice(0, 80);
      const cleanEmail = String(playerEmail || "").trim().slice(0, 120);
      const adminEmail =
        String(this.siteInfo.reportEmail || this.siteInfo.email || getDefaultAdminEmail()).trim() ||
        DEFAULT_SITE_INFO.reportEmail;

      // 1) الإرسال إلى البريد عبر FormSubmit بصيغة multipart/form-data (يدعم المرفقات)
      let emailDispatched = false;
      try {
        const fd = new FormData();
        fd.append("_subject", `[تعليلة] بلاغ مشكلة — ${cleanGame}`);
        fd.append("_captcha", "false");
        fd.append("_template", "table");
        fd.append("اللعبة", cleanGame);
        fd.append("وصف_المشكلة", cleanDesc);
        if (cleanEmail) fd.append("بريد_اللاعب", cleanEmail);
        fd.append("الرابط", typeof window !== "undefined" ? window.location.href : "https://meedanplay.app");
        if (screenshotFile) {
          fd.append("attachment", screenshotFile, screenshotFile.name || "screenshot.png");
        }

        await fetch(`https://formsubmit.co/${encodeURIComponent(adminEmail)}`, {
          method: "POST",
          mode: "no-cors",
          body: fd
        });
        emailDispatched = true;
      } catch (_emailErr) {
        emailDispatched = false;
      }

      // 2) حفظ سجل البلاغ في قاعدة البيانات ليظهر في لوحة الأدمن
      let savedInDb = false;
      try {
        const { sdk, db, uid } = await this.ensureReady({ requireAuth: true });
        const id = makeId("bug");
        await sdk.dbMod.set(sdk.dbMod.ref(db, `bugReports/${id}`), {
          id,
          uid,
          gameName: cleanGame,
          description: cleanDesc,
          playerEmail: cleanEmail,
          hasScreenshot: Boolean(screenshotFile),
          screenshotName: screenshotFile ? String(screenshotFile.name || "image").slice(0, 100) : "",
          status: "open",
          createdAt: Date.now()
        });
        savedInDb = true;
      } catch (_dbErr) {
        savedInDb = false;
      }

      if (!emailDispatched && !savedInDb) {
        throw new Error("تعذّر إرسال البلاغ حالياً، يرجى التحقق من اتصال الإنترنت والمحاولة مرة أخرى.");
      }

      return { ok: true, emailDispatched, savedInDb };
    }

    /**
     * اقتراح فئة جديدة -> categorySuggestions/{id}
     */
    async submitCategorySuggestion({ categoryName = "", description = "" }) {
      const cleanName = String(categoryName || "").trim().slice(0, 60);
      const cleanDesc = String(description || "").trim().slice(0, 600);
      if (cleanName.length < 2) {
        throw new Error("يرجى كتابة اسم الفئة المقترحة.");
      }

      const { sdk, db, auth, uid } = await this.ensureReady({ requireAuth: true });
      const id = makeId("sug");
      const user = auth.currentUser || {};
      const profileName =
        (window.SeenJeemProfile && window.SeenJeemProfile.getProfile().displayName) ||
        user.displayName ||
        "لاعب";

      await sdk.dbMod.set(sdk.dbMod.ref(db, `categorySuggestions/${id}`), {
        id,
        uid,
        playerName: String(profileName).slice(0, 60),
        categoryName: cleanName,
        description: cleanDesc,
        status: "pending",
        createdAt: Date.now()
      });

      return { ok: true, id };
    }

    async markAllNotificationsRead() {
      const unread = this.notifications.filter((n) => n && n.read !== true);
      if (unread.length === 0) return;

      this.notifications = this.notifications.map((n) => ({ ...n, read: true }));
      this._emit("notifications", this.notifications);

      try {
        const { sdk, db, uid } = await this.ensureReady({ requireAuth: true });
        await Promise.all(
          unread.map((n) =>
            sdk.dbMod.update(sdk.dbMod.ref(db, `userNotifications/${uid}/${n.id}`), {
              read: true,
              readAt: Date.now()
            })
          )
        );
      } catch (_err) {}
    }

    /* =========================================================
       عمليات لوحة تحكم الأدمن (للمالك فقط)
       ========================================================= */
    _assertAdmin() {
      if (!this.isAdmin()) {
        throw new Error("هذه العملية متاحة لإدارة المنصة فقط.");
      }
    }

    async saveSiteInfo(nextInfo = {}) {
      this._assertAdmin();
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      const clean = {
        email: String(nextInfo.email || "").trim().slice(0, 120),
        reportEmail: String(nextInfo.reportEmail || nextInfo.email || "").trim().slice(0, 120),
        phone: String(nextInfo.phone || "").trim().slice(0, 40),
        whatsapp: String(nextInfo.whatsapp || "").trim().slice(0, 40),
        instagram: String(nextInfo.instagram || "").trim().slice(0, 180),
        twitter: String(nextInfo.twitter || "").trim().slice(0, 180),
        tiktok: String(nextInfo.tiktok || "").trim().slice(0, 180),
        facebook: String(nextInfo.facebook || "").trim().slice(0, 180),
        contactNote: String(nextInfo.contactNote || "").trim().slice(0, 600),
        updatedAt: Date.now()
      };
      await sdk.dbMod.set(sdk.dbMod.ref(db, "appConfig/siteInfo"), clean);
      this.siteInfo = { ...this.siteInfo, ...clean };
      this._saveCachedConfig();
      this._emit("config", { siteInfo: this.siteInfo, monetization: this.monetization });
      return { ok: true, siteInfo: clean };
    }

    async saveMonetization(nextCfg = {}) {
      this._assertAdmin();
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      const singlePrice = Math.max(0.1, Number(nextCfg.singleGamePrice) || DEFAULT_MONETIZATION.singleGamePrice);
      const pack5Price = Math.max(0.1, Number(nextCfg.pack5Price) || DEFAULT_MONETIZATION.pack5Price);
      const clean = {
        cliqAlias: String(nextCfg.cliqAlias || "").trim().slice(0, 60),
        cliqBank: String(nextCfg.cliqBank || "").trim().slice(0, 80),
        cliqHolderName: String(nextCfg.cliqHolderName || "").trim().slice(0, 100),
        adsenseClient: String(nextCfg.adsenseClient || DEFAULT_MONETIZATION.adsenseClient).trim().slice(0, 60),
        singleGamePrice: Number(singlePrice.toFixed(2)),
        pack5Price: Number(pack5Price.toFixed(2)),
        pack5Count: Math.max(2, Math.floor(Number(nextCfg.pack5Count) || 5)),
        updatedAt: Date.now()
      };
      await sdk.dbMod.set(sdk.dbMod.ref(db, "appConfig/monetization"), clean);
      this.monetization = { ...this.monetization, ...clean };
      this._saveCachedConfig();
      this._emit("config", { siteInfo: this.siteInfo, monetization: this.monetization });
      return { ok: true, monetization: clean };
    }

    async loadAdminData() {
      this._assertAdmin();
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      const { ref, get } = sdk.dbMod;

      const safeGet = async (path) => {
        try {
          const snap = await get(ref(db, path));
          return snap.exists() ? snap.val() : {};
        } catch (_err) {
          return {};
        }
      };

      const [payObj, sugObj, bugObj] = await Promise.all([
        safeGet("paymentRequests"),
        safeGet("categorySuggestions"),
        safeGet("bugReports")
      ]);

      const toSortedList = (obj) =>
        Object.keys(obj || {})
          .map((k) => ({ id: k, ...(obj[k] || {}) }))
          .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));

      return {
        paymentRequests: toSortedList(payObj),
        categorySuggestions: toSortedList(sugObj),
        bugReports: toSortedList(bugObj)
      };
    }

    async approvePaymentRequest(request) {
      this._assertAdmin();
      if (!request || !request.id || !request.uid) {
        throw new Error("بيانات طلب الدفع غير مكتملة.");
      }
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      const { ref, update, set, runTransaction } = sdk.dbMod;
      const gamesCount = Math.max(1, Math.floor(Number(request.gamesCount) || 1));

      // 1) تحديث حالة الطلب إلى approved
      await update(ref(db, `paymentRequests/${request.id}`), {
        status: "approved",
        reviewedAt: Date.now()
      });

      // 2) زيادة رصيد اللاعب unlockedGames تلقائياً
      await runTransaction(ref(db, `userCredits/${request.uid}/unlockedGames`), (cur) => {
        const currentNum = Math.max(0, Math.floor(Number(cur) || 0));
        return currentNum + gamesCount;
      });

      // 3) إرسال إشعار فوري للاعب
      const notifId = makeId("ntf");
      await set(ref(db, `userNotifications/${request.uid}/${notifId}`), {
        id: notifId,
        type: "payment_approved",
        message: `تم تأكيد تحويلك عبر كليك وتفعيل (${gamesCount}) لعبة بدون إعلانات في حسابك!`,
        read: false,
        createdAt: Date.now()
      });

      return { ok: true };
    }

    async rejectPaymentRequest(request) {
      this._assertAdmin();
      if (!request || !request.id) throw new Error("بيانات الطلب غير مكتملة.");
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      await sdk.dbMod.update(sdk.dbMod.ref(db, `paymentRequests/${request.id}`), {
        status: "rejected",
        reviewedAt: Date.now()
      });
      return { ok: true };
    }

    async markSuggestionAddedAndNotify(suggestion) {
      this._assertAdmin();
      if (!suggestion || !suggestion.id) throw new Error("بيانات الاقتراح غير مكتملة.");
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      const { ref, update, set } = sdk.dbMod;

      await update(ref(db, `categorySuggestions/${suggestion.id}`), {
        status: "added",
        reviewedAt: Date.now()
      });

      if (suggestion.uid) {
        const notifId = makeId("ntf");
        const catName = String(suggestion.categoryName || "").trim();
        await set(ref(db, `userNotifications/${suggestion.uid}/${notifId}`), {
          id: notifId,
          type: "category_added",
          message: `تمت إضافة الفئة التي اقترحتها (${catName}) بنجاح! يمكنك لعبها الآن.`,
          read: false,
          createdAt: Date.now()
        });
      }

      return { ok: true };
    }

    async markBugReportResolved(bug) {
      this._assertAdmin();
      if (!bug || !bug.id) throw new Error("بيانات البلاغ غير مكتملة.");
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      await sdk.dbMod.update(sdk.dbMod.ref(db, `bugReports/${bug.id}`), {
        status: "resolved",
        resolvedAt: Date.now()
      });
      return { ok: true };
    }

    /**
     * حفظ بلاغ سؤال من اللاعبين في Firebase RTDB ليظهر في صندوق مراجعة الإدارة
     */
    async submitFlaggedQuestionReport(record) {
      if (!record || !record.questionId) return { ok: false };
      try {
        const { sdk, db, uid } = await this.ensureReady({ requireAuth: true });
        const reportId = sanitizeKey(record.reportId || makeId("qrep"));
        const payload = {
          id: reportId,
          uid: uid || "anon",
          questionId: String(record.questionId || "").trim().slice(0, 100),
          categoryId: String(record.categoryId || "").trim().slice(0, 80),
          categoryName: String(record.categoryName || "").trim().slice(0, 100),
          points: Number(record.points) || 200,
          questionText: String(record.questionText || "").trim().slice(0, 500),
          answerText: String(record.answerText || "").trim().slice(0, 260),
          reason: String(record.reason || "other").trim().slice(0, 48),
          note: String(record.note || "").trim().slice(0, 300),
          status: "open",
          createdAt: Number(record.flaggedAt || record.reportedAt) || Date.now()
        };
        await sdk.dbMod.set(sdk.dbMod.ref(db, `flaggedQuestions/${reportId}`), payload);
        return { ok: true, id: reportId };
      } catch (_err) {
        return { ok: false };
      }
    }

    /**
     * تسجيل اختيار فئة في إحصائيات الشعبية (لأكثر 5 فئات اختياراً في لوحة المراقبة)
     */
    async recordCategorySelectionStat(categoryId, categoryName = "") {
      const cleanId = String(categoryId || "").trim();
      if (!cleanId) return;
      try {
        const { sdk, db } = await this.ensureReady({ requireAuth: true });
        const key = sanitizeKey(cleanId);
        const statRef = sdk.dbMod.ref(db, `analyticsStats/categorySelections/${key}`);
        await sdk.dbMod.runTransaction(statRef, (cur) => {
          const prev = cur && typeof cur === "object" ? cur : {};
          return {
            id: cleanId,
            name: String(categoryName || prev.name || cleanId).slice(0, 100),
            count: Math.max(0, Math.floor(Number(prev.count) || 0)) + 1,
            lastSelectedAt: Date.now()
          };
        });
      } catch (_err) {}
    }

    /* =========================================================
       عمليات لوحة الإدارة المطوّرة (مراقب الغرف، البلاغات، مفاتيح التحكم، Force Sync)
       ========================================================= */
    async saveSiteSettings(nextPatch = {}) {
      this._assertAdmin();
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      const merged = this._normalizeSiteSettings({
        ...this.siteSettings,
        ...nextPatch,
        categoryOverrides:
          nextPatch.categoryOverrides !== undefined
            ? nextPatch.categoryOverrides
            : this.siteSettings.categoryOverrides
      });
      await sdk.dbMod.set(sdk.dbMod.ref(db, "config/siteSettings"), {
        ...merged,
        updatedAt: Date.now()
      });
      this.siteSettings = merged;
      this._saveCachedConfig();
      this._emit("siteSettings", this.getSiteSettings());
      return { ok: true, siteSettings: merged };
    }

    async setCategoryOverride(categoryId, status = "active") {
      this._assertAdmin();
      const cleanId = String(categoryId || "").trim();
      if (!cleanId) throw new Error("معرّف الفئة غير صالح.");
      const overrides = { ...(this.siteSettings.categoryOverrides || {}) };
      if (status === "hidden" || status === "coming_soon") {
        overrides[cleanId] = status;
      } else {
        delete overrides[cleanId];
        delete overrides[sanitizeKey(cleanId)];
      }
      return this.saveSiteSettings({ categoryOverrides: overrides });
    }

    async bumpDataVersion() {
      this._assertAdmin();
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      const nextVer = Math.max(1, Math.floor(Number(this.siteSettings.dataVersion) || 1)) + 1;
      const now = Date.now();
      const merged = {
        ...this.siteSettings,
        dataVersion: nextVer,
        dataVersionUpdatedAt: now
      };
      await sdk.dbMod.set(sdk.dbMod.ref(db, "config/siteSettings"), {
        ...merged,
        updatedAt: now
      });
      this.siteSettings = merged;
      this._saveCachedConfig();
      this._emit("siteSettings", this.getSiteSettings());
      return { ok: true, dataVersion: nextVer, updatedAt: now };
    }

    async loadFlaggedQuestions() {
      this._assertAdmin();
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      try {
        const snap = await sdk.dbMod.get(sdk.dbMod.ref(db, "flaggedQuestions"));
        const raw = snap.exists() ? snap.val() : {};
        return Object.keys(raw || {})
          .map((k) => ({ id: k, ...(raw[k] || {}) }))
          .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
      } catch (_err) {
        return [];
      }
    }

    async markFlaggedQuestionReviewed(reportId) {
      this._assertAdmin();
      const cleanId = sanitizeKey(reportId);
      if (!cleanId) throw new Error("معرّف البلاغ غير صالح.");
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      await sdk.dbMod.update(sdk.dbMod.ref(db, `flaggedQuestions/${cleanId}`), {
        status: "reviewed",
        reviewedAt: Date.now()
      });
      return { ok: true };
    }

    async toggleDisableQuestion({ questionId, categoryId = "", categoryName = "", reason = "", disable = true }) {
      this._assertAdmin();
      const cleanQ = String(questionId || "").trim();
      if (!cleanQ) throw new Error("معرّف السؤال غير صالح.");
      const key = sanitizeKey(cleanQ);
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      const targetRef = sdk.dbMod.ref(db, `config/disabledQuestions/${key}`);
      if (disable) {
        const entry = {
          questionId: cleanQ,
          categoryId: String(categoryId || "").trim().slice(0, 80),
          categoryName: String(categoryName || "").trim().slice(0, 100),
          reason: String(reason || "admin_disabled").trim().slice(0, 120),
          disabledAt: Date.now()
        };
        await sdk.dbMod.set(targetRef, entry);
        this.disabledQuestions[key] = entry;
      } else {
        await sdk.dbMod.remove(targetRef);
        delete this.disabledQuestions[key];
        delete this.disabledQuestions[cleanQ];
      }
      this._saveCachedConfig();
      this._emit("disabledQuestions", this.getDisabledQuestionsMap());
      return { ok: true, disabled: Boolean(disable) };
    }

    _extractRoomTimestamp(roomVal) {
      if (!roomVal || typeof roomVal !== "object") return 0;
      const meta = roomVal.meta && typeof roomVal.meta === "object" ? roomVal.meta : {};
      const pub = roomVal.publicState && typeof roomVal.publicState === "object" ? roomVal.publicState : {};
      const candidates = [
        meta.updatedAt,
        meta.lastActivityAt,
        meta.createdAt,
        pub.updatedAt,
        pub.ts,
        roomVal.updatedAt,
        roomVal.createdAt
      ]
        .map((v) => Number(v))
        .filter((n) => Number.isFinite(n) && n > 0);
      return candidates.length > 0 ? Math.max(...candidates) : 0;
    }

    _countRoomPlayers(roomVal) {
      if (!roomVal || typeof roomVal !== "object") return 0;
      const players = roomVal.players && typeof roomVal.players === "object" ? roomVal.players : {};
      return Object.keys(players).length;
    }

    async loadLiveMonitorData() {
      this._assertAdmin();
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      const { ref, get } = sdk.dbMod;
      const now = Date.now();
      const staleCutoff = now - 24 * 60 * 60 * 1000;

      const safeGet = async (p) => {
        try {
          const snap = await get(ref(db, p));
          return { ok: true, val: snap.exists() ? snap.val() : {} };
        } catch (err) {
          return { ok: false, val: {}, error: err && err.message ? err.message : "denied" };
        }
      };

      const roomPromises = ROOM_COLLECTIONS.map((col) => safeGet(col.path));
      const statsPromise = safeGet("analyticsStats/categorySelections");
      const results = await Promise.all([...roomPromises, statsPromise]);
      const statsRes = results.pop();

      let activeRooms = 0;
      let staleRooms = 0;
      let totalRooms = 0;
      let connectedPlayers = 0;
      let rulesRestricted = false;
      const breakdown = [];

      ROOM_COLLECTIONS.forEach((col, idx) => {
        const res = results[idx];
        if (!res.ok) rulesRestricted = true;
        const map = res.val && typeof res.val === "object" ? res.val : {};
        const codes = Object.keys(map);
        let colActive = 0;
        let colStale = 0;
        let colPlayers = 0;

        codes.forEach((code) => {
          const roomObj = map[code];
          const ts = this._extractRoomTimestamp(roomObj);
          const pCount = this._countRoomPlayers(roomObj);
          if (ts > 0 && ts >= staleCutoff) {
            colActive += 1;
            colPlayers += pCount;
          } else {
            colStale += 1;
          }
        });

        activeRooms += colActive;
        staleRooms += colStale;
        totalRooms += codes.length;
        connectedPlayers += colPlayers;

        breakdown.push({
          path: col.path,
          label: col.label,
          icon: col.icon,
          active: colActive,
          stale: colStale,
          total: codes.length,
          players: colPlayers
        });
      });

      const statsMap = statsRes.val && typeof statsRes.val === "object" ? statsRes.val : {};
      const topCategories = Object.keys(statsMap)
        .map((k) => {
          const entry = statsMap[k] || {};
          return {
            id: entry.id || k,
            name: entry.name || entry.id || k,
            count: Math.max(0, Math.floor(Number(entry.count) || 0)),
            lastSelectedAt: Number(entry.lastSelectedAt) || 0
          };
        })
        .filter((x) => x.count > 0)
        .sort((a, b) => b.count - a.count)
        .slice(0, 5);

      return {
        activeRooms,
        staleRooms,
        totalRooms,
        connectedPlayers,
        breakdown,
        topCategories,
        rulesRestricted,
        fetchedAt: now
      };
    }

    async cleanupStaleRooms(maxAgeMs = 24 * 60 * 60 * 1000) {
      this._assertAdmin();
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      const { ref, get, remove } = sdk.dbMod;
      const cutoff = Date.now() - Math.max(60 * 1000, Number(maxAgeMs) || 24 * 60 * 60 * 1000);

      let deletedCount = 0;
      let checkedCount = 0;
      const byType = {};

      for (const col of ROOM_COLLECTIONS) {
        let map = {};
        try {
          const snap = await get(ref(db, col.path));
          map = snap.exists() ? snap.val() : {};
        } catch (_err) {
          continue;
        }
        const codes = Object.keys(map || {});
        byType[col.path] = 0;
        for (const code of codes) {
          checkedCount += 1;
          const ts = this._extractRoomTimestamp(map[code]);
          if (ts === 0 || ts < cutoff) {
            try {
              await remove(ref(db, `${col.path}/${code}`));
              deletedCount += 1;
              byType[col.path] += 1;
            } catch (_rmErr) {}
          }
        }
      }

      return { ok: true, deletedCount, checkedCount, byType };
    }

    /* =========================================================
       فئات اللاعبين بالذكاء الاصطناعي + طابور المراجعة والنشر العام
       ========================================================= */
    getPublicCommunityCategories() {
      return Array.isArray(this.publicCommunityCategories) ? this.publicCommunityCategories.slice() : [];
    }

    async saveUserCustomCategory(entry) {
      const { sdk, db, auth } = await this.ensureReady({ requireAuth: true });
      const user = auth && auth.currentUser;
      if (!user || user.isAnonymous || !user.uid) {
        throw new Error("يرجى تسجيل الدخول بحساب جوجل لحفظ الفئة سحابياً.");
      }
      const safeId = sanitizeKey(entry.id || `aicat_${Date.now().toString(36)}`);
      const payload = {
        id: safeId,
        gameMode: String(entry.gameMode || "jeopardy"),
        actionType: entry.actionType === "expand" ? "expand" : "new",
        categoryName: String(entry.categoryName || "فئة خاصة").trim().slice(0, 80),
        targetCategoryId: String(entry.targetCategoryId || "").trim().slice(0, 80),
        icon: String(entry.icon || "✨").trim().slice(0, 8),
        color: String(entry.color || "#06b6d4").trim().slice(0, 16),
        description: String(entry.description || "").trim().slice(0, 220),
        questions: Array.isArray(entry.questions) ? entry.questions : [],
        submissionStatus: entry.submissionStatus || "private",
        createdAt: Number(entry.createdAt) || Date.now(),
        updatedAt: Date.now()
      };
      await sdk.dbMod.set(sdk.dbMod.ref(db, `users/${user.uid}/customCategories/${safeId}`), payload);
      return { ok: true, id: safeId, entry: payload };
    }

    async deleteUserCustomCategory(categoryId) {
      const { sdk, db, auth } = await this.ensureReady({ requireAuth: true });
      const user = auth && auth.currentUser;
      if (!user || user.isAnonymous || !user.uid) return { ok: false };
      const safeId = sanitizeKey(categoryId);
      if (!safeId) return { ok: false };
      await sdk.dbMod.remove(sdk.dbMod.ref(db, `users/${user.uid}/customCategories/${safeId}`));
      return { ok: true };
    }

    async submitCategoryForPublicReview(entry) {
      const { sdk, db, auth } = await this.ensureReady({ requireAuth: true });
      const user = auth && auth.currentUser;
      if (!user || user.isAnonymous || !user.uid) {
        return { ok: false, requiresLogin: true, error: "يرجى تسجيل الدخول بحساب جوجل لاقتراح الفئة للنشر العام." };
      }
      const submissionId = `sub_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const payload = {
        id: submissionId,
        sourceCustomId: sanitizeKey(entry.id || ""),
        submittedBy: {
          uid: user.uid,
          name: String(user.displayName || user.email || "لاعب تعليلة").trim().slice(0, 80),
          email: String(user.email || "").trim().slice(0, 120)
        },
        gameMode: String(entry.gameMode || "jeopardy"),
        actionType: entry.actionType === "expand" ? "expand" : "new",
        categoryName: String(entry.categoryName || "فئة مقترحة").trim().slice(0, 80),
        targetCategoryId: String(entry.targetCategoryId || "").trim().slice(0, 80),
        icon: String(entry.icon || "✨").trim().slice(0, 8),
        color: String(entry.color || "#06b6d4").trim().slice(0, 16),
        description: String(entry.description || "").trim().slice(0, 220),
        questions: Array.isArray(entry.questions) ? entry.questions : [],
        status: "pending",
        createdAt: Date.now()
      };
      await sdk.dbMod.set(sdk.dbMod.ref(db, `admin/pendingSubmissions/${submissionId}`), payload);
      // حفظ مرجع الطلب في حساب اللاعب لمتابعة حالته (قيد المراجعة / منشورة / مرفوضة) من الملف الشخصي
      try {
        await sdk.dbMod.set(sdk.dbMod.ref(db, `users/${user.uid}/mySubmissions/${submissionId}`), {
          id: submissionId,
          sourceCustomId: payload.sourceCustomId,
          gameMode: payload.gameMode,
          actionType: payload.actionType,
          categoryName: payload.categoryName,
          icon: payload.icon,
          questionsCount: payload.questions.length,
          status: "pending",
          rejectReason: "",
          createdAt: payload.createdAt
        });
        if (payload.sourceCustomId) {
          await sdk.dbMod.update(sdk.dbMod.ref(db, `users/${user.uid}/customCategories/${payload.sourceCustomId}`), {
            submissionId,
            submissionStatus: "pending"
          });
        }
      } catch (_trackErr) {}
      return { ok: true, submissionId, payload };
    }

    getMySubmissions() {
      return Array.isArray(this.mySubmissions) ? this.mySubmissions.slice() : [];
    }

    async refreshMySubmissions() {
      const curUser = this.getCurrentUser();
      if (!curUser || curUser.isAnonymous || !curUser.uid) {
        this.mySubmissions = [];
        this._emit("mySubmissions", []);
        return [];
      }
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return this.getMySubmissions();
      }
      try {
        const { sdk, db } = await this.ensureReady({ requireAuth: false });
        const { ref, get, update } = sdk.dbMod;
        const mySnap = await get(ref(db, `users/${curUser.uid}/mySubmissions`));
        const raw = mySnap.exists() ? mySnap.val() : {};
        const list = Object.keys(raw || {})
          .map((k) => ({ id: k, ...(raw[k] || {}) }))
          .filter((x) => x && x.id);

        // جلب الحالة الحية لكل طلب من admin/pendingSubmissions/{id} (مسموح لصاحب الطلب بالقراءة في قواعد Firebase)
        const hydrated = await Promise.all(
          list.map(async (item) => {
            try {
              const sSnap = await get(ref(db, `admin/pendingSubmissions/${item.id}`));
              if (sSnap && sSnap.exists()) {
                const live = sSnap.val() || {};
                const nextStatus = String(live.status || item.status || "pending");
                const nextReason = String(live.rejectReason || "");
                const nextPublicId = String(live.publicId || item.publicId || "");
                const nextReviewedAt = Number(live.reviewedAt) || Number(item.reviewedAt) || 0;
                if (
                  nextStatus !== item.status ||
                  nextReason !== (item.rejectReason || "") ||
                  nextPublicId !== (item.publicId || "")
                ) {
                  update(ref(db, `users/${curUser.uid}/mySubmissions/${item.id}`), {
                    status: nextStatus,
                    rejectReason: nextReason,
                    publicId: nextPublicId,
                    reviewedAt: nextReviewedAt
                  }).catch(() => {});
                }
                return {
                  ...item,
                  categoryName: live.categoryName || item.categoryName,
                  gameMode: live.gameMode || item.gameMode,
                  actionType: live.actionType || item.actionType,
                  icon: live.icon || item.icon,
                  questionsCount: Array.isArray(live.questions) ? live.questions.length : item.questionsCount || 0,
                  status: nextStatus,
                  rejectReason: nextReason,
                  publicId: nextPublicId,
                  reviewedAt: nextReviewedAt
                };
              }
            } catch (_subErr) {}
            return item;
          })
        );

        hydrated.sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
        this.mySubmissions = hydrated;
        this._emit("mySubmissions", hydrated);
        return hydrated;
      } catch (_err) {
        return this.getMySubmissions();
      }
    }

    async fetchAdminPendingSubmissions() {
      this._assertAdmin();
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      const snap = await sdk.dbMod.get(sdk.dbMod.ref(db, "admin/pendingSubmissions"));
      const raw = snap.exists() ? snap.val() : {};
      const list = Object.keys(raw || {})
        .map((k) => ({ id: k, ...(raw[k] || {}) }))
        .filter((x) => x && x.id)
        .sort((a, b) => {
          const ap = a.status === "pending" ? 0 : 1;
          const bp = b.status === "pending" ? 0 : 1;
          if (ap !== bp) return ap - bp;
          return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
        });
      const pendingCount = list.filter((x) => x.status === "pending").length;
      this.pendingSubmissionsCount = pendingCount;
      this._updateAdminPendingBadgeDom(pendingCount);
      return list;
    }

    async approvePendingSubmission(submissionId, editedSubmission) {
      this._assertAdmin();
      if (!submissionId) throw new Error("معرّف الطلب غير صالح.");
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      const { ref, get, set, update } = sdk.dbMod;

      const subRef = ref(db, `admin/pendingSubmissions/${submissionId}`);
      const snap = await get(subRef);
      if (!snap.exists()) throw new Error("الطلب غير موجود.");
      const orig = snap.val() || {};
      const merged = { ...orig, ...(editedSubmission || {}) };

      const questions = Array.isArray(merged.questions) ? merged.questions : [];
      if (questions.length === 0) {
        throw new Error("لا يمكن الموافقة على فئة فارغة بدون أسئلة.");
      }

      const gameMode = String(merged.gameMode || "jeopardy").trim();
      const publicId = sanitizeKey(merged.publicId || `pub_${gameMode}_${submissionId}`);
      const now = Date.now();

      const publicRecord = {
        id: publicId,
        submissionId,
        gameMode,
        actionType: merged.actionType === "expand" ? "expand" : "new",
        groupId: String(merged.groupId || "general-misc").trim().slice(0, 60),
        coverPhoto: String(merged.coverPhoto || "src/assets/brand/default-card-cover.webp").trim(),
        isActive: merged.isActive !== false,
        categoryName: String(merged.categoryName || "فئة مجتمعية").trim().slice(0, 80),
        targetCategoryId: String(merged.targetCategoryId || "").trim().slice(0, 80),
        icon: String(merged.icon || "✨").trim().slice(0, 8),
        color: String(merged.color || "#06b6d4").trim().slice(0, 16),
        description: String(merged.description || "").trim().slice(0, 220),
        submittedByName: String((merged.submittedBy && merged.submittedBy.name) || "مجتمع تعليلة").trim().slice(0, 60),
        questions,
        approvedAt: now,
        updatedAt: now,
        createdAt: Number(merged.createdAt) || now
      };

      // 1) نشر الفئة/الأسئلة على المسار العام ليراها جميع اللاعبين فوراً
      await set(ref(db, `publicCommunityCategories/${gameMode}/${publicId}`), publicRecord);

      // 2) تحديث حالة الطلب إلى approved مع حفظ النسخة النهائية المعدّلة
      await update(subRef, {
        gameMode,
        actionType: publicRecord.actionType,
        groupId: publicRecord.groupId,
        coverPhoto: publicRecord.coverPhoto,
        targetCategoryId: publicRecord.targetCategoryId,
        icon: publicRecord.icon,
        description: publicRecord.description,
        categoryName: publicRecord.categoryName,
        questions,
        status: "approved",
        publicId,
        reviewedAt: now
      });

      // 3) إشعار صاحب الطلب بالموافقة
      const submitterUid = merged.submittedBy && merged.submittedBy.uid;
      if (submitterUid) {
        try {
          const notifId = `notif_pub_${now.toString(36)}`;
          await set(ref(db, `userNotifications/${submitterUid}/${notifId}`), {
            id: notifId,
            type: "category_approved",
            message: `🎉 تمت الموافقة على فئتك «${publicRecord.categoryName}» (${questions.length} عنصر) ونشرها لجميع لاعبي تعليلة!`,
            read: false,
            createdAt: now
          });
        } catch (_err) {}
      }

      return { ok: true, publicId, publicRecord };
    }

    async rejectPendingSubmission(submissionId, reason = "") {
      this._assertAdmin();
      if (!submissionId) throw new Error("معرّف الطلب غير صالح.");
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      const { ref, get, set, update } = sdk.dbMod;

      const subRef = ref(db, `admin/pendingSubmissions/${submissionId}`);
      const snap = await get(subRef);
      if (!snap.exists()) throw new Error("الطلب غير موجود.");
      const orig = snap.val() || {};
      const cleanReason = String(reason || "").trim().slice(0, 240);
      const now = Date.now();

      await update(subRef, {
        status: "rejected",
        rejectReason: cleanReason,
        reviewedAt: now
      });

      const submitterUid = orig.submittedBy && orig.submittedBy.uid;
      if (submitterUid) {
        try {
          const notifId = `notif_rej_${now.toString(36)}`;
          const suffix = cleanReason ? ` السبب: ${cleanReason}` : "";
          await set(ref(db, `userNotifications/${submitterUid}/${notifId}`), {
            id: notifId,
            type: "category_rejected",
            message: `نعتذر، لم يتم نشر فئتك «${orig.categoryName || ""}» للعامة (تبقى محفوظة في حسابك الخاص).${suffix}`,
            read: false,
            createdAt: now
          });
        } catch (_err) {}
      }

      return { ok: true };
    }

    async savePendingSubmissionDraft(submissionId, edited) {
      this._assertAdmin();
      if (!submissionId) throw new Error("معرّف الطلب غير صالح.");
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      const patch = {
        gameMode: String(edited.gameMode || "jeopardy").trim(),
        actionType: edited.actionType === "expand" ? "expand" : "new",
        groupId: String(edited.groupId || "general-misc").trim().slice(0, 60),
        coverPhoto: String(edited.coverPhoto || "").trim(),
        categoryName: String(edited.categoryName || "فئة مقترحة").trim().slice(0, 80),
        targetCategoryId: String(edited.targetCategoryId || "").trim().slice(0, 80),
        icon: String(edited.icon || "✨").trim().slice(0, 8),
        color: String(edited.color || "#06b6d4").trim().slice(0, 16),
        description: String(edited.description || "").trim().slice(0, 220),
        questions: Array.isArray(edited.questions) ? edited.questions : [],
        updatedAt: Date.now()
      };
      await sdk.dbMod.update(sdk.dbMod.ref(db, `admin/pendingSubmissions/${submissionId}`), patch);
      return { ok: true, patch };
    }

    async restoreRejectedSubmission(submissionId) {
      this._assertAdmin();
      if (!submissionId) throw new Error("معرّف الطلب غير صالح.");
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      await sdk.dbMod.update(sdk.dbMod.ref(db, `admin/pendingSubmissions/${submissionId}`), {
        status: "pending",
        rejectReason: "",
        restoredAt: Date.now()
      });
      return { ok: true };
    }

    async deleteSubmissionPermanently(submissionId) {
      this._assertAdmin();
      if (!submissionId) throw new Error("معرّف الطلب غير صالح.");
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      await sdk.dbMod.remove(sdk.dbMod.ref(db, `admin/pendingSubmissions/${submissionId}`));
      return { ok: true };
    }

    async fetchAllPublicCommunityCategories() {
      this._assertAdmin();
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      const snap = await sdk.dbMod.get(sdk.dbMod.ref(db, "publicCommunityCategories"));
      const raw = snap.exists() ? snap.val() : {};
      const list = [];
      if (raw && typeof raw === "object") {
        Object.keys(raw).forEach((modeKey) => {
          const bucket = raw[modeKey];
          if (!bucket || typeof bucket !== "object") return;
          Object.keys(bucket).forEach((catId) => {
            const entry = bucket[catId];
            if (entry && typeof entry === "object") {
              list.push({
                id: catId,
                gameMode: entry.gameMode || modeKey,
                _origGameMode: modeKey,
                isActive: entry.isActive !== false,
                groupId: entry.groupId || "general-misc",
                coverPhoto: entry.coverPhoto || "src/assets/brand/default-card-cover.webp",
                ...entry
              });
            }
          });
        });
      }
      return list.sort((a, b) => (Number(b.approvedAt || b.updatedAt || b.createdAt) || 0) - (Number(a.approvedAt || a.updatedAt || a.createdAt) || 0));
    }

    async updatePublicCommunityCategory(origGameMode, publicId, edited) {
      this._assertAdmin();
      if (!publicId) throw new Error("معرّف الفئة المنشورة غير صالح.");
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      const { ref, set, remove } = sdk.dbMod;
      const oldMode = String(origGameMode || edited.gameMode || "jeopardy").trim();
      const newMode = String(edited.gameMode || oldMode).trim();
      const safeId = sanitizeKey(publicId);
      const questions = Array.isArray(edited.questions) ? edited.questions : [];
      if (questions.length === 0) throw new Error("يجب أن تحتوي الفئة على سؤال واحد على الأقل.");

      const record = {
        id: safeId,
        submissionId: edited.submissionId || "",
        gameMode: newMode,
        actionType: edited.actionType === "expand" ? "expand" : "new",
        groupId: String(edited.groupId || "general-misc").trim().slice(0, 60),
        coverPhoto: String(edited.coverPhoto || "src/assets/brand/default-card-cover.webp").trim(),
        isActive: edited.isActive !== false,
        categoryName: String(edited.categoryName || "فئة مجتمعية").trim().slice(0, 80),
        targetCategoryId: String(edited.targetCategoryId || "").trim().slice(0, 80),
        icon: String(edited.icon || "✨").trim().slice(0, 8),
        color: String(edited.color || "#06b6d4").trim().slice(0, 16),
        description: String(edited.description || "").trim().slice(0, 220),
        submittedByName: String(edited.submittedByName || "مجتمع تعليلة").trim().slice(0, 60),
        questions,
        approvedAt: Number(edited.approvedAt) || Date.now(),
        createdAt: Number(edited.createdAt) || Date.now(),
        updatedAt: Date.now()
      };

      await set(ref(db, `publicCommunityCategories/${newMode}/${safeId}`), record);
      if (oldMode && oldMode !== newMode) {
        try {
          await remove(ref(db, `publicCommunityCategories/${oldMode}/${safeId}`));
        } catch (_err) {}
      }
      return { ok: true, record };
    }

    async togglePublicCommunityCategoryActive(gameMode, publicId, isActive) {
      this._assertAdmin();
      if (!gameMode || !publicId) throw new Error("بيانات الفئة غير صالحة.");
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      await sdk.dbMod.update(sdk.dbMod.ref(db, `publicCommunityCategories/${gameMode}/${sanitizeKey(publicId)}`), {
        isActive: Boolean(isActive),
        updatedAt: Date.now()
      });
      return { ok: true, isActive: Boolean(isActive) };
    }

    async deletePublicCommunityCategory(gameMode, publicId) {
      this._assertAdmin();
      if (!gameMode || !publicId) throw new Error("بيانات الفئة غير صالحة.");
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      await sdk.dbMod.remove(sdk.dbMod.ref(db, `publicCommunityCategories/${gameMode}/${sanitizeKey(publicId)}`));
      return { ok: true };
    }

    /* =========================================================
       طبقة التعديلات الحية للفئات الرسمية والأسئلة (Live Overrides)
       ========================================================= */
    getAdminCategoryOverridesMap() {
      return { ...(this.adminCategoryOverrides || {}) };
    }

    getAdminCategoryOverride(categoryId) {
      const id = String(categoryId || "").trim();
      if (!id) return null;
      const map = this.adminCategoryOverrides || {};
      const direct = map[id] || map[sanitizeOverrideKey(id)] || map[sanitizeKey(id)] || null;
      if (direct) return direct;
      const keys = Object.keys(map);
      for (let i = 0; i < keys.length; i++) {
        const item = map[keys[i]];
        if (item && typeof item === "object" && String(item.categoryId || "").trim() === id) {
          return item;
        }
      }
      return null;
    }

    getAdminQuestionOverridesMap() {
      return { ...(this.adminQuestionOverrides || {}) };
    }

    getAdminQuestionOverride(categoryId) {
      const id = String(categoryId || "").trim();
      if (!id) return null;
      const map = this.adminQuestionOverrides || {};
      const candidates = [map[id], map[sanitizeOverrideKey(id)], map[sanitizeKey(id)]];
      for (let i = 0; i < candidates.length; i++) {
        if (candidates[i] && isCategoryBucketOverrideEntry(candidates[i])) {
          return candidates[i];
        }
      }
      return null;
    }

    getPerQuestionOverridesMap() {
      const raw = this.adminQuestionOverrides || {};
      const byId = new Map();
      Object.keys(raw).forEach((k) => {
        const entry = raw[k];
        if (!isPerQuestionOverrideEntry(entry)) return;
        const origId = String(entry.id || k).trim();
        if (!origId) return;
        const normalized = { ...entry, id: origId };
        byId.set(origId, normalized);
      });
      return byId;
    }

    getPerQuestionOverridesList() {
      return Array.from(this.getPerQuestionOverridesMap().values());
    }

    getPerQuestionOverrideById(questionId) {
      const id = String(questionId || "").trim();
      if (!id) return null;
      const raw = this.adminQuestionOverrides || {};
      const direct = raw[id] || raw[sanitizeOverrideKey(id)] || raw[sanitizeKey(id)] || null;
      if (direct && isPerQuestionOverrideEntry(direct)) {
        return { ...direct, id: String(direct.id || id).trim() };
      }
      return this.getPerQuestionOverridesMap().get(id) || null;
    }

    getPerQuestionOverridesForCategory(categoryId) {
      const cid = String(categoryId || "").trim();
      if (!cid) return [];
      return this.getPerQuestionOverridesList().filter(
        (entry) => entry && String(entry.categoryId || "").trim() === cid
      );
    }

    async bumpBankVersion() {
      this._assertAdmin();
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      const newVersion = Date.now();
      await sdk.dbMod.set(sdk.dbMod.ref(db, "config/bankVersion"), newVersion);
      this._saveLocalBankVersion(newVersion);
      this._saveCachedLiveOverrides();
      this._emit("bankVersion", {
        version: newVersion,
        updated: true,
        notifyPlayer: false,
        source: "admin-bump"
      });
      return { ok: true, bankVersion: newVersion };
    }

    async _fetchAndApplyLatestBankOverrides(remoteVersion, { notifyPlayer = false, source = "sync" } = {}) {
      if (this._bankSyncInFlight) {
        const queuedVer = Number.isFinite(Number(remoteVersion)) && Number(remoteVersion) > 0 ? Math.floor(Number(remoteVersion)) : 0;
        if (queuedVer > 0 && queuedVer !== this.bankVersion) {
          this._queuedBankSync = { remoteVersion: queuedVer, notifyPlayer: Boolean(notifyPlayer), source };
        }
        return { ok: true, updated: false, version: this.bankVersion || 0, queued: true };
      }
      this._bankSyncInFlight = true;
      const runPromise = (async () => {
        try {
          const { sdk, db } = await this.ensureReady({ requireAuth: false });
          const [catSnap, qSnap] = await Promise.all([
            sdk.dbMod.get(sdk.dbMod.ref(db, "admin/categoryOverrides")),
            sdk.dbMod.get(sdk.dbMod.ref(db, "admin/questionOverrides"))
          ]);
          const rawCats = catSnap && catSnap.exists() ? catSnap.val() : {};
          const rawQs = qSnap && qSnap.exists() ? qSnap.val() : {};

          const prevVersion = this._loadLocalBankVersion();
          this.adminCategoryOverrides = rawCats && typeof rawCats === "object" ? { ...rawCats } : {};
          this.adminQuestionOverrides = rawQs && typeof rawQs === "object" ? { ...rawQs } : {};
          if (Number.isFinite(Number(remoteVersion)) && Number(remoteVersion) > 0) {
            this._saveLocalBankVersion(Number(remoteVersion));
          }
          this._saveCachedLiveOverrides();

          const perQCount = this.getPerQuestionOverridesList().length;
          const catCount = Object.keys(this.adminCategoryOverrides).length;

          this._emit("liveOverrides", {
            categoryOverrides: this.adminCategoryOverrides,
            questionOverrides: this.adminQuestionOverrides,
            bankVersion: this.bankVersion
          });
          this._emit("bankVersion", {
            version: this.bankVersion,
            previousVersion: prevVersion,
            updated: true,
            notifyPlayer: Boolean(notifyPlayer),
            source,
            perQuestionOverridesCount: perQCount,
            categoryOverridesCount: catCount
          });

          if (window.SeenJeemCategoryBrowser && typeof window.SeenJeemCategoryBrowser.clearCoverCache === "function") {
            try {
              window.SeenJeemCategoryBrowser.clearCoverCache();
            } catch (_e) {}
          }
          if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.refreshCustomPacks === "function") {
            try {
              window.SeenJeemHostBridge.refreshCustomPacks();
            } catch (_err) {}
          }
          return {
            ok: true,
            updated: true,
            version: this.bankVersion,
            perQuestionOverridesCount: perQCount,
            categoryOverridesCount: catCount
          };
        } finally {
          this._bankSyncInFlight = false;
          const nextQueued = this._queuedBankSync;
          this._queuedBankSync = null;
          if (nextQueued && nextQueued.remoteVersion && nextQueued.remoteVersion !== this.bankVersion) {
            this._fetchAndApplyLatestBankOverrides(nextQueued.remoteVersion, {
              notifyPlayer: nextQueued.notifyPlayer,
              source: nextQueued.source || "realtime"
            }).catch(() => {});
          }
        }
      })();
      this._bankSyncPromise = runPromise;
      return runPromise;
    }

    /**
     * قراءة config/bankVersion مباشرة من Firebase (دون كاش) ومقارنتها بالنسخة المحلية
     * وتحديث admin/questionOverrides و admin/categoryOverrides تلقائياً عند أي اختلاف
     */
    async syncBankOverridesByVersion({ source = "startup", forceFetchIfUncached = true, force = false } = {}) {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return { ok: false, updated: false, offline: true, version: this.bankVersion || 0 };
      }
      if (this._idbHydrationPromise) {
        try {
          await this._idbHydrationPromise;
        } catch (_e) {}
      }
      const { sdk, db } = await this.ensureReady({ requireAuth: false });
      const verSnap = await sdk.dbMod.get(sdk.dbMod.ref(db, "config/bankVersion"));
      const rawVer = verSnap && verSnap.exists() ? verSnap.val() : 0;
      const remoteVer = Number.isFinite(Number(rawVer)) && Number(rawVer) > 0 ? Math.floor(Number(rawVer)) : 0;
      const localVer = this._loadLocalBankVersion();

      const versionChanged = remoteVer !== localVer;
      const needsInitialHydration = forceFetchIfUncached && !this._hasCachedOverrides;

      if (force || versionChanged || needsInitialHydration) {
        const shouldNotify = Boolean(localVer > 0 && remoteVer > 0 && remoteVer !== localVer);
        return this._fetchAndApplyLatestBankOverrides(remoteVer, {
          notifyPlayer: shouldNotify,
          source
        });
      }

      return { ok: true, updated: false, version: localVer };
    }

    async waitForBankSync(timeoutMs = 4500) {
      const pending = this._bankSyncPromise;
      if (!pending) return { ok: true, updated: false, version: this.bankVersion || 0 };
      let timerId = null;
      try {
        return await Promise.race([
          pending.catch(() => ({ ok: false, updated: false })),
          new Promise((resolve) => {
            timerId = setTimeout(
              () => resolve({ ok: true, timedOut: true, version: this.bankVersion || 0 }),
              timeoutMs
            );
          })
        ]);
      } finally {
        if (timerId !== null) clearTimeout(timerId);
      }
    }

    async ensureFreshBankBeforeRound(timeoutMs = 4500) {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return { ok: false, updated: false, offline: true };
      }
      let timerId = null;
      try {
        const task = this._bankSyncInFlight && this._bankSyncPromise
          ? this._bankSyncPromise
          : this.syncBankOverridesByVersion({ source: "pre-round", forceFetchIfUncached: true });
        return await Promise.race([
          task.catch(() => ({ ok: false, updated: false })),
          new Promise((resolve) => {
            timerId = setTimeout(() => resolve({ ok: true, timedOut: true }), timeoutMs);
          })
        ]);
      } catch (_err) {
        return { ok: false, updated: false };
      } finally {
        if (timerId !== null) clearTimeout(timerId);
      }
    }

    /**
     * تحليل ملف taaleelah-bank.json (أو CSV / questions.js) وحساب الفروقات الذكية
     * مقابل البنك الأساسي المدمج + التعديلات الحالية على Firebase Realtime Database
     */
    async prepareSmartBankDiff(fileEntries, options = {}) {
      this._assertAdmin();
      const lbs = window.AlMaidanLocalBankStore;
      if (!lbs || typeof lbs.parseUploadedFiles !== "function") {
        throw new Error("وحدة تحليل ملفات البنك (localBankStore.js) غير متوفرة.");
      }
      const parsedUpload = lbs.parseUploadedFiles(fileEntries, options);

      // 1) جلب البنك الأساسي الحقيقي (بدون النسخة المحلية للمشرف وبدون overrides)
      let baseCategories = Array.isArray(options.baseCategories) ? options.baseCategories : null;
      if (!baseCategories) {
        const bridge = window.SeenJeemHostBridge;
        if (bridge && typeof bridge.getTrueBaseOfficialCategoriesAsync === "function") {
          baseCategories = await bridge.getTrueBaseOfficialCategoriesAsync();
        } else if (bridge && typeof bridge.getRawOfficialCategories === "function") {
          baseCategories = bridge.getRawOfficialCategories();
        } else {
          baseCategories = [];
        }
      }

      // 2) جلب أحدث تعديلات Firebase الحالية لضمان دقة حساب الفروقات (عدم إعادة رفع ما تم رفعه مسبقاً)
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      let serverCatOverrides = this.adminCategoryOverrides || {};
      let serverQOverrides = this.adminQuestionOverrides || {};
      try {
        const [catSnap, qSnap] = await Promise.all([
          sdk.dbMod.get(sdk.dbMod.ref(db, "admin/categoryOverrides")),
          sdk.dbMod.get(sdk.dbMod.ref(db, "admin/questionOverrides"))
        ]);
        serverCatOverrides = catSnap && catSnap.exists() && typeof catSnap.val() === "object" ? catSnap.val() : {};
        serverQOverrides = qSnap && qSnap.exists() && typeof qSnap.val() === "object" ? qSnap.val() : {};
        this.adminCategoryOverrides = { ...serverCatOverrides };
        this.adminQuestionOverrides = { ...serverQOverrides };
      } catch (err) {
        throw new Error(formatFirebaseSyncError(err));
      }

      const diff = computeSmartBankFirebaseDiff(parsedUpload, baseCategories, serverCatOverrides, serverQOverrides);
      return {
        ...diff,
        parsedUpload
      };
    }

    /**
     * رفع الفروقات فقط (Diff) إلى Firebase Realtime Database على دفعات صغيرة (50-100 عنصر لكل دفعة)
     * باستخدام update() مع شريط تقدّم وتحديث config/bankVersion فور النجاح
     */
    async publishSmartBankDiff(
      diff,
      {
        batchSize = DEFAULT_SYNC_BATCH_SIZE,
        onProgress = null,
        forceBumpVersion = false,
        onBeforeBumpVersion = null,
        skipHostRefresh = false
      } = {}
    ) {
      this._assertAdmin();
      if (!diff || typeof diff !== "object") {
        throw new Error("لا توجد بيانات فروقات صالحة للرفع.");
      }

      const safeBatchSize = Math.max(50, Math.min(100, Math.floor(Number(batchSize) || DEFAULT_SYNC_BATCH_SIZE)));
      const catUpdates = diff.categoryUpdates && typeof diff.categoryUpdates === "object" ? diff.categoryUpdates : {};
      const qUpdates = diff.questionUpdates && typeof diff.questionUpdates === "object" ? diff.questionUpdates : {};
      const catKeys = Object.keys(catUpdates);
      const qKeys = Object.keys(qUpdates);
      const totalItems = catKeys.length + qKeys.length;
      const finalSummary = diff.summary && typeof diff.summary === "object" ? { ...diff.summary } : null;

      const emitProgress = (info) => {
        if (typeof onProgress === "function") {
          try {
            onProgress(info);
          } catch (_e) {}
        }
      };

      if (totalItems === 0 && !forceBumpVersion) {
        return {
          ok: true,
          noChanges: true,
          bankVersion: this.bankVersion || 0,
          totalBatches: 0,
          totalUploadedItems: 0,
          summary: finalSummary
        };
      }

      let sdk;
      let db;
      let auth;
      try {
        const ready = await this.ensureReady({ requireAuth: true });
        sdk = ready.sdk;
        db = ready.db;
        auth = ready.auth;
      } catch (err) {
        throw new Error(formatFirebaseSyncError(err));
      }

      if (!auth || !auth.currentUser || auth.currentUser.isAnonymous) {
        throw new Error(
          "❌ تم رفض الرفع (PERMISSION_DENIED): يجب تسجيل الدخول بحساب الأدمن المعتمد في Google قبل نشر التعديلات على Firebase."
        );
      }

      const catBatchCount = Math.ceil(catKeys.length / safeBatchSize);
      const qBatchCount = Math.ceil(qKeys.length / safeBatchSize);
      const totalBatches = catBatchCount + qBatchCount;
      let completedBatches = 0;
      let completedItems = 0;

      const shouldEmitBatchProgress = () =>
        completedBatches === 1 || completedBatches === totalBatches || completedBatches % 3 === 0;

      this._isAdminUploading = true;

      emitProgress({
        phase: "starting",
        completedItems: 0,
        totalItems,
        completedBatches: 0,
        totalBatches,
        percent: 2,
        label: `⏳ جاري تهيئة رفع ${totalItems} تعديلاً على ${Math.max(1, totalBatches)} دفعة إلى Firebase...`
      });

      try {
        // 1) رفع الفئات المعدّلة أو الجديدة على دفعات مباشرة دون مضاعفة الكائنات في الذاكرة
        for (let offset = 0; offset < catKeys.length; offset += safeBatchSize) {
          const sliceKeys = catKeys.slice(offset, offset + safeBatchSize);
          const batchPayload = {};
          for (let j = 0; j < sliceKeys.length; j++) {
            const k = sliceKeys[j];
            batchPayload[k] = catUpdates[k];
          }
          const batchCount = sliceKeys.length;
          await sdk.dbMod.update(sdk.dbMod.ref(db, "admin/categoryOverrides"), batchPayload);
          for (let j = 0; j < sliceKeys.length; j++) {
            const k = sliceKeys[j];
            if (batchPayload[k] === null) {
              delete this.adminCategoryOverrides[k];
            } else {
              this.adminCategoryOverrides[k] = batchPayload[k];
            }
            delete catUpdates[k];
          }
          completedBatches++;
          completedItems += batchCount;
          if (shouldEmitBatchProgress()) {
            const percent = Math.min(92, Math.max(5, Math.round((completedItems / Math.max(1, totalItems)) * 90)));
            emitProgress({
              phase: "categories",
              completedItems,
              totalItems,
              completedBatches,
              totalBatches,
              percent,
              label: `📂 جاري رفع الفئات (دفعة ${completedBatches} من ${totalBatches} — ${completedItems} / ${totalItems} عنصر)...`
            });
          }
        }

        // 2) رفع الأسئلة المعدّلة أو الجديدة على دفعات مع تحديث شريط التقدّم كل 3 دفعات (والأولى والأخيرة)
        for (let offset = 0; offset < qKeys.length; offset += safeBatchSize) {
          const sliceKeys = qKeys.slice(offset, offset + safeBatchSize);
          const batchPayload = {};
          for (let j = 0; j < sliceKeys.length; j++) {
            const k = sliceKeys[j];
            batchPayload[k] = qUpdates[k];
          }
          const batchCount = sliceKeys.length;
          await sdk.dbMod.update(sdk.dbMod.ref(db, "admin/questionOverrides"), batchPayload);
          for (let j = 0; j < sliceKeys.length; j++) {
            const k = sliceKeys[j];
            if (batchPayload[k] === null) {
              delete this.adminQuestionOverrides[k];
            } else {
              this.adminQuestionOverrides[k] = batchPayload[k];
            }
            delete qUpdates[k];
          }
          completedBatches++;
          completedItems += batchCount;
          if (shouldEmitBatchProgress()) {
            const percent = Math.min(94, Math.max(8, Math.round((completedItems / Math.max(1, totalItems)) * 92)));
            emitProgress({
              phase: "questions",
              completedItems,
              totalItems,
              completedBatches,
              totalBatches,
              percent,
              label: `📝 جاري رفع الأسئلة (دفعة ${completedBatches} من ${totalBatches} — ${completedItems} / ${totalItems} عنصر)...`
            });
          }
        }

        // 3) تفريغ جميع المراجع الثقيلة قبل تحديث config/bankVersion ومنح المتصفح فرصة لتحرير الذاكرة
        catKeys.length = 0;
        qKeys.length = 0;
        try {
          diff.categoryUpdates = null;
          diff.questionUpdates = null;
        } catch (_e) {}
        if (typeof onBeforeBumpVersion === "function") {
          try {
            onBeforeBumpVersion();
          } catch (_e2) {}
        }
        await new Promise((r) => setTimeout(r, 0));

        // 4) تحديث config/bankVersion فوراً لكسر الكاش عند جميع اللاعبين
        emitProgress({
          phase: "version",
          completedItems: totalItems,
          totalItems,
          completedBatches,
          totalBatches,
          percent: 97,
          label: "🚀 جاري تحديث إصدار البنك (config/bankVersion) لإجبار التحديث لدى جميع اللاعبين..."
        });

        const prevBankVersion = this._loadLocalBankVersion();
        const newBankVersion = Date.now();
        // حفظ الإصدار محلياً قبل set() لمنع مستمع onValue المحلي من سحب 33,000 سؤال تلقائياً على جهاز الأدمن
        this._saveLocalBankVersion(newBankVersion);
        try {
          await sdk.dbMod.set(sdk.dbMod.ref(db, "config/bankVersion"), newBankVersion);
        } catch (verErr) {
          this._saveLocalBankVersion(prevBankVersion);
          throw verErr;
        }

        // حفظ الكاش الموحّد في IndexedDB بدون تجميد localStorage
        this._saveCachedLiveOverrides();

        // تحديث dataVersion كذلك للتوافق مع النظام السابق
        if (typeof this.bumpDataVersion === "function") {
          try {
            await this.bumpDataVersion();
          } catch (_e) {}
        }

        if (!skipHostRefresh) {
          this._emit("liveOverrides", {
            categoryOverrides: this.adminCategoryOverrides,
            questionOverrides: this.adminQuestionOverrides,
            bankVersion: newBankVersion
          });
          this._emit("bankVersion", {
            version: newBankVersion,
            updated: true,
            notifyPlayer: false,
            source: "admin-smart-diff"
          });

          if (window.SeenJeemCategoryBrowser && typeof window.SeenJeemCategoryBrowser.clearCoverCache === "function") {
            try {
              window.SeenJeemCategoryBrowser.clearCoverCache();
            } catch (_e) {}
          }
          if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.refreshCustomPacks === "function") {
            try {
              window.SeenJeemHostBridge.refreshCustomPacks();
            } catch (_err) {}
          }
        }

        emitProgress({
          phase: "done",
          completedItems: totalItems,
          totalItems,
          completedBatches,
          totalBatches,
          percent: 100,
          label: `✅ تم النشر لجميع اللاعبين بنجاح (إصدار #${newBankVersion})`
        });

        return {
          ok: true,
          noChanges: false,
          bankVersion: newBankVersion,
          totalBatches,
          totalUploadedItems: totalItems,
          summary: finalSummary
        };
      } catch (err) {
        throw new Error(formatFirebaseSyncError(err));
      } finally {
        this._isAdminUploading = false;
      }
    }

    /**
     * فحص وتجهيز قائمة مفاتيح «سين جيم» المدمجة في admin/questionOverrides تمهيداً للنسخ الاحتياطي والتنظيف الانتقائي
     * مع حماية كاملة لجميع مفاتيح برا السالفة (bs_*) وتحدي الجمهور (crowd-*) والمافيا وباقي الأطوار.
     */
    async prepareSeenJeemOverridesCleanup() {
      this._assertAdmin();
      let sdk;
      let db;
      let auth;
      try {
        const ready = await this.ensureReady({ requireAuth: true });
        sdk = ready.sdk;
        db = ready.db;
        auth = ready.auth;
      } catch (err) {
        throw new Error(formatFirebaseSyncError(err));
      }

      if (!auth || !auth.currentUser || auth.currentUser.isAnonymous) {
        throw new Error(
          "❌ تم رفض العملية (PERMISSION_DENIED): يجب تسجيل الدخول بحساب الأدمن المعتمد في Google قبل تنظيف تعديلات Firebase."
        );
      }

      // 1) قراءة قائمة فئات «سين جيم» المدمجة حالياً من data/seen-jeem/manifest.json
      const manifestUrl = `./data/seen-jeem/manifest.json?v=${Date.now()}`;
      let manifest;
      try {
        const mRes = await fetch(manifestUrl, { cache: "no-store" });
        if (!mRes.ok) throw new Error(`HTTP ${mRes.status}`);
        manifest = await mRes.json();
      } catch (mErr) {
        throw new Error(
          `❌ تعذّر قراءة قائمة الفئات المدمجة من data/seen-jeem/manifest.json: ${(mErr && mErr.message) || mErr}`
        );
      }

      const bundledCategoryIds = Array.isArray(manifest && manifest.categoryOrder)
        ? manifest.categoryOrder.map((id) => String(id || "").trim()).filter(Boolean)
        : [];
      if (bundledCategoryIds.length === 0) {
        throw new Error("❌ قائمة الفئات المدمجة في data/seen-jeem/manifest.json فارغة — تم إيقاف التنظيف لحماية البيانات.");
      }

      // 2) جلب أحدث نسخة كاملة من admin/questionOverrides من Firebase للنسخ الاحتياطي والتصنيف الدقيق
      let serverQOverrides = {};
      try {
        const qSnap = await sdk.dbMod.get(sdk.dbMod.ref(db, "admin/questionOverrides"));
        serverQOverrides = qSnap && qSnap.exists() && typeof qSnap.val() === "object" ? qSnap.val() : {};
      } catch (err) {
        throw new Error(formatFirebaseSyncError(err));
      }

      const classified = classifySeenJeemOverridesForCleanup(serverQOverrides, bundledCategoryIds);
      return {
        ...classified,
        rawOverrides: serverQOverrides
      };
    }

    /**
     * حذف مفاتيح «سين جيم» المدمجة فقط من admin/questionOverrides على دفعات (1,000 مفتاح لكل دفعة)
     * عبر update(ref(db, "admin/questionOverrides"), batchPayload) ثم تحديث config/bankVersion.
     */
    async executeSeenJeemOverridesCleanup(keysToDelete, { batchSize = 1000, onProgress = null } = {}) {
      this._assertAdmin();
      const rawList = Array.isArray(keysToDelete) ? keysToDelete : [];
      // طبقة حماية إضافية قبل أي كتابة: رفض أي مفتاح يبدأ ببادئة طور آخر
      const safeKeys = rawList.filter((k) => {
        const s = String(k || "").trim();
        return Boolean(s) && !/^(bs_|crowd-|mafia_)/i.test(s);
      });

      const emitProgress = (info) => {
        if (typeof onProgress === "function") {
          try {
            onProgress(info);
          } catch (_e) {}
        }
      };

      if (safeKeys.length === 0) {
        return {
          ok: true,
          deletedCount: 0,
          totalBatches: 0,
          bankVersion: this.bankVersion || 0
        };
      }

      let sdk;
      let db;
      let auth;
      try {
        const ready = await this.ensureReady({ requireAuth: true });
        sdk = ready.sdk;
        db = ready.db;
        auth = ready.auth;
      } catch (err) {
        throw new Error(formatFirebaseSyncError(err));
      }

      if (!auth || !auth.currentUser || auth.currentUser.isAnonymous) {
        throw new Error(
          "❌ تم رفض التنظيف (PERMISSION_DENIED): يجب تسجيل الدخول بحساب الأدمن المعتمد في Google قبل الحذف من Firebase."
        );
      }

      const safeBatchSize = Math.max(100, Math.min(1000, Math.floor(Number(batchSize) || 1000)));
      const totalItems = safeKeys.length;
      const totalBatches = Math.ceil(totalItems / safeBatchSize);
      let completedBatches = 0;
      let completedItems = 0;

      this._isAdminUploading = true;

      emitProgress({
        phase: "starting",
        completedItems: 0,
        totalItems,
        completedBatches: 0,
        totalBatches,
        percent: 2,
        label: `🧹 جاري بدء تنظيف ${totalItems.toLocaleString("en-US")} مفتاحاً لسين جيم على ${totalBatches} دفعة...`
      });

      try {
        const overridesRef = sdk.dbMod.ref(db, "admin/questionOverrides");
        for (let offset = 0; offset < totalItems; offset += safeBatchSize) {
          const slice = safeKeys.slice(offset, offset + safeBatchSize);
          const batchPayload = {};
          for (let j = 0; j < slice.length; j++) {
            batchPayload[slice[j]] = null;
          }

          await sdk.dbMod.update(overridesRef, batchPayload);

          for (let j = 0; j < slice.length; j++) {
            if (this.adminQuestionOverrides && Object.prototype.hasOwnProperty.call(this.adminQuestionOverrides, slice[j])) {
              delete this.adminQuestionOverrides[slice[j]];
            }
          }

          completedBatches++;
          completedItems += slice.length;
          const percent = Math.min(95, Math.max(4, Math.round((completedItems / Math.max(1, totalItems)) * 93)));
          emitProgress({
            phase: "deleting",
            completedItems,
            totalItems,
            completedBatches,
            totalBatches,
            percent,
            label: `🧹 جاري تنظيف تعديلات سين جيم المدمجة (دفعة ${completedBatches} من ${totalBatches} — ${completedItems.toLocaleString("en-US")} / ${totalItems.toLocaleString("en-US")})...`
          });
        }

        // تحديث config/bankVersion فوراً لكسر الكاش عند جميع اللاعبين
        emitProgress({
          phase: "version",
          completedItems: totalItems,
          totalItems,
          completedBatches,
          totalBatches,
          percent: 98,
          label: "🚀 جاري تحديث إصدار البنك (config/bankVersion)..."
        });

        const prevBankVersion = this._loadLocalBankVersion();
        const newBankVersion = Date.now();
        this._saveLocalBankVersion(newBankVersion);
        try {
          await sdk.dbMod.set(sdk.dbMod.ref(db, "config/bankVersion"), newBankVersion);
        } catch (verErr) {
          this._saveLocalBankVersion(prevBankVersion);
          throw verErr;
        }

        this._saveCachedLiveOverrides();

        if (typeof this.bumpDataVersion === "function") {
          try {
            await this.bumpDataVersion();
          } catch (_e) {}
        }

        this._emit("liveOverrides", {
          categoryOverrides: this.adminCategoryOverrides,
          questionOverrides: this.adminQuestionOverrides,
          bankVersion: newBankVersion
        });
        this._emit("bankVersion", {
          version: newBankVersion,
          updated: true,
          notifyPlayer: false,
          source: "admin-seen-jeem-cleanup"
        });

        emitProgress({
          phase: "done",
          completedItems: totalItems,
          totalItems,
          completedBatches,
          totalBatches,
          percent: 100,
          label: `✅ اكتمل تنظيف ${totalItems.toLocaleString("en-US")} مفتاحاً لسين جيم بنجاح (إصدار #${newBankVersion})`
        });

        return {
          ok: true,
          deletedCount: totalItems,
          totalBatches,
          bankVersion: newBankVersion
        };
      } catch (err) {
        throw new Error(formatFirebaseSyncError(err));
      } finally {
        this._isAdminUploading = false;
      }
    }

    async saveAdminCategoryOverride(categoryId, data, { bumpVersion = true } = {}) {
      this._assertAdmin();
      const rawId = String(categoryId || "").trim();
      if (!rawId) throw new Error("معرّف الفئة غير صالح.");
      const safeId = sanitizeOverrideKey(rawId);
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      const prev = this.getAdminCategoryOverride(rawId) || {};
      const safeData = data && typeof data === "object" ? data : {};

      // تحديد الحالة النهائية بدقة: إظهار/نشر الفئة (isActive: true أو archived: false أو status: "published") يلغي الأرشفة فوراً
      const rawStatus = typeof safeData.status === "string" ? safeData.status.trim().toLowerCase() : "";
      let nextArchived = false;
      let nextIsActive = true;
      if (safeData.archived === true || rawStatus === "archived") {
        nextArchived = true;
        nextIsActive = false;
      } else if (safeData.archived === false || rawStatus === "published") {
        nextArchived = false;
        nextIsActive = safeData.isActive === false ? false : true;
      } else if (rawStatus === "draft") {
        nextArchived = false;
        nextIsActive = false;
      } else if (safeData.isActive === true) {
        nextArchived = false;
        nextIsActive = true;
      } else if (safeData.isActive === false) {
        nextArchived = false;
        nextIsActive = false;
      } else {
        const resolvedPrev = resolveCategoryStatus(prev);
        nextArchived = resolvedPrev.archived;
        nextIsActive = resolvedPrev.isActive;
      }

      const payload = {
        categoryId: rawId,
        gameMode: String(safeData.gameMode !== undefined ? safeData.gameMode : prev.gameMode || "jeopardy").trim(),
        name: String(safeData.name !== undefined ? safeData.name : prev.name || "").trim().slice(0, 90),
        description: String(safeData.description !== undefined ? safeData.description : prev.description || "").trim().slice(0, 240),
        icon: String(safeData.icon !== undefined ? safeData.icon : prev.icon || "").trim().slice(0, 8),
        color: String(safeData.color !== undefined ? safeData.color : prev.color || "").trim().slice(0, 24),
        groupId: String(safeData.groupId !== undefined ? safeData.groupId : prev.groupId || "").trim().slice(0, 60),
        coverPhoto: String(safeData.coverPhoto !== undefined ? safeData.coverPhoto : prev.coverPhoto || "").trim(),
        status: nextArchived ? "archived" : nextIsActive ? "published" : "draft",
        isActive: nextIsActive,
        updatedAt: Date.now()
      };
      if (nextArchived) {
        payload.archived = true;
        payload.isActive = false;
      }
      if (safeData._isNewCategory === true || prev._isNewCategory === true) {
        payload._isNewCategory = true;
      }
      const rawEntityType = safeData.entityType !== undefined ? safeData.entityType : prev.entityType;
      if (typeof rawEntityType === "string" && rawEntityType.trim()) {
        payload.entityType = rawEntityType.trim().toLowerCase().slice(0, 24);
      }
      const rawGroupSlug = safeData.groupSlug !== undefined ? safeData.groupSlug : prev.groupSlug;
      if (typeof rawGroupSlug === "string" && rawGroupSlug.trim()) {
        payload.groupSlug = rawGroupSlug.trim().slice(0, 60);
      }
      const rawPaths = safeData.paths && typeof safeData.paths === "object"
        ? safeData.paths
        : prev.paths && typeof prev.paths === "object"
          ? prev.paths
          : null;
      if (rawPaths) {
        payload.paths = {
          dataFile: String(rawPaths.dataFile || "").trim().slice(0, 180),
          coverPath: String(rawPaths.coverPath || "").trim().slice(0, 180),
          assetsPath: String(rawPaths.assetsPath || "").trim().slice(0, 180)
        };
      }
      if (safeData.emptyScaffold === true || (safeData.emptyScaffold === undefined && prev.emptyScaffold === true)) {
        payload.emptyScaffold = true;
      }
      const rawCreatedAt = safeData.createdAt !== undefined ? safeData.createdAt : prev.createdAt;
      if (rawCreatedAt && Number.isFinite(Number(rawCreatedAt))) {
        payload.createdAt = Math.round(Number(rawCreatedAt));
      }
      const rawVisualType = safeData.visualType !== undefined ? safeData.visualType : prev.visualType;
      if (typeof rawVisualType === "string" && rawVisualType.trim() && rawVisualType.trim() !== "normal") {
        payload.visualType = rawVisualType.trim().toLowerCase();
      }
      const rawSortOrder = safeData.sortOrder !== undefined ? safeData.sortOrder : prev.sortOrder;
      if (rawSortOrder !== undefined && rawSortOrder !== null && rawSortOrder !== "" && Number.isFinite(Number(rawSortOrder))) {
        payload.sortOrder = Math.round(Number(rawSortOrder));
      }
      try {
        await sdk.dbMod.set(sdk.dbMod.ref(db, `admin/categoryOverrides/${safeId}`), payload);
      } catch (err) {
        throw new Error(formatFirebaseSyncError(err));
      }
      this.adminCategoryOverrides = { ...(this.adminCategoryOverrides || {}), [safeId]: payload };
      this._saveCachedLiveOverrides();

      // إذا أُعيد نشر الفئة، ننظّف أي إخفاء قديم عالق لها في config/siteSettings/categoryOverrides
      if (payload.isActive === true && !payload.archived) {
        const siteCatOv = this.siteSettings && this.siteSettings.categoryOverrides ? this.siteSettings.categoryOverrides : {};
        if (siteCatOv[rawId] === "hidden" || siteCatOv[safeId] === "hidden") {
          const nextSiteOv = { ...siteCatOv };
          delete nextSiteOv[rawId];
          delete nextSiteOv[safeId];
          delete nextSiteOv[sanitizeKey(rawId)];
          try {
            await this.saveSiteSettings({ categoryOverrides: nextSiteOv });
          } catch (_e) {}
        }
      }

      // مزامنة حالة الفئة في النسخة المحلية (إن كانت مفعّلة) دون المساس بأي سؤال
      await this._syncLocalBankCategoryStatuses({ [rawId]: { isActive: payload.isActive, archived: Boolean(payload.archived) } }).catch(() => {});

      if (bumpVersion) {
        try {
          await this.bumpBankVersion();
        } catch (_err) {}
        if (typeof this.bumpDataVersion === "function") {
          try {
            await this.bumpDataVersion();
          } catch (_err) {}
        }
      }
      this._emit("liveOverrides", {
        categoryOverrides: this.adminCategoryOverrides,
        questionOverrides: this.adminQuestionOverrides,
        bankVersion: this.bankVersion
      });
      if (window.SeenJeemCategoryBrowser && typeof window.SeenJeemCategoryBrowser.clearCoverCache === "function") {
        try {
          window.SeenJeemCategoryBrowser.clearCoverCache();
        } catch (_e) {}
      }
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.refreshCustomPacks === "function") {
        window.SeenJeemHostBridge.refreshCustomPacks();
      }
      return { ok: true, payload };
    }

    async _syncLocalBankCategoryStatuses(statusByCatId = {}) {
      const lbs = window.AlMaidanLocalBankStore;
      if (!lbs || typeof lbs.getCategories !== "function" || typeof lbs.saveBank !== "function") return false;
      const keys = Object.keys(statusByCatId || {});
      if (keys.length === 0) return false;
      const cats = lbs.getCategories();
      if (!Array.isArray(cats) || cats.length === 0) return false;
      let changed = false;
      const nextCats = cats.map((cat) => {
        if (!cat || !cat.id) return cat;
        const st = statusByCatId[String(cat.id).trim()];
        if (!st) return cat;
        const desiredActive = st.archived ? false : st.isActive !== false;
        const currentActive = cat.isActive !== false && cat.archived !== true;
        if (currentActive === desiredActive && Boolean(cat.archived) === Boolean(st.archived)) return cat;
        changed = true;
        const updated = { ...cat };
        if (desiredActive) {
          delete updated.isActive;
          delete updated.archived;
        } else {
          updated.isActive = false;
          if (st.archived) updated.archived = true;
          else delete updated.archived;
        }
        return updated;
      });
      if (!changed) return false;
      try {
        await lbs.saveBank(nextCats, { source: "status-sync" });
        return true;
      } catch (_err) {
        return false;
      }
    }

    /**
     * تحديث حالة مجموعة فئات دفعة واحدة (إظهار/نشر أو أرشفة/إخفاء أو مسودة) في Firebase + IndexedDB + النسخة المحلية
     * بدون حذف أو تعديل أي سؤال من admin/questionOverrides.
     */
    async batchUpdateCategoryStatuses(entries = [], { bumpVersion = true, onProgress = null } = {}) {
      this._assertAdmin();
      const list = Array.isArray(entries) ? entries.filter((e) => e && e.categoryId) : [];
      if (list.length === 0) {
        return { ok: true, updatedCount: 0, noChanges: true };
      }

      const now = Date.now();
      const categoryUpdates = {};
      const statusMapForLocal = {};
      const publishIdsToUnhideInSite = [];

      list.forEach((entry) => {
        const rawId = String(entry.categoryId || "").trim();
        if (!rawId) return;
        const safeId = sanitizeOverrideKey(rawId);
        const prev = this.getAdminCategoryOverride(rawId) || {};
        const desired = String(entry.status || "published").trim().toLowerCase();
        const isArchived = desired === "archived";
        const isDraft = desired === "draft";
        const isActive = !isArchived && !isDraft;

        const payload = {
          categoryId: rawId,
          gameMode: String(entry.gameMode !== undefined ? entry.gameMode : prev.gameMode || "jeopardy").trim(),
          name: String(entry.name !== undefined && entry.name !== "" ? entry.name : prev.name || rawId).trim().slice(0, 90),
          description: String(entry.description !== undefined ? entry.description : prev.description || "").trim().slice(0, 240),
          icon: String(entry.icon !== undefined && entry.icon !== "" ? entry.icon : prev.icon || "🎯").trim().slice(0, 8),
          color: String(entry.color !== undefined && entry.color !== "" ? entry.color : prev.color || "#06b6d4").trim().slice(0, 24),
          groupId: String(entry.groupId !== undefined && entry.groupId !== "" ? entry.groupId : prev.groupId || "general-misc").trim().slice(0, 60),
          coverPhoto: String(entry.coverPhoto !== undefined ? entry.coverPhoto : prev.coverPhoto || "").trim(),
          isActive,
          updatedAt: now
        };
        if (isArchived) {
          payload.archived = true;
          payload.isActive = false;
        }
        if (entry._isNewCategory === true || prev._isNewCategory === true) {
          payload._isNewCategory = true;
        }
        const rawVisualType = entry.visualType !== undefined ? entry.visualType : prev.visualType;
        if (typeof rawVisualType === "string" && rawVisualType.trim() && rawVisualType.trim() !== "normal") {
          payload.visualType = rawVisualType.trim().toLowerCase();
        }
        const rawSortOrder = entry.sortOrder !== undefined ? entry.sortOrder : prev.sortOrder;
        if (rawSortOrder !== undefined && rawSortOrder !== null && rawSortOrder !== "" && Number.isFinite(Number(rawSortOrder))) {
          payload.sortOrder = Math.round(Number(rawSortOrder));
        }

        categoryUpdates[safeId] = payload;
        statusMapForLocal[rawId] = { isActive: payload.isActive, archived: Boolean(payload.archived) };
        if (isActive) publishIdsToUnhideInSite.push(rawId);
      });

      const updatedCount = Object.keys(categoryUpdates).length;
      if (updatedCount === 0) {
        return { ok: true, updatedCount: 0, noChanges: true };
      }

      const res = await this.publishSmartBankDiff(
        {
          categoryUpdates,
          questionUpdates: {},
          summary: { categories: updatedCount, questions: 0 }
        },
        {
          batchSize: 75,
          onProgress,
          forceBumpVersion: Boolean(bumpVersion)
        }
      );

      // تنظيف أي إخفاء عالق في config/siteSettings/categoryOverrides للفئات المعاد نشرها
      if (publishIdsToUnhideInSite.length > 0 && this.siteSettings && this.siteSettings.categoryOverrides) {
        const siteOv = { ...this.siteSettings.categoryOverrides };
        let siteChanged = false;
        publishIdsToUnhideInSite.forEach((cid) => {
          const sk = sanitizeOverrideKey(cid);
          const shortK = sanitizeKey(cid);
          if (siteOv[cid] === "hidden") { delete siteOv[cid]; siteChanged = true; }
          if (siteOv[sk] === "hidden") { delete siteOv[sk]; siteChanged = true; }
          if (siteOv[shortK] === "hidden") { delete siteOv[shortK]; siteChanged = true; }
        });
        if (siteChanged) {
          try {
            await this.saveSiteSettings({ categoryOverrides: siteOv });
          } catch (_e) {}
        }
      }

      await this._syncLocalBankCategoryStatuses(statusMapForLocal).catch(() => {});

      return {
        ...res,
        ok: true,
        updatedCount
      };
    }

    /**
     * استعادة وإظهار جميع الفئات المؤرشفة/المخفية للعبة محددة (الافتراضي: التحدي الثقافي jeopardy)
     * فوراً في Firebase + IndexedDB + النسخة المحلية بدون تعديل أو حذف أي سؤال.
     */
    async restoreAllArchivedCategories({ gameMode = "jeopardy", catalog = [], includeDrafts = true, onProgress = null } = {}) {
      this._assertAdmin();
      const sharedJeopardyModes = new Set(["", "jeopardy", "seen-jeem", "blitz", "lightning", "charades", "tournament", "quiz_race", "audio_challenge"]);
      const modeLower = String(gameMode || "jeopardy").trim().toLowerCase();
      const matchesMode = (m) => {
        const ml = String(m || "").trim().toLowerCase();
        if (modeLower === "all") return true;
        if (modeLower === "jeopardy" || modeLower === "seen-jeem") return sharedJeopardyModes.has(ml);
        return ml === modeLower;
      };

      const toRestoreById = new Map();

      // 1) جميع الفئات المؤرشفة أو غير النشطة في admin/categoryOverrides
      const rawMap = this.adminCategoryOverrides || {};
      Object.keys(rawMap).forEach((k) => {
        const ov = rawMap[k];
        if (!ov || typeof ov !== "object") return;
        if (!matchesMode(ov.gameMode)) return;
        const st = resolveCategoryStatus(ov);
        if (st.archived || (includeDrafts && !st.isActive)) {
          const cid = String(ov.categoryId || k).trim();
          if (!cid) return;
          toRestoreById.set(cid, {
            categoryId: cid,
            status: "published",
            gameMode: ov.gameMode || (modeLower === "all" ? "jeopardy" : modeLower),
            name: ov.name || cid,
            description: ov.description || "",
            icon: ov.icon || "🎯",
            color: ov.color || "#06b6d4",
            groupId: ov.groupId || "general-misc",
            coverPhoto: ov.coverPhoto || "",
            visualType: ov.visualType,
            sortOrder: ov.sortOrder,
            _isNewCategory: ov._isNewCategory === true
          });
        }
      });

      // 2) أي فئة إضافية من الكتالوج المحلي/الموحّد حالتها archived أو غير نشطة أو مخفية في siteSettings
      const siteCatOv = (this.siteSettings && this.siteSettings.categoryOverrides) || {};
      (Array.isArray(catalog) ? catalog : []).forEach((cat) => {
        if (!cat || !cat.id) return;
        const cid = String(cat.id).trim();
        const st = resolveCategoryStatus(cat);
        const siteHidden = siteCatOv[cid] === "hidden";
        if (st.archived || (includeDrafts && !st.isActive) || siteHidden) {
          if (!toRestoreById.has(cid)) {
            toRestoreById.set(cid, {
              categoryId: cid,
              status: "published",
              gameMode: cat.gameMode || (modeLower === "all" ? "jeopardy" : modeLower),
              name: cat.name || cid,
              description: cat.description || "",
              icon: cat.icon || "🎯",
              color: cat.color || "#06b6d4",
              groupId: cat.group || cat.groupId || "general-misc",
              coverPhoto: cat.coverPhoto || "",
              visualType: cat.visualType,
              sortOrder: cat.sortOrder,
              _isNewCategory: cat._isBaseCategory === false
            });
          }
        }
      });

      const entries = Array.from(toRestoreById.values());
      if (entries.length === 0) {
        // تحقق إن كانت هناك فئات مخفية فقط في siteSettings.categoryOverrides
        const hiddenSiteKeys = Object.keys(siteCatOv).filter((k) => siteCatOv[k] === "hidden");
        if (hiddenSiteKeys.length > 0) {
          const nextSiteOv = { ...siteCatOv };
          hiddenSiteKeys.forEach((k) => delete nextSiteOv[k]);
          await this.saveSiteSettings({ categoryOverrides: nextSiteOv });
          if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.refreshCustomPacks === "function") {
            window.SeenJeemHostBridge.refreshCustomPacks();
          }
          return { ok: true, restoredCount: hiddenSiteKeys.length, bankVersion: this.bankVersion || 0 };
        }
        return { ok: true, restoredCount: 0, noChanges: true, bankVersion: this.bankVersion || 0 };
      }

      const res = await this.batchUpdateCategoryStatuses(entries, { bumpVersion: true, onProgress });
      return {
        ...res,
        ok: true,
        restoredCount: entries.length
      };
    }

    async saveAdminPerQuestionOverride(questionObj, { bumpVersion = true, action = "updated" } = {}) {
      this._assertAdmin();
      if (!questionObj || typeof questionObj !== "object") {
        throw new Error("بيانات السؤال غير صالحة.");
      }
      const qid = String(questionObj.id || "").trim();
      const cid = String(questionObj.categoryId || "").trim();
      if (!qid || !cid) {
        throw new Error("معرّف السؤال ومعرّف الفئة مطلوبان.");
      }
      const safeKey = sanitizeOverrideKey(qid);
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      const payload = buildFirebaseSafeQuestionPayload(questionObj, cid, action, Date.now());
      try {
        await sdk.dbMod.set(sdk.dbMod.ref(db, `admin/questionOverrides/${safeKey}`), payload);
      } catch (err) {
        throw new Error(formatFirebaseSyncError(err));
      }
      this.adminQuestionOverrides = { ...(this.adminQuestionOverrides || {}), [safeKey]: payload };
      this._saveCachedLiveOverrides();
      if (bumpVersion) {
        try {
          await this.bumpBankVersion();
        } catch (_err) {}
      }
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.refreshCustomPacks === "function") {
        window.SeenJeemHostBridge.refreshCustomPacks();
      }
      return { ok: true, payload };
    }

    _isQuestionInBaseOrBundledBank(questionId, categoryId = "") {
      const qid = String(questionId || "").trim();
      if (!qid) return false;
      const cid = String(categoryId || "").trim();
      const safeKey = sanitizeOverrideKey(qid);
      const existingOv =
        this.adminQuestionOverrides &&
        (this.adminQuestionOverrides[safeKey] || this.adminQuestionOverrides[qid]);
      // إذا لم يكن السؤال مضافاً حديثاً فقط عبر طبقة Overrides، فهو حتماً من البنك الأساسي أو الحزم المجمّعة
      if (!existingOv || (existingOv._action !== "added" && existingOv.deleted !== true)) {
        return true;
      }

      const sources = [];
      const bridge = typeof window !== "undefined" ? window.SeenJeemHostBridge : null;
      if (bridge && typeof bridge.getRawOfficialCategories === "function") {
        const raw = bridge.getRawOfficialCategories();
        if (Array.isArray(raw) && raw.length > 0) sources.push(raw);
      }
      if (typeof window !== "undefined" && window.SEEN_JEEM_DATA && Array.isArray(window.SEEN_JEEM_DATA.categories)) {
        sources.push(window.SEEN_JEEM_DATA.categories);
      }
      if (typeof window !== "undefined" && Array.isArray(window.SEEN_JEEM_EXTRA_CATEGORIES)) {
        sources.push(window.SEEN_JEEM_EXTRA_CATEGORIES);
      }

      let totalOfficialQuestions = 0;
      for (const list of sources) {
        for (let i = 0; i < list.length; i++) {
          const cat = list[i];
          if (!cat || !Array.isArray(cat.questions)) continue;
          totalOfficialQuestions += cat.questions.length;
          if (cid && String(cat.id || "").trim() === cid) {
            for (let j = 0; j < cat.questions.length; j++) {
              const q = cat.questions[j];
              if (q && String(q.id || "").trim() === qid) return true;
            }
          }
        }
      }
      for (const list of sources) {
        for (let i = 0; i < list.length; i++) {
          const cat = list[i];
          if (!cat || !Array.isArray(cat.questions)) continue;
          if (cid && String(cat.id || "").trim() === cid) continue;
          for (let j = 0; j < cat.questions.length; j++) {
            const q = cat.questions[j];
            if (q && String(q.id || "").trim() === qid) return true;
          }
        }
      }

      // إذا لم تكن الحزم المجمّعة قد حُمّلت بالكامل بعد، نكتب tombstone احترازياً لضمان عدم عودة السؤال أبداً
      if (totalOfficialQuestions < 500) {
        return true;
      }
      return false;
    }

    async deleteAdminPerQuestionOverride(questionId, { isBaseQuestion = false, categoryId = "", bumpVersion = true } = {}) {
      this._assertAdmin();
      const qid = String(questionId || "").trim();
      if (!qid) throw new Error("معرّف السؤال غير صالح.");
      const safeKey = sanitizeOverrideKey(qid);
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      const mustWriteTombstone = Boolean(isBaseQuestion || this._isQuestionInBaseOrBundledBank(qid, categoryId));
      try {
        if (mustWriteTombstone) {
          const tombstone = {
            id: qid,
            categoryId: String(categoryId || "").trim(),
            _overrideType: "question",
            _action: "deleted",
            deleted: true,
            updatedAt: Date.now()
          };
          await sdk.dbMod.set(sdk.dbMod.ref(db, `admin/questionOverrides/${safeKey}`), tombstone);
          this.adminQuestionOverrides = { ...(this.adminQuestionOverrides || {}), [safeKey]: tombstone };
        } else {
          await sdk.dbMod.remove(sdk.dbMod.ref(db, `admin/questionOverrides/${safeKey}`));
          if (this.adminQuestionOverrides) {
            delete this.adminQuestionOverrides[safeKey];
            if (safeKey !== qid) delete this.adminQuestionOverrides[qid];
          }
        }
      } catch (err) {
        throw new Error(formatFirebaseSyncError(err));
      }
      this._saveCachedLiveOverrides();
      if (bumpVersion) {
        try {
          await this.bumpBankVersion();
        } catch (_err) {}
      }
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.refreshCustomPacks === "function") {
        window.SeenJeemHostBridge.refreshCustomPacks();
      }
      return { ok: true, tombstone: mustWriteTombstone };
    }

    async batchSaveAdminOverrides({
      categoryUpdates = {},
      questionUpdates = {},
      bumpVersion = true,
      onProgress = null,
      onBeforeBumpVersion = null,
      skipHostRefresh = false
    } = {}) {
      this._assertAdmin();
      const diff = {
        categoryUpdates: categoryUpdates && typeof categoryUpdates === "object" ? categoryUpdates : {},
        questionUpdates: questionUpdates && typeof questionUpdates === "object" ? questionUpdates : {},
        summary: {
          categories: Object.keys(categoryUpdates || {}).length,
          questions: Object.keys(questionUpdates || {}).length
        }
      };
      return this.publishSmartBankDiff(diff, {
        batchSize: 75,
        onProgress,
        onBeforeBumpVersion,
        skipHostRefresh,
        forceBumpVersion: Boolean(bumpVersion)
      });
    }

    async deleteAdminCategoryOverride(categoryId) {
      this._assertAdmin();
      const rawId = String(categoryId || "").trim();
      const safeId = sanitizeOverrideKey(rawId);
      const shortSafeId = sanitizeKey(rawId);
      if (!safeId) return { ok: false };
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      await sdk.dbMod.remove(sdk.dbMod.ref(db, `admin/categoryOverrides/${safeId}`));
      if (shortSafeId !== safeId) {
        await sdk.dbMod.remove(sdk.dbMod.ref(db, `admin/categoryOverrides/${shortSafeId}`)).catch(() => {});
      }
      if (this.adminCategoryOverrides) {
        delete this.adminCategoryOverrides[safeId];
        delete this.adminCategoryOverrides[shortSafeId];
      }
      this._saveCachedLiveOverrides();
      try {
        await this.bumpBankVersion();
      } catch (_err) {}
      this._emit("liveOverrides", {
        categoryOverrides: this.adminCategoryOverrides,
        questionOverrides: this.adminQuestionOverrides,
        bankVersion: this.bankVersion
      });
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.refreshCustomPacks === "function") {
        window.SeenJeemHostBridge.refreshCustomPacks();
      }
      return { ok: true };
    }

    async saveAdminQuestionOverride(categoryId, overrideData, { bumpVersion = false } = {}) {
      this._assertAdmin();
      const rawId = String(categoryId || "").trim();
      if (!rawId) throw new Error("معرّف الفئة غير صالح.");
      const safeId = sanitizeKey(rawId);
      const { sdk, db } = await this.ensureReady({ requireAuth: true });

      const cleanAdded = Array.isArray(overrideData.added) ? overrideData.added : [];
      const cleanEdited = {};
      if (overrideData.edited && typeof overrideData.edited === "object") {
        Object.keys(overrideData.edited).forEach((k) => {
          const item = overrideData.edited[k];
          if (item && typeof item === "object") {
            cleanEdited[sanitizeOverrideKey(k)] = { ...item, _origId: item._origId || k };
          }
        });
      }
      const cleanDeleted = {};
      if (overrideData.deleted && typeof overrideData.deleted === "object") {
        Object.keys(overrideData.deleted).forEach((k) => {
          if (overrideData.deleted[k]) cleanDeleted[sanitizeOverrideKey(k)] = true;
        });
      }

      const payload = {
        categoryId: rawId,
        gameMode: String(overrideData.gameMode || "jeopardy").trim(),
        added: cleanAdded,
        edited: cleanEdited,
        deleted: cleanDeleted,
        updatedAt: Date.now()
      };

      await sdk.dbMod.set(sdk.dbMod.ref(db, `admin/questionOverrides/${safeId}`), payload);
      this.adminQuestionOverrides = { ...(this.adminQuestionOverrides || {}), [safeId]: payload };
      this._saveCachedLiveOverrides();
      if (bumpVersion) {
        try {
          await this.bumpBankVersion();
        } catch (_err) {}
        if (typeof this.bumpDataVersion === "function") {
          try {
            await this.bumpDataVersion();
          } catch (_err) {}
        }
      }
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.refreshCustomPacks === "function") {
        window.SeenJeemHostBridge.refreshCustomPacks();
      }
      return { ok: true, payload };
    }

    /**
     * نشر فئة جديدة مباشرة بصلاحية الأدمن أو حقن أسئلة جديدة داخل فئة رسمية قائمة
     */
    async adminPublishDirectCategory(entry, { bumpVersion = true } = {}) {
      this._assertAdmin();
      if (!entry || !Array.isArray(entry.questions) || entry.questions.length === 0) {
        throw new Error("يجب توفير سؤال واحد على الأقل.");
      }
      const gameMode = String(entry.gameMode || "jeopardy").trim();
      const actionType = entry.actionType === "expand" ? "expand" : "new";
      const targetId = String(entry.targetCategoryId || "").trim();

      if (actionType === "expand" && targetId) {
        const existingOv = this.getAdminQuestionOverride(targetId) || { added: [], edited: {}, deleted: {} };
        const prevAdded = Array.isArray(existingOv.added) ? existingOv.added : [];
        const mergedAdded = [...prevAdded, ...entry.questions];
        await this.saveAdminQuestionOverride(
          targetId,
          {
            gameMode,
            added: mergedAdded,
            edited: existingOv.edited || {},
            deleted: existingOv.deleted || {}
          },
          { bumpVersion }
        );
        return { ok: true, mode: "injected", targetCategoryId: targetId, addedCount: entry.questions.length };
      }

      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      const now = Date.now();
      const publicId = sanitizeKey(`pub_${gameMode}_adm_${now.toString(36)}`);
      const record = {
        id: publicId,
        submissionId: "",
        gameMode,
        actionType: "new",
        groupId: String(entry.groupId || "general-misc").trim().slice(0, 60),
        coverPhoto: String(entry.coverPhoto || "src/assets/brand/default-card-cover.webp").trim(),
        isActive: entry.isActive !== false,
        categoryName: String(entry.categoryName || "فئة جديدة").trim().slice(0, 80),
        targetCategoryId: "",
        icon: String(entry.icon || "✨").trim().slice(0, 8),
        color: String(entry.color || "#06b6d4").trim().slice(0, 16),
        description: String(entry.description || "").trim().slice(0, 220),
        submittedByName: "إدارة تعليلة",
        questions: entry.questions,
        approvedAt: now,
        createdAt: now,
        updatedAt: now
      };
      await sdk.dbMod.set(sdk.dbMod.ref(db, `publicCommunityCategories/${gameMode}/${publicId}`), record);
      if (bumpVersion) {
        try {
          await this.bumpBankVersion();
        } catch (_err) {}
        if (typeof this.bumpDataVersion === "function") {
          try {
            await this.bumpDataVersion();
          } catch (_err) {}
        }
      }
      return { ok: true, mode: "published", publicId, record };
    }

    /* =========================================================
       الشريحة الإعلانية للبنر الرئيسي (config/heroPromoSlide) والفئات الرائجة
       ========================================================= */
    getHeroPromoSlide() {
      return { ...(this.heroPromoSlide || {}) };
    }

    getTrendingCategories() {
      return Array.isArray(this.trendingCategories) ? this.trendingCategories.slice() : [];
    }

    async saveHeroPromoSlide(data) {
      this._assertAdmin();
      const { sdk, db } = await this.ensureReady({ requireAuth: true });
      const payload = {
        isActive: Boolean(data && data.isActive),
        badge: String((data && data.badge) || "📢 تحدي الأسبوع").trim().slice(0, 50),
        title: String((data && data.title) || "").trim().slice(0, 120),
        subtitle: String((data && data.subtitle) || "").trim().slice(0, 220),
        ctaText: String((data && data.ctaText) || "اكتشف الآن").trim().slice(0, 40),
        ctaAction: String((data && data.ctaAction) || "family_feud").trim().slice(0, 40),
        ctaUrl: String((data && data.ctaUrl) || "").trim().slice(0, 320),
        bgImage: String((data && data.bgImage) || "").trim(),
        updatedAt: Date.now()
      };
      await sdk.dbMod.set(sdk.dbMod.ref(db, "config/heroPromoSlide"), payload);
      this.heroPromoSlide = payload;
      this._saveCachedLiveOverrides();
      this._emit("heroPromo", this.getHeroPromoSlide());
      return { ok: true, payload };
    }
  }

  window.AlMaidanPlatform = new AlMaidanPlatformService();
  window.AlMaidanPlatformUtils = {
    DEFAULT_SITE_INFO,
    DEFAULT_MONETIZATION,
    DEFAULT_SITE_SETTINGS,
    ROOM_COLLECTIONS,
    MAX_SCREENSHOT_BYTES,
    formatJod,
    sanitizeOverrideKey,
    isPerQuestionOverrideEntry,
    isCategoryBucketOverrideEntry,
    normalizeQuestionForDiff,
    canonicalQuestionDiffSignature,
    normalizeCategoryForDiff,
    buildFirebaseSafeQuestionPayload,
    computeSmartBankFirebaseDiff,
    classifySeenJeemOverridesForCleanup,
    resolveCategoryStatus,
    formatFirebaseSyncError
  };
})();
