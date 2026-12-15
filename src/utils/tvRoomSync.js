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

  const LIVE_REACTIONS = [
    { id: "fire", type: "emoji", content: "🔥", label: "حماس" },
    { id: "laugh", type: "emoji", content: "😂", label: "ضحك" },
    { id: "clap", type: "emoji", content: "👏", label: "تصفيق" },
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

  function isCharadesCategoryObj(cat) {
    if (!cat || typeof cat !== "object") return false;
    const id = String(cat.id || "").toLowerCase();
    const grp = String(cat.group || cat.mainCategory || "").toLowerCase();
    return id.startsWith("mgk-") || grp === "charades" || grp === "من غير كلام";
  }

  function resolveMainGroupForCat(cat) {
    try {
      if (window.SeenJeemCategoryBrowser && typeof window.SeenJeemCategoryBrowser.resolveMainCategory === "function") {
        const resolved = window.SeenJeemCategoryBrowser.resolveMainCategory(cat);
        if (resolved && resolved.id && resolved.label) {
          return {
            id: String(resolved.id),
            label: String(resolved.label),
            icon: String(resolved.icon || "📂"),
            color: String(resolved.color || "#38bdf8")
          };
        }
      }
    } catch (_e) {}

    const rawGrp = String((cat && (cat.group || cat.mainCategory)) || "").trim().toLowerCase();
    const fallbackMap = {
      "movies-series": { id: "movies-series", label: "أفلام ومسلسلات", icon: "🎬", color: "#ec4899" },
      "arab-countries": { id: "arab-countries", label: "الدول العربية", icon: "🌍", color: "#10b981" },
      jordan: { id: "jordan", label: "الأردن", icon: "🇯🇴", color: "#ef4444" },
      islamic: { id: "islamic", label: "إسلاميات", icon: "🕌", color: "#14b8a6" },
      "culture-geo": { id: "culture-geo", label: "ثقافة وجغرافيا وتاريخ", icon: "🌍", color: "#06b6d4" },
      "science-tech": { id: "science-tech", label: "علوم وتقنية وطب", icon: "🔬", color: "#8b5cf6" },
      entertainment: { id: "entertainment", label: "فنون وترفيه وذكريات", icon: "🎬", color: "#ec4899" },
      football: { id: "football", label: "كرة القدم", icon: "⚽", color: "#16a34a" },
      sports: { id: "sports", label: "رياضات أخرى", icon: "🏅", color: "#10b981" },
      lifestyle: { id: "lifestyle", label: "لايف ستايل", icon: "✨", color: "#f59e0b" },
      puzzles: { id: "puzzles", label: "ألغاز وتحديات ذكاء", icon: "🧩", color: "#f59e0b" },
      visual: { id: "visual", label: "تحديات بصرية وصور", icon: "👁️", color: "#6366f1" },
      audio_challenge: { id: "audio_challenge", label: "تحديات صوتية", icon: "🎵", color: "#06b6d4" },
      charades: { id: "charades", label: "من غير كلام", icon: "🎭", color: "#f97316" }
    };
    if (rawGrp && fallbackMap[rawGrp]) return fallbackMap[rawGrp];
    if (rawGrp) return { id: rawGrp, label: String(cat.mainCategory || cat.group), icon: String(cat.icon || "📂"), color: String(cat.color || "#38bdf8") };
    return { id: "general-misc", label: "منوّعات عامة", icon: "📚", color: "#38bdf8" };
  }

  function _collectAllRawCategories() {
    const raw = [];
    const seen = new Set();
    const pushList = (list) => {
      if (!Array.isArray(list)) return;
      list.forEach((cat) => {
        if (!cat || !cat.id || !cat.name || seen.has(cat.id)) return;
        const qs = Array.isArray(cat.questions)
          ? cat.questions.filter((q) => q && (q.question || q.answer) && q.answer)
          : [];
        if (qs.length === 0) return;
        seen.add(cat.id);
        const mainGrp = resolveMainGroupForCat(cat);
        raw.push({
          id: String(cat.id),
          name: String(cat.name),
          icon: String(cat.icon || "🎯"),
          color: String(cat.color || "#38bdf8"),
          group: String(cat.group || mainGrp.id),
          mainCategory: mainGrp.label,
          mainGroupId: mainGrp.id,
          mainGroupLabel: mainGrp.label,
          mainGroupIcon: mainGrp.icon,
          mainGroupColor: mainGrp.color,
          isCharades: isCharadesCategoryObj(cat),
          questions: qs
        });
      });
    };

    try {
      if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.getAllCategories === "function") {
        pushList(window.SeenJeemHostBridge.getAllCategories());
      }
    } catch (_e) {}
    if (window.SEEN_JEEM_DATA && Array.isArray(window.SEEN_JEEM_DATA.categories)) {
      pushList(window.SEEN_JEEM_DATA.categories);
    }
    if (Array.isArray(window.SEEN_JEEM_EXTRA_CATEGORIES)) {
      pushList(window.SEEN_JEEM_EXTRA_CATEGORIES);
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
          subcategories: []
        });
      }
      groupMap.get(gid).subcategories.push({
        id: c.id,
        name: c.name,
        icon: c.icon,
        color: c.color,
        groupId: gid,
        groupLabel: c.mainGroupLabel || "منوّعات عامة",
        questionsCount: c.questions.length
      });
    });
    return Array.from(groupMap.values()).filter((g) => g.subcategories.length > 0);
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
        if (!q || !q.question || !q.answer) return;
        pool.push({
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
      this._notifyAll();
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
      if (typeof navigator !== "undefined" && navigator.locks && typeof navigator.locks.request === "function") {
        return navigator.locks.request("taaleelah_local_tvrooms_db_lock", async () => fn());
      }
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
      const current = this._getAtPath(this._readRoot(), path);
      setTimeout(() => {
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
      this._simRoomListeners = new Set();
      this._unsubs = [];
      this._heartbeatTimer = null;
      this._hostFailoverTimer = null;
      this._disconnectCancels = [];
      this._deck = [];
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
      this._roomCode = "";
      this._role = "";
      this._lastRoomData = null;
      this._myPartySecret = null;
      this._hostPartyPrivate = null;
      this._hostPartyActions = {};
      this._simHostActive = false;
      this._clearHostPartySubs();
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
          this._syncHostPartyListeners({ code, snapshot, sdk, db, driver, transport });
          // على Firebase الحي: عند تغيّر partyGame/public نُبلّغ متحكّم المُقدّم حتى لا تفوته أي خطوة ليلية أو فحص failsafe
          const isHostNow =
            (this._role === "player" && this._playerRole !== "audience" && snapshot.meta.hostId === this._playerId) ||
            this._isAdminSimulatorHostAllowed();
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
        const pubRound = snapshot.partyGame && snapshot.partyGame.public && snapshot.partyGame.public.roundId;
        if (
          this._role === "player" &&
          this._playerRole !== "audience" &&
          playerId &&
          pubRound &&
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

    _syncHostPartyListeners({ code, snapshot, sdk, db, driver }) {
      const simAllowed = this._isAdminSimulatorHostAllowed();
      if (!simAllowed && (this._role !== "player" || this._playerRole === "audience")) return;
      const isHostNow = simAllowed || Boolean(snapshot && snapshot.meta && snapshot.meta.hostId === this._playerId);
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

          const initialRoom = {
            meta: {
              createdAt: now,
              expiresAt: now + ROOM_TTL_MS,
              hostId: null,
              hostUid: null,
              tvUid: uid || generateId("tv"),
              status: "lobby",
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

          const initialRoom = {
            meta: {
              createdAt: now,
              expiresAt: now + ROOM_TTL_MS,
              hostId: null,
              hostUid: null,
              tvUid: "local_tv",
              status: "lobby",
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
          const playerRecord = {
            id: activePlayerId,
            uid: uid || activePlayerId,
            name: cleanName,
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
          this.savePlayerSession({ roomCode: code, playerId: activePlayerId, name: cleanName, team: cleanTeam, role: cleanRole });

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
          const playerRecord = {
            id: playerId,
            uid: playerId,
            name: cleanName,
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
          this.savePlayerSession({ roomCode: code, playerId, name: cleanName, team: cleanTeam, role: cleanRole });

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
      const gameMeta = TV_ROOM_GAMES.find((g) => g.id === gameId) || TV_ROOM_GAMES[0];
      const cleanSubIds = Array.isArray(selectedSubcategoryIds)
        ? Array.from(new Set(selectedSubcategoryIds.map((x) => String(x || "").trim()).filter(Boolean)))
        : [];
      const deck = buildQuestionDeck(gameMeta.id, categoryId, cleanSubIds);
      this._deck = deck;

      const firstQ = deck[0];
      const now = this.getServerNow();
      const dur = Math.max(5, Math.min(180, Number(durationSec) || gameMeta.defaultTimerSec || 30));
      const roundId = generateId("r");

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

      const nextState = {
        activeGame: gameMeta.id,
        activeGameName: gameMeta.name,
        categoryId: firstQ.categoryId || categoryId || "all",
        selectedMainCategoryId: categoryId || "all",
        selectedSubcategoryIds: cleanSubIds,
        categoryName: firstQ.categoryName || "كل الفئات",
        categoryIcon: firstQ.categoryIcon || gameMeta.icon,
        roundId,
        questionIndex: 0,
        totalQuestions: deck.length,
        questionId: firstQ.id,
        questionText: firstQ.question,
        questionPoints: firstQ.points,
        hintText: firstQ.hint || "",
        answerText: firstQ.answer || "",
        explanationText: firstQ.explanation || "",
        showHint: false,
        showAnswer: false,
        teamNames: resolvedTeamNames,
        teamScores: { A: 0, B: 0 },
        lastAward: null,
        sessionStats: {
          totalQuestionsPlayed: 1,
          totalReactions: Number(prevState.sessionStats && prevState.sessionStats.totalReactions) || 0,
          fastestBuzz: null
        },
        timer: {
          status: "running",
          durationSec: dur,
          remainingSec: dur,
          endsAtServer: now + dur * 1000
        },
        sfx: { type: "reveal", ts: now },
        updatedAt: now
      };

      const nextBuzzer = {
        ...createEmptyBuzzer(roundId),
        open: Boolean(gameMeta.autoOpenBuzzer),
        openedAtServer: gameMeta.autoOpenBuzzer ? now : null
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

      this._recordHostCommand("START_GAME", { gameId: gameMeta.id, categoryId }).catch(() => {});
      return true;
    }

    async endRound({ backToLobby = false } = {}) {
      if (!this._roomCode || !this._isCurrentHost()) return false;
      const now = this.getServerNow();
      const nextStatus = backToLobby ? "lobby" : "ended";

      await this._withFallback(
        async ({ sdk, db }) => {
          await sdk.dbMod.update(sdk.dbMod.ref(db, `tvRooms/${this._roomCode}`), {
            "meta/status": nextStatus,
            "meta/updatedAt": now,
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

      const nextState = {
        ...curState,
        ...(extraStatePatch || {}),
        sessionStats: mergedSessionStats,
        roundId,
        questionIndex: nextIndex,
        totalQuestions: Math.max(this._deck.length, nextIndex + 1),
        questionId: q.id,
        questionText: q.question,
        questionPoints: q.points,
        categoryId: q.categoryId || curState.categoryId,
        categoryName: q.categoryName || curState.categoryName,
        categoryIcon: q.categoryIcon || curState.categoryIcon,
        hintText: q.hint || "",
        answerText: q.answer || "",
        explanationText: q.explanation || "",
        showHint: false,
        showAnswer: false,
        timer: {
          status: "running",
          durationSec: dur,
          remainingSec: dur,
          endsAtServer: now + dur * 1000
        },
        sfx: (extraStatePatch && extraStatePatch.sfx) || { type: isSkip ? "tick" : "reveal", ts: now },
        updatedAt: now
      };

      const nextBuzzer = {
        ...createEmptyBuzzer(roundId),
        open: true,
        openedAtServer: now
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

    async adjustTeamScore(teamKey, delta) {
      if (!this._roomCode || !this._isCurrentHost() || !this._lastRoomData) return false;
      const key = teamKey === "B" ? "B" : "A";
      const curScores = (this._lastRoomData.state && this._lastRoomData.state.teamScores) || { A: 0, B: 0 };
      const nextVal = Math.max(0, (Number(curScores[key]) || 0) + (Number(delta) || 0));
      const now = this.getServerNow();
      await this._updateStatePatch({
        teamScores: {
          A: key === "A" ? nextVal : Number(curScores.A) || 0,
          B: key === "B" ? nextVal : Number(curScores.B) || 0
        },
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

  const engine = new TaaleelahTvRoomSyncEngine();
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
  engine.normalizeArabicText = normalizeArabicText;
  engine.buildQuestionDeck = buildQuestionDeck;

  window.TaaleelahTvRoomSync = engine;
})();
