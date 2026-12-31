/**
 * محرك غرف «تعليلة TV» التفاعلية عبر Firebase Realtime Database (tvRooms/{roomCode})
 * ---------------------------------------------------------------------------------
 * يوفر 3 ميزات مترابطة تعمل لحظياً دون أي تأثير على اللعب الفردي أو الألعاب التسعة:
 * 1) كود غرفة قصير (4 خانات واضحة بدون 0, O, 1, I, L) + رابط QR (?join=XXXX) + Auto-Reconnect.
 * 2) ريموت المُقدّم الذكي (Host Controller) مع تعيين أول لاعب كمقدّم تلقائياً، نقل التقديم، والاستلام التلقائي عند المغادرة.
 * 3) جرس السرعة المتزامن عبر السيرفر (/.info/serverTimeOffset + runTransaction ذري + blockedPlayerIds).
 */
(function () {
  "use strict";

  const FIREBASE_SDK_VER = "10.14.1";
  const ROOM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // استبعاد 0, O, 1, I, L
  const ROOM_CODE_LENGTH = 4;
  const ROOM_TTL_MS = 6 * 60 * 60 * 1000; // 6 ساعات
  const BASE_SESSION_KEY = "taaleelah_tv_room_session_v1";
  const LOCAL_DB_STORAGE_KEY = "taaleelah_local_tvrooms_db_v1";
  const LOCAL_BC_NAME = "taaleelah_local_tvrooms_bc_v1";
  const REACTION_COOLDOWN_MS = 1600; // حد زمني لمنع الإغراق (تفاعل كل 1.6 ثانية)
  const REACTION_MAX_AGE_MS = 14000;
  const FINAL_WAGER_MIN_CAP = 600;
  const FINAL_WAGER_DEFAULT_DURATION_SEC = 45;

  function computeFinalWagerMax(score) {
    const n = Number(score);
    const safe = Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
    return Math.max(safe, FINAL_WAGER_MIN_CAP);
  }

  function computeFinalWagerRevealOrder(teamScoresBefore) {
    const scoreA = Number(teamScoresBefore && teamScoresBefore.A) || 0;
    const scoreB = Number(teamScoresBefore && teamScoresBefore.B) || 0;
    return scoreA < scoreB ? ["A", "B"] : ["B", "A"];
  }

  function computeFinalWagerScoreAfter(scoreBefore, wagerAmount, verdict) {
    const base = Math.max(0, Math.round(Number(scoreBefore) || 0));
    const wager = Math.max(0, Math.round(Number(wagerAmount) || 0));
    if (verdict === "correct") return base + wager;
    if (verdict === "wrong") return Math.max(0, base - wager);
    return base;
  }

  function sanitizeFinalWagerPublicPatch(currentPublic, patch) {
    const safePatch = deepClone(patch || {});
    const curStage = (currentPublic && currentPublic.stage) || "wager";
    const nextStage = safePatch.stage || curStage;
    // ضمان عدم تسريب الإجابة الصحيحة في partyGame/public قبل stage="reveal" أو "done"
    if (nextStage !== "reveal" && nextStage !== "done") {
      delete safePatch.answerText;
    }
    // في مرحلة الرهان لا نكشف نص السؤال على المسار العام
    if (nextStage === "wager" && "questionText" in safePatch) {
      safePatch.questionText = "";
    }
    return safePatch;
  }

  function resolveTeamFinalWagerActions(actionsMap) {
    const out = { A: null, B: null };
    if (!actionsMap || typeof actionsMap !== "object") return out;
    const list = Object.keys(actionsMap)
      .map((k) => actionsMap[k])
      .filter((item) => item && typeof item === "object" && (item.team === "A" || item.team === "B"))
      .sort((a, b) => (Number(a.ts) || 0) - (Number(b.ts) || 0));
    list.forEach((item) => {
      if (!out[item.team]) {
        out[item.team] = item;
      }
    });
    return out;
  }

  const LIVE_REACTIONS = [
    { id: "fire", type: "emoji", content: "🔥", label: "حماس" },
    { id: "clap", type: "emoji", content: "👏", label: "تصفيق" },
    { id: "laugh", type: "emoji", content: "😂", label: "ضحك" },
    { id: "shock", type: "emoji", content: "😱", label: "صدمة" },
    { id: "eyes", type: "emoji", content: "👀", label: "ترقّب" },
    { id: "wow", type: "emoji", content: "😮", label: "دهشة" },
    { id: "kafo", type: "phrase", content: "كفو!", label: "كفو!" },
    { id: "yasater", type: "phrase", content: "يا ساتر!", label: "يا ساتر!" }
  ];

  const TV_ROOM_GAMES = [
    {
      id: "trivia",
      name: "التحدي الثقافي",
      icon: "🎯",
      defaultTimerSec: 30,
      autoOpenBuzzer: true,
      desc: "أسئلة معرفية متنوعة بنقاط 200 و 400 و 600 مع تلميحات وجرس السرعة"
    },
    {
      id: "audience_challenge",
      name: "تحدي الجمهور",
      icon: "🎤",
      defaultTimerSec: 20,
      autoOpenBuzzer: true,
      isPartyGame: true,
      desc: "أشهر إجابات 100 شخص — مواجهة الجرس، الأخطاء الثلاثة والسرقة، والجولة السريعة!"
    },
    {
      id: "speed",
      name: "جرس السرعة",
      icon: "⚡",
      defaultTimerSec: 20,
      autoOpenBuzzer: true,
      desc: "جولات سريعة متتالية — أسرع ضغطة جرس تخطف السؤال!"
    },
    {
      id: "mix",
      name: "تحدي الشلة المتنوع",
      icon: "🌟",
      defaultTimerSec: 40,
      autoOpenBuzzer: true,
      desc: "مزيج عشوائي مشوّق من جميع الفئات المتاحة"
    }
  ];

  function getSessionStorageKey() {
    try {
      const sp = new URLSearchParams(window.location.search || "");
      const slot = String(sp.get("playerSlot") || "").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 16);
      if (slot) return `${BASE_SESSION_KEY}_${slot}`;
    } catch (_err) {}
    return BASE_SESSION_KEY;
  }

  function isForcedLocal() {
    try {
      const sp = new URLSearchParams(window.location.search || "");
      return sp.get("tvLocal") === "1";
    } catch (_err) {}
    return false;
  }

  function isLocalDevHost() {
    try {
      const h = String((window.location && window.location.hostname) || "").toLowerCase();
      if (h === "localhost" || h === "127.0.0.1" || h === "[::1]") return true;
      if (isForcedLocal()) return true;
    } catch (_err) {}
    return false;
  }

  function isPermissionDeniedError(err) {
    const msg = String((err && (err.code || err.message)) || err || "").toLowerCase();
    return msg.includes("permission_denied") || msg.includes("permission denied");
  }

  function normalizeRoomCode(raw) {
    return String(raw || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, ROOM_CODE_LENGTH);
  }

  function sanitizePlayerTitle(raw) {
    if (typeof raw !== "string") return "";
    return raw
      .replace(/[\u0000-\u001F\u007F]/g, "")
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 26);
  }

  function isValidRoomCode(code) {
    return /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/.test(String(code || ""));
  }

  function generateRoomCode() {
    const chars = ROOM_CODE_ALPHABET;
    let out = "";
    if (typeof window !== "undefined" && window.crypto && window.crypto.getRandomValues) {
      const bytes = new Uint32Array(ROOM_CODE_LENGTH);
      window.crypto.getRandomValues(bytes);
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
        out += chars[bytes[i] % chars.length];
      }
      return out;
    }
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  }

  function generateId(prefix = "p") {
    const rand =
      typeof window !== "undefined" && window.crypto && window.crypto.getRandomValues
        ? Array.from(window.crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, "0")).join("")
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    return `${prefix}_${rand}`;
  }

  function buildJoinUrl(roomCode) {
    const clean = normalizeRoomCode(roomCode);
    try {
      const origin =
        typeof window !== "undefined" && window.location && /^https?:$/i.test(window.location.protocol)
          ? window.location.origin
          : "https://meedanplay.app";
      return `${origin}/?join=${encodeURIComponent(clean)}`;
    } catch (_err) {
      return `https://meedanplay.app/?join=${encodeURIComponent(clean)}`;
    }
  }

  function buildTvJoinUrl(roomCode) {
    const clean = normalizeRoomCode(roomCode);
    try {
      const origin =
        typeof window !== "undefined" && window.location && /^https?:$/i.test(window.location.protocol)
          ? window.location.origin
          : "https://meedanplay.app";
      return `${origin}/?mode=tv-join&room=${encodeURIComponent(clean)}`;
    } catch (_err) {
      return `https://meedanplay.app/?mode=tv-join&room=${encodeURIComponent(clean)}`;
    }
  }

  function buildTvDisplayUrl(roomCode) {
    const clean = normalizeRoomCode(roomCode);
    try {
      const origin =
        typeof window !== "undefined" && window.location && /^https?:$/i.test(window.location.protocol)
          ? window.location.origin
          : "https://meedanplay.app";
      return `${origin}/?mode=tv&room=${encodeURIComponent(clean)}`;
    } catch (_err) {
      return `https://meedanplay.app/?mode=tv&room=${encodeURIComponent(clean)}`;
    }
  }

  function deepClone(obj) {
    if (obj === null || obj === undefined) return obj;
    try {
      return JSON.parse(JSON.stringify(obj));
    } catch (_err) {
      return obj;
    }
  }

  function createEmptyBuzzer(roundId = null) {
    return {
      roundId: roundId || null,
      open: false,
      locked: false,
      winnerId: null,
      winnerName: null,
      winnerTeam: null,
      pressedAtServer: null,
      openedAtServer: null,
      blockedPlayerIds: {}
    };
  }

  function createInitialState(nowMs) {
    return {
      activeGame: null,
      activeGameName: "",
      categoryId: "all",
      categoryName: "كل الفئات",
      categoryIcon: "✨",
      roundId: null,
      questionIndex: 0,
      totalQuestions: 0,
      questionId: null,
      questionText: "",
      questionPoints: 200,
      hintText: "",
      answerText: "",
      explanationText: "",
      showHint: false,
      showAnswer: false,
      memoryPhase: null,
      memoryPreviewDurationSec: null,
      memoryPreviewEndsAtServer: null,
      teamNames: {
        A: "الفريق الأول",
        B: "الفريق الثاني"
      },
      teamScores: {
        A: 0,
        B: 0
      },
      lastAward: null,
      sessionStats: {
        totalQuestionsPlayed: 0,
        totalReactions: 0,
        fastestBuzz: null
      },
      timer: {
        status: "idle",
        durationSec: 30,
        remainingSec: 30,
        endsAtServer: null
      },
      sfx: null,
      updatedAt: nowMs
    };
  }

  function normalizeArabicText(text) {
    return String(text || "")
      .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
      .replace(/[أإآ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي")
      .toLowerCase()
      .trim()
      .replace(/\s+/g, " ");
  }

  function isFileProtocolEnv() {
    try {
      return typeof window !== "undefined" && window.location && window.location.protocol === "file:";
    } catch (_e) {
      return false;
    }
  }

  function toRootUrl(relPath) {
    const clean = String(relPath || "").replace(/\\/g, "/").replace(/^(\.\/|\/)+/, "").replace(/\/{2,}/g, "/");
    if (!clean) return "";
    return isFileProtocolEnv() ? clean : `/${clean}`;
  }

  const DEFAULT_COVER_FALLBACK = toRootUrl("src/assets/brand/default-card-cover.webp");
  const MANIFEST_JSON_URL = toRootUrl("data/seen-jeem/manifest.json");
  const CATEGORIES_DIR_URL = toRootUrl("data/seen-jeem/categories");
  const TV_MANIFEST_VERSION_STORAGE_KEY = "taaleelah_tv_manifest_version_v1";
  const TV_CHUNK_CONCURRENCY = 2;
  const TV_CHUNK_MAX_RETRIES = 2;

  function isPlayableVisualQuestion(q) {
    if (!q || typeof q !== "object") return false;
    if (!(q.question || q.answer) || !q.answer || q.disabled === true) return false;
    try {
      if (
        typeof window !== "undefined" &&
        window.AlMaidanSmartImage &&
        typeof window.AlMaidanSmartImage.isQuestionVisualAssetReady === "function"
      ) {
        return window.AlMaidanSmartImage.isQuestionVisualAssetReady(q);
      }
    } catch (_e) {}
    return true;
  }

  let _fullBankLoaded = false;
  let _fullBankPromise = null;
  let _fullBankCategories = [];
  let _loadedManifestVersion = "";
  let _lastBankSyncAt = 0;
  const _fullCategoryQuestionsMap = new Map(); // catId -> full category object with all questions
  const _bankLoadedListeners = new Set();

  function _readStoredManifestVersion() {
    try {
      return String(localStorage.getItem(TV_MANIFEST_VERSION_STORAGE_KEY) || "").trim();
    } catch (_e) {
      return "";
    }
  }

  function _saveStoredManifestVersion(ver) {
    const clean = String(ver || "").trim();
    if (clean) {
      _loadedManifestVersion = clean;
    }
    try {
      if (clean) {
        localStorage.setItem(TV_MANIFEST_VERSION_STORAGE_KEY, clean);
      } else {
        localStorage.removeItem(TV_MANIFEST_VERSION_STORAGE_KEY);
      }
    } catch (_e) {}
  }

  function _extractManifestVersion(manifestObj) {
    if (!manifestObj || typeof manifestObj !== "object") return "";
    return String(manifestObj.version || manifestObj.contentHash || manifestObj.builtAt || "").trim();
  }

  function _sanitizeTvOverrideKey(raw) {
    return String(raw || "")
      .trim()
      .replace(/[.#$\[\]\/\s]+/g, "_")
      .slice(0, 120);
  }

  function _normalizeTvClues(raw) {
    if (Array.isArray(raw)) {
      return raw.map((s) => String(s || "").trim()).filter(Boolean).slice(0, 6);
    }
    if (raw && typeof raw === "object") {
      return Object.keys(raw)
        .sort((a, b) => Number(a) - Number(b))
        .map((k) => String(raw[k] || "").trim())
        .filter(Boolean)
        .slice(0, 6);
    }
    if (typeof raw === "string" && raw.trim()) {
      return raw.split(/\s*\|\s*/).map((s) => s.trim()).filter(Boolean).slice(0, 6);
    }
    return [];
  }

  function _buildTvQuestionFromOverride(pqOv, baseQ, targetCatId) {
    const base = baseQ && typeof baseQ === "object" ? baseQ : {};
    const ov = pqOv && typeof pqOv === "object" ? pqOv : {};
    const qText = String(ov.question !== undefined ? ov.question : base.question || "").trim();
    const aText = String(ov.answer !== undefined ? ov.answer : base.answer || "").trim();
    if (!qText || !aText) return null;
    const rawPts = ov.points !== undefined ? Number(ov.points) : Number(base.points);
    const points = [200, 400, 600].includes(rawPts) ? rawPts : 200;
    const merged = {
      ...base,
      id: String(base.id || ov.id || "").trim(),
      categoryId: String(targetCatId || ov.categoryId || base.categoryId || "").trim(),
      points,
      visualType: String(ov.visualType || base.visualType || "normal").trim().toLowerCase() || "normal",
      question: qText,
      answer: aText,
      hint: String(ov.hint !== undefined ? ov.hint : base.hint || "").trim(),
      explanation: String(ov.explanation !== undefined ? ov.explanation : base.explanation || "").trim(),
      questionImage: String(ov.questionImage !== undefined ? ov.questionImage : base.questionImage || "").trim(),
      answerImage: String(ov.answerImage !== undefined ? ov.answerImage : base.answerImage || "").trim()
    };
    if (Array.isArray(ov.images)) {
      merged.images = ov.images.map((s) => String(s || "").trim()).filter(Boolean);
    } else if (Array.isArray(base.images)) {
      merged.images = base.images.slice();
    }
    const ovClues = _normalizeTvClues(ov.clues);
    const baseClues = _normalizeTvClues(base.clues);
    if (ovClues.length > 0) merged.clues = ovClues;
    else if (baseClues.length > 0) merged.clues = baseClues;

    const numFields = [
      "blurLevel",
      "differencesCount",
      "zoomLevel",
      "memorySeconds",
      "audioStart",
      "audioEnd",
      "startTime",
      "questionEndTime",
      "stopBeforeAnswer",
      "endTime",
      "answerEndTime",
      "revealEndTime",
      "cluePenalty"
    ];
    numFields.forEach((f) => {
      if (ov[f] !== undefined && ov[f] !== null && ov[f] !== "") {
        const n = Number(ov[f]);
        if (Number.isFinite(n)) merged[f] = n;
      } else if (base[f] !== undefined && base[f] !== null && base[f] !== "") {
        merged[f] = base[f];
      }
    });
    if (ov.disabled !== undefined) merged.disabled = ov.disabled === true;
    else if (base.disabled === true) merged.disabled = true;

    if (
      merged.visualType === "who-am-i" ||
      (Array.isArray(merged.clues) && merged.clues.length > 0) ||
      String(merged.categoryId || "").trim().toLowerCase() === "fb-who-am-i-pro"
    ) {
      merged.visualType = "who-am-i";
      merged.points = 600;
    }
    if (ov.zoomOrigin !== undefined) merged.zoomOrigin = String(ov.zoomOrigin || "").trim();
    if (ov.audioUrl !== undefined) merged.audioUrl = String(ov.audioUrl || "").trim();
    if (ov.showPlus !== undefined) merged.showPlus = ov.showPlus === true;
    if (ov.mediaId !== undefined) merged.mediaId = String(ov.mediaId || "").trim();
    if (ov.videoType !== undefined) merged.videoType = String(ov.videoType || "").trim().toLowerCase();
    if (ov.videoUrl !== undefined) merged.videoUrl = String(ov.videoUrl || "").trim();
    if (ov.videoId !== undefined) merged.videoId = String(ov.videoId || "").trim();
    if (ov.videoMode !== undefined) merged.videoMode = String(ov.videoMode || "").trim().toLowerCase();
    if (Array.isArray(ov.options) && ov.options.length > 0) {
      merged.options = ov.options.map((s) => String(s || "").trim()).filter(Boolean);
    } else if (Array.isArray(base.options) && base.options.length > 0) {
      merged.options = base.options.slice();
    }
    return merged;
  }

  /**
   * تطبيق تعديلات لوحة الأدمن الحية من Firebase (admin/categoryOverrides + admin/questionOverrides + disabledQuestions)
   * مباشرةً على بنك الأسئلة الموحّد في وضع تعليلة TV لضمان تطابق 100% مع الويب
   */
  function _applyFirebaseAdminOverridesToTvCategories(categories) {
    const platform = typeof window !== "undefined" ? window.AlMaidanPlatform : null;
    if (!platform) return Array.isArray(categories) ? categories : [];

    const hasCatOv = typeof platform.getAdminCategoryOverride === "function";
    const hasQOv = typeof platform.getAdminQuestionOverride === "function";
    const hasPerQOv = typeof platform.getPerQuestionOverridesMap === "function";
    const hasDisabled = typeof platform.isQuestionDisabled === "function";
    if (!hasCatOv && !hasQOv && !hasPerQOv && !hasDisabled) {
      return Array.isArray(categories) ? categories : [];
    }

    const perQMap = hasPerQOv ? platform.getPerQuestionOverridesMap() : new Map();
    const perQBySafeKey = new Map();
    const perQByTargetCat = new Map();

    perQMap.forEach((entry, origId) => {
      if (!entry || typeof entry !== "object") return;
      perQBySafeKey.set(_sanitizeTvOverrideKey(origId), entry);
      const cid = String(entry.categoryId || "").trim();
      if (cid) {
        if (!perQByTargetCat.has(cid)) perQByTargetCat.set(cid, []);
        perQByTargetCat.get(cid).push(entry);
      }
    });

    const baseList = Array.isArray(categories) ? categories.slice() : [];
    const existingCatIds = new Set(baseList.filter((c) => c && c.id).map((c) => String(c.id).trim()));

    if (typeof platform.getAdminCategoryOverridesMap === "function") {
      const catOvMap = platform.getAdminCategoryOverridesMap() || {};
      Object.keys(catOvMap).forEach((k) => {
        const ov = catOvMap[k];
        if (!ov || typeof ov !== "object") return;
        const st = resolveTvCategoryStatus(ov);
        if (!st.isActive || st.archived) return;
        const ovMode = String(ov.gameMode || "").trim().toLowerCase();
        if (
          ovMode &&
          !["jeopardy", "seen-jeem", "blitz", "lightning", "charades", "tournament", "quiz_race", "audio_challenge"].includes(ovMode)
        ) {
          return;
        }
        const cid = String(ov.categoryId || k).trim();
        if (!cid || existingCatIds.has(cid)) return;
        existingCatIds.add(cid);
        const ovGroup = String(ov.groupId || ov.group || ov.mainCategory || "general-misc").trim();
        const rawOvCover = String(ov.coverPhoto || "").trim();
        baseList.push({
          id: cid,
          name: String(ov.name || cid).trim(),
          icon: String(ov.icon || "✨").trim(),
          color: String(ov.color || "#06b6d4").trim(),
          description: String(ov.description || "").trim(),
          group: ovGroup,
          groupId: ovGroup,
          mainCategory: ovGroup,
          coverPhoto: rawOvCover,
          coverImage: rawOvCover,
          image: rawOvCover,
          status: st.status,
          isActive: st.isActive,
          archived: st.archived,
          questions: []
        });
      });
    }

    perQByTargetCat.forEach((_list, cid) => {
      if (!cid || existingCatIds.has(cid)) return;
      const cOv = hasCatOv ? platform.getAdminCategoryOverride(cid) : null;
      if (cOv && (cOv.isActive === false || cOv.archived === true)) return;
      existingCatIds.add(cid);
      const ovGroup = String((cOv && (cOv.groupId || cOv.group || cOv.mainCategory)) || "general-misc").trim();
      baseList.push({
        id: cid,
        name: (cOv && cOv.name) || cid,
        icon: (cOv && cOv.icon) || "✨",
        color: (cOv && cOv.color) || "#06b6d4",
        description: (cOv && cOv.description) || "",
        group: ovGroup,
        groupId: ovGroup,
        mainCategory: ovGroup,
        coverPhoto: (cOv && cOv.coverPhoto) || "",
        image: (cOv && cOv.coverPhoto) || "",
        questions: []
      });
    });

    const globalSeenQIds = new Set();
    const out = [];

    baseList.forEach((cat) => {
      if (!cat || !cat.id) return;
      const catId = String(cat.id).trim();
      const cOv = hasCatOv ? platform.getAdminCategoryOverride(catId) : null;
      const effStatus =
        window.AlMaidanPlatformUtils && typeof window.AlMaidanPlatformUtils.resolveCategoryStatus === "function"
          ? window.AlMaidanPlatformUtils.resolveCategoryStatus(cOv, cat)
          : resolveTvCategoryStatus(cOv || cat);
      if (!effStatus.isActive || effStatus.archived) return;

      let nextCat = cat;
      if (cOv && typeof cOv === "object") {
        nextCat = { ...cat };
        if (typeof cOv.name === "string" && cOv.name.trim()) nextCat.name = cOv.name.trim();
        if (typeof cOv.description === "string" && cOv.description.trim()) nextCat.description = cOv.description.trim();
        if (typeof cOv.icon === "string" && cOv.icon.trim()) nextCat.icon = cOv.icon.trim();
        if (typeof cOv.color === "string" && cOv.color.trim()) nextCat.color = cOv.color.trim();
        const cOvGroup =
          (typeof cOv.groupId === "string" && cOv.groupId.trim()) ||
          (typeof cOv.group === "string" && cOv.group.trim()) ||
          "";
        if (cOvGroup) {
          nextCat.group = cOvGroup;
          nextCat.groupId = cOvGroup;
          nextCat.mainCategory = cOvGroup;
        }
        if (typeof cOv.coverPhoto === "string" && cOv.coverPhoto.trim()) {
          nextCat.coverPhoto = cOv.coverPhoto.trim();
          nextCat.coverImage = cOv.coverPhoto.trim();
          nextCat.image = cOv.coverPhoto.trim();
        }
      }

      const qOv = hasQOv ? platform.getAdminQuestionOverride(catId) : null;
      const deletedMap = qOv && qOv.deleted && typeof qOv.deleted === "object" ? qOv.deleted : {};
      const editedMap = qOv && qOv.edited && typeof qOv.edited === "object" ? qOv.edited : {};
      const addedList = qOv && Array.isArray(qOv.added) ? qOv.added : [];
      const catPerQList = perQByTargetCat.get(catId) || [];

      const baseQs = Array.isArray(nextCat.questions) ? nextCat.questions : [];
      const mergedQs = [];

      baseQs.forEach((q) => {
        if (!q || !q.id) return;
        const qid = String(q.id).trim();
        if (!qid || globalSeenQIds.has(qid)) return;
        const sk = _sanitizeTvOverrideKey(qid);

        const pqOv = perQMap.get(qid) || perQBySafeKey.get(sk) || null;
        if (pqOv) {
          if (pqOv.deleted === true) {
            globalSeenQIds.add(qid);
            return;
          }
          const targetCid = String(pqOv.categoryId || catId).trim();
          if (targetCid && targetCid !== catId && existingCatIds.has(targetCid)) {
            return;
          }
          const resolvedQ = _buildTvQuestionFromOverride(pqOv, q, catId);
          if (resolvedQ && !(hasDisabled && platform.isQuestionDisabled(qid)) && resolvedQ.disabled !== true) {
            mergedQs.push(resolvedQ);
            globalSeenQIds.add(qid);
          }
          return;
        }

        if (deletedMap[qid] || deletedMap[sk]) {
          globalSeenQIds.add(qid);
          return;
        }
        const ed = editedMap[qid] || editedMap[sk];
        const finalQ = ed && typeof ed === "object" ? { ...q, ...ed, id: qid, categoryId: catId } : q;
        if (finalQ.disabled === true || (hasDisabled && platform.isQuestionDisabled(qid))) {
          globalSeenQIds.add(qid);
          return;
        }
        mergedQs.push(finalQ);
        globalSeenQIds.add(qid);
      });

      addedList.forEach((aq, idx) => {
        if (!aq || typeof aq !== "object") return;
        const qid = String(aq.id || `ov_${catId}_${idx + 1}`).trim();
        const sk = _sanitizeTvOverrideKey(qid);
        if (!qid || globalSeenQIds.has(qid) || deletedMap[qid] || deletedMap[sk]) return;

        const pqOv = perQMap.get(qid) || perQBySafeKey.get(sk) || null;
        if (pqOv) {
          if (pqOv.deleted === true) {
            globalSeenQIds.add(qid);
            return;
          }
          const resolvedQ = _buildTvQuestionFromOverride(pqOv, aq, catId);
          if (resolvedQ && !(hasDisabled && platform.isQuestionDisabled(qid)) && resolvedQ.disabled !== true) {
            mergedQs.push(resolvedQ);
            globalSeenQIds.add(qid);
          }
          return;
        }
        const qText = String(aq.question || "").trim();
        const aText = String(aq.answer || "").trim();
        if (!qText || !aText || aq.disabled === true || (hasDisabled && platform.isQuestionDisabled(qid))) return;
        globalSeenQIds.add(qid);
        mergedQs.push({
          ...aq,
          id: qid,
          categoryId: catId,
          points: [200, 400, 600].includes(Number(aq.points)) ? Number(aq.points) : 200
        });
      });

      catPerQList.forEach((pqOv) => {
        if (!pqOv || typeof pqOv !== "object" || pqOv.deleted === true) return;
        const qid = String(pqOv.id || "").trim();
        if (!qid || globalSeenQIds.has(qid)) return;
        const resolvedQ = _buildTvQuestionFromOverride(pqOv, null, catId);
        if (!resolvedQ || resolvedQ.disabled === true || (hasDisabled && platform.isQuestionDisabled(qid))) return;
        globalSeenQIds.add(qid);
        mergedQs.push(resolvedQ);
      });

      out.push({ ...nextCat, questions: mergedQs });
    });

    return out;
  }

  async function fetchFreshManifestMeta() {
    const sep = MANIFEST_JSON_URL.includes("?") ? "&" : "?";
    const url = `${MANIFEST_JSON_URL}${sep}t=${Date.now()}`;
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`Manifest HTTP ${res.status}`);
    }
    const manifest = await res.json();
    const version = _extractManifestVersion(manifest);
    return { manifest, version };
  }

  async function fetchChunksBatchedWithRetry(chunkPaths, manifestVersion, { bustCache = false } = {}) {
    const fetchChunkWithRetry = async (relPath) => {
      const baseChunkUrl = toRootUrl(relPath.replace(/^\.\//, ""));
      let lastErr = null;
      for (let attempt = 0; attempt <= TV_CHUNK_MAX_RETRIES; attempt++) {
        try {
          const sep = baseChunkUrl.includes("?") ? "&" : "?";
          const vPart = manifestVersion
            ? `v=${encodeURIComponent(manifestVersion)}`
            : `t=${Date.now()}`;
          const finalUrl = bustCache
            ? `${baseChunkUrl}${sep}${vPart}&t=${Date.now()}`
            : `${baseChunkUrl}${sep}${vPart}`;
          const cRes = await fetch(finalUrl, { cache: bustCache ? "no-store" : "no-cache" });
          if (!cRes.ok) throw new Error(`Chunk HTTP ${cRes.status}: ${relPath}`);
          return await cRes.json();
        } catch (err) {
          lastErr = err;
          if (attempt < TV_CHUNK_MAX_RETRIES) {
            await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
          }
        }
      }
      throw lastErr || new Error(`Failed to fetch chunk: ${relPath}`);
    };

    const chunkPayloads = new Array(chunkPaths.length);
    let nextIdx = 0;
    let aborted = false;
    const workerCount = Math.min(TV_CHUNK_CONCURRENCY, chunkPaths.length);
    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (!aborted && nextIdx < chunkPaths.length) {
          const idx = nextIdx++;
          try {
            chunkPayloads[idx] = await fetchChunkWithRetry(chunkPaths[idx]);
          } catch (err) {
            aborted = true;
            throw err;
          }
        }
      })
    );
    return chunkPayloads;
  }

  async function clearAllLocalBankCaches({ resetManifestVersion = false } = {}) {
    _fullBankLoaded = false;
    _fullBankPromise = null;
    _fullBankCategories = [];
    _fullCategoryQuestionsMap.clear();
    if (resetManifestVersion) {
      _loadedManifestVersion = "";
      _saveStoredManifestVersion("");
    }
    if (engine._boardQuestionLookup && typeof engine._boardQuestionLookup.clear === "function") {
      engine._boardQuestionLookup.clear();
    }
    try {
      if (window.SeenJeemSheetSanitizer && typeof window.SeenJeemSheetSanitizer.clearCachedSheetsBank === "function") {
        window.SeenJeemSheetSanitizer.clearCachedSheetsBank();
      }
    } catch (_e) {}
    try {
      if (window.SeenJeemCategoryBrowser && typeof window.SeenJeemCategoryBrowser.clearCoverCache === "function") {
        window.SeenJeemCategoryBrowser.clearCoverCache();
      }
    } catch (_e) {}
    try {
      if (typeof caches !== "undefined" && typeof caches.keys === "function") {
        const cacheNames = await caches.keys();
        await Promise.all(
          cacheNames.map(async (name) => {
            try {
              const cache = await caches.open(name);
              const reqs = await cache.keys();
              await Promise.all(
                reqs.map((req) => {
                  const p = new URL(req.url).pathname;
                  if (/\/data\/seen-jeem\//i.test(p) || /\/src\/data\/taaleelah-seen-jeem\.json$/i.test(p)) {
                    return cache.delete(req);
                  }
                  return null;
                })
              );
            } catch (_ce) {}
          })
        );
      }
    } catch (_e) {}
    try {
      if (typeof navigator !== "undefined" && "serviceWorker" in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({ type: "CLEAR_BANK_CACHE" });
      }
    } catch (_e) {}
  }

  async function checkForManifestUpdate() {
    try {
      const { manifest, version } = await fetchFreshManifestMeta();
      const currentVersion = _loadedManifestVersion || _readStoredManifestVersion();
      const changed = Boolean(version && currentVersion && version !== currentVersion);
      return {
        ok: true,
        changed,
        remoteVersion: version,
        currentVersion,
        manifest
      };
    } catch (err) {
      return {
        ok: false,
        changed: false,
        remoteVersion: "",
        currentVersion: _loadedManifestVersion || _readStoredManifestVersion(),
        error: err && err.message ? err.message : "manifest_fetch_failed"
      };
    }
  }

  function _notifyBankLoaded() {
    _bankLoadedListeners.forEach((cb) => {
      try {
        cb();
      } catch (_e) {}
    });
  }

  function resolveTvCategoryStatus(cat) {
    if (
      typeof window !== "undefined" &&
      window.AlMaidanPlatform &&
      typeof window.AlMaidanPlatform.resolveCategoryStatus === "function"
    ) {
      return window.AlMaidanPlatform.resolveCategoryStatus(cat);
    }
    if (!cat || typeof cat !== "object") {
      return { status: "published", isActive: true, archived: false };
    }
    const st = typeof cat.status === "string" ? cat.status.trim().toLowerCase() : "";
    if (cat.archived === true || st === "archived") {
      return { status: "archived", isActive: false, archived: true };
    }
    if (st === "draft" || cat.isActive === false) {
      return { status: "draft", isActive: false, archived: false };
    }
    return { status: "published", isActive: true, archived: false };
  }

  function isLocalAssetVerified(src) {
    if (typeof src !== "string") return false;
    const trimmed = src.trim();
    if (!trimmed) return false;
    if (/^(?:https?:|data:|blob:)/i.test(trimmed)) return true;
    const key = "/" + trimmed.split("?")[0].split("#")[0].replace(/^(\.\/|\/)+/, "");
    if (/^\/src\/assets\/brand\//i.test(key)) return true;
    if (/^\/images\/(categories|groups|games)\//i.test(key)) {
      const coverSet =
        typeof window !== "undefined" && window.SEEN_JEEM_VERIFIED_COVER_ASSETS instanceof Set
          ? window.SEEN_JEEM_VERIFIED_COVER_ASSETS
          : null;
      if (coverSet && coverSet.size > 0) {
        return coverSet.has(key);
      }
      return false;
    }
    return true;
  }

  function resolveSafeCategoryCoverUrl(cat) {
    if (cat && typeof cat === "object") {
      try {
        if (
          window.SeenJeemCategoryBrowser &&
          typeof window.SeenJeemCategoryBrowser.getCategoryCoverSources === "function"
        ) {
          const sources = window.SeenJeemCategoryBrowser.getCategoryCoverSources(cat);
          if (Array.isArray(sources)) {
            for (let i = 0; i < sources.length; i++) {
              const cand = String(sources[i] || "").trim();
              if (!cand) continue;
              if (isLocalAssetVerified(cand)) {
                return /^(?:https?:|data:|blob:)/i.test(cand) ? cand : toRootUrl(cand);
              }
            }
          }
        }
      } catch (_e) {}

      const rawCustom = String(cat.coverPhoto || cat.coverImage || cat.image || "").trim();
      if (rawCustom && isLocalAssetVerified(rawCustom)) {
        return /^(?:https?:|data:|blob:)/i.test(rawCustom) ? rawCustom : toRootUrl(rawCustom);
      }
      const cid = String(cat.id || "").trim();
      if (cid) {
        const localCover = `images/categories/${cid}.webp`;
        if (isLocalAssetVerified(localCover)) {
          return toRootUrl(localCover);
        }
      }
    }
    return DEFAULT_COVER_FALLBACK;
  }

  function isCharadesCategoryObj(cat) {
    if (!cat || typeof cat !== "object") return false;
    const id = String(cat.id || "").toLowerCase();
    const grp = String(cat.group || cat.groupId || cat.mainCategory || "").toLowerCase();
    return id.startsWith("mgk-") || grp === "charades" || grp === "من غير كلام";
  }

  function resolveMainGroupForCat(cat) {
    const cidLower = String((cat && cat.id) || "").trim().toLowerCase();
    if (cidLower.startsWith("aud-")) {
      return { id: "audio_challenge", label: "تحديات صوتية", icon: "🎵", color: "#06b6d4", order: 130 };
    }
    try {
      if (window.SeenJeemCategoryBrowser) {
        const resolver =
          typeof window.SeenJeemCategoryBrowser.resolveMainCategoryInfo === "function"
            ? window.SeenJeemCategoryBrowser.resolveMainCategoryInfo
            : typeof window.SeenJeemCategoryBrowser.resolveMainCategory === "function"
              ? window.SeenJeemCategoryBrowser.resolveMainCategory
              : null;
        if (resolver) {
          const resolved = resolver(cat);
          if (resolved && resolved.id && resolved.label) {
            const rid = String(resolved.id).toLowerCase();
            if (rid === "uncategorized" || rid === "main-uncategorized") {
              return { id: "general-misc", label: "منوّعات عامة", icon: "📚", color: "#38bdf8", order: 900 };
            }
            return {
              id: String(resolved.id),
              label: String(resolved.label),
              icon: String(resolved.icon || "📂"),
              color: String(resolved.color || "#38bdf8"),
              order: Number.isFinite(Number(resolved.order)) ? Number(resolved.order) : 500
            };
          }
        }
      }
    } catch (_e) {}

    const rawGrp = String((cat && (cat.group || cat.groupId || cat.mainCategory)) || "").trim().toLowerCase();
    const fallbackMap = {
      "movies-series": { id: "movies-series", label: "أفلام ومسلسلات", icon: "🎬", color: "#ec4899", order: 10 },
      "egyptian-art": { id: "movies-series", label: "أفلام ومسلسلات", icon: "🎬", color: "#ec4899", order: 10 },
      "syrian-art": { id: "movies-series", label: "أفلام ومسلسلات", icon: "🎬", color: "#ec4899", order: 10 },
      "foreign-cinema": { id: "movies-series", label: "أفلام ومسلسلات", icon: "🎬", color: "#ec4899", order: 10 },
      "arab-countries": { id: "arab-countries", label: "الدول العربية", icon: "🌍", color: "#10b981", order: 20 },
      jordan: { id: "jordan", label: "الأردن", icon: "🇯🇴", color: "#ef4444", order: 30 },
      "jordan-arab": { id: "jordan", label: "الأردن", icon: "🇯🇴", color: "#ef4444", order: 30 },
      islamic: { id: "islamic", label: "إسلاميات", icon: "🕌", color: "#14b8a6", order: 40 },
      football: { id: "football", label: "كرة القدم", icon: "⚽", color: "#16a34a", order: 50 },
      "culture-geo": { id: "culture-geo", label: "ثقافة وجغرافيا وتاريخ", icon: "🌍", color: "#06b6d4", order: 60 },
      "science-tech": { id: "science-tech", label: "علوم وتقنية وطب", icon: "🔬", color: "#8b5cf6", order: 70 },
      entertainment: { id: "entertainment", label: "فنون وترفيه وذكريات", icon: "🎬", color: "#ec4899", order: 80 },
      sports: { id: "sports", label: "رياضات أخرى", icon: "🏅", color: "#10b981", order: 90 },
      "sports-life": { id: "sports", label: "رياضات أخرى", icon: "🏅", color: "#10b981", order: 90 },
      lifestyle: { id: "lifestyle", label: "لايف ستايل", icon: "✨", color: "#f59e0b", order: 100 },
      puzzles: { id: "puzzles", label: "ألغاز وتحديات ذكاء", icon: "🧩", color: "#f59e0b", order: 110 },
      visual: { id: "visual", label: "تحديات بصرية وصور", icon: "👁️", color: "#6366f1", order: 120 },
      audio_challenge: { id: "audio_challenge", label: "تحديات صوتية", icon: "🎵", color: "#06b6d4", order: 130 },
      charades: { id: "charades", label: "من غير كلام", icon: "🎭", color: "#f97316", order: 140 }
    };
    if (rawGrp && fallbackMap[rawGrp]) return fallbackMap[rawGrp];
    if (rawGrp) return { id: rawGrp, label: String(cat.mainCategory || cat.group || cat.groupId), icon: String(cat.icon || "📂"), color: String(cat.color || "#38bdf8"), order: 500 };
    return { id: "general-misc", label: "منوّعات عامة", icon: "📚", color: "#38bdf8", order: 900 };
  }

  function normalizeFullBankCategory(cat) {
    if (!cat || typeof cat !== "object" || !cat.id) return null;
    const cid = String(cat.id).trim();
    if (!cid) return null;
    const st = resolveTvCategoryStatus(cat);
    const groupVal = String(cat.groupId || cat.group || "").trim();
    const qs = Array.isArray(cat.questions)
      ? cat.questions
          .filter((q) => isPlayableVisualQuestion(q))
          .map((q, idx) => ({
            ...q,
            id: String(q.id || `${cid}_${idx}`).trim(),
            categoryId: cid,
            points: [200, 400, 600].includes(Number(q.points)) ? Number(q.points) : 200
          }))
      : [];
    return {
      ...cat,
      id: cid,
      name: String(cat.name || cid).trim(),
      icon: String(cat.icon || "🎯"),
      color: String(cat.color || "#38bdf8"),
      ...(groupVal ? { group: groupVal, groupId: groupVal } : {}),
      status: st.status,
      isActive: st.isActive,
      archived: st.archived,
      questions: qs
    };
  }

  async function ensureFullCategoryBankLoaded({ force = false, bustCache = false } = {}) {
    if (!force && _fullBankLoaded && _fullBankCategories.length > 0) {
      return _fullBankCategories;
    }
    if (!force && _fullBankPromise) return _fullBankPromise;
    if (force) {
      _fullBankLoaded = false;
      _fullBankPromise = null;
      _fullCategoryQuestionsMap.clear();
    }

    _fullBankPromise = (async () => {
      try {
        // ضمان تزامن تعديلات Firebase (admin/questionOverrides + admin/categoryOverrides) قبل تجميع البنك
        if (
          typeof window !== "undefined" &&
          window.AlMaidanPlatform &&
          typeof window.AlMaidanPlatform.waitForBankSync === "function"
        ) {
          try {
            await window.AlMaidanPlatform.waitForBankSync(4500);
          } catch (_e) {}
        }

        // 1) إذا كان جسر الصفحة الرئيسية متاحاً (خارج التلفزيون المستقل) وليس تحديثاً قسرياً
        if (
          !force &&
          typeof window !== "undefined" &&
          window.SeenJeemHostBridge &&
          typeof window.SeenJeemHostBridge.ensureFullBankLoaded === "function"
        ) {
          try {
            await window.SeenJeemHostBridge.ensureFullBankLoaded();
            const bridgeCats =
              typeof window.SeenJeemHostBridge.getAllCategories === "function"
                ? window.SeenJeemHostBridge.getAllCategories()
                : [];
            if (Array.isArray(bridgeCats) && bridgeCats.length > 50) {
              _fullBankCategories = bridgeCats.map(normalizeFullBankCategory).filter(Boolean);
              _fullCategoryQuestionsMap.clear();
              _fullBankCategories.forEach((c) => {
                if (c.questions.length > 0) _fullCategoryQuestionsMap.set(c.id, c);
              });
              _fullBankLoaded = true;
              _lastBankSyncAt = Date.now();
              _notifyBankLoaded();
              return _fullBankCategories;
            }
          } catch (_e) {}
        }

        // 2) المصدر الموحّد الوحيد: data/seen-jeem/manifest.json (Network-Only مع ?t=...) + حزم chunks/*.json?v=${manifest.version} (توازي 2 + إعادة محاولة مرتين)
        let loaded = [];
        let parsedManifest = null;
        let manifestVersion = "";
        try {
          const meta = await fetchFreshManifestMeta();
          parsedManifest = meta.manifest;
          manifestVersion = meta.version;
          const chunkPaths = Array.isArray(parsedManifest && parsedManifest.chunks)
            ? parsedManifest.chunks.filter((p) => typeof p === "string" && p.trim())
            : [];
          if (chunkPaths.length > 0) {
            const chunkPayloads = await fetchChunksBatchedWithRetry(chunkPaths, manifestVersion, { bustCache });
            const merged = [];
            for (const payload of chunkPayloads) {
              const rawCats = Array.isArray(payload)
                ? payload
                : payload && Array.isArray(payload.categories)
                  ? payload.categories
                  : [];
              for (const cat of rawCats) {
                const norm = normalizeFullBankCategory(cat);
                if (norm) merged.push(norm);
              }
            }
            if (merged.length > 0) {
              loaded = merged;
            }
          }
        } catch (_e) {}

        // 3) Fallback تلقائي إلى data/seen-jeem/manifest.json + مجلد categories/ عند غياب الحزم المقسّمة فقط
        if (loaded.length === 0) {
          try {
            let manifest = parsedManifest;
            if (!manifest) {
              const meta = await fetchFreshManifestMeta();
              manifest = meta.manifest;
              manifestVersion = meta.version;
            }
            if (manifest) {
              const order = Array.isArray(manifest && manifest.categoryOrder) ? manifest.categoryOrder : [];
              const vQuery = manifestVersion ? `?v=${encodeURIComponent(manifestVersion)}` : `?t=${Date.now()}`;
              const batchSize = 12;
              for (let i = 0; i < order.length; i += batchSize) {
                const slice = order.slice(i, i + batchSize);
                const chunk = await Promise.all(
                  slice.map(async (cid) => {
                    try {
                      const cRes = await fetch(`${CATEGORIES_DIR_URL}/${encodeURIComponent(cid)}.json${vQuery}`, {
                        cache: bustCache ? "no-store" : "no-cache"
                      });
                      if (!cRes.ok) return null;
                      const data = await cRes.json();
                      return normalizeFullBankCategory(data);
                    } catch (_err) {
                      return null;
                    }
                  })
                );
                chunk.forEach((c) => {
                  if (c) loaded.push(c);
                });
              }
            }
          } catch (_e) {}
        }

        if (loaded.length > 0) {
          _fullBankCategories = loaded;
          _fullCategoryQuestionsMap.clear();
          const effective = _applyFirebaseAdminOverridesToTvCategories(loaded);
          effective.forEach((c) => {
            if (c && Array.isArray(c.questions) && c.questions.length > 0) {
              _fullCategoryQuestionsMap.set(c.id, c);
            }
          });
          if (manifestVersion) {
            _saveStoredManifestVersion(manifestVersion);
          }
          _fullBankLoaded = true;
          _lastBankSyncAt = Date.now();
          _notifyBankLoaded();
        }
        return _fullBankCategories;
      } finally {
        if (!_fullBankLoaded) {
          _fullBankPromise = null;
        }
      }
    })();

    return _fullBankPromise;
  }

  async function reloadFullCategoryBank({ forceOverrides = true, bustCache = true, source = "auto-sync" } = {}) {
    await clearAllLocalBankCaches({ resetManifestVersion: false });
    if (
      forceOverrides &&
      typeof window !== "undefined" &&
      window.AlMaidanPlatform &&
      typeof window.AlMaidanPlatform.syncBankOverridesByVersion === "function"
    ) {
      try {
        await Promise.race([
          window.AlMaidanPlatform.syncBankOverridesByVersion({
            source,
            forceFetchIfUncached: true,
            force: true
          }).catch(() => null),
          new Promise((resolve) => setTimeout(resolve, 4500))
        ]);
      } catch (_e) {}
    }
    await ensureFullCategoryBankLoaded({ force: true, bustCache });
    const activeCats = _collectAllRawCategories();
    const totalQuestions = activeCats.reduce((sum, c) => sum + (Array.isArray(c.questions) ? c.questions.length : 0), 0);
    return {
      ok: activeCats.length > 0,
      categoriesCount: activeCats.length,
      questionsCount: totalQuestions,
      manifestVersion: _loadedManifestVersion,
      bankVersion:
        typeof window !== "undefined" &&
        window.AlMaidanPlatform &&
        typeof window.AlMaidanPlatform.getBankVersion === "function"
          ? window.AlMaidanPlatform.getBankVersion()
          : 0
    };
  }

  /**
   * ضمان تحميل جميع أسئلة فئة فرعية محددة من ملف الفئة الحقيقي (data/seen-jeem/categories/<id>.json أو البنك الكامل)
   */
  async function loadFullCategoryQuestions(categoryId) {
    const cleanId = String(categoryId || "").trim();
    if (!cleanId) return null;

    await ensureFullCategoryBankLoaded();

    const cached = _fullCategoryQuestionsMap.get(cleanId);
    if (cached && Array.isArray(cached.questions) && cached.questions.length >= 6) {
      return cached;
    }

    try {
      const vQuery = _loadedManifestVersion
        ? `?v=${encodeURIComponent(_loadedManifestVersion)}`
        : `?t=${Date.now()}`;
      const res = await fetch(`${CATEGORIES_DIR_URL}/${encodeURIComponent(cleanId)}.json${vQuery}`, { cache: "no-cache" });
      if (res.ok) {
        const parsed = normalizeFullBankCategory(await res.json());
        if (parsed) {
          const withOverrides = _applyFirebaseAdminOverridesToTvCategories([parsed]);
          const resolved = withOverrides.find((c) => c && c.id === cleanId) || parsed;
          if (resolved && resolved.questions.length > 0) {
            _fullCategoryQuestionsMap.set(cleanId, resolved);
            return resolved;
          }
        }
      }
    } catch (_e) {}

    const fromAll = _collectAllRawCategories().find((c) => c.id === cleanId);
    if (fromAll) {
      _fullCategoryQuestionsMap.set(cleanId, fromAll);
      return fromAll;
    }
    return cached || null;
  }

  function _collectAllRawCategories() {
    const raw = [];
    const seen = new Set();
    const pushList = (list) => {
      if (!Array.isArray(list)) return;
      list.forEach((cat) => {
        if (!cat || !cat.id || !cat.name) return;
        const cid = String(cat.id).trim();
        if (!cid || seen.has(cid)) return;

        // احترام resolveCategoryStatus واستبعاد الفئات المؤرشفة فقط
        const statusInfo = resolveTvCategoryStatus(cat);
        if (statusInfo.archived || statusInfo.status === "archived") return;

        const qs = Array.isArray(cat.questions)
          ? cat.questions.filter((q) => isPlayableVisualQuestion(q))
          : [];
        if (qs.length === 0) return;

        seen.add(cid);
        const mainGrp = resolveMainGroupForCat(cat);
        const coverUrl = resolveSafeCategoryCoverUrl(cat);
        raw.push({
          id: cid,
          name: String(cat.name),
          description: String(cat.description || "").trim(),
          icon: String(cat.icon || "🎯"),
          color: String(cat.color || "#38bdf8"),
          coverUrl,
          group: String(cat.group || cat.groupId || mainGrp.id),
          mainCategory: mainGrp.label,
          mainGroupId: mainGrp.id,
          mainGroupLabel: mainGrp.label,
          mainGroupIcon: mainGrp.icon,
          mainGroupColor: mainGrp.color,
          mainGroupOrder: Number.isFinite(Number(mainGrp.order)) ? Number(mainGrp.order) : 500,
          status: statusInfo.status,
          isActive: statusInfo.isActive,
          archived: false,
          isCharades: isCharadesCategoryObj(cat),
          questions: qs
        });
      });
    };

    // 1) الأولوية للبنك الموحّد الأحدث (manifest + chunks) مع تطبيق تعديلات Firebase الحية (admin/questionOverrides + admin/categoryOverrides)
    if (_fullBankCategories.length > 0) {
      pushList(_applyFirebaseAdminOverridesToTvCategories(_fullBankCategories));
    }
    try {
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.getAllCategories === "function") {
        pushList(window.SeenJeemHostBridge.getAllCategories());
      }
    } catch (_e) {}
    if (window.SEEN_JEEM_DATA && Array.isArray(window.SEEN_JEEM_DATA.categories)) {
      pushList(_applyFirebaseAdminOverridesToTvCategories(window.SEEN_JEEM_DATA.categories));
    }
    if (Array.isArray(window.SEEN_JEEM_EXTRA_CATEGORIES)) {
      pushList(_applyFirebaseAdminOverridesToTvCategories(window.SEEN_JEEM_EXTRA_CATEGORIES));
    }
    return raw;
  }

  function getAvailableCategories() {
    // استبعاد فئات «من غير كلام» (mgk-*) من الأسئلة النصية العامة لمنع تسريب كلماتها على التلفزيون
    return _collectAllRawCategories().filter((c) => !c.isCharades);
  }

  function getCharadesCategories() {
    return _collectAllRawCategories().filter((c) => c.isCharades);
  }

  function getMainCategoryGroups() {
    const cats = getAvailableCategories();
    const groupMap = new Map();
    cats.forEach((c) => {
      const gid = c.mainGroupId || "general-misc";
      if (!groupMap.has(gid)) {
        groupMap.set(gid, {
          id: gid,
          label: c.mainGroupLabel || "منوّعات عامة",
          icon: c.mainGroupIcon || "📚",
          color: c.mainGroupColor || "#38bdf8",
          order: Number.isFinite(Number(c.mainGroupOrder)) ? Number(c.mainGroupOrder) : 500,
          subcategories: []
        });
      }
      groupMap.get(gid).subcategories.push({
        id: c.id,
        name: c.name,
        description: c.description || "",
        icon: c.icon,
        color: c.color,
        coverUrl: c.coverUrl || DEFAULT_COVER_FALLBACK,
        groupId: gid,
        groupLabel: c.mainGroupLabel || "منوّعات عامة",
        questionsCount: c.questions.length
      });
    });
    return Array.from(groupMap.values())
      .filter((g) => g.subcategories.length > 0)
      .sort((a, b) => (a.order - b.order) || (b.subcategories.length - a.subcategories.length));
  }

  function buildAutoHint(q, categoryName) {
    const existing = String((q && (q.hint || q.clue)) || "").trim();
    if (existing) return existing;
    const ans = String((q && q.answer) || "").replace(/\s+/g, " ").trim();
    if (!ans) return "";
    const wordsCount = ans.split(" ").filter(Boolean).length;
    const firstChar = ans.charAt(0);
    return wordsCount > 1
      ? `تبدأ الإجابة بحرف «${firstChar}» وتتكون من ${wordsCount} كلمات (${categoryName || ""}).`
      : `تبدأ الإجابة بحرف «${firstChar}» وتتكون من ${ans.length} أحرف (${categoryName || ""}).`;
  }

  function resolveUnifiedImageUrl(rawVal) {
    if (
      typeof window !== "undefined" &&
      window.AlMaidanSmartImage &&
      typeof window.AlMaidanSmartImage.resolveImageUrl === "function"
    ) {
      return window.AlMaidanSmartImage.resolveImageUrl(rawVal);
    }
    if (typeof rawVal !== "string") return "";
    const p = rawVal.trim();
    if (!p) return "";
    if (/^(https?:|data:|blob:|file:)/i.test(p)) return p;
    if (p.startsWith("//")) return `https:${p}`;
    const stripped = p.replace(/\\/g, "/").replace(/^(\.\/|\/)+/, "").replace(/\/{2,}/g, "/");
    return stripped ? `/${stripped}` : "";
  }

  function extractUnifiedImagesForState(q) {
    if (!q || typeof q !== "object") return { questionImage: "", answerImage: "", images: null };
    const smart = typeof window !== "undefined" ? window.AlMaidanSmartImage : null;
    let extracted = [];
    if (smart && typeof smart.extractQuestionImages === "function") {
      extracted = smart.extractQuestionImages(q);
    }
    const rawSingle =
      q.questionImage ||
      q.image ||
      q.imageUrl ||
      q.img ||
      (q.media && typeof q.media === "object" ? q.media.url || q.media.src || q.media.image : "") ||
      q.mediaUrl ||
      q.photo ||
      "";
    const resolvedSingle = resolveUnifiedImageUrl(rawSingle) || (extracted[0] ? extracted[0].url : "");
    const resolvedAnswer =
      smart && typeof smart.extractAnswerImage === "function"
        ? smart.extractAnswerImage(q)
        : resolveUnifiedImageUrl(q.answerImage || "");

    let normalizedImages = null;
    if (extracted.length >= 2) {
      // إرسال روابط الصور النظيفة المطبّعة فقط بدون كابشن/وصف يظهر فوق الصورة
      normalizedImages = extracted.map((item) => item.url);
    } else if (Array.isArray(q.images) && q.images.length > 0) {
      normalizedImages = q.images
        .map((entry) => {
          if (typeof entry === "string") return resolveUnifiedImageUrl(entry);
          if (entry && typeof entry === "object") {
            return resolveUnifiedImageUrl(entry);
          }
          return "";
        })
        .filter(Boolean);
      if (normalizedImages.length === 0) normalizedImages = null;
    }

    return {
      questionImage: resolvedSingle || "",
      answerImage: resolvedAnswer || "",
      images: normalizedImages
    };
  }

  function isVideoQuestionState(fields) {
    if (!fields || typeof fields !== "object") return false;
    return fields.visualType === "video" && Boolean(fields.videoId || fields.videoUrl);
  }

  function resolveMemoryPreviewSecondsForTv(q) {
    const smart = typeof window !== "undefined" ? window.AlMaidanSmartImage : null;
    if (smart && typeof smart.resolveMemoryPreviewSeconds === "function") {
      return smart.resolveMemoryPreviewSeconds(q);
    }
    const raw = Number(q && (q.memorySeconds || q.memoryPreviewDurationSec));
    return Number.isFinite(raw) && raw >= 12 ? Math.min(60, Math.round(raw)) : 15;
  }

  function isMemoryQuestionState(fields, catMeta = null) {
    if (!fields || typeof fields !== "object") return false;
    const smart = typeof window !== "undefined" ? window.AlMaidanSmartImage : null;
    const isMem =
      smart && typeof smart.isMemoryQuestion === "function"
        ? smart.isMemoryQuestion(fields, catMeta || fields.categoryId)
        : String(fields.visualType || "").trim().toLowerCase() === "memory";
    if (!isMem) return false;
    return Boolean(fields.questionImage || (Array.isArray(fields.images) && fields.images.length > 0));
  }

  function buildMemoryPreviewStateFields(fields, now) {
    if (!isMemoryQuestionState(fields)) {
      return {
        memoryPhase: null,
        memoryPreviewDurationSec: null,
        memoryPreviewEndsAtServer: null
      };
    }
    const sec = resolveMemoryPreviewSecondsForTv(fields);
    return {
      memoryPhase: "viewing",
      memoryPreviewDurationSec: sec,
      memoryPreviewEndsAtServer: now + sec * 1000
    };
  }

  function buildInitialTimerForQuestion(fields, dur, now) {
    if (isMemoryQuestionState(fields)) {
      return {
        status: "paused",
        awaitingVideoReady: false,
        awaitingMemoryPreview: true,
        durationSec: dur,
        remainingSec: dur,
        endsAtServer: null
      };
    }
    if (isVideoQuestionState(fields)) {
      return {
        status: "paused",
        awaitingVideoReady: true,
        awaitingMemoryPreview: false,
        durationSec: dur,
        remainingSec: dur,
        endsAtServer: null
      };
    }
    if (Number(dur) === 0) {
      return {
        status: "unlimited",
        awaitingVideoReady: false,
        awaitingMemoryPreview: false,
        durationSec: 0,
        remainingSec: 0,
        endsAtServer: null
      };
    }
    return {
      status: "running",
      awaitingVideoReady: false,
      awaitingMemoryPreview: false,
      durationSec: dur,
      remainingSec: dur,
      endsAtServer: now + dur * 1000
    };
  }

  function extractQuestionStateFields(q, catMeta, { effectivePoints = null, doubleActive = false } = {}) {
    const basePoints = [200, 400, 600].includes(Number(q && q.points)) ? Number(q.points) : 200;
    const finalPoints = Number(effectivePoints) || (doubleActive ? basePoints * 2 : basePoints);
    const catName = (catMeta && catMeta.categoryName) || (catMeta && catMeta.name) || (q && q.categoryName) || "التحدي الثقافي";
    const catIcon = (catMeta && catMeta.categoryIcon) || (catMeta && catMeta.icon) || (q && q.categoryIcon) || "🎯";
    const catId = (catMeta && catMeta.categoryId) || (catMeta && catMeta.id) || (q && q.categoryId) || "all";
    const mediaInfo = extractUnifiedImagesForState(q);
    const smart = typeof window !== "undefined" ? window.AlMaidanSmartImage : null;
    const catContext = { categoryId: catId, categoryName: catName };
    const splitVisual =
      smart && typeof smart.splitVisualQuestionCaption === "function"
        ? smart.splitVisualQuestionCaption(q, catContext)
        : {
            cleanQuestion: String((q && q.question) || "").trim(),
            mergedHint: String((q && (q.hint || q.clue)) || "").trim()
          };
    const finalHintText = splitVisual.mergedHint || buildAutoHint(q, catName);
    const rawVisualType = String((q && q.visualType) || "normal").trim().toLowerCase() || "normal";
    const isMemQ =
      smart && typeof smart.isMemoryQuestion === "function"
        ? smart.isMemoryQuestion(q, catContext)
        : rawVisualType === "memory";

    const fields = {
      categoryId: String(catId),
      categoryName: String(catName),
      categoryIcon: String(catIcon),
      questionId: String((q && q.id) || generateId("q")),
      questionText: splitVisual.cleanQuestion || String((q && q.question) || "").trim(),
      questionPoints: finalPoints,
      baseQuestionPoints: basePoints,
      doubleActive: Boolean(doubleActive),
      hintText: finalHintText,
      answerText: String((q && q.answer) || "").trim(),
      explanationText: String((q && q.explanation) || "").trim(),
      visualType: isMemQ ? "memory" : rawVisualType,
      memorySeconds: isMemQ ? resolveMemoryPreviewSecondsForTv(q) : null,
      questionImage: mediaInfo.questionImage,
      answerImage: mediaInfo.answerImage,
      images: mediaInfo.images,
      blurLevel: Number.isFinite(Number(q && q.blurLevel)) ? Number(q.blurLevel) : null,
      zoomLevel: Number.isFinite(Number(q && q.zoomLevel)) ? Number(q.zoomLevel) : null,
      zoomOrigin: String((q && q.zoomOrigin) || "").trim() || null,
      showPlus: q && q.showPlus === true ? true : null,
      videoType: String((q && q.videoType) || "").trim().toLowerCase() || null,
      videoUrl: String((q && q.videoUrl) || "").trim() || null,
      videoId: String((q && q.videoId) || "").trim() || null,
      videoMode: String((q && q.videoMode) || "").trim().toLowerCase() || null,
      startTime: Number.isFinite(Number(q && q.startTime)) ? Number(q.startTime) : null,
      questionEndTime:
        q && (q.questionEndTime !== undefined || q.stopBeforeAnswer !== undefined) &&
        Number.isFinite(Number(q.questionEndTime !== undefined ? q.questionEndTime : q.stopBeforeAnswer))
          ? Number(q.questionEndTime !== undefined ? q.questionEndTime : q.stopBeforeAnswer)
          : null,
      endTime: Number.isFinite(Number(q && q.endTime)) ? Number(q.endTime) : null,
      answerEndTime:
        q && (q.answerEndTime !== undefined || q.revealEndTime !== undefined) &&
        Number.isFinite(Number(q.answerEndTime !== undefined ? q.answerEndTime : q.revealEndTime))
          ? Number(q.answerEndTime !== undefined ? q.answerEndTime : q.revealEndTime)
          : null,
      revealEndTime: Number.isFinite(Number(q && q.revealEndTime)) ? Number(q.revealEndTime) : null,
      clues: Array.isArray(q && q.clues) && q.clues.length > 0 ? q.clues.slice(0, 6) : null
    };
    return fields;
  }

  function shuffleArray(arr) {
    const out = Array.isArray(arr) ? arr.slice() : [];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  function selectSixQuestionsForCategory(cat) {
    const playable = (Array.isArray(cat && cat.questions) ? cat.questions : []).filter(
      (q) => isPlayableVisualQuestion(q)
    );
    const byPts = { 200: [], 400: [], 600: [] };
    const others = [];
    playable.forEach((q) => {
      const p = Number(q.points);
      if (p === 200 || p === 400 || p === 600) byPts[p].push(q);
      else others.push(q);
    });
    byPts[200] = shuffleArray(byPts[200]);
    byPts[400] = shuffleArray(byPts[400]);
    byPts[600] = shuffleArray(byPts[600]);
    const fallbackPool = shuffleArray(others);

    const usedIds = new Set();
    const takeForTier = (tierPts) => {
      let picked = null;
      while (byPts[tierPts].length > 0) {
        const cand = byPts[tierPts].shift();
        if (!usedIds.has(cand.id)) {
          picked = cand;
          break;
        }
      }
      if (!picked) {
        const allRem = [...byPts[200], ...byPts[400], ...byPts[600], ...fallbackPool];
        for (let i = 0; i < allRem.length; i++) {
          if (allRem[i] && !usedIds.has(allRem[i].id)) {
            picked = allRem[i];
            break;
          }
        }
      }
      if (!picked && playable.length > 0) {
        picked = playable[Math.floor(Math.random() * playable.length)];
      }
      if (picked && picked.id) usedIds.add(picked.id);
      return picked;
    };

    const tiers = [
      { row: 0, slot: 0, points: 200 },
      { row: 0, slot: 1, points: 200 },
      { row: 1, slot: 0, points: 400 },
      { row: 1, slot: 1, points: 400 },
      { row: 2, slot: 0, points: 600 },
      { row: 2, slot: 1, points: 600 }
    ];

    return tiers.map((t, idx) => {
      const q = takeForTier(t.points);
      return {
        tileIdx: idx,
        row: t.row,
        slot: t.slot,
        points: t.points,
        question: q
      };
    });
  }

  function pickDiverseCategories(allCats, categoryId = "all", count = 6) {
    let pool = allCats.filter((c) => c && Array.isArray(c.questions) && c.questions.length >= 6);
    if (pool.length === 0) pool = allCats.slice();
    if (categoryId && categoryId !== "all") {
      const byMain = pool.filter((c) => c.mainGroupId === categoryId);
      if (byMain.length > 0) {
        return shuffleArray(byMain).slice(0, count);
      }
    }
    const shuffled = shuffleArray(pool);
    const chosen = [];
    const usedGroups = new Set();
    for (let i = 0; i < shuffled.length && chosen.length < count; i++) {
      if (!usedGroups.has(shuffled[i].mainGroupId)) {
        usedGroups.add(shuffled[i].mainGroupId);
        chosen.push(shuffled[i]);
      }
    }
    for (let i = 0; i < shuffled.length && chosen.length < count; i++) {
      if (!chosen.some((x) => x.id === shuffled[i].id)) {
        chosen.push(shuffled[i]);
      }
    }
    return chosen;
  }

  function buildQuestionDeck(gameId, categoryId = "all", selectedSubcategoryIds = []) {
    const cats = getAvailableCategories();
    const cleanSubIds = Array.isArray(selectedSubcategoryIds)
      ? Array.from(new Set(selectedSubcategoryIds.map((x) => String(x || "").trim()).filter(Boolean)))
      : [];

    let selectedCats = [];
    if (cleanSubIds.length > 0) {
      const subSet = new Set(cleanSubIds);
      selectedCats = cats.filter((c) => subSet.has(c.id));
    } else if (categoryId && categoryId !== "all") {
      // قد يكون categoryId فئة رئيسية (mainGroupId) أو فئة فرعية مفردة
      const byMain = cats.filter((c) => c.mainGroupId === categoryId);
      if (byMain.length > 0) {
        selectedCats = byMain;
      } else {
        const single = cats.find((c) => c.id === categoryId);
        if (single) selectedCats = [single];
      }
    }

    if (selectedCats.length === 0) {
      selectedCats = cats;
    }

    const pool = [];
    selectedCats.forEach((c) => {
      c.questions.forEach((q, idx) => {
        if (!isPlayableVisualQuestion(q) || !q.question) return;
        pool.push({
          ...q,
          id: String(q.id || `${c.id}_${idx}`),
          question: String(q.question || "").trim(),
          answer: String(q.answer || "").trim(),
          hint: String(q.hint || q.clue || "").trim(),
          explanation: String(q.explanation || "").trim(),
          points: Number(q.points) || (gameId === "speed" ? 100 : 200),
          categoryId: c.id,
          categoryName: c.name,
          categoryIcon: c.icon || "🎯"
        });
      });
    });

    // خلط عشوائي متوازن (Fisher-Yates)
    const deck = pool.slice();
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = deck[i];
      deck[i] = deck[j];
      deck[j] = tmp;
    }

    // توفير تلميح افتراضي ذكي إذا لم يحتوِ السؤال على تلميح نصي صريح
    const sliced = deck.slice(0, 24).map((item) => {
      let autoHint = item.hint;
      if (!autoHint && item.answer) {
        const cleanAns = item.answer.replace(/\s+/g, " ").trim();
        const wordsCount = cleanAns.split(" ").filter(Boolean).length;
        const firstChar = cleanAns.charAt(0);
        autoHint =
          wordsCount > 1
            ? `تبدأ الإجابة بحرف «${firstChar}» وتتكون من ${wordsCount} كلمات (${item.categoryName}).`
            : `تبدأ الإجابة بحرف «${firstChar}» وتتكون من ${cleanAns.length} أحرف (${item.categoryName}).`;
      }
      return {
        ...item,
        hint: autoHint
      };
    });

    if (sliced.length === 0) {
      return [
        {
          id: "fallback_1",
          question: "ما هي أكبر دولة عربية من حيث المساحة؟",
          answer: "الجزائر",
          hint: "تقع في شمال أفريقيا وتطل على البحر المتوسط.",
          explanation: "تبلغ مساحة الجزائر نحو 2.38 مليون كيلومتر مربع.",
          points: 200,
          categoryId: "geography",
          categoryName: "جغرافيا",
          categoryIcon: "🌍"
        },
        {
          id: "fallback_2",
          question: "ما هو أطول نهر في قارة أفريقيا؟",
          answer: "نهر النيل",
          hint: "يمر بمصر والسودان ويصب في البحر المتوسط.",
          explanation: "يعد نهر النيل من أطول أنهار العالم.",
          points: 200,
          categoryId: "geography",
          categoryName: "جغرافيا",
          categoryIcon: "🌍"
        }
      ];
    }

    return sliced;
  }

  /* =========================================================================
     سائق محلي متوافق مع RTDB (يُستخدم فقط على localhost عند عدم نشر قواعد Firebase بعد)
     يدعم المزامنة بين النوافذ/التبويبات عبر BroadcastChannel + localStorage
     مع معاملات ذرية (runTransaction) و onDisconnect عبر pagehide
     ========================================================================= */
  class LocalTvRoomsDriver {
    constructor() {
      this._bc = typeof BroadcastChannel === "function" ? new BroadcastChannel(LOCAL_BC_NAME) : null;
      this._listeners = new Map(); // path -> Set<fn>
      this._disconnectHooks = [];

      if (this._bc) {
        this._bc.onmessage = (ev) => {
          if (ev && ev.data && ev.data.type === "DB_UPDATE") {
            this._notifyAll();
          }
        };
      }
      if (typeof window !== "undefined") {
        window.addEventListener("storage", (ev) => {
          if (ev && ev.key === LOCAL_DB_STORAGE_KEY) {
            this._notifyAll();
          }
        });
        window.addEventListener("pagehide", () => {
          this._runDisconnectHooks();
        });
      }
    }

    _readRoot() {
      try {
        const raw = localStorage.getItem(LOCAL_DB_STORAGE_KEY);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === "object" ? parsed : {};
      } catch (_err) {
        return {};
      }
    }

    _writeRoot(root) {
      try {
        localStorage.setItem(LOCAL_DB_STORAGE_KEY, JSON.stringify(root));
      } catch (_err) {}
      try {
        if (this._bc) this._bc.postMessage({ type: "DB_UPDATE", ts: Date.now() });
      } catch (_err) {}
      if (!this._notifyScheduled) {
        this._notifyScheduled = true;
        setTimeout(() => {
          this._notifyScheduled = false;
          this._notifyAll();
        }, 0);
      }
    }

    _getAtPath(root, path) {
      const parts = String(path || "").split("/").filter(Boolean);
      let cur = root;
      for (let i = 0; i < parts.length; i++) {
        if (cur === null || cur === undefined || typeof cur !== "object") return null;
        cur = cur[parts[i]];
      }
      return cur === undefined ? null : deepClone(cur);
    }

    _setAtPath(root, path, value) {
      const parts = String(path || "").split("/").filter(Boolean);
      if (parts.length === 0) return;
      let cur = root;
      for (let i = 0; i < parts.length - 1; i++) {
        const k = parts[i];
        if (!cur[k] || typeof cur[k] !== "object") cur[k] = {};
        cur = cur[k];
      }
      const last = parts[parts.length - 1];
      if (value === null || value === undefined) {
        delete cur[last];
      } else {
        cur[last] = deepClone(value);
      }
    }

    _notifyAll() {
      const root = this._readRoot();
      this._listeners.forEach((fns, path) => {
        const val = this._getAtPath(root, path);
        fns.forEach((fn) => {
          try {
            fn(val);
          } catch (_e) {}
        });
      });
    }

    async get(path) {
      return this._getAtPath(this._readRoot(), path);
    }

    _withWriteLock(fn) {
      return Promise.resolve().then(fn);
    }

    async set(path, val) {
      return this._withWriteLock(() => {
        const root = this._readRoot();
        this._setAtPath(root, path, val);
        this._writeRoot(root);
      });
    }

    async update(path, patch) {
      return this._withWriteLock(() => {
        const root = this._readRoot();
        const existing = this._getAtPath(root, path);
        const base = existing && typeof existing === "object" ? existing : {};
        Object.keys(patch || {}).forEach((k) => {
          if (k.includes("/")) {
            this._setAtPath(root, `${path}/${k}`, patch[k]);
          } else if (patch[k] === null || patch[k] === undefined) {
            delete base[k];
          } else {
            base[k] = deepClone(patch[k]);
          }
        });
        if (!Object.keys(patch || {}).some((k) => k.includes("/"))) {
          this._setAtPath(root, path, base);
        }
        this._writeRoot(root);
      });
    }

    async transaction(path, updaterFn) {
      return this._withWriteLock(() => {
        const root = this._readRoot();
        const current = this._getAtPath(root, path);
        const next = updaterFn(deepClone(current));
        if (next === undefined) {
          return { committed: false, value: current };
        }
        this._setAtPath(root, path, next);
        this._writeRoot(root);
        return { committed: true, value: deepClone(next) };
      });
    }

    onValue(path, cb) {
      if (!this._listeners.has(path)) this._listeners.set(path, new Set());
      this._listeners.get(path).add(cb);
      setTimeout(() => {
        const set = this._listeners.get(path);
        if (!set || !set.has(cb)) return;
        const current = this._getAtPath(this._readRoot(), path);
        try {
          cb(current);
        } catch (_e) {}
      }, 0);
      return () => {
        const set = this._listeners.get(path);
        if (set) {
          set.delete(cb);
          if (set.size === 0) this._listeners.delete(path);
        }
      };
    }

    registerOnDisconnect(path, patch) {
      const hook = { path, patch };
      this._disconnectHooks.push(hook);
      return () => {
        this._disconnectHooks = this._disconnectHooks.filter((h) => h !== hook);
      };
    }

    _runDisconnectHooks() {
      if (this._disconnectHooks.length === 0) return;
      const root = this._readRoot();
      this._disconnectHooks.forEach((h) => {
        const cur = this._getAtPath(root, h.path);
        if (cur && typeof cur === "object") {
          Object.assign(cur, deepClone(h.patch));
          this._setAtPath(root, h.path, cur);
        }
      });
      this._writeRoot(root);
    }
  }

  /* =========================================================================
     محرك غرف تعليلة TV الرئيسي (TaaleelahTvRoomSyncEngine)
     ========================================================================= */
  class TaaleelahTvRoomSyncEngine {
    constructor() {
      this._sdk = null;
      this._app = null;
      this._db = null;
      this._auth = null;
      this._uid = "";
      this._transport = "firebase"; // "firebase" | "local"
      this._localDriver = null;
      this._permissionBlocked = false;

      this._serverTimeOffsetMs = 0;
      this._offsetUnsub = null;

      this._roomCode = "";
      this._role = ""; // "tv" | "player"
      this._playerId = "";
      this._playerRole = "player"; // "player" | "audience"
      this._lastReactionSentAt = 0;
      this._lastPruneAt = 0;
      this._myPartySecret = null;
      this._hostPartyPrivate = null;
      this._hostPartyActions = {};
      this._hostSubUnsubs = [];
      this._hostSubRoundId = "";
      this._onSecretUpdateCb = null;
      this._simHostActive = false;
      this._hubPartyHostActive = false;
      this._simRoomListeners = new Set();
      this._unsubs = [];
      this._heartbeatTimer = null;
      this._hostFailoverTimer = null;
      this._memoryPreviewTimer = null;
      this._disconnectCancels = [];
      this._deck = [];
      this._boardQuestionLookup = new Map(); // `${catId}::${qId}` -> full question object
      this._lastRoomData = null;
    }

    isConfigured() {
      return Boolean(
        typeof window !== "undefined" &&
          window.SeenJeemFirebaseConfig &&
          typeof window.SeenJeemFirebaseConfig.isConfigured === "function" &&
          window.SeenJeemFirebaseConfig.isConfigured()
      );
    }

    getTransport() {
      return this._transport;
    }

    isPermissionBlocked() {
      return this._permissionBlocked;
    }

    getRoomCode() {
      return this._roomCode;
    }

    getPlayerId() {
      return this._playerId;
    }

    getServerTimeOffsetMs() {
      return Number(this._serverTimeOffsetMs) || 0;
    }

    getServerNow() {
      return Date.now() + this.getServerTimeOffsetMs();
    }

    _getLocalDriver() {
      if (!this._localDriver) {
        this._localDriver = new LocalTvRoomsDriver();
      }
      return this._localDriver;
    }

    async _loadSdk() {
      if (this._sdk) return this._sdk;
      const base = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VER}`;
      const [appMod, dbMod, authMod] = await Promise.all([
        import(`${base}/firebase-app.js`),
        import(`${base}/firebase-database.js`),
        import(`${base}/firebase-auth.js`)
      ]);
      this._sdk = { appMod, dbMod, authMod };
      return this._sdk;
    }

    async _ensureFirebase() {
      if (this._transport === "local" || isForcedLocal()) {
        this._transport = "local";
        return { local: true, driver: this._getLocalDriver() };
      }
      if (!this.isConfigured()) {
        if (isLocalDevHost()) {
          this._transport = "local";
          return { local: true, driver: this._getLocalDriver() };
        }
        throw new Error("إعدادات Firebase غير متوفرة حالياً.");
      }

      const cfg = window.SeenJeemFirebaseConfig.getConfig();
      const sdk = await this._loadSdk();
      if (!this._app) {
        const existing = sdk.appMod.getApps().find((a) => a.name === "taaleelah-tv-rooms");
        this._app = existing || sdk.appMod.initializeApp(cfg, "taaleelah-tv-rooms");
      }
      if (!this._db) {
        this._db = sdk.dbMod.getDatabase(this._app);
      }
      if (!this._auth) {
        this._auth = sdk.authMod.getAuth(this._app);
      }
      if (!this._auth.currentUser) {
        try {
          const cred = await sdk.authMod.signInAnonymously(this._auth);
          this._uid = (cred && cred.user && cred.user.uid) || "";
        } catch (_err) {
          this._uid = (this._auth.currentUser && this._auth.currentUser.uid) || generateId("anon");
        }
      } else {
        this._uid = this._auth.currentUser.uid || "";
      }

      if (!this._offsetUnsub) {
        try {
          this._offsetUnsub = sdk.dbMod.onValue(sdk.dbMod.ref(this._db, ".info/serverTimeOffset"), (snap) => {
            const val = snap.val();
            if (typeof val === "number" && Number.isFinite(val)) {
              this._serverTimeOffsetMs = val;
            }
          });
        } catch (_err) {}
      }

      return { local: false, sdk, db: this._db, uid: this._uid };
    }

    async _withFallback(fbFn, localFn) {
      const conn = await this._ensureFirebase();
      if (conn.local) {
        return localFn(conn.driver);
      }
      try {
        return await fbFn(conn);
      } catch (err) {
        if (isPermissionDeniedError(err)) {
          this._permissionBlocked = true;
          // لا نغيّر النقل إلى محلي إذا كانت الغرفة متصلة بالفعل على Firebase لمنع انفصال التبويبات
          if (!this._roomCode && isLocalDevHost()) {
            this._transport = "local";
            return localFn(this._getLocalDriver());
          }
          throw new Error(
            "يرجى نشر قواعد الأمان المحدّثة (tvRooms) من ملف database.rules.json في Firebase Console لتفعيل غرف تعليلة TV."
          );
        }
        throw err;
      }
    }

    /* =========================================================
       إدارة جلسة Auto-Reconnect في localStorage
       ========================================================= */
    savePlayerSession(session) {
      try {
        if (!session || !session.roomCode || !session.playerId) return;
        const cleanRole = session.role === "audience" ? "audience" : "player";
        const payload = {
          roomCode: normalizeRoomCode(session.roomCode),
          playerId: String(session.playerId),
          name: String(session.name || "").trim().slice(0, 28),
          team: cleanRole === "audience" ? "audience" : session.team === "B" ? "B" : "A",
          role: cleanRole,
          title: sanitizePlayerTitle(session.title || ""),
          savedAt: Date.now()
        };
        localStorage.setItem(getSessionStorageKey(), JSON.stringify(payload));
      } catch (_err) {}
    }

    loadPlayerSession() {
      try {
        const raw = localStorage.getItem(getSessionStorageKey());
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || !parsed.roomCode || !parsed.playerId) return null;
        if (Date.now() - (Number(parsed.savedAt) || 0) > ROOM_TTL_MS) {
          this.clearPlayerSession();
          return null;
        }
        const cleanRole = parsed.role === "audience" ? "audience" : "player";
        return {
          roomCode: normalizeRoomCode(parsed.roomCode),
          playerId: String(parsed.playerId),
          name: String(parsed.name || "").trim().slice(0, 28),
          team: cleanRole === "audience" ? "audience" : parsed.team === "B" ? "B" : "A",
          role: cleanRole,
          title: typeof parsed.title === "string" ? sanitizePlayerTitle(parsed.title) : undefined,
          savedAt: Number(parsed.savedAt) || Date.now()
        };
      } catch (_err) {
        return null;
      }
    }

    clearPlayerSession() {
      try {
        localStorage.removeItem(getSessionStorageKey());
      } catch (_err) {}
    }

    /* =========================================================
       تنظيف المستمعين والمؤقتات
       ========================================================= */
    disconnect() {
      this._unsubs.forEach((fn) => {
        try {
          if (typeof fn === "function") fn();
        } catch (_e) {}
      });
      this._unsubs = [];

      this._disconnectCancels.forEach((fn) => {
        try {
          if (typeof fn === "function") fn();
        } catch (_e) {}
      });
      this._disconnectCancels = [];

      if (this._heartbeatTimer) {
        clearInterval(this._heartbeatTimer);
        this._heartbeatTimer = null;
      }
      if (this._hostFailoverTimer) {
        clearTimeout(this._hostFailoverTimer);
        this._hostFailoverTimer = null;
      }
      this._clearMemoryPreviewTimer();
      this._roomCode = "";
      this._role = "";
      this._lastRoomData = null;
      this._myPartySecret = null;
      this._hostPartyPrivate = null;
      this._hostPartyActions = {};
      this._simHostActive = false;
      this._hubPartyHostActive = false;
      this._clearHostPartySubs();
    }

    _clearMemoryPreviewTimer() {
      if (this._memoryPreviewTimer) {
        clearTimeout(this._memoryPreviewTimer);
        this._memoryPreviewTimer = null;
      }
    }

    isMemoryPreviewActive(st = null) {
      const s = st || (this._lastRoomData && this._lastRoomData.state) || null;
      if (!s || s.showAnswer) return false;
      if (s.memoryPhase !== "viewing") return false;
      const endsAt = Number(s.memoryPreviewEndsAtServer) || 0;
      if (!endsAt) return true;
      return endsAt > this.getServerNow();
    }

    _scheduleMemoryPreviewAutoFinish(roundId, endsAtServer) {
      this._clearMemoryPreviewTimer();
      const targetMs = Number(endsAtServer) || 0;
      if (!targetMs) return;
      const delayMs = Math.max(250, targetMs - this.getServerNow() + 60);
      this._memoryPreviewTimer = setTimeout(() => {
        this._memoryPreviewTimer = null;
        this.finishMemoryPreview({ fromTimer: true, expectedRoundId: roundId }).catch(() => {});
      }, delayMs);
    }

    async finishMemoryPreview({ fromTimer = false, expectedRoundId = null } = {}) {
      if (!this._roomCode || !this._lastRoomData || !this._lastRoomData.state) return false;
      if (!this._isCurrentHost() && this._role !== "tv") return false;
      const curState = this._lastRoomData.state;
      if (expectedRoundId && String(curState.roundId || "") !== String(expectedRoundId)) return false;
      if (curState.memoryPhase !== "viewing") return false;
      this._clearMemoryPreviewTimer();

      const now = this.getServerNow();
      const curTimer = curState.timer || { durationSec: 30 };
      const dur = curTimer.durationSec === 0 ? 0 : Math.max(5, Math.min(180, Number(curTimer.durationSec) || 30));
      const nextTimer =
        dur === 0
          ? {
              status: "unlimited",
              awaitingVideoReady: false,
              awaitingMemoryPreview: false,
              durationSec: 0,
              remainingSec: 0,
              endsAtServer: null
            }
          : {
              status: "running",
              awaitingVideoReady: false,
              awaitingMemoryPreview: false,
              durationSec: dur,
              remainingSec: dur,
              endsAtServer: now + dur * 1000
            };

      const nextBuzzer = {
        ...createEmptyBuzzer(curState.roundId || null),
        open: true,
        openedAtServer: now
      };

      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.update(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}`), {
            "state/memoryPhase": "question",
            "state/memoryPreviewEndsAtServer": null,
            "state/timer": nextTimer,
            "state/sfx": { type: "reveal", ts: now },
            "state/updatedAt": now,
            buzzer: nextBuzzer
          });
        },
        async (driver) => {
          const st = (await driver.get(`tvRooms/${this._roomCode}/state`)) || curState;
          st.memoryPhase = "question";
          st.memoryPreviewEndsAtServer = null;
          st.timer = nextTimer;
          st.sfx = { type: "reveal", ts: now };
          st.updatedAt = now;
          await driver.set(`tvRooms/${this._roomCode}/state`, st);
          await driver.set(`tvRooms/${this._roomCode}/buzzer`, nextBuzzer);
        }
      );

      if (this._isCurrentHost()) {
        this._recordHostCommand("FINISH_MEMORY_PREVIEW", { fromTimer: Boolean(fromTimer) }).catch(() => {});
      }
      return true;
    }

    _isHubPartyHostAllowed() {
      return Boolean(this._hubPartyHostActive && this._role === "tv" && this._roomCode);
    }

    _isAdminSimulatorHostAllowed() {
      try {
        if (!this._simHostActive || typeof window === "undefined") return false;
        if (
          window.SeenJeemAdminConfig &&
          typeof window.SeenJeemAdminConfig.isCurrentUserAdmin === "function" &&
          window.SeenJeemAdminConfig.isCurrentUserAdmin()
        ) {
          return true;
        }
        if (
          window.parent &&
          window.parent !== window &&
          window.parent.SeenJeemAdminConfig &&
          typeof window.parent.SeenJeemAdminConfig.isCurrentUserAdmin === "function" &&
          window.parent.SeenJeemAdminConfig.isCurrentUserAdmin()
        ) {
          return true;
        }
      } catch (_e) {}
      return false;
    }

    onSimRoomUpdate(cb) {
      if (typeof cb === "function") this._simRoomListeners.add(cb);
      return () => this._simRoomListeners.delete(cb);
    }

    async enableAdminSimulatorHostMode({ claimHostUid = true } = {}) {
      let isAdmin = false;
      try {
        isAdmin = Boolean(
          typeof window !== "undefined" &&
            ((window.SeenJeemAdminConfig &&
              typeof window.SeenJeemAdminConfig.isCurrentUserAdmin === "function" &&
              window.SeenJeemAdminConfig.isCurrentUserAdmin()) ||
              (window.parent &&
                window.parent !== window &&
                window.parent.SeenJeemAdminConfig &&
                typeof window.parent.SeenJeemAdminConfig.isCurrentUserAdmin === "function" &&
                window.parent.SeenJeemAdminConfig.isCurrentUserAdmin()))
        );
      } catch (_e) {
        isAdmin = false;
      }
      if (!isAdmin) return false;
      this._simHostActive = true;
      if (claimHostUid && this._roomCode) {
        const curMeta = (this._lastRoomData && this._lastRoomData.meta) || {};
        if (!curMeta.hostUid || this._role === "tv") {
          const now = this.getServerNow();
          const hostUid = this._uid || "tv_sim_admin";
          const patch = { hostUid, updatedAt: now };
          if (!curMeta.hostId) patch.hostId = "sim_host_admin";
          try {
            await this._withFallback(
              async ({ sdk, db }) => {
                await sdk.dbMod.update(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/meta`), patch);
              },
              async (driver) => {
                await driver.update(`tvRooms/${this._roomCode}/meta`, patch);
              }
            );
          } catch (_err) {}
        }
      }
      if (this._roomCode && this._lastRoomData) {
        const conn = await this._ensureFirebase().catch(() => null);
        if (conn) {
          this._syncHostPartyListeners({
            code: this._roomCode,
            snapshot: this._lastRoomData,
            sdk: conn.sdk || null,
            db: conn.db || null,
            driver: conn.driver || null
          });
        }
      }
      return true;
    }

    disableAdminSimulatorHostMode() {
      this._simHostActive = false;
      if (this._role === "tv") {
        this._clearHostPartySubs();
        this._hostPartyPrivate = null;
        this._hostPartyActions = {};
      }
    }

    _clearHostPartySubs() {
      this._hostSubUnsubs.forEach((fn) => {
        try {
          if (typeof fn === "function") fn();
        } catch (_e) {}
      });
      this._hostSubUnsubs = [];
      this._hostSubRoundId = "";
    }

    getMyPartySecret() {
      return this._myPartySecret;
    }

    getHostPartyBundle() {
      return {
        public: (this._lastRoomData && this._lastRoomData.partyGame && this._lastRoomData.partyGame.public) || null,
        hostPrivate: this._hostPartyPrivate,
        actions: this._hostPartyActions || {}
      };
    }

    /**
     * اشتراك آمن ومنعزل (Zero-Leak):
     * - شاشة التلفزيون والجمهور واللاعبون يشتركون فقط في الفروع العامة (meta, players, state, buzzer, reactions, partyGame/public)
     * - لا يشترك التلفزيون ولا الجمهور إطلاقاً في partyGame/secrets أو partyGame/actions أو partyGame/hostPrivate
     */
    _attachPublicSubtreeListeners({ code, initialRoom = null, onRoomUpdate, sdk = null, db = null, driver = null, transport = "firebase", playerId = "" }) {
      const assembled = {
        meta: (initialRoom && initialRoom.meta) || null,
        players: (initialRoom && initialRoom.players) || {},
        state: (initialRoom && initialRoom.state) || null,
        buzzer: (initialRoom && initialRoom.buzzer) || null,
        reactions: (initialRoom && initialRoom.reactions) || {},
        partyGame: {
          public: (initialRoom && initialRoom.partyGame && initialRoom.partyGame.public) || null
        }
      };

      const emit = () => {
        const snapshot = {
          meta: assembled.meta,
          players: assembled.players || {},
          state: assembled.state,
          buzzer: assembled.buzzer,
          reactions: assembled.reactions || {},
          partyGame: assembled.partyGame && assembled.partyGame.public ? { public: assembled.partyGame.public } : null
        };
        this._lastRoomData = snapshot;
        if (snapshot.meta) {
          this._checkAutoHostPromotion(snapshot);
          this._syncHostPartyListeners({ code, snapshot, sdk, db, driver, transport, onRoomUpdate, playerId });
          // على Firebase الحي: عند تغيّر partyGame/public نُبلّغ متحكّم المُقدّم حتى لا تفوته أي خطوة ليلية أو فحص failsafe
          const isHostNow =
            (this._role === "player" && this._playerRole !== "audience" && snapshot.meta.hostId === this._playerId) ||
            this._isAdminSimulatorHostAllowed() ||
            this._isHubPartyHostAllowed();
          if (isHostNow && this._hostPartyPrivate && window.TaaleelahTvPartyGames && typeof window.TaaleelahTvPartyGames.handleHostActionsUpdate === "function") {
            window.TaaleelahTvPartyGames.handleHostActionsUpdate(snapshot, this._hostPartyPrivate, this._hostPartyActions || {});
          }
        }
        if (this._simRoomListeners.size > 0) {
          this._simRoomListeners.forEach((cb) => {
            try {
              cb(snapshot, { code, playerId, transport });
            } catch (_e) {}
          });
        }
        // إذا بدأت جولة partyGame جديدة ولم يصل سر اللاعب بعد (أو كان لجولة قديمة)، نجلبه فوراً بآلية أمان
        const pubObj = snapshot.partyGame && snapshot.partyGame.public;
        const pubRound = pubObj && pubObj.roundId;
        if (
          this._role === "player" &&
          this._playerRole !== "audience" &&
          playerId &&
          pubRound &&
          pubObj.gameType !== "final_wager" &&
          (!this._myPartySecret || this._myPartySecret.roundId !== pubRound)
        ) {
          this.refreshMyPartySecret(pubRound).catch(() => {});
        }
        if (typeof onRoomUpdate === "function") {
          onRoomUpdate(snapshot, { code, playerId, transport, secret: this._myPartySecret });
        }
      };

      const watchPath = (relPath, assignFn) => {
        if (driver) {
          return driver.onValue(`tvRooms/${code}/${relPath}`, (val) => {
            assignFn(val);
            emit();
          });
        }
        return sdk.dbMod.onValue(
          sdk.dbMod.ref(db, `tvRooms/${code}/${relPath}`),
          (snap) => {
            assignFn(snap.val());
            emit();
          },
          (err) => {
            try {
              console.warn(`[TaaleelahTvRoomSync] listener error on ${relPath}:`, (err && err.message) || err);
            } catch (_e) {}
          }
        );
      };

      const uMeta = watchPath("meta", (v) => { assembled.meta = v; });
      const uPlayers = watchPath("players", (v) => { assembled.players = v || {}; });
      const uState = watchPath("state", (v) => { assembled.state = v; });
      const uBuzzer = watchPath("buzzer", (v) => { assembled.buzzer = v; });
      const uReactions = watchPath("reactions", (v) => { assembled.reactions = v || {}; });
      const uPartyPub = watchPath("partyGame/public", (v) => {
        assembled.partyGame = v ? { public: v } : null;
      });
      this._unsubs.push(uMeta, uPlayers, uState, uBuzzer, uReactions, uPartyPub);

      // اشتراك اللاعب (غير الجمهور وغير التلفزيون) في مساره السري الخاص فقط: partyGame/secrets/{myPlayerId}
      if (this._role === "player" && this._playerRole !== "audience" && playerId) {
        const secretPath = `tvRooms/${code}/partyGame/secrets/${playerId}`;
        const onSecret = (val) => {
          this._myPartySecret = val || null;
          if (typeof this._onSecretUpdateCb === "function") {
            this._onSecretUpdateCb(this._myPartySecret);
          }
          emit();
        };
        const uSecret = driver
          ? driver.onValue(secretPath, onSecret)
          : sdk.dbMod.onValue(
              sdk.dbMod.ref(db, secretPath),
              (snap) => onSecret(snap.val()),
              (err) => {
                try {
                  console.warn(`[TaaleelahTvRoomSync] secrets/${playerId} listener failed:`, (err && err.message) || err);
                } catch (_e) {}
              }
            );
        this._unsubs.push(uSecret);
      }
    }

    _syncHostPartyListeners({ code, snapshot, sdk, db, driver, transport = "firebase", onRoomUpdate = null, playerId = "" }) {
      const hostOverrideAllowed = this._isAdminSimulatorHostAllowed() || this._isHubPartyHostAllowed();
      if (!hostOverrideAllowed && (this._role !== "player" || this._playerRole === "audience")) return;
      const isHostNow = hostOverrideAllowed || Boolean(snapshot && snapshot.meta && snapshot.meta.hostId === this._playerId);
      const roundId = (snapshot && snapshot.partyGame && snapshot.partyGame.public && snapshot.partyGame.public.roundId) || "";

      if (!isHostNow || !roundId) {
        if (this._hostSubUnsubs.length > 0) this._clearHostPartySubs();
        return;
      }
      if (this._hostSubRoundId === roundId && this._hostSubUnsubs.length > 0) return;

      this._clearHostPartySubs();
      this._hostSubRoundId = roundId;

      const privPath = `tvRooms/${code}/partyGame/hostPrivate`;
      const actsPath = `tvRooms/${code}/partyGame/actions/${roundId}`;

      const onPriv = (val) => {
        this._hostPartyPrivate = val || null;
        if (window.TaaleelahTvPartyGames && this._lastRoomData && this._hostPartyPrivate) {
          window.TaaleelahTvPartyGames.handleHostActionsUpdate(this._lastRoomData, this._hostPartyPrivate, this._hostPartyActions);
        }
        if (typeof onRoomUpdate === "function" && this._lastRoomData) {
          onRoomUpdate(this._lastRoomData, { code, playerId, transport, secret: this._myPartySecret, hostPrivateUpdated: true });
        }
      };
      const onActs = (val) => {
        this._hostPartyActions = val || {};
        if (window.TaaleelahTvPartyGames && this._lastRoomData && this._hostPartyPrivate) {
          window.TaaleelahTvPartyGames.handleHostActionsUpdate(this._lastRoomData, this._hostPartyPrivate, this._hostPartyActions);
        }
      };

      const uPriv = driver
        ? driver.onValue(privPath, onPriv)
        : sdk.dbMod.onValue(
            sdk.dbMod.ref(db, privPath),
            (snap) => onPriv(snap.val()),
            (err) => {
              try {
                console.warn("[TaaleelahTvRoomSync] hostPrivate listener failed:", (err && err.message) || err);
              } catch (_e) {}
            }
          );
      const uActs = driver
        ? driver.onValue(actsPath, onActs)
        : sdk.dbMod.onValue(
            sdk.dbMod.ref(db, actsPath),
            (snap) => onActs(snap.val()),
            (err) => {
              try {
                console.warn("[TaaleelahTvRoomSync] actions listener failed:", (err && err.message) || err);
              } catch (_e) {}
            }
          );
      this._hostSubUnsubs.push(uPriv, uActs);
    }

    /** جلب احتياطي مباشر لسر اللاعب من Firebase RTDB عند بدء جولة جديدة لضمان عدم بقائه null أبداً */
    async refreshMyPartySecret(expectedRoundId = "") {
      if (!this._roomCode || !this._playerId || this._role !== "player" || this._playerRole === "audience") {
        return null;
      }
      const key = `${this._roomCode}:${this._playerId}:${expectedRoundId || "any"}`;
      const now = Date.now();
      if (this._lastSecretRefreshKey === key && now - (this._lastSecretRefreshAt || 0) < 1200) {
        return this._myPartySecret;
      }
      this._lastSecretRefreshKey = key;
      this._lastSecretRefreshAt = now;

      try {
        const val = await this._withFallback(
          async ({ sdk, db }) => {
            const snap = await sdk.dbMod.get(
              sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/partyGame/secrets/${this._playerId}`)
            );
            return snap.exists() ? snap.val() || null : null;
          },
          async (driver) => {
            return (await driver.get(`tvRooms/${this._roomCode}/partyGame/secrets/${this._playerId}`)) || null;
          }
        );
        if (val && (!this._myPartySecret || this._myPartySecret.roundId !== val.roundId || this._myPartySecret.role !== val.role)) {
          this._myPartySecret = val;
          if (typeof this._onSecretUpdateCb === "function") {
            this._onSecretUpdateCb(this._myPartySecret);
          }
          if (typeof this._lastOnRoomUpdateCb === "function" && this._lastRoomData) {
            this._lastOnRoomUpdateCb(this._lastRoomData, {
              code: this._roomCode,
              playerId: this._playerId,
              transport: this._transport,
              secret: this._myPartySecret
            });
          }
        }
        return this._myPartySecret;
      } catch (err) {
        try {
          console.warn("[TaaleelahTvRoomSync] refreshMyPartySecret failed:", (err && err.message) || err);
        } catch (_e) {}
        return null;
      }
    }

    /* =========================================================
       1) إنشاء غرفة جديدة من شاشة التلفزيون (?mode=tv)
       ========================================================= */
    async createTvRoom({ onRoomUpdate = null, onConnectionState = null } = {}) {
      this.disconnect();
      const now = this.getServerNow();

      const result = await this._withFallback(
        async ({ sdk, db, uid }) => {
          const { ref, get, set, onValue, onDisconnect, serverTimestamp } = sdk.dbMod;
          let chosenCode = "";
          for (let attempt = 0; attempt < 10; attempt++) {
            const candidate = generateRoomCode();
            const snap = await get(ref(db, `tvRooms/${candidate}/meta`));
            if (!snap.exists()) {
              chosenCode = candidate;
              break;
            }
            const meta = snap.val() || {};
            const isExpired = Number(meta.expiresAt) > 0 && now > Number(meta.expiresAt);
            if (meta.status === "ended" || isExpired) {
              chosenCode = candidate;
              break;
            }
          }
          if (!chosenCode) chosenCode = generateRoomCode();

          const initialTheme =
            window.TaaleelahTheme && typeof window.TaaleelahTheme.getCurrent === "function"
              ? window.TaaleelahTheme.getCurrent()
              : "original";
          const initialRoom = {
            meta: {
              createdAt: now,
              expiresAt: now + ROOM_TTL_MS,
              hostId: null,
              hostUid: null,
              tvUid: uid || generateId("tv"),
              status: "lobby",
              theme: initialTheme,
              tvMuted: false,
              narratorMuted: false,
              tvOnline: true,
              updatedAt: now
            },
            players: {},
            state: createInitialState(now),
            buzzer: createEmptyBuzzer(null),
            reactions: {},
            commands: {}
          };

          const roomRef = ref(db, `tvRooms/${chosenCode}`);
          await set(roomRef, initialRoom);

          try {
            const tvOnlineRef = ref(db, `tvRooms/${chosenCode}/meta/tvOnline`);
            const tvDisc = onDisconnect(tvOnlineRef);
            await tvDisc.set(false);
            this._disconnectCancels.push(() => {
              try {
                tvDisc.cancel();
              } catch (_e) {}
            });
          } catch (_e) {}

          this._roomCode = chosenCode;
          this._role = "tv";

          this._attachPublicSubtreeListeners({
            code: chosenCode,
            initialRoom,
            onRoomUpdate,
            sdk,
            db,
            transport: "firebase"
          });
          const unsubConn = onValue(ref(db, ".info/connected"), (snap) => {
            const isConn = Boolean(snap.val());
            if (isConn) {
              try {
                sdk.dbMod.update(ref(db, `tvRooms/${chosenCode}/meta`), {
                  tvOnline: true,
                  updatedAt: serverTimestamp()
                });
              } catch (_e) {}
            }
            if (typeof onConnectionState === "function") onConnectionState(isConn);
          });

          this._unsubs.push(unsubConn);
          return {
            roomCode: chosenCode,
            joinUrl: buildJoinUrl(chosenCode),
            room: initialRoom,
            transport: "firebase"
          };
        },
        async (driver) => {
          let chosenCode = "";
          for (let attempt = 0; attempt < 10; attempt++) {
            const candidate = generateRoomCode();
            const meta = await driver.get(`tvRooms/${candidate}/meta`);
            if (!meta || meta.status === "ended" || (Number(meta.expiresAt) > 0 && now > Number(meta.expiresAt))) {
              chosenCode = candidate;
              break;
            }
          }
          if (!chosenCode) chosenCode = generateRoomCode();

          const localInitialTheme =
            window.TaaleelahTheme && typeof window.TaaleelahTheme.getCurrent === "function"
              ? window.TaaleelahTheme.getCurrent()
              : "original";
          const initialRoom = {
            meta: {
              createdAt: now,
              expiresAt: now + ROOM_TTL_MS,
              hostId: null,
              hostUid: null,
              tvUid: "local_tv",
              status: "lobby",
              theme: localInitialTheme,
              tvMuted: false,
              narratorMuted: false,
              tvOnline: true,
              updatedAt: now
            },
            players: {},
            state: createInitialState(now),
            buzzer: createEmptyBuzzer(null),
            reactions: {},
            commands: {}
          };

          await driver.set(`tvRooms/${chosenCode}`, initialRoom);
          this._disconnectCancels.push(
            driver.registerOnDisconnect(`tvRooms/${chosenCode}/meta`, { tvOnline: false })
          );
          this._roomCode = chosenCode;
          this._role = "tv";

          this._attachPublicSubtreeListeners({
            code: chosenCode,
            initialRoom,
            onRoomUpdate,
            driver,
            transport: "local"
          });
          if (typeof onConnectionState === "function") {
            setTimeout(() => onConnectionState(true), 10);
          }

          return {
            roomCode: chosenCode,
            joinUrl: buildJoinUrl(chosenCode),
            room: initialRoom,
            transport: "local"
          };
        }
      );

      return result;
    }

    /* =========================================================
       1ب) إنشاء غرفة ألعاب حفلات مباشرة من الشاشة الرئيسية (مثل المافيا الموحّدة)
       - تضبط meta.hostId = "hub_host" و meta.hostUid = uid و meta.hubHostMode = true
       - تفعّل مستمعي المضيف (hostPrivate / actions) ليعمل محرك TaaleelahTvPartyGames كاملاً
       ========================================================= */
    async createHubPartyRoom({ defaultGame = "mafia", onRoomUpdate = null, onConnectionState = null } = {}) {
      this.disconnect();
      const now = this.getServerNow();
      const cleanGame = String(defaultGame || "mafia").trim() || "mafia";
      const gameDisplayName = cleanGame === "mafia" ? "لعبة المافيا" : "";

      const buildInitRoom = (uidVal) => {
        const initialTheme =
          window.TaaleelahTheme && typeof window.TaaleelahTheme.getCurrent === "function"
            ? window.TaaleelahTheme.getCurrent()
            : "original";
        const initState = createInitialState(now);
        initState.activeGame = cleanGame;
        initState.activeGameName = gameDisplayName;
        return {
          meta: {
            createdAt: now,
            expiresAt: now + ROOM_TTL_MS,
            hostId: "hub_host",
            hostUid: uidVal,
            hubHostMode: true,
            selectedGameId: cleanGame,
            tvUid: uidVal,
            status: "lobby",
            theme: initialTheme,
            tvMuted: false,
            narratorMuted: false,
            tvOnline: true,
            updatedAt: now
          },
          players: {},
          state: initState,
          buzzer: createEmptyBuzzer(null),
          reactions: {},
          commands: {}
        };
      };

      const result = await this._withFallback(
        async ({ sdk, db, uid }) => {
          const { ref, get, set, onValue, onDisconnect, serverTimestamp } = sdk.dbMod;
          let chosenCode = "";
          for (let attempt = 0; attempt < 10; attempt++) {
            const candidate = generateRoomCode();
            const snap = await get(ref(db, `tvRooms/${candidate}/meta`));
            if (!snap.exists()) {
              chosenCode = candidate;
              break;
            }
            const meta = snap.val() || {};
            const isExpired = Number(meta.expiresAt) > 0 && now > Number(meta.expiresAt);
            if (meta.status === "ended" || isExpired) {
              chosenCode = candidate;
              break;
            }
          }
          if (!chosenCode) chosenCode = generateRoomCode();

          const ownerUid = uid || generateId("hub");
          const initialRoom = buildInitRoom(ownerUid);
          await set(ref(db, `tvRooms/${chosenCode}`), initialRoom);

          try {
            const tvOnlineRef = ref(db, `tvRooms/${chosenCode}/meta/tvOnline`);
            const tvDisc = onDisconnect(tvOnlineRef);
            await tvDisc.set(false);
            this._disconnectCancels.push(() => {
              try {
                tvDisc.cancel();
              } catch (_e) {}
            });
          } catch (_e) {}

          this._roomCode = chosenCode;
          this._role = "tv";
          this._hubPartyHostActive = true;
          this._lastOnRoomUpdateCb = onRoomUpdate;

          this._attachPublicSubtreeListeners({
            code: chosenCode,
            initialRoom,
            onRoomUpdate,
            sdk,
            db,
            transport: "firebase"
          });
          const unsubConn = onValue(ref(db, ".info/connected"), (snap) => {
            const isConn = Boolean(snap.val());
            if (isConn) {
              try {
                sdk.dbMod.update(ref(db, `tvRooms/${chosenCode}/meta`), {
                  tvOnline: true,
                  updatedAt: serverTimestamp()
                });
              } catch (_e) {}
            }
            if (typeof onConnectionState === "function") onConnectionState(isConn);
          });

          this._unsubs.push(unsubConn);
          return {
            roomCode: chosenCode,
            joinUrl: buildTvJoinUrl(chosenCode),
            shortJoinUrl: buildJoinUrl(chosenCode),
            tvUrl: buildTvDisplayUrl(chosenCode),
            room: initialRoom,
            transport: "firebase"
          };
        },
        async (driver) => {
          let chosenCode = "";
          for (let attempt = 0; attempt < 10; attempt++) {
            const candidate = generateRoomCode();
            const meta = await driver.get(`tvRooms/${candidate}/meta`);
            if (!meta || meta.status === "ended" || (Number(meta.expiresAt) > 0 && now > Number(meta.expiresAt))) {
              chosenCode = candidate;
              break;
            }
          }
          if (!chosenCode) chosenCode = generateRoomCode();

          const initialRoom = buildInitRoom("local_hub_host");
          await driver.set(`tvRooms/${chosenCode}`, initialRoom);
          this._disconnectCancels.push(
            driver.registerOnDisconnect(`tvRooms/${chosenCode}/meta`, { tvOnline: false })
          );

          this._roomCode = chosenCode;
          this._role = "tv";
          this._hubPartyHostActive = true;
          this._lastOnRoomUpdateCb = onRoomUpdate;

          this._attachPublicSubtreeListeners({
            code: chosenCode,
            initialRoom,
            onRoomUpdate,
            driver,
            transport: "local"
          });
          if (typeof onConnectionState === "function") {
            setTimeout(() => onConnectionState(true), 10);
          }

          return {
            roomCode: chosenCode,
            joinUrl: buildTvJoinUrl(chosenCode),
            shortJoinUrl: buildJoinUrl(chosenCode),
            tvUrl: buildTvDisplayUrl(chosenCode),
            room: initialRoom,
            transport: "local"
          };
        }
      );

      return result;
    }

    /* =========================================================
       1ج) ربط شاشة التلفزيون (?mode=tv&room=CODE) بغرفة قائمة بالفعل (Zero-Leak)
       ========================================================= */
    async attachTvRoom(rawRoomCode, { onRoomUpdate = null, onConnectionState = null } = {}) {
      const code = normalizeRoomCode(rawRoomCode);
      if (!isValidRoomCode(code)) {
        return { ok: false, reason: "invalid_code" };
      }

      const check = await this.checkRoomExists(code);
      if (!check.exists) {
        return { ok: false, reason: check.reason || "not_found" };
      }

      this.disconnect();
      const result = await this._withFallback(
        async ({ sdk, db }) => {
          const { ref, get, onValue } = sdk.dbMod;
          const [metaSnap, playersSnap, stateSnap, buzzerSnap, partyPubSnap] = await Promise.all([
            get(ref(db, `tvRooms/${code}/meta`)),
            get(ref(db, `tvRooms/${code}/players`)),
            get(ref(db, `tvRooms/${code}/state`)),
            get(ref(db, `tvRooms/${code}/buzzer`)),
            get(ref(db, `tvRooms/${code}/partyGame/public`))
          ]);
          const initialRoom = {
            meta: metaSnap.exists() ? metaSnap.val() : check.meta,
            players: playersSnap.exists() ? playersSnap.val() || {} : {},
            state: stateSnap.exists() ? stateSnap.val() : createInitialState(this.getServerNow()),
            buzzer: buzzerSnap.exists() ? buzzerSnap.val() : createEmptyBuzzer(null),
            reactions: {},
            partyGame: partyPubSnap.exists() && partyPubSnap.val() ? { public: partyPubSnap.val() } : null
          };

          this._roomCode = code;
          this._role = "tv";
          this._hubPartyHostActive = false;

          this._attachPublicSubtreeListeners({
            code,
            initialRoom,
            onRoomUpdate,
            sdk,
            db,
            transport: "firebase"
          });
          const unsubConn = onValue(ref(db, ".info/connected"), (snap) => {
            if (typeof onConnectionState === "function") onConnectionState(Boolean(snap.val()));
          });
          this._unsubs.push(unsubConn);

          return {
            ok: true,
            roomCode: code,
            joinUrl: buildTvJoinUrl(code),
            room: initialRoom,
            transport: "firebase"
          };
        },
        async (driver) => {
          const full = (await driver.get(`tvRooms/${code}`)) || {};
          const initialRoom = {
            meta: full.meta || check.meta,
            players: full.players || {},
            state: full.state || createInitialState(this.getServerNow()),
            buzzer: full.buzzer || createEmptyBuzzer(null),
            reactions: full.reactions || {},
            partyGame: full.partyGame && full.partyGame.public ? { public: full.partyGame.public } : null
          };

          this._roomCode = code;
          this._role = "tv";
          this._hubPartyHostActive = false;

          this._attachPublicSubtreeListeners({
            code,
            initialRoom,
            onRoomUpdate,
            driver,
            transport: "local"
          });
          if (typeof onConnectionState === "function") {
            setTimeout(() => onConnectionState(true), 10);
          }

          return {
            ok: true,
            roomCode: code,
            joinUrl: buildTvJoinUrl(code),
            room: initialRoom,
            transport: "local"
          };
        }
      );

      return result;
    }

    async kickRoomPlayer(playerId) {
      if (!this._roomCode || !this._isCurrentHost() || !playerId) return false;
      const pid = String(playerId).trim();
      if (!pid) return false;
      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.remove(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/players/${pid}`));
        },
        async (driver) => {
          await driver.remove(`tvRooms/${this._roomCode}/players/${pid}`);
        }
      );
      return true;
    }

    async endPartyGameToLobby() {
      if (!this._roomCode || !this._isCurrentHost()) return false;
      const now = this.getServerNow();
      this._clearHostPartySubs();
      this._hostPartyPrivate = null;
      this._hostPartyActions = {};
      await this._withFallback(
        async ({ sdk, db }) => {
          const updates = {};
          updates[`tvRooms/${this._roomCode}/meta/status`] = "lobby";
          updates[`tvRooms/${this._roomCode}/meta/updatedAt`] = now;
          updates[`tvRooms/${this._roomCode}/partyGame`] = null;
          updates[`tvRooms/${this._roomCode}/buzzer`] = createEmptyBuzzer(null);
          await sdk.dbMod.update(sdk.dbMod.ref(db), updates);
        },
        async (driver) => {
          await driver.update(`tvRooms/${this._roomCode}/meta`, { status: "lobby", updatedAt: now });
          await driver.set(`tvRooms/${this._roomCode}/partyGame`, null);
          await driver.set(`tvRooms/${this._roomCode}/buzzer`, createEmptyBuzzer(null));
        }
      );
      return true;
    }

    async setTvMutedFromTv(muted) {
      if (!this._roomCode) return;
      const flag = Boolean(muted);
      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.update(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/meta`), {
            tvMuted: flag,
            updatedAt: this.getServerNow()
          });
        },
        async (driver) => {
          await driver.update(`tvRooms/${this._roomCode}/meta`, {
            tvMuted: flag,
            updatedAt: this.getServerNow()
          });
        }
      );
    }

    async setNarratorMutedFromTv(muted) {
      if (!this._roomCode) return;
      const flag = Boolean(muted);
      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.update(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/meta`), {
            narratorMuted: flag,
            updatedAt: this.getServerNow()
          });
        },
        async (driver) => {
          await driver.update(`tvRooms/${this._roomCode}/meta`, {
            narratorMuted: flag,
            updatedAt: this.getServerNow()
          });
        }
      );
    }

    async setRoomTheme(rawTheme) {
      if (!this._roomCode) return false;
      if (this._role !== "tv" && !this._isCurrentHost()) return false;
      const clean =
        window.TaaleelahTheme && typeof window.TaaleelahTheme.normalize === "function"
          ? window.TaaleelahTheme.normalize(rawTheme)
          : rawTheme === "retro" || rawTheme === "majlis"
            ? rawTheme
            : "original";
      const now = this.getServerNow();
      try {
        await this._withFallback(
          async ({ sdk, db }) => {
            await sdk.dbMod.update(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/meta`), {
              theme: clean,
              updatedAt: now
            });
          },
          async (driver) => {
            await driver.update(`tvRooms/${this._roomCode}/meta`, {
              theme: clean,
              updatedAt: now
            });
          }
        );
        return true;
      } catch (_err) {
        return false;
      }
    }

    /* =========================================================
       2) انضمام لاعب / مقدّم من الجوال (?join=XXXX) + Auto-Reconnect
       ========================================================= */
    async checkRoomExists(rawCode) {
      const code = normalizeRoomCode(rawCode);
      if (!isValidRoomCode(code)) {
        return { exists: false, reason: "invalid_code" };
      }
      return this._withFallback(
        async ({ sdk, db }) => {
          const snap = await sdk.dbMod.get(sdk.dbMod.ref(db, `tvRooms/${code}/meta`));
          if (!snap.exists()) return { exists: false, reason: "not_found" };
          const meta = snap.val() || {};
          if (meta.status === "ended") return { exists: false, reason: "ended" };
          if (Number(meta.expiresAt) > 0 && this.getServerNow() > Number(meta.expiresAt)) {
            return { exists: false, reason: "expired" };
          }
          return { exists: true, code, meta };
        },
        async (driver) => {
          const meta = await driver.get(`tvRooms/${code}/meta`);
          if (!meta) return { exists: false, reason: "not_found" };
          if (meta.status === "ended") return { exists: false, reason: "ended" };
          if (Number(meta.expiresAt) > 0 && this.getServerNow() > Number(meta.expiresAt)) {
            return { exists: false, reason: "expired" };
          }
          return { exists: true, code, meta };
        }
      );
    }

    async joinRoom({
      roomCode,
      name,
      team = "A",
      role = "player",
      title = undefined,
      existingPlayerId = null,
      onRoomUpdate = null,
      onConnectionState = null
    }) {
      const code = normalizeRoomCode(roomCode);
      if (!isValidRoomCode(code)) {
        throw new Error("كود الغرفة يجب أن يكون 4 خانات صحيحة (أحرف وأرقام واضحة).");
      }
      const cleanName = String(name || "").trim().slice(0, 28);
      if (cleanName.length < 1) {
        throw new Error("يرجى كتابة اسمك قبل الانضمام.");
      }
      const cleanRole = role === "audience" ? "audience" : "player";
      // نحتفظ بـ team = "A" للجمهور لضمان التوافق التام مع قواعد Firebase الحالية والجديدة مع الاعتماد على role === "audience"
      const cleanTeam = cleanRole === "audience" ? "A" : team === "B" ? "B" : "A";
      const hasExplicitTitle = typeof title === "string";
      const explicitCleanTitle = hasExplicitTitle ? sanitizePlayerTitle(title) : "";

      this.disconnect();

      const check = await this.checkRoomExists(code);
      if (!check.exists) {
        if (check.reason === "ended" || check.reason === "expired") {
          throw new Error("انتهت هذه الغرفة — اطلب من شاشة التلفزيون توليد كود جديد.");
        }
        throw new Error("لم يتم العثور على غرفة نشطة بهذا الكود. تأكد من الكود الظاهر على شاشة التلفزيون.");
      }

      const playerId = existingPlayerId ? String(existingPlayerId) : generateId(cleanRole === "audience" ? "aud" : "p");
      const now = this.getServerNow();

      const joined = await this._withFallback(
        async ({ sdk, db, uid }) => {
          const { ref, get, set, update, onValue, onDisconnect, runTransaction, serverTimestamp } = sdk.dbMod;
          const roomRef = ref(db, `tvRooms/${code}`);
          const playerRef = ref(db, `tvRooms/${code}/players/${playerId}`);
          const metaRef = ref(db, `tvRooms/${code}/meta`);

          const existingSnap = await get(playerRef);
          let prevPlayer = existingSnap.exists() ? existingSnap.val() : null;
          // إذا تغيّر auth.uid المجهول عن مالك السجل القديم (مثلاً وضع التصفح الخاص)، نُنشئ playerId جديداً لتجنب PERMISSION_DENIED
          let activePlayerId = playerId;
          let activePlayerRef = playerRef;
          if (prevPlayer && prevPlayer.uid && uid && prevPlayer.uid !== uid) {
            activePlayerId = generateId(cleanRole === "audience" ? "aud" : "p");
            activePlayerRef = ref(db, `tvRooms/${code}/players/${activePlayerId}`);
            prevPlayer = null;
          }
          const prevStats = (prevPlayer && prevPlayer.stats) || {
            buzzWins: 0,
            correctAnswers: 0,
            fastestReactionMs: null,
            reactionsCount: 0
          };

          // تسجيل اللاعب أو المشاهد (الجمهور لا يحصل على دور المُقدّم)
          const resolvedTitle = hasExplicitTitle
            ? explicitCleanTitle
            : sanitizePlayerTitle((prevPlayer && prevPlayer.title) || "");
          const playerRecord = {
            id: activePlayerId,
            uid: uid || activePlayerId,
            name: cleanName,
            title: resolvedTitle,
            team: cleanTeam,
            role: cleanRole,
            isHost: cleanRole === "audience" ? false : Boolean(prevPlayer && prevPlayer.isHost),
            online: true,
            joinedAt: (prevPlayer && Number(prevPlayer.joinedAt)) || now,
            lastSeen: now,
            lastReactionAt: (prevPlayer && Number(prevPlayer.lastReactionAt)) || 0,
            stats: prevStats
          };
          await set(activePlayerRef, playerRecord);

          // تفعيل onDisconnect لتحديث online: false تلقائياً عند انقطاع الاتصال
          const attachPresence = async () => {
            try {
              const disc = onDisconnect(activePlayerRef);
              await disc.update({
                online: false,
                lastSeen: serverTimestamp()
              });
              this._disconnectCancels.push(() => {
                try {
                  disc.cancel();
                } catch (_e) {}
              });
            } catch (_e) {}
          };
          await attachPresence();

          // محاولة استلام دور المُقدّم ذرياً للاعبين فقط (وليس الجمهور)
          let isHostNow = false;
          if (cleanRole !== "audience") {
            const playersSnap = await get(ref(db, `tvRooms/${code}/players`));
            const playersMap = playersSnap.val() || {};
            const txRes = await runTransaction(metaRef, (meta) => {
              if (!meta) return meta;
              const curHostId = meta.hostId || null;
              if (meta.hubHostMode && curHostId && meta.tvOnline !== false) {
                return; // abort: room hosted directly from main hub screen
              }
              const curHostObj = curHostId ? playersMap[curHostId] : null;
              const hostMissingOrOffline =
                !curHostId || !curHostObj || curHostObj.online === false || curHostObj.role === "audience";
              if (curHostId === activePlayerId || hostMissingOrOffline) {
                meta.hostId = activePlayerId;
                meta.hostUid = uid || activePlayerId;
                meta.updatedAt = this.getServerNow();
                return meta;
              }
              return; // abort: host already active
            });

            const finalMeta = txRes && txRes.snapshot ? txRes.snapshot.val() : null;
            isHostNow = Boolean(finalMeta && finalMeta.hostId === activePlayerId);
            if (isHostNow !== playerRecord.isHost) {
              await update(activePlayerRef, { isHost: isHostNow, online: true, lastSeen: this.getServerNow() });
            }
          }

          this._roomCode = code;
          this._role = "player";
          this._playerRole = cleanRole;
          this._playerId = activePlayerId;
          this._lastOnRoomUpdateCb = onRoomUpdate;
          this.savePlayerSession({
            roomCode: code,
            playerId: activePlayerId,
            name: cleanName,
            team: cleanTeam,
            role: cleanRole,
            title: resolvedTitle
          });

          this._attachPublicSubtreeListeners({
            code,
            onRoomUpdate,
            sdk,
            db,
            transport: "firebase",
            playerId: activePlayerId
          });

          const unsubConn = onValue(ref(db, ".info/connected"), (snap) => {
            const isConn = Boolean(snap.val());
            if (isConn) {
              attachPresence();
              update(activePlayerRef, { online: true, lastSeen: this.getServerNow() }).catch(() => {});
            }
            if (typeof onConnectionState === "function") onConnectionState(isConn);
          });

          this._heartbeatTimer = setInterval(() => {
            update(activePlayerRef, { online: true, lastSeen: this.getServerNow() }).catch(() => {});
          }, 20000);

          this._unsubs.push(unsubConn);
          return {
            roomCode: code,
            playerId: activePlayerId,
            name: cleanName,
            title: resolvedTitle,
            team: cleanTeam,
            role: cleanRole,
            isHost: isHostNow,
            transport: "firebase"
          };
        },
        async (driver) => {
          const prevPlayer = await driver.get(`tvRooms/${code}/players/${playerId}`);
          const prevStats = (prevPlayer && prevPlayer.stats) || {
            buzzWins: 0,
            correctAnswers: 0,
            fastestReactionMs: null,
            reactionsCount: 0
          };
          const resolvedTitle = hasExplicitTitle
            ? explicitCleanTitle
            : sanitizePlayerTitle((prevPlayer && prevPlayer.title) || "");
          const playerRecord = {
            id: playerId,
            uid: playerId,
            name: cleanName,
            title: resolvedTitle,
            team: cleanTeam,
            role: cleanRole,
            isHost: cleanRole === "audience" ? false : Boolean(prevPlayer && prevPlayer.isHost),
            online: true,
            joinedAt: (prevPlayer && Number(prevPlayer.joinedAt)) || now,
            lastSeen: now,
            lastReactionAt: (prevPlayer && Number(prevPlayer.lastReactionAt)) || 0,
            stats: prevStats
          };
          await driver.set(`tvRooms/${code}/players/${playerId}`, playerRecord);
          this._disconnectCancels.push(
            driver.registerOnDisconnect(`tvRooms/${code}/players/${playerId}`, {
              online: false,
              lastSeen: Date.now()
            })
          );

          let isHostNow = false;
          if (cleanRole !== "audience") {
            const playersMap = (await driver.get(`tvRooms/${code}/players`)) || {};
            const txRes = await driver.transaction(`tvRooms/${code}/meta`, (meta) => {
              if (!meta) return meta;
              const curHostId = meta.hostId || null;
              if (meta.hubHostMode && curHostId && meta.tvOnline !== false) {
                return; // abort: room hosted directly from main hub screen
              }
              const curHostObj = curHostId ? playersMap[curHostId] : null;
              const hostMissingOrOffline =
                !curHostId || !curHostObj || curHostObj.online === false || curHostObj.role === "audience";
              if (curHostId === playerId || hostMissingOrOffline) {
                meta.hostId = playerId;
                meta.hostUid = playerId;
                meta.updatedAt = this.getServerNow();
                return meta;
              }
              return undefined;
            });

            const finalMeta = txRes.value || (await driver.get(`tvRooms/${code}/meta`));
            isHostNow = Boolean(finalMeta && finalMeta.hostId === playerId);
            if (isHostNow !== playerRecord.isHost) {
              await driver.update(`tvRooms/${code}/players/${playerId}`, { isHost: isHostNow });
            }
          }

          this._roomCode = code;
          this._role = "player";
          this._playerRole = cleanRole;
          this._playerId = playerId;
          this.savePlayerSession({
            roomCode: code,
            playerId,
            name: cleanName,
            team: cleanTeam,
            role: cleanRole,
            title: resolvedTitle
          });

          this._attachPublicSubtreeListeners({
            code,
            onRoomUpdate,
            driver,
            transport: "local",
            playerId
          });
          if (typeof onConnectionState === "function") {
            setTimeout(() => onConnectionState(true), 10);
          }

          this._heartbeatTimer = setInterval(() => {
            driver.update(`tvRooms/${code}/players/${playerId}`, { online: true, lastSeen: Date.now() }).catch(() => {});
          }, 20000);

          return {
            roomCode: code,
            playerId,
            name: cleanName,
            title: resolvedTitle,
            team: cleanTeam,
            role: cleanRole,
            isHost: isHostNow,
            transport: "local"
          };
        }
      );

      return joined;
    }

    /**
     * مراقبة غياب المُقدّم: إذا غادر المُقدّم أو أصبح غير متصل لأكثر من 6 ثوانٍ،
     * يتم ترقية أقدم لاعب متصل تلقائياً لاستلام الريموت دون توقف الجلسة.
     */
    _checkAutoHostPromotion(room) {
      if (!room || !room.meta || room.meta.status === "ended") return;
      if (room.meta.hubHostMode && room.meta.hostId && room.meta.tvOnline !== false) return;
      const playersObj = room.players && typeof room.players === "object" ? room.players : {};
      const onlinePlayers = Object.keys(playersObj)
        .map((id) => ({ id, ...playersObj[id] }))
        .filter((p) => p && p.online !== false && p.role !== "audience" && p.name)
        .sort((a, b) => (Number(a.joinedAt) || 0) - (Number(b.joinedAt) || 0));

      if (onlinePlayers.length === 0) return;

      const curHostId = room.meta.hostId;
      const curHost = curHostId ? playersObj[curHostId] : null;
      const hostIsOnline = Boolean(curHost && curHost.online !== false && curHost.role !== "audience");

      if (hostIsOnline) {
        if (this._hostFailoverTimer) {
          clearTimeout(this._hostFailoverTimer);
          this._hostFailoverTimer = null;
        }
        return;
      }

      // في حال انقطاع المقدّم، نمنح مهلة 6 ثوانٍ لعودته التلقائية (Auto-Reconnect) قبل الترقية
      const candidate = onlinePlayers[0];
      const shouldAct =
        this._role === "tv" || (this._role === "player" && candidate && candidate.id === this._playerId);
      if (!shouldAct || this._hostFailoverTimer) return;

      const delayMs = curHostId ? 6000 : 300;
      this._hostFailoverTimer = setTimeout(() => {
        this._hostFailoverTimer = null;
        const latest = this._lastRoomData;
        if (!latest || !latest.meta || latest.meta.status === "ended") return;
        const pMap = latest.players || {};
        const hId = latest.meta.hostId;
        if (hId && pMap[hId] && pMap[hId].online !== false) return;
        const nextOnline = Object.keys(pMap)
          .map((id) => ({ id, ...pMap[id] }))
          .filter((p) => p && p.online !== false && p.role !== "audience" && p.name)
          .sort((a, b) => (Number(a.joinedAt) || 0) - (Number(b.joinedAt) || 0))[0];
        if (!nextOnline) return;
        this.transferHost(nextOnline.id, { forceFailover: true }).catch(() => {});
      }, delayMs);
    }

    async transferHost(targetPlayerId, { forceFailover = false } = {}) {
      if (!this._roomCode || !targetPlayerId) return false;
      const room = this._lastRoomData;
      const players = (room && room.players) || {};
      const target = players[targetPlayerId];
      if (!target || target.role === "audience") return false;

      const prevHostId = room && room.meta ? room.meta.hostId : null;
      if (!forceFailover && this._role === "player" && prevHostId && prevHostId !== this._playerId) {
        return false;
      }

      const now = this.getServerNow();
      await this._withFallback(
        async ({ sdk, db }) => {
          const updates = {};
          updates[`tvRooms/${this._roomCode}/meta/hostId`] = targetPlayerId;
          updates[`tvRooms/${this._roomCode}/meta/hostUid`] = target.uid || targetPlayerId;
          updates[`tvRooms/${this._roomCode}/meta/updatedAt`] = now;
          updates[`tvRooms/${this._roomCode}/players/${targetPlayerId}/isHost`] = true;
          if (prevHostId && prevHostId !== targetPlayerId && players[prevHostId]) {
            updates[`tvRooms/${this._roomCode}/players/${prevHostId}/isHost`] = false;
          }
          await sdk.dbMod.update(sdk.dbMod.ref(db), updates);
        },
        async (driver) => {
          await driver.update(`tvRooms/${this._roomCode}/meta`, {
            hostId: targetPlayerId,
            hostUid: target.uid || targetPlayerId,
            updatedAt: now
          });
          await driver.update(`tvRooms/${this._roomCode}/players/${targetPlayerId}`, { isHost: true });
          if (prevHostId && prevHostId !== targetPlayerId && players[prevHostId]) {
            await driver.update(`tvRooms/${this._roomCode}/players/${prevHostId}`, { isHost: false });
          }
        }
      );
      return true;
    }

    async updatePlayerTitle(title = "") {
      if (!this._roomCode || !this._playerId) {
        return { ok: false, title: "" };
      }
      const cleanTitle = sanitizePlayerTitle(title);
      const now = this.getServerNow();
      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.update(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/players/${this._playerId}`), {
            title: cleanTitle,
            lastSeen: now
          });
        },
        async (driver) => {
          await driver.update(`tvRooms/${this._roomCode}/players/${this._playerId}`, {
            title: cleanTitle,
            lastSeen: Date.now()
          });
        }
      );
      const saved = this.loadPlayerSession();
      if (saved && saved.roomCode === this._roomCode && saved.playerId === this._playerId) {
        this.savePlayerSession({ ...saved, title: cleanTitle });
      }
      return { ok: true, title: cleanTitle };
    }

    async leaveRoom() {
      const code = this._roomCode;
      const pid = this._playerId;
      const room = this._lastRoomData;
      if (code && pid) {
        try {
          const players = (room && room.players) || {};
          const wasHost = Boolean(room && room.meta && room.meta.hostId === pid);
          const nextOnline = Object.keys(players)
            .filter((id) => id !== pid && players[id] && players[id].online !== false && players[id].role !== "audience")
            .sort((a, b) => (Number(players[a].joinedAt) || 0) - (Number(players[b].joinedAt) || 0))[0];

          await this._withFallback(
            async ({ sdk, db }) => {
              const updates = {};
              updates[`tvRooms/${code}/players/${pid}/online`] = false;
              updates[`tvRooms/${code}/players/${pid}/isHost`] = false;
              updates[`tvRooms/${code}/players/${pid}/lastSeen`] = this.getServerNow();
              if (wasHost) {
                if (nextOnline) {
                  updates[`tvRooms/${code}/meta/hostId`] = nextOnline;
                  updates[`tvRooms/${code}/meta/hostUid`] = players[nextOnline].uid || nextOnline;
                  updates[`tvRooms/${code}/players/${nextOnline}/isHost`] = true;
                } else {
                  updates[`tvRooms/${code}/meta/hostId`] = null;
                  updates[`tvRooms/${code}/meta/hostUid`] = null;
                }
              }
              await sdk.dbMod.update(sdk.dbMod.ref(db), updates);
            },
            async (driver) => {
              await driver.update(`tvRooms/${code}/players/${pid}`, {
                online: false,
                isHost: false,
                lastSeen: Date.now()
              });
              if (wasHost) {
                if (nextOnline) {
                  await driver.update(`tvRooms/${code}/meta`, {
                    hostId: nextOnline,
                    hostUid: players[nextOnline].uid || nextOnline
                  });
                  await driver.update(`tvRooms/${code}/players/${nextOnline}`, { isHost: true });
                } else {
                  await driver.update(`tvRooms/${code}/meta`, { hostId: null, hostUid: null });
                }
              }
            }
          );
        } catch (_err) {}
      }
      this.clearPlayerSession();
      this.disconnect();
    }

    /* =========================================================
       3) أوامر ريموت المُقدّم الذكي (Host Controller Commands)
       ========================================================= */
    _isCurrentHost() {
      if (this._role === "tv") return true;
      const room = this._lastRoomData;
      return Boolean(room && room.meta && room.meta.hostId && room.meta.hostId === this._playerId);
    }

    async _recordHostCommand(type, payload = {}) {
      if (!this._roomCode || !this._isCurrentHost()) return;
      const cmdId = generateId("cmd");
      const cmdObj = {
        type: String(type),
        payload,
        hostId: this._playerId || "tv",
        ts: this.getServerNow()
      };
      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.set(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/commands/${cmdId}`), cmdObj);
        },
        async (driver) => {
          await driver.set(`tvRooms/${this._roomCode}/commands/${cmdId}`, cmdObj);
        }
      );
    }

    async startGame({
      gameId = "trivia",
      categoryId = "all",
      selectedSubcategoryIds = [],
      durationSec = null,
      teamNames = null
    } = {}) {
      if (!this._roomCode || !this._isCurrentHost()) return false;
      await ensureFullCategoryBankLoaded();

      const gameMeta = TV_ROOM_GAMES.find((g) => g.id === gameId) || TV_ROOM_GAMES[0];
      const cleanSubIds = Array.isArray(selectedSubcategoryIds)
        ? Array.from(new Set(selectedSubcategoryIds.map((x) => String(x || "").trim()).filter(Boolean)))
        : [];
      const now = this.getServerNow();
      const dur = Math.max(5, Math.min(180, Number(durationSec) || gameMeta.defaultTimerSec || 30));
      const prevState = (this._lastRoomData && this._lastRoomData.state) || createInitialState(now);
      const resolvedTeamNames = {
        A:
          (teamNames && teamNames.A && String(teamNames.A).trim().slice(0, 24)) ||
          (prevState.teamNames && prevState.teamNames.A) ||
          "الفريق الأول",
        B:
          (teamNames && teamNames.B && String(teamNames.B).trim().slice(0, 24)) ||
          (prevState.teamNames && prevState.teamNames.B) ||
          "الفريق الثاني"
      };

      // لوحة التحدي الثقافي الكاملة (حتى 6 فئات × 6 أزرار: 200/200، 400/400، 600/600 = 36 سؤالاً حقيقياً)
      if (gameMeta.id === "trivia") {
        const allCats = getAvailableCategories();
        const subSet = new Set(cleanSubIds.slice(0, 6));
        let chosenCats = [];
        if (subSet.size > 0) {
          cleanSubIds.slice(0, 6).forEach((cid) => {
            const found = allCats.find((c) => c.id === cid);
            if (found) chosenCats.push(found);
          });
        }
        if (chosenCats.length === 0) {
          chosenCats = pickDiverseCategories(allCats, categoryId, 6);
        }

        // التأكد من تحميل الملف الكامل لكل فئة مختارة من data/seen-jeem/categories/<id>.json
        const hydratedCats = await Promise.all(
          chosenCats.map(async (cat) => {
            const fullCat = await loadFullCategoryQuestions(cat.id);
            if (fullCat && Array.isArray(fullCat.questions) && fullCat.questions.length > 0) {
              return {
                ...cat,
                questions: fullCat.questions
              };
            }
            return cat;
          })
        );

        this._boardQuestionLookup = new Map();
        const columns = hydratedCats.map((cat, colIdx) => {
          const pickedSix = selectSixQuestionsForCategory(cat);
          const tiles = pickedSix.map((item) => {
            const q = item.question;
            const qId = String((q && q.id) || `${cat.id}_${colIdx}_${item.tileIdx}`);
            if (q) {
              this._boardQuestionLookup.set(`${cat.id}::${qId}`, { ...q, id: qId, categoryId: cat.id });
            }
            return {
              tileId: `c${colIdx}_t${item.tileIdx}`,
              colIdx,
              tileIdx: item.tileIdx,
              row: item.row,
              slot: item.slot,
              points: item.points,
              categoryId: cat.id,
              questionId: qId,
              used: false
            };
          });
          return {
            colIdx,
            categoryId: cat.id,
            categoryName: cat.name,
            categoryIcon: cat.icon || "🎯",
            color: cat.color || "#38bdf8",
            coverUrl: cat.coverUrl || resolveSafeCategoryCoverUrl(cat),
            tiles
          };
        });

        const totalTiles = columns.reduce((acc, col) => acc + col.tiles.length, 0);
        const board = {
          view: "board",
          totalTiles,
          remainingTiles: totalTiles,
          activeTeam: 1,
          lifelines: {
            team1: { double2x: true, swapQuestion: true },
            team2: { double2x: true, swapQuestion: true }
          },
          doubleActiveForCurrent: false,
          activeTile: null,
          columns
        };

        const nextState = {
          activeGame: "trivia",
          activeGameName: gameMeta.name,
          categoryId: "board",
          selectedMainCategoryId: categoryId || "all",
          selectedSubcategoryIds: hydratedCats.map((c) => c.id),
          categoryName: "لوحة التحدي الثقافي",
          categoryIcon: "🎯",
          roundId: null,
          questionIndex: 0,
          totalQuestions: totalTiles,
          questionId: null,
          questionText: "",
          questionPoints: 200,
          baseQuestionPoints: 200,
          doubleActive: false,
          hintText: "",
          answerText: "",
          explanationText: "",
          showHint: false,
          showAnswer: false,
          memoryPhase: null,
          memoryPreviewDurationSec: null,
          memoryPreviewEndsAtServer: null,
          visualType: "normal",
          questionImage: "",
          answerImage: "",
          images: null,
          videoType: null,
          videoUrl: null,
          videoId: null,
          videoMode: null,
          startTime: null,
          endTime: null,
          revealEndTime: null,
          clues: null,
          board,
          teamNames: resolvedTeamNames,
          teamScores: { A: 0, B: 0 },
          lastAward: null,
          sessionStats: {
            totalQuestionsPlayed: 0,
            totalReactions: Number(prevState.sessionStats && prevState.sessionStats.totalReactions) || 0,
            fastestBuzz: null
          },
          timer: {
            status: "idle",
            durationSec: dur,
            remainingSec: dur,
            endsAtServer: null
          },
          sfx: { type: "reveal", ts: now },
          updatedAt: now
        };

        const emptyBuzzer = createEmptyBuzzer(null);
        await this._withFallback(
          async ({ sdk, db }) => {
            await sdk.dbMod.update(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}`), {
              "meta/status": "playing",
              "meta/updatedAt": now,
              state: nextState,
              buzzer: emptyBuzzer,
              partyGame: null
            });
          },
          async (driver) => {
            await driver.update(`tvRooms/${this._roomCode}/meta`, { status: "playing", updatedAt: now });
            await driver.set(`tvRooms/${this._roomCode}/state`, nextState);
            await driver.set(`tvRooms/${this._roomCode}/buzzer`, emptyBuzzer);
            await driver.set(`tvRooms/${this._roomCode}/partyGame`, null);
          }
        );

        this._recordHostCommand("START_GAME", {
          gameId: "trivia",
          boardCategories: hydratedCats.map((c) => c.id),
          totalTiles
        }).catch(() => {});
        return true;
      }

      const deck = buildQuestionDeck(gameMeta.id, categoryId, cleanSubIds);
      this._deck = deck;

      const firstQ = deck[0];
      const roundId = generateId("r");
      const firstQFields = extractQuestionStateFields(
        firstQ,
        {
          categoryId: firstQ.categoryId || categoryId || "all",
          categoryName: firstQ.categoryName || "كل الفئات",
          categoryIcon: firstQ.categoryIcon || gameMeta.icon
        },
        { effectivePoints: firstQ.points }
      );

      const firstQMem = buildMemoryPreviewStateFields(firstQFields, now);
      const nextState = {
        ...firstQFields,
        ...firstQMem,
        activeGame: gameMeta.id,
        activeGameName: gameMeta.name,
        selectedMainCategoryId: categoryId || "all",
        selectedSubcategoryIds: cleanSubIds,
        roundId,
        questionIndex: 0,
        totalQuestions: deck.length,
        showHint: false,
        showAnswer: false,
        board: null,
        teamNames: resolvedTeamNames,
        teamScores: { A: 0, B: 0 },
        lastAward: null,
        sessionStats: {
          totalQuestionsPlayed: 1,
          totalReactions: Number(prevState.sessionStats && prevState.sessionStats.totalReactions) || 0,
          fastestBuzz: null
        },
        timer: buildInitialTimerForQuestion(firstQFields, dur, now),
        sfx: { type: "reveal", ts: now },
        updatedAt: now
      };

      const isFirstMemPreview = firstQMem.memoryPhase === "viewing";
      const nextBuzzer = {
        ...createEmptyBuzzer(roundId),
        open: isFirstMemPreview ? false : Boolean(gameMeta.autoOpenBuzzer),
        openedAtServer: !isFirstMemPreview && gameMeta.autoOpenBuzzer ? now : null
      };

      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.update(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}`), {
            "meta/status": "playing",
            "meta/updatedAt": now,
            state: nextState,
            buzzer: nextBuzzer,
            partyGame: null
          });
        },
        async (driver) => {
          await driver.update(`tvRooms/${this._roomCode}/meta`, { status: "playing", updatedAt: now });
          await driver.set(`tvRooms/${this._roomCode}/state`, nextState);
          await driver.set(`tvRooms/${this._roomCode}/buzzer`, nextBuzzer);
          await driver.set(`tvRooms/${this._roomCode}/partyGame`, null);
        }
      );

      if (isFirstMemPreview) {
        this._scheduleMemoryPreviewAutoFinish(roundId, firstQMem.memoryPreviewEndsAtServer);
      } else {
        this._clearMemoryPreviewTimer();
      }

      this._recordHostCommand("START_GAME", { gameId: gameMeta.id, categoryId }).catch(() => {});
      return true;
    }

    async _resolveBoardQuestionObject(categoryId, questionId, fallbackPoints = 200) {
      const key = `${categoryId}::${questionId}`;
      if (this._boardQuestionLookup.has(key)) {
        return this._boardQuestionLookup.get(key);
      }
      const fullCat = await loadFullCategoryQuestions(categoryId);
      const qs = (fullCat && Array.isArray(fullCat.questions) ? fullCat.questions : []).filter((q) =>
        isPlayableVisualQuestion(q)
      );
      const exact = qs.find((q) => q && String(q.id) === String(questionId));
      if (exact) {
        this._boardQuestionLookup.set(key, exact);
        return exact;
      }
      const samePts = qs.find((q) => q && Number(q.points) === Number(fallbackPoints));
      if (samePts) {
        this._boardQuestionLookup.set(key, samePts);
        return samePts;
      }
      if (qs.length > 0) {
        this._boardQuestionLookup.set(key, qs[0]);
        return qs[0];
      }
      return {
        id: questionId || generateId("q"),
        points: fallbackPoints,
        question: "سؤال ثقافي مميز من هذه الفئة",
        answer: "الإجابة غير متوفرة",
        hint: ""
      };
    }

    /**
     * اختيار خانة محددة من لوحة التحدي الثقافي (6×6) وفتح سؤالها الحقيقي على التلفزيون والريموت
     */
    async selectBoardTile(colIdx, tileIdx) {
      if (!this._roomCode || !this._isCurrentHost() || !this._lastRoomData) return false;
      const curState = this._lastRoomData.state || {};
      const curBoard = curState.board;
      if (!curBoard || !Array.isArray(curBoard.columns)) return false;

      const cIdx = Number(colIdx);
      const tIdx = Number(tileIdx);
      const col = curBoard.columns[cIdx];
      if (!col || !Array.isArray(col.tiles)) return false;
      const tile = col.tiles[tIdx];
      if (!tile || tile.used) return false;

      const qObj = await this._resolveBoardQuestionObject(col.categoryId, tile.questionId, tile.points);
      const now = this.getServerNow();
      const dur = Math.max(5, Math.min(180, Number(curState.timer && curState.timer.durationSec) || 30));
      const roundId = generateId("br");
      const doubleArmed = Boolean(curBoard.doubleActiveForCurrent);
      const basePts = [200, 400, 600].includes(Number(tile.points)) ? Number(tile.points) : 200;
      const effectivePts = doubleArmed ? basePts * 2 : basePts;

      const qFields = extractQuestionStateFields(
        { ...qObj, points: basePts },
        {
          categoryId: col.categoryId,
          categoryName: col.categoryName,
          categoryIcon: col.categoryIcon
        },
        { effectivePoints: effectivePts, doubleActive: doubleArmed }
      );

      const nextBoard = deepClone(curBoard);
      nextBoard.view = "question";
      nextBoard.activeTile = {
        colIdx: cIdx,
        tileIdx: tIdx,
        tileId: tile.tileId || `c${cIdx}_t${tIdx}`,
        categoryId: col.categoryId,
        categoryName: col.categoryName,
        categoryIcon: col.categoryIcon || "🎯",
        points: basePts,
        questionId: qFields.questionId
      };

      const memFields = buildMemoryPreviewStateFields(qFields, now);
      const isMemPreview = memFields.memoryPhase === "viewing";
      const nextState = {
        ...curState,
        ...qFields,
        ...memFields,
        roundId,
        showHint: false,
        showAnswer: false,
        board: nextBoard,
        timer: buildInitialTimerForQuestion(qFields, dur, now),
        sfx: { type: "reveal", ts: now },
        updatedAt: now
      };

      const nextBuzzer = {
        ...createEmptyBuzzer(roundId),
        open: !isMemPreview,
        openedAtServer: isMemPreview ? null : now
      };

      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.update(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}`), {
            "meta/status": "playing",
            "meta/updatedAt": now,
            state: nextState,
            buzzer: nextBuzzer
          });
        },
        async (driver) => {
          await driver.update(`tvRooms/${this._roomCode}/meta`, { status: "playing", updatedAt: now });
          await driver.set(`tvRooms/${this._roomCode}/state`, nextState);
          await driver.set(`tvRooms/${this._roomCode}/buzzer`, nextBuzzer);
        }
      );

      if (isMemPreview) {
        this._scheduleMemoryPreviewAutoFinish(roundId, memFields.memoryPreviewEndsAtServer);
      } else {
        this._clearMemoryPreviewTimer();
      }

      this._recordHostCommand("SELECT_BOARD_TILE", { colIdx: cIdx, tileIdx: tIdx, categoryId: col.categoryId, points: basePts }).catch(() => {});
      return true;
    }

    /**
     * تفعيل وسيلة المساعدة «مضاعفة النقاط 2x» للفريق صاحب الدور
     */
    async activateBoardDouble2x() {
      if (!this._roomCode || !this._isCurrentHost() || !this._lastRoomData) return false;
      const curState = this._lastRoomData.state || {};
      const curBoard = curState.board;
      if (!curBoard || !curBoard.lifelines) return false;

      const teamKey = Number(curBoard.activeTeam) === 2 ? "team2" : "team1";
      const teamLife = curBoard.lifelines[teamKey] || {};
      if (teamLife.double2x === false || curBoard.doubleActiveForCurrent) return false;

      const now = this.getServerNow();
      const nextBoard = deepClone(curBoard);
      nextBoard.lifelines[teamKey].double2x = false;
      nextBoard.doubleActiveForCurrent = true;

      const basePts = Number(curState.baseQuestionPoints || (nextBoard.activeTile && nextBoard.activeTile.points) || curState.questionPoints) || 200;
      const patch = {
        board: nextBoard,
        doubleActive: true,
        sfx: { type: "reveal", ts: now },
        updatedAt: now
      };
      if (nextBoard.view === "question") {
        patch.baseQuestionPoints = basePts;
        patch.questionPoints = basePts * 2;
      }

      await this._updateStatePatch(patch);
      this._recordHostCommand("BOARD_DOUBLE_2X", { activeTeam: nextBoard.activeTeam }).catch(() => {});
      return true;
    }

    /**
     * تفعيل وسيلة المساعدة «تبديل السؤال» بسؤال حقيقي آخر غير مستخدم من نفس الفئة الفرعية
     */
    async swapBoardQuestion() {
      if (!this._roomCode || !this._isCurrentHost() || !this._lastRoomData) return false;
      const curState = this._lastRoomData.state || {};
      const curBoard = curState.board;
      if (!curBoard || curBoard.view !== "question" || !curBoard.activeTile) return false;

      const teamKey = Number(curBoard.activeTeam) === 2 ? "team2" : "team1";
      const teamLife = (curBoard.lifelines && curBoard.lifelines[teamKey]) || {};
      if (teamLife.swapQuestion === false) return false;

      const active = curBoard.activeTile;
      const col = curBoard.columns && curBoard.columns[active.colIdx];
      if (!col) return false;

      const fullCat = await loadFullCategoryQuestions(col.categoryId);
      const allQs = (fullCat && Array.isArray(fullCat.questions) ? fullCat.questions : []).filter(
        (q) => isPlayableVisualQuestion(q)
      );
      if (allQs.length === 0) return false;

      const usedQIds = new Set();
      (col.tiles || []).forEach((t) => {
        if (t && t.questionId) usedQIds.add(String(t.questionId));
      });
      if (curState.questionId) usedQIds.add(String(curState.questionId));

      const unusedSamePts = shuffleArray(
        allQs.filter((q) => !usedQIds.has(String(q.id)) && Number(q.points) === Number(active.points))
      );
      const unusedAny = shuffleArray(allQs.filter((q) => !usedQIds.has(String(q.id))));
      const replacement = unusedSamePts[0] || unusedAny[0] || allQs.find((q) => String(q.id) !== String(curState.questionId)) || allQs[0];
      if (!replacement) return false;

      this._boardQuestionLookup.set(`${col.categoryId}::${replacement.id}`, replacement);

      const now = this.getServerNow();
      const dur = Math.max(5, Math.min(180, Number(curState.timer && curState.timer.durationSec) || 30));
      const roundId = generateId("br");
      const basePts = [200, 400, 600].includes(Number(active.points)) ? Number(active.points) : 200;
      const doubleArmed = Boolean(curBoard.doubleActiveForCurrent);
      const effectivePts = doubleArmed ? basePts * 2 : basePts;

      const qFields = extractQuestionStateFields(
        { ...replacement, points: basePts },
        {
          categoryId: col.categoryId,
          categoryName: col.categoryName,
          categoryIcon: col.categoryIcon
        },
        { effectivePoints: effectivePts, doubleActive: doubleArmed }
      );

      const nextBoard = deepClone(curBoard);
      nextBoard.lifelines[teamKey].swapQuestion = false;
      nextBoard.activeTile.questionId = qFields.questionId;
      if (nextBoard.columns[active.colIdx] && nextBoard.columns[active.colIdx].tiles[active.tileIdx]) {
        nextBoard.columns[active.colIdx].tiles[active.tileIdx].questionId = qFields.questionId;
      }

      const swapMemFields = buildMemoryPreviewStateFields(qFields, now);
      const isSwapMemPreview = swapMemFields.memoryPhase === "viewing";
      const nextState = {
        ...curState,
        ...qFields,
        ...swapMemFields,
        roundId,
        showHint: false,
        showAnswer: false,
        board: nextBoard,
        timer: buildInitialTimerForQuestion(qFields, dur, now),
        sfx: { type: "reveal", ts: now },
        updatedAt: now
      };

      const nextBuzzer = {
        ...createEmptyBuzzer(roundId),
        open: !isSwapMemPreview,
        openedAtServer: isSwapMemPreview ? null : now
      };

      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.update(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}`), {
            state: nextState,
            buzzer: nextBuzzer
          });
        },
        async (driver) => {
          await driver.set(`tvRooms/${this._roomCode}/state`, nextState);
          await driver.set(`tvRooms/${this._roomCode}/buzzer`, nextBuzzer);
        }
      );

      if (isSwapMemPreview) {
        this._scheduleMemoryPreviewAutoFinish(roundId, swapMemFields.memoryPreviewEndsAtServer);
      } else {
        this._clearMemoryPreviewTimer();
      }

      this._recordHostCommand("BOARD_SWAP_QUESTION", { categoryId: col.categoryId, newQuestionId: qFields.questionId }).catch(() => {});
      return true;
    }

    /**
     * إنهاء سؤال اللوحة الحالي (احتساب للفريق الأول / الثاني / لا أحد)، تعليم الخانة كمُستخدمة، تبديل الدور والعودة للوحة
     */
    async completeBoardQuestion({
      awardTeam = "none",
      pointsOverride = null,
      winnerName = null,
      extraSessionStats = null
    } = {}) {
      if (!this._roomCode || !this._isCurrentHost() || !this._lastRoomData) return false;
      const curState = this._lastRoomData.state || {};
      const curBoard = curState.board;
      if (!curBoard || !Array.isArray(curBoard.columns)) return false;

      const now = this.getServerNow();
      const nextBoard = deepClone(curBoard);
      const active = nextBoard.activeTile;
      if (active && nextBoard.columns[active.colIdx] && nextBoard.columns[active.colIdx].tiles[active.tileIdx]) {
        nextBoard.columns[active.colIdx].tiles[active.tileIdx].used = true;
      }

      let remaining = 0;
      let total = 0;
      nextBoard.columns.forEach((col) => {
        (col.tiles || []).forEach((t) => {
          total += 1;
          if (t && !t.used) remaining += 1;
        });
      });

      nextBoard.totalTiles = total;
      nextBoard.remainingTiles = remaining;
      nextBoard.view = "board";
      nextBoard.activeTile = null;
      nextBoard.doubleActiveForCurrent = false;
      nextBoard.activeTeam = Number(curBoard.activeTeam) === 1 ? 2 : 1;

      const curScores = curState.teamScores || { A: 0, B: 0 };
      const pts = Number(pointsOverride) || Number(curState.questionPoints) || 200;
      const cleanAward = awardTeam === "A" || awardTeam === "B" ? awardTeam : "none";
      const nextScores = {
        A: (Number(curScores.A) || 0) + (cleanAward === "A" ? pts : 0),
        B: (Number(curScores.B) || 0) + (cleanAward === "B" ? pts : 0)
      };

      const curStats = curState.sessionStats || { totalQuestionsPlayed: 0, totalReactions: 0, fastestBuzz: null };
      const playedCount = total - remaining;
      const mergedStats = {
        ...curStats,
        ...(extraSessionStats || {}),
        totalQuestionsPlayed: Math.max(Number(curStats.totalQuestionsPlayed) || 0, playedCount)
      };

      const dur = Math.max(5, Math.min(180, Number(curState.timer && curState.timer.durationSec) || 30));
      const allDone = remaining === 0;
      const nextStatus = allDone ? "ended" : "playing";

      const nextState = {
        ...curState,
        board: nextBoard,
        roundId: null,
        questionIndex: playedCount,
        questionId: null,
        questionText: "",
        hintText: "",
        answerText: "",
        explanationText: "",
        showHint: false,
        showAnswer: false,
        memoryPhase: null,
        memoryPreviewDurationSec: null,
        memoryPreviewEndsAtServer: null,
        doubleActive: false,
        visualType: "normal",
        questionImage: "",
        answerImage: "",
        images: null,
        videoType: null,
        videoUrl: null,
        videoId: null,
        videoMode: null,
        clues: null,
        teamScores: nextScores,
        sessionStats: mergedStats,
        lastAward:
          cleanAward !== "none"
            ? {
                team: cleanAward,
                points: pts,
                playerName: winnerName || (cleanAward === "B" ? curState.teamNames?.B || "الفريق الثاني" : curState.teamNames?.A || "الفريق الأول"),
                ts: now
              }
            : null,
        timer: {
          status: "idle",
          durationSec: dur,
          remainingSec: dur,
          endsAtServer: null
        },
        sfx: { type: allDone ? "win" : cleanAward !== "none" ? "correct" : "tick", ts: now },
        updatedAt: now
      };

      const emptyBuzzer = createEmptyBuzzer(null);
      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.update(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}`), {
            "meta/status": nextStatus,
            "meta/updatedAt": now,
            state: nextState,
            buzzer: emptyBuzzer
          });
        },
        async (driver) => {
          await driver.update(`tvRooms/${this._roomCode}/meta`, { status: nextStatus, updatedAt: now });
          await driver.set(`tvRooms/${this._roomCode}/state`, nextState);
          await driver.set(`tvRooms/${this._roomCode}/buzzer`, emptyBuzzer);
        }
      );

      this._clearMemoryPreviewTimer();
      this._recordHostCommand("COMPLETE_BOARD_QUESTION", { awardTeam: cleanAward, remaining }).catch(() => {});
      return true;
    }

    async returnToBoardWithoutConsuming() {
      if (!this._roomCode || !this._isCurrentHost() || !this._lastRoomData) return false;
      const curState = this._lastRoomData.state || {};
      const curBoard = curState.board;
      if (!curBoard) return false;
      const now = this.getServerNow();
      const dur = Math.max(5, Math.min(180, Number(curState.timer && curState.timer.durationSec) || 30));
      const nextBoard = deepClone(curBoard);
      nextBoard.view = "board";
      nextBoard.activeTile = null;

      const nextState = {
        ...curState,
        board: nextBoard,
        roundId: null,
        questionId: null,
        questionText: "",
        showHint: false,
        showAnswer: false,
        memoryPhase: null,
        memoryPreviewDurationSec: null,
        memoryPreviewEndsAtServer: null,
        visualType: "normal",
        questionImage: "",
        answerImage: "",
        images: null,
        videoType: null,
        videoUrl: null,
        videoId: null,
        timer: { status: "idle", durationSec: dur, remainingSec: dur, endsAtServer: null },
        updatedAt: now
      };

      const emptyBuzzer = createEmptyBuzzer(null);
      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.update(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}`), {
            state: nextState,
            buzzer: emptyBuzzer
          });
        },
        async (driver) => {
          await driver.set(`tvRooms/${this._roomCode}/state`, nextState);
          await driver.set(`tvRooms/${this._roomCode}/buzzer`, emptyBuzzer);
        }
      );
      this._clearMemoryPreviewTimer();
      return true;
    }

    async setBoardActiveTeam(teamNum) {
      if (!this._roomCode || !this._isCurrentHost() || !this._lastRoomData) return false;
      const curState = this._lastRoomData.state || {};
      if (!curState.board) return false;
      const nextBoard = deepClone(curState.board);
      nextBoard.activeTeam = Number(teamNum) === 2 ? 2 : 1;
      await this._updateStatePatch({ board: nextBoard, updatedAt: this.getServerNow() });
      return true;
    }

    async endRound({ backToLobby = false } = {}) {
      if (!this._roomCode || !this._isCurrentHost()) return false;
      this._clearMemoryPreviewTimer();
      const now = this.getServerNow();
      const nextStatus = backToLobby ? "lobby" : "ended";

      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.update(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}`), {
            "meta/status": nextStatus,
            "meta/updatedAt": now,
            "state/memoryPhase": null,
            "state/memoryPreviewDurationSec": null,
            "state/memoryPreviewEndsAtServer": null,
            "state/timer/status": "idle",
            "state/timer/endsAtServer": null,
            "state/sfx": { type: backToLobby ? "reveal" : "win", ts: now },
            "state/updatedAt": now,
            buzzer: createEmptyBuzzer(null)
          });
        },
        async (driver) => {
          await driver.update(`tvRooms/${this._roomCode}/meta`, { status: nextStatus, updatedAt: now });
          const st = (await driver.get(`tvRooms/${this._roomCode}/state`)) || createInitialState(now);
          st.memoryPhase = null;
          st.memoryPreviewDurationSec = null;
          st.memoryPreviewEndsAtServer = null;
          st.timer = { ...(st.timer || {}), status: "idle", endsAtServer: null };
          st.sfx = { type: backToLobby ? "reveal" : "win", ts: now };
          st.updatedAt = now;
          await driver.set(`tvRooms/${this._roomCode}/state`, st);
          await driver.set(`tvRooms/${this._roomCode}/buzzer`, createEmptyBuzzer(null));
        }
      );

      this._recordHostCommand("END_ROUND", { backToLobby }).catch(() => {});
      return true;
    }

    async toggleHint() {
      if (!this._roomCode || !this._isCurrentHost() || !this._lastRoomData || !this._lastRoomData.state) return false;
      if (this.isMemoryPreviewActive(this._lastRoomData.state)) return false;
      const nextVal = !Boolean(this._lastRoomData.state.showHint);
      const now = this.getServerNow();
      await this._updateStatePatch({
        showHint: nextVal,
        sfx: nextVal ? { type: "reveal", ts: now } : this._lastRoomData.state.sfx || null,
        updatedAt: now
      });
      return nextVal;
    }

    async toggleAnswer() {
      if (!this._roomCode || !this._isCurrentHost() || !this._lastRoomData || !this._lastRoomData.state) return false;
      if (this.isMemoryPreviewActive(this._lastRoomData.state)) return false;
      const nextVal = !Boolean(this._lastRoomData.state.showAnswer);
      const now = this.getServerNow();
      await this._updateStatePatch({
        showAnswer: nextVal,
        sfx: nextVal ? { type: "reveal", ts: now } : this._lastRoomData.state.sfx || null,
        updatedAt: now
      });
      return nextVal;
    }

    async goToNextQuestion({ isSkip = false, extraStatePatch = null } = {}) {
      if (!this._roomCode || !this._isCurrentHost() || !this._lastRoomData) return false;
      const curState = this._lastRoomData.state || createInitialState(this.getServerNow());
      if (curState.activeGame === "trivia" && curState.board && Array.isArray(curState.board.columns)) {
        if (curState.board.view === "question") {
          return this.completeBoardQuestion({ awardTeam: "none" });
        }
        for (let c = 0; c < curState.board.columns.length; c++) {
          const tiles = curState.board.columns[c].tiles || [];
          for (let t = 0; t < tiles.length; t++) {
            if (tiles[t] && !tiles[t].used) {
              return this.selectBoardTile(c, t);
            }
          }
        }
        return this.endRound({ backToLobby: false });
      }
      if (!Array.isArray(this._deck) || this._deck.length === 0) {
        this._deck = buildQuestionDeck(
          curState.activeGame || "trivia",
          curState.selectedMainCategoryId || curState.categoryId || "all",
          Array.isArray(curState.selectedSubcategoryIds) ? curState.selectedSubcategoryIds : []
        );
      }

      const nextIndex = (Number(curState.questionIndex) || 0) + 1;
      const q = this._deck[nextIndex % this._deck.length];
      const now = this.getServerNow();
      const dur = Math.max(5, Math.min(180, Number(curState.timer && curState.timer.durationSec) || 30));
      const roundId = generateId("r");

      const curSessionStats = (curState && curState.sessionStats) || {
        totalQuestionsPlayed: 1,
        totalReactions: 0,
        fastestBuzz: null
      };
      const mergedSessionStats = {
        ...curSessionStats,
        ...((extraStatePatch && extraStatePatch.sessionStats) || {}),
        totalQuestionsPlayed: Math.max(Number(curSessionStats.totalQuestionsPlayed) || 0, nextIndex + 1)
      };

      const nextQFields = extractQuestionStateFields(
        q,
        {
          categoryId: q.categoryId || curState.categoryId,
          categoryName: q.categoryName || curState.categoryName,
          categoryIcon: q.categoryIcon || curState.categoryIcon
        },
        { effectivePoints: q.points }
      );

      const nextMemFields = buildMemoryPreviewStateFields(nextQFields, now);
      const isNextMemPreview = nextMemFields.memoryPhase === "viewing";
      const nextState = {
        ...curState,
        ...nextQFields,
        ...nextMemFields,
        ...(extraStatePatch || {}),
        sessionStats: mergedSessionStats,
        roundId,
        questionIndex: nextIndex,
        totalQuestions: Math.max(this._deck.length, nextIndex + 1),
        showHint: false,
        showAnswer: false,
        timer: buildInitialTimerForQuestion(nextQFields, dur, now),
        sfx: (extraStatePatch && extraStatePatch.sfx) || { type: isSkip ? "tick" : "reveal", ts: now },
        updatedAt: now
      };

      const nextBuzzer = {
        ...createEmptyBuzzer(roundId),
        open: !isNextMemPreview,
        openedAtServer: isNextMemPreview ? null : now
      };

      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.update(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}`), {
            "meta/status": "playing",
            "meta/updatedAt": now,
            state: nextState,
            buzzer: nextBuzzer
          });
        },
        async (driver) => {
          await driver.update(`tvRooms/${this._roomCode}/meta`, { status: "playing", updatedAt: now });
          await driver.set(`tvRooms/${this._roomCode}/state`, nextState);
          await driver.set(`tvRooms/${this._roomCode}/buzzer`, nextBuzzer);
        }
      );

      if (isNextMemPreview) {
        this._scheduleMemoryPreviewAutoFinish(roundId, nextMemFields.memoryPreviewEndsAtServer);
      } else {
        this._clearMemoryPreviewTimer();
      }

      this._recordHostCommand(isSkip ? "SKIP_QUESTION" : "NEXT_QUESTION", { questionIndex: nextIndex }).catch(() => {});
      return true;
    }

    async controlTimer(action, durationOverride = null) {
      if (!this._roomCode || !this._isCurrentHost() || !this._lastRoomData) return false;
      const curState = this._lastRoomData.state || createInitialState(this.getServerNow());
      const t = curState.timer || { status: "idle", durationSec: 30, remainingSec: 30, endsAtServer: null };
      const now = this.getServerNow();
      const baseDur = Math.max(5, Math.min(180, Number(durationOverride) || Number(t.durationSec) || 30));

      let nextTimer = { ...t, durationSec: baseDur };
      if (action === "start" || action === "resume") {
        const rem =
          t.status === "paused" && Number(t.remainingSec) > 0
            ? Number(t.remainingSec)
            : durationOverride
              ? baseDur
              : Number(t.remainingSec) > 0 && t.status !== "ended"
                ? Number(t.remainingSec)
                : baseDur;
        nextTimer = {
          status: "running",
          durationSec: baseDur,
          remainingSec: rem,
          endsAtServer: now + rem * 1000
        };
      } else if (action === "pause") {
        const remMs =
          t.status === "running" && Number(t.endsAtServer) > 0
            ? Math.max(0, Number(t.endsAtServer) - now)
            : (Number(t.remainingSec) || 0) * 1000;
        nextTimer = {
          status: "paused",
          durationSec: baseDur,
          remainingSec: Math.ceil(remMs / 1000),
          endsAtServer: null
        };
      } else if (action === "reset") {
        nextTimer = {
          status: "running",
          durationSec: baseDur,
          remainingSec: baseDur,
          endsAtServer: now + baseDur * 1000
        };
      } else if (action === "setDuration") {
        nextTimer = {
          status: t.status === "running" ? "running" : "paused",
          durationSec: baseDur,
          remainingSec: baseDur,
          endsAtServer: t.status === "running" ? now + baseDur * 1000 : null
        };
      }

      await this._updateStatePatch({ timer: nextTimer, updatedAt: now });
      this._recordHostCommand("TIMER", { action, durationSec: baseDur }).catch(() => {});
      return true;
    }

    /**
     * يُستدعى من شاشة التلفاز (?mode=tv) فور جاهزية وبدء تشغيل الفيديو (أو عند تعذّر الفيديو)
     * حتى لا يسبق العداد الزمني تشغيل الفيديو على الشاشة الكبيرة
     */
    async notifyTvVideoReady(questionId) {
      if (!this._roomCode || this._role !== "tv" || !this._lastRoomData) return false;
      const curState = this._lastRoomData.state || {};
      if (questionId && String(curState.questionId || "") !== String(questionId)) return false;
      const t = curState.timer || {};
      if (!t.awaitingVideoReady || t.status === "running") return false;
      const now = this.getServerNow();
      const baseDur = Math.max(5, Math.min(180, Number(t.durationSec) || 30));
      const rem = Number(t.remainingSec) > 0 ? Number(t.remainingSec) : baseDur;
      await this._updateStatePatch({
        timer: {
          status: "running",
          awaitingVideoReady: false,
          durationSec: baseDur,
          remainingSec: rem,
          endsAtServer: now + rem * 1000
        },
        updatedAt: now
      });
      return true;
    }

    async toggleTvMute() {
      if (!this._roomCode || !this._isCurrentHost() || !this._lastRoomData) return false;
      const nextMuted = !Boolean(this._lastRoomData.meta && this._lastRoomData.meta.tvMuted);
      const now = this.getServerNow();
      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.update(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/meta`), {
            tvMuted: nextMuted,
            updatedAt: now
          });
        },
        async (driver) => {
          await driver.update(`tvRooms/${this._roomCode}/meta`, {
            tvMuted: nextMuted,
            updatedAt: now
          });
        }
      );
      this._recordHostCommand("TOGGLE_MUTE", { tvMuted: nextMuted }).catch(() => {});
      return nextMuted;
    }

    async toggleNarratorMute() {
      if (!this._roomCode || !this._isCurrentHost() || !this._lastRoomData) return false;
      const nextMuted = !Boolean(this._lastRoomData.meta && this._lastRoomData.meta.narratorMuted);
      const now = this.getServerNow();
      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.update(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/meta`), {
            narratorMuted: nextMuted,
            updatedAt: now
          });
        },
        async (driver) => {
          await driver.update(`tvRooms/${this._roomCode}/meta`, {
            narratorMuted: nextMuted,
            updatedAt: now
          });
        }
      );
      this._recordHostCommand("TOGGLE_NARRATOR_MUTE", { narratorMuted: nextMuted }).catch(() => {});
      return nextMuted;
    }

    /**
     * بث مؤثر صوتي فوري من لوحة مؤثرات المذيع (Host Soundboard — للمضيف فقط)
     * يكتب إلى tvRooms/{code}/state/sfx ليُشغَّل مباشرة على شاشة التلفزيون مع Toast أستوديو ذهبي
     */
    async triggerHostSfx(rawType) {
      if (!this._roomCode || !this._isCurrentHost()) {
        return { ok: false, reason: "forbidden" };
      }
      const cleanType = String(rawType || "").trim().toLowerCase();
      if (!ALLOWED_ROOM_SFX_TYPES.has(cleanType)) {
        return { ok: false, reason: "invalid_sfx" };
      }
      const now = this.getServerNow();
      const sfxObj = {
        type: cleanType,
        ts: now,
        source: "host-soundboard"
      };
      if (this._lastRoomData && this._lastRoomData.state) {
        this._lastRoomData.state.sfx = sfxObj;
        this._lastRoomData.state.updatedAt = now;
      }
      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.update(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/state`), {
            sfx: sfxObj,
            updatedAt: now
          });
        },
        async (driver) => {
          await driver.update(`tvRooms/${this._roomCode}/state`, {
            sfx: sfxObj,
            updatedAt: now
          });
        }
      );
      this._recordHostCommand("HOST_SFX", { sfxType: cleanType }).catch(() => {});
      return { ok: true, type: cleanType, ts: now };
    }

    async triggerSfx(rawType) {
      return this.triggerHostSfx(rawType);
    }

    async adjustTeamScore(teamKey, delta) {
      if (!this._roomCode || !this._isCurrentHost() || !this._lastRoomData) return false;
      const key = teamKey === "B" ? "B" : "A";
      const curScores = (this._lastRoomData.state && this._lastRoomData.state.teamScores) || { A: 0, B: 0 };
      const nextVal = Math.max(0, (Number(curScores[key]) || 0) + (Number(delta) || 0));
      const nextScores = {
        A: key === "A" ? nextVal : Number(curScores.A) || 0,
        B: key === "B" ? nextVal : Number(curScores.B) || 0
      };
      const now = this.getServerNow();
      if (this._lastRoomData.state) {
        this._lastRoomData.state.teamScores = { ...nextScores };
      }
      await this._updateStatePatch({
        teamScores: nextScores,
        updatedAt: now
      });
      return true;
    }

    async setBuzzerOpen(open, { clearBlocked = false } = {}) {
      if (!this._roomCode || !this._isCurrentHost() || !this._lastRoomData) return false;
      const curState = this._lastRoomData.state || {};
      const curBuzzer = this._lastRoomData.buzzer || createEmptyBuzzer(curState.roundId);
      const now = this.getServerNow();
      const roundId = curState.roundId || curBuzzer.roundId || generateId("r");

      const nextBuzzer = {
        roundId,
        open: Boolean(open),
        locked: false,
        winnerId: null,
        winnerName: null,
        winnerTeam: null,
        pressedAtServer: null,
        openedAtServer: open ? now : null,
        blockedPlayerIds: clearBlocked ? {} : curBuzzer.blockedPlayerIds || {}
      };

      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.set(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/buzzer`), nextBuzzer);
        },
        async (driver) => {
          await driver.set(`tvRooms/${this._roomCode}/buzzer`, nextBuzzer);
        }
      );
      return true;
    }

    /**
     * تقييم إجابة صاحب الجرس:
     * - إجابة صحيحة (+نقاط): إضافة النقاط لفريق اللاعب + إغلاق الجرس + الانتقال للسؤال التالي
     */
    async judgeBuzzerCorrect(pointsOverride = null) {
      if (!this._roomCode || !this._isCurrentHost() || !this._lastRoomData) return false;
      const state = this._lastRoomData.state || createInitialState(this.getServerNow());
      const buzzer = this._lastRoomData.buzzer || {};
      if (!buzzer.winnerId) return false;

      const teamKey = buzzer.winnerTeam === "B" ? "B" : "A";
      const pts = Number(pointsOverride) || Number(state.questionPoints) || 200;
      const curScores = state.teamScores || { A: 0, B: 0 };
      const now = this.getServerNow();

      const nextScores = {
        A: (Number(curScores.A) || 0) + (teamKey === "A" ? pts : 0),
        B: (Number(curScores.B) || 0) + (teamKey === "B" ? pts : 0)
      };

      // تحديث إحصائية الإجابات الصحيحة لصاحب الجرس (لنجم السهرة في بطاقة 9:16)
      const winnerPlayer = (this._lastRoomData.players && this._lastRoomData.players[buzzer.winnerId]) || null;
      if (winnerPlayer) {
        const wStats = (winnerPlayer.stats && typeof winnerPlayer.stats === "object") ? winnerPlayer.stats : {};
        const nextCorrect = (Number(wStats.correctAnswers) || 0) + 1;
        this._updatePlayerStats(buzzer.winnerId, { correctAnswers: nextCorrect }).catch(() => {});
      }

      const reactionMs =
        Number(buzzer.pressedAtServer) && Number(buzzer.openedAtServer)
          ? Math.max(1, Math.round(Number(buzzer.pressedAtServer) - Number(buzzer.openedAtServer)))
          : null;
      const curStats = state.sessionStats || { totalQuestionsPlayed: 1, totalReactions: 0, fastestBuzz: null };
      let nextFastest = curStats.fastestBuzz || null;
      if (reactionMs && (!nextFastest || reactionMs < Number(nextFastest.reactionMs || Infinity))) {
        nextFastest = {
          playerId: buzzer.winnerId,
          playerName: buzzer.winnerName || "لاعب",
          team: teamKey,
          reactionMs
        };
      }

      if (state.activeGame === "trivia" && state.board && state.board.view === "question") {
        return this.completeBoardQuestion({
          awardTeam: teamKey,
          pointsOverride: pts,
          winnerName: buzzer.winnerName || "لاعب",
          extraSessionStats: {
            fastestBuzz: nextFastest
          }
        });
      }

      const extraPatch = {
        teamScores: nextScores,
        sessionStats: {
          ...curStats,
          fastestBuzz: nextFastest
        },
        lastAward: {
          team: teamKey,
          points: pts,
          playerName: buzzer.winnerName || "لاعب",
          ts: now
        },
        sfx: { type: "correct", ts: now }
      };

      return this.goToNextQuestion({ isSkip: false, extraStatePatch: extraPatch });
    }

    /**
     * إجابة خاطئة ← حظر اللاعب في blockedPlayerIds لنفس السؤال وإعادة فتح الجرس لباقي اللاعبين
     */
    async judgeBuzzerWrongReopen() {
      if (!this._roomCode || !this._isCurrentHost() || !this._lastRoomData) return false;
      const state = this._lastRoomData.state || {};
      const buzzer = this._lastRoomData.buzzer || {};
      const wrongPlayerId = buzzer.winnerId;
      if (!wrongPlayerId) return false;

      const now = this.getServerNow();
      const nextBlocked = {
        ...(buzzer.blockedPlayerIds || {}),
        [wrongPlayerId]: true
      };

      const nextBuzzer = {
        roundId: buzzer.roundId || state.roundId || generateId("r"),
        open: true,
        locked: false,
        winnerId: null,
        winnerName: null,
        winnerTeam: null,
        pressedAtServer: null,
        openedAtServer: now,
        blockedPlayerIds: nextBlocked
      };

      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.update(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}`), {
            buzzer: nextBuzzer,
            "state/sfx": { type: "wrong", ts: now },
            "state/updatedAt": now
          });
        },
        async (driver) => {
          await driver.set(`tvRooms/${this._roomCode}/buzzer`, nextBuzzer);
          const st = (await driver.get(`tvRooms/${this._roomCode}/state`)) || createInitialState(now);
          st.sfx = { type: "wrong", ts: now };
          st.updatedAt = now;
          await driver.set(`tvRooms/${this._roomCode}/state`, st);
        }
      );

      this._recordHostCommand("BUZZER_WRONG_REOPEN", { blockedPlayerId: wrongPlayerId }).catch(() => {});
      return true;
    }

    /* =========================================================
       4) جرس السرعة الذري المتزامن عبر السيرفر (runTransaction)
       ========================================================= */
    async pressBuzzer({ playerId = null, playerName = "", playerTeam = "A", roundId = null } = {}) {
      if (!this._roomCode) return { won: false, reason: "no_room" };
      if (this._playerRole === "audience") return { won: false, reason: "audience_blocked" };
      const pid = String(playerId || this._playerId || "");
      if (!pid) return { won: false, reason: "no_player" };
      const roomPlayer = this._lastRoomData && this._lastRoomData.players && this._lastRoomData.players[pid];
      if (roomPlayer && roomPlayer.role === "audience") return { won: false, reason: "audience_blocked" };

      const pName = String(playerName || "لاعب").trim().slice(0, 28);
      const pTeam = playerTeam === "B" ? "B" : "A";
      const pressedAtServer = this.getServerNow();

      const updater = (current) => {
        if (!current || typeof current !== "object") return;
        if (current.open !== true || current.locked === true) return;
        if (roundId && current.roundId && current.roundId !== roundId) return;
        if (current.blockedPlayerIds && current.blockedPlayerIds[pid]) return;

        return {
          ...current,
          open: false,
          locked: true,
          winnerId: pid,
          winnerName: pName,
          winnerTeam: pTeam,
          pressedAtServer
        };
      };

      const recordWinStats = (val) => {
        if (!val) return;
        const prevStats = (roomPlayer && roomPlayer.stats) || {};
        const nextWins = (Number(prevStats.buzzWins) || 0) + 1;
        const reactionMs =
          Number(val.pressedAtServer) && Number(val.openedAtServer)
            ? Math.max(1, Math.round(Number(val.pressedAtServer) - Number(val.openedAtServer)))
            : null;
        const prevFastest = Number(prevStats.fastestReactionMs);
        const nextFastest =
          reactionMs && (!Number.isFinite(prevFastest) || prevFastest <= 0 || reactionMs < prevFastest)
            ? reactionMs
            : Number.isFinite(prevFastest) && prevFastest > 0
              ? prevFastest
              : null;
        this._updatePlayerStats(pid, {
          buzzWins: nextWins,
          fastestReactionMs: nextFastest
        }).catch(() => {});
      };

      return this._withFallback(
        async ({ sdk, db }) => {
          const buzzRef = sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/buzzer`);
          const res = await sdk.dbMod.runTransaction(buzzRef, updater);
          const val = res && res.snapshot ? res.snapshot.val() : null;
          const won = Boolean(res && res.committed && val && val.winnerId === pid);
          if (won) recordWinStats(val);
          return {
            won,
            buzzer: val,
            reason: won
              ? "won"
              : val && val.blockedPlayerIds && val.blockedPlayerIds[pid]
                ? "blocked"
                : val && val.locked && val.winnerId
                  ? "locked"
                  : "closed"
          };
        },
        async (driver) => {
          const res = await driver.transaction(`tvRooms/${this._roomCode}/buzzer`, updater);
          const val = res.value;
          const won = Boolean(res.committed && val && val.winnerId === pid);
          if (won) recordWinStats(val);
          return {
            won,
            buzzer: val,
            reason: won
              ? "won"
              : val && val.blockedPlayerIds && val.blockedPlayerIds[pid]
                ? "blocked"
                : val && val.locked && val.winnerId
                  ? "locked"
                  : "closed"
          };
        }
      );
    }

    async _updatePlayerStats(playerId, statPatch) {
      if (!this._roomCode || !playerId || !statPatch) return;
      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.update(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/players/${playerId}/stats`), statPatch);
        },
        async (driver) => {
          await driver.update(`tvRooms/${this._roomCode}/players/${playerId}/stats`, statPatch);
        }
      );
    }

    /* =========================================================
       5) التفاعلات الحية على الشاشة (Live Reactions + Rate Limiting + تنظيف تلقائي)
       ========================================================= */
    getReactionCooldownRemainingMs() {
      const elapsed = Date.now() - this._lastReactionSentAt;
      return Math.max(0, REACTION_COOLDOWN_MS - elapsed);
    }

    async sendReaction(content) {
      if (!this._roomCode || !this._playerId) {
        return { ok: false, reason: "not_joined" };
      }
      const rem = this.getReactionCooldownRemainingMs();
      if (rem > 0) {
        return { ok: false, reason: "rate_limited", retryAfterMs: rem };
      }
      const matched = LIVE_REACTIONS.find((r) => r.content === content || r.id === content);
      if (!matched) {
        return { ok: false, reason: "invalid_reaction" };
      }

      const playerObj =
        (this._lastRoomData && this._lastRoomData.players && this._lastRoomData.players[this._playerId]) || {};
      const nowServer = this.getServerNow();
      const reactionId = generateId("rx");
      const nextCount = (Number(playerObj.stats && playerObj.stats.reactionsCount) || 0) + 1;

      this._lastReactionSentAt = Date.now();

      const rxObj = {
        id: reactionId,
        senderId: this._playerId,
        uid: this._uid || this._playerId,
        senderName: String(playerObj.name || "لاعب").trim().slice(0, 28),
        senderRole: playerObj.role === "audience" ? "audience" : "player",
        type: matched.type,
        content: matched.content,
        ts: nowServer
      };

      try {
        await this._withFallback(
          async ({ sdk, db }) => {
            const srvTs = sdk.dbMod.serverTimestamp();
            const fbRxObj = { ...rxObj, ts: srvTs };
            await sdk.dbMod.set(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/reactions/${reactionId}`), fbRxObj);
            // تحديث آخر وقت تفاعل وعدّاد التفاعلات بطابع السيرفر لمنع رفض القواعد بسبب فرق الساعة
            try {
              await sdk.dbMod.update(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/players/${this._playerId}`), {
                lastReactionAt: srvTs,
                "stats/reactionsCount": nextCount
              });
            } catch (_statErr) {}
          },
          async (driver) => {
            await driver.set(`tvRooms/${this._roomCode}/reactions/${reactionId}`, rxObj);
            await driver.update(`tvRooms/${this._roomCode}/players/${this._playerId}`, {
              lastReactionAt: nowServer
            });
            await driver.update(`tvRooms/${this._roomCode}/players/${this._playerId}/stats`, {
              reactionsCount: nextCount
            });
          }
        );
      } catch (err) {
        if (typeof console !== "undefined" && typeof console.warn === "function") {
          console.warn("[TaaleelahTvRoomSync] Reaction send rejected:", err && (err.code || err.message || err));
        }
        return {
          ok: false,
          reason: isPermissionDeniedError(err) || this._permissionBlocked ? "rules_not_published" : "error"
        };
      }

      return { ok: true, reaction: rxObj, cooldownMs: REACTION_COOLDOWN_MS };
    }

    /**
     * تنظيف التفاعلات القديمة تلقائياً من Firebase (من التلفزيون) لمنع تضخم المسار
     */
    async pruneOldReactions(roomData) {
      if (!this._roomCode || this._role !== "tv") return;
      const nowLocal = Date.now();
      if (nowLocal - this._lastPruneAt < 5000) return;

      const rxMap = (roomData && roomData.reactions) || {};
      const entries = Object.keys(rxMap)
        .map((k) => ({ key: k, ts: Number(rxMap[k] && rxMap[k].ts) || 0 }))
        .sort((a, b) => b.ts - a.ts);

      if (entries.length === 0) return;
      const nowServer = this.getServerNow();
      const staleKeys = entries
        .filter((item, idx) => idx >= 24 || (item.ts > 0 && nowServer - item.ts > Math.max(REACTION_MAX_AGE_MS, 28000)))
        .map((item) => item.key);

      if (staleKeys.length === 0) return;
      this._lastPruneAt = nowLocal;

      await this._withFallback(
        async ({ sdk, db }) => {
          const updates = {};
          staleKeys.forEach((k) => {
            updates[`tvRooms/${this._roomCode}/reactions/${k}`] = null;
          });
          await sdk.dbMod.update(sdk.dbMod.ref(db), updates);
        },
        async (driver) => {
          for (let i = 0; i < staleKeys.length; i++) {
            await driver.set(`tvRooms/${this._roomCode}/reactions/${staleKeys[i]}`, null);
          }
        }
      ).catch(() => {});
    }

    /* =========================================================
       6) دوال ألعاب الحفلات غير المتماثلة (partyGame Zero-Leak I/O)
       ========================================================= */
    async writePartyGameStart({ publicState, secretsMap, hostPrivate, activeGame, activeGameName }) {
      if (!this._roomCode || !this._isCurrentHost()) return false;
      const now = this.getServerNow();
      this._hostPartyPrivate = deepClone(hostPrivate);
      this._hostPartyActions = {};

      await this._withFallback(
        async ({ sdk, db }) => {
          const updates = {};
          updates[`tvRooms/${this._roomCode}/meta/status`] = "playing";
          updates[`tvRooms/${this._roomCode}/meta/updatedAt`] = now;
          updates[`tvRooms/${this._roomCode}/state/activeGame`] = activeGame;
          updates[`tvRooms/${this._roomCode}/state/activeGameName`] = activeGameName;
          updates[`tvRooms/${this._roomCode}/state/updatedAt`] = now;
          updates[`tvRooms/${this._roomCode}/buzzer`] = createEmptyBuzzer(null);
          updates[`tvRooms/${this._roomCode}/partyGame/hostPrivate`] = hostPrivate;
          updates[`tvRooms/${this._roomCode}/partyGame/secrets`] = secretsMap;
          updates[`tvRooms/${this._roomCode}/partyGame/actions/${publicState.roundId}`] = null;
          updates[`tvRooms/${this._roomCode}/partyGame/public`] = publicState;
          await sdk.dbMod.update(sdk.dbMod.ref(db), updates);
        },
        async (driver) => {
          await driver.update(`tvRooms/${this._roomCode}/meta`, { status: "playing", updatedAt: now });
          await driver.update(`tvRooms/${this._roomCode}/state`, {
            activeGame,
            activeGameName,
            updatedAt: now
          });
          await driver.set(`tvRooms/${this._roomCode}/buzzer`, createEmptyBuzzer(null));
          await driver.set(`tvRooms/${this._roomCode}/partyGame/hostPrivate`, hostPrivate);
          await driver.set(`tvRooms/${this._roomCode}/partyGame/secrets`, secretsMap);
          await driver.set(`tvRooms/${this._roomCode}/partyGame/actions/${publicState.roundId}`, null);
          await driver.set(`tvRooms/${this._roomCode}/partyGame/public`, publicState);
        }
      );
      return true;
    }

    async updatePartyPublic(patch) {
      if (!this._roomCode || !this._isCurrentHost() || !patch) return false;
      // تحديث محلي متفائل للنسخة المخبأة لدى المُقدّم حتى لا تفشل خطوة _enterMafiaNightStep بسبب تأخر الشبكة
      if (this._lastRoomData && this._lastRoomData.partyGame && this._lastRoomData.partyGame.public) {
        const nextPub = { ...this._lastRoomData.partyGame.public };
        Object.keys(patch).forEach((k) => {
          if (patch[k] === null || patch[k] === undefined) delete nextPub[k];
          else nextPub[k] = deepClone(patch[k]);
        });
        this._lastRoomData.partyGame.public = nextPub;
      }
      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.update(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/partyGame/public`), patch);
        },
        async (driver) => {
          await driver.update(`tvRooms/${this._roomCode}/partyGame/public`, patch);
        }
      );
      return true;
    }

    async updatePartyHostPrivate(patch) {
      if (!this._roomCode || !this._isCurrentHost() || !patch) return false;
      this._hostPartyPrivate = { ...(this._hostPartyPrivate || {}), ...patch };
      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.update(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/partyGame/hostPrivate`), patch);
        },
        async (driver) => {
          await driver.update(`tvRooms/${this._roomCode}/partyGame/hostPrivate`, patch);
        }
      );
      return true;
    }

    async writePlayerSecretPatch(targetPlayerId, patch) {
      if (!this._roomCode || !this._isCurrentHost() || !targetPlayerId || !patch) return false;
      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.update(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/partyGame/secrets/${targetPlayerId}`), patch);
        },
        async (driver) => {
          await driver.update(`tvRooms/${this._roomCode}/partyGame/secrets/${targetPlayerId}`, patch);
        }
      );
      return true;
    }

    async markPartyReady() {
      if (!this._roomCode || !this._playerId || this._playerRole === "audience") return false;
      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.set(
            sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/partyGame/public/readyPlayerIds/${this._playerId}`),
            true
          );
        },
        async (driver) => {
          await driver.set(`tvRooms/${this._roomCode}/partyGame/public/readyPlayerIds/${this._playerId}`, true);
        }
      );
      return true;
    }

    async submitPartyAction({ roundId, phase, actionPayload = {}, markVoted = false, markActed = false } = {}) {
      if (!this._roomCode || !this._playerId || this._playerRole === "audience" || !roundId || !phase) {
        return { ok: false, reason: "forbidden" };
      }
      const now = this.getServerNow();
      const rec = {
        ...actionPayload,
        playerId: this._playerId,
        uid: this._uid || this._playerId,
        ts: now
      };

      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.set(
            sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/partyGame/actions/${roundId}/${phase}/${this._playerId}`),
            rec
          );
          if (markVoted) {
            await sdk.dbMod.set(
              sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/partyGame/public/votedPlayerIds/${this._playerId}`),
              true
            );
          }
          if (markActed) {
            await sdk.dbMod.set(
              sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/partyGame/public/actedPlayerIds/${this._playerId}`),
              true
            );
          }
        },
        async (driver) => {
          await driver.set(`tvRooms/${this._roomCode}/partyGame/actions/${roundId}/${phase}/${this._playerId}`, rec);
          if (markVoted) {
            await driver.set(`tvRooms/${this._roomCode}/partyGame/public/votedPlayerIds/${this._playerId}`, true);
          }
          if (markActed) {
            await driver.set(`tvRooms/${this._roomCode}/partyGame/public/actedPlayerIds/${this._playerId}`, true);
          }
        }
      );

      return { ok: true, action: rec };
    }

    async readPartyPhaseActions(roundId, phase) {
      if (!this._roomCode || !roundId || !phase) return {};
      return this._withFallback(
        async ({ sdk, db }) => {
          const snap = await sdk.dbMod.get(
            sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/partyGame/actions/${roundId}/${phase}`)
          );
          return snap.exists() ? snap.val() || {} : {};
        },
        async (driver) => {
          return (await driver.get(`tvRooms/${this._roomCode}/partyGame/actions/${roundId}/${phase}`)) || {};
        }
      );
    }

    /** قراءة إجراء اللاعب الحالي لنفسه فقط (مسموح في القواعد ويُستخدم عند Auto-Reconnect دون تسريب في public) */
    async readMyPartyAction(roundId, phase) {
      if (!this._roomCode || !this._playerId || this._playerRole === "audience" || !roundId || !phase) return null;
      return this._withFallback(
        async ({ sdk, db }) => {
          const snap = await sdk.dbMod.get(
            sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/partyGame/actions/${roundId}/${phase}/${this._playerId}`)
          );
          return snap.exists() ? snap.val() || null : null;
        },
        async (driver) => {
          return (await driver.get(`tvRooms/${this._roomCode}/partyGame/actions/${roundId}/${phase}/${this._playerId}`)) || null;
        }
      );
    }

    async setPartyBuzzerState({ open = true, roundId = null } = {}) {
      if (!this._roomCode || !this._isCurrentHost()) return false;
      const now = this.getServerNow();
      const nextBuzzer = {
        ...createEmptyBuzzer(roundId),
        open: Boolean(open),
        locked: false,
        openedAtServer: open ? now : null
      };
      if (this._lastRoomData) {
        this._lastRoomData.buzzer = deepClone(nextBuzzer);
      }
      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.set(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/buzzer`), nextBuzzer);
        },
        async (driver) => {
          await driver.set(`tvRooms/${this._roomCode}/buzzer`, nextBuzzer);
        }
      );
      return true;
    }

    async dispatchFeudHostAction(type, payload = {}) {
      if (!this._roomCode || !this._isCurrentHost()) {
        return { ok: false, reason: "not_host" };
      }
      const party = typeof window !== "undefined" ? window.TaaleelahTvPartyGames : null;
      if (party && typeof party.dispatchFeudHostAction === "function") {
        return party.dispatchFeudHostAction(type, payload);
      }
      return { ok: false, reason: "party_engine_missing" };
    }

    async exitPartyGame({ endSession = false } = {}) {
      if (!this._roomCode || !this._isCurrentHost()) return false;
      const now = this.getServerNow();
      const nextStatus = endSession ? "ended" : "lobby";
      await this._withFallback(
        async ({ sdk, db }) => {
          const updates = {};
          updates[`tvRooms/${this._roomCode}/meta/status`] = nextStatus;
          updates[`tvRooms/${this._roomCode}/meta/updatedAt`] = now;
          updates[`tvRooms/${this._roomCode}/state/sfx`] = { type: endSession ? "win" : "reveal", ts: now };
          updates[`tvRooms/${this._roomCode}/state/updatedAt`] = now;
          if (!endSession) {
            updates[`tvRooms/${this._roomCode}/partyGame`] = null;
          }
          await sdk.dbMod.update(sdk.dbMod.ref(db), updates);
        },
        async (driver) => {
          await driver.update(`tvRooms/${this._roomCode}/meta`, { status: nextStatus, updatedAt: now });
          await driver.update(`tvRooms/${this._roomCode}/state`, {
            sfx: { type: endSession ? "win" : "reveal", ts: now },
            updatedAt: now
          });
          if (!endSession) {
            await driver.set(`tvRooms/${this._roomCode}/partyGame`, null);
          }
        }
      );
      return true;
    }

    /* =========================================================
       7) السؤال الحاسم السري المتزامن (TV Final Wager — Stage I6)
       ========================================================= */
    async pickFinalWagerQuestion({ categoryId = "random", excludeQuestionIds = [] } = {}) {
      const cleanTarget = String(categoryId || "random").trim();
      const existingRaw = _collectAllRawCategories();
      const needBankFetch =
        existingRaw.length === 0 ||
        (cleanTarget &&
          cleanTarget !== "random" &&
          cleanTarget !== "all" &&
          !existingRaw.some((c) => c && c.id === cleanTarget && Array.isArray(c.questions) && c.questions.length > 0));
      if (needBankFetch) {
        try {
          await Promise.race([
            ensureFullCategoryBankLoaded(),
            new Promise((resolve) => setTimeout(resolve, 1800))
          ]);
        } catch (_e) {}
      }

      const excluded = new Set(Array.isArray(excludeQuestionIds) ? excludeQuestionIds : []);
      if (this._lastRoomData && this._lastRoomData.state && this._lastRoomData.state.board && Array.isArray(this._lastRoomData.state.board.columns)) {
        this._lastRoomData.state.board.columns.forEach((col) => {
          (col.tiles || []).forEach((tile) => {
            if (tile && tile.questionId) excluded.add(String(tile.questionId));
          });
        });
      }

      const rawCats = _collectAllRawCategories().filter((c) => {
        if (!c || !c.id) return false;
        const cid = String(c.id).toLowerCase();
        if (cid.startsWith("mgk-") || c.group === "charades") return false;
        return true;
      });

      let candidateCats = [];
      if (cleanTarget && cleanTarget !== "random" && cleanTarget !== "all") {
        const foundImmediate = rawCats.find((c) => c.id === cleanTarget && Array.isArray(c.questions) && c.questions.length > 0);
        if (foundImmediate) {
          candidateCats = [foundImmediate];
        } else {
          const loaded = await Promise.race([
            loadFullCategoryQuestions(cleanTarget).catch(() => null),
            new Promise((resolve) => setTimeout(() => resolve(null), 1800))
          ]);
          if (loaded) candidateCats = [loaded];
          else {
            const found = rawCats.find((c) => c.id === cleanTarget);
            if (found) candidateCats = [found];
          }
        }
      }
      if (candidateCats.length === 0) {
        candidateCats = rawCats.slice();
      }

      const isTextFinalCandidate = (q) => {
        if (!q || typeof q !== "object") return false;
        if (!isPlayableVisualQuestion(q)) return false;
        const qTxt = String(q.question || "").trim();
        const aTxt = String(q.answer || "").trim();
        if (!qTxt || !aTxt) return false;
        const vt = String(q.visualType || "normal").trim().toLowerCase();
        if (vt && vt !== "normal") return false;
        if (q.questionImage || q.image || q.imageUrl || q.audioUrl || q.videoUrl || q.videoId) return false;
        if (Array.isArray(q.images) && q.images.length > 0) return false;
        return true;
      };

      const tiers = [600, 400, 200];
      const pickFromList = (list) => {
        if (!list.length) return null;
        return list[Math.floor(Math.random() * list.length)];
      };

      const trySearch = (strictTextOnly, honorExcluded) => {
        for (let t = 0; t < tiers.length; t++) {
          const pts = tiers[t];
          const pool = [];
          candidateCats.forEach((cat) => {
            (cat.questions || []).forEach((q) => {
              if (!q || !q.question || !q.answer) return;
              if (Number(q.points) !== pts) return;
              if (honorExcluded && q.id && excluded.has(String(q.id))) return;
              if (strictTextOnly && !isTextFinalCandidate(q)) return;
              if (!strictTextOnly && !isPlayableVisualQuestion(q)) return;
              pool.push({ cat, q });
            });
          });
          if (pool.length > 0) return pickFromList(pool);
        }
        const anyPool = [];
        candidateCats.forEach((cat) => {
          (cat.questions || []).forEach((q) => {
            if (!q || !q.question || !q.answer) return;
            if (honorExcluded && q.id && excluded.has(String(q.id))) return;
            if (strictTextOnly && !isTextFinalCandidate(q)) return;
            if (!strictTextOnly && !isPlayableVisualQuestion(q)) return;
            anyPool.push({ cat, q });
          });
        });
        return pickFromList(anyPool);
      };

      const chosen =
        trySearch(true, true) ||
        trySearch(true, false) ||
        trySearch(false, true) ||
        trySearch(false, false);

      if (!chosen) {
        return {
          categoryId: "general-final",
          categoryName: "السؤال الحاسم",
          questionId: generateId("fwq"),
          questionText: "ما هي أكبر دولة عربية من حيث المساحة؟",
          answerText: "الجزائر",
          hintText: "تقع في شمال أفريقيا",
          explanationText: ""
        };
      }

      return {
        categoryId: String(chosen.cat.id || ""),
        categoryName: String(chosen.cat.name || "السؤال الحاسم"),
        questionId: String(chosen.q.id || generateId("fwq")),
        questionText: String(chosen.q.question || "").trim(),
        answerText: String(chosen.q.answer || "").trim(),
        hintText: String(chosen.q.hint || "").trim(),
        explanationText: String(chosen.q.explanation || "").trim()
      };
    }

    async startFinalWagerRound(payload = {}) {
      if (!this._roomCode || !this._isCurrentHost()) {
        return { ok: false, reason: "not_host" };
      }
      const now = this.getServerNow();
      const roundId = String(payload.roundId || generateId("fw"));
      const curState = (this._lastRoomData && this._lastRoomData.state) || createInitialState(now);
      const rawScores = payload.teamScoresBefore || curState.teamScores || { A: 0, B: 0 };
      const teamScoresBefore = {
        A: Math.max(0, Math.round(Number(rawScores.A) || 0)),
        B: Math.max(0, Math.round(Number(rawScores.B) || 0))
      };
      const revealOrder = computeFinalWagerRevealOrder(teamScoresBefore);
      const durationSec = Math.max(
        10,
        Math.min(180, Math.round(Number(payload.durationSec) || FINAL_WAGER_DEFAULT_DURATION_SEC))
      );

      // لا نكتب answerText ولا questionText في partyGame/public خلال stage="wager"
      const publicState = {
        gameType: "final_wager",
        roundId,
        stage: "wager",
        categoryId: String(payload.categoryId || ""),
        categoryName: String(payload.categoryName || "السؤال الحاسم").trim(),
        questionId: String(payload.questionId || ""),
        questionText: "",
        durationSec,
        endsAtServer: null,
        teamScoresBefore,
        lockedTeams: { A: false, B: false },
        answeredTeams: { A: false, B: false },
        revealStep: 0,
        revealOrder,
        revealedResults: {},
        sfx: { type: "reveal", ts: now },
        updatedAt: now
      };

      const hostPrivate = {
        gameType: "final_wager",
        roundId,
        categoryId: publicState.categoryId,
        categoryName: publicState.categoryName,
        questionId: publicState.questionId,
        questionText: String(payload.questionText || "").trim(),
        answerText: String(payload.answerText || "").trim(),
        hintText: String(payload.hintText || "").trim(),
        explanationText: String(payload.explanationText || "").trim()
      };

      this._hostPartyPrivate = deepClone(hostPrivate);
      this._hostPartyActions = {};

      await this._withFallback(
        async ({ sdk, db }) => {
          const updates = {};
          updates[`tvRooms/${this._roomCode}/meta/status`] = "playing";
          updates[`tvRooms/${this._roomCode}/meta/updatedAt`] = now;
          updates[`tvRooms/${this._roomCode}/state/updatedAt`] = now;
          updates[`tvRooms/${this._roomCode}/buzzer`] = createEmptyBuzzer(null);
          updates[`tvRooms/${this._roomCode}/partyGame/hostPrivate`] = hostPrivate;
          updates[`tvRooms/${this._roomCode}/partyGame/secrets`] = null;
          updates[`tvRooms/${this._roomCode}/partyGame/actions/${roundId}`] = null;
          updates[`tvRooms/${this._roomCode}/partyGame/public`] = publicState;
          await sdk.dbMod.update(sdk.dbMod.ref(db), updates);
        },
        async (driver) => {
          await driver.transaction(`tvRooms/${this._roomCode}`, (room) => {
            const next = room && typeof room === "object" ? room : {};
            next.meta = { ...(next.meta || {}), status: "playing", updatedAt: now };
            next.state = { ...(next.state || {}), updatedAt: now };
            next.buzzer = createEmptyBuzzer(null);
            next.partyGame = {
              hostPrivate: deepClone(hostPrivate),
              public: deepClone(publicState),
              actions: {}
            };
            return next;
          });
        }
      );

      if (this._lastRoomData) {
        this._lastRoomData.partyGame = { public: deepClone(publicState) };
      }

      return { ok: true, roundId, publicState, hostPrivate };
    }

    async updateFinalWagerPublic(patch = {}, { syncStateScores = null } = {}) {
      if (!this._roomCode || !this._isCurrentHost() || !patch) return false;
      const curPub =
        (this._lastRoomData && this._lastRoomData.partyGame && this._lastRoomData.partyGame.public) || {};
      const now = this.getServerNow();
      const safePatch = sanitizeFinalWagerPublicPatch(curPub, patch);
      safePatch.updatedAt = now;

      if (this._lastRoomData && this._lastRoomData.partyGame && this._lastRoomData.partyGame.public) {
        const nextPub = { ...this._lastRoomData.partyGame.public };
        Object.keys(safePatch).forEach((k) => {
          if (safePatch[k] === null || safePatch[k] === undefined) delete nextPub[k];
          else nextPub[k] = deepClone(safePatch[k]);
        });
        this._lastRoomData.partyGame.public = nextPub;
      }

      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.update(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/partyGame/public`), safePatch);
          if (syncStateScores && typeof syncStateScores === "object") {
            await sdk.dbMod.update(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/state`), {
              teamScores: {
                A: Math.max(0, Math.round(Number(syncStateScores.A) || 0)),
                B: Math.max(0, Math.round(Number(syncStateScores.B) || 0))
              },
              updatedAt: now
            });
          }
        },
        async (driver) => {
          await driver.transaction(`tvRooms/${this._roomCode}`, (room) => {
            const next = room && typeof room === "object" ? room : {};
            if (!next.partyGame || typeof next.partyGame !== "object") next.partyGame = {};
            const basePub =
              next.partyGame.public && typeof next.partyGame.public === "object" ? { ...next.partyGame.public } : {};
            Object.keys(safePatch).forEach((k) => {
              if (safePatch[k] === null || safePatch[k] === undefined) delete basePub[k];
              else basePub[k] = deepClone(safePatch[k]);
            });
            next.partyGame.public = basePub;
            if (syncStateScores && typeof syncStateScores === "object") {
              next.state = {
                ...(next.state || {}),
                teamScores: {
                  A: Math.max(0, Math.round(Number(syncStateScores.A) || 0)),
                  B: Math.max(0, Math.round(Number(syncStateScores.B) || 0))
                },
                updatedAt: now
              };
            }
            return next;
          });
        }
      );
      return true;
    }

    async clearFinalWagerRound({ endSession = false } = {}) {
      if (!this._roomCode || !this._isCurrentHost()) return false;
      const now = this.getServerNow();
      const curState = (this._lastRoomData && this._lastRoomData.state) || {};
      const hasUnderlyingGame = Boolean(curState && curState.activeGame);
      const nextStatus = endSession ? "ended" : hasUnderlyingGame ? "playing" : "lobby";

      await this._withFallback(
        async ({ sdk, db }) => {
          const updates = {};
          updates[`tvRooms/${this._roomCode}/meta/status`] = nextStatus;
          updates[`tvRooms/${this._roomCode}/meta/updatedAt`] = now;
          updates[`tvRooms/${this._roomCode}/partyGame`] = null;
          updates[`tvRooms/${this._roomCode}/state/updatedAt`] = now;
          if (endSession) {
            updates[`tvRooms/${this._roomCode}/state/sfx`] = { type: "win", ts: now };
          }
          await sdk.dbMod.update(sdk.dbMod.ref(db), updates);
        },
        async (driver) => {
          await driver.transaction(`tvRooms/${this._roomCode}`, (room) => {
            const next = room && typeof room === "object" ? room : {};
            next.meta = { ...(next.meta || {}), status: nextStatus, updatedAt: now };
            delete next.partyGame;
            next.state = { ...(next.state || {}), updatedAt: now };
            if (endSession) next.state.sfx = { type: "win", ts: now };
            return next;
          });
        }
      );

      this._hostPartyPrivate = null;
      this._hostPartyActions = {};
      if (this._lastRoomData) {
        this._lastRoomData.partyGame = null;
      }
      return true;
    }

    async submitFinalWager({ roundId, team, amount } = {}) {
      if (!this._roomCode || !this._playerId || this._playerRole === "audience" || !roundId) {
        return { ok: false, reason: "forbidden" };
      }
      const players = (this._lastRoomData && this._lastRoomData.players) || {};
      const myPlayer = players[this._playerId] || {};
      const cleanTeam = team === "B" || (team !== "A" && myPlayer.team === "B") ? "B" : "A";
      const pub =
        (this._lastRoomData && this._lastRoomData.partyGame && this._lastRoomData.partyGame.public) || {};
      const scoresBefore =
        pub.teamScoresBefore ||
        (this._lastRoomData && this._lastRoomData.state && this._lastRoomData.state.teamScores) || { A: 0, B: 0 };
      const maxWager = computeFinalWagerMax(scoresBefore[cleanTeam]);
      const rawAmount = Number(amount);
      const cleanAmount = Math.max(0, Math.min(maxWager, Math.round(Number.isFinite(rawAmount) ? rawAmount : 0)));
      const now = this.getServerNow();

      const rec = {
        playerId: this._playerId,
        uid: this._uid || this._playerId,
        ts: now,
        team: cleanTeam,
        amount: cleanAmount,
        locked: true,
        playerName: String(myPlayer.name || "").trim().slice(0, 28)
      };

      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.set(
            sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/partyGame/actions/${roundId}/final_wager/${this._playerId}`),
            rec
          );
          await sdk.dbMod.set(
            sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/partyGame/public/actedPlayerIds/${this._playerId}`),
            true
          );
        },
        async (driver) => {
          await driver.transaction(`tvRooms/${this._roomCode}/partyGame`, (pg) => {
            const next = pg && typeof pg === "object" ? pg : {};
            if (!next.actions || typeof next.actions !== "object") next.actions = {};
            if (!next.actions[roundId] || typeof next.actions[roundId] !== "object") next.actions[roundId] = {};
            if (!next.actions[roundId].final_wager || typeof next.actions[roundId].final_wager !== "object") {
              next.actions[roundId].final_wager = {};
            }
            next.actions[roundId].final_wager[this._playerId] = deepClone(rec);
            if (!next.public || typeof next.public !== "object") next.public = {};
            if (!next.public.actedPlayerIds || typeof next.public.actedPlayerIds !== "object") {
              next.public.actedPlayerIds = {};
            }
            next.public.actedPlayerIds[this._playerId] = true;
            return next;
          });
        }
      );

      return { ok: true, wager: rec, maxWager };
    }

    async submitFinalAnswer({ roundId, team, text } = {}) {
      if (!this._roomCode || !this._playerId || this._playerRole === "audience" || !roundId) {
        return { ok: false, reason: "forbidden" };
      }
      const players = (this._lastRoomData && this._lastRoomData.players) || {};
      const myPlayer = players[this._playerId] || {};
      const cleanTeam = team === "B" || (team !== "A" && myPlayer.team === "B") ? "B" : "A";
      const cleanText = String(text || "")
        .replace(/[\u0000-\u001F\u007F]/g, " ")
        .trim()
        .slice(0, 160);
      const now = this.getServerNow();

      const rec = {
        playerId: this._playerId,
        uid: this._uid || this._playerId,
        ts: now,
        team: cleanTeam,
        text: cleanText,
        locked: true,
        playerName: String(myPlayer.name || "").trim().slice(0, 28)
      };

      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.set(
            sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/partyGame/actions/${roundId}/final_answer/${this._playerId}`),
            rec
          );
          await sdk.dbMod.set(
            sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/partyGame/public/votedPlayerIds/${this._playerId}`),
            true
          );
        },
        async (driver) => {
          await driver.transaction(`tvRooms/${this._roomCode}/partyGame`, (pg) => {
            const next = pg && typeof pg === "object" ? pg : {};
            if (!next.actions || typeof next.actions !== "object") next.actions = {};
            if (!next.actions[roundId] || typeof next.actions[roundId] !== "object") next.actions[roundId] = {};
            if (!next.actions[roundId].final_answer || typeof next.actions[roundId].final_answer !== "object") {
              next.actions[roundId].final_answer = {};
            }
            next.actions[roundId].final_answer[this._playerId] = deepClone(rec);
            if (!next.public || typeof next.public !== "object") next.public = {};
            if (!next.public.votedPlayerIds || typeof next.public.votedPlayerIds !== "object") {
              next.public.votedPlayerIds = {};
            }
            next.public.votedPlayerIds[this._playerId] = true;
            return next;
          });
        }
      );

      return { ok: true, answer: rec };
    }

    subscribeFinalWagerActions(roundId, phase, callback) {
      if (!this._roomCode || !this._isCurrentHost() || !roundId || !phase || typeof callback !== "function") {
        return () => {};
      }
      const path = `tvRooms/${this._roomCode}/partyGame/actions/${roundId}/${phase}`;
      let active = true;
      let innerUnsub = null;

      const safeEmit = (val) => {
        if (!active) return;
        try {
          callback(val && typeof val === "object" ? val : {});
        } catch (_e) {}
      };

      if (this._transport === "local" || isForcedLocal()) {
        innerUnsub = this._getLocalDriver().onValue(path, safeEmit);
      } else if (this._sdk && this._db) {
        innerUnsub = this._sdk.dbMod.onValue(
          this._sdk.dbMod.ref(this._db, path),
          (snap) => safeEmit(snap.val()),
          (err) => {
            try {
              console.warn(`[TaaleelahTvRoomSync] finalWager actions (${phase}) listener failed:`, (err && err.message) || err);
            } catch (_e) {}
          }
        );
      } else {
        this._ensureFirebase()
          .then((conn) => {
            if (!active) return;
            if (conn.local) {
              innerUnsub = conn.driver.onValue(path, safeEmit);
            } else {
              innerUnsub = conn.sdk.dbMod.onValue(
                conn.sdk.dbMod.ref(conn.db, path),
                (snap) => safeEmit(snap.val()),
                () => {}
              );
            }
          })
          .catch(() => {});
      }

      return () => {
        active = false;
        if (typeof innerUnsub === "function") {
          try {
            innerUnsub();
          } catch (_e) {}
        }
      };
    }

    async _updateStatePatch(patch) {
      if (!this._roomCode) return;
      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.update(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}/state`), patch);
        },
        async (driver) => {
          await driver.update(`tvRooms/${this._roomCode}/state`, patch);
        }
      );
    }
  }

  const ALLOWED_ROOM_SFX_TYPES = new Set([
    "buzzer",
    "correct",
    "wrong",
    "tick",
    "win",
    "reveal",
    "night",
    "morning",
    "vote-reveal",
    "defense",
    "narrator-cue",
    "heartbeat",
    "mafia-night",
    "mafia-morning",
    "mafia-elim",
    "mafia-vote",
    "applause",
    "drumroll",
    "sad_trombone",
    "fanfare"
  ]);
  const HOST_SOUNDBOARD_SFX_TYPES = Object.freeze(["applause", "drumroll", "sad_trombone", "fanfare"]);

  const engine = new TaaleelahTvRoomSyncEngine();
  engine.SFX_TYPES = ALLOWED_ROOM_SFX_TYPES;
  engine.HOST_SOUNDBOARD_SFX_TYPES = HOST_SOUNDBOARD_SFX_TYPES;
  engine.TV_ROOM_GAMES = TV_ROOM_GAMES;
  engine.LIVE_REACTIONS = LIVE_REACTIONS;
  engine.REACTION_COOLDOWN_MS = REACTION_COOLDOWN_MS;
  engine.ROOM_CODE_ALPHABET = ROOM_CODE_ALPHABET;
  engine.generateRoomCode = generateRoomCode;
  engine.normalizeRoomCode = normalizeRoomCode;
  engine.isValidRoomCode = isValidRoomCode;
  engine.buildJoinUrl = buildJoinUrl;
  engine.getAvailableCategories = getAvailableCategories;
  engine.getCharadesCategories = getCharadesCategories;
  engine.getMainCategoryGroups = getMainCategoryGroups;
  engine.ensureFullCategoryBankLoaded = ensureFullCategoryBankLoaded;
  engine.reloadFullCategoryBank = reloadFullCategoryBank;
  engine.checkForManifestUpdate = checkForManifestUpdate;
  engine.clearAllLocalBankCaches = clearAllLocalBankCaches;
  engine.loadFullCategoryQuestions = loadFullCategoryQuestions;
  engine.resolveSafeCategoryCoverUrl = resolveSafeCategoryCoverUrl;
  engine.isFullBankLoaded = () => _fullBankLoaded;
  engine.getLoadedManifestVersion = () => _loadedManifestVersion || _readStoredManifestVersion();
  engine.getBankSyncMeta = () => {
    const active = _collectAllRawCategories();
    const totalQ = active.reduce((sum, c) => sum + (Array.isArray(c.questions) ? c.questions.length : 0), 0);
    return {
      loaded: _fullBankLoaded,
      manifestVersion: _loadedManifestVersion || _readStoredManifestVersion(),
      bankVersion:
        typeof window !== "undefined" &&
        window.AlMaidanPlatform &&
        typeof window.AlMaidanPlatform.getBankVersion === "function"
          ? window.AlMaidanPlatform.getBankVersion()
          : 0,
      categoriesCount: active.length,
      questionsCount: totalQ,
      lastSyncAt: _lastBankSyncAt
    };
  };
  engine.refreshOverridesView = () => {
    _fullCategoryQuestionsMap.clear();
    if (_fullBankCategories.length > 0) {
      _applyFirebaseAdminOverridesToTvCategories(_fullBankCategories).forEach((c) => {
        if (c && Array.isArray(c.questions) && c.questions.length > 0) {
          _fullCategoryQuestionsMap.set(c.id, c);
        }
      });
    }
    _notifyBankLoaded();
  };
  engine.invalidateBankCache = () => {
    _fullBankLoaded = false;
    _fullBankPromise = null;
    _fullBankCategories = [];
    _fullCategoryQuestionsMap.clear();
    if (engine._boardQuestionLookup && typeof engine._boardQuestionLookup.clear === "function") {
      engine._boardQuestionLookup.clear();
    }
  };
  engine.onBankLoaded = (cb) => {
    if (typeof cb === "function") _bankLoadedListeners.add(cb);
    return () => _bankLoadedListeners.delete(cb);
  };
  engine.normalizeArabicText = normalizeArabicText;
  engine.buildQuestionDeck = buildQuestionDeck;
  engine.FINAL_WAGER_MIN_CAP = FINAL_WAGER_MIN_CAP;
  engine.FINAL_WAGER_DEFAULT_DURATION_SEC = FINAL_WAGER_DEFAULT_DURATION_SEC;
  engine.computeFinalWagerMax = computeFinalWagerMax;
  engine.computeFinalWagerRevealOrder = computeFinalWagerRevealOrder;
  engine.computeFinalWagerScoreAfter = computeFinalWagerScoreAfter;
  engine.sanitizeFinalWagerPublicPatch = sanitizeFinalWagerPublicPatch;
  engine.resolveTeamFinalWagerActions = resolveTeamFinalWagerActions;

  window.TaaleelahTvRoomSync = engine;
})();
