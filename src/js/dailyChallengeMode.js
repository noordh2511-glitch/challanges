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
  const MAX_FREEZE_SHIELDS = 3;
  const STREAK_FREEZE_INTERVAL = 5;
  const HISTORY_RETENTION_DAYS = 120;
  const MAX_CALENDAR_MONTHS_BACK = 4;
  const ARABIC_MONTH_NAMES = Object.freeze([
    "يناير",
    "فبراير",
    "مارس",
    "أبريل",
    "مايو",
    "يونيو",
    "يوليو",
    "أغسطس",
    "سبتمبر",
    "أكتوبر",
    "نوفمبر",
    "ديسمبر"
  ]);
  const ARABIC_WEEKDAY_LABELS = Object.freeze([
    "سبت",
    "أحد",
    "إثنين",
    "ثلاثاء",
    "أربعاء",
    "خميس",
    "جمعة"
  ]);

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
    lastUrgentSecond: -1,
    activeDuel: null,
    duelElapsedSec: 0,
    justEarnedFreeze: false,
    usedFreezeYesterdayNotice: false,
    calendarDrawerOpen: false,
    calendarYear: 0,
    calendarMonth: 0,
    calendarSelectedDate: ""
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

  function shiftDateKey(dateKey, deltaDays) {
    const { y, m, d } = parseDateKey(dateKey || getTodayDateKey());
    const shifted = new Date(y, m - 1, d + (Number(deltaDays) || 0));
    return getTodayDateKey(shifted);
  }

  function getYesterdayDateKey(dateKey) {
    return shiftDateKey(dateKey || getTodayDateKey(), -1);
  }

  function formatArabicDateLabel(dateKey) {
    const { y, m, d } = parseDateKey(dateKey);
    const monthName = ARABIC_MONTH_NAMES[Math.max(0, Math.min(11, m - 1))] || "";
    return `${d} ${monthName} ${y}`;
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
     2) التخزين المحلي ومنطق السلسلة ودرع التجميد (LocalStorage + Streak + Freeze)
     ========================================================= */
  function createEmptyStore() {
    return {
      lastPlayedDate: "",
      currentStreak: 0,
      bestStreak: 0,
      totalPlayed: 0,
      history: {},
      freezeShields: 0,
      frozenDates: [],
      lastFreezeNoticeDate: ""
    };
  }

  function sanitizeFrozenDates(rawList) {
    if (!Array.isArray(rawList)) return [];
    const seen = new Set();
    const cleaned = [];
    for (let i = 0; i < rawList.length; i++) {
      const item = typeof rawList[i] === "string" ? rawList[i].trim() : "";
      if (!item || !/^\d{4}-\d{2}-\d{2}$/.test(item) || seen.has(item)) continue;
      seen.add(item);
      cleaned.push(item);
    }
    cleaned.sort();
    if (cleaned.length > HISTORY_RETENTION_DAYS) {
      return cleaned.slice(-HISTORY_RETENTION_DAYS);
    }
    return cleaned;
  }

  function clampFreezeShields(val) {
    const n = Math.floor(Number(val) || 0);
    return Math.max(0, Math.min(MAX_FREEZE_SHIELDS, n));
  }

  function hasFrozenDate(store, dateKey) {
    return Boolean(
      store &&
      Array.isArray(store.frozenDates) &&
      dateKey &&
      store.frozenDates.includes(dateKey)
    );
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
        history: parsed.history && typeof parsed.history === "object" ? parsed.history : {},
        freezeShields: clampFreezeShields(parsed.freezeShields),
        frozenDates: sanitizeFrozenDates(parsed.frozenDates),
        lastFreezeNoticeDate: typeof parsed.lastFreezeNoticeDate === "string" ? parsed.lastFreezeNoticeDate.trim() : ""
      };
    } catch (_err) {
      return createEmptyStore();
    }
  }

  function saveStore(store) {
    try {
      if (!global.localStorage) return;
      // الاحتفاظ بآخر 120 يوماً في السجل والتواريخ المجمّدة لمنع تضخم التخزين
      const historyKeys = Object.keys(store.history || {}).sort();
      if (historyKeys.length > HISTORY_RETENTION_DAYS) {
        const trimmed = {};
        historyKeys.slice(-HISTORY_RETENTION_DAYS).forEach((k) => {
          trimmed[k] = store.history[k];
        });
        store.history = trimmed;
      }
      store.freezeShields = clampFreezeShields(store.freezeShields);
      store.frozenDates = sanitizeFrozenDates(store.frozenDates);
      store.lastFreezeNoticeDate =
        typeof store.lastFreezeNoticeDate === "string" ? store.lastFreezeNoticeDate.trim() : "";
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch (_err) {}
  }

  function reconcileStreakFreeze(store, todayKeyOverride) {
    const targetStore = store && typeof store === "object" ? store : createEmptyStore();
    const todayKey = todayKeyOverride || getTodayDateKey();
    const yesterdayKey = getYesterdayDateKey(todayKey);
    const twoDaysAgoKey = shiftDateKey(todayKey, -2);

    if (!Array.isArray(targetStore.frozenDates)) {
      targetStore.frozenDates = [];
    }
    targetStore.freezeShields = clampFreezeShields(targetStore.freezeShields);

    const playedToday = Boolean(targetStore.history && targetStore.history[todayKey]);
    const playedYesterday = Boolean(targetStore.history && targetStore.history[yesterdayKey]);
    const alreadyFrozenYesterday = hasFrozenDate(targetStore, yesterdayKey);

    // إذا فات اللاعب يوماً واحداً فقط (آخر لعب كان قبل يومين) ولديه سلسلة نشطة ودرع متاح -> استهلاك درع تلقائياً
    if (
      !playedToday &&
      !playedYesterday &&
      !alreadyFrozenYesterday &&
      targetStore.lastPlayedDate === twoDaysAgoKey &&
      Number(targetStore.currentStreak) > 0 &&
      targetStore.freezeShields > 0
    ) {
      targetStore.freezeShields = clampFreezeShields(targetStore.freezeShields - 1);
      targetStore.frozenDates = sanitizeFrozenDates([...targetStore.frozenDates, yesterdayKey]);
      saveStore(targetStore);
      return {
        store: targetStore,
        usedFreezeYesterday: true,
        consumedNow: true,
        showNotice: targetStore.lastFreezeNoticeDate !== yesterdayKey,
        frozenDate: yesterdayKey
      };
    }

    if (!playedToday && alreadyFrozenYesterday && Number(targetStore.currentStreak) > 0) {
      return {
        store: targetStore,
        usedFreezeYesterday: true,
        consumedNow: false,
        showNotice: targetStore.lastFreezeNoticeDate !== yesterdayKey,
        frozenDate: yesterdayKey
      };
    }

    return {
      store: targetStore,
      usedFreezeYesterday: false,
      consumedNow: false,
      showNotice: false,
      frozenDate: ""
    };
  }

  function markFreezeNoticeSeen(frozenDateKey) {
    if (!frozenDateKey) return;
    const store = loadStore();
    if (store.lastFreezeNoticeDate === frozenDateKey) return;
    store.lastFreezeNoticeDate = frozenDateKey;
    saveStore(store);
  }

  function getActiveStreakFromStore(store, todayKey) {
    if (!store || !store.currentStreak) return 0;
    const yesterdayKey = getYesterdayDateKey(todayKey);
    if (
      store.lastPlayedDate === todayKey ||
      store.lastPlayedDate === yesterdayKey ||
      hasFrozenDate(store, yesterdayKey)
    ) {
      return Math.max(0, Number(store.currentStreak) || 0);
    }
    return 0;
  }

  function computeDaysToNextFreeze(activeStreak) {
    const s = Math.max(0, Math.floor(Number(activeStreak) || 0));
    const rem = s % STREAK_FREEZE_INTERVAL;
    return rem === 0 ? STREAK_FREEZE_INTERVAL : STREAK_FREEZE_INTERVAL - rem;
  }

  function recordDailyCompletion(dateKey, results, elapsedSec) {
    const store = loadStore();
    const todayKey = dateKey || getTodayDateKey();
    const freezeCheck = reconcileStreakFreeze(store, todayKey);
    const yesterdayKey = getYesterdayDateKey(todayKey);
    const cleanResults = Array.isArray(results)
      ? results.slice(0, TOTAL_QUESTIONS).map(Boolean)
      : [];
    while (cleanResults.length < TOTAL_QUESTIONS) {
      cleanResults.push(false);
    }
    const score = cleanResults.filter(Boolean).length;
    const alreadyPlayedToday = Boolean(store.history && store.history[todayKey]);
    let justEarnedFreeze = false;

    if (!alreadyPlayedToday) {
      const yesterdayProtected = hasFrozenDate(store, yesterdayKey);
      if (store.lastPlayedDate === yesterdayKey || yesterdayProtected) {
        store.currentStreak = (Number(store.currentStreak) || 0) + 1;
      } else if (store.lastPlayedDate === todayKey) {
        store.currentStreak = Math.max(1, Number(store.currentStreak) || 1);
      } else {
        store.currentStreak = 1;
      }
      store.bestStreak = Math.max(Number(store.bestStreak) || 0, store.currentStreak);
      store.totalPlayed = (Number(store.totalPlayed) || 0) + 1;
      store.lastPlayedDate = todayKey;

      if (
        store.currentStreak > 0 &&
        store.currentStreak % STREAK_FREEZE_INTERVAL === 0 &&
        store.freezeShields < MAX_FREEZE_SHIELDS
      ) {
        store.freezeShields = clampFreezeShields(store.freezeShields + 1);
        justEarnedFreeze = true;
      }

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
      record: store.history[todayKey],
      justEarnedFreeze,
      usedFreezeYesterday: Boolean(freezeCheck.usedFreezeYesterday)
    };
  }

  function getStats(todayKeyOverride) {
    const todayKey = todayKeyOverride || getTodayDateKey();
    const store = loadStore();
    const freezeCheck = reconcileStreakFreeze(store, todayKey);
    const todayRecord = store.history && store.history[todayKey] ? store.history[todayKey] : null;
    const activeStreak = getActiveStreakFromStore(store, todayKey);
    const daysToNextFreeze = computeDaysToNextFreeze(activeStreak);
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
      totalPlayed: store.totalPlayed,
      freezeShields: clampFreezeShields(store.freezeShields),
      maxFreezeShields: MAX_FREEZE_SHIELDS,
      frozenDates: sanitizeFrozenDates(store.frozenDates),
      lastFreezeNoticeDate: store.lastFreezeNoticeDate || "",
      usedFreezeYesterday: Boolean(freezeCheck.usedFreezeYesterday),
      showFreezeNotice: Boolean(freezeCheck.showNotice),
      frozenYesterdayDate: freezeCheck.frozenDate || "",
      daysToNextFreeze,
      history: store.history || {}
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
     4.5) ترميز وفك ترميز رابط مواجهة الشبح (Phase H5 — Base64URL UTF-8)
     ========================================================= */
  const DUEL_TOKEN_VERSION = 1;
  const DUEL_MAX_ELAPSED_SEC = 600;
  const DUEL_MAX_NAME_LEN = 24;
  const DUEL_DEFAULT_NAME = "صديقك";

  function isValidDateKey(dateKey) {
    const str = String(dateKey || "").trim();
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
    if (!m) return false;
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
    const dt = new Date(Date.UTC(y, mo - 1, d));
    return (
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() === mo - 1 &&
      dt.getUTCDate() === d
    );
  }

  function sanitizeDuelName(rawName) {
    const cleaned = String(rawName || "")
      .replace(/[\u0000-\u001F\u007F]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, DUEL_MAX_NAME_LEN);
    if (!cleaned || cleaned === "لاعب جديد") {
      return DUEL_DEFAULT_NAME;
    }
    return cleaned;
  }

  function getCurrentPlayerDuelName() {
    try {
      const profileName = global.SeenJeemProfile?.getProfile?.()?.displayName;
      return sanitizeDuelName(profileName);
    } catch (_err) {
      return DUEL_DEFAULT_NAME;
    }
  }

  function normalizeResultsMask(results) {
    if (typeof results === "string" && /^[01]{5}$/.test(results.trim())) {
      return results.trim();
    }
    const arr = Array.isArray(results) ? results.slice(0, TOTAL_QUESTIONS) : [];
    let mask = "";
    for (let i = 0; i < TOTAL_QUESTIONS; i++) {
      mask += arr[i] ? "1" : "0";
    }
    return mask;
  }

  function bytesToBase64Url(bytes) {
    let binary = "";
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    let base64 = "";
    if (typeof global.btoa === "function") {
      base64 = global.btoa(binary);
    } else if (typeof Buffer !== "undefined") {
      base64 = Buffer.from(bytes).toString("base64");
    }
    return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function base64UrlToBytes(token) {
    const clean = String(token || "").trim();
    if (!clean || clean.length > 512 || !/^[A-Za-z0-9_-]+$/.test(clean)) {
      return null;
    }
    let base64 = clean.replace(/-/g, "+").replace(/_/g, "/");
    const padLen = base64.length % 4;
    if (padLen === 1) return null;
    if (padLen > 0) {
      base64 += "=".repeat(4 - padLen);
    }
    if (typeof global.atob === "function") {
      const binary = global.atob(base64);
      const out = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        out[i] = binary.charCodeAt(i);
      }
      return out;
    }
    if (typeof Buffer !== "undefined") {
      return new Uint8Array(Buffer.from(base64, "base64"));
    }
    return null;
  }

  function encodeDuelToken(payload) {
    const input = payload && typeof payload === "object" ? payload : {};
    const dateKey = isValidDateKey(input.dateKey || input.d)
      ? String(input.dateKey || input.d).trim()
      : getTodayDateKey();
    const cleanName = sanitizeDuelName(input.challengerName != null ? input.challengerName : input.n);
    const resultsMask = normalizeResultsMask(input.results != null ? input.results : input.r);
    const derivedScore = resultsMask.split("").filter((ch) => ch === "1").length;
    const rawScore = input.score != null ? input.score : input.s;
    const scoreNum =
      rawScore !== undefined && rawScore !== null && Number.isFinite(Number(rawScore))
        ? Math.max(0, Math.min(TOTAL_QUESTIONS, Math.round(Number(rawScore))))
        : derivedScore;
    const rawElapsed = input.elapsedSec != null ? input.elapsedSec : input.t;
    const elapsedNum = Number.isFinite(Number(rawElapsed))
      ? Math.max(0, Math.min(DUEL_MAX_ELAPSED_SEC, Math.round(Number(rawElapsed))))
      : 0;

    const compact = {
      v: DUEL_TOKEN_VERSION,
      d: dateKey,
      n: cleanName.slice(0, DUEL_MAX_NAME_LEN),
      s: scoreNum,
      t: elapsedNum,
      r: resultsMask
    };

    const json = JSON.stringify(compact);
    const encoder = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;
    const bytes = encoder
      ? encoder.encode(json)
      : new Uint8Array(Buffer.from(json, "utf8"));
    return bytesToBase64Url(bytes);
  }

  function decodeDuelToken(token) {
    try {
      if (typeof token !== "string") return null;
      const bytes = base64UrlToBytes(token);
      if (!bytes || bytes.length === 0) return null;

      let json = "";
      if (typeof TextDecoder !== "undefined") {
        json = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } else if (typeof Buffer !== "undefined") {
        json = Buffer.from(bytes).toString("utf8");
      } else {
        return null;
      }

      const parsed = JSON.parse(json);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return null;
      }
      if (parsed.v !== DUEL_TOKEN_VERSION) return null;
      if (typeof parsed.d !== "string" || !isValidDateKey(parsed.d)) return null;
      if (typeof parsed.s !== "number" || !Number.isInteger(parsed.s) || parsed.s < 0 || parsed.s > TOTAL_QUESTIONS) {
        return null;
      }
      if (typeof parsed.t !== "number" || !Number.isFinite(parsed.t) || parsed.t < 0 || parsed.t > DUEL_MAX_ELAPSED_SEC) {
        return null;
      }
      if (typeof parsed.r !== "string" || !/^[01]{5}$/.test(parsed.r)) {
        return null;
      }

      const cleanName = sanitizeDuelName(typeof parsed.n === "string" ? parsed.n : "");
      const roundedElapsed = Math.round(parsed.t);
      const resultsBool = parsed.r.split("").map((ch) => ch === "1");

      return {
        v: DUEL_TOKEN_VERSION,
        d: parsed.d,
        n: cleanName,
        s: parsed.s,
        t: roundedElapsed,
        r: parsed.r,
        dateKey: parsed.d,
        challengerName: cleanName,
        score: parsed.s,
        elapsedSec: roundedElapsed,
        results: resultsBool
      };
    } catch (_err) {
      return null;
    }
  }

  function buildDuelUrl(payload) {
    const token =
      typeof payload === "string" && payload.trim()
        ? payload.trim()
        : encodeDuelToken(payload);
    let base = "https://meedanplay.app/";
    try {
      if (
        global.location &&
        global.location.origin &&
        global.location.origin !== "null"
      ) {
        base = `${global.location.origin}${global.location.pathname || "/"}`;
      }
    } catch (_err) {}
    return `${base}?duel=${encodeURIComponent(token)}`;
  }

  function buildDuelInviteShareText(payload) {
    const dateKey = payload.dateKey || getTodayDateKey();
    const edition = getEditionNumber(dateKey);
    const score = Math.max(0, Math.min(TOTAL_QUESTIONS, Number(payload.score) || 0));
    const elapsedSec = Math.max(0, Math.round(Number(payload.elapsedSec) || 0));
    const duelUrl = buildDuelUrl(payload);
    const timeLine = elapsedSec > 0 ? ` في ${elapsedSec} ثانية` : "";

    return [
      `تحدّاني بنفس أسئلتي في تعليلة (#${edition})!`,
      `حقّقت ${score}/${TOTAL_QUESTIONS}${timeLine}`,
      "تقدر تكسر رقمي على نفس الـ 5 أسئلة بالضبط؟",
      duelUrl
    ].join("\n");
  }

  async function shareOrCopyDuelText(title, text, toastMessage) {
    triggerHaptics("tap");
    if (global.navigator && typeof global.navigator.share === "function") {
      try {
        await global.navigator.share({ title, text });
        return;
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }
    }
    const ok = await copyTextToClipboard(text);
    if (ok) {
      notifyToast(toastMessage || "تم نسخ رابط التحدي للحافظة — أرسله لصديقك على واتساب!", "success");
    } else {
      notifyToast("تعذّر النسخ التلقائي — يمكنك نسخ الرابط يدوياً.", "info");
    }
  }

  function getLatestOwnDuelPayload() {
    const stats = getStats();
    if (session.activeDuel) {
      return {
        dateKey: session.activeDuel.d,
        challengerName: getCurrentPlayerDuelName(),
        score: session.results.filter(Boolean).length,
        elapsedSec: session.duelElapsedSec || 1,
        results: session.results.slice(0, TOTAL_QUESTIONS)
      };
    }
    const rec = stats.todayRecord || {
      score: session.results.filter(Boolean).length,
      elapsedSec: 0,
      results: session.results.slice(0, TOTAL_QUESTIONS)
    };
    return {
      dateKey: stats.dateKey || session.dateKey || getTodayDateKey(),
      challengerName: getCurrentPlayerDuelName(),
      score: Number(rec.score) || 0,
      elapsedSec: Number(rec.elapsedSec) || 0,
      results: Array.isArray(rec.results) ? rec.results.slice(0, TOTAL_QUESTIONS) : []
    };
  }

  async function handleCreateDuelChallenge() {
    const payload = getLatestOwnDuelPayload();
    const text = buildDuelInviteShareText(payload);
    const edition = getEditionNumber(payload.dateKey);
    await shareOrCopyDuelText(
      `تحدّاني بنفس أسئلتي في تعليلة #${edition}`,
      text,
      "تم نسخ رابط التحدي للحافظة — شاركه مع صديقك على واتساب!"
    );
  }

  function evaluateDuelOutcome(myScore, myTime, oppScore, oppTime) {
    if (myScore > oppScore) return "win";
    if (myScore < oppScore) return "loss";
    if (myTime < oppTime) return "win";
    if (myTime > oppTime) return "loss";
    return "tie";
  }

  async function handleShareDuelReply() {
    const duel = session.activeDuel;
    if (!duel) {
      await handleCreateDuelChallenge();
      return;
    }
    const myPayload = getLatestOwnDuelPayload();
    const myScore = myPayload.score;
    const myTime = myPayload.elapsedSec;
    const outcome = evaluateDuelOutcome(myScore, myTime, duel.s, duel.t);
    const newDuelUrl = buildDuelUrl(myPayload);

    let headline = `تعادل متطابق مع ${duel.n} في تحدي تعليلة!`;
    if (outcome === "win") {
      headline = `كسرت رقم ${duel.n} في تحدي تعليلة!`;
    } else if (outcome === "loss") {
      headline = `تقدّم عليّ ${duel.n} هذه المرة في تحدي تعليلة!`;
    }

    const text = [
      headline,
      `نتيجتي: ${myScore}/${TOTAL_QUESTIONS} (${myTime} ث) مقابل ${duel.n}: ${duel.s}/${TOTAL_QUESTIONS} (${duel.t} ث)`,
      "تحدّاني أنت الآن على نفس الأسئلة:",
      newDuelUrl
    ].join("\n");

    await shareOrCopyDuelText(
      "رد مواجهة تعليلة",
      text,
      "تم نسخ الرد ورابط التحدي الجديد — ألصقه في واتساب!"
    );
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
    const freezeBadge = document.getElementById("hub-daily-freeze-badge");
    const freezeText = document.getElementById("hub-daily-freeze-text");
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
        statusEl.textContent = stats.usedFreezeYesterday
          ? "درع التجميد أنقذ سلسلتك أمس! العب تحدي اليوم لتواصل السلسلة."
          : `إصدار #${stats.edition} • نفس الأسئلة لجميع اللاعبين اليوم`;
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

    if (freezeBadge && freezeText) {
      if (stats.usedFreezeYesterday && !stats.playedToday) {
        freezeBadge.hidden = false;
        freezeBadge.classList.add("is-freeze-saved");
        freezeText.textContent =
          stats.freezeShields > 0
            ? `أنقذ سلسلتك • ${stats.freezeShields} درع`
            : "أنقذ سلسلتك أمس";
      } else if (stats.freezeShields > 0) {
        freezeBadge.hidden = false;
        freezeBadge.classList.remove("is-freeze-saved");
        freezeText.textContent =
          stats.freezeShields === 1 ? "درع تجميد 1" : `دروع تجميد ${stats.freezeShields}`;
      } else {
        freezeBadge.hidden = true;
        freezeBadge.classList.remove("is-freeze-saved");
        freezeText.textContent = "";
      }
    }
  }

  /* =========================================================
     7.5) تقويم الستريك الشهري التفاعلي + شريط درع التجميد (Phase I3)
     ========================================================= */
  function ensureCalendarViewMonth(todayKey) {
    const { y, m } = parseDateKey(todayKey || getTodayDateKey());
    if (!session.calendarYear || session.calendarMonth < 0 || session.calendarMonth > 11) {
      session.calendarYear = y;
      session.calendarMonth = m - 1;
    }
  }

  function getMonthOffsetFromCurrent(year, monthIndex, todayKey) {
    const { y, m } = parseDateKey(todayKey || getTodayDateKey());
    return (y - year) * 12 + (m - 1 - monthIndex);
  }

  function shiftViewedCalendarMonth(delta) {
    const todayKey = getTodayDateKey();
    ensureCalendarViewMonth(todayKey);
    const candidate = new Date(session.calendarYear, session.calendarMonth + delta, 1);
    const nextY = candidate.getFullYear();
    const nextM = candidate.getMonth();
    const offset = getMonthOffsetFromCurrent(nextY, nextM, todayKey);
    if (offset < 0 || offset > MAX_CALENDAR_MONTHS_BACK) return false;
    session.calendarYear = nextY;
    session.calendarMonth = nextM;
    return true;
  }

  function formatDaysToFreezeText(days, shields) {
    if (shields >= MAX_FREEZE_SHIELDS) {
      return `مخزون الدروع ممتلئ (${MAX_FREEZE_SHIELDS}/${MAX_FREEZE_SHIELDS})`;
    }
    if (days <= 1) {
      return "متبقي يوم واحد متتالي للدرع المجاني القادم";
    }
    if (days === 2) {
      return "متبقي يومان متتاليان للدرع المجاني القادم";
    }
    return `متبقي ${days} أيام متتالية للدرع المجاني القادم`;
  }

  function renderCalendarDetailHtml(dateKey, stats) {
    if (!dateKey) {
      return `<div class="dc-cal-detail-empty">${getIcon("info", "dc-meta-svg")}<span>اضغط على أي يوم مكتمل أو محمي بدرع لعرض التفاصيل</span></div>`;
    }
    const rec = stats.history && stats.history[dateKey] ? stats.history[dateKey] : null;
    const isFrozen = Array.isArray(stats.frozenDates) && stats.frozenDates.includes(dateKey);
    const label = formatArabicDateLabel(dateKey);

    if (rec) {
      const sc = Number(rec.score) || 0;
      const tot = Number(rec.total) || TOTAL_QUESTIONS;
      const isPerf = sc >= tot;
      const elapsed = Number(rec.elapsedSec) || 0;
      const elapsedHtml = elapsed > 0
        ? `<span class="dc-cal-detail-pill">${getIcon("clock", "dc-meta-svg")}<span>${elapsed} ث</span></span>`
        : "";
      return `
        <div class="dc-cal-detail-card ${isPerf ? "is-perfect" : "is-completed"}">
          <div class="dc-cal-detail-lead">
            <span class="dc-cal-detail-ico" aria-hidden="true">${getIcon(isPerf ? "trophy" : "check-circle", "dc-meta-svg")}</span>
            <strong class="dc-cal-detail-date">${escapeHtml(label)}</strong>
          </div>
          <div class="dc-cal-detail-meta">
            <span class="dc-cal-detail-pill is-score" dir="ltr">${sc}/${tot}</span>
            ${elapsedHtml}
          </div>
        </div>
      `;
    }

    if (isFrozen) {
      return `
        <div class="dc-cal-detail-card is-frozen">
          <div class="dc-cal-detail-lead">
            <span class="dc-cal-detail-ico" aria-hidden="true">${getIcon("shield", "dc-meta-svg")}</span>
            <strong class="dc-cal-detail-date">${escapeHtml(label)}</strong>
          </div>
          <div class="dc-cal-detail-meta">
            <span class="dc-cal-detail-pill is-frozen-pill">${getIcon("snowflake", "dc-meta-svg")}<span>محمي بدرع التجميد</span></span>
          </div>
        </div>
      `;
    }

    return `<div class="dc-cal-detail-empty">${getIcon("info", "dc-meta-svg")}<span>اضغط على أي يوم مكتمل أو محمي بدرع لعرض التفاصيل</span></div>`;
  }

  function renderStreakCalendarSectionHtml(statsOverride) {
    const stats = statsOverride || getStats();
    const todayKey = stats.dateKey || getTodayDateKey();
    ensureCalendarViewMonth(todayKey);

    const viewY = session.calendarYear;
    const viewM = session.calendarMonth; // 0..11
    const monthOffset = getMonthOffsetFromCurrent(viewY, viewM, todayKey);
    const canGoPrev = monthOffset < MAX_CALENDAR_MONTHS_BACK;
    const canGoNext = monthOffset > 0;
    const monthTitle = `${ARABIC_MONTH_NAMES[viewM] || ""} ${viewY}`;

    const shields = clampFreezeShields(stats.freezeShields);
    const daysToNext = Number(stats.daysToNextFreeze) || STREAK_FREEZE_INTERVAL;
    const progressPct =
      shields >= MAX_FREEZE_SHIELDS
        ? 100
        : Math.max(0, Math.min(100, Math.round(((STREAK_FREEZE_INTERVAL - daysToNext) / STREAK_FREEZE_INTERVAL) * 100)));

    const shieldPipsHtml = [];
    for (let i = 0; i < MAX_FREEZE_SHIELDS; i++) {
      const isFilled = i < shields;
      shieldPipsHtml.push(
        `<span class="dc-freeze-pip ${isFilled ? "is-filled" : "is-empty"}" aria-hidden="true">${getIcon("shield", "dc-freeze-pip-svg")}</span>`
      );
    }

    // بناء شبكة التقويم الشهرية (السبت = العمود الأول في RTL)
    const firstDayOfMonth = new Date(viewY, viewM, 1);
    const daysInMonth = new Date(viewY, viewM + 1, 0).getDate();
    const startOffset = (firstDayOfMonth.getDay() + 1) % 7; // 0=سبت .. 6=جمعة
    const frozenSet = new Set(Array.isArray(stats.frozenDates) ? stats.frozenDates : []);
    const historyMap = stats.history || {};

    // تحديد افتراضي لليوم المختار إذا لم يُختر يوم بعد
    let selectedKey = session.calendarSelectedDate;
    if (selectedKey && !historyMap[selectedKey] && !frozenSet.has(selectedKey)) {
      selectedKey = "";
    }
    if (!selectedKey) {
      if (historyMap[todayKey] || frozenSet.has(todayKey)) {
        selectedKey = todayKey;
      } else if (stats.frozenYesterdayDate && frozenSet.has(stats.frozenYesterdayDate)) {
        selectedKey = stats.frozenYesterdayDate;
      }
    }

    const cellsHtml = [];
    for (let lead = 0; lead < startOffset; lead++) {
      cellsHtml.push(`<span class="dc-cal-day is-outside" aria-hidden="true"></span>`);
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const cellKey = `${viewY}-${pad2(viewM + 1)}-${pad2(day)}`;
      const rec = historyMap[cellKey] || null;
      const isFrozen = !rec && frozenSet.has(cellKey);
      const isToday = cellKey === todayKey;
      const isFuture = cellKey > todayKey;
      const isSelected = Boolean(selectedKey && selectedKey === cellKey);

      const classes = ["dc-cal-day"];
      let stateLabel = "";
      let badgeHtml = "";

      if (rec) {
        const sc = Number(rec.score) || 0;
        const tot = Number(rec.total) || TOTAL_QUESTIONS;
        if (sc >= tot) {
          classes.push("is-perfect");
          stateLabel = `مكتمل مثالي ${sc}/${tot}`;
        } else {
          classes.push("is-completed");
          stateLabel = `مكتمل ${sc}/${tot}`;
        }
        badgeHtml = `<span class="dc-cal-day-dot" aria-hidden="true"></span>`;
      } else if (isFrozen) {
        classes.push("is-frozen");
        stateLabel = "محمي بدرع التجميد";
        badgeHtml = `<span class="dc-cal-day-shield" aria-hidden="true">${getIcon("shield", "dc-cal-mini-shield-svg")}</span>`;
      } else if (isFuture) {
        classes.push("is-future");
        stateLabel = "قادم";
      } else if (!isToday) {
        classes.push("is-missed");
        stateLabel = "فائت";
      }

      if (isToday) classes.push("is-today");
      if (isSelected) classes.push("is-selected");

      const isInteractive = Boolean(rec || isFrozen);
      if (isInteractive) {
        cellsHtml.push(`
          <button
            type="button"
            class="${classes.join(" ")}"
            data-dc-cal-day="${cellKey}"
            aria-pressed="${String(isSelected)}"
            aria-label="${escapeHtml(formatArabicDateLabel(cellKey))} — ${escapeHtml(stateLabel)}"
          >
            <span class="dc-cal-day-num" dir="ltr">${day}</span>
            ${badgeHtml}
          </button>
        `);
      } else {
        cellsHtml.push(`
          <span class="${classes.join(" ")}" aria-label="${escapeHtml(formatArabicDateLabel(cellKey))}${stateLabel ? ` — ${escapeHtml(stateLabel)}` : ""}">
            <span class="dc-cal-day-num" dir="ltr">${day}</span>
          </span>
        `);
      }
    }

    const trailing = (7 - ((startOffset + daysInMonth) % 7)) % 7;
    for (let t = 0; t < trailing; t++) {
      cellsHtml.push(`<span class="dc-cal-day is-outside" aria-hidden="true"></span>`);
    }

    const weekdaysHtml = ARABIC_WEEKDAY_LABELS.map(
      (w) => `<span class="dc-cal-weekday">${w}</span>`
    ).join("");

    return `
      <section class="dc-streak-calendar-section" aria-label="تقويم السلسلة ودرع التجميد">
        <div class="dc-freeze-strip">
          <div class="dc-freeze-strip-top">
            <div class="dc-freeze-strip-title">
              <span class="dc-freeze-strip-ico" aria-hidden="true">${getIcon("shield", "dc-freeze-ico-svg")}</span>
              <span>درع التجميد</span>
              <strong class="dc-freeze-count-pill" dir="ltr">${shields} / ${MAX_FREEZE_SHIELDS}</strong>
            </div>
            <div class="dc-freeze-pips" aria-label="${shields} من ${MAX_FREEZE_SHIELDS} دروع متاحة">
              ${shieldPipsHtml.join("")}
            </div>
          </div>
          <div class="dc-freeze-progress-wrap">
            <span class="dc-freeze-progress-text">${escapeHtml(formatDaysToFreezeText(daysToNext, shields))}</span>
            <div class="dc-freeze-progress-track" aria-hidden="true">
              <div class="dc-freeze-progress-fill" style="width:${progressPct}%"></div>
            </div>
          </div>
        </div>

        <div class="dc-calendar-box">
          <div class="dc-cal-nav-header">
            <button
              type="button"
              class="dc-cal-nav-btn"
              data-dc-cal-nav="prev"
              aria-label="الشهر السابق"
              ${canGoPrev ? "" : "disabled"}
            >
              ${getIcon("chevron-right", "dc-cal-nav-svg")}
            </button>
            <strong class="dc-cal-month-title">${escapeHtml(monthTitle)}</strong>
            <button
              type="button"
              class="dc-cal-nav-btn"
              data-dc-cal-nav="next"
              aria-label="الشهر التالي"
              ${canGoNext ? "" : "disabled"}
            >
              ${getIcon("chevron-left", "dc-cal-nav-svg")}
            </button>
          </div>

          <div class="dc-cal-weekdays" aria-hidden="true">
            ${weekdaysHtml}
          </div>

          <div class="dc-cal-grid" role="grid" aria-label="تقويم ${escapeHtml(monthTitle)}">
            ${cellsHtml.join("")}
          </div>

          <div class="dc-cal-legend" aria-hidden="true">
            <span class="dc-cal-legend-item"><i class="dc-cal-swatch is-perfect"></i><span>مثالي 5/5</span></span>
            <span class="dc-cal-legend-item"><i class="dc-cal-swatch is-completed"></i><span>مكتمل</span></span>
            <span class="dc-cal-legend-item"><i class="dc-cal-swatch is-frozen"></i><span>درع تجميد</span></span>
            <span class="dc-cal-legend-item"><i class="dc-cal-swatch is-today"></i><span>اليوم</span></span>
          </div>

          <div class="dc-cal-detail" aria-live="polite">
            ${renderCalendarDetailHtml(selectedKey, stats)}
          </div>
        </div>
      </section>
    `;
  }

  function syncCalendarDrawerUI() {
    const modalEl = getModalEl();
    if (!modalEl) return;
    const drawerEl = modalEl.querySelector("#dc-calendar-drawer");
    const toggleBtn = modalEl.querySelector("#btn-dc-calendar-toggle");
    if (!drawerEl || !toggleBtn) return;

    if (session.calendarDrawerOpen) {
      drawerEl.hidden = false;
      drawerEl.innerHTML = renderStreakCalendarSectionHtml(getStats());
      toggleBtn.classList.add("is-active");
      toggleBtn.setAttribute("aria-expanded", "true");
    } else {
      drawerEl.hidden = true;
      drawerEl.innerHTML = "";
      toggleBtn.classList.remove("is-active");
      toggleBtn.setAttribute("aria-expanded", "false");
    }
  }

  function setCalendarHeaderToggleVisible(visible) {
    const modalEl = getModalEl();
    if (!modalEl) return;
    const toggleBtn = modalEl.querySelector("#btn-dc-calendar-toggle");
    const drawerEl = modalEl.querySelector("#dc-calendar-drawer");
    if (toggleBtn) {
      toggleBtn.hidden = !visible;
      if (!visible) {
        session.calendarDrawerOpen = false;
        toggleBtn.classList.remove("is-active");
        toggleBtn.setAttribute("aria-expanded", "false");
      }
    }
    if (!visible && drawerEl) {
      drawerEl.hidden = true;
      drawerEl.innerHTML = "";
    }
  }

  function rerenderActiveCalendarView() {
    const modalEl = getModalEl();
    if (!modalEl) return;
    const stats = getStats();
    const inlineHost = modalEl.querySelector("#dc-result-calendar-host");
    if (inlineHost) {
      inlineHost.innerHTML = renderStreakCalendarSectionHtml(stats);
    }
    if (session.calendarDrawerOpen) {
      const drawerEl = modalEl.querySelector("#dc-calendar-drawer");
      if (drawerEl) {
        drawerEl.innerHTML = renderStreakCalendarSectionHtml(stats);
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

  function renderGhostBarInnerHtml() {
    const duel = session.activeDuel;
    if (!duel) return "";

    const completedCount = session.results.length;
    const mySoFar = session.results.filter(Boolean).length;
    const ghostSoFar = duel.results.slice(0, completedCount).filter(Boolean).length;

    const dotsHtml = [];
    for (let i = 0; i < TOTAL_QUESTIONS; i++) {
      if (i < completedCount) {
        const oppOk = Boolean(duel.results[i]);
        dotsHtml.push(
          `<span class="daily-ghost-dot ${oppOk ? "is-hit" : "is-miss"}" title="السؤال ${i + 1}: ${oppOk ? "أجاب صحيح" : "أخطأ"}" aria-label="أداء المتحدي في السؤال ${i + 1}: ${oppOk ? "صحيح" : "خطأ"}">${getIcon(oppOk ? "check" : "x", "daily-ghost-dot-svg")}</span>`
        );
      } else {
        dotsHtml.push(
          `<span class="daily-ghost-dot is-hidden" aria-label="السؤال ${i + 1}: مخفي حتى الإجابة"></span>`
        );
      }
    }

    let liveStatusClass = "is-neutral";
    let liveStatusText = "أجب على السؤال الأول لمقارنة أدائك مع الشبح";
    if (completedCount > 0) {
      const diff = mySoFar - ghostSoFar;
      const stateWord =
        diff > 0
          ? `متقدّم +${diff}`
          : diff < 0
            ? `متأخّر -${Math.abs(diff)}`
            : "تعادل حتى الآن";
      liveStatusClass = diff > 0 ? "is-ahead" : diff < 0 ? "is-behind" : "is-tied";
      liveStatusText = `حتى السؤال ${completedCount}: أنت ${mySoFar} مقابل ${ghostSoFar} • ${stateWord}`;
    }

    return `
      <div class="daily-ghost-top">
        <div class="daily-ghost-title">
          ${getIcon("swords", "daily-ghost-svg")}
          <span>مواجهة ضد «${escapeHtml(duel.n)}»</span>
        </div>
        <div class="daily-ghost-target">
          ${getIcon("clock", "daily-ghost-svg")}
          <span>الهدف: <strong dir="ltr">${duel.s}/${TOTAL_QUESTIONS}</strong> في <strong dir="ltr">${duel.t}</strong> ث</span>
        </div>
      </div>
      <div class="daily-ghost-bottom">
        <div class="daily-ghost-live ${liveStatusClass}">${escapeHtml(liveStatusText)}</div>
        <div class="daily-ghost-track" aria-label="أداء المتحدي في الأسئلة المكتملة فقط">
          ${dotsHtml.join("")}
        </div>
      </div>
    `;
  }

  function updateGhostBarUI() {
    const modalEl = getModalEl();
    if (!modalEl || !session.activeDuel) return;
    const barEl = modalEl.querySelector("#daily-ghost-bar");
    if (barEl) {
      barEl.innerHTML = renderGhostBarInnerHtml();
    }
  }

  function renderLoadingState() {
    const modalEl = getModalEl();
    if (!modalEl) return;
    const bodyEl = modalEl.querySelector("#dc-modal-body");
    const editionEl = modalEl.querySelector("#dc-edition-heading");
    const progressEl = modalEl.querySelector("#dc-progress-row");
    const timerRowEl = modalEl.querySelector("#dc-timer-bar-wrap");

    const isDuel = Boolean(session.activeDuel);
    if (editionEl) {
      editionEl.textContent = isDuel
        ? `مواجهة الشبح • تحدي #${session.edition}`
        : `التحدي اليومي #${session.edition}`;
    }
    if (progressEl) progressEl.hidden = true;
    if (timerRowEl) timerRowEl.hidden = true;
    setCalendarHeaderToggleVisible(false);
    if (bodyEl) {
      const loadingTitle = isDuel
        ? `جاري تجهيز مواجهة «${escapeHtml(session.activeDuel.n)}»...`
        : `جاري تجهيز أسئلة تحدي اليوم #${session.edition}...`;
      const loadingSub = isDuel
        ? "يتم تحميل نفس الأسئلة الخمسة التي لعبها صديقك بالضبط"
        : "يتم اختيار 5 أسئلة نصية متدرجة من بنك تعليلة";
      bodyEl.innerHTML = `
        <div class="dc-loading-state" role="status" aria-live="polite">
          <div class="dc-loading-spinner" aria-hidden="true"></div>
          <p class="dc-loading-title">${loadingTitle}</p>
          <span class="dc-loading-sub">${loadingSub}</span>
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

    if (editionEl) {
      editionEl.textContent = session.activeDuel
        ? `مواجهة الشبح • تحدي #${session.edition}`
        : `التحدي اليومي #${session.edition}`;
    }
    if (counterEl) counterEl.textContent = `${session.currentIndex + 1}/${TOTAL_QUESTIONS}`;
    if (progressEl) progressEl.hidden = false;
    if (stepsEl) stepsEl.innerHTML = renderProgressDotsHtml();
    if (timerWrapEl) timerWrapEl.hidden = false;
    setCalendarHeaderToggleVisible(true);

    const freezeSavedBannerHtml =
      !session.activeDuel && session.usedFreezeYesterdayNotice && session.currentIndex === 0
        ? `<div class="dc-freeze-saved-banner" role="status" aria-live="polite">${getIcon("shield", "dc-freeze-banner-svg")}<span>درع التجميد أنقذ سلسلتك أمس! العب تحدي اليوم لتواصل السلسلة.</span></div>`
        : "";

    const pointsTierClass =
      q.points >= 600 ? "tier-600" : q.points >= 400 ? "tier-400" : "tier-200";

    const ghostBarHtml = session.activeDuel
      ? `<div id="daily-ghost-bar" class="daily-ghost-bar" role="status" aria-live="polite">${renderGhostBarInnerHtml()}</div>`
      : "";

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
          ${freezeSavedBannerHtml}
          ${ghostBarHtml}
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

    // تحديث مؤشرات التقدم وشريط الشبح فوراً
    const stepsEl = modalEl.querySelector("#dc-progress-steps");
    if (stepsEl) {
      stepsEl.innerHTML = renderProgressDotsHtml();
    }
    if (session.activeDuel) {
      updateGhostBarUI();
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
    const nextLabel = isLastQuestion
      ? session.activeDuel
        ? "حسم المواجهة"
        : "عرض النتيجة"
      : "السؤال التالي";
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

    // إتمام التحدي اليومي أو مواجهة الشبح
    const elapsedSec = session.startedAtMs
      ? Math.max(1, Math.round((Date.now() - session.startedAtMs) / 1000))
      : 1;

    if (session.activeDuel) {
      session.duelElapsedSec = elapsedSec;
      const todayKey = getTodayDateKey();
      const currentStats = getStats();
      if (session.activeDuel.d === todayKey && !currentStats.playedToday) {
        recordDailyCompletion(todayKey, session.results, elapsedSec);
      }
      triggerAudio("complete");
      triggerHaptics("special");
      refreshHubBanner();
      renderDuelResultScreen(elapsedSec);
      return;
    }

    const completionRes = recordDailyCompletion(session.dateKey || getTodayDateKey(), session.results, elapsedSec);
    session.justEarnedFreeze = Boolean(completionRes && completionRes.justEarnedFreeze);
    session.usedFreezeYesterdayNotice = false;
    triggerAudio("complete");
    triggerHaptics("special");
    refreshHubBanner();
    renderResultScreen();
  }

  function renderDuelMiniDotsHtml(resultsBool) {
    const items = [];
    for (let i = 0; i < TOTAL_QUESTIONS; i++) {
      const ok = Boolean(resultsBool && resultsBool[i]);
      items.push(
        `<span class="daily-duel-mini-dot ${ok ? "is-correct" : "is-wrong"}" aria-label="السؤال ${i + 1}: ${ok ? "صحيح" : "خطأ"}">${getIcon(ok ? "check" : "x", "daily-duel-mini-svg")}</span>`
      );
    }
    return items.join("");
  }

  function renderDuelResultScreen(elapsedSecOverride) {
    clearQuestionTimer();
    clearNextDayCountdown();
    const modalEl = getModalEl();
    const duel = session.activeDuel;
    if (!modalEl || !duel) return;

    const myScore = session.results.filter(Boolean).length;
    const myTime = Math.max(1, Math.round(Number(elapsedSecOverride || session.duelElapsedSec) || 1));
    const oppScore = duel.s;
    const oppTime = duel.t;
    const outcome = evaluateDuelOutcome(myScore, myTime, oppScore, oppTime);

    let verdictTitle = `تعادل متطابق مع «${duel.n}»!`;
    let verdictSub = "نفس النتيجة ونفس الزمن بالثانية — مواجهة متكافئة تماماً";
    let verdictIcon = "swords";

    if (outcome === "win") {
      verdictTitle = `مبروك! كسرت رقم «${duel.n}»!`;
      verdictSub =
        myScore > oppScore
          ? `تفوّقت بفارق ${myScore - oppScore} في عدد الإجابات الصحيحة`
          : `تساوت النتيجة وحسمتها بالسرعة بفارق ${Math.max(1, oppTime - myTime)} ثانية`;
      verdictIcon = "trophy";
    } else if (outcome === "loss") {
      verdictTitle = `تقدّم عليك «${duel.n}» هذه المرة!`;
      verdictSub =
        oppScore > myScore
          ? `تقدّم بفارق ${oppScore - myScore} في عدد الإجابات الصحيحة`
          : `تساوت النتيجة وحسمها بالسرعة بفارق ${Math.max(1, myTime - oppTime)} ثانية`;
      verdictIcon = "swords";
    }

    const editionEl = modalEl.querySelector("#dc-edition-heading");
    const progressEl = modalEl.querySelector("#dc-progress-row");
    const timerWrapEl = modalEl.querySelector("#dc-timer-bar-wrap");
    const bodyEl = modalEl.querySelector("#dc-modal-body");

    if (editionEl) editionEl.textContent = `حسم المواجهة • تحدي #${getEditionNumber(duel.d)}`;
    if (progressEl) progressEl.hidden = true;
    if (timerWrapEl) timerWrapEl.hidden = true;
    setCalendarHeaderToggleVisible(false);

    const myRawName = getCurrentPlayerDuelName();
    const myLabel = myRawName !== DUEL_DEFAULT_NAME ? `أنت (${myRawName})` : "أنت";

    if (bodyEl) {
      bodyEl.innerHTML = `
        <div class="dc-result-stage daily-duel-result-stage">
          <div class="daily-duel-verdict is-${outcome}" role="status" aria-live="polite">
            <div class="daily-duel-verdict-ico" aria-hidden="true">
              ${getIcon(verdictIcon, "daily-duel-verdict-svg")}
            </div>
            <h3 class="daily-duel-verdict-title">${escapeHtml(verdictTitle)}</h3>
            <p class="daily-duel-verdict-sub">${escapeHtml(verdictSub)}</p>
          </div>

          <div class="daily-duel-compare-grid" aria-label="مقارنة النتيجة وجهاً لوجه">
            <div class="daily-duel-player-card ${outcome === "win" ? "is-winner" : ""}">
              <div class="daily-duel-player-head">
                <span class="daily-duel-player-name">${escapeHtml(myLabel)}</span>
                ${outcome === "win" ? `<span class="daily-duel-win-tag">${getIcon("trophy", "daily-duel-tag-svg")}<span>الفائز</span></span>` : ""}
              </div>
              <div class="daily-duel-player-score" dir="ltr">
                <strong>${myScore}</strong><span>/${TOTAL_QUESTIONS}</span>
              </div>
              <div class="daily-duel-player-time">
                ${getIcon("clock", "dc-meta-svg")}
                <span>${myTime} ثانية</span>
              </div>
              <div class="daily-duel-mini-dots" aria-label="نقاطك في الأسئلة الخمسة">
                ${renderDuelMiniDotsHtml(session.results)}
              </div>
            </div>

            <div class="daily-duel-player-card ${outcome === "loss" ? "is-winner" : ""}">
              <div class="daily-duel-player-head">
                <span class="daily-duel-player-name">${escapeHtml(duel.n)}</span>
                ${outcome === "loss" ? `<span class="daily-duel-win-tag">${getIcon("trophy", "daily-duel-tag-svg")}<span>الفائز</span></span>` : ""}
              </div>
              <div class="daily-duel-player-score" dir="ltr">
                <strong>${oppScore}</strong><span>/${TOTAL_QUESTIONS}</span>
              </div>
              <div class="daily-duel-player-time">
                ${getIcon("clock", "dc-meta-svg")}
                <span>${oppTime} ثانية</span>
              </div>
              <div class="daily-duel-mini-dots" aria-label="نقاط المتحدي في الأسئلة الخمسة">
                ${renderDuelMiniDotsHtml(duel.results)}
              </div>
            </div>
          </div>

          <div class="daily-duel-actions">
            <button type="button" id="btn-daily-duel-reply" class="btn btn-primary btn-lg daily-duel-btn">
              ${getIcon("share", "dc-btn-svg")}
              <span>إرسال الرد على واتساب</span>
            </button>
            <div class="daily-duel-secondary-row">
              <button type="button" id="btn-daily-duel-new-link" class="btn btn-secondary btn-lg daily-duel-secondary-btn">
                ${getIcon("swords", "dc-btn-svg")}
                <span>رابط تحدٍّ جديد بنتيجتك</span>
              </button>
              <button type="button" id="btn-daily-duel-close" class="btn btn-secondary btn-lg daily-duel-close-btn">
                <span>إغلاق</span>
              </button>
            </div>
          </div>
        </div>
      `;
    }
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
    setCalendarHeaderToggleVisible(false);
    ensureCalendarViewMonth(stats.dateKey);

    const freezeEarnedBannerHtml = session.justEarnedFreeze
      ? `<div class="dc-freeze-earned-banner" role="status" aria-live="polite">${getIcon("shield-check", "dc-freeze-banner-svg")}<span>مبروك! ربحت درع تجميد مجاني لوصولك إلى سلسلة ${formatStreakLabel(streak)}.</span></div>`
      : "";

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
          ${freezeEarnedBannerHtml}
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

          <div id="dc-result-calendar-host" class="dc-result-calendar-host">
            ${renderStreakCalendarSectionHtml(stats)}
          </div>

          <div class="dc-next-countdown-box" aria-live="off">
            ${getIcon("clock", "dc-countdown-svg")}
            <span>التحدي القادم خلال</span>
            <strong id="dc-next-countdown-val" dir="ltr">${formatCountdownToMidnight()}</strong>
          </div>

          <button type="button" id="btn-daily-create-duel" class="btn btn-lg daily-duel-btn">
            ${getIcon("swords", "dc-btn-svg")}
            <span>تحدّى صديقك على نفس الأسئلة</span>
          </button>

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

      const closeBtn = ev.target.closest("#btn-close-daily-challenge, #btn-dc-close-err, #btn-daily-duel-close");
      if (closeBtn) {
        close();
        return;
      }

      if (ev.target.closest("#btn-dc-calendar-toggle")) {
        triggerHaptics("tap");
        session.calendarDrawerOpen = !session.calendarDrawerOpen;
        syncCalendarDrawerUI();
        return;
      }

      const calNavBtn = ev.target.closest(".dc-cal-nav-btn[data-dc-cal-nav]");
      if (calNavBtn && !calNavBtn.disabled) {
        const dir = calNavBtn.getAttribute("data-dc-cal-nav");
        if (shiftViewedCalendarMonth(dir === "prev" ? -1 : 1)) {
          triggerHaptics("tap");
          rerenderActiveCalendarView();
        }
        return;
      }

      const calDayBtn = ev.target.closest(".dc-cal-day[data-dc-cal-day]");
      if (calDayBtn) {
        const pickedKey = calDayBtn.getAttribute("data-dc-cal-day") || "";
        if (pickedKey) {
          triggerHaptics("tap");
          session.calendarSelectedDate = pickedKey;
          rerenderActiveCalendarView();
        }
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

      if (ev.target.closest("#btn-daily-create-duel") || ev.target.closest("#btn-daily-duel-new-link")) {
        handleCreateDuelChallenge();
        return;
      }

      if (ev.target.closest("#btn-daily-duel-reply")) {
        handleShareDuelReply();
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
        startFreshDailyRun(session.activeDuel ? session.activeDuel.d : undefined);
      }
    });

    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && session.isOpen) {
        close();
      }
    });
  }

  async function startFreshDailyRun(targetDateKey) {
    const runDateKey = isValidDateKey(targetDateKey) ? String(targetDateKey).trim() : getTodayDateKey();
    session.dateKey = runDateKey;
    session.edition = getEditionNumber(runDateKey);
    session.isLoading = true;
    session.questions = [];
    session.currentIndex = 0;
    session.results = [];
    session.answered = false;
    session.selectedOptionIndex = -1;
    session.timedOut = false;
    session.duelElapsedSec = 0;

    renderLoadingState();

    try {
      const questions = await buildDailyQuestionSet(runDateKey);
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
    const { y: initY, m: initM } = parseDateKey(todayKey);
    session.activeDuel = null;
    session.duelElapsedSec = 0;
    session.dateKey = todayKey;
    session.edition = getEditionNumber(todayKey);
    session.isOpen = true;
    session.justEarnedFreeze = false;
    session.calendarDrawerOpen = false;
    session.calendarYear = initY;
    session.calendarMonth = initM - 1;
    session.calendarSelectedDate = "";

    modalEl.hidden = false;
    modalEl.classList.add("open");
    modalEl.classList.remove("is-duel-mode");
    modalEl.setAttribute("aria-hidden", "false");
    try {
      document.body.style.overflow = "hidden";
    } catch (_err) {}

    triggerAudio("open");
    triggerHaptics("tap");

    const stats = getStats(todayKey);
    session.usedFreezeYesterdayNotice = Boolean(stats.usedFreezeYesterday && !stats.playedToday);
    if (stats.showFreezeNotice && stats.frozenYesterdayDate) {
      markFreezeNoticeSeen(stats.frozenYesterdayDate);
    }
    if (stats.playedToday && stats.todayRecord) {
      renderResultScreen();
      return;
    }

    await startFreshDailyRun(todayKey);
  }

  async function openDuel(token) {
    const decoded = decodeDuelToken(token);
    if (!decoded) {
      notifyToast("رابط التحدي غير صالح أو تالف — تم فتح تحدي اليوم العادي بدلاً منه.", "info");
      return open();
    }

    const modalEl = getModalEl();
    if (!modalEl) return;

    bindModalEvents();
    clearQuestionTimer();
    clearNextDayCountdown();

    session.activeDuel = decoded;
    session.duelElapsedSec = 0;
    session.dateKey = decoded.d;
    session.edition = getEditionNumber(decoded.d);
    session.isOpen = true;

    modalEl.hidden = false;
    modalEl.classList.add("open", "is-duel-mode");
    modalEl.setAttribute("aria-hidden", "false");
    try {
      document.body.style.overflow = "hidden";
    } catch (_err) {}

    triggerAudio("open");
    triggerHaptics("tap");

    await startFreshDailyRun(decoded.d);
  }

  function close() {
    const modalEl = getModalEl();
    session.isOpen = false;
    session.isLoading = false;
    session.activeDuel = null;
    session.duelElapsedSec = 0;
    session.calendarDrawerOpen = false;
    session.justEarnedFreeze = false;
    clearQuestionTimer();
    clearNextDayCountdown();
    setCalendarHeaderToggleVisible(false);

    if (modalEl) {
      modalEl.classList.remove("open", "is-duel-mode");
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
    STORAGE_KEY,
    MAX_FREEZE_SHIELDS,
    STREAK_FREEZE_INTERVAL,
    init,
    open,
    openDuel,
    close,
    refreshHubBanner,
    getStats,
    loadStore,
    saveStore,
    reconcileStreakFreeze,
    recordDailyCompletion,
    getTodayDateKey,
    getEditionNumber,
    buildShareText,
    encodeDuelToken,
    decodeDuelToken,
    buildDuelUrl,
    isInitialized: () => initialized
  });

  global.TaaleelahDailyChallenge = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
