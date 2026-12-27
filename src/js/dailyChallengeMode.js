/**
 * طور «التحدي اليومي السريع» لمنصة «تعليلة» (Phase G3 — Daily 5-Question Challenge)
 * - 5 أسئلة نصية متدرّجة (200، 200، 400، 400، 600) من بنك الأسئلة الفعلي ببذرة حتمية ليوم التاريخ المحلي (YYYY-MM-DD)
 * - يضمن حصول كل اللاعبين على نفس الأسئلة والخيارات الأربعة في نفس اليوم دون خادم
 * - حفظ السلسلة اليومية (Streak) ومنع التكرار في نفس اليوم داخل localStorage (taaleelah_daily_challenge_v1)
 * - مشاركة نتيجة منظّمة بضغطة واحدة (Wordle-style) عبر Web Share API أو النسخ للحافظة
 * - واجهة Editorial Dark Studio خالية تماماً من الإيموجي (أيقونات SVG من TaaleelahIcons حصراً)
 */
(function (global) {
  "use strict";

  const STORAGE_KEY = "taaleelah_daily_challenge_v1";
  const TOTAL_QUESTIONS = 5;
  const SECONDS_PER_QUESTION = 15;
  const POINTS_PROGRESSION = Object.freeze([200, 200, 400, 400, 600]);
  const OPTION_LETTERS = Object.freeze(["أ", "ب", "ج", "د"]);
  const MAX_ANSWER_LENGTH = 65;

  const EXCLUDED_GROUPS = new Set([
    "charades",
    "audio_challenge",
    "audio-challenge",
    "visual",
    "custom-packs",
    "custom",
    "video"
  ]);

  const EXCLUDED_MEDIA_TYPES = new Set([
    "image",
    "blur",
    "zoom",
    "invert",
    "silhouette",
    "memory",
    "spot-diff",
    "diff",
    "multi-image",
    "audio",
    "video",
    "youtube",
    "charades",
    "who_am_i"
  ]);

  const deps = {
    ensureCategoryMetaLoaded: null,
    getCategoriesMeta: null,
    ensureCategoriesQuestionsLoaded: null,
    loadCategoriesByIds: null,
    getAllCategories: null,
    showToast: null,
    onAudio: null,
    onHaptics: null
  };

  let initialized = false;
  let boundEvents = false;

  const session = {
    isOpen: false,
    isLoading: false,
    dateKey: "",
    edition: 1,
    questions: [],
    currentIndex: 0,
    results: [], // boolean[]
    answered: false,
    selectedOptionIndex: -1,
    timedOut: false,
    secondsLeft: SECONDS_PER_QUESTION,
    timerId: null,
    countdownId: null,
    startedAtMs: 0,
    lastUrgentSecond: -1
  };

  /* =========================================================
     1) التواريخ والبذرة الحتمية (Deterministic Daily PRNG)
     ========================================================= */
  function pad2(n) {
    return String(Math.max(0, Math.floor(Number(n) || 0))).padStart(2, "0");
  }

  function getTodayDateKey(dateObj) {
    const d = dateObj instanceof Date ? dateObj : new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function parseDateKey(dateKey) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey || "").trim());
    if (!m) {
      const now = new Date();
      return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
    }
    return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
  }

  function getYesterdayDateKey(dateKey) {
    const { y, m, d } = parseDateKey(dateKey || getTodayDateKey());
    const prev = new Date(y, m - 1, d - 1);
    return getTodayDateKey(prev);
  }

  function getEditionNumber(dateKey) {
    const { y, m, d } = parseDateKey(dateKey || getTodayDateKey());
    const epochUtc = Date.UTC(2026, 0, 1);
    const targetUtc = Date.UTC(y, m - 1, d);
    const diffDays = Math.floor((targetUtc - epochUtc) / 86400000);
    return Math.max(1, diffDays + 1);
  }

  function hashStringFNV1a(str) {
    let h = 0x811c9dc5;
    const text = String(str || "");
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function createDailyRng(dateKey, salt) {
    const seedInput = `taaleelah-daily-${dateKey}${salt ? `:${salt}` : ""}`;
    return mulberry32(hashStringFNV1a(seedInput));
  }

  function seededShuffle(list, rng) {
    const arr = list.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  /* =========================================================
     2) التخزين المحلي ومنطق السلسلة (LocalStorage + Streak)
     ========================================================= */
  function createEmptyStore() {
    return {
      lastPlayedDate: "",
      currentStreak: 0,
      bestStreak: 0,
      totalPlayed: 0,
      history: {}
    };
  }

  function loadStore() {
    try {
      if (!global.localStorage) return createEmptyStore();
      const raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return createEmptyStore();
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return createEmptyStore();
      return {
        lastPlayedDate: typeof parsed.lastPlayedDate === "string" ? parsed.lastPlayedDate : "",
        currentStreak: Math.max(0, Number(parsed.currentStreak) || 0),
        bestStreak: Math.max(0, Number(parsed.bestStreak) || 0),
        totalPlayed: Math.max(0, Number(parsed.totalPlayed) || 0),
        history: parsed.history && typeof parsed.history === "object" ? parsed.history : {}
      };
    } catch (_err) {
      return createEmptyStore();
    }
  }

  function saveStore(store) {
    try {
      if (!global.localStorage) return;
      // الاحتفاظ بآخر 120 يوماً في السجل لمنع تضخم التخزين
      const historyKeys = Object.keys(store.history || {}).sort();
      if (historyKeys.length > 120) {
        const trimmed = {};
        historyKeys.slice(-120).forEach((k) => {
          trimmed[k] = store.history[k];
        });
        store.history = trimmed;
      }
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch (_err) {}
  }

  function getActiveStreakFromStore(store, todayKey) {
    if (!store || !store.lastPlayedDate || !store.currentStreak) return 0;
    const yesterdayKey = getYesterdayDateKey(todayKey);
    if (store.lastPlayedDate === todayKey || store.lastPlayedDate === yesterdayKey) {
      return Math.max(0, Number(store.currentStreak) || 0);
    }
    return 0;
  }

  function recordDailyCompletion(dateKey, results, elapsedSec) {
    const store = loadStore();
    const todayKey = dateKey || getTodayDateKey();
    const yesterdayKey = getYesterdayDateKey(todayKey);
    const cleanResults = Array.isArray(results)
      ? results.slice(0, TOTAL_QUESTIONS).map(Boolean)
      : [];
    while (cleanResults.length < TOTAL_QUESTIONS) {
      cleanResults.push(false);
    }
    const score = cleanResults.filter(Boolean).length;
    const alreadyPlayedToday = Boolean(store.history && store.history[todayKey]);

    if (!alreadyPlayedToday) {
      if (store.lastPlayedDate === yesterdayKey) {
        store.currentStreak = (Number(store.currentStreak) || 0) + 1;
      } else if (store.lastPlayedDate === todayKey) {
        store.currentStreak = Math.max(1, Number(store.currentStreak) || 1);
      } else {
        store.currentStreak = 1;
      }
      store.bestStreak = Math.max(Number(store.bestStreak) || 0, store.currentStreak);
      store.totalPlayed = (Number(store.totalPlayed) || 0) + 1;
      store.lastPlayedDate = todayKey;
      store.history[todayKey] = {
        score,
        total: TOTAL_QUESTIONS,
        results: cleanResults,
        elapsedSec: Math.max(1, Math.round(Number(elapsedSec) || 0)),
        completedAt: Date.now()
      };
      saveStore(store);
    }

    return {
      store,
      record: store.history[todayKey]
    };
  }

  function getStats() {
    const todayKey = getTodayDateKey();
    const store = loadStore();
    const todayRecord = store.history && store.history[todayKey] ? store.history[todayKey] : null;
    const activeStreak = getActiveStreakFromStore(store, todayKey);
    return {
      dateKey: todayKey,
      edition: getEditionNumber(todayKey),
      playedToday: Boolean(todayRecord),
      todayRecord: todayRecord
        ? {
            score: Number(todayRecord.score) || 0,
            total: Number(todayRecord.total) || TOTAL_QUESTIONS,
            results: Array.isArray(todayRecord.results) ? todayRecord.results.slice() : [],
            elapsedSec: Number(todayRecord.elapsedSec) || 0,
            completedAt: Number(todayRecord.completedAt) || 0
          }
        : null,
      lastPlayedDate: store.lastPlayedDate,
      currentStreak: activeStreak,
      storedStreak: store.currentStreak,
      bestStreak: store.bestStreak,
      totalPlayed: store.totalPlayed
    };
  }

  /* =========================================================
     3) أدوات النص العربي واختيار الأسئلة والخيارات الحتمي
     ========================================================= */
  function normalizeArabic(text) {
    return String(text || "")
      .trim()
      .toLowerCase()
      .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي")
      .replace(/ؤ/g, "و")
      .replace(/ئ/g, "ي")
      .replace(/\([^)]*\)/g, " ")
      .replace(/[^\u0600-\u06FFa-z0-9\s]/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function cleanDisplayText(text) {
    return String(text || "").replace(/\s+/g, " ").trim();
  }

  function hasMediaField(q) {
    if (!q || typeof q !== "object") return true;
    const mediaProps = [
      "image",
      "questionImage",
      "answerImage",
      "imageUrl",
      "audio",
      "audioUrl",
      "video",
      "videoUrl",
      "youtube",
      "youtubeUrl",
      "youtubeId",
      "mediaUrl",
      "clipUrl"
    ];
    for (let i = 0; i < mediaProps.length; i++) {
      const val = q[mediaProps[i]];
      if (typeof val === "string" && val.trim().length > 0) return true;
    }
    if (Array.isArray(q.images) && q.images.length > 0) return true;
    if (q.media && typeof q.media === "object" && Object.keys(q.media).length > 0) return true;
    const rawType = String(q.type || q.mediaType || "").trim().toLowerCase();
    if (rawType && EXCLUDED_MEDIA_TYPES.has(rawType)) return true;
    return false;
  }

  function isCleanTextQuestion(q) {
    if (!q || typeof q !== "object") return false;
    if (hasMediaField(q)) return false;
    const qText = cleanDisplayText(q.question || q.q || "");
    const aText = cleanDisplayText(q.answer || q.a || "");
    if (qText.length < 6 || qText.length > 260) return false;
    if (!aText || aText.length > MAX_ANSWER_LENGTH) return false;
    if (/https?:\/\//i.test(qText) || /https?:\/\//i.test(aText)) return false;
    if (!normalizeArabic(aText)) return false;
    return true;
  }

  function isEligibleTextCategory(cat) {
    if (!cat || !cat.id) return false;
    const id = String(cat.id).trim();
    if (!id) return false;
    if (id === "classic-visual-mix" || id.startsWith("mgk-") || id.startsWith("custom-")) return false;
    if (cat._hiddenInPlayerUI === true || cat.hidden === true || cat.archived === true) return false;
    if (cat.isActive === false || cat.comingSoon === true || cat.isCustom === true) return false;
    if (cat._isVirtualMix === true || cat.hasVisual === true || cat.hasAudio === true || cat.hasVideo === true || cat.isCharades === true) {
      return false;
    }
    const status = String(cat.status || "").trim().toLowerCase();
    if (status === "draft" || status === "hidden" || status === "archived") return false;

    const browser = global.SeenJeemCategoryBrowser;
    if (browser) {
      if (typeof browser.isCategoryHiddenFromPlayers === "function" && browser.isCategoryHiddenFromPlayers(cat)) {
        return false;
      }
      if (typeof browser.isComingSoonCategory === "function" && browser.isComingSoonCategory(cat)) {
        return false;
      }
      if (typeof browser.isVisualCategory === "function" && browser.isVisualCategory(cat)) {
        return false;
      }
    }

    const group = String(cat.group || cat.groupId || "").trim().toLowerCase();
    if (group && EXCLUDED_GROUPS.has(group)) return false;

    if (Array.isArray(cat.contentTypes) && cat.contentTypes.length > 0) {
      const pureText = cat.contentTypes.every((t) => String(t || "").trim().toLowerCase() === "text");
      if (!pureText) return false;
    }

    const qCount =
      Array.isArray(cat.questions) && cat.questions.length > 0
        ? cat.questions.length
        : Number(cat.questionCount) || 0;
    if (qCount > 0 && qCount < 4) return false;

    return true;
  }

  function answersOverlap(normA, normB) {
    if (!normA || !normB) return true;
    if (normA === normB) return true;
    const minLen = Math.min(normA.length, normB.length);
    if (minLen >= 4 && (normA.includes(normB) || normB.includes(normA))) {
      return true;
    }
    return false;
  }

  function buildOptionsForQuestion(questionObj, categoryCleanQuestions, rng) {
    const correctDisplay = cleanDisplayText(questionObj.answer || questionObj.a || "");
    const correctNorm = normalizeArabic(correctDisplay);
    if (!correctDisplay || !correctNorm) return null;

    // 1) استخدام options / choices الجاهزة إذا كانت صالحة (4 خيارات فريدة)
    const rawPrebuilt = Array.isArray(questionObj.options)
      ? questionObj.options
      : Array.isArray(questionObj.choices)
        ? questionObj.choices
        : null;

    if (rawPrebuilt && rawPrebuilt.length === 4) {
      const cleaned = rawPrebuilt.map((item) => cleanDisplayText(item)).filter(Boolean);
      const uniqueNorms = new Set(cleaned.map((item) => normalizeArabic(item)).filter(Boolean));
      if (cleaned.length === 4 && uniqueNorms.size === 4) {
        let matchedIndex = cleaned.findIndex((item) => normalizeArabic(item) === correctNorm);
        if (matchedIndex === -1 && Number.isInteger(questionObj.correctIndex) && questionObj.correctIndex >= 0 && questionObj.correctIndex < 4) {
          matchedIndex = questionObj.correctIndex;
        }
        if (matchedIndex !== -1) {
          const tagged = cleaned.map((text, idx) => ({ text, isCorrect: idx === matchedIndex }));
          const shuffled = seededShuffle(tagged, rng);
          return {
            options: shuffled.map((item) => item.text),
            correctIndex: shuffled.findIndex((item) => item.isCorrect)
          };
        }
      }
    }

    // 2) توليد 3 مشتّتات متجانسة في الطول من أسئلة أخرى داخل نفس الفئة
    const seenNorms = new Set([correctNorm]);
    const pool = [];
    for (let i = 0; i < categoryCleanQuestions.length; i++) {
      const candidateQ = categoryCleanQuestions[i];
      if (!candidateQ || candidateQ === questionObj) continue;
      const ans = cleanDisplayText(candidateQ.answer || candidateQ.a || "");
      if (!ans || ans.length > MAX_ANSWER_LENGTH) continue;
      const norm = normalizeArabic(ans);
      if (!norm || seenNorms.has(norm)) continue;
      if (answersOverlap(norm, correctNorm)) continue;
      seenNorms.add(norm);
      pool.push({
        text: ans,
        norm,
        lenDiff: Math.abs(ans.length - correctDisplay.length),
        tie: rng()
      });
    }

    if (pool.length < 3) return null;

    // ترتيب حسب تقارب الطول مع خلط حتمي ضمن الفروق المتقاربة
    pool.sort((a, b) => {
      const bucketA = Math.floor(a.lenDiff / 4);
      const bucketB = Math.floor(b.lenDiff / 4);
      if (bucketA !== bucketB) return bucketA - bucketB;
      return a.tie - b.tie;
    });

    const pickedDistractors = [];
    for (let i = 0; i < pool.length && pickedDistractors.length < 3; i++) {
      const cand = pool[i];
      const overlapsPicked = pickedDistractors.some((d) => answersOverlap(d.norm, cand.norm));
      if (!overlapsPicked) {
        pickedDistractors.push(cand);
      }
    }

    if (pickedDistractors.length < 3) return null;

    const combined = [
      { text: correctDisplay, isCorrect: true },
      ...pickedDistractors.map((d) => ({ text: d.text, isCorrect: false }))
    ];
    const shuffled = seededShuffle(combined, rng);
    return {
      options: shuffled.map((item) => item.text),
      correctIndex: shuffled.findIndex((item) => item.isCorrect)
    };
  }

  function pickQuestionFromCategory(cat, targetPoints, dateKey, slotIndex) {
    const rawQuestions = Array.isArray(cat && cat.questions) ? cat.questions : [];
    const cleanQuestions = rawQuestions
      .filter(isCleanTextQuestion)
      .sort((a, b) => {
        const keyA = String(a.id || a.question || "");
        const keyB = String(b.id || b.question || "");
        return keyA.localeCompare(keyB, "en");
      });

    if (cleanQuestions.length < 4) return null;

    const rng = createDailyRng(dateKey, `slot-${slotIndex}-${cat.id}`);
    const tierMatches = cleanQuestions.filter((q) => Number(q.points) === targetPoints);
    const orderedCandidates = [
      ...seededShuffle(tierMatches, rng),
      ...seededShuffle(
        cleanQuestions.filter((q) => Number(q.points) !== targetPoints),
        rng
      )
    ];

    for (let i = 0; i < orderedCandidates.length; i++) {
      const candidate = orderedCandidates[i];
      const built = buildOptionsForQuestion(candidate, cleanQuestions, rng);
      if (built && built.options.length === 4 && built.correctIndex >= 0) {
        return {
          id: String(candidate.id || `${cat.id}-q${slotIndex}`),
          categoryId: String(cat.id),
          categoryName: cleanDisplayText(cat.name || cat.id),
          points: targetPoints,
          question: cleanDisplayText(candidate.question || candidate.q || ""),
          answer: cleanDisplayText(candidate.answer || candidate.a || ""),
          explanation: cleanDisplayText(candidate.explanation || ""),
          options: built.options,
          correctIndex: built.correctIndex
        };
      }
    }
    return null;
  }

  function buildOrderedCandidateCategories(allCategories, dateKey) {
    const eligible = (Array.isArray(allCategories) ? allCategories : [])
      .filter(isEligibleTextCategory)
      .sort((a, b) => String(a.id).localeCompare(String(b.id), "en"));

    if (eligible.length === 0) return [];

    const rng = createDailyRng(dateKey, "categories");
    const byGroup = new Map();
    eligible.forEach((cat) => {
      const grp = String(cat.group || cat.groupId || "general").trim().toLowerCase() || "general";
      if (!byGroup.has(grp)) byGroup.set(grp, []);
      byGroup.get(grp).push(cat);
    });

    const groupKeys = seededShuffle(Array.from(byGroup.keys()).sort(), rng);
    const shuffledBuckets = groupKeys.map((grp) => seededShuffle(byGroup.get(grp), rng));

    // توزيع دائري (round-robin) بين المجموعات لضمان تنوع الفئات الخمس عبر مجموعات مختلفة
    const ordered = [];
    let depth = 0;
    let addedInPass = true;
    while (addedInPass) {
      addedInPass = false;
      for (let g = 0; g < shuffledBuckets.length; g++) {
        if (depth < shuffledBuckets[g].length) {
          ordered.push(shuffledBuckets[g][depth]);
          addedInPass = true;
        }
      }
      depth++;
    }
    return ordered;
  }

  async function ensureMetaLoaded() {
    const metaLoader = deps.getCategoriesMeta || deps.ensureCategoryMetaLoaded;
    if (typeof metaLoader === "function") {
      try {
        await metaLoader();
      } catch (_err) {}
    }
  }

  async function loadCategoriesByIds(ids) {
    const loader = deps.loadCategoriesByIds || deps.ensureCategoriesQuestionsLoaded;
    if (typeof loader === "function" && Array.isArray(ids) && ids.length > 0) {
      try {
        await loader(ids);
      } catch (_err) {}
    }
  }

  function readAllCategories() {
    if (typeof deps.getAllCategories === "function") {
      const list = deps.getAllCategories();
      if (Array.isArray(list)) return list;
    }
    if (global.SeenJeemHostBridge && typeof global.SeenJeemHostBridge.getAllCategories === "function") {
      const list = global.SeenJeemHostBridge.getAllCategories();
      if (Array.isArray(list)) return list;
    }
    return [];
  }

  async function buildDailyQuestionSet(dateKey) {
    await ensureMetaLoaded();
    let allCategories = readAllCategories();
    const candidates = buildOrderedCandidateCategories(allCategories, dateKey);
    if (candidates.length === 0) return [];

    const picked = [];
    const usedCatIds = new Set();
    let cursor = 0;
    let safetyPasses = 0;

    while (picked.length < TOTAL_QUESTIONS && cursor < candidates.length && safetyPasses < 6) {
      safetyPasses++;
      const needed = TOTAL_QUESTIONS - picked.length;
      const batchSize = Math.min(needed, candidates.length - cursor);
      const batch = candidates.slice(cursor, cursor + batchSize);
      cursor += batchSize;

      const batchIds = batch.map((c) => c.id).filter(Boolean);
      await loadCategoriesByIds(batchIds);

      allCategories = readAllCategories();
      const catById = new Map(allCategories.map((c) => [c && c.id, c]));

      for (let i = 0; i < batchIds.length && picked.length < TOTAL_QUESTIONS; i++) {
        const cid = batchIds[i];
        if (usedCatIds.has(cid)) continue;
        const freshCat = catById.get(cid);
        if (!freshCat) continue;
        const slotIndex = picked.length;
        const targetPoints = POINTS_PROGRESSION[slotIndex] || 200;
        const qItem = pickQuestionFromCategory(freshCat, targetPoints, dateKey, slotIndex);
        if (qItem) {
          usedCatIds.add(cid);
          picked.push(qItem);
        }
      }
    }

    return picked;
  }

  /* =========================================================
     4) الصوت والاهتزاز والأيقونات والتنبيهات
     ========================================================= */
  function getIcon(name, className) {
    try {
      if (global.TaaleelahIcons && typeof global.TaaleelahIcons.getIcon === "function") {
        return global.TaaleelahIcons.getIcon(name, className);
      }
    } catch (_err) {}
    return "";
  }

  function triggerAudio(kind, payload) {
    try {
      if (typeof deps.onAudio === "function") {
        deps.onAudio(kind, payload);
        return;
      }
      const audio = global.SeenJeemAudio;
      if (!audio) return;
      if (kind === "correct" && typeof audio.playScore === "function") {
        audio.playScore(true);
      } else if (kind === "wrong" && typeof audio.playWrongAnswer === "function") {
        audio.playWrongAnswer();
      } else if (kind === "timeout" && typeof audio.playTimeUp === "function") {
        audio.playTimeUp();
      } else if (kind === "tick" && typeof audio.playTick === "function") {
        audio.playTick(Boolean(payload && payload.urgent));
      } else if (kind === "complete" && typeof audio.playVictory === "function") {
        audio.playVictory();
      } else if (kind === "open" && typeof audio.playTileOpen === "function") {
        audio.playTileOpen();
      }
    } catch (_err) {}
  }

  function triggerHaptics(kind) {
    try {
      if (typeof deps.onHaptics === "function") {
        deps.onHaptics(kind);
        return;
      }
      const h = global.TaaleelahHaptics;
      if (!h) return;
      if (typeof h[kind] === "function") {
        h[kind]();
      }
    } catch (_err) {}
  }

  function notifyToast(message, variant) {
    try {
      if (typeof deps.showToast === "function") {
        deps.showToast(message, variant || "info");
        return;
      }
      if (global.SeenJeemHostBridge && typeof global.SeenJeemHostBridge.showToast === "function") {
        global.SeenJeemHostBridge.showToast(message, variant || "info");
      }
    } catch (_err) {}
  }

  function formatStreakLabel(days) {
    const count = Math.max(0, Math.floor(Number(days) || 0));
    if (count === 1) return "1 يوم";
    return `${count} أيام`;
  }

  function escapeHtml(text) {
    return String(text || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /* =========================================================
     5) نص المشاركة (Wordle-style) والعدّاد التنازلي
     ========================================================= */
  function buildShareText(statsOverride) {
    const stats = statsOverride || getStats();
    const record = stats.todayRecord || {
      score: session.results.filter(Boolean).length,
      total: TOTAL_QUESTIONS,
      results: session.results
    };
    const edition = stats.edition || getEditionNumber(stats.dateKey || getTodayDateKey());
    const score = Number(record.score) || 0;
    const total = Number(record.total) || TOTAL_QUESTIONS;
    const streak = Math.max(1, Number(stats.currentStreak || stats.storedStreak) || 1);
    const grid = (Array.isArray(record.results) ? record.results : [])
      .slice(0, total)
      .map((ok) => (ok ? "🟩" : "🟥"))
      .join("");

    return [
      `تحدي تعليلة اليومي #${edition}`,
      `النتيجة: ${score}/${total} • السلسلة: ${formatStreakLabel(streak)}`,
      grid,
      "العب تحدي اليوم على meedanplay.app"
    ].join("\n");
  }

  async function copyTextToClipboard(text) {
    try {
      if (global.navigator && global.navigator.clipboard && typeof global.navigator.clipboard.writeText === "function") {
        await global.navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_err) {}
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "readonly");
      ta.style.position = "fixed";
      ta.style.top = "-9999px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const copied = document.execCommand("copy");
      ta.remove();
      return Boolean(copied);
    } catch (_err2) {
      return false;
    }
  }

  async function handleShareResult() {
    const text = buildShareText();
    triggerHaptics("tap");
    if (global.navigator && typeof global.navigator.share === "function") {
      try {
        await global.navigator.share({
          title: `تحدي تعليلة اليومي #${session.edition || getEditionNumber(getTodayDateKey())}`,
          text
        });
        return;
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }
    }
    const ok = await copyTextToClipboard(text);
    if (ok) {
      notifyToast("تم نسخ نتيجة التحدي اليومي للحافظة — شاركها مع أصدقائك!", "success");
    } else {
      notifyToast("تعذّر النسخ التلقائي — يمكنك نسخ النتيجة يدوياً.", "info");
    }
  }

  async function handleCopyResult() {
    const text = buildShareText();
    triggerHaptics("tap");
    const ok = await copyTextToClipboard(text);
    if (ok) {
      notifyToast("تم نسخ نص النتيجة بنجاح!", "success");
    } else {
      notifyToast("تعذّر النسخ للحافظة.", "info");
    }
  }

  function formatCountdownToMidnight() {
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
    const diffSec = Math.max(0, Math.floor((nextMidnight.getTime() - now.getTime()) / 1000));
    const hrs = Math.floor(diffSec / 3600);
    const mins = Math.floor((diffSec % 3600) / 60);
    const secs = diffSec % 60;
    return `${pad2(hrs)}:${pad2(mins)}:${pad2(secs)}`;
  }

  /* =========================================================
     6) إدارة المؤقت والعدّاد التنازلي
     ========================================================= */
  function getModalEl() {
    return typeof document !== "undefined" ? document.getElementById("daily-challenge-modal") : null;
  }

  function clearQuestionTimer() {
    if (session.timerId !== null) {
      clearInterval(session.timerId);
      session.timerId = null;
    }
    session.lastUrgentSecond = -1;
    const modalEl = getModalEl();
    if (modalEl) {
      if (global.TaaleelahGameFeel && typeof global.TaaleelahGameFeel.setTimerUrgency === "function") {
        global.TaaleelahGameFeel.setTimerUrgency(modalEl, 0, false);
      } else {
        modalEl.classList.remove("is-timer-urgent");
      }
    }
  }

  function clearNextDayCountdown() {
    if (session.countdownId !== null) {
      clearInterval(session.countdownId);
      session.countdownId = null;
    }
  }

  function updateTimerDisplayUI() {
    const modalEl = getModalEl();
    if (!modalEl) return;

    const readoutEl = modalEl.querySelector("#dc-timer-readout");
    const barEl = modalEl.querySelector("#dc-timer-bar-fill");
    const sec = Math.max(0, Math.ceil(session.secondsLeft));

    if (readoutEl) {
      readoutEl.textContent = `00:${pad2(sec)}`;
    }
    if (barEl) {
      const pct = Math.max(0, Math.min(100, (session.secondsLeft / SECONDS_PER_QUESTION) * 100));
      barEl.style.width = `${pct}%`;
    }

    const isRunning = session.isOpen && !session.answered && sec > 0;
    if (global.TaaleelahGameFeel && typeof global.TaaleelahGameFeel.setTimerUrgency === "function") {
      global.TaaleelahGameFeel.setTimerUrgency(modalEl, sec, isRunning);
    } else {
      const isUrgent = isRunning && sec <= 5;
      modalEl.classList.toggle("is-timer-urgent", isUrgent);
      if (isUrgent && session.lastUrgentSecond !== sec) {
        triggerHaptics("tick");
      }
    }

    if (isRunning && sec <= 5 && session.lastUrgentSecond !== sec) {
      session.lastUrgentSecond = sec;
      triggerAudio("tick", { urgent: true, secondsLeft: sec });
    }
  }

  function startQuestionTimer() {
    clearQuestionTimer();
    session.secondsLeft = SECONDS_PER_QUESTION;
    session.lastUrgentSecond = -1;
    updateTimerDisplayUI();

    session.timerId = setInterval(() => {
      if (!session.isOpen || session.answered) {
        clearQuestionTimer();
        return;
      }
      session.secondsLeft = Math.max(0, session.secondsLeft - 1);
      updateTimerDisplayUI();

      if (session.secondsLeft <= 0) {
        clearQuestionTimer();
        handleQuestionTimeout();
      }
    }, 1000);
  }

  function startNextDayCountdown() {
    clearNextDayCountdown();
    const tick = () => {
      const modalEl = getModalEl();
      if (!modalEl || !session.isOpen) {
        clearNextDayCountdown();
        return;
      }
      const el = modalEl.querySelector("#dc-next-countdown-val");
      if (el) {
        el.textContent = formatCountdownToMidnight();
      }
    };
    tick();
    session.countdownId = setInterval(tick, 1000);
  }

  /* =========================================================
     7) تحديث شريط الصفحة الرئيسية (#hub-daily-challenge-card)
     ========================================================= */
  function refreshHubBanner() {
    if (typeof document === "undefined") return;
    const card = document.getElementById("hub-daily-challenge-card");
    if (!card) return;

    const stats = getStats();
    const statusEl = document.getElementById("hub-daily-status-text");
    const streakBadge = document.getElementById("hub-daily-streak-badge");
    const streakText = document.getElementById("hub-daily-streak-text");
    const scorePill = document.getElementById("hub-daily-score-pill");
    const ctaBtn = document.getElementById("btn-open-daily-challenge");
    const ctaIcon = document.getElementById("hub-daily-cta-icon");
    const ctaLabel = document.getElementById("hub-daily-cta-label");

    card.classList.toggle("is-completed", stats.playedToday);

    if (stats.playedToday && stats.todayRecord) {
      if (statusEl) {
        statusEl.textContent = `أكملت تحدي اليوم #${stats.edition} • نتيجتك ${stats.todayRecord.score}/${stats.todayRecord.total}`;
      }
      if (scorePill) {
        scorePill.hidden = false;
        scorePill.innerHTML = `${getIcon("check", "dc-inline-icon")}<span>${stats.todayRecord.score}/${stats.todayRecord.total}</span>`;
      }
      if (ctaLabel) {
        ctaLabel.textContent = "نتيجتي والمشاركة";
      }
      if (ctaIcon) {
        ctaIcon.innerHTML = getIcon("share", "dc-cta-svg");
      }
      if (ctaBtn) {
        ctaBtn.setAttribute("aria-label", "عرض نتيجة التحدي اليومي والمشاركة");
      }
    } else {
      if (statusEl) {
        statusEl.textContent = `إصدار #${stats.edition} • نفس الأسئلة لجميع اللاعبين اليوم`;
      }
      if (scorePill) {
        scorePill.hidden = true;
        scorePill.innerHTML = "";
      }
      if (ctaLabel) {
        ctaLabel.textContent = "العب تحدي اليوم";
      }
      if (ctaIcon) {
        ctaIcon.innerHTML = getIcon("play", "dc-cta-svg");
      }
      if (ctaBtn) {
        ctaBtn.setAttribute("aria-label", "ابدأ التحدي اليومي السريع");
      }
    }

    if (streakBadge && streakText) {
      if (stats.currentStreak >= 1) {
        streakBadge.hidden = false;
        streakText.textContent = `سلسلة ${formatStreakLabel(stats.currentStreak)}`;
      } else {
        streakBadge.hidden = true;
        streakText.textContent = "";
      }
    }
  }

  /* =========================================================
     8) عرض مشاهد النافذة (تحميل / سؤال / نتيجة ومشاركة)
     ========================================================= */
  function renderProgressDotsHtml() {
    const items = [];
    for (let i = 0; i < TOTAL_QUESTIONS; i++) {
      let stateClass = "is-pending";
      let inner = `<span>${i + 1}</span>`;
      if (i < session.results.length) {
        const isOk = Boolean(session.results[i]);
        stateClass = isOk ? "is-correct" : "is-wrong";
        inner = getIcon(isOk ? "check" : "x", "dc-step-svg");
      } else if (i === session.currentIndex && !session.isLoading) {
        stateClass = "is-active";
      }
      items.push(
        `<div class="dc-progress-step ${stateClass}" aria-label="السؤال ${i + 1} من ${TOTAL_QUESTIONS}">${inner}</div>`
      );
    }
    return items.join("");
  }

  function renderLoadingState() {
    const modalEl = getModalEl();
    if (!modalEl) return;
    const bodyEl = modalEl.querySelector("#dc-modal-body");
    const editionEl = modalEl.querySelector("#dc-edition-heading");
    const progressEl = modalEl.querySelector("#dc-progress-row");
    const timerRowEl = modalEl.querySelector("#dc-timer-bar-wrap");

    if (editionEl) editionEl.textContent = `التحدي اليومي #${session.edition}`;
    if (progressEl) progressEl.hidden = true;
    if (timerRowEl) timerRowEl.hidden = true;
    if (bodyEl) {
      bodyEl.innerHTML = `
        <div class="dc-loading-state" role="status" aria-live="polite">
          <div class="dc-loading-spinner" aria-hidden="true"></div>
          <p class="dc-loading-title">جاري تجهيز أسئلة تحدي اليوم #${session.edition}...</p>
          <span class="dc-loading-sub">يتم اختيار 5 أسئلة نصية متدرجة من بنك تعليلة</span>
        </div>
      `;
    }
  }

  function renderErrorState(message) {
    const modalEl = getModalEl();
    if (!modalEl) return;
    const bodyEl = modalEl.querySelector("#dc-modal-body");
    const progressEl = modalEl.querySelector("#dc-progress-row");
    const timerRowEl = modalEl.querySelector("#dc-timer-bar-wrap");
    if (progressEl) progressEl.hidden = true;
    if (timerRowEl) timerRowEl.hidden = true;
    if (bodyEl) {
      bodyEl.innerHTML = `
        <div class="dc-error-state" role="alert">
          <div class="dc-error-icon" aria-hidden="true">${getIcon("alert-triangle", "dc-error-svg")}</div>
          <h3 class="dc-error-title">تعذّر تحميل تحدي اليوم حالياً</h3>
          <p class="dc-error-desc">${escapeHtml(message || "تحقّق من الاتصال وحاول مجدداً.")}</p>
          <div class="dc-error-actions">
            <button type="button" id="btn-dc-retry" class="btn btn-primary btn-md">
              ${getIcon("refresh-cw", "dc-btn-svg")}
              <span>إعادة المحاولة</span>
            </button>
            <button type="button" id="btn-dc-close-err" class="btn btn-secondary btn-md">
              <span>إغلاق</span>
            </button>
          </div>
        </div>
      `;
    }
  }

  function renderCurrentQuestion() {
    const modalEl = getModalEl();
    if (!modalEl) return;
    const q = session.questions[session.currentIndex];
    if (!q) return;

    session.answered = false;
    session.selectedOptionIndex = -1;
    session.timedOut = false;

    const editionEl = modalEl.querySelector("#dc-edition-heading");
    const counterEl = modalEl.querySelector("#dc-step-counter");
    const progressEl = modalEl.querySelector("#dc-progress-row");
    const stepsEl = modalEl.querySelector("#dc-progress-steps");
    const timerWrapEl = modalEl.querySelector("#dc-timer-bar-wrap");
    const bodyEl = modalEl.querySelector("#dc-modal-body");

    if (editionEl) editionEl.textContent = `التحدي اليومي #${session.edition}`;
    if (counterEl) counterEl.textContent = `${session.currentIndex + 1}/${TOTAL_QUESTIONS}`;
    if (progressEl) progressEl.hidden = false;
    if (stepsEl) stepsEl.innerHTML = renderProgressDotsHtml();
    if (timerWrapEl) timerWrapEl.hidden = false;

    const pointsTierClass =
      q.points >= 600 ? "tier-600" : q.points >= 400 ? "tier-400" : "tier-200";

    const optionsHtml = q.options
      .map(
        (opt, idx) => `
          <button
            type="button"
            class="dc-option-btn"
            data-dc-option-index="${idx}"
            aria-label="الخيار ${OPTION_LETTERS[idx] || idx + 1}: ${escapeHtml(opt)}"
          >
            <span class="dc-option-letter" aria-hidden="true">${OPTION_LETTERS[idx] || idx + 1}</span>
            <span class="dc-option-text">${escapeHtml(opt)}</span>
            <span class="dc-option-status" aria-hidden="true"></span>
          </button>
        `
      )
      .join("");

    if (bodyEl) {
      bodyEl.innerHTML = `
        <div class="dc-question-stage">
          <div class="dc-question-meta">
            <span class="dc-cat-pill">
              ${getIcon("layers", "dc-meta-svg")}
              <span>${escapeHtml(q.categoryName)}</span>
            </span>
            <span class="dc-points-pill ${pointsTierClass}" dir="ltr">
              ${getIcon("zap", "dc-meta-svg")}
              <span>${q.points}</span>
            </span>
          </div>

          <h3 id="dc-question-text" class="dc-question-text">${escapeHtml(q.question)}</h3>

          <div class="dc-options-grid" role="group" aria-label="خيارات الإجابة">
            ${optionsHtml}
          </div>

          <div id="dc-feedback-area" class="dc-feedback-area" hidden aria-live="polite"></div>
        </div>
      `;
    }

    startQuestionTimer();
  }

  function revealQuestionOutcome(selectedIndex, timedOut) {
    if (session.answered) return;
    session.answered = true;
    session.selectedOptionIndex = selectedIndex;
    session.timedOut = Boolean(timedOut);
    clearQuestionTimer();

    const modalEl = getModalEl();
    const q = session.questions[session.currentIndex];
    if (!modalEl || !q) return;

    const isCorrect = !timedOut && selectedIndex === q.correctIndex;
    session.results.push(isCorrect);

    if (isCorrect) {
      triggerAudio("correct");
      triggerHaptics("correct");
    } else if (timedOut) {
      triggerAudio("timeout");
      triggerHaptics("wrong");
    } else {
      triggerAudio("wrong");
      triggerHaptics("wrong");
    }

    // تحديث مؤشرات التقدم فوراً
    const stepsEl = modalEl.querySelector("#dc-progress-steps");
    if (stepsEl) {
      stepsEl.innerHTML = renderProgressDotsHtml();
    }

    // تمييز الإجابة الصحيحة والخاطئة وقفل الأزرار
    const optionBtns = modalEl.querySelectorAll(".dc-option-btn");
    optionBtns.forEach((btn) => {
      const idx = Number(btn.getAttribute("data-dc-option-index"));
      btn.disabled = true;
      btn.classList.add("is-locked");
      const statusSlot = btn.querySelector(".dc-option-status");
      if (idx === q.correctIndex) {
        btn.classList.add("is-correct");
        if (statusSlot) statusSlot.innerHTML = getIcon("check", "dc-opt-status-svg");
      } else if (!timedOut && idx === selectedIndex) {
        btn.classList.add("is-wrong");
        if (statusSlot) statusSlot.innerHTML = getIcon("x", "dc-opt-status-svg");
      } else {
        btn.classList.add("is-dimmed");
      }
    });

    const isLastQuestion = session.currentIndex >= TOTAL_QUESTIONS - 1;
    const nextLabel = isLastQuestion ? "عرض النتيجة" : "السؤال التالي";
    const outcomeBadge = isCorrect
      ? `<div class="dc-outcome-banner is-correct">${getIcon("check", "dc-outcome-svg")}<span>إجابة صحيحة!</span></div>`
      : timedOut
        ? `<div class="dc-outcome-banner is-wrong">${getIcon("clock", "dc-outcome-svg")}<span>انتهى الوقت — الإجابة الصحيحة: ${escapeHtml(q.answer)}</span></div>`
        : `<div class="dc-outcome-banner is-wrong">${getIcon("x", "dc-outcome-svg")}<span>إجابة خاطئة — الصحيح: ${escapeHtml(q.answer)}</span></div>`;

    const explanationHtml = q.explanation
      ? `<div class="dc-explanation-box">${getIcon("info", "dc-exp-svg")}<p>${escapeHtml(q.explanation)}</p></div>`
      : "";

    const feedbackEl = modalEl.querySelector("#dc-feedback-area");
    if (feedbackEl) {
      feedbackEl.hidden = false;
      feedbackEl.innerHTML = `
        ${outcomeBadge}
        ${explanationHtml}
        <button type="button" id="btn-dc-next" class="btn btn-primary btn-lg dc-next-btn">
          <span>${nextLabel}</span>
          ${getIcon(isLastQuestion ? "trophy" : "arrow-left", "dc-btn-svg")}
        </button>
      `;
    }
  }

  function handleQuestionTimeout() {
    revealQuestionOutcome(-1, true);
  }

  function handleNextStep() {
    triggerHaptics("tap");
    if (session.currentIndex < TOTAL_QUESTIONS - 1) {
      session.currentIndex++;
      renderCurrentQuestion();
      return;
    }

    // إتمام التحدي اليومي وحفظ السلسلة
    const elapsedSec = session.startedAtMs
      ? Math.max(1, Math.round((Date.now() - session.startedAtMs) / 1000))
      : 0;
    recordDailyCompletion(session.dateKey || getTodayDateKey(), session.results, elapsedSec);
    triggerAudio("complete");
    triggerHaptics("special");
    refreshHubBanner();
    renderResultScreen();
  }

  function getPerformanceMessage(score, total) {
    if (score >= total) return "أداء أسطوري! علامة كاملة في تحدي اليوم";
    if (score >= 4) return "ممتاز جداً! معلوماتك حاضرة بقوة";
    if (score >= 3) return "أداء جميل! ننتظرك غداً لكسر الرقم";
    if (score >= 1) return "بداية طيبة! جرب تحدي الغد لتعويضها";
    return "جولة إحماء! تحدي الغد فرصتك للتألق";
  }

  function renderResultScreen() {
    clearQuestionTimer();
    const modalEl = getModalEl();
    if (!modalEl) return;

    const stats = getStats();
    const record = stats.todayRecord || {
      score: session.results.filter(Boolean).length,
      total: TOTAL_QUESTIONS,
      results: session.results.slice(),
      elapsedSec: 0
    };
    const score = Number(record.score) || 0;
    const total = Number(record.total) || TOTAL_QUESTIONS;
    const streak = Math.max(1, Number(stats.currentStreak || stats.storedStreak) || 1);
    const bestStreak = Math.max(streak, Number(stats.bestStreak) || 1);

    const editionEl = modalEl.querySelector("#dc-edition-heading");
    const progressEl = modalEl.querySelector("#dc-progress-row");
    const timerWrapEl = modalEl.querySelector("#dc-timer-bar-wrap");
    const bodyEl = modalEl.querySelector("#dc-modal-body");

    if (editionEl) editionEl.textContent = `التحدي اليومي #${stats.edition}`;
    if (progressEl) progressEl.hidden = true;
    if (timerWrapEl) timerWrapEl.hidden = true;

    const tilesHtml = (Array.isArray(record.results) ? record.results : [])
      .slice(0, total)
      .map((ok, i) => {
        const cls = ok ? "is-correct" : "is-wrong";
        const iconName = ok ? "check" : "x";
        return `
          <div class="dc-result-tile ${cls}" aria-label="السؤال ${i + 1}: ${ok ? "صحيح" : "خطأ"}">
            ${getIcon(iconName, "dc-tile-svg")}
          </div>
        `;
      })
      .join("");

    const elapsedNote =
      record.elapsedSec > 0
        ? `<span class="dc-result-elapsed">${getIcon("clock", "dc-meta-svg")}<span>الزمن: ${record.elapsedSec} ثانية</span></span>`
        : "";

    if (bodyEl) {
      bodyEl.innerHTML = `
        <div class="dc-result-stage">
          <div class="dc-result-hero">
            <div class="dc-result-trophy" aria-hidden="true">${getIcon("trophy", "dc-trophy-svg")}</div>
            <div class="dc-result-score-line" dir="ltr">
              <strong id="dc-result-score-num">${score}</strong><span>/ ${total}</span>
            </div>
            <p class="dc-result-verdict">${escapeHtml(getPerformanceMessage(score, total))}</p>
            ${elapsedNote}
          </div>

          <div class="dc-result-tiles-grid" role="list" aria-label="ملخص إجابات اليوم">
            ${tilesHtml}
          </div>

          <div class="dc-streak-stats-grid">
            <div class="dc-stat-card is-highlight">
              <span class="dc-stat-ico" aria-hidden="true">${getIcon("flame", "dc-stat-svg")}</span>
              <div class="dc-stat-copy">
                <strong id="dc-stat-current-streak">${formatStreakLabel(streak)}</strong>
                <span>السلسلة الحالية</span>
              </div>
            </div>
            <div class="dc-stat-card">
              <span class="dc-stat-ico" aria-hidden="true">${getIcon("trophy", "dc-stat-svg")}</span>
              <div class="dc-stat-copy">
                <strong id="dc-stat-best-streak">${formatStreakLabel(bestStreak)}</strong>
                <span>أفضل سلسلة</span>
              </div>
            </div>
          </div>

          <div class="dc-next-countdown-box" aria-live="off">
            ${getIcon("clock", "dc-countdown-svg")}
            <span>التحدي القادم خلال</span>
            <strong id="dc-next-countdown-val" dir="ltr">${formatCountdownToMidnight()}</strong>
          </div>

          <div class="dc-share-actions">
            <button type="button" id="btn-dc-share" class="btn btn-primary btn-lg dc-share-primary-btn">
              ${getIcon("share", "dc-btn-svg")}
              <span>مشاركة النتيجة</span>
            </button>
            <button type="button" id="btn-dc-copy" class="btn btn-secondary btn-lg dc-share-copy-btn">
              ${getIcon("copy", "dc-btn-svg")}
              <span>نسخ النص</span>
            </button>
          </div>
        </div>
      `;
    }

    startNextDayCountdown();
  }

  /* =========================================================
     9) فتح وإغلاق النافذة وربط الأحداث
     ========================================================= */
  function bindModalEvents() {
    if (boundEvents || typeof document === "undefined") return;
    const modalEl = getModalEl();
    if (!modalEl) return;
    boundEvents = true;

    modalEl.addEventListener("click", (ev) => {
      if (ev.target === modalEl) {
        close();
        return;
      }

      const closeBtn = ev.target.closest("#btn-close-daily-challenge, #btn-dc-close-err");
      if (closeBtn) {
        close();
        return;
      }

      const optionBtn = ev.target.closest(".dc-option-btn");
      if (optionBtn && !optionBtn.disabled && !session.answered) {
        const idx = Number(optionBtn.getAttribute("data-dc-option-index"));
        if (Number.isInteger(idx) && idx >= 0) {
          revealQuestionOutcome(idx, false);
        }
        return;
      }

      if (ev.target.closest("#btn-dc-next")) {
        handleNextStep();
        return;
      }

      if (ev.target.closest("#btn-dc-share")) {
        handleShareResult();
        return;
      }

      if (ev.target.closest("#btn-dc-copy")) {
        handleCopyResult();
        return;
      }

      if (ev.target.closest("#btn-dc-retry")) {
        startFreshDailyRun();
      }
    });

    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && session.isOpen) {
        close();
      }
    });
  }

  async function startFreshDailyRun() {
    const todayKey = getTodayDateKey();
    session.dateKey = todayKey;
    session.edition = getEditionNumber(todayKey);
    session.isLoading = true;
    session.questions = [];
    session.currentIndex = 0;
    session.results = [];
    session.answered = false;
    session.selectedOptionIndex = -1;
    session.timedOut = false;

    renderLoadingState();

    try {
      const questions = await buildDailyQuestionSet(todayKey);
      if (!session.isOpen) return;
      session.isLoading = false;

      if (!Array.isArray(questions) || questions.length < TOTAL_QUESTIONS) {
        renderErrorState("لم نتمكن من تجهيز الأسئلة الخمسة للتحدي اليومي. حاول مجدداً.");
        return;
      }

      session.questions = questions;
      session.startedAtMs = Date.now();
      renderCurrentQuestion();
    } catch (_err) {
      if (!session.isOpen) return;
      session.isLoading = false;
      renderErrorState("حدث خطأ أثناء تحميل أسئلة التحدي اليومي.");
    }
  }

  async function open() {
    const modalEl = getModalEl();
    if (!modalEl) return;

    bindModalEvents();
    clearQuestionTimer();
    clearNextDayCountdown();

    const todayKey = getTodayDateKey();
    session.dateKey = todayKey;
    session.edition = getEditionNumber(todayKey);
    session.isOpen = true;

    modalEl.hidden = false;
    modalEl.classList.add("open");
    modalEl.setAttribute("aria-hidden", "false");
    try {
      document.body.style.overflow = "hidden";
    } catch (_err) {}

    triggerAudio("open");
    triggerHaptics("tap");

    const stats = getStats();
    if (stats.playedToday && stats.todayRecord) {
      renderResultScreen();
      return;
    }

    await startFreshDailyRun();
  }

  function close() {
    const modalEl = getModalEl();
    session.isOpen = false;
    session.isLoading = false;
    clearQuestionTimer();
    clearNextDayCountdown();

    if (modalEl) {
      modalEl.classList.remove("open");
      modalEl.hidden = true;
      modalEl.setAttribute("aria-hidden", "true");
    }

    try {
      const anyOpen = document.querySelector(".modal-overlay.open");
      if (!anyOpen) {
        document.body.style.overflow = "";
      }
    } catch (_err) {}

    refreshHubBanner();
  }

  function init(options) {
    if (options && typeof options === "object") {
      if (typeof options.ensureCategoryMetaLoaded === "function") {
        deps.ensureCategoryMetaLoaded = options.ensureCategoryMetaLoaded;
      }
      if (typeof options.getCategoriesMeta === "function") {
        deps.getCategoriesMeta = options.getCategoriesMeta;
      }
      if (typeof options.ensureCategoriesQuestionsLoaded === "function") {
        deps.ensureCategoriesQuestionsLoaded = options.ensureCategoriesQuestionsLoaded;
      }
      if (typeof options.loadCategoriesByIds === "function") {
        deps.loadCategoriesByIds = options.loadCategoriesByIds;
      }
      if (typeof options.getAllCategories === "function") {
        deps.getAllCategories = options.getAllCategories;
      }
      if (typeof options.showToast === "function") {
        deps.showToast = options.showToast;
      }
      if (typeof options.onAudio === "function") {
        deps.onAudio = options.onAudio;
      }
      if (typeof options.onHaptics === "function") {
        deps.onHaptics = options.onHaptics;
      }
    }

    bindModalEvents();
    refreshHubBanner();
    initialized = true;
    return api;
  }

  const api = Object.freeze({
    init,
    open,
    close,
    refreshHubBanner,
    getStats,
    getTodayDateKey,
    getEditionNumber,
    buildShareText,
    isInitialized: () => initialized
  });

  global.TaaleelahDailyChallenge = api;
})(typeof window !== "undefined" ? window : globalThis);
