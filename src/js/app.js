/**
 * المنطق البرمجي الكامل للعبة المسابقات الجماعية "سين جيم" (Seen Jeem)
 * - المرحلة الرابعة (الحزمة الأولى):
 *   1) محرك عدم التكرار عبر الجلسات وملفات المجموعات (SeenJeemHistoryStore)
 *   2) الحفظ التلقائي للمباراة ومكدّس التراجع غير القابل للطفرة لـ 15 خطوة (SeenJeemMatchStore)
 *   3) المنقّي الدفاعي لبيانات الشيت وكاش العمل دون إنترنت وتقرير صحة البنك (SeenJeemSheetSanitizer)
 *   4) التحميل المسبق لصور اللوحة وعدالة مؤقت الذاكرة وحركة الكشف السلسة (SeenJeemImagePreloader)
 */
(function () {
  "use strict";

  const historyStore = window.SeenJeemHistoryStore;
  const sanitizer = window.SeenJeemSheetSanitizer;
  const matchStore = window.SeenJeemMatchStore;
  const finalRoundEngine = window.SeenJeemFinalRound;
  const imagePreloader = window.SeenJeemImagePreloader;
  const liveSync = window.SeenJeemLiveSync;
  const wakeLock = window.SeenJeemWakeLock;
  const flaggedStore = window.SeenJeemFlaggedStore;
  const archiveStore = window.SeenJeemArchiveStore;
  const blitzEngine = window.SeenJeemBlitzMode;
  const charadesEngine = window.SeenJeemCharadesMode;
  const realtimeSync = window.SeenJeemRealtimeSync;
  const realtimeUtils = window.SeenJeemRealtimeUtils;
  const qrGenerator = window.SeenJeemQR;
  const firebaseCfgStore = window.SeenJeemFirebaseConfig;
  const backupManager = window.SeenJeemBackup;
  const resultCardGen = window.SeenJeemResultCard;
  const pwaManager = window.SeenJeemPWA;

  const CUSTOM_CATEGORIES_STORAGE_KEY = "seenJeem_customCategories_v1";
  const REQUIRED_CATEGORIES = 6;
  const ALLOWED_REQUIRED_CATEGORIES = [4, 6, 8, 10];
  const MAIN_TIMER_SECONDS = 60;
  const DEFAULT_MEMORY_SECONDS = 15;
  const DEFAULT_BLUR_LEVEL = 10;
  const DEFAULT_ZOOM_LEVEL = 3.8;
  const CLOSING_REVEAL_DELAY_MS = 1350;
  const POINT_TIERS = [200, 400, 600];

  const UI_SVG_VOLUME_ON = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>';
  const UI_SVG_VOLUME_OFF = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>';
  const UI_SVG_USER = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>';
  const UI_SVG_TROPHY = '<svg class="ui-icon winner-trophy-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"></path><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"></path><path d="M4 22h16"></path><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"></path><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"></path><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"></path></svg>';
  const UI_SVG_HANDSHAKE = '<svg class="ui-icon winner-trophy-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="m11 17 2 2a1 1 0 1 0 3-3"></path><path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4"></path><path d="m21 3 1 11h-2"></path><path d="M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3"></path><path d="M3 4h8"></path></svg>';

  function uiIcon(name, className = "ui-icon") {
    if (window.TaaleelahIcons && typeof window.TaaleelahIcons.getIcon === "function") {
      return window.TaaleelahIcons.getIcon(name, className);
    }
    return "";
  }

  function getCategorySvgIcon(category) {
    const groupId = typeof resolveCategoryGroup === "function" ? resolveCategoryGroup(category) : "";
    const map = {
      "movies-series": "film",
      "arab-countries": "globe",
      jordan: "flag",
      islamic: "moon",
      "culture-geo": "globe",
      "science-tech": "lightbulb",
      entertainment: "music",
      football: "trophy",
      sports: "award",
      lifestyle: "sparkles",
      puzzles: "brain",
      visual: "eye",
      charades: "drama"
    };
    return uiIcon(map[groupId] || "target");
  }

  const VISUAL_TYPE_META = {
    normal: null,
    blur: { icon: "🌫️", iconName: "cloud-fog", label: "صورة مغبّشة" },
    zoom: { icon: "🔎", iconName: "zoom-in", label: "صورة مُقرّبة" },
    invert: { icon: "🎨", iconName: "palette", label: "ألوان معكوسة" },
    silhouette: { icon: "👤", iconName: "user", label: "تحدي الظل" },
    memory: { icon: "🧠", iconName: "brain", label: "اختبار الذاكرة" },
    differences: { icon: "🔍", iconName: "search", label: "أوجد الفروقات" },
    "spot-diff": { icon: "👀", iconName: "eye", label: "أوجد الفروقات" },
    audio: { icon: "🎵", iconName: "music", label: "تحدي صوتي" },
    video: { icon: "🎬", iconName: "film", label: "فيديو مشهد" },
    "multi-image": { icon: "🔗", iconName: "link", label: "اربط الصور" },
    "who-am-i": { icon: "🕵️", iconName: "detective", label: "من أنا؟ — تحدي 600" }
  };

  const MASKED_VISUAL_TYPES = new Set(["blur", "zoom", "invert", "silhouette"]);
  const PROGRESSIVE_BLUR_DURATION_MS = 12000;
  const PROGRESSIVE_BLUR_MAX_PX = 18;
  const PROGRESSIVE_BLUR_BONUS_CUTOFF_PCT = 85;
  const PROGRESSIVE_BLUR_BONUS_POINTS = 100;
  const BLITZ_TRAP_TIMER_SECONDS = 10;
  const CALLOUT_CHALLENGE_BONUS = 100;
  const SPECIALIZED_VISUAL_TYPES_NO_PROGRESSIVE_BLUR = new Set([
    "blur",
    "zoom",
    "invert",
    "silhouette",
    "memory",
    "spot-diff",
    "differences",
    "multi-image",
    "audio",
    "video"
  ]);

  /** @type {Array<{ id: string, label: string, icon: string }>} */
  const CATEGORY_GROUPS = [
    { id: "all", label: "الكل", icon: "✨" },
    { id: "movies-series", label: "أفلام ومسلسلات", icon: "🎬" },
    { id: "arab-countries", label: "الدول العربية", icon: "🌍" },
    { id: "jordan", label: "الأردن", icon: "🇯🇴" },
    { id: "islamic", label: "إسلاميات", icon: "🕌" },
    { id: "culture-geo", label: "ثقافة وجغرافيا وتاريخ", icon: "🌍" },
    { id: "science-tech", label: "علوم وتقنية وطب", icon: "🔬" },
    { id: "entertainment", label: "فنون وترفيه وذكريات", icon: "🎬" },
    { id: "football", label: "كرة القدم", icon: "⚽" },
    { id: "sports", label: "رياضات أخرى", icon: "🏅" },
    { id: "lifestyle", label: "لايف ستايل", icon: "✨" },
    { id: "puzzles", label: "ألغاز وتحديات ذكاء", icon: "🧩" },
    { id: "visual", label: "تحديات بصرية وصور", icon: "👁️" },
    { id: "charades", label: "من غير كلام", icon: "🎭" }
  ];

  const MOVIES_SERIES_SUBGROUP_IDS = new Set(["egyptian-art", "syrian-art", "foreign-cinema"]);

  const VALID_CATEGORY_GROUP_IDS = new Set(
    CATEGORY_GROUPS.filter((g) => g.id !== "all").map((g) => g.id)
  );

  const GROUP_FALLBACK_COLORS = {
    "movies-series": "#ec4899",
    "arab-countries": "#10b981",
    jordan: "#ef4444",
    islamic: "#14b8a6",
    "culture-geo": "#06b6d4",
    "science-tech": "#8b5cf6",
    entertainment: "#ec4899",
    football: "#16a34a",
    sports: "#10b981",
    lifestyle: "#f59e0b",
    puzzles: "#f59e0b",
    visual: "#6366f1",
    charades: "#f97316"
  };

  function getCategoryAccentColor(category, resolvedGroupId) {
    if (category && typeof category.color === "string" && category.color.trim()) {
      return category.color.trim();
    }
    const groupId = resolvedGroupId || resolveCategoryGroup(category);
    return GROUP_FALLBACK_COLORS[groupId] || "#06b6d4";
  }

  function formatRemainingCategoriesHint(remaining) {
    if (remaining === 1) return "اختر فئة إضافية واحدة";
    if (remaining === 2) return "اختر فئتين إضافيتين";
    return `اختر ${remaining} فئات إضافية`;
  }

  const VISUAL_GROUP_MODES = new Set(["blur", "zoom", "spot-diff", "memory", "multi-image"]);

  const CATEGORY_GROUP_ID_FALLBACK = {
    jordan: [
      "sh2-jo",
      "sh12-amman",
      "sh8-jo-dial",
      "sh7-arab-geo",
      "sh18-jo-gov",
      "sh18-badia",
      "sh18-dialects",
      "sh18-leaders",
      "bank-jordan"
    ],
    islamic: [
      "sh2-isl",
      "sh12-prophets",
      "sh18-sahaba",
      "sh18-battles",
      "sh18-quran",
      "sh18-andalus",
      "sh18-ramadan",
      "sh18-scholars",
      "bank-islamic"
    ],
    "culture-geo": [
      "sh1-geo",
      "sh1-hist",
      "sh7-landmarks",
      "sh8-records",
      "sh8-cultures",
      "sh9-travel",
      "sh10-firsts",
      "sh1-arab-lit",
      "sh9-quotes",
      "sh3-prov",
      "sh6-cur",
      "sh6-brands",
      "geography",
      "history",
      "general"
    ],
    "science-tech": [
      "sh1-sci",
      "sh1-tech",
      "sh7-inventions",
      "sh13-ai",
      "sh2-med",
      "sh8-firstaid",
      "sh8-psych",
      "sh6-animals",
      "sh13-oceans",
      "science",
      "technology",
      "bank-medical"
    ],
    entertainment: [
      "sh3-drama",
      "sh6-cinema",
      "sh12-turkish",
      "sh7-music",
      "sh3-cart",
      "sh12-90s",
      "sh7-gaming",
      "sh11-lyrics"
    ],
    football: [
      "sh3-fb",
      "sh17-wc",
      "sh17-ucl",
      "sh17-arab-fb",
      "sh17-fb-rec"
    ],
    sports: [
      "sh6-sports",
      "sh17-combat",
      "sh17-f1",
      "sh17-fitness",
      "sports"
    ],
    lifestyle: [
      "sh2-cars",
      "sh2-food",
      "sh13-coffee",
      "sh13-perfume",
      "sh17-sweets",
      "sh17-spices",
      "sh17-luxury",
      "sh17-traffic",
      "bank-cars"
    ],
    puzzles: [
      "sh3-rid",
      "sh12-hazazeer",
      "sh13-detective",
      "sh9-math",
      "sh9-tf",
      "sh9-odd",
      "sh11-emoji",
      "sh11-who",
      "sh11-older",
      "sh11-list3",
      "riddles"
    ]
  };

  const CATEGORY_ID_TO_GROUP_MAP = new Map();
  Object.entries(CATEGORY_GROUP_ID_FALLBACK).forEach(([groupId, ids]) => {
    ids.forEach((id) => CATEGORY_ID_TO_GROUP_MAP.set(id, groupId));
  });

  const CATEGORY_ALIAS_MAP = {
    "جغرافيا": "عواصم وجغرافيا",
    "علوم": "علوم وفضاء",
    "تاريخ": "تاريخ وحضارات",
    "تقنية": "تكنولوجيا واختراعات"
  };

  function normalizeArabicText(text) {
    if (typeof text !== "string") return "";
    return text
      .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
      .replace(/[أإآ]/g, "ا")
      .trim()
      .replace(/\s+/g, " ");
  }

  const CLASSIC_VISUAL_MIX_ID = "classic-visual-mix";
  const CLASSIC_VISUAL_MIX_SOURCE_IDS = [
    "visual-challenge",
    "blur-images",
    "extreme-zoom",
    "memory-images",
    "spot-the-difference",
    "multi-image-connect"
  ];

  const LOCAL_VISUAL_CATEGORY_NAMES = new Set(
    ["تحدي الصور", "اربط الصور", "صورة مغبشة", "أوجد الفرق", "زوم شديد", "ذاكرة الصورة", "تحديات بصرية منوعة"].map(
      normalizeArabicText
    )
  );

  const CATEGORY_NAME_TO_GROUP_MAP = new Map(
    [
      ["رياضة", "sports"],
      ["ألغاز وأمثال", "puzzles"],
      ["معلومات عامة", "culture-geo"],
      ["الأردن ومعالمه", "jordan"],
      ["ثقافة إسلامية", "islamic"],
      ["علوم", "science-tech"],
      ["تقنية", "science-tech"],
      ["طب وصحة", "science-tech"],
      ["عالم السيارات", "lifestyle"]
    ].map(([name, groupId]) => [normalizeArabicText(name), groupId])
  );

  const CHARADES_NAME_PREFIX = normalizeArabicText("من غير كلام");

  function resolveCategoryGroup(category) {
    if (!category || typeof category !== "object") {
      return "culture-geo";
    }

    if (
      category._isArabCountryShell ||
      category.isArabCountrySubcategory ||
      (window.SeenJeemCategoryThemes &&
        typeof window.SeenJeemCategoryThemes.isArabCountryCategoryId === "function" &&
        window.SeenJeemCategoryThemes.isArabCountryCategoryId(category.id))
    ) {
      return "arab-countries";
    }

    const rawGroupVal =
      typeof category.group === "string" && category.group.trim()
        ? category.group
        : typeof category.groupId === "string" && category.groupId.trim()
          ? category.groupId
          : "";
    if (rawGroupVal) {
      let explicitGroup = rawGroupVal.trim().toLowerCase();
      if (MOVIES_SERIES_SUBGROUP_IDS.has(explicitGroup)) {
        return "movies-series";
      }
      if (
        (explicitGroup === "jordan-arab" || explicitGroup === "sports-life") &&
        window.SeenJeemCategoryBrowser &&
        typeof window.SeenJeemCategoryBrowser.classifyLegacyMergedGroup === "function"
      ) {
        explicitGroup = window.SeenJeemCategoryBrowser.classifyLegacyMergedGroup(explicitGroup, category);
      }
      if (VALID_CATEGORY_GROUP_IDS.has(explicitGroup)) {
        return explicitGroup;
      }
    }
    if (window.SeenJeemCategoryBrowser && typeof window.SeenJeemCategoryBrowser.resolveSubGroupInfo === "function") {
      const subMeta = window.SeenJeemCategoryBrowser.resolveSubGroupInfo(category);
      if (subMeta && subMeta.parentMainId) {
        return subMeta.parentMainId;
      }
    }

    const catId = typeof category.id === "string" ? category.id.trim() : "";
    const catName = typeof category.name === "string" ? category.name.trim() : "";
    const normName = normalizeArabicText(catName);

    if (catId.startsWith("fb-")) {
      return "football";
    }

    if (
      catId.startsWith("mgk-") ||
      catName.startsWith("من غير كلام") ||
      normName.startsWith(CHARADES_NAME_PREFIX)
    ) {
      return "charades";
    }

    if (catId.startsWith("sh5-flags-") || LOCAL_VISUAL_CATEGORY_NAMES.has(normName)) {
      return "visual";
    }

    if (Array.isArray(category.questions) && category.questions.length > 0) {
      const visualQuestionsCount = category.questions.filter((q) => {
        const vt = typeof q?.visualType === "string" ? q.visualType.trim().toLowerCase() : "";
        return VISUAL_GROUP_MODES.has(vt);
      }).length;
      if (visualQuestionsCount > category.questions.length / 2) {
        return "visual";
      }
    }

    if (CATEGORY_ID_TO_GROUP_MAP.has(catId)) {
      return CATEGORY_ID_TO_GROUP_MAP.get(catId);
    }

    if (CATEGORY_NAME_TO_GROUP_MAP.has(normName)) {
      return CATEGORY_NAME_TO_GROUP_MAP.get(normName);
    }

    return "culture-geo";
  }

  const NORMALIZED_CATEGORY_ALIAS_MAP = new Map(
    Object.entries(CATEGORY_ALIAS_MAP).map(([alias, canonical]) => [
      normalizeArabicText(alias),
      normalizeArabicText(canonical)
    ])
  );

  function normalizeCategoryName(name) {
    if (typeof name !== "string") return "";
    const trimmed = name.trim().replace(/\s+/g, " ");
    const aliased = CATEGORY_ALIAS_MAP[trimmed] || trimmed;
    const normalized = normalizeArabicText(aliased);
    return NORMALIZED_CATEGORY_ALIAS_MAP.get(normalized) ?? normalized;
  }

  /* =========================================================
     حالة التطبيق (Application State)
     ========================================================= */
  const state = {
    baseCategories: [],
    extraCategories: [],
    customCategories: [],
    sheetsCategories: [],
    sheetsLoading: false,
    lastSheetsSyncAt: null,
    sheetsSourceState: "local", // "local" | "cache" | "live" | "offline-cache"
    localDiagnostics: { cleanedRowsCount: 0, duplicateCount: 0, duplicateIds: [] },
    sheetsDiagnostics: { cleanedRowsCount: 0, duplicateCount: 0, duplicateIds: [] },
    mergeDuplicates: [],
    allCategories: [],
    categoryIdRedirect: new Map(),

    selectedCategoryIds: [],
    activeCategoryGroup: "all",
    searchQuery: "",
    hideCompleted: false,
    bankSearchQuery: "",
    activeBankAdminTab: "overview",
    newProfileFormOpen: false,
    tacticalPanelOpen: false,
    setupSettings: matchStore.loadSavedSettings(),
    preferredDoubleCount: Math.max(1, matchStore.loadSavedSettings().doubleCount || 1),
    preferredSwapCount: Math.max(1, matchStore.loadSavedSettings().swapCount || 1),
    pendingConfirmAction: null,
    pendingSavedMatch: null,

    // حالة الجولة الحالية وإعدادات وسائل المساعدة المعتمدة فيها
    matchSettings: matchStore.getDefaultSettings(),
    teams: [
      {
        id: "team-0",
        name: "الفريق الأول",
        score: 0,
        powerups: { doubleLeft: 1, swapLeft: 1 },
        lifelines: { double: false, twoAnswers: false, callFriend: false }
      },
      {
        id: "team-1",
        name: "الفريق الثاني",
        score: 0,
        powerups: { doubleLeft: 1, swapLeft: 1 },
        lifelines: { double: false, twoAnswers: false, callFriend: false }
      }
    ],
    activeTurn: 0,
    doubleArmed: false,
    lastRenderedScores: [0, 0],
    momentum: { streaks: [0, 0], maxDeficits: [0, 0] },
    momentumUndoById: new Map(),
    boardCategories: [],
    answeredThisRound: 0,
    matchEvents: [],
    activeAnalyticsTab: "overview",

    // حالة وضع الشاشتين (Dual-Screen Host & TV Display)
    dualScreen: {
      connected: false,
      audioRoute: liveSync ? liveSync.getAudioRoute() : "display",
      closingPreviewQuestion: null
    },

    // حالة نافذة السؤال الحالية
    currentQ: null,
    preQuestionSnapshot: null,
    closingRevealTimeout: null,
    charadesHoldActive: false,
    questionImageRequestId: 0,
    answerImageRequestId: 0,
    questionImageRetryCount: 0,
    answerImageRetryCount: 0,
    currentAnswerImgSrc: "",

    timerInterval: null,
    timerRemaining: MAIN_TIMER_SECONDS,
    timerMax: MAIN_TIMER_SECONDS,
    timerRunning: false,
    timerMode: "main", // "main" | "charades" | "steal" | "ended" | "waiting-memory"
    _autoPausedByVisibility: false,
    _autoPausedTimerKind: null, // "question" | "final" | "blitz" | "csolo" | null
    _pendingTurnHighlightTeamIdx: null,
    _turnPulseTimeout: null,

    // حالة مؤقت الذاكرة (لنوع memory)
    memoryInterval: null,
    memoryRemaining: DEFAULT_MEMORY_SECONDS,
    memoryTotal: DEFAULT_MEMORY_SECONDS,
    memoryPhase: null, // "ready" | "loading" | "viewing" | "question" | null

    // حالة عارض التكبير (Lightbox)
    lightbox: {
      items: [],
      index: 0
    },

    // حالة أدوات الحزمة الرابعة والخامسة (مراجعة الأسئلة، النسخ الاحتياطي، الصوت، التحكيم، الجولة النهائية)
    flagDrawerOpen: false,
    selectedFlagReason: "wrong-answer",
    pendingBackupData: null,
    backupRestoreMode: "merge",
    audioMixerOpen: false,
    refereeAdjustments: [],
    refereePopoverTeamIdx: null,
    finalRound: null,
    finalTimerInterval: null,
    // حالة الحزمة السادسة (الثيم، مقياس التلفزيون، شاشة الاستراحة، وبطاقة النتيجة)
    theme: matchStore ? matchStore.loadTheme() : "original",
    tvScale: matchStore ? matchStore.loadTvScale() : 100,
    intermission: matchStore
      ? matchStore.getDefaultIntermission()
      : { active: false, message: "استراحة قصيرة — نعود بعد قليل", durationMinutes: 0, totalSeconds: 0, remainingSeconds: 0 },
    intermissionInterval: null,
    intermissionSelectedMinutes: 0,
    currentResultCardBlob: null,
    currentResultCardUrl: "",
    currentResultCardPrefix: "seen-jeem-result",
    customResultCardPayload: null,
    resultCardFormat: "story",
    resultCardRenderSeq: 0,
    // حالة الحزمة السابعة (المعرف الفريد للمباراة، البرق السريع، من غير كلام المستقل، قاعة المشاهير)
    matchId: "",
    activeTournamentMatch: null,
    blitz: null,
    blitzTimerInterval: null,
    blitzConfig: { teamCount: 1, durationSeconds: 60, roundsPerTeam: 1, groupId: "all" },
    blitzLastFeedback: null,
    charadesSolo: null,
    csoloTimerInterval: null,
    csoloConfig: { teamCount: 2, durationSeconds: 90, roundsPerTeam: 3, skipLimit: 2, selectedCategoryIds: [] },
    csoloHoldActive: false,
    csoloLastFeedback: null,
    hofModeFilter: "all",
    hofActiveView: "seen-jeem",
    audioChallenge: {
      route: "display", // "display" (افتراضي مانع للصدى عند اتصال التلفزيون) | "host"
      status: {
        playing: false,
        teaserActive: false,
        currentTime: 0,
        duration: 0,
        volume: 0.85,
        autoplayBlocked: false,
        error: ""
      }
    },
    videoScene: {
      controller: null,
      hasError: false,
      timerPendingVideoEnd: false
    },
    // حالة الحزمة التاسعة والعاشرة (الغرفة اللاسلكية عبر Firebase + تحصين الحزمة وإدارة الأجهزة)
    timerStatus: "idle", // "idle" | "running" | "paused" | "finished" | "unlimited"
    timerDurationMs: 0,
    timerEndAtMs: null,
    timerRemainingMs: 0,
    memoryTimerStatus: "idle",
    memoryTimerDurationMs: 0,
    memoryTimerEndAtMs: null,
    memoryTimerRemainingMs: 0,
    wireless: {
      active: false,
      connected: false,
      roomCode: "",
      hostToken: "",
      remoteUrl: "",
      playerUrl: "",
      showQrOnTv: false,
      hostQrHidden: false,
      settingsOpen: false,
      joinLocked: false,
      maxDevicesPerTeam: 0, // 0 = غير محدود | 1 = جهاز واحد لكل فريق
      stats: { writes: 0, skippedWrites: 0, bytesSent: 0, kbSent: 0, mediaUploads: 0 },
      buzzer: {
        state: "locked", // "locked" | "open" | "buzzed"
        roundId: "",
        winnerTeamIdx: null,
        winnerTeamName: "",
        runnerUpDeltaMs: null
      },
      playersMap: {},
      receivedWagers: {},
      allPlay: {
        active: false,
        phase: "idle", // "idle" | "open" | "revealed"
        questionId: "",
        answers: {}, // { [teamIdx]: { teamIdx, text, submittedAt, manual } }
        judgments: {} // { [teamIdx]: true | false | null }
      }
    }
  };

  /* =========================================================
     عناصر الواجهة (DOM References)
     ========================================================= */
  const dom = {
    // الشاشات
    setupScreen: document.getElementById("setup-screen"),
    gameScreen: document.getElementById("game-screen"),
    toastContainer: document.getElementById("toast-container"),
    stealConfettiCanvas: document.getElementById("steal-confetti-canvas"),

    // شاشة الإعداد ومُبدّل المجموعات وقسم وسائل المساعدة التكتيكية
    offlineStatusBadge: document.getElementById("offline-status-badge"),
    offlineStatusBadgeGame: document.getElementById("offline-status-badge-game"),
    btnInstallPwa: document.getElementById("btn-install-pwa"),
    btnAudioMixerSetup: document.getElementById("btn-audio-mixer-setup"),
    btnAudioMixerGame: document.getElementById("btn-audio-mixer-game"),
    btnToggleSoundSetup: document.getElementById("btn-toggle-sound-setup"),
    setupVolumeSlider: document.getElementById("setup-volume-slider"),
    setupVolumePct: document.getElementById("setup-volume-pct"),
    gameVolumeSlider: document.getElementById("game-volume-slider"),
    gameVolumePct: document.getElementById("game-volume-pct"),
    teamCountSelector: document.getElementById("team-count-selector"),
    teamsInputsGrid: document.getElementById("teams-inputs-grid"),
    teamsVsDivider: document.getElementById("teams-vs-divider"),
    team1Input: document.getElementById("team1-input"),
    team2Input: document.getElementById("team2-input"),
    team3Input: document.getElementById("team3-input"),
    team4Input: document.getElementById("team4-input"),
    teamInputCard3: document.getElementById("team-input-card-3"),
    teamInputCard4: document.getElementById("team-input-card-4"),
    tacticalSetupPanel: document.getElementById("tactical-setup-panel"),
    btnToggleTacticalPanel: document.getElementById("btn-toggle-tactical-panel"),
    tacticalSummaryPills: document.getElementById("tactical-summary-pills"),
    tacticalPanelBody: document.getElementById("tactical-panel-body"),
    tacticalCardHint: document.getElementById("tactical-card-hint"),
    tacticalCardDouble: document.getElementById("tactical-card-double"),
    tacticalCardSwap: document.getElementById("tactical-card-swap"),
    tacticalCardSteal: document.getElementById("tactical-card-steal"),
    tacticalCardMainTimer: document.getElementById("tactical-card-main-timer"),
    tacticalCardProgressiveBlur: document.getElementById("tactical-card-progressive-blur"),
    tacticalCardHiddenTwists: document.getElementById("tactical-card-hidden-twists"),
    tacticalCardWakelock: document.getElementById("tactical-card-wakelock"),
    toggleHintEnabled: document.getElementById("toggle-hint-enabled"),
    toggleDoubleEnabled: document.getElementById("toggle-double-enabled"),
    toggleSwapEnabled: document.getElementById("toggle-swap-enabled"),
    toggleStealEnabled: document.getElementById("toggle-steal-enabled"),
    toggleProgressiveBlur: document.getElementById("toggle-progressive-blur"),
    toggleHiddenTwists: document.getElementById("toggle-hidden-twists"),
    toggleWakelockEnabled: document.getElementById("toggle-wakelock-enabled"),
    wakelockStatusNote: document.getElementById("wakelock-status-note"),
    btnResetTacticalDefaults: document.getElementById("btn-reset-tactical-defaults"),
    profileSwitcherBar: document.getElementById("profile-switcher-bar"),
    profilePillsList: document.getElementById("profile-pills-list"),
    btnToggleNewProfile: document.getElementById("btn-toggle-new-profile"),
    newProfileForm: document.getElementById("new-profile-form"),
    newProfileInput: document.getElementById("new-profile-input"),
    btnSaveNewProfile: document.getElementById("btn-save-new-profile"),
    btnCancelNewProfile: document.getElementById("btn-cancel-new-profile"),

    selectionCounter: document.getElementById("selection-counter"),
    selectedCount: document.getElementById("selected-count"),
    categoryGroupsBar: document.getElementById("category-groups-bar"),
    categorySearchInput: document.getElementById("category-search-input"),
    btnClearSearch: document.getElementById("btn-clear-search"),
    btnHideCompleted: document.getElementById("btn-hide-completed"),
    btnClearSelections: document.getElementById("btn-clear-selections"),
    setupCategoriesGrid: document.getElementById("setup-categories-grid"),
    playedSummary: document.getElementById("played-summary"),
    btnSyncSheets: document.getElementById("btn-sync-sheets"),
    sheetsStatusBar: document.getElementById("sheets-status-bar"),
    sheetsStatusSpinner: document.getElementById("sheets-status-spinner"),
    sheetsStatusText: document.getElementById("sheets-status-text"),
    btnOpenBankManager: document.getElementById("btn-open-bank-manager"),
    btnBalancedCategories: document.getElementById("btn-balanced-categories"),
    btnRandomCategories: document.getElementById("btn-random-categories"),
    btnResetHistory: document.getElementById("btn-reset-history"),
    btnStartGame: document.getElementById("btn-start-game"),
    btnStartGameLabel: document.getElementById("btn-start-game-label"),

    // الشريط العلوي للوحة اللعب وزر التراجع (يدعم 2-4 فرق)
    scoreboardTeamsGrid: document.getElementById("scoreboard-teams-grid"),
    boardRemainingPill: document.getElementById("board-remaining-pill"),
    btnUndoAction: document.getElementById("btn-undo-action"),
    undoStepsBadge: document.getElementById("undo-steps-badge"),
    btnSwitchTurn: document.getElementById("btn-switch-turn"),
    btnEndRound: document.getElementById("btn-end-round"),
    btnReturnSetup: document.getElementById("btn-return-setup"),
    btnToggleSound: document.getElementById("btn-toggle-sound"),
    btnToggleFullscreen: document.getElementById("btn-toggle-fullscreen"),
    btnOpenTvDisplay: document.getElementById("btn-open-tv-display"),
    dualScreenStatusBar: document.getElementById("dual-screen-status-bar"),
    dualScreenStatusPill: document.getElementById("dual-screen-status-pill"),
    btnToggleAudioRoute: document.getElementById("btn-toggle-audio-route"),
    btnResyncTv: document.getElementById("btn-resync-tv"),
    btnCloseTv: document.getElementById("btn-close-tv"),
    gameBoardGrid: document.getElementById("game-board-grid"),

    // نافذة السؤال والوسائط البصرية ووضع «من غير كلام» والسرقة ولوحة تحكم المقدّم
    questionModal: document.getElementById("question-modal"),
    qModalScrollBody: document.getElementById("q-modal-scroll-body"),
    questionBodyBox: document.getElementById("question-body-box"),
    modalCategoryIcon: document.getElementById("modal-category-icon"),
    modalCategoryName: document.getElementById("modal-category-name"),
    modalPointsPill: document.getElementById("modal-points-pill"),
    modalVisualTypePill: document.getElementById("modal-visual-type-pill"),
    modalTurnBadge: document.getElementById("modal-turn-badge"),
    modalActiveTeamName: document.getElementById("modal-active-team-name"),

    stealStatusBanner: document.getElementById("steal-status-banner"),
    stealBannerText: document.getElementById("steal-banner-text"),
    stealBannerPtsBadge: document.getElementById("steal-banner-pts-badge"),
    stealTeamSelector: document.getElementById("steal-team-selector"),

    hostTvStatusBar: document.getElementById("host-tv-status-bar"),
    hostTvVisibilityPill: document.getElementById("host-tv-visibility-pill"),
    hostTvMaskPill: document.getElementById("host-tv-mask-pill"),
    btnHostCockpitUndo: document.getElementById("btn-host-cockpit-undo"),
    hostCockpitCard: document.getElementById("host-cockpit-card"),
    hostCockpitCharadesTag: document.getElementById("host-cockpit-charades-tag"),
    hostCockpitAnswerText: document.getElementById("host-cockpit-answer-text"),
    hostCockpitHintRow: document.getElementById("host-cockpit-hint-row"),
    hostCockpitHintText: document.getElementById("host-cockpit-hint-text"),
    btnHostProjectHint: document.getElementById("btn-host-project-hint"),
    hostCockpitExpRow: document.getElementById("host-cockpit-exp-row"),
    hostCockpitExpLabel: document.getElementById("host-cockpit-exp-label"),
    hostCockpitExpText: document.getElementById("host-cockpit-exp-text"),

    timerSection: document.getElementById("timer-section"),
    timerDisplay: document.getElementById("timer-display"),
    timerModeLabel: document.getElementById("timer-mode-label"),
    timerProgressBar: document.getElementById("timer-progress-bar"),
    btnTimerToggle: document.getElementById("btn-timer-toggle"),
    timerToggleIcon: document.getElementById("timer-toggle-icon"),
    timerToggleText: document.getElementById("timer-toggle-text"),
    btnTimerReset: document.getElementById("btn-timer-reset"),

    activeLifelinesBanners: document.getElementById("active-lifelines-banners"),

    // عناصر وضع «من غير كلام» (CharadesQuestionView)
    charadesView: document.getElementById("charades-view"),
    charadesHeaderCard: document.getElementById("charades-header-card"),
    charadesEyebrowText: document.getElementById("charades-eyebrow-text"),
    charadesTopicTitle: document.getElementById("charades-topic-title"),
    charadesWordCountPill: document.getElementById("charades-word-count-pill"),
    charadesActorStage: document.getElementById("charades-actor-stage"),
    charadesDecoyCard: document.getElementById("charades-decoy-card"),
    charadesSecretCard: document.getElementById("charades-secret-card"),
    charadesSecretAnswer: document.getElementById("charades-secret-answer"),
    charadesSecretExplanation: document.getElementById("charades-secret-explanation"),
    btnHoldRevealSecret: document.getElementById("btn-hold-reveal-secret"),
    btnHoldRevealLabel: document.getElementById("btn-hold-reveal-label"),
    charadesTimerBox: document.getElementById("charades-timer-box"),
    charadesDurationPills: document.getElementById("charades-duration-pills"),
    charadesTimerDisplay: document.getElementById("charades-timer-display"),
    charadesTimerStatus: document.getElementById("charades-timer-status"),
    charadesTimerProgress: document.getElementById("charades-timer-progress"),
    btnCharadesTimerToggle: document.getElementById("btn-charades-timer-toggle"),
    charadesTimerToggleIcon: document.getElementById("charades-timer-toggle-icon"),
    charadesTimerToggleText: document.getElementById("charades-timer-toggle-text"),
    btnCharadesTimerReset: document.getElementById("btn-charades-timer-reset"),

    memoryReadyPanel: document.getElementById("memory-ready-panel"),
    btnMemoryStart: document.getElementById("btn-memory-start"),
    memoryCountdownPanel: document.getElementById("memory-countdown-panel"),
    memoryLockedPanel: document.getElementById("memory-locked-panel"),
    memorySecondsDisplay: document.getElementById("memory-seconds-display"),
    memoryProgressBar: document.getElementById("memory-progress-bar"),
    btnMemorySkip: document.getElementById("btn-memory-skip"),
    modalQuestionText: document.getElementById("modal-question-text"),
    modalQuestionImageWrap: document.getElementById("modal-question-image-wrap"),
    visualImageStage: document.getElementById("visual-image-stage"),
    visualImageSkeleton: document.getElementById("visual-image-skeleton"),
    visualLoadingLabel: document.getElementById("visual-loading-label"),
    visualImageError: document.getElementById("visual-image-error"),
    btnRetryVisualImage: document.getElementById("btn-retry-visual-image"),
    btnSkipBrokenMemory: document.getElementById("btn-skip-broken-memory"),
    modalQuestionImage: document.getElementById("modal-question-image"),
    singleImageZoomHint: document.getElementById("single-image-zoom-hint"),
    progressiveBlurBar: document.getElementById("progressive-blur-bar"),
    progressiveBlurPct: document.getElementById("progressive-blur-pct"),
    progressiveBlurFill: document.getElementById("progressive-blur-fill"),
    progressiveBlurBonusPill: document.getElementById("progressive-blur-bonus-pill"),
    btnInstantClearBlur: document.getElementById("btn-instant-clear-blur"),
    blurControlsWrap: document.getElementById("blur-controls-wrap"),
    btnReduceBlur: document.getElementById("btn-reduce-blur"),
    zoomControlsWrap: document.getElementById("zoom-controls-wrap"),
    btnReduceZoom: document.getElementById("btn-reduce-zoom"),
    spotDiffBadgeWrap: document.getElementById("spot-diff-badge-wrap"),
    spotDiffCountBadge: document.getElementById("spot-diff-count-badge"),
    modalMultiImagesWrap: document.getElementById("modal-multi-images-wrap"),

    // شريط الأدوات التكتيكية داخل السؤال
    questionTacticalBar: document.getElementById("question-tactical-bar"),
    questionHintWrap: document.getElementById("question-hint-wrap"),
    btnShowHint: document.getElementById("btn-show-hint"),
    btnShowHintText: document.getElementById("btn-show-hint-text"),
    whoAmIClueWrap: document.getElementById("who-am-i-clue-wrap"),
    btnWhoAmIClue: document.getElementById("btn-who-am-i-clue"),
    btnWhoAmIClueText: document.getElementById("btn-who-am-i-clue-text"),
    whoAmICluesList: document.getElementById("who-am-i-clues-list"),
    questionSwapWrap: document.getElementById("question-swap-wrap"),
    btnSwapQuestion: document.getElementById("btn-swap-question"),
    btnSwapQuestionText: document.getElementById("btn-swap-question-text"),
    swapUnavailableNote: document.getElementById("swap-unavailable-note"),
    questionHintBox: document.getElementById("question-hint-box"),

    answerSection: document.getElementById("answer-section"),
    modalAnswerText: document.getElementById("modal-answer-text"),
    modalAnswerExplanation: document.getElementById("modal-answer-explanation"),
    modalAnswerImageWrap: document.getElementById("modal-answer-image-wrap"),
    answerImageStage: document.getElementById("answer-image-stage"),
    answerImageSkeleton: document.getElementById("answer-image-skeleton"),
    answerImageError: document.getElementById("answer-image-error"),
    btnRetryAnswerImage: document.getElementById("btn-retry-answer-image"),
    modalAnswerImage: document.getElementById("modal-answer-image"),
    answerImageZoomHint: document.getElementById("answer-image-zoom-hint"),

    awardButtonsGrid: document.getElementById("award-buttons-grid"),
    btnAwardTeam1: document.getElementById("btn-award-team1"),
    btnAwardTeam2: document.getElementById("btn-award-team2"),
    btnAwardNone: document.getElementById("btn-award-none"),
    awardTeam1Label: document.getElementById("award-team1-label"),
    awardTeam2Label: document.getElementById("award-team2-label"),
    awardTeam1Pts: document.getElementById("award-team1-pts"),
    awardTeam2Pts: document.getElementById("award-team2-pts"),

    preRevealActions: document.getElementById("pre-reveal-actions"),
    postRevealActions: document.getElementById("post-reveal-actions"),
    stealOfferActions: document.getElementById("steal-offer-actions"),
    stealOfferPrompt: document.getElementById("steal-offer-prompt"),
    btnOpenSteal: document.getElementById("btn-open-steal"),
    btnOpenStealLabel: document.getElementById("btn-open-steal-label"),
    btnSkipStealClose: document.getElementById("btn-skip-steal-close"),
    btnCancelStealOffer: document.getElementById("btn-cancel-steal-offer"),
    stealActiveActions: document.getElementById("steal-active-actions"),
    stealActivePrompt: document.getElementById("steal-active-prompt"),
    btnStealSuccess: document.getElementById("btn-steal-success"),
    btnStealSuccessLabel: document.getElementById("btn-steal-success-label"),
    btnStealFail: document.getElementById("btn-steal-fail"),
    btnStealPeekAnswer: document.getElementById("btn-steal-peek-answer"),
    closingRevealActions: document.getElementById("closing-reveal-actions"),
    btnFinishClosingReveal: document.getElementById("btn-finish-closing-reveal"),
    btnCancelQuestion: document.getElementById("btn-cancel-question"),
    btnFlagQuestion: document.getElementById("btn-flag-question"),
    btnFlagQuestionLabel: document.getElementById("btn-flag-question-label"),
    flagQuestionDrawer: document.getElementById("flag-question-drawer"),
    btnCloseFlagDrawer: document.getElementById("btn-close-flag-drawer"),
    flagReasonChips: document.getElementById("flag-reason-chips"),
    flagNoteInput: document.getElementById("flag-note-input"),
    btnSaveFlag: document.getElementById("btn-save-flag"),
    btnRemoveFlag: document.getElementById("btn-remove-flag"),
    btnRevealAnswer: document.getElementById("btn-reveal-answer"),
    btnRevealAnswerLabel: document.getElementById("btn-reveal-answer-label"),
    btnWrongAnswer: document.getElementById("btn-wrong-answer"),
    btnWrongAnswerLabel: document.getElementById("btn-wrong-answer-label"),

    // نافذة الفائز
    winnerModal: document.getElementById("winner-modal"),
    winnerModalCard: document.getElementById("winner-modal-card"),
    confettiCanvas: document.getElementById("confetti-canvas"),
    winnerTrophy: document.getElementById("winner-trophy"),
    winnerSubtitle: document.getElementById("winner-subtitle"),
    winnerTitle: document.getElementById("winner-title"),
    winnerScoresGrid: document.getElementById("winner-scores-grid"),
    winnerRivalryBanner: document.getElementById("winner-rivalry-banner"),
    winnerAwardsStrip: document.getElementById("winner-awards-strip"),
    winnerStatsNote: document.getElementById("winner-stats-note"),
    winnerRefereeNote: document.getElementById("winner-referee-note"),
    btnStartTiebreakerFromWinner: document.getElementById("btn-start-tiebreaker-from-winner"),

    // نافذة جولة الرهان النهائي وكسر التعادل (Phase 4 Pack 5)
    finalRoundModal: document.getElementById("final-round-modal"),
    finalRoundEyebrow: document.getElementById("final-round-eyebrow"),
    finalRoundTitle: document.getElementById("final-round-title"),
    finalTvStatusPill: document.getElementById("final-tv-status-pill"),
    btnFinalCancel: document.getElementById("btn-final-cancel"),
    finalStepWager: document.getElementById("final-step-wager"),
    finalStepQuestion: document.getElementById("final-step-question"),
    finalStepReveal: document.getElementById("final-step-reveal"),
    finalCatIcon: document.getElementById("final-cat-icon"),
    finalCatName: document.getElementById("final-cat-name"),
    finalQTierPill: document.getElementById("final-q-tier-pill"),
    btnFinalReroll: document.getElementById("btn-final-reroll"),
    finalPhaseWager: document.getElementById("final-phase-wager"),
    finalWagersGrid: document.getElementById("final-wagers-grid"),
    finalPhaseQuestion: document.getElementById("final-phase-question"),
    finalTimerDisplay: document.getElementById("final-timer-display"),
    finalTimerLabel: document.getElementById("final-timer-label"),
    finalTimerProgress: document.getElementById("final-timer-progress"),
    btnFinalTimerToggle: document.getElementById("btn-final-timer-toggle"),
    finalTimerToggleIcon: document.getElementById("final-timer-toggle-icon"),
    finalTimerToggleText: document.getElementById("final-timer-toggle-text"),
    btnFinalTimerReset: document.getElementById("btn-final-timer-reset"),
    finalQuestionText: document.getElementById("final-question-text"),
    finalHostAnswerBox: document.getElementById("final-host-answer-box"),
    finalHostAnswerText: document.getElementById("final-host-answer-text"),
    finalHostExpRow: document.getElementById("final-host-exp-row"),
    finalHostExpText: document.getElementById("final-host-exp-text"),
    finalJudgmentsGrid: document.getElementById("final-judgments-grid"),
    finalPhaseReveal: document.getElementById("final-phase-reveal"),
    finalRevealAnswerText: document.getElementById("final-reveal-answer-text"),
    finalRevealExpText: document.getElementById("final-reveal-exp-text"),
    finalResultsGrid: document.getElementById("final-results-grid"),
    btnFinalShowQuestion: document.getElementById("btn-final-show-question"),
    btnFinalRevealResults: document.getElementById("btn-final-reveal-results"),
    finalRevealFooterActions: document.getElementById("final-reveal-footer-actions"),
    btnFinalExtraTiebreaker: document.getElementById("btn-final-extra-tiebreaker"),
    btnFinalGoWinner: document.getElementById("btn-final-go-winner"),

    // الحزمة السادسة: بطاقة النتيجة، لوحة المؤثرات، شاشة الاستراحة، الثيم ومقياس التلفزيون
    setupTvScaleSlider: document.getElementById("setup-tv-scale-slider"),
    setupTvScaleVal: document.getElementById("setup-tv-scale-val"),
    btnResetTvScaleSetup: document.getElementById("btn-reset-tv-scale-setup"),
    btnOpenSoundboard: document.getElementById("btn-open-soundboard"),
    btnOpenIntermission: document.getElementById("btn-open-intermission"),
    btnOpenDisplayPrefs: document.getElementById("btn-open-display-prefs"),
    hostIntermissionActiveBar: document.getElementById("host-intermission-active-bar"),
    hostIntermissionCountdown: document.getElementById("host-intermission-countdown"),
    btnResumeFromIntermission: document.getElementById("btn-resume-from-intermission"),
    btnSoundboardInQuestion: document.getElementById("btn-soundboard-in-question"),
    btnIntermissionInQuestion: document.getElementById("btn-intermission-in-question"),
    btnOpenResultCard: document.getElementById("btn-open-result-card"),
    resultCardModal: document.getElementById("result-card-modal"),
    resultCardTitle: document.getElementById("result-card-title"),
    resultCardTitleText: document.getElementById("result-card-title-text"),
    resultCardFormatSwitcher: document.getElementById("result-card-format-switcher"),
    btnCloseResultCard: document.getElementById("btn-close-result-card"),
    resultCardLoading: document.getElementById("result-card-loading"),
    resultCardLoadingText: document.getElementById("result-card-loading-text"),
    resultCardPreviewImg: document.getElementById("result-card-preview-img"),
    btnDownloadResultCard: document.getElementById("btn-download-result-card"),
    btnShareResultCard: document.getElementById("btn-share-result-card"),
    btnCopyResultCard: document.getElementById("btn-copy-result-card"),
    soundboardPopover: document.getElementById("soundboard-popover"),
    btnCloseSoundboard: document.getElementById("btn-close-soundboard"),
    intermissionPopover: document.getElementById("intermission-popover"),
    btnCloseIntermissionPopover: document.getElementById("btn-close-intermission-popover"),
    intermissionMessageInput: document.getElementById("intermission-message-input"),
    intermissionDurationPills: document.getElementById("intermission-duration-pills"),
    btnStartIntermission: document.getElementById("btn-start-intermission"),
    btnStopIntermissionPopover: document.getElementById("btn-stop-intermission-popover"),
    displayPrefsPopover: document.getElementById("display-prefs-popover"),
    btnCloseDisplayPrefs: document.getElementById("btn-close-display-prefs"),
    gameTvScaleSlider: document.getElementById("game-tv-scale-slider"),
    gameTvScaleVal: document.getElementById("game-tv-scale-val"),
    btnResetTvScaleGame: document.getElementById("btn-reset-tv-scale-game"),

    // قائمة التحكم التحكيمي السريع (Referee Popover)
    refereePopover: document.getElementById("referee-popover"),
    refereeTeamTitle: document.getElementById("referee-team-title"),
    btnCloseRefereePopover: document.getElementById("btn-close-referee-popover"),
    refereeCustomDeltaInput: document.getElementById("referee-custom-delta-input"),
    btnRefereeApplyDelta: document.getElementById("btn-referee-apply-delta"),
    btnRefDoubleMinus: document.getElementById("btn-ref-double-minus"),
    refDoubleVal: document.getElementById("ref-double-val"),
    btnRefDoublePlus: document.getElementById("btn-ref-double-plus"),
    btnRefSwapMinus: document.getElementById("btn-ref-swap-minus"),
    refSwapVal: document.getElementById("ref-swap-val"),
    btnRefSwapPlus: document.getElementById("btn-ref-swap-plus"),
    btnRefSetTurn: document.getElementById("btn-ref-set-turn"),
    winnerAnalyticsDashboard: document.getElementById("winner-analytics-dashboard"),
    btnTabAnalyticsOverview: document.getElementById("btn-tab-analytics-overview"),
    btnTabAnalyticsLog: document.getElementById("btn-tab-analytics-log"),
    analyticsLogCount: document.getElementById("analytics-log-count"),
    btnCopyMatchSummary: document.getElementById("btn-copy-match-summary"),
    analyticsOverviewPanel: document.getElementById("analytics-overview-panel"),
    analyticsLogPanel: document.getElementById("analytics-log-panel"),
    analyticsKpiGrid: document.getElementById("analytics-kpi-grid"),
    analyticsTeamCompare: document.getElementById("analytics-team-compare"),
    analyticsCategoriesBreakdown: document.getElementById("analytics-categories-breakdown"),
    analyticsEventsList: document.getElementById("analytics-events-list"),
    btnQuickReplayRandom: document.getElementById("btn-quick-replay-random"),
    btnRematchRound: document.getElementById("btn-rematch-round"),
    btnNewRound: document.getElementById("btn-new-round"),
    btnResumeRound: document.getElementById("btn-resume-round"),
    visibilityResumeBanner: document.getElementById("visibility-resume-banner"),
    btnVisibilityResumeTimer: document.getElementById("btn-visibility-resume-timer"),
    btnVisibilityResumeDismiss: document.getElementById("btn-visibility-resume-dismiss"),

    // نافذة إدارة بنك الأسئلة
    bankManagerModal: document.getElementById("bank-manager-modal"),
    btnCloseBankManager: document.getElementById("btn-close-bank-manager"),
    bankFlaggedCount: document.getElementById("bank-flagged-count"),
    btnCopyFlaggedReport: document.getElementById("btn-copy-flagged-report"),
    btnExportFlaggedJson: document.getElementById("btn-export-flagged-json"),
    btnExportFlaggedCsv: document.getElementById("btn-export-flagged-csv"),
    btnClearAllFlagged: document.getElementById("btn-clear-all-flagged"),
    bankFlaggedList: document.getElementById("bank-flagged-list"),
    btnExportFullBackup: document.getElementById("btn-export-full-backup"),
    inputImportBackupFile: document.getElementById("input-import-backup-file"),
    backupImportPreview: document.getElementById("backup-import-preview"),
    backupPreviewSummary: document.getElementById("backup-preview-summary"),
    btnConfirmRestoreBackup: document.getElementById("btn-confirm-restore-backup"),
    btnCancelRestoreBackup: document.getElementById("btn-cancel-restore-backup"),
    backupFeedbackBox: document.getElementById("backup-feedback-box"),

    // لوحة التحكم المتقدمة بالصوت (Audio Mixer Popover)
    audioMixerPopover: document.getElementById("audio-mixer-popover"),
    btnCloseAudioMixer: document.getElementById("btn-close-audio-mixer"),
    audioVolumeSlider: document.getElementById("audio-volume-slider"),
    audioVolumeValue: document.getElementById("audio-volume-value"),
    toggleSfxTimer: document.getElementById("toggle-sfx-timer"),
    toggleSfxUi: document.getElementById("toggle-sfx-ui"),
    toggleSfxCelebrations: document.getElementById("toggle-sfx-celebrations"),
    btnTestAudio: document.getElementById("btn-test-audio"),
    btnMixerMute: document.getElementById("btn-mixer-mute"),
    bankSourcesSummary: document.getElementById("bank-sources-summary"),
    bankActiveProfilePill: document.getElementById("bank-active-profile-pill"),
    bankProfileStatsGrid: document.getElementById("bank-profile-stats-grid"),
    btnBankProfileReset: document.getElementById("btn-bank-profile-reset"),
    bankLastSyncPill: document.getElementById("bank-last-sync-pill"),
    bankHealthMetrics: document.getElementById("bank-health-metrics"),
    bankDuplicatesBox: document.getElementById("bank-duplicates-box"),
    bankUnder50Box: document.getElementById("bank-under50-box"),
    bankOverviewCount: document.getElementById("bank-overview-count"),
    bankCategorySearch: document.getElementById("bank-category-search"),
    btnClearBankSearch: document.getElementById("btn-clear-bank-search"),
    bankCategoriesOverview: document.getElementById("bank-categories-overview"),
    bankJsonInput: document.getElementById("bank-json-input"),
    btnImportJson: document.getElementById("btn-import-json"),
    btnClearJsonInput: document.getElementById("btn-clear-json-input"),
    bankImportFeedback: document.getElementById("bank-import-feedback"),
    bankExportStats: document.getElementById("bank-export-stats"),
    btnExportExtraJs: document.getElementById("btn-export-extra-js"),
    btnClearAllCustom: document.getElementById("btn-clear-all-custom"),
    bankCustomList: document.getElementById("bank-custom-list"),
    btnBankResetHistory: document.getElementById("btn-bank-reset-history"),
    btnBankFooterClose: document.getElementById("btn-bank-footer-close"),

    // نافذة التأكيد
    confirmModal: document.getElementById("confirm-modal"),
    confirmTitle: document.getElementById("confirm-title"),
    confirmMessage: document.getElementById("confirm-message"),
    btnConfirmCancel: document.getElementById("btn-confirm-cancel"),
    btnConfirmOk: document.getElementById("btn-confirm-ok"),

    // نافذة استئناف المباراة السابقة
    resumeMatchModal: document.getElementById("resume-match-modal"),
    resumeMatchSummary: document.getElementById("resume-match-summary"),
    btnResumeSavedMatch: document.getElementById("btn-resume-saved-match"),
    btnDiscardSavedMatch: document.getElementById("btn-discard-saved-match"),

    // عارض تكبير الصور (Lightbox)
    imageLightbox: document.getElementById("image-lightbox"),
    lightboxImg: document.getElementById("lightbox-img"),
    lightboxCaption: document.getElementById("lightbox-caption"),
    btnLightboxClose: document.getElementById("btn-lightbox-close"),
    btnLightboxPrev: document.getElementById("btn-lightbox-prev"),
    btnLightboxNext: document.getElementById("btn-lightbox-next"),

    // عناصر الحزمة السابعة (المربعات الذهبية، إطلاق الأطوار السريعة، البرق، من غير كلام المستقل، قاعة المشاهير)
    btnLaunchBlitzMode: document.getElementById("btn-launch-blitz-mode"),
    btnLaunchCharadesMode: document.getElementById("btn-launch-charades-mode"),
    btnOpenHallOfFame: document.getElementById("btn-open-hall-of-fame"),
    btnWinnerOpenHallOfFame: document.getElementById("btn-winner-open-hall-of-fame"),
    questionBodyBox: document.getElementById("question-body-box"),
    dailyDoubleBanner: document.getElementById("daily-double-banner"),
    dailyDoubleBannerSub: document.getElementById("daily-double-banner-sub"),
    dailyDoubleWagerPanel: document.getElementById("daily-double-wager-panel"),
    calloutPickerBox: document.getElementById("callout-picker-box"),
    calloutTeamsList: document.getElementById("callout-teams-list"),
    ddWagerTeamLabel: document.getElementById("dd-wager-team-label"),
    ddWagerBoundsLabel: document.getElementById("dd-wager-bounds-label"),
    ddWagerInput: document.getElementById("dd-wager-input"),
    btnDdLockWager: document.getElementById("btn-dd-lock-wager"),
    btnDdPresetBase: document.getElementById("btn-dd-preset-base"),
    btnDdPresetDouble: document.getElementById("btn-dd-preset-double"),
    btnDdPresetAllin: document.getElementById("btn-dd-preset-allin"),
    ddResolveActions: document.getElementById("dd-resolve-actions"),
    ddResolvePrompt: document.getElementById("dd-resolve-prompt"),
    btnDdCorrect: document.getElementById("btn-dd-correct"),
    btnDdCorrectLabel: document.getElementById("btn-dd-correct-label"),
    btnDdWrong: document.getElementById("btn-dd-wrong"),
    btnDdWrongLabel: document.getElementById("btn-dd-wrong-label"),

    // طور جولة البرق السريعة (60s Blitz)
    blitzModal: document.getElementById("blitz-modal"),
    btnBlitzOpenTv: document.getElementById("btn-blitz-open-tv"),
    btnCloseBlitz: document.getElementById("btn-close-blitz"),
    blitzSetupView: document.getElementById("blitz-setup-view"),
    blitzTeamCountPills: document.getElementById("blitz-team-count-pills"),
    blitzTeamNamesInputs: document.getElementById("blitz-team-names-inputs"),
    blitzDurationPills: document.getElementById("blitz-duration-pills"),
    blitzRoundsPills: document.getElementById("blitz-rounds-pills"),
    blitzSourceGroup: document.getElementById("blitz-source-group"),
    btnBlitzStartSession: document.getElementById("btn-blitz-start-session"),
    blitzReadyView: document.getElementById("blitz-ready-view"),
    blitzReadyBadge: document.getElementById("blitz-ready-badge"),
    blitzReadyTeamTitle: document.getElementById("blitz-ready-team-title"),
    blitzReadyDesc: document.getElementById("blitz-ready-desc"),
    blitzReadyScoreboard: document.getElementById("blitz-ready-scoreboard"),
    btnBlitzBeginTurn: document.getElementById("btn-blitz-begin-turn"),
    blitzPlayView: document.getElementById("blitz-play-view"),
    blitzPlayTeamName: document.getElementById("blitz-play-team-name"),
    blitzPlayTeamScore: document.getElementById("blitz-play-team-score"),
    blitzStreakPill: document.getElementById("blitz-streak-pill"),
    blitzTimerDisplay: document.getElementById("blitz-timer-display"),
    btnBlitzPause: document.getElementById("btn-blitz-pause"),
    blitzTimerProgress: document.getElementById("blitz-timer-progress"),
    blitzQCatPill: document.getElementById("blitz-q-cat-pill"),
    blitzQText: document.getElementById("blitz-q-text"),
    blitzQAnswer: document.getElementById("blitz-q-answer"),
    btnBlitzCorrect: document.getElementById("btn-blitz-correct"),
    btnBlitzSkip: document.getElementById("btn-blitz-skip"),
    btnBlitzWrong: document.getElementById("btn-blitz-wrong"),
    blitzSummaryView: document.getElementById("blitz-summary-view"),
    blitzSummaryTitle: document.getElementById("blitz-summary-title"),
    blitzSummaryStats: document.getElementById("blitz-summary-stats"),
    blitzSummaryList: document.getElementById("blitz-summary-list"),
    btnBlitzNextTurn: document.getElementById("btn-blitz-next-turn"),
    blitzFinishView: document.getElementById("blitz-finish-view"),
    blitzFinishTitle: document.getElementById("blitz-finish-title"),
    blitzFinishScores: document.getElementById("blitz-finish-scores"),
    btnBlitzResultCard: document.getElementById("btn-blitz-result-card"),
    btnBlitzOpenHof: document.getElementById("btn-blitz-open-hof"),
    btnBlitzPlayAgain: document.getElementById("btn-blitz-play-again"),

    // طور «من غير كلام» المستقل (Standalone Charades)
    charadesSoloModal: document.getElementById("charades-solo-modal"),
    btnCharadesOpenTv: document.getElementById("btn-charades-open-tv"),
    btnCloseCharadesSolo: document.getElementById("btn-close-charades-solo"),
    csoloSetupView: document.getElementById("csolo-setup-view"),
    csoloTeamCountPills: document.getElementById("csolo-team-count-pills"),
    csoloTeamNamesInputs: document.getElementById("csolo-team-names-inputs"),
    csoloDurationPills: document.getElementById("csolo-duration-pills"),
    csoloRoundsPills: document.getElementById("csolo-rounds-pills"),
    csoloSkipPills: document.getElementById("csolo-skip-pills"),
    csoloCategoriesChips: document.getElementById("csolo-categories-chips"),
    btnCsoloStartSession: document.getElementById("btn-csolo-start-session"),
    csoloReadyView: document.getElementById("csolo-ready-view"),
    csoloReadyBadge: document.getElementById("csolo-ready-badge"),
    csoloReadyTeamTitle: document.getElementById("csolo-ready-team-title"),
    csoloReadyDesc: document.getElementById("csolo-ready-desc"),
    csoloReadyScoreboard: document.getElementById("csolo-ready-scoreboard"),
    btnCsoloBeginTurn: document.getElementById("btn-csolo-begin-turn"),
    csoloPlayView: document.getElementById("csolo-play-view"),
    csoloPlayTeamName: document.getElementById("csolo-play-team-name"),
    csoloPlayTeamScore: document.getElementById("csolo-play-team-score"),
    csoloSkipsPill: document.getElementById("csolo-skips-pill"),
    csoloTimerDisplay: document.getElementById("csolo-timer-display"),
    btnCsoloPause: document.getElementById("btn-csolo-pause"),
    csoloTimerProgress: document.getElementById("csolo-timer-progress"),
    csoloEyebrow: document.getElementById("csolo-eyebrow"),
    csoloTopic: document.getElementById("csolo-topic"),
    csoloWordCount: document.getElementById("csolo-word-count"),
    csoloHostSecretBox: document.getElementById("csolo-host-secret-box"),
    csoloHostWord: document.getElementById("csolo-host-word"),
    csoloHostExpRow: document.getElementById("csolo-host-exp-row"),
    csoloHostExp: document.getElementById("csolo-host-exp"),
    csoloHoldStage: document.getElementById("csolo-hold-stage"),
    csoloDecoyCard: document.getElementById("csolo-decoy-card"),
    csoloSecretCard: document.getElementById("csolo-secret-card"),
    csoloSecretWord: document.getElementById("csolo-secret-word"),
    csoloSecretExp: document.getElementById("csolo-secret-exp"),
    btnCsoloHoldReveal: document.getElementById("btn-csolo-hold-reveal"),
    csoloHintBox: document.getElementById("csolo-hint-box"),
    btnCsoloGuessed: document.getElementById("btn-csolo-guessed"),
    btnCsoloSkip: document.getElementById("btn-csolo-skip"),
    btnCsoloHint: document.getElementById("btn-csolo-hint"),
    csoloSummaryView: document.getElementById("csolo-summary-view"),
    csoloSummaryTitle: document.getElementById("csolo-summary-title"),
    csoloSummaryStats: document.getElementById("csolo-summary-stats"),
    csoloSummaryList: document.getElementById("csolo-summary-list"),
    btnCsoloNextTurn: document.getElementById("btn-csolo-next-turn"),
    csoloFinishView: document.getElementById("csolo-finish-view"),
    csoloFinishTitle: document.getElementById("csolo-finish-title"),
    csoloFinishScores: document.getElementById("csolo-finish-scores"),
    btnCsoloResultCard: document.getElementById("btn-csolo-result-card"),
    btnCsoloOpenHof: document.getElementById("btn-csolo-open-hof"),
    btnCsoloPlayAgain: document.getElementById("btn-csolo-play-again"),

    // قاعة المشاهير وأرشيف المباريات (Hall of Fame)
    hallOfFameModal: document.getElementById("hall-of-fame-modal"),
    hofProfileSubtitle: document.getElementById("hof-profile-subtitle"),
    btnCloseHof: document.getElementById("btn-close-hof"),
    hofViewTabs: document.getElementById("hof-view-tabs"),
    hofSeenJeemSections: document.getElementById("hof-seen-jeem-sections"),
    hofBaraSalfaSection: document.getElementById("hof-bara-salfa-section"),
    hofBaraTotalRoundsPill: document.getElementById("hof-bara-total-rounds-pill"),
    hofBaraRecordsGrid: document.getElementById("hof-bara-records-grid"),
    hofBaraLeaderboardWrap: document.getElementById("hof-bara-leaderboard-wrap"),
    hofMafiaSection: document.getElementById("hof-mafia-section"),
    hofMafiaTotalSessionsPill: document.getElementById("hof-mafia-total-sessions-pill"),
    hofMafiaRecordsGrid: document.getElementById("hof-mafia-records-grid"),
    hofMafiaLeaderboardWrap: document.getElementById("hof-mafia-leaderboard-wrap"),
    hofQuizRaceSection: document.getElementById("hof-quiz-race-section"),
    hofQuizRaceTotalPill: document.getElementById("hof-quiz-race-total-pill"),
    hofQuizRaceRecordsGrid: document.getElementById("hof-quiz-race-records-grid"),
    hofQuizRaceLeaderboardWrap: document.getElementById("hof-quiz-race-leaderboard-wrap"),
    hofTotalMatchesPill: document.getElementById("hof-total-matches-pill"),
    hofRecordsGrid: document.getElementById("hof-records-grid"),
    hofLeaderboardWrap: document.getElementById("hof-leaderboard-wrap"),
    hofModeFilters: document.getElementById("hof-mode-filters"),
    hofArchiveList: document.getElementById("hof-archive-list"),
    btnHofClearArchive: document.getElementById("btn-hof-clear-archive"),
    btnHofFooterClose: document.getElementById("btn-hof-footer-close"),

    // الحزمة الحادية عشرة: نظام البطولة ووضع «الكل يجاوب»
    btnLaunchTournament: document.getElementById("btn-launch-tournament"),
    btnWinnerReturnTournament: document.getElementById("btn-winner-return-tournament"),
    btnBlitzReturnTournament: document.getElementById("btn-blitz-return-tournament"),
    btnAllPlayOpen: document.getElementById("btn-allplay-open"),
    allPlayHostPanel: document.getElementById("allplay-host-panel"),

    // الحزمة الثانية عشرة: صورة الإجابة، أوجد الفروقات، التحدي الصوتي، وصانع الفئات
    diffLiveDots: document.getElementById("diff-live-dots"),
    diffHostControls: document.getElementById("diff-host-controls"),
    btnDiffIncrement: document.getElementById("btn-diff-increment"),
    btnDiffDecrement: document.getElementById("btn-diff-decrement"),
    btnDiffReset: document.getElementById("btn-diff-reset"),
    audioChallengePanel: document.getElementById("audio-challenge-panel"),
    audioChStatusText: document.getElementById("audio-ch-status-text"),
    btnAudioChRoute: document.getElementById("btn-audio-ch-route"),
    audioChVisualizer: document.getElementById("audio-ch-visualizer"),
    audioChCurTime: document.getElementById("audio-ch-cur-time"),
    audioChSeek: document.getElementById("audio-ch-seek"),
    audioChDurTime: document.getElementById("audio-ch-dur-time"),
    btnAudioChPlay: document.getElementById("btn-audio-ch-play"),
    btnAudioChPause: document.getElementById("btn-audio-ch-pause"),
    btnAudioChReplay: document.getElementById("btn-audio-ch-replay"),
    btnAudioChTeaser: document.getElementById("btn-audio-ch-teaser"),
    audioChVolume: document.getElementById("audio-ch-volume"),
    audioChError: document.getElementById("audio-ch-error"),
    videoSceneStage: document.getElementById("video-scene-stage"),
    videoRevealActionWrap: document.getElementById("video-reveal-action-wrap"),
    btnVideoPlayReveal: document.getElementById("btn-video-play-reveal"),
    answerImageToggleBar: document.getElementById("answer-image-toggle-bar"),
    btnAnsViewAnswer: document.getElementById("btn-ans-view-answer"),
    btnAnsViewQuestion: document.getElementById("btn-ans-view-question"),
    btnAnsViewCompare: document.getElementById("btn-ans-view-compare"),
    answerCompareGrid: document.getElementById("answer-compare-grid"),
    answerCompareQImg: document.getElementById("answer-compare-q-img"),
    answerCompareAImg: document.getElementById("answer-compare-a-img"),
    btnOpenCustomPackBuilder: document.getElementById("btn-open-custom-pack-builder"),
    btnBankOpenPackBuilder: document.getElementById("btn-bank-open-pack-builder"),

    // الحزمة الثالثة عشرة: المزامنة السحابية وبلاغات Google Sheets التلقائية
    btnCloudSyncPill: document.getElementById("btn-cloud-sync-pill"),
    cloudPillIcon: document.getElementById("cloud-pill-icon"),
    cloudPillLabel: document.getElementById("cloud-pill-label"),
    bankCloudSyncSection: document.getElementById("bank-cloud-sync-section"),
    cloudSyncStatusBadge: document.getElementById("cloud-sync-status-badge"),
    cloudSignedOutBox: document.getElementById("cloud-signed-out-box"),
    cloudSignedInBox: document.getElementById("cloud-signed-in-box"),
    btnCloudGoogleSignin: document.getElementById("btn-cloud-google-signin"),
    btnCloudGoogleRedirect: document.getElementById("btn-cloud-google-redirect"),
    cloudUserAvatar: document.getElementById("cloud-user-avatar"),
    cloudUserName: document.getElementById("cloud-user-name"),
    cloudUserEmail: document.getElementById("cloud-user-email"),
    cloudLastSyncText: document.getElementById("cloud-last-sync-text"),
    btnCloudSignout: document.getElementById("btn-cloud-signout"),
    btnCloudSyncNow: document.getElementById("btn-cloud-sync-now"),
    btnCloudPushLocal: document.getElementById("btn-cloud-push-local"),
    btnCloudPullCloud: document.getElementById("btn-cloud-pull-cloud"),
    cloudSyncFeedback: document.getElementById("cloud-sync-feedback"),
    btnSendPendingFlags: document.getElementById("btn-send-pending-flags"),
    sheetReportWebhookInput: document.getElementById("sheet-report-webhook-input"),
    sheetReportSecretInput: document.getElementById("sheet-report-secret-input"),
    btnSaveSheetReportCfg: document.getElementById("btn-save-sheet-report-cfg"),
    btnTestSheetReport: document.getElementById("btn-test-sheet-report"),
    sheetReportFeedback: document.getElementById("sheet-report-feedback"),

    // الغرفة اللاسلكية (Phase 4 Pack 9)
    btnOpenWirelessSetup: document.getElementById("btn-open-wireless-setup"),
    btnOpenWirelessGame: document.getElementById("btn-open-wireless-game"),
    btnOpenWirelessGameLabel: document.getElementById("btn-open-wireless-game-label"),
    wirelessBuzzerHostBar: document.getElementById("wireless-buzzer-host-bar"),
    wbStatusText: document.getElementById("wb-status-text"),
    btnWbOpen: document.getElementById("btn-wb-open"),
    btnWbLock: document.getElementById("btn-wb-lock"),
    btnWbReset: document.getElementById("btn-wb-reset"),
    wirelessRoomModal: document.getElementById("wireless-room-modal"),
    btnCloseWirelessModal: document.getElementById("btn-close-wireless-modal"),
    wirelessConnBadge: document.getElementById("wireless-conn-badge"),
    wirelessRoomCodePill: document.getElementById("wireless-room-code-pill"),
    wirelessRoomCodeText: document.getElementById("wireless-room-code-text"),
    btnCreateWirelessRoom: document.getElementById("btn-create-wireless-room"),
    btnCloseWirelessRoom: document.getElementById("btn-close-wireless-room"),
    btnToggleWirelessSettings: document.getElementById("btn-toggle-wireless-settings"),
    wirelessRoomFeedback: document.getElementById("wireless-room-feedback"),
    wirelessSettingsPanel: document.getElementById("wireless-settings-panel"),
    fbPasteSnippet: document.getElementById("fb-paste-snippet"),
    btnFbParseSnippet: document.getElementById("btn-fb-parse-snippet"),
    fbApiKey: document.getElementById("fb-api-key"),
    fbAuthDomain: document.getElementById("fb-auth-domain"),
    fbDatabaseUrl: document.getElementById("fb-database-url"),
    fbProjectId: document.getElementById("fb-project-id"),
    fbAppId: document.getElementById("fb-app-id"),
    btnFbSaveConfig: document.getElementById("btn-fb-save-config"),
    btnFbTestConn: document.getElementById("btn-fb-test-conn"),
    btnFbClearConfig: document.getElementById("btn-fb-clear-config"),
    wirelessQrGrid: document.getElementById("wireless-qr-grid"),
    btnToggleHostQrPrivacy: document.getElementById("btn-toggle-host-qr-privacy"),
    wirelessHostQrBox: document.getElementById("wireless-host-qr-box"),
    wirelessHostQrMasked: document.getElementById("wireless-host-qr-masked"),
    btnCopyRemoteUrl: document.getElementById("btn-copy-remote-url"),
    linkOpenRemoteTab: document.getElementById("link-open-remote-tab"),
    btnToggleTvQr: document.getElementById("btn-toggle-tv-qr"),
    wirelessPlayerQrBox: document.getElementById("wireless-player-qr-box"),
    wirelessPlayerCodeBig: document.getElementById("wireless-player-code-big"),
    wirelessConnectedTeams: document.getElementById("wireless-connected-teams"),
    btnCopyPlayerUrl: document.getElementById("btn-copy-player-url"),
    linkOpenPlayerTab: document.getElementById("link-open-player-tab"),
    wirelessBuzzerPanel: document.getElementById("wireless-buzzer-panel"),
    wirelessBuzzerStatePill: document.getElementById("wireless-buzzer-state-pill"),
    wirelessBuzzerResultBox: document.getElementById("wireless-buzzer-result-box"),
    btnModalWbOpen: document.getElementById("btn-modal-wb-open"),
    btnModalWbLock: document.getElementById("btn-modal-wb-lock"),
    btnModalWbReset: document.getElementById("btn-modal-wb-reset"),
    wirelessDiagnosticsBar: document.getElementById("wireless-diagnostics-bar"),
    wirelessDiagKb: document.getElementById("wireless-diag-kb"),
    wirelessDiagWrites: document.getElementById("wireless-diag-writes"),
    wirelessDiagSkipped: document.getElementById("wireless-diag-skipped"),
    wirelessDevicesPanel: document.getElementById("wireless-devices-panel"),
    wirelessDevicesCountPill: document.getElementById("wireless-devices-count-pill"),
    btnWirelessToggleLock: document.getElementById("btn-wireless-toggle-lock"),
    btnWirelessToggleCap: document.getElementById("btn-wireless-toggle-cap"),
    wirelessDevicesList: document.getElementById("wireless-devices-list")
  };

  /* =========================================================
     أدوات مساعدة (Utilities)
     ========================================================= */
  function escapeHtml(str) {
    if (typeof str !== "string") return "";
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function shuffleArray(list) {
    const arr = list.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function formatTime(totalSeconds) {
    const clamped = Math.max(0, Math.floor(totalSeconds));
    const mins = Math.floor(clamped / 60);
    const secs = clamped % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  function formatTimestampArabic(ts) {
    if (!ts || !Number.isFinite(Number(ts))) return "لم يتوفر بعد";
    try {
      const d = new Date(Number(ts));
      return d.toLocaleTimeString("ar-JO", {
        hour: "2-digit",
        minute: "2-digit"
      }) + " • " + d.toLocaleDateString("ar-JO", {
        month: "short",
        day: "numeric"
      });
    } catch (_err) {
      return new Date(Number(ts)).toLocaleString();
    }
  }

  const TOAST_ICONS = {
    success: "✅",
    warning: "⚠️",
    error: "❌",
    info: "ℹ️"
  };

  function showToast(message, variant = "info") {
    if (!dom.toastContainer) return;

    while (dom.toastContainer.children.length >= 3) {
      dom.toastContainer.firstElementChild.remove();
    }

    const variantClass =
      variant === "success"
        ? "toast-success"
        : variant === "warning"
          ? "toast-warning"
          : variant === "error"
            ? "toast-error"
            : "";

    const toast = document.createElement("div");
    toast.className = `toast ${variantClass}`.trim();

    const iconEl = document.createElement("span");
    iconEl.className = "toast-icon";
    iconEl.setAttribute("aria-hidden", "true");
    iconEl.textContent = TOAST_ICONS[variant] || TOAST_ICONS.info;

    const textEl = document.createElement("span");
    textEl.className = "toast-text";
    textEl.textContent = String(message || "");

    toast.appendChild(iconEl);
    toast.appendChild(textEl);
    dom.toastContainer.appendChild(toast);

    setTimeout(() => {
      toast.classList.add("toast-exit");
      toast.addEventListener("animationend", () => toast.remove(), { once: true });
    }, 3000);
  }

  function triggerHaptic(kind) {
    try {
      const h = window.TaaleelahHaptics;
      if (h && typeof h[kind] === "function") {
        h[kind]();
      }
    } catch (_err) {}
  }

  function syncHapticsToggleUI() {
    const enabled = window.TaaleelahHaptics ? window.TaaleelahHaptics.isEnabled() : true;
    document.querySelectorAll(".js-haptics-toggle").forEach((btn) => {
      btn.classList.toggle("active", Boolean(enabled));
      btn.setAttribute("aria-checked", String(Boolean(enabled)));
    });
  }

  function isQuestionVisualReady(q) {
    if (!q || typeof q !== "object") return false;
    if (
      window.AlMaidanSmartImage &&
      typeof window.AlMaidanSmartImage.isQuestionVisualAssetReady === "function"
    ) {
      return window.AlMaidanSmartImage.isQuestionVisualAssetReady(q);
    }
    return true;
  }

  let _playableCacheStamp = "";
  let _playableCacheMap = new WeakMap();
  let _newCountCacheStamp = "";
  let _newCountCacheMap = new WeakMap();

  function getDisabledQuestionsCacheCount() {
    const platform = window.AlMaidanPlatform;
    if (!platform) return 0;
    if (typeof platform.getDisabledQuestionsMap === "function") {
      const m = platform.getDisabledQuestionsMap();
      return m && typeof m === "object" ? Object.keys(m).length : 0;
    }
    if (platform.disabledQuestions && typeof platform.disabledQuestions === "object") {
      return Object.keys(platform.disabledQuestions).length;
    }
    return 0;
  }

  function getPlayableCategoryQuestions(category) {
    if (!category || !Array.isArray(category.questions)) return [];
    const stamp = `${state._bankCategoriesVersion || 0}:${getDisabledQuestionsCacheCount()}`;
    if (stamp !== _playableCacheStamp) {
      _playableCacheStamp = stamp;
      _playableCacheMap = new WeakMap();
    }
    const cached = _playableCacheMap.get(category);
    if (cached) return cached;

    const platform = window.AlMaidanPlatform;
    const hasDisabledCheck = Boolean(platform && typeof platform.isQuestionDisabled === "function");
    const playable = category.questions.filter((q) => {
      if (!q || q.disabled === true) return false;
      if (!isQuestionVisualReady(q)) return false;
      if (hasDisabledCheck && q.id && platform.isQuestionDisabled(q.id)) {
        return false;
      }
      return true;
    });
    _playableCacheMap.set(category, playable);
    return playable;
  }

  function getPlayableCategoryQuestionsCount(category) {
    if (!category) return 0;
    if (category._questionsLoaded === false) {
      return Math.max(0, Number(category.questionCount) || 0);
    }
    return getPlayableCategoryQuestions(category).length;
  }

  function getCategoryPointsCounts(category) {
    if (!category) return { 200: 0, 400: 0, 600: 0 };
    if (category._questionsLoaded === false && category.pointsCounts && typeof category.pointsCounts === "object") {
      return {
        200: Math.max(0, Number(category.pointsCounts["200"] ?? category.pointsCounts[200]) || 0),
        400: Math.max(0, Number(category.pointsCounts["400"] ?? category.pointsCounts[400]) || 0),
        600: Math.max(0, Number(category.pointsCounts["600"] ?? category.pointsCounts[600]) || 0)
      };
    }
    const playable = getPlayableCategoryQuestions(category);
    const out = { 200: 0, 400: 0, 600: 0 };
    for (let i = 0; i < playable.length; i++) {
      const pts = Number(playable[i] && playable[i].points);
      if (pts === 400) out[400]++;
      else if (pts === 600) out[600]++;
      else out[200]++;
    }
    return out;
  }

  function getQuestionImageKeysForBoard(q) {
    if (
      window.AlMaidanSmartImage &&
      typeof window.AlMaidanSmartImage.getQuestionImageKeys === "function"
    ) {
      return window.AlMaidanSmartImage.getQuestionImageKeys(q);
    }
    return [];
  }

  function getCategoryNewCount(category) {
    if (!category) return 0;
    const activeProfile =
      historyStore && typeof historyStore.getActiveProfile === "function"
        ? historyStore.getActiveProfile()
        : null;
    const stamp = `${state._bankCategoriesVersion || 0}:${getDisabledQuestionsCacheCount()}:${
      activeProfile ? `${activeProfile.id}:${activeProfile.playedCount || 0}` : ""
    }`;
    if (stamp !== _newCountCacheStamp) {
      _newCountCacheStamp = stamp;
      _newCountCacheMap = new WeakMap();
    }
    if (_newCountCacheMap.has(category)) {
      return _newCountCacheMap.get(category);
    }

    if (category._questionsLoaded === false) {
      const metaTotal = Math.max(0, Number(category.questionCount) || 0);
      let playedEstimate = 0;
      if (
        metaTotal > 0 &&
        category.id &&
        historyStore &&
        historyStore._playedSets &&
        activeProfile &&
        historyStore._playedSets.has(activeProfile.id)
      ) {
        const playedSet = historyStore._playedSets.get(activeProfile.id);
        const prefix = `${category.id}-`;
        if (playedSet && playedSet.size > 0) {
          playedSet.forEach((qid) => {
            if (typeof qid === "string" && qid.startsWith(prefix)) playedEstimate++;
          });
        }
      }
      const count = Math.max(0, metaTotal - playedEstimate);
      _newCountCacheMap.set(category, count);
      return count;
    }

    const playable = getPlayableCategoryQuestions(category);
    const count =
      playable.length === 0
        ? 0
        : historyStore.getCategoryNewCount({ ...category, questions: playable });
    _newCountCacheMap.set(category, count);
    return count;
  }

  function getTotalBankStats() {
    const baseCats = Array.isArray(state.allCategories)
      ? state.allCategories.filter((c) => c && c._isVirtualAggregate !== true)
      : [];
    const stats = historyStore.getBankStatsForProfile(baseCats);
    const hasMetaOnly = baseCats.some((c) => c && c._questionsLoaded === false);
    if (!hasMetaOnly) return stats;

    let totalQuestions = 0;
    let unplayedQuestions = 0;
    let completedCategories = 0;
    baseCats.forEach((cat) => {
      if (!cat) return;
      const catTotal = getPlayableCategoryQuestionsCount(cat);
      const catNew = getCategoryNewCount(cat);
      totalQuestions += catTotal;
      unplayedQuestions += catNew;
      if (catTotal > 0 && catNew === 0) completedCategories++;
    });
    return {
      ...stats,
      totalCategories: baseCats.length,
      completedCategories,
      total: totalQuestions,
      unplayed: unplayedQuestions,
      played: Math.max(0, totalQuestions - unplayedQuestions)
    };
  }

  /* =========================================================
     مُبدّل ملفات المجموعات (Profile Switcher UI)
     ========================================================= */
  function renderProfileSwitcher() {
    if (!dom.profilePillsList) return;
    const profiles = historyStore.getProfiles();
    const activeId = historyStore.getActiveProfileId();

    dom.profilePillsList.innerHTML = "";

    profiles.forEach((profile) => {
      const isActive = profile.id === activeId;
      const wrap = document.createElement("div");
      wrap.className = `profile-pill-wrap${isActive ? " active" : ""}`;

      const selectBtn = document.createElement("button");
      selectBtn.type = "button";
      selectBtn.className = "profile-pill-btn";
      selectBtn.setAttribute("aria-pressed", String(isActive));
      selectBtn.title = `تفعيل مجموعة «${profile.name}» (${profile.playedCount} سؤال ملعوب)`;
      selectBtn.innerHTML = `
        <span>${escapeHtml(profile.name)}</span>
        <span class="profile-pill-count" title="عدد الأسئلة الملعوبة في هذه المجموعة">${profile.playedCount}</span>
      `;
      selectBtn.addEventListener("click", () => {
        if (profile.id === historyStore.getActiveProfileId()) return;
        historyStore.setActiveProfile(profile.id);
        renderSetupScreen();
        if (dom.bankManagerModal.classList.contains("open")) {
          renderBankManagerModal();
        }
        showToast(`تم التبديل إلى مجموعة «${profile.name}» 👤`, "info");
      });

      wrap.appendChild(selectBtn);

      if (!profile.isDefault) {
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "profile-pill-delete";
        delBtn.title = `حذف مجموعة «${profile.name}»`;
        delBtn.setAttribute("aria-label", `حذف مجموعة ${profile.name}`);
        delBtn.textContent = "×";
        delBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          requestDeleteProfile(profile);
        });
        wrap.appendChild(delBtn);
      }

      dom.profilePillsList.appendChild(wrap);
    });

    if (dom.newProfileForm && dom.btnToggleNewProfile) {
      dom.newProfileForm.hidden = !state.newProfileFormOpen;
      dom.btnToggleNewProfile.setAttribute("aria-expanded", String(state.newProfileFormOpen));
    }
  }

  function toggleNewProfileForm(forceOpen) {
    state.newProfileFormOpen =
      typeof forceOpen === "boolean" ? forceOpen : !state.newProfileFormOpen;
    if (dom.newProfileForm) {
      dom.newProfileForm.hidden = !state.newProfileFormOpen;
    }
    if (dom.btnToggleNewProfile) {
      dom.btnToggleNewProfile.setAttribute("aria-expanded", String(state.newProfileFormOpen));
    }
    if (state.newProfileFormOpen && dom.newProfileInput) {
      dom.newProfileInput.value = "";
      dom.newProfileInput.focus();
    }
  }

  function handleCreateProfile(rawName) {
    const res = historyStore.createProfile(rawName, true);
    if (!res.ok) {
      showToast(res.error || "تعذر إنشاء المجموعة", "warning");
      return;
    }
    state.newProfileFormOpen = false;
    if (dom.newProfileInput) {
      dom.newProfileInput.value = "";
    }
    renderSetupScreen();
    if (dom.bankManagerModal.classList.contains("open")) {
      renderBankManagerModal();
    }
    showToast(`تم إنشاء وتفعيل مجموعة «${res.profile.name}» بنجاح ✨`, "success");
  }

  function requestDeleteProfile(profile) {
    if (!profile || profile.isDefault) return;
    openConfirmDialog({
      title: `حذف مجموعة «${profile.name}»؟`,
      message: `سيتم حذف ملف مجموعة «${profile.name}» وسجل الأسئلة الملعوبة الخاص به (${profile.playedCount} سؤالاً). لن تتأثر المجموعات الأخرى.`,
      confirmText: "نعم، احذف المجموعة",
      onConfirm: () => {
        const res = historyStore.deleteProfile(profile.id);
        if (res.ok) {
          renderSetupScreen();
          if (dom.bankManagerModal.classList.contains("open")) {
            renderBankManagerModal();
          }
          showToast(`تم حذف مجموعة «${res.deletedName}» 🗑️`, "info");
        }
      }
    });
  }

  /* =========================================================
     شاشة إعداد الجولة (Setup Screen)
     ========================================================= */
  function buildCategoryGroupStats() {
    const selectedSet = new Set(state.selectedCategoryIds);
    const categoriesByGroup = new Map();
    const totalByGroup = new Map();
    const selectedByGroup = new Map();

    CATEGORY_GROUPS.forEach((group) => {
      categoriesByGroup.set(group.id, []);
      totalByGroup.set(group.id, 0);
      selectedByGroup.set(group.id, 0);
    });

    state.allCategories.forEach((cat) => {
      const groupId = resolveCategoryGroup(cat);
      const isSelected = selectedSet.has(cat.id);

      categoriesByGroup.get("all").push(cat);
      totalByGroup.set("all", totalByGroup.get("all") + 1);
      if (isSelected) {
        selectedByGroup.set("all", selectedByGroup.get("all") + 1);
      }

      if (categoriesByGroup.has(groupId)) {
        categoriesByGroup.get(groupId).push(cat);
        totalByGroup.set(groupId, totalByGroup.get(groupId) + 1);
        if (isSelected) {
          selectedByGroup.set(groupId, selectedByGroup.get(groupId) + 1);
        }
      }
    });

    return { categoriesByGroup, totalByGroup, selectedByGroup };
  }

  function renderCategoryGroupsBar(groupStats) {
    if (!dom.categoryGroupsBar) return;

    const prevScrollLeft = dom.categoryGroupsBar.scrollLeft;
    dom.categoryGroupsBar.innerHTML = "";

    CATEGORY_GROUPS.forEach((group) => {
      const totalCount = groupStats.totalByGroup.get(group.id) || 0;
      if (totalCount === 0) return;

      const selectedInGroup = groupStats.selectedByGroup.get(group.id) || 0;
      const isActive = state.activeCategoryGroup === group.id;
      const showSelectedBadge = group.id !== "all" && selectedInGroup > 0;

      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = `category-group-tab${isActive ? " active" : ""}${showSelectedBadge ? " has-selected" : ""}`;
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-selected", String(isActive));
      tab.setAttribute("aria-controls", "setup-categories-grid");
      tab.dataset.groupId = group.id;

      tab.innerHTML = `
        <span class="group-tab-icon" aria-hidden="true">${group.icon}</span>
        <span class="group-tab-label">${group.label}</span>
        <span class="group-tab-count" aria-label="إجمالي الفئات">${totalCount}</span>
        ${
          showSelectedBadge
            ? `<span class="group-tab-selected-badge" aria-label="${selectedInGroup} فئات مختارة">${selectedInGroup} مختارة</span>`
            : ""
        }
      `;

      tab.addEventListener("click", () => setActiveCategoryGroup(group.id));
      dom.categoryGroupsBar.appendChild(tab);
    });

    dom.categoryGroupsBar.scrollLeft = prevScrollLeft;
  }

  function setActiveCategoryGroup(groupId) {
    if (state.activeCategoryGroup === groupId) return;
    state.activeCategoryGroup = groupId;
    renderSetupScreen();

    if (dom.categoryGroupsBar) {
      const activeTab = dom.categoryGroupsBar.querySelector(`[data-group-id="${groupId}"]`);
      if (activeTab && typeof activeTab.scrollIntoView === "function") {
        activeTab.scrollIntoView({ behavior: "smooth", inline: "nearest", block: "nearest" });
      }
    }
  }

  /* =========================================================
     إعدادات وسائل المساعدة واللعب التكتيكي في شاشة الإعداد
     ========================================================= */
  function toggleTacticalSetupPanel(forceOpen) {
    state.tacticalPanelOpen =
      typeof forceOpen === "boolean" ? forceOpen : !state.tacticalPanelOpen;
    renderTacticalSetupPanel();
  }

  function renderTacticalSetupPanel() {
    if (!dom.tacticalSetupPanel) return;
    const cfg = state.setupSettings;

    if (dom.btnToggleTacticalPanel && dom.tacticalPanelBody) {
      dom.btnToggleTacticalPanel.setAttribute("aria-expanded", String(state.tacticalPanelOpen));
      dom.tacticalPanelBody.hidden = !state.tacticalPanelOpen;
    }

    if (dom.tacticalSummaryPills) {
      const hintLabel = cfg.hintEnabled
        ? cfg.hintPenalty > 0
          ? `💡 تلميح (-${Math.round(cfg.hintPenalty * 100)}%)`
          : "💡 تلميح (مجاني)"
        : "💡 تلميح (معطّل)";
      const doubleLabel =
        cfg.doubleEnabled && cfg.doubleCount > 0
          ? `⚡ 2x (${cfg.doubleCount})`
          : "⚡ 2x (معطّل)";
      const swapLabel =
        cfg.swapEnabled && cfg.swapCount > 0
          ? `🔄 تبديل (${cfg.swapCount})`
          : "🔄 تبديل (معطّل)";
      const stealLabel = cfg.stealEnabled
        ? `🔥 سرقة (${Math.round(cfg.stealMultiplier * 100)}% • ${cfg.stealTimerSeconds}ث)`
        : "🔥 سرقة (معطّل)";
      const mainTimerSec = Number(cfg.mainTimerSeconds);
      const timerLabel =
        mainTimerSec === 0 ? "⏱️ بدون مؤقت" : `⏱️ المؤقت (${mainTimerSec || MAIN_TIMER_SECONDS}ث)`;
      const finalLabel =
        cfg.finalRoundMode === "always"
          ? "⚔️ حسم: دائماً"
          : cfg.finalRoundMode === "off"
            ? "⚔️ حسم: معطّل"
            : "⚔️ حسم: عند التعادل";
      const ddCount = Number(cfg.dailyDoubleCount) || 0;
      const ddLabel = ddCount > 0 ? `🌟 ذهبي (${ddCount})` : "🌟 ذهبي (معطّل)";

      dom.tacticalSummaryPills.innerHTML = `
        <span class="tactical-summary-pill ${mainTimerSec > 0 ? "is-active" : "is-off"}">${timerLabel}</span>
        <span class="tactical-summary-pill ${ddCount > 0 ? "is-active" : "is-off"}">${ddLabel}</span>
        <span class="tactical-summary-pill ${cfg.finalRoundMode !== "off" ? "is-active" : "is-off"}">${finalLabel}</span>
        <span class="tactical-summary-pill ${cfg.hintEnabled ? "is-active" : "is-off"}">${hintLabel}</span>
        <span class="tactical-summary-pill ${cfg.doubleEnabled && cfg.doubleCount > 0 ? "is-active" : "is-off"}">${doubleLabel}</span>
        <span class="tactical-summary-pill ${cfg.swapEnabled && cfg.swapCount > 0 ? "is-active" : "is-off"}">${swapLabel}</span>
        <span class="tactical-summary-pill ${cfg.stealEnabled ? "is-active" : "is-off"}">${stealLabel}</span>
      `;
    }

    const syncSwitch = (btnEl, cardEl, enabled) => {
      if (btnEl) {
        btnEl.classList.toggle("active", Boolean(enabled));
        btnEl.setAttribute("aria-checked", String(Boolean(enabled)));
      }
      if (cardEl) {
        cardEl.classList.toggle("is-disabled", !enabled);
      }
    };

    syncSwitch(dom.toggleHintEnabled, dom.tacticalCardHint, cfg.hintEnabled);
    syncSwitch(dom.toggleDoubleEnabled, dom.tacticalCardDouble, cfg.doubleEnabled && cfg.doubleCount > 0);
    syncSwitch(dom.toggleSwapEnabled, dom.tacticalCardSwap, cfg.swapEnabled && cfg.swapCount > 0);
    syncSwitch(dom.toggleStealEnabled, dom.tacticalCardSteal, cfg.stealEnabled);
    syncSwitch(dom.toggleProgressiveBlur, dom.tacticalCardProgressiveBlur, cfg.progressiveBlurEnabled !== false);
    syncSwitch(dom.toggleHiddenTwists, dom.tacticalCardHiddenTwists, cfg.hiddenTwistsEnabled !== false);
    syncWakeLockSetupUI();

    dom.tacticalSetupPanel.querySelectorAll(".tactical-opt-btn").forEach((btn) => {
      const key = btn.dataset.setting;
      const rawVal = btn.dataset.value;
      const isStringKey = key === "finalRoundMode";
      const isMatch = isStringKey
        ? String(cfg[key]) === String(rawVal)
        : Number(cfg[key]) === Number(rawVal);
      btn.classList.toggle("active", isMatch);
      btn.setAttribute("aria-pressed", String(isMatch));
    });
  }

  const TEAM_COLOR_PALETTE = [
    "#06b6d4",
    "#f59e0b",
    "#10b981",
    "#a855f7",
    "#f43f5e",
    "#3b82f6",
    "#f97316",
    "#ec4899"
  ];

  state.requiredCategories = REQUIRED_CATEGORIES;
  state.setupPresetMode = "classic-6"; // "quick-4" | "classic-6" | "extended-8" | "marathon-10" | "surprise-6"
  state.setupWizardStep = 1; // 1 | 2 | 3
  state.activeMainCategoryId = null; // null = Level 1 (Main Cards), string = Level 2 (Subcategories)
  state.activeSubGroupTab = "all"; // "all" | "egyptian-art" | "syrian-art" | "foreign-cinema"
  state.subSearchQuery = "";
  state.subQuickFilter = "all";
  state.arabCountriesSort = "default"; // "default" | "ready" | "alpha"
  state.arabHideComingSoon = false;
  state.quickFilter = "all"; // "all" | "new" | "media" | "custom" | "favorites"
  state.teamColors = TEAM_COLOR_PALETTE.slice(0, 6);

  function getTargetCategoriesCount() {
    const count = Number(state.requiredCategories);
    return ALLOWED_REQUIRED_CATEGORIES.includes(count) ? count : REQUIRED_CATEGORIES;
  }

  function getConfiguredTeamCount() {
    const raw = Number(state.setupSettings && state.setupSettings.teamCount);
    return Number.isInteger(raw) && raw >= 2 && raw <= 6 ? raw : 2;
  }

  function getSetupTeamNames() {
    const count = getConfiguredTeamCount();
    const defaults = [
      "الفريق الأول",
      "الفريق الثاني",
      "الفريق الثالث",
      "الفريق الرابع",
      "الفريق الخامس",
      "الفريق السادس"
    ];
    const inputs = [
      dom.team1Input,
      dom.team2Input,
      dom.team3Input,
      dom.team4Input,
      document.getElementById("team5-input"),
      document.getElementById("team6-input")
    ];
    const names = [];
    for (let i = 0; i < count; i++) {
      const val = inputs[i] && typeof inputs[i].value === "string" ? inputs[i].value.trim() : "";
      names.push(val || defaults[i]);
    }
    return names;
  }

  function getSetupTeamColors() {
    const count = getConfiguredTeamCount();
    const out = [];
    for (let i = 0; i < count; i++) {
      out.push(state.teamColors[i] || TEAM_COLOR_PALETTE[i % TEAM_COLOR_PALETTE.length]);
    }
    return out;
  }

  function renderTeamCountSetupUI() {
    const count = getConfiguredTeamCount();
    if (dom.teamsInputsGrid) {
      dom.teamsInputsGrid.dataset.teamCount = String(count);
    }
    if (dom.teamsVsDivider) {
      dom.teamsVsDivider.hidden = count !== 2;
    }
    for (let i = 3; i <= 6; i++) {
      const cardEl = document.getElementById(`team-input-card-${i}`);
      if (cardEl) cardEl.hidden = count < i;
    }

    if (dom.teamCountSelector) {
      dom.teamCountSelector.querySelectorAll(".team-count-pill").forEach((pill) => {
        const val = Number(pill.dataset.teamCount);
        const isActive = val === count;
        pill.classList.toggle("active", isActive);
        pill.setAttribute("aria-pressed", String(isActive));
      });
    }

    // رسم لوحة ألوان لكل فريق (2-6 فرق)
    for (let idx = 0; idx < 6; idx++) {
      const chosen = state.teamColors[idx] || TEAM_COLOR_PALETTE[idx % TEAM_COLOR_PALETTE.length];
      const dot = document.querySelector(`[data-team-dot="${idx}"]`);
      if (dot) {
        dot.style.background = chosen;
        dot.style.boxShadow = `0 0 10px ${chosen}`;
      }
      const cardEl = document.getElementById(`team-input-card-${idx + 1}`);
      if (cardEl) {
        cardEl.style.borderColor = `${chosen}66`;
      }
      const swatchesWrap = document.querySelector(`[data-team-swatches="${idx}"]`);
      if (swatchesWrap) {
        swatchesWrap.innerHTML = TEAM_COLOR_PALETTE.map(
          (hex) =>
            `<button type="button" class="team-color-swatch${hex.toLowerCase() === chosen.toLowerCase() ? " active" : ""}" data-pick-team-idx="${idx}" data-pick-color="${hex}" style="background:${hex};" title="اختيار لون للفريق ${idx + 1}" aria-label="لون ${hex}"></button>`
        ).join("");
      }
    }
  }

  function updateSetupSetting(patch) {
    const merged = { ...state.setupSettings, ...patch };
    if (typeof patch.doubleCount === "number") {
      if (patch.doubleCount > 0) {
        state.preferredDoubleCount = patch.doubleCount;
        merged.doubleEnabled = true;
      } else {
        merged.doubleEnabled = false;
      }
    }
    if (typeof patch.swapCount === "number") {
      if (patch.swapCount > 0) {
        state.preferredSwapCount = patch.swapCount;
        merged.swapEnabled = true;
      } else {
        merged.swapEnabled = false;
      }
    }
    state.setupSettings = matchStore.saveSettings(merged);
    saveSeenJeemSetupDraft();
    renderTacticalSetupPanel();
  }

  function resetTacticalSettingsToDefaults() {
    const defaults = matchStore.getDefaultSettings();
    state.preferredDoubleCount = defaults.doubleCount;
    state.preferredSwapCount = defaults.swapCount;
    state.setupSettings = matchStore.saveSettings(defaults);
    saveSeenJeemSetupDraft();
    renderTacticalSetupPanel();
    showToast("تمت استعادة الإعدادات التكتيكية المتوازنة ⚡", "info");
  }

  function getCustomCategoryIdsSet() {
    const ids = new Set();
    (state.customCategories || []).forEach((c) => {
      if (c && c.id) ids.add(c.id);
    });
    if (window.SeenJeemCustomPacksStore && typeof window.SeenJeemCustomPacksStore.getAllSync === "function") {
      window.SeenJeemCustomPacksStore.getAllSync().forEach((c) => {
        if (c && c.id) ids.add(c.id);
      });
    }
    return ids;
  }

  function setSetupWizardStep(stepNum) {
    const targetStep = stepNum === 3 ? 3 : stepNum === 2 ? 2 : 1;
    const reqCount = getTargetCategoriesCount();
    if (targetStep === 3 && state.selectedCategoryIds.length !== reqCount) {
      showToast(`يرجى إكمال اختيار ${reqCount} فئات أولاً قبل المراجعة والانطلاق`, "warning");
      return;
    }
    state.setupWizardStep = targetStep;

    for (let i = 1; i <= 3; i++) {
      const el = document.getElementById(`sj-step-${i}`);
      if (el) el.hidden = i !== targetStep;
    }

    const stepper = document.getElementById("sj-wizard-stepper");
    if (stepper) {
      stepper.querySelectorAll("[data-sj-step]").forEach((btn) => {
        const sVal = Number(btn.dataset.sjStep);
        btn.classList.toggle("active", sVal === targetStep);
        btn.classList.toggle("is-done", sVal < targetStep || (sVal === 1 && state.selectedCategoryIds.length === reqCount));
        if (sVal === targetStep) btn.setAttribute("aria-current", "step");
        else btn.removeAttribute("aria-current");
      });
    }

    const dock = document.getElementById("setup-action-dock");
    if (dock) {
      const sjVisible = document.getElementById("seen-jeem-setup-view") && !document.getElementById("seen-jeem-setup-view").hidden;
      dock.hidden = !sjVisible || targetStep !== 1;
    }

    if (targetStep === 2) {
      renderTeamCountSetupUI();
      renderProfileSwitcher();
      renderTacticalSetupPanel();
    } else if (targetStep === 3) {
      renderStep3ReviewSummary();
    }

    saveSeenJeemSetupDraft();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function applySetupPreset(presetMode) {
    const browser = window.SeenJeemCategoryBrowser;
    state.setupPresetMode = presetMode;

    document.querySelectorAll("#sj-presets-bar .sj-preset-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.presetMode === presetMode);
    });

    const trimSelectedToLimit = (limit) => {
      if (state.selectedCategoryIds.length > limit) {
        state.selectedCategoryIds = state.selectedCategoryIds.slice(0, limit);
        state._sjDraftPendingCategoryIds = null;
      }
    };

    if (presetMode === "quick-4") {
      state.requiredCategories = 4;
      trimSelectedToLimit(4);
      saveSeenJeemSetupDraft();
      renderSetupScreen();
      showToast("⚡ تم اختيار وضع «جولة سريعة» (4 فئات)", "info");
    } else if (presetMode === "extended-8") {
      state.requiredCategories = 8;
      trimSelectedToLimit(8);
      saveSeenJeemSetupDraft();
      renderSetupScreen();
      showToast("🚀 تم اختيار وضع «تحدي موسّع» (8 فئات)", "info");
    } else if (presetMode === "marathon-10") {
      state.requiredCategories = 10;
      trimSelectedToLimit(10);
      saveSeenJeemSetupDraft();
      renderSetupScreen();
      showToast("👑 تم اختيار وضع «ماراثون» (10 فئات)", "info");
    } else if (presetMode === "surprise-6") {
      state.requiredCategories = 6;
      if (browser && typeof browser.completeRandomSelection === "function") {
        const res = browser.completeRandomSelection(state.allCategories, [], 6, {
          resolveGroupFn: resolveCategoryGroup,
          customIdsSet: getCustomCategoryIdsSet(),
          getNewCountFn: getCategoryNewCount,
          hasMinQuestionsFn: hasMinimumBoardQuestions
        });
        state.selectedCategoryIds = res.selectedIds;
      } else {
        selectBalancedCategories();
      }
      state._sjDraftPendingCategoryIds = null;
      saveSeenJeemSetupDraft();
      renderSetupScreen();
      if (window.SeenJeemAudio) window.SeenJeemAudio.playTileOpen();
      showToast("🎲 تم اختيار 6 فئات مفاجئة متنوعة تلقائياً — خصّص فرقك الآن!", "success");
      setSetupWizardStep(2);
    } else {
      state.setupPresetMode = "classic-6";
      state.requiredCategories = 6;
      trimSelectedToLimit(6);
      saveSeenJeemSetupDraft();
      renderSetupScreen();
      showToast("🔥 تم اختيار الوضع «الكلاسيكي» (6 فئات)", "info");
    }
  }

  let _curatedPackLaunching = false;

  function renderCuratedPacksStrip() {
    const strip = document.getElementById("sj-curated-packs-strip");
    if (!strip) return;
    const browser = window.SeenJeemCategoryBrowser;
    const packs = browser && Array.isArray(browser.CURATED_PACKS) ? browser.CURATED_PACKS : [];
    const section = document.getElementById("sj-curated-packs-section");
    if (packs.length === 0) {
      if (section) section.hidden = true;
      strip.innerHTML = "";
      return;
    }
    if (section) section.hidden = false;

    const getIconSvg = (name, cls) =>
      window.TaaleelahIcons && typeof window.TaaleelahIcons.getIcon === "function"
        ? window.TaaleelahIcons.getIcon(name, cls)
        : "";

    const playIcon = getIconSvg("play", "ui-icon sj-curated-launch-svg");
    const slidersIcon = getIconSvg("sliders", "ui-icon sj-curated-edit-svg");

    strip.innerHTML = packs
      .map((pack) => {
        const packIcon = getIconSvg(pack.icon, "ui-icon sj-curated-pack-svg");
        const safeId = escapeHtml(pack.id);
        const safeTitle = escapeHtml(pack.title);
        const safeSub = escapeHtml(pack.subtitle || "");
        const editAria = escapeHtml(`تخصيص الفرق والفئات لحزمة ${pack.title}`);
        return `
          <div class="sj-curated-pack-card" role="listitem" data-pack-card-id="${safeId}">
            <button
              type="button"
              class="sj-curated-pack-main"
              data-curated-pack-id="${safeId}"
              data-curated-action="launch"
            >
              <span class="sj-curated-pack-top">
                <span class="sj-curated-pack-ico" aria-hidden="true">${packIcon}</span>
                <strong class="sj-curated-pack-title">${safeTitle}</strong>
              </span>
              <span class="sj-curated-pack-desc">${safeSub}</span>
              <span class="sj-curated-pack-cta">
                <span class="sj-curated-launch-pill">${playIcon}<span>انطلق</span></span>
              </span>
            </button>
            <button
              type="button"
              class="sj-curated-pack-edit"
              data-curated-pack-id="${safeId}"
              data-curated-action="customize"
              aria-label="${editAria}"
              title="اختيار الفئات وتخصيص الفرق"
            >${slidersIcon}</button>
          </div>
        `;
      })
      .join("");
  }

  async function applyCuratedPack(packId, { autoLaunch = true } = {}) {
    if (_curatedPackLaunching) return;
    const browser = window.SeenJeemCategoryBrowser;
    if (!browser || typeof browser.selectCuratedPackCategories !== "function") {
      showToast("تعذّر تحميل نظام الحزم الجاهزة حالياً — يمكنك اختيار الفئات يدوياً.", "warning");
      return;
    }

    _curatedPackLaunching = true;
    const strip = document.getElementById("sj-curated-packs-strip");
    if (strip) strip.classList.add("is-busy");

    try {
      if (!Array.isArray(state.allCategories) || state.allCategories.length < 6) {
        if (!state.categoryMetaLoaded && !isFullBankLoaded()) {
          await ensureCategoryMetaLoaded().catch(() => {});
        }
      }

      if (!Array.isArray(state.allCategories) || state.allCategories.length === 0) {
        showToast("جاري تحميل بنك الفئات — حاول مجدداً بعد لحظة.", "warning");
        return;
      }

      const res = browser.selectCuratedPackCategories(packId, state.allCategories, 6, {
        resolveGroupFn: resolveCategoryGroup,
        customIdsSet: getCustomCategoryIdsSet(),
        getNewCountFn: getCategoryNewCount,
        hasMinQuestionsFn: hasMinimumBoardQuestions
      });

      if (!res || !res.pack || !Array.isArray(res.selectedIds) || res.selectedIds.length < 6) {
        showToast("لا تتوفر 6 فئات صالحة كافية لتشغيل هذه الحزمة حالياً.", "warning");
        return;
      }

      state.setupPresetMode = "classic-6";
      state.requiredCategories = 6;
      document.querySelectorAll("#sj-presets-bar .sj-preset-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.presetMode === "classic-6");
      });

      state.selectedCategoryIds = res.selectedIds.slice(0, 6);
      state._sjDraftPendingCategoryIds = null;
      saveSeenJeemSetupDraft();

      if (window.SeenJeemAudio && typeof window.SeenJeemAudio.playTileOpen === "function") {
        window.SeenJeemAudio.playTileOpen();
      }
      if (window.TaaleelahHaptics && typeof window.TaaleelahHaptics.tap === "function") {
        window.TaaleelahHaptics.tap();
      }

      if (autoLaunch === true) {
        const loadRes = await ensureCategoriesQuestionsLoaded(state.selectedCategoryIds).catch(() => null);
        if (loadRes && Array.isArray(loadRes.failedIds) && loadRes.failedIds.length > 0 && loadRes.loadedIds.length === 0) {
          showToast("تعذّر تحميل أسئلة الفئات المختارة — تحقق من الاتصال وحاول مجدداً.", "warning");
          return;
        }
        flushScheduledRebuild();
        showToast(`تم تجهيز حزمة «${res.pack.title}» — انطلقت الجولة!`, "success");
        startNewGame({ requiredCategories: 6 });
      } else {
        renderSetupScreen();
        showToast(`تم اختيار 6 فئات لحزمة «${res.pack.title}» — خصّص فرقك الآن!`, "success");
        setSetupWizardStep(2);
      }
    } finally {
      _curatedPackLaunching = false;
      if (strip) strip.classList.remove("is-busy");
    }
  }

  function completeRemainingCategoriesRandomly() {
    const browser = window.SeenJeemCategoryBrowser;
    const reqCount = getTargetCategoriesCount();
    if (state.selectedCategoryIds.length >= reqCount) {
      showToast(`اكتمل بالفعل اختيار ${reqCount} فئات! اضغط «التالي» لإعداد الفرق.`, "info");
      return;
    }
    if (browser && typeof browser.completeRandomSelection === "function") {
      const res = browser.completeRandomSelection(state.allCategories, state.selectedCategoryIds, reqCount, {
        resolveGroupFn: resolveCategoryGroup,
        customIdsSet: getCustomCategoryIdsSet(),
        getNewCountFn: getCategoryNewCount,
        hasMinQuestionsFn: hasMinimumBoardQuestions
      });
      state.selectedCategoryIds = res.selectedIds;
      state._sjDraftPendingCategoryIds = null;
      saveSeenJeemSetupDraft();
      renderSetupScreen();
      if (window.SeenJeemAudio) window.SeenJeemAudio.playTileOpen();
      showToast(
        res.addedCount > 0
          ? `🎲 تمت إضافة ${res.addedCount} فئات جديدة ومتنوعة لإكمال التشكيلة!`
          : "اكتمل اختيار الفئات المطلوبة!",
        "success"
      );
    } else {
      selectBalancedCategories();
    }
  }

  function renderStep3ReviewSummary() {
    const container = document.getElementById("sj-review-summary");
    if (!container) return;
    const reqCount = getTargetCategoriesCount();
    const chosenCats = state.selectedCategoryIds
      .map((id) => state.allCategories.find((c) => c.id === id))
      .filter(Boolean);
    const teamNames = getSetupTeamNames();
    const teamColors = getSetupTeamColors();
    const cfg = state.setupSettings || {};
    const activeProfile = historyStore.getActiveProfile();

    container.innerHTML = `
      <div class="sj-review-box">
        <h3>🎯 الفئات المختارة (${chosenCats.length} / ${reqCount})</h3>
        <div class="sj-review-chips">
          ${chosenCats
            .map(
              (c) => `<span class="sj-review-chip"><span>${escapeHtml(c.icon || "🎯")}</span><span>${escapeHtml(c.name)}</span></span>`
            )
            .join("")}
        </div>
      </div>

      <div class="sj-review-box">
        <h3>👥 الفرق المشاركة (${teamNames.length} فرق)</h3>
        <div class="sj-review-chips">
          ${teamNames
            .map(
              (name, i) =>
                `<span class="sj-review-chip" style="border-color:${escapeHtml(teamColors[i])}">
                  <span style="width:10px;height:10px;border-radius:50%;background:${escapeHtml(teamColors[i])};display:inline-block;"></span>
                  <span>${escapeHtml(name)}</span>
                </span>`
            )
            .join("")}
        </div>
      </div>

      <div class="sj-review-box">
        <h3>⚙️ قواعد الجلسة النشطة</h3>
        <div class="sj-review-chips">
          <span class="sj-review-chip">👤 المجموعة: ${escapeHtml(activeProfile.name)}</span>
          <span class="sj-review-chip">⏱️ المؤقت: ${cfg.mainTimerSeconds ? `${cfg.mainTimerSeconds}ث` : "معطّل"}</span>
          <span class="sj-review-chip">⚡ 2x: ${cfg.doubleEnabled ? cfg.doubleCount : 0}</span>
          <span class="sj-review-chip">🔄 تبديل: ${cfg.swapEnabled ? cfg.swapCount : 0}</span>
          <span class="sj-review-chip">🌟 المربعات الذهبية: ${cfg.dailyDoubleCount || 0}</span>
        </div>
      </div>
    `;
  }

  function isSetupScreenVisible() {
    const sjView = document.getElementById("seen-jeem-setup-view");
    return Boolean(
      dom.setupScreen &&
        dom.setupScreen.classList.contains("active") &&
        (!sjView || !sjView.hidden)
    );
  }

  function computeSetupRenderSignature(favList) {
    const activeProfile = historyStore && typeof historyStore.getActiveProfile === "function"
      ? historyStore.getActiveProfile()
      : null;
    const playedCount = activeProfile ? Number(activeProfile.playedCount) || 0 : 0;
    const disabledCount = getDisabledQuestionsCacheCount();
    const cfg = state.setupSettings || {};
    return [
      state._bankCategoriesVersion || 0,
      Array.isArray(state.allCategories) ? state.allCategories.length : 0,
      getTargetCategoriesCount(),
      String(state.setupPresetMode || "classic-6"),
      String(state.searchQuery || ""),
      String(state.quickFilter || "all"),
      String(state.activeMainCategoryId || ""),
      String(state.activeSubGroupTab || "all"),
      String(state.arabCountriesSort || "default"),
      state.arabHideComingSoon ? "1" : "0",
      state.hideCompleted ? "1" : "0",
      Array.isArray(state.selectedCategoryIds) ? state.selectedCategoryIds.join(",") : "",
      Array.isArray(favList) ? favList.join(",") : "",
      activeProfile ? `${activeProfile.id}:${activeProfile.name}:${playedCount}` : "",
      disabledCount,
      cfg.teamCount || 2,
      cfg.mainTimerSeconds || 0,
      cfg.doubleEnabled ? cfg.doubleCount || 0 : -1,
      cfg.swapEnabled ? cfg.swapCount || 0 : -1,
      cfg.dailyDoubleCount || 0,
      cfg.finalRoundEnabled ? "1" : "0"
    ].join("|");
  }

  function renderSetupScreen(options = null) {
    const forceRender = Boolean(options && options.force);
    if (!forceRender && !isSetupScreenVisible()) {
      state._setupRenderDirty = true;
      return;
    }

    const browser = window.SeenJeemCategoryBrowser;
    const favList = browser ? browser.loadFavorites() : [];
    const renderSig = computeSetupRenderSignature(favList);
    if (
      !forceRender &&
      !state._setupRenderDirty &&
      state._lastSetupRenderKey === renderSig &&
      dom.setupCategoriesGrid &&
      dom.setupCategoriesGrid.childElementCount > 0
    ) {
      updateSetupControls();
      return;
    }
    state._lastSetupRenderKey = renderSig;
    state._setupRenderDirty = false;

    renderProfileSwitcher();
    renderTeamCountSetupUI();
    renderTacticalSetupPanel();
    const curatedStripEl = document.getElementById("sj-curated-packs-strip");
    if (curatedStripEl && curatedStripEl.childElementCount === 0) {
      renderCuratedPacksStrip();
    }

    const reqCount = getTargetCategoriesCount();
    const headingText = document.getElementById("sj-categories-heading-text");
    if (headingText) {
      headingText.textContent = `اختر ${reqCount} فئات للجولة`;
    }
    const targetSpan = document.getElementById("target-cat-count");
    if (targetSpan) targetSpan.textContent = String(reqCount);

    const activePresetMode =
      state.setupPresetMode ||
      (reqCount === 4 ? "quick-4" : reqCount === 8 ? "extended-8" : reqCount === 10 ? "marathon-10" : "classic-6");
    document.querySelectorAll("#sj-presets-bar .sj-preset-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.presetMode === activePresetMode);
    });

    const rawSearch = typeof state.searchQuery === "string" ? state.searchQuery : "";
    const trimmedSearch = rawSearch.trim();
    if (dom.btnClearSearch) {
      dom.btnClearSearch.hidden = trimmedSearch.length === 0;
    }

    const customIdsSet = getCustomCategoryIdsSet();
    const favSet = new Set(favList);

    // تحديث شريط الفلاتر السريعة وعداد المفضلة
    const favCountEl = document.getElementById("fav-filter-count");
    if (favCountEl) {
      favCountEl.textContent = String(favList.length);
      favCountEl.hidden = favList.length === 0;
    }
    const quickFiltersBar = document.getElementById("category-quick-filters");
    if (quickFiltersBar) {
      quickFiltersBar.querySelectorAll("[data-quick-filter]").forEach((chip) => {
        const isAct = chip.dataset.quickFilter === state.quickFilter;
        chip.classList.toggle("active", isAct);
        chip.setAttribute("aria-pressed", String(isAct));
      });
    }

    const breadcrumbBar = document.getElementById("category-breadcrumb-bar");
    const breadcrumbCurrent = document.getElementById("category-breadcrumb-current");
    const subGroupTabsBar = document.getElementById("category-subgroup-tabs");
    const subToolbar = document.getElementById("category-sub-toolbar");
    const isGlobalFlatView = !state.activeMainCategoryId && (Boolean(trimmedSearch) || state.quickFilter !== "all");
    const mainGroups = browser
      ? browser.buildMainCategoryGroups(state.allCategories, {
          resolveGroupFn: resolveCategoryGroup,
          customIdsSet,
          selectedIds: state.selectedCategoryIds,
          getNewCountFn: getCategoryNewCount
        })
      : [];

    // التأكد أن الفئة الرئيسية المفتوحة ما زالت موجودة
    if (state.activeMainCategoryId && !mainGroups.some((g) => g.id === state.activeMainCategoryId)) {
      state.activeMainCategoryId = null;
      state.activeSubGroupTab = "all";
    }

    dom.setupCategoriesGrid.innerHTML = "";

    // المستوى الأول: بطاقات الفئات الرئيسية والدول العربية (عند عدم البحث الشامل وعدم تفعيل فلتر وعدم الدخول لفئة رئيسية)
    if (!isGlobalFlatView && !state.activeMainCategoryId && browser) {
      if (dom.categorySearchInput) {
        dom.categorySearchInput.placeholder = "ابحث عن فئة أو موضوع... (أو استخدم الفلاتر السريعة)";
      }
      if (breadcrumbBar) breadcrumbBar.hidden = true;
      if (subGroupTabsBar) {
        subGroupTabsBar.hidden = true;
        subGroupTabsBar.innerHTML = "";
      }
      if (subToolbar) subToolbar.hidden = true;
      dom.setupCategoriesGrid.classList.add("is-main-level");

      mainGroups.forEach((group) => {
        const card = document.createElement("button");
        card.type = "button";
        card.className = `main-cat-card${group.selectedCount > 0 ? " has-selections" : ""}${group.isCountry ? " is-country-card" : ""}${group.subGroupStats && group.subGroupStats.length > 0 ? " has-subgroups" : ""}`;
        card.style.setProperty("--main-color", group.accent || group.color || "#38bdf8");
        if (group.gradient) {
          card.style.setProperty("--main-gradient", group.gradient);
        }
        card.dataset.mainCatId = group.id;

        const subGroupPreviewHtml =
          Array.isArray(group.subGroupStats) && group.subGroupStats.length > 0
            ? `<div class="main-cat-subgroups-preview">${group.subGroupStats
                .map((sg) => `<span class="main-cat-subgroup-pill">${escapeHtml(sg.icon || "🎬")} ${escapeHtml(sg.label)}</span>`)
                .join("")}</div>`
            : "";

        const subMetaLeft =
          group.id === "arab-countries"
            ? `${group.subCount} دولة عربية`
            : `${group.subCount} فئة فرعية`;
        const subMetaRight =
          group.id === "arab-countries" && group.comingSoonCount > 0
            ? `🟢 ${group.readyCount} جاهزة • ${group.newQuestionsTotal} سؤال`
            : `🟢 ${group.newQuestionsTotal} سؤال جديد`;

        card.innerHTML = `
          ${group.selectedCount > 0 ? `<span class="main-cat-sel-badge">✓ ${group.selectedCount} مختارة</span>` : ""}
          <div class="main-cat-body">
            <div class="main-cat-icon" aria-hidden="true">${escapeHtml(group.icon || "📚")}</div>
            <div class="main-cat-title">${escapeHtml(group.label)}</div>
            ${subGroupPreviewHtml}
            <div class="main-cat-meta">
              <span>${subMetaLeft}</span>
              <span>${subMetaRight}</span>
            </div>
          </div>
        `;
        if (typeof browser.attachCoverImage === "function") {
          browser.attachCoverImage(card, browser.getGroupCoverSources(group), { alt: group.label });
        }
        card.addEventListener("click", () => {
          state.activeMainCategoryId = group.id;
          state.activeSubGroupTab = "all";
          state.searchQuery = "";
          state.quickFilter = "all";
          if (dom.categorySearchInput) dom.categorySearchInput.value = "";
          renderSetupScreen();
        });
        dom.setupCategoriesGrid.appendChild(card);
      });

      updateSetupControls();
      if (window.AlMaidanAnalytics && typeof window.AlMaidanAnalytics.refreshAdSlots === "function") {
        window.AlMaidanAnalytics.refreshAdSlots();
      }
      return;
    }

    // المستوى الثاني أو نتائج البحث/الفلاتر السريعة: بطاقات الفئات الفرعية
    dom.setupCategoriesGrid.classList.remove("is-main-level");
    const isInSubScope = Boolean(!isGlobalFlatView && state.activeMainCategoryId);
    const activeGroupObj = isInSubScope ? mainGroups.find((g) => g.id === state.activeMainCategoryId) : null;

    if (dom.categorySearchInput) {
      if (isInSubScope && state.activeMainCategoryId === "arab-countries") {
        dom.categorySearchInput.placeholder = "ابحث عن دولة عربية (مثل: الأردن، فلسطين، السعودية، مصر)...";
      } else if (isInSubScope && activeGroupObj) {
        dom.categorySearchInput.placeholder = `ابحث داخل «${activeGroupObj.label}»...`;
      } else {
        dom.categorySearchInput.placeholder = "ابحث عن فئة أو موضوع... (أو استخدم الفلاتر السريعة)";
      }
    }

    if (breadcrumbBar) {
      if (isInSubScope) {
        breadcrumbBar.hidden = false;
        if (breadcrumbCurrent && activeGroupObj) {
          breadcrumbCurrent.textContent = `${activeGroupObj.icon || "📂"} ${activeGroupObj.label}`;
        }
      } else {
        breadcrumbBar.hidden = true;
      }
    }

    // شريط التبويبات (Tabs) للمجموعات المجمّعة مثل «أفلام ومسلسلات» (الفن المصري، الفن السوري، مسلسلات وأفلام أجنبية)
    const activeSubGroups =
      isInSubScope && activeGroupObj && Array.isArray(activeGroupObj.subGroupStats) && activeGroupObj.subGroupStats.length > 0
        ? activeGroupObj.subGroupStats
        : [];
    const validTabIds = new Set(["all", ...activeSubGroups.map((sg) => sg.id)]);
    if (!validTabIds.has(state.activeSubGroupTab)) {
      state.activeSubGroupTab = "all";
    }

    if (subGroupTabsBar) {
      if (activeSubGroups.length > 0) {
        subGroupTabsBar.hidden = false;
        subGroupTabsBar.innerHTML = "";

        const tabsDef = [
          {
            id: "all",
            label: "الكل",
            icon: activeGroupObj.icon || "🎬",
            color: activeGroupObj.accent || activeGroupObj.color || "#ec4899",
            count: activeGroupObj.subCount,
            selectedCount: activeGroupObj.selectedCount
          },
          ...activeSubGroups
        ];

        tabsDef.forEach((tabDef) => {
          const isAct = state.activeSubGroupTab === tabDef.id;
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = `subgroup-tab-btn${isAct ? " active" : ""}${tabDef.selectedCount > 0 ? " has-selections" : ""}`;
          btn.setAttribute("role", "tab");
          btn.setAttribute("aria-selected", String(isAct));
          btn.dataset.subgroupTabId = tabDef.id;
          if (tabDef.color) {
            btn.style.setProperty("--tab-color", tabDef.color);
          }
          btn.innerHTML = `
            <span class="subgroup-tab-icon" aria-hidden="true">${escapeHtml(tabDef.icon || "🎬")}</span>
            <span class="subgroup-tab-label">${escapeHtml(tabDef.label)}</span>
            <span class="subgroup-tab-count">${tabDef.count}</span>
            ${tabDef.id !== "all" && tabDef.selectedCount > 0 ? `<span class="subgroup-tab-sel">✓ ${tabDef.selectedCount}</span>` : ""}
          `;
          btn.addEventListener("click", () => {
            if (state.activeSubGroupTab === tabDef.id) return;
            state.activeSubGroupTab = tabDef.id;
            renderSetupScreen();
          });
          subGroupTabsBar.appendChild(btn);
        });
      } else {
        subGroupTabsBar.hidden = true;
        subGroupTabsBar.innerHTML = "";
      }
    }

    const isInArabCountries = Boolean(isInSubScope && state.activeMainCategoryId === "arab-countries");
    const arabControlsBar = document.getElementById("arab-countries-controls");
    const btnToggleHideComingSoon = document.getElementById("btn-toggle-hide-coming-soon");

    if (subToolbar) {
      subToolbar.hidden = !isInArabCountries;
    }

    if (arabControlsBar) {
      arabControlsBar.hidden = !isInArabCountries;
      if (isInArabCountries) {
        const currentSort = state.arabCountriesSort || "default";
        arabControlsBar.querySelectorAll("[data-arab-sort]").forEach((chip) => {
          const isAct = chip.dataset.arabSort === currentSort;
          chip.classList.toggle("active", isAct);
          chip.setAttribute("aria-pressed", String(isAct));
        });
        if (btnToggleHideComingSoon) {
          const hideAct = Boolean(state.arabHideComingSoon);
          btnToggleHideComingSoon.classList.toggle("active", hideAct);
          btnToggleHideComingSoon.setAttribute("aria-pressed", String(hideAct));
          btnToggleHideComingSoon.textContent = hideAct ? "👁️ إظهار كل الدول (22)" : "👁️ إخفاء «قريباً»";
        }
      }
    }

    const filteredItems = browser
      ? browser.filterSubcategories(state.allCategories, {
          query: rawSearch,
          quickFilter: state.quickFilter || "all",
          activeMainId: isInSubScope ? state.activeMainCategoryId : null,
          activeSubGroupId: isInSubScope && activeSubGroups.length > 0 ? state.activeSubGroupTab || "all" : "all",
          scopeToActiveMain: isInSubScope,
          arabSort: isInArabCountries ? state.arabCountriesSort || "default" : "default",
          hideComingSoon: isInArabCountries ? Boolean(state.arabHideComingSoon) : false,
          favoritesList: favList,
          customIdsSet,
          resolveGroupFn: resolveCategoryGroup,
          getNewCountFn: getCategoryNewCount
        })
      : state.allCategories.map((c) => ({ category: c, mainMeta: { id: "general", label: "", icon: "🎯", color: "#06b6d4" }, subGroupMeta: null, isComingSoon: false }));

    if (filteredItems.length === 0) {
      const emptyBox = document.createElement("div");
      emptyBox.className = "categories-empty-state";
      emptyBox.innerHTML = isInSubScope
        ? `
          <div class="categories-empty-icon" aria-hidden="true">🔍</div>
          <div class="categories-empty-title">لا توجد فئات فرعية مطابقة داخل هذا القسم حالياً</div>
          <div class="categories-empty-desc">جرّب التبديل إلى تبويب آخر أو تعديل كلمة البحث لعرض بقية الفئات الفرعية.</div>
        `
        : `
          <div class="categories-empty-icon" aria-hidden="true">🔍</div>
          <div class="categories-empty-title">لا توجد فئات مطابقة للتصفية الحالية</div>
          <div class="categories-empty-desc">جرّب تعديل كلمة البحث أو اختيار فلتر آخر أو العودة لكل الفئات الرئيسية.</div>
        `;
      const resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "btn btn-secondary btn-sm";
      resetBtn.textContent = isInSubScope ? "إظهار جميع الفئات الفرعية" : "عرض كل الفئات الرئيسية";
      resetBtn.addEventListener("click", () => {
        if (isInSubScope) {
          state.activeSubGroupTab = "all";
          state.searchQuery = "";
          state.quickFilter = "all";
          state.arabHideComingSoon = false;
          if (dom.categorySearchInput) dom.categorySearchInput.value = "";
        } else {
          state.searchQuery = "";
          state.quickFilter = "all";
          state.activeMainCategoryId = null;
          state.activeSubGroupTab = "all";
          if (dom.categorySearchInput) dom.categorySearchInput.value = "";
        }
        renderSetupScreen();
      });
      emptyBox.appendChild(resetBtn);
      dom.setupCategoriesGrid.appendChild(emptyBox);
      updateSetupControls();
      if (window.AlMaidanAnalytics && typeof window.AlMaidanAnalytics.refreshAdSlots === "function") {
        window.AlMaidanAnalytics.refreshAdSlots();
      }
      return;
    }

    filteredItems.forEach(({ category: cat, mainMeta, subGroupMeta, isComingSoon: itemComingSoon }) => {
      const isArabCountryCard = Boolean(
        browser && typeof browser.isArabCountrySubcategory === "function" && browser.isArabCountrySubcategory(cat)
      );
      const isComingSoon = Boolean(
        itemComingSoon ||
          (browser && typeof browser.isComingSoonCategory === "function" && browser.isComingSoonCategory(cat))
      );
      const isSelected = !isComingSoon && state.selectedCategoryIds.includes(cat.id);
      const isFav = favSet.has(cat.id);
      const totalCount = getPlayableCategoryQuestionsCount(cat);
      const rawTotalCount =
        cat._questionsLoaded === false
          ? totalCount
          : Array.isArray(cat.questions)
            ? cat.questions.length
            : 0;
      const newCount = isComingSoon ? 0 : getCategoryNewCount(cat);
      const isCompleted = !isComingSoon && newCount === 0 && totalCount > 0;
      const playedCount = isComingSoon ? 0 : Math.max(0, totalCount - newCount);
      const hasPartialProgress = !isComingSoon && playedCount > 0 && newCount > 0;
      const playedPercent = totalCount > 0 ? Math.min(100, Math.round((playedCount / totalCount) * 100)) : 0;
      const accentColor = getCategoryAccentColor(cat, (subGroupMeta && subGroupMeta.color) ? undefined : mainMeta ? mainMeta.id : undefined);
      const effectiveAccent = (cat && typeof cat.color === "string" && cat.color.trim()) ? cat.color.trim() : (subGroupMeta && subGroupMeta.color) || accentColor;
      const contentBadges = !isComingSoon && browser ? browser.getCategoryContentBadges(cat) : [];

      const card = document.createElement("div");
      card.role = "button";
      card.tabIndex = 0;
      card.className = `setup-cat-card${isSelected ? " selected" : ""}${isCompleted ? " is-completed-cat" : ""}${isArabCountryCard ? " is-arab-country-card" : ""}${isComingSoon ? " is-coming-soon-cat" : ""}`;
      card.style.setProperty("--cat-color", effectiveAccent);
      card.setAttribute("aria-pressed", String(isSelected));
      if (isComingSoon) {
        card.setAttribute("aria-disabled", "true");
      }
      card.dataset.categoryId = cat.id;

      const countClass = isCompleted ? "empty" : newCount < totalCount ? "low" : "";
      const countText = isCompleted
        ? `مكتملة ✓${totalCount < rawTotalCount ? ` (${totalCount} صالح)` : ""}`
        : totalCount < rawTotalCount
          ? `🟢 ${newCount} سؤال صالح للعب`
          : `🟢 ${newCount} سؤال جديد`;

      const parentTagHtml =
        isGlobalFlatView && mainMeta && mainMeta.label
          ? `<div class="setup-cat-parent-tag">${
              subGroupMeta
                ? `${escapeHtml(subGroupMeta.icon || "🎬")} ${escapeHtml(subGroupMeta.label)}`
                : `${escapeHtml(mainMeta.icon || "📂")} ${escapeHtml(mainMeta.label)}`
            }</div>`
          : isInSubScope && state.activeSubGroupTab === "all" && subGroupMeta
            ? `<div class="setup-cat-parent-tag">${escapeHtml(subGroupMeta.icon || "🎬")} ${escapeHtml(subGroupMeta.label)}</div>`
            : "";

      const descHtml =
        typeof cat.description === "string" && cat.description.trim()
          ? `<div class="setup-cat-desc">${escapeHtml(cat.description.trim())}</div>`
          : "";

      const comingSoonReason = isArabCountryCard
        ? `⏳ قريباً — جاري إضافة أسئلة هذه الدولة${totalCount > 0 ? ` (<bdi dir="ltr">${totalCount} / 6</bdi>)` : ""}`
        : `⏳ قريباً — جاري تجهيز الصور الموثّقة لهذه الفئة${totalCount > 0 ? ` (<bdi dir="ltr">${totalCount} / 6</bdi>)` : ""}`;

      const statusBodyHtml = isComingSoon
        ? `<div class="setup-cat-coming-soon-msg">${comingSoonReason}</div>`
        : `
          <div class="setup-cat-badges-row">
            ${contentBadges.map((b) => `<span class="cat-content-badge">${b.icon} ${b.label}</span>`).join("")}
          </div>
          <div class="setup-cat-count ${countClass}">${countText}</div>
          ${
            hasPartialProgress
              ? `<div class="setup-cat-progress-track" aria-hidden="true" title="تم لعب ${playedCount} من ${totalCount}"><div class="setup-cat-progress-fill" style="width: ${playedPercent}%"></div></div>`
              : ""
          }
        `;

      card.innerHTML = `
        <div class="setup-cat-media">
          <button type="button" class="setup-cat-fav-btn${isFav ? " is-fav" : ""}" data-fav-cat-id="${escapeHtml(cat.id)}" title="${isFav ? "إزالة من المفضلة" : "إضافة إلى المفضلة"}" aria-label="${isFav ? "إزالة من المفضلة" : "إضافة إلى المفضلة"}">
            ${isFav ? "⭐" : "☆"}
          </button>
          ${isComingSoon ? `<span class="setup-cat-soon-pill" aria-hidden="true">قريباً</span>` : `<span class="setup-cat-check" aria-hidden="true">✓</span>`}
        </div>
        <div class="setup-cat-body">
          <div class="setup-cat-icon">${escapeHtml(cat.icon || "🎯")}</div>
          <div class="setup-cat-name">${escapeHtml(cat.name)}</div>
          ${descHtml}
          ${parentTagHtml}
          ${statusBodyHtml}
        </div>
      `;

      if (browser && typeof browser.attachCoverImage === "function") {
        const mediaEl = card.querySelector(".setup-cat-media");
        browser.attachCoverImage(card, browser.getCategoryCoverSources(cat), {
          alt: cat.name,
          mediaContainer: mediaEl || card
        });
      }

      const favBtn = card.querySelector(".setup-cat-fav-btn");
      if (favBtn) {
        favBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          if (browser) {
            const res = browser.toggleFavorite(cat.id);
            showToast(res.isFav ? `⭐ تمت إضافة «${cat.name}» إلى المفضلة` : `تمت إزالة «${cat.name}» من المفضلة`, "info");
            renderSetupScreen();
          }
        });
      }

      const handleCardActivate = () => {
        if (isComingSoon) {
          showToast(
            isArabCountryCard
              ? `⏳ ${cat.icon || "🌍"} ${cat.name}: قريباً — جاري إضافة أسئلة هذه الدولة`
              : `⏳ ${cat.icon || "🖼️"} ${cat.name}: قريباً — جاري تجهيز الصور الموثّقة لهذه الفئة`,
            "info"
          );
          return;
        }
        toggleCategorySelection(cat.id);
      };

      card.addEventListener("click", handleCardActivate);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handleCardActivate();
        }
      });
      dom.setupCategoriesGrid.appendChild(card);
    });

    updateSetupControls();
  }

  function updateSetupControls() {
    const reqCount = getTargetCategoriesCount();
    const count = state.selectedCategoryIds.length;
    const isReady = count === reqCount;
    const remaining = Math.max(0, reqCount - count);

    if (dom.selectedCount) dom.selectedCount.textContent = String(count);
    if (dom.selectionCounter) dom.selectionCounter.classList.toggle("ready", isReady);
    if (dom.btnStartGame) dom.btnStartGame.disabled = !isReady;
    if (dom.btnClearSelections) dom.btnClearSelections.hidden = count === 0;

    // تحديث زر الخطوة التالية في السلة السفلية
    const btnStep1Next = document.getElementById("btn-step1-next");
    const btnStep1NextLabel = document.getElementById("btn-step1-next-label");
    if (btnStep1Next) btnStep1Next.disabled = !isReady;
    if (btnStep1NextLabel) {
      btnStep1NextLabel.textContent = isReady
        ? "التالي: إعداد الفرق ⬅️"
        : formatRemainingCategoriesHint(remaining);
    }

    if (dom.btnStartGameLabel) {
      dom.btnStartGameLabel.textContent = isReady
        ? "🚀 ابدأ المباراة الآن"
        : formatRemainingCategoriesHint(remaining);
    }

    // تحديث رقائق الفئات المختارة في الشريط السفلي الثابت مع زر حذف × سريع
    const chipsWrap = document.getElementById("dock-selected-chips");
    if (chipsWrap) {
      chipsWrap.innerHTML = "";
      state.selectedCategoryIds.forEach((catId) => {
        const cat = state.allCategories.find((c) => c.id === catId);
        if (!cat) return;
        const chip = document.createElement("span");
        chip.className = "dock-cat-chip";
        chip.innerHTML = `<span>${escapeHtml(cat.icon || "🎯")} ${escapeHtml(cat.name)}</span><button type="button" class="dock-chip-remove" aria-label="إزالة ${escapeHtml(cat.name)}" title="إزالة">×</button>`;
        const rm = chip.querySelector(".dock-chip-remove");
        if (rm) {
          rm.addEventListener("click", (e) => {
            e.stopPropagation();
            toggleCategorySelection(catId);
          });
        }
        chipsWrap.appendChild(chip);
      });
    }

    // تحديث حالة مؤشر الخطوة 1 في الـ Stepper
    const step1Pill = document.querySelector('#sj-wizard-stepper [data-sj-step="1"]');
    if (step1Pill) step1Pill.classList.toggle("is-done", isReady);

    if (state.setupWizardStep === 3) {
      renderStep3ReviewSummary();
    }

    const stats = getTotalBankStats();
    if (dom.playedSummary) {
      dom.playedSummary.innerHTML = `
        <span>المجموعة: <strong>${escapeHtml(stats.profileName)}</strong></span>
        <span class="bank-stat-sep" aria-hidden="true">•</span>
        <span>إجمالي الأسئلة: <strong>${stats.total}</strong></span>
        <span class="bank-stat-sep" aria-hidden="true">•</span>
        <span>جديد متبقٍّ: <strong>${stats.unplayed}</strong></span>
        <span class="bank-stat-sep" aria-hidden="true">•</span>
        <span>ملعوب سابقاً: <strong>${stats.played}</strong></span>
      `;
    }
    if (state.dualScreen.connected) {
      broadcastLiveDisplayState();
    }
  }

  function toggleCategorySelection(categoryId) {
    const browser = window.SeenJeemCategoryBrowser;
    const catObj = state.allCategories.find((c) => c.id === categoryId);
    if (
      catObj &&
      browser &&
      typeof browser.isComingSoonCategory === "function" &&
      browser.isComingSoonCategory(catObj)
    ) {
      showToast(`⏳ ${catObj.icon || "🌍"} ${catObj.name}: قريباً — جاري إضافة أسئلة هذه الدولة`, "info");
      return;
    }
    const reqCount = getTargetCategoriesCount();
    const idx = state.selectedCategoryIds.indexOf(categoryId);
    if (idx !== -1) {
      state.selectedCategoryIds.splice(idx, 1);
    } else {
      if (state.selectedCategoryIds.length >= reqCount) {
        showToast(`اكتمل اختيار ${reqCount} فئات — ألغِ فئة أولاً لاختيار بديلها`, "warning");
        return;
      }
      state.selectedCategoryIds.push(categoryId);
      if (typeof window.trackEvent === "function") {
        window.trackEvent("category_select", {
          category_id: categoryId,
          category_name: catObj && catObj.name ? catObj.name : categoryId
        });
      }
      if (window.AlMaidanPlatform && typeof window.AlMaidanPlatform.recordCategorySelectionStat === "function") {
        window.AlMaidanPlatform.recordCategorySelectionStat(categoryId, catObj && catObj.name ? catObj.name : categoryId);
      }
      if (state.selectedCategoryIds.length === reqCount) {
        showToast(`✅ اكتمل اختيار ${reqCount} فئات! اضغط «التالي: إعداد الفرق» للمتابعة.`, "success");
      }
    }
    state._sjDraftPendingCategoryIds = null;
    saveSeenJeemSetupDraft();
    renderSetupScreen();
  }

  function clearAllSelectedCategories() {
    if (state.selectedCategoryIds.length === 0) {
      clearSeenJeemSetupDraft();
      return;
    }
    state.selectedCategoryIds = [];
    clearSeenJeemSetupDraft();
    renderSetupScreen();
    showToast("تم مسح جميع الفئات المختارة", "info");
  }

  function isCategoryPlayableInSetup(cat) {
    if (!cat || !cat.id) return false;
    if (cat._hiddenInPlayerUI === true) return false;
    const browser = window.SeenJeemCategoryBrowser;
    if (browser && typeof browser.isCategoryHiddenFromPlayers === "function" && browser.isCategoryHiddenFromPlayers(cat)) {
      return false;
    }
    if (browser && typeof browser.isComingSoonCategory === "function" && browser.isComingSoonCategory(cat)) {
      return false;
    }
    const playableCount = getPlayableCategoryQuestionsCount(cat);
    if (browser && typeof browser.isVisualCategory === "function" && browser.isVisualCategory(cat)) {
      return playableCount >= 6;
    }
    return playableCount > 0;
  }

  function selectRandomCategories() {
    const reqCount = getTargetCategoriesCount();
    const activeGroup = state.activeCategoryGroup;
    const eligibleAll = state.allCategories.filter(isCategoryPlayableInSetup);
    let picked = [];
    let scopedToGroup = false;

    if (activeGroup !== "all") {
      const inGroup = eligibleAll.filter((c) => resolveCategoryGroup(c) === activeGroup);
      const inGroupUnplayed = shuffleArray(inGroup.filter((c) => getCategoryNewCount(c) > 0));
      picked = inGroupUnplayed.slice(0, reqCount);
      scopedToGroup = picked.length === reqCount;
    }

    if (picked.length < reqCount) {
      const pickedIds = new Set(picked.map((c) => c.id));
      const restUnplayed = shuffleArray(
        eligibleAll.filter((c) => !pickedIds.has(c.id) && getCategoryNewCount(c) > 0)
      );
      picked = [...picked, ...restUnplayed].slice(0, reqCount);
    }

    if (picked.length < reqCount) {
      const pickedIds = new Set(picked.map((c) => c.id));
      const restPlayed = shuffleArray(eligibleAll.filter((c) => !pickedIds.has(c.id)));
      picked = [...picked, ...restPlayed].slice(0, reqCount);
    }

    state.selectedCategoryIds = picked.map((c) => c.id);
    state._sjDraftPendingCategoryIds = null;
    saveSeenJeemSetupDraft();
    renderSetupScreen();

    if (scopedToGroup) {
      const activeMeta = CATEGORY_GROUPS.find((g) => g.id === activeGroup);
      const label = activeMeta ? activeMeta.label : "";
      showToast(`تم اختيار ${picked.length} فئات عشوائياً من «${label}» 🎲`, "success");
    } else {
      showToast(`تم اختيار ${picked.length} فئات عشوائياً بنجاح 🎲`, "success");
    }
  }

  /**
   * التحقق من امتلاك الفئة الحد الأدنى من الأسئلة الصالحة وموثّقة الصور لبناء عمود اللوحة (6 أسئلة: 2 لكل مستوى نقاط)
   */
  function hasFullBoardQuestions(cat) {
    if (!isCategoryPlayableInSetup(cat)) return false;
    const count = getPlayableCategoryQuestionsCount(cat);
    if (count < 6) return false;
    if (cat && cat.isAll600 === true) return true;
    const pts = getCategoryPointsCounts(cat);
    return POINT_TIERS.every((tier) => (pts[tier] || 0) >= 2);
  }

  function hasMinimumBoardQuestions(cat) {
    return isCategoryPlayableInSetup(cat) && getPlayableCategoryQuestionsCount(cat) >= 6;
  }

  /**
   * اختيار عشوائي موزون بين أفضل المرشحين بحيث تتصدر الفئات الأكثر أسئلة جديدة وتتغير التشكيلة في كل ضغطة
   */
  function pickWeightedBestCategory(candidates, excludeIds) {
    const pool = candidates.filter((c) => c && !excludeIds.has(c.id));
    if (pool.length === 0) return null;

    const scored = pool
      .map((cat) => ({ cat, newCount: getCategoryNewCount(cat) }))
      .sort((a, b) => b.newCount - a.newCount);

    const topPool = scored.slice(0, Math.min(4, scored.length));
    const weights = topPool.map((item, idx) => Math.max(1, item.newCount + (topPool.length - idx) * 2));
    const totalWeight = weights.reduce((sum, w) => sum + w, 0);
    let r = Math.random() * totalWeight;
    for (let i = 0; i < topPool.length; i++) {
      r -= weights[i];
      if (r <= 0) return topPool[i].cat;
    }
    return topPool[0].cat;
  }

  /**
   * اختيار «تشكيلة سريعة متوازنة» تلقائياً:
   * - تستبعد الفئات التي لا تملك الحد الأدنى من الأسئلة المطلوبة لبناء اللوحة
   * - توزّع الاختيار عبر أكبر عدد ممكن من المجموعات المختلفة (group)
   * - تعطي أولوية للأسئلة الجديدة في الملف النشط مع عشوائية موزونة بين أفضل المرشحين
   */
  function selectBalancedCategories() {
    if (!Array.isArray(state.allCategories) || state.allCategories.length === 0) return;

    const reqCount = getTargetCategoriesCount();
    const eligibleBase = state.allCategories.filter(isCategoryPlayableInSetup);
    const fullEligible = eligibleBase.filter(hasFullBoardQuestions);
    const minEligible =
      fullEligible.length >= reqCount
        ? fullEligible
        : eligibleBase.filter(hasMinimumBoardQuestions);
    const eligiblePool =
      minEligible.length >= reqCount ? minEligible : eligibleBase.slice();

    const groupBuckets = new Map();
    eligiblePool.forEach((cat) => {
      const gid = resolveCategoryGroup(cat);
      if (!groupBuckets.has(gid)) groupBuckets.set(gid, []);
      groupBuckets.get(gid).push(cat);
    });

    const orderedGroupIds = shuffleArray(
      Array.from(groupBuckets.keys()).filter((gid) => (groupBuckets.get(gid) || []).length > 0)
    );

    const picked = [];
    const pickedIds = new Set();
    const usedGroups = new Set();

    // المرور الأول: فئة واحدة من كل مجموعة مختلفة بأولوية للأسئلة الجديدة وعشوائية موزونة
    for (const gid of orderedGroupIds) {
      if (picked.length >= reqCount) break;
      const bucket = groupBuckets.get(gid) || [];
      const unplayedBucket = bucket.filter((c) => getCategoryNewCount(c) > 0);
      const candidate = pickWeightedBestCategory(
        unplayedBucket.length > 0 ? unplayedBucket : bucket,
        pickedIds
      );
      if (candidate) {
        picked.push(candidate);
        pickedIds.add(candidate.id);
        usedGroups.add(gid);
      }
    }

    // المرور الثاني: إكمال من أفضل الفئات المؤهلة المتبقية
    while (picked.length < reqCount) {
      const next = pickWeightedBestCategory(eligiblePool, pickedIds);
      if (!next) break;
      picked.push(next);
      pickedIds.add(next.id);
      usedGroups.add(resolveCategoryGroup(next));
    }

    state.selectedCategoryIds = picked.map((c) => c.id);
    state._sjDraftPendingCategoryIds = null;
    if (state.activeCategoryGroup !== "all") {
      state.activeCategoryGroup = "all";
    }
    saveSeenJeemSetupDraft();
    renderSetupScreen();

    if (window.SeenJeemAudio) {
      window.SeenJeemAudio.playTileOpen();
    }
    showToast(
      `🎲 تم اختيار تشكيلة متوازنة من ${picked.length} فئات عبر ${usedGroups.size} مجموعات مختلفة!`,
      "success"
    );
  }

  function openConfirmDialog({ title, message, confirmText = "تأكيد", onConfirm }) {
    dom.confirmTitle.textContent = title;
    dom.confirmMessage.textContent = message;
    dom.btnConfirmOk.textContent = confirmText;
    state.pendingConfirmAction = typeof onConfirm === "function" ? onConfirm : null;
    openModal(dom.confirmModal);
  }

  function closeConfirmDialog() {
    state.pendingConfirmAction = null;
    closeModal(dom.confirmModal);
  }

  function openResetConfirmModal() {
    const activeProfile = historyStore.getActiveProfile();
    const count = activeProfile.playedCount;
    openConfirmDialog({
      title: `تصفير سجل مجموعة «${activeProfile.name}»؟`,
      message:
        count > 0
          ? `يوجد حالياً ${count} سؤالاً في سجل الأسئلة الملعوبة لمجموعة «${activeProfile.name}». هل أنت متأكد من التصفير لتعود جميع الأسئلة جديدة لهذه المجموعة؟`
          : `سجل الأسئلة الملعوبة لمجموعة «${activeProfile.name}» فارغ حالياً (0 أسئلة). هل تريد تأكيد إعادة التصفير؟`,
      confirmText: "نعم، صفّر السجل",
      onConfirm: () => {
        const res = historyStore.resetProfileHistory(activeProfile.id);
        renderSetupScreen();
        if (dom.bankManagerModal.classList.contains("open")) {
          renderBankManagerModal();
        }
        showToast(`تم تصفير سجل الأسئلة لمجموعة «${res.profileName}» بنجاح`, "success");
      }
    });
  }

  /* =========================================================
     إدارة واستيراد وتصدير بنك الأسئلة (Bank Manager & Smart Merge)
     ========================================================= */
  function normalizeCluesArray(rawClues) {
    if (Array.isArray(rawClues)) {
      return rawClues.map((s) => String(s || "").trim()).filter(Boolean);
    }
    if (rawClues && typeof rawClues === "object") {
      return Object.keys(rawClues)
        .sort((a, b) => Number(a) - Number(b))
        .map((k) => String(rawClues[k] || "").trim())
        .filter(Boolean);
    }
    if (typeof rawClues === "string" && rawClues.trim()) {
      const trimmed = rawClues.trim();
      if (trimmed.startsWith("[")) {
        try {
          const parsed = JSON.parse(trimmed);
          if (Array.isArray(parsed)) {
            return parsed.map((s) => String(s || "").trim()).filter(Boolean);
          }
        } catch (_e) {}
      }
      return trimmed.split(/\s*\|\s*/).map((s) => s.trim()).filter(Boolean);
    }
    return [];
  }

  function cloneQuestion(q) {
    const copy = { ...q };
    if (Array.isArray(q.images)) {
      copy.images = q.images.slice();
    }
    const clues = normalizeCluesArray(q.clues);
    if (clues.length > 0) {
      copy.clues = clues;
    }
    copy.points = Number(q.points);
    return copy;
  }

  function cloneCategoryShell(cat) {
    const copy = { ...cat };
    copy.id = String(cat.id).trim();
    copy.name = String(cat.name).trim();
    copy.icon = typeof cat.icon === "string" && cat.icon.trim() ? cat.icon.trim() : "🎯";
    copy.color = typeof cat.color === "string" && cat.color.trim() ? cat.color.trim() : "";
    copy.description = typeof cat.description === "string" ? cat.description.trim() : "";
    if (typeof cat.image === "string" && cat.image.trim()) {
      copy.image = cat.image.trim();
    } else {
      delete copy.image;
    }
    if (typeof cat.mainCategory === "string" && cat.mainCategory.trim()) {
      copy.mainCategory = cat.mainCategory.trim();
    } else {
      delete copy.mainCategory;
    }
    const rawGroupVal =
      typeof cat.group === "string" && cat.group.trim()
        ? cat.group
        : typeof cat.groupId === "string" && cat.groupId.trim()
          ? cat.groupId
          : "";
    if (rawGroupVal) {
      copy.group = rawGroupVal.trim().toLowerCase();
      copy.groupId = copy.group;
    } else {
      delete copy.group;
    }
    copy.questions = [];
    return copy;
  }

  function mergeCategorySources(sourceArrays) {
    const mergedList = [];
    const byId = new Map();
    const seenQuestionIds = new Set();

    sourceArrays.forEach((source) => {
      if (!Array.isArray(source)) return;
      source.forEach((cat) => {
        if (!cat || typeof cat !== "object" || typeof cat.id !== "string" || !cat.id.trim()) return;
        const catId = cat.id.trim();
        const rawQuestions = Array.isArray(cat.questions) ? cat.questions : [];

        let targetCat = byId.get(catId);
        if (!targetCat) {
          targetCat = cloneCategoryShell(cat);
          byId.set(catId, targetCat);
          mergedList.push(targetCat);
        }

        rawQuestions.forEach((q) => {
          if (!q || typeof q !== "object" || typeof q.id !== "string" || !q.id.trim()) return;
          const qId = q.id.trim();
          if (seenQuestionIds.has(qId)) return;
          seenQuestionIds.add(qId);
          targetCat.questions.push(cloneQuestion({ ...q, id: qId }));
        });
      });
    });

    return mergedList;
  }

  function loadCustomCategoriesFromStorage() {
    if (window.SeenJeemCustomPacksStore && window.SeenJeemCustomPacksStore._ready) {
      return window.SeenJeemCustomPacksStore.getAllSync();
    }
    try {
      const raw = localStorage.getItem(CUSTOM_CATEGORIES_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const sanitized = sanitizer.sanitizeCategoriesTree(parsed, {
          allowLegacyLocalVisuals: true
        });
        return sanitized.categories;
      }
    } catch (err) {
      console.warn("تعذر قراءة الفئات المستوردة من localStorage:", err);
    }
    return [];
  }

  async function refreshCustomPacksFromStore() {
    try {
      if (window.SeenJeemCustomPacksStore && typeof window.SeenJeemCustomPacksStore.getAll === "function") {
        const packs = await window.SeenJeemCustomPacksStore.getAll();
        state.customCategories = Array.isArray(packs) ? packs : [];
      }
      scheduleRebuildMergedCategories({
        delayMs: 60,
        renderSetup: true,
        refreshModals: true
      });
    } catch (_err) {}
  }

  function saveCustomCategoriesToStorage() {
    if (window.SeenJeemCustomPacksStore && typeof window.SeenJeemCustomPacksStore.importPacks === "function") {
      window.SeenJeemCustomPacksStore.importPacks(state.customCategories, "replace").catch(() => {});
    }
    try {
      const json = JSON.stringify(state.customCategories);
      if (json.length <= 3 * 1024 * 1024) {
        localStorage.setItem(CUSTOM_CATEGORIES_STORAGE_KEY, json);
      }
    } catch (err) {
      console.warn("تعذر حفظ الفئات المستوردة في localStorage:", err);
    }
  }

  function getQuestionMediaKey(q) {
    if (!q || typeof q !== "object") return "";
    const parts = [];
    if (typeof q.questionImage === "string" && q.questionImage.trim()) {
      parts.push(normalizeAssetPath(q.questionImage));
    }
    if (Array.isArray(q.images) && q.images.length > 0) {
      const normalizedImgs = q.images
        .map((img) => normalizeAssetPath(img))
        .filter(Boolean);
      if (normalizedImgs.length > 0) {
        parts.push(normalizedImgs.join("|"));
      }
    }
    return parts.join("::");
  }

  function mergeCategoriesWithSheetPriority(sheetsCategories, localSourceGroups) {
    const safeSheets = Array.isArray(sheetsCategories) ? sheetsCategories : [];
    const safeLocalGroups = Array.isArray(localSourceGroups) ? localSourceGroups : [];

    const realSheetCategories = safeSheets.filter(
      (cat) => cat && typeof cat === "object" && !cat._shellOnly
    );
    const localCategories = [];
    safeLocalGroups.forEach((group) => {
      if (Array.isArray(group)) {
        group.forEach((cat) => {
          if (cat && typeof cat === "object") {
            localCategories.push(cat);
          }
        });
      }
    });

    const mergedCategories = [];
    const byId = new Map();
    const byNormalizedName = new Map();
    const idRedirect = new Map();

    [...realSheetCategories, ...localCategories].forEach((cat) => {
      if (!cat || typeof cat !== "object" || typeof cat.id !== "string" || !cat.id.trim()) return;
      const catId = cat.id.trim();
      const catName = typeof cat.name === "string" ? cat.name.trim() : "";
      if (!catName) return;

      const existingById = byId.get(catId);
      if (existingById) {
        if (!existingById.group && typeof cat.group === "string" && cat.group.trim()) {
          existingById.group = cat.group.trim().toLowerCase();
        }
        if (!existingById.image && typeof cat.image === "string" && cat.image.trim()) {
          existingById.image = cat.image.trim();
        }
        if (!existingById.mainCategory && typeof cat.mainCategory === "string" && cat.mainCategory.trim()) {
          existingById.mainCategory = cat.mainCategory.trim();
        }
        return;
      }

      const normName = normalizeCategoryName(catName);
      const existingByName = normName ? byNormalizedName.get(normName) : undefined;
      if (existingByName) {
        if (!existingByName.group && typeof cat.group === "string" && cat.group.trim()) {
          existingByName.group = cat.group.trim().toLowerCase();
        }
        if (!existingByName.image && typeof cat.image === "string" && cat.image.trim()) {
          existingByName.image = cat.image.trim();
        }
        if (!existingByName.mainCategory && typeof cat.mainCategory === "string" && cat.mainCategory.trim()) {
          existingByName.mainCategory = cat.mainCategory.trim();
        }
        if (catId !== existingByName.id) {
          idRedirect.set(catId, existingByName.id);
        }
        return;
      }

      const shell = cloneCategoryShell(cat);
      byId.set(catId, shell);
      if (normName) {
        byNormalizedName.set(normName, shell);
      }
      mergedCategories.push(shell);
    });

    const seenQuestionIds = new Set();
    const crossSourceDuplicates = [];
    const seenQuestionsByCategory = new Map();

    const questionBatches = [
      { label: "sheet", categories: safeSheets },
      ...safeLocalGroups.map((categories, idx) => ({
        label: `local-${idx}`,
        categories: Array.isArray(categories) ? categories : []
      }))
    ];

    questionBatches.forEach(({ label, categories }) => {
      categories.forEach((cat) => {
        if (!cat || typeof cat !== "object" || typeof cat.id !== "string" || !cat.id.trim()) return;
        const catId = cat.id.trim();
        const rawQuestions = Array.isArray(cat.questions) ? cat.questions : [];
        const originKey = `${label}:${catId}`;

        rawQuestions.forEach((q) => {
          if (!q || typeof q !== "object" || typeof q.id !== "string" || !q.id.trim()) return;
          const qId = q.id.trim();
          if (seenQuestionIds.has(qId)) {
            if (label === "sheet") {
              crossSourceDuplicates.push(qId);
            }
            return;
          }

          const rawCategoryId =
            typeof q.categoryId === "string" && q.categoryId.trim()
              ? q.categoryId.trim()
              : catId;
          let targetCatId = idRedirect.get(rawCategoryId) ?? rawCategoryId;
          let targetCat = byId.get(targetCatId);
          if (!targetCat) {
            const themes = window.SeenJeemCategoryThemes;
            const resolvedCountryId =
              themes && typeof themes.resolveArabCountryId === "function"
                ? themes.resolveArabCountryId(rawCategoryId)
                : null;
            if (resolvedCountryId && byId.has(resolvedCountryId)) {
              targetCatId = resolvedCountryId;
              targetCat = byId.get(resolvedCountryId);
            }
          }
          if (!targetCat) return;

          const normQuestion = normalizeArabicText(q.question);
          const normAnswer = normalizeArabicText(q.answer);
          const mediaKey = getQuestionMediaKey(q);

          let catSeenMap = seenQuestionsByCategory.get(targetCatId);
          if (!catSeenMap) {
            catSeenMap = new Map();
            seenQuestionsByCategory.set(targetCatId, catSeenMap);
          }

          if (normQuestion) {
            const existingEntries = catSeenMap.get(normQuestion);
            if (existingEntries) {
              const isDuplicateText = existingEntries.some((entry) => {
                if (mediaKey && entry.mediaKey && mediaKey !== entry.mediaKey) {
                  return false;
                }
                if (entry.originKey === originKey) {
                  return entry.normAnswer === normAnswer;
                }
                return true;
              });

              if (isDuplicateText) return;
              existingEntries.push({ originKey, normAnswer, mediaKey });
            } else {
              catSeenMap.set(normQuestion, [{ originKey, normAnswer, mediaKey }]);
            }
          }

          seenQuestionIds.add(qId);
          targetCat.questions.push(
            cloneQuestion({ ...q, id: qId, categoryId: targetCatId })
          );
        });
      });
    });

    // توحيد بيانات الفئات الـ 22 التابعة لمجموعة «الدول العربية» (العلم واللون والمجموعة) حتى لو جاءت من الشيت أو المحلي
    const themes = window.SeenJeemCategoryThemes;
    if (themes && typeof themes.getArabCountryMeta === "function") {
      mergedCategories.forEach((cat) => {
        if (!cat || !cat.id) return;
        const meta = themes.isArabCountryCategoryId && themes.isArabCountryCategoryId(cat.id)
          ? themes.getArabCountryMeta(cat.id)
          : null;
        if (!meta) return;
        cat._isArabCountryShell = true;
        cat.isArabCountrySubcategory = true;
        if (!cat._rawBankGroup) {
          cat._rawBankGroup = String(cat.group || cat.groupId || "jordan-arab").trim().toLowerCase() || "jordan-arab";
        }
        cat.group = "arab-countries";
        cat.mainCategory = "arab-countries";
        if (!cat.icon || cat.icon === "🎯") cat.icon = meta.icon;
        if (!cat.color) cat.color = meta.accent;
        if (!cat.description) cat.description = meta.description;
      });
    }

    return { categories: mergedCategories, idRedirect, crossSourceDuplicates };
  }

  function buildArabCountryCategoryShells() {
    const themes = window.SeenJeemCategoryThemes;
    const list =
      themes && Array.isArray(themes.ARAB_COUNTRY_SUBCATEGORIES)
        ? themes.ARAB_COUNTRY_SUBCATEGORIES
        : [];
    return list.map((c) => ({
      id: c.id,
      name: c.name,
      icon: c.icon,
      color: c.accent,
      description: c.description || "",
      group: "arab-countries",
      mainCategory: "arab-countries",
      _isArabCountryShell: true,
      isArabCountrySubcategory: true,
      questions: []
    }));
  }

  function getAiStudioJeopardyAndBlitzData() {
    const studio = window.AlMaidanAICategoryStudio;
    if (!studio || !studio.manager) return { newCategories: [], expansions: [] };
    const allEntries = [
      ...studio.manager.getPublicCategories("jeopardy"),
      ...studio.manager.getPublicCategories("blitz"),
      ...studio.manager.getPrivateCategories("jeopardy"),
      ...studio.manager.getPrivateCategories("blitz")
    ];
    const newCategories = [];
    const expansions = [];
    allEntries.forEach((entry) => {
      if (!entry || !Array.isArray(entry.questions) || entry.questions.length === 0) return;
      const isPrivate = entry.visibility === "private";
      if (!isPrivate && entry.isActive === false) return;
      const cleanQs = entry.questions.map((q, idx) => {
        const vt = String(q.visualType || "normal").trim().toLowerCase() || "normal";
        const item = {
          id: q.id || `${entry.id}_q_${idx + 1}`,
          points: [200, 400, 600].includes(Number(q.points)) ? Number(q.points) : 200,
          visualType: vt,
          question: String(q.question || "").trim(),
          answer: String(q.answer || "").trim(),
          hint: String(q.hint || "").trim(),
          explanation: String(q.explanation || "").trim()
        };
        if (q.questionImage) item.questionImage = String(q.questionImage).trim();
        if (q.answerImage) item.answerImage = String(q.answerImage).trim();
        if (Array.isArray(q.images) && q.images.length > 0) item.images = q.images.slice();
        if (q.mediaId) item.mediaId = String(q.mediaId).trim();
        if (vt === "video") {
          if (q.videoType) item.videoType = String(q.videoType).trim().toLowerCase();
          if (q.videoUrl) item.videoUrl = String(q.videoUrl).trim();
          if (q.videoId) item.videoId = String(q.videoId).trim();
          if (q.videoMode) item.videoMode = String(q.videoMode).trim().toLowerCase();
          if (q.startTime !== undefined && q.startTime !== null && q.startTime !== "" && Number.isFinite(Number(q.startTime))) item.startTime = Number(q.startTime);
          if (q.questionEndTime !== undefined && q.questionEndTime !== null && q.questionEndTime !== "" && Number.isFinite(Number(q.questionEndTime))) item.questionEndTime = Number(q.questionEndTime);
          if (q.stopBeforeAnswer !== undefined && q.stopBeforeAnswer !== null && q.stopBeforeAnswer !== "" && Number.isFinite(Number(q.stopBeforeAnswer))) item.stopBeforeAnswer = Number(q.stopBeforeAnswer);
          if (q.endTime !== undefined && q.endTime !== null && q.endTime !== "" && Number.isFinite(Number(q.endTime))) item.endTime = Number(q.endTime);
          if (q.answerStartTime !== undefined && q.answerStartTime !== null && q.answerStartTime !== "" && Number.isFinite(Number(q.answerStartTime))) item.answerStartTime = Number(q.answerStartTime);
          if (q.answerEndTime !== undefined && q.answerEndTime !== null && q.answerEndTime !== "" && Number.isFinite(Number(q.answerEndTime))) item.answerEndTime = Number(q.answerEndTime);
          if (q.revealEndTime !== undefined && q.revealEndTime !== null && q.revealEndTime !== "" && Number.isFinite(Number(q.revealEndTime))) item.revealEndTime = Number(q.revealEndTime);
        }
        return item;
      }).filter((q) => q.question && q.answer);

      if (cleanQs.length === 0) return;

      if (entry.actionType === "expand" && entry.targetCategoryId) {
        expansions.push({ targetCategoryId: entry.targetCategoryId, questions: cleanQs });
      } else {
        const badgePrefix = isPrivate ? "✨ فئتي الخاصة" : "🌍 فئة مجتمعية";
        const resolvedGroup = isPrivate ? "custom-packs" : (entry.groupId || "general-misc");
        const resolvedCover = entry.coverPhoto || "src/assets/brand/default-card-cover.webp";
        newCategories.push({
          id: entry.id,
          name: entry.categoryName || "فئة ذكية خاصة",
          icon: entry.icon || (entry.gameMode === "blitz" ? "⚡" : "✨"),
          color: entry.color || "#06b6d4",
          description: entry.description ? `${badgePrefix} • ${entry.description}` : badgePrefix,
          group: resolvedGroup,
          mainCategory: resolvedGroup,
          coverPhoto: resolvedCover,
          coverImage: resolvedCover,
          image: resolvedCover,
          source: isPrivate ? "custom-pack" : "community-ai",
          _isCustomPack: isPrivate,
          isUserCustom: isPrivate,
          isCommunityPublic: !isPrivate,
          questions: cleanQs
        });
      }
    });
    return { newCategories, expansions };
  }

  function sanitizeAdminOverrideKey(raw) {
    return String(raw || "")
      .trim()
      .replace(/[.#$\[\]\/\s]+/g, "_")
      .slice(0, 120);
  }

  function buildQuestionFromPerQuestionOverride(pqOv, baseQ, targetCatId) {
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
    const ovClues = normalizeCluesArray(ov.clues);
    const baseClues = normalizeCluesArray(base.clues);
    if (ovClues.length > 0) {
      merged.clues = ovClues;
    } else if (baseClues.length > 0) {
      merged.clues = baseClues;
    }
    const optionalNumericFields = ["blurLevel", "differencesCount", "zoomLevel", "memorySeconds", "audioStart", "audioEnd", "startTime", "questionEndTime", "stopBeforeAnswer", "endTime", "answerStartTime", "answerEndTime", "revealEndTime", "cluePenalty"];
    optionalNumericFields.forEach((f) => {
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

  function applyLiveAdminOverridesToCategories(categories) {
    const platform = window.AlMaidanPlatform;
    const hasCatOv = platform && typeof platform.getAdminCategoryOverride === "function";
    const hasQOv = platform && typeof platform.getAdminQuestionOverride === "function";
    const hasPerQOv = platform && typeof platform.getPerQuestionOverridesMap === "function";
    if (!hasCatOv && !hasQOv && !hasPerQOv) return categories;

    const perQMap = hasPerQOv ? platform.getPerQuestionOverridesMap() : new Map();
    const perQBySafeKey = new Map();
    const perQByTargetCat = new Map();

    perQMap.forEach((entry, origId) => {
      if (!entry || typeof entry !== "object") return;
      perQBySafeKey.set(sanitizeAdminOverrideKey(origId), entry);
      const cid = String(entry.categoryId || "").trim();
      if (cid) {
        if (!perQByTargetCat.has(cid)) perQByTargetCat.set(cid, []);
        perQByTargetCat.get(cid).push(entry);
      }
    });

    // 1) تجميع الفئات الأساسية + أي فئات جديدة مضافة في admin/categoryOverrides غير موجودة في الملف الأساسي
    const baseList = Array.isArray(categories) ? categories.slice() : [];
    const existingCatIds = new Set(baseList.filter((c) => c && c.id).map((c) => String(c.id).trim()));

    if (platform && typeof platform.getAdminCategoryOverridesMap === "function") {
      const catOvMap = platform.getAdminCategoryOverridesMap() || {};
      Object.keys(catOvMap).forEach((k) => {
        const ov = catOvMap[k];
        if (!ov || typeof ov !== "object") return;
        const ovStatus =
          window.AlMaidanPlatformUtils && typeof window.AlMaidanPlatformUtils.resolveCategoryStatus === "function"
            ? window.AlMaidanPlatformUtils.resolveCategoryStatus(ov)
            : { isActive: ov.isActive !== false && ov.archived !== true, archived: ov.archived === true };
        if (!ovStatus.isActive || ovStatus.archived) return;
        const ovMode = String(ov.gameMode || "").trim().toLowerCase();
        if (ovMode && !["jeopardy", "seen-jeem", "blitz", "lightning", "charades", "tournament", "quiz_race", "audio_challenge"].includes(ovMode)) return;
        const cid = String(ov.categoryId || k).trim();
        if (!cid || existingCatIds.has(cid)) return;
        existingCatIds.add(cid);
        const ovGroup = String(ov.groupId || ov.group || ov.mainCategory || "general-misc").trim();
        const rawOvCover = String(ov.coverPhoto || "").trim();
        const effectiveOvCover =
          window.SeenJeemCategoryBrowser &&
          typeof window.SeenJeemCategoryBrowser.resolveEffectiveCategoryCover === "function"
            ? window.SeenJeemCategoryBrowser.resolveEffectiveCategoryCover({ id: cid, coverPhoto: rawOvCover })
            : rawOvCover;
        baseList.push({
          id: cid,
          name: String(ov.name || cid).trim(),
          icon: String(ov.icon || "✨").trim(),
          color: String(ov.color || "#06b6d4").trim(),
          description: String(ov.description || "").trim(),
          group: ovGroup,
          mainCategory: ovGroup,
          coverPhoto: effectiveOvCover,
          coverImage: effectiveOvCover,
          image: effectiveOvCover,
          ...(ovMode ? { gameMode: ovMode } : {}),
          ...(ov.visualType ? { visualType: String(ov.visualType).trim().toLowerCase() } : {}),
          ...(ov.sortOrder !== undefined && Number.isFinite(Number(ov.sortOrder)) ? { sortOrder: Number(ov.sortOrder) } : {}),
          questions: []
        });
      });
    }

    // في حال وُجد سؤال جديد في questionOverrides يشير إلى فئة غير موجودة في البنك الأساسي
    perQByTargetCat.forEach((_list, cid) => {
      if (!cid || existingCatIds.has(cid)) return;
      const cOv = hasCatOv ? platform.getAdminCategoryOverride(cid) : null;
      if (cOv && cOv.isActive === false) return;
      existingCatIds.add(cid);
      const ovGroup = String((cOv && (cOv.groupId || cOv.group || cOv.mainCategory)) || "general-misc").trim();
      baseList.push({
        id: cid,
        name: (cOv && cOv.name) || cid,
        icon: (cOv && cOv.icon) || "✨",
        color: (cOv && cOv.color) || "#06b6d4",
        description: (cOv && cOv.description) || "",
        group: ovGroup,
        mainCategory: ovGroup,
        coverPhoto: (cOv && cOv.coverPhoto) || "",
        image: (cOv && cOv.coverPhoto) || "",
        questions: []
      });
    });

    // فهرس عالمي لمنع تكرار أي معرّف سؤال (id) على الإطلاق حتى عند استبدال البنك الأساسي من GitHub
    const globalSeenQIds = new Set();
    const out = [];

    baseList.forEach((cat) => {
      if (!cat || !cat.id) return;
      const catId = String(cat.id).trim();
      const cOv = hasCatOv ? platform.getAdminCategoryOverride(catId) : null;
      const effStatus =
        window.AlMaidanPlatformUtils && typeof window.AlMaidanPlatformUtils.resolveCategoryStatus === "function"
          ? window.AlMaidanPlatformUtils.resolveCategoryStatus(cOv, cat)
          : {
              isActive: cOv ? cOv.isActive !== false && cOv.archived !== true : cat.isActive !== false && cat.archived !== true,
              archived: cOv ? cOv.archived === true : cat.archived === true
            };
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
          nextCat.mainCategory = cOvGroup;
          nextCat._adminGroupOverride = cOvGroup;
        }
        if (typeof cOv.coverPhoto === "string" && cOv.coverPhoto.trim()) {
          const resolvedOvCover =
            window.SeenJeemCategoryBrowser &&
            typeof window.SeenJeemCategoryBrowser.resolveEffectiveCategoryCover === "function"
              ? window.SeenJeemCategoryBrowser.resolveEffectiveCategoryCover({
                  id: catId,
                  coverPhoto: cOv.coverPhoto.trim()
                })
              : cOv.coverPhoto.trim();
          nextCat.coverPhoto = resolvedOvCover;
          nextCat.coverImage = resolvedOvCover;
          nextCat.image = resolvedOvCover;
        } else if (
          window.SeenJeemCategoryBrowser &&
          typeof window.SeenJeemCategoryBrowser.resolveGeneratedCategoryCoverPath === "function"
        ) {
          const genCover = window.SeenJeemCategoryBrowser.resolveGeneratedCategoryCoverPath(catId);
          if (genCover && (!nextCat.coverPhoto || window.SeenJeemCategoryBrowser.isDefaultCoverSrc(nextCat.coverPhoto))) {
            nextCat.coverPhoto = genCover;
            nextCat.coverImage = genCover;
            nextCat.image = genCover;
          }
        }
        if (typeof cOv.visualType === "string" && cOv.visualType.trim()) {
          nextCat.visualType = cOv.visualType.trim().toLowerCase();
        }
        if (cOv.sortOrder !== undefined && cOv.sortOrder !== null && Number.isFinite(Number(cOv.sortOrder))) {
          nextCat.sortOrder = Number(cOv.sortOrder);
        }
      }

      const qOv = hasQOv ? platform.getAdminQuestionOverride(catId) : null;
      const deletedMap = qOv && qOv.deleted && typeof qOv.deleted === "object" ? qOv.deleted : {};
      const editedMap = qOv && qOv.edited && typeof qOv.edited === "object" ? qOv.edited : {};
      const addedList = qOv && Array.isArray(qOv.added) ? qOv.added : [];
      const catPerQList = perQByTargetCat.get(catId) || [];

      const needsQuestionPass = Boolean(qOv || perQMap.size > 0);
      if (needsQuestionPass && nextCat._questionsLoaded === false) {
        const basePts =
          nextCat.pointsCounts && typeof nextCat.pointsCounts === "object"
            ? {
                "200": Math.max(0, Number(nextCat.pointsCounts["200"]) || 0),
                "400": Math.max(0, Number(nextCat.pointsCounts["400"]) || 0),
                "600": Math.max(0, Number(nextCat.pointsCounts["600"]) || 0)
              }
            : { "200": 0, "400": 0, "600": 0 };
        let adjCount = Math.max(0, Number(nextCat.questionCount) || 0);
        const rawManifestExportedMs =
          lastLoadedManifestObj && lastLoadedManifestObj.exportedAt
            ? Date.parse(lastLoadedManifestObj.exportedAt)
            : 0;
        const manifestExportedMs = Number.isFinite(rawManifestExportedMs) ? rawManifestExportedMs : 0;
        const countedDeleted = new Set();
        const countedAdded = new Set();

        Object.keys(deletedMap).forEach((dk) => {
          if (deletedMap[dk] && !countedDeleted.has(dk)) {
            countedDeleted.add(dk);
            adjCount = Math.max(0, adjCount - 1);
          }
        });
        catPerQList.forEach((pqOv) => {
          if (!pqOv || typeof pqOv !== "object") return;
          const qid = String(pqOv.id || "").trim();
          const sk = sanitizeAdminOverrideKey(qid);
          const ptsNum = [200, 400, 600].includes(Number(pqOv.points)) ? Number(pqOv.points) : 200;
          const ovUpdatedAt = Number(pqOv.updatedAt) || 0;
          const isAfterExport = !manifestExportedMs || !ovUpdatedAt || ovUpdatedAt >= manifestExportedMs;
          if (pqOv.deleted === true) {
            if (isAfterExport && !countedDeleted.has(qid) && !countedDeleted.has(sk)) {
              countedDeleted.add(qid || sk);
              if (sk) countedDeleted.add(sk);
              adjCount = Math.max(0, adjCount - 1);
              basePts[String(ptsNum)] = Math.max(0, (basePts[String(ptsNum)] || 0) - 1);
            }
          } else if (pqOv.isNew === true || pqOv._action === "added") {
            const addKey = qid || sk;
            if (isAfterExport && (!addKey || (!countedAdded.has(qid) && !countedAdded.has(sk)))) {
              if (qid) countedAdded.add(qid);
              if (sk) countedAdded.add(sk);
              adjCount += 1;
              basePts[String(ptsNum)] = (basePts[String(ptsNum)] || 0) + 1;
            }
          }
        });
        addedList.forEach((aq) => {
          if (!aq || typeof aq !== "object") return;
          const qid = String(aq.id || "").trim();
          const sk = sanitizeAdminOverrideKey(qid);
          if (qid && (deletedMap[qid] || deletedMap[sk] || countedAdded.has(qid) || countedAdded.has(sk))) return;
          if (qid) countedAdded.add(qid);
          if (sk) countedAdded.add(sk);
          const ptsNum = [200, 400, 600].includes(Number(aq.points)) ? Number(aq.points) : 200;
          adjCount += 1;
          basePts[String(ptsNum)] = (basePts[String(ptsNum)] || 0) + 1;
        });

        let activePerQCount = 0;
        const activePerQPts = { "200": 0, "400": 0, "600": 0 };
        const seenActivePerQ = new Set();
        catPerQList.forEach((pqOv) => {
          if (!pqOv || typeof pqOv !== "object" || pqOv.deleted === true) return;
          const hasContent =
            (typeof pqOv.question === "string" && pqOv.question.trim()) ||
            (typeof pqOv.answer === "string" && pqOv.answer.trim());
          if (!hasContent) return;
          const qid = String(pqOv.id || "").trim();
          const sk = sanitizeAdminOverrideKey(qid);
          if (qid && (seenActivePerQ.has(qid) || (sk && seenActivePerQ.has(sk)))) return;
          if (qid) seenActivePerQ.add(qid);
          if (sk) seenActivePerQ.add(sk);
          const ptsNum = [200, 400, 600].includes(Number(pqOv.points)) ? Number(pqOv.points) : 200;
          activePerQCount += 1;
          activePerQPts[String(ptsNum)] = (activePerQPts[String(ptsNum)] || 0) + 1;
        });
        adjCount = Math.max(adjCount, activePerQCount);
        ["200", "400", "600"].forEach((pk) => {
          basePts[pk] = Math.max(basePts[pk] || 0, activePerQPts[pk] || 0);
        });

        nextCat = {
          ...nextCat,
          questionCount: adjCount,
          pointsCounts: basePts,
          _questionsLoaded: false,
          questions: []
        };
      } else if (needsQuestionPass) {
        const baseQs = Array.isArray(nextCat.questions) ? nextCat.questions : [];
        const mergedQs = [];

        // أ) أسئلة البنك الأساسي مع تطبيق أولوية Per-Question Override ثم Category-Bucket Override
        baseQs.forEach((q) => {
          if (!q || !q.id) return;
          const qid = String(q.id).trim();
          if (!qid || globalSeenQIds.has(qid)) return;
          const sk = sanitizeAdminOverrideKey(qid);

          const pqOv = perQMap.get(qid) || perQBySafeKey.get(sk) || null;
          if (pqOv) {
            if (pqOv.deleted === true) {
              globalSeenQIds.add(qid);
              return;
            }
            // إذا نُقل السؤال إلى فئة أخرى عبر التعديل، نتركه ليُضاف في فئته الجديدة
            const targetCid = String(pqOv.categoryId || catId).trim();
            if (targetCid && targetCid !== catId && existingCatIds.has(targetCid)) {
              return;
            }
            const resolvedQ = buildQuestionFromPerQuestionOverride(pqOv, q, catId);
            if (resolvedQ) {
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
          mergedQs.push(finalQ);
          globalSeenQIds.add(qid);
        });

        // ب) الأسئلة المضافة عبر النموذج السابق (category bucket added)
        addedList.forEach((aq, idx) => {
          if (!aq || typeof aq !== "object") return;
          const qid = String(aq.id || `ov_${catId}_${idx + 1}`).trim();
          const sk = sanitizeAdminOverrideKey(qid);
          if (!qid || globalSeenQIds.has(qid) || deletedMap[qid] || deletedMap[sk]) return;

          const pqOv = perQMap.get(qid) || perQBySafeKey.get(sk) || null;
          if (pqOv) {
            if (pqOv.deleted === true) {
              globalSeenQIds.add(qid);
              return;
            }
            const resolvedQ = buildQuestionFromPerQuestionOverride(pqOv, aq, catId);
            if (resolvedQ) {
              mergedQs.push(resolvedQ);
              globalSeenQIds.add(qid);
            }
            return;
          }

          const qText = String(aq.question || "").trim();
          const aText = String(aq.answer || "").trim();
          if (!qText || !aText) return;
          globalSeenQIds.add(qid);
          mergedQs.push({
            ...aq,
            id: qid,
            categoryId: catId,
            points: [200, 400, 600].includes(Number(aq.points)) ? Number(aq.points) : 200,
            visualType: aq.visualType || "normal",
            question: qText,
            answer: aText,
            hint: String(aq.hint || "").trim(),
            explanation: String(aq.explanation || "").trim()
          });
        });

        // ج) الأسئلة الجديدة (أو المنقولة لهذه الفئة) من طبقة admin/questionOverrides/{questionId}
        catPerQList.forEach((pqOv) => {
          if (!pqOv || typeof pqOv !== "object" || pqOv.deleted === true) return;
          const qid = String(pqOv.id || "").trim();
          if (!qid || globalSeenQIds.has(qid)) return;
          const resolvedQ = buildQuestionFromPerQuestionOverride(pqOv, null, catId);
          if (!resolvedQ) return;
          globalSeenQIds.add(qid);
          mergedQs.push(resolvedQ);
        });

        nextCat = { ...nextCat, questions: mergedQs };
      }

      out.push(nextCat);
    });
    return out;
  }

  /**
   * إرجاع البنك الأساسي الحقيقي (الكود المدمج + Google Sheets) بدون النسخة المحلية وبدون تعديلات Firebase
   * لاستخدامه كمرجع دقيق عند حساب الفروقات الذكية (Smart Diff)
   */
  async function getTrueBaseOfficialCategoriesAsync() {
    const arabCountryShells = buildArabCountryCategoryShells();
    let sheetsCats = Array.isArray(state.sheetsCategories) ? state.sheetsCategories : [];

    // إذا لم تُحمّل Google Sheets بعد (مثلاً لأن النسخة المحلية مفعّلة على جهاز الأدمن) والملف الأساسي مصغّر
    const baseQCount = (state.baseCategories || []).reduce(
      (s, c) => s + (Array.isArray(c.questions) ? c.questions.length : 0),
      0
    );
    const needsFullSheets =
      sheetsCats.length === 0 || sheetsCats.some((c) => c && c._questionsLoaded === false);
    if (needsFullSheets && baseQCount < 500) {
      let fullCats = [];
      if (sanitizer && typeof sanitizer.loadCachedSheetsBankAsync === "function") {
        const cached = await sanitizer.loadCachedSheetsBankAsync();
        if (cached && Array.isArray(cached.categories) && cached.categories.length > 0) {
          fullCats = cached.categories;
        }
      } else if (sanitizer && typeof sanitizer.loadCachedSheetsBank === "function") {
        const cached = sanitizer.loadCachedSheetsBank();
        if (cached && Array.isArray(cached.categories) && cached.categories.length > 0) {
          fullCats = cached.categories;
        }
      }
      if (fullCats.length === 0) {
        const bundledCats = await fetchBundledSeenJeemCategories(false);
        if (Array.isArray(bundledCats) && bundledCats.length > 0) {
          fullCats = bundledCats;
          state.sheetsCategories = fullCats;
          state.categoryMetaLoaded = true;
          state.fullBankLoaded = true;
        }
      }
      if (fullCats.length > 0) {
        sheetsCats = fullCats;
      }
      if (sheetsCats.length === 0) {
        const cfg = window.SEEN_JEEM_SHEETS_CONFIG;
        if (cfg && cfg.categoriesCsvUrl && cfg.questionsCsvUrl && sanitizer) {
          try {
            const [catRes, qRes] = await Promise.all([
              fetch(appendCacheBuster(cfg.categoriesCsvUrl), { cache: "no-store" }),
              fetch(appendCacheBuster(cfg.questionsCsvUrl), { cache: "no-store" })
            ]);
            if (catRes.ok && qRes.ok) {
              const [catCsv, qCsv] = await Promise.all([catRes.text(), qRes.text()]);
              const parsed = sanitizer.sanitizeSheetsCsvToCategories(catCsv, qCsv, getLocalKnownCategoryIds());
              if (parsed && Array.isArray(parsed.categories) && parsed.categories.length > 0) {
                sheetsCats = parsed.categories;
                state.sheetsCategories = sheetsCats;
              }
            }
          } catch (_err) {}
        }
      }
    }

    const merged = mergeCategoriesWithSheetPriority(sheetsCats, [
      state.baseCategories,
      arabCountryShells,
      state.extraCategories
    ]);
    return merged.categories || [];
  }

  function applyClassicVisualMixRollup(categories) {
    // تم تعطيل الإخفاء التلقائي والدمج الإجباري للفئات البصرية الست الكلاسيكية
    // (visual-challenge, blur-images, extreme-zoom, memory-images, spot-the-difference, multi-image-connect)
    // حتى تظهر كل فئة كبطاقة مستقلة وقابلة للعب مباشرة (ابتداءً من 6 أسئلة صالحة فأكثر).
    return Array.isArray(categories) ? categories.slice() : [];
  }

  let _rebuildTimerId = null;
  let _rebuildPendingRenderSetup = false;
  let _rebuildPendingRefreshModals = false;
  let _rebuildPendingCallbacks = [];

  function clearScheduledRebuildTimer() {
    if (_rebuildTimerId !== null) {
      clearTimeout(_rebuildTimerId);
      _rebuildTimerId = null;
    }
  }

  function runPostRebuildUiUpdates({ renderSetup = false, refreshModals = false } = {}) {
    if (renderSetup && isSetupScreenVisible()) {
      renderSetupScreen();
    }
    if (refreshModals && dom.bankManagerModal && dom.bankManagerModal.classList.contains("open")) {
      renderBankManagerModal();
      if (window.AlMaidanAdminDashboard && typeof window.AlMaidanAdminDashboard._render === "function") {
        try {
          window.AlMaidanAdminDashboard._render();
        } catch (_e) {}
      }
    }
    if (dom.questionModal && dom.questionModal.classList.contains("open") && state.currentQ) {
      updateTacticalControlsUI();
    }
  }

  function scheduleRebuildMergedCategories({
    delayMs = 60,
    renderSetup = false,
    refreshModals = false,
    onDone = null
  } = {}) {
    if (renderSetup) _rebuildPendingRenderSetup = true;
    if (refreshModals) _rebuildPendingRefreshModals = true;
    if (typeof onDone === "function") _rebuildPendingCallbacks.push(onDone);

    clearScheduledRebuildTimer();
    const waitMs = Math.max(0, Number(delayMs) || 0);
    _rebuildTimerId = setTimeout(() => {
      _rebuildTimerId = null;
      const shouldRenderSetup = _rebuildPendingRenderSetup;
      const shouldRefreshModals = _rebuildPendingRefreshModals;
      const callbacks = _rebuildPendingCallbacks.splice(0, _rebuildPendingCallbacks.length);
      _rebuildPendingRenderSetup = false;
      _rebuildPendingRefreshModals = false;

      rebuildMergedCategories();
      runPostRebuildUiUpdates({
        renderSetup: shouldRenderSetup,
        refreshModals: shouldRefreshModals
      });
      callbacks.forEach((cb) => {
        try {
          cb();
        } catch (_cbErr) {}
      });
    }, waitMs);
  }

  function flushScheduledRebuild() {
    if (_rebuildTimerId === null) return false;
    clearScheduledRebuildTimer();
    const shouldRenderSetup = _rebuildPendingRenderSetup;
    const shouldRefreshModals = _rebuildPendingRefreshModals;
    const callbacks = _rebuildPendingCallbacks.splice(0, _rebuildPendingCallbacks.length);
    _rebuildPendingRenderSetup = false;
    _rebuildPendingRefreshModals = false;

    rebuildMergedCategories();
    runPostRebuildUiUpdates({
      renderSetup: shouldRenderSetup,
      refreshModals: shouldRefreshModals
    });
    callbacks.forEach((cb) => {
      try {
        cb();
      } catch (_cbErr) {}
    });
    return true;
  }

  function rebuildMergedCategories() {
    // إلغاء أي جدولة معلّقة لمنع تكرار المرور على البنك الكامل أكثر من مرة
    clearScheduledRebuildTimer();
    _rebuildPendingRenderSetup = false;
    _rebuildPendingRefreshModals = false;

    const arabCountryShells = buildArabCountryCategoryShells();
    const aiData = getAiStudioJeopardyAndBlitzData();
    const localBankStore = window.AlMaidanLocalBankStore;
    const useLocalEditedBank = Boolean(
      localBankStore &&
        typeof localBankStore.isEnabled === "function" &&
        localBankStore.isEnabled() &&
        typeof localBankStore.getCategories === "function" &&
        localBankStore.getCategories().length > 0
    );

    const merged = useLocalEditedBank
      ? mergeCategoriesWithSheetPriority(localBankStore.getCategories(), [
          state.customCategories,
          aiData.newCategories
        ])
      : mergeCategoriesWithSheetPriority(state.sheetsCategories, [
          state.baseCategories,
          arabCountryShells,
          state.extraCategories,
          state.customCategories,
          aiData.newCategories
        ]);

    // دمج أسئلة «توسيع فئة موجودة» (خاصة باللاعب أو معتمدة للجميع) داخل الفئة المستهدفة بدون تكرار
    if (aiData.expansions.length > 0) {
      const catById = new Map(merged.categories.map((c) => [c.id, c]));
      aiData.expansions.forEach((exp) => {
        const mappedId = merged.idRedirect.get(exp.targetCategoryId) || exp.targetCategoryId;
        const target = catById.get(mappedId);
        if (!target || !Array.isArray(target.questions)) return;
        const existingQTexts = new Set(target.questions.map((q) => String(q.question || "").trim().toLowerCase()));
        exp.questions.forEach((q) => {
          const key = q.question.toLowerCase();
          if (!existingQTexts.has(key)) {
            existingQTexts.add(key);
            target.questions.push(q);
          }
        });
      });
    }

    // حفظ نسخة الفئات الرسمية قبل إخفاء المعطّل لاستخدامها في صفحة «إدارة الأسئلة»
    state.rawOfficialCategories = merged.categories
      .filter((c) => c && !c.isUserCustom && !c.isCommunityPublic && c.source !== "custom-pack" && c.source !== "community-ai")
      .map((c) => ({ ...c, questions: Array.isArray(c.questions) ? c.questions.slice() : [] }));

    state.allCategories = applyClassicVisualMixRollup(applyLiveAdminOverridesToCategories(merged.categories));
    state.categoryIdRedirect = merged.idRedirect;
    state.mergeDuplicates = merged.crossSourceDuplicates;
    state._bankCategoriesVersion = (state._bankCategoriesVersion || 0) + 1;

    const catByIdMap = new Map(state.allCategories.map((c) => [c.id, c]));
    const sourceSelected =
      Array.isArray(state._sjDraftPendingCategoryIds) && state._sjDraftPendingCategoryIds.length > 0
        ? state._sjDraftPendingCategoryIds
        : state.selectedCategoryIds;
    const remappedSelected = [];
    const seenSelected = new Set();
    let unresolvedDraftCount = 0;
    sourceSelected.forEach((rawId) => {
      let mappedId = merged.idRedirect.get(rawId) ?? rawId;
      const mappedCat = catByIdMap.get(mappedId);
      if (mappedCat && mappedCat._hiddenInPlayerUI === true && catByIdMap.has(CLASSIC_VISUAL_MIX_ID)) {
        mappedId = CLASSIC_VISUAL_MIX_ID;
      }
      if (catByIdMap.has(mappedId) && !seenSelected.has(mappedId)) {
        seenSelected.add(mappedId);
        remappedSelected.push(mappedId);
      } else if (Array.isArray(state._sjDraftPendingCategoryIds)) {
        unresolvedDraftCount++;
      }
    });
    state.selectedCategoryIds = remappedSelected;
    if (Array.isArray(state._sjDraftPendingCategoryIds) && unresolvedDraftCount === 0) {
      state._sjDraftPendingCategoryIds = null;
    }

    // إشعار استوديو الأسئلة الذكي فوراً عند تحديث البنك الموحّد (شيت / بنك محلي / Firebase)
    if (
      window.AlMaidanAdminQuestionStudio &&
      typeof window.AlMaidanAdminQuestionStudio.onBankUpdated === "function"
    ) {
      try {
        window.AlMaidanAdminQuestionStudio.onBankUpdated();
      } catch (_studioErr) {}
    }
  }

  /* =========================================================
     مزامنة Google Sheets مع المنقّي الدفاعي وكاش العمل دون إنترنت
     ========================================================= */
  function appendCacheBuster(url) {
    const sep = url.includes("?") ? "&" : "?";
    return `${url}${sep}_t=${Date.now()}`;
  }

  function isAdminAllowed() {
    return Boolean(window.SeenJeemAdminConfig && typeof window.SeenJeemAdminConfig.isCurrentUserAdmin === "function" && window.SeenJeemAdminConfig.isCurrentUserAdmin());
  }

  function applyAdminVisibility() {
    const allowed = isAdminAllowed();
    const adminHeaderBtn = document.getElementById("btn-open-admin-panel");
    if (adminHeaderBtn) adminHeaderBtn.hidden = !allowed;
    const adminStudioBtn = document.getElementById("btn-open-admin-studio");
    if (adminStudioBtn) adminStudioBtn.hidden = !allowed;
    document.querySelectorAll(".admin-only-el").forEach((el) => {
      if (el.id === "wireless-settings-panel") {
        el.hidden = !allowed || !state.wireless.settingsOpen;
      } else if (el.id === "wireless-diagnostics-bar") {
        el.hidden = !allowed || !state.wireless.active;
      } else {
        el.hidden = !allowed;
      }
    });
    if (!allowed) {
      if (dom.sheetsStatusBar) dom.sheetsStatusBar.hidden = true;
      state.wireless.settingsOpen = false;
      if (dom.bankManagerModal && dom.bankManagerModal.classList.contains("open")) {
        closeBankManagerModal();
      }
      if (window.AlMaidanAdminQuestionStudio && typeof window.AlMaidanAdminQuestionStudio.close === "function") {
        window.AlMaidanAdminQuestionStudio.close();
      }
    }
    if (window.AlMaidanPlatform && typeof window.AlMaidanPlatform.getSiteSettings === "function") {
      applyRemoteSiteSettings(window.AlMaidanPlatform.getSiteSettings());
    }
  }

  function applyRemoteSiteSettings(settings) {
    if (!settings || typeof settings !== "object") return;
    const isAdmin = isAdminAllowed();

    // 1) وضع الصيانة (Maintenance Mode) — للزوار فقط، وللأدمن شريط تنبيه خفيف لا يحجبه
    let maintEl = document.getElementById("almaidan-maintenance-overlay");
    let adminBanner = document.getElementById("almaidan-admin-maint-banner");
    if (settings.maintenanceMode) {
      if (isAdmin) {
        if (maintEl) maintEl.remove();
        if (!adminBanner) {
          adminBanner = document.createElement("div");
          adminBanner.id = "almaidan-admin-maint-banner";
          adminBanner.className = "almaidan-admin-maint-banner";
          adminBanner.textContent = "🛠️ وضع الصيانة مفعّل للزوار حالياً";
          document.body.appendChild(adminBanner);
        }
      } else {
        if (adminBanner) adminBanner.remove();
        if (!maintEl) {
          maintEl = document.createElement("div");
          maintEl.id = "almaidan-maintenance-overlay";
          maintEl.className = "almaidan-maintenance-overlay";
          maintEl.setAttribute("role", "alertdialog");
          maintEl.innerHTML = `
            <div class="almaidan-maintenance-card">
              <img src="src/assets/brand/logo-comprehensive.webp" alt="تعليلة" width="84" height="84" style="border-radius:50%;object-fit:cover;border:2px solid rgba(252,211,77,0.65);" />
              <h2>🛠️ المنصة في وضع الصيانة المؤقتة</h2>
              <p id="almaidan-maint-msg-text"></p>
              <button type="button" class="btn btn-secondary btn-sm" onclick="window.location.reload()">🔄 إعادة التحقق</button>
            </div>
          `;
          document.body.appendChild(maintEl);
        }
        const msgEl = maintEl.querySelector("#almaidan-maint-msg-text");
        if (msgEl) {
          msgEl.textContent =
            settings.maintenanceMessage ||
            "المنصة تحت الصيانة المؤقتة لتحسين التجربة — سنعود خلال دقائق!";
        }
      }
    } else {
      if (maintEl) maintEl.remove();
      if (adminBanner) adminBanner.remove();
    }

    // 2) تحديث ظهور مساحات الإعلانات فوراً
    if (window.AlMaidanAnalytics && typeof window.AlMaidanAnalytics.refreshAdSlots === "function") {
      window.AlMaidanAnalytics.refreshAdSlots();
    }

    // 3) فرض تحديث البيانات والكاش (Force Sync via dataVersion)
    const remoteVer = Math.max(1, Math.floor(Number(settings.dataVersion) || 1));
    const VERSION_KEY = "al_maidan_data_version_v1";
    let localVer = 1;
    try {
      const stored = Number(localStorage.getItem(VERSION_KEY));
      if (Number.isFinite(stored) && stored >= 1) {
        localVer = Math.floor(stored);
      } else {
        localStorage.setItem(VERSION_KEY, String(remoteVer));
        localVer = remoteVer;
      }
    } catch (_e) {}

    if (remoteVer > localVer) {
      try {
        localStorage.setItem(VERSION_KEY, String(remoteVer));
      } catch (_e) {}
      if (sanitizer && typeof sanitizer.clearCachedSheetsBank === "function") {
        sanitizer.clearCachedSheetsBank();
      }
      if (typeof clearCategoryMetaAndFilesCache === "function") {
        clearCategoryMetaAndFilesCache();
      }
      if (window.SeenJeemCategoryBrowser && typeof window.SeenJeemCategoryBrowser.clearCoverCache === "function") {
        window.SeenJeemCategoryBrowser.clearCoverCache();
      }
      if (typeof isFullBankLoaded === "function" && isFullBankLoaded()) {
        if (typeof syncFromGoogleSheets === "function" && !state.sheetsLoading) {
          syncFromGoogleSheets(false);
        }
      } else if (typeof ensureCategoryMetaLoaded === "function") {
        ensureCategoryMetaLoaded({ force: true }).catch(() => {});
      }
    }

    // 4) إعادة رسم الفئات لتطبيق إخفاء/قريباً الفوري
    if (dom.setupScreen && dom.setupScreen.classList.contains("active") && Array.isArray(state.allCategories) && state.allCategories.length > 0) {
      renderSetupScreen();
    }
  }

  function syncMobileBottomNav(activeKey = "home") {
    const nav = document.getElementById("mobile-bottom-nav");
    if (!nav) return;
    nav.querySelectorAll("[data-bnav]").forEach((btn) => {
      const isMatch = btn.dataset.bnav === activeKey;
      btn.classList.toggle("active", isMatch);
      if (isMatch) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    });
  }

  function syncInGameModeClass() {
    if (typeof document === "undefined" || !document.body) return;
    const gameActive = Boolean(dom.gameScreen && dom.gameScreen.classList.contains("active"));
    const modalIds = [
      "question-modal",
      "winner-modal",
      "final-round-modal",
      "blitz-modal",
      "mafia-modal",
      "bara-salfa-modal",
      "quiz-race-modal",
      "family-feud-modal",
      "audio-challenge-modal",
      "tournament-modal"
    ];
    const anyPlayModalOpen = modalIds.some((id) => {
      const el = document.getElementById(id);
      return Boolean(el && el.classList.contains("open"));
    });
    document.body.classList.toggle("is-in-game-mode", gameActive || anyPlayModalOpen);
  }

  const SJ_SETUP_DRAFT_KEY = "taaleelah_sj_setup_draft_v1";
  const SJ_SETUP_DRAFT_TTL_MS = 6 * 60 * 60 * 1000; // 6 ساعات

  function sjDraftSafeGet(key) {
    try {
      if (window.AlMaidanSafari && typeof window.AlMaidanSafari.safeStorageGet === "function") {
        return window.AlMaidanSafari.safeStorageGet("local", key, null);
      }
    } catch (_e) {}
    try {
      return localStorage.getItem(key);
    } catch (_e) {
      return null;
    }
  }

  function sjDraftSafeSet(key, val) {
    try {
      if (window.AlMaidanSafari && typeof window.AlMaidanSafari.safeStorageSet === "function") {
        return Boolean(window.AlMaidanSafari.safeStorageSet("local", key, val));
      }
    } catch (_e) {}
    try {
      localStorage.setItem(key, String(val));
      return true;
    } catch (_e) {
      return false;
    }
  }

  function sjDraftSafeRemove(key) {
    try {
      if (window.AlMaidanSafari && typeof window.AlMaidanSafari.safeStorageRemove === "function") {
        return Boolean(window.AlMaidanSafari.safeStorageRemove("local", key));
      }
    } catch (_e) {}
    try {
      localStorage.removeItem(key);
      return true;
    } catch (_e) {
      return false;
    }
  }

  function loadSeenJeemSetupDraft() {
    try {
      const raw = sjDraftSafeGet(SJ_SETUP_DRAFT_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return null;
      const now = Date.now();
      const savedAt = Number(parsed.savedAt) || 0;
      const expiresAt = Number(parsed.expiresAt) || (savedAt ? savedAt + SJ_SETUP_DRAFT_TTL_MS : 0);
      if (expiresAt > 0 && now > expiresAt) {
        sjDraftSafeRemove(SJ_SETUP_DRAFT_KEY);
        return null;
      }
      if (savedAt > 0 && now - savedAt > SJ_SETUP_DRAFT_TTL_MS) {
        sjDraftSafeRemove(SJ_SETUP_DRAFT_KEY);
        return null;
      }
      return parsed;
    } catch (_err) {
      sjDraftSafeRemove(SJ_SETUP_DRAFT_KEY);
      return null;
    }
  }

  function saveSeenJeemSetupDraft({ forceInSetup = null } = {}) {
    try {
      const sjEl = document.getElementById("seen-jeem-setup-view");
      const inSetup = typeof forceInSetup === "boolean" ? forceInSetup : Boolean(sjEl && !sjEl.hidden);
      const nameInputs = [dom.team1Input, dom.team2Input, dom.team3Input, dom.team4Input];
      const teamNames = nameInputs.map((inp) => (inp && typeof inp.value === "string" ? inp.value.trim().slice(0, 40) : ""));
      const teamCount = Math.min(4, Math.max(2, Number(state.setupSettings && state.setupSettings.teamCount) || 2));
      const selectedCategoryIds = Array.isArray(state.selectedCategoryIds) ? state.selectedCategoryIds.slice() : [];
      const hasCustomNames = teamNames.some((n) => Boolean(n));
      const step = Number(state.setupWizardStep) || 1;

      if (selectedCategoryIds.length === 0 && !hasCustomNames && step <= 1 && teamCount === 2 && !inSetup) {
        return false;
      }

      const now = Date.now();
      const payload = {
        schemaVersion: 1,
        selectedCategoryIds,
        teamNames,
        teamCount,
        setupSettings: matchStore.sanitizeSettings(state.setupSettings),
        setupWizardStep: step,
        requiredCategories: Number(state.requiredCategories) || 6,
        setupPresetMode: state.setupPresetMode || "classic-6",
        wasInSetupView: inSetup,
        savedAt: now,
        expiresAt: now + SJ_SETUP_DRAFT_TTL_MS
      };
      return sjDraftSafeSet(SJ_SETUP_DRAFT_KEY, JSON.stringify(payload));
    } catch (_err) {
      return false;
    }
  }

  function clearSeenJeemSetupDraft() {
    state._sjDraftPendingCategoryIds = null;
    sjDraftSafeRemove(SJ_SETUP_DRAFT_KEY);
  }

  function restoreSeenJeemSetupDraft({ openViewIfWasInSetup = false } = {}) {
    const draft = loadSeenJeemSetupDraft();
    if (!draft) return false;

    const draftSettings = matchStore.sanitizeSettings({
      ...(draft.setupSettings || {}),
      ...(draft.teamCount ? { teamCount: draft.teamCount } : {})
    });
    state.setupSettings = matchStore.saveSettings(draftSettings);

    const draftReqCount = Number(draft.requiredCategories);
    if (ALLOWED_REQUIRED_CATEGORIES.includes(draftReqCount)) {
      state.requiredCategories = draftReqCount;
    }
    if (typeof draft.setupPresetMode === "string" && draft.setupPresetMode) {
      state.setupPresetMode = draft.setupPresetMode;
    }

    const nameInputs = [dom.team1Input, dom.team2Input, dom.team3Input, dom.team4Input];
    if (Array.isArray(draft.teamNames)) {
      draft.teamNames.forEach((name, idx) => {
        if (nameInputs[idx] && typeof name === "string" && name.trim()) {
          nameInputs[idx].value = name.trim().slice(0, 40);
        }
      });
    }

    const reqCount = getTargetCategoriesCount();
    const rawCatIds = Array.isArray(draft.selectedCategoryIds)
      ? draft.selectedCategoryIds.filter((id) => typeof id === "string" && id.trim()).slice(0, reqCount)
      : [];
    if (rawCatIds.length > 0) {
      state._sjDraftPendingCategoryIds = rawCatIds.slice();
      const catById = new Map((state.allCategories || []).map((c) => [c.id, c]));
      const known = rawCatIds.filter((id) => catById.has(id));
      state.selectedCategoryIds = known.length > 0 ? known : rawCatIds.slice();
    }

    const targetStep = Number(draft.setupWizardStep) || 1;
    if (targetStep === 3 && state.selectedCategoryIds.length === reqCount) {
      state.setupWizardStep = 3;
    } else if (targetStep >= 2) {
      state.setupWizardStep = 2;
    } else {
      state.setupWizardStep = 1;
    }

    const hasMeaningfulDraft =
      rawCatIds.length > 0 ||
      state.setupWizardStep > 1 ||
      (Array.isArray(draft.teamNames) && draft.teamNames.some((n) => typeof n === "string" && n.trim()));

    if (openViewIfWasInSetup && draft.wasInSetupView && hasMeaningfulDraft) {
      showSeenJeemSetup({ skipDraftRestore: true });
    }
    return hasMeaningfulDraft;
  }

  function showGameHub() {
    const hub = document.getElementById("game-hub-view");
    const sj = document.getElementById("seen-jeem-setup-view");
    const htp = document.getElementById("how-to-play-view");
    const dock = document.getElementById("setup-action-dock");
    if (sj && !sj.hidden) {
      saveSeenJeemSetupDraft({ forceInSetup: false });
    }
    if (hub) hub.hidden = false;
    if (sj) sj.hidden = true;
    if (htp) htp.hidden = true;
    if (dock) dock.hidden = true;
    if (window.AlMaidanHowToPlay && typeof window.AlMaidanHowToPlay.isOpen === "function" && window.AlMaidanHowToPlay.isOpen()) {
      window.AlMaidanHowToPlay.close({ scrollTop: false });
    }
    syncMobileBottomNav("home");
    syncInGameModeClass();
    if (window.TaaleelahDailyChallenge && typeof window.TaaleelahDailyChallenge.refreshHubBanner === "function") {
      window.TaaleelahDailyChallenge.refreshHubBanner();
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function showSeenJeemSetup(options = null) {
    const hub = document.getElementById("game-hub-view");
    const sj = document.getElementById("seen-jeem-setup-view");
    const htp = document.getElementById("how-to-play-view");
    if (!(options && options.skipDraftRestore)) {
      restoreSeenJeemSetupDraft({ openViewIfWasInSetup: false });
    }
    if (hub) hub.hidden = true;
    if (sj) sj.hidden = false;
    if (htp) htp.hidden = true;
    setSetupWizardStep(state.setupWizardStep || 1);
    renderSetupScreen();
    ensureCategoryMetaLoaded();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function setSheetsStatus(variant, text, showSpinner = false) {
    if (!dom.sheetsStatusBar) return;
    if (!isAdminAllowed()) {
      dom.sheetsStatusBar.hidden = true;
      return;
    }
    dom.sheetsStatusBar.className = `sheets-status-bar${variant ? ` status-${variant}` : ""}`;
    dom.sheetsStatusSpinner.hidden = !showSpinner;
    dom.sheetsStatusText.textContent = text;
    dom.sheetsStatusBar.hidden = !text;
  }

  function getLocalKnownCategoryIds() {
    const themes = window.SeenJeemCategoryThemes;
    const arabIds =
      themes && Array.isArray(themes.ARAB_COUNTRY_SUBCATEGORIES)
        ? themes.ARAB_COUNTRY_SUBCATEGORIES.map((c) => c.id)
        : [];
    return Array.from(
      new Set([
        ...state.baseCategories.map((c) => c.id),
        ...arabIds,
        ...state.extraCategories.map((c) => c.id),
        ...state.customCategories.map((c) => c.id)
      ])
    );
  }

  const BUNDLED_SEEN_JEEM_MANIFEST_URL = "./data/seen-jeem/manifest.json";
  const BUNDLED_SEEN_JEEM_META_DEFAULT_URL = "./data/seen-jeem/categories-meta.json";
  const CATEGORY_META_IDB_NAME = "taaleelah_bank_meta_v1";
  const CATEGORY_META_IDB_VERSION = 1;
  let lastLoadedManifestVersion = "";
  let lastLoadedManifestObj = null;
  let _metaIdbPromise = null;
  const _categoryQuestionsMemCache = new Map();
  const _categoryFileFetchInFlight = new Map();

  function isLocalEditedBankActive() {
    const localBankStore = window.AlMaidanLocalBankStore;
    return Boolean(
      localBankStore &&
        typeof localBankStore.isEnabled === "function" &&
        localBankStore.isEnabled() &&
        typeof localBankStore.getCategories === "function" &&
        localBankStore.getCategories().length > 0
    );
  }

  function isFullBankLoaded() {
    if (isLocalEditedBankActive()) return true;
    if (state.fullBankLoaded === true && Array.isArray(state.sheetsCategories) && state.sheetsCategories.length > 0) {
      return true;
    }
    return Boolean(
      Array.isArray(state.sheetsCategories) &&
        state.sheetsCategories.length > 0 &&
        state.sheetsCategories.every((c) => c && c._questionsLoaded !== false)
    );
  }

  function openCategoryMetaIdb() {
    if (typeof indexedDB === "undefined") return Promise.resolve(null);
    if (_metaIdbPromise) return _metaIdbPromise;
    _metaIdbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(CATEGORY_META_IDB_NAME, CATEGORY_META_IDB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains("meta")) {
            db.createObjectStore("meta");
          }
          if (!db.objectStoreNames.contains("categories")) {
            db.createObjectStore("categories");
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => {
          _metaIdbPromise = null;
          resolve(null);
        };
      } catch (_err) {
        _metaIdbPromise = null;
        resolve(null);
      }
    });
    return _metaIdbPromise;
  }

  async function idbReadMetaStore(storeName, key) {
    try {
      const db = await openCategoryMetaIdb();
      if (!db) return null;
      return await new Promise((resolve) => {
        try {
          const tx = db.transaction(storeName, "readonly");
          const req = tx.objectStore(storeName).get(key);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(null);
        } catch (_e) {
          resolve(null);
        }
      });
    } catch (_err) {
      return null;
    }
  }

  async function idbWriteMetaStore(storeName, key, value) {
    try {
      const db = await openCategoryMetaIdb();
      if (!db) return false;
      return await new Promise((resolve) => {
        try {
          const tx = db.transaction(storeName, "readwrite");
          tx.objectStore(storeName).put(value, key);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch (_e) {
          resolve(false);
        }
      });
    } catch (_err) {
      return false;
    }
  }

  function clearCategoryMetaAndFilesCache() {
    _categoryQuestionsMemCache.clear();
    _categoryFileFetchInFlight.clear();
    state.categoryMetaLoaded = false;
    state.fullBankLoaded = false;
    categoryMetaPromise = null;
    fullBankSyncPromise = null;
    openCategoryMetaIdb()
      .then((db) => {
        if (!db) return;
        try {
          const tx = db.transaction(["meta", "categories"], "readwrite");
          tx.objectStore("meta").clear();
          tx.objectStore("categories").clear();
        } catch (_e) {}
      })
      .catch(() => {});
  }

  function normalizeCategoryMetaEntry(cat) {
    if (!cat || typeof cat !== "object" || typeof cat.id !== "string" || !cat.id.trim()) return null;
    const cid = cat.id.trim();
    const groupVal = String(cat.groupId || cat.group || "").trim();
    const rawStatus = typeof cat.status === "string" ? cat.status.trim().toLowerCase() : "";
    const archived = cat.archived === true || rawStatus === "archived";
    const isActive = archived ? false : cat.isActive !== false && rawStatus !== "draft";
    const status = archived ? "archived" : isActive ? "published" : "draft";
    const rawPts = cat.pointsCounts && typeof cat.pointsCounts === "object" ? cat.pointsCounts : {};
    const pointsCounts = {
      "200": Math.max(0, Number(rawPts["200"] ?? rawPts[200]) || 0),
      "400": Math.max(0, Number(rawPts["400"] ?? rawPts[400]) || 0),
      "600": Math.max(0, Number(rawPts["600"] ?? rawPts[600]) || 0)
    };
    const questionCount = Number.isFinite(Number(cat.questionCount))
      ? Math.max(0, Number(cat.questionCount))
      : pointsCounts["200"] + pointsCounts["400"] + pointsCounts["600"];
    const relFile =
      typeof cat.file === "string" && cat.file.trim()
        ? cat.file.trim()
        : `data/seen-jeem/categories/${cid}.json`;
    return {
      ...cat,
      id: cid,
      name: String(cat.name || cid).trim(),
      ...(groupVal ? { group: groupVal, groupId: groupVal } : {}),
      status,
      isActive,
      archived,
      questionCount,
      pointsCounts,
      file: relFile,
      contentTypes: Array.isArray(cat.contentTypes) && cat.contentTypes.length > 0 ? cat.contentTypes : ["text"],
      _questionsLoaded: false,
      questions: []
    };
  }

  function normalizeCategoryQuestionsList(catId, rawQuestions) {
    const cid = String(catId || "").trim();
    if (!Array.isArray(rawQuestions)) return [];
    return rawQuestions
      .filter((q) => q && typeof q === "object" && q.id)
      .map((q) => ({
        ...q,
        id: String(q.id).trim(),
        categoryId: cid,
        points: [200, 400, 600].includes(Number(q.points)) ? Number(q.points) : 200
      }));
  }

  function computePointsCountsFromQuestions(qs) {
    const counts = { "200": 0, "400": 0, "600": 0 };
    (Array.isArray(qs) ? qs : []).forEach((q) => {
      if (!q || q.disabled === true) return;
      const pts = Number(q.points);
      if (pts === 400) counts["400"]++;
      else if (pts === 600) counts["600"]++;
      else counts["200"]++;
    });
    return counts;
  }

  function toRelativeAssetUrl(relPath) {
    const clean = String(relPath || "").trim();
    if (!clean) return "";
    if (clean.startsWith("./") || clean.startsWith("/") || /^https?:\/\//i.test(clean)) {
      return clean;
    }
    return `./${clean.replace(/^\/+/, "")}`;
  }

  async function fetchFreshManifestForBank() {
    const manifestSep = BUNDLED_SEEN_JEEM_MANIFEST_URL.includes("?") ? "&" : "?";
    const manifestUrl = `${BUNDLED_SEEN_JEEM_MANIFEST_URL}${manifestSep}t=${Date.now()}`;
    const res = await fetch(manifestUrl, { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`Manifest HTTP ${res.status}`);
    }
    const manifest = await res.json();
    const version = String(
      (manifest && (manifest.version || manifest.contentHash || manifest.builtAt)) || ""
    ).trim();
    lastLoadedManifestObj = manifest;
    return { manifest, version };
  }

  let categoryMetaPromise = null;

  /**
   * المسار الخفيف لعرض شاشة اختيار الفئات (يجلب manifest.json + categories-meta.json فقط بدون chunks)
   */
  async function ensureCategoryMetaLoaded({ force = false } = {}) {
    if (isLocalEditedBankActive()) {
      return { ok: true, source: "local-bank" };
    }
    if (!force && isFullBankLoaded()) {
      checkManifestVersionAndSyncIfNeeded().catch(() => {});
      return { ok: true, source: "full-bank" };
    }
    if (!force && state.categoryMetaLoaded && Array.isArray(state.sheetsCategories) && state.sheetsCategories.length > 0) {
      checkManifestVersionAndSyncIfNeeded().catch(() => {});
      return { ok: true, source: "meta-memory" };
    }
    if (!force && categoryMetaPromise) return categoryMetaPromise;

    const runPromise = (async () => {
      let manifest = null;
      let manifestVersion = "";
      let metaCats = null;
      let metaSource = "categories-meta";

      try {
        const fresh = await fetchFreshManifestForBank();
        manifest = fresh.manifest;
        manifestVersion = fresh.version;

        // التحقق أولاً من كاش IndexedDB الخفيف المرتبط بـ manifestVersion
        if (!force && manifestVersion) {
          const cachedMeta = await idbReadMetaStore("meta", "latest");
          if (
            cachedMeta &&
            cachedMeta.version === manifestVersion &&
            Array.isArray(cachedMeta.categories) &&
            cachedMeta.categories.length > 0
          ) {
            metaCats = cachedMeta.categories;
            metaSource = "categories-meta-idb";
          }
        }

        if (!metaCats) {
          const metaRel =
            (manifest && typeof manifest.metaFile === "string" && manifest.metaFile.trim()) ||
            BUNDLED_SEEN_JEEM_META_DEFAULT_URL;
          const baseMetaUrl = toRelativeAssetUrl(metaRel);
          const sep = baseMetaUrl.includes("?") ? "&" : "?";
          const vQuery = manifestVersion ? `v=${encodeURIComponent(manifestVersion)}` : `t=${Date.now()}`;
          const metaUrl = force ? `${baseMetaUrl}${sep}${vQuery}&t=${Date.now()}` : `${baseMetaUrl}${sep}${vQuery}`;

          let lastErr = null;
          for (let attempt = 0; attempt <= 1; attempt++) {
            try {
              const metaRes = await fetch(metaUrl, { cache: "no-store" });
              if (!metaRes.ok) throw new Error(`Meta HTTP ${metaRes.status}`);
              const payload = await metaRes.json();
              const rawList = Array.isArray(payload)
                ? payload
                : payload && Array.isArray(payload.categories)
                  ? payload.categories
                  : [];
              if (rawList.length > 0) {
                metaCats = rawList;
                if (!manifestVersion && payload && (payload.version || payload.contentHash)) {
                  manifestVersion = String(payload.version || payload.contentHash).trim();
                }
                if (manifestVersion) {
                  idbWriteMetaStore("meta", "latest", {
                    version: manifestVersion,
                    syncedAt: Date.now(),
                    categories: rawList
                  }).catch(() => {});
                }
                break;
              }
            } catch (err) {
              lastErr = err;
              if (attempt < 1) {
                await new Promise((r) => setTimeout(r, 300));
              }
            }
          }
          if (!metaCats && lastErr) throw lastErr;
        }
      } catch (_netErr) {
        // Offline Fallback: استعادة آخر categories-meta محفوظ في IndexedDB
        const fallbackMeta = await idbReadMetaStore("meta", "latest");
        if (fallbackMeta && Array.isArray(fallbackMeta.categories) && fallbackMeta.categories.length > 0) {
          metaCats = fallbackMeta.categories;
          manifestVersion = String(fallbackMeta.version || lastLoadedManifestVersion || "").trim();
          metaSource = "categories-meta-offline";
        }
      }

      if (!Array.isArray(metaCats) || metaCats.length === 0) {
        // Fallback أخير في حال غياب categories-meta.json تماماً
        await ensureFullBankLoaded();
        return { ok: state.sheetsCategories.length > 0, source: "full-bank-fallback" };
      }

      // إذا كانت هناك فئات محمّلة أسئلتها مسبقاً بنفس الإصدار نحتفظ بأسئلتها دون إعادة تحميل
      const prevVersion = String(
        (state.sheetsDiagnostics && state.sheetsDiagnostics.manifestVersion) || lastLoadedManifestVersion || ""
      ).trim();
      const sameVersion = Boolean(manifestVersion && prevVersion && manifestVersion === prevVersion);
      if (!sameVersion && manifestVersion && prevVersion && manifestVersion !== prevVersion) {
        _categoryQuestionsMemCache.clear();
      }
      const prevLoadedById = new Map();
      if (sameVersion && Array.isArray(state.sheetsCategories)) {
        state.sheetsCategories.forEach((c) => {
          if (c && c.id && c._questionsLoaded === true && Array.isArray(c.questions) && c.questions.length > 0) {
            prevLoadedById.set(c.id, c);
          }
        });
      }

      const normalizedMeta = metaCats
        .map((raw) => {
          const entry = normalizeCategoryMetaEntry(raw);
          if (!entry) return null;
          const prev = prevLoadedById.get(entry.id);
          if (prev) {
            return {
              ...entry,
              _questionsLoaded: true,
              questions: prev.questions,
              questionCount: prev.questions.length,
              pointsCounts: computePointsCountsFromQuestions(prev.questions)
            };
          }
          return entry;
        })
        .filter(Boolean);

      if (normalizedMeta.length === 0) {
        return { ok: false, source: "empty" };
      }

      if (manifestVersion) {
        lastLoadedManifestVersion = manifestVersion;
      }
      lastVerifiedManifestCheckAt = Date.now();
      state.sheetsCategories = normalizedMeta;
      state.categoryMetaLoaded = true;
      state.fullBankLoaded = normalizedMeta.every((c) => c._questionsLoaded === true);
      state.lastSheetsSyncAt = Date.now();
      state.sheetsSourceState = metaSource;
      state.sheetsDiagnostics = {
        cleanedRowsCount: 0,
        duplicateCount: 0,
        duplicateIds: [],
        source: metaSource,
        manifestVersion: lastLoadedManifestVersion
      };

      rebuildMergedCategories();
      if (dom.setupScreen && dom.setupScreen.classList.contains("active")) {
        renderSetupScreen();
      }
      const totalQ = normalizedMeta.reduce((s, c) => s + (Number(c.questionCount) || 0), 0);
      setSheetsStatus(
        "success",
        `⚡ فهرس الفئات جاهز (${normalizedMeta.length} فئة • ${totalQ.toLocaleString("ar-EG")} سؤالاً)`,
        false
      );
      return { ok: true, source: metaSource, count: normalizedMeta.length, version: lastLoadedManifestVersion };
    })();

    categoryMetaPromise = runPromise.finally(() => {
      if (!state.categoryMetaLoaded) {
        categoryMetaPromise = null;
      }
    });
    return categoryMetaPromise;
  }

  /**
   * جلب ملفات أسئلة الفئات المختارة فقط بالتوازي (data/seen-jeem/categories/<id>.json)
   * مع كاش الذاكرة وIndexedDB المرتبط بـ manifestVersion + فك CLASSIC_VISUAL_MIX_ID تلقائياً
   */
  async function ensureCategoriesQuestionsLoaded(categoryIds, { force = false } = {}) {
    if (isLocalEditedBankActive()) {
      return { ok: true, loadedIds: [], skipped: "local-bank" };
    }
    if (!force && isFullBankLoaded()) {
      return { ok: true, loadedIds: [], skipped: "full-bank" };
    }
    if (!state.categoryMetaLoaded && !isFullBankLoaded()) {
      await ensureCategoryMetaLoaded();
    }
    if (isFullBankLoaded()) {
      return { ok: true, loadedIds: [], skipped: "full-bank" };
    }

    const requestedSet = new Set();
    const rawList = Array.isArray(categoryIds) ? categoryIds : [];
    const allById = new Map((state.allCategories || []).map((c) => [c && c.id, c]));

    rawList.forEach((rawId) => {
      const cleanId = String(rawId || "").trim();
      if (!cleanId) return;
      const mappedId = (state.categoryIdRedirect && state.categoryIdRedirect.get(cleanId)) || cleanId;
      if (mappedId === CLASSIC_VISUAL_MIX_ID || cleanId === CLASSIC_VISUAL_MIX_ID) {
        const mixCat = allById.get(CLASSIC_VISUAL_MIX_ID);
        const sources =
          mixCat && Array.isArray(mixCat._virtualSourceIds) && mixCat._virtualSourceIds.length > 0
            ? mixCat._virtualSourceIds
            : CLASSIC_VISUAL_MIX_SOURCE_IDS;
        sources.forEach((sid) => {
          if (sid) requestedSet.add(sid);
        });
      } else {
        requestedSet.add(mappedId);
      }
    });

    if (requestedSet.size === 0) {
      return { ok: true, loadedIds: [] };
    }

    const sheetById = new Map();
    (state.sheetsCategories || []).forEach((c) => {
      if (c && c.id) sheetById.set(c.id, c);
    });

    const targets = [];
    requestedSet.forEach((cid) => {
      const entry = sheetById.get(cid);
      if (!entry) return;
      if (!force && entry._questionsLoaded === true && Array.isArray(entry.questions) && entry.questions.length > 0) {
        return;
      }
      targets.push(entry);
    });

    if (targets.length === 0) {
      return { ok: true, loadedIds: [] };
    }

    const version = String(
      (state.sheetsDiagnostics && state.sheetsDiagnostics.manifestVersion) || lastLoadedManifestVersion || ""
    ).trim();

    const fetchSingleCategoryQuestions = async (catEntry) => {
      const cid = catEntry.id;
      const cacheKey = `${version || "nov"}:${cid}`;

      if (!force && _categoryQuestionsMemCache.has(cacheKey)) {
        return { cid, questions: _categoryQuestionsMemCache.get(cacheKey), fromCache: "memory" };
      }

      if (!force && _categoryFileFetchInFlight.has(cacheKey)) {
        return _categoryFileFetchInFlight.get(cacheKey);
      }

      const task = (async () => {
        if (!force && version) {
          const idbRec = await idbReadMetaStore("categories", cid);
          if (idbRec && idbRec.version === version && Array.isArray(idbRec.questions) && idbRec.questions.length > 0) {
            _categoryQuestionsMemCache.set(cacheKey, idbRec.questions);
            return { cid, questions: idbRec.questions, fromCache: "idb" };
          }
        }

        const relPath =
          typeof catEntry.file === "string" && catEntry.file.trim()
            ? catEntry.file.trim()
            : `data/seen-jeem/categories/${encodeURIComponent(cid)}.json`;
        const baseUrl = toRelativeAssetUrl(relPath);
        const sep = baseUrl.includes("?") ? "&" : "?";
        const vQuery = version ? `v=${encodeURIComponent(version)}` : `t=${Date.now()}`;
        const url = force ? `${baseUrl}${sep}${vQuery}&t=${Date.now()}` : `${baseUrl}${sep}${vQuery}`;

        const MAX_RETRIES = 2;
        let lastErr = null;
        for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
          try {
            const res = await fetch(url, { cache: force ? "no-store" : "no-cache" });
            if (!res.ok) throw new Error(`Category HTTP ${res.status}: ${cid}`);
            const raw = await res.json();
            const catObj =
              raw && !Array.isArray(raw) && Array.isArray(raw.categories) && raw.categories.length === 1 && !Array.isArray(raw.questions)
                ? raw.categories[0]
                : raw;
            const normalizedQs = normalizeCategoryQuestionsList(cid, catObj && catObj.questions);
            _categoryQuestionsMemCache.set(cacheKey, normalizedQs);
            if (version) {
              idbWriteMetaStore("categories", cid, {
                id: cid,
                version,
                savedAt: Date.now(),
                questions: normalizedQs
              }).catch(() => {});
            }
            return { cid, questions: normalizedQs, fromCache: "network" };
          } catch (err) {
            lastErr = err;
            if (attempt < MAX_RETRIES) {
              await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
            }
          }
        }

        // Offline fallback: آخر نسخة محفوظة في IndexedDB لهذه الفئة حتى لو تغيّر الإصدار
        const offlineRec = await idbReadMetaStore("categories", cid);
        if (offlineRec && Array.isArray(offlineRec.questions) && offlineRec.questions.length > 0) {
          _categoryQuestionsMemCache.set(cacheKey, offlineRec.questions);
          return { cid, questions: offlineRec.questions, fromCache: "idb-offline" };
        }
        throw lastErr || new Error(`Failed to fetch category: ${cid}`);
      })();

      _categoryFileFetchInFlight.set(cacheKey, task);
      try {
        return await task;
      } finally {
        _categoryFileFetchInFlight.delete(cacheKey);
      }
    };

    const settled = await Promise.allSettled(targets.map(fetchSingleCategoryQuestions));
    const loadedIds = [];
    const failedIds = [];

    settled.forEach((res, idx) => {
      const targetEntry = targets[idx];
      if (res.status === "fulfilled" && res.value && Array.isArray(res.value.questions)) {
        targetEntry.questions = res.value.questions;
        targetEntry._questionsLoaded = true;
        targetEntry.questionCount = res.value.questions.length;
        targetEntry.pointsCounts = computePointsCountsFromQuestions(res.value.questions);
        loadedIds.push(targetEntry.id);
      } else {
        failedIds.push(targetEntry.id);
      }
    });

    if (loadedIds.length > 0) {
      if (state.sheetsCategories.every((c) => c && c._questionsLoaded === true)) {
        state.fullBankLoaded = true;
      }
      rebuildMergedCategories();
    }

    return {
      ok: failedIds.length === 0,
      loadedIds,
      failedIds
    };
  }

  async function fetchBundledSeenJeemCategories(bustCache = false) {
    try {
      let rawCats = null;

      // 1) جلب الفهرس data/seen-jeem/manifest.json دائماً عبر الشبكة فقط (no-store + ?t=...) ثم جلب الحزم على دفعات بتوازي 2 مع إعادة محاولة حتى مرتين لكل حزمة
      try {
        const { manifest, version: manifestVersion } = await fetchFreshManifestForBank();
        const chunkPaths = Array.isArray(manifest && manifest.chunks)
          ? manifest.chunks.filter((p) => typeof p === "string" && p.trim())
          : [];
        if (chunkPaths.length > 0) {
          const CHUNK_CONCURRENCY = 2;
          const CHUNK_MAX_RETRIES = 2;
          const chunkFetchMode = bustCache ? "no-store" : "no-cache";

          const fetchChunkWithRetry = async (relPath) => {
            const normalized = toRelativeAssetUrl(relPath);
            let lastErr = null;
            for (let attempt = 0; attempt <= CHUNK_MAX_RETRIES; attempt++) {
              try {
                const sep = normalized.includes("?") ? "&" : "?";
                const versionParam = manifestVersion
                  ? `v=${encodeURIComponent(manifestVersion)}`
                  : `t=${Date.now()}`;
                const chunkUrl = bustCache
                  ? `${normalized}${sep}${versionParam}&t=${Date.now()}`
                  : `${normalized}${sep}${versionParam}`;
                const chunkRes = await fetch(chunkUrl, { cache: chunkFetchMode });
                if (!chunkRes.ok) {
                  throw new Error(`Chunk HTTP ${chunkRes.status}: ${relPath}`);
                }
                return await chunkRes.json();
              } catch (err) {
                lastErr = err;
                if (attempt < CHUNK_MAX_RETRIES) {
                  await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
                }
              }
            }
            throw lastErr || new Error(`Failed to fetch chunk: ${relPath}`);
          };

          const chunkPayloads = new Array(chunkPaths.length);
          let nextChunkIndex = 0;
          let aborted = false;
          const workerCount = Math.min(CHUNK_CONCURRENCY, chunkPaths.length);
          await Promise.all(
            Array.from({ length: workerCount }, async () => {
              while (!aborted && nextChunkIndex < chunkPaths.length) {
                const idx = nextChunkIndex++;
                try {
                  chunkPayloads[idx] = await fetchChunkWithRetry(chunkPaths[idx]);
                } catch (err) {
                  aborted = true;
                  throw err;
                }
              }
            })
          );
          const merged = [];
          for (const payload of chunkPayloads) {
            const cats = Array.isArray(payload)
              ? payload
              : payload && Array.isArray(payload.categories)
                ? payload.categories
                : [];
            if (cats.length > 0) merged.push(...cats);
          }
          if (merged.length > 0) {
            rawCats = merged;
            if (manifestVersion) {
              lastLoadedManifestVersion = manifestVersion;
              if (
                window.TaaleelahLiveAnalytics &&
                typeof window.TaaleelahLiveAnalytics.updateBankVersion === "function"
              ) {
                window.TaaleelahLiveAnalytics.updateBankVersion(manifestVersion);
              }
            }
          }
        }
      } catch (_chunkErr) {
        rawCats = null;
      }

      if (!rawCats || rawCats.length === 0) return null;

      return rawCats
        .filter((cat) => cat && typeof cat === "object" && typeof cat.id === "string" && cat.id.trim())
        .map((cat) => {
          const cid = cat.id.trim();
          const groupVal = String(cat.groupId || cat.group || "").trim();
          const rawStatus = typeof cat.status === "string" ? cat.status.trim().toLowerCase() : "";
          const archived = cat.archived === true || rawStatus === "archived";
          const isActive = archived ? false : cat.isActive !== false && rawStatus !== "draft";
          const status = archived ? "archived" : isActive ? "published" : "draft";
          const qs = normalizeCategoryQuestionsList(cid, cat.questions);
          return {
            ...cat,
            id: cid,
            name: String(cat.name || cid).trim(),
            ...(groupVal ? { group: groupVal, groupId: groupVal } : {}),
            status,
            isActive,
            archived,
            _questionsLoaded: true,
            questionCount: qs.length,
            pointsCounts: computePointsCountsFromQuestions(qs),
            file: typeof cat.file === "string" && cat.file.trim() ? cat.file.trim() : `data/seen-jeem/categories/${cid}.json`,
            questions: qs
          };
        });
    } catch (_err) {
      return null;
    }
  }

  let fullBankSyncPromise = null;
  let manifestCheckInFlight = null;
  let lastVerifiedManifestCheckAt = 0;
  const MANIFEST_CHECK_THROTTLE_MS = 15000;

  async function checkManifestVersionAndSyncIfNeeded({ force = false } = {}) {
    if (isLocalEditedBankActive()) {
      return { ok: true, updated: false, skipped: "local-bank-locked" };
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return { ok: false, updated: false, offline: true };
    }
    if (manifestCheckInFlight) return manifestCheckInFlight;

    const cachedManifestVersion = String(
      (state.sheetsDiagnostics && state.sheetsDiagnostics.manifestVersion) ||
        lastLoadedManifestVersion ||
        ""
    ).trim();
    const now = Date.now();
    if (
      !force &&
      cachedManifestVersion &&
      state.sheetsCategories &&
      state.sheetsCategories.length > 0 &&
      lastVerifiedManifestCheckAt > 0 &&
      now - lastVerifiedManifestCheckAt < MANIFEST_CHECK_THROTTLE_MS
    ) {
      return { ok: true, updated: false, cached: true, version: cachedManifestVersion };
    }

    manifestCheckInFlight = (async () => {
      try {
        const { manifest, version: remoteVersion } = await fetchFreshManifestForBank();
        const remoteHash = String((manifest && manifest.contentHash) || "").trim();

        const currentCachedVer = String(
          (state.sheetsDiagnostics && state.sheetsDiagnostics.manifestVersion) ||
            lastLoadedManifestVersion ||
            ""
        ).trim();

        const missingVersion = !currentCachedVer;
        const versionMismatch = Boolean(
          remoteVersion &&
            currentCachedVer !== remoteVersion &&
            (!remoteHash || currentCachedVer !== remoteHash)
        );
        const noLoadedBank = !state.sheetsCategories || state.sheetsCategories.length === 0;

        if (missingVersion || versionMismatch || noLoadedBank) {
          const wasFullBank = isFullBankLoaded();
          if (sanitizer && typeof sanitizer.clearCachedSheetsBank === "function") {
            sanitizer.clearCachedSheetsBank();
          }
          clearCategoryMetaAndFilesCache();
          if (wasFullBank) {
            if (!state.sheetsLoading) {
              await syncFromGoogleSheets(false);
            }
          } else {
            await ensureCategoryMetaLoaded({ force: true });
          }
          lastVerifiedManifestCheckAt = Date.now();
          return {
            ok: true,
            updated: true,
            previousVersion: currentCachedVer,
            remoteVersion
          };
        }

        lastVerifiedManifestCheckAt = Date.now();
        return {
          ok: true,
          updated: false,
          version: currentCachedVer,
          remoteVersion
        };
      } catch (_err) {
        return { ok: false, updated: false };
      } finally {
        manifestCheckInFlight = null;
      }
    })();

    return manifestCheckInFlight;
  }

  function ensureFullBankLoaded() {
    if (isFullBankLoaded()) {
      // حتى عند الإقلاع من IndexedDB cache: نفحص manifest.json في الخلفية لاكتشاف أي إصدار جديد فوراً
      checkManifestVersionAndSyncIfNeeded().catch(() => {});
      return Promise.resolve();
    }
    if (fullBankSyncPromise) return fullBankSyncPromise;
    fullBankSyncPromise = Promise.resolve(syncFromGoogleSheets(false)).finally(() => {
      if (!isFullBankLoaded()) {
        fullBankSyncPromise = null;
      }
    });
    return fullBankSyncPromise;
  }

  async function syncFromGoogleSheets(isManual = false) {
    if (isManual && !isAdminAllowed()) return;
    if (isLocalEditedBankActive()) {
      setSheetsStatus("success", "🛠️ تعمل اللعبة بالنسخة المحلية المعدّلة", false);
      if (isManual) {
        showToast(
          "🛠️ الاعتماد على النسخة المحلية المعدّلة مفعّل — استخدم زر «سحب بنك الشيت للنسخة المحلية» داخل المحرّر أو أوقف المفتاح أولاً.",
          "info"
        );
      }
      return;
    }

    if (state.sheetsLoading) return;
    state.sheetsLoading = true;
    if (dom.btnSyncSheets) dom.btnSyncSheets.disabled = true;

    const hadCachedSheets = state.sheetsCategories.length > 0;
    setSheetsStatus(
      "loading",
      hadCachedSheets
        ? "⚡ جاري التحقق من تحديثات الأسئلة..."
        : "جاري جلب وتحديث الأسئلة...",
      true
    );

    try {
      // 1) الأولوية للبنك الموحّد المقسّم (data/seen-jeem/manifest.json + chunks/*)
      const bundledCats = await fetchBundledSeenJeemCategories(isManual);
      if (Array.isArray(bundledCats) && bundledCats.length > 0) {
        const bundledQCount = bundledCats.reduce((sum, c) => sum + (Array.isArray(c.questions) ? c.questions.length : 0), 0);
        const syncedAt = Date.now();
        const curBankVersion =
          window.AlMaidanPlatform && typeof window.AlMaidanPlatform.getBankVersion === "function"
            ? window.AlMaidanPlatform.getBankVersion()
            : 0;
        state.sheetsCategories = bundledCats;
        state.categoryMetaLoaded = true;
        state.fullBankLoaded = true;
        state.sheetsDiagnostics = {
          cleanedRowsCount: 0,
          duplicateCount: 0,
          duplicateIds: [],
          source: "bundled-json",
          manifestVersion: lastLoadedManifestVersion
        };
        state.lastSheetsSyncAt = syncedAt;
        state.sheetsSourceState = "bundled-json";

        if (sanitizer && typeof sanitizer.saveCachedSheetsBank === "function") {
          sanitizer.saveCachedSheetsBank(bundledCats, state.sheetsDiagnostics, syncedAt, {
            manifestVersion: lastLoadedManifestVersion,
            bankVersion: curBankVersion
          });
        }

        if (window.SeenJeemCategoryBrowser && typeof window.SeenJeemCategoryBrowser.clearCoverCache === "function") {
          window.SeenJeemCategoryBrowser.clearCoverCache();
        }

        rebuildMergedCategories();
        if (dom.setupScreen.classList.contains("active")) {
          renderSetupScreen();
        }
        if (dom.bankManagerModal.classList.contains("open")) {
          renderBankManagerModal();
        }
        if (dom.questionModal.classList.contains("open") && state.currentQ) {
          updateTacticalControlsUI();
        }

        setSheetsStatus(
          "success",
          `✅ محدّث (${bundledCats.length} فئة • ${bundledQCount.toLocaleString("ar-EG")} سؤالاً)`,
          false
        );
        if (isManual) {
          showToast(`تم تحديث ${bundledQCount.toLocaleString("ar-EG")} سؤالاً من البنك الموحّد بنجاح ✅`, "success");
        }
        return;
      }

      // 2) Fallback تلقائي إلى Google Sheets في حال عدم توفر الملف المجمّع
      const cfg = window.SEEN_JEEM_SHEETS_CONFIG;
      if (!cfg || !cfg.categoriesCsvUrl || !cfg.questionsCsvUrl) {
        if (isManual) {
          showToast("لم يتم إعداد مصدر تحديث الأسئلة بعد.", "warning");
        }
        return;
      }

      const [catRes, qRes] = await Promise.all([
        fetch(appendCacheBuster(cfg.categoriesCsvUrl), { cache: "no-store" }),
        fetch(appendCacheBuster(cfg.questionsCsvUrl), { cache: "no-store" })
      ]);

      if (!catRes.ok || !qRes.ok) {
        throw new Error(`HTTP ${catRes.status} / ${qRes.status}`);
      }

      const [catCsv, qCsv] = await Promise.all([catRes.text(), qRes.text()]);
      const parsed = sanitizer.sanitizeSheetsCsvToCategories(
        catCsv,
        qCsv,
        getLocalKnownCategoryIds()
      );

      const syncedAt = Date.now();
      state.sheetsCategories = (parsed.categories || []).map((c) => ({
        ...c,
        _questionsLoaded: true,
        questionCount: Array.isArray(c.questions) ? c.questions.length : 0,
        pointsCounts: computePointsCountsFromQuestions(c.questions)
      }));
      state.categoryMetaLoaded = true;
      state.fullBankLoaded = true;
      state.sheetsDiagnostics = parsed.diagnostics;
      state.lastSheetsSyncAt = syncedAt;
      state.sheetsSourceState = "live";

      const curBankVerLive =
        window.AlMaidanPlatform && typeof window.AlMaidanPlatform.getBankVersion === "function"
          ? window.AlMaidanPlatform.getBankVersion()
          : 0;
      sanitizer.saveCachedSheetsBank(parsed.categories, parsed.diagnostics, syncedAt, {
        manifestVersion: "sheets-live",
        bankVersion: curBankVerLive
      });

      if (window.SeenJeemCategoryBrowser && typeof window.SeenJeemCategoryBrowser.clearCoverCache === "function") {
        window.SeenJeemCategoryBrowser.clearCoverCache();
      }

      rebuildMergedCategories();
      if (dom.setupScreen.classList.contains("active")) {
        renderSetupScreen();
      }
      if (dom.bankManagerModal.classList.contains("open")) {
        renderBankManagerModal();
      }
      if (dom.questionModal.classList.contains("open") && state.currentQ) {
        updateTacticalControlsUI();
      }

      if (parsed.realCategoriesCount === 0 && parsed.questionsCount === 0) {
        setSheetsStatus("success", "✅ تم التحقق — لديك أحدث الأسئلة بالفعل", false);
        if (isManual) {
          showToast("تم التحقق بنجاح — لديك أحدث الأسئلة بالفعل", "info");
        }
      } else {
        setSheetsStatus(
          "success",
          `✅ محدّث (${parsed.realCategoriesCount} فئة • ${parsed.questionsCount} سؤالاً صالحاً)`,
          false
        );
        if (isManual) {
          showToast(`تم تحديث ${parsed.questionsCount} سؤالاً بنجاح ✅`, "success");
        }
      }
    } catch (_err) {
      if (hadCachedSheets) {
        state.sheetsSourceState = "offline-cache";
        setSheetsStatus("warning", "📴 تعمل اللعبة بالأسئلة المحفوظة على الجهاز", false);
        if (isManual) {
          showToast("تعذّر الاتصال حالياً — تعمل اللعبة بالأسئلة المحفوظة على الجهاز", "warning");
        }
      } else {
        setSheetsStatus("warning", "⚠️ تعمل اللعبة بالأسئلة المدمجة حالياً", false);
        if (isManual) {
          showToast("تعذّر تحديث الأسئلة حالياً — الأسئلة المدمجة تعمل بشكل طبيعي", "warning");
        }
      }
    } finally {
      state.sheetsLoading = false;
      if (dom.btnSyncSheets) dom.btnSyncSheets.disabled = false;
    }
  }

  function validateImportedJson(rawText) {
    const trimmed = typeof rawText === "string" ? rawText.trim() : "";
    if (!trimmed) {
      return { ok: false, error: "يرجى لصق قائمة الأسئلة أولاً داخل مربع النص." };
    }

    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch (_err) {
      return {
        ok: false,
        error: "صيغة القائمة غير صحيحة: تأكد من سلامة الأقواس والفواصل وعلامات التنصيص."
      };
    }

    let rawCategories;
    if (Array.isArray(parsed)) {
      rawCategories = parsed;
    } else if (parsed && typeof parsed === "object") {
      if (Array.isArray(parsed.categories)) {
        rawCategories = parsed.categories;
      } else {
        rawCategories = [parsed];
      }
    } else {
      return {
        ok: false,
        error: "الصيغة غير صالحة: يجب لصق مصفوفة فئات [...] أو كائن فئة واحدة {...}."
      };
    }

    if (rawCategories.length === 0) {
      return { ok: false, error: "مصفوفة الفئات فارغة ولا تحتوي على أي فئة للاستيراد." };
    }

    const validatedCategories = [];
    for (let i = 0; i < rawCategories.length; i++) {
      const cat = rawCategories[i];
      const catNum = i + 1;

      if (!cat || typeof cat !== "object" || Array.isArray(cat)) {
        return { ok: false, error: `الفئة رقم (${catNum}) ليست كائناً صالحاً.` };
      }
      if (typeof cat.id !== "string" || !cat.id.trim()) {
        return { ok: false, error: `الفئة رقم (${catNum}) تفتقد حقل المعرّف النصي «id».` };
      }
      if (typeof cat.name !== "string" || !cat.name.trim()) {
        return { ok: false, error: `الفئة «${cat.id}» تفتقد حقل الاسم «name».` };
      }
      if (!Array.isArray(cat.questions) || cat.questions.length === 0) {
        return { ok: false, error: `الفئة «${cat.name}» يجب أن تحتوي على مصفوفة «questions» غير فارغة.` };
      }

      const cleanCat = cloneCategoryShell(cat);

      for (let j = 0; j < cat.questions.length; j++) {
        const q = cat.questions[j];
        const qNum = j + 1;

        const sanitizedRow = sanitizer.sanitizeQuestionRow(q, {
          defaultCategoryId: cleanCat.id,
          allowLegacyLocalVisuals: false
        });

        if (!sanitizedRow.valid || !sanitizedRow.question) {
          if (sanitizedRow.rejectedReason === "invalid-points") {
            return {
              ok: false,
              error: `السؤال رقم (${qNum}) داخل فئة «${cat.name}» يجب أن يحمل قيمة نقاط صحيحة (200 أو 400 أو 600).`
            };
          }
          return {
            ok: false,
            error: `السؤال رقم (${qNum}) داخل فئة «${cat.name}» يفتقد أحد الحقول الإلزامية (id, question, answer).`
          };
        }

        cleanCat.questions.push(cloneQuestion(sanitizedRow.question));
      }

      validatedCategories.push(cleanCat);
    }

    return { ok: true, categories: validatedCategories };
  }

  function showBankFeedback(message, type = "success") {
    dom.bankImportFeedback.className = `bank-feedback-box feedback-${type}`;
    dom.bankImportFeedback.textContent = message;
    dom.bankImportFeedback.hidden = false;
  }

  function handleImportJson() {
    const result = validateImportedJson(dom.bankJsonInput.value);
    if (!result.ok) {
      showBankFeedback(`❌ ${result.error}`, "error");
      return;
    }

    const existingCatIds = new Set(state.allCategories.map((c) => c.id));
    const existingNormCatNames = new Set(
      state.allCategories.map((c) => normalizeCategoryName(c.name)).filter(Boolean)
    );
    const existingQIds = new Set();
    const existingQTextsByNormCat = new Map();
    state.allCategories.forEach((c) => {
      const normCatName = normalizeCategoryName(c.name);
      const textSet = existingQTextsByNormCat.get(normCatName) || new Set();
      c.questions.forEach((q) => {
        existingQIds.add(q.id);
        const normQ = normalizeArabicText(q.question);
        if (normQ) textSet.add(normQ);
      });
      existingQTextsByNormCat.set(normCatName, textSet);
    });

    let addedCategoriesCount = 0;
    let addedQuestionsCount = 0;
    let skippedDuplicatesCount = 0;

    const customById = new Map(state.customCategories.map((c) => [c.id, c]));

    result.categories.forEach((incomingCat) => {
      const freshQuestions = [];
      const normIncomingName = normalizeCategoryName(incomingCat.name);
      const catTextSet = existingQTextsByNormCat.get(normIncomingName) || new Set();

      incomingCat.questions.forEach((q) => {
        const normQ = normalizeArabicText(q.question);
        const hasMedia = Boolean(getQuestionMediaKey(q));
        if (existingQIds.has(q.id) || (!hasMedia && normQ && catTextSet.has(normQ))) {
          skippedDuplicatesCount++;
        } else {
          existingQIds.add(q.id);
          if (normQ) catTextSet.add(normQ);
          freshQuestions.push(cloneQuestion(q));
          addedQuestionsCount++;
        }
      });

      existingQTextsByNormCat.set(normIncomingName, catTextSet);
      if (freshQuestions.length === 0) return;

      const alreadyExists =
        existingCatIds.has(incomingCat.id) ||
        (normIncomingName && existingNormCatNames.has(normIncomingName));
      if (!alreadyExists) {
        existingCatIds.add(incomingCat.id);
        if (normIncomingName) existingNormCatNames.add(normIncomingName);
        addedCategoriesCount++;
      }

      const existingCustomEntry = customById.get(incomingCat.id);
      if (existingCustomEntry) {
        existingCustomEntry.questions.push(...freshQuestions);
      } else {
        const newEntry = cloneCategoryShell(incomingCat);
        newEntry.questions = freshQuestions;
        state.customCategories.push(newEntry);
        customById.set(newEntry.id, newEntry);
      }
    });

    if (addedQuestionsCount === 0 && addedCategoriesCount === 0) {
      showBankFeedback(
        `⚠️ لم تتم إضافة أسئلة جديدة — تم تجاهل ${skippedDuplicatesCount} سؤالاً مكرراً موجوداً مسبقاً في البنك.`,
        "warning"
      );
      return;
    }

    saveCustomCategoriesToStorage();
    rebuildMergedCategories();
    renderSetupScreen();
    renderBankManagerModal();

    dom.bankJsonInput.value = "";
    const summaryParts = [
      `الفئات الجديدة المضافة: ${addedCategoriesCount}`,
      `الأسئلة الجديدة المضافة: ${addedQuestionsCount}`,
      `الأسئلة المكررة المُتجاهَلة: ${skippedDuplicatesCount}`
    ];
    showBankFeedback(`✅ تم الاستيراد بنجاح! ${summaryParts.join(" • ")}`, "success");
    showToast(`تمت إضافة ${addedQuestionsCount} سؤالاً جديداً إلى بنك الأسئلة ✅`, "success");
  }

  function buildExportableExtraCategories() {
    return mergeCategorySources([state.extraCategories, state.customCategories]);
  }

  function exportExtraQuestionsFile() {
    const combinedExtras = buildExportableExtraCategories();
    const fileContent = `window.SEEN_JEEM_EXTRA_CATEGORIES = ${JSON.stringify(combinedExtras, null, 2)};\n`;

    const blob = new Blob([fileContent], { type: "application/javascript;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "extra-questions.js";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    const totalExtraQ = combinedExtras.reduce((sum, c) => sum + c.questions.length, 0);
    showToast(`تم تنزيل extra-questions.js (${combinedExtras.length} فئات / ${totalExtraQ} سؤالاً) ⬇️`, "success");
  }

  function requestDeleteCustomCategory(catId) {
    const target = state.customCategories.find((c) => c.id === catId);
    if (!target) return;

    openConfirmDialog({
      title: `حذف الفئة المستوردة «${target.name}»؟`,
      message: `سيتم حذف ${target.questions.length} سؤالاً مستورداً من المتصفح لهذه الفئة (لن تتأثر الفئات الأساسية في questions.js أو extra-questions.js).`,
      confirmText: "نعم، احذف الفئة",
      onConfirm: () => {
        state.customCategories = state.customCategories.filter((c) => c.id !== catId);
        saveCustomCategoriesToStorage();
        rebuildMergedCategories();
        renderSetupScreen();
        renderBankManagerModal();
        showToast(`تم حذف الفئة المستوردة «${target.name}» 🗑️`, "info");
      }
    });
  }

  function requestClearAllCustomCategories() {
    if (state.customCategories.length === 0) return;
    const totalCustomQ = state.customCategories.reduce((sum, c) => sum + c.questions.length, 0);

    openConfirmDialog({
      title: "مسح كل الفئات المستوردة في المتصفح؟",
      message: `سيتم مسح جميع الفئات المستوردة مؤقتاً في المتصفح (${state.customCategories.length} فئات / ${totalCustomQ} سؤالاً). الفئات المحفوظة في questions.js و extra-questions.js ستبقى محفوظة.`,
      confirmText: "نعم، امسح الكل",
      onConfirm: () => {
        state.customCategories = [];
        saveCustomCategoriesToStorage();
        rebuildMergedCategories();
        renderSetupScreen();
        renderBankManagerModal();
        dom.bankImportFeedback.hidden = true;
        showToast("تم مسح جميع الفئات المستوردة من المتصفح ✅", "success");
      }
    });
  }

  function renderBankProfileStatsSection() {
    if (!dom.bankProfileStatsGrid) return;
    const stats = getTotalBankStats();

    if (dom.bankActiveProfilePill) {
      dom.bankActiveProfilePill.textContent = `المجموعة النشطة: ${stats.profileName}`;
    }
    if (dom.btnBankProfileReset) {
      dom.btnBankProfileReset.textContent = `🔄 تصفير سجل مجموعة «${stats.profileName}»`;
    }
    if (dom.btnBankResetHistory) {
      dom.btnBankResetHistory.textContent = `🔄 تصفير سجل «${stats.profileName}»`;
    }

    const lastPlayedLabel = stats.lastPlayedAt
      ? formatTimestampArabic(stats.lastPlayedAt)
      : "لم يُلعب بعد";

    dom.bankProfileStatsGrid.innerHTML = `
      <div class="bank-stat-card stat-good">
        <div class="bank-stat-value">${stats.unplayed}</div>
        <div class="bank-stat-label">أسئلة جديدة متبقية</div>
      </div>
      <div class="bank-stat-card">
        <div class="bank-stat-value">${stats.played}</div>
        <div class="bank-stat-label">أسئلة ملعوبة بالمجموعة</div>
      </div>
      <div class="bank-stat-card">
        <div class="bank-stat-value">${stats.completedCategories} / ${stats.totalCategories}</div>
        <div class="bank-stat-label">فئات مكتملة</div>
      </div>
      <div class="bank-stat-card">
        <div class="bank-stat-value" style="font-size: 0.86rem; line-height: 1.4;">${escapeHtml(lastPlayedLabel)}</div>
        <div class="bank-stat-label">آخر نشاط للمجموعة</div>
      </div>
    `;
  }

  function renderBankHealthReport() {
    if (!dom.bankHealthMetrics) return;

    const totalValidQuestions = state.allCategories.reduce((sum, c) => sum + c.questions.length, 0);
    const cleanedRowsCount =
      (Number(state.sheetsDiagnostics.cleanedRowsCount) || 0) +
      (Number(state.localDiagnostics.cleanedRowsCount) || 0);

    const allDupIds = Array.from(
      new Set([
        ...(Array.isArray(state.sheetsDiagnostics.duplicateIds) ? state.sheetsDiagnostics.duplicateIds : []),
        ...(Array.isArray(state.localDiagnostics.duplicateIds) ? state.localDiagnostics.duplicateIds : []),
        ...(Array.isArray(state.mergeDuplicates) ? state.mergeDuplicates : [])
      ])
    );
    const duplicateCount = Math.max(
      allDupIds.length,
      (Number(state.sheetsDiagnostics.duplicateCount) || 0) +
        (Number(state.localDiagnostics.duplicateCount) || 0)
    );

    const under50Categories = state.allCategories.filter((c) => c.questions.length < 50);

    if (dom.bankLastSyncPill) {
      const lbs = window.AlMaidanLocalBankStore;
      const lbsSt = lbs && typeof lbs.getState === "function" ? lbs.getState() : null;
      if (lbsSt && lbsSt.enabled && lbsSt.hasLocalBank) {
        dom.bankLastSyncPill.textContent = `🛠️ النسخة المحلية المعدّلة: ${formatTimestampArabic(lbsSt.updatedAt)}`;
      } else if (state.lastSheetsSyncAt) {
        const modeTag =
          state.sheetsSourceState === "live"
            ? "محدّث"
            : "محفوظ على الجهاز";
        dom.bankLastSyncPill.textContent = `آخر تحديث (${modeTag}): ${formatTimestampArabic(state.lastSheetsSyncAt)}`;
      } else {
        dom.bankLastSyncPill.textContent = "آخر تحديث: الأسئلة المدمجة";
      }
    }

    dom.bankHealthMetrics.innerHTML = `
      <div class="bank-stat-card stat-good">
        <div class="bank-stat-value">${totalValidQuestions}</div>
        <div class="bank-stat-label">إجمالي الأسئلة الصالحة</div>
      </div>
      <div class="bank-stat-card ${cleanedRowsCount > 0 ? "stat-warn" : "stat-good"}">
        <div class="bank-stat-value">${cleanedRowsCount}</div>
        <div class="bank-stat-label">صفوف نُظّفت من حقول عالقة</div>
      </div>
      <div class="bank-stat-card ${duplicateCount > 0 ? "stat-warn" : "stat-good"}">
        <div class="bank-stat-value">${duplicateCount}</div>
        <div class="bank-stat-label">معرّفات مكررة مُزالة</div>
      </div>
      <div class="bank-stat-card ${under50Categories.length > 0 ? "stat-warn" : "stat-good"}">
        <div class="bank-stat-value">${under50Categories.length}</div>
        <div class="bank-stat-label">فئات أقل من 50 سؤالاً</div>
      </div>
    `;

    if (dom.bankDuplicatesBox) {
      if (allDupIds.length > 0) {
        dom.bankDuplicatesBox.hidden = false;
        dom.bankDuplicatesBox.innerHTML = `
          <div class="bank-subbox-title">⚠️ المعرّفات المكررة التي تم تجاهلها تلقائياً (${allDupIds.length}):</div>
          <div class="under50-pills-wrap">
            ${allDupIds
              .slice(0, 30)
              .map((id) => `<span class="under50-pill" dir="ltr">${escapeHtml(id)}</span>`)
              .join("")}
          </div>
        `;
      } else {
        dom.bankDuplicatesBox.hidden = true;
        dom.bankDuplicatesBox.innerHTML = "";
      }
    }

    if (dom.bankUnder50Box) {
      if (under50Categories.length === 0) {
        dom.bankUnder50Box.innerHTML = `
          <div class="health-all-good-note">✅ ممتاز! جميع فئات البنك (${state.allCategories.length}) تحتوي على 50 سؤالاً صالحاً فأكثر.</div>
        `;
      } else {
        dom.bankUnder50Box.innerHTML = `
          <div class="bank-subbox-title">📋 الفئات التي يقل عدد أسئلتها عن 50 سؤالاً (${under50Categories.length} فئة):</div>
          <div class="under50-pills-wrap">
            ${under50Categories
              .map(
                (cat) =>
                  `<span class="under50-pill">${escapeHtml(cat.icon || "🎯")} ${escapeHtml(cat.name)} (<bdi dir="ltr">${cat.questions.length} / 50</bdi>)</span>`
              )
              .join("")}
          </div>
        `;
      }
    }
  }

  function getAllAdminManageableCategories() {
    const ad = window.AlMaidanStudioAdapters;
    const p = window.AlMaidanPlatform;
    const resolveSt =
      window.AlMaidanPlatformUtils && typeof window.AlMaidanPlatformUtils.resolveCategoryStatus === "function"
        ? window.AlMaidanPlatformUtils.resolveCategoryStatus
        : (raw, fb) => {
            const src = raw && typeof raw === "object" ? raw : fb && typeof fb === "object" ? fb : {};
            const st = typeof src.status === "string" ? src.status.trim().toLowerCase() : "";
            if (src.archived === true || st === "archived") return { status: "archived", isActive: false, archived: true };
            if (src.isActive === false || st === "draft") return { status: "draft", isActive: false, archived: false };
            return { status: "published", isActive: true, archived: false };
          };

    let list = [];
    if (ad && typeof ad.loadGameCatalog === "function") {
      try {
        const res = ad.loadGameCatalog("seen-jeem");
        if (res && Array.isArray(res.categories)) list = res.categories;
      } catch (_e) {}
    }
    if (list.length === 0) {
      const seen = new Set();
      const combined = [];
      (Array.isArray(state.rawOfficialCategories) ? state.rawOfficialCategories : []).forEach((c) => {
        if (c && c.id && !seen.has(c.id)) {
          seen.add(c.id);
          combined.push(c);
        }
      });
      (Array.isArray(state.allCategories) ? state.allCategories : []).forEach((c) => {
        if (c && c.id && c._isVirtualAggregate !== true && !seen.has(c.id)) {
          seen.add(c.id);
          combined.push(c);
        }
      });
      list = combined;
    }

    const siteOv =
      p && typeof p.getSiteSettings === "function"
        ? (p.getSiteSettings().categoryOverrides || {})
        : {};

    return list
      .filter((c) => c && c.id && c._isVirtualAggregate !== true)
      .map((c) => {
        const cid = String(c.id).trim();
        const cOv = p && typeof p.getAdminCategoryOverride === "function" ? p.getAdminCategoryOverride(cid) : null;
        const st = resolveSt(cOv, c);
        const siteSt = siteOv[cid] || "";
        let effectiveStatus = st.status;
        if (effectiveStatus !== "archived" && siteSt === "hidden") effectiveStatus = "archived";
        return {
          ...c,
          id: cid,
          isActive: st.isActive,
          archived: st.archived,
          effectiveStatus,
          questions: Array.isArray(c.questions) ? c.questions : []
        };
      });
  }

  function renderBankCategoriesOverview() {
    if (!dom.bankCategoriesOverview) return;
    const rawQuery = typeof state.bankSearchQuery === "string" ? state.bankSearchQuery : "";
    const normQuery = normalizeArabicText(rawQuery).toLowerCase();
    const activeStatusFilter = state.bankOverviewStatusFilter || "all";

    if (dom.btnClearBankSearch) {
      dom.btnClearBankSearch.hidden = rawQuery.trim().length === 0;
    }

    const allManageable = getAllAdminManageableCategories();
    const pubCnt = allManageable.filter((c) => c.effectiveStatus === "published").length;
    const archCnt = allManageable.filter((c) => c.effectiveStatus === "archived").length;
    const draftCnt = allManageable.filter((c) => c.effectiveStatus === "draft").length;

    const filterSlot = document.getElementById("bank-overview-status-filters");
    if (filterSlot) {
      filterSlot.innerHTML = `
        <button type="button" class="admin-cat-filter-pill${activeStatusFilter === "all" ? " is-active" : ""}" data-bank-ov-filter="all">الكل (${allManageable.length})</button>
        <button type="button" class="admin-cat-filter-pill${activeStatusFilter === "published" ? " is-active" : ""}" data-bank-ov-filter="published">🟢 ظاهرة/منشورة (${pubCnt})</button>
        <button type="button" class="admin-cat-filter-pill${activeStatusFilter === "archived" ? " is-active" : ""}" data-bank-ov-filter="archived">📦 مخفية/مؤرشفة (${archCnt})</button>
        <button type="button" class="admin-cat-filter-pill${activeStatusFilter === "draft" ? " is-active" : ""}" data-bank-ov-filter="draft">🔒 مسودات (${draftCnt})</button>
        <button type="button" class="btn btn-secondary btn-xs" id="btn-ov-jump-cat-controls" style="margin-inline-start:auto;">🎛️ تحديد جماعي وتحكم متقدم</button>
      `;
      filterSlot.querySelectorAll("[data-bank-ov-filter]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.bankOverviewStatusFilter = btn.dataset.bankOvFilter || "all";
          renderBankCategoriesOverview();
        });
      });
      const jumpBtn = filterSlot.querySelector("#btn-ov-jump-cat-controls");
      if (jumpBtn) {
        jumpBtn.addEventListener("click", () => {
          switchBankAdminTab("controls");
          setTimeout(() => {
            const target = document.getElementById("admin-cat-visibility-panel");
            if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
          }, 80);
        });
      }
    }

    const groupLabelMap = new Map(CATEGORY_GROUPS.map((g) => [g.id, g.label]));
    const filtered = allManageable.filter((cat) => {
      if (activeStatusFilter !== "all" && cat.effectiveStatus !== activeStatusFilter) return false;
      if (!normQuery) return true;
      const groupId = resolveCategoryGroup(cat);
      const groupLabel = groupLabelMap.get(groupId) || "";
      const hay = normalizeArabicText(
        `${cat.name || ""} ${cat.description || ""} ${cat.id || ""} ${groupLabel}`
      ).toLowerCase();
      return hay.includes(normQuery);
    });

    if (dom.bankOverviewCount) {
      dom.bankOverviewCount.textContent =
        normQuery || activeStatusFilter !== "all"
          ? `${filtered.length} من ${allManageable.length} فئة`
          : `${allManageable.length} فئة (${pubCnt} ظاهرة${archCnt > 0 ? ` • ${archCnt} مؤرشفة` : ""})`;
    }

    dom.bankCategoriesOverview.innerHTML = "";
    if (filtered.length === 0) {
      dom.bankCategoriesOverview.innerHTML = `
        <div class="bank-empty-state" style="grid-column: 1 / -1;">
          لا توجد فئات مطابقة ${rawQuery.trim() ? `لـ «${escapeHtml(rawQuery.trim())}»` : "للفلتر المحدد"}.
        </div>
      `;
      return;
    }

    const adminCanEdit = isAdminAllowed();
    filtered.forEach((cat) => {
      const groupId = resolveCategoryGroup(cat);
      const groupLabel = groupLabelMap.get(groupId) || "";
      const total = cat.questions.length;
      const unplayed = getCategoryNewCount(cat);
      const statClass = unplayed === 0 ? "is-empty" : unplayed < total ? "is-partial" : "";
      const isVisible = cat.effectiveStatus === "published";
      const isArchived = cat.effectiveStatus === "archived";
      const statusBadge = isArchived
        ? `<span class="admin-cat-status-badge is-archived">مؤرشفة</span>`
        : cat.effectiveStatus === "draft"
          ? `<span class="admin-cat-status-badge is-draft">مسودة</span>`
          : `<span class="admin-cat-status-badge is-pub">ظاهرة</span>`;

      const row = document.createElement("div");
      row.className = `bank-cat-row${isArchived ? " is-archived-row" : ""}`;
      row.innerHTML = `
        <div class="bank-cat-row-main">
          <div class="bank-cat-row-icon" style="--cat-color: ${getCategoryAccentColor(cat, groupId)}" aria-hidden="true">${escapeHtml(cat.icon || "🎯")}</div>
          <div class="bank-cat-row-info">
            <span class="bank-cat-row-name" title="${escapeHtml(cat.name)}">${escapeHtml(cat.name)} ${statusBadge}</span>
            <span class="bank-cat-row-group">${escapeHtml(groupLabel)} • <code dir="ltr">${escapeHtml(cat.id)}</code></span>
          </div>
        </div>
        <div class="bank-cat-row-right">
          <span class="bank-cat-row-stat ${statClass}" title="المتبقي الجديد / الإجمالي"><bdi dir="ltr">${unplayed} / ${total}</bdi></span>
          ${
            adminCanEdit
              ? `<button type="button" class="admin-vis-toggle-btn is-compact ${isVisible ? "is-on" : "is-off"}" data-ov-toggle-cat="${escapeHtml(cat.id)}" title="${isVisible ? "إخفاء وأرشفة الفئة" : "إظهار ونشر الفئة"}">
                   <span class="admin-vis-toggle-dot" aria-hidden="true"></span>
                   <span>${isVisible ? "ظاهرة" : "مخفية"}</span>
                 </button>
                 <button type="button" class="btn btn-secondary btn-xs" data-ov-edit-cat="${escapeHtml(cat.id)}" title="تعديل الفئة والأسئلة">✏️</button>`
              : ""
          }
        </div>
      `;

      const toggleBtn = row.querySelector("[data-ov-toggle-cat]");
      if (toggleBtn) {
        toggleBtn.addEventListener("click", async () => {
          const p = window.AlMaidanPlatform;
          if (!p || typeof p.saveAdminCategoryOverride !== "function") return;
          const nextStatus = isVisible ? "archived" : "published";
          if (nextStatus === "archived") {
            const currentPub = allManageable.filter((x) => x.effectiveStatus === "published");
            if (currentPub.length === 1 && currentPub[0].id === cat.id) {
              const c1 = window.confirm("⚠️ تحذير: هذه آخر فئة ظاهرة للاعبين! هل تريد إخفاء جميع الفئات حقاً؟");
              if (!c1) return;
              const typed = window.prompt("🔒 تأكيد مضاعف: اكتب كلمة «تأكيد» لإخفاء آخر فئة ظاهرة:");
              if (String(typed || "").trim() !== "تأكيد") return;
            }
          }
          toggleBtn.disabled = true;
          try {
            await p.saveAdminCategoryOverride(
              cat.id,
              {
                gameMode: cat.gameMode || "jeopardy",
                name: cat.name,
                description: cat.description || "",
                icon: cat.icon || "🎯",
                color: cat.color || "#06b6d4",
                groupId: cat.group || groupId || "general-misc",
                coverPhoto: cat.coverPhoto || "",
                visualType: cat.visualType,
                sortOrder: cat.sortOrder,
                status: nextStatus,
                isActive: nextStatus === "published",
                archived: nextStatus === "archived"
              },
              { bumpVersion: true }
            );
            showToast(
              nextStatus === "published"
                ? `🟢 تم إظهار ونشر فئة «${cat.name}» فوراً!`
                : `📦 تم إخفاء وأرشفة فئة «${cat.name}» عن اللاعبين.`,
              "success"
            );
          } catch (err) {
            toggleBtn.disabled = false;
            showToast((err && err.message) || "تعذّر تحديث حالة الفئة.", "error");
          }
        });
      }

      const editBtn = row.querySelector("[data-ov-edit-cat]");
      if (editBtn) {
        editBtn.addEventListener("click", () => {
          const studio = window.AlMaidanAdminQuestionStudio;
          if (studio && typeof studio.openCategoryForEdit === "function") {
            studio.openCategoryForEdit(cat.id, { gameId: "seen-jeem" });
          } else if (studio && typeof studio.open === "function") {
            studio.open({ gameId: "seen-jeem", categoryId: cat.id });
          } else if (window.AlMaidanCommunityAdminPage && typeof window.AlMaidanCommunityAdminPage.open === "function") {
            window.AlMaidanCommunityAdminPage.open({ tab: "official", focusCategoryId: cat.id });
          }
        });
      }

      dom.bankCategoriesOverview.appendChild(row);
    });
  }

  function switchBankAdminTab(tabId = "overview") {
    const allowed = new Set([
      "overview",
      "live-analytics",
      "video-timing-studio",
      "finance",
      "questions",
      "community",
      "reports",
      "controls",
      "import-export",
      "system"
    ]);
    const nextTab = allowed.has(tabId) ? tabId : "overview";
    state.activeBankAdminTab = nextTab;
    const modal = dom.bankManagerModal;
    if (!modal) return;

    if (
      nextTab !== "live-analytics" &&
      window.TaaleelahLiveAnalyticsAdmin &&
      typeof window.TaaleelahLiveAnalyticsAdmin.deactivate === "function"
    ) {
      window.TaaleelahLiveAnalyticsAdmin.deactivate();
    }
    if (
      nextTab !== "video-timing-studio" &&
      window.TaaleelahVideoTimingStudio &&
      typeof window.TaaleelahVideoTimingStudio.deactivate === "function"
    ) {
      window.TaaleelahVideoTimingStudio.deactivate();
    }

    modal.querySelectorAll("[data-admin-tab]").forEach((btn) => {
      const isMatch = btn.dataset.adminTab === nextTab;
      btn.classList.toggle("is-active", isMatch);
      btn.setAttribute("aria-selected", isMatch ? "true" : "false");
      if (isMatch && modal.classList.contains("open")) {
        try {
          btn.scrollIntoView({ behavior: "smooth", inline: "nearest", block: "nearest" });
        } catch (_err) {}
      }
    });

    modal.querySelectorAll("[data-admin-panel]").forEach((panel) => {
      panel.hidden = panel.dataset.adminPanel !== nextTab;
    });

    const contentArea = modal.querySelector(".admin-ws-content");
    if (contentArea) contentArea.scrollTop = 0;

    if (nextTab === "live-analytics") {
      const slot = document.getElementById("admin-ws-live-analytics-slot");
      if (slot && !window.TaaleelahLiveAnalyticsAdmin) {
        slot.innerHTML = `<div class="bank-empty-state">⏳ جاري تحميل لوحة الإحصائيات المباشرة...</div>`;
      }
      if (window.TaaleelahLazyLoader && typeof window.TaaleelahLazyLoader.ensureBundle === "function") {
        window.TaaleelahLazyLoader
          .ensureBundle("admin:live-analytics")
          .then(() => {
            if (
              state.activeBankAdminTab === "live-analytics" &&
              dom.bankManagerModal &&
              dom.bankManagerModal.classList.contains("open") &&
              window.TaaleelahLiveAnalyticsAdmin &&
              typeof window.TaaleelahLiveAnalyticsAdmin.activate === "function"
            ) {
              window.TaaleelahLiveAnalyticsAdmin.activate();
            }
          })
          .catch(() => {
            if (slot) slot.innerHTML = `<div class="bank-empty-state">⚠️ تعذّر تحميل وحدة الإحصائيات المباشرة.</div>`;
          });
      }
    } else if (nextTab === "video-timing-studio") {
      const slot = document.getElementById("admin-ws-video-timing-slot");
      if (slot && !window.TaaleelahVideoTimingStudio) {
        slot.innerHTML = `<div class="bank-empty-state">⏳ جاري تحميل استوديو توقيت الفيديوهات...</div>`;
      }
      if (window.TaaleelahLazyLoader && typeof window.TaaleelahLazyLoader.ensureBundle === "function") {
        window.TaaleelahLazyLoader
          .ensureBundle("admin:video-timing-studio")
          .then(() => {
            if (
              state.activeBankAdminTab === "video-timing-studio" &&
              dom.bankManagerModal &&
              dom.bankManagerModal.classList.contains("open") &&
              window.TaaleelahVideoTimingStudio &&
              typeof window.TaaleelahVideoTimingStudio.activate === "function"
            ) {
              window.TaaleelahVideoTimingStudio.activate();
            }
          })
          .catch(() => {
            if (slot) slot.innerHTML = `<div class="bank-empty-state">⚠️ تعذّر تحميل استوديو توقيت الفيديوهات.</div>`;
          });
      }
    } else if (
      nextTab === "reports" &&
      window.TaaleelahQuestionReportsAdmin &&
      typeof window.TaaleelahQuestionReportsAdmin.refresh === "function"
    ) {
      window.TaaleelahQuestionReportsAdmin.refresh();
    }
  }

  function updateAdminWorkspaceOverview() {
    const modal = dom.bankManagerModal;
    if (!modal) return;

    const allManageable = getAllAdminManageableCategories();
    const publishedCats = state.allCategories.filter((c) => c && c._isVirtualAggregate !== true);
    const archivedOrHidden = allManageable.filter((c) => c.effectiveStatus === "archived" || c.effectiveStatus === "draft");
    const totalCats = state.allCategories.length;
    const totalQuestions = state.allCategories.reduce(
      (s, c) => s + (Array.isArray(c.questions) ? c.questions.length : 0),
      0
    );
    const allManageableQuestions = allManageable.reduce(
      (s, c) => s + (Array.isArray(c.questions) ? c.questions.length : 0),
      0
    );
    const under50Count = state.allCategories.filter(
      (c) => (Array.isArray(c.questions) ? c.questions.length : 0) < 50
    ).length;
    if (window.TaaleelahQuestionReportsAdmin && typeof window.TaaleelahQuestionReportsAdmin.refreshBadge === "function") {
      window.TaaleelahQuestionReportsAdmin.refreshBadge();
    }
    const reportsCount = flaggedStore ? flaggedStore.getAll().length : 0;

    const elCats = document.getElementById("admin-kpi-categories");
    const elQs = document.getElementById("admin-kpi-questions");
    const elU50 = document.getElementById("admin-kpi-under50");
    const elU50Card = document.getElementById("admin-kpi-under50-card");
    const elReps = document.getElementById("admin-kpi-reports");
    const elRepsCard = document.getElementById("admin-kpi-reports-card");

    if (elCats) {
      elCats.textContent =
        archivedOrHidden.length > 0 && publishedCats.length === 0
          ? `0 / ${allManageable.length}`
          : String(totalCats);
    }
    if (elQs) {
      elQs.textContent = String(totalQuestions > 0 ? totalQuestions : allManageableQuestions);
    }
    if (elU50) elU50.textContent = String(under50Count);
    if (elU50Card) elU50Card.classList.toggle("is-warn", under50Count > 0);
    if (elReps) elReps.textContent = String(reportsCount);
    if (elRepsCard) elRepsCard.classList.toggle("is-alert", reportsCount > 0);

    // شريط استعادة فوري داخل تبويب «نظرة عامة» عند وجود فئات مؤرشفة/مخفية
    const recoverySlot = document.getElementById("admin-overview-recovery-slot");
    if (recoverySlot) {
      if (isAdminAllowed() && archivedOrHidden.length > 0) {
        const isEmergency = publishedCats.length === 0;
        recoverySlot.hidden = false;
        recoverySlot.innerHTML = `
          <div class="admin-action-banner ${isEmergency ? "is-danger-recovery" : "is-recovery-banner"}" style="margin-bottom:14px;">
            <div>
              <strong>${
                isEmergency
                  ? `🚨 تنبيه: جميع فئات التحدي الثقافي (${archivedOrHidden.length} فئة) في حالة «مؤرشفة/مخفية» حالياً (منشورة: 0)`
                  : `📦 توجد ${archivedOrHidden.length} فئة مؤرشفة/مخفية من أصل ${allManageable.length} فئة في التحدي الثقافي`
              }</strong>
              <p class="platform-muted-note" style="margin:4px 0 0;">
                جميع الـ <strong>${allManageableQuestions.toLocaleString("ar-EG")}</strong> سؤالاً محفوظة وسليمة تماماً — اضغط الزر لإعادة نشر جميع الفئات فوراً في Firebase والكاش المحلي.
              </p>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" id="btn-ov-restore-all-cats" class="btn ${isEmergency ? "btn-primary" : "btn-steal-win"} btn-sm">
                ♻️ إظهار ونشر جميع الفئات (${archivedOrHidden.length})
              </button>
              <button type="button" id="btn-ov-open-cat-controls" class="btn btn-secondary btn-sm">
                🎛️ التحكم بالفئات
              </button>
            </div>
          </div>
        `;
        const restoreBtn = recoverySlot.querySelector("#btn-ov-restore-all-cats");
        if (restoreBtn) {
          restoreBtn.addEventListener("click", async () => {
            const p = window.AlMaidanPlatform;
            if (!p || typeof p.restoreAllArchivedCategories !== "function") return;
            const ok = window.confirm(
              `هل تريد إظهار ونشر جميع الفئات المؤرشفة/المخفية (${archivedOrHidden.length} فئة) وإعادتها إلى «منشورة» في Firebase والكاش المحلي فوراً بدون المساس بأي سؤال؟`
            );
            if (!ok) return;
            restoreBtn.disabled = true;
            restoreBtn.textContent = "⏳ جاري استعادة الفئات...";
            try {
              const res = await p.restoreAllArchivedCategories({
                gameMode: "jeopardy",
                catalog: allManageable,
                includeDrafts: true
              });
              showToast(`✅ تمت استعادة ونشر ${res.restoredCount} فئة في التحدي الثقافي بنجاح!`, "success");
              rebuildMergedCategories();
              renderSetupScreen();
              renderBankManagerModal();
              if (window.AlMaidanAdminDashboard && typeof window.AlMaidanAdminDashboard._render === "function") {
                window.AlMaidanAdminDashboard._render();
              }
            } catch (err) {
              restoreBtn.disabled = false;
              restoreBtn.textContent = `♻️ إظهار ونشر جميع الفئات (${archivedOrHidden.length})`;
              showToast((err && err.message) || "تعذّر استعادة الفئات.", "error");
            }
          });
        }
        const openCtrlBtn = recoverySlot.querySelector("#btn-ov-open-cat-controls");
        if (openCtrlBtn) {
          openCtrlBtn.addEventListener("click", () => {
            switchBankAdminTab("controls");
            setTimeout(() => {
              const panel = document.getElementById("admin-cat-visibility-panel");
              if (panel) panel.scrollIntoView({ behavior: "smooth", block: "start" });
            }, 80);
          });
        }
      } else {
        recoverySlot.hidden = true;
        recoverySlot.innerHTML = "";
      }
    }
  }

  function renderBankManagerModal() {
    const baseQCount = state.baseCategories.reduce(
      (s, c) => s + (Array.isArray(c.questions) ? c.questions.length : 0),
      0
    );
    const extraFileQCount = state.extraCategories.reduce(
      (s, c) => s + (Array.isArray(c.questions) ? c.questions.length : 0),
      0
    );
    const customQCount = state.customCategories.reduce((s, c) => s + c.questions.length, 0);
    const sheetsQCount = state.sheetsCategories.reduce(
      (s, c) => s + (Array.isArray(c.questions) ? c.questions.length : 0),
      0
    );
    const totalMergedQ = state.allCategories.reduce((s, c) => s + c.questions.length, 0);

    const lbs = window.AlMaidanLocalBankStore;
    const lbsState = lbs && typeof lbs.getState === "function" ? lbs.getState() : null;
    const localBankActiveTag =
      lbsState && lbsState.enabled && lbsState.hasLocalBank
        ? ` • <strong>🛠️ النسخة المحلية مفعّلة (${lbsState.questionsCount})</strong>`
        : "";

    dom.bankSourcesSummary.innerHTML = `
      الإجمالي المدمج: <strong>${state.allCategories.length}</strong> فئة (<strong>${totalMergedQ}</strong> سؤالاً)
      • الأساسي: <strong>${baseQCount}</strong>
      • المحدّث: <strong>${sheetsQCount}</strong>
      • الإضافي: <strong>${extraFileQCount}</strong>
      • على الجهاز: <strong>${customQCount}</strong>${localBankActiveTag}
    `;

    if (window.AlMaidanLocalBankEditor && typeof window.AlMaidanLocalBankEditor.configure === "function") {
      window.AlMaidanLocalBankEditor.configure({
        isAdminAllowed: () => isAdminAllowed(),
        showToast: (msg, type) => showToast(msg, type),
        openConfirmDialog: (opts) => openConfirmDialog(opts),
        getLocalKnownCategoryIds: () => getLocalKnownCategoryIds(),
        getBaseCategoriesMeta: () => [
          ...state.baseCategories,
          ...buildArabCountryCategoryShells(),
          ...state.extraCategories
        ],
        getCurrentOfficialBank: () =>
          Array.isArray(state.rawOfficialCategories) && state.rawOfficialCategories.length > 0
            ? state.rawOfficialCategories
            : state.allCategories,
        onBankChanged: () => {
          if (window.SeenJeemCategoryBrowser && typeof window.SeenJeemCategoryBrowser.clearCoverCache === "function") {
            window.SeenJeemCategoryBrowser.clearCoverCache();
          }
          rebuildMergedCategories();
          if (dom.setupScreen && dom.setupScreen.classList.contains("active")) {
            renderSetupScreen();
          }
          if (dom.bankManagerModal && dom.bankManagerModal.classList.contains("open")) {
            renderBankManagerModal();
          }
          const stNow = window.AlMaidanLocalBankStore ? window.AlMaidanLocalBankStore.getState() : null;
          if (stNow && stNow.enabled && stNow.hasLocalBank) {
            setSheetsStatus("success", `🛠️ النسخة المحلية المعدّلة (${stNow.categoriesCount} فئة • ${stNow.questionsCount} سؤالاً)`, false);
          } else {
            syncFromGoogleSheets(false);
          }
        }
      });
      window.AlMaidanLocalBankEditor.render();
    }

    renderBankProfileStatsSection();
    renderBankHealthReport();
    renderBankCategoriesOverview();
    updateAdminWorkspaceOverview();

    const exportable = buildExportableExtraCategories();
    const exportableQ = exportable.reduce((s, c) => s + c.questions.length, 0);
    dom.bankExportStats.textContent = `${exportable.length} فئة إضافية • ${exportableQ} سؤالاً`;

    dom.btnClearAllCustom.disabled = state.customCategories.length === 0;
    dom.bankCustomList.innerHTML = "";

    if (state.customCategories.length === 0) {
      dom.bankCustomList.innerHTML = `
        <div class="bank-empty-state">
          لا توجد فئات مستوردة على جهازك حالياً. الصق قائمة الأسئلة في القسم (أ) أعلاه لإضافتها فوراً!
        </div>
      `;
      return;
    }

    const nonCustomSources = [
      ...state.sheetsCategories.filter((c) => !c._shellOnly),
      ...state.baseCategories,
      ...state.extraCategories
    ];
    const baseAndExtraIds = new Set(nonCustomSources.map((c) => c.id));
    const baseAndExtraNormNames = new Set(
      nonCustomSources.map((c) => normalizeCategoryName(c.name)).filter(Boolean)
    );

    state.customCategories.forEach((cat) => {
      const isExtension =
        baseAndExtraIds.has(cat.id) ||
        state.categoryIdRedirect.has(cat.id) ||
        baseAndExtraNormNames.has(normalizeCategoryName(cat.name));
      const item = document.createElement("div");
      item.className = "bank-custom-item";

      const info = document.createElement("div");
      info.className = "bank-custom-info";

      const iconEl = document.createElement("div");
      iconEl.className = "bank-custom-icon";
      iconEl.style.setProperty("--cat-color", getCategoryAccentColor(cat));
      iconEl.textContent = cat.icon || "🎯";

      const meta = document.createElement("div");
      meta.className = "bank-custom-meta";

      const nameRow = document.createElement("div");
      nameRow.className = "bank-custom-name-row";

      const nameEl = document.createElement("span");
      nameEl.className = "bank-custom-name";
      nameEl.textContent = cat.name;

      const badge = document.createElement("span");
      badge.className = "bank-custom-badge";
      badge.textContent = isExtension ? "إضافة لفئة موجودة" : "فئة جديدة";

      nameRow.appendChild(nameEl);
      nameRow.appendChild(badge);

      const subEl = document.createElement("div");
      subEl.className = "bank-custom-sub";
      subEl.textContent = `المعرّف: ${cat.id} • عدد الأسئلة المستوردة: ${cat.questions.length}`;

      meta.appendChild(nameRow);
      meta.appendChild(subEl);

      info.appendChild(iconEl);
      info.appendChild(meta);

      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className = "btn btn-danger-outline btn-sm";
      deleteBtn.textContent = "🗑️ حذف";
      deleteBtn.addEventListener("click", () => requestDeleteCustomCategory(cat.id));

      item.appendChild(info);
      item.appendChild(deleteBtn);
      dom.bankCustomList.appendChild(item);
    });
  }

  async function openAdminPlaySimulatorWorkspace() {
    if (!isAdminAllowed()) return;
    try {
      if (window.TaaleelahLazyLoader && typeof window.TaaleelahLazyLoader.ensureBundle === "function") {
        await window.TaaleelahLazyLoader.ensureBundle("admin:tv-simulator");
      }
      if (window.TaaleelahTvSimulator && typeof window.TaaleelahTvSimulator.openAdminWorkspace === "function") {
        window.TaaleelahTvSimulator.openAdminWorkspace({ autoProvision: true, botCount: 6, audienceCount: 2 });
      }
    } catch (_err) {
      showToast("⚠️ تعذّر تحميل محاكي اللعب، يرجى المحاولة مجدداً.", "error");
    }
  }

  function bindAdminPlaySimulatorButtons() {
    ["btn-admin-ws-open-play-sim", "admin-tab-btn-play-simulator", "btn-admin-ws-launch-sim-panel"].forEach((id) => {
      const btn = document.getElementById(id);
      if (btn && btn.dataset.simBound !== "1") {
        btn.dataset.simBound = "1";
        btn.addEventListener("click", () => {
          openAdminPlaySimulatorWorkspace();
        });
      }
    });
  }

  function openBankManagerModal(initialTab = null, focusSelector = null) {
    if (!isAdminAllowed()) return;
    const simTopBtn = document.getElementById("btn-admin-ws-open-play-sim");
    const simTabBtn = document.getElementById("admin-tab-btn-play-simulator");
    if (simTopBtn) simTopBtn.hidden = false;
    if (simTabBtn) simTabBtn.hidden = false;
    bindAdminPlaySimulatorButtons();
    ensureFullBankLoaded();
    if (window.TaaleelahLazyLoader && typeof window.TaaleelahLazyLoader.ensureBundle === "function") {
      window.TaaleelahLazyLoader.ensureBundle("feature:backup-manager").catch(() => {});
    }
    dom.bankImportFeedback.hidden = true;
    if (dom.backupFeedbackBox) dom.backupFeedbackBox.hidden = true;
    clearPendingBackupImport();
    renderBankManagerModal();
    renderBankFlaggedSection();
    const targetTab = typeof initialTab === "string" && initialTab ? initialTab : state.activeBankAdminTab || "overview";
    switchBankAdminTab(targetTab);
    openModal(dom.bankManagerModal);

    if (
      window.AlMaidanAdminDashboard &&
      typeof window.AlMaidanAdminDashboard.refreshEmbedded === "function"
    ) {
      window.AlMaidanAdminDashboard
        .refreshEmbedded()
        .then(() => {
          if (focusSelector) {
            const targetEl = dom.bankManagerModal && dom.bankManagerModal.querySelector(focusSelector);
            if (targetEl) {
              try {
                targetEl.scrollIntoView({ behavior: "smooth", block: "start" });
              } catch (_e) {}
            }
          }
        })
        .catch(() => {});
    }
  }

  function closeBankManagerModal() {
    if (
      window.TaaleelahLiveAnalyticsAdmin &&
      typeof window.TaaleelahLiveAnalyticsAdmin.deactivate === "function"
    ) {
      window.TaaleelahLiveAnalyticsAdmin.deactivate();
    }
    if (
      window.TaaleelahVideoTimingStudio &&
      typeof window.TaaleelahVideoTimingStudio.deactivate === "function"
    ) {
      window.TaaleelahVideoTimingStudio.deactivate();
    }
    closeModal(dom.bankManagerModal);
  }

  /* =========================================================
     الحفظ التلقائي للمباراة ومكدّس التراجع (Auto-Save & Undo Stack)
     ========================================================= */
  function normalizeTurnIndex(idx, teamsCount = state.teams.length) {
    const safeCount = Math.max(2, Number(teamsCount) || 2);
    const num = Number(idx);
    if (!Number.isInteger(num) || num < 0 || num >= safeCount) return 0;
    return num;
  }

  function cloneTeamsState(teamsArr = state.teams) {
    const defaultDouble = state.matchSettings.doubleEnabled ? state.matchSettings.doubleCount : 0;
    const defaultSwap = state.matchSettings.swapEnabled ? state.matchSettings.swapCount : 0;

    return teamsArr.map((t, idx) => {
      const doubleLeft =
        t.powerups && typeof t.powerups.doubleLeft === "number"
          ? t.powerups.doubleLeft
          : t.lifelines && t.lifelines.double === true
            ? 0
            : defaultDouble;
      const swapLeft =
        t.powerups && typeof t.powerups.swapLeft === "number"
          ? t.powerups.swapLeft
          : defaultSwap;

      return {
        id: typeof t.id === "string" && t.id.trim() ? t.id.trim() : `team-${idx}`,
        name: t.name,
        color: typeof t.color === "string" ? t.color : (state.teamColors && state.teamColors[idx]) || "",
        score: t.score,
        powerups: {
          doubleLeft: Math.max(0, Math.min(3, Math.round(doubleLeft))),
          swapLeft: Math.max(0, Math.min(3, Math.round(swapLeft)))
        },
        lifelines: {
          double: doubleLeft <= 0,
          twoAnswers: Boolean(t.lifelines && t.lifelines.twoAnswers),
          callFriend: Boolean(t.lifelines && t.lifelines.callFriend)
        }
      };
    });
  }

  function cloneMatchEvents(eventsArr = state.matchEvents) {
    return matchStore.sanitizeMatchEvents(eventsArr).map((ev) => ({ ...ev }));
  }

  function cloneMomentumState(momentum = state.momentum, teamCount = state.teams.length) {
    const safeCount = Math.max(2, Number(teamCount) || 2);
    const srcStreaks = momentum && Array.isArray(momentum.streaks) ? momentum.streaks : [];
    const srcDeficits = momentum && Array.isArray(momentum.maxDeficits) ? momentum.maxDeficits : [];
    return {
      streaks: Array.from({ length: safeCount }, (_, i) => {
        const val = Number(srcStreaks[i]);
        return Number.isFinite(val) && val > 0 ? Math.floor(val) : 0;
      }),
      maxDeficits: Array.from({ length: safeCount }, (_, i) => {
        const val = Number(srcDeficits[i]);
        return Number.isFinite(val) && val > 0 ? Math.round(val) : 0;
      })
    };
  }

  function buildOpenQuestionPersistPayload() {
    if (!state.currentQ) return null;
    const cq = state.currentQ;
    return {
      catIdx: cq.catIdx,
      colKey: cq.colKey,
      slotIdx: cq.slotIdx,
      activeTeamAtOpen: cq.activeTeamAtOpen,
      revealed: Boolean(cq.revealed),
      phase: cq.phase || "answering",
      isDailyDouble: Boolean(cq.isDailyDouble),
      dailyDoublePhase: cq.dailyDoublePhase || "question",
      dailyDoubleWager: Number(cq.dailyDoubleWager) || 0,
      dailyDoubleMaxWager: Number(cq.dailyDoubleMaxWager) || 0,
      hiddenTwist: cq.hiddenTwist || null,
      blitzTrapActive: Boolean(cq.blitzTrapActive),
      callOutPhase: cq.callOutPhase || null,
      callOutTargetIdx: Number.isInteger(cq.callOutTargetIdx) ? cq.callOutTargetIdx : null,
      doubleActive: Boolean(cq.doubleActive),
      hintUsed: Boolean(cq.hintUsed),
      hintShown: Boolean(cq.hintUsed),
      whoAmICluesRevealed: Math.max(0, Math.floor(Number(cq.whoAmICluesRevealed) || 0)),
      swappedOutIds: Array.isArray(cq.swappedOutIds) ? cq.swappedOutIds.slice() : [],
      stealConsumed: Boolean(cq.stealConsumed),
      stealingTeamIdx: cq.stealingTeamIdx,
      stealPeekedAnswer: Boolean(cq.stealPeekedAnswer),
      preStealSnapshot: cq.preStealSnapshot ? JSON.parse(JSON.stringify(cq.preStealSnapshot)) : null,
      inModalSnapshots: Array.isArray(cq.inModalSnapshots)
        ? JSON.parse(JSON.stringify(cq.inModalSnapshots))
        : [],
      isCharades: Boolean(cq.isCharades),
      charadesDuration: cq.charadesDuration || 60,
      charadesTimerStarted: Boolean(cq.charadesTimerStarted),
      blurReduced: Boolean(cq.blurReduced),
      zoomReduced: Boolean(cq.zoomReduced),
      differencesFound: Math.max(0, Math.floor(Number(cq.differencesFound) || 0)),
      answerImageMode: cq.answerImageMode || "answer",
      preQuestionSnapshot: state.preQuestionSnapshot
        ? {
            teams: cloneTeamsState(state.preQuestionSnapshot.teams),
            activeTurn: state.preQuestionSnapshot.activeTurn,
            doubleArmed: Boolean(state.preQuestionSnapshot.doubleArmed),
            answeredThisRound: state.preQuestionSnapshot.answeredThisRound,
            originalQuestion: state.preQuestionSnapshot.originalQuestion
              ? cloneQuestion(state.preQuestionSnapshot.originalQuestion)
              : null,
            originalRecycled: Boolean(state.preQuestionSnapshot.originalRecycled),
            originalPreviouslyPlayed: Boolean(state.preQuestionSnapshot.originalPreviouslyPlayed)
          }
        : null,
      timerRemaining: state.timerMode === "waiting-memory" ? state.memoryRemaining : state.timerRemaining,
      timerMax: state.timerMode === "waiting-memory" ? state.memoryTotal : state.timerMax,
      timerMode: state.timerMode,
      timerRunning: Boolean(state.timerRunning),
      memoryPhase: state.memoryPhase,
      memoryRemaining: state.memoryRemaining,
      memoryTotal: state.memoryTotal
    };
  }

  function persistActiveMatch() {
    if (dom.gameScreen.classList.contains("active") && !dom.winnerModal.classList.contains("open")) {
      if (Array.isArray(state.boardCategories) && state.boardCategories.length > 0) {
        matchStore.saveMatch({
          matchId: state.matchId,
          activeProfileId: historyStore.getActiveProfileId(),
          selectedCategoryIds: state.selectedCategoryIds,
          matchSettings: state.matchSettings,
          teams: state.teams,
          activeTurn: state.activeTurn,
          doubleArmed: state.doubleArmed,
          answeredThisRound: state.answeredThisRound,
          matchEvents: state.matchEvents,
          refereeAdjustments: state.refereeAdjustments,
          finalRound: state.finalRound,
          boardCategories: state.boardCategories,
          openQuestion: buildOpenQuestionPersistPayload()
        });
      }
    }
    broadcastLiveDisplayState();
  }

  function updateUndoButtonUI() {
    if (!dom.btnUndoAction) return;
    const count = matchStore.getUndoCount();
    const top = matchStore.peekUndo();

    if (count === 0 || !top) {
      if (state.doubleArmed) {
        dom.btnUndoAction.disabled = false;
        dom.btnUndoAction.title = "تراجع عن تفعيل مضاعفة 2x للسؤال القادم — Ctrl+Z";
        if (dom.undoStepsBadge) {
          dom.undoStepsBadge.hidden = true;
          dom.undoStepsBadge.textContent = "0";
        }
        return;
      }
      dom.btnUndoAction.disabled = true;
      dom.btnUndoAction.title = "لا توجد إجراءات للتراجع عنها (Ctrl+Z)";
      if (dom.undoStepsBadge) {
        dom.undoStepsBadge.hidden = true;
        dom.undoStepsBadge.textContent = "0";
      }
      return;
    }

    dom.btnUndoAction.disabled = false;
    dom.btnUndoAction.title = `تراجع عن: ${top.label} (${count}/${matchStore.getMaxUndoSteps()}) — Ctrl+Z`;
    if (dom.undoStepsBadge) {
      dom.undoStepsBadge.hidden = false;
      dom.undoStepsBadge.textContent = String(count);
    }
  }

  function clearClosingRevealTimer() {
    if (state.closingRevealTimeout) {
      clearTimeout(state.closingRevealTimeout);
      state.closingRevealTimeout = null;
    }
  }

  function finishClosingRevealImmediately() {
    clearClosingRevealTimer();
    state.dualScreen.closingPreviewQuestion = null;
    hideCharadesSecret();
    closeLightbox();
    resetVisualModalState();
    closeModal(dom.questionModal);
    broadcastLiveDisplayState();
    const remaining = countRemainingPlayableQuestions();
    if (remaining === 0 && !dom.winnerModal.classList.contains("open")) {
      state._pendingTurnHighlightTeamIdx = null;
      handleBoardCompletedFlow();
    } else if (Number.isInteger(state._pendingTurnHighlightTeamIdx)) {
      const nextIdx = state._pendingTurnHighlightTeamIdx;
      state._pendingTurnHighlightTeamIdx = null;
      triggerTurnHighlightPulse(nextIdx, { showTurnToast: true });
    }
  }

  function cloneRefereeAdjustments(list = state.refereeAdjustments) {
    return Array.isArray(list) ? list.map((item) => ({ ...item })) : [];
  }

  function handleBoardCompletedFlow() {
    const mode =
      state.matchSettings && state.matchSettings.finalRoundMode
        ? state.matchSettings.finalRoundMode
        : "tie-only";

    if (finalRoundEngine) {
      if (mode === "always") {
        setTimeout(() => startFinalRound("always"), 280);
        return;
      }
      if (mode === "tie-only" && finalRoundEngine.isTopScoreTied(state.teams)) {
        setTimeout(() => startFinalRound("tie-breaker"), 280);
        return;
      }
    }

    matchStore.clearSavedMatch();
    setTimeout(() => openWinnerModal(false), 260);
  }

  function performUndo() {
    if (!dom.gameScreen.classList.contains("active")) return;

    // إذا كانت النافذة في لحظة عرض الإجابة الختامية بعد السرقة، أغلقها فوراً ونفّذ التراجع
    if (state.closingRevealTimeout && !state.currentQ) {
      clearClosingRevealTimer();
      state.dualScreen.closingPreviewQuestion = null;
      resetVisualModalState();
      closeModal(dom.questionModal);
    }

    if (document.querySelector(".modal-overlay.open")) return;

    // إذا كانت مضاعفة 2x مفعّلة للسؤال القادم على اللوحة، يلغي التراجع تفعيلها أولاً
    if (state.doubleArmed) {
      state.doubleArmed = false;
      renderScoreboard();
      updateUndoButtonUI();
      persistActiveMatch();
      if (window.SeenJeemAudio) window.SeenJeemAudio.playUndo();
      showToast("↶ تم إلغاء تفعيل بطاقة مضاعفة 2x للسؤال القادم", "info");
      return;
    }

    if (!matchStore.canUndo()) return;

    const snapshot = matchStore.popUndoSnapshot();
    if (!snapshot) return;

    // 1) استعادة النقاط ورصيد وسائل المساعدة والدور وعداد الأسئلة وسجل matchEvents وحالة الزخم
    state.teams = cloneTeamsState(snapshot.teams);
    state.activeTurn = normalizeTurnIndex(snapshot.activeTurn, state.teams.length);
    state.doubleArmed = Boolean(snapshot.doubleArmed);
    state.answeredThisRound = snapshot.answeredThisRound;
    if (snapshot.id && state.momentumUndoById && state.momentumUndoById.has(snapshot.id)) {
      state.momentum = cloneMomentumState(state.momentumUndoById.get(snapshot.id), state.teams.length);
      state.momentumUndoById.delete(snapshot.id);
    } else if (snapshot.momentum) {
      state.momentum = cloneMomentumState(snapshot.momentum, state.teams.length);
    } else {
      state.momentum = cloneMomentumState(state.momentum, state.teams.length);
    }
    if (Array.isArray(snapshot.matchEvents)) {
      state.matchEvents = cloneMatchEvents(snapshot.matchEvents);
    } else if (snapshot.cellState && state.matchEvents.length > 0) {
      state.matchEvents.pop();
    }
    if (Array.isArray(snapshot.refereeAdjustments)) {
      state.refereeAdjustments = cloneRefereeAdjustments(snapshot.refereeAdjustments);
    }
    if (snapshot.actionType === "final-round-resolve") {
      if (snapshot.finalRound) {
        state.finalRound = JSON.parse(JSON.stringify(snapshot.finalRound));
        stopFinalRoundTimer();
        renderFinalRoundModal();
        openModal(dom.finalRoundModal);
      }
    }

    // 2) استعادة حالة الخلية في اللوحة (بما في ذلك السؤال الأصلي إن تم تبديله)
    if (snapshot.cellState) {
      const bc = state.boardCategories[snapshot.cellState.catIdx];
      const col = bc && bc[snapshot.cellState.colKey];
      const slot = col && col[snapshot.cellState.slotIdx];
      if (slot) {
        slot.played = Boolean(snapshot.cellState.played);
        slot.winnerTeam = snapshot.cellState.winnerTeam;
        if (snapshot.cellState.question && typeof snapshot.cellState.question === "object") {
          slot.question = cloneQuestion(snapshot.cellState.question);
          slot.recycled = Boolean(snapshot.cellState.recycled);
          slot.previouslyPlayed = Boolean(snapshot.cellState.previouslyPlayed);
        }
      }
    }

    // 3) استعادة حالة «ملعوب» في سجل المجموعة بدقة
    if (snapshot.questionHistorySnapshot) {
      historyStore.restoreQuestionSnapshot(snapshot.questionHistorySnapshot);
    }

    renderScoreboard();
    renderGameBoard();
    updateUndoButtonUI();
    persistActiveMatch();

    if (window.SeenJeemAudio && typeof window.SeenJeemAudio.playUndo === "function") {
      window.SeenJeemAudio.playUndo();
    }
    showToast(`↶ تم التراجع: ${snapshot.label}`, "info");
  }

  let _deferredResumePromptFn = null;
  let _deferredResumeObserver = null;

  function isBlockingStartupOverlayVisible() {
    try {
      const gate = document.getElementById("auth-gate-screen");
      if (gate && !gate.hidden && gate.getAttribute("data-state") !== "bypassed") {
        const cs = window.getComputedStyle(gate);
        if (cs && cs.display !== "none" && cs.visibility !== "hidden") return true;
      }
      const splash = document.getElementById("almaidan-intro-splash");
      if (splash && !splash.hidden && splash.parentNode) {
        const cs = window.getComputedStyle(splash);
        if (cs && cs.display !== "none" && cs.visibility !== "hidden") return true;
      }
    } catch (_err) {}
    return false;
  }

  function flushDeferredResumePromptIfReady() {
    if (typeof _deferredResumePromptFn !== "function") return;
    if (isBlockingStartupOverlayVisible()) return;
    const fn = _deferredResumePromptFn;
    _deferredResumePromptFn = null;
    if (_deferredResumeObserver) {
      try {
        _deferredResumeObserver.disconnect();
      } catch (_e) {}
      _deferredResumeObserver = null;
    }
    try {
      fn();
    } catch (_err) {}
  }

  function scheduleResumePromptSafely(openFn) {
    if (typeof openFn !== "function") return;
    if (!isBlockingStartupOverlayVisible()) {
      openFn();
      return;
    }
    _deferredResumePromptFn = openFn;
    try {
      if (_deferredResumeObserver) _deferredResumeObserver.disconnect();
      if (typeof MutationObserver === "function") {
        _deferredResumeObserver = new MutationObserver(() => {
          flushDeferredResumePromptIfReady();
        });
        const gate = document.getElementById("auth-gate-screen");
        const splash = document.getElementById("almaidan-intro-splash");
        if (gate) _deferredResumeObserver.observe(gate, { attributes: true, attributeFilter: ["hidden", "data-state", "style", "class"] });
        if (splash) _deferredResumeObserver.observe(splash, { attributes: true, attributeFilter: ["hidden", "style", "class"] });
      }
    } catch (_err) {}
    setTimeout(flushDeferredResumePromptIfReady, 600);
    setTimeout(flushDeferredResumePromptIfReady, 1800);
  }

  function setResumeModalChrome({ badgeIcon = "save", badgeText, titleText, descText, primaryLabel, secondaryLabel }) {
    if (!dom.resumeMatchModal) return;
    const badgeEl = dom.resumeMatchModal.querySelector(".resume-modal-badge");
    const titleEl = document.getElementById("resume-modal-title");
    const descEl = dom.resumeMatchModal.querySelector(".resume-modal-desc");
    if (badgeEl && badgeText) badgeEl.innerHTML = `${uiIcon(badgeIcon)}<span>${escapeHtml(badgeText)}</span>`;
    if (titleEl && titleText) titleEl.textContent = titleText;
    if (descEl && descText) descEl.textContent = descText;
    if (dom.btnResumeSavedMatch && primaryLabel) {
      dom.btnResumeSavedMatch.innerHTML = `${uiIcon("play")}<span>${escapeHtml(primaryLabel)}</span>`;
    }
    if (dom.btnDiscardSavedMatch && secondaryLabel) {
      dom.btnDiscardSavedMatch.innerHTML = `${uiIcon("plus-circle")}<span>${escapeHtml(secondaryLabel)}</span>`;
    }
  }

  function openResumeMatchPrompt(savedMatch) {
    if (!savedMatch || !dom.resumeMatchModal) return;
    state.pendingSavedMatch = savedMatch;
    state.pendingModeSession = null;

    setResumeModalChrome({
      badgeIcon: "save",
      badgeText: "حفظ تلقائي للمباراة",
      titleText: "توجد مباراة سابقة غير مكتملة!",
      descText: "عثرنا على جولة جارية محفوظة تلقائياً. هل تود متابعتها من حيث توقفت أم بدء مباراة جديدة؟",
      primaryLabel: "متابعة المباراة السابقة",
      secondaryLabel: "بدء مباراة جديدة"
    });

    const turnTeam = savedMatch.teams[savedMatch.activeTurn] || savedMatch.teams[0];

    if (dom.resumeMatchSummary) {
      const pillsHtml = savedMatch.teams
        .map(
          (t, idx) => `
          <div class="resume-team-pill team-${idx + 1}">
            <div class="resume-team-name">${escapeHtml(t.name)}</div>
            <div class="resume-team-score">${t.score}</div>
          </div>
          ${idx < savedMatch.teams.length - 1 && savedMatch.teams.length === 2 ? `<div class="resume-vs">VS</div>` : ""}
        `
        )
        .join("");

      dom.resumeMatchSummary.innerHTML = `
        <div class="resume-teams-row" data-team-count="${savedMatch.teams.length}">
          ${pillsHtml}
        </div>
        <div class="resume-meta-row">
          <span>المتبقي: <strong>${savedMatch.playableRemaining} / ${savedMatch.totalSlots}</strong></span>
          <span>•</span>
          <span>الدور: <strong>${escapeHtml(turnTeam.name)}</strong></span>
          <span>•</span>
          <span>آخر حفظ: <strong>${escapeHtml(formatTimestampArabic(savedMatch.savedAt))}</strong></span>
        </div>
      `;
    }

    openModal(dom.resumeMatchModal);
  }

  function buildModeSessionSummaryHtml(sessionEnv) {
    const st = (sessionEnv && sessionEnv.state) || {};
    const mk = sessionEnv.modeKey;
    const savedAtStr = formatTimestampArabic(sessionEnv.savedAt || Date.now());
    let pillsHtml = "";
    let metaParts = [];

    if (mk === "family-feud") {
      const names = (st.config && Array.isArray(st.config.teamNames) ? st.config.teamNames : ["الفريق الأول", "الفريق الثاني"]);
      const scores = Array.isArray(st.scores) ? st.scores : [0, 0];
      pillsHtml = `
        <div class="resume-teams-row" data-team-count="2">
          <div class="resume-team-pill team-1">
            <div class="resume-team-name">${escapeHtml(names[0] || "الفريق الأول")}</div>
            <div class="resume-team-score">${Number(scores[0]) || 0}</div>
          </div>
          <div class="resume-vs">VS</div>
          <div class="resume-team-pill team-2">
            <div class="resume-team-name">${escapeHtml(names[1] || "الفريق الثاني")}</div>
            <div class="resume-team-score">${Number(scores[1]) || 0}</div>
          </div>
        </div>`;
      const roundNo = (Number(st.roundIndex) || 0) + 1;
      const totalRounds = Number((st.config && st.config.totalRounds) || (Array.isArray(st.deck) ? st.deck.length : 4)) || 4;
      metaParts.push(`<span>الجولة: <strong>${roundNo} / ${totalRounds}</strong></span>`);
    } else if (mk === "bara-salfa") {
      const playersCount = Array.isArray(st.players) ? st.players.length : 0;
      const catName = (st.round && st.round.categoryName) || "";
      metaParts.push(`<span>اللاعبون: <strong>${playersCount}</strong></span>`);
      if (st.roundNumber) metaParts.push(`<span>الجولة: <strong>${st.roundNumber}</strong></span>`);
      if (catName) metaParts.push(`<span>الفئة: <strong>${escapeHtml(catName)}</strong></span>`);
    } else if (mk === "mafia") {
      const players = Array.isArray(st.players) ? st.players : [];
      const aliveCount = players.filter((p) => p && p.alive !== false).length;
      const phaseLabels = {
        role_reveal: "كشف الأدوار",
        night: "الليل",
        hunter_revenge: "طلقة الصياد",
        dawn_report: "تقرير الفجر",
        day_discussion: "نقاش النهار",
        day_voting: "التصويت",
        vote_result: "نتيجة التصويت"
      };
      metaParts.push(`<span>الأحياء: <strong>${aliveCount} / ${players.length}</strong></span>`);
      if (st.roundNumber) metaParts.push(`<span>الجولة: <strong>${st.roundNumber}</strong></span>`);
      if (phaseLabels[st.phase]) metaParts.push(`<span>المرحلة: <strong>${phaseLabels[st.phase]}</strong></span>`);
    } else if (mk === "audio-challenge" || mk === "blitz" || mk === "charades") {
      const teams = Array.isArray(st.sessionTeams) ? st.sessionTeams : Array.isArray(st.teams) ? st.teams : [];
      if (teams.length > 0) {
        pillsHtml = `
          <div class="resume-teams-row" data-team-count="${teams.length}">
            ${teams
              .slice(0, 4)
              .map(
                (t, idx) => `
              <div class="resume-team-pill team-${idx + 1}">
                <div class="resume-team-name">${escapeHtml(t.name || `الفريق ${idx + 1}`)}</div>
                <div class="resume-team-score">${Number(t.score) || 0}</div>
              </div>
              ${idx < teams.length - 1 && teams.length === 2 ? `<div class="resume-vs">VS</div>` : ""}
            `
              )
              .join("")}
          </div>`;
      }
      if (mk === "audio-challenge") {
        const cur = (Number(st.currentIndex) || 0) + 1;
        const tot = Array.isArray(st.sessionClips) ? st.sessionClips.length : 0;
        if (tot > 0) metaParts.push(`<span>السؤال: <strong>${cur} / ${tot}</strong></span>`);
      } else {
        const roundNo = Number(st.currentRoundForTeam) || 1;
        const totalRounds = Number(st.roundsPerTeam) || 1;
        metaParts.push(`<span>الجولة: <strong>${roundNo} / ${totalRounds}</strong></span>`);
      }
    } else if (mk === "quiz-race") {
      const playersCount = st.playerStats ? Object.keys(st.playerStats).length : 0;
      const cur = (Number(st.questionIndex) || 0) + 1;
      const tot = Array.isArray(st.secretDeck) ? st.secretDeck.length : 0;
      metaParts.push(`<span>المتسابقون: <strong>${playersCount}</strong></span>`);
      if (tot > 0) metaParts.push(`<span>السؤال: <strong>${cur} / ${tot}</strong></span>`);
    } else if (mk === "tournament") {
      if (st.name) metaParts.push(`<span>البطولة: <strong>${escapeHtml(st.name)}</strong></span>`);
      if (Number(st.totalMatches) > 0) {
        metaParts.push(`<span>المباريات المكتملة: <strong>${Number(st.completedMatches) || 0} / ${Number(st.totalMatches)}</strong></span>`);
      }
    }

    metaParts.push(`<span>آخر حفظ: <strong>${escapeHtml(savedAtStr)}</strong></span>`);

    const modeIconMap = {
      "family-feud": "users",
      "bara-salfa": "detective",
      mafia: "mask",
      "audio-challenge": "music",
      blitz: "zap",
      charades: "drama",
      "quiz-race": "flag",
      tournament: "trophy"
    };
    const modeIconName = modeIconMap[mk] || "gamepad-2";

    return `
      ${pillsHtml}
      <div class="resume-meta-row">
        <span>${uiIcon(modeIconName)} <strong>${escapeHtml(sessionEnv.label || "")}</strong></span>
        ${metaParts.map((p) => `<span>•</span>${p}`).join("")}
      </div>
    `;
  }

  function openResumeModeSessionPrompt(sessionEnv) {
    if (!sessionEnv || !dom.resumeMatchModal) return;
    state.pendingSavedMatch = null;
    state.pendingModeSession = sessionEnv;

    const label = sessionEnv.label || "اللعبة";
    setResumeModalChrome({
      badgeIcon: "save",
      badgeText: "استئناف تلقائي",
      titleText: `لديك لعبة «${label}» غير مكتملة`,
      descText: `عثرنا على جلسة «${label}» محفوظة تلقائياً. هل تود متابعة اللعب من حيث توقفت أم بدء من جديد؟`,
      primaryLabel: "متابعة اللعب",
      secondaryLabel: "بدء من جديد"
    });

    if (dom.resumeMatchSummary) {
      dom.resumeMatchSummary.innerHTML = buildModeSessionSummaryHtml(sessionEnv);
    }

    openModal(dom.resumeMatchModal);
  }

  function resumeSavedModeSession(sessionEnv) {
    if (!sessionEnv || !sessionEnv.modeKey) return;
    const mk = sessionEnv.modeKey;
    const st = sessionEnv.state;

    if (mk === "family-feud" && window.SeenJeemFamilyFeud && typeof window.SeenJeemFamilyFeud.open === "function") {
      window.SeenJeemFamilyFeud.open({ resumeState: st });
    } else if (mk === "bara-salfa" && window.SeenJeemBaraSalfa && typeof window.SeenJeemBaraSalfa.open === "function") {
      window.SeenJeemBaraSalfa.open({ resumeState: st });
    } else if (mk === "mafia" && window.SeenJeemMafia && typeof window.SeenJeemMafia.open === "function") {
      window.SeenJeemMafia.open({ resumeState: st });
    } else if (mk === "audio-challenge" && window.SeenJeemAudioChallengeMode && typeof window.SeenJeemAudioChallengeMode.open === "function") {
      window.SeenJeemAudioChallengeMode.open({ resumeState: st });
    } else if (mk === "quiz-race" && window.SeenJeemQuizRace && typeof window.SeenJeemQuizRace.open === "function") {
      window.SeenJeemQuizRace.open({ resumeState: st });
    } else if (mk === "tournament" && window.SeenJeemTournament && typeof window.SeenJeemTournament.open === "function") {
      window.SeenJeemTournament.open({ resumeState: st });
    } else if (mk === "blitz") {
      resumeBlitzSession(st);
    } else if (mk === "charades") {
      resumeCsoloSession(st);
    }
  }

  async function resumeSavedMatch() {
    if (state.pendingModeSession) {
      const modeSession = state.pendingModeSession;
      state.pendingModeSession = null;
      closeModal(dom.resumeMatchModal);
      resumeSavedModeSession(modeSession);
      return;
    }

    const saved = state.pendingSavedMatch;
    state.pendingSavedMatch = null;
    closeModal(dom.resumeMatchModal);
    if (!saved) return;

    // التأكد من جلب أسئلة الفئات المستخدمة في المباراة المحفوظة فقط + وصول تعديلات Firebase قبل الاستئناف
    const savedCatIds = Array.from(
      new Set([
        ...(Array.isArray(saved.selectedCategoryIds) ? saved.selectedCategoryIds : []),
        ...(Array.isArray(saved.boardCategories)
          ? saved.boardCategories.map((bc) => bc && bc.category && bc.category.id).filter(Boolean)
          : [])
      ])
    );
    const loadTasks = [ensureCategoriesQuestionsLoaded(savedCatIds).catch(() => null)];
    if (window.AlMaidanPlatform && typeof window.AlMaidanPlatform.waitForBankSync === "function") {
      loadTasks.push(
        window.AlMaidanPlatform
          .waitForBankSync(4500)
          .then((syncRes) => {
            if (syncRes && syncRes.updated) {
              rebuildMergedCategories();
            }
          })
          .catch(() => null)
      );
    }
    await Promise.all(loadTasks);
    flushScheduledRebuild();

    if (matchStore && typeof matchStore.reconcileSavedMatchWithBank === "function") {
      matchStore.reconcileSavedMatchWithBank(saved, state.allCategories);
      if (saved.playableRemaining === 0 && !saved.openQuestion && !saved.finalRound) {
        matchStore.clearSavedMatch();
        showToast("تم تحديث الأسئلة واكتملت المباراة السابقة — يمكنك بدء جولة جديدة ✨", "info");
        renderSetupScreen({ force: true });
        return;
      }
    }

    if (saved.activeProfileId) {
      historyStore.setActiveProfile(saved.activeProfileId);
    }

    state.matchId =
      typeof saved.matchId === "string" && saved.matchId.trim()
        ? saved.matchId.trim()
        : archiveStore
          ? archiveStore.generateMatchId("classic")
          : `classic_${Date.now()}`;
    state.matchSettings = matchStore.sanitizeSettings(saved.matchSettings);
    state.selectedCategoryIds = Array.isArray(saved.selectedCategoryIds)
      ? saved.selectedCategoryIds.slice()
      : [];
    state.teams = cloneTeamsState(saved.teams);
    state.activeTurn = normalizeTurnIndex(saved.activeTurn, state.teams.length);
    state.doubleArmed = Boolean(saved.doubleArmed);
    state.lastRenderedScores = state.teams.map((t) => t.score);
    state.momentum = {
      streaks: state.teams.map(() => 0),
      maxDeficits: state.teams.map(() => 0)
    };
    if (state.momentumUndoById) state.momentumUndoById.clear();
    state.answeredThisRound = saved.answeredThisRound;
    state.matchEvents = cloneMatchEvents(saved.matchEvents);
    state.refereeAdjustments = cloneRefereeAdjustments(saved.refereeAdjustments);
    state.finalRound = saved.finalRound ? JSON.parse(JSON.stringify(saved.finalRound)) : null;
    state.boardCategories = saved.boardCategories;
    if (Array.isArray(state.boardCategories) && ALLOWED_REQUIRED_CATEGORIES.includes(state.boardCategories.length)) {
      state.requiredCategories = state.boardCategories.length;
    }

    const nameInputs = [dom.team1Input, dom.team2Input, dom.team3Input, dom.team4Input];
    state.teams.forEach((t, idx) => {
      if (nameInputs[idx]) nameInputs[idx].value = t.name;
    });
    if (state.setupSettings) {
      state.setupSettings.teamCount = Math.min(4, Math.max(2, state.teams.length));
    }

    matchStore.restoreUndoStack(saved.undoStack, state.matchSettings);

    dom.setupScreen.classList.remove("active");
    dom.setupScreen.setAttribute("aria-hidden", "true");
    dom.gameScreen.classList.add("active");
    dom.gameScreen.setAttribute("aria-hidden", "false");

    renderScoreboard();
    renderGameBoard();
    updateUndoButtonUI();
    window.scrollTo({ top: 0, behavior: "smooth" });

    // التحميل المسبق لصور اللوحة في الخلفية
    imagePreloader.preloadBoardImages(state.boardCategories, 5);

    // استعادة جولة الرهان النهائي أو نافذة السؤال إن كانت مفتوحة لحظة إغلاق/تحديث الصفحة
    if (state.finalRound && dom.finalRoundModal) {
      state.finalRound.timerRunning = false;
      renderFinalRoundModal();
      openModal(dom.finalRoundModal);
    } else if (saved.openQuestion) {
      const oq = saved.openQuestion;
      const bc = state.boardCategories[oq.catIdx];
      const slot = bc && bc[oq.colKey] && bc[oq.colKey][oq.slotIdx];
      if (slot && !slot.played && slot.question) {
        openQuestionModal(oq.catIdx, oq.colKey, oq.slotIdx, oq);
      }
    }

    persistActiveMatch();
    syncWakeLockForCurrentScreen();
    showToast("تمت متابعة المباراة السابقة بنجاح ▶️", "success");
  }

  function discardSavedMatchAndStartFresh() {
    if (state.pendingModeSession) {
      const mk = state.pendingModeSession.modeKey;
      state.pendingModeSession = null;
      if (window.TaaleelahSessionPersistence && typeof window.TaaleelahSessionPersistence.clear === "function") {
        window.TaaleelahSessionPersistence.clear(mk);
      }
      if (mk === "tournament") {
        try {
          localStorage.removeItem("seen-jeem-tournament-v1");
        } catch (_e) {}
      }
      closeModal(dom.resumeMatchModal);
      showToast("تم بدء جلسة جديدة 🆕", "info");
      return;
    }

    state.pendingSavedMatch = null;
    matchStore.clearSavedMatch();
    matchStore.clearUndoStack();
    closeModal(dom.resumeMatchModal);
    renderSetupScreen();
    showToast("تم بدء إعداد مباراة جديدة 🆕", "info");
  }

  /* =========================================================
     بناء جولة جديدة ولوحة اللعب (Game Board)
     ========================================================= */
  function buildRoundBoard() {
    const selectedCats = state.selectedCategoryIds
      .map((id) => state.allCategories.find((c) => c.id === id))
      .filter(Boolean);

    let totalRecycledCount = 0;
    // منع تكرار نفس مسار الصورة بين سؤالين في نفس المباراة (حماية ضد الفئات ذات المسارات المكررة)
    const usedBoardImageKeys = new Set();

    const pickUniqueVisualTier = (tierPool, needed) => {
      // طلب كل المرشحين مرتّبين بأولوية غير الملعوبة، ثم انتقاء أول `needed` أسئلة لا تتكرر صورها داخل اللوحة
      const ranked = historyStore.selectQuestionsForTier(tierPool, tierPool.length);
      const chosen = [];
      let recycledInTier = 0;

      for (let i = 0; i < ranked.picked.length && chosen.length < needed; i++) {
        const entry = ranked.picked[i];
        const imgKeys = getQuestionImageKeysForBoard(entry.question);
        const hasDupImage = imgKeys.length > 0 && imgKeys.some((k) => usedBoardImageKeys.has(k));
        if (hasDupImage) continue;

        imgKeys.forEach((k) => usedBoardImageKeys.add(k));
        chosen.push(entry);
        if (entry.recycled) recycledInTier++;
      }

      return { picked: chosen, recycledCount: recycledInTier };
    };

    state.boardCategories = selectedCats.map((cat) => {
      const rightColumn = [];
      const leftColumn = [];
      // طبقة حماية: استبعاد أي سؤال بصري صورته غير موجودة أو غير موثّقة قبل بدء الجولة
      const playableQuestions = getPlayableCategoryQuestions(cat);
      const isWhoAmIOrAll600 = isAll600OrWhoAmICategory(cat, playableQuestions);

      if (isWhoAmIOrAll600) {
        // فئات «من أنا؟» أو الفئات ذات الـ 600 نقطة فقط: سحب 6 أسئلة عشوائية غير مكررة وعرض جميع البطاقات الست بقيمة 600 نقطة
        const selection = pickUniqueVisualTier(playableQuestions, 6);
        totalRecycledCount += selection.recycledCount;

        for (let i = 0; i < 6; i++) {
          const item = selection.picked[i] || null;
          const qObj = item ? cloneQuestion(item.question) : null;
          if (qObj) qObj.points = 600;
          const isRecycled = Boolean(item && item.recycled);
          const slot = {
            points: 600,
            question: qObj,
            played: !qObj,
            previouslyPlayed: isRecycled,
            recycled: isRecycled,
            winnerTeam: null,
            isDailyDouble: false,
            hiddenTwist: null
          };
          if (i % 2 === 0) {
            rightColumn.push(slot);
          } else {
            leftColumn.push(slot);
          }
        }
      } else {
        POINT_TIERS.forEach((tier) => {
          const tierQuestions = playableQuestions.filter((q) => Number(q.points) === tier);
          const selection = pickUniqueVisualTier(tierQuestions, 2);
          totalRecycledCount += selection.recycledCount;

          for (let col = 0; col < 2; col++) {
            const item = selection.picked[col] || null;
            const qObj = item ? cloneQuestion(item.question) : null;
            const isRecycled = Boolean(item && item.recycled);
            const slot = {
              points: tier,
              question: qObj,
              played: !qObj,
              previouslyPlayed: isRecycled,
              recycled: isRecycled,
              winnerTeam: null,
              isDailyDouble: false,
              hiddenTwist: null
            };
            if (col === 0) {
              rightColumn.push(slot);
            } else {
              leftColumn.push(slot);
            }
          }
        });
      }

      return {
        category: cat,
        rightColumn,
        leftColumn
      };
    });

    // توزيع المربعات الذهبية المخفية (Hidden Daily Double) سراً على فئات 400/600 (حد أقصى مربع واحد لكل فئة وتجنب mgk-* قدر الإمكان)
    const ddTarget = Math.min(2, Math.max(0, Number(state.matchSettings.dailyDoubleCount) || 0));
    if (ddTarget > 0 && state.boardCategories.length > 0) {
      const nonCharadesCatIdxs = [];
      const charadesCatIdxs = [];
      state.boardCategories.forEach((bc, idx) => {
        const eligible = [...bc.rightColumn, ...bc.leftColumn].some(
          (s) => !s.played && s.question && (Number(s.points) === 400 || Number(s.points) === 600)
        );
        if (!eligible) return;
        const isMgk =
          String(bc.category.id || "").startsWith("mgk-") ||
          resolveCategoryGroup(bc.category) === "charades";
        if (isMgk) charadesCatIdxs.push(idx);
        else nonCharadesCatIdxs.push(idx);
      });

      const orderedCatPool = [...shuffleArray(nonCharadesCatIdxs), ...shuffleArray(charadesCatIdxs)];
      let placed = 0;
      for (const catIdx of orderedCatPool) {
        if (placed >= ddTarget) break;
        const bc = state.boardCategories[catIdx];
        const slots = [...bc.rightColumn, ...bc.leftColumn].filter(
          (s) => !s.played && s.question && (Number(s.points) === 400 || Number(s.points) === 600)
        );
        if (slots.length > 0) {
          const chosen = slots[Math.floor(Math.random() * slots.length)];
          chosen.isDailyDouble = true;
          placed++;
        }
      }
    }

    // توزيع الفخاخ الخفية على اللوحة (Hidden Board Twists — Phase H3):
    // خانتان سريتان غير ملعوبتين وغير isDailyDouble (يفضّل من فئتين مختلفتين وغير charades)
    if (state.matchSettings.hiddenTwistsEnabled === true && state.boardCategories.length > 0) {
      const twistNonCharadesCats = [];
      const twistCharadesCats = [];
      state.boardCategories.forEach((bc, idx) => {
        const eligibleSlots = [...bc.rightColumn, ...bc.leftColumn].filter(
          (s) => !s.played && s.question && !s.isDailyDouble && !s.hiddenTwist
        );
        if (eligibleSlots.length === 0) return;
        const isMgk =
          String(bc.category.id || "").startsWith("mgk-") ||
          resolveCategoryGroup(bc.category) === "charades";
        if (isMgk) twistCharadesCats.push(idx);
        else twistNonCharadesCats.push(idx);
      });

      const twistCatOrder = [
        ...shuffleArray(twistNonCharadesCats),
        ...shuffleArray(twistCharadesCats)
      ];
      const twistsToPlace =
        state.teams.length >= 2 ? ["blitz-trap", "call-out"] : ["blitz-trap"];
      const usedTwistCatIdxs = new Set();

      const pickEligibleSlotInCat = (catIdx) => {
        const bc = state.boardCategories[catIdx];
        if (!bc) return null;
        const slots = [...bc.rightColumn, ...bc.leftColumn].filter(
          (s) => !s.played && s.question && !s.isDailyDouble && !s.hiddenTwist
        );
        if (slots.length === 0) return null;
        return slots[Math.floor(Math.random() * slots.length)];
      };

      for (const twistType of twistsToPlace) {
        let placedSlot = null;
        for (const catIdx of twistCatOrder) {
          if (usedTwistCatIdxs.has(catIdx)) continue;
          const candidate = pickEligibleSlotInCat(catIdx);
          if (candidate) {
            placedSlot = candidate;
            usedTwistCatIdxs.add(catIdx);
            break;
          }
        }
        if (!placedSlot) {
          for (const catIdx of twistCatOrder) {
            const candidate = pickEligibleSlotInCat(catIdx);
            if (candidate) {
              placedSlot = candidate;
              break;
            }
          }
        }
        if (placedSlot) {
          placedSlot.hiddenTwist = twistType;
        }
      }
    }

    return { totalRecycledCount };
  }

  function startNewGame(options = null) {
    const reqCount =
      options && Number.isInteger(options.requiredCategories) && options.requiredCategories > 0
        ? options.requiredCategories
        : getTargetCategoriesCount();
    if (state.selectedCategoryIds.length !== reqCount) return;

    clearSeenJeemSetupDraft();

    if (!options || !options.keepTournamentMatch) {
      state.activeTournamentMatch = null;
    }

    clearClosingRevealTimer();
    stopFinalRoundTimer();
    closeRefereePopover();
    hideVisibilityResumeBanner(true);
    state._pendingTurnHighlightTeamIdx = null;

    const preservedTeams =
      options && Array.isArray(options.preserveTeams) && options.preserveTeams.length >= 2
        ? options.preserveTeams
        : null;
    const teamNames = preservedTeams
      ? preservedTeams.map((t, idx) => String((t && t.name) || `الفريق ${idx + 1}`).trim() || `الفريق ${idx + 1}`)
      : getSetupTeamNames();
    const teamColors = preservedTeams
      ? preservedTeams.map((t, idx) => (t && t.color) || TEAM_COLOR_PALETTE[idx % TEAM_COLOR_PALETTE.length])
      : getSetupTeamColors();

    const baseSettings =
      options && options.preserveMatchSettings && typeof options.preserveMatchSettings === "object"
        ? options.preserveMatchSettings
        : state.setupSettings;

    state.matchId = archiveStore ? archiveStore.generateMatchId("classic") : `classic_${Date.now()}`;
    state.matchSettings = matchStore.sanitizeSettings({
      ...baseSettings,
      teamCount: teamNames.length
    });
    if (preservedTeams) {
      state.setupSettings = matchStore.sanitizeSettings({
        ...state.setupSettings,
        ...state.matchSettings,
        teamCount: teamNames.length
      });
      teamColors.forEach((c, idx) => {
        state.teamColors[idx] = c;
      });
    }
    const initialDouble = state.matchSettings.doubleEnabled ? state.matchSettings.doubleCount : 0;
    const initialSwap = state.matchSettings.swapEnabled ? state.matchSettings.swapCount : 0;

    state.teams = teamNames.map((name, idx) => ({
      id: `team-${idx}`,
      name,
      color: teamColors[idx] || TEAM_COLOR_PALETTE[idx % TEAM_COLOR_PALETTE.length],
      score: 0,
      powerups: { doubleLeft: initialDouble, swapLeft: initialSwap },
      lifelines: { double: initialDouble === 0, twoAnswers: false, callFriend: false }
    }));
    state.activeTurn = 0;
    state.doubleArmed = false;
    state.lastRenderedScores = state.teams.map(() => 0);
    state.momentum = {
      streaks: state.teams.map(() => 0),
      maxDeficits: state.teams.map(() => 0)
    };
    if (state.momentumUndoById) state.momentumUndoById.clear();
    state.answeredThisRound = 0;
    state.matchEvents = [];
    if (typeof window.trackEvent === "function") {
      window.trackEvent("game_start", {
        game_name: "التحدي الثقافي",
        players_count: state.teams.length
      });
    }
    state.refereeAdjustments = [];
    state.finalRound = null;
    state.dualScreen.closingPreviewQuestion = null;
    matchStore.clearUndoStack();

    const { totalRecycledCount } = buildRoundBoard();

    stopVictoryConfetti();
    closeModal(dom.winnerModal);
    closeModal(dom.questionModal);
    closeModal(dom.finalRoundModal);

    dom.setupScreen.classList.remove("active");
    dom.setupScreen.setAttribute("aria-hidden", "true");
    dom.gameScreen.classList.add("active");
    dom.gameScreen.setAttribute("aria-hidden", "false");

    renderScoreboard();
    renderGameBoard();
    updateUndoButtonUI();
    persistActiveMatch();
    syncWakeLockForCurrentScreen();
    syncInGameModeClass();
    window.scrollTo({ top: 0, behavior: "smooth" });

    // التحميل المسبق لصور التحديات البصرية في الخلفية فور بدء المباراة
    imagePreloader.preloadBoardImages(state.boardCategories, 5);

    if (totalRecycledCount > 0 && !(options && options.suppressRecycleToast)) {
      const profileName = historyStore.getActiveProfile().name;
      showToast(
        `♻️ تم إعادة تدوير ${totalRecycledCount} سؤال من الأقدم لعباً لاستكمال اللوحة لمجموعة «${profileName}»`,
        "info"
      );
    }
  }

  async function startQuickReplayWithRandomCategories() {
    if (!state.categoryMetaLoaded && !isFullBankLoaded()) {
      await ensureCategoryMetaLoaded().catch(() => {});
    }
    const eligibleAll = (state.allCategories || []).filter(
      (cat) => cat && cat._isVirtualAggregate !== true && isCategoryPlayableInSetup(cat)
    );
    if (eligibleAll.length === 0) {
      showToast("لا توجد فئات متاحة حالياً لبدء جولة جديدة.", "warning");
      return;
    }

    const prevRoundCount =
      Array.isArray(state.boardCategories) && ALLOWED_REQUIRED_CATEGORIES.includes(state.boardCategories.length)
        ? state.boardCategories.length
        : getTargetCategoriesCount();
    const targetCount = Math.min(prevRoundCount, eligibleAll.length);
    const prevCatIds = new Set(
      (state.boardCategories || [])
        .map((bc) => bc && bc.category && bc.category.id)
        .filter(Boolean)
    );
    if (prevCatIds.size === 0 && Array.isArray(state.selectedCategoryIds)) {
      state.selectedCategoryIds.forEach((id) => {
        if (id) prevCatIds.add(id);
      });
    }

    const picked = [];
    const pickedIds = new Set();
    const pushFromBucket = (list) => {
      for (const cat of shuffleArray(list)) {
        if (picked.length >= targetCount) break;
        if (!cat || !cat.id || pickedIds.has(cat.id)) continue;
        pickedIds.add(cat.id);
        picked.push(cat);
      }
    };

    // الأولوية 1: فئات لم تُلعب في الجولة المنتهية ولديها أسئلة غير ملعوبة في historyStore
    const freshOtherFull = eligibleAll.filter(
      (c) => !prevCatIds.has(c.id) && getCategoryNewCount(c) > 0 && hasFullBoardQuestions(c)
    );
    const freshOtherAny = eligibleAll.filter(
      (c) => !prevCatIds.has(c.id) && getCategoryNewCount(c) > 0
    );
    pushFromBucket(freshOtherFull);
    pushFromBucket(freshOtherAny);

    // الأولوية 2: فئات من الجولة المنتهية ما زالت تحتوي على أسئلة غير ملعوبة
    if (picked.length < targetCount) {
      pushFromBucket(eligibleAll.filter((c) => prevCatIds.has(c.id) && getCategoryNewCount(c) > 0));
    }

    // الأولوية 3: فئات لم تُلعب في الجولة المنتهية (حتى لو أُعيد تدويرها)
    if (picked.length < targetCount) {
      pushFromBucket(eligibleAll.filter((c) => !prevCatIds.has(c.id)));
    }

    // الأولوية 4: أي فئات متاحة لإكمال العدد
    if (picked.length < targetCount) {
      pushFromBucket(eligibleAll);
    }

    if (picked.length === 0) {
      showToast("تعذّر انتقاء فئات جديدة حالياً.", "warning");
      return;
    }

    const preserveTeams = (state.teams || []).map((t, idx) => ({
      name: t && t.name ? t.name : `الفريق ${idx + 1}`,
      color: (t && t.color) || TEAM_COLOR_PALETTE[idx % TEAM_COLOR_PALETTE.length]
    }));
    const preserveMatchSettings = matchStore.sanitizeSettings({
      ...(state.matchSettings || state.setupSettings || {}),
      teamCount: preserveTeams.length >= 2 ? preserveTeams.length : getConfiguredTeamCount()
    });

    const pickedCatIds = picked.map((c) => c.id);
    state.requiredCategories = ALLOWED_REQUIRED_CATEGORIES.includes(targetCount)
      ? targetCount
      : REQUIRED_CATEGORIES;
    state.selectedCategoryIds = pickedCatIds;

    triggerHaptic("tap");
    const replayBtn = dom.btnQuickReplayRandom;
    const prevReplayText = replayBtn ? replayBtn.textContent : "";
    if (replayBtn) {
      replayBtn.disabled = true;
      replayBtn.textContent = "⏳ جاري تجهيز الفئات...";
    }
    try {
      await ensureCategoriesQuestionsLoaded(pickedCatIds);
      flushScheduledRebuild();
      startNewGame({
        requiredCategories: picked.length,
        preserveTeams: preserveTeams.length >= 2 ? preserveTeams : null,
        preserveMatchSettings,
        suppressRecycleToast: true
      });
    } finally {
      if (replayBtn) {
        replayBtn.disabled = false;
        replayBtn.textContent = prevReplayText;
      }
    }

    const catNamesPreview = picked.map((c) => c.name).slice(0, 6).join(" • ");
    showToast(`⚡ جولة جديدة بـ ${picked.length} فئات عشوائية: ${catNamesPreview}`, "success");
  }

  function countRemainingPlayableQuestions() {
    let remaining = 0;
    state.boardCategories.forEach((bc) => {
      [...bc.rightColumn, ...bc.leftColumn].forEach((slot) => {
        if (!slot.played && slot.question) {
          remaining++;
        }
      });
    });
    return remaining;
  }

  function countTotalBoardSlots() {
    return state.boardCategories.length * 6;
  }

  function triggerScorePop(scoreEl) {
    if (!scoreEl) return;
    scoreEl.classList.remove("score-pop");
    void scoreEl.offsetWidth;
    scoreEl.classList.add("score-pop");
  }

  function toggleArmDoublePoints(teamIndex) {
    if (teamIndex !== state.activeTurn) return;
    if (dom.questionModal.classList.contains("open")) return;
    const team = state.teams[teamIndex];
    if (!team || !team.powerups || team.powerups.doubleLeft <= 0) return;

    state.doubleArmed = !state.doubleArmed;

    if (window.SeenJeemAudio && typeof window.SeenJeemAudio.playDoubleArm === "function") {
      window.SeenJeemAudio.playDoubleArm(state.doubleArmed);
    }
    triggerHaptic(state.doubleArmed ? "special" : "tap");

    renderScoreboard();
    updateUndoButtonUI();
    persistActiveMatch();

    if (state.doubleArmed) {
      if (window.TaaleelahGameFeel && typeof window.TaaleelahGameFeel.showStinger === "function") {
        window.TaaleelahGameFeel.showStinger({
          type: "double",
          title: "مضاعفة النقاط ×2",
          subtitle: "السؤال القادم بضعف القيمة",
          iconName: "zap"
        });
      }
      showToast(`⚡ مضاعفة 2x مفعّلة للسؤال القادم (${team.name}) — اختر سؤالاً الآن!`, "success");
    } else {
      showToast(`تم إلغاء تفعيل مضاعفة 2x للسؤال القادم`, "info");
    }
  }

  function isReducedMotionPreferred() {
    try {
      return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch (_err) {
      return false;
    }
  }

  function animateScoreCountUp(el, fromVal, toVal, durationMs = 380) {
    if (!el) return;
    const startVal = Number(fromVal) || 0;
    const endVal = Number(toVal) || 0;
    if (startVal === endVal || isReducedMotionPreferred()) {
      el.textContent = String(endVal);
      return;
    }
    const t0 = performance.now();
    const step = (now) => {
      if (!el.isConnected) return;
      const elapsed = now - t0;
      const p = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - p, 3);
      const cur = Math.round(startVal + (endVal - startVal) * eased);
      el.textContent = String(cur);
      if (p < 1) {
        requestAnimationFrame(step);
      } else {
        el.textContent = String(endVal);
      }
    };
    requestAnimationFrame(step);
  }

  function triggerTurnHighlightPulse(teamIdx, { showTurnToast = true } = {}) {
    if (!Number.isInteger(teamIdx) || teamIdx < 0 || teamIdx >= state.teams.length) return;
    const team = state.teams[teamIdx];
    if (!team) return;

    if (state._turnPulseTimeout) {
      clearTimeout(state._turnPulseTimeout);
      state._turnPulseTimeout = null;
    }
    if (dom.scoreboardTeamsGrid) {
      dom.scoreboardTeamsGrid.querySelectorAll(".score-team-card.turn-highlight-pulse").forEach((el) => {
        el.classList.remove("turn-highlight-pulse");
      });
    }
    const activeCard = document.getElementById(`scoreboard-team-${teamIdx + 1}`);
    if (activeCard) {
      void activeCard.offsetWidth;
      activeCard.classList.add("turn-highlight-pulse");
      state._turnPulseTimeout = setTimeout(() => {
        if (activeCard.isConnected) {
          activeCard.classList.remove("turn-highlight-pulse");
        }
        state._turnPulseTimeout = null;
      }, 1150);
    }

    if (showTurnToast) {
      showToast(`دور ${team.name} 🎯`, "info");
    }
  }

  function renderScoreboard() {
    if (dom.scoreboardTeamsGrid) {
      const reducedMotion = isReducedMotionPreferred();
      dom.scoreboardTeamsGrid.dataset.teamCount = String(state.teams.length);
      dom.scoreboardTeamsGrid.innerHTML = "";

      state.teams.forEach((team, idx) => {
        const isActive = state.activeTurn === idx;
        const isOnFire = Boolean(state.momentum && state.momentum.streaks && state.momentum.streaks[idx] >= 3);
        const prevScore = state.lastRenderedScores[idx];
        const delta = prevScore !== undefined ? team.score - prevScore : 0;
        const didChange = prevScore !== undefined && delta !== 0;
        const didGain = didChange && delta > 0;
        const didLose = didChange && delta < 0;
        state.lastRenderedScores[idx] = team.score;

        const card = document.createElement("div");
        card.id = `scoreboard-team-${idx + 1}`;
        card.className = `score-team-card team-${idx + 1}-card${isActive ? " active-turn" : ""}${isOnFire ? " is-on-fire" : ""}${didGain ? " score-flash-gain" : ""}${didLose ? " score-flash-loss" : ""}`;
        const teamColor = team.color || TEAM_COLOR_PALETTE[idx % TEAM_COLOR_PALETTE.length];
        if (teamColor) card.style.setProperty("--team-accent", teamColor);
        card.innerHTML = `
          <div class="score-team-top">
            <div class="score-team-identity">
              <span class="team-badge-dot team-${idx + 1}-dot" style="background:${escapeHtml(teamColor)};box-shadow:0 0 10px ${escapeHtml(teamColor)};"></span>
              <div class="score-team-identity-text">
                <h2 class="score-team-name" title="${escapeHtml(team.name)}">${escapeHtml(team.name)}</h2>
                ${isOnFire ? `<span class="team-fire-pill" title="وضع النار: +50 بونص ومكافأة +150 لمن يسرق منه">${uiIcon("flame")}<span>مشتعل • مكافأة 150</span></span>` : ""}
              </div>
            </div>
            <div class="score-team-top-actions">
              ${isActive ? `<span class="turn-pill">${uiIcon("target")}<span>الدور الآن</span></span>` : ""}
              <button
                type="button"
                class="team-mini-action-btn btn-set-turn-direct"
                data-set-turn="${idx}"
                title="تعيين الدور لهذا الفريق"
                aria-label="تعيين الدور لـ ${escapeHtml(team.name)}"
                ${isActive ? "hidden" : ""}
              >
                ${uiIcon("target")}
              </button>
              <button
                type="button"
                class="team-mini-action-btn btn-open-referee"
                data-ref-team="${idx}"
                title="تحكيم سريع: تعديل مخصّص للنقاط أو وسائل المساعدة"
                aria-label="تحكيم سريع لـ ${escapeHtml(team.name)}"
              >
                ${uiIcon("scale")}
              </button>
            </div>
          </div>

          <div class="score-team-bottom">
            <div class="score-value-row">
              <button
                type="button"
                class="score-adjust-btn minus"
                data-team="${idx}"
                data-delta="-100"
                title="خصم 100 نقطة"
                aria-label="خصم 100 نقطة لـ ${escapeHtml(team.name)}"
              >
                -100
              </button>
              <div class="score-number${didChange ? " score-pop" : ""}">${didChange && !reducedMotion ? prevScore : team.score}</div>
              <button
                type="button"
                class="score-adjust-btn plus"
                data-team="${idx}"
                data-delta="100"
                title="إضافة 100 نقطة"
                aria-label="إضافة 100 نقطة لـ ${escapeHtml(team.name)}"
              >
                +100
              </button>
            </div>

            <div class="lifelines-status-row" aria-label="وسائل المساعدة لـ ${escapeHtml(team.name)}"></div>
          </div>
        `;

        card.querySelectorAll(".score-adjust-btn").forEach((btn) => {
          btn.addEventListener("click", () => {
            adjustScore(Number(btn.dataset.team), Number(btn.dataset.delta));
          });
        });

        const turnBtn = card.querySelector(".btn-set-turn-direct");
        if (turnBtn) {
          turnBtn.addEventListener("click", () => setActiveTurnManually(idx));
        }

        const refBtn = card.querySelector(".btn-open-referee");
        if (refBtn) {
          refBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            openRefereePopover(idx, refBtn);
          });
        }

        const lifeRow = card.querySelector(".lifelines-status-row");
        renderTeamPowerupsChips(lifeRow, idx);

        dom.scoreboardTeamsGrid.appendChild(card);

        if (didChange) {
          const scoreNumEl = card.querySelector(".score-number");
          if (window.TaaleelahGameFeel && typeof window.TaaleelahGameFeel.animateScore === "function") {
            window.TaaleelahGameFeel.animateScore(scoreNumEl, prevScore, team.score, { cardEl: card });
            if (didLose && !reducedMotion) {
              const badge = document.createElement("span");
              badge.className = "score-delta-badge is-negative";
              badge.dir = "ltr";
              badge.setAttribute("aria-hidden", "true");
              badge.textContent = String(delta);
              card.appendChild(badge);
              setTimeout(() => {
                if (badge.isConnected) badge.remove();
              }, 950);
            }
          } else {
            animateScoreCountUp(scoreNumEl, prevScore, team.score, 380);

            const badge = document.createElement("span");
            badge.className = `score-delta-badge ${didGain ? "is-positive" : "is-negative"}`;
            badge.dir = "ltr";
            badge.setAttribute("aria-hidden", "true");
            badge.textContent = didGain ? `+${delta}` : String(delta);
            card.appendChild(badge);

            setTimeout(() => {
              if (badge.isConnected) badge.remove();
            }, 950);
          }

          setTimeout(() => {
            if (card.isConnected) {
              card.classList.remove("score-flash-gain", "score-flash-loss");
            }
          }, 950);
        }
      });
    }

    const remaining = countRemainingPlayableQuestions();
    const total = countTotalBoardSlots();
    if (dom.boardRemainingPill) {
      dom.boardRemainingPill.textContent = `متبقي ${remaining} / ${total}`;
    }
    if (state.refereePopoverTeamIdx !== null) {
      renderRefereePopover();
    }
  }

  function renderTeamPowerupsChips(container, teamIndex) {
    if (!container) return;
    const team = state.teams[teamIndex];
    if (!team) return;

    container.innerHTML = "";
    const isActiveTeam = teamIndex === state.activeTurn;
    const doubleLeft = team.powerups ? team.powerups.doubleLeft : 0;
    const swapLeft = team.powerups ? team.powerups.swapLeft : 0;
    const showDouble = state.matchSettings.doubleEnabled || doubleLeft > 0;
    const showSwap = state.matchSettings.swapEnabled || swapLeft > 0;

    if (showDouble) {
      if (isActiveTeam && doubleLeft > 0) {
        const doubleBtn = document.createElement("button");
        doubleBtn.type = "button";
        doubleBtn.className = `powerup-board-chip is-interactive${state.doubleArmed ? " is-armed" : ""}`;
        doubleBtn.setAttribute("aria-pressed", String(state.doubleArmed));
        doubleBtn.title = state.doubleArmed
          ? "مضاعفة النقاط (2x) مفعّلة للسؤال القادم — اضغط لإلغاء التفعيل قبل اختيار السؤال"
          : `تفعيل مضاعفة النقاط (2x) للسؤال القادم (الرصيد: ${doubleLeft})`;
        doubleBtn.innerHTML = state.doubleArmed
          ? `${uiIcon("zap")}<span>2x مُفعّلة للسؤال القادم</span>`
          : `${uiIcon("zap")}<span>2x</span><span class="powerup-count-badge">${doubleLeft}</span>`;
        doubleBtn.addEventListener("click", () => toggleArmDoublePoints(teamIndex));
        container.appendChild(doubleBtn);
      } else {
        const doubleSpan = document.createElement("span");
        doubleSpan.className = `powerup-board-chip${
          doubleLeft <= 0 ? " is-depleted" : " is-inactive-team"
        }`;
        doubleSpan.title =
          doubleLeft <= 0
            ? "نفد رصيد مضاعفة النقاط (2x)"
            : `رصيد مضاعفة النقاط (2x): ${doubleLeft} — يُفعّل عند دور الفريق`;
        doubleSpan.innerHTML =
          doubleLeft <= 0
            ? `${uiIcon("zap")}<span>2x</span><span>(0)</span>`
            : `${uiIcon("zap")}<span>2x</span><span class="powerup-count-badge">${doubleLeft}</span>`;
        container.appendChild(doubleSpan);
      }
    }

    if (showSwap) {
      const swapSpan = document.createElement("span");
      swapSpan.className = `powerup-board-chip${
        swapLeft <= 0 ? " is-depleted" : isActiveTeam ? "" : " is-inactive-team"
      }`;
      swapSpan.title =
        swapLeft <= 0
          ? "نفد رصيد تبديل السؤال"
          : `رصيد تبديل السؤال: ${swapLeft} (يُستخدم من داخل شاشة السؤال)`;
      swapSpan.innerHTML =
        swapLeft <= 0
          ? `${uiIcon("refresh-cw")}<span>تبديل</span><span>(0)</span>`
          : `${uiIcon("refresh-cw")}<span>تبديل</span><span class="powerup-count-badge">${swapLeft}</span>`;
      container.appendChild(swapSpan);
    }
  }

  function renderGameBoard() {
    dom.gameBoardGrid.innerHTML = "";
    const boardCatCount = String(state.boardCategories.length || 6);
    dom.gameBoardGrid.dataset.catCount = boardCatCount;
    if (dom.gameBoardGrid.parentElement) {
      dom.gameBoardGrid.parentElement.dataset.catCount = boardCatCount;
    }

    state.boardCategories.forEach((bc, catIdx) => {
      const cat = bc.category;
      const allSlots = [...bc.rightColumn, ...bc.leftColumn];
      const remainingInCat = allSlots.filter((s) => !s.played && s.question).length;

      const card = document.createElement("article");
      card.className = "board-cat-card";
      card.style.setProperty("--cat-color", getCategoryAccentColor(cat));

      const headerEl = document.createElement("div");
      headerEl.className = "board-cat-header";
      headerEl.innerHTML = `
        <div class="board-cat-header-content">
          <div class="board-cat-icon-badge" aria-hidden="true">${getCategorySvgIcon(cat)}</div>
          <h3 class="board-cat-title" title="${escapeHtml(cat.name)}">${escapeHtml(cat.name)}</h3>
          <span class="board-cat-progress">${remainingInCat} / 6</span>
        </div>
      `;
      if (window.SeenJeemCategoryBrowser && typeof window.SeenJeemCategoryBrowser.attachCoverImage === "function") {
        window.SeenJeemCategoryBrowser.attachCoverImage(
          headerEl,
          window.SeenJeemCategoryBrowser.getCategoryCoverSources(cat),
          { alt: cat.name }
        );
      }

      const tilesGrid = document.createElement("div");
      tilesGrid.className = "board-tiles-grid";
      const rowsCount = Math.max(bc.rightColumn.length, bc.leftColumn.length);
      for (let rowIdx = 0; rowIdx < rowsCount; rowIdx++) {
        if (bc.rightColumn[rowIdx]) {
          tilesGrid.appendChild(createPointButton(catIdx, "rightColumn", rowIdx, bc.rightColumn[rowIdx]));
        }
        if (bc.leftColumn[rowIdx]) {
          tilesGrid.appendChild(createPointButton(catIdx, "leftColumn", rowIdx, bc.leftColumn[rowIdx]));
        }
      }

      card.appendChild(headerEl);
      card.appendChild(tilesGrid);

      dom.gameBoardGrid.appendChild(card);
    });
  }

  function createPointButton(catIdx, colKey, slotIdx, slot) {
    const btn = document.createElement("button");
    btn.type = "button";
    const winnerClass =
      slot.played && Number.isInteger(slot.winnerTeam) && slot.winnerTeam >= 0 && slot.winnerTeam < 6
        ? ` won-team-${slot.winnerTeam}`
        : "";
    const recycledClass = !slot.played && slot.recycled ? " recycled-slot" : "";
    btn.className = `q-point-btn pts-${slot.points}${slot.played ? " played" : ""}${winnerClass}${recycledClass}`;
    btn.innerHTML = slot.played
      ? `<span class="tile-played-check" aria-hidden="true">${uiIcon("check")}</span><span>${slot.points}</span>`
      : `<span>${slot.points}</span>`;
    btn.disabled = slot.played || !slot.question;

    if (slot.played) {
      if (Number.isInteger(slot.winnerTeam) && state.teams[slot.winnerTeam]) {
        btn.title = `فاز بها: ${state.teams[slot.winnerTeam].name}`;
      } else if (!slot.question) {
        btn.title = "لا يتوفر سؤال في هذا المستوى";
      } else {
        btn.title = "تم لعب هذا السؤال";
      }
    } else {
      btn.title = slot.recycled
        ? `فتح سؤال بقيمة ${slot.points} نقطة (مُعاد تدويره من الأقدم لعباً)`
        : `فتح سؤال بقيمة ${slot.points} نقطة`;
      btn.addEventListener("click", () => openQuestionModal(catIdx, colKey, slotIdx));
    }

    return btn;
  }

  function adjustScore(teamIndex, delta, isCustom = false) {
    const team = state.teams[teamIndex];
    const cleanDelta = Math.round(Number(delta));
    if (!team || !Number.isFinite(cleanDelta) || cleanDelta === 0) return;
    const nextScore = Math.max(0, team.score + cleanDelta);
    const actualDelta = nextScore - team.score;
    if (actualDelta === 0) {
      showToast(`رصيد ${team.name} بالفعل 0 نقطة`, "info");
      return;
    }

    matchStore.pushUndoSnapshot(
      {
        actionType: "manual-score",
        label: `تحكيم: ${actualDelta > 0 ? "+" : ""}${actualDelta} نقطة (${team.name})`,
        teams: cloneTeamsState(),
        activeTurn: state.activeTurn,
        doubleArmed: state.doubleArmed,
        answeredThisRound: state.answeredThisRound,
        matchEvents: cloneMatchEvents(),
        refereeAdjustments: cloneRefereeAdjustments(),
        cellState: null,
        questionHistorySnapshot: null
      },
      state.matchSettings
    );

    team.score = nextScore;
    state.refereeAdjustments.push({
      id: `ref_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      teamId: team.id || `team-${teamIndex}`,
      teamName: team.name,
      type: "score",
      delta: actualDelta,
      detail: isCustom ? "تعديل تحكيمي مخصّص" : "تعديل تحكيمي سريع",
      timestamp: Date.now()
    });

    renderScoreboard();
    updateUndoButtonUI();
    persistActiveMatch();
    if (window.SeenJeemAudio) {
      window.SeenJeemAudio.playTileOpen();
    }
    showToast(
      `⚖️ تحكيم: ${actualDelta > 0 ? `+${actualDelta}` : actualDelta} نقطة لـ ${team.name} (الرصيد: ${team.score})`,
      "info"
    );
  }

  function setActiveTurnManually(targetTeamIdx) {
    if (!Number.isInteger(targetTeamIdx) || targetTeamIdx < 0 || targetTeamIdx >= state.teams.length) {
      return;
    }
    if (targetTeamIdx === state.activeTurn) return;

    const targetTeam = state.teams[targetTeamIdx];
    matchStore.pushUndoSnapshot(
      {
        actionType: "switch-turn",
        label: `تعيين الدور لـ ${targetTeam.name}`,
        teams: cloneTeamsState(),
        activeTurn: state.activeTurn,
        doubleArmed: state.doubleArmed,
        answeredThisRound: state.answeredThisRound,
        matchEvents: cloneMatchEvents(),
        refereeAdjustments: cloneRefereeAdjustments(),
        cellState: null,
        questionHistorySnapshot: null
      },
      state.matchSettings
    );

    state.doubleArmed = false;
    state.activeTurn = targetTeamIdx;
    renderScoreboard();
    updateUndoButtonUI();
    persistActiveMatch();
    if (window.SeenJeemAudio) {
      window.SeenJeemAudio.playTileOpen();
    }
    showToast(`🎯 تم تعيين الدور لـ ${targetTeam.name}`, "info");
  }

  function adjustTeamPowerup(teamIndex, key, delta) {
    const team = state.teams[teamIndex];
    if (!team || !team.powerups) return;
    const prop = key === "swap" ? "swapLeft" : "doubleLeft";
    const labelAr = key === "swap" ? "تبديل السؤال" : "مضاعفة 2x";
    const curVal = Number(team.powerups[prop]) || 0;
    const nextVal = Math.max(0, Math.min(3, curVal + delta));
    if (nextVal === curVal) return;

    matchStore.pushUndoSnapshot(
      {
        actionType: "referee-powerup",
        label: `تعديل رصيد ${labelAr} (${team.name})`,
        teams: cloneTeamsState(),
        activeTurn: state.activeTurn,
        doubleArmed: state.doubleArmed,
        answeredThisRound: state.answeredThisRound,
        matchEvents: cloneMatchEvents(),
        refereeAdjustments: cloneRefereeAdjustments(),
        cellState: null,
        questionHistorySnapshot: null
      },
      state.matchSettings
    );

    team.powerups[prop] = nextVal;
    if (prop === "doubleLeft") {
      team.lifelines.double = nextVal === 0;
      if (nextVal === 0 && state.activeTurn === teamIndex) {
        state.doubleArmed = false;
      }
    }
    state.refereeAdjustments.push({
      id: `ref_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      teamId: team.id || `team-${teamIndex}`,
      teamName: team.name,
      type: "powerup",
      delta: nextVal - curVal,
      detail: labelAr,
      timestamp: Date.now()
    });

    renderScoreboard();
    updateUndoButtonUI();
    persistActiveMatch();
    showToast(`⚖️ ${team.name}: أصبح رصيد ${labelAr} = ${nextVal}`, "info");
  }

  function renderRefereePopover() {
    if (!dom.refereePopover || state.refereePopoverTeamIdx === null) return;
    const team = state.teams[state.refereePopoverTeamIdx];
    if (!team) {
      closeRefereePopover();
      return;
    }
    if (dom.refereeTeamTitle) {
      dom.refereeTeamTitle.textContent = `⚖️ تحكيم: ${team.name} (${team.score} نقطة)`;
    }
    if (dom.refDoubleVal) {
      dom.refDoubleVal.textContent = String(team.powerups ? team.powerups.doubleLeft : 0);
    }
    if (dom.refSwapVal) {
      dom.refSwapVal.textContent = String(team.powerups ? team.powerups.swapLeft : 0);
    }
    if (dom.btnRefSetTurn) {
      const alreadyTurn = state.activeTurn === state.refereePopoverTeamIdx;
      dom.btnRefSetTurn.disabled = alreadyTurn;
      dom.btnRefSetTurn.textContent = alreadyTurn
        ? "✓ هذا الفريق هو صاحب الدور حالياً"
        : "🎯 تعيين الدور لهذا الفريق الآن";
    }
  }

  function openRefereePopover(teamIdx) {
    if (!dom.refereePopover || !state.teams[teamIdx]) return;
    if (state.refereePopoverTeamIdx === teamIdx && !dom.refereePopover.hidden) {
      closeRefereePopover();
      return;
    }
    state.refereePopoverTeamIdx = teamIdx;
    if (dom.refereeCustomDeltaInput) dom.refereeCustomDeltaInput.value = "";
    renderRefereePopover();
    dom.refereePopover.hidden = false;
  }

  function closeRefereePopover() {
    state.refereePopoverTeamIdx = null;
    if (dom.refereePopover) dom.refereePopover.hidden = true;
  }

  function switchTurnManually() {
    const nextIdx = (state.activeTurn + 1) % state.teams.length;
    setActiveTurnManually(nextIdx);
  }

  /* =========================================================
     عارض تكبير الصور التفاعلي (Image Lightbox)
     ========================================================= */
  function openLightbox(items, startIndex = 0) {
    if (!Array.isArray(items) || items.length === 0) return;
    state.lightbox.items = items;
    state.lightbox.index = Math.max(0, Math.min(startIndex, items.length - 1));
    renderLightbox();
    dom.imageLightbox.classList.add("open");
    dom.imageLightbox.setAttribute("aria-hidden", "false");
  }

  function closeLightbox() {
    dom.imageLightbox.classList.remove("open");
    dom.imageLightbox.setAttribute("aria-hidden", "true");
    dom.lightboxImg.removeAttribute("src");
    state.lightbox.items = [];
    state.lightbox.index = 0;
  }

  function stepLightbox(delta) {
    const len = state.lightbox.items.length;
    if (len <= 1) return;
    state.lightbox.index = (state.lightbox.index + delta + len) % len;
    renderLightbox();
  }

  function renderLightbox() {
    const item = state.lightbox.items[state.lightbox.index];
    if (!item) return;
    dom.lightboxImg.src = item.src;
    if (item.caption) {
      dom.lightboxCaption.textContent =
        state.lightbox.items.length > 1
          ? `${item.caption} (${state.lightbox.index + 1} / ${state.lightbox.items.length})`
          : item.caption;
      dom.lightboxCaption.hidden = false;
    } else {
      dom.lightboxCaption.hidden = true;
    }
    const showNav = state.lightbox.items.length > 1;
    dom.btnLightboxPrev.hidden = !showNav;
    dom.btnLightboxNext.hidden = !showNav;
  }

  /* =========================================================
     نافذة السؤال والصور والمؤقت ووسائل المساعدة
     ========================================================= */
  function normalizeAssetPath(rawPath) {
    return imagePreloader.normalizeUrl(rawPath);
  }

  /**
   * تحميل صورة السؤال المفردة مع عرض Skeleton/Spinner متناسق وحالة بديلة مع زر إعادة المحاولة عند الفشل
   */
  function loadQuestionStageImage(src, { retryAttempt = 0, loadingLabel = "جاري تحميل الصورة...", isMemory = false, onLoaded = null, onError = null } = {}) {
    const cleanSrc = normalizeAssetPath(src);
    const reqId = ++state.questionImageRequestId;

    dom.modalQuestionImage.onload = null;
    dom.modalQuestionImage.onerror = null;
    // حماية منع التسريب + تحميل فوري + no-referrer لتجاوز حظر الروابط الخارجية
    dom.modalQuestionImage.alt = "صورة السؤال";
    dom.modalQuestionImage.removeAttribute("title");
    dom.modalQuestionImage.referrerPolicy = "no-referrer";
    dom.modalQuestionImage.setAttribute("referrerpolicy", "no-referrer");
    dom.modalQuestionImage.loading = "eager";
    dom.modalQuestionImage.decoding = "async";

    if (!cleanSrc) {
      dom.modalQuestionImage.removeAttribute("src");
      dom.visualImageStage.classList.remove("is-loading", "has-error");
      if (dom.visualImageSkeleton) dom.visualImageSkeleton.hidden = true;
      if (dom.visualImageError) dom.visualImageError.hidden = true;
      dom.modalQuestionImageWrap.hidden = true;
      return;
    }

    dom.modalQuestionImageWrap.hidden = false;
    if (dom.visualImageError) dom.visualImageError.hidden = true;
    if (dom.btnSkipBrokenMemory) dom.btnSkipBrokenMemory.hidden = !isMemory;

    // إذا كانت الصورة جاهزة بالفعل في كاش التحميل المسبق ولم تكن محاولة إعادة قسرية
    if (retryAttempt === 0 && imagePreloader.isCached(cleanSrc)) {
      dom.visualImageStage.classList.remove("is-loading", "has-error");
      if (dom.visualImageSkeleton) dom.visualImageSkeleton.hidden = true;
      dom.modalQuestionImage.src = cleanSrc;
      if (typeof onLoaded === "function") onLoaded();
      return;
    }

    dom.visualImageStage.classList.add("is-loading");
    dom.visualImageStage.classList.remove("has-error");
    if (dom.visualLoadingLabel) {
      dom.visualLoadingLabel.textContent = loadingLabel;
    }
    if (dom.visualImageSkeleton) {
      dom.visualImageSkeleton.hidden = false;
    }
    dom.singleImageZoomHint.hidden = true;

    imagePreloader
      .preloadOne(cleanSrc, { retryAttempt })
      .then((loadedImg) => {
        if (reqId !== state.questionImageRequestId) return;
        dom.visualImageStage.classList.remove("is-loading", "has-error");
        if (dom.visualImageSkeleton) dom.visualImageSkeleton.hidden = true;
        if (dom.visualImageError) dom.visualImageError.hidden = true;
        dom.modalQuestionImage.src = loadedImg.src || cleanSrc;
        if (typeof onLoaded === "function") onLoaded();
      })
      .catch(() => {
        if (reqId !== state.questionImageRequestId) return;
        if (window.AlMaidanSmartImage) window.AlMaidanSmartImage.logBrokenImage(cleanSrc, "QuestionStage");
        dom.modalQuestionImage.removeAttribute("src");
        dom.visualImageStage.classList.remove("is-loading");
        dom.visualImageStage.classList.add("has-error");
        if (dom.visualImageSkeleton) dom.visualImageSkeleton.hidden = true;
        if (dom.visualImageError) dom.visualImageError.hidden = false;
        dom.singleImageZoomHint.hidden = true;
        if (typeof onError === "function") onError();
      });
  }

  /**
   * تحميل صورة الإجابة الاختيارية مع Skeleton وزر إعادة المحاولة
   */
  function loadAnswerStageImage(src, retryAttempt = 0) {
    const cleanSrc = normalizeAssetPath(src);
    state.currentAnswerImgSrc = cleanSrc;
    const reqId = ++state.answerImageRequestId;

    dom.modalAnswerImage.onload = null;
    dom.modalAnswerImage.onerror = null;
    dom.modalAnswerImage.referrerPolicy = "no-referrer";
    dom.modalAnswerImage.setAttribute("referrerpolicy", "no-referrer");
    dom.modalAnswerImage.loading = "eager";
    dom.modalAnswerImage.decoding = "async";

    if (!cleanSrc) {
      dom.modalAnswerImage.removeAttribute("src");
      if (dom.answerImageStage) dom.answerImageStage.classList.remove("is-loading", "has-error");
      if (dom.answerImageSkeleton) dom.answerImageSkeleton.hidden = true;
      if (dom.answerImageError) dom.answerImageError.hidden = true;
      dom.modalAnswerImageWrap.hidden = true;
      return;
    }

    dom.modalAnswerImageWrap.hidden = false;
    if (dom.answerImageError) dom.answerImageError.hidden = true;

    if (retryAttempt === 0 && imagePreloader.isCached(cleanSrc)) {
      if (dom.answerImageStage) {
        dom.answerImageStage.classList.remove("is-loading", "has-error");
        dom.answerImageStage.classList.add("is-zoomable");
      }
      if (dom.answerImageSkeleton) dom.answerImageSkeleton.hidden = true;
      if (dom.answerImageZoomHint) dom.answerImageZoomHint.hidden = false;
      dom.modalAnswerImage.src = cleanSrc;
      return;
    }

    if (dom.answerImageStage) {
      dom.answerImageStage.classList.add("is-loading");
      dom.answerImageStage.classList.remove("has-error", "is-zoomable");
    }
    if (dom.answerImageSkeleton) dom.answerImageSkeleton.hidden = false;
    if (dom.answerImageZoomHint) dom.answerImageZoomHint.hidden = true;

    imagePreloader
      .preloadOne(cleanSrc, { retryAttempt })
      .then((loadedImg) => {
        if (reqId !== state.answerImageRequestId) return;
        if (dom.answerImageStage) {
          dom.answerImageStage.classList.remove("is-loading", "has-error");
          dom.answerImageStage.classList.add("is-zoomable");
        }
        if (dom.answerImageSkeleton) dom.answerImageSkeleton.hidden = true;
        if (dom.answerImageError) dom.answerImageError.hidden = true;
        if (dom.answerImageZoomHint) dom.answerImageZoomHint.hidden = false;
        dom.modalAnswerImage.src = loadedImg.src || cleanSrc;
      })
      .catch(() => {
        if (reqId !== state.answerImageRequestId) return;
        if (window.AlMaidanSmartImage) window.AlMaidanSmartImage.logBrokenImage(cleanSrc, "AnswerStage");
        dom.modalAnswerImage.removeAttribute("src");
        if (dom.answerImageStage) {
          dom.answerImageStage.classList.remove("is-loading", "is-zoomable");
          dom.answerImageStage.classList.add("has-error");
        }
        if (dom.answerImageSkeleton) dom.answerImageSkeleton.hidden = true;
        if (dom.answerImageError) dom.answerImageError.hidden = false;
        if (dom.answerImageZoomHint) dom.answerImageZoomHint.hidden = true;
      });
  }

  function stopMemoryInterval() {
    if (state.memoryInterval) {
      clearInterval(state.memoryInterval);
      state.memoryInterval = null;
    }
  }

  function isMemoryLockedPhase() {
    return (
      state.memoryPhase === "ready" ||
      state.memoryPhase === "loading" ||
      state.memoryPhase === "viewing"
    );
  }

  function isCharadesQuestion(category, question) {
    const qCatId =
      question && typeof question.categoryId === "string"
        ? question.categoryId.trim().toLowerCase()
        : "";
    const catId =
      category && typeof category.id === "string"
        ? category.id.trim().toLowerCase()
        : "";
    if (qCatId.startsWith("mgk-") || catId.startsWith("mgk-")) return true;
    if (category && resolveCategoryGroup(category) === "charades") return true;
    return false;
  }

  function getDefaultCharadesSeconds(points) {
    const pts = Number(points) || 200;
    if (pts >= 600) return 120;
    if (pts >= 400) return 90;
    return 60;
  }

  function formatWordCountFallback(answerText) {
    const words = String(answerText || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;
    if (words <= 1) return "كلمة واحدة";
    if (words === 2) return "كلمتان";
    if (words <= 10) return `${words} كلمات`;
    return `${words} كلمة`;
  }

  /**
   * تحليل ذكي لنص سؤال «من غير كلام»:
   * استخراج الجزء الذي يسبق | فقط (التصنيف الفرعي + عدد الكلمات) وإخفاء جملة التعليمات الطويلة بعد |
   */
  function parseCharadesHeader(rawQuestion, answerText, categoryName) {
    const raw = typeof rawQuestion === "string" ? rawQuestion.trim() : "";
    const beforePipe = raw.includes("|") ? raw.split("|")[0].trim() : raw;

    if (!beforePipe) {
      return {
        eyebrow: categoryName || "من غير كلام",
        topic: categoryName || "تحدي التمثيل الصامت",
        wordCount: formatWordCountFallback(answerText)
      };
    }

    let coreText = beforePipe;
    let wordCount = "";

    const parenMatch = beforePipe.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
    if (parenMatch) {
      coreText = parenMatch[1].trim();
      wordCount = parenMatch[2].trim();
    }

    let eyebrow = "من غير كلام — تحدي التمثيل الصامت";
    let topic = coreText;

    const dashMatch = coreText.match(/^([^\w\u0600-\u06FF]*من غير كلام)\s*[—–\-:]\s*(.+)$/);
    if (dashMatch) {
      eyebrow = dashMatch[1].replace(/[\p{Extended_Pictographic}\u2600-\u27BF\uFE0F]/gu, "").trim() || "من غير كلام";
      topic = dashMatch[2].trim();
    } else if (!topic) {
      topic = beforePipe;
    }

    if (!wordCount) {
      wordCount = formatWordCountFallback(answerText);
    }

    return {
      eyebrow,
      topic: topic || categoryName || "تمثيل صامت",
      wordCount
    };
  }

  function showCharadesSecret() {
    if (
      !state.currentQ ||
      !state.currentQ.isCharades ||
      state.currentQ.revealed ||
      state.currentQ.phase === "steal-active"
    ) {
      return;
    }

    state.charadesHoldActive = true;
    const q = state.currentQ.question;
    if (dom.charadesSecretAnswer) {
      dom.charadesSecretAnswer.textContent = q.answer || "";
    }
    const exp = typeof q.explanation === "string" ? q.explanation.trim() : "";
    if (dom.charadesSecretExplanation) {
      if (exp) {
        dom.charadesSecretExplanation.textContent = `🎬 فكرة التمثيل: ${exp}`;
        dom.charadesSecretExplanation.hidden = false;
      } else {
        dom.charadesSecretExplanation.textContent = "";
        dom.charadesSecretExplanation.hidden = true;
      }
    }

    if (dom.charadesDecoyCard) dom.charadesDecoyCard.hidden = true;
    if (dom.charadesSecretCard) dom.charadesSecretCard.hidden = false;
    if (dom.btnHoldRevealSecret) dom.btnHoldRevealSecret.classList.add("is-holding");
    if (dom.btnHoldRevealLabel) {
      dom.btnHoldRevealLabel.textContent = "الكلمة ظاهرة للممثّل — ارفع الإصبع للإخفاء فوراً";
    }
  }

  function hideCharadesSecret() {
    state.charadesHoldActive = false;
    if (dom.charadesSecretCard) dom.charadesSecretCard.hidden = true;
    if (dom.charadesSecretAnswer) dom.charadesSecretAnswer.textContent = "";
    if (dom.charadesSecretExplanation) {
      dom.charadesSecretExplanation.textContent = "";
      dom.charadesSecretExplanation.hidden = true;
    }
    if (dom.charadesDecoyCard) dom.charadesDecoyCard.hidden = false;
    if (dom.btnHoldRevealSecret) dom.btnHoldRevealSecret.classList.remove("is-holding");
    if (dom.btnHoldRevealLabel) {
      dom.btnHoldRevealLabel.textContent = "اضغط مع الاستمرار لكشف الكلمة سراً";
    }
  }

  function resetVisualModalState() {
    stopMemoryInterval();
    stopActiveAudioChallenge();
    stopActiveVideoScene();
    hideCharadesSecret();
    state.memoryPhase = null;
    if (dom.videoSceneStage) {
      dom.videoSceneStage.hidden = true;
      dom.videoSceneStage.innerHTML = "";
    }
    if (dom.questionModal) {
      dom.questionModal.classList.remove("has-video-question");
    }
    if (dom.videoRevealActionWrap) {
      dom.videoRevealActionWrap.hidden = true;
    }
    if (dom.whoAmIClueWrap) dom.whoAmIClueWrap.hidden = true;
    if (dom.whoAmICluesList) {
      dom.whoAmICluesList.hidden = true;
      dom.whoAmICluesList.innerHTML = "";
    }
    if (dom.diffHostControls) dom.diffHostControls.hidden = true;
    if (dom.diffLiveDots) dom.diffLiveDots.innerHTML = "";
    if (dom.spotDiffBadgeWrap) {
      dom.spotDiffBadgeWrap.hidden = true;
      dom.spotDiffBadgeWrap.classList.remove("is-complete");
    }
    if (dom.audioChallengePanel) dom.audioChallengePanel.hidden = true;
    if (dom.audioChError) {
      dom.audioChError.hidden = true;
      dom.audioChError.textContent = "";
    }
    if (dom.answerImageToggleBar) dom.answerImageToggleBar.hidden = true;
    if (dom.answerCompareGrid) dom.answerCompareGrid.hidden = true;
    if (dom.answerCompareQImg) dom.answerCompareQImg.removeAttribute("src");
    if (dom.answerCompareAImg) dom.answerCompareAImg.removeAttribute("src");
    if (dom.answerImageStage) dom.answerImageStage.hidden = false;
    state.questionImageRequestId++;
    state.answerImageRequestId++;
    state.questionImageRetryCount = 0;
    state.answerImageRetryCount = 0;
    state.currentAnswerImgSrc = "";

    dom.modalVisualTypePill.hidden = true;
    dom.modalVisualTypePill.textContent = "";

    if (dom.stealStatusBanner) {
      dom.stealStatusBanner.hidden = true;
      dom.stealStatusBanner.className = "steal-status-banner";
    }
    if (dom.stealTeamSelector) {
      dom.stealTeamSelector.hidden = true;
      dom.stealTeamSelector.innerHTML = "";
    }

    if (dom.questionBodyBox) {
      dom.questionBodyBox.classList.remove("is-charades-mode");
    }
    if (dom.charadesView) {
      dom.charadesView.hidden = true;
    }
    if (dom.charadesActorStage) {
      dom.charadesActorStage.hidden = false;
    }
    if (dom.charadesTimerBox) {
      dom.charadesTimerBox.hidden = false;
      dom.charadesTimerBox.classList.remove("is-danger");
    }

    if (dom.timerSection) {
      dom.timerSection.hidden = false;
      dom.timerSection.classList.remove("steal-active");
    }

    dom.memoryReadyPanel.hidden = true;
    dom.memoryCountdownPanel.hidden = true;
    if (dom.memoryLockedPanel) dom.memoryLockedPanel.hidden = true;
    dom.memoryProgressBar.style.width = "100%";
    dom.timerProgressBar.style.width = "100%";
    dom.modalQuestionText.textContent = "";
    dom.modalQuestionText.hidden = false;

    dom.visualImageStage.className = "visual-image-stage";
    dom.visualImageStage.style.removeProperty("--blur-amount");
    dom.visualImageStage.style.removeProperty("--blur-half");
    dom.visualImageStage.style.removeProperty("--zoom-amount");
    dom.visualImageStage.style.removeProperty("--zoom-half");

    if (dom.visualImageSkeleton) dom.visualImageSkeleton.hidden = true;
    if (dom.visualImageError) dom.visualImageError.hidden = true;
    if (dom.btnSkipBrokenMemory) dom.btnSkipBrokenMemory.hidden = true;

    stopProgressiveBlurReveal({ clearImage: true, hideBar: true });
    dom.modalQuestionImage.removeAttribute("src");
    dom.modalQuestionImage.style.removeProperty("filter");
    dom.modalQuestionImage.style.removeProperty("transform");
    dom.modalQuestionImage.style.transformOrigin = "center";
    dom.modalQuestionImageWrap.hidden = true;
    dom.singleImageZoomHint.hidden = true;

    dom.modalAnswerImage.removeAttribute("src");
    if (dom.answerImageSkeleton) dom.answerImageSkeleton.hidden = true;
    if (dom.answerImageError) dom.answerImageError.hidden = true;
    dom.modalAnswerImageWrap.hidden = true;

    dom.blurControlsWrap.hidden = true;
    dom.btnReduceBlur.disabled = false;
    dom.btnReduceBlur.innerHTML = `${uiIcon("eye")}<span>تخفيف التغبيش (تلميح)</span>`;

    dom.zoomControlsWrap.hidden = true;
    dom.btnReduceZoom.disabled = false;
    dom.btnReduceZoom.innerHTML = `${uiIcon("zoom-out")}<span>تخفيف الزوم (تلميح)</span>`;

    dom.spotDiffBadgeWrap.hidden = true;
    dom.spotDiffCountBadge.textContent = "";

    dom.modalMultiImagesWrap.hidden = true;
    dom.modalMultiImagesWrap.className = "multi-images-wrap";
    dom.modalMultiImagesWrap.innerHTML = "";

    if (dom.questionTacticalBar) dom.questionTacticalBar.hidden = false;
    dom.questionHintWrap.hidden = true;
    dom.btnShowHint.disabled = false;
    if (dom.questionSwapWrap) dom.questionSwapWrap.hidden = true;
    if (dom.btnSwapQuestion) dom.btnSwapQuestion.disabled = false;
    if (dom.swapUnavailableNote) dom.swapUnavailableNote.hidden = true;
    dom.questionHintBox.hidden = true;
    dom.questionHintBox.textContent = "";

    dom.modalAnswerExplanation.hidden = true;
    dom.modalAnswerExplanation.textContent = "";

    dom.btnRevealAnswer.disabled = false;
    if (dom.btnWrongAnswer) dom.btnWrongAnswer.disabled = false;
    dom.btnTimerReset.disabled = false;

    if (dom.preRevealActions) dom.preRevealActions.hidden = false;
    if (dom.stealOfferActions) dom.stealOfferActions.hidden = true;
    if (dom.stealActiveActions) dom.stealActiveActions.hidden = true;
    if (dom.closingRevealActions) dom.closingRevealActions.hidden = true;
    if (dom.postRevealActions) dom.postRevealActions.hidden = true;

    if (dom.qModalScrollBody) {
      dom.qModalScrollBody.scrollTop = 0;
    }
  }

  function formatDifferencesBadge(count) {
    const n = Math.floor(Number(count));
    if (!Number.isFinite(n) || n <= 0) return "";
    if (n === 1) return "🔍 المطلوب إيجاد فرق واحد (1)";
    if (n === 2) return "🔍 المطلوب إيجاد فرقين (2)";
    if (n <= 10) return `🔍 المطلوب إيجاد ${n} فروقات`;
    return `🔍 المطلوب إيجاد ${n} فرقاً`;
  }

  function updateSingleImageZoomability() {
    if (!state.currentQ) return;
    const vType = state.currentQ.visualType;
    const isProgressiveBlurredNow = Boolean(
      state.currentQ.progressiveBlur &&
      state.currentQ.progressiveBlur.active &&
      state.currentQ.progressiveBlur.clarityPct < 100
    );
    const isMaskedNow =
      (MASKED_VISUAL_TYPES.has(vType) && !state.currentQ.revealed) ||
      (vType === "memory" && isMemoryLockedPhase()) ||
      isProgressiveBlurredNow;
    const hasSrc = Boolean(dom.modalQuestionImage.getAttribute("src"));
    const isLoadedClean =
      hasSrc &&
      !dom.visualImageStage.classList.contains("is-loading") &&
      !dom.visualImageStage.classList.contains("has-error");
    const canZoom = isLoadedClean && !isMaskedNow;

    dom.visualImageStage.classList.toggle("is-zoomable", canZoom);
    dom.singleImageZoomHint.hidden = !canZoom;
  }

  function getVisualSanitizedQuestion(q, cat = null) {
    if (!q || typeof q !== "object") {
      return { cleanQuestion: "", captionHint: "", mergedHint: "", hasExtractedCaption: false };
    }
    const effectiveCat = cat || (state.currentQ && state.currentQ.category) || null;
    if (
      window.AlMaidanSmartImage &&
      typeof window.AlMaidanSmartImage.splitVisualQuestionCaption === "function"
    ) {
      return window.AlMaidanSmartImage.splitVisualQuestionCaption(q, effectiveCat);
    }
    return {
      cleanQuestion: String(q.question || "").trim(),
      captionHint: "",
      mergedHint: String(q.hint || "").trim(),
      hasExtractedCaption: false
    };
  }

  function resolveMemorySecondsForQuestion(q) {
    if (
      window.AlMaidanSmartImage &&
      typeof window.AlMaidanSmartImage.resolveMemoryPreviewSeconds === "function"
    ) {
      return window.AlMaidanSmartImage.resolveMemoryPreviewSeconds(q);
    }
    const raw = Number(q && q.memorySeconds);
    return Number.isFinite(raw) && raw >= 12 ? Math.min(60, Math.round(raw)) : DEFAULT_MEMORY_SECONDS;
  }

  function createGalleryImageCard(item, galleryItems, idx) {
    const card = document.createElement("div");
    card.className = "multi-img-card";
    card.setAttribute("role", "button");
    card.tabIndex = 0;
    card.title = "اضغط للتكبير";

    const isNeutralSpotLabel = /^(?:الصورة\s*(?:أ|ب|\d+))$/.test(String(item.caption || "").trim());
    const label = document.createElement("span");
    label.className = "multi-img-label";
    label.textContent = isNeutralSpotLabel ? item.caption : "";
    if (!isNeutralSpotLabel) label.hidden = true;

    const img = document.createElement("img");
    img.className = "multi-img-el";
    img.alt = "صورة السؤال";
    img.referrerPolicy = "no-referrer";
    img.setAttribute("referrerpolicy", "no-referrer");
    img.loading = "eager";
    img.decoding = "async";

    const hint = document.createElement("span");
    hint.className = "zoom-hint-badge";
    hint.textContent = "🔍 تكبير";

    const errorBox = document.createElement("div");
    errorBox.className = "multi-img-error-box";
    errorBox.hidden = true;

    const errText = document.createElement("div");
    errText.className = "multi-img-error-text";
    errText.textContent = "تعذّر تحميل الصورة حالياً";

    const retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "btn btn-primary btn-xs";
    retryBtn.textContent = "🔄 إعادة المحاولة";

    let cardRetryAttempt = 0;
    const loadCardImg = (attempt) => {
      card.classList.remove("has-img-error");
      card.classList.add("is-loading");
      errorBox.hidden = true;
      img.hidden = false;
      hint.hidden = false;

      imagePreloader
        .preloadOne(item.src, { retryAttempt: attempt })
        .then((loaded) => {
          card.classList.remove("is-loading", "has-img-error");
          img.src = loaded.src || item.src;
        })
        .catch(() => {
          card.classList.remove("is-loading");
          card.classList.add("has-img-error");
          img.hidden = true;
          hint.hidden = true;
          errorBox.hidden = false;
        });
    };

    retryBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      cardRetryAttempt++;
      loadCardImg(cardRetryAttempt);
    });

    errorBox.appendChild(errText);
    errorBox.appendChild(retryBtn);

    card.appendChild(label);
    card.appendChild(img);
    card.appendChild(errorBox);
    card.appendChild(hint);

    const handleZoom = () => {
      if (card.classList.contains("has-img-error")) return;
      openLightbox(galleryItems, idx);
    };

    card.addEventListener("click", handleZoom);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        handleZoom();
      }
    });

    loadCardImg(0);
    return card;
  }

  function renderSpotDiffGallery(images) {
    const validImages = Array.isArray(images)
      ? images.map((s) => normalizeAssetPath(s)).filter(Boolean).slice(0, 2)
      : [];

    if (validImages.length === 0) {
      dom.modalMultiImagesWrap.hidden = true;
      return;
    }

    dom.modalMultiImagesWrap.innerHTML = "";
    dom.modalMultiImagesWrap.className = "multi-images-wrap layout-spot-diff";

    const spotLabels = ["الصورة أ", "الصورة ب"];
    const galleryItems = validImages.map((src, idx) => ({
      src,
      caption: spotLabels[idx] || `الصورة ${idx + 1}`
    }));

    galleryItems.forEach((item, idx) => {
      dom.modalMultiImagesWrap.appendChild(createGalleryImageCard(item, galleryItems, idx));
    });

    dom.modalMultiImagesWrap.hidden = false;
  }

  function renderMultiImageConnectionGallery(images, showPlus = false) {
    const validImages = Array.isArray(images)
      ? images.map((s) => normalizeAssetPath(s)).filter(Boolean).slice(0, 4)
      : [];

    if (validImages.length === 0) {
      dom.modalMultiImagesWrap.hidden = true;
      return;
    }

    dom.modalMultiImagesWrap.innerHTML = "";

    const count = validImages.length;
    const usePlusSeparators = Boolean(showPlus) && (count === 2 || count === 3);

    if (count === 2) {
      dom.modalMultiImagesWrap.className = usePlusSeparators
        ? "multi-images-wrap layout-multi-2-plus"
        : "multi-images-wrap layout-multi-2";
    } else if (count === 3) {
      dom.modalMultiImagesWrap.className = usePlusSeparators
        ? "multi-images-wrap layout-multi-3-plus"
        : "multi-images-wrap layout-multi-3";
    } else if (count >= 4) {
      dom.modalMultiImagesWrap.className = "multi-images-wrap layout-multi-4";
    } else {
      dom.modalMultiImagesWrap.className = "multi-images-wrap layout-multi-2";
    }

    const galleryItems = validImages.map((src, idx) => ({
      src,
      caption: `صورة ${idx + 1}`
    }));

    galleryItems.forEach((item, idx) => {
      dom.modalMultiImagesWrap.appendChild(createGalleryImageCard(item, galleryItems, idx));
      if (usePlusSeparators && idx < galleryItems.length - 1) {
        const plusEl = document.createElement("div");
        plusEl.className = "multi-plus-separator";
        plusEl.setAttribute("aria-hidden", "true");
        plusEl.textContent = "+";
        dom.modalMultiImagesWrap.appendChild(plusEl);
      }
    });

    dom.modalMultiImagesWrap.hidden = false;
  }

  /* =========================================================
     فئة «من أنا؟» (تحدي الـ 600 نقطة والتلميحات المتدرجة)
     ========================================================= */
  function isAnyTvConnected() {
    return Boolean(
      (state.dualScreen && state.dualScreen.connected) ||
        (window.TaaleelahTvSync &&
          typeof window.TaaleelahTvSync.isPaired === "function" &&
          window.TaaleelahTvSync.isPaired())
    );
  }

  function isWhoAmIQuestion(q, cat = null) {
    if (!q && !cat) return false;
    if (q && typeof q.visualType === "string" && q.visualType.trim().toLowerCase() === "who-am-i") {
      return true;
    }
    if (q && (normalizeCluesArray(q.clues).length > 0 || normalizeCluesArray(q.hints).length > 0)) {
      return true;
    }
    const catId = String((cat && cat.id) || (q && q.categoryId) || "").trim().toLowerCase();
    if (catId === "fb-who-am-i-pro" || catId === "sh11-who" || catId.includes("whoami") || catId.includes("who-am-i")) {
      return true;
    }
    if (cat && typeof cat.visualType === "string" && cat.visualType.trim().toLowerCase() === "who-am-i") {
      return true;
    }
    return false;
  }

  function normalizeWhoAmICompareText(str) {
    return String(str || "")
      .replace(/[،,.؟?!«»"'\-–—:\s]+/g, " ")
      .trim()
      .toLowerCase();
  }

  function cleanWhoAmIQuestionText(rawText, q = null) {
    const original = typeof rawText === "string" ? rawText.trim() : "";
    if (!original) return "";
    let text = original;
    // إزالة البادئة القديمة مثل: «من أنا؟ (تبدأ بـ 600 نقطة...) • التلميح 1 (600 نقطة): »
    text = text.replace(
      /^(?:🕵️\s*)?من\s+أنا[؟?]?\s*(?:\([^)]*\))?\s*(?:[•|—–\-:]+\s*)?(?:التلميح\s*(?:1|١|الأول|الاول)\s*(?:\([^)]*\))?\s*[:：\-—–]\s*)?/i,
      ""
    );
    // إزالة بادئة «التلميح 1 (600 نقطة): » إن وردت منفردة في البداية
    text = text.replace(
      /^(?:التلميح\s*(?:1|١|الأول|الاول)\s*(?:\([^)]*\))?\s*[:：\-—–]\s*)/i,
      ""
    );
    // فصل أي تلميحات مدمجة بالخطأ في ذيل السؤال مثل «• التلميح 2: ...» أو «تلميح: ...»
    text = text.replace(/\s*(?:[•|\n]+\s*)?(?:التلميح|تلميح)\s*(?:[2-9٢-٩]|الثاني|الثالث|إضافي)?\s*(?:\([^)]*\))?\s*[:：\-—–][\s\S]*$/i, "");
    text = text.trim();

    // حماية إضافية لأسئلة «من أنا» المخزّنة سابقاً في Firebase والتي تكرّر فيها جملة التلميح داخل نص السؤال بعد فاصلة
    if (q && typeof q === "object") {
      const rawClues = normalizeCluesArray(q.clues);
      if (rawClues.length > 0 && text.includes("،")) {
        const hasWhoSuffix = /من\s+أنا\s*[؟?]?\s*$/.test(text);
        const body = text.replace(/\s*\.?\s*من\s+أنا\s*[؟?]?\s*$/, "").trim();
        const clauses = body.split(/\s*،\s*/).map((s) => s.trim()).filter(Boolean);
        if (clauses.length >= 2) {
          const normClues = rawClues
            .map((c) => normalizeWhoAmICompareText(c))
            .filter((c) => c.length >= 15);
          // إذا كانت أي جملة لاحقة (بعد الفاصلة الأولى) تتطابق مع أحد التلميحات المخفية، نُبقي الجمل الافتتاحية غير المكرّرة فقط
          const kept = [clauses[0]];
          let strippedAny = false;
          for (let i = 1; i < clauses.length; i++) {
            const nc = normalizeWhoAmICompareText(clauses[i]);
            const overlapsClue =
              nc.length >= 15 &&
              normClues.some((cl) => cl.includes(nc) || nc.includes(cl));
            if (overlapsClue) {
              strippedAny = true;
            } else {
              kept.push(clauses[i]);
            }
          }
          if (strippedAny && kept.length > 0) {
            const rebuilt = kept.join("، ").replace(/[.؟?!]+$/, "").trim();
            text = hasWhoSuffix ? `${rebuilt}. من أنا؟` : `${rebuilt}.`;
          }
        }
      }
    }

    return text || original;
  }

  function isAll600OrWhoAmICategory(cat, playableQuestions = null) {
    if (!cat || typeof cat !== "object") return false;
    if (typeof cat.visualType === "string" && cat.visualType.trim().toLowerCase() === "who-am-i") {
      return true;
    }
    const cid = String(cat.id || "").trim().toLowerCase();
    if (cid === "fb-who-am-i-pro") return true;
    const qs = Array.isArray(playableQuestions)
      ? playableQuestions
      : Array.isArray(cat.questions)
        ? cat.questions
        : [];
    if (qs.some((q) => q && (String(q.visualType || "").trim().toLowerCase() === "who-am-i" || normalizeCluesArray(q.clues).length > 0))) {
      return true;
    }
    if (qs.length > 0 && qs.every((q) => q && Number(q.points) === 600)) {
      return true;
    }
    if (cid.includes("who-am-i") && qs.length > 0 && !qs.some((q) => Number(q.points) === 200 || Number(q.points) === 400)) {
      return true;
    }
    return false;
  }

  function getWhoAmICluesList(q) {
    if (!q || typeof q !== "object") return [];
    const normDisplayedQ = normalizeWhoAmICompareText(cleanWhoAmIQuestionText(q.question, q));
    const dedupeAgainstQuestion = (arr) => {
      const out = [];
      const seen = new Set();
      arr.forEach((raw) => {
        const s = String(raw || "").trim();
        if (!s) return;
        const ns = normalizeWhoAmICompareText(s);
        if (!ns || seen.has(ns)) return;
        if (normDisplayedQ && ns.length >= 15 && normDisplayedQ.includes(ns)) return;
        seen.add(ns);
        out.push(s);
      });
      return out;
    };

    const direct = dedupeAgainstQuestion(normalizeCluesArray(q.clues));
    if (direct.length > 0) return direct;
    const hintsArr = dedupeAgainstQuestion(normalizeCluesArray(q.hints));
    if (hintsArr.length > 0) return hintsArr;
    // توافق مع الأسئلة القديمة التي وُضعت تلميحاتها داخل حقل hint مفصولة بـ | أو • أو سطر جديد
    if (typeof q.hint === "string" && q.hint.trim()) {
      const parts = dedupeAgainstQuestion(
        q.hint
          .split(/\s*(?:\||•|\n)+\s*/)
          .map((s) =>
            s
              .replace(/^(?:تلميح|التلميح)\s*[\d١٢٣٤٥]*\s*(?:\([^)]*\))?\s*[:：\-—–]\s*/i, "")
              .trim()
          )
          .filter(Boolean)
      );
      if (parts.length > 0) return parts;
    }
    return [];
  }

  function getWhoAmICluePenalty(q) {
    const raw = Number(q && q.cluePenalty);
    return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : 150;
  }

  /* =========================================================
     حساب النقاط، التلميح المخصوم، تبديل السؤال، وفرصة السرقة
     ========================================================= */
  function computeDiscountedBasePoints(cq = state.currentQ) {
    if (!cq || !cq.question) return 0;
    const basePoints = Number(cq.question.points) || 200;
    if (isWhoAmIQuestion(cq.question, cq.category)) {
      const penalty = getWhoAmICluePenalty(cq.question);
      const revealed = Math.max(0, Math.floor(Number(cq.whoAmICluesRevealed) || 0));
      return Math.max(0, basePoints - revealed * penalty);
    }
    const hintPenalty = state.matchSettings.hintEnabled ? Number(state.matchSettings.hintPenalty) || 0 : 0;
    return Math.round(basePoints * (cq.hintUsed ? 1 - hintPenalty : 1));
  }

  function computeEffectiveQuestionPoints(cq = state.currentQ) {
    if (!cq || !cq.question) return 0;
    const discountedBase = computeDiscountedBasePoints(cq);
    const doubleActive = Boolean(cq.doubleActive || cq.blitzTrapActive);
    return Math.round(discountedBase * (doubleActive ? 2 : 1));
  }

  function computeStealQuestionPoints(cq = state.currentQ) {
    if (!cq || !cq.question) return 0;
    const discountedBase = computeDiscountedBasePoints(cq);
    const stealMultiplier = Number(state.matchSettings.stealMultiplier) || 0.5;
    // لا تنتقل مضاعفة 2x أبداً إلى الفريق المنافس في حال السرقة
    return Math.round(discountedBase * stealMultiplier);
  }

  function getDefaultStealingTeamIndex(ownerTeamIdx) {
    const count = state.teams.length;
    if (count < 2) return 0;
    return (ownerTeamIdx + 1) % count;
  }

  function captureInModalSnapshot(reason) {
    if (!state.currentQ) return null;
    const cq = state.currentQ;
    return {
      reason,
      teams: cloneTeamsState(),
      slotQuestion: cloneQuestion(cq.slot.question),
      slotRecycled: Boolean(cq.slot.recycled),
      slotPreviouslyPlayed: Boolean(cq.slot.previouslyPlayed),
      hintUsed: Boolean(cq.hintUsed),
      whoAmICluesRevealed: Math.max(0, Math.floor(Number(cq.whoAmICluesRevealed) || 0)),
      blurReduced: Boolean(cq.blurReduced),
      zoomReduced: Boolean(cq.zoomReduced),
      differencesFound: Math.max(0, Math.floor(Number(cq.differencesFound) || 0)),
      answerImageMode: cq.answerImageMode || "answer",
      swappedOutIds: cq.swappedOutIds.slice(),
      phase: cq.phase,
      stealConsumed: Boolean(cq.stealConsumed),
      stealingTeamIdx: cq.stealingTeamIdx,
      stealPeekedAnswer: Boolean(cq.stealPeekedAnswer),
      isCharades: Boolean(cq.isCharades),
      charadesDuration: cq.charadesDuration,
      charadesTimerStarted: Boolean(cq.charadesTimerStarted),
      timerRemaining: state.timerMode === "waiting-memory" ? state.memoryRemaining : state.timerRemaining,
      timerMax: state.timerMode === "waiting-memory" ? state.memoryTotal : state.timerMax,
      timerMode: state.timerMode,
      timerRunning: Boolean(state.timerRunning),
      memoryPhase: state.memoryPhase,
      memoryRemaining: state.memoryRemaining,
      memoryTotal: state.memoryTotal
    };
  }

  function restoreInModalSnapshot(snap) {
    if (!state.currentQ || !snap) return;
    const cq = state.currentQ;

    stopTimerInterval();
    stopMemoryInterval();
    if (state.videoScene && state.videoScene.controller) {
      state.videoScene.controller.pause();
      if (typeof state.videoScene.controller.setAnswerRevealed === "function") {
        state.videoScene.controller.setAnswerRevealed(Boolean(snap.revealed));
      }
    }
    hideCharadesSecret();

    state.teams = cloneTeamsState(snap.teams);
    cq.slot.question = cloneQuestion(snap.slotQuestion);
    cq.slot.recycled = Boolean(snap.slotRecycled);
    cq.slot.previouslyPlayed = Boolean(snap.slotPreviouslyPlayed);
    cq.question = cq.slot.question;
    cq.hintUsed = Boolean(snap.hintUsed);
    cq.whoAmICluesRevealed = Math.max(0, Math.floor(Number(snap.whoAmICluesRevealed) || 0));
    cq.blurReduced = Boolean(snap.blurReduced);
    cq.zoomReduced = Boolean(snap.zoomReduced);
    cq.differencesFound = Math.max(0, Math.floor(Number(snap.differencesFound) || 0));
    cq.swappedOutIds = Array.isArray(snap.swappedOutIds) ? snap.swappedOutIds.slice() : [];
    cq.phase = snap.phase || "answering";
    cq.stealConsumed = Boolean(snap.stealConsumed);
    cq.stealingTeamIdx = snap.stealingTeamIdx;
    cq.stealPeekedAnswer = Boolean(snap.stealPeekedAnswer);
    cq.isCharades = Boolean(snap.isCharades);
    cq.charadesDuration = snap.charadesDuration || getDefaultCharadesSeconds(cq.question.points);
    cq.charadesTimerStarted = Boolean(snap.charadesTimerStarted);
    cq.revealed = false;

    applyCurrentQuestionStage({
      blurReduced: cq.blurReduced,
      zoomReduced: cq.zoomReduced,
      differencesFound: cq.differencesFound,
      hintUsed: cq.hintUsed,
      phase: cq.phase,
      stealConsumed: cq.stealConsumed,
      stealingTeamIdx: cq.stealingTeamIdx,
      stealPeekedAnswer: cq.stealPeekedAnswer,
      charadesDuration: cq.charadesDuration,
      charadesTimerStarted: cq.charadesTimerStarted,
      timerRemaining: snap.timerRemaining,
      timerMax: snap.timerMax,
      timerMode: snap.timerMode,
      timerRunning: snap.timerRunning,
      memoryPhase: snap.memoryPhase,
      memoryRemaining: snap.memoryRemaining,
      memoryTotal: snap.memoryTotal
    });

    renderScoreboard();
    renderGameBoard();
    persistActiveMatch();
  }

  function performInModalUndo() {
    if (!state.currentQ) return false;
    const cq = state.currentQ;
    if (Array.isArray(cq.inModalSnapshots) && cq.inModalSnapshots.length > 0) {
      const lastSnap = cq.inModalSnapshots.pop();
      restoreInModalSnapshot(lastSnap);
      if (window.SeenJeemAudio) window.SeenJeemAudio.playUndo();
      const labelMap = {
        steal: "فرصة السرقة",
        swap: "تبديل السؤال",
        hint: "كشف التلميح",
        "who-am-i-clue": "كشف تلميح «من أنا؟»",
        diff: "تعديل عدّاد الفروقات"
      };
      showToast(`↶ تم التراجع عن ${labelMap[lastSnap.reason] || "آخر خطوة"}`, "info");
      return true;
    }
    if (!cq.revealed) {
      cancelCurrentQuestion();
      return true;
    }
    return false;
  }

  function useQuestionHint() {
    if (!state.currentQ || state.currentQ.revealed || isMemoryLockedPhase()) return;
    if (isWhoAmIQuestion(state.currentQ.question, state.currentQ.category)) {
      revealNextWhoAmIClue();
      return;
    }
    if (state.currentQ.phase !== "answering") return;
    if (!state.matchSettings.hintEnabled || state.currentQ.hintUsed) return;

    const hintText = getVisualSanitizedQuestion(state.currentQ.question).mergedHint;
    if (!hintText) return;

    state.currentQ.inModalSnapshots.push(captureInModalSnapshot("hint"));
    state.currentQ.hintUsed = true;
    state.currentQ.hintUpdatedAt = Date.now();

    updateQuestionPointsAndBanners();
    updateTacticalControlsUI();
    updateModalPhaseUI();
    persistActiveMatch();
    broadcastLiveDisplayState();

    if (window.SeenJeemAudio) {
      if (typeof window.SeenJeemAudio.playHint === "function") {
        window.SeenJeemAudio.playHint();
      } else {
        window.SeenJeemAudio.playTick(false);
      }
    }

    const penaltyPct = Math.round((Number(state.matchSettings.hintPenalty) || 0) * 100);
    const effectivePts = computeEffectiveQuestionPoints(state.currentQ);
    if (penaltyPct > 0) {
      showToast(`💡 تم كشف التلميح (-${penaltyPct}%) — قيمة السؤال الآن ${effectivePts} نقطة`, "info");
    } else {
      showToast("💡 تم كشف التلميح", "info");
    }
  }

  function revealNextWhoAmIClue() {
    if (!state.currentQ || state.currentQ.revealed || isMemoryLockedPhase()) return;
    if (state.currentQ.phase !== "answering") return;
    const cq = state.currentQ;
    if (!isWhoAmIQuestion(cq.question, cq.category)) return;

    const clues = getWhoAmICluesList(cq.question);
    const currentCount = Math.max(0, Math.floor(Number(cq.whoAmICluesRevealed) || 0));
    if (clues.length === 0 || currentCount >= clues.length) return;

    cq.inModalSnapshots.push(captureInModalSnapshot("who-am-i-clue"));
    cq.whoAmICluesRevealed = currentCount + 1;
    cq.hintUpdatedAt = Date.now();

    updateQuestionPointsAndBanners();
    updateTacticalControlsUI();
    updateModalPhaseUI();
    persistActiveMatch();
    broadcastLiveDisplayState();

    if (window.SeenJeemAudio) {
      if (typeof window.SeenJeemAudio.playHint === "function") {
        window.SeenJeemAudio.playHint();
      } else {
        window.SeenJeemAudio.playTick(false);
      }
    }

    const penalty = getWhoAmICluePenalty(cq.question);
    const remainingPts = computeEffectiveQuestionPoints(cq);
    showToast(
      `🕵️ تم كشف التلميح (${cq.whoAmICluesRevealed}/${clues.length}) — خصم ${penalty} نقطة (القيمة الآن ${remainingPts} نقطة)`,
      "info"
    );
  }

  function collectCurrentBoardQuestionIds(extraExcludeIds = []) {
    const ids = new Set(Array.isArray(extraExcludeIds) ? extraExcludeIds : []);
    state.boardCategories.forEach((bc) => {
      [...bc.rightColumn, ...bc.leftColumn].forEach((s) => {
        if (s && s.question && typeof s.question.id === "string") {
          ids.add(s.question.id);
        }
      });
    });
    return ids;
  }

  function getAvailableSwapCandidates(cq = state.currentQ) {
    if (!cq || !cq.category || !cq.slot) return [];
    const targetPoints = Number(cq.slot.points) || Number(cq.question.points) || 200;
    const rawCatId = cq.category.id;
    const mappedCatId = state.categoryIdRedirect.get(rawCatId) ?? rawCatId;
    const bankCat =
      state.allCategories.find((c) => c.id === mappedCatId || c.id === rawCatId) || cq.category;

    if (!bankCat || !Array.isArray(bankCat.questions)) return [];

    const excludedIds = collectCurrentBoardQuestionIds(cq.swappedOutIds || []);
    const isWhoAmICat = isAll600OrWhoAmICategory(bankCat);
    return getPlayableCategoryQuestions(bankCat).filter(
      (q) => q && !excludedIds.has(q.id) && (isWhoAmICat || Number(q.points) === targetPoints)
    );
  }

  function preloadSingleQuestionAssets(q) {
    if (!q || typeof q !== "object") return;
    if (q.questionImage) {
      imagePreloader.preloadOne(q.questionImage).catch(() => {});
    }
    if (Array.isArray(q.images)) {
      q.images.forEach((imgUrl) => {
        imagePreloader.preloadOne(imgUrl).catch(() => {});
      });
    }
    if (q.answerImage) {
      imagePreloader.preloadOne(q.answerImage).catch(() => {});
    }
  }

  function swapCurrentQuestion(opts = {}) {
    if (!state.currentQ || state.currentQ.revealed) return;
    if (state.currentQ.phase !== "answering") return;

    const cq = state.currentQ;
    const isFreeVideoFallback = Boolean(
      (opts && opts.freeVideoFallback) || (cq.visualType === "video" && state.videoScene.hasError)
    );
    if (!isFreeVideoFallback && !state.matchSettings.swapEnabled) return;

    const ownerTeam = state.teams[cq.activeTeamAtOpen];
    if (!isFreeVideoFallback && (!ownerTeam || !ownerTeam.powerups || ownerTeam.powerups.swapLeft <= 0)) return;

    let candidates = getAvailableSwapCandidates(cq);
    if (candidates.length === 0 && isFreeVideoFallback) {
      const rawCatId = cq.category.id;
      const mappedCatId = state.categoryIdRedirect.get(rawCatId) ?? rawCatId;
      const bankCat = state.allCategories.find((c) => c.id === mappedCatId || c.id === rawCatId) || cq.category;
      const excludedIds = collectCurrentBoardQuestionIds(cq.swappedOutIds || []);
      if (bankCat && Array.isArray(bankCat.questions)) {
        candidates = getPlayableCategoryQuestions(bankCat).filter((q) => q && !excludedIds.has(q.id));
      }
    }
    if (candidates.length === 0) {
      showToast("لا توجد أسئلة بديلة متاحة في البنك لهذه الفئة", "warning");
      updateTacticalControlsUI();
      return;
    }

    const selection = historyStore.selectQuestionsForTier(candidates, 1);
    const pickedItem = selection.picked[0];
    if (!pickedItem || !pickedItem.question) {
      showToast("لا توجد أسئلة بديلة متاحة", "warning");
      return;
    }

    // حفظ لقطة داخلية للتراجع قبل التبديل (دون تسجيل السؤال المُستبدَل كملعوب!)
    stopActiveAudioChallenge();
    stopActiveVideoScene();
    cq.inModalSnapshots.push(captureInModalSnapshot("swap"));

    const oldQuestionId = cq.question.id;
    cq.swappedOutIds.push(oldQuestionId);
    if (!isFreeVideoFallback && ownerTeam && ownerTeam.powerups) {
      ownerTeam.powerups.swapLeft = Math.max(0, ownerTeam.powerups.swapLeft - 1);
    }

    const newQ = cloneQuestion(pickedItem.question);
    const isRecycled = Boolean(pickedItem.recycled);

    // تحميل صور السؤال البديل مسبقاً إن كان بصرياً
    preloadSingleQuestionAssets(newQ);

    cq.slot.question = newQ;
    cq.slot.recycled = isRecycled;
    cq.slot.previouslyPlayed = isRecycled;
    cq.question = newQ;

    // إعادة ضبط التلميح والمؤقت والوسائط للسؤال الجديد مع الإبقاء على 2x نشطة إن كانت مفعّلة لهذا الدور
    cq.hintUsed = false;
    cq.whoAmICluesRevealed = 0;
    cq.blurReduced = false;
    cq.zoomReduced = false;
    cq.isCharades = isCharadesQuestion(cq.category, newQ);
    cq.charadesDuration = getDefaultCharadesSeconds(newQ.points);
    cq.charadesTimerStarted = false;
    cq.phase = "answering";
    cq.stealConsumed = false;
    cq.stealPeekedAnswer = false;
    cq.preStealSnapshot = null;

    applyCurrentQuestionStage(null);
    renderScoreboard();
    renderGameBoard();
    persistActiveMatch();

    if (window.SeenJeemAudio) {
      window.SeenJeemAudio.playLifeline();
    }
    if (isFreeVideoFallback) {
      showToast("🔄 تم تبديل السؤال مجاناً دون خصم بسبب تعذّر تحميل الفيديو!", "success");
    } else {
      showToast(
        `🔄 تم تبديل السؤال بنجاح! (متبقي ${ownerTeam.powerups.swapLeft} تبديل لـ ${ownerTeam.name})`,
        "success"
      );
    }
  }

  function formatSecondsLabel(seconds) {
    const n = Math.max(1, Math.floor(Number(seconds) || DEFAULT_MEMORY_SECONDS));
    if (n === 1) return "ثانية واحدة";
    if (n === 2) return "ثانيتان";
    if (n <= 10) return `${n} ثوانٍ`;
    return `${n} ثانية`;
  }

  /** المرحلة الأولى الاحتياطية لنوع memory: الاستعداد (عند الاستدعاء اليدوي) */
  function prepareMemoryReadyPhase(seconds) {
    stopMemoryInterval();
    stopTimerInterval();

    const previewSecs =
      Number.isFinite(Number(seconds)) && Number(seconds) >= 12
        ? Math.min(60, Math.round(Number(seconds)))
        : DEFAULT_MEMORY_SECONDS;
    state.memoryTotal = previewSecs;
    state.memoryRemaining = previewSecs;
    state.memoryPhase = "ready";

    state.timerRunning = false;
    state.timerRemaining = previewSecs;
    state.timerMax = previewSecs;
    state.timerMode = "waiting-memory";

    dom.modalQuestionText.textContent = "";
    dom.modalQuestionText.hidden = true;
    dom.modalQuestionImageWrap.hidden = true;
    dom.modalQuestionImage.removeAttribute("src");
    dom.memoryCountdownPanel.hidden = true;
    if (dom.memoryLockedPanel) dom.memoryLockedPanel.hidden = true;
    dom.memoryReadyPanel.hidden = false;
    dom.btnMemoryStart.innerHTML = `${uiIcon("eye")}<span>ابدأ عرض الصورة (${escapeHtml(formatSecondsLabel(state.memoryTotal))})</span>`;

    dom.btnRevealAnswer.disabled = true;
    if (dom.btnWrongAnswer) dom.btnWrongAnswer.disabled = true;
    dom.btnTimerReset.disabled = true;
    if (dom.btnTimerToggle) dom.btnTimerToggle.disabled = true;

    if (state.currentQ && state.currentQ.question.questionImage) {
      imagePreloader.preloadOne(state.currentQ.question.questionImage).catch(() => {});
    }

    renderTimerUI();
    updateTacticalControlsUI();
  }

  /**
   * المرحلة الأولى التلقائية لنوع memory:
   * - تعرض الصورة/المشهد فقط بوضوح وتخفي نص السؤال بالكامل من DOM
   * - تشغّل عدّاداً إجبارياً ومستقلاً (15 ثانية افتراضياً) حتى لو كان مؤقت اللعبة «بدون مؤقت زمني»
   * - لا يبدأ العدّ التنازلي قبل اكتمال تحميل الصورة لضمان العدالة
   */
  function startMemoryViewingPhase(isRetry = false, customSeconds = null) {
    if (!state.currentQ) return;
    if (isRetry && state.memoryPhase !== "loading") return;

    stopMemoryInterval();
    stopTimerInterval();

    if (!isRetry) {
      const targetSecs =
        Number.isFinite(Number(customSeconds)) && Number(customSeconds) >= 12
          ? Math.min(60, Math.round(Number(customSeconds)))
          : resolveMemorySecondsForQuestion(state.currentQ.question);
      state.memoryTotal = targetSecs;
    }
    state.memoryRemaining = state.memoryTotal;
    state.memoryPhase = "loading";
    state.memoryTimerStatus = "idle";
    state.memoryTimerDurationMs = state.memoryTotal * 1000;
    state.memoryTimerRemainingMs = state.memoryTotal * 1000;
    state.memoryTimerEndAtMs = null;

    state.timerRunning = false;
    state.timerMax = state.memoryTotal;
    state.timerRemaining = state.memoryTotal;
    state.timerMode = "waiting-memory";

    dom.memoryReadyPanel.hidden = true;
    if (dom.memoryLockedPanel) dom.memoryLockedPanel.hidden = true;
    dom.modalQuestionText.textContent = "";
    dom.modalQuestionText.hidden = true;
    dom.memoryCountdownPanel.hidden = false;
    dom.memorySecondsDisplay.textContent = String(state.memoryTotal);
    dom.memoryProgressBar.style.width = "100%";
    dom.visualImageStage.classList.add("visual-mode-memory-viewing");

    dom.btnRevealAnswer.disabled = true;
    if (dom.btnWrongAnswer) dom.btnWrongAnswer.disabled = true;
    dom.btnTimerReset.disabled = true;
    if (dom.btnTimerToggle) dom.btnTimerToggle.disabled = true;

    renderTimerUI();
    updateTacticalControlsUI();

    const attempt = isRetry ? state.questionImageRetryCount : 0;

    loadQuestionStageImage(state.currentQ.question.questionImage, {
      retryAttempt: attempt,
      loadingLabel: "جاري تحضير المشهد... سيبدأ عدّاد المعاينة فور اكتمال التحميل",
      isMemory: true,
      onLoaded: () => {
        if (!state.currentQ || state.memoryPhase !== "loading") return;
        state.memoryPhase = "viewing";
        state.memoryRemaining = state.memoryTotal;
        state.timerRemaining = state.memoryTotal;
        state.timerMax = state.memoryTotal;
        state.timerMode = "waiting-memory";
        state.memoryTimerStatus = "running";
        state.memoryTimerDurationMs = Math.max(0, state.memoryTotal) * 1000;
        state.memoryTimerRemainingMs = state.memoryTimerDurationMs;
        state.memoryTimerEndAtMs = getWirelessServerNowMs() + state.memoryTimerDurationMs;
        dom.memoryCountdownPanel.hidden = false;
        updateSingleImageZoomability();
        renderTimerUI();
        renderMemoryCountdownUI(false);
        if (isAnyTvConnected() || state.wireless.active) {
          broadcastLiveDisplayState();
        }
        persistActiveMatch();

        if (window.SeenJeemAudio) {
          window.SeenJeemAudio.playTick(false);
        }

        stopMemoryInterval();
        state.memoryInterval = setInterval(() => {
          state.memoryRemaining = Math.max(0, state.memoryRemaining - 1);
          state.timerRemaining = state.memoryRemaining;
          state.memoryTimerRemainingMs = state.memoryRemaining * 1000;
          renderTimerUI();
          renderMemoryCountdownUI(true);

          if (state.memoryRemaining > 0 && state.memoryRemaining <= 3) {
            if (window.SeenJeemAudio) {
              window.SeenJeemAudio.playTick(true);
            }
          }

          if (state.memoryRemaining === 0) {
            finishMemoryViewingPhase();
          }
        }, 1000);
      },
      onError: () => {
        stopMemoryInterval();
        state.memoryTimerStatus = "idle";
        state.memoryTimerEndAtMs = null;
        renderTimerUI();
      }
    });
  }

  function renderMemoryCountdownUI(isPerSecondTick = true) {
    dom.memorySecondsDisplay.textContent = String(state.memoryRemaining);
    const pct = state.memoryTotal > 0 ? (state.memoryRemaining / state.memoryTotal) * 100 : 0;
    dom.memoryProgressBar.style.width = `${pct}%`;
    if (state.dualScreen.connected) {
      broadcastLiveDisplayState({ skipWireless: Boolean(isPerSecondTick) });
    }
  }

  /** المرحلة الثانية لنوع memory: إخفاء المشهد تماماً وإظهار السؤال وتفعيل الأزرار وبدء مؤقت الإجابة إن كان مفعّلاً */
  function finishMemoryViewingPhase() {
    if (!state.currentQ || (state.memoryPhase !== "viewing" && state.memoryPhase !== "loading" && state.memoryPhase !== "ready")) {
      return;
    }
    stopMemoryInterval();
    state.memoryTimerStatus = "finished";
    state.memoryTimerEndAtMs = null;
    state.memoryTimerRemainingMs = 0;
    state.questionImageRequestId++;
    state.memoryPhase = "question";

    if (dom.imageLightbox.classList.contains("open")) {
      closeLightbox();
    }

    dom.memoryReadyPanel.hidden = true;
    dom.memoryCountdownPanel.hidden = true;
    if (dom.memoryLockedPanel) dom.memoryLockedPanel.hidden = false;
    dom.visualImageStage.classList.remove("visual-mode-memory-viewing", "is-loading", "has-error");
    if (dom.visualImageSkeleton) dom.visualImageSkeleton.hidden = true;
    if (dom.visualImageError) dom.visualImageError.hidden = true;
    dom.modalQuestionImageWrap.hidden = true;
    dom.modalQuestionImage.removeAttribute("src");

    const visClean = getVisualSanitizedQuestion(state.currentQ.question, state.currentQ.category);
    dom.modalQuestionText.textContent = visClean.cleanQuestion || state.currentQ.question.question || "";
    dom.modalQuestionText.hidden = false;

    dom.btnRevealAnswer.disabled = false;
    if (dom.btnWrongAnswer) dom.btnWrongAnswer.disabled = false;
    dom.btnTimerReset.disabled = false;

    updateTacticalControlsUI();
    renderHostCockpitUI();

    if (window.SeenJeemAudio) {
      window.SeenJeemAudio.playReveal();
    }

    startMainQuestionTimer();
    if (isAnyTvConnected() || state.wireless.active) {
      broadcastLiveDisplayState();
    }
    persistActiveMatch();
  }

  let activeProgressiveBlurRafId = null;
  let activeProgressiveBlurIntervalId = null;
  let activeProgressiveBlurLoadHandler = null;
  let activeProgressiveBlurErrorHandler = null;

  function cancelProgressiveBlurHandles() {
    if (activeProgressiveBlurRafId !== null) {
      cancelAnimationFrame(activeProgressiveBlurRafId);
      activeProgressiveBlurRafId = null;
    }
    if (activeProgressiveBlurIntervalId !== null) {
      clearInterval(activeProgressiveBlurIntervalId);
      activeProgressiveBlurIntervalId = null;
    }
    if (dom.modalQuestionImage && activeProgressiveBlurLoadHandler) {
      dom.modalQuestionImage.removeEventListener("load", activeProgressiveBlurLoadHandler);
      activeProgressiveBlurLoadHandler = null;
    }
    if (dom.modalQuestionImage && activeProgressiveBlurErrorHandler) {
      dom.modalQuestionImage.removeEventListener("error", activeProgressiveBlurErrorHandler);
      activeProgressiveBlurErrorHandler = null;
    }
  }

  function isEligibleForProgressiveBlur(cq) {
    if (!cq || !cq.question) return false;
    if (!state.matchSettings || state.matchSettings.progressiveBlurEnabled !== true) return false;
    if (cq.isCharades || cq.revealed) return false;
    if (cq.isDailyDouble && cq.dailyDoublePhase === "wager") return false;
    if (cq.hiddenTwist === "call-out" && cq.callOutPhase === "pick") return false;
    const vType = String(cq.visualType || "normal").trim().toLowerCase() || "normal";
    if (SPECIALIZED_VISUAL_TYPES_NO_PROGRESSIVE_BLUR.has(vType)) return false;
    return Boolean(normalizeAssetPath(cq.question.questionImage));
  }

  function applyProgressiveBlurVisualState(clarityPct, blurPx, scaleVal, isComplete) {
    if (dom.modalQuestionImage) {
      if (isComplete) {
        dom.modalQuestionImage.style.filter = "none";
        dom.modalQuestionImage.style.removeProperty("transform");
      } else {
        dom.modalQuestionImage.style.filter = `blur(${blurPx.toFixed(1)}px)`;
        dom.modalQuestionImage.style.transform = `scale(${scaleVal.toFixed(4)})`;
      }
    }
    if (dom.visualImageStage) {
      dom.visualImageStage.classList.toggle("is-progressive-blur-active", !isComplete);
    }
    if (dom.progressiveBlurPct) {
      dom.progressiveBlurPct.textContent = `${clarityPct}%`;
    }
    if (dom.progressiveBlurFill) {
      dom.progressiveBlurFill.style.width = `${clarityPct}%`;
    }
    if (dom.progressiveBlurBonusPill) {
      const bonusOpen = clarityPct < PROGRESSIVE_BLUR_BONUS_CUTOFF_PCT;
      dom.progressiveBlurBonusPill.textContent = bonusOpen ? "+100 بونص مبكر" : "اكتمل الوضوح";
      dom.progressiveBlurBonusPill.classList.toggle("is-active", bonusOpen);
      dom.progressiveBlurBonusPill.classList.toggle("is-completed", !bonusOpen);
    }
    if (dom.btnInstantClearBlur) {
      dom.btnInstantClearBlur.hidden = isComplete;
      dom.btnInstantClearBlur.disabled = isComplete;
    }
  }

  function stopProgressiveBlurReveal({ clearImage = true, manual = false, hideBar = false, fromReveal = false } = {}) {
    cancelProgressiveBlurHandles();

    const cq = state.currentQ;
    const pb = cq && cq.progressiveBlur ? cq.progressiveBlur : null;
    const hadStageActive = Boolean(
      dom.visualImageStage && dom.visualImageStage.classList.contains("is-progressive-blur-active")
    );
    if (pb) {
      if (pb.rafId !== null && pb.rafId !== undefined) {
        cancelAnimationFrame(pb.rafId);
        pb.rafId = null;
      }
      if (pb.intervalId !== null && pb.intervalId !== undefined) {
        clearInterval(pb.intervalId);
        pb.intervalId = null;
      }
      if (manual) {
        pb.clearedManually = true;
        pb.earlyBonusLocked = false;
        pb.clarityPct = 100;
        pb.active = false;
      } else if (fromReveal) {
        if (pb.active && !pb.clearedManually && pb.clarityPct < PROGRESSIVE_BLUR_BONUS_CUTOFF_PCT) {
          pb.earlyBonusLocked = true;
        }
        pb.active = false;
      } else {
        pb.active = false;
      }
    }

    if (clearImage && (pb || hadStageActive) && dom.modalQuestionImage) {
      if (dom.visualImageStage) {
        dom.visualImageStage.classList.add("no-visual-transition");
      }
      dom.modalQuestionImage.style.filter = "none";
      dom.modalQuestionImage.style.removeProperty("transform");
      // تفريغ فوري للحساب البصري لمنع أي انتقال 700ms عند التصفية الفورية أو كشف الإجابة
      void dom.modalQuestionImage.offsetWidth;
      if (dom.visualImageStage) {
        dom.visualImageStage.classList.remove("is-progressive-blur-active", "no-visual-transition");
      }
    } else if (dom.visualImageStage) {
      dom.visualImageStage.classList.remove("is-progressive-blur-active");
    }

    if (dom.progressiveBlurBar) {
      if (hideBar) {
        dom.progressiveBlurBar.hidden = true;
      } else if (!dom.progressiveBlurBar.hidden && clearImage) {
        if (dom.progressiveBlurPct) dom.progressiveBlurPct.textContent = "100%";
        if (dom.progressiveBlurFill) dom.progressiveBlurFill.style.width = "100%";
        if (dom.btnInstantClearBlur) {
          dom.btnInstantClearBlur.hidden = true;
          dom.btnInstantClearBlur.disabled = true;
        }
        if (dom.progressiveBlurBonusPill) {
          const keepEarlyBadge = Boolean(pb && pb.earlyBonusLocked && !manual);
          dom.progressiveBlurBonusPill.textContent = keepEarlyBadge ? "+100 بونص مبكر" : "اكتمل الوضوح";
          dom.progressiveBlurBonusPill.classList.toggle("is-active", keepEarlyBadge);
          dom.progressiveBlurBonusPill.classList.toggle("is-completed", !keepEarlyBadge);
        }
      }
    }

    if (cq) {
      updateSingleImageZoomability();
    }
  }

  function startProgressiveBlurReveal(cq) {
    cancelProgressiveBlurHandles();
    if (!isEligibleForProgressiveBlur(cq)) {
      if (cq) cq.progressiveBlur = null;
      if (dom.progressiveBlurBar) dom.progressiveBlurBar.hidden = true;
      return;
    }

    const pb = {
      active: true,
      clarityPct: 0,
      clearedManually: false,
      earlyBonusLocked: false,
      startTs: 0,
      rafId: null,
      intervalId: null
    };
    cq.progressiveBlur = pb;

    if (dom.progressiveBlurBar) {
      dom.progressiveBlurBar.hidden = false;
    }
    applyProgressiveBlurVisualState(0, PROGRESSIVE_BLUR_MAX_PX, 1.03, false);
    updateSingleImageZoomability();

    const stepFrame = (elapsedMs) => {
      if (!state.currentQ || state.currentQ !== cq || cq.progressiveBlur !== pb || !pb.active) {
        cancelProgressiveBlurHandles();
        return;
      }
      const progress = Math.min(1, Math.max(0, elapsedMs / PROGRESSIVE_BLUR_DURATION_MS));
      const clarityPct = Math.round(progress * 100);
      pb.clarityPct = clarityPct;
      const blurPx = PROGRESSIVE_BLUR_MAX_PX * (1 - progress);
      const scaleVal = 1 + 0.03 * (1 - progress);
      const isComplete = progress >= 1;

      applyProgressiveBlurVisualState(clarityPct, blurPx, scaleVal, isComplete);

      if (isComplete) {
        cancelProgressiveBlurHandles();
        pb.active = false;
        pb.rafId = null;
        pb.intervalId = null;
        updateSingleImageZoomability();
      }
    };

    const beginCountdown = () => {
      if (!state.currentQ || state.currentQ !== cq || cq.progressiveBlur !== pb || !pb.active) {
        return;
      }
      pb.startTs = performance.now();
      stepFrame(0);

      if (isReducedMotionPreferred()) {
        const id = setInterval(() => {
          if (!state.currentQ || state.currentQ !== cq || cq.progressiveBlur !== pb || !pb.active) {
            clearInterval(id);
            if (activeProgressiveBlurIntervalId === id) activeProgressiveBlurIntervalId = null;
            return;
          }
          stepFrame(performance.now() - pb.startTs);
        }, 1000);
        pb.intervalId = id;
        activeProgressiveBlurIntervalId = id;
      } else {
        const tick = (now) => {
          if (!state.currentQ || state.currentQ !== cq || cq.progressiveBlur !== pb || !pb.active) {
            pb.rafId = null;
            return;
          }
          stepFrame(now - pb.startTs);
          if (pb.active) {
            const nextId = requestAnimationFrame(tick);
            pb.rafId = nextId;
            activeProgressiveBlurRafId = nextId;
          }
        };
        const firstId = requestAnimationFrame(tick);
        pb.rafId = firstId;
        activeProgressiveBlurRafId = firstId;
      }
    };

    const imgEl = dom.modalQuestionImage;
    if (imgEl && imgEl.getAttribute("src") && imgEl.complete && imgEl.naturalWidth > 0) {
      beginCountdown();
    } else if (imgEl) {
      const onImgLoad = () => {
        if (activeProgressiveBlurLoadHandler === onImgLoad) {
          imgEl.removeEventListener("load", onImgLoad);
          activeProgressiveBlurLoadHandler = null;
        }
        if (activeProgressiveBlurErrorHandler) {
          imgEl.removeEventListener("error", activeProgressiveBlurErrorHandler);
          activeProgressiveBlurErrorHandler = null;
        }
        beginCountdown();
      };
      const onImgError = () => {
        stopProgressiveBlurReveal({ clearImage: true, hideBar: true });
      };
      activeProgressiveBlurLoadHandler = onImgLoad;
      activeProgressiveBlurErrorHandler = onImgError;
      imgEl.addEventListener("load", onImgLoad, { once: true });
      imgEl.addEventListener("error", onImgError, { once: true });
    }
  }

  function reduceBlurLevel() {
    if (
      !state.currentQ ||
      state.currentQ.visualType !== "blur" ||
      state.currentQ.revealed ||
      state.currentQ.blurReduced
    ) {
      return;
    }
    state.currentQ.blurReduced = true;
    dom.visualImageStage.classList.add("blur-reduced");
    dom.btnReduceBlur.disabled = true;
    dom.btnReduceBlur.innerHTML = `${uiIcon("check")}<span>تم تخفيف التغبيش (${escapeHtml(String(state.currentQ.halfBlur))}px)</span>`;
    if (window.SeenJeemAudio) {
      window.SeenJeemAudio.playTick(false);
    }
    renderHostCockpitUI();
    persistActiveMatch();
  }

  function reduceZoomLevel() {
    if (
      !state.currentQ ||
      state.currentQ.visualType !== "zoom" ||
      state.currentQ.revealed ||
      state.currentQ.zoomReduced
    ) {
      return;
    }
    state.currentQ.zoomReduced = true;
    dom.visualImageStage.classList.add("zoom-reduced");
    dom.btnReduceZoom.disabled = true;
    dom.btnReduceZoom.innerHTML = `${uiIcon("check")}<span>تم تخفيف الزوم (${escapeHtml(String(state.currentQ.halfZoom))}×)</span>`;
    if (window.SeenJeemAudio) {
      window.SeenJeemAudio.playTick(false);
    }
    renderHostCockpitUI();
    persistActiveMatch();
  }

  function retryCurrentQuestionImage() {
    if (!state.currentQ) return;
    state.questionImageRetryCount++;
    if (state.currentQ.visualType === "memory" && state.memoryPhase === "loading") {
      startMemoryViewingPhase(true);
      return;
    }
    loadQuestionStageImage(state.currentQ.question.questionImage, {
      retryAttempt: state.questionImageRetryCount,
      loadingLabel: "جاري إعادة تحميل الصورة...",
      isMemory: false,
      onLoaded: () => {
        if (isEligibleForProgressiveBlur(state.currentQ)) {
          startProgressiveBlurReveal(state.currentQ);
        } else {
          updateSingleImageZoomability();
        }
      },
      onError: () => {
        stopProgressiveBlurReveal({ clearImage: true, hideBar: true });
      }
    });
  }

  /**
   * تهيئة وتحديث عرض السؤال الحالي (نصي / بصري / وضع من غير كلام) والمؤقت المرتبط به
   */
  function applyCurrentQuestionStage(restoredState = null) {
    if (!state.currentQ) return;
    const cq = state.currentQ;
    const slot = cq.slot;
    const q = cq.question;

    stopTimerInterval();
    resetVisualModalState();

    const rawVisualType =
      typeof q.visualType === "string" ? q.visualType.trim().toLowerCase() : "normal";
    const isWhoAmI = isWhoAmIQuestion(q, cq.category);
    const isMemoryDetected = Boolean(
      !isWhoAmI &&
      (rawVisualType === "memory" ||
        (window.AlMaidanSmartImage &&
          typeof window.AlMaidanSmartImage.isMemoryQuestion === "function" &&
          window.AlMaidanSmartImage.isMemoryQuestion(q, cq.category)))
    );
    const visualType = isWhoAmI
      ? "who-am-i"
      : isMemoryDetected
        ? "memory"
        : Object.prototype.hasOwnProperty.call(VISUAL_TYPE_META, rawVisualType)
          ? rawVisualType
          : "normal";

    const parsedBlur = Number(q.blurLevel);
    // معايرة شدة التغبيش لتبقى قابلة للتخمين (تخفيف قيم الشيت العالية 18-24px إلى نطاق متوازن 6-12px)
    const rawBlur =
      Number.isFinite(parsedBlur) && parsedBlur > 0 ? Math.round(parsedBlur * 0.55) : DEFAULT_BLUR_LEVEL;
    const blurLevel = Math.max(6, Math.min(12, rawBlur));
    const halfBlur = Math.max(2, Math.round(blurLevel * 0.45));

    const parsedZoom = Number(q.zoomLevel);
    const zoomLevel =
      Number.isFinite(parsedZoom) && parsedZoom > 1 ? parsedZoom : DEFAULT_ZOOM_LEVEL;
    const halfZoom = Math.max(1.5, Math.round((zoomLevel / 2) * 10) / 10);

    const safeOriginRes = sanitizer.sanitizeZoomOrigin(q.zoomOrigin);
    const zoomOrigin = safeOriginRes.value || "center";

    cq.visualType = visualType;
    cq.blurLevel = blurLevel;
    cq.halfBlur = halfBlur;
    cq.zoomLevel = zoomLevel;
    cq.halfZoom = halfZoom;
    cq.zoomOrigin = zoomOrigin;
    cq.isCharades = isCharadesQuestion(cq.category, q);

    const ownerTeam = state.teams[cq.activeTeamAtOpen] || state.teams[0];
    dom.modalCategoryIcon.innerHTML = getCategorySvgIcon(cq.category);
    dom.modalCategoryName.textContent = cq.category.name;

    const isVideoQ =
      visualType === "video" ||
      Boolean((q.videoId && String(q.videoId).trim()) || (q.videoUrl && String(q.videoUrl).trim()));
    if (cq.isCharades) {
      dom.modalVisualTypePill.innerHTML = `${uiIcon("drama")}<span>وضع التمثيل الصامت</span>`;
      dom.modalVisualTypePill.hidden = false;
    } else if (isVideoQ) {
      const vCfg =
        window.AlMaidanVideoScenePlayer && typeof window.AlMaidanVideoScenePlayer.resolveVideoConfig === "function"
          ? window.AlMaidanVideoScenePlayer.resolveVideoConfig(q)
          : { badgeIcon: "🎬", badgeLabel: q.videoMode === "complete-scene" ? "أكمل المشهد" : "سؤال فيديو" };
      const headerLabel = vCfg.badgeLabel === "سؤال على المشهد" ? "سؤال فيديو" : vCfg.badgeLabel;
      dom.modalVisualTypePill.innerHTML = `${uiIcon("film")}<span>${escapeHtml(headerLabel)}</span>`;
      dom.modalVisualTypePill.hidden = false;
    } else {
      const visualMeta = VISUAL_TYPE_META[visualType];
      if (visualMeta) {
        dom.modalVisualTypePill.innerHTML = `${uiIcon(visualMeta.iconName || "sparkles")}<span>${escapeHtml(visualMeta.label)}</span>`;
        dom.modalVisualTypePill.hidden = false;
      }
    }

    const isMemoryWithImage =
      !cq.isCharades && visualType === "memory" && Boolean(normalizeAssetPath(q.questionImage));

    if (cq.isCharades) {
      // تفعيل واجهة CharadesQuestionView تلقائياً
      if (dom.questionBodyBox) dom.questionBodyBox.classList.add("is-charades-mode");
      dom.modalQuestionText.hidden = true;
      loadQuestionStageImage("");
      if (dom.charadesView) dom.charadesView.hidden = false;

      const parsedHeader = parseCharadesHeader(q.question, q.answer, cq.category.name);
      if (dom.charadesEyebrowText) dom.charadesEyebrowText.textContent = parsedHeader.eyebrow;
      if (dom.charadesTopicTitle) dom.charadesTopicTitle.textContent = parsedHeader.topic;
      if (dom.charadesWordCountPill) {
        dom.charadesWordCountPill.innerHTML = `${uiIcon("hash")}<span>عدد الكلمات: ${escapeHtml(parsedHeader.wordCount)}</span>`;
      }
      hideCharadesSecret();
    } else {
      const visClean = getVisualSanitizedQuestion(q, cq.category);
      const shouldHideQuestionForMemoryPreview = Boolean(
        isMemoryWithImage &&
        !(restoredState && (restoredState.memoryPhase === "question" || restoredState.revealed))
      );
      if (shouldHideQuestionForMemoryPreview) {
        dom.modalQuestionText.textContent = "";
        dom.modalQuestionText.hidden = true;
      } else {
        dom.modalQuestionText.textContent = isWhoAmI ? cleanWhoAmIQuestionText(q.question, q) : (visClean.cleanQuestion || q.question);
        dom.modalQuestionText.hidden = false;
      }

      if (visualType === "audio") {
        loadQuestionStageImage("");
        setupAudioChallengeForQuestion(q);
      } else if (visualType === "video" || (q.videoId && String(q.videoId).trim()) || (q.videoUrl && String(q.videoUrl).trim())) {
        loadQuestionStageImage("");
        setupVideoSceneForQuestion(q, {
          autoPlay:
            !(cq.isDailyDouble && cq.dailyDoublePhase === "wager") &&
            !(cq.hiddenTwist === "call-out" && cq.callOutPhase === "pick") &&
            !(restoredState && restoredState.revealed)
        });
      } else if (visualType === "spot-diff") {
        loadQuestionStageImage("");
        renderDifferencesLiveUI();
        renderSpotDiffGallery(q.images);
      } else if (visualType === "differences") {
        renderDifferencesLiveUI();
        if (q.questionImage) {
          loadQuestionStageImage(q.questionImage, {
            retryAttempt: 0,
            loadingLabel: "جاري تحميل صورة الفروقات...",
            isMemory: false,
            onLoaded: () => {
              updateSingleImageZoomability();
            }
          });
        } else {
          loadQuestionStageImage("");
        }
      } else if (visualType === "multi-image") {
        loadQuestionStageImage("");
        renderMultiImageConnectionGallery(q.images, Boolean(q.showPlus));
      } else if (!isMemoryWithImage) {
        dom.visualImageStage.classList.add("no-visual-transition");

        if (visualType === "blur") {
          dom.visualImageStage.style.setProperty("--blur-amount", `${blurLevel}px`);
          dom.visualImageStage.style.setProperty("--blur-half", `${halfBlur}px`);
          dom.visualImageStage.classList.add("visual-mode-blur");
          if (cq.blurReduced) {
            dom.visualImageStage.classList.add("blur-reduced");
            dom.btnReduceBlur.disabled = true;
            dom.btnReduceBlur.innerHTML = `${uiIcon("check")}<span>تم تخفيف التغبيش (${escapeHtml(String(halfBlur))}px)</span>`;
          }
          dom.blurControlsWrap.hidden = false;
        } else if (visualType === "zoom") {
          dom.visualImageStage.style.setProperty("--zoom-amount", String(zoomLevel));
          dom.visualImageStage.style.setProperty("--zoom-half", String(halfZoom));
          dom.visualImageStage.classList.add("visual-mode-zoom");
          dom.modalQuestionImage.style.transformOrigin = zoomOrigin;
          if (cq.zoomReduced) {
            dom.visualImageStage.classList.add("zoom-reduced");
            dom.btnReduceZoom.disabled = true;
            dom.btnReduceZoom.innerHTML = `${uiIcon("check")}<span>تم تخفيف الزوم (${escapeHtml(String(halfZoom))}×)</span>`;
          }
          dom.zoomControlsWrap.hidden = false;
        } else if (visualType === "invert") {
          dom.visualImageStage.classList.add("visual-mode-invert");
        } else if (visualType === "silhouette") {
          dom.visualImageStage.classList.add("visual-mode-silhouette");
        }

        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            dom.visualImageStage.classList.remove("no-visual-transition");
          });
        });

        if (q.questionImage) {
          const willUseProgressiveBlur =
            !(restoredState && restoredState.revealed) && isEligibleForProgressiveBlur(cq);
          if (willUseProgressiveBlur) {
            dom.visualImageStage.classList.add("is-progressive-blur-active");
            dom.modalQuestionImage.style.filter = `blur(${PROGRESSIVE_BLUR_MAX_PX.toFixed(1)}px)`;
            dom.modalQuestionImage.style.transform = "scale(1.03)";
          }
          loadQuestionStageImage(q.questionImage, {
            retryAttempt: 0,
            loadingLabel: "جاري تحميل صورة السؤال...",
            isMemory: false,
            onLoaded: () => {
              if (willUseProgressiveBlur && state.currentQ === cq) {
                startProgressiveBlurReveal(cq);
              } else {
                updateSingleImageZoomability();
              }
            },
            onError: () => {
              if (willUseProgressiveBlur) {
                stopProgressiveBlurReveal({ clearImage: true, hideBar: true });
              }
            }
          });
        } else {
          loadQuestionStageImage("");
        }
      }
    }

    dom.answerSection.hidden = true;
    dom.btnCancelQuestion.hidden = false;
    loadAnswerStageImage("");

    if (dom.btnRevealAnswerLabel) {
      dom.btnRevealAnswerLabel.textContent = cq.isCharades
        ? "إظهار الإجابة للجميع"
        : "إظهار الإجابة";
    }
    if (dom.btnWrongAnswerLabel) {
      if (
        cq.hiddenTwist === "call-out" &&
        cq.callOutPhase === "active" &&
        Number.isInteger(cq.callOutTargetIdx) &&
        state.teams[cq.callOutTargetIdx]
      ) {
        dom.btnWrongAnswerLabel.textContent = `أخطأ المنافس (${state.teams[cq.callOutTargetIdx].name}) — النقاط لصاحب التحدي`;
      } else {
        dom.btnWrongAnswerLabel.textContent = `إجابة خاطئة (${ownerTeam.name})`;
      }
    }

    if (restoredState && restoredState.revealed) {
      revealAnswer(true);
      return;
    }

    const isCallOutPick = Boolean(cq.hiddenTwist === "call-out" && cq.callOutPhase === "pick");

    // ضبط المؤقت والمرحلة الحالية
    if ((cq.isDailyDouble && cq.dailyDoublePhase === "wager") || isCallOutPick) {
      stopTimerInterval();
      stopMemoryInterval();
      state.timerRunning = false;
      state.timerRemaining = getConfiguredMainTimerSeconds() || MAIN_TIMER_SECONDS;
      state.timerMax = state.timerRemaining;
      state.timerMode = "main";
    } else if (cq.phase === "steal-active") {
      const stealMax = state.matchSettings.stealTimerSeconds || 15;
      const rem =
        restoredState && Number.isFinite(Number(restoredState.timerRemaining))
          ? Math.max(0, Math.floor(Number(restoredState.timerRemaining)))
          : stealMax;
      state.timerMax = stealMax;
      state.timerRemaining = rem;
      state.timerMode = rem > 0 ? "steal" : "ended";
      const shouldRun =
        restoredState && restoredState.timerRunning !== undefined
          ? Boolean(restoredState.timerRunning) && rem > 0
          : rem > 0;
      if (shouldRun) {
        startTimer(rem, "steal");
      } else {
        state.timerRunning = false;
        renderTimerUI();
      }
      if (cq.stealPeekedAnswer) {
        populateAnswerCardContent(q, visualType);
        dom.answerSection.hidden = false;
      }
    } else if (cq.blitzTrapActive && cq.phase === "answering") {
      const blitzRem =
        restoredState && Number.isFinite(Number(restoredState.timerRemaining))
          ? Math.max(0, Math.min(BLITZ_TRAP_TIMER_SECONDS, Math.floor(Number(restoredState.timerRemaining))))
          : BLITZ_TRAP_TIMER_SECONDS;
      const shouldRunBlitz =
        restoredState && restoredState.timerRunning !== undefined
          ? Boolean(restoredState.timerRunning) && blitzRem > 0
          : blitzRem > 0;
      if (shouldRunBlitz) {
        startTimer(blitzRem, "blitz-trap");
      } else {
        state.timerMax = BLITZ_TRAP_TIMER_SECONDS;
        state.timerRemaining = blitzRem;
        state.timerMode = blitzRem === 0 ? "ended" : "blitz-trap";
        state.timerRunning = false;
        renderTimerUI();
      }
    } else if (cq.isCharades) {
      const dur = cq.charadesDuration || getDefaultCharadesSeconds(slot.points);
      cq.charadesDuration = dur;
      const rem =
        restoredState && Number.isFinite(Number(restoredState.timerRemaining))
          ? Math.max(0, Math.floor(Number(restoredState.timerRemaining)))
          : dur;
      state.timerMax = dur;
      state.timerRemaining = rem;
      state.timerMode = rem === 0 && cq.charadesTimerStarted ? "ended" : "charades";
      const shouldRun = Boolean(restoredState && restoredState.timerRunning && rem > 0);
      if (shouldRun) {
        cq.charadesTimerStarted = true;
        startTimer(rem, "charades");
      } else {
        state.timerRunning = false;
        renderTimerUI();
      }
    } else if (isMemoryWithImage) {
      if (restoredState && restoredState.memoryPhase === "question") {
        state.memoryPhase = "question";
        if (dom.memoryLockedPanel) dom.memoryLockedPanel.hidden = false;
        const configuredMain = getConfiguredMainTimerSeconds();
        if (restoredState.timerMode === "unlimited" || configuredMain === 0) {
          startMainQuestionTimer();
        } else {
          const rem =
            Number.isFinite(Number(restoredState.timerRemaining))
              ? Math.max(0, Math.floor(Number(restoredState.timerRemaining)))
              : configuredMain;
          if (rem > 0) {
            startTimer(rem, restoredState.timerMode || "main");
          } else {
            state.timerRemaining = 0;
            state.timerMax = configuredMain;
            state.timerMode = "ended";
            state.timerRunning = false;
            renderTimerUI();
          }
        }
      } else {
        startMemoryViewingPhase(false, resolveMemorySecondsForQuestion(q));
      }
    } else if (visualType === "video" && !restoredState) {
      // إيقاف المؤقت تلقائياً أثناء تشغيل مقطع الفيديو والبدء التلقائي فور انتهاء المقطع عند endTime
      const configuredMain = getConfiguredMainTimerSeconds();
      stopTimerInterval();
      state.timerRunning = false;
      state.timerMax = configuredMain > 0 ? configuredMain : MAIN_TIMER_SECONDS;
      state.timerRemaining = configuredMain > 0 ? configuredMain : 0;
      state.timerMode = configuredMain === 0 ? "unlimited" : "waiting-video";
      state.timerStatus = "paused";
      state.videoScene.timerPendingVideoEnd = true;
      renderTimerUI();
    } else {
      const configuredMain = getConfiguredMainTimerSeconds();
      const restoredIsUnlimited =
        restoredState && restoredState.timerMode === "unlimited";
      const isUnlimitedMain =
        cq.phase !== "steal-active" && (restoredIsUnlimited || (!restoredState && configuredMain === 0));

      if (isUnlimitedMain) {
        startMainQuestionTimer();
      } else {
        const startSecs =
          restoredState && Number.isFinite(Number(restoredState.timerRemaining))
            ? Math.max(0, Math.floor(Number(restoredState.timerRemaining)))
            : configuredMain;
        const startMode =
          restoredState && typeof restoredState.timerMode === "string"
            ? restoredState.timerMode
            : "main";
        const shouldRun =
          restoredState && restoredState.timerRunning !== undefined
            ? Boolean(restoredState.timerRunning) && startSecs > 0
            : startSecs > 0 && cq.phase === "answering";

        if (shouldRun) {
          startTimer(startSecs, startMode);
        } else {
          state.timerRemaining = startSecs;
          state.timerMax = Math.max(startSecs, configuredMain || MAIN_TIMER_SECONDS);
          state.timerMode = startSecs === 0 ? "ended" : startMode;
          state.timerRunning = false;
          renderTimerUI();
        }
      }
    }

    closeFlagDrawer();
    renderQuestionFlagUI();
    updateQuestionPointsAndBanners();
    updateTacticalControlsUI();
    updateModalPhaseUI();
  }

  function openQuestionModal(catIdx, colKey, slotIdx, restoredOpenState = null) {
    clearClosingRevealTimer();
    const boardCat = state.boardCategories[catIdx];
    const slot = boardCat && boardCat[colKey] && boardCat[colKey][slotIdx];
    if (!slot || slot.played || !slot.question) return;

    // 1) حفظ اللقطة الأصلية قبل خصم بطاقة 2x أو أي تعديل داخل السؤال لصالح التراجع الدقيق (Undo Stack)
    state.preQuestionSnapshot =
      restoredOpenState && restoredOpenState.preQuestionSnapshot
        ? {
            teams: cloneTeamsState(restoredOpenState.preQuestionSnapshot.teams),
            activeTurn: normalizeTurnIndex(
              restoredOpenState.preQuestionSnapshot.activeTurn,
              state.teams.length
            ),
            doubleArmed: false,
            answeredThisRound: Number(restoredOpenState.preQuestionSnapshot.answeredThisRound) || 0,
            originalQuestion: restoredOpenState.preQuestionSnapshot.originalQuestion
              ? cloneQuestion(restoredOpenState.preQuestionSnapshot.originalQuestion)
              : cloneQuestion(slot.question),
            originalRecycled: Boolean(
              restoredOpenState.preQuestionSnapshot.originalRecycled !== undefined
                ? restoredOpenState.preQuestionSnapshot.originalRecycled
                : slot.recycled
            ),
            originalPreviouslyPlayed: Boolean(
              restoredOpenState.preQuestionSnapshot.originalPreviouslyPlayed !== undefined
                ? restoredOpenState.preQuestionSnapshot.originalPreviouslyPlayed
                : slot.previouslyPlayed
            )
          }
        : {
            teams: cloneTeamsState(),
            activeTurn: state.activeTurn,
            doubleArmed: false,
            answeredThisRound: state.answeredThisRound,
            momentum: cloneMomentumState(),
            originalQuestion: cloneQuestion(slot.question),
            originalRecycled: Boolean(slot.recycled),
            originalPreviouslyPlayed: Boolean(slot.previouslyPlayed)
          };

    const activeTeamAtOpen =
      restoredOpenState && Number.isInteger(restoredOpenState.activeTeamAtOpen)
        ? normalizeTurnIndex(restoredOpenState.activeTeamAtOpen, state.teams.length)
        : state.activeTurn;

    const ownerTeam = state.teams[activeTeamAtOpen];
    const isDailyDouble = Boolean(
      (restoredOpenState && restoredOpenState.isDailyDouble) || slot.isDailyDouble
    );
    const rawSlotTwist =
      !isDailyDouble &&
      (slot.hiddenTwist === "blitz-trap" || slot.hiddenTwist === "call-out")
        ? slot.hiddenTwist
        : null;
    const rawTwist =
      !isDailyDouble &&
      restoredOpenState &&
      (restoredOpenState.hiddenTwist === "blitz-trap" ||
        restoredOpenState.hiddenTwist === "call-out")
        ? restoredOpenState.hiddenTwist
        : rawSlotTwist;
    const hiddenTwist = rawTwist === "call-out" && state.teams.length < 2 ? null : rawTwist;
    const blitzTrapActive = hiddenTwist === "blitz-trap";
    const isCallOut = hiddenTwist === "call-out";
    const basePoints = Number(slot.question.points) || Number(slot.points) || 400;
    const ddMaxWager = Math.max(ownerTeam ? Number(ownerTeam.score) || 0 : 0, basePoints * 2, 100);
    const ddDefaultWager = Math.min(ddMaxWager, Math.max(100, basePoints));
    let doubleActive = false;
    let refundedDoubleForDailyDouble = false;
    let refundedDoubleForTwist = false;

    if (restoredOpenState) {
      doubleActive = Boolean(
        !isDailyDouble &&
          !blitzTrapActive &&
          !isCallOut &&
          (restoredOpenState.doubleActive ||
            (Array.isArray(restoredOpenState.usedLifelinesHere) &&
              restoredOpenState.usedLifelinesHere.includes("double")))
      );
    } else if (state.doubleArmed && isDailyDouble) {
      // حماية بطاقة 2x: لا تُستهلك إذا تزامن تفعيلها مع مربع ذهبي مخفي
      state.doubleArmed = false;
      doubleActive = false;
      refundedDoubleForDailyDouble = true;
      renderScoreboard();
      updateUndoButtonUI();
    } else if (state.doubleArmed && (blitzTrapActive || isCallOut)) {
      // حماية بطاقة 2x: لا تُستهلك عند فتح فخ البرق المضاعف أو فخ تحدّاني بالاسم
      state.doubleArmed = false;
      doubleActive = false;
      refundedDoubleForTwist = true;
      renderScoreboard();
      updateUndoButtonUI();
    } else if (state.doubleArmed && ownerTeam && ownerTeam.powerups && ownerTeam.powerups.doubleLeft > 0) {
      // قاعدة التفعيل العادلة: خصم بطاقة 2x تلقائياً فور فتح السؤال
      ownerTeam.powerups.doubleLeft = Math.max(0, ownerTeam.powerups.doubleLeft - 1);
      ownerTeam.lifelines.double = ownerTeam.powerups.doubleLeft === 0;
      state.doubleArmed = false;
      doubleActive = true;
      renderScoreboard();
      updateUndoButtonUI();
    }

    const isCharades = isCharadesQuestion(boardCat.category, slot.question);
    const defaultCharadesDur = getDefaultCharadesSeconds(slot.question.points);

    const restoredCallOutTarget =
      isCallOut &&
      restoredOpenState &&
      Number.isInteger(restoredOpenState.callOutTargetIdx) &&
      restoredOpenState.callOutTargetIdx >= 0 &&
      restoredOpenState.callOutTargetIdx < state.teams.length &&
      restoredOpenState.callOutTargetIdx !== activeTeamAtOpen
        ? restoredOpenState.callOutTargetIdx
        : null;

    state.currentQ = {
      catIdx,
      colKey,
      slotIdx,
      slot,
      category: boardCat.category,
      question: slot.question,
      visualType: "normal",
      isDailyDouble,
      hiddenTwist,
      blitzTrapActive,
      callOutPhase:
        isCallOut
          ? restoredOpenState &&
            restoredOpenState.callOutPhase === "active" &&
            restoredCallOutTarget !== null
            ? "active"
            : "pick"
          : null,
      callOutTargetIdx: restoredCallOutTarget,
      dailyDoublePhase:
        isDailyDouble
          ? restoredOpenState && restoredOpenState.dailyDoublePhase === "question"
            ? "question"
            : "wager"
          : "question",
      dailyDoubleWager:
        isDailyDouble && restoredOpenState && Number(restoredOpenState.dailyDoubleWager) >= 100
          ? Number(restoredOpenState.dailyDoubleWager)
          : ddDefaultWager,
      dailyDoubleMaxWager:
        isDailyDouble && restoredOpenState && Number(restoredOpenState.dailyDoubleMaxWager) >= 100
          ? Number(restoredOpenState.dailyDoubleMaxWager)
          : ddMaxWager,
      isCharades,
      charadesDuration:
        restoredOpenState && Number(restoredOpenState.charadesDuration)
          ? Number(restoredOpenState.charadesDuration)
          : defaultCharadesDur,
      charadesTimerStarted: Boolean(restoredOpenState && restoredOpenState.charadesTimerStarted),
      blurLevel: DEFAULT_BLUR_LEVEL,
      halfBlur: Math.round(DEFAULT_BLUR_LEVEL / 2),
      blurReduced: Boolean(restoredOpenState && restoredOpenState.blurReduced),
      zoomLevel: DEFAULT_ZOOM_LEVEL,
      halfZoom: 2,
      zoomOrigin: "center",
      zoomReduced: Boolean(restoredOpenState && restoredOpenState.zoomReduced),
      differencesFound: Math.max(0, Math.floor(Number(restoredOpenState && restoredOpenState.differencesFound) || 0)),
      answerImageMode: (restoredOpenState && restoredOpenState.answerImageMode) || "answer",
      doubleActive,
      hintUsed: Boolean(
        restoredOpenState && (restoredOpenState.hintUsed || restoredOpenState.hintShown)
      ),
      whoAmICluesRevealed: Math.max(
        0,
        Math.floor(Number(restoredOpenState && restoredOpenState.whoAmICluesRevealed) || 0)
      ),
      swappedOutIds:
        restoredOpenState && Array.isArray(restoredOpenState.swappedOutIds)
          ? restoredOpenState.swappedOutIds.slice()
          : [],
      activeTeamAtOpen,
      phase:
        restoredOpenState && typeof restoredOpenState.phase === "string"
          ? restoredOpenState.phase
          : "answering",
      stealConsumed: Boolean(restoredOpenState && restoredOpenState.stealConsumed),
      stealingTeamIdx:
        restoredOpenState && Number.isInteger(restoredOpenState.stealingTeamIdx)
          ? normalizeTurnIndex(restoredOpenState.stealingTeamIdx, state.teams.length)
          : getDefaultStealingTeamIndex(activeTeamAtOpen),
      stealPeekedAnswer: Boolean(restoredOpenState && restoredOpenState.stealPeekedAnswer),
      preStealSnapshot:
        restoredOpenState && restoredOpenState.preStealSnapshot
          ? restoredOpenState.preStealSnapshot
          : null,
      inModalSnapshots:
        restoredOpenState && Array.isArray(restoredOpenState.inModalSnapshots)
          ? restoredOpenState.inModalSnapshots.slice()
          : [],
      revealed: false
    };

    openModal(dom.questionModal);
    resetAllPlayState(false);
    applyCurrentQuestionStage(restoredOpenState);
    renderWirelessBuzzerBars();
    persistActiveMatch();

    if (!restoredOpenState) {
      if (isDailyDouble || blitzTrapActive || isCallOut) {
        triggerHaptic("special");
      } else {
        triggerHaptic("tap");
      }
      if (window.SeenJeemAudio) {
        if ((isDailyDouble || blitzTrapActive || isCallOut) && typeof window.SeenJeemAudio.playFanfare === "function") {
          window.SeenJeemAudio.playFanfare();
        } else {
          window.SeenJeemAudio.playTileOpen();
        }
      }
      if (
        blitzTrapActive &&
        window.TaaleelahGameFeel &&
        typeof window.TaaleelahGameFeel.showStinger === "function"
      ) {
        window.TaaleelahGameFeel.showStinger({ type: "blitz-trap" });
      } else if (
        isCallOut &&
        window.TaaleelahGameFeel &&
        typeof window.TaaleelahGameFeel.showStinger === "function"
      ) {
        window.TaaleelahGameFeel.showStinger({ type: "call-out" });
      } else if (
        basePoints >= 600 &&
        window.TaaleelahGameFeel &&
        typeof window.TaaleelahGameFeel.showStinger === "function"
      ) {
        window.TaaleelahGameFeel.showStinger({
          type: "high-stakes",
          title: "تحدي الـ 600 نقطة",
          subtitle: "إجابة حاسمة!",
          iconName: "flame"
        });
      }
    }
    if (refundedDoubleForDailyDouble) {
      showToast("تم استرجاع بطاقة 2x لأن السؤال مربع ذهبي!", "info");
    } else if (refundedDoubleForTwist) {
      showToast("تم حفظ رصيد بطاقة 2x لأن الخانة فخ خفي!", "info");
    }
  }

  function updateQuestionPointsAndBanners() {
    if (!state.currentQ) return;
    const cq = state.currentQ;
    const isWhoAmI = isWhoAmIQuestion(cq.question, cq.category);
    const basePoints = isWhoAmI ? Number(cq.question.points) || 600 : Number(cq.question.points) || 200;
    const discountedBase = computeDiscountedBasePoints(cq);
    const effectivePoints = computeEffectiveQuestionPoints(cq);
    const stealPoints = computeStealQuestionPoints(cq);
    const hintPenalty = state.matchSettings.hintEnabled ? Number(state.matchSettings.hintPenalty) || 0 : 0;
    const whoAmIRevealed = Math.max(0, Math.floor(Number(cq.whoAmICluesRevealed) || 0));
    const whoAmIPenalty = isWhoAmI ? getWhoAmICluePenalty(cq.question) : 0;
    const hasHintDiscount = isWhoAmI
      ? Boolean(whoAmIRevealed > 0 && discountedBase < basePoints)
      : Boolean(cq.hintUsed && hintPenalty > 0);

    dom.modalPointsPill.classList.remove(
      "pts-200",
      "pts-400",
      "pts-600",
      "doubled",
      "discounted",
      "steal-pill"
    );
    if (basePoints >= 600) {
      dom.modalPointsPill.classList.add("pts-600");
    } else if (basePoints >= 400) {
      dom.modalPointsPill.classList.add("pts-400");
    } else {
      dom.modalPointsPill.classList.add("pts-200");
    }

    const isDoubled = Boolean(cq.doubleActive || cq.blitzTrapActive);

    if (cq.isDailyDouble && cq.dailyDoublePhase === "wager") {
      dom.modalPointsPill.classList.add("doubled");
      dom.modalPointsPill.innerHTML = `${uiIcon("star")}<span>مربع ذهبي (${basePoints})</span>`;
    } else if (cq.isDailyDouble) {
      dom.modalPointsPill.classList.add("doubled");
      dom.modalPointsPill.innerHTML = `${uiIcon("star")}<span>رهان: ${cq.dailyDoubleWager} نقطة</span>`;
    } else if (cq.hiddenTwist === "call-out" && cq.callOutPhase === "pick") {
      dom.modalPointsPill.classList.add("doubled");
      dom.modalPointsPill.innerHTML = `${uiIcon("swords")}<span>تحدّاني بالاسم (${basePoints})</span>`;
    } else if (cq.phase === "steal-active") {
      dom.modalPointsPill.classList.add("steal-pill");
      dom.modalPointsPill.innerHTML = `${uiIcon("flame")}<span>سرقة: +${stealPoints} نقطة</span>`;
    } else if (isDoubled && hasHintDiscount) {
      dom.modalPointsPill.classList.add("doubled", "discounted");
      dom.modalPointsPill.innerHTML = `<span class="pts-strike">${basePoints}</span><span>→</span><span class="pts-strike">${discountedBase}</span><span>→</span><strong>${effectivePoints} نقطة ${uiIcon("zap")}2x</strong>`;
    } else if (isDoubled) {
      dom.modalPointsPill.classList.add("doubled");
      dom.modalPointsPill.innerHTML = `<span class="pts-strike">${basePoints}</span><span>→</span><strong>${effectivePoints} نقطة ${uiIcon("zap")}2x</strong>`;
    } else if (hasHintDiscount) {
      dom.modalPointsPill.classList.add("discounted");
      dom.modalPointsPill.innerHTML = `<span class="pts-strike">${basePoints}</span><strong>${effectivePoints} نقطة</strong>`;
    } else {
      dom.modalPointsPill.textContent = `${basePoints} نقطة`;
    }

    const banners = [];
    if (cq.blitzTrapActive) {
      banners.push(
        `<div class="active-lifeline-banner banner-blitz-trap">${uiIcon("zap")}<span>فخ البرق المضاعف: 10 ثوانٍ مقابل ضعف النقاط 2x</span></div>`
      );
    } else if (
      cq.hiddenTwist === "call-out" &&
      cq.callOutPhase === "active" &&
      Number.isInteger(cq.callOutTargetIdx) &&
      state.teams[cq.callOutTargetIdx]
    ) {
      const challengerTeam = state.teams[cq.activeTeamAtOpen] || state.teams[0];
      const targetTeam = state.teams[cq.callOutTargetIdx];
      banners.push(
        `<div class="active-lifeline-banner banner-call-out">${uiIcon("swords")}<span>تحدّاني بالاسم: «${escapeHtml(
          targetTeam.name
        )}» يجيب الآن (عند الخطأ: +${CALLOUT_CHALLENGE_BONUS} بونص لـ «${escapeHtml(
          challengerTeam.name
        )}»)</span></div>`
      );
    } else if (cq.doubleActive) {
      if (cq.phase === "steal-active") {
        banners.push(
          `<div class="active-lifeline-banner banner-double">${uiIcon("zap")}<span>مضاعفة 2x كانت لصاحب الدور فقط (لا تنتقل في السرقة)</span></div>`
        );
      } else {
        const progression = hasHintDiscount
          ? `${basePoints} → ${discountedBase} → ${effectivePoints}`
          : `${basePoints} → ${effectivePoints}`;
        banners.push(
          `<div class="active-lifeline-banner banner-double">${uiIcon("zap")}<span>مضاعفة 2x نشطة (${progression} نقطة)</span></div>`
        );
      }
    }
    if (isWhoAmI && whoAmIRevealed > 0) {
      const totalDeducted = whoAmIRevealed * whoAmIPenalty;
      banners.push(
        `<div class="active-lifeline-banner banner-hint-discount">${uiIcon("detective")}<span>تم كشف ${whoAmIRevealed} تلميح (-${totalDeducted} نقطة) • المتبقي: ${discountedBase} نقطة</span></div>`
      );
    } else if (cq.hintUsed) {
      const pct = Math.round(hintPenalty * 100);
      banners.push(
        `<div class="active-lifeline-banner banner-hint-discount">${uiIcon("lightbulb")}<span>تلميح مُفعّل (${
          pct > 0 ? `خصم ${pct}%` : "مجاني"
        })</span></div>`
      );
    }

    if (banners.length > 0) {
      dom.activeLifelinesBanners.innerHTML = banners.join("");
      dom.activeLifelinesBanners.hidden = false;
    } else {
      dom.activeLifelinesBanners.innerHTML = "";
      dom.activeLifelinesBanners.hidden = true;
    }
  }

  function updateTacticalControlsUI() {
    if (!state.currentQ) return;
    const cq = state.currentQ;
    const q = cq.question;
    const ownerTeam = state.teams[cq.activeTeamAtOpen];
    const memoryLocked = isMemoryLockedPhase();
    const isAnswering = !cq.revealed && cq.phase === "answering" && !memoryLocked;

    // 1) فئة «من أنا؟» (تحدي الـ 600 نقطة): زر تلميحات متدرجة خاص وإخفاء زر التلميح القديم
    const isWhoAmI = isWhoAmIQuestion(q, cq.category);
    if (isWhoAmI) {
      dom.questionHintWrap.hidden = true;
      dom.questionHintBox.hidden = true;
      dom.questionHintBox.textContent = "";

      const clues = getWhoAmICluesList(q);
      const revealedCount = Math.max(0, Math.min(clues.length, Math.floor(Number(cq.whoAmICluesRevealed) || 0)));
      const remainingClues = Math.max(0, clues.length - revealedCount);
      const penalty = getWhoAmICluePenalty(q);

      if (dom.whoAmIClueWrap && dom.btnWhoAmIClue && dom.btnWhoAmIClueText) {
        if (clues.length > 0 && !memoryLocked) {
          dom.whoAmIClueWrap.hidden = false;
          if (remainingClues <= 0) {
            dom.btnWhoAmIClue.disabled = true;
            dom.btnWhoAmIClueText.textContent = "تم عرض جميع التلميحات";
          } else {
            dom.btnWhoAmIClue.disabled = !isAnswering;
            dom.btnWhoAmIClueText.textContent = `أظهر تلميح (-${penalty} نقطة) • متبقي ${remainingClues}`;
          }
        } else {
          dom.whoAmIClueWrap.hidden = true;
        }
      }

      if (dom.whoAmICluesList) {
        if (revealedCount > 0) {
          dom.whoAmICluesList.hidden = false;
          dom.whoAmICluesList.innerHTML = clues
            .slice(0, revealedCount)
            .map(
              (clueText, idx) => `
                <div class="who-am-i-clue-item">
                  <span class="who-am-i-clue-badge">تلميح ${idx + 1}</span>
                  <span class="who-am-i-clue-text">${escapeHtml(clueText)}</span>
                  <span class="who-am-i-clue-cost">-${penalty}</span>
                </div>
              `
            )
            .join("");
        } else {
          dom.whoAmICluesList.hidden = true;
          dom.whoAmICluesList.innerHTML = "";
        }
      }
    } else {
      if (dom.whoAmIClueWrap) dom.whoAmIClueWrap.hidden = true;
      if (dom.whoAmICluesList) {
        dom.whoAmICluesList.hidden = true;
        dom.whoAmICluesList.innerHTML = "";
      }

      // 1-ب) زر التلميح القياسي وبطاقته (يعرض hint + أي وصف صور مستخرج فقط عند الضغط، ولا يكشف explanation أبداً!)
      const hintText = getVisualSanitizedQuestion(q).mergedHint;
      const hasHint = hintText.length > 0;

      if (hasHint && (state.matchSettings.hintEnabled || cq.hintUsed) && !memoryLocked) {
        dom.questionHintWrap.hidden = false;
        const penaltyPct = Math.round((Number(state.matchSettings.hintPenalty) || 0) * 100);
        if (cq.hintUsed) {
          dom.btnShowHint.disabled = true;
          if (dom.btnShowHintText) {
            dom.btnShowHintText.textContent =
              penaltyPct > 0 ? `✓ تم كشف التلميح (-${penaltyPct}%)` : "✓ تم كشف التلميح";
          }
          dom.questionHintBox.innerHTML = `${uiIcon("lightbulb")}<span>التلميح: ${escapeHtml(hintText)}</span>`;
          dom.questionHintBox.hidden = false;
        } else {
          dom.btnShowHint.disabled = !isAnswering;
          if (dom.btnShowHintText) {
            dom.btnShowHintText.textContent =
              penaltyPct > 0 ? `كشف التلميح (-${penaltyPct}%)` : "كشف التلميح (مجاني)";
          }
          dom.questionHintBox.hidden = true;
          dom.questionHintBox.textContent = "";
        }
      } else {
        dom.questionHintWrap.hidden = true;
        dom.questionHintBox.hidden = true;
        dom.questionHintBox.textContent = "";
      }
    }

    // 2) زر تبديل السؤال (Swap Question) + التبديل المجاني عند تعذّر تحميل الفيديو
    if (dom.questionSwapWrap && dom.btnSwapQuestion && dom.btnSwapQuestionText) {
      const swapEnabled = state.matchSettings.swapEnabled;
      const swapLeft = ownerTeam && ownerTeam.powerups ? ownerTeam.powerups.swapLeft : 0;
      const isFreeVideoSwap = Boolean(cq.visualType === "video" && state.videoScene.hasError);

      if ((!swapEnabled && !isFreeVideoSwap) || cq.revealed || cq.phase !== "answering") {
        dom.questionSwapWrap.hidden = true;
      } else {
        dom.questionSwapWrap.hidden = false;
        let candidates = getAvailableSwapCandidates(cq);
        if (candidates.length === 0 && isFreeVideoSwap) {
          const rawCatId = cq.category.id;
          const mappedCatId = state.categoryIdRedirect.get(rawCatId) ?? rawCatId;
          const bankCat = state.allCategories.find((c) => c.id === mappedCatId || c.id === rawCatId) || cq.category;
          const excludedIds = collectCurrentBoardQuestionIds(cq.swappedOutIds || []);
          if (bankCat && Array.isArray(bankCat.questions)) {
            candidates = getPlayableCategoryQuestions(bankCat).filter((q) => q && !excludedIds.has(q.id));
          }
        }
        const hasAlternatives = candidates.length > 0;

        if (isFreeVideoSwap) {
          dom.btnSwapQuestion.disabled = !hasAlternatives;
          dom.btnSwapQuestionText.textContent = "تبديل السؤال مجاناً (بدون خصم)";
          if (dom.swapUnavailableNote) {
            dom.swapUnavailableNote.textContent = "لا توجد أسئلة بديلة متاحة";
            dom.swapUnavailableNote.hidden = hasAlternatives;
          }
        } else if (swapLeft <= 0) {
          dom.btnSwapQuestion.disabled = true;
          dom.btnSwapQuestionText.textContent = "تبديل السؤال (0 متبقي)";
          if (dom.swapUnavailableNote) dom.swapUnavailableNote.hidden = true;
        } else if (!hasAlternatives) {
          dom.btnSwapQuestion.disabled = true;
          dom.btnSwapQuestionText.textContent = `تبديل السؤال (متبقي ${swapLeft})`;
          if (dom.swapUnavailableNote) {
            dom.swapUnavailableNote.textContent = "لا توجد أسئلة بديلة متاحة";
            dom.swapUnavailableNote.hidden = false;
          }
        } else {
          dom.btnSwapQuestion.disabled = memoryLocked;
          dom.btnSwapQuestionText.textContent = `تبديل السؤال (متبقي ${swapLeft})`;
          if (dom.swapUnavailableNote) dom.swapUnavailableNote.hidden = true;
        }
      }
    }

    if (dom.questionTacticalBar) {
      const nothingToShow =
        dom.questionHintWrap.hidden &&
        (!dom.whoAmIClueWrap || dom.whoAmIClueWrap.hidden) &&
        (!dom.whoAmICluesList || dom.whoAmICluesList.hidden) &&
        (!dom.questionSwapWrap || dom.questionSwapWrap.hidden) &&
        dom.questionHintBox.hidden;
      dom.questionTacticalBar.hidden = nothingToShow;
    }
  }

  function updateModalPhaseUI() {
    if (!state.currentQ) return;
    const cq = state.currentQ;
    const ownerTeam = state.teams[cq.activeTeamAtOpen] || state.teams[0];
    const stealingTeam = state.teams[cq.stealingTeamIdx] || state.teams[1] || state.teams[0];
    const stealPoints = computeStealQuestionPoints(cq);

    // ترويسة الدور وشريط السرقة العلوي (يدعم 2 إلى 4 فرق)
    dom.modalTurnBadge.classList.remove(
      "team-1-turn",
      "team-2-turn",
      "team-3-turn",
      "team-4-turn",
      "steal-turn-0",
      "steal-turn-1",
      "steal-turn-2",
      "steal-turn-3"
    );
    if (cq.phase === "steal-active") {
      dom.modalTurnBadge.classList.add(`steal-turn-${cq.stealingTeamIdx}`);
      dom.modalTurnBadge.innerHTML = `${uiIcon("flame")}<span>فرصة سرقة لـ</span> <strong id="modal-active-team-name">${escapeHtml(
        stealingTeam.name
      )}</strong>`;

      if (dom.stealStatusBanner) {
        dom.stealStatusBanner.hidden = false;
        dom.stealStatusBanner.className = `steal-status-banner steal-team-${cq.stealingTeamIdx}`;
      }
      if (dom.stealBannerText) {
        dom.stealBannerText.textContent = `فرصة سرقة لـ ${stealingTeam.name}`;
      }
      if (dom.stealBannerPtsBadge) {
        dom.stealBannerPtsBadge.textContent = `+${stealPoints} نقطة`;
      }

      // في حال وجود 3 فرق أو أكثر: عرض أزرار سريعة وملوّنة لاختيار الفريق السارق
      if (dom.stealTeamSelector) {
        if (state.teams.length >= 3) {
          dom.stealTeamSelector.innerHTML = "";
          state.teams.forEach((t, idx) => {
            if (idx === cq.activeTeamAtOpen) return;
            const pill = document.createElement("button");
            pill.type = "button";
            pill.className = `steal-team-pill team-${idx + 1}-pill${idx === cq.stealingTeamIdx ? " active" : ""}`;
            pill.dataset.stealTeam = String(idx);
            pill.innerHTML = `<span class="team-badge-dot team-${idx + 1}-dot"></span><span>${escapeHtml(t.name)}</span>`;
            pill.addEventListener("click", () => {
              cq.stealingTeamIdx = idx;
              updateModalPhaseUI();
              persistActiveMatch();
            });
            dom.stealTeamSelector.appendChild(pill);
          });
          dom.stealTeamSelector.hidden = false;
        } else {
          dom.stealTeamSelector.hidden = true;
          dom.stealTeamSelector.innerHTML = "";
        }
      }
    } else if (
      cq.hiddenTwist === "call-out" &&
      cq.callOutPhase === "active" &&
      Number.isInteger(cq.callOutTargetIdx) &&
      state.teams[cq.callOutTargetIdx]
    ) {
      const targetTeam = state.teams[cq.callOutTargetIdx];
      dom.modalTurnBadge.classList.add(`team-${cq.callOutTargetIdx + 1}-turn`);
      dom.modalTurnBadge.innerHTML = `${uiIcon("swords")}<span>تحدّي:</span> <strong id="modal-active-team-name">${escapeHtml(
        targetTeam.name
      )}</strong>`;
      if (dom.stealStatusBanner) {
        dom.stealStatusBanner.hidden = true;
      }
    } else {
      dom.modalTurnBadge.classList.add(`team-${(cq.activeTeamAtOpen || 0) + 1}-turn`);
      dom.modalTurnBadge.innerHTML = `دور: <strong id="modal-active-team-name">${escapeHtml(
        ownerTeam.name
      )}</strong>`;
      if (dom.stealStatusBanner) {
        dom.stealStatusBanner.hidden = true;
      }
    }

    const isCallOutPick = Boolean(cq.hiddenTwist === "call-out" && cq.callOutPhase === "pick");

    if (cq.isDailyDouble) {
      if (dom.calloutPickerBox) dom.calloutPickerBox.hidden = true;
      const inWager = cq.dailyDoublePhase === "wager";
      const basePts = Number(cq.question.points) || 400;
      const maxW = Math.max(100, Number(cq.dailyDoubleMaxWager) || basePts * 2);

      if (dom.dailyDoubleBanner) dom.dailyDoubleBanner.hidden = false;
      if (dom.dailyDoubleBannerSub) {
        dom.dailyDoubleBannerSub.textContent = inWager
          ? `خاص بـ ${ownerTeam.name} — اختر رهانك قبل رؤية السؤال (الصح +رهان / الخطأ -رهان بدون سرقة)`
          : `الرهان المثبّت لـ ${ownerTeam.name}: ±${cq.dailyDoubleWager} نقطة (لا توجد فرصة سرقة)`;
      }
      if (dom.dailyDoubleWagerPanel) dom.dailyDoubleWagerPanel.hidden = !inWager;

      if (inWager) {
        if (dom.ddWagerTeamLabel) dom.ddWagerTeamLabel.innerHTML = `${uiIcon("star")}<span>رهان ${escapeHtml(ownerTeam.name)}</span>`;
        if (dom.ddWagerBoundsLabel) dom.ddWagerBoundsLabel.textContent = `من 100 حتى ${maxW} نقطة`;
        if (dom.ddWagerInput) {
          dom.ddWagerInput.min = "100";
          dom.ddWagerInput.max = String(maxW);
          if (
            document.activeElement !== dom.ddWagerInput ||
            !dom.ddWagerInput.value
          ) {
            dom.ddWagerInput.value = String(cq.dailyDoubleWager || Math.min(maxW, basePts));
          }
        }
        if (dom.btnDdPresetBase) dom.btnDdPresetBase.textContent = `القيمة الأصلية (${Math.min(maxW, basePts)})`;
        if (dom.btnDdPresetDouble) dom.btnDdPresetDouble.textContent = `ضعف القيمة (${Math.min(maxW, basePts * 2)})`;
        if (dom.btnDdPresetAllin) dom.btnDdPresetAllin.textContent = `الكل All-In (${maxW})`;
      }

      if (dom.questionBodyBox) dom.questionBodyBox.hidden = inWager;
      if (dom.questionTacticalBar && inWager) dom.questionTacticalBar.hidden = true;
      if (dom.timerSection) dom.timerSection.hidden = inWager || cq.isCharades;
      if (dom.btnWrongAnswer) dom.btnWrongAnswer.hidden = true;
    } else if (isCallOutPick) {
      if (dom.dailyDoubleBanner) dom.dailyDoubleBanner.hidden = true;
      if (dom.dailyDoubleWagerPanel) dom.dailyDoubleWagerPanel.hidden = true;
      if (dom.calloutPickerBox) dom.calloutPickerBox.hidden = false;
      if (dom.calloutTeamsList) {
        dom.calloutTeamsList.innerHTML = "";
        state.teams.forEach((team, idx) => {
          if (idx === cq.activeTeamAtOpen) return;
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = `callout-team-btn team-${idx + 1}-callout`;
          btn.dataset.calloutTeamIdx = String(idx);
          btn.innerHTML = `
            <span class="callout-team-main">
              <span class="team-badge-dot team-${idx + 1}-dot" aria-hidden="true"></span>
              <span class="callout-team-name">${escapeHtml(team.name)}</span>
            </span>
            <span class="callout-team-meta">
              <span class="callout-team-score">${Number(team.score) || 0} نقطة</span>
              <span class="callout-team-cta">${uiIcon("swords")}<span>تحدّاه الآن</span></span>
            </span>
          `;
          btn.addEventListener("click", () => selectCallOutTarget(idx));
          dom.calloutTeamsList.appendChild(btn);
        });
      }
      if (dom.questionBodyBox) dom.questionBodyBox.hidden = true;
      if (dom.questionTacticalBar) dom.questionTacticalBar.hidden = true;
      if (dom.timerSection) dom.timerSection.hidden = true;
      if (dom.btnWrongAnswer) dom.btnWrongAnswer.hidden = true;
    } else {
      if (dom.dailyDoubleBanner) dom.dailyDoubleBanner.hidden = true;
      if (dom.dailyDoubleWagerPanel) dom.dailyDoubleWagerPanel.hidden = true;
      if (dom.calloutPickerBox) dom.calloutPickerBox.hidden = true;
      if (dom.questionBodyBox) dom.questionBodyBox.hidden = false;
      if (dom.btnWrongAnswer) dom.btnWrongAnswer.hidden = false;
      if (cq.isCharades) {
        const inSteal = cq.phase === "steal-active";
        const isHostDual = state.dualScreen.connected;
        if (dom.timerSection) dom.timerSection.hidden = !inSteal;
        if (dom.charadesTimerBox) dom.charadesTimerBox.hidden = inSteal || cq.revealed;
        if (dom.charadesActorStage) dom.charadesActorStage.hidden = cq.revealed || isHostDual;
        if (dom.btnHoldRevealSecret) dom.btnHoldRevealSecret.hidden = inSteal || cq.revealed || isHostDual;
      } else {
        if (dom.timerSection) dom.timerSection.hidden = false;
      }
    }

    // تحديث تسمية زر كشف الإجابة عند اتصال شاشة التلفزيون
    if (dom.btnRevealAnswerLabel) {
      if (state.dualScreen.connected) {
        dom.btnRevealAnswerLabel.textContent = "إظهار الإجابة على التلفزيون";
      } else {
        dom.btnRevealAnswerLabel.textContent = cq.isCharades
          ? "إظهار الإجابة للجميع"
          : "إظهار الإجابة";
      }
    }

    // أزرار التذييل السفلي حسب المرحلة
    if (dom.preRevealActions) dom.preRevealActions.hidden = true;
    if (dom.stealOfferActions) dom.stealOfferActions.hidden = true;
    if (dom.stealActiveActions) dom.stealActiveActions.hidden = true;
    if (dom.closingRevealActions) dom.closingRevealActions.hidden = true;
    if (dom.postRevealActions) dom.postRevealActions.hidden = true;
    if (dom.ddResolveActions) dom.ddResolveActions.hidden = true;

    if ((cq.isDailyDouble && cq.dailyDoublePhase === "wager") || isCallOutPick) {
      // تذييل فارغ أثناء الرهان أو اختيار المنافس في فخ تحدّاني بالاسم
    } else if (cq.revealed && cq.isDailyDouble) {
      if (dom.ddResolvePrompt) {
        dom.ddResolvePrompt.innerHTML = `${uiIcon("star")}<span>حسم المربع الذهبي لفريق «${escapeHtml(ownerTeam.name)}» (الرهان: ${cq.dailyDoubleWager} نقطة):</span>`;
      }
      if (dom.btnDdCorrectLabel) {
        dom.btnDdCorrectLabel.textContent = `إجابة صحيحة (+${cq.dailyDoubleWager})`;
      }
      if (dom.btnDdWrongLabel) {
        dom.btnDdWrongLabel.textContent = `إجابة خاطئة (-${cq.dailyDoubleWager})`;
      }
      if (dom.ddResolveActions) dom.ddResolveActions.hidden = false;
    } else if (cq.revealed) {
      if (dom.postRevealActions) dom.postRevealActions.hidden = false;
    } else if (cq.phase === "steal-offer") {
      if (dom.stealOfferPrompt) {
        dom.stealOfferPrompt.innerHTML = `${uiIcon("x-circle")}<span>إجابة غير صحيحة من ${escapeHtml(ownerTeam.name)} — اختر الإجراء التالي:</span>`;
      }
      if (dom.btnOpenStealLabel) {
        dom.btnOpenStealLabel.textContent = `فتح فرصة السرقة (+${stealPoints} نقطة)`;
      }
      if (dom.stealOfferActions) dom.stealOfferActions.hidden = false;
    } else if (cq.phase === "steal-active") {
      if (dom.stealActivePrompt) {
        dom.stealActivePrompt.innerHTML = `${uiIcon("flame")}<span>حسم فرصة السرقة لـ ${escapeHtml(stealingTeam.name)} (بدون مضاعفة 2x):</span>`;
      }
      if (dom.btnStealSuccessLabel) {
        dom.btnStealSuccessLabel.textContent = `نجحت السرقة (+${stealPoints} نقطة)`;
      }
      if (dom.btnStealPeekAnswer) {
        dom.btnStealPeekAnswer.hidden = Boolean(cq.stealPeekedAnswer);
      }
      if (dom.stealActiveActions) dom.stealActiveActions.hidden = false;
    } else {
      if (dom.preRevealActions) dom.preRevealActions.hidden = false;
    }

    renderHostCockpitUI();
    renderTimerUI();
    if (state.dualScreen.connected) {
      broadcastLiveDisplayState();
    }
  }

  function setDailyDoublePreset(kind) {
    if (!state.currentQ || !state.currentQ.isDailyDouble || state.currentQ.dailyDoublePhase !== "wager") return;
    const cq = state.currentQ;
    const basePts = Number(cq.question.points) || 400;
    const maxW = Math.max(100, Number(cq.dailyDoubleMaxWager) || basePts * 2);
    let target = basePts;
    if (kind === "double") target = basePts * 2;
    else if (kind === "allin") target = maxW;
    const clamped = Math.min(maxW, Math.max(100, Math.round(target)));
    cq.dailyDoubleWager = clamped;
    if (dom.ddWagerInput) dom.ddWagerInput.value = String(clamped);
  }

  function lockDailyDoubleWager() {
    if (!state.currentQ || !state.currentQ.isDailyDouble || state.currentQ.dailyDoublePhase !== "wager") return;
    const cq = state.currentQ;
    const maxW = Math.max(100, Number(cq.dailyDoubleMaxWager) || 800);
    const raw = dom.ddWagerInput ? Number(dom.ddWagerInput.value) : cq.dailyDoubleWager;
    const clamped = Number.isFinite(raw) ? Math.min(maxW, Math.max(100, Math.round(raw))) : Math.min(maxW, 400);

    cq.dailyDoubleWager = clamped;
    cq.dailyDoublePhase = "question";
    if (window.SeenJeemAudio) window.SeenJeemAudio.playDoubleArm();
    applyCurrentQuestionStage(null);
    persistActiveMatch();
    showToast(`🔒 تم تثبيت رهان المربع الذهبي على ${clamped} نقطة — حظاً موفقاً!`, "success");
  }

  function resolveDailyDouble(didSucceed) {
    if (!state.currentQ || !state.currentQ.isDailyDouble || !state.currentQ.revealed) return;
    const cq = state.currentQ;
    const ownerIdx = cq.activeTeamAtOpen;
    const ownerTeam = state.teams[ownerIdx] || state.teams[0];
    const wager = Math.max(100, Number(cq.dailyDoubleWager) || 400);

    if (didSucceed) {
      if (window.SeenJeemAudio) window.SeenJeemAudio.playScore(true);
      triggerHaptic("correct");
      showToast(`🌟 مذهل! +${wager} نقطة لـ ${ownerTeam.name} من المربع الذهبي!`, "success");
      commitQuestionResolution({
        winnerTeamIndex: ownerIdx,
        awardedPoints: wager,
        actionType: "daily-double-win",
        undoLabel: `مربع ذهبي ناجح (+${wager}) لـ ${ownerTeam.name}`,
        showBriefAnswerPreview: false
      });
    } else {
      if (window.SeenJeemAudio) window.SeenJeemAudio.playWrongAnswer();
      triggerHaptic("wrong");
      showToast(`❌ خسر ${ownerTeam.name} رهان المربع الذهبي (-${wager} نقطة)`, "warning");
      commitQuestionResolution({
        winnerTeamIndex: null,
        awardedPoints: 0,
        deductTeamIndex: ownerIdx,
        deductPoints: wager,
        actionType: "daily-double-loss",
        undoLabel: `خسارة رهان المربع الذهبي (-${wager}) لـ ${ownerTeam.name}`,
        showBriefAnswerPreview: false
      });
    }
  }

  function selectCallOutTarget(targetIdx) {
    if (!state.currentQ || state.currentQ.hiddenTwist !== "call-out" || state.currentQ.callOutPhase !== "pick") {
      return;
    }
    const cq = state.currentQ;
    if (
      !Number.isInteger(targetIdx) ||
      targetIdx < 0 ||
      targetIdx >= state.teams.length ||
      targetIdx === cq.activeTeamAtOpen
    ) {
      return;
    }
    cq.callOutTargetIdx = targetIdx;
    cq.callOutPhase = "active";
    if (dom.calloutPickerBox) dom.calloutPickerBox.hidden = true;
    if (window.SeenJeemAudio && typeof window.SeenJeemAudio.playDoubleArm === "function") {
      window.SeenJeemAudio.playDoubleArm();
    }
    triggerHaptic("tap");
    applyCurrentQuestionStage(null);
    persistActiveMatch();
  }

  function handleWrongAnswerClick() {
    if (!state.currentQ || state.currentQ.revealed || isMemoryLockedPhase()) return;
    if (state.currentQ.phase !== "answering") return;

    const cq = state.currentQ;
    if (
      cq.hiddenTwist === "call-out" &&
      cq.callOutPhase === "active" &&
      Number.isInteger(cq.callOutTargetIdx) &&
      state.teams[cq.callOutTargetIdx]
    ) {
      hideCharadesSecret();
      pauseTimer();
      hideVisibilityResumeBanner(true);

      const ownerIdx = cq.activeTeamAtOpen;
      const ownerTeam = state.teams[ownerIdx] || state.teams[0];
      const basePts = computeDiscountedBasePoints(cq);
      const totalPts = basePts + CALLOUT_CHALLENGE_BONUS;

      if (window.SeenJeemAudio) {
        window.SeenJeemAudio.playScore(true);
      }
      if (window.TaaleelahTvSync && window.TaaleelahTvSync.isPaired()) {
        window.TaaleelahTvSync.triggerSfx("correct");
      }
      triggerHaptic("correct");
      showToast(`كسب «${ownerTeam.name}» التحدي! +${totalPts} نقطة`, "success");

      commitQuestionResolution({
        winnerTeamIndex: ownerIdx,
        awardedPoints: totalPts,
        actionType: "callout-challenger-win",
        undoLabel: `فوز ${ownerTeam.name} في تحدّاني بالاسم (+${totalPts} نقطة)`,
        showBriefAnswerPreview: true,
        callOutBonusAwarded: CALLOUT_CHALLENGE_BONUS
      });
      return;
    }

    hideCharadesSecret();
    pauseTimer();
    hideVisibilityResumeBanner(true);

    if (window.SeenJeemAudio && typeof window.SeenJeemAudio.playWrongAnswer === "function") {
      window.SeenJeemAudio.playWrongAnswer();
    }
    triggerHaptic("wrong");

    if (state.matchSettings.stealEnabled && !state.currentQ.stealConsumed) {
      state.currentQ.phase = "steal-offer";
      updateQuestionPointsAndBanners();
      updateTacticalControlsUI();
      updateModalPhaseUI();
      persistActiveMatch();
    } else {
      closeWithoutPointsAndReveal();
    }
  }

  function cancelStealOffer() {
    if (!state.currentQ || state.currentQ.phase !== "steal-offer") return;
    state.currentQ.phase = "answering";
    updateQuestionPointsAndBanners();
    updateTacticalControlsUI();
    updateModalPhaseUI();
    persistActiveMatch();
  }

  function openStealPhase() {
    if (!state.currentQ || state.currentQ.revealed || isMemoryLockedPhase()) return;
    if (!state.matchSettings.stealEnabled || state.currentQ.stealConsumed) return;
    if (state.currentQ.phase !== "steal-offer" && state.currentQ.phase !== "answering") return;

    hideCharadesSecret();
    const cq = state.currentQ;

    // حفظ Snapshot قبل السرقة لصالح التراجع واستئناف الحالة
    const preStealSnap = captureInModalSnapshot("steal");
    cq.preStealSnapshot = preStealSnap;
    cq.inModalSnapshots.push(preStealSnap);

    cq.phase = "steal-active";
    cq.stealConsumed = true;
    cq.stealingTeamIdx = getDefaultStealingTeamIndex(cq.activeTeamAtOpen);

    const stealSecs = state.matchSettings.stealTimerSeconds || 15;
    startTimer(stealSecs, "steal");

    if (window.SeenJeemAudio && typeof window.SeenJeemAudio.playStealAlert === "function") {
      window.SeenJeemAudio.playStealAlert();
    }

    if (window.TaaleelahGameFeel && typeof window.TaaleelahGameFeel.showStinger === "function") {
      window.TaaleelahGameFeel.showStinger({
        type: "steal",
        title: "فرصة سرقة!",
        subtitle: "الكرة الآن في ملعب الفريق المنافس",
        iconName: "swords"
      });
    }

    updateQuestionPointsAndBanners();
    updateTacticalControlsUI();
    updateModalPhaseUI();
    persistActiveMatch();

    const stealingTeam = state.teams[cq.stealingTeamIdx];
    const stealPts = computeStealQuestionPoints(cq);
    if (stealingTeam) {
      showToast(`🔥 فرصة سرقة لـ ${stealingTeam.name} (+${stealPts} نقطة — ${stealSecs} ثانية)!`, "warning");
    }
  }

  function peekAnswerDuringSteal() {
    if (!state.currentQ || state.currentQ.phase !== "steal-active") return;
    pauseTimer();
    stopProgressiveBlurReveal({ clearImage: true, fromReveal: true });
    state.currentQ.stealPeekedAnswer = true;
    populateAnswerCardContent(state.currentQ.question, state.currentQ.visualType);
    dom.answerSection.hidden = false;
    if (dom.btnStealPeekAnswer) dom.btnStealPeekAnswer.hidden = true;
    if (window.SeenJeemAudio) window.SeenJeemAudio.playReveal();
    renderHostCockpitUI();
    persistActiveMatch();
    dom.answerSection.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function populateAnswerCardContent(q, vType) {
    if (MASKED_VISUAL_TYPES.has(vType)) {
      dom.visualImageStage.classList.remove("no-visual-transition");
      if (vType === "zoom" && state.currentQ) {
        dom.modalQuestionImage.style.transformOrigin = state.currentQ.zoomOrigin || "center";
      }
      dom.visualImageStage.classList.add("visual-revealed");
      if (vType === "blur") {
        dom.btnReduceBlur.disabled = true;
        dom.btnReduceBlur.innerHTML = `${uiIcon("check")}<span>تم كشف الصورة الأصلية</span>`;
      } else {
        dom.blurControlsWrap.hidden = true;
      }
      if (vType === "zoom") {
        dom.btnReduceZoom.disabled = true;
        dom.btnReduceZoom.innerHTML = `${uiIcon("check")}<span>تم كشف الصورة الكاملة</span>`;
      } else {
        dom.zoomControlsWrap.hidden = true;
      }
      updateSingleImageZoomability();
    } else if (vType === "memory") {
      dom.memoryReadyPanel.hidden = true;
      dom.memoryCountdownPanel.hidden = true;
      if (dom.memoryLockedPanel) dom.memoryLockedPanel.hidden = true;
      const visCleanAns = getVisualSanitizedQuestion(q, state.currentQ && state.currentQ.category);
      dom.modalQuestionText.textContent = visCleanAns.cleanQuestion || q.question || "";
      dom.modalQuestionText.hidden = false;
      dom.modalQuestionImageWrap.hidden = true;
    }

    dom.modalAnswerText.textContent = q.answer;
    const explanationText = typeof q.explanation === "string" ? q.explanation.trim() : "";
    if (explanationText) {
      const isCharadesExp = Boolean(state.currentQ && state.currentQ.isCharades);
      const prefixIcon = uiIcon(isCharadesExp ? "drama" : "pin");
      const prefixLabel = isCharadesExp ? "فكرة التمثيل" : "التوضيح";
      dom.modalAnswerExplanation.innerHTML = `${prefixIcon} <strong>${prefixLabel}:</strong> ${escapeHtml(explanationText)}`;
      dom.modalAnswerExplanation.hidden = false;
    } else {
      dom.modalAnswerExplanation.textContent = "";
      dom.modalAnswerExplanation.hidden = true;
    }

    const hasVideoReveal = Boolean(
      vType === "video" &&
      window.AlMaidanVideoScenePlayer &&
      window.AlMaidanVideoScenePlayer.resolveVideoConfig(q).hasRevealSegment
    );
    if (dom.videoRevealActionWrap) {
      dom.videoRevealActionWrap.hidden = !hasVideoReveal;
    }

    const answerImgSrc =
      q.answerImage && q.answerImage.trim()
        ? q.answerImage
        : vType === "memory" && q.questionImage && q.questionImage.trim()
          ? q.questionImage
          : "";
    loadAnswerStageImage(answerImgSrc, 0);

    // تفعيل شريط التبديل/المقارنة السلس عند وجود صورة السؤال وصورة الإجابة معاً (Pack 12)
    const hasBothImgs = Boolean(
      q.questionImage && q.questionImage.trim() && q.answerImage && q.answerImage.trim() && vType !== "memory" && vType !== "audio"
    );
    if (dom.answerImageToggleBar) {
      dom.answerImageToggleBar.hidden = !hasBothImgs;
    }
    if (hasBothImgs && state.currentQ) {
      setAnswerImageViewMode(state.currentQ.answerImageMode || "answer", true);
    } else {
      if (dom.answerCompareGrid) dom.answerCompareGrid.hidden = true;
      if (dom.answerImageStage) dom.answerImageStage.hidden = !Boolean(answerImgSrc);
    }
  }

  /* =========================================================
     الحزمة الثانية عشرة:
     1) التبديل والمقارنة السلسة بين صورة السؤال وصورة الإجابة
     2) عدّاد «أوجد الفروقات» الحي المتزامن
     3) التحديات الصوتية المتزامنة (Anti-Echo + BroadcastChannel)
     ========================================================= */
  function setAnswerImageViewMode(mode = "answer", silentBroadcast = false) {
    if (!state.currentQ || !state.currentQ.question) return;
    const cleanMode = mode === "question" || mode === "compare" ? mode : "answer";
    state.currentQ.answerImageMode = cleanMode;
    const q = state.currentQ.question;
    const qSrc = normalizeAssetPath(q.questionImage || "");
    const aSrc = normalizeAssetPath(q.answerImage || "");

    [
      [dom.btnAnsViewAnswer, "answer"],
      [dom.btnAnsViewQuestion, "question"],
      [dom.btnAnsViewCompare, "compare"]
    ].forEach(([btn, key]) => {
      if (!btn) return;
      btn.classList.toggle("active", cleanMode === key);
      btn.classList.toggle("btn-amber", cleanMode === key);
      btn.classList.toggle("btn-secondary", cleanMode !== key);
    });

    if (cleanMode === "compare" && qSrc && aSrc) {
      if (dom.answerCompareQImg) dom.answerCompareQImg.src = qSrc;
      if (dom.answerCompareAImg) dom.answerCompareAImg.src = aSrc;
      if (dom.answerCompareGrid) dom.answerCompareGrid.hidden = false;
      if (dom.answerImageStage) dom.answerImageStage.hidden = true;
    } else {
      if (dom.answerCompareGrid) dom.answerCompareGrid.hidden = true;
      if (dom.answerImageStage) dom.answerImageStage.hidden = false;
      const targetSrc = cleanMode === "question" && qSrc ? qSrc : aSrc;
      if (targetSrc) {
        loadAnswerStageImage(targetSrc, 0);
      }
    }

    if (!silentBroadcast) {
      broadcastLiveDisplayState();
    }
  }

  function renderDifferencesLiveUI() {
    if (!state.currentQ || !state.currentQ.question) return;
    const cq = state.currentQ;
    const q = cq.question;
    const isDiff = (cq.visualType === "differences" || cq.visualType === "spot-diff") && Number(q.differencesCount) > 0;
    if (!isDiff) {
      if (dom.spotDiffBadgeWrap) dom.spotDiffBadgeWrap.hidden = true;
      if (dom.diffHostControls) dom.diffHostControls.hidden = true;
      return;
    }
    const total = Math.min(20, Math.max(1, Math.round(Number(q.differencesCount) || 5)));
    const found = Math.min(total, Math.max(0, Math.floor(Number(cq.differencesFound) || 0)));
    cq.differencesFound = found;

    if (dom.spotDiffCountBadge) {
      dom.spotDiffCountBadge.innerHTML = `${uiIcon("search")}<span>أوجد الفروقات: ${found} / ${total}</span>`;
    }
    if (dom.spotDiffBadgeWrap) {
      dom.spotDiffBadgeWrap.hidden = false;
      dom.spotDiffBadgeWrap.classList.toggle("is-complete", found >= total);
    }
    if (dom.diffLiveDots) {
      dom.diffLiveDots.innerHTML = Array.from(
        { length: total },
        (_, i) => `<span class="diff-dot${i < found ? " is-found" : ""}"></span>`
      ).join("");
    }
    if (dom.diffHostControls) {
      dom.diffHostControls.hidden = false;
    }
    if (dom.btnDiffIncrement) dom.btnDiffIncrement.disabled = found >= total;
    if (dom.btnDiffDecrement) dom.btnDiffDecrement.disabled = found <= 0;
    if (dom.btnDiffReset) dom.btnDiffReset.disabled = found <= 0;
  }

  function incrementDifference() {
    if (!state.currentQ || !state.currentQ.question) return;
    const cq = state.currentQ;
    const total = Math.min(20, Math.max(1, Math.round(Number(cq.question.differencesCount) || 5)));
    if ((cq.differencesFound || 0) >= total) return;
    cq.inModalSnapshots.push(captureInModalSnapshot("diff"));
    cq.differencesFound = Math.min(total, (cq.differencesFound || 0) + 1);
    renderDifferencesLiveUI();
    persistActiveMatch();
    if (window.SeenJeemAudio) {
      if (cq.differencesFound >= total && typeof window.SeenJeemAudio.playDiffComplete === "function") {
        window.SeenJeemAudio.playDiffComplete();
        showToast(`🎉 رائع! تم اكتشاف جميع الفروقات (${total} / ${total})!`, "success");
      } else if (typeof window.SeenJeemAudio.playDiffFound === "function") {
        window.SeenJeemAudio.playDiffFound();
      }
    }
  }

  function decrementDifference() {
    if (!state.currentQ || !state.currentQ.question) return;
    const cq = state.currentQ;
    if ((cq.differencesFound || 0) <= 0) return;
    cq.inModalSnapshots.push(captureInModalSnapshot("diff"));
    cq.differencesFound = Math.max(0, (cq.differencesFound || 0) - 1);
    renderDifferencesLiveUI();
    persistActiveMatch();
  }

  function resetDifferences() {
    if (!state.currentQ || !state.currentQ.question) return;
    const cq = state.currentQ;
    if ((cq.differencesFound || 0) === 0) return;
    cq.inModalSnapshots.push(captureInModalSnapshot("diff"));
    cq.differencesFound = 0;
    renderDifferencesLiveUI();
    persistActiveMatch();
  }

  function getEffectiveAudioChallengeRoute() {
    return state.dualScreen.connected && state.audioChallenge.route !== "host" ? "display" : "host";
  }

  function stopActiveVideoScene() {
    if (state.videoScene && state.videoScene.controller) {
      try {
        state.videoScene.controller.destroy();
      } catch (_e) {}
      state.videoScene.controller = null;
    }
    if (state.videoScene) {
      state.videoScene.hasError = false;
      state.videoScene.timerPendingVideoEnd = false;
      state.videoScene.lastAction = null;
    }
    if (dom.videoSceneStage) {
      dom.videoSceneStage.hidden = true;
      dom.videoSceneStage.innerHTML = "";
    }
    if (dom.questionModal) {
      dom.questionModal.classList.remove("has-video-question");
    }
    if (dom.videoRevealActionWrap) {
      dom.videoRevealActionWrap.hidden = true;
    }
    if (dom.whoAmIClueWrap) dom.whoAmIClueWrap.hidden = true;
    if (dom.whoAmICluesList) {
      dom.whoAmICluesList.hidden = true;
      dom.whoAmICluesList.innerHTML = "";
    }
  }

  function isLiveSyncHost() {
    if (!liveSync) return false;
    if (typeof liveSync.isHostMode === "function") return Boolean(liveSync.isHostMode());
    if (typeof liveSync.isHostMode === "boolean") return liveSync.isHostMode;
    if (typeof liveSync.isDisplayMode === "function") return !liveSync.isDisplayMode();
    return false;
  }

  function setupVideoSceneForQuestion(q, { autoPlay = true } = {}) {
    stopActiveVideoScene();
    if (!q || !dom.videoSceneStage || !window.AlMaidanVideoScenePlayer) return;
    dom.videoSceneStage.hidden = false;
    if (dom.questionModal) {
      dom.questionModal.classList.add("has-video-question", "has-question-media");
    }

    const tvConnected = isAnyTvConnected();
    state.videoScene.lastAction = autoPlay ? { type: "play", ts: Date.now() } : null;
    state.videoScene.controller = window.AlMaidanVideoScenePlayer.mount(dom.videoSceneStage, {
      ...q,
      maxReplays: 2,
      autoplay: autoPlay,
      muted: tvConnected,
      hideOverlayModeBadge: true,
      answerRevealed: Boolean(state.currentQ && state.currentQ.revealed),
      onRevealAnswerClick: () => {
        if (state.currentQ && !state.currentQ.revealed) {
          revealAnswer();
        }
      },
      onClipStart: (segment) => {
        const actType = segment === "reveal" ? "reveal" : "play";
        state.videoScene.lastAction = { type: actType, ts: Date.now() };
        if (isLiveSyncHost() && state.dualScreen.connected && typeof liveSync.broadcastVideoControl === "function") {
          liveSync.broadcastVideoControl(segment === "reveal" ? "play-reveal" : "play", {
            questionId: q.id || ""
          });
        }
        if (isAnyTvConnected()) {
          broadcastLiveDisplayState();
        }
      },
      onClipEnd: (segment, meta) => {
        if (
          segment === "main" &&
          meta &&
          meta.isFirstEnd &&
          state.videoScene.timerPendingVideoEnd &&
          state.currentQ &&
          !state.currentQ.revealed &&
          state.currentQ.phase === "answering"
        ) {
          state.videoScene.timerPendingVideoEnd = false;
          startMainQuestionTimer();
          broadcastLiveDisplayState();
        }
      },
      onReplay: () => {
        state.videoScene.lastAction = { type: "replay", ts: Date.now() };
        if (isLiveSyncHost() && state.dualScreen.connected && typeof liveSync.broadcastVideoControl === "function") {
          liveSync.broadcastVideoControl("replay", { questionId: q.id || "" });
        }
        if (isAnyTvConnected()) {
          broadcastLiveDisplayState();
        }
      },
      onError: (errInfo) => {
        state.videoScene.hasError = true;
        state.videoScene.timerPendingVideoEnd = false;
        stopTimerInterval();
        state.timerRunning = false;
        renderTimerUI();
        updateTacticalControlsUI();
        showToast(
          `⚠️ ${(errInfo && errInfo.message) || "تعذّر تحميل الفيديو"} — يمكنك تبديل السؤال مجاناً دون خصم.`,
          "warning"
        );
      },
      onFreeSwapClick: () => {
        swapCurrentQuestion({ freeVideoFallback: true });
      }
    });
  }

  function stopActiveAudioChallenge() {
    if (window.SeenJeemAudioChallenge) {
      window.SeenJeemAudioChallenge.stop();
    }
    if (liveSync && state.dualScreen.connected && typeof liveSync.broadcastAudioControl === "function") {
      liveSync.broadcastAudioControl("STOP", {});
    }
    state.audioChallenge.status = {
      playing: false,
      teaserActive: false,
      currentTime: 0,
      duration: 0,
      volume: state.audioChallenge.status ? state.audioChallenge.status.volume : 0.85,
      autoplayBlocked: false,
      error: ""
    };
  }

  function setupAudioChallengeForQuestion(q) {
    if (!q || !dom.audioChallengePanel) return;
    const audioSrc = typeof q.audioUrl === "string" ? q.audioUrl.trim() : "";
    const clipStart = Number.isFinite(Number(q.audioStart)) && Number(q.audioStart) >= 0 ? Number(q.audioStart) : 0;
    const clipEnd =
      q.audioEnd !== undefined && q.audioEnd !== null && Number.isFinite(Number(q.audioEnd)) && Number(q.audioEnd) > clipStart
        ? Number(q.audioEnd)
        : null;

    dom.audioChallengePanel.hidden = false;
    state.audioChallenge.status = {
      playing: false,
      teaserActive: false,
      currentTime: 0,
      duration: clipEnd ? clipEnd - clipStart : 0,
      volume: state.audioChallenge.status ? state.audioChallenge.status.volume : 0.85,
      autoplayBlocked: false,
      error: audioSrc ? "" : "لا يوجد رابط أو ملف صوتي مرفق لهذا السؤال."
    };

    if (audioSrc && getEffectiveAudioChallengeRoute() === "host" && window.SeenJeemAudioChallenge) {
      window.SeenJeemAudioChallenge.load(audioSrc, {
        start: clipStart,
        end: clipEnd,
        questionId: q.id || ""
      });
    }
    renderAudioChallengeHostUI();
  }

  function renderAudioChallengeHostUI() {
    if (!dom.audioChallengePanel || dom.audioChallengePanel.hidden) return;
    const st = state.audioChallenge.status || {};
    const fmt =
      window.SeenJeemAudioChallengeUtils && window.SeenJeemAudioChallengeUtils.formatMmSs
        ? window.SeenJeemAudioChallengeUtils.formatMmSs
        : (s) => formatTime(s);
    const cur = Math.max(0, Number(st.currentTime) || 0);
    const dur = Math.max(0, Number(st.duration) || 0);
    const route = getEffectiveAudioChallengeRoute();

    if (dom.btnAudioChRoute) {
      dom.btnAudioChRoute.hidden = !state.dualScreen.connected;
      dom.btnAudioChRoute.innerHTML =
        route === "display"
          ? `${uiIcon("tv")}<span>الصوت: التلفزيون فقط (بلا صدى)</span>`
          : `${uiIcon("laptop")}<span>الصوت: جهاز المقدّم (معاينة)</span>`;
    }
    if (dom.audioChVisualizer) {
      dom.audioChVisualizer.classList.toggle("is-playing", Boolean(st.playing));
    }
    if (dom.audioChCurTime) dom.audioChCurTime.textContent = fmt(cur);
    if (dom.audioChDurTime) dom.audioChDurTime.textContent = dur > 0 ? fmt(dur) : "--:--";
    if (dom.audioChSeek) {
      dom.audioChSeek.max = String(dur > 0 ? dur : 100);
      dom.audioChSeek.value = String(dur > 0 ? Math.min(dur, cur) : 0);
      dom.audioChSeek.disabled = dur <= 0;
    }
    if (dom.btnAudioChPlay) dom.btnAudioChPlay.hidden = Boolean(st.playing);
    if (dom.btnAudioChPause) dom.btnAudioChPause.hidden = !Boolean(st.playing);
    if (dom.audioChStatusText) {
      dom.audioChStatusText.textContent = st.autoplayBlocked
        ? "🔇 يرجى النقر على شاشة التلفزيون لتفعيل الصوت"
        : st.teaserActive
          ? "⚡ تشغيل مقطع سريع (5ث)..."
          : st.playing
            ? "🔊 قيد التشغيل"
            : "⏸️ متوقف / جاهز";
    }
    if (dom.audioChError) {
      dom.audioChError.hidden = !st.error;
      dom.audioChError.textContent = st.error || "";
    }
  }

  async function sendAudioChallengeAction(action, payload = {}) {
    if (!state.currentQ || !state.currentQ.question) return;
    const q = state.currentQ.question;
    const src = typeof q.audioUrl === "string" ? q.audioUrl.trim() : "";
    if (!src && action !== "STOP") {
      showToast("لا يوجد ملف صوتي لهذا السؤال", "warning");
      return;
    }
    const clipStart = Number.isFinite(Number(q.audioStart)) && Number(q.audioStart) >= 0 ? Number(q.audioStart) : 0;
    const clipEnd =
      q.audioEnd !== undefined && q.audioEnd !== null && Number.isFinite(Number(q.audioEnd)) && Number(q.audioEnd) > clipStart
        ? Number(q.audioEnd)
        : null;
    const route = getEffectiveAudioChallengeRoute();

    if (route === "display" && liveSync && typeof liveSync.broadcastAudioControl === "function") {
      // منع الصدى: التأكد من إيقاف الصوت على جهاز المقدّم
      if (window.SeenJeemAudioChallenge) window.SeenJeemAudioChallenge.pause();
      liveSync.broadcastAudioControl(action, {
        ...payload,
        src,
        clipStart,
        clipEnd,
        questionId: q.id || ""
      });
      if (action === "PLAY" || action === "REPLAY" || action === "TEASER_5S") {
        state.audioChallenge.status.playing = true;
        state.audioChallenge.status.teaserActive = action === "TEASER_5S";
      } else if (action === "PAUSE" || action === "STOP") {
        state.audioChallenge.status.playing = false;
        state.audioChallenge.status.teaserActive = false;
      }
      renderAudioChallengeHostUI();
      broadcastLiveDisplayState();
      return;
    }

    // وضع الشاشة الواحدة أو معاينة المقدّم المحلية
    if (liveSync && state.dualScreen.connected && typeof liveSync.broadcastAudioControl === "function") {
      liveSync.broadcastAudioControl("PAUSE", {});
    }
    const player = window.SeenJeemAudioChallenge;
    if (!player) return;
    player.load(src, { start: clipStart, end: clipEnd, questionId: q.id || "" });
    if (action === "PLAY") await player.play();
    else if (action === "PAUSE") player.pause();
    else if (action === "REPLAY") await player.replay();
    else if (action === "TEASER_5S") await player.playTeaser(Number(payload.seconds) || 5);
    else if (action === "SEEK") player.seek(Number(payload.seconds) || 0);
    else if (action === "SET_VOLUME") player.setVolume(Number(payload.volume));
    else if (action === "STOP") player.stop();
  }

  function commitQuestionResolution({
    winnerTeamIndex = null,
    awardedPoints = 0,
    multiAwards = null,
    deductTeamIndex = null,
    deductPoints = 0,
    actionType = "award",
    undoLabel = "تعديل النقاط",
    showBriefAnswerPreview = false,
    callOutBonusAwarded = 0
  }) {
    if (!state.currentQ) return;

    const cq = state.currentQ;
    const answerWasHiddenAtCommit = Boolean(dom.answerSection && dom.answerSection.hidden);
    const progressiveBlurSnap = cq.progressiveBlur ? { ...cq.progressiveBlur } : null;

    stopProgressiveBlurReveal({ clearImage: true, hideBar: !showBriefAnswerPreview });
    stopTimerInterval();
    stopMemoryInterval();
    stopActiveAudioChallenge();
    stopActiveVideoScene();
    hideCharadesSecret();
    resetAllPlayState(false);
    state.timerRunning = false;
    state.memoryPhase = null;

    const baseSnap = state.preQuestionSnapshot || {
      teams: cloneTeamsState(),
      activeTurn: state.activeTurn,
      doubleArmed: false,
      answeredThisRound: state.answeredThisRound,
      momentum: cloneMomentumState(),
      originalQuestion: cloneQuestion(cq.question),
      originalRecycled: Boolean(cq.slot.recycled),
      originalPreviouslyPlayed: Boolean(cq.slot.previouslyPlayed)
    };
    const questionHistorySnapshot = historyStore.captureQuestionSnapshot(cq.question.id);
    const undoId = `undo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    if (state.momentumUndoById) {
      state.momentumUndoById.set(
        undoId,
        cloneMomentumState(baseSnap.momentum || state.momentum, state.teams.length)
      );
      if (state.momentumUndoById.size > 20) {
        const oldestKey = state.momentumUndoById.keys().next().value;
        if (oldestKey !== undefined) state.momentumUndoById.delete(oldestKey);
      }
    }

    matchStore.pushUndoSnapshot(
      {
        id: undoId,
        actionType,
        label: undoLabel,
        teams: baseSnap.teams,
        activeTurn: baseSnap.activeTurn,
        doubleArmed: Boolean(baseSnap.doubleArmed),
        answeredThisRound: baseSnap.answeredThisRound,
        matchEvents: cloneMatchEvents(),
        refereeAdjustments: cloneRefereeAdjustments(),
        cellState: {
          catIdx: cq.catIdx,
          colKey: cq.colKey,
          slotIdx: cq.slotIdx,
          played: false,
          winnerTeam: null,
          question: baseSnap.originalQuestion ? cloneQuestion(baseSnap.originalQuestion) : cloneQuestion(cq.question),
          recycled: Boolean(baseSnap.originalRecycled),
          previouslyPlayed: Boolean(baseSnap.originalPreviouslyPlayed)
        },
        questionHistorySnapshot
      },
      state.matchSettings
    );

    const scoresBefore = state.teams.map((t) => Number(t.score) || 0);

    const cleanMultiAwards = Array.isArray(multiAwards)
      ? multiAwards.filter(
          (a) =>
            a &&
            Number.isInteger(a.teamIdx) &&
            a.teamIdx >= 0 &&
            a.teamIdx < state.teams.length &&
            Number(a.points) > 0
        )
      : [];

    const hasValidWinner =
      cleanMultiAwards.length === 0 &&
      Number.isInteger(winnerTeamIndex) &&
      winnerTeamIndex >= 0 &&
      winnerTeamIndex < state.teams.length;

    let earlyBlurBonusPoints = 0;
    if (
      hasValidWinner &&
      progressiveBlurSnap &&
      !progressiveBlurSnap.clearedManually &&
      (
        (progressiveBlurSnap.active &&
          progressiveBlurSnap.clarityPct < PROGRESSIVE_BLUR_BONUS_CUTOFF_PCT &&
          answerWasHiddenAtCommit) ||
        progressiveBlurSnap.earlyBonusLocked
      )
    ) {
      earlyBlurBonusPoints = PROGRESSIVE_BLUR_BONUS_POINTS;
    }

    if (cleanMultiAwards.length > 0) {
      cleanMultiAwards.forEach((a) => {
        state.teams[a.teamIdx].score += Number(a.points);
      });
    } else if (hasValidWinner && awardedPoints > 0) {
      state.teams[winnerTeamIndex].score += awardedPoints;
    }

    if (hasValidWinner && earlyBlurBonusPoints > 0) {
      state.teams[winnerTeamIndex].score += earlyBlurBonusPoints;
      showToast("+100 بونص كشف بصري مبكر!", "success");
    }

    const cleanDeductPoints = Number(deductPoints) || 0;
    if (
      Number.isInteger(deductTeamIndex) &&
      deductTeamIndex >= 0 &&
      deductTeamIndex < state.teams.length &&
      cleanDeductPoints > 0
    ) {
      state.teams[deductTeamIndex].score = Math.max(0, state.teams[deductTeamIndex].score - cleanDeductPoints);
    }

    // تسجيل الحدث في سجل إحصائيات المباراة (MatchEvent[]) وتقييم محرك الدراما (On Fire / Bounty / Comeback)
    const askingTeam = state.teams[cq.activeTeamAtOpen] || state.teams[0];
    const primaryMultiWinner = cleanMultiAwards.length === 1 ? cleanMultiAwards[0] : null;
    const effectiveWinnerIdx = hasValidWinner
      ? winnerTeamIndex
      : primaryMultiWinner
        ? primaryMultiWinner.teamIdx
        : null;
    const awardedTeam = effectiveWinnerIdx !== null ? state.teams[effectiveWinnerIdx] : null;
    const isStealWin = actionType === "steal-win" || (hasValidWinner && winnerTeamIndex !== cq.activeTeamAtOpen && cq.stealConsumed);
    const totalMultiAwarded = cleanMultiAwards.reduce((sum, a) => sum + Number(a.points || 0), 0);

    let momentumBonusPoints = 0;
    let momentumResult = null;
    if (
      window.TaaleelahGameFeel &&
      typeof window.TaaleelahGameFeel.evaluateMomentum === "function"
    ) {
      const scoresAfterBase = state.teams.map((t) => Number(t.score) || 0);
      if (hasValidWinner) {
        momentumResult = window.TaaleelahGameFeel.evaluateMomentum(state.momentum, {
          teamCount: state.teams.length,
          scoresBefore,
          scoresAfterBase,
          winnerTeamIndex,
          askingTeamIndex: cq.activeTeamAtOpen,
          isStealWin: Boolean(isStealWin)
        });
        state.momentum = momentumResult.nextMomentum;
        if (momentumResult.totalBonus > 0) {
          momentumBonusPoints = momentumResult.totalBonus;
          state.teams[winnerTeamIndex].score += momentumResult.totalBonus;
        }
      } else if (effectiveWinnerIdx === null) {
        momentumResult = window.TaaleelahGameFeel.evaluateMomentum(state.momentum, {
          teamCount: state.teams.length,
          scoresBefore,
          scoresAfterBase,
          winnerTeamIndex: null,
          askingTeamIndex: cq.activeTeamAtOpen,
          isStealWin: false
        });
        state.momentum = momentumResult.nextMomentum;
      }
    }

    const eventRecord = matchStore.sanitizeMatchEvent({
      questionId: cq.question.id,
      categoryId: cq.category.id,
      categoryName: cq.category.name,
      questionText: cq.question.question,
      answerText: cq.question.answer,
      explanation: cq.question.explanation || undefined,
      basePoints: Number(cq.question.points) || 200,
      effectivePoints:
        cleanMultiAwards.length > 0
          ? totalMultiAwarded
          : hasValidWinner
            ? awardedPoints + earlyBlurBonusPoints + momentumBonusPoints
            : 0,
      askingTeamId: askingTeam ? askingTeam.id : `team-${cq.activeTeamAtOpen}`,
      awardedTeamId: awardedTeam ? awardedTeam.id : null,
      wasSteal: Boolean(isStealWin),
      wasDouble: Boolean(cq.doubleActive || cq.blitzTrapActive),
      wasDailyDouble: Boolean(cq.isDailyDouble),
      dailyDoubleWager: cq.isDailyDouble ? Number(cq.dailyDoubleWager) || 0 : 0,
      hiddenTwist: cq.hiddenTwist || undefined,
      wasBlitzTrap: Boolean(cq.blitzTrapActive),
      wasCallOut: Boolean(cq.hiddenTwist === "call-out"),
      callOutBonus: Number(callOutBonusAwarded) > 0 ? Math.round(Number(callOutBonusAwarded)) : 0,
      callOutTargetTeamId:
        cq.hiddenTwist === "call-out" &&
        Number.isInteger(cq.callOutTargetIdx) &&
        state.teams[cq.callOutTargetIdx]
          ? state.teams[cq.callOutTargetIdx].id
          : undefined,
      hintUsed: Boolean(cq.hintUsed),
      wasSwapped: Boolean(Array.isArray(cq.swappedOutIds) && cq.swappedOutIds.length > 0),
      timestamp: Date.now()
    });
    if (eventRecord) {
      state.matchEvents.push(eventRecord);
    }

    if (hasValidWinner && momentumResult) {
      const winnerName = (state.teams[winnerTeamIndex] && state.teams[winnerTeamIndex].name) || "الفريق";
      const hasStinger =
        window.TaaleelahGameFeel && typeof window.TaaleelahGameFeel.showStinger === "function";

      if (momentumResult.isComeback) {
        if (hasStinger) {
          window.TaaleelahGameFeel.showStinger({
            type: "comeback",
            title: "ريمونتادا تاريخية!",
            subtitle: `${winnerName} قلب تأخراً بـ ${momentumResult.comebackDeficit} نقطة وانتزع الصدارة منفرداً`
          });
        }
        if (!isReducedMotionPreferred() && window.SeenJeemConfetti && dom.stealConfettiCanvas) {
          const comebackTheme =
            winnerTeamIndex === 0 ? "team1" : winnerTeamIndex === 1 ? "team2" : "default";
          window.SeenJeemConfetti.startLightBurst(dom.stealConfettiCanvas, comebackTheme);
        }
      } else if (momentumResult.bountyBonus > 0) {
        const extinguishedTeam =
          momentumResult.extinguishedTeamIdx !== null
            ? state.teams[momentumResult.extinguishedTeamIdx]
            : null;
        const extinguishedName = (extinguishedTeam && extinguishedTeam.name) || "المنافس";
        if (hasStinger) {
          window.TaaleelahGameFeel.showStinger({
            type: "bounty",
            title: "إطفاء النار! +150 مكافأة",
            subtitle: `${winnerName} أوقف سلسلة ${extinguishedName} المشتعلة`
          });
        }
      } else if (momentumResult.justEnteredFire) {
        if (hasStinger) {
          window.TaaleelahGameFeel.showStinger({
            type: "on-fire",
            title: `${winnerName} في وضع النار!`,
            subtitle: "3 إجابات متتالية (+50 بونص ومكافأة +150 للمنافسين)"
          });
        }
      }

      if (momentumResult.bountyBonus > 0 && momentumResult.fireBonus > 0) {
        showToast(`مكافأة إطفاء النار +150 وبونص وضع النار +50 لـ ${winnerName}`, "success");
      } else if (momentumResult.bountyBonus > 0) {
        showToast(`مكافأة إطفاء النار +150 نقطة لـ ${winnerName}`, "success");
      } else if (momentumResult.fireBonus > 0) {
        showToast(`بونص وضع النار +50 نقطة لـ ${winnerName}`, "success");
      }
    }

    // تسجيل السؤال النهائي في الخلية كـ «ملعوب» (الأسئلة المستبدلة عبر Swap لم تُسجَّل مطلقاً)
    cq.slot.played = true;
    cq.slot.winnerTeam = effectiveWinnerIdx;
    historyStore.markQuestionPlayed(cq.question.id, Date.now());
    state.answeredThisRound++;

    // عودة الدور دائماً للترتيب الطبيعي بعد الفريق صاحب الدور الأصلي دون أي خلل بعد السرقة
    const prevTurnIdx = state.activeTurn;
    state.activeTurn = (cq.activeTeamAtOpen + 1) % state.teams.length;
    state.doubleArmed = false;
    hideVisibilityResumeBanner(true);

    const answerWasHidden = dom.answerSection.hidden;
    if (showBriefAnswerPreview && answerWasHidden) {
      // حفظ لقطة مؤقتة مكشوفة لعرض الإجابة على شاشة التلفزيون خلال نافذة المعاينة الختامية
      state.dualScreen.closingPreviewQuestion = buildDisplayQuestionPayload(cq, true);
      populateAnswerCardContent(cq.question, cq.visualType);
      dom.answerSection.hidden = false;
      if (dom.charadesActorStage) dom.charadesActorStage.hidden = true;
      if (dom.charadesTimerBox) dom.charadesTimerBox.hidden = true;
      if (dom.questionTacticalBar) dom.questionTacticalBar.hidden = true;
      if (dom.btnCancelQuestion) dom.btnCancelQuestion.hidden = true;
      if (dom.preRevealActions) dom.preRevealActions.hidden = true;
      if (dom.stealOfferActions) dom.stealOfferActions.hidden = true;
      if (dom.stealActiveActions) dom.stealActiveActions.hidden = true;
      if (dom.postRevealActions) dom.postRevealActions.hidden = true;
      if (dom.closingRevealActions) dom.closingRevealActions.hidden = false;
      dom.answerSection.scrollIntoView({ behavior: "smooth", block: "nearest" });
    } else {
      state.dualScreen.closingPreviewQuestion = null;
    }

    state.currentQ = null;
    state.preQuestionSnapshot = null;

    renderScoreboard();
    renderGameBoard();
    updateUndoButtonUI();

    const noQuestionsLeft = countRemainingPlayableQuestions() === 0;
    const turnChanged = !noQuestionsLeft && state.teams.length > 1 && state.activeTurn !== prevTurnIdx;
    if (noQuestionsLeft) {
      matchStore.clearSavedMatch();
      broadcastLiveDisplayState();
    } else {
      persistActiveMatch();
    }

    if (showBriefAnswerPreview && answerWasHidden) {
      state._pendingTurnHighlightTeamIdx = turnChanged ? state.activeTurn : null;
      clearClosingRevealTimer();
      state.closingRevealTimeout = setTimeout(() => {
        finishClosingRevealImmediately();
      }, CLOSING_REVEAL_DELAY_MS);
    } else {
      state._pendingTurnHighlightTeamIdx = null;
      closeLightbox();
      resetVisualModalState();
      closeModal(dom.questionModal);
      if (noQuestionsLeft) {
        handleBoardCompletedFlow();
      } else if (turnChanged) {
        triggerTurnHighlightPulse(state.activeTurn, { showTurnToast: true });
      }
    }
  }

  function closeWithoutPointsAndReveal() {
    if (!state.currentQ) return;
    const cq = state.currentQ;
    const ans = cq.question.answer;

    if (window.SeenJeemAudio) {
      window.SeenJeemAudio.playNoScore();
    }

    commitQuestionResolution({
      winnerTeamIndex: null,
      awardedPoints: 0,
      actionType: "no-score",
      undoLabel: `إغلاق سؤال (${cq.question.points}) بدون نقاط`,
      showBriefAnswerPreview: true
    });

    showToast(`أُغلق السؤال دون نقاط — الإجابة الصحيحة: ${ans}`, "info");
  }

  function resolveSteal(didSucceed) {
    if (!state.currentQ || state.currentQ.phase !== "steal-active") return;
    const cq = state.currentQ;
    const stealingIdx = cq.stealingTeamIdx;
    const stealingTeam = state.teams[stealingIdx];
    const stealPts = computeStealQuestionPoints(cq);
    const ans = cq.question.answer;

    if (didSucceed && stealingTeam) {
      if (window.SeenJeemAudio) {
        window.SeenJeemAudio.playScore(true);
      }
      triggerHaptic("correct");
      const stealTheme = stealingIdx === 0 ? "team1" : stealingIdx === 1 ? "team2" : "default";
      if (window.SeenJeemConfetti && dom.stealConfettiCanvas) {
        window.SeenJeemConfetti.startLightBurst(dom.stealConfettiCanvas, stealTheme);
      }
      if (liveSync && state.dualScreen.connected) {
        liveSync.broadcastConfetti("steal", stealTheme);
      }

      commitQuestionResolution({
        winnerTeamIndex: stealingIdx,
        awardedPoints: stealPts,
        actionType: "steal-win",
        undoLabel: `سرقة ناجحة (+${stealPts} نقطة) لـ ${stealingTeam.name}`,
        showBriefAnswerPreview: true
      });

      showToast(`🔥 نجحت السرقة! +${stealPts} نقطة لـ ${stealingTeam.name}`, "success");
    } else {
      if (window.SeenJeemAudio) {
        window.SeenJeemAudio.playNoScore();
      }
      triggerHaptic("wrong");

      commitQuestionResolution({
        winnerTeamIndex: null,
        awardedPoints: 0,
        actionType: "steal-fail",
        undoLabel: `فشل محاولة السرقة (${cq.question.points})`,
        showBriefAnswerPreview: true
      });

      showToast(`فشلت السرقة — الإجابة الصحيحة: ${ans}`, "info");
    }
  }

  /* =========================================================
     المؤقت القياسي ومؤقت «من غير كلام» (Countdown Timers + Timestamp Sync)
     ========================================================= */
  function getWirelessServerNowMs() {
    return realtimeSync && typeof realtimeSync.getServerNowMs === "function"
      ? realtimeSync.getServerNowMs()
      : Date.now();
  }

  function buildTimerDescriptor(status, durationSec, remainingSec, endAtMs = null) {
    const cleanStatus = status || "idle";
    const durationMs = Math.max(0, Math.round((Number(durationSec) || 0) * 1000));
    const remainingMs =
      cleanStatus === "unlimited" || cleanStatus === "finished" || cleanStatus === "ended"
        ? 0
        : Math.max(0, Math.round((Number(remainingSec) || 0) * 1000));
    return {
      status: cleanStatus,
      durationMs,
      endAtMs: cleanStatus === "running" && Number.isFinite(endAtMs) ? Math.round(endAtMs) : null,
      remainingMs
    };
  }

  function getConfiguredMainTimerSeconds() {
    const raw =
      state.matchSettings && state.matchSettings.mainTimerSeconds !== undefined
        ? Number(state.matchSettings.mainTimerSeconds)
        : MAIN_TIMER_SECONDS;
    if (raw === 0) return 0;
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : MAIN_TIMER_SECONDS;
  }

  function startMainQuestionTimer() {
    const secs = getConfiguredMainTimerSeconds();
    if (secs === 0) {
      stopTimerInterval();
      state.timerRemaining = 0;
      state.timerMax = 0;
      state.timerMode = "unlimited";
      state.timerRunning = false;
      state.timerStatus = "unlimited";
      state.timerDurationMs = 0;
      state.timerRemainingMs = 0;
      state.timerEndAtMs = null;
      renderTimerUI();
      if (state.dualScreen.connected || state.wireless.active) {
        broadcastLiveDisplayState();
      }
      return;
    }
    startTimer(secs, "main");
  }

  function stopTimerInterval() {
    if (state.timerInterval) {
      clearInterval(state.timerInterval);
      state.timerInterval = null;
    }
  }

  function startTimer(seconds, mode = "main") {
    stopTimerInterval();
    const cleanSecs = Math.max(0, Math.floor(Number(seconds) || 0));
    state.timerRemaining = cleanSecs;
    if (mode === "charades" && state.currentQ) {
      state.timerMax = Math.max(cleanSecs, state.currentQ.charadesDuration || 60);
    } else if (mode === "blitz-trap") {
      state.timerMax = Math.max(cleanSecs, BLITZ_TRAP_TIMER_SECONDS);
    } else if (mode === "steal") {
      state.timerMax = Math.max(cleanSecs, state.matchSettings.stealTimerSeconds || 15);
    } else {
      state.timerMax = Math.max(cleanSecs, getConfiguredMainTimerSeconds() || MAIN_TIMER_SECONDS);
    }
    state.timerMode = cleanSecs > 0 ? mode : "ended";
    state.timerRunning = cleanSecs > 0;
    state.timerStatus = cleanSecs > 0 ? "running" : "finished";
    state.timerDurationMs = state.timerMax * 1000;
    state.timerRemainingMs = cleanSecs * 1000;
    state.timerEndAtMs = cleanSecs > 0 ? getWirelessServerNowMs() + cleanSecs * 1000 : null;
    renderTimerUI();
    if (isAnyTvConnected() || state.wireless.active) {
      broadcastLiveDisplayState();
    }

    if (cleanSecs > 0) {
      state.timerInterval = setInterval(onTimerTick, 1000);
    }
  }

  function pauseTimer() {
    stopTimerInterval();
    state.timerRunning = false;
    state.timerStatus = state.timerMode === "unlimited" ? "unlimited" : state.timerRemaining > 0 ? "paused" : "finished";
    state.timerRemainingMs = Math.max(0, state.timerRemaining) * 1000;
    state.timerEndAtMs = null;
    renderTimerUI();
    if (isAnyTvConnected() || state.wireless.active) {
      broadcastLiveDisplayState();
    }
  }

  function resumeTimer() {
    if (state.timerRemaining <= 0) return;
    hideVisibilityResumeBanner(true);
    stopTimerInterval();
    state.timerRunning = true;
    if (state.timerMode === "ended") {
      state.timerMode =
        state.currentQ && state.currentQ.isCharades && state.currentQ.phase !== "steal-active"
          ? "charades"
          : "main";
    }
    state.timerStatus = "running";
    state.timerDurationMs = Math.max(state.timerMax, state.timerRemaining) * 1000;
    state.timerRemainingMs = state.timerRemaining * 1000;
    state.timerEndAtMs = getWirelessServerNowMs() + state.timerRemaining * 1000;
    renderTimerUI();
    if (isAnyTvConnected() || state.wireless.active) {
      broadcastLiveDisplayState();
    }
    state.timerInterval = setInterval(onTimerTick, 1000);
  }

  function toggleTimer() {
    if (!state.currentQ || state.currentQ.revealed || isMemoryLockedPhase()) return;
    if (state.currentQ.isCharades && state.currentQ.phase !== "steal-active") {
      toggleCharadesTimer();
      return;
    }
    if (state.timerRunning) {
      pauseTimer();
    } else if (state.timerRemaining > 0) {
      resumeTimer();
    }
    persistActiveMatch();
  }

  function setCharadesDuration(seconds) {
    if (!state.currentQ || !state.currentQ.isCharades || state.currentQ.revealed) return;
    if (state.currentQ.phase === "steal-active") return;
    if (state.currentQ.charadesTimerStarted || state.timerRunning) return;

    const validSecs = [60, 90, 120].includes(Number(seconds)) ? Number(seconds) : 60;
    state.currentQ.charadesDuration = validSecs;
    state.timerRemaining = validSecs;
    state.timerMax = validSecs;
    state.timerMode = "charades";
    state.timerStatus = "idle";
    state.timerDurationMs = validSecs * 1000;
    state.timerRemainingMs = validSecs * 1000;
    state.timerEndAtMs = null;
    renderTimerUI();
    if (isAnyTvConnected() || state.wireless.active) {
      broadcastLiveDisplayState();
    }
    persistActiveMatch();
  }

  function toggleCharadesTimer() {
    if (!state.currentQ || !state.currentQ.isCharades || state.currentQ.revealed) return;
    if (state.currentQ.phase === "steal-active") return;

    if (state.timerRunning) {
      pauseTimer();
    } else if (state.timerRemaining > 0) {
      state.currentQ.charadesTimerStarted = true;
      state.timerMode = "charades";
      resumeTimer();
    }
    persistActiveMatch();
  }

  function resetCharadesTimer() {
    if (!state.currentQ || !state.currentQ.isCharades || state.currentQ.revealed) return;
    if (state.currentQ.phase === "steal-active") return;

    stopTimerInterval();
    state.timerRunning = false;
    state.currentQ.charadesTimerStarted = false;
    const dur = state.currentQ.charadesDuration || getDefaultCharadesSeconds(state.currentQ.question.points);
    state.timerRemaining = dur;
    state.timerMax = dur;
    state.timerMode = "charades";
    state.timerStatus = "idle";
    state.timerDurationMs = dur * 1000;
    state.timerRemainingMs = dur * 1000;
    state.timerEndAtMs = null;
    renderTimerUI();
    if (state.dualScreen.connected || state.wireless.active) {
      broadcastLiveDisplayState();
    }
    persistActiveMatch();
  }

  function onTimerTick() {
    if (!state.timerRunning) return;
    state.timerRemaining = Math.max(0, state.timerRemaining - 1);

    const isCharadesRound =
      Boolean(state.currentQ && state.currentQ.isCharades) && state.timerMode === "charades";

    if (isCharadesRound) {
      // آخر 10 ثوانٍ في «من غير كلام»: تكتكة متسارعة عبر Web Audio API
      if (state.timerRemaining > 0 && state.timerRemaining <= 10) {
        if (window.SeenJeemAudio && typeof window.SeenJeemAudio.playCharadesUrgentTick === "function") {
          window.SeenJeemAudio.playCharadesUrgentTick(state.timerRemaining);
        }
      }
    } else if (state.timerRemaining > 0 && state.timerRemaining <= 10) {
      if (window.SeenJeemAudio) {
        window.SeenJeemAudio.playTick(state.timerRemaining <= 5);
      }
    }

    if (
      state.timerRemaining >= 1 &&
      state.timerRemaining <= 3 &&
      !(window.TaaleelahGameFeel && typeof window.TaaleelahGameFeel.setTimerUrgency === "function")
    ) {
      triggerHaptic("tick");
    }

    let justFinished = false;
    if (state.timerRemaining === 0) {
      stopTimerInterval();
      state.timerRunning = false;
      state.timerMode = "ended";
      state.timerStatus = "finished";
      state.timerEndAtMs = null;
      state.timerRemainingMs = 0;
      justFinished = true;
      if (window.SeenJeemAudio) {
        window.SeenJeemAudio.playTimeUp();
      }
      triggerHaptic("wrong");
    }

    renderTimerUI();
    // عدم كتابة كل ثانية إلى Firebase؛ نحدّث التلفزيون المحلي فقط، ونرسل لـ Firebase عند انتهاء المؤقت فقط
    if (justFinished) {
      if (state.dualScreen.connected || state.wireless.active) {
        broadcastLiveDisplayState();
      }
    } else if (state.dualScreen.connected) {
      broadcastLiveDisplayState({ skipWireless: true });
    }
  }

  function renderTimerUI() {
    const isSteal = state.timerMode === "steal" || Boolean(state.currentQ && state.currentQ.phase === "steal-active");
    const isWaitingMemory = state.timerMode === "waiting-memory";
    const isUnlimited = state.timerMode === "unlimited" && !isSteal && !isWaitingMemory;
    const displayedSecs = isWaitingMemory
      ? Math.max(0, Math.floor(Number(state.memoryRemaining) || 0))
      : state.timerRemaining;
    const displayedMax = isWaitingMemory
      ? Math.max(1, Math.floor(Number(state.memoryTotal) || DEFAULT_MEMORY_SECONDS))
      : state.timerMax;
    const formatted = isUnlimited ? "∞" : formatTime(displayedSecs);
    dom.timerDisplay.textContent = formatted;

    const pct = isUnlimited
      ? 100
      : displayedMax > 0
        ? Math.min(100, (displayedSecs / displayedMax) * 100)
        : 0;
    dom.timerProgressBar.style.width = `${pct}%`;

    const isDanger = !isUnlimited && (isWaitingMemory ? displayedSecs > 0 && displayedSecs <= 3 : state.timerRemaining <= 10 && state.timerMode !== "waiting-video");
    const isWarning = !isUnlimited && !isDanger && !isSteal && (isWaitingMemory ? false : state.timerRemaining <= 15 && state.timerMode !== "waiting-video");
    const isUrgent5s = !isUnlimited && ((isWaitingMemory && state.memoryPhase === "viewing" && displayedSecs > 0 && displayedSecs <= 3) || (state.timerRunning && state.timerRemaining > 0 && state.timerRemaining <= 5 && !isWaitingMemory && state.timerMode !== "waiting-video"));

    if (dom.timerSection) {
      dom.timerSection.classList.toggle("steal-active", isSteal && !isDanger);
      dom.timerSection.classList.toggle("timer-urgent-5s", isUrgent5s);
    }

    if (window.TaaleelahGameFeel && typeof window.TaaleelahGameFeel.setTimerUrgency === "function") {
      const isModalOpen = Boolean(dom.questionModal && dom.questionModal.classList.contains("open"));
      const isQuestionTimerRunning =
        isModalOpen &&
        !isUnlimited &&
        !isWaitingMemory &&
        state.timerMode !== "waiting-video" &&
        Boolean(state.timerRunning);
      window.TaaleelahGameFeel.setTimerUrgency(
        dom.questionModal,
        state.timerRemaining,
        isQuestionTimerRunning
      );
    }

    dom.timerDisplay.classList.toggle("danger", isDanger);
    dom.timerDisplay.classList.toggle("warning", isWarning);
    dom.timerDisplay.classList.toggle("steal", isSteal && !isDanger);
    dom.timerDisplay.classList.toggle("paused", !isUnlimited && !isWaitingMemory && !state.timerRunning && state.timerRemaining > 0);
    dom.timerDisplay.classList.toggle("timer-urgent-5s", isUrgent5s);

    dom.timerProgressBar.classList.toggle("danger", isDanger);
    dom.timerProgressBar.classList.toggle("warning", isWarning);
    dom.timerProgressBar.classList.toggle("steal", isSteal && !isDanger);
    dom.timerProgressBar.classList.toggle("timer-urgent-5s", isUrgent5s);

    dom.timerModeLabel.classList.remove("steal-mode", "ended-mode");
    if (isWaitingMemory) {
      if (state.memoryPhase === "ready") {
        dom.timerModeLabel.innerHTML = `${uiIcon("brain")}<span>اضغط «ابدأ عرض الصورة» للبدء</span>`;
      } else if (state.memoryPhase === "loading") {
        dom.timerModeLabel.innerHTML = `${uiIcon("timer")}<span>جاري تحميل المشهد قبل بدء العدّاد...</span>`;
      } else {
        dom.timerModeLabel.innerHTML = `${uiIcon("eye")}<span>عدّاد المعاينة — ركّز في تفاصيل الصورة</span>`;
      }
    } else if (state.timerMode === "waiting-video") {
      dom.timerModeLabel.innerHTML = state.videoScene.hasError
        ? `${uiIcon("alert-triangle")}<span>تعذّر تحميل المشهد — بدّل السؤال مجاناً</span>`
        : `${uiIcon("film")}<span>جاري عرض المشهد (يبدأ المؤقت فور انتهائه)...</span>`;
    } else if (isUnlimited) {
      dom.timerModeLabel.textContent = "∞ بدون مؤقت زمني";
    } else if (state.timerMode === "ended" || state.timerRemaining === 0) {
      dom.timerModeLabel.innerHTML = `${uiIcon("bell")}<span>انتهى الوقت!</span>`;
      dom.timerModeLabel.classList.add("ended-mode");
    } else if (isSteal) {
      const stealTeam =
        state.currentQ && state.teams[state.currentQ.stealingTeamIdx]
          ? state.teams[state.currentQ.stealingTeamIdx].name
          : "الفريق المنافس";
      dom.timerModeLabel.innerHTML = state.timerRunning
        ? `${uiIcon("flame")}<span>مؤقت السرقة (${escapeHtml(stealTeam)})</span>`
        : `${uiIcon("flame")}<span>مؤقت السرقة متوقف (${escapeHtml(stealTeam)})</span>`;
      dom.timerModeLabel.classList.add("steal-mode");
    } else if (state.timerMode === "blitz-trap") {
      dom.timerModeLabel.innerHTML = state.timerRunning
        ? `${uiIcon("zap")}<span>فخ البرق المضاعف (10ث ×2)</span>`
        : `${uiIcon("zap")}<span>فخ البرق المضاعف متوقف</span>`;
    } else {
      dom.timerModeLabel.textContent = state.timerRunning
        ? "الوقت الأساسي جارٍ"
        : "المؤقت متوقف مؤقتاً";
    }

    if (state.timerRunning) {
      dom.timerToggleIcon.innerHTML = uiIcon("pause");
      dom.timerToggleText.textContent = "إيقاف";
    } else {
      dom.timerToggleIcon.innerHTML = uiIcon("play");
      dom.timerToggleText.textContent = "استئناف";
    }
    const timerLocked = isUnlimited || isMemoryLockedPhase() || Boolean(state.currentQ && state.currentQ.revealed);
    dom.btnTimerToggle.disabled = state.timerRemaining === 0 || timerLocked;
    dom.btnTimerReset.disabled = timerLocked;

    // تحديث مؤقت «من غير كلام» المدمج
    if (state.currentQ && state.currentQ.isCharades && dom.charadesTimerDisplay) {
      const cq = state.currentQ;
      dom.charadesTimerDisplay.textContent = formatted;
      if (dom.charadesTimerProgress) {
        dom.charadesTimerProgress.style.width = `${pct}%`;
      }

      const isCharadesDanger = state.timerRemaining > 0 && state.timerRemaining <= 10 && cq.charadesTimerStarted;
      const isCharadesEnded = state.timerRemaining === 0 && cq.charadesTimerStarted;

      if (dom.charadesTimerBox) {
        dom.charadesTimerBox.classList.toggle("is-danger", isCharadesDanger);
      }
      dom.charadesTimerDisplay.classList.toggle("is-danger", isCharadesDanger);
      dom.charadesTimerDisplay.classList.toggle("is-ended", isCharadesEnded);
      dom.charadesTimerDisplay.classList.toggle(
        "is-paused",
        !state.timerRunning && cq.charadesTimerStarted && state.timerRemaining > 0
      );
      if (dom.charadesTimerProgress) {
        dom.charadesTimerProgress.classList.toggle("is-danger", isCharadesDanger || isCharadesEnded);
      }

      if (dom.charadesTimerStatus) {
        if (isCharadesEnded) {
          dom.charadesTimerStatus.innerHTML = `${uiIcon("bell")}<span>انتهى وقت التمثيل!</span>`;
        } else if (isCharadesDanger) {
          dom.charadesTimerStatus.innerHTML = `${uiIcon("flame")}<span>آخر الثواني — أسرع بالتخمين!</span>`;
        } else if (state.timerRunning) {
          dom.charadesTimerStatus.innerHTML = `${uiIcon("drama")}<span>التمثيل جارٍ الآن...</span>`;
        } else if (cq.charadesTimerStarted) {
          dom.charadesTimerStatus.innerHTML = `${uiIcon("pause")}<span>المؤقت متوقف مؤقتاً</span>`;
        } else {
          dom.charadesTimerStatus.textContent = "جاهز لبدء التمثيل بعد كشف الكلمة";
        }
      }

      if (dom.charadesTimerToggleIcon && dom.charadesTimerToggleText && dom.btnCharadesTimerToggle) {
        if (state.timerRunning) {
          dom.charadesTimerToggleIcon.innerHTML = uiIcon("pause");
          dom.charadesTimerToggleText.textContent = "إيقاف مؤقت";
        } else if (cq.charadesTimerStarted && state.timerRemaining > 0) {
          dom.charadesTimerToggleIcon.innerHTML = uiIcon("play");
          dom.charadesTimerToggleText.textContent = "استئناف";
        } else {
          dom.charadesTimerToggleIcon.innerHTML = uiIcon("play");
          dom.charadesTimerToggleText.textContent = "ابدأ";
        }
        dom.btnCharadesTimerToggle.disabled = state.timerRemaining === 0 || cq.revealed;
      }

      if (dom.charadesDurationPills) {
        const lockDurationSelect = cq.charadesTimerStarted || state.timerRunning || cq.revealed;
        dom.charadesDurationPills.querySelectorAll(".charades-dur-pill").forEach((pill) => {
          const secVal = Number(pill.dataset.charadesSec);
          const isSelected = secVal === cq.charadesDuration;
          pill.classList.toggle("active", isSelected);
          pill.disabled = lockDurationSelect && !isSelected;
        });
      }
    }
  }

  /* =========================================================
     إلغاء السؤال / إظهار الإجابة / احتساب النقاط
     ========================================================= */
  function cancelCurrentQuestion() {
    if (!state.currentQ || state.currentQ.revealed) return;

    stopProgressiveBlurReveal({ clearImage: true, hideBar: true });
    stopTimerInterval();
    stopMemoryInterval();
    stopActiveAudioChallenge();
    stopActiveVideoScene();
    hideCharadesSecret();
    resetAllPlayState(false);
    closeLightbox();
    state.timerRunning = false;
    state.memoryPhase = null;

    const cq = state.currentQ;
    const hadUsedPowerups = Boolean(cq.doubleActive || cq.swappedOutIds.length > 0);

    // استعادة الحالة الكاملة قبل فتح السؤال (بما في ذلك بطاقة 2x وأي بطاقة Swap والسؤال الأصلي للخلية)
    if (state.preQuestionSnapshot) {
      state.teams = cloneTeamsState(state.preQuestionSnapshot.teams);
      state.activeTurn = normalizeTurnIndex(
        state.preQuestionSnapshot.activeTurn,
        state.teams.length
      );
      state.doubleArmed = false;
      if (state.preQuestionSnapshot.originalQuestion) {
        cq.slot.question = cloneQuestion(state.preQuestionSnapshot.originalQuestion);
        cq.slot.recycled = Boolean(state.preQuestionSnapshot.originalRecycled);
        cq.slot.previouslyPlayed = Boolean(state.preQuestionSnapshot.originalPreviouslyPlayed);
      }
    }

    state.currentQ = null;
    state.preQuestionSnapshot = null;
    resetVisualModalState();
    closeModal(dom.questionModal);
    renderScoreboard();
    renderGameBoard();
    updateUndoButtonUI();
    persistActiveMatch();

    if (hadUsedPowerups) {
      showToast("تم إلغاء السؤال واسترجاع وسائل المساعدة المستخدمة فيه ↩️", "info");
    }
  }

  function revealAnswer(isSilentRestore = false) {
    if (!state.currentQ || state.currentQ.revealed || isMemoryLockedPhase()) return;

    stopProgressiveBlurReveal({ clearImage: true, fromReveal: !isSilentRestore });
    stopTimerInterval();
    stopMemoryInterval();
    hideVisibilityResumeBanner(true);
    if (state.videoScene && state.videoScene.controller) {
      state.videoScene.controller.pause();
      if (typeof state.videoScene.controller.setAnswerRevealed === "function") {
        state.videoScene.controller.setAnswerRevealed(true);
      }
    }
    hideCharadesSecret();
    state.timerRunning = false;
    state.memoryPhase = null;
    state.currentQ.revealed = true;
    state.currentQ.phase = "revealed";

    if (!isSilentRestore && window.SeenJeemAudio) {
      window.SeenJeemAudio.playReveal();
    }
    if (!isSilentRestore && window.TaaleelahTvSync && window.TaaleelahTvSync.isPaired()) {
      window.TaaleelahTvSync.triggerSfx("reveal");
    }

    const cq = state.currentQ;
    populateAnswerCardContent(cq.question, cq.visualType);

    const ownerIdx = cq.activeTeamAtOpen;
    const ownerPts = computeEffectiveQuestionPoints(cq);
    const rivalPts = computeDiscountedBasePoints(cq); // لا تنتقل 2x للمنافس أبداً
    const isCallOutActive =
      cq.hiddenTwist === "call-out" &&
      Number.isInteger(cq.callOutTargetIdx) &&
      Boolean(state.teams[cq.callOutTargetIdx]);

    if (dom.awardButtonsGrid) {
      dom.awardButtonsGrid.innerHTML = "";
      if (isCallOutActive) {
        const targetIdx = cq.callOutTargetIdx;
        const targetTeam = state.teams[targetIdx];
        const ownerTeam = state.teams[ownerIdx] || state.teams[0];
        const challengerTotalPts = rivalPts + CALLOUT_CHALLENGE_BONUS;
        dom.awardButtonsGrid.dataset.teamCount = "2";

        const rivalWonBtn = document.createElement("button");
        rivalWonBtn.type = "button";
        rivalWonBtn.id = "btn-callout-rival-won";
        rivalWonBtn.className = `btn btn-award-team${targetIdx + 1}`;
        rivalWonBtn.innerHTML = `
          <span class="award-team-label">أجاب المنافس (${escapeHtml(targetTeam.name)})</span>
          <span class="award-points-row">
            <span class="award-points-tag">(+${rivalPts})</span>
            <kbd class="kbd-hint kbd-hint-light">${targetIdx + 1}</kbd>
          </span>
        `;
        rivalWonBtn.addEventListener("click", () => awardQuestion(targetIdx));
        dom.awardButtonsGrid.appendChild(rivalWonBtn);

        const rivalWrongBtn = document.createElement("button");
        rivalWrongBtn.type = "button";
        rivalWrongBtn.id = "btn-callout-rival-wrong";
        rivalWrongBtn.className = `btn btn-award-team${ownerIdx + 1} btn-callout-challenger-win`;
        rivalWrongBtn.innerHTML = `
          <span class="award-team-label">أخطأ المنافس — النقاط لصاحب التحدي (${escapeHtml(ownerTeam.name)})</span>
          <span class="award-points-row">
            <span class="award-points-tag">(+${challengerTotalPts} • +${CALLOUT_CHALLENGE_BONUS} بونص)</span>
            <kbd class="kbd-hint kbd-hint-light">0</kbd>
          </span>
        `;
        rivalWrongBtn.addEventListener("click", () => awardQuestion(null));
        dom.awardButtonsGrid.appendChild(rivalWrongBtn);
      } else {
        dom.awardButtonsGrid.dataset.teamCount = String(state.teams.length);
        state.teams.forEach((team, idx) => {
          const pts = idx === ownerIdx ? ownerPts : rivalPts;
          const isDoubledForOwner = Boolean((cq.doubleActive || cq.blitzTrapActive) && idx === ownerIdx);
          const ptsText = isDoubledForOwner ? `(+${pts} • 2x)` : `(+${pts})`;
          const btn = document.createElement("button");
          btn.type = "button";
          btn.id = `btn-award-team${idx + 1}`;
          btn.className = `btn btn-award-team${idx + 1}`;
          btn.innerHTML = `
            <span class="award-team-label">فاز ${escapeHtml(team.name)}</span>
            <span class="award-points-row">
              <span class="award-points-tag">${ptsText}</span>
              <kbd class="kbd-hint kbd-hint-light">${idx + 1}</kbd>
            </span>
          `;
          btn.addEventListener("click", () => awardQuestion(idx));
          dom.awardButtonsGrid.appendChild(btn);
        });

        const noneBtn = document.createElement("button");
        noneBtn.type = "button";
        noneBtn.id = "btn-award-none";
        noneBtn.className = "btn btn-award-none";
        noneBtn.innerHTML = `
          <span class="award-team-label">لا أحد</span>
          <span class="award-points-row">
            <span class="award-points-tag">(0)</span>
            <kbd class="kbd-hint">0</kbd>
          </span>
        `;
        noneBtn.addEventListener("click", () => awardQuestion(null));
        dom.awardButtonsGrid.appendChild(noneBtn);
      }
    }

    dom.btnCancelQuestion.hidden = true;
    dom.answerSection.hidden = false;
    if (!isSilentRestore) {
      dom.answerSection.classList.remove("is-pop-in");
      void dom.answerSection.offsetWidth;
      dom.answerSection.classList.add("is-pop-in");
    }
    updateQuestionPointsAndBanners();
    updateTacticalControlsUI();
    updateModalPhaseUI();

    persistActiveMatch();
    if (!isSilentRestore) {
      dom.answerSection.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  function awardQuestion(winnerTeamIndex) {
    if (!state.currentQ || !state.currentQ.revealed) return;

    const cq = state.currentQ;
    const ownerIdx = cq.activeTeamAtOpen;

    if (
      cq.hiddenTwist === "call-out" &&
      Number.isInteger(cq.callOutTargetIdx) &&
      state.teams[cq.callOutTargetIdx]
    ) {
      const targetIdx = cq.callOutTargetIdx;
      const targetTeam = state.teams[targetIdx];
      const ownerTeam = state.teams[ownerIdx] || state.teams[0];
      const basePts = computeDiscountedBasePoints(cq);

      if (winnerTeamIndex === targetIdx) {
        if (window.SeenJeemAudio) window.SeenJeemAudio.playScore(true);
        if (window.TaaleelahTvSync && window.TaaleelahTvSync.isPaired()) {
          window.TaaleelahTvSync.triggerSfx("correct");
        }
        triggerHaptic("correct");
        showToast(`+${basePts} نقطة لـ ${targetTeam.name} بعد كسب التحدي!`, "success");
        commitQuestionResolution({
          winnerTeamIndex: targetIdx,
          awardedPoints: basePts,
          actionType: "callout-rival-win",
          undoLabel: `نجاح ${targetTeam.name} في تحدّاني بالاسم (+${basePts} نقطة)`,
          showBriefAnswerPreview: false
        });
      } else {
        const totalPts = basePts + CALLOUT_CHALLENGE_BONUS;
        if (window.SeenJeemAudio) window.SeenJeemAudio.playScore(true);
        if (window.TaaleelahTvSync && window.TaaleelahTvSync.isPaired()) {
          window.TaaleelahTvSync.triggerSfx("correct");
        }
        triggerHaptic("correct");
        showToast(`كسب «${ownerTeam.name}» التحدي! +${totalPts} نقطة`, "success");
        commitQuestionResolution({
          winnerTeamIndex: ownerIdx,
          awardedPoints: totalPts,
          actionType: "callout-challenger-win",
          undoLabel: `فوز ${ownerTeam.name} في تحدّاني بالاسم (+${totalPts} نقطة)`,
          showBriefAnswerPreview: false,
          callOutBonusAwarded: CALLOUT_CHALLENGE_BONUS
        });
      }
      return;
    }

    const hasWinner =
      Number.isInteger(winnerTeamIndex) &&
      winnerTeamIndex >= 0 &&
      winnerTeamIndex < state.teams.length;

    const awardedPoints = hasWinner
      ? winnerTeamIndex === ownerIdx
        ? computeEffectiveQuestionPoints(cq)
        : computeDiscountedBasePoints(cq)
      : 0;

    const undoLabel = hasWinner
      ? `منح ${awardedPoints} نقطة لـ ${state.teams[winnerTeamIndex].name}`
      : `إغلاق سؤال (${cq.question.points}) بدون نقاط`;

    if (hasWinner) {
      if (window.SeenJeemAudio) {
        window.SeenJeemAudio.playScore(true);
      }
      if (window.TaaleelahTvSync && window.TaaleelahTvSync.isPaired()) {
        window.TaaleelahTvSync.triggerSfx("correct");
      }
      triggerHaptic("correct");
      showToast(`+${awardedPoints} نقطة لـ ${state.teams[winnerTeamIndex].name}! 🎉`, "success");
    } else {
      if (window.SeenJeemAudio) {
        window.SeenJeemAudio.playNoScore();
      }
      if (window.TaaleelahTvSync && window.TaaleelahTvSync.isPaired()) {
        window.TaaleelahTvSync.triggerSfx("wrong");
      }
      triggerHaptic("wrong");
      showToast("لا أحد حصل على النقاط (0 نقطة)", "info");
    }

    commitQuestionResolution({
      winnerTeamIndex: hasWinner ? winnerTeamIndex : null,
      awardedPoints,
      actionType: hasWinner ? "award" : "no-score",
      undoLabel,
      showBriefAnswerPreview: false
    });
  }

  /* =========================================================
     وضع الشاشتين للعرض التلفزيوني ولوحة تحكم المقدّم (Dual-Screen Host)
     ========================================================= */
  function installHostAudioRouter() {
    if (!window.SeenJeemAudio || !liveSync || liveSync.isDisplayMode()) return;
    if (window.SeenJeemAudio.__dualRouted) return;

    const audioObj = window.SeenJeemAudio;
    const methods = [
      "playTileOpen",
      "playUndo",
      "playTick",
      "playCharadesUrgentTick",
      "playTimeUp",
      "playHint",
      "playDoubleArm",
      "playStealAlert",
      "playWrongAnswer",
      "playLifeline",
      "playReveal",
      "playScore",
      "playNoScore",
      "playVictory",
      "playVolumeTestTick",
      "playTestChime",
      "playDrumroll",
      "playApplause",
      "playSadTrombone",
      "playAttentionChime",
      "playFanfare",
      "playSoundboard",
      "playStreakSuccess",
      "playBuzzerWin"
    ];

    methods.forEach((methodName) => {
      const origFn = audioObj[methodName];
      if (typeof origFn !== "function") return;
      audioObj[methodName] = function (...args) {
        if (audioObj.isMuted()) return;
        if (state.dualScreen.connected && state.dualScreen.audioRoute === "display") {
          liveSync.broadcastSfx(methodName, args);
          return;
        }
        return origFn.apply(audioObj, args);
      };
    });

    audioObj.__dualRouted = true;
  }

  function renderDualScreenStatusUI() {
    const connected = Boolean(state.dualScreen.connected);
    const route = state.dualScreen.audioRoute;

    if (dom.dualScreenStatusPill) {
      const label = connected ? "شاشة العرض متصلة" : "وضع الشاشة الواحدة";
      dom.dualScreenStatusPill.innerHTML =
        `<span class="dual-status-dot" aria-hidden="true"></span>` +
        `<span class="dual-status-label">${label}</span>`;
      dom.dualScreenStatusPill.classList.toggle("is-connected", connected);
      dom.dualScreenStatusPill.classList.toggle("is-single", !connected);
    }

    if (dom.btnToggleAudioRoute) {
      dom.btnToggleAudioRoute.hidden = !connected;
      const routeIcon =
        window.TaaleelahIcons && typeof window.TaaleelahIcons.getIcon === "function"
          ? window.TaaleelahIcons.getIcon(route === "display" ? "tv" : "laptop", "ui-icon")
          : "";
      const routeLabel = route === "display" ? "الصوت: التلفزيون" : "الصوت: المقدّم";
      dom.btnToggleAudioRoute.innerHTML = `${routeIcon}<span>${routeLabel}</span>`;
      dom.btnToggleAudioRoute.title =
        route === "display"
          ? "المؤثرات الصوتية تعمل من شاشة العرض (التلفزيون) فقط لمنع الصدى — اضغط للتبديل لجهاز المقدّم"
          : "المؤثرات الصوتية تعمل من جهاز المقدّم فقط — اضغط للتبديل للتلفزيون";
    }
    if (dom.btnResyncTv) dom.btnResyncTv.hidden = !connected;
    if (dom.btnCloseTv) dom.btnCloseTv.hidden = !connected;

    if (dom.btnOpenTvDisplay) {
      dom.btnOpenTvDisplay.classList.toggle("is-live", connected);
    }

    if (state.currentQ) {
      updateModalPhaseUI();
    }
    if (state.charadesSolo && dom.charadesSoloModal && dom.charadesSoloModal.classList.contains("open")) {
      renderCsoloView();
    }
  }

  function renderHostCockpitUI() {
    const isDdWager = Boolean(
      state.currentQ && state.currentQ.isDailyDouble && state.currentQ.dailyDoublePhase === "wager"
    );
    const isDualActive = Boolean(state.dualScreen.connected && state.currentQ && !isDdWager);
    const qModalCard = dom.questionModal ? dom.questionModal.querySelector(".question-modal-card") : null;
    if (qModalCard) {
      qModalCard.classList.toggle("is-host-cockpit", isDualActive);
    }

    if (dom.hostTvStatusBar) dom.hostTvStatusBar.hidden = !isDualActive;
    if (dom.hostCockpitCard) dom.hostCockpitCard.hidden = !isDualActive;

    if (!isDualActive) return;

    const cq = state.currentQ;
    const q = cq.question;

    // 1) شريط معاينة ما هو مكشوف حالياً على التلفزيون
    if (dom.hostTvVisibilityPill) {
      dom.hostTvVisibilityPill.classList.remove("state-hidden", "state-hint", "state-revealed");
      if (cq.revealed || cq.stealPeekedAnswer) {
        dom.hostTvVisibilityPill.innerHTML = `${uiIcon("check-circle")}<span>الإجابة مكشوفة</span>`;
        dom.hostTvVisibilityPill.classList.add("state-revealed");
      } else if (cq.hintUsed) {
        dom.hostTvVisibilityPill.innerHTML = `${uiIcon("lightbulb")}<span>التلميح مكشوف</span>`;
        dom.hostTvVisibilityPill.classList.add("state-hint");
      } else {
        dom.hostTvVisibilityPill.innerHTML = `${uiIcon("eye-off")}<span>الإجابة مخفية</span>`;
        dom.hostTvVisibilityPill.classList.add("state-hidden");
      }
    }

    if (dom.hostTvMaskPill) {
      let maskHtml = "";
      if (cq.isCharades) {
        maskHtml = cq.revealed
          ? `${uiIcon("drama")}<span>الكلمة مكشوفة</span>`
          : `${uiIcon("drama")}<span>التلفزيون يعرض التصنيف وعدد الكلمات فقط</span>`;
      } else if (cq.visualType === "blur") {
        maskHtml = cq.revealed
          ? `${uiIcon("sparkles")}<span>واضحة</span>`
          : cq.blurReduced
            ? `${uiIcon("eye")}<span>تغبيش مخفّف</span>`
            : `${uiIcon("cloud-fog")}<span>مغبّشة</span>`;
      } else if (cq.visualType === "zoom") {
        maskHtml = cq.revealed
          ? `${uiIcon("sparkles")}<span>كاملة</span>`
          : cq.zoomReduced
            ? `${uiIcon("zoom-out")}<span>زوم مخفّف</span>`
            : `${uiIcon("zoom-in")}<span>زوم شديد</span>`;
      } else if (cq.visualType === "memory") {
        maskHtml =
          state.memoryPhase === "ready"
            ? `${uiIcon("brain")}<span>شاشة الاستعداد</span>`
            : state.memoryPhase === "viewing"
              ? `${uiIcon("eye")}<span>عرض الصورة (${state.memoryRemaining}ث)</span>`
              : `${uiIcon("help-circle")}<span>السؤال ظاهر</span>`;
      }
      dom.hostTvMaskPill.innerHTML = maskHtml;
      dom.hostTvMaskPill.hidden = !maskHtml;
    }

    // 2) بطاقة المقدّم السرية (الإجابة + التلميح + الشرح/فكرة التمثيل فوراً للمقدّم)
    if (dom.hostCockpitCharadesTag) {
      dom.hostCockpitCharadesTag.hidden = !cq.isCharades;
    }
    if (dom.hostCockpitAnswerText) {
      dom.hostCockpitAnswerText.textContent = q.answer || "";
    }

    const hintText = getVisualSanitizedQuestion(q).mergedHint;
    if (dom.hostCockpitHintRow && dom.hostCockpitHintText && dom.btnHostProjectHint) {
      if (hintText) {
        dom.hostCockpitHintRow.hidden = false;
        dom.hostCockpitHintText.textContent = hintText;
        const pct = Math.round((Number(state.matchSettings.hintPenalty) || 0) * 100);
        if (cq.hintUsed) {
          dom.btnHostProjectHint.disabled = true;
          dom.btnHostProjectHint.innerHTML = `${uiIcon("check")}<span>معروض على التلفزيون</span>`;
        } else if (!state.matchSettings.hintEnabled) {
          dom.btnHostProjectHint.disabled = true;
          dom.btnHostProjectHint.textContent = "التلميح معطّل بالإعدادات";
        } else {
          dom.btnHostProjectHint.disabled = cq.revealed || cq.phase !== "answering" || isMemoryLockedPhase();
          dom.btnHostProjectHint.innerHTML =
            pct > 0
              ? `${uiIcon("tv")}<span>إظهار التلميح على التلفزيون (-${pct}%)</span>`
              : `${uiIcon("tv")}<span>إظهار التلميح على التلفزيون</span>`;
        }
      } else {
        dom.hostCockpitHintRow.hidden = true;
      }
    }

    const expText = typeof q.explanation === "string" ? q.explanation.trim() : "";
    if (dom.hostCockpitExpRow && dom.hostCockpitExpText && dom.hostCockpitExpLabel) {
      if (expText) {
        dom.hostCockpitExpRow.hidden = false;
        dom.hostCockpitExpLabel.innerHTML = cq.isCharades
          ? `${uiIcon("drama")}<span>فكرة التمثيل (للممثّل فقط):</span>`
          : `${uiIcon("pin")}<span>الشرح:</span>`;
        dom.hostCockpitExpText.textContent = expText;
      } else {
        dom.hostCockpitExpRow.hidden = true;
      }
    }
  }

  function buildDisplayQuestionPayload(cq, forceAnswerRevealed = false) {
    if (!cq || !cq.question) return null;
    const q = cq.question;
    const allowAnswer = Boolean(forceAnswerRevealed || cq.revealed || cq.stealPeekedAnswer);
    const allowHint = Boolean(cq.hintUsed);
    const hintPenaltyPct = state.matchSettings.hintEnabled
      ? Math.round((Number(state.matchSettings.hintPenalty) || 0) * 100)
      : 0;

    const answerImgSrc =
      q.answerImage && q.answerImage.trim()
        ? q.answerImage
        : cq.visualType === "memory" && q.questionImage && q.questionImage.trim()
          ? q.questionImage
          : null;

    const qTimerStatus =
      state.timerMode === "unlimited"
        ? "unlimited"
        : state.timerRunning
          ? "running"
          : state.timerRemaining === 0 || state.timerMode === "ended"
            ? "finished"
            : state.timerStatus === "paused"
              ? "paused"
              : "idle";

    const whoAmIActive = isWhoAmIQuestion(q, cq.category);
    const whoAmIAllClues = whoAmIActive ? getWhoAmICluesList(q) : [];
    const whoAmIRevealedCount = whoAmIActive
      ? Math.max(0, Math.min(whoAmIAllClues.length, Math.floor(Number(cq.whoAmICluesRevealed) || 0)))
      : 0;
    const whoAmIRevealedList = whoAmIActive ? whoAmIAllClues.slice(0, whoAmIRevealedCount) : [];

    const visCleanLive = getVisualSanitizedQuestion(q, cq.category);
    const hideMemoryQuestionText = Boolean(cq.visualType === "memory" && isMemoryLockedPhase() && !allowAnswer);
    const hideMemorySceneImage = Boolean(cq.visualType === "memory" && state.memoryPhase === "question" && !allowAnswer);
    const singleHintClean = visCleanLive.mergedHint;
    const revealedHints = whoAmIActive
      ? whoAmIRevealedList.slice()
      : allowHint && singleHintClean
        ? [singleHintClean]
        : [];
    const revealedHintsCount = revealedHints.length;
    const hintShown = Boolean(allowHint || revealedHintsCount > 0);
    const effectiveHintText = revealedHintsCount > 0
      ? revealedHints[revealedHintsCount - 1]
      : allowHint && singleHintClean
        ? singleHintClean
        : null;

    const rawImagesList = Array.isArray(q.images)
      ? q.images.filter((item) => item !== undefined && item !== null && item !== "")
      : q.images && typeof q.images === "object"
        ? Object.keys(q.images)
            .sort((a, b) => Number(a) - Number(b))
            .map((k) => q.images[k])
            .filter((item) => item !== undefined && item !== null && item !== "")
        : null;

    const rawItemsWithImages = Array.isArray(q.items)
      ? q.items
          .filter((it) => it && (typeof it === "string" || it.image || it.imageUrl || it.img || it.url || it.src))
          .map((it) =>
            typeof it === "string"
              ? it
              : {
                  url: it.url || it.src || it.image || it.imageUrl || it.img || "",
                  label: it.label || it.title || it.name || ""
                }
          )
      : null;

    const resolvedVideoScene =
      cq.visualType === "video" && window.AlMaidanVideoScenePlayer
        ? (() => {
            const vc = window.AlMaidanVideoScenePlayer.resolveVideoConfig(q);
            return {
              videoType: vc.videoType,
              videoUrl: vc.videoUrl || null,
              videoId: vc.videoId || null,
              videoMode: vc.videoMode,
              startTime: Number(vc.startTime) || 0,
              questionEndTime: vc.questionEndTime !== null && vc.questionEndTime !== undefined ? Number(vc.questionEndTime) : null,
              endTime: vc.endTime !== null && vc.endTime !== undefined ? Number(vc.endTime) : null,
              answerStartTime: allowAnswer && vc.answerStartTime !== null && vc.answerStartTime !== undefined ? Number(vc.answerStartTime) : null,
              answerEndTime: allowAnswer && vc.answerEndTime !== null && vc.answerEndTime !== undefined ? Number(vc.answerEndTime) : null,
              revealEndTime: allowAnswer && vc.revealEndTime !== null && vc.revealEndTime !== undefined ? Number(vc.revealEndTime) : null,
              hasRevealSegment: Boolean(allowAnswer && vc.hasRevealSegment),
              videoAction: state.videoScene && state.videoScene.lastAction ? { ...state.videoScene.lastAction } : null
            };
          })()
        : null;

    return {
      questionId: q.id || "",
      categoryId: cq.category.id,
      categoryName: cq.category.name,
      categoryIcon: cq.category.icon || "🎯",
      categoryColor: getCategoryAccentColor(cq.category),
      type: q.type || cq.visualType || "normal",
      basePoints: Number(q.points) || 200,
      discountedBasePoints: computeDiscountedBasePoints(cq),
      effectivePoints: computeEffectiveQuestionPoints(cq),
      stealPoints: computeStealQuestionPoints(cq),
      hintPenaltyPct,
      isDailyDouble: Boolean(cq.isDailyDouble),
      dailyDoublePhase: cq.dailyDoublePhase || "question",
      dailyDoubleWager: cq.isDailyDouble ? Number(cq.dailyDoubleWager) || 0 : 0,
      dailyDoubleMaxWager: cq.isDailyDouble ? Number(cq.dailyDoubleMaxWager) || 0 : 0,
      visualType: cq.visualType || "normal",
      isCharades: Boolean(cq.isCharades),
      charadesHeader: cq.isCharades
        ? parseCharadesHeader(q.question, q.answer, cq.category.name)
        : null,
      phase: forceAnswerRevealed ? "closing-preview" : cq.phase || "answering",
      activeTeamAtOpen: cq.activeTeamAtOpen,
      stealingTeamIdx: cq.stealingTeamIdx,
      doubleActive: Boolean(cq.doubleActive),
      hintRevealed: hintShown,
      hintShown,
      revealedHintsCount,
      revealedHints,
      hintUpdatedAt: cq.hintUpdatedAt || null,
      answerRevealed: allowAnswer,
      questionText: cq.isCharades || hideMemoryQuestionText
        ? null
        : whoAmIActive
          ? cleanWhoAmIQuestionText(q.question, q)
          : visCleanLive.cleanQuestion || q.question,
      // جميع حقول الصور المفردة والمتعددة مطبّعة نسبةً إلى جذر النطاق (لـ اربط بين الصورتين وجميع الفئات البصرية)
      questionImage: hideMemorySceneImage
        ? null
        : normalizeAssetPath(q.questionImage || q.image || q.imageUrl || q.img || (q.media && q.media.url) || q.mediaUrl || q.photo || "") || null,
      image: normalizeAssetPath(q.image || "") || null,
      imageUrl: normalizeAssetPath(q.imageUrl || "") || null,
      img: normalizeAssetPath(q.img || "") || null,
      mediaUrl: normalizeAssetPath(q.mediaUrl || "") || null,
      photo: normalizeAssetPath(q.photo || "") || null,
      images:
        rawImagesList && rawImagesList.length > 0
          ? rawImagesList.map((entry) => normalizeAssetPath(typeof entry === "string" ? entry : (entry && (entry.url || entry.src || entry.image)) || "")).filter(Boolean)
          : null,
      image1: q.image1 || null,
      image2: q.image2 || null,
      leftImage: q.leftImage || null,
      rightImage: q.rightImage || null,
      firstImage: q.firstImage || null,
      secondImage: q.secondImage || null,
      items: rawItemsWithImages && rawItemsWithImages.length > 0 ? rawItemsWithImages : null,
      showPlus: Boolean(q.showPlus),
      differencesCount: q.differencesCount || null,
      differencesFound: Math.max(0, Math.floor(Number(cq.differencesFound) || 0)),
      answerImageMode: cq.answerImageMode || "answer",
      audioChallenge:
        cq.visualType === "audio" && typeof q.audioUrl === "string" && q.audioUrl.trim()
          ? {
              hasAudio: true,
              audioSrc: q.audioUrl.trim(),
              clipStart: Number.isFinite(Number(q.audioStart)) && Number(q.audioStart) >= 0 ? Number(q.audioStart) : 0,
              clipEnd:
                q.audioEnd !== undefined && q.audioEnd !== null && Number.isFinite(Number(q.audioEnd)) && Number(q.audioEnd) > (Number(q.audioStart) || 0)
                  ? Number(q.audioEnd)
                  : null,
              playing: Boolean(state.audioChallenge.status && state.audioChallenge.status.playing),
              teaserActive: Boolean(state.audioChallenge.status && state.audioChallenge.status.teaserActive),
              currentTime: Number(state.audioChallenge.status && state.audioChallenge.status.currentTime) || 0,
              duration: Number(state.audioChallenge.status && state.audioChallenge.status.duration) || 0,
              volume: Number(state.audioChallenge.status && state.audioChallenge.status.volume) || 0.85,
              route: getEffectiveAudioChallengeRoute()
            }
          : null,
      videoScene: resolvedVideoScene,
      videoType: resolvedVideoScene ? resolvedVideoScene.videoType : null,
      videoId: resolvedVideoScene ? resolvedVideoScene.videoId : null,
      videoMode: resolvedVideoScene ? resolvedVideoScene.videoMode : null,
      startTime: resolvedVideoScene ? resolvedVideoScene.startTime : null,
      questionEndTime: resolvedVideoScene ? resolvedVideoScene.questionEndTime : null,
      endTime: resolvedVideoScene ? resolvedVideoScene.endTime : null,
      answerEndTime: resolvedVideoScene ? resolvedVideoScene.answerEndTime : null,
      revealEndTime: resolvedVideoScene ? resolvedVideoScene.revealEndTime : null,
      videoAction: resolvedVideoScene ? resolvedVideoScene.videoAction : null,
      blurLevel: cq.blurLevel !== undefined ? cq.blurLevel : null,
      halfBlur: cq.halfBlur !== undefined ? cq.halfBlur : null,
      blurReduced: Boolean(cq.blurReduced),
      isBlurred: Boolean(cq.visualType === "blur" || q.isBlurred),
      zoomLevel: cq.zoomLevel !== undefined ? cq.zoomLevel : null,
      halfZoom: cq.halfZoom !== undefined ? cq.halfZoom : null,
      zoomOrigin: cq.zoomOrigin || "center center",
      zoomReduced: Boolean(cq.zoomReduced),
      crop: q.crop || null,
      timerRemaining: state.timerMode === "waiting-memory" ? state.memoryRemaining : state.timerRemaining,
      timerMax: state.timerMode === "waiting-memory" ? state.memoryTotal : state.timerMax,
      timerMode: state.timerMode,
      timerRunning: Boolean(state.timerRunning),
      timer: buildTimerDescriptor(
        qTimerStatus,
        state.timerMax,
        state.timerRemaining,
        state.timerEndAtMs
      ),
      charadesDuration: cq.charadesDuration || 60,
      charadesTimerStarted: Boolean(cq.charadesTimerStarted),
      memoryPhase: state.memoryPhase || null,
      memoryRemaining: state.memoryRemaining,
      memoryTotal: state.memoryTotal,
      memoryTimer:
        cq.visualType === "memory"
          ? buildTimerDescriptor(
              state.memoryPhase === "viewing" ? "running" : state.memoryTimerStatus,
              state.memoryTotal,
              state.memoryRemaining,
              state.memoryTimerEndAtMs
            )
          : null,
      // بروتوكول منع تسريب الإجابات: لا نمرر التلميح أو الإجابة أو الشرح إلا عند كشفها صراحةً
      hintText: effectiveHintText,
      hint: effectiveHintText,
      whoAmIRevealedClues: whoAmIActive ? whoAmIRevealedList : null,
      whoAmICluePenalty: whoAmIActive ? getWhoAmICluePenalty(q) : 0,
      answerText: allowAnswer ? q.answer || null : null,
      explanationText: allowAnswer ? q.explanation || null : null,
      answerImage: allowAnswer ? answerImgSrc : null
    };
  }

  function buildDisplayBoardPayload() {
    return state.boardCategories.map((bc) => {
      const allSlots = [...bc.rightColumn, ...bc.leftColumn];
      const remainingInCat = allSlots.filter((s) => !s.played && s.question).length;
      const mapSlot = (s) => ({
        points: Number(s.points) || 200,
        played: Boolean(s.played),
        winnerTeam: Number.isInteger(s.winnerTeam) ? s.winnerTeam : null,
        recycled: Boolean(s.recycled),
        hasQuestion: Boolean(s.question)
      });
      return {
        category: {
          id: bc.category.id,
          name: bc.category.name,
          icon: bc.category.icon || "🎯",
          color: getCategoryAccentColor(bc.category),
          image: typeof bc.category.image === "string" ? bc.category.image : ""
        },
        remainingInCat,
        rightColumn: bc.rightColumn.map(mapSlot),
        leftColumn: bc.leftColumn.map(mapSlot)
      };
    });
  }

  function buildDisplayWinnerPayload() {
    const leaderIndices = finalRoundEngine
      ? finalRoundEngine.getLeaderIndices(state.teams)
      : [0];
    const isDraw = leaderIndices.length !== 1;
    const winnerIdx = !isDraw ? leaderIndices[0] : null;
    const eyebrow = isDraw ? "منافسة متكافئة!" : "مبروك الفوز!";
    const title = !isDraw && state.teams[winnerIdx]
      ? `الفائز: ${state.teams[winnerIdx].name}`
      : leaderIndices.length === 2
        ? `تعادل مثير بين ${state.teams[leaderIndices[0]].name} و${state.teams[leaderIndices[1]].name}`
        : `تعادل مثير بين ${leaderIndices.length} فرق في الصدارة!`;
    return {
      winnerIdx,
      leaderIndices,
      eyebrow,
      title,
      teams: state.teams.map((t) => ({ id: t.id, name: t.name, color: t.color || "", score: t.score })),
      analytics: computeMatchAnalytics()
    };
  }

  function broadcastLiveDisplayState({ skipWireless = false } = {}) {
    if (!liveSync || liveSync.isDisplayMode()) return;

    const isBaraOpen = Boolean(
      window.SeenJeemBaraSalfa &&
      typeof window.SeenJeemBaraSalfa.isOpen === "function" &&
      window.SeenJeemBaraSalfa.isOpen()
    );
    const isMafiaOpen = Boolean(
      window.SeenJeemMafia &&
      typeof window.SeenJeemMafia.isOpen === "function" &&
      window.SeenJeemMafia.isOpen()
    );
    const isAudioChallengeOpen = Boolean(
      window.SeenJeemAudioChallengeMode &&
      typeof window.SeenJeemAudioChallengeMode.isOpen === "function" &&
      window.SeenJeemAudioChallengeMode.isOpen()
    );
    const isTournamentOpen = Boolean(
      window.SeenJeemTournament &&
      typeof window.SeenJeemTournament.isOpen === "function" &&
      window.SeenJeemTournament.isOpen()
    );
    const isBlitzOpen =
      dom.blitzModal &&
      dom.blitzModal.classList.contains("open") &&
      Boolean(state.blitz);
    const isCsoloOpen =
      dom.charadesSoloModal &&
      dom.charadesSoloModal.classList.contains("open") &&
      Boolean(state.charadesSolo);
    const isGameActive = dom.gameScreen && dom.gameScreen.classList.contains("active");
    const isWinnerOpen = dom.winnerModal && dom.winnerModal.classList.contains("open");
    const isFinalOpen =
      dom.finalRoundModal &&
      dom.finalRoundModal.classList.contains("open") &&
      Boolean(state.finalRound);
    const isQuestionOpen =
      dom.questionModal &&
      dom.questionModal.classList.contains("open") &&
      (Boolean(state.currentQ) || Boolean(state.dualScreen.closingPreviewQuestion));

    let screen = "setup";
    let customWinnerView = null;
    if (isAudioChallengeOpen) {
      screen = "audio-challenge";
    } else if (isMafiaOpen) {
      screen = "mafia";
    } else if (isBaraOpen) {
      screen = "bara-salfa";
    } else if (isTournamentOpen) {
      screen = "tournament";
    } else if (isBlitzOpen) {
      if (state.blitz.phase === "finished") {
        screen = "winner";
        customWinnerView = buildSideModeWinnerPayload(state.blitz.teams, "⚡ نهاية جولة البرق السريعة!");
      } else {
        screen = "blitz";
      }
    } else if (isCsoloOpen) {
      if (state.charadesSolo.phase === "finished") {
        screen = "winner";
        customWinnerView = buildSideModeWinnerPayload(
          state.charadesSolo.teams,
          "🎭 نهاية تحدي «من غير كلام»!"
        );
      } else {
        screen = "charades-solo";
      }
    } else if (isWinnerOpen) {
      screen = "winner";
    } else if (isFinalOpen) {
      screen = "final";
    } else if (isQuestionOpen) {
      screen = "question";
    } else if (isGameActive) {
      screen = "board";
    }

    const acPayload =
      screen === "audio-challenge" &&
      window.SeenJeemAudioChallengeMode &&
      typeof window.SeenJeemAudioChallengeMode.buildSanitizedDisplayPayload === "function"
        ? window.SeenJeemAudioChallengeMode.buildSanitizedDisplayPayload()
        : null;
    const effectiveTeams =
      acPayload && Array.isArray(acPayload.teams) && acPayload.teams.length > 0 ? acPayload.teams : state.teams;

    const setupNames = getSetupTeamNames();
    const snapshot = {
      screen,
      setupInfo: {
        team1Name: setupNames[0] || "الفريق الأول",
        team2Name: setupNames[1] || "الفريق الثاني",
        teamNames: setupNames,
        selectedCount: state.selectedCategoryIds.length
      },
      teams: effectiveTeams,
      activeTurn: state.activeTurn,
      doubleArmed: state.doubleArmed,
      remainingPlayable: countRemainingPlayableQuestions(),
      totalSlots: countTotalBoardSlots(),
      matchSettings: state.matchSettings,
      board: isGameActive ? buildDisplayBoardPayload() : [],
      questionView:
        screen === "question"
          ? state.currentQ
            ? buildDisplayQuestionPayload(state.currentQ, false)
            : state.dualScreen.closingPreviewQuestion
          : null,
      finalRoundView:
        screen === "final" && finalRoundEngine && state.finalRound
          ? (() => {
              const payload = finalRoundEngine.buildSanitizedDisplayPayload(state.finalRound, state.teams);
              if (payload) {
                const fr = state.finalRound;
                const st = fr.timerRunning
                  ? "running"
                  : fr.timerRemaining === 0
                    ? "finished"
                    : fr.timerStatus || "idle";
                payload.timer = buildTimerDescriptor(st, fr.timerMax || 60, fr.timerRemaining, fr.timerEndAtMs);
              }
              return payload;
            })()
          : null,
      winnerView:
        screen === "winner" ? customWinnerView || buildDisplayWinnerPayload() : null,
      blitzView:
        screen === "blitz" && blitzEngine && state.blitz
          ? (() => {
              const payload = blitzEngine.buildSanitizedDisplayPayload(state.blitz);
              if (payload) {
                const bz = state.blitz;
                const st = bz.timerRunning
                  ? "running"
                  : bz.timerRemaining === 0
                    ? "finished"
                    : bz.timerStatus || "idle";
                payload.timer = buildTimerDescriptor(st, bz.durationSeconds || 60, bz.timerRemaining, bz.timerEndAtMs);
              }
              return payload;
            })()
          : null,
      charadesSoloView:
        screen === "charades-solo" && charadesEngine && state.charadesSolo
          ? (() => {
              const payload = charadesEngine.buildSanitizedDisplayPayload(state.charadesSolo);
              if (payload) {
                const cs = state.charadesSolo;
                const st = cs.timerRunning
                  ? "running"
                  : cs.timerRemaining === 0
                    ? "finished"
                    : cs.timerStatus || "idle";
                payload.timer = buildTimerDescriptor(st, cs.durationSeconds || 90, cs.timerRemaining, cs.timerEndAtMs);
              }
              return payload;
            })()
          : null,
      baraSalfaView:
        screen === "bara-salfa" &&
        window.SeenJeemBaraSalfa &&
        typeof window.SeenJeemBaraSalfa.buildSanitizedDisplayPayload === "function"
          ? window.SeenJeemBaraSalfa.buildSanitizedDisplayPayload()
          : null,
      mafiaView:
        screen === "mafia" &&
        window.SeenJeemMafia &&
        typeof window.SeenJeemMafia.buildSanitizedDisplayPayload === "function"
          ? window.SeenJeemMafia.buildSanitizedDisplayPayload()
          : null,
      audioChallengeView: acPayload,
      tournamentView:
        screen === "tournament" &&
        window.SeenJeemTournament &&
        typeof window.SeenJeemTournament.buildSanitizedDisplayPayload === "function"
          ? window.SeenJeemTournament.buildSanitizedDisplayPayload()
          : null,
      allPlay: screen === "question" ? buildPublicAllPlayPayload() : null,
      intermission: {
        active: Boolean(state.intermission && state.intermission.active),
        message: (state.intermission && state.intermission.message) || "استراحة قصيرة — نعود بعد قليل",
        totalSeconds: Number(state.intermission && state.intermission.totalSeconds) || 0,
        remainingSeconds: Number(state.intermission && state.intermission.remainingSeconds) || 0,
        timer:
          state.intermission && state.intermission.active && Number(state.intermission.totalSeconds) > 0
            ? buildTimerDescriptor(
                state.intermission.remainingSeconds === 0 ? "finished" : state.intermission.timerStatus || "running",
                state.intermission.totalSeconds,
                state.intermission.remainingSeconds,
                state.intermission.timerEndAtMs
              )
            : null
      },
      displayPrefs: {
        theme: state.theme || "original",
        tvScale: Number(state.tvScale) || 100
      },
      audioSettings: getCurrentAudioSettingsPayload(),
      wireless: state.wireless.active
        ? {
            active: true,
            roomCode: state.wireless.roomCode,
            playerUrl: state.wireless.playerUrl,
            showQrOnTv: Boolean(state.wireless.showQrOnTv),
            joinLocked: Boolean(state.wireless.joinLocked),
            maxDevicesPerTeam: Number(state.wireless.maxDevicesPerTeam) === 1 ? 1 : 0,
            buzzer: { ...state.wireless.buzzer }
          }
        : {
            active: false,
            roomCode: "",
            playerUrl: "",
            showQrOnTv: false,
            joinLocked: false,
            maxDevicesPerTeam: 0,
            buzzer: null
          }
    };

    if (liveSync.isSupported()) {
      liveSync.broadcastState(snapshot);
    }
    if (state.wireless.active && !skipWireless) {
      publishWirelessSnapshot(snapshot);
    }
    if (
      window.TaaleelahTvSync &&
      typeof window.TaaleelahTvSync.isPaired === "function" &&
      window.TaaleelahTvSync.isPaired()
    ) {
      if (screen === "board" || screen === "question" || screen === "winner" || screen === "setup") {
        let tvScreen = "lobby";
        if (screen === "board") tvScreen = "board";
        else if (screen === "question") {
          tvScreen = snapshot.questionView && snapshot.questionView.answerRevealed ? "reveal" : "question";
        } else if (screen === "winner") {
          tvScreen = "winner";
        }
        const isQScreen = tvScreen === "question" || tvScreen === "reveal";
        const qv = isQScreen ? snapshot.questionView : null;
        window.TaaleelahTvSync.publishDisplayState({
          gameId: "trivia",
          screen: tvScreen,
          status: tvScreen === "lobby" ? "paired" : "playing",
          payload: {
            teams: snapshot.teams,
            activeTurn: snapshot.activeTurn,
            doubleArmed: Boolean(snapshot.doubleArmed),
            board: snapshot.board,
            questionView: qv,
            currentQuestion: qv,
            revealedHints: qv && Array.isArray(qv.revealedHints) ? qv.revealedHints : null,
            revealedHintsCount: qv ? Number(qv.revealedHintsCount) || 0 : 0,
            answerRevealed: Boolean(qv && qv.answerRevealed),
            winnerView: tvScreen === "winner" ? snapshot.winnerView : null
          }
        });
      }
    }
  }

  function openTVDisplayWindow() {
    if (!liveSync || !liveSync.isSupported()) {
      showToast("المتصفح الحالي لا يدعم فتح شاشة عرض متصلة", "warning");
      return;
    }
    const res = liveSync.openDisplayWindow();
    if (!res.ok) {
      showToast("يرجى السماح بفتح النوافذ المنبثقة (Pop-ups) لفتح شاشة العرض التلفزيوني 📺", "warning");
      return;
    }
    broadcastLiveDisplayState();
    showToast(
      res.reused
        ? "تم التركيز على نافذة شاشة العرض التلفزيوني 📺"
        : "تم فتح شاشة العرض التلفزيوني (TV) — اسحبها لشاشة التلفزيون واضغط ملء الشاشة 📺",
      "success"
    );
  }

  function toggleDualAudioRoute() {
    if (!liveSync) return;
    const next = state.dualScreen.audioRoute === "display" ? "host" : "display";
    state.dualScreen.audioRoute = liveSync.setAudioRoute(next);
    renderDualScreenStatusUI();
    showToast(
      next === "display"
        ? "📺 تم توجيه المؤثرات الصوتية إلى التلفزيون (شاشة العرض) فقط"
        : "💻 تم توجيه المؤثرات الصوتية إلى جهاز المقدّم فقط",
      "info"
    );
  }

  /* =========================================================
     إحصائيات نهاية المباراة (Match Analytics & Summary Dashboard)
     ========================================================= */
  function computeMatchAnalytics() {
    const allEvents = Array.isArray(state.matchEvents) ? state.matchEvents : [];
    // فصل أسئلة اللوحة القياسية عن جولة الحسم النهائية لضمان دقة الإحصائيات
    const events = allEvents.filter((e) => !e.isFinalRound);
    const finalEvents = allEvents.filter((e) => Boolean(e.isFinalRound));
    const totalQuestions = events.length;
    const totalCorrect = events.filter((e) => e.awardedTeamId !== null).length;
    const overallAccuracy = totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0;
    const totalSteals = events.filter((e) => e.wasSteal && e.awardedTeamId !== null).length;
    const totalStealPoints = events
      .filter((e) => e.wasSteal && e.awardedTeamId !== null)
      .reduce((sum, e) => sum + e.effectivePoints, 0);
    const totalDoubleUsed = events.filter((e) => e.wasDouble).length;
    const totalDoubleWins = events.filter(
      (e) => e.wasDouble && e.awardedTeamId !== null && e.awardedTeamId === e.askingTeamId
    ).length;
    const totalHintsUsed = events.filter((e) => e.hintUsed).length;
    const totalSwapsUsed = events.filter((e) => e.wasSwapped).length;

    const curStreakByTeam = new Map();
    const maxStreakByTeam = new Map();
    state.teams.forEach((team, idx) => {
      const teamId = team.id || `team-${idx}`;
      curStreakByTeam.set(teamId, 0);
      maxStreakByTeam.set(teamId, 0);
    });
    events.forEach((ev) => {
      const winnerId = ev.awardedTeamId;
      state.teams.forEach((team, idx) => {
        const teamId = team.id || `team-${idx}`;
        if (winnerId !== null && winnerId === teamId) {
          const next = (curStreakByTeam.get(teamId) || 0) + 1;
          curStreakByTeam.set(teamId, next);
          if (next > (maxStreakByTeam.get(teamId) || 0)) {
            maxStreakByTeam.set(teamId, next);
          }
        } else {
          curStreakByTeam.set(teamId, 0);
        }
      });
    });

    const teamStats = state.teams.map((team, idx) => {
      const teamId = team.id || `team-${idx}`;
      const ownTurns = events.filter((e) => e.askingTeamId === teamId);
      const wonEvents = events.filter((e) => e.awardedTeamId === teamId);
      const ownCorrect = ownTurns.filter((e) => e.awardedTeamId === teamId).length;
      const stealsWon = wonEvents.filter((e) => e.wasSteal).length;
      const stealPoints = wonEvents
        .filter((e) => e.wasSteal)
        .reduce((sum, e) => sum + e.effectivePoints, 0);
      const doubleUsed = ownTurns.filter((e) => e.wasDouble).length;
      const doubleWins = ownTurns.filter((e) => e.wasDouble && e.awardedTeamId === teamId).length;
      const hintsUsed = ownTurns.filter((e) => e.hintUsed).length;
      const swapsUsed = ownTurns.filter((e) => e.wasSwapped).length;

      const byTier = { 200: 0, 400: 0, 600: 0 };
      wonEvents.forEach((e) => {
        if (byTier[e.basePoints] !== undefined) byTier[e.basePoints]++;
      });

      const accuracy = ownTurns.length > 0 ? Math.round((ownCorrect / ownTurns.length) * 100) : 0;
      const maxStreak = maxStreakByTeam.get(teamId) || 0;

      return {
        teamId,
        name: team.name,
        score: team.score,
        turns: ownTurns.length,
        correct: wonEvents.length,
        ownCorrect,
        accuracy,
        maxStreak,
        stealsWon,
        stealPoints,
        doubleUsed,
        doubleWins,
        hintsUsed,
        swapsUsed,
        byTier
      };
    });

    // ألقاب نهاية المباراة التلقائية (بحد أقصى 3 ألقاب مكتسبة فعلياً)
    const awards = [];
    const stealCandidates = teamStats
      .filter((ts) => ts.stealsWon >= 1)
      .sort((a, b) => {
        if (b.stealsWon !== a.stealsWon) return b.stealsWon - a.stealsWon;
        if (b.stealPoints !== a.stealPoints) return b.stealPoints - a.stealPoints;
        return b.score - a.score;
      });
    if (stealCandidates.length > 0) {
      const top = stealCandidates[0];
      awards.push({
        id: "steal-king",
        icon: "zap",
        title: "ملك السرقات",
        teamName: top.name,
        detail: `${top.name} • ${top.stealsWon} سرقة (+${top.stealPoints} نقطة)`
      });
    }

    const sniper600Candidates = teamStats
      .filter((ts) => (ts.byTier && ts.byTier[600] >= 1))
      .sort((a, b) => {
        if (b.byTier[600] !== a.byTier[600]) return b.byTier[600] - a.byTier[600];
        if (b.correct !== a.correct) return b.correct - a.correct;
        return b.score - a.score;
      });
    if (sniper600Candidates.length > 0) {
      const top = sniper600Candidates[0];
      awards.push({
        id: "sniper-600",
        icon: "target",
        title: "قنّاص الـ 600",
        teamName: top.name,
        detail: `${top.name} • ${top.byTier[600]} أسئلة فئة 600`
      });
    }

    const streakCandidates = teamStats
      .filter((ts) => ts.maxStreak >= 2)
      .sort((a, b) => {
        if (b.maxStreak !== a.maxStreak) return b.maxStreak - a.maxStreak;
        if (b.correct !== a.correct) return b.correct - a.correct;
        return b.score - a.score;
      });
    if (streakCandidates.length > 0) {
      const top = streakCandidates[0];
      awards.push({
        id: "hot-streak",
        icon: "flame",
        title: "سلسلة لا تُقهر",
        teamName: top.name,
        detail: `${top.name} • ${top.maxStreak} إجابات متتالية`
      });
    }

    if (awards.length < 3) {
      const accuracyCandidates = teamStats
        .filter((ts) => ts.turns >= 2 && ts.accuracy >= 60)
        .sort((a, b) => {
          if (b.accuracy !== a.accuracy) return b.accuracy - a.accuracy;
          if (b.ownCorrect !== a.ownCorrect) return b.ownCorrect - a.ownCorrect;
          return b.score - a.score;
        });
      if (accuracyCandidates.length > 0) {
        const top = accuracyCandidates[0];
        awards.push({
          id: "accuracy-ace",
          icon: "award",
          title: "دقة القناص",
          teamName: top.name,
          detail: `${top.name} • دقة ${top.accuracy}%`
        });
      }
    }

    const catMap = new Map();
    events.forEach((e) => {
      if (!catMap.has(e.categoryId)) {
        catMap.set(e.categoryId, {
          categoryId: e.categoryId,
          categoryName: e.categoryName,
          total: 0,
          teamWins: state.teams.map(() => 0),
          unanswered: 0
        });
      }
      const rec = catMap.get(e.categoryId);
      rec.total++;
      const winnerIdx = state.teams.findIndex((t, i) => (t.id || `team-${i}`) === e.awardedTeamId);
      if (winnerIdx >= 0) {
        rec.teamWins[winnerIdx]++;
      } else {
        rec.unanswered++;
      }
    });

    return {
      totalQuestions,
      totalCorrect,
      overallAccuracy,
      totalSteals,
      totalStealPoints,
      totalDoubleUsed,
      totalDoubleWins,
      totalHintsUsed,
      totalSwapsUsed,
      finalRoundsPlayed: finalEvents.length,
      refereeAdjustmentsCount: Array.isArray(state.refereeAdjustments)
        ? state.refereeAdjustments.length
        : 0,
      teamStats,
      awards: awards.slice(0, 3),
      categories: Array.from(catMap.values())
    };
  }

  function switchAnalyticsTab(tabName) {
    state.activeAnalyticsTab = tabName === "log" ? "log" : "overview";
    const isLog = state.activeAnalyticsTab === "log";
    if (dom.btnTabAnalyticsOverview) {
      dom.btnTabAnalyticsOverview.classList.toggle("active", !isLog);
      dom.btnTabAnalyticsOverview.setAttribute("aria-selected", String(!isLog));
    }
    if (dom.btnTabAnalyticsLog) {
      dom.btnTabAnalyticsLog.classList.toggle("active", isLog);
      dom.btnTabAnalyticsLog.setAttribute("aria-selected", String(isLog));
    }
    if (dom.analyticsOverviewPanel) dom.analyticsOverviewPanel.hidden = isLog;
    if (dom.analyticsLogPanel) dom.analyticsLogPanel.hidden = !isLog;
  }

  function renderWinnerAnalyticsDashboard(precomputedAnalytics = null) {
    if (!dom.winnerAnalyticsDashboard) return;
    const events = state.matchEvents || [];
    if (events.length === 0) {
      dom.winnerAnalyticsDashboard.hidden = true;
      return;
    }

    dom.winnerAnalyticsDashboard.hidden = false;
    const analytics = precomputedAnalytics || computeMatchAnalytics();

    if (dom.analyticsLogCount) {
      dom.analyticsLogCount.textContent = String(events.length);
    }

    if (dom.analyticsKpiGrid) {
      dom.analyticsKpiGrid.innerHTML = `
        <div class="analytics-kpi-card">
          <div class="analytics-kpi-value">${analytics.totalQuestions}</div>
          <div class="analytics-kpi-label">أسئلة محسومة</div>
        </div>
        <div class="analytics-kpi-card kpi-good">
          <div class="analytics-kpi-value">${analytics.overallAccuracy}%</div>
          <div class="analytics-kpi-label">دقة الإجابة</div>
        </div>
        <div class="analytics-kpi-card kpi-amber">
          <div class="analytics-kpi-value">${uiIcon("flame")}<span>${analytics.totalSteals}</span></div>
          <div class="analytics-kpi-label">سرقات ناجحة (+${analytics.totalStealPoints})</div>
        </div>
        <div class="analytics-kpi-card kpi-violet">
          <div class="analytics-kpi-value">${uiIcon("zap")}<span>${analytics.totalDoubleWins}/${analytics.totalDoubleUsed}</span></div>
          <div class="analytics-kpi-label">مضاعفات 2x ناجحة</div>
        </div>
      `;
    }

    if (dom.analyticsTeamCompare) {
      dom.analyticsTeamCompare.dataset.teamCount = String(analytics.teamStats.length);
      dom.analyticsTeamCompare.innerHTML = analytics.teamStats
        .map((ts, idx) => {
          const maxTier = Math.max(1, ts.byTier[200], ts.byTier[400], ts.byTier[600]);
          const pct200 = Math.round((ts.byTier[200] / maxTier) * 100);
          const pct400 = Math.round((ts.byTier[400] / maxTier) * 100);
          const pct600 = Math.round((ts.byTier[600] / maxTier) * 100);
          return `
          <div class="analytics-team-card team-${idx + 1}">
            <div class="analytics-team-head">
              <span class="team-badge-dot team-${idx + 1}-dot"></span>
              <span class="analytics-team-title">${escapeHtml(ts.name)}</span>
              <span class="analytics-acc-pill">${ts.accuracy}% دقة</span>
            </div>
            <div class="analytics-team-metrics">
              <span class="analytics-metric-chip">${uiIcon("check-circle")}<span>${ts.correct} إجابة صحيحة</span></span>
              <span class="analytics-metric-chip">${uiIcon("flame")}<span>${ts.stealsWon} سرقة (+${ts.stealPoints})</span></span>
              <span class="analytics-metric-chip">${uiIcon("zap")}<span>${ts.doubleWins} مضاعفة</span></span>
              <span class="analytics-metric-chip">${uiIcon("lightbulb")}<span>${ts.hintsUsed} تلميح</span></span>
              <span class="analytics-metric-chip">${uiIcon("refresh-cw")}<span>${ts.swapsUsed} تبديل</span></span>
            </div>
            <div class="analytics-tiers-bars">
              <div class="tier-bar-row">
                <span class="tier-badge t200">200</span>
                <div class="tier-bar-track"><div class="tier-bar-fill t200" style="width:${pct200}%"></div></div>
                <strong class="tier-bar-num">${ts.byTier[200]}</strong>
              </div>
              <div class="tier-bar-row">
                <span class="tier-badge t400">400</span>
                <div class="tier-bar-track"><div class="tier-bar-fill t400" style="width:${pct400}%"></div></div>
                <strong class="tier-bar-num">${ts.byTier[400]}</strong>
              </div>
              <div class="tier-bar-row">
                <span class="tier-badge t600">600</span>
                <div class="tier-bar-track"><div class="tier-bar-fill t600" style="width:${pct600}%"></div></div>
                <strong class="tier-bar-num">${ts.byTier[600]}</strong>
              </div>
            </div>
          </div>
        `;
        })
        .join("");
    }

    if (dom.analyticsCategoriesBreakdown) {
      if (analytics.categories.length > 0) {
        dom.analyticsCategoriesBreakdown.innerHTML = `
          <div class="analytics-sub-heading">${uiIcon("target")}<span>توزيع الفوز حسب الفئات</span></div>
          <div class="analytics-cats-list">
            ${analytics.categories
              .map(
                (cat) => `
                <div class="analytics-cat-row">
                  <span class="analytics-cat-name">${escapeHtml(cat.categoryName)}</span>
                  <div class="analytics-cat-scores">
                    ${state.teams
                      .map(
                        (t, idx) =>
                          `<span class="cat-score-pill t${idx + 1}">${escapeHtml(t.name)}: ${cat.teamWins[idx] || 0}</span>`
                      )
                      .join("")}
                    ${cat.unanswered > 0 ? `<span class="cat-score-pill none">بدون نقاط: ${cat.unanswered}</span>` : ""}
                  </div>
                </div>
              `
              )
              .join("")}
          </div>
        `;
      } else {
        dom.analyticsCategoriesBreakdown.innerHTML = "";
      }
    }

    if (dom.analyticsEventsList) {
      const teamNameMap = new Map(state.teams.map((t, i) => [t.id || `team-${i}`, t.name]));
      dom.analyticsEventsList.innerHTML = events
        .map((ev, idx) => {
          const winnerName = ev.awardedTeamId ? teamNameMap.get(ev.awardedTeamId) || "فريق" : null;
          const winnerIdx = state.teams.findIndex(
            (t, i) => (t.id || `team-${i}`) === ev.awardedTeamId
          );
          const displayQ = ev.categoryId.startsWith("mgk-")
            ? parseCharadesHeader(ev.questionText, ev.answerText, ev.categoryName).topic
            : ev.questionText;

          const tags = [];
          if (ev.isFinalRound) tags.push(`<span class="ev-tag tag-final">${uiIcon("swords")}<span>جولة الحسم</span></span>`);
          if (ev.wasDailyDouble) tags.push(`<span class="ev-tag tag-dd">${uiIcon("star")}<span>مربع ذهبي</span></span>`);
          if (ev.wasDouble) tags.push(`<span class="ev-tag tag-double">${uiIcon("zap")}<span>2x</span></span>`);
          if (ev.wasSteal) tags.push(`<span class="ev-tag tag-steal">${uiIcon("flame")}<span>سرقة</span></span>`);
          if (ev.hintUsed) tags.push(`<span class="ev-tag tag-hint">${uiIcon("lightbulb")}<span>تلميح</span></span>`);
          if (ev.wasSwapped) tags.push(`<span class="ev-tag tag-swap">${uiIcon("refresh-cw")}<span>مُبدَّل</span></span>`);

          const winnerClass = winnerIdx >= 0 ? `w-team-${winnerIdx + 1}` : "w-none";
          const winnerBadgeText = ev.isFinalRound
            ? escapeHtml(ev.finalSummary || "جولة الرهان النهائي")
            : winnerName
              ? `${escapeHtml(winnerName)} (+${ev.effectivePoints})`
              : "لا أحد (0)";

          return `
            <div class="analytics-event-item${ev.isFinalRound ? " is-final-event" : ""}">
              <div class="analytics-event-top">
                <span class="analytics-event-num">#${idx + 1}</span>
                <span class="analytics-event-cat">${escapeHtml(ev.categoryName)} (${ev.basePoints})</span>
                <div class="analytics-event-tags">${tags.join("")}</div>
                <span class="analytics-event-winner ${winnerClass}">
                  ${winnerBadgeText}
                </span>
              </div>
              <div class="analytics-event-q">${escapeHtml(displayQ)}</div>
              <div class="analytics-event-a">${uiIcon("check-circle")}<span>${escapeHtml(ev.answerText)}</span></div>
            </div>
          `;
        })
        .join("");
    }

    switchAnalyticsTab("overview");
  }

  function copyMatchSummaryToClipboard() {
    const an = computeMatchAnalytics();
    const leaderIndices = finalRoundEngine
      ? finalRoundEngine.getLeaderIndices(state.teams)
      : [0];
    const winnerLine =
      leaderIndices.length === 1 && state.teams[leaderIndices[0]]
        ? `🏆 الفائز: ${state.teams[leaderIndices[0]].name}`
        : `🤝 تعادل مثير في الصدارة (${leaderIndices.map((i) => state.teams[i].name).join(" / ")})!`;

    const teamLines = state.teams.map((team, idx) => {
      const ts = an.teamStats[idx] || { correct: 0, stealsWon: 0, doubleWins: 0 };
      return `• ${team.name}: ${team.score} نقطة (✅ ${ts.correct} | 🔥 ${ts.stealsWon} سرقة | ⚡ ${ts.doubleWins} مضاعفة)`;
    });

    const lines = [
      "🎯 نتائج مباراة «تعليلة»",
      winnerLine,
      ...teamLines,
      `📊 إجمالي الأسئلة المحسومة: ${an.totalQuestions} • دقة الإجابة: ${an.overallAccuracy}%`
    ];
    if (state.refereeAdjustments && state.refereeAdjustments.length > 0) {
      lines.push(`⚖️ تعديلات تحكيمية: ${state.refereeAdjustments.length}`);
    }
    const text = lines.join("\n");

    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard
        .writeText(text)
        .then(() => showToast("تم نسخ ملخص وإحصائيات المباراة 📋", "success"))
        .catch(() => showToast("تعذّر النسخ التلقائي — يمكنك نسخه يدوياً", "warning"));
    } else {
      showToast("تم تجهيز الملخص بنجاح", "info");
    }
  }

  /* =========================================================
     سجل المواجهات التراكمي وألقاب نهاية المباراة (Phase G5)
     ========================================================= */
  function clearWinnerRivalryAndAwards() {
    if (dom.winnerRivalryBanner) {
      dom.winnerRivalryBanner.hidden = true;
      dom.winnerRivalryBanner.innerHTML = "";
    }
    if (dom.winnerAwardsStrip) {
      dom.winnerAwardsStrip.hidden = true;
      dom.winnerAwardsStrip.innerHTML = "";
      delete dom.winnerAwardsStrip.dataset.awardCount;
    }
  }

  function renderWinnerRivalryBanner() {
    if (!dom.winnerRivalryBanner) return;
    if (!archiveStore || typeof archiveStore.getHeadToHeadSummary !== "function") {
      dom.winnerRivalryBanner.hidden = true;
      dom.winnerRivalryBanner.innerHTML = "";
      return;
    }

    const activeProfile =
      historyStore && typeof historyStore.getActiveProfile === "function"
        ? historyStore.getActiveProfile()
        : null;
    const profileId =
      activeProfile && activeProfile.id
        ? activeProfile.id
        : historyStore && typeof historyStore.getActiveProfileId === "function"
          ? historyStore.getActiveProfileId()
          : "default";

    const summary = archiveStore.getHeadToHeadSummary(
      state.teams.map((t) => t.name),
      { profileId, mode: "classic" }
    );

    if (!summary || !summary.totalMatches || summary.totalMatches < 1) {
      dom.winnerRivalryBanner.hidden = true;
      dom.winnerRivalryBanner.innerHTML = "";
      return;
    }

    const countUnit =
      summary.totalMatches === 1
        ? "مباراة"
        : summary.totalMatches === 2
          ? "مباراتان"
          : summary.totalMatches <= 10
            ? "مباريات"
            : "مباراة";

    const drawsHtml =
      summary.draws > 0
        ? `<span class="rivalry-draws-note">• ${summary.draws} تعادل</span>`
        : "";

    let scorelineHtml = "";
    if (summary.teams.length === 2) {
      const teamA = summary.teams[0];
      const teamB = summary.teams[1];
      scorelineHtml = `
        <div class="rivalry-duel-row">
          <span class="rivalry-team-name team-1-label">${escapeHtml(teamA.name)}</span>
          <span class="rivalry-score-digits">
            <strong class="rivalry-win-num team-1-num">${teamA.wins}</strong>
            <span class="rivalry-score-sep" aria-hidden="true">–</span>
            <strong class="rivalry-win-num team-2-num">${teamB.wins}</strong>
          </span>
          <span class="rivalry-team-name team-2-label">${escapeHtml(teamB.name)}</span>
          ${drawsHtml}
        </div>
      `;
    } else {
      const sortedTeams = summary.teams
        .map((t, idx) => ({ ...t, origIdx: idx }))
        .sort((a, b) => {
          if (b.wins !== a.wins) return b.wins - a.wins;
          return b.bestScore - a.bestScore;
        });
      scorelineHtml = `
        <div class="rivalry-multi-row">
          ${sortedTeams
            .map(
              (t) => `
            <span class="rivalry-team-pill team-${(t.origIdx % 4) + 1}-pill">
              <span class="rivalry-pill-name">${escapeHtml(t.name)}</span>
              <strong class="rivalry-pill-wins">${t.wins}</strong>
            </span>
          `
            )
            .join("")}
          ${drawsHtml}
        </div>
      `;
    }

    const streakHtml =
      summary.currentStreak && summary.currentStreak.count >= 2
        ? `
        <div class="rivalry-streak-badge">
          ${uiIcon("flame")}
          <span>سلسلة ${summary.currentStreak.count} انتصارات لـ ${escapeHtml(summary.currentStreak.teamName)}</span>
        </div>
      `
        : "";

    dom.winnerRivalryBanner.innerHTML = `
      <div class="rivalry-header-row">
        <span class="rivalry-heading">${uiIcon("swords")}<span>سجل المواجهات (${summary.totalMatches} ${countUnit})</span></span>
        ${streakHtml}
      </div>
      ${scorelineHtml}
    `;
    dom.winnerRivalryBanner.hidden = false;
  }

  function renderWinnerAwardsStrip(analytics) {
    if (!dom.winnerAwardsStrip) return;
    const awards = analytics && Array.isArray(analytics.awards) ? analytics.awards.slice(0, 3) : [];
    if (awards.length === 0) {
      dom.winnerAwardsStrip.hidden = true;
      dom.winnerAwardsStrip.innerHTML = "";
      delete dom.winnerAwardsStrip.dataset.awardCount;
      return;
    }

    dom.winnerAwardsStrip.dataset.awardCount = String(awards.length);
    dom.winnerAwardsStrip.innerHTML = awards
      .map(
        (award) => `
      <div class="winner-award-chip award-${escapeHtml(award.id)}">
        <span class="winner-award-ico" aria-hidden="true">${uiIcon(award.icon)}</span>
        <div class="winner-award-body">
          <div class="winner-award-title">${escapeHtml(award.title)}</div>
          <div class="winner-award-detail">${escapeHtml(award.detail)}</div>
        </div>
      </div>
    `
      )
      .join("");
    dom.winnerAwardsStrip.hidden = false;
  }

  /* =========================================================
     شاشة الفائز (Winner Modal — يدعم 2 إلى 4 فرق وكسر التعادل)
     ========================================================= */
  function openWinnerModal(endedManually = false) {
    closeRefereePopover();
    stopFinalRoundTimer();
    closeModal(dom.finalRoundModal);
    matchStore.clearSavedMatch();
    clearWinnerRivalryAndAwards();

    const leaderIndices = finalRoundEngine
      ? finalRoundEngine.getLeaderIndices(state.teams)
      : [0];
    const isDraw = leaderIndices.length !== 1;
    const winnerIdx = !isDraw ? leaderIndices[0] : null;

    if (dom.winnerModalCard) {
      dom.winnerModalCard.classList.remove(
        "winner-team-1",
        "winner-team-2",
        "winner-team-3",
        "winner-team-4",
        "winner-draw"
      );
      dom.winnerModalCard.classList.add(
        winnerIdx !== null ? `winner-team-${winnerIdx + 1}` : "winner-draw"
      );
    }

    let confettiTheme = null;
    if (!isDraw && winnerIdx !== null && state.teams[winnerIdx]) {
      if (dom.winnerTrophy) dom.winnerTrophy.innerHTML = UI_SVG_TROPHY;
      dom.winnerSubtitle.textContent = "مبروك الفوز!";
      dom.winnerTitle.textContent = `الفائز: ${state.teams[winnerIdx].name}`;
      confettiTheme = winnerIdx === 0 ? "team1" : winnerIdx === 1 ? "team2" : "default";
    } else {
      if (dom.winnerTrophy) dom.winnerTrophy.innerHTML = UI_SVG_HANDSHAKE;
      dom.winnerSubtitle.textContent = "منافسة متكافئة!";
      dom.winnerTitle.textContent =
        leaderIndices.length === 2
          ? `تعادل مثير بين ${state.teams[leaderIndices[0]].name} و${state.teams[leaderIndices[1]].name}`
          : `تعادل مثير بين ${leaderIndices.length} فرق في الصدارة!`;
    }

    if (dom.winnerScoresGrid) {
      dom.winnerScoresGrid.dataset.teamCount = String(state.teams.length);
      dom.winnerScoresGrid.innerHTML = state.teams
        .map((team, idx) => {
          const isLeader = leaderIndices.includes(idx);
          const crownLabel = isDraw
            ? `${uiIcon("handshake")}<span>متعادل في الصدارة</span>`
            : `${uiIcon("crown")}<span>الفائز</span>`;
          return `
            <div class="winner-team-box team-${idx + 1}-box${isLeader ? " is-winner" : ""}">
              <div class="winner-crown"${isLeader ? "" : " hidden"}>${crownLabel}</div>
              <div class="winner-team-name">${escapeHtml(team.name)}</div>
              <div class="winner-team-score">${team.score}</div>
              <div class="winner-score-unit">نقطة</div>
            </div>
          `;
        })
        .join("");
    }

    const remaining = countRemainingPlayableQuestions();
    dom.winnerStatsNote.textContent =
      remaining === 0
        ? `تم إكمال جميع أسئلة الجولة بنجاح (${state.answeredThisRound} سؤالاً تم لعبه في هذه الجولة).`
        : `تم إنهاء الجولة بعد لعب ${state.answeredThisRound} سؤالاً (متبقي ${remaining} سؤالاً على اللوحة).`;

    // عرض بند التعديلات التحكيمية بشكل مستقل فقط إن وُجدت دون تشويه دقة الإجابات
    if (dom.winnerRefereeNote) {
      const scoreRefs = (state.refereeAdjustments || []).filter((r) => r.type === "score");
      if (scoreRefs.length > 0) {
        const refSummary = scoreRefs
          .map((r) => `${escapeHtml(r.teamName)} (${r.delta > 0 ? `+${r.delta}` : r.delta})`)
          .join(" • ");
        dom.winnerRefereeNote.innerHTML = `${uiIcon("scale")} <strong>تعديلات تحكيمية (${scoreRefs.length}):</strong> ${refSummary}`;
        dom.winnerRefereeNote.hidden = false;
      } else {
        dom.winnerRefereeNote.hidden = true;
        dom.winnerRefereeNote.textContent = "";
      }
    }

    // زر خوض جولة كسر تعادل عند وجود تعادل في الصدارة (حتى لو كان الخيار معطّلاً بالإعدادات)
    if (dom.btnStartTiebreakerFromWinner) {
      dom.btnStartTiebreakerFromWinner.hidden = !isDraw;
    }

    dom.btnResumeRound.hidden = !(endedManually && remaining > 0);

    // تسجيل نتيجة مباراة البطولة تلقائياً وإظهار زر العودة لجدول البطولة
    if (state.activeTournamentMatch && window.SeenJeemTournament && typeof window.SeenJeemTournament.recordMatchResult === "function") {
      const scoreA = state.teams[0] ? Number(state.teams[0].score) || 0 : 0;
      const scoreB = state.teams[1] ? Number(state.teams[1].score) || 0 : 0;
      window.SeenJeemTournament.recordMatchResult(state.activeTournamentMatch.matchId, { scoreA, scoreB });
      if (dom.btnWinnerReturnTournament) dom.btnWinnerReturnTournament.hidden = false;
    } else if (dom.btnWinnerReturnTournament) {
      dom.btnWinnerReturnTournament.hidden = true;
    }

    const matchAnalytics =
      Array.isArray(state.matchEvents) && state.matchEvents.length > 0
        ? computeMatchAnalytics()
        : null;
    renderWinnerAnalyticsDashboard(matchAnalytics);
    recordClassicMatchToArchive();
    renderWinnerRivalryBanner();
    renderWinnerAwardsStrip(matchAnalytics);
    if (window.SeenJeemCloudSync) window.SeenJeemCloudSync.scheduleAutoSync();

    if (typeof window.trackEvent === "function") {
      window.trackEvent("round_complete", {
        game_name: "التحدي الثقافي",
        ended_manually: Boolean(endedManually)
      });
    }

    openModal(dom.winnerModal);
    if (window.AlMaidanAnalytics && typeof window.AlMaidanAnalytics.refreshAdSlots === "function") {
      window.AlMaidanAnalytics.refreshAdSlots(dom.winnerModal);
    }
    broadcastLiveDisplayState();

    if (confettiTheme) {
      startVictoryConfetti(confettiTheme);
    } else {
      stopVictoryConfetti();
    }

    if (window.SeenJeemAudio) {
      window.SeenJeemAudio.playVictory();
    }
    if (window.TaaleelahTvSync && window.TaaleelahTvSync.isPaired()) {
      window.TaaleelahTvSync.triggerSfx("win");
    }
    triggerHaptic("special");
  }

  function startVictoryConfetti(theme = "default") {
    if (window.SeenJeemConfetti && dom.confettiCanvas) {
      window.SeenJeemConfetti.start(dom.confettiCanvas, theme);
    }
    if (liveSync && state.dualScreen.connected) {
      liveSync.broadcastConfetti("victory", theme);
    }
  }

  function stopVictoryConfetti() {
    if (window.SeenJeemConfetti) {
      window.SeenJeemConfetti.stop();
    }
  }

  function returnToSetupScreen() {
    clearClosingRevealTimer();
    stopTimerInterval();
    stopMemoryInterval();
    stopFinalRoundTimer();
    stopIntermission(true);
    closeRefereePopover();
    closeAllHostToolPopovers();
    closeResultCardModal();
    hideCharadesSecret();
    stopVictoryConfetti();
    closeLightbox();
    state.currentQ = null;
    state.preQuestionSnapshot = null;
    state.doubleArmed = false;
    state.matchEvents = [];
    state.refereeAdjustments = [];
    state.finalRound = null;
    state.dualScreen.closingPreviewQuestion = null;
    matchStore.clearSavedMatch();
    matchStore.clearUndoStack();
    resetVisualModalState();
    clearWinnerRivalryAndAwards();
    closeModal(dom.winnerModal);
    closeModal(dom.questionModal);
    closeModal(dom.finalRoundModal);

    dom.gameScreen.classList.remove("active");
    dom.gameScreen.setAttribute("aria-hidden", "true");
    dom.setupScreen.classList.add("active");
    dom.setupScreen.setAttribute("aria-hidden", "false");

    renderSetupScreen();
    syncWakeLockForCurrentScreen();
    syncInGameModeClass();
    broadcastLiveDisplayState();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function exitActiveGameToHomeScreen() {
    returnToSetupScreen();
    stopBlitzTimer();
    stopCsoloTimer();
    stopActiveAudioChallenge();
    if (state.videoScene && state.videoScene.controller && typeof state.videoScene.controller.destroy === "function") {
      try {
        state.videoScene.controller.destroy();
      } catch (_err) {}
    }
    if (dom.confirmModal) {
      closeModal(dom.confirmModal);
    }
    [
      window.SeenJeemFamilyFeud,
      window.SeenJeemBaraSalfa,
      window.SeenJeemMafia,
      window.SeenJeemQuizRace,
      window.SeenJeemAudioChallengeMode,
      window.SeenJeemTournament
    ].forEach((ctrl) => {
      if (ctrl && typeof ctrl.close === "function") {
        try {
          ctrl.close();
        } catch (_err) {}
      }
    });
    ["question-modal", "final-round-modal", "family-feud-modal", "winner-modal", "blitz-modal", "charades-solo-modal"].forEach((mid) => {
      const m = document.getElementById(mid);
      if (m) {
        m.classList.remove("open");
        m.setAttribute("aria-hidden", "true");
      }
    });
    if (!document.querySelector(".modal-overlay.open")) {
      document.body.style.overflow = "";
    }
    showGameHub();
    if (pwaManager && typeof pwaManager.flushPendingSwReloadIfSafe === "function") {
      pwaManager.flushPendingSwReloadIfSafe();
    }
    try {
      if (document.fullscreenElement && typeof document.exitFullscreen === "function") {
        document.exitFullscreen().catch(() => {});
      } else if (document.webkitFullscreenElement && typeof document.webkitExitFullscreen === "function") {
        document.webkitExitFullscreen();
      }
    } catch (_err) {}
    try {
      if (window.screen && window.screen.orientation && typeof window.screen.orientation.unlock === "function") {
        window.screen.orientation.unlock();
      }
    } catch (_err) {}
    if (window.AlMaidanLandscapeGuard && typeof window.AlMaidanLandscapeGuard.refresh === "function") {
      window.AlMaidanLandscapeGuard.refresh();
    }
  }

  /* =========================================================
     الصوت وملء الشاشة واختصارات لوحة المفاتيح
     ========================================================= */
  function syncSoundButtonsUI() {
    const isMuted = Boolean(window.SeenJeemAudio && window.SeenJeemAudio.isMuted());
    const iconSvg = isMuted ? UI_SVG_VOLUME_OFF : UI_SVG_VOLUME_ON;
    const label = isMuted ? "تشغيل الصوت (مكتوم حالياً)" : "كتم الصوت";
    [dom.btnToggleSoundSetup, dom.btnToggleSound].forEach((btn) => {
      if (!btn) return;
      btn.innerHTML = iconSvg;
      btn.title = label;
      btn.setAttribute("aria-pressed", String(isMuted));
    });
    syncAudioMixerUI();
  }

  function getCurrentAudioSettingsPayload() {
    if (!window.SeenJeemAudio) return null;
    return {
      volume:
        typeof window.SeenJeemAudio.getVolume === "function"
          ? window.SeenJeemAudio.getVolume()
          : 0.75,
      muted: Boolean(window.SeenJeemAudio.isMuted()),
      categoryPrefs:
        typeof window.SeenJeemAudio.getCategoryPrefs === "function"
          ? window.SeenJeemAudio.getCategoryPrefs()
          : null
    };
  }

  function broadcastAudioSettingsToDisplay() {
    if (!liveSync || !state.dualScreen.connected) return;
    const payload = getCurrentAudioSettingsPayload();
    if (payload && typeof liveSync.broadcastAudioSettings === "function") {
      liveSync.broadcastAudioSettings(payload);
    }
  }

  function toggleSoundMuted() {
    if (!window.SeenJeemAudio) return;
    const nextMuted = !window.SeenJeemAudio.isMuted();
    window.SeenJeemAudio.setMuted(nextMuted);
    syncSoundButtonsUI();
    broadcastAudioSettingsToDisplay();
    showToast(nextMuted ? "تم كتم الصوت 🔇" : "تم تشغيل الصوت 🔊", "info");
  }

  function isFullscreenSupported() {
    const el = document.documentElement;
    return Boolean(
      (document.fullscreenEnabled || document.webkitFullscreenEnabled) &&
        (el.requestFullscreen || el.webkitRequestFullscreen)
    );
  }

  function getFullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }

  function syncFullscreenButtonUI() {
    if (!dom.btnToggleFullscreen) return;
    const isFull = Boolean(getFullscreenElement());
    const fsLabel = isFull ? "خروج من ملء الشاشة" : "ملء الشاشة";
    const fsIcon =
      window.TaaleelahIcons && typeof window.TaaleelahIcons.getIcon === "function"
        ? window.TaaleelahIcons.getIcon(isFull ? "minimize" : "maximize", "ui-icon")
        : "";
    dom.btnToggleFullscreen.innerHTML = `<span class="btn-icon">${fsIcon}</span><span>${fsLabel}</span>`;
    dom.btnToggleFullscreen.title = fsLabel;
    dom.btnToggleFullscreen.setAttribute("aria-pressed", String(isFull));
  }

  function initFullscreenControls() {
    if (!dom.btnToggleFullscreen) return;
    if (!isFullscreenSupported()) {
      dom.btnToggleFullscreen.hidden = true;
      return;
    }
    dom.btnToggleFullscreen.hidden = false;
    syncFullscreenButtonUI();
  }

  function toggleFullscreen() {
    if (!isFullscreenSupported()) return;
    try {
      if (getFullscreenElement()) {
        const exitFn = document.exitFullscreen || document.webkitExitFullscreen;
        if (exitFn) {
          const res = exitFn.call(document);
          if (res && typeof res.catch === "function") res.catch(() => {});
        }
      } else {
        const el = document.documentElement;
        const reqFn = el.requestFullscreen || el.webkitRequestFullscreen;
        if (reqFn) {
          const res = reqFn.call(el);
          if (res && typeof res.catch === "function") res.catch(() => {});
        }
      }
    } catch (_err) {
      // تجاهل رفض ملء الشاشة من المتصفح
    }
  }

  function isEditableElementFocused() {
    const active = document.activeElement;
    if (!active) return false;
    const tag = active.tagName;
    return (
      tag === "INPUT" ||
      tag === "TEXTAREA" ||
      tag === "SELECT" ||
      Boolean(active.isContentEditable)
    );
  }

  function closeQuestionModalAfterRevealWithoutScoring() {
    if (!state.currentQ) return;
    commitQuestionResolution({
      winnerTeamIndex: null,
      awardedPoints: 0,
      actionType: "close-question",
      undoLabel: `إغلاق سؤال (${state.currentQ.question.points})`,
      showBriefAnswerPreview: false
    });
  }

  function handleGlobalKeydown(e) {
    if (dom.imageLightbox.classList.contains("open")) {
      if (e.key === "Escape") {
        closeLightbox();
      } else if (e.key === "ArrowRight") {
        stepLightbox(-1);
      } else if (e.key === "ArrowLeft") {
        stepLightbox(1);
      }
      return;
    }

    if (dom.resultCardModal && dom.resultCardModal.classList.contains("open")) {
      if (e.key === "Escape") {
        closeResultCardModal();
      }
      return;
    }

    // اختصارات لوحة المؤثرات الصوتية للمقدّم (Alt+1..5 — معطّلة تلقائياً داخل الحقول النصية)
    if (e.altKey && !e.ctrlKey && !e.metaKey && !isEditableElementFocused()) {
      const sfxByDigit = {
        Digit1: "drumroll",
        Digit2: "applause",
        Digit3: "sad_trombone",
        Digit4: "attention_chime",
        Digit5: "fanfare"
      };
      const sfxKey = sfxByDigit[e.code] || (e.key >= "1" && e.key <= "5" ? Object.values(sfxByDigit)[Number(e.key) - 1] : null);
      if (sfxKey && dom.gameScreen && dom.gameScreen.classList.contains("active")) {
        e.preventDefault();
        triggerSoundboardEffect(sfxKey);
        return;
      }
    }

    if (dom.confirmModal.classList.contains("open")) {
      if (e.key === "Escape") {
        closeConfirmDialog();
      }
      return;
    }

    if (dom.resumeMatchModal && dom.resumeMatchModal.classList.contains("open")) {
      return;
    }

    if (dom.bankManagerModal.classList.contains("open")) {
      if (e.key === "Escape") {
        closeBankManagerModal();
      }
      return;
    }

    if (dom.hallOfFameModal && dom.hallOfFameModal.classList.contains("open")) {
      if (e.key === "Escape") {
        closeHallOfFameModal();
      }
      return;
    }

    if (dom.wirelessRoomModal && dom.wirelessRoomModal.classList.contains("open")) {
      if (e.key === "Escape") {
        closeWirelessRoomModal();
      }
      return;
    }

    if (dom.blitzModal && dom.blitzModal.classList.contains("open")) {
      if (e.key === "Escape") {
        closeBlitzModal();
        return;
      }
      if (state.blitz && state.blitz.phase === "playing" && !isEditableElementFocused()) {
        if (e.key === "Enter" || e.key === "ArrowRight") {
          e.preventDefault();
          handleBlitzJudge("correct");
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          handleBlitzJudge("skip");
        } else if (e.key === "ArrowDown") {
          e.preventDefault();
          handleBlitzJudge("wrong");
        } else if (e.code === "Space" || e.key === " ") {
          e.preventDefault();
          toggleBlitzPause();
        }
      }
      return;
    }

    if (dom.charadesSoloModal && dom.charadesSoloModal.classList.contains("open")) {
      if (e.key === "Escape") {
        closeCharadesSoloModal();
      }
      return;
    }

    if (dom.winnerModal.classList.contains("open")) {
      return;
    }

    // اختصارات جولة الرهان النهائي (Space للمؤقت + Ctrl+Z للتراجع بعد الكشف)
    if (dom.finalRoundModal && dom.finalRoundModal.classList.contains("open") && state.finalRound) {
      const isUndoInFinal =
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        !e.altKey &&
        (e.code === "KeyZ" || e.key.toLowerCase() === "z" || e.key === "ئ");
      if (isUndoInFinal && !isEditableElementFocused() && state.finalRound.phase === "reveal" && matchStore.canUndo()) {
        e.preventDefault();
        closeModal(dom.finalRoundModal);
        performUndo();
        return;
      }
      if ((e.code === "Space" || e.key === " ") && !isEditableElementFocused() && state.finalRound.phase === "question") {
        e.preventDefault();
        toggleFinalRoundTimer();
      }
      return;
    }

    // اختصار التراجع Ctrl+Z / Cmd+Z (مُعطّل تلقائياً داخل الحقول النصية input / textarea)
    const isUndoCombo =
      (e.ctrlKey || e.metaKey) &&
      !e.shiftKey &&
      !e.altKey &&
      (e.code === "KeyZ" || e.key.toLowerCase() === "z" || e.key === "ئ");

    if (isUndoCombo) {
      if (isEditableElementFocused()) {
        return;
      }
      if (dom.gameScreen.classList.contains("active")) {
        if (dom.questionModal.classList.contains("open") && state.currentQ) {
          e.preventDefault();
          performInModalUndo();
        } else {
          e.preventDefault();
          performUndo();
        }
      }
      return;
    }

    // في حال عرض الإجابة الختامي المؤقت بعد السرقة، يسمح Enter / Escape / Space بالعودة الفورية
    if (dom.questionModal.classList.contains("open") && !state.currentQ && state.closingRevealTimeout) {
      if (e.key === "Escape" || e.key === "Enter" || e.code === "Space") {
        e.preventDefault();
        finishClosingRevealImmediately();
      }
      return;
    }

    // اختصارات المذيع داخل نافذة السؤال (مُعطّلة داخل الحقول النصية)
    if (!dom.questionModal.classList.contains("open") || !state.currentQ) {
      return;
    }

    if (isEditableElementFocused()) {
      return;
    }

    if (e.metaKey || e.ctrlKey || e.altKey) {
      return;
    }

    const key = e.key;
    const lowerKey = key.toLowerCase();
    const code = e.code;

    if (key === "Escape") {
      e.preventDefault();
      if (state.flagDrawerOpen) {
        closeFlagDrawer();
        return;
      }
      if (!state.currentQ.revealed) {
        cancelCurrentQuestion();
      } else {
        closeQuestionModalAfterRevealWithoutScoring();
      }
      return;
    }

    if (!state.currentQ.revealed) {
      if (state.currentQ.isDailyDouble && state.currentQ.dailyDoublePhase === "wager") {
        if (key === "Enter") {
          e.preventDefault();
          lockDailyDoubleWager();
        }
        return;
      }
      if (state.currentQ.hiddenTwist === "call-out" && state.currentQ.callOutPhase === "pick") {
        return;
      }
      const isHintKey = code === "KeyH" || lowerKey === "h" || key === "أ";
      const isStealKey = code === "KeyS" || lowerKey === "s" || key === "س";
      const isResetKey = code === "KeyR" || lowerKey === "r" || key === "ق";

      if (code === "Space" || key === " ") {
        // Space: تشغيل/إيقاف مؤقت «من غير كلام» عند التواجد داخل شاشة mgk-* أو المؤقت النشط
        if (!isMemoryLockedPhase() && state.currentQ.phase !== "steal-offer") {
          e.preventDefault();
          toggleTimer();
        }
      } else if (isHintKey) {
        // H: كشف التلميح (إن كان متاحاً)
        if (
          !isMemoryLockedPhase() &&
          state.currentQ.phase === "answering" &&
          !dom.questionHintWrap.hidden &&
          !dom.btnShowHint.disabled
        ) {
          e.preventDefault();
          useQuestionHint();
        }
      } else if (isStealKey) {
        // S: فتح فرصة السرقة عند إتاحتها
        if (
          !isMemoryLockedPhase() &&
          state.matchSettings.stealEnabled &&
          !state.currentQ.stealConsumed &&
          (state.currentQ.phase === "steal-offer" || state.currentQ.phase === "answering")
        ) {
          e.preventDefault();
          openStealPhase();
        }
      } else if (isResetKey) {
        if (!isMemoryLockedPhase()) {
          e.preventDefault();
          if (state.currentQ.phase === "steal-active") {
            startTimer(state.matchSettings.stealTimerSeconds || 15, "steal");
            persistActiveMatch();
          } else if (state.currentQ.blitzTrapActive) {
            startTimer(BLITZ_TRAP_TIMER_SECONDS, "blitz-trap");
            persistActiveMatch();
          } else if (state.currentQ.isCharades) {
            resetCharadesTimer();
          } else {
            startMainQuestionTimer();
            persistActiveMatch();
          }
        }
      } else if (key === "Enter") {
        if (!isMemoryLockedPhase() && state.currentQ.phase === "answering") {
          e.preventDefault();
          revealAnswer(false);
        }
      }
    } else {
      if (key === "1" && state.teams.length >= 1) {
        e.preventDefault();
        awardQuestion(0);
      } else if (key === "2" && state.teams.length >= 2) {
        e.preventDefault();
        awardQuestion(1);
      } else if (key === "3" && state.teams.length >= 3) {
        e.preventDefault();
        awardQuestion(2);
      } else if (key === "4" && state.teams.length >= 4) {
        e.preventDefault();
        awardQuestion(3);
      } else if (key === "0") {
        e.preventDefault();
        awardQuestion(null);
      }
    }
  }

  function handlePageLifecycleSave() {
    hideCharadesSecret();
    persistActiveMatch();
    const sjView = document.getElementById("seen-jeem-setup-view");
    if (sjView && !sjView.hidden) {
      saveSeenJeemSetupDraft({ forceInSetup: true });
    }
    persistBlitzSession();
    persistCsoloSession();
  }

  function hideVisibilityResumeBanner(clearFlag = false) {
    if (dom.visibilityResumeBanner) {
      dom.visibilityResumeBanner.hidden = true;
      dom.visibilityResumeBanner.classList.remove("is-visible");
    }
    if (clearFlag) {
      state._autoPausedByVisibility = false;
      state._autoPausedTimerKind = null;
    }
  }

  function showVisibilityResumeBanner() {
    if (!dom.visibilityResumeBanner) return;
    dom.visibilityResumeBanner.hidden = false;
    dom.visibilityResumeBanner.classList.remove("is-visible");
    void dom.visibilityResumeBanner.offsetWidth;
    dom.visibilityResumeBanner.classList.add("is-visible");
  }

  function isVisibilityAutoPausedTimerStillOpen() {
    const kind = state._autoPausedTimerKind;
    if (kind === "question") {
      return Boolean(
        dom.questionModal &&
          dom.questionModal.classList.contains("open") &&
          state.currentQ &&
          !state.currentQ.revealed &&
          !state.timerRunning &&
          state.timerRemaining > 0
      );
    }
    if (kind === "final") {
      return Boolean(
        dom.finalRoundModal &&
          dom.finalRoundModal.classList.contains("open") &&
          state.finalRound &&
          state.finalRound.phase === "question" &&
          !state.finalRound.timerRunning &&
          state.finalRound.timerRemaining > 0
      );
    }
    if (kind === "blitz") {
      return Boolean(
        dom.blitzModal &&
          dom.blitzModal.classList.contains("open") &&
          state.blitz &&
          state.blitz.phase === "playing" &&
          !state.blitz.timerRunning &&
          state.blitz.timerRemaining > 0
      );
    }
    if (kind === "csolo") {
      return Boolean(
        dom.charadesSoloModal &&
          dom.charadesSoloModal.classList.contains("open") &&
          state.charadesSolo &&
          state.charadesSolo.phase === "playing" &&
          !state.charadesSolo.timerRunning &&
          state.charadesSolo.timerRemaining > 0
      );
    }
    return false;
  }

  function pauseActiveTimerForVisibility() {
    if (
      dom.questionModal &&
      dom.questionModal.classList.contains("open") &&
      state.currentQ &&
      !state.currentQ.revealed &&
      state.timerRunning
    ) {
      pauseTimer();
      state._autoPausedByVisibility = true;
      state._autoPausedTimerKind = "question";
      return true;
    }
    if (
      dom.finalRoundModal &&
      dom.finalRoundModal.classList.contains("open") &&
      state.finalRound &&
      state.finalRound.phase === "question" &&
      state.finalRound.timerRunning
    ) {
      stopFinalRoundTimer();
      state.finalRound.timerStatus = "paused";
      state.finalRound.timerEndAtMs = null;
      renderFinalRoundTimerUI();
      if (state.dualScreen.connected || state.wireless.active) {
        broadcastLiveDisplayState();
      }
      state._autoPausedByVisibility = true;
      state._autoPausedTimerKind = "final";
      return true;
    }
    if (
      dom.blitzModal &&
      dom.blitzModal.classList.contains("open") &&
      state.blitz &&
      state.blitz.phase === "playing" &&
      state.blitz.timerRunning
    ) {
      state.blitz.timerRunning = false;
      state.blitz.timerStatus = "paused";
      state.blitz.timerEndAtMs = null;
      renderBlitzTimerUI();
      syncBlitzQuickRoom();
      broadcastLiveDisplayState();
      state._autoPausedByVisibility = true;
      state._autoPausedTimerKind = "blitz";
      return true;
    }
    if (
      dom.charadesSoloModal &&
      dom.charadesSoloModal.classList.contains("open") &&
      state.charadesSolo &&
      state.charadesSolo.phase === "playing" &&
      state.charadesSolo.timerRunning
    ) {
      state.charadesSolo.timerRunning = false;
      state.charadesSolo.timerStatus = "paused";
      state.charadesSolo.timerEndAtMs = null;
      renderCsoloTimerUI();
      syncCsoloQuickRoom();
      broadcastLiveDisplayState();
      state._autoPausedByVisibility = true;
      state._autoPausedTimerKind = "csolo";
      return true;
    }
    return false;
  }

  function resumeVisibilityAutoPausedTimer() {
    const kind = state._autoPausedTimerKind;
    hideVisibilityResumeBanner(true);
    triggerHaptic("tap");

    if (kind === "question") {
      if (state.currentQ && !state.currentQ.revealed && !state.timerRunning && state.timerRemaining > 0) {
        resumeTimer();
        persistActiveMatch();
      }
      return;
    }
    if (kind === "final") {
      if (state.finalRound && state.finalRound.phase === "question" && !state.finalRound.timerRunning && state.finalRound.timerRemaining > 0) {
        toggleFinalRoundTimer();
      }
      return;
    }
    if (kind === "blitz") {
      if (state.blitz && state.blitz.phase === "playing" && !state.blitz.timerRunning && state.blitz.timerRemaining > 0) {
        toggleBlitzPause();
      }
      return;
    }
    if (kind === "csolo") {
      if (state.charadesSolo && state.charadesSolo.phase === "playing" && !state.charadesSolo.timerRunning && state.charadesSolo.timerRemaining > 0) {
        toggleCsoloPause();
      }
    }
  }

  function handleDocumentVisibilityChange() {
    if (document.hidden || document.visibilityState === "hidden") {
      pauseActiveTimerForVisibility();
      handlePageLifecycleSave();
      return;
    }
    syncWakeLockForCurrentScreen();
    if (state._autoPausedByVisibility === true) {
      if (isVisibilityAutoPausedTimerStillOpen()) {
        showVisibilityResumeBanner();
      } else {
        hideVisibilityResumeBanner(true);
      }
    }
  }

  function cleanupAppResources() {
    clearClosingRevealTimer();
    hideCharadesSecret();
    persistActiveMatch();
    const sjView = document.getElementById("seen-jeem-setup-view");
    if (sjView && !sjView.hidden) {
      saveSeenJeemSetupDraft({ forceInSetup: true });
    }
    persistBlitzSession();
    persistCsoloSession();
    stopTimerInterval();
    stopMemoryInterval();
    stopFinalRoundTimer();
    stopIntermissionTimerOnly();
    stopBlitzTimer();
    stopCsoloTimer();
    stopActiveAudioChallenge();
    if (state.videoScene && state.videoScene.controller && typeof state.videoScene.controller.destroy === "function") {
      try {
        state.videoScene.controller.destroy();
      } catch (_err) {}
    }
    stopVictoryConfetti();
    if (liveSync && typeof liveSync.destroy === "function") {
      liveSync.destroy();
    }
    if (wakeLock && typeof wakeLock.destroy === "function") {
      wakeLock.destroy();
    }
    document.removeEventListener("keydown", handleGlobalKeydown);
    document.removeEventListener("fullscreenchange", syncFullscreenButtonUI);
    document.removeEventListener("webkitfullscreenchange", syncFullscreenButtonUI);
  }

  /* =========================================================
     فتح وإغلاق النوافذ المنبثقة
     ========================================================= */
  function openModal(modalEl) {
    if (!modalEl) return;
    if (document.activeElement && typeof document.activeElement.blur === "function") {
      document.activeElement.blur();
    }
    modalEl.classList.add("open");
    modalEl.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
  }

  function closeModal(modalEl) {
    if (!modalEl) return;
    if (modalEl === dom.questionModal) {
      stopProgressiveBlurReveal({ clearImage: true, hideBar: true });
      if (dom.calloutPickerBox) dom.calloutPickerBox.hidden = true;
      if (dom.calloutTeamsList) dom.calloutTeamsList.innerHTML = "";
    }
    if (
      modalEl === dom.questionModal &&
      window.TaaleelahGameFeel &&
      typeof window.TaaleelahGameFeel.setTimerUrgency === "function"
    ) {
      window.TaaleelahGameFeel.setTimerUrgency(dom.questionModal, 0, false);
    }
    modalEl.classList.remove("open");
    modalEl.setAttribute("aria-hidden", "true");
    if (
      state._autoPausedByVisibility &&
      ((state._autoPausedTimerKind === "question" && modalEl === dom.questionModal) ||
        (state._autoPausedTimerKind === "final" && modalEl === dom.finalRoundModal) ||
        (state._autoPausedTimerKind === "blitz" && modalEl === dom.blitzModal) ||
        (state._autoPausedTimerKind === "csolo" && modalEl === dom.charadesSoloModal))
    ) {
      hideVisibilityResumeBanner(true);
    }
    const anyOpen = document.querySelector(".modal-overlay.open");
    if (!anyOpen) {
      document.body.style.overflow = "";
    }
  }

  /* =========================================================
     الحزمة الرابعة: PWA، Wake Lock، مراجعة الأسئلة، النسخ الاحتياطي، ولوحة الصوت
     ========================================================= */
  function showSwUpdateToast() {
    if (!dom.toastContainer) return;
    if (dom.toastContainer.querySelector(".toast-pwa-update")) return;

    const toast = document.createElement("div");
    toast.className = "toast toast-success toast-pwa-update";

    const iconEl = document.createElement("span");
    iconEl.className = "toast-icon";
    iconEl.textContent = "✨";

    const textEl = document.createElement("span");
    textEl.className = "toast-text";
    textEl.textContent = "يتوفر تحديث جديد لتطبيق «تعليلة»";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-primary btn-xxs toast-action-btn";
    btn.textContent = "تحديث الآن";
    btn.addEventListener("click", () => {
      if (pwaManager) pwaManager.applyPendingUpdate();
    });

    toast.appendChild(iconEl);
    toast.appendChild(textEl);
    toast.appendChild(btn);
    dom.toastContainer.appendChild(toast);
  }

  function syncOnlineOfflineUI(isTransition = false) {
    const isOnline = pwaManager ? pwaManager.isOnline() : navigator.onLine !== false;
    if (dom.offlineStatusBadge) dom.offlineStatusBadge.hidden = isOnline;
    if (dom.offlineStatusBadgeGame) dom.offlineStatusBadgeGame.hidden = isOnline;

    if (isTransition) {
      if (!isOnline) {
        showToast("📡 انقطع الاتصال بالإنترنت — تعمل اللعبة الآن دون اتصال من بيانات جهازك", "warning");
      } else {
        showToast("🌐 عاد الاتصال بالإنترنت بنجاح!", "success");
      }
    }
  }

  function isPwaStandaloneActive() {
    if (pwaManager && typeof pwaManager.isStandalone === "function") {
      return pwaManager.isStandalone();
    }
    try {
      return Boolean(
        (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
          (typeof navigator !== "undefined" && navigator.standalone === true)
      );
    } catch (_e) {
      return false;
    }
  }

  function renderPwaInstallGuideSteps() {
    const stepsEl = document.getElementById("pwa-guide-steps");
    const subtitleEl = document.getElementById("pwa-guide-subtitle");
    const nativeBtn = document.getElementById("btn-pwa-guide-native");
    if (!stepsEl) return;

    const platform =
      pwaManager && typeof pwaManager.getInstallPlatform === "function"
        ? pwaManager.getInstallPlatform()
        : "desktop";

    let steps = [];
    if (platform === "ios-safari" || platform === "ios-other") {
      if (subtitleEl) {
        subtitleEl.textContent =
          platform === "ios-safari"
            ? "لتثبيت «تعليلة» على آيفون أو آيباد عبر متصفح Safari:"
            : "لتثبيت «تعليلة» على iOS، افتح الموقع في Safari أو اتبع الخطوات التالية:";
      }
      steps = [
        "اضغط على زر المشاركة <strong>⬆️</strong> في شريط متصفح Safari.",
        "مرّر للأسفل واختر <strong>«إضافة إلى الشاشة الرئيسية»</strong> (Add to Home Screen).",
        "اضغط <strong>«إضافة»</strong> في الأعلى ليظهر تطبيق «تعليلة» على شاشتك الرئيسية."
      ];
    } else if (platform === "android") {
      if (subtitleEl) {
        subtitleEl.textContent = "لتثبيت «تعليلة» على هاتفك الأندرويد كـتطبيق سريع:";
      }
      steps = [
        "اضغط على قائمة المتصفح <strong>(⋮)</strong> في أعلى الزاوية.",
        "اختر <strong>«تثبيت التطبيق»</strong> أو <strong>«إضافة إلى الشاشة الرئيسية»</strong>.",
        "أكّد بالضغط على <strong>«تثبيت»</strong> لفتح المنصة بملء الشاشة وبدون إنترنت."
      ];
    } else {
      if (subtitleEl) {
        subtitleEl.textContent = "لتثبيت «تعليلة» كتطبيق مستقل على جهازك:";
      }
      steps = [
        "اضغط على أيقونة <strong>التثبيت</strong> في شريط العنوان أعلى المتصفح (بجانب الرابط).",
        "أو افتح قائمة المتصفح <strong>(⋮)</strong> واختر <strong>«تثبيت تعليلة»</strong> أو <strong>«إضافة إلى الشاشة الرئيسية»</strong>.",
        "اضغط <strong>«تثبيت»</strong> ليصبح التطبيق متاحاً مباشرة على سطح المكتب."
      ];
    }

    stepsEl.innerHTML = steps
      .map(
        (txt, idx) =>
          `<li class="pwa-guide-step"><span class="pwa-guide-step-num" aria-hidden="true">${idx + 1}</span><span class="pwa-guide-step-text">${txt}</span></li>`
      )
      .join("");

    if (nativeBtn) {
      nativeBtn.hidden = !(pwaManager && typeof pwaManager.canInstall === "function" && pwaManager.canInstall());
    }
  }

  function openPwaInstallGuideModal() {
    const modal = document.getElementById("pwa-install-guide-modal");
    if (!modal) return;
    renderPwaInstallGuideSteps();
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
    const closeBtn = document.getElementById("btn-pwa-guide-close");
    if (closeBtn) {
      setTimeout(() => closeBtn.focus(), 40);
    }
  }

  function closePwaInstallGuideModal() {
    const modal = document.getElementById("pwa-install-guide-modal");
    if (!modal) return;
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");
  }

  function syncPwaInstallButtonUI() {
    const isStandalone = isPwaStandaloneActive();
    if (document.documentElement) {
      document.documentElement.classList.toggle("is-pwa-standalone", isStandalone);
    }
    if (dom.btnInstallPwa) {
      const show =
        pwaManager && typeof pwaManager.shouldShowInstallButton === "function"
          ? pwaManager.shouldShowInstallButton()
          : !isStandalone;
      const canNativePrompt = Boolean(pwaManager && pwaManager.canInstall());
      dom.btnInstallPwa.hidden = !show;
      dom.btnInstallPwa.setAttribute("data-install-ready", canNativePrompt ? "true" : "false");
    }
    const nativeBtn = document.getElementById("btn-pwa-guide-native");
    if (nativeBtn) {
      nativeBtn.hidden = !(pwaManager && pwaManager.canInstall());
    }
    if (isStandalone) {
      closePwaInstallGuideModal();
    }
    const iosBanner = document.getElementById("ios-pwa-install-banner");
    if (iosBanner) {
      const showIos = Boolean(
        pwaManager &&
          typeof pwaManager.shouldShowIosInstallHint === "function" &&
          pwaManager.shouldShowIosInstallHint()
      );
      iosBanner.hidden = !showIos;
    }
  }

  function initPwaUI() {
    if (!pwaManager) {
      syncPwaInstallButtonUI();
      return;
    }
    pwaManager.init();
    syncOnlineOfflineUI(false);
    syncPwaInstallButtonUI();

    const btnDismissIos = document.getElementById("btn-dismiss-ios-pwa");
    if (btnDismissIos) {
      btnDismissIos.addEventListener("click", () => {
        if (typeof pwaManager.dismissIosInstallHint === "function") {
          pwaManager.dismissIosInstallHint();
        }
      });
    }

    const guideModal = document.getElementById("pwa-install-guide-modal");
    const btnGuideClose = document.getElementById("btn-pwa-guide-close");
    const btnGuideX = document.getElementById("btn-pwa-guide-x");
    const btnGuideNative = document.getElementById("btn-pwa-guide-native");

    if (btnGuideClose) btnGuideClose.addEventListener("click", closePwaInstallGuideModal);
    if (btnGuideX) btnGuideX.addEventListener("click", closePwaInstallGuideModal);
    if (guideModal) {
      guideModal.addEventListener("click", (e) => {
        if (e.target === guideModal) closePwaInstallGuideModal();
      });
    }
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && guideModal && guideModal.classList.contains("open")) {
        closePwaInstallGuideModal();
      }
    });
    if (btnGuideNative) {
      btnGuideNative.addEventListener("click", async () => {
        if (!pwaManager || !pwaManager.canInstall()) return;
        const res = await pwaManager.promptInstall();
        if (res.ok) {
          closePwaInstallGuideModal();
          showToast("📲 تم تثبيت تطبيق «تعليلة» بنجاح! يعمل الآن حتى دون إنترنت.", "success");
        }
      });
    }

    pwaManager.onInstallStateChange(() => {
      syncPwaInstallButtonUI();
    });
    pwaManager.onOnlineChange(({ isTransition }) => {
      syncOnlineOfflineUI(Boolean(isTransition));
    });
    pwaManager.onUpdateAvailable(() => {
      showSwUpdateToast();
    });
  }

  // --- Screen Wake Lock ---
  function syncWakeLockSetupUI() {
    if (!dom.toggleWakelockEnabled) return;
    const supported = Boolean(wakeLock && wakeLock.isSupported());
    const enabled = Boolean(wakeLock && wakeLock.isEnabled());
    dom.toggleWakelockEnabled.classList.toggle("active", enabled);
    dom.toggleWakelockEnabled.setAttribute("aria-checked", String(enabled));
    if (dom.tacticalCardWakelock) {
      dom.tacticalCardWakelock.classList.toggle("is-disabled", !enabled);
    }
    if (dom.wakelockStatusNote) {
      if (!supported) {
        dom.wakelockStatusNote.textContent = "المتصفح الحالي لا يدعم Wake Lock — يتم التعامل معه تلقائياً دون أي تأثير";
      } else if (enabled) {
        dom.wakelockStatusNote.textContent = "مفعّل تلقائياً أثناء لوحة اللعب وشاشة السؤال وشاشة التلفزيون";
      } else {
        dom.wakelockStatusNote.textContent = "معطّل حالياً — ستنطفئ الشاشة وفق إعدادات جهازك";
      }
    }
  }

  function syncWakeLockForCurrentScreen() {
    if (!wakeLock) return;
    const isGameActive = Boolean(dom.gameScreen && dom.gameScreen.classList.contains("active"));
    wakeLock.syncForContext(isGameActive);
  }

  // --- Flag Question System (تحديد سؤال للمراجعة) ---
  function renderQuestionFlagUI() {
    if (!dom.btnFlagQuestion || !state.currentQ || !flaggedStore) return;
    const qId = state.currentQ.question.id;
    const existing = flaggedStore.getFlag(qId);
    const isFlagged = Boolean(existing);

    dom.btnFlagQuestion.classList.toggle("is-flagged", isFlagged);
    if (dom.btnFlagQuestionLabel) {
      dom.btnFlagQuestionLabel.textContent = isFlagged ? "محدّد للمراجعة" : "مراجعة";
    }
    if (dom.btnRemoveFlag) {
      dom.btnRemoveFlag.hidden = !isFlagged;
    }
    if (existing) {
      state.selectedFlagReason = existing.reason || "typo";
      if (dom.flagNoteInput) dom.flagNoteInput.value = existing.note || "";
    } else {
      state.selectedFlagReason = "typo";
      if (dom.flagNoteInput) dom.flagNoteInput.value = "";
    }
    syncFlagReasonChipsUI();
  }

  function syncFlagReasonChipsUI() {
    if (!dom.flagReasonChips) return;
    dom.flagReasonChips.querySelectorAll(".flag-reason-chip").forEach((chip) => {
      const isSelected = chip.dataset.flagReason === state.selectedFlagReason;
      chip.classList.toggle("active", isSelected);
      chip.setAttribute("aria-checked", String(isSelected));
    });
  }

  function openFlagDrawer() {
    if (!state.currentQ) return;
    if (window.TaaleelahQuestionReporter && typeof window.TaaleelahQuestionReporter.open === "function") {
      const cq = state.currentQ;
      const q = cq.question || {};
      const cat = cq.category || {};
      const isCustomOrAi = Boolean(cat.isCustom || cat.isAi || q.isCustom || q.isAi || String(cat.id || "").startsWith("ai_") || String(cat.id || "").startsWith("custom_"));
      const gameId = isCustomOrAi ? "custom-ai" : cq.isCharades ? "charades" : "seen-jeem";
      window.TaaleelahQuestionReporter.open({
        gameId,
        gameName: isCustomOrAi ? "فئات مخصصة / ذكاء اصطناعي" : cq.isCharades ? "من غير كلام" : "التحدي الثقافي (سين جيم)",
        categoryId: cat.id || "",
        categoryName: cat.name || "",
        questionId: q.id || "",
        points: Number(q.points) || 200,
        questionText: q.question || "",
        sourceMode: "normal",
        questionSnapshot: {
          ...q,
          categoryId: cat.id || "",
          categoryName: cat.name || "",
          visualType: cq.visualType || q.visualType || "normal",
          isCustom: Boolean(cat.isCustom || q.isCustom),
          isAi: Boolean(cat.isAi || q.isAi)
        },
        onPauseTimer: () => {
          if (state.timerRunning) {
            pauseTimer();
            return true;
          }
          return false;
        },
        onResumeTimer: () => {
          if (state.currentQ && !state.timerRunning && state.timerRemaining > 0 && state.timerStatus === "paused") {
            resumeTimer();
          }
        },
        onSubmitted: () => {
          renderQuestionFlagUI();
        }
      });
      return;
    }
    if (!dom.flagQuestionDrawer) return;
    renderQuestionFlagUI();
    state.flagDrawerOpen = true;
    dom.flagQuestionDrawer.hidden = false;
    if (dom.btnFlagQuestion) dom.btnFlagQuestion.setAttribute("aria-expanded", "true");
  }

  function closeFlagDrawer() {
    state.flagDrawerOpen = false;
    if (dom.flagQuestionDrawer) dom.flagQuestionDrawer.hidden = true;
    if (dom.btnFlagQuestion) dom.btnFlagQuestion.setAttribute("aria-expanded", "false");
  }

  function toggleFlagDrawer() {
    if (state.flagDrawerOpen) {
      closeFlagDrawer();
    } else {
      openFlagDrawer();
    }
  }

  function saveCurrentQuestionFlag() {
    if (!state.currentQ || !flaggedStore) return;
    const cq = state.currentQ;
    const q = cq.question;
    const note = dom.flagNoteInput ? dom.flagNoteInput.value.trim() : "";

    const saved = flaggedStore.flagQuestion({
      questionId: q.id,
      categoryId: cq.category.id,
      categoryName: cq.category.name,
      points: Number(q.points) || 200,
      visualType: cq.visualType || q.visualType || "normal",
      questionText: q.question || "",
      answerText: q.answer || "",
      reason: state.selectedFlagReason || "wrong-answer",
      note: note || undefined,
      sheetSyncStatus: "pending"
    });

    if (saved) {
      renderQuestionFlagUI();
      closeFlagDrawer();
      if (window.AlMaidanPlatform && typeof window.AlMaidanPlatform.submitFlaggedQuestionReport === "function") {
        window.AlMaidanPlatform.submitFlaggedQuestionReport(saved);
      }
      const reasonMeta = flaggedStore.getReasonMeta(saved.reason);
      const reportSync = window.SeenJeemSheetReportSync;
      if (reportSync && reportSync.isConfigured() && navigator.onLine) {
        showToast(`🚩 تم تسجيل الملاحظة (${reasonMeta.label}) — جاري إرسالها...`, "info");
        reportSync.sendFlagRecord(saved).then((res) => {
          if (dom.bankManagerModal && dom.bankManagerModal.classList.contains("open")) {
            renderBankFlaggedSection();
          }
          if (res.ok) {
            showToast("✅ تم إرسال الملاحظة بنجاح! شكراً لمساعدتك", "success");
          } else {
            showToast(`⏳ تم حفظ البلاغ محلياً كمعلّق (${res.error || "سيُرسل لاحقاً"})`, "warning");
          }
        });
      } else {
        showToast(`🚩 تم تحديد السؤال للمراجعة (${reasonMeta.label})`, "success");
        if (window.SeenJeemCloudSync) window.SeenJeemCloudSync.scheduleAutoSync();
      }
    }
  }

  function removeCurrentQuestionFlag() {
    if (!state.currentQ || !flaggedStore) return;
    const removed = flaggedStore.unflagQuestion(state.currentQ.question.id);
    if (removed) {
      renderQuestionFlagUI();
      closeFlagDrawer();
      if (window.SeenJeemCloudSync) window.SeenJeemCloudSync.scheduleAutoSync();
      showToast("تمت إزالة السؤال من قائمة المراجعة", "info");
    }
  }

  function setCloudSyncFeedback(type, text) {
    if (!dom.cloudSyncFeedback) return;
    dom.cloudSyncFeedback.hidden = !text;
    dom.cloudSyncFeedback.className = `bank-feedback-box ${type ? `is-${type}` : ""}`;
    dom.cloudSyncFeedback.textContent = text || "";
  }

  function setSheetReportFeedback(type, text) {
    if (!dom.sheetReportFeedback) return;
    dom.sheetReportFeedback.hidden = !text;
    dom.sheetReportFeedback.className = `bank-feedback-box ${type ? `is-${type}` : ""}`;
    dom.sheetReportFeedback.textContent = text || "";
  }

  function setAuthGateFeedback(type, text) {
    const box = document.getElementById("auth-gate-feedback");
    if (!box) return;
    box.hidden = !text;
    box.className = `bank-feedback-box ${type ? `is-${type}` : ""}`;
    box.textContent = text || "";
  }

  const DEFAULT_AUTH_LOGIN_DESC =
    "سجّل دخولك لحفظ ملفك الشخصي وإحصائياتك وأرقامك القياسية ومتابعة لعبك من أي جهاز.";
  let pendingAuthAction = null;

  function isCompanionOrTvMode() {
    try {
      const pathStr = String((window.location && window.location.pathname) || "").trim().toLowerCase();
      const searchStr = String((window.location && window.location.search) || window.__TAALEELAH_INITIAL_SEARCH__ || "");
      const isTvRoute = pathStr === "/tv" || pathStr === "/tv/" || /[?&]mode=tv(?:&|$)/i.test(searchStr);
      return isTvRoute || /[?&]mode=(?!host(?:&|$))[^&]+/i.test(searchStr);
    } catch (_err) {
      return false;
    }
  }

  function isUserAuthenticated() {
    const cs = window.SeenJeemCloudSync;
    return Boolean(cs && typeof cs.isSignedIn === "function" && cs.isSignedIn());
  }

  function runPendingAuthAction() {
    if (typeof pendingAuthAction !== "function") return;
    const action = pendingAuthAction;
    pendingAuthAction = null;
    try {
      action();
    } catch (_err) {}
  }

  function requireAuthForAction(actionFn, { reasonText = "" } = {}) {
    if (typeof actionFn !== "function") return false;
    if (isUserAuthenticated() || isCompanionOrTvMode()) {
      actionFn();
      return true;
    }
    pendingAuthAction = actionFn;
    openAuthLoginModal({ reasonText });
    return false;
  }

  function isMandatoryAuthGateApplicable() {
    return false;
  }

  let _tvPairPromptHandled = false;
  function maybeHandlePendingTvPair() {
    if (_tvPairPromptHandled) return;
    const tvSync = window.TaaleelahTvSync;
    if (!tvSync || typeof tvSync.getPendingPairCode !== "function") return;
    const pendingCode = tvSync.getPendingPairCode();
    if (!pendingCode || pendingCode.length < 4) return;
    _tvPairPromptHandled = true;
    tvSync.openPairModal({ prefillCode: pendingCode, autoPair: true });
  }

  function updateAuthGateUI(cloudState = null) {
    const gate = document.getElementById("auth-gate-screen");
    if (gate) {
      gate.hidden = true;
      gate.setAttribute("data-state", "bypassed");
    }
    document.documentElement.classList.remove("auth-gate-locked");
    flushDeferredResumePromptIfReady();

    if (isCompanionOrTvMode()) return;

    const cs = window.SeenJeemCloudSync;
    const st = cloudState || (cs ? cs.getState() : { signedIn: false, authChecked: false, rememberMe: true });
    if (!st.authChecked) return;

    if (st.signedIn) {
      setAuthGateFeedback("", "");
      closeAuthLoginModal({ clearPending: false });
      maybeHandlePendingTvPair();
      runPendingAuthAction();
      flushDeferredResumePromptIfReady();
      return;
    }

    closeProfileModal();
  }

  function setAuthLoginFeedback(type, text) {
    const box = document.getElementById("auth-login-feedback");
    if (!box) return;
    box.hidden = !text;
    box.className = `bank-feedback-box ${type ? `is-${type}` : ""}`;
    box.textContent = text || "";
  }

  function openAuthLoginModal({ reasonText = "" } = {}) {
    const modal = document.getElementById("auth-login-modal");
    if (!modal) return;
    const reasonEl = document.getElementById("auth-login-reason");
    if (reasonEl) {
      reasonEl.textContent = String(reasonText || "").trim() || DEFAULT_AUTH_LOGIN_DESC;
    }
    const rememberCb = document.getElementById("auth-modal-remember-me");
    const cs = window.SeenJeemCloudSync;
    if (rememberCb && cs && typeof cs.getRememberMe === "function") {
      rememberCb.checked = Boolean(cs.getRememberMe());
    }
    setAuthLoginFeedback("", "");
    const redirectBtn = document.getElementById("btn-auth-google-redirect");
    if (redirectBtn) redirectBtn.hidden = true;
    openModal(modal);
  }

  function closeAuthLoginModal({ clearPending = true } = {}) {
    if (clearPending) {
      pendingAuthAction = null;
    }
    const modal = document.getElementById("auth-login-modal");
    if (!modal) return;
    closeModal(modal);
  }

  function openProfileModal(initialTab = null) {
    const modal = document.getElementById("profile-modal");
    if (!modal) return;
    if (window.AlMaidanProfileModal && typeof window.AlMaidanProfileModal.configure === "function") {
      if (window.AlMaidanProfileModal.__isLazyStub) {
        const bodyEl = document.getElementById("profile-modal-body");
        if (bodyEl) {
          bodyEl.innerHTML = `<div class="platform-empty-box">⏳ جاري تحميل الملف الشخصي...</div>`;
        }
      }
      window.AlMaidanProfileModal.configure({
        showToast: (msg, type) => showToast(msg, type),
        closeModal: () => closeProfileModal(),
        applyTheme: (theme, persist) => applyTheme(theme, persist),
        getActiveTheme: () => state.theme || "dark-glass",
        setSoundEnabled: (wantOn) => {
          if (window.SeenJeemAudio && typeof window.SeenJeemAudio.setMuted === "function") {
            window.SeenJeemAudio.setMuted(!wantOn, true);
          }
          syncSoundButtonsUI();
        },
        isAdminAllowed: () => isAdminAllowed(),
        onProfileUpdated: () => renderCloudSyncUI(),
        onFavoritesChanged: () => {
          if (typeof renderSetupScreen === "function") renderSetupScreen();
        },
        onSignedOut: () => {
          renderCloudSyncUI();
          updateAuthGateUI();
        }
      });
      Promise.resolve(window.AlMaidanProfileModal.open(initialTab)).catch(() => {});
    } else {
      renderProfileModal();
    }
    openModal(modal);
  }

  function closeProfileModal() {
    const modal = document.getElementById("profile-modal");
    if (!modal) return;
    closeModal(modal);
  }

  function renderProfileModal() {
    if (window.AlMaidanProfileModal && typeof window.AlMaidanProfileModal.render === "function") {
      window.AlMaidanProfileModal.render();
    }
  }

  function renderCloudSyncUI(cloudState = null) {
    const cs = window.SeenJeemCloudSync;
    const pm = window.SeenJeemProfile;
    const st = cloudState || (cs ? cs.getState() : { signedIn: false, status: "signed-out", user: null });
    const profile = pm ? pm.getProfile() : { displayName: "لاعب جديد", avatarEmoji: "🎯", avatarType: "emoji", avatarPhotoUrl: "" };

    const statusMeta = {
      "signed-out": { pill: "👤 تسجيل الدخول", badge: "⚪ وضع الزائر", cls: "" },
      synced: { pill: "🟢 محفوظ", badge: "🟢 متصل ومحفوظ تلقائياً", cls: "is-synced" },
      syncing: { pill: "🔄 جاري الحفظ", badge: "🔄 جاري حفظ البيانات...", cls: "" },
      "pending-offline": { pill: "🟡 بانتظار الاتصال", badge: "🟡 تغييرات بانتظار الاتصال", cls: "is-pending" },
      error: { pill: "⚠️ تنبيه الحفظ", badge: "⚠️ تعذّر آخر تحديث", cls: "is-pending" }
    };
    const meta = statusMeta[st.status] || statusMeta["signed-out"];

    if (dom.btnCloudSyncPill) {
      dom.btnCloudSyncPill.classList.remove("is-synced", "is-pending");
      if (meta.cls) dom.btnCloudSyncPill.classList.add(meta.cls);
      dom.btnCloudSyncPill.title = st.signedIn
        ? "ملفي الشخصي — اضغط لتخصيص حسابك وعرض إحصائياتك"
        : "تسجيل الدخول لحفظ ملفك الشخصي وإحصائياتك";
    }

    const avatarImg = document.getElementById("cloud-pill-avatar-img");
    const onlineDot = document.getElementById("cloud-pill-online-dot");

    if (st.signedIn) {
      const displayName = (profile && profile.displayName) || (st.user && st.user.displayName) || "ملفي";
      const shortName = displayName.trim().split(/\s+/)[0] || "ملفي";
      const gPhoto = (st.user && st.user.photoURL) || (profile && profile.avatarPhotoUrl) || "";
      const showGooglePhoto = Boolean(profile && profile.avatarType === "google" && gPhoto);
      if (avatarImg) {
        if (showGooglePhoto) {
          avatarImg.src = gPhoto;
          avatarImg.hidden = false;
        } else {
          avatarImg.hidden = true;
        }
      }
      if (dom.cloudPillIcon) {
        dom.cloudPillIcon.hidden = showGooglePhoto;
        dom.cloudPillIcon.textContent = (profile && profile.avatarEmoji) || "🎯";
      }
      if (dom.cloudPillLabel) dom.cloudPillLabel.textContent = shortName;
      if (onlineDot) onlineDot.hidden = false;
    } else {
      if (avatarImg) avatarImg.hidden = true;
      if (dom.cloudPillIcon) {
        dom.cloudPillIcon.hidden = false;
        dom.cloudPillIcon.innerHTML = UI_SVG_USER;
      }
      if (dom.cloudPillLabel) dom.cloudPillLabel.textContent = "تسجيل الدخول";
      if (onlineDot) onlineDot.hidden = true;
    }

    if (dom.cloudSyncStatusBadge) dom.cloudSyncStatusBadge.textContent = meta.badge;
    const adminWsDot = document.getElementById("admin-ws-sync-dot");
    const adminWsLabel = document.getElementById("admin-ws-sync-label");
    if (adminWsDot) {
      adminWsDot.classList.remove("is-synced", "is-pending");
      if (st.status === "synced") adminWsDot.classList.add("is-synced");
      else if (st.status === "syncing" || st.status === "pending-offline" || st.status === "error") {
        adminWsDot.classList.add("is-pending");
      }
    }
    if (adminWsLabel) {
      const shortSyncLabels = {
        synced: "متصل",
        syncing: "جاري المزامنة",
        "pending-offline": "معلّق",
        error: "تنبيه",
        "signed-out": "محلي"
      };
      adminWsLabel.textContent = shortSyncLabels[st.status] || "محلي";
    }
    if (dom.cloudSignedOutBox) dom.cloudSignedOutBox.hidden = Boolean(st.signedIn);
    if (dom.cloudSignedInBox) dom.cloudSignedInBox.hidden = !st.signedIn;

    if (st.signedIn && st.user) {
      if (dom.cloudUserName) dom.cloudUserName.textContent = (profile && profile.displayName) || st.user.displayName || "المستخدم";
      if (dom.cloudUserEmail) dom.cloudUserEmail.textContent = st.user.email || "";
      if (dom.cloudUserAvatar) {
        if (st.user.photoURL) {
          dom.cloudUserAvatar.src = st.user.photoURL;
          dom.cloudUserAvatar.hidden = false;
        } else {
          dom.cloudUserAvatar.hidden = true;
        }
      }
      if (dom.cloudLastSyncText) {
        dom.cloudLastSyncText.textContent = st.lastSyncedAt
          ? `آخر حفظ: ${formatTimestampArabic(st.lastSyncedAt)}`
          : "آخر حفظ: الآن";
      }
    }

    if (st.error) {
      setCloudSyncFeedback("warning", st.error);
    }

    applyAdminVisibility();
    updateAuthGateUI(st);

    const profileModal = document.getElementById("profile-modal");
    if (profileModal && profileModal.classList.contains("open")) {
      renderProfileModal();
    }
  }

  function renderBankFlaggedSection() {
    if (!flaggedStore || !dom.bankFlaggedList) return;
    renderCloudSyncUI();
    const reportSync = window.SeenJeemSheetReportSync;
    if (reportSync) {
      const cfg = reportSync.getConfig();
      if (dom.sheetReportWebhookInput && document.activeElement !== dom.sheetReportWebhookInput) {
        dom.sheetReportWebhookInput.value = cfg.webhookUrl || "";
      }
      if (dom.sheetReportSecretInput && document.activeElement !== dom.sheetReportSecretInput) {
        dom.sheetReportSecretInput.value = cfg.secret || "";
      }
    }

    const items = flaggedStore.getAll();
    const count = items.length;
    const pendingCount =
      typeof flaggedStore.getPendingCount === "function"
        ? flaggedStore.getPendingCount()
        : items.filter((i) => i.sheetSyncStatus !== "sent").length;

    if (dom.bankFlaggedCount) {
      dom.bankFlaggedCount.textContent = String(count);
    }
    const adminTabReportsBadge = document.getElementById("admin-tab-reports-badge");
    if (adminTabReportsBadge) {
      adminTabReportsBadge.textContent = String(count);
      adminTabReportsBadge.hidden = count === 0;
    }
    updateAdminWorkspaceOverview();
    if (dom.btnSendPendingFlags) {
      dom.btnSendPendingFlags.disabled = pendingCount === 0 || !(reportSync && reportSync.isConfigured());
      dom.btnSendPendingFlags.textContent =
        pendingCount > 0
          ? `📤 إرسال جميع البلاغات المعلّقة (${pendingCount})`
          : "📤 لا توجد بلاغات معلّقة";
    }
    if (dom.btnCopyFlaggedReport) dom.btnCopyFlaggedReport.disabled = count === 0;
    if (dom.btnExportFlaggedJson) dom.btnExportFlaggedJson.disabled = count === 0;
    if (dom.btnExportFlaggedCsv) dom.btnExportFlaggedCsv.disabled = count === 0;
    if (dom.btnClearAllFlagged) dom.btnClearAllFlagged.disabled = count === 0;

    dom.bankFlaggedList.innerHTML = "";
    if (count === 0) {
      dom.bankFlaggedList.innerHTML = `
        <div class="bank-flagged-empty">
          لا توجد أسئلة محدّدة للمراجعة حالياً. يمكنك الضغط على <strong>«🚩 مراجعة»</strong> أثناء أي سؤال لتسجيل ملاحظة سريعة دون مقاطعة الجولة.
        </div>
      `;
      return;
    }

    items.forEach((item) => {
      const reasonMeta = flaggedStore.getReasonMeta(item.reason);
      const syncStatus = item.sheetSyncStatus || (item.reportedToSheet ? "sent" : "pending");
      const syncPillHtml =
        syncStatus === "sent"
          ? `<span class="flagged-sync-pill is-sent">✅ تم الإرسال</span>`
          : syncStatus === "failed"
            ? `<span class="flagged-sync-pill is-failed">⚠️ تعذّر الإرسال</span>`
            : `<span class="flagged-sync-pill is-pending">⏳ معلّق</span>`;

      const row = document.createElement("div");
      row.className = "bank-flagged-item";
      row.innerHTML = `
        <div class="flagged-item-main">
          <div class="flagged-item-meta">
            <span class="flagged-reason-badge">${reasonMeta.icon} ${escapeHtml(reasonMeta.label)}</span>
            ${syncPillHtml}
            <span class="flagged-cat-tag">${escapeHtml(item.categoryName || item.categoryId)} • ${item.points}</span>
            <code class="flagged-qid">${escapeHtml(item.questionId)}</code>
          </div>
          <div class="flagged-item-q">${escapeHtml(item.questionText)}</div>
          <div class="flagged-item-a">✅ ${escapeHtml(item.answerText)}</div>
          ${item.note ? `<div class="flagged-item-note">📝 ${escapeHtml(item.note)}</div>` : ""}
        </div>
      `;
      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "btn btn-ghost btn-xxs flagged-remove-btn";
      removeBtn.textContent = "✓ تم";
      removeBtn.title = "إزالة هذا السؤال من قائمة المراجعة";
      removeBtn.addEventListener("click", () => {
        flaggedStore.unflagQuestion(item.questionId);
        renderBankFlaggedSection();
        if (window.SeenJeemCloudSync) window.SeenJeemCloudSync.scheduleAutoSync();
        if (state.currentQ && state.currentQ.question.id === item.questionId) {
          renderQuestionFlagUI();
        }
        showToast("تمت إزالة السؤال من قائمة المراجعة ✓", "info");
      });
      row.appendChild(removeBtn);
      dom.bankFlaggedList.appendChild(row);
    });
  }

  function exportFlaggedAsCSV() {
    if (!flaggedStore || flaggedStore.getCount() === 0) return;
    const csv = flaggedStore.exportCSV();
    const dateStr = new Date().toISOString().slice(0, 10);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `al-maidan-flagged-${dateStr}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast("📄 تم تنزيل جدول الأسئلة المحدّدة للمراجعة", "success");
  }

  function copyFlaggedReport() {
    if (!flaggedStore || flaggedStore.getCount() === 0) return;
    const report = flaggedStore.exportReportText();
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard
        .writeText(report)
        .then(() => showToast("📋 تم نسخ تقرير الأسئلة للمراجعة بنجاح", "success"))
        .catch(() => showToast("تعذّر النسخ للحافظة — استخدم زر تصدير القائمة", "warning"));
    } else {
      showToast("تعذّر النسخ للحافظة — استخدم زر تصدير القائمة", "warning");
    }
  }

  function exportFlaggedAsJSON() {
    if (!flaggedStore || flaggedStore.getCount() === 0) return;
    const filename = flaggedStore.downloadJSON();
    showToast(`⬇️ تم تنزيل ملف المراجعة (${filename})`, "success");
  }

  // --- Full Backup & Restore (النسخ الاحتياطي والاستعادة) ---
  function clearPendingBackupImport() {
    state.pendingBackupData = null;
    if (dom.backupImportPreview) dom.backupImportPreview.hidden = true;
    if (dom.inputImportBackupFile) dom.inputImportBackupFile.value = "";
  }

  function showBackupFeedback(type, message) {
    if (!dom.backupFeedbackBox) return;
    dom.backupFeedbackBox.className = `bank-feedback-box ${type === "error" ? "is-error" : "is-success"}`;
    dom.backupFeedbackBox.textContent = message;
    dom.backupFeedbackBox.hidden = false;
  }

  async function ensureBackupManagerReady() {
    if (window.SeenJeemBackup && !window.SeenJeemBackup.__isLazyStub) {
      return window.SeenJeemBackup;
    }
    if (window.TaaleelahLazyLoader && typeof window.TaaleelahLazyLoader.ensureBundle === "function") {
      await window.TaaleelahLazyLoader.ensureBundle("feature:backup-manager");
    }
    return window.SeenJeemBackup && !window.SeenJeemBackup.__isLazyStub ? window.SeenJeemBackup : null;
  }

  async function handleExportFullBackup() {
    let bm = null;
    try {
      bm = await ensureBackupManagerReady();
    } catch (_err) {
      showBackupFeedback("error", "❌ تعذّر تحميل أداة النسخ الاحتياطي — حاول مرة أخرى.");
      showToast("❌ تعذّر تحميل أداة النسخ الاحتياطي", "error");
      return;
    }
    if (!bm) return;
    const { filename, summary } = bm.downloadBackupFile();
    showBackupFeedback(
      "success",
      `✅ تم تنزيل النسخة الاحتياطية (${filename}) — تشمل ${summary.profilesCount} مجموعة، ${summary.playedRecordsCount} سجل لعب، ${summary.flaggedCount} سؤال مراجعة، و${summary.customCategoriesCount} فئة مخصّصة.`
    );
    showToast("🛡️ تم تنزيل النسخة الاحتياطية الكاملة بنجاح", "success");
  }

  function handleBackupFileSelected(event) {
    const file = event.target && event.target.files && event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const bm = await ensureBackupManagerReady();
        if (!bm) {
          showBackupFeedback("error", "❌ تعذّر تحميل أداة النسخ الاحتياطي.");
          return;
        }
        const parsed = JSON.parse(String(reader.result || ""));
        const check = bm.validateBackupObject(parsed);
        if (!check.ok) {
          clearPendingBackupImport();
          showBackupFeedback("error", `❌ ${check.error}`);
          showToast(`❌ ${check.error}`, "error");
          return;
        }
        state.pendingBackupData = check.parsed;
        const p = check.preview;
        const dateLabel = p.exportedAt ? formatTimestampArabic(p.exportedAt) : "غير محدّد";
        if (dom.backupPreviewSummary) {
          dom.backupPreviewSummary.innerHTML = `
            <strong>📦 معاينة النسخة الاحتياطية</strong> (تاريخ التصدير: ${escapeHtml(dateLabel)})<br/>
            <span>المجموعات: <strong>${p.profilesCount}</strong></span> •
            <span>سجلات اللعب: <strong>${p.playedRecordsCount}</strong></span> •
            <span>أسئلة المراجعة: <strong>${p.flaggedCount}</strong></span> •
            <span>الفئات المخصّصة: <strong>${p.customCategoriesCount}</strong></span>
          `;
        }
        if (dom.backupImportPreview) dom.backupImportPreview.hidden = false;
        if (dom.backupFeedbackBox) dom.backupFeedbackBox.hidden = true;
      } catch (_err) {
        clearPendingBackupImport();
        showBackupFeedback("error", "❌ تعذّر قراءة الملف — تأكد أنه ملف نسخة احتياطية صالح.");
        showToast("❌ ملف النسخة الاحتياطية تالف أو غير صالح — لم تُعدَّل بياناتك الحالية", "error");
      }
    };
    reader.readAsText(file, "utf-8");
  }

  async function executeBackupRestore(mode) {
    if (!state.pendingBackupData) return;
    let bm = null;
    try {
      bm = await ensureBackupManagerReady();
    } catch (_err) {
      showBackupFeedback("error", "❌ تعذّر تحميل أداة الاستعادة — حاول مرة أخرى.");
      showToast("❌ تعذّر تحميل أداة الاستعادة", "error");
      return;
    }
    if (!bm) return;
    const res = bm.restoreBackupObject(state.pendingBackupData, mode);
    if (!res.ok) {
      showBackupFeedback("error", `❌ ${res.error || "تعذّرت الاستعادة"}`);
      showToast(`❌ ${res.error || "تعذّرت الاستعادة"}`, "error");
      return;
    }

    // تحديث جميع أجزاء التطبيق فوراً بالبيانات المستعادة
    state.customCategories = loadCustomCategoriesFromStorage();
    state.setupSettings = matchStore.loadSavedSettings();
    applyTheme(matchStore.loadTheme(), false);
    applyTvScale(matchStore.loadTvScale(), false);
    broadcastDisplayPrefsToTV();
    rebuildMergedCategories();
    syncSoundButtonsUI();
    broadcastAudioSettingsToDisplay();
    syncWakeLockSetupUI();
    renderSetupScreen();
    renderBankManagerModal();
    renderBankFlaggedSection();
    if (dom.hallOfFameModal && dom.hallOfFameModal.classList.contains("open")) {
      renderHallOfFameModal();
    }
    clearPendingBackupImport();

    const modeLabel = res.mode === "replace" ? "الاستبدال الكامل" : "الدمج الذكي";
    showBackupFeedback("success", `✅ تمت استعادة النسخة الاحتياطية بنجاح (${modeLabel}) وتحديث الواجهة فوراً.`);
    showToast(`🛡️ تمت استعادة النسخة الاحتياطية (${modeLabel}) بنجاح!`, "success");
  }

  function confirmRestoreBackup() {
    if (!state.pendingBackupData) return;
    if (state.backupRestoreMode === "replace") {
      openConfirmDialog({
        title: "تأكيد الاستبدال الكامل للبيانات المحلية؟",
        message:
          "سيتم استبدال جميع ملفات المجموعات وسجل الأسئلة الملعوبة وقائمة المراجعة والتفضيلات بمحتوى النسخة الاحتياطية المختارة. هل أنت متأكد؟",
        confirmText: "نعم، استبدل البيانات",
        onConfirm: () => executeBackupRestore("replace")
      });
      return;
    }
    executeBackupRestore("merge");
  }

  // --- Audio Mixer Popover (التحكم المتقدم بالصوت) ---
  function syncAudioMixerUI() {
    if (!window.SeenJeemAudio) return;
    const audio = window.SeenJeemAudio;
    const volPct = Math.round((typeof audio.getVolume === "function" ? audio.getVolume() : 0.75) * 100);
    const prefs =
      typeof audio.getCategoryPrefs === "function"
        ? audio.getCategoryPrefs()
        : { timerTicks: true, uiEffects: true, celebrations: true };
    const isMuted = audio.isMuted();
    const displayPct = isMuted ? "0%" : `${volPct}%`;

    [dom.audioVolumeSlider, dom.setupVolumeSlider, dom.gameVolumeSlider].forEach((sl) => {
      if (sl) sl.value = String(isMuted ? 0 : volPct);
    });
    if (dom.audioVolumeValue) dom.audioVolumeValue.textContent = isMuted ? "مكتوم" : `${volPct}%`;
    if (dom.setupVolumePct) dom.setupVolumePct.textContent = displayPct;
    if (dom.gameVolumePct) dom.gameVolumePct.textContent = displayPct;

    const setSw = (el, val) => {
      if (!el) return;
      el.classList.toggle("active", Boolean(val));
      el.setAttribute("aria-checked", String(Boolean(val)));
    };
    setSw(dom.toggleSfxTimer, prefs.timerTicks);
    setSw(dom.toggleSfxUi, prefs.uiEffects);
    setSw(dom.toggleSfxCelebrations, prefs.celebrations);

    if (dom.btnMixerMute) {
      dom.btnMixerMute.textContent = isMuted ? "🔊 إلغاء الكتم" : "🔇 كتم الكل";
    }
  }

  function closeAudioMixerPopover() {
    state.audioMixerOpen = false;
    if (dom.audioMixerPopover) dom.audioMixerPopover.hidden = true;
    if (dom.btnAudioMixerSetup) dom.btnAudioMixerSetup.setAttribute("aria-expanded", "false");
    if (dom.btnAudioMixerGame) dom.btnAudioMixerGame.setAttribute("aria-expanded", "false");
  }

  function toggleAudioMixerPopover(anchorBtn) {
    if (!dom.audioMixerPopover) return;
    if (state.audioMixerOpen) {
      closeAudioMixerPopover();
      return;
    }
    syncAudioMixerUI();
    state.audioMixerOpen = true;
    dom.audioMixerPopover.hidden = false;
    if (anchorBtn) {
      anchorBtn.setAttribute("aria-expanded", "true");
    }
  }

  /* =========================================================
     الحزمة الخامسة: جولة الرهان النهائي وكسر التعادل (Final Wager Round)
     ========================================================= */
  function stopFinalRoundTimer() {
    if (state.finalTimerInterval) {
      clearInterval(state.finalTimerInterval);
      state.finalTimerInterval = null;
    }
    if (state.finalRound) {
      state.finalRound.timerRunning = false;
      state.finalRound.timerEndAtMs = null;
      state.finalRound.timerStatus = state.finalRound.timerRemaining === 0 ? "finished" : "paused";
    }
  }

  function startFinalRound(triggerReason = "tie-breaker", roundNumber = 1, previousUsedIds = []) {
    if (!finalRoundEngine || !dom.finalRoundModal) return;
    closeRefereePopover();
    stopVictoryConfetti();
    closeModal(dom.winnerModal);
    closeModal(dom.questionModal);
    stopFinalRoundTimer();

    const picked = finalRoundEngine.pickFinalQuestion({
      allCategories: state.allCategories,
      boardCategories: state.boardCategories,
      historyStore,
      flaggedStore,
      excludeQuestionIds: previousUsedIds
    });

    if (!picked) {
      showToast("لا تتوفر أسئلة نصية بديلة في البنك لجولة الحسم حالياً", "warning");
      openWinnerModal(false);
      return;
    }

    state.finalRound = finalRoundEngine.createFinalRoundState({
      triggerReason,
      teams: state.teams,
      picked,
      roundNumber,
      usedQuestionIds: previousUsedIds
    });

    renderFinalRoundModal();
    openModal(dom.finalRoundModal);
    persistActiveMatch();

    if (window.SeenJeemAudio) {
      window.SeenJeemAudio.playStealAlert();
    }
    showToast(
      triggerReason === "always"
        ? "⚔️ بدأت جولة الرهان النهائي الختامية!"
        : `⚔️ بدأت جولة كسر التعادل #${roundNumber}!`,
      "info"
    );
  }

  function rerollFinalQuestion() {
    if (!state.finalRound || state.finalRound.phase !== "wager" || !finalRoundEngine) return;
    const picked = finalRoundEngine.pickFinalQuestion({
      allCategories: state.allCategories,
      boardCategories: state.boardCategories,
      historyStore,
      flaggedStore,
      excludeQuestionIds: state.finalRound.usedQuestionIds || []
    });

    if (!picked) {
      showToast("لا توجد أسئلة حسم بديلة إضافية متاحة حالياً", "warning");
      return;
    }

    state.finalRound.category = picked.category;
    state.finalRound.question = picked.question;
    state.finalRound.usedQuestionIds = Array.from(
      new Set([...(state.finalRound.usedQuestionIds || []), picked.question.id])
    );

    renderFinalRoundModal();
    persistActiveMatch();
    if (window.SeenJeemAudio) window.SeenJeemAudio.playLifeline();
    showToast(`🔄 تم تغيير سؤال الحسم إلى فئة «${picked.category.name}»`, "info");
  }

  function renderFinalRoundTimerUI() {
    if (!state.finalRound || !dom.finalTimerDisplay) return;
    const fr = state.finalRound;
    const pct = fr.timerMax > 0 ? Math.min(100, (fr.timerRemaining / fr.timerMax) * 100) : 0;
    const isDanger = fr.timerRemaining <= 10;

    dom.finalTimerDisplay.textContent = formatTime(fr.timerRemaining);
    dom.finalTimerDisplay.classList.toggle("danger", isDanger);
    if (dom.finalTimerProgress) {
      dom.finalTimerProgress.style.width = `${pct}%`;
      dom.finalTimerProgress.classList.toggle("danger", isDanger);
    }
    if (dom.finalTimerLabel) {
      dom.finalTimerLabel.textContent =
        fr.timerRemaining === 0
          ? "انتهى وقت سؤال الحسم!"
          : fr.timerRunning
            ? "مؤقت سؤال الحسم جارٍ"
            : "المؤقت متوقف مؤقتاً";
    }
    if (dom.finalTimerToggleIcon && dom.finalTimerToggleText && dom.btnFinalTimerToggle) {
      dom.finalTimerToggleIcon.innerHTML = uiIcon(fr.timerRunning ? "pause" : "play");
      dom.finalTimerToggleText.textContent = fr.timerRunning ? "إيقاف مؤقت" : "ابدأ";
      dom.btnFinalTimerToggle.disabled = fr.timerRemaining === 0;
    }
  }

  function onFinalRoundTimerTick() {
    if (!state.finalRound || !state.finalRound.timerRunning) return;
    state.finalRound.timerRemaining = Math.max(0, state.finalRound.timerRemaining - 1);

    if (state.finalRound.timerRemaining > 0 && state.finalRound.timerRemaining <= 10) {
      if (window.SeenJeemAudio) {
        window.SeenJeemAudio.playTick(state.finalRound.timerRemaining <= 5);
      }
    }
    if (state.finalRound.timerRemaining >= 1 && state.finalRound.timerRemaining <= 3) {
      triggerHaptic("tick");
    }
    let justFinished = false;
    if (state.finalRound.timerRemaining === 0) {
      stopFinalRoundTimer();
      state.finalRound.timerStatus = "finished";
      justFinished = true;
      if (window.SeenJeemAudio) {
        window.SeenJeemAudio.playTimeUp();
      }
      triggerHaptic("wrong");
    }

    renderFinalRoundTimerUI();
    if (justFinished) {
      if (state.dualScreen.connected || state.wireless.active) {
        broadcastLiveDisplayState();
      }
    } else if (state.dualScreen.connected) {
      broadcastLiveDisplayState({ skipWireless: true });
    }
  }

  function toggleFinalRoundTimer() {
    if (!state.finalRound || state.finalRound.phase !== "question") return;
    if (state.finalRound.timerRunning) {
      stopFinalRoundTimer();
      state.finalRound.timerStatus = "paused";
    } else if (state.finalRound.timerRemaining > 0) {
      hideVisibilityResumeBanner(true);
      stopFinalRoundTimer();
      state.finalRound.timerRunning = true;
      state.finalRound.timerStatus = "running";
      state.finalRound.timerEndAtMs = getWirelessServerNowMs() + state.finalRound.timerRemaining * 1000;
      state.finalTimerInterval = setInterval(onFinalRoundTimerTick, 1000);
    }
    renderFinalRoundTimerUI();
    if (state.dualScreen.connected || state.wireless.active) {
      broadcastLiveDisplayState();
    }
    persistActiveMatch();
  }

  function resetFinalRoundTimer() {
    if (!state.finalRound || state.finalRound.phase !== "question") return;
    stopFinalRoundTimer();
    state.finalRound.timerRemaining = state.finalRound.timerMax || 60;
    state.finalRound.timerStatus = "idle";
    state.finalRound.timerEndAtMs = null;
    renderFinalRoundTimerUI();
    if (state.dualScreen.connected || state.wireless.active) {
      broadcastLiveDisplayState();
    }
    persistActiveMatch();
  }

  function renderFinalRoundModal() {
    if (!state.finalRound || !finalRoundEngine) return;
    const fr = state.finalRound;
    const isTieBreaker = fr.triggerReason === "tie-breaker" || fr.triggerReason === "manual";

    if (dom.finalRoundEyebrow) {
      dom.finalRoundEyebrow.innerHTML = isTieBreaker
        ? `${uiIcon("swords")}<span>كسر التعادل — الجولة ${fr.roundNumber}</span>`
        : `${uiIcon("swords")}<span>جولة الحسم الختامية</span>`;
    }
    if (dom.finalRoundTitle) {
      dom.finalRoundTitle.textContent = isTieBreaker ? "جولة كسر التعادل" : "جولة الرهان النهائي";
    }

    if (dom.finalTvStatusPill) {
      dom.finalTvStatusPill.hidden = !state.dualScreen.connected;
      if (state.dualScreen.connected) {
        dom.finalTvStatusPill.classList.remove("state-hidden", "state-hint", "state-revealed");
        if (fr.phase === "wager") {
          dom.finalTvStatusPill.innerHTML = `${uiIcon("tv")}<span>التلفزيون: الفئة فقط (الرهان والسؤال مخفيان)</span>`;
          dom.finalTvStatusPill.classList.add("state-hidden");
        } else if (fr.phase === "question") {
          dom.finalTvStatusPill.innerHTML = `${uiIcon("tv")}<span>التلفزيون: السؤال والمؤقت (الإجابة والرهانات مخفية)</span>`;
          dom.finalTvStatusPill.classList.add("state-hint");
        } else {
          dom.finalTvStatusPill.innerHTML = `${uiIcon("check-circle")}<span>التلفزيون: الإجابة والرهانات مكشوفة</span>`;
          dom.finalTvStatusPill.classList.add("state-revealed");
        }
      }
    }

    if (dom.finalStepWager) dom.finalStepWager.classList.toggle("active", fr.phase === "wager");
    if (dom.finalStepQuestion) dom.finalStepQuestion.classList.toggle("active", fr.phase === "question");
    if (dom.finalStepReveal) dom.finalStepReveal.classList.toggle("active", fr.phase === "reveal");

    if (dom.finalCatIcon) dom.finalCatIcon.innerHTML = fr.category ? getCategorySvgIcon(fr.category) : uiIcon("trophy");
    if (dom.finalCatName) dom.finalCatName.textContent = (fr.category && fr.category.name) || "";
    if (dom.finalQTierPill) {
      const pts = Number(fr.question && fr.question.points) || 600;
      dom.finalQTierPill.textContent = `${pts} نقطة`;
      dom.finalQTierPill.className = `q-points-pill pts-${pts}`;
    }
    if (dom.btnFinalReroll) {
      dom.btnFinalReroll.hidden = fr.phase !== "wager";
    }

    if (dom.finalPhaseWager) dom.finalPhaseWager.hidden = fr.phase !== "wager";
    if (dom.finalPhaseQuestion) dom.finalPhaseQuestion.hidden = fr.phase !== "question";
    if (dom.finalPhaseReveal) dom.finalPhaseReveal.hidden = fr.phase !== "reveal";

    if (dom.btnFinalShowQuestion) dom.btnFinalShowQuestion.hidden = fr.phase !== "wager";
    if (dom.btnFinalRevealResults) dom.btnFinalRevealResults.hidden = fr.phase !== "question";
    if (dom.finalRevealFooterActions) dom.finalRevealFooterActions.hidden = fr.phase !== "reveal";

    // المرحلة 1: بطاقات إدخال وتثبيت الرهانات السرية
    if (fr.phase === "wager" && dom.finalWagersGrid) {
      dom.finalWagersGrid.innerHTML = "";
      fr.participantIndices.forEach((teamIdx) => {
        const team = state.teams[teamIdx];
        const w = fr.wagers[teamIdx] || { amount: 0, locked: false, maxWager: 400 };
        if (!team) return;

        const card = document.createElement("div");
        card.className = `final-wager-card team-${teamIdx + 1}-card${w.locked ? " is-locked" : ""}`;
        card.innerHTML = `
          <div class="final-wager-head">
            <div class="final-wager-id">
              <span class="team-badge-dot team-${teamIdx + 1}-dot"></span>
              <strong>${escapeHtml(team.name)}</strong>
            </div>
            <span class="final-wager-cap">الرصيد: ${team.score} • الأقصى: ${w.maxWager}</span>
          </div>
          <div class="final-wager-input-row">
            <input
              type="number"
              class="final-wager-input"
              min="0"
              max="${w.maxWager}"
              step="10"
              value="${w.amount}"
              ${w.locked ? "disabled" : ""}
              aria-label="رهان ${escapeHtml(team.name)}"
            />
            <button type="button" class="btn ${w.locked ? "btn-ghost" : "btn-primary"} btn-xs btn-lock-wager">
              ${w.locked ? `${uiIcon("unlock")}<span>تعديل</span>` : `${uiIcon("check-circle")}<span>تثبيت الرهان</span>`}
            </button>
          </div>
          <div class="final-wager-presets">
            <button type="button" class="wager-preset-chip" data-pct="0" ${w.locked ? "disabled" : ""}>0</button>
            <button type="button" class="wager-preset-chip" data-pct="0.25" ${w.locked ? "disabled" : ""}>25%</button>
            <button type="button" class="wager-preset-chip" data-pct="0.5" ${w.locked ? "disabled" : ""}>50%</button>
            <button type="button" class="wager-preset-chip is-allin" data-pct="1" ${w.locked ? "disabled" : ""}>الكل (All-In)</button>
          </div>
        `;

        const inputEl = card.querySelector(".final-wager-input");
        inputEl.addEventListener("input", () => {
          const val = Math.max(0, Math.min(w.maxWager, Math.round(Number(inputEl.value) || 0)));
          fr.wagers[teamIdx].amount = val;
        });

        card.querySelectorAll(".wager-preset-chip").forEach((chip) => {
          chip.addEventListener("click", () => {
            const pct = Number(chip.dataset.pct);
            const nextAmt = Math.round(w.maxWager * pct);
            fr.wagers[teamIdx].amount = nextAmt;
            inputEl.value = String(nextAmt);
          });
        });

        const lockBtn = card.querySelector(".btn-lock-wager");
        lockBtn.addEventListener("click", () => {
          if (!fr.wagers[teamIdx].locked) {
            const clamped = Math.max(
              0,
              Math.min(w.maxWager, Math.round(Number(inputEl.value) || 0))
            );
            fr.wagers[teamIdx].amount = clamped;
            fr.wagers[teamIdx].locked = true;
            if (window.SeenJeemAudio) window.SeenJeemAudio.playTileOpen();
          } else {
            fr.wagers[teamIdx].locked = false;
          }
          renderFinalRoundModal();
          persistActiveMatch();
        });

        dom.finalWagersGrid.appendChild(card);
      });

      if (dom.btnFinalShowQuestion) {
        dom.btnFinalShowQuestion.disabled = !finalRoundEngine.areAllWagersLocked(fr);
      }
    }

    // المرحلة 2: عرض السؤال والمؤقت والتحكيم
    if (fr.phase === "question") {
      if (dom.finalQuestionText) dom.finalQuestionText.textContent = fr.question.question || "";
      if (dom.finalHostAnswerText) dom.finalHostAnswerText.textContent = fr.question.answer || "";
      const exp = typeof fr.question.explanation === "string" ? fr.question.explanation.trim() : "";
      if (dom.finalHostExpRow && dom.finalHostExpText) {
        dom.finalHostExpRow.hidden = !exp;
        dom.finalHostExpText.textContent = exp;
      }
      renderFinalRoundTimerUI();

      if (dom.finalJudgmentsGrid) {
        dom.finalJudgmentsGrid.innerHTML = "";
        fr.participantIndices.forEach((teamIdx) => {
          const team = state.teams[teamIdx];
          const w = fr.wagers[teamIdx] || { amount: 0 };
          const curJ = fr.judgments[teamIdx] || null;
          if (!team) return;

          const row = document.createElement("div");
          row.className = `final-judge-card team-${teamIdx + 1}-card`;
          row.innerHTML = `
            <div class="final-judge-info">
              <span class="team-badge-dot team-${teamIdx + 1}-dot"></span>
              <strong>${escapeHtml(team.name)}</strong>
              <span class="final-judge-wager-tag">الرهان السري: ${w.amount}</span>
            </div>
            <div class="final-judge-btns">
              <button type="button" class="btn btn-xs final-judge-btn is-correct${curJ === "correct" ? " active" : ""}" data-judge="correct">
                ${uiIcon("check-circle")}<span>صحيحة (+${w.amount})</span>
              </button>
              <button type="button" class="btn btn-xs final-judge-btn is-wrong${curJ === "wrong" ? " active" : ""}" data-judge="wrong">
                ${uiIcon("x-circle")}<span>خاطئة (-${w.amount})</span>
              </button>
            </div>
          `;
          row.querySelectorAll(".final-judge-btn").forEach((btn) => {
            btn.addEventListener("click", () => {
              fr.judgments[teamIdx] = btn.dataset.judge === "correct" ? "correct" : "wrong";
              renderFinalRoundModal();
              persistActiveMatch();
            });
          });
          dom.finalJudgmentsGrid.appendChild(row);
        });
      }

      if (dom.btnFinalRevealResults) {
        dom.btnFinalRevealResults.disabled = !finalRoundEngine.areAllJudgmentsSet(fr);
      }
    }

    // المرحلة 3: كشف الإجابة والرهانات والنتائج
    if (fr.phase === "reveal") {
      if (dom.finalRevealAnswerText) dom.finalRevealAnswerText.textContent = fr.question.answer || "";
      const exp = typeof fr.question.explanation === "string" ? fr.question.explanation.trim() : "";
      if (dom.finalRevealExpText) {
        dom.finalRevealExpText.hidden = !exp;
        dom.finalRevealExpText.innerHTML = exp ? `${uiIcon("pin")}<span>التوضيح: ${escapeHtml(exp)}</span>` : "";
      }

      if (dom.finalResultsGrid && fr.results) {
        dom.finalResultsGrid.innerHTML = fr.participantIndices
          .map((teamIdx) => {
            const r = fr.results[teamIdx];
            if (!r) return "";
            const deltaText =
              r.effectiveDelta > 0
                ? `+${r.effectiveDelta}`
                : r.effectiveDelta < 0
                  ? `${r.effectiveDelta}`
                  : "0";
            return `
              <div class="final-result-card team-${teamIdx + 1}-card ${r.correct ? "is-correct" : "is-wrong"}">
                <div class="final-result-head">
                  <span class="team-badge-dot team-${teamIdx + 1}-dot"></span>
                  <strong>${escapeHtml(r.teamName)}</strong>
                  <span class="final-verdict-pill ${r.correct ? "ok" : "bad"}">
                    ${r.correct ? `${uiIcon("check-circle")}<span>إجابة صحيحة</span>` : `${uiIcon("x-circle")}<span>إجابة خاطئة</span>`}
                  </span>
                </div>
                <div class="final-result-body">
                  <span>الرهان: <strong>${r.wager}</strong></span>
                  <span class="final-result-delta ${r.correct ? "pos" : "neg"}">${deltaText}</span>
                  <span>الرصيد: ${r.prevScore} ← <strong>${r.nextScore}</strong></span>
                </div>
              </div>
            `;
          })
          .join("");
      }

      const stillTied = finalRoundEngine.isTopScoreTied(state.teams);
      if (dom.btnFinalExtraTiebreaker) {
        dom.btnFinalExtraTiebreaker.hidden = !stillTied;
      }
    }
  }

  function proceedToFinalQuestionPhase() {
    if (!state.finalRound || state.finalRound.phase !== "wager") return;
    if (!finalRoundEngine.areAllWagersLocked(state.finalRound)) return;

    state.finalRound.phase = "question";
    state.finalRound.timerRemaining = state.finalRound.timerMax || 60;
    stopFinalRoundTimer();
    state.finalRound.timerRunning = true;
    state.finalRound.timerStatus = "running";
    state.finalRound.timerEndAtMs = getWirelessServerNowMs() + state.finalRound.timerRemaining * 1000;
    state.finalTimerInterval = setInterval(onFinalRoundTimerTick, 1000);

    renderFinalRoundModal();
    persistActiveMatch();
    if (window.SeenJeemAudio) window.SeenJeemAudio.playReveal();
  }

  function resolveFinalRoundResults() {
    if (!state.finalRound || state.finalRound.phase !== "question" || !finalRoundEngine) return;
    if (!finalRoundEngine.areAllJudgmentsSet(state.finalRound)) return;

    stopFinalRoundTimer();
    const fr = state.finalRound;
    const preFinalSnapshot = JSON.parse(JSON.stringify(fr));
    const questionHistorySnapshot = historyStore.captureQuestionSnapshot(fr.question.id);

    // حفظ لقطة التراجع الكاملة (Undo Stack) قبل تطبيق تعديلات الرهان
    matchStore.pushUndoSnapshot(
      {
        actionType: "final-round-resolve",
        label: `حسم جولة الرهان النهائي (${fr.category.name})`,
        teams: cloneTeamsState(),
        activeTurn: state.activeTurn,
        doubleArmed: state.doubleArmed,
        answeredThisRound: state.answeredThisRound,
        matchEvents: cloneMatchEvents(),
        refereeAdjustments: cloneRefereeAdjustments(),
        finalRound: preFinalSnapshot,
        cellState: null,
        questionHistorySnapshot
      },
      state.matchSettings
    );

    const results = finalRoundEngine.computeFinalResolution(fr, state.teams);
    fr.results = results;
    fr.phase = "reveal";

    const summaryParts = [];
    fr.participantIndices.forEach((idx) => {
      const r = results[idx];
      if (!r || !state.teams[idx]) return;
      state.teams[idx].score = r.nextScore;
      const d = r.effectiveDelta > 0 ? `+${r.effectiveDelta}` : String(r.effectiveDelta);
      summaryParts.push(`${r.teamName} (${d})`);
    });

    // تسجيل السؤال في historyStore وإضافة حدث للجولة النهائية في matchEvents
    historyStore.markQuestionPlayed(fr.question.id, Date.now());
    const finalEv = matchStore.sanitizeMatchEvent({
      questionId: fr.question.id,
      categoryId: fr.category.id,
      categoryName: fr.category.name,
      questionText: fr.question.question,
      answerText: fr.question.answer,
      explanation: fr.question.explanation || undefined,
      basePoints: Number(fr.question.points) || 600,
      effectivePoints: 0,
      askingTeamId: state.teams[fr.participantIndices[0]]
        ? state.teams[fr.participantIndices[0]].id
        : "team-0",
      awardedTeamId: null,
      wasSteal: false,
      wasDouble: false,
      hintUsed: false,
      wasSwapped: false,
      isFinalRound: true,
      finalSummary: summaryParts.join(" • "),
      timestamp: Date.now()
    });
    if (finalEv) {
      state.matchEvents.push(finalEv);
    }

    renderScoreboard();
    updateUndoButtonUI();
    renderFinalRoundModal();
    persistActiveMatch();

    const anyCorrect = Object.values(results).some((r) => r.correct);
    if (window.SeenJeemAudio) {
      window.SeenJeemAudio.playScore(anyCorrect);
    }
    showToast("🏆 تم كشف الإجابة واحتساب نتائج الرهان النهائي!", "success");
  }

  function startExtraTieBreakerRound() {
    if (!state.finalRound) return;
    const nextRoundNum = (Number(state.finalRound.roundNumber) || 1) + 1;
    const usedIds = state.finalRound.usedQuestionIds ? state.finalRound.usedQuestionIds.slice() : [];
    startFinalRound("tie-breaker", nextRoundNum, usedIds);
  }

  function finishFinalRoundToWinner() {
    stopFinalRoundTimer();
    state.finalRound = null;
    closeModal(dom.finalRoundModal);
    openWinnerModal(false);
  }

  function cancelFinalRound() {
    stopFinalRoundTimer();
    state.finalRound = null;
    closeModal(dom.finalRoundModal);
    persistActiveMatch();
    if (countRemainingPlayableQuestions() === 0) {
      openWinnerModal(false);
    }
  }

  /* =========================================================
     الحزمة السادسة: بطاقة النتيجة، لوحة المؤثرات، الاستراحة، الثيمات ومقياس التلفزيون
     ========================================================= */
  function broadcastDisplayPrefsToTV() {
    if (!liveSync || !state.dualScreen.connected) return;
    if (typeof liveSync.broadcastDisplayPrefs === "function") {
      liveSync.broadcastDisplayPrefs({
        theme: state.theme,
        tvScale: state.tvScale
      });
    }
  }

  function applyTheme(themeName, shouldPersistAndSync = true) {
    const clean =
      window.TaaleelahTheme && typeof window.TaaleelahTheme.apply === "function"
        ? window.TaaleelahTheme.apply(themeName, { persist: shouldPersistAndSync })
        : themeName === "retro" || themeName === "majlis"
          ? themeName
          : "original";
    if (shouldPersistAndSync && matchStore) {
      matchStore.saveTheme(clean);
    }
    state.theme = clean;
    document.documentElement.dataset.theme = clean;

    document.querySelectorAll(".theme-choice-btn").forEach((btn) => {
      const active = btn.dataset.themeChoice === clean;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
      if (btn.getAttribute("role") === "radio") {
        btn.setAttribute("aria-checked", String(active));
      }
    });

    const activeTag = document.getElementById("hub-theme-active-tag");
    if (activeTag) {
      const tagLabels = { original: "الأصلي", retro: "أركيد", majlis: "مجلس" };
      activeTag.textContent = tagLabels[clean] || "الأصلي";
    }

    if (shouldPersistAndSync) {
      broadcastDisplayPrefsToTV();
      if (window.TaaleelahTvSync && typeof window.TaaleelahTvSync.setSessionTheme === "function") {
        window.TaaleelahTvSync.setSessionTheme(clean).catch(() => {});
      }
      if (window.TaaleelahTvRoomSync && typeof window.TaaleelahTvRoomSync.setRoomTheme === "function") {
        window.TaaleelahTvRoomSync.setRoomTheme(clean).catch(() => {});
      }
    }
  }

  function applyTvScale(scalePct, shouldPersistAndSync = true) {
    const clean =
      shouldPersistAndSync && matchStore
        ? matchStore.saveTvScale(scalePct)
        : Math.min(130, Math.max(90, Math.round((Number(scalePct) || 100) / 5) * 5));
    state.tvScale = clean;

    if (dom.setupTvScaleSlider) dom.setupTvScaleSlider.value = String(clean);
    if (dom.setupTvScaleVal) dom.setupTvScaleVal.textContent = `${clean}%`;
    if (dom.gameTvScaleSlider) dom.gameTvScaleSlider.value = String(clean);
    if (dom.gameTvScaleVal) dom.gameTvScaleVal.textContent = `${clean}%`;

    if (shouldPersistAndSync) {
      broadcastDisplayPrefsToTV();
    }
  }

  function closeAllHostToolPopovers(exceptEl = null) {
    const pairs = [
      [dom.soundboardPopover, dom.btnOpenSoundboard],
      [dom.intermissionPopover, dom.btnOpenIntermission],
      [dom.displayPrefsPopover, dom.btnOpenDisplayPrefs]
    ];
    pairs.forEach(([pop, btn]) => {
      if (pop && pop !== exceptEl) {
        pop.hidden = true;
      }
      if (btn && pop !== exceptEl) {
        btn.setAttribute("aria-expanded", "false");
      }
    });
  }

  function toggleHostToolPopover(popoverEl, triggerBtn) {
    if (!popoverEl) return;
    const willOpen = popoverEl.hidden;
    closeAllHostToolPopovers(willOpen ? popoverEl : null);
    popoverEl.hidden = !willOpen;
    if (triggerBtn) {
      triggerBtn.setAttribute("aria-expanded", String(willOpen));
    }
    if (willOpen && popoverEl === dom.intermissionPopover) {
      syncIntermissionHostUI();
    }
  }

  // --- لوحة المؤثرات الصوتية للمقدّم (Host Soundboard) ---
  const SOUNDBOARD_LABELS = {
    drumroll: "🥁 قرع طبول التشويق",
    applause: "👏 تصفيق واحتفال",
    sad_trombone: "🎺 خطأ كوميدي درامي",
    attention_chime: "🔔 تنبيه هدوء / انتباه",
    fanfare: "🎉 افتتاحية حماسية"
  };

  function triggerSoundboardEffect(sfxKey) {
    if (!window.SeenJeemAudio || !SOUNDBOARD_LABELS[sfxKey]) return;
    if (typeof window.SeenJeemAudio.playSoundboard === "function") {
      window.SeenJeemAudio.playSoundboard(sfxKey);
    }
    const btn = dom.soundboardPopover
      ? dom.soundboardPopover.querySelector(`[data-sfx="${sfxKey}"]`)
      : null;
    if (btn) {
      btn.classList.remove("is-firing");
      void btn.offsetWidth;
      btn.classList.add("is-firing");
    }
  }

  // --- شاشة الاستراحة التلفزيونية (Intermission Screen) ---
  function stopIntermissionTimerOnly() {
    if (state.intermissionInterval) {
      clearInterval(state.intermissionInterval);
      state.intermissionInterval = null;
    }
  }

  function syncIntermissionHostUI() {
    const active = Boolean(state.intermission && state.intermission.active);
    if (dom.hostIntermissionActiveBar) {
      dom.hostIntermissionActiveBar.hidden = !active;
    }
    if (dom.hostIntermissionCountdown) {
      dom.hostIntermissionCountdown.textContent =
        active && state.intermission.totalSeconds > 0
          ? `(${formatTime(state.intermission.remainingSeconds)})`
          : "";
    }
    if (dom.btnStartIntermission) dom.btnStartIntermission.hidden = active;
    if (dom.btnStopIntermissionPopover) dom.btnStopIntermissionPopover.hidden = !active;
    if (dom.btnOpenIntermission) {
      dom.btnOpenIntermission.classList.toggle("is-intermission-live", active);
    }
  }

  function startIntermission(rawMessage, durationMinutes = 0) {
    stopIntermissionTimerOnly();

    // إيقاف مؤقت أي عدّاد جارٍ (عام، من غير كلام، سرقة، أو الجولة النهائية) وأي مقطع صوتي دون إغلاق السؤال
    stopActiveAudioChallenge();
    if (state.videoScene && state.videoScene.controller) {
      state.videoScene.controller.pause();
    }
    if (state.timerRunning) {
      pauseTimer();
    }
    if (state.finalRound && state.finalRound.timerRunning) {
      stopFinalRoundTimer();
      renderFinalRoundTimerUI();
    }

    const msg =
      typeof rawMessage === "string" && rawMessage.trim()
        ? rawMessage.trim().slice(0, 120)
        : "استراحة قصيرة — نعود بعد قليل";
    const mins = Math.max(0, Math.floor(Number(durationMinutes) || 0));
    const totalSecs = mins * 60;

    state.intermission = {
      active: true,
      message: msg,
      durationMinutes: mins,
      totalSeconds: totalSecs,
      remainingSeconds: totalSecs,
      timerStatus: totalSecs > 0 ? "running" : "idle",
      timerEndAtMs: totalSecs > 0 ? getWirelessServerNowMs() + totalSecs * 1000 : null
    };

    if (totalSecs > 0) {
      state.intermissionInterval = setInterval(() => {
        if (!state.intermission || !state.intermission.active) {
          stopIntermissionTimerOnly();
          return;
        }
        state.intermission.remainingSeconds = Math.max(0, state.intermission.remainingSeconds - 1);
        syncIntermissionHostUI();
        if (state.intermission.remainingSeconds === 0) {
          stopIntermissionTimerOnly();
          state.intermission.timerStatus = "finished";
          state.intermission.timerEndAtMs = null;
          broadcastLiveDisplayState();
          if (window.SeenJeemAudio) window.SeenJeemAudio.playAttentionChime();
          showToast("☕ انتهى وقت الاستراحة — اضغط «استئناف اللعب» للعودة", "info");
        } else {
          broadcastLiveDisplayState({ skipWireless: true });
        }
      }, 1000);
    }

    closeAllHostToolPopovers();
    syncIntermissionHostUI();
    broadcastLiveDisplayState();

    showToast(
      mins > 0
        ? `☕ تم تفعيل شاشة الاستراحة (${mins} دقائق) وإيقاف المؤقت مؤقتاً`
        : "☕ تم تفعيل شاشة الاستراحة وإيقاف المؤقت مؤقتاً",
      "info"
    );
  }

  function stopIntermission(isSilent = false) {
    const wasActive = Boolean(state.intermission && state.intermission.active);
    stopIntermissionTimerOnly();
    state.intermission = matchStore
      ? matchStore.getDefaultIntermission()
      : { active: false, message: "استراحة قصيرة — نعود بعد قليل", durationMinutes: 0, totalSeconds: 0, remainingSeconds: 0 };

    closeAllHostToolPopovers();
    syncIntermissionHostUI();
    if (wasActive) {
      broadcastLiveDisplayState();
      if (!isSilent) {
        showToast("▶️ تم إنهاء الاستراحة والعودة للعرض (المؤقت يبقى متوقفاً حتى تستأنفه يدوياً)", "success");
      }
    }
  }

  // --- بطاقة نتيجة المباراة للمشاركة (Shareable Result Card) ---
  function clearResultCardObjectUrl() {
    if (state.currentResultCardUrl) {
      try {
        URL.revokeObjectURL(state.currentResultCardUrl);
      } catch (_e) {}
      state.currentResultCardUrl = "";
    }
    state.currentResultCardBlob = null;
  }

  function setResultCardLoadingMessage(msg) {
    if (dom.resultCardLoadingText) {
      dom.resultCardLoadingText.textContent = msg;
    } else if (dom.resultCardLoading) {
      dom.resultCardLoading.textContent = msg;
    }
  }

  function syncResultCardFormatUi() {
    const format = state.resultCardFormat === "post" ? "post" : "story";
    const titleLabel =
      format === "story"
        ? "بطاقة النتيجة للستوري (1080×1920)"
        : "بطاقة النتيجة للمنشور (1080×1350)";

    if (dom.resultCardTitleText) {
      dom.resultCardTitleText.textContent = titleLabel;
    } else if (dom.resultCardTitle) {
      dom.resultCardTitle.textContent = titleLabel;
    }

    if (dom.resultCardModal) {
      dom.resultCardModal.dataset.activeFormat = format;
    }

    if (dom.resultCardFormatSwitcher) {
      dom.resultCardFormatSwitcher.querySelectorAll("[data-card-format]").forEach((btn) => {
        const isActive = btn.dataset.cardFormat === format;
        btn.classList.toggle("is-active", isActive);
        btn.setAttribute("aria-selected", isActive ? "true" : "false");
      });
    }
  }

  async function resolveResultCardGenerator() {
    if (window.SeenJeemResultCard && !window.SeenJeemResultCard.__isLazyStub) {
      return window.SeenJeemResultCard;
    }
    if (resultCardGen && typeof resultCardGen.ensureLoaded === "function") {
      const loaded = await resultCardGen.ensureLoaded();
      if (loaded) return loaded;
    }
    return window.SeenJeemResultCard || resultCardGen || null;
  }

  async function renderResultCardPreview() {
    if (!dom.resultCardModal) return;
    const renderSeq = ++state.resultCardRenderSeq;
    const format = state.resultCardFormat === "post" ? "post" : "story";
    const customPayload = state.customResultCardPayload;

    clearResultCardObjectUrl();
    syncResultCardFormatUi();

    if (dom.resultCardLoading) {
      setResultCardLoadingMessage("جاري رسم بطاقة النتيجة عالية الدقة...");
      dom.resultCardLoading.hidden = false;
    }
    if (dom.resultCardPreviewImg) {
      dom.resultCardPreviewImg.hidden = true;
      dom.resultCardPreviewImg.removeAttribute("src");
    }
    if (dom.btnDownloadResultCard) dom.btnDownloadResultCard.disabled = true;
    if (dom.btnCopyResultCard) dom.btnCopyResultCard.disabled = true;

    const cardGen = await resolveResultCardGenerator();
    if (renderSeq !== state.resultCardRenderSeq) return;
    if (!cardGen) {
      setResultCardLoadingMessage("تعذّر تحميل مولّد بطاقة النتيجة");
      return;
    }

    if (dom.btnShareResultCard) {
      dom.btnShareResultCard.disabled = true;
      dom.btnShareResultCard.hidden = !cardGen.canNativeShareFiles();
    }

    try {
      let canvas = null;
      let isSideModeCard = false;
      let sideModeBadge = "";

      if (customPayload && customPayload.cardType === "bara-salfa" && typeof cardGen.generateBaraSalfaResultCard === "function") {
        state.currentResultCardPrefix = "bara-salfa-result";
        isSideModeCard = true;
        sideModeBadge = "برا السالفة";
        canvas = await cardGen.generateBaraSalfaResultCard(customPayload.sessionData, state.theme);
      } else if (customPayload && customPayload.cardType === "mafia" && typeof cardGen.generateMafiaResultCard === "function") {
        state.currentResultCardPrefix = "mafia-result";
        isSideModeCard = true;
        sideModeBadge = "المافيا";
        canvas = await cardGen.generateMafiaResultCard(customPayload.sessionData, state.theme);
      } else if (customPayload && customPayload.cardType === "quiz-race" && typeof cardGen.generateQuizRaceResultCard === "function") {
        state.currentResultCardPrefix = "quiz-race-result";
        isSideModeCard = true;
        sideModeBadge = "تحدي الكل";
        canvas = await cardGen.generateQuizRaceResultCard(customPayload.sessionData, state.theme);
      } else if (customPayload && customPayload.cardType === "audio-challenge" && typeof cardGen.generateAudioChallengeResultCard === "function") {
        state.currentResultCardPrefix = "audio-challenge-result";
        isSideModeCard = true;
        sideModeBadge = "تحدي الصوت";
        canvas = await cardGen.generateAudioChallengeResultCard(customPayload.sessionData, state.theme);
      } else if (customPayload && customPayload.cardType === "tournament" && typeof cardGen.generateTournamentResultCard === "function") {
        state.currentResultCardPrefix = "seen-jeem-tournament";
        isSideModeCard = true;
        sideModeBadge = "بطولة تعليلة";
        canvas = await cardGen.generateTournamentResultCard(customPayload.tournamentData, state.theme);
      } else {
        state.currentResultCardPrefix = "seen-jeem-result";
        const payload = customPayload || {
          teams: state.teams,
          analytics: computeMatchAnalytics(),
          matchEvents: state.matchEvents,
          profileName: historyStore.getActiveProfile().name,
          theme: state.theme,
          timestamp: Date.now()
        };
        canvas = await cardGen.generateCanvas({
          teams: payload.teams,
          analytics: payload.analytics,
          matchEvents: payload.matchEvents || [],
          profileName: payload.profileName || historyStore.getActiveProfile().name,
          theme: payload.theme || state.theme,
          timestamp: payload.timestamp || Date.now(),
          format
        });
      }

      if (renderSeq !== state.resultCardRenderSeq) return;

      if (isSideModeCard && format === "story" && canvas && typeof cardGen.wrapIntoStoryCanvas === "function") {
        canvas = await cardGen.wrapIntoStoryCanvas(canvas, {
          theme: state.theme,
          badgeLabel: sideModeBadge
        });
      }

      if (renderSeq !== state.resultCardRenderSeq) return;

      const blob = await cardGen.canvasToBlob(canvas);
      if (renderSeq !== state.resultCardRenderSeq) return;

      if (!blob) {
        setResultCardLoadingMessage("تعذّر توليد الصورة في هذا المتصفح");
        return;
      }

      state.currentResultCardBlob = blob;
      state.currentResultCardUrl = URL.createObjectURL(blob);

      if (dom.resultCardPreviewImg) {
        dom.resultCardPreviewImg.src = state.currentResultCardUrl;
        dom.resultCardPreviewImg.hidden = false;
      }
      if (dom.resultCardLoading) dom.resultCardLoading.hidden = true;
      if (dom.btnDownloadResultCard) dom.btnDownloadResultCard.disabled = false;
      if (dom.btnCopyResultCard) dom.btnCopyResultCard.disabled = false;
      if (dom.btnShareResultCard && !dom.btnShareResultCard.hidden) {
        dom.btnShareResultCard.disabled = false;
      }
    } catch (_err) {
      if (renderSeq !== state.resultCardRenderSeq) return;
      setResultCardLoadingMessage("تعذّر رسم بطاقة النتيجة");
      showToast("تعذّر توليد بطاقة النتيجة — حاول مرة أخرى", "warning");
    }
  }

  async function openResultCardModal(customPayload = null) {
    if (!dom.resultCardModal) return;
    if (!resultCardGen && !window.SeenJeemResultCard) return;
    state.resultCardFormat = "story";
    state.customResultCardPayload = customPayload || null;
    syncResultCardFormatUi();
    openModal(dom.resultCardModal);
    await renderResultCardPreview();
  }

  function closeResultCardModal() {
    state.resultCardRenderSeq += 1;
    closeModal(dom.resultCardModal);
    clearResultCardObjectUrl();
    state.customResultCardPayload = null;
  }

  /* =========================================================
     المرحلة الرابعة — الحزمة السابعة:
     1) طور «جولة البرق السريعة» (60-Second Blitz Mode)
     2) طور «من غير كلام» المستقل (Standalone Charades Mode)
     3) قاعة المشاهير وأرشيف المباريات (Hall of Fame & Archive)
     ========================================================= */

  function buildSideModeWinnerPayload(teamsList, eyebrowText) {
    const teams = Array.isArray(teamsList) ? teamsList : [];
    const maxScore = teams.reduce((m, t) => Math.max(m, Number(t.score) || 0), -Infinity);
    const leaderIndices = [];
    teams.forEach((t, idx) => {
      if ((Number(t.score) || 0) === maxScore) leaderIndices.push(idx);
    });
    const isDraw = teams.length > 1 && leaderIndices.length !== 1;
    const winnerIdx = !isDraw && leaderIndices.length === 1 ? leaderIndices[0] : null;
    const title =
      teams.length === 1
        ? `نتيجة ${teams[0].name}: ${teams[0].score} نقطة!`
        : !isDraw && winnerIdx !== null
          ? `الفائز: ${teams[winnerIdx].name}`
          : "تعادل مثير في الصدارة!";
    return {
      winnerIdx,
      leaderIndices,
      eyebrow: eyebrowText || "نهاية التحدي!",
      title,
      teams: teams.map((t, i) => ({ id: t.id || `team-${i}`, name: t.name, score: Number(t.score) || 0 })),
      analytics: null
    };
  }

  function renderSideTeamInputs(container, count, prefix, fallbackSolo) {
    if (!container) return;
    const existingValues = Array.from(container.querySelectorAll("input")).map((el) => el.value);
    const defaults =
      count === 1 && fallbackSolo
        ? ["اللاعب الأول"]
        : ["الفريق الأول", "الفريق الثاني", "الفريق الثالث", "الفريق الرابع"];
    container.innerHTML = "";
    for (let i = 0; i < count; i++) {
      const inp = document.createElement("input");
      inp.type = "text";
      inp.className = "text-input side-team-input";
      inp.dataset.sideTeamIdx = String(i);
      inp.maxLength = 24;
      inp.autocomplete = "off";
      inp.placeholder = defaults[i];
      inp.value = existingValues[i] && existingValues[i].trim() ? existingValues[i] : defaults[i];
      inp.setAttribute("aria-label", `${prefix} ${i + 1}`);
      container.appendChild(inp);
    }
  }

  function getSideTeamNames(container, count, fallbackSolo) {
    const defaults =
      count === 1 && fallbackSolo
        ? ["اللاعب الأول"]
        : ["الفريق الأول", "الفريق الثاني", "الفريق الثالث", "الفريق الرابع"];
    const inputs = container ? Array.from(container.querySelectorAll("input")) : [];
    const names = [];
    for (let i = 0; i < count; i++) {
      const v = inputs[i] && typeof inputs[i].value === "string" ? inputs[i].value.trim() : "";
      names.push(v || defaults[i]);
    }
    return names;
  }

  // --- 1) طور جولة البرق السريعة (60-Second Blitz Mode) ---
  function stopBlitzTimer() {
    if (state.blitzTimerInterval) {
      clearInterval(state.blitzTimerInterval);
      state.blitzTimerInterval = null;
    }
  }

  function renderBlitzSetupUI() {
    const cfg = state.blitzConfig;
    if (dom.blitzTeamCountPills) {
      dom.blitzTeamCountPills.querySelectorAll("[data-blitz-teams]").forEach((btn) => {
        btn.classList.toggle("active", Number(btn.dataset.blitzTeams) === cfg.teamCount);
      });
    }
    renderSideTeamInputs(dom.blitzTeamNamesInputs, cfg.teamCount, "اسم اللاعب أو الفريق", true);

    if (dom.blitzDurationPills) {
      dom.blitzDurationPills.querySelectorAll("[data-blitz-dur]").forEach((btn) => {
        btn.classList.toggle("active", Number(btn.dataset.blitzDur) === cfg.durationSeconds);
      });
    }
    if (dom.blitzRoundsPills) {
      dom.blitzRoundsPills.querySelectorAll("[data-blitz-rounds]").forEach((btn) => {
        btn.classList.toggle("active", Number(btn.dataset.blitzRounds) === cfg.roundsPerTeam);
      });
    }
    if (dom.blitzSourceGroup) {
      dom.blitzSourceGroup.innerHTML = `<option value="all">كل الفئات النصية المتاحة</option>`;
      CATEGORY_GROUPS.filter((g) => g.id !== "all" && g.id !== "charades" && g.id !== "visual").forEach(
        (g) => {
          const opt = document.createElement("option");
          opt.value = g.id;
          opt.textContent = g.label;
          if (g.id === cfg.groupId) opt.selected = true;
          dom.blitzSourceGroup.appendChild(opt);
        }
      );
    }
  }

  /* =========================================================
     الحزمة السابعة عشرة: غرف QR ووضع العرض الكامل للبرق ومن غير كلام
     ========================================================= */
  function createEmptyQuickRoomState() {
    return {
      active: false,
      connected: false,
      roomCode: "",
      playerUrl: "",
      joinLocked: false,
      judgeUid: null,
      activeActorUid: null,
      nextActorUid: null,
      playersMap: {},
      qrDrawerVisible: false,
      fullDisplay: false,
      feedback: "",
      feedbackKind: "info",
      buzzer: {
        status: "locked",
        roundId: "",
        winnerUid: null,
        winnerName: "",
        winnerAvatar: "",
        winnerTeamId: "",
        winnerTeamName: ""
      }
    };
  }

  state.blitzQuick = createEmptyQuickRoomState();
  state.csoloQuick = createEmptyQuickRoomState();

  function getBlitzPreviewTeams() {
    if (state.blitz && Array.isArray(state.blitz.teams)) return state.blitz.teams;
    const names = getSideTeamNames(dom.blitzTeamNamesInputs, state.blitzConfig.teamCount, true);
    return names.map((name, idx) => ({ id: `blitz-team-${idx}`, name, score: 0 }));
  }

  function getCsoloPreviewTeams() {
    if (state.charadesSolo && Array.isArray(state.charadesSolo.teams)) return state.charadesSolo.teams;
    const names = getSideTeamNames(dom.csoloTeamNamesInputs, state.csoloConfig.teamCount, false);
    return names.map((name, idx) => ({ id: `charades-team-${idx}`, name, score: 0 }));
  }

  function renderQuickRoomLobbyHTML(kind, qr, teams) {
    const isMgk = kind === "mgk";
    const players = Object.values(qr.playersMap || {}).filter((p) => p && p.uid && p.name);
    const teamMap = new Map((teams || []).map((t) => [t.id, t.name]));
    const qrSvg =
      qr.active && qr.playerUrl && window.SeenJeemQR
        ? window.SeenJeemQR.toSVG(qr.playerUrl, { size: 156, margin: 3, ariaLabel: `رمز انضمام غرفة ${qr.roomCode}` })
        : "";

    const roleHint = isMgk
      ? "يمسح اللاعبون الرمز بهواتفهم لتظهر الكلمة السرية على هاتف الممثّل فقط دون أي تسريب على الشاشة الرئيسية."
      : "يمسح اللاعبون الرمز بهواتفهم للعب بجرس السرعة أو تعيين حكم يرى الإجابة ويتحكم بالجولة من هاتفه.";

    return `
      <div class="qg-setup-qr-card">
        <div class="bank-section-header">
          <h3 class="bank-section-title">📱 اللعب عبر الهواتف (رمز QR مباشر)</h3>
          <span class="dual-status-pill ${qr.active && qr.connected ? "is-connected" : "is-single"}">
            ${!qr.active ? "⚪ غير مفعّلة بعد" : qr.connected ? `🟢 غرفة ${escapeHtml(qr.roomCode)} (${players.length} لاعب)` : "🟡 يعيد الاتصال..."}
          </span>
        </div>
        ${qr.feedback ? `<div class="wireless-feedback-box is-${escapeHtml(qr.feedbackKind)}">${escapeHtml(qr.feedback)}</div>` : ""}
        ${
          !qr.active
            ? `
              <div class="qg-qr-init-row">
                <button type="button" class="btn btn-primary btn-sm" data-qg-host-act="create" data-qg-kind="${kind}">📱 فتح غرفة اللعب وإظهار رمز QR</button>
                <span class="bs-hint">${roleHint}</span>
              </div>
            `
            : `
              <div class="bs-wl-active-grid">
                <div class="bs-wl-qr-col">
                  <div class="wireless-qr-svg-wrap">${qrSvg}</div>
                  <div class="wireless-player-code-display">رمز الغرفة: <strong>${escapeHtml(qr.roomCode)}</strong></div>
                  <div class="wireless-qr-actions">
                    <button type="button" class="btn btn-ghost btn-xxs" data-qg-host-act="copy" data-qg-kind="${kind}">📋 نسخ الرابط</button>
                    <a href="${escapeHtml(qr.playerUrl)}" target="_blank" rel="noopener" class="btn btn-secondary btn-xxs">↗️ فتح شاشة لاعب</a>
                  </div>
                </div>
                <div class="bs-wl-players-col">
                  <div class="bs-wl-guard-row">
                    <button type="button" class="btn ${qr.joinLocked ? "btn-amber" : "btn-secondary"} btn-xs" data-qg-host-act="lock" data-qg-kind="${kind}">
                      ${qr.joinLocked ? "🔒 الانضمام مقفل (افتح)" : "🔓 قفل الانضمام"}
                    </button>
                    <button type="button" class="btn btn-danger-outline btn-xs" data-qg-host-act="close" data-qg-kind="${kind}">🔴 إغلاق الغرفة</button>
                  </div>
                  <div class="bs-wl-roster-head">اللاعبون المنضمّون (${players.length}):</div>
                  <div class="bs-wl-roster-list">
                    ${
                      players.length === 0
                        ? `<div class="wireless-device-empty">امسح الرمز بهاتفك للانضمام — ستظهر الأسماء والأفاتارات هنا لحظياً...</div>`
                        : players
                            .map((p) => {
                              const isSpecial = isMgk ? qr.activeActorUid === p.uid : qr.judgeUid === p.uid;
                              const tName = teamMap.get(p.teamId) || "";
                              return `
                                <div class="wireless-device-row${isSpecial ? " is-vip-row" : ""}">
                                  <div class="wireless-device-meta">
                                    <span class="wireless-device-online-dot"></span>
                                    <strong>${escapeHtml(p.avatar || "🎯")} ${escapeHtml(p.name)}</strong>
                                    ${tName ? `<span class="qg-team-mini-tag">${escapeHtml(tName)}</span>` : ""}
                                    ${isSpecial ? `<span class="bs-vip-tag">${isMgk ? "🎭 الممثّل" : "👑 حكم"}</span>` : ""}
                                  </div>
                                  <div class="bs-row-btns">
                                    <button type="button" class="btn ${isSpecial ? "btn-amber" : "btn-gold-outline"} btn-xxs" data-qg-host-act="${isMgk ? "set-actor" : "set-judge"}" data-qg-kind="${kind}" data-uid="${escapeHtml(p.uid)}">
                                      ${isMgk ? (isSpecial ? "✓ الممثّل" : "🎭 تعيين كممثّل") : isSpecial ? "✓ حكم" : "👑 تعيين كحكم"}
                                    </button>
                                    <button type="button" class="btn btn-danger-outline btn-xxs" data-qg-host-act="kick" data-qg-kind="${kind}" data-uid="${escapeHtml(p.uid)}">🚫 طرد</button>
                                  </div>
                                </div>
                              `;
                            })
                            .join("")
                    }
                  </div>
                </div>
              </div>
            `
        }
      </div>
    `;
  }

  function renderQuickMidgameQrBar(kind, qr, barEl) {
    if (!barEl) return;
    if (!qr.qrDrawerVisible || !qr.active) {
      barEl.hidden = true;
      barEl.innerHTML = "";
      return;
    }
    const qrSvg =
      qr.playerUrl && window.SeenJeemQR
        ? window.SeenJeemQR.toSVG(qr.playerUrl, { size: 126, margin: 2, ariaLabel: `رمز انضمام غرفة ${qr.roomCode}` })
        : "";
    const count = Object.keys(qr.playersMap || {}).length;
    barEl.hidden = false;
    barEl.innerHTML = `
      <div class="qg-midgame-qr-card">
        <div class="qg-midgame-qr-svg">${qrSvg}</div>
        <div class="qg-midgame-qr-info">
          <div class="qg-midgame-qr-title">📱 امسح الرمز بهاتفك للانضمام فوراً</div>
          <div class="qg-midgame-qr-code">رمز الغرفة: <strong>${escapeHtml(qr.roomCode)}</strong> • المنضمّون: <strong>${count}</strong></div>
          <div class="qg-midgame-qr-actions">
            <button type="button" class="btn btn-secondary btn-xxs" data-qg-host-act="copy" data-qg-kind="${kind}">📋 نسخ الرابط</button>
            <a href="${escapeHtml(qr.playerUrl)}" target="_blank" rel="noopener" class="btn btn-gold-outline btn-xxs">↗️ فتح شاشة لاعب</a>
            <button type="button" class="btn btn-ghost btn-xxs" data-qg-host-act="hide-drawer" data-qg-kind="${kind}">🙈 إخفاء</button>
          </div>
        </div>
      </div>
    `;
  }

  function renderBlitzQuickUI() {
    const lobbyEl = document.getElementById("blitz-qr-lobby-box");
    const barEl = document.getElementById("blitz-midgame-qr-bar");
    const btnQr = document.getElementById("btn-blitz-toggle-qr");
    const btnFull = document.getElementById("btn-blitz-full-display");
    const btnExit = document.getElementById("btn-blitz-exit-full-display");
    if (lobbyEl) lobbyEl.innerHTML = renderQuickRoomLobbyHTML("blitz", state.blitzQuick, getBlitzPreviewTeams());
    renderQuickMidgameQrBar("blitz", state.blitzQuick, barEl);
    if (btnQr) {
      btnQr.innerHTML = state.blitzQuick.qrDrawerVisible
        ? `${uiIcon("eye-off")}<span>إخفاء رمز QR</span>`
        : `${uiIcon("smartphone")}<span>إظهار رمز QR</span>`;
    }
    if (btnFull) {
      btnFull.innerHTML = state.blitzQuick.fullDisplay
        ? `${uiIcon("x")}<span>إنهاء العرض الكامل</span>`
        : `${uiIcon("tv")}<span>وضع العرض الكامل</span>`;
    }
    if (btnExit) btnExit.hidden = !state.blitzQuick.fullDisplay;
    if (dom.blitzModal) dom.blitzModal.classList.toggle("is-full-display-mode", Boolean(state.blitzQuick.fullDisplay));
  }

  function renderCsoloQuickUI() {
    const lobbyEl = document.getElementById("csolo-qr-lobby-box");
    const barEl = document.getElementById("csolo-midgame-qr-bar");
    const btnQr = document.getElementById("btn-csolo-toggle-qr");
    const btnFull = document.getElementById("btn-csolo-full-display");
    const btnExit = document.getElementById("btn-csolo-exit-full-display");
    if (lobbyEl) lobbyEl.innerHTML = renderQuickRoomLobbyHTML("mgk", state.csoloQuick, getCsoloPreviewTeams());
    renderQuickMidgameQrBar("mgk", state.csoloQuick, barEl);
    if (btnQr) {
      btnQr.innerHTML = state.csoloQuick.qrDrawerVisible
        ? `${uiIcon("eye-off")}<span>إخفاء رمز QR</span>`
        : `${uiIcon("smartphone")}<span>إظهار رمز QR</span>`;
    }
    if (btnFull) {
      btnFull.innerHTML = state.csoloQuick.fullDisplay
        ? `${uiIcon("x")}<span>إنهاء العرض الكامل</span>`
        : `${uiIcon("tv")}<span>وضع العرض الكامل</span>`;
    }
    if (btnExit) btnExit.hidden = !state.csoloQuick.fullDisplay;
    if (dom.charadesSoloModal) dom.charadesSoloModal.classList.toggle("is-full-display-mode", Boolean(state.csoloQuick.fullDisplay));
  }

  function buildBlitzQuickPublicState() {
    const s = state.blitz;
    const qr = state.blitzQuick;
    const teams = getBlitzPreviewTeams();
    if (!s) {
      return { gameType: "blitz", phase: "setup", teams, judgeUid: qr.judgeUid || "" };
    }
    const activeTeam = s.teams[s.activeTeamIdx] || s.teams[0];
    const currentRound = s.currentRoundForTeam || Math.floor(s.currentTurnNumber / Math.max(1, s.teams.length)) + 1;
    const winPayload = s.phase === "finished" ? buildSideModeWinnerPayload(s.teams, "⚡ نهاية جولة البرق السريعة!") : null;

    return {
      gameType: "blitz",
      phase: s.answerRevealed && s.phase === "playing" ? "revealed" : s.phase,
      roundNumber: currentRound,
      totalRounds: s.roundsPerTeam,
      roundId: qr.buzzer.roundId || `bl_${s.currentTurnNumber}_${s.deckCursor}`,
      category: s.currentQuestion ? s.currentQuestion.categoryName : "",
      categoryIcon: s.currentQuestion ? s.currentQuestion.categoryIcon || "⚡" : "⚡",
      questionText: s.phase === "playing" && s.currentQuestion ? s.currentQuestion.question : null,
      teams: s.teams,
      activeTeamIdx: s.activeTeamIdx,
      activeTeamName: activeTeam ? activeTeam.name : "",
      judgeUid: qr.judgeUid || "",
      streak: s.currentStreak || 0,
      timer: {
        status: s.timerRunning ? "running" : s.phase === "playing" ? "paused" : "idle",
        endAtMs: s.timerRunning ? s.timerEndAtMs || null : null,
        remainingMs: Math.max(0, Number(s.timerRemaining) || 0) * 1000,
        durationSec: s.durationSeconds || 60
      },
      buzzerState: { ...qr.buzzer },
      revealedAnswer: s.answerRevealed && s.currentQuestion ? s.currentQuestion.answer : null,
      pastItems:
        s.phase === "turn-summary"
          ? s.turnLog.map((item) => ({ label: item.question, answer: item.answer, outcome: item.outcome }))
          : [],
      winnerTitle: winPayload ? winPayload.title : null
    };
  }

  function syncBlitzQuickRoom() {
    const sync = window.SeenJeemQuickGamesSync;
    const qr = state.blitzQuick;
    if (!qr.active || !sync || sync.gameType !== "blitz") return;
    sync.publishPublicState(buildBlitzQuickPublicState());
    const s = state.blitz;
    if (qr.judgeUid && s && s.phase === "playing" && s.currentQuestion) {
      sync.setPrivateJudgePayload(qr.judgeUid, {
        roundId: qr.buzzer.roundId || `bl_${s.deckCursor}`,
        question: s.currentQuestion.question,
        answer: s.currentQuestion.answer,
        explanation: s.currentQuestion.explanation || "",
        category: s.currentQuestion.categoryName,
        points: 100
      });
    } else {
      sync.setPrivateJudgePayload(null, null);
    }
  }

  function openBlitzQuickBuzzer() {
    const qr = state.blitzQuick;
    const roundId = `bl_${Date.now().toString(36)}`;
    qr.buzzer = {
      status: "open",
      roundId,
      winnerUid: null,
      winnerName: "",
      winnerAvatar: "",
      winnerTeamId: "",
      winnerTeamName: ""
    };
    if (qr.active && window.SeenJeemQuickGamesSync && window.SeenJeemQuickGamesSync.gameType === "blitz") {
      window.SeenJeemQuickGamesSync.clearBuzzes();
    }
  }

  function handleBlitzQuickBuzzes(buzzMap) {
    const qr = state.blitzQuick;
    const s = state.blitz;
    if (!qr.active || !s || s.phase !== "playing" || qr.buzzer.status !== "open") return;
    const entries = Object.values(buzzMap || {}).filter(
      (b) => b && b.uid && (!qr.buzzer.roundId || !b.roundId || b.roundId === qr.buzzer.roundId) && b.uid !== qr.judgeUid
    );
    if (entries.length === 0) return;
    entries.sort((a, b) => (Number(a.ts) || 0) - (Number(b.ts) || 0));
    const winner = entries[0];
    const team = s.teams.find((t) => t.id === winner.teamId);
    qr.buzzer = {
      status: "buzzed",
      roundId: qr.buzzer.roundId,
      winnerUid: winner.uid,
      winnerName: winner.name || "لاعب",
      winnerAvatar: winner.avatar || "🎯",
      winnerTeamId: winner.teamId || "",
      winnerTeamName: team ? team.name : ""
    };
    if (window.SeenJeemAudio && typeof window.SeenJeemAudio.playBuzz === "function") {
      window.SeenJeemAudio.playBuzz();
    }
    showToast(`🔔 ${winner.avatar || "🎯"} ${winner.name} ضغط جرس السرعة أولاً!`, "success");
    renderBlitzView();
    syncBlitzQuickRoom();
  }

  function handleBlitzQuickCommand(cmd) {
    const qr = state.blitzQuick;
    if (!cmd || !qr.active || !qr.judgeUid || cmd.uid !== qr.judgeUid) return;
    switch (cmd.type) {
      case "BEGIN_TURN":
        if (state.blitz && state.blitz.phase === "ready") beginBlitzTurn();
        break;
      case "TOGGLE_TIMER":
        toggleBlitzPause();
        break;
      case "JUDGE_CORRECT":
        handleBlitzJudge("correct");
        break;
      case "JUDGE_WRONG":
        handleBlitzJudge("wrong");
        break;
      case "JUDGE_SKIP":
        handleBlitzJudge("skip");
        break;
      case "REVEAL_ANSWER":
        if (state.blitz && state.blitz.phase === "playing") {
          state.blitz.answerRevealed = true;
          renderBlitzView();
          syncBlitzQuickRoom();
        }
        break;
      case "NEXT_TURN":
        if (state.blitz && state.blitz.phase === "turn-summary") advanceBlitzTurn();
        break;
      default:
        break;
    }
  }

  async function createBlitzQuickRoom() {
    const sync = window.SeenJeemQuickGamesSync;
    const qr = state.blitzQuick;
    if (!sync) return;
    if (!sync.isConfigured()) {
      qr.feedbackKind = "warning";
      qr.feedback = "⚠️ خدمة اللعب عبر الهواتف غير متاحة حالياً — يمكنك بدء اللعب مباشرة بدون هواتف.";
      renderBlitzQuickUI();
      return;
    }
    qr.feedbackKind = "info";
    qr.feedback = "⏳ جاري إنشاء غرفة البرق السريع وتوليد رمز QR...";
    renderBlitzQuickUI();
    try {
      const info = await sync.createRoom({
        gameType: "blitz",
        initialPublicState: buildBlitzQuickPublicState(),
        onPlayers: (map) => {
          qr.playersMap = map && typeof map === "object" ? map : {};
          if (qr.judgeUid && !qr.playersMap[qr.judgeUid]) {
            qr.judgeUid = null;
            sync.setJudgeUid(null);
          }
          renderBlitzQuickUI();
          if (state.blitz) renderBlitzView();
        },
        onBuzzes: (buzzMap) => handleBlitzQuickBuzzes(buzzMap),
        onCommand: (cmd) => handleBlitzQuickCommand(cmd),
        onConnectionState: (isConn) => {
          qr.connected = isConn;
          renderBlitzQuickUI();
        }
      });
      qr.active = true;
      qr.connected = true;
      qr.roomCode = info.roomCode;
      qr.playerUrl = info.playerUrl;
      qr.joinLocked = false;
      qr.feedbackKind = "success";
      qr.feedback = `✅ غرفة البرق السريع جاهزة (${info.roomCode}) — امسح الرمز بهاتفك للانضمام!`;
      syncBlitzQuickRoom();
      renderBlitzQuickUI();
    } catch (err) {
      qr.feedbackKind = "warning";
      const msg = window.AlMaidanFriendlyError
        ? window.AlMaidanFriendlyError(err, "تعذّر إنشاء الغرفة حالياً، يرجى المحاولة مرة أخرى.")
        : "تعذّر إنشاء الغرفة حالياً، يرجى المحاولة مرة أخرى.";
      qr.feedback = `⚠️ ${msg}`;
      renderBlitzQuickUI();
    }
  }

  async function closeBlitzQuickRoom(silent = false) {
    const sync = window.SeenJeemQuickGamesSync;
    if (state.blitzQuick.active && sync && sync.gameType === "blitz") {
      await sync.closeRoom();
    }
    state.blitzQuick = createEmptyQuickRoomState();
    if (!silent) {
      renderBlitzQuickUI();
      if (state.blitz) renderBlitzView();
      showToast("🔴 تم إغلاق غرفة البرق السريع", "info");
    }
  }

  function buildCsoloQuickPublicState() {
    const s = state.charadesSolo;
    const qr = state.csoloQuick;
    const teams = getCsoloPreviewTeams();
    const actor = qr.activeActorUid && qr.playersMap[qr.activeActorUid] ? qr.playersMap[qr.activeActorUid] : null;
    const nextActor = qr.nextActorUid && qr.playersMap[qr.nextActorUid] ? qr.playersMap[qr.nextActorUid] : null;

    if (!s) {
      return {
        gameType: "mgk",
        phase: "setup",
        teams,
        activeActorUid: qr.activeActorUid || "",
        activeActorName: actor ? actor.name : "",
        activeActorAvatar: actor ? actor.avatar || "🎭" : "🎭",
        nextActorUid: qr.nextActorUid || "",
        nextActorName: nextActor ? nextActor.name : ""
      };
    }

    const activeTeam = s.teams[s.activeTeamIdx] || s.teams[0];
    const currentRound = s.currentRoundForTeam || Math.floor(s.currentTurnNumber / Math.max(1, s.teams.length)) + 1;
    const card = s.currentCard;
    const hdr = card && card.header ? card.header : null;
    const winPayload = s.phase === "finished" ? buildSideModeWinnerPayload(s.teams, "🎭 نهاية تحدي «من غير كلام»!") : null;

    // منع تسريب صارم: لا تُمرّر الكلمة السرية أو فكرة التمثيل في publicState مطلقاً!
    return {
      gameType: "mgk",
      phase: s.phase,
      roundNumber: currentRound,
      totalRounds: s.roundsPerTeam,
      category: s.phase === "playing" && card ? (hdr && hdr.topic) || card.categoryName : "",
      wordCountLabel: s.phase === "playing" && hdr ? `🔢 عدد الكلمات: ${hdr.wordCount || hdr.wordCountLabel || ""}` : "",
      hintText: s.phase === "playing" && card && s.hintRevealedForCurrent && card.hint ? card.hint : null,
      teams: s.teams,
      activeTeamIdx: s.activeTeamIdx,
      activeTeamName: activeTeam ? activeTeam.name : "",
      activeActorUid: qr.activeActorUid || "",
      activeActorName: actor ? actor.name : activeTeam ? activeTeam.name : "",
      activeActorAvatar: actor ? actor.avatar || "🎭" : "🎭",
      nextActorUid: qr.nextActorUid || "",
      nextActorName: nextActor ? nextActor.name : "",
      skipsRemaining: s.skipLimit === 0 ? null : Math.max(0, s.skipLimit - s.skipsUsedThisTurn),
      timer: {
        status: s.timerRunning ? "running" : s.phase === "playing" ? "paused" : "idle",
        endAtMs: s.timerRunning ? s.timerEndAtMs || null : null,
        remainingMs: Math.max(0, Number(s.timerRemaining) || 0) * 1000,
        durationSec: s.durationSeconds || 90
      },
      // قائمة الكلمات السابقة المنتهية فقط (وليس الكلمة الحالية أبداً)
      pastItems: Array.isArray(s.turnLog)
        ? s.turnLog.map((item) => ({ label: item.topic || item.categoryName || "", answer: item.answer || item.word || "", outcome: item.outcome }))
        : [],
      winnerTitle: winPayload ? winPayload.title : null
    };
  }

  function syncCsoloQuickRoom() {
    const sync = window.SeenJeemQuickGamesSync;
    const qr = state.csoloQuick;
    if (!qr.active || !sync || sync.gameType !== "mgk") return;

    // تعيين أول لاعب منضم كممثّل افتراضياً إذا لم يُحدّد ممثّل بعد
    const connectedPlayers = Object.values(qr.playersMap || {}).filter((p) => p && p.uid && p.name);
    if (!qr.activeActorUid && connectedPlayers.length > 0) {
      qr.activeActorUid = connectedPlayers[0].uid;
      sync.setActiveActorUid(qr.activeActorUid);
    }

    sync.publishPublicState(buildCsoloQuickPublicState());

    const s = state.charadesSolo;
    const card = s && s.phase === "playing" ? s.currentCard : null;
    if (qr.activeActorUid && card) {
      const hdr = card.header || {};
      sync.setPrivateActorPayload(qr.activeActorUid, {
        roundId: `mgk_${s.currentTurnNumber}_${s.deckCursor}`,
        word: card.answer,
        category: hdr.topic || card.categoryName,
        wordCount: hdr.wordCount || hdr.wordCountLabel || "",
        points: Number(card.points) || 100,
        hints: card.hint || "",
        explanation: card.explanation || ""
      });
    } else {
      sync.setPrivateActorPayload(null, null);
    }
  }

  function handleCsoloQuickCommand(cmd) {
    const qr = state.csoloQuick;
    if (!cmd || !qr.active) return;
    if (cmd.type === "CLAIM_NEXT_ACTOR" && cmd.uid && qr.playersMap[cmd.uid]) {
      qr.nextActorUid = cmd.uid;
      const pName = qr.playersMap[cmd.uid].name || "لاعب";
      if (!state.charadesSolo || state.charadesSolo.phase === "setup" || state.charadesSolo.phase === "ready") {
        qr.activeActorUid = cmd.uid;
        if (window.SeenJeemQuickGamesSync) window.SeenJeemQuickGamesSync.setActiveActorUid(cmd.uid);
        showToast(`🎭 تم تعيين «${pName}» كممثّل للدور الحالي!`, "success");
      } else {
        showToast(`🎭 تم تسجيل «${pName}» كممثّل للدور القادم!`, "info");
      }
      renderCsoloQuickUI();
      if (state.charadesSolo) renderCsoloView();
      syncCsoloQuickRoom();
      return;
    }

    if (!qr.activeActorUid || cmd.uid !== qr.activeActorUid) return;
    switch (cmd.type) {
      case "BEGIN_TURN":
        if (state.charadesSolo && state.charadesSolo.phase === "ready") beginCsoloTurn();
        break;
      case "TOGGLE_TIMER":
        toggleCsoloPause();
        break;
      case "MGK_GUESSED":
        handleCsoloGuessed();
        break;
      case "MGK_SKIP":
        handleCsoloSkip();
        break;
      case "NEXT_TURN":
        if (state.charadesSolo && state.charadesSolo.phase === "turn-summary") advanceCsoloTurn();
        break;
      default:
        break;
    }
  }

  async function createCsoloQuickRoom() {
    const sync = window.SeenJeemQuickGamesSync;
    const qr = state.csoloQuick;
    if (!sync) return;
    if (!sync.isConfigured()) {
      qr.feedbackKind = "warning";
      qr.feedback = "⚠️ خدمة اللعب عبر الهواتف غير متاحة حالياً — يمكنك بدء اللعب مباشرة بدون هواتف.";
      renderCsoloQuickUI();
      return;
    }
    qr.feedbackKind = "info";
    qr.feedback = "⏳ جاري إنشاء غرفة «من غير كلام» وتوليد رمز QR...";
    renderCsoloQuickUI();
    try {
      const info = await sync.createRoom({
        gameType: "mgk",
        initialPublicState: buildCsoloQuickPublicState(),
        onPlayers: (map) => {
          qr.playersMap = map && typeof map === "object" ? map : {};
          const list = Object.values(qr.playersMap).filter((p) => p && p.uid && p.name);
          if (qr.activeActorUid && !qr.playersMap[qr.activeActorUid]) {
            qr.activeActorUid = list[0] ? list[0].uid : null;
            sync.setActiveActorUid(qr.activeActorUid);
          } else if (!qr.activeActorUid && list[0]) {
            qr.activeActorUid = list[0].uid;
            sync.setActiveActorUid(qr.activeActorUid);
          }
          renderCsoloQuickUI();
          if (state.charadesSolo) renderCsoloView();
          syncCsoloQuickRoom();
        },
        onCommand: (cmd) => handleCsoloQuickCommand(cmd),
        onConnectionState: (isConn) => {
          qr.connected = isConn;
          renderCsoloQuickUI();
        }
      });
      qr.active = true;
      qr.connected = true;
      qr.roomCode = info.roomCode;
      qr.playerUrl = info.playerUrl;
      qr.joinLocked = false;
      qr.feedbackKind = "success";
      qr.feedback = `✅ غرفة «من غير كلام» جاهزة (${info.roomCode}) — ستصل الكلمة السرية لهاتف الممثّل فقط!`;
      syncCsoloQuickRoom();
      renderCsoloQuickUI();
    } catch (err) {
      qr.feedbackKind = "warning";
      const msg = window.AlMaidanFriendlyError
        ? window.AlMaidanFriendlyError(err, "تعذّر إنشاء الغرفة حالياً، يرجى المحاولة مرة أخرى.")
        : "تعذّر إنشاء الغرفة حالياً، يرجى المحاولة مرة أخرى.";
      qr.feedback = `⚠️ ${msg}`;
      renderCsoloQuickUI();
    }
  }

  async function closeCsoloQuickRoom(silent = false) {
    const sync = window.SeenJeemQuickGamesSync;
    if (state.csoloQuick.active && sync && sync.gameType === "mgk") {
      await sync.closeRoom();
    }
    state.csoloQuick = createEmptyQuickRoomState();
    if (!silent) {
      renderCsoloQuickUI();
      if (state.charadesSolo) renderCsoloView();
      showToast("🔴 تم إغلاق غرفة «من غير كلام»", "info");
    }
  }

  async function handleQuickHostBoxClick(e) {
    const btn = e.target && e.target.closest ? e.target.closest("button[data-qg-host-act]") : null;
    if (!btn) return;
    const act = btn.dataset.qgHostAct;
    const kind = btn.dataset.qgKind;
    const isMgk = kind === "mgk";
    const qr = isMgk ? state.csoloQuick : state.blitzQuick;
    const sync = window.SeenJeemQuickGamesSync;

    if (act === "create") {
      if (isMgk) await createCsoloQuickRoom();
      else await createBlitzQuickRoom();
    } else if (act === "close") {
      if (isMgk) await closeCsoloQuickRoom(false);
      else await closeBlitzQuickRoom(false);
    } else if (act === "copy") {
      if (qr.playerUrl && navigator.clipboard) {
        navigator.clipboard.writeText(qr.playerUrl).then(() => showToast("📋 تم نسخ رابط الانضمام للهواتف", "success"));
      }
    } else if (act === "lock" && qr.active && sync) {
      qr.joinLocked = !qr.joinLocked;
      await sync.setJoinLocked(qr.joinLocked);
      if (isMgk) renderCsoloQuickUI();
      else renderBlitzQuickUI();
    } else if (act === "set-judge" && !isMgk && qr.active && sync) {
      const targetUid = btn.dataset.uid || null;
      qr.judgeUid = qr.judgeUid === targetUid ? null : targetUid;
      await sync.setJudgeUid(qr.judgeUid);
      renderBlitzQuickUI();
      if (state.blitz) renderBlitzView();
      syncBlitzQuickRoom();
    } else if (act === "set-actor" && isMgk && qr.active && sync) {
      const targetUid = btn.dataset.uid || null;
      qr.activeActorUid = targetUid;
      await sync.setActiveActorUid(qr.activeActorUid);
      renderCsoloQuickUI();
      if (state.charadesSolo) renderCsoloView();
      syncCsoloQuickRoom();
    } else if (act === "kick" && qr.active && sync) {
      const targetUid = btn.dataset.uid || "";
      if (!targetUid) return;
      await sync.kickPlayer(targetUid);
      delete qr.playersMap[targetUid];
      if (!isMgk && qr.judgeUid === targetUid) {
        qr.judgeUid = null;
        await sync.setJudgeUid(null);
      }
      if (isMgk && qr.activeActorUid === targetUid) {
        qr.activeActorUid = null;
        await sync.setActiveActorUid(null);
      }
      if (isMgk) {
        renderCsoloQuickUI();
        syncCsoloQuickRoom();
      } else {
        renderBlitzQuickUI();
        syncBlitzQuickRoom();
      }
    } else if (act === "hide-drawer") {
      qr.qrDrawerVisible = false;
      if (isMgk) renderCsoloQuickUI();
      else renderBlitzQuickUI();
    }
  }

  function openBlitzModal() {
    if (!blitzEngine || !dom.blitzModal) return;
    ensureFullBankLoaded();
    stopBlitzTimer();
    state.blitz = null;
    state.blitzLastFeedback = null;
    state.blitzQuick.fullDisplay = false;
    state.blitzQuick.qrDrawerVisible = false;
    renderBlitzSetupUI();
    renderBlitzQuickUI();
    showOnlyBlitzSubView("setup");
    openModal(dom.blitzModal);
    if (wakeLock && state.setupSettings.wakeLockEnabled) wakeLock.syncForContext(true);
  }

  function persistBlitzSession() {
    if (!blitzEngine) return;
    if (state.blitz && state.blitz.phase !== "finished" && state.blitz.phase !== "setup") {
      if (typeof blitzEngine.saveSession === "function") {
        blitzEngine.saveSession(state.blitz);
      }
    } else if (state.blitz && state.blitz.phase === "finished") {
      if (typeof blitzEngine.clearSession === "function") {
        blitzEngine.clearSession();
      }
    }
  }

  function resumeBlitzSession(savedState) {
    if (!blitzEngine || !dom.blitzModal || !savedState || !Array.isArray(savedState.teams)) return;
    ensureFullBankLoaded();
    stopBlitzTimer();
    state.blitzLastFeedback = null;
    state.blitzQuick.fullDisplay = false;
    state.blitzQuick.qrDrawerVisible = false;
    state.blitz = {
      ...savedState,
      timerRunning: false,
      timerStatus: savedState.phase === "playing" ? "paused" : "idle",
      timerEndAtMs: null
    };
    renderBlitzQuickUI();
    renderBlitzView();
    openModal(dom.blitzModal);
    if (state.blitz.phase === "playing") {
      state.blitzTimerInterval = setInterval(() => {
        if (!state.blitz || state.blitz.phase !== "playing" || !state.blitz.timerRunning) return;
        state.blitz.timerRemaining = Math.max(0, state.blitz.timerRemaining - 1);
        if (state.blitz.timerRemaining > 0 && state.blitz.timerRemaining <= 10 && window.SeenJeemAudio) {
          window.SeenJeemAudio.playCharadesUrgentTick(state.blitz.timerRemaining);
        }
        renderBlitzTimerUI();
        if (state.blitz.timerRemaining === 0) {
          if (window.SeenJeemAudio) window.SeenJeemAudio.playTimeUp();
          finishBlitzTurn();
        } else {
          broadcastLiveDisplayState({ skipWireless: true });
        }
      }, 1000);
    }
    if (wakeLock && state.setupSettings.wakeLockEnabled) wakeLock.syncForContext(true);
    broadcastLiveDisplayState();
    showToast("▶️ تمت متابعة «جولة البرق» من حيث توقفت!", "success");
  }

  function closeBlitzModal() {
    stopBlitzTimer();
    state.blitz = null;
    state.blitzLastFeedback = null;
    if (blitzEngine && typeof blitzEngine.clearSession === "function") {
      blitzEngine.clearSession();
    }
    closeBlitzQuickRoom(true);
    if (dom.blitzModal) dom.blitzModal.classList.remove("is-full-display-mode");
    const exitBtn = document.getElementById("btn-blitz-exit-full-display");
    if (exitBtn) exitBtn.hidden = true;
    closeModal(dom.blitzModal);
    broadcastLiveDisplayState();
    syncWakeLockForCurrentScreen();
  }

  function showOnlyBlitzSubView(viewName) {
    if (dom.blitzSetupView) dom.blitzSetupView.hidden = viewName !== "setup";
    if (dom.blitzReadyView) dom.blitzReadyView.hidden = viewName !== "ready";
    if (dom.blitzPlayView) dom.blitzPlayView.hidden = viewName !== "playing";
    if (dom.blitzSummaryView) dom.blitzSummaryView.hidden = viewName !== "turn-summary";
    if (dom.blitzFinishView) dom.blitzFinishView.hidden = viewName !== "finished";
  }

  function startBlitzSession(options = {}) {
    if (!blitzEngine) return;
    if (options && options.offlineOnly && state.blitzQuick.active) {
      closeBlitzQuickRoom(true);
    }
    const cfg = state.blitzConfig;
    const groupId = dom.blitzSourceGroup ? dom.blitzSourceGroup.value : "all";
    cfg.groupId = groupId;
    const teamNames = getSideTeamNames(dom.blitzTeamNamesInputs, cfg.teamCount, true);

    const deck = blitzEngine.buildDeck({
      allCategories: state.allCategories,
      sourceMode: groupId === "all" ? "all" : "group",
      selectedGroup: groupId,
      resolveGroupFn: resolveCategoryGroup,
      historyStore,
      flaggedStore
    });
    if (!deck || deck.length === 0) {
      showToast("⚠️ لا توجد أسئلة نصية عادية متاحة في هذا التصنيف!", "warning");
      return;
    }

    state.blitz = blitzEngine.createSession({
      matchId: archiveStore ? archiveStore.generateMatchId("blitz") : `blitz_${Date.now()}`,
      teamNames,
      durationSeconds: cfg.durationSeconds,
      roundsPerTeam: cfg.roundsPerTeam,
      deck
    });
    state.blitz.answerRevealed = false;
    state.blitzLastFeedback = null;
    state.blitzQuick.qrDrawerVisible = false;
    if (typeof window.trackEvent === "function") {
      window.trackEvent("game_start", {
        game_name: "جولة البرق",
        players_count: teamNames.length
      });
    }
    renderBlitzQuickUI();
    renderBlitzView();
    persistBlitzSession();
    syncBlitzQuickRoom();
    broadcastLiveDisplayState();
  }

  function renderBlitzView() {
    const s = state.blitz;
    if (!s) {
      showOnlyBlitzSubView("setup");
      return;
    }
    showOnlyBlitzSubView(s.phase);
    const activeTeam = s.teams[s.activeTeamIdx] || s.teams[0];
    const currentRound = s.currentRoundForTeam || Math.floor(s.currentTurnNumber / s.teams.length) + 1;

    if (s.phase === "ready") {
      if (dom.blitzReadyBadge) {
        dom.blitzReadyBadge.textContent = `الجولة ${currentRound} من ${s.roundsPerTeam}`;
      }
      if (dom.blitzReadyTeamTitle) {
        dom.blitzReadyTeamTitle.textContent = `استعد: ${activeTeam.name}`;
      }
      if (dom.blitzReadyDesc) {
        dom.blitzReadyDesc.textContent = `أجب على أكبر عدد ممكن من الأسئلة خلال ${s.durationSeconds} ثانية (+100 نقطة لكل إجابة صحيحة)!`;
      }
      if (dom.blitzReadyScoreboard) {
        dom.blitzReadyScoreboard.innerHTML = s.teams
          .map(
            (t, idx) =>
              `<div class="side-mini-score-pill team-${idx + 1}-card"><span>${escapeHtml(t.name)}</span><strong>${t.score}</strong></div>`
          )
          .join("");
      }
    } else if (s.phase === "playing") {
      if (dom.blitzPlayTeamName) dom.blitzPlayTeamName.textContent = activeTeam.name;
      if (dom.blitzPlayTeamScore) dom.blitzPlayTeamScore.textContent = `${activeTeam.score} نقطة`;
      if (dom.blitzStreakPill) {
        if (s.currentStreak >= 2) {
          dom.blitzStreakPill.innerHTML = `${uiIcon("flame")}<span>سلسلة ×${s.currentStreak}</span>`;
          dom.blitzStreakPill.hidden = false;
        } else {
          dom.blitzStreakPill.hidden = true;
        }
      }
      renderBlitzTimerUI();

      // شريط جرس السرعة في البرق السريع
      const bzBanner = document.getElementById("blitz-live-buzzer-banner");
      if (bzBanner) {
        const bz = state.blitzQuick.buzzer;
        if (state.blitzQuick.active && bz && bz.status === "buzzed" && bz.winnerName) {
          bzBanner.hidden = false;
          bzBanner.innerHTML = `<span>${uiIcon("bell")} الأسرع بالجرس: <strong>${escapeHtml(bz.winnerName)}</strong>${bz.winnerTeamName ? ` (${escapeHtml(bz.winnerTeamName)})` : ""}</span>`;
        } else {
          bzBanner.hidden = true;
          bzBanner.innerHTML = "";
        }
      }

      if (s.currentQuestion) {
        if (dom.blitzQCatPill) {
          dom.blitzQCatPill.innerHTML = `${uiIcon("zap")}<span>${escapeHtml(s.currentQuestion.categoryName)}</span>`;
        }
        if (dom.blitzQText) dom.blitzQText.textContent = s.currentQuestion.question;

        // منع تسريب صارم: إخفاء الإجابة وتفريغ DOM عند وضع العرض الكامل أو عند تعيين حكم عبر الهاتف (إلا بعد الكشف)
        const cockpit = document.getElementById("blitz-answer-cockpit");
        const hideAnswer = (state.blitzQuick.fullDisplay || Boolean(state.blitzQuick.judgeUid)) && !s.answerRevealed;
        if (cockpit) cockpit.hidden = hideAnswer;
        if (dom.blitzQAnswer) {
          dom.blitzQAnswer.textContent = hideAnswer ? "" : s.currentQuestion.answer;
        }
      }
    } else if (s.phase === "turn-summary") {
      if (dom.blitzSummaryTitle) {
        dom.blitzSummaryTitle.innerHTML = `${uiIcon("timer")}<span>انتهى دور ${escapeHtml(activeTeam.name)}!</span>`;
      }
      const correctInTurn = s.turnLog.filter((x) => x.outcome === "correct").length;
      const wrongInTurn = s.turnLog.filter((x) => x.outcome === "wrong").length;
      const skippedInTurn = s.turnLog.filter((x) => x.outcome === "skip").length;
      if (dom.blitzSummaryStats) {
        dom.blitzSummaryStats.innerHTML = `
          <span class="analytics-metric-chip">${uiIcon("check-circle")}<span>صح: ${correctInTurn} (+${correctInTurn * 100})</span></span>
          <span class="analytics-metric-chip">${uiIcon("x-circle")}<span>خطأ: ${wrongInTurn}</span></span>
          <span class="analytics-metric-chip">${uiIcon("skip-forward")}<span>تخطي: ${skippedInTurn}</span></span>
          <span class="analytics-metric-chip">${uiIcon("flame")}<span>أفضل سلسلة: ${activeTeam.bestStreak}</span></span>
        `;
      }
      if (dom.blitzSummaryList) {
        dom.blitzSummaryList.innerHTML =
          s.turnLog.length === 0
            ? `<div class="empty-inline-note">لم تُحسم أسئلة في هذا الدور.</div>`
            : s.turnLog
                .map((item) => {
                  const tag =
                    item.outcome === "correct"
                      ? `<span class="ev-tag tag-double">${uiIcon("check-circle")}<span>+100</span></span>`
                      : item.outcome === "wrong"
                        ? `<span class="ev-tag tag-steal">${uiIcon("x-circle")}<span>خطأ</span></span>`
                        : `<span class="ev-tag tag-swap">${uiIcon("skip-forward")}<span>تخطي</span></span>`;
                  return `
                    <div class="side-summary-item">
                      <div class="side-summary-q">${escapeHtml(item.question)}</div>
                      <div class="side-summary-bottom">
                        <span class="side-summary-a">${uiIcon("check-circle")}<span>${escapeHtml(item.answer)}</span></span>
                        ${tag}
                      </div>
                    </div>
                  `;
                })
                .join("");
      }
      if (dom.btnBlitzNextTurn) {
        const isLastTurn = s.currentTurnNumber + 1 >= s.totalTurns;
        dom.btnBlitzNextTurn.innerHTML = isLastTurn
          ? `${uiIcon("trophy")}<span>عرض النتيجة النهائية</span>`
          : `<span>الدور التالي ←</span>`;
      }
    } else if (s.phase === "finished") {
      const winPayload = buildSideModeWinnerPayload(s.teams, "نهاية جولة البرق السريعة!");
      if (dom.blitzFinishTitle) dom.blitzFinishTitle.textContent = winPayload.title;
      if (dom.blitzFinishScores) {
        dom.blitzFinishScores.dataset.teamCount = String(s.teams.length);
        dom.blitzFinishScores.innerHTML = s.teams
          .map((t, idx) => {
            const isLeader = winPayload.leaderIndices.includes(idx);
            return `
              <div class="winner-team-box team-${idx + 1}-box${isLeader ? " is-winner" : ""}">
                ${isLeader ? `<div class="winner-crown">${uiIcon("crown")}<span>الصدارة</span></div>` : ""}
                <div class="winner-team-name">${escapeHtml(t.name)}</div>
                <div class="winner-team-score">${t.score}</div>
                <div class="winner-score-unit">${uiIcon("check-circle")} ${t.correctCount} صح • ${uiIcon("flame")} سلسلة ${t.bestStreak}</div>
              </div>
            `;
          })
          .join("");
      }
    }
  }

  function renderBlitzTimerUI() {
    const s = state.blitz;
    if (!s) return;
    const rem = Math.max(0, Number(s.timerRemaining) || 0);
    const max = Math.max(1, Number(s.durationSeconds) || 60);
    const pct = Math.min(100, (rem / max) * 100);
    const isDanger = s.phase === "playing" && rem > 0 && rem <= 10;
    const isUrgent5s = s.phase === "playing" && s.timerRunning && rem > 0 && rem <= 5;

    if (dom.blitzTimerDisplay) {
      dom.blitzTimerDisplay.textContent = formatTime(rem);
      dom.blitzTimerDisplay.classList.toggle("danger", isDanger);
      dom.blitzTimerDisplay.classList.toggle("timer-urgent-5s", isUrgent5s);
      const wrap = dom.blitzTimerDisplay.closest(".blitz-timer-box, .blitz-timer-card, .timer-section");
      if (wrap) wrap.classList.toggle("timer-urgent-5s", isUrgent5s);
    }
    if (dom.blitzTimerProgress) {
      dom.blitzTimerProgress.style.width = `${pct}%`;
      dom.blitzTimerProgress.classList.toggle("danger", isDanger);
      dom.blitzTimerProgress.classList.toggle("timer-urgent-5s", isUrgent5s);
    }
    if (dom.btnBlitzPause) {
      dom.btnBlitzPause.innerHTML = s.timerRunning
        ? `${uiIcon("pause")}<span>إيقاف</span> <kbd class="kbd-hint">Space</kbd>`
        : `${uiIcon("play")}<span>استئناف</span> <kbd class="kbd-hint">Space</kbd>`;
    }
  }

  function beginBlitzTurn() {
    const s = state.blitz;
    if (!s || !blitzEngine) return;
    s.phase = "playing";
    s.timerRemaining = s.durationSeconds;
    s.timerRunning = true;
    s.timerStatus = "running";
    s.timerEndAtMs = getWirelessServerNowMs() + s.timerRemaining * 1000;
    s.currentStreak = 0;
    s.turnLog = [];
    s.currentQuestion = blitzEngine.drawNextQuestion(s);
    s.answerRevealed = false;
    state.blitzLastFeedback = null;
    openBlitzQuickBuzzer();

    if (!s.currentQuestion) {
      showToast("نفدت الأسئلة المتاحة في الرزمة!", "warning");
      finishBlitzTurn();
      return;
    }

    stopBlitzTimer();
    state.blitzTimerInterval = setInterval(() => {
      if (!state.blitz || state.blitz.phase !== "playing" || !state.blitz.timerRunning) return;
      state.blitz.timerRemaining = Math.max(0, state.blitz.timerRemaining - 1);
      if (state.blitz.timerRemaining > 0 && state.blitz.timerRemaining <= 10 && window.SeenJeemAudio) {
        window.SeenJeemAudio.playCharadesUrgentTick(state.blitz.timerRemaining);
      }
      if (state.blitz.timerRemaining >= 1 && state.blitz.timerRemaining <= 3) {
        triggerHaptic("tick");
      }
      renderBlitzTimerUI();
      if (state.blitz.timerRemaining === 0) {
        if (window.SeenJeemAudio) window.SeenJeemAudio.playTimeUp();
        triggerHaptic("wrong");
        finishBlitzTurn();
      } else {
        broadcastLiveDisplayState({ skipWireless: true });
      }
    }, 1000);

    if (window.SeenJeemAudio) window.SeenJeemAudio.playTileOpen();
    renderBlitzView();
    persistBlitzSession();
    syncBlitzQuickRoom();
    broadcastLiveDisplayState();
  }

  function openBlitzReportModal() {
    const s = state.blitz;
    if (!s || !s.currentQuestion || !window.TaaleelahQuestionReporter) return;
    const q = s.currentQuestion;
    window.TaaleelahQuestionReporter.open({
      gameId: "lightning",
      gameName: "جولة البرق",
      categoryId: q.categoryId || "",
      categoryName: q.categoryName || "جولة البرق",
      questionId: q.id || "",
      points: Number(q.points) || 100,
      questionText: q.question || "",
      sourceMode: "normal",
      questionSnapshot: {
        ...q,
        id: q.id || "",
        categoryId: q.categoryId || "",
        categoryName: q.categoryName || ""
      },
      onPauseTimer: () => {
        if (s.phase === "playing" && s.timerRunning) {
          toggleBlitzPause();
          return true;
        }
        return false;
      },
      onResumeTimer: () => {
        if (state.blitz && state.blitz.phase === "playing" && !state.blitz.timerRunning && state.blitz.timerRemaining > 0) {
          toggleBlitzPause();
        }
      }
    });
  }

  function toggleBlitzPause() {
    const s = state.blitz;
    if (!s || s.phase !== "playing") return;
    s.timerRunning = !s.timerRunning;
    if (s.timerRunning) hideVisibilityResumeBanner(true);
    s.timerStatus = s.timerRunning ? "running" : "paused";
    s.timerEndAtMs = s.timerRunning ? getWirelessServerNowMs() + s.timerRemaining * 1000 : null;
    renderBlitzTimerUI();
    persistBlitzSession();
    syncBlitzQuickRoom();
    broadcastLiveDisplayState();
  }

  function handleBlitzJudge(outcome) {
    const s = state.blitz;
    if (!s || s.phase !== "playing" || !s.currentQuestion || !blitzEngine) return;
    const team = s.teams[s.activeTeamIdx];
    const q = s.currentQuestion;

    s.turnLog.push({
      questionId: q.id,
      question: q.question,
      answer: q.answer,
      categoryName: q.categoryName,
      outcome
    });

    if (outcome === "correct") {
      team.score += 100;
      team.correctCount += 1;
      s.currentStreak += 1;
      if (s.currentStreak > team.bestStreak) team.bestStreak = s.currentStreak;
      historyStore.markQuestionPlayed(q.id, Date.now());
      if (window.SeenJeemAudio && typeof window.SeenJeemAudio.playStreakSuccess === "function") {
        window.SeenJeemAudio.playStreakSuccess(s.currentStreak);
      }
      triggerHaptic("correct");
      s.lastFeedback = { type: "correct", ts: Date.now() };
    } else if (outcome === "wrong") {
      team.wrongCount += 1;
      s.currentStreak = 0;
      historyStore.markQuestionPlayed(q.id, Date.now());
      if (window.SeenJeemAudio) window.SeenJeemAudio.playWrongAnswer();
      triggerHaptic("wrong");
      s.lastFeedback = { type: "wrong", ts: Date.now() };
    } else {
      team.skipCount += 1;
      if (window.SeenJeemAudio) window.SeenJeemAudio.playTick(false);
      s.lastFeedback = { type: "skip", ts: Date.now() };
    }

    s.currentQuestion = blitzEngine.drawNextQuestion(s);
    s.answerRevealed = false;
    if (!s.currentQuestion) {
      finishBlitzTurn();
      return;
    }
    openBlitzQuickBuzzer();

    renderBlitzView();
    persistBlitzSession();
    syncBlitzQuickRoom();
    broadcastLiveDisplayState();
  }

  function finishBlitzTurn() {
    stopBlitzTimer();
    const s = state.blitz;
    if (!s) return;
    s.timerRunning = false;
    s.timerStatus = "finished";
    s.timerEndAtMs = null;
    s.phase = "turn-summary";
    state.blitzQuick.buzzer.status = "locked";
    renderBlitzView();
    persistBlitzSession();
    syncBlitzQuickRoom();
    broadcastLiveDisplayState();
  }

  function advanceBlitzTurn() {
    const s = state.blitz;
    if (!s) return;
    s.currentTurnNumber += 1;
    if (s.currentTurnNumber >= s.totalTurns) {
      s.phase = "finished";
      if (typeof window.trackEvent === "function") {
        window.trackEvent("round_complete", { game_name: "جولة البرق" });
      }
      recordBlitzToArchive();
      persistBlitzSession();
      if (
        state.activeTournamentMatch &&
        window.SeenJeemTournament &&
        typeof window.SeenJeemTournament.recordMatchResult === "function"
      ) {
        const sA = s.teams[0] ? Number(s.teams[0].score) || 0 : 0;
        const sB = s.teams[1] ? Number(s.teams[1].score) || 0 : 0;
        window.SeenJeemTournament.recordMatchResult(state.activeTournamentMatch.matchId, { scoreA: sA, scoreB: sB });
        if (dom.btnBlitzReturnTournament) dom.btnBlitzReturnTournament.hidden = false;
      } else if (dom.btnBlitzReturnTournament) {
        dom.btnBlitzReturnTournament.hidden = true;
      }
      renderBlitzView();
      syncBlitzQuickRoom();
      broadcastLiveDisplayState();
      if (window.SeenJeemAudio) window.SeenJeemAudio.playVictory();
      startVictoryConfetti("default");
    } else {
      s.activeTeamIdx = s.currentTurnNumber % s.teams.length;
      s.currentRoundForTeam = Math.floor(s.currentTurnNumber / s.teams.length) + 1;
      s.phase = "ready";
      s.timerRemaining = s.durationSeconds;
      s.currentStreak = 0;
      s.turnLog = [];
      s.answerRevealed = false;
      renderBlitzView();
      persistBlitzSession();
      syncBlitzQuickRoom();
      broadcastLiveDisplayState();
    }
  }

  function recordBlitzToArchive() {
    const s = state.blitz;
    if (!archiveStore || !s) return;
    const totalAnswered = s.teams.reduce((sum, t) => sum + t.correctCount + t.wrongCount, 0);
    const maxScore = s.teams.reduce((m, t) => Math.max(m, t.score), -Infinity);
    const leaders = s.teams.filter((t) => t.score === maxScore);
    const isDraw = s.teams.length > 1 && leaders.length > 1;
    const winnerNames = leaders.map((t) => t.name);

    archiveStore.recordCompletedMatch({
      matchId: s.matchId,
      profileId: historyStore.getActiveProfileId(),
      mode: "blitz",
      playedAt: Date.now(),
      teams: s.teams.map((t) => {
        const attempts = t.correctCount + t.wrongCount;
        return {
          name: t.name,
          score: t.score,
          accuracy: attempts > 0 ? Math.round((t.correctCount / attempts) * 100) : 0,
          stealsCount: 0
        };
      }),
      winnerNames,
      isDraw,
      totalQuestions: totalAnswered,
      highestSingleHit: 100,
      topCategory: "⚡ جولة البرق"
    });
  }

  function openBlitzResultCard() {
    const s = state.blitz;
    if (!s) return;
    const totalQ = s.teams.reduce((sum, t) => sum + t.correctCount + t.wrongCount, 0);
    const totalCorrect = s.teams.reduce((sum, t) => sum + t.correctCount, 0);
    openResultCardModal({
      teams: s.teams.map((t, i) => ({ id: `team-${i}`, name: t.name, score: t.score })),
      analytics: {
        totalQuestions: totalQ,
        overallAccuracy: totalQ > 0 ? Math.round((totalCorrect / totalQ) * 100) : 0,
        totalSteals: 0,
        totalDoubleWins: 0,
        teamStats: s.teams.map((t) => ({
          name: t.name,
          correct: t.correctCount,
          accuracy:
            t.correctCount + t.wrongCount > 0
              ? Math.round((t.correctCount / (t.correctCount + t.wrongCount)) * 100)
              : 0
        }))
      },
      matchEvents: [],
      profileName: `${historyStore.getActiveProfile().name} • ⚡ جولة البرق`,
      theme: state.theme,
      timestamp: Date.now()
    });
  }

  // --- 2) طور «من غير كلام» المستقل (Standalone Charades Mode) ---
  function stopCsoloTimer() {
    if (state.csoloTimerInterval) {
      clearInterval(state.csoloTimerInterval);
      state.csoloTimerInterval = null;
    }
  }

  function renderCsoloSetupUI() {
    const cfg = state.csoloConfig;
    if (dom.csoloTeamCountPills) {
      dom.csoloTeamCountPills.querySelectorAll("[data-csolo-teams]").forEach((btn) => {
        btn.classList.toggle("active", Number(btn.dataset.csoloTeams) === cfg.teamCount);
      });
    }
    renderSideTeamInputs(dom.csoloTeamNamesInputs, cfg.teamCount, "اسم الفريق", false);

    if (dom.csoloDurationPills) {
      dom.csoloDurationPills.querySelectorAll("[data-csolo-dur]").forEach((btn) => {
        btn.classList.toggle("active", Number(btn.dataset.csoloDur) === cfg.durationSeconds);
      });
    }
    if (dom.csoloRoundsPills) {
      dom.csoloRoundsPills.querySelectorAll("[data-csolo-rounds]").forEach((btn) => {
        btn.classList.toggle("active", Number(btn.dataset.csoloRounds) === cfg.roundsPerTeam);
      });
    }
    if (dom.csoloSkipPills) {
      dom.csoloSkipPills.querySelectorAll("[data-csolo-skip]").forEach((btn) => {
        btn.classList.toggle("active", Number(btn.dataset.csoloSkip) === cfg.skipLimit);
      });
    }

    if (dom.csoloCategoriesChips && charadesEngine) {
      const cats = charadesEngine.getCharadesCategories(state.allCategories);
      dom.csoloCategoriesChips.innerHTML = "";
      if (cats.length === 0) {
        dom.csoloCategoriesChips.innerHTML = `<span class="empty-inline-note">لا توجد فئات «من غير كلام» متاحة حالياً.</span>`;
        return;
      }
      cats.forEach((cat) => {
        const selected = cfg.selectedCategoryIds.includes(cat.id);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `csolo-cat-chip${selected ? " active" : ""}`;
        btn.dataset.catId = cat.id;
        btn.textContent = `${cat.icon || "🎭"} ${cat.name.replace(/^من غير كلام\s*[-–:]\s*/i, "")}`;
        btn.addEventListener("click", () => {
          const idx = cfg.selectedCategoryIds.indexOf(cat.id);
          if (idx >= 0) cfg.selectedCategoryIds.splice(idx, 1);
          else cfg.selectedCategoryIds.push(cat.id);
          btn.classList.toggle("active", cfg.selectedCategoryIds.includes(cat.id));
        });
        dom.csoloCategoriesChips.appendChild(btn);
      });
    }
  }

  function showOnlyCsoloSubView(viewName) {
    if (dom.csoloSetupView) dom.csoloSetupView.hidden = viewName !== "setup";
    if (dom.csoloReadyView) dom.csoloReadyView.hidden = viewName !== "ready";
    if (dom.csoloPlayView) dom.csoloPlayView.hidden = viewName !== "playing";
    if (dom.csoloSummaryView) dom.csoloSummaryView.hidden = viewName !== "turn-summary";
    if (dom.csoloFinishView) dom.csoloFinishView.hidden = viewName !== "finished";
  }

  function openCharadesSoloModal() {
    if (!charadesEngine || !dom.charadesSoloModal) return;
    ensureFullBankLoaded();
    stopCsoloTimer();
    state.charadesSolo = null;
    state.csoloHoldActive = false;
    state.csoloLastFeedback = null;
    state.csoloQuick.fullDisplay = false;
    state.csoloQuick.qrDrawerVisible = false;
    renderCsoloSetupUI();
    renderCsoloQuickUI();
    showOnlyCsoloSubView("setup");
    openModal(dom.charadesSoloModal);
    if (wakeLock && state.setupSettings.wakeLockEnabled) wakeLock.syncForContext(true);
  }

  function persistCsoloSession() {
    if (!charadesEngine) return;
    if (state.charadesSolo && state.charadesSolo.phase !== "finished" && state.charadesSolo.phase !== "setup") {
      if (typeof charadesEngine.saveSession === "function") {
        charadesEngine.saveSession(state.charadesSolo);
      }
    } else if (state.charadesSolo && state.charadesSolo.phase === "finished") {
      if (typeof charadesEngine.clearSession === "function") {
        charadesEngine.clearSession();
      }
    }
  }

  function resumeCsoloSession(savedState) {
    if (!charadesEngine || !dom.charadesSoloModal || !savedState || !Array.isArray(savedState.teams)) return;
    ensureFullBankLoaded();
    stopCsoloTimer();
    state.csoloHoldActive = false;
    state.csoloLastFeedback = null;
    state.csoloQuick.fullDisplay = false;
    state.csoloQuick.qrDrawerVisible = false;
    state.charadesSolo = {
      ...savedState,
      timerRunning: false,
      timerStatus: savedState.phase === "playing" ? "paused" : "idle",
      timerEndAtMs: null
    };
    renderCsoloQuickUI();
    renderCsoloView();
    openModal(dom.charadesSoloModal);
    if (state.charadesSolo.phase === "playing") {
      state.csoloTimerInterval = setInterval(() => {
        if (!state.charadesSolo || state.charadesSolo.phase !== "playing" || !state.charadesSolo.timerRunning) return;
        state.charadesSolo.timerRemaining = Math.max(0, state.charadesSolo.timerRemaining - 1);
        if (
          state.charadesSolo.timerRemaining > 0 &&
          state.charadesSolo.timerRemaining <= 10 &&
          window.SeenJeemAudio
        ) {
          window.SeenJeemAudio.playCharadesUrgentTick(state.charadesSolo.timerRemaining);
        }
        renderCsoloTimerUI();
        if (state.charadesSolo.timerRemaining === 0) {
          if (window.SeenJeemAudio) window.SeenJeemAudio.playTimeUp();
          finishCsoloTurn();
        } else {
          broadcastLiveDisplayState({ skipWireless: true });
        }
      }, 1000);
    }
    if (wakeLock && state.setupSettings.wakeLockEnabled) wakeLock.syncForContext(true);
    broadcastLiveDisplayState();
    showToast("▶️ تمت متابعة جولة «من غير كلام» من حيث توقفت!", "success");
  }

  function closeCharadesSoloModal() {
    stopCsoloTimer();
    setCsoloHoldReveal(false);
    state.charadesSolo = null;
    state.csoloLastFeedback = null;
    if (charadesEngine && typeof charadesEngine.clearSession === "function") {
      charadesEngine.clearSession();
    }
    closeCsoloQuickRoom(true);
    if (dom.charadesSoloModal) dom.charadesSoloModal.classList.remove("is-full-display-mode");
    const exitBtn = document.getElementById("btn-csolo-exit-full-display");
    if (exitBtn) exitBtn.hidden = true;
    closeModal(dom.charadesSoloModal);
    broadcastLiveDisplayState();
    syncWakeLockForCurrentScreen();
  }

  function startCsoloSession(options = {}) {
    if (!charadesEngine) return;
    if (options && options.offlineOnly && state.csoloQuick.active) {
      closeCsoloQuickRoom(true);
    }
    const cfg = state.csoloConfig;
    const teamNames = getSideTeamNames(dom.csoloTeamNamesInputs, cfg.teamCount, false);
    const deck = charadesEngine.buildDeck({
      allCategories: state.allCategories,
      selectedCategoryIds: cfg.selectedCategoryIds,
      parseHeaderFn: parseCharadesHeader,
      historyStore,
      flaggedStore
    });

    if (!deck || deck.length === 0) {
      showToast("⚠️ لا توجد بطاقات «من غير كلام» متاحة للفئات المختارة!", "warning");
      return;
    }

    state.charadesSolo = charadesEngine.createSession({
      matchId: archiveStore ? archiveStore.generateMatchId("charades") : `charades_${Date.now()}`,
      teamNames,
      durationSeconds: cfg.durationSeconds,
      roundsPerTeam: cfg.roundsPerTeam,
      skipLimit: cfg.skipLimit,
      deck
    });
    state.csoloLastFeedback = null;
    state.csoloQuick.qrDrawerVisible = false;
    if (typeof window.trackEvent === "function") {
      window.trackEvent("game_start", {
        game_name: "من غير كلام",
        players_count: teamNames.length
      });
    }
    renderCsoloQuickUI();
    renderCsoloView();
    persistCsoloSession();
    syncCsoloQuickRoom();
    broadcastLiveDisplayState();
  }

  function setCsoloHoldReveal(isRevealing) {
    state.csoloHoldActive = Boolean(isRevealing);
    if (dom.csoloDecoyCard) dom.csoloDecoyCard.hidden = state.csoloHoldActive;
    if (dom.csoloSecretCard) dom.csoloSecretCard.hidden = !state.csoloHoldActive;
    if (dom.btnCsoloHoldReveal) {
      dom.btnCsoloHoldReveal.classList.toggle("is-holding", state.csoloHoldActive);
    }
  }

  function renderCsoloTimerUI() {
    const s = state.charadesSolo;
    if (!s) return;
    const rem = Math.max(0, Number(s.timerRemaining) || 0);
    const max = Math.max(1, Number(s.durationSeconds) || 90);
    const pct = Math.min(100, (rem / max) * 100);
    const isDanger = s.phase === "playing" && rem > 0 && rem <= 10;

    if (dom.csoloTimerDisplay) {
      dom.csoloTimerDisplay.textContent = formatTime(rem);
      dom.csoloTimerDisplay.classList.toggle("danger", isDanger);
    }
    if (dom.csoloTimerProgress) {
      dom.csoloTimerProgress.style.width = `${pct}%`;
      dom.csoloTimerProgress.classList.toggle("danger", isDanger);
    }
    if (dom.btnCsoloPause) {
      dom.btnCsoloPause.innerHTML = s.timerRunning
        ? `${uiIcon("pause")}<span>إيقاف</span>`
        : `${uiIcon("play")}<span>استئناف</span>`;
    }
  }

  function renderCsoloView() {
    const s = state.charadesSolo;
    if (!s) {
      showOnlyCsoloSubView("setup");
      return;
    }
    showOnlyCsoloSubView(s.phase);
    const activeTeam = s.teams[s.activeTeamIdx] || s.teams[0];
    const currentRound = s.currentRoundForTeam || Math.floor(s.currentTurnNumber / s.teams.length) + 1;

    if (s.phase === "ready") {
      if (dom.csoloReadyBadge) dom.csoloReadyBadge.textContent = `الجولة ${currentRound} من ${s.roundsPerTeam}`;
      if (dom.csoloReadyTeamTitle) dom.csoloReadyTeamTitle.textContent = `دور التمثيل: ${activeTeam.name}`;
      if (dom.csoloReadyDesc) {
        dom.csoloReadyDesc.innerHTML = state.dualScreen.connected
          ? `${uiIcon("tv")}<span>شاشة التلفزيون متصلة — ستظهر الكلمة وفكرة التمثيل لك هنا سراً فقط بينما يشاهد الجمهور التصنيف وعدد الكلمات.</span>`
          : `يستعد الممثّل أمام الشاشة بينما يدير الفريق ظهره، ويستخدم زر الضغط المطوّل لكشف الكلمة سراً.`;
      }
      if (dom.csoloReadyScoreboard) {
        dom.csoloReadyScoreboard.innerHTML = s.teams
          .map(
            (t, idx) =>
              `<div class="side-mini-score-pill team-${idx + 1}-card"><span>${escapeHtml(t.name)}</span><strong>${t.score}</strong></div>`
          )
          .join("");
      }
    } else if (s.phase === "playing") {
      if (dom.csoloPlayTeamName) dom.csoloPlayTeamName.textContent = activeTeam.name;
      if (dom.csoloPlayTeamScore) dom.csoloPlayTeamScore.textContent = `${activeTeam.score} نقطة`;
      if (dom.csoloSkipsPill) {
        dom.csoloSkipsPill.textContent =
          s.skipLimit === 0
            ? "تخطي: غير محدود"
            : `تخطي متبقي: ${Math.max(0, s.skipLimit - s.skipsUsedThisTurn)}`;
      }
      renderCsoloTimerUI();

      const card = s.currentCard;
      if (card) {
        const hdr = card.header || { eyebrow: "من غير كلام", topic: card.categoryName, wordCount: "" };
        const cleanEyebrow = String(hdr.eyebrow || "من غير كلام")
          .replace(/[\p{Extended_Pictographic}\u2600-\u27BF\uFE0F]/gu, "")
          .trim() || "من غير كلام";
        if (dom.csoloEyebrow) dom.csoloEyebrow.innerHTML = `${uiIcon("drama")}<span>${escapeHtml(cleanEyebrow)}</span>`;
        if (dom.csoloTopic) dom.csoloTopic.textContent = hdr.topic || card.categoryName;
        if (dom.csoloWordCount) {
          dom.csoloWordCount.innerHTML = `${uiIcon("hash")}<span>عدد الكلمات: ${escapeHtml(String(hdr.wordCount || hdr.wordCountLabel || ""))}</span>`;
        }

        const hideSecretOnMain = Boolean(state.csoloQuick.active || state.csoloQuick.fullDisplay);
        const actorCard = document.getElementById("csolo-actor-live-card");
        if (hideSecretOnMain) {
          if (dom.csoloHostSecretBox) dom.csoloHostSecretBox.hidden = true;
          if (dom.csoloHoldStage) dom.csoloHoldStage.hidden = true;
          if (dom.csoloHostWord) dom.csoloHostWord.textContent = "";
          if (dom.csoloHostExp) dom.csoloHostExp.textContent = "";
          if (dom.csoloSecretWord) dom.csoloSecretWord.textContent = "";
          if (dom.csoloSecretExp) dom.csoloSecretExp.textContent = "";
          if (actorCard) {
            const actorObj = state.csoloQuick.activeActorUid && state.csoloQuick.playersMap[state.csoloQuick.activeActorUid];
            const aName = actorObj ? actorObj.name : activeTeam.name;
            actorCard.hidden = false;
            actorCard.innerHTML = `<div class="qg-actor-live-main"><span>${uiIcon("drama")}</span><span>الممثّل الآن: ${escapeHtml(aName)}</span></div><span class="qg-actor-live-note">${uiIcon("lock")}<span>الكلمة السرية ظاهرة على هاتف الممثّل فقط</span></span>`;
          }
        } else {
          if (actorCard) {
            actorCard.hidden = true;
            actorCard.innerHTML = "";
          }
          if (dom.csoloHostSecretBox) dom.csoloHostSecretBox.hidden = true;
          if (dom.csoloHoldStage) dom.csoloHoldStage.hidden = false;
          if (dom.csoloHostWord) dom.csoloHostWord.textContent = "";
          if (dom.csoloHostExp) dom.csoloHostExp.textContent = "";
          if (dom.csoloSecretWord) dom.csoloSecretWord.textContent = card.answer;
          if (dom.csoloSecretExp) {
            dom.csoloSecretExp.innerHTML = card.explanation
              ? `${uiIcon("clapperboard")}<span>فكرة التمثيل: ${escapeHtml(card.explanation)}</span>`
              : "";
            dom.csoloSecretExp.hidden = !card.explanation;
          }
        }

        if (dom.csoloHintBox) {
          if (s.hintRevealedForCurrent && card.hint) {
            dom.csoloHintBox.innerHTML = `${uiIcon("lightbulb")}<span>تلميح للجمهور: ${escapeHtml(card.hint)}</span>`;
            dom.csoloHintBox.hidden = false;
          } else {
            dom.csoloHintBox.hidden = true;
            dom.csoloHintBox.textContent = "";
          }
        }
        if (dom.btnCsoloHint) {
          dom.btnCsoloHint.disabled = !card.hint || s.hintRevealedForCurrent;
          dom.btnCsoloHint.innerHTML = !card.hint
            ? `${uiIcon("lightbulb")}<span>لا يوجد تلميح</span>`
            : s.hintRevealedForCurrent
              ? `${uiIcon("check")}<span>التلميح ظاهر للجمهور</span>`
              : `${uiIcon("lightbulb")}<span>تلميح للجمهور</span>`;
        }
        if (dom.btnCsoloSkip && charadesEngine) {
          dom.btnCsoloSkip.disabled = !charadesEngine.canSkipInCurrentTurn(s);
        }
      }
    } else if (s.phase === "turn-summary") {
      if (dom.csoloSummaryTitle) dom.csoloSummaryTitle.innerHTML = `${uiIcon("timer")}<span>انتهى دور ${escapeHtml(activeTeam.name)}!</span>`;
      const guessedCount = s.turnLog.filter((x) => x.outcome === "guessed").length;
      const skippedCount = s.turnLog.filter((x) => x.outcome === "skip").length;
      if (dom.csoloSummaryStats) {
        dom.csoloSummaryStats.innerHTML = `
          <span class="analytics-metric-chip">${uiIcon("check-circle")}<span>تم التخمين: ${guessedCount} (+${guessedCount * 100})</span></span>
          <span class="analytics-metric-chip">${uiIcon("skip-forward")}<span>تخطي: ${skippedCount}</span></span>
        `;
      }
      if (dom.csoloSummaryList) {
        dom.csoloSummaryList.innerHTML =
          s.turnLog.length === 0
            ? `<div class="empty-inline-note">لم تُخمَّن كلمات في هذا الدور.</div>`
            : s.turnLog
                .map((item) => {
                  const tag =
                    item.outcome === "guessed"
                      ? `<span class="ev-tag tag-double">${uiIcon("check-circle")}<span>+100</span></span>`
                      : `<span class="ev-tag tag-swap">${uiIcon("skip-forward")}<span>تخطي</span></span>`;
                  return `
                    <div class="side-summary-item">
                      <div class="side-summary-q">${uiIcon("drama")}<span>${escapeHtml(item.answer || item.word)}</span></div>
                      <div class="side-summary-bottom">
                        <span class="side-summary-a">${escapeHtml(item.topic || item.categoryName)}</span>
                        ${tag}
                      </div>
                    </div>
                  `;
                })
                .join("");
      }
      if (dom.btnCsoloNextTurn) {
        const isLast = s.currentTurnNumber + 1 >= s.totalTurns;
        dom.btnCsoloNextTurn.innerHTML = isLast
          ? `${uiIcon("trophy")}<span>عرض النتيجة النهائية</span>`
          : `<span>الدور التالي ←</span>`;
      }
    } else if (s.phase === "finished") {
      const winPayload = buildSideModeWinnerPayload(s.teams, "نهاية تحدي «من غير كلام»!");
      if (dom.csoloFinishTitle) dom.csoloFinishTitle.textContent = winPayload.title;
      if (dom.csoloFinishScores) {
        dom.csoloFinishScores.dataset.teamCount = String(s.teams.length);
        dom.csoloFinishScores.innerHTML = s.teams
          .map((t, idx) => {
            const isLeader = winPayload.leaderIndices.includes(idx);
            return `
              <div class="winner-team-box team-${idx + 1}-box${isLeader ? " is-winner" : ""}">
                ${isLeader ? `<div class="winner-crown">${uiIcon("crown")}<span>الفائز</span></div>` : ""}
                <div class="winner-team-name">${escapeHtml(t.name)}</div>
                <div class="winner-team-score">${t.score}</div>
                <div class="winner-score-unit">${uiIcon("check-circle")} ${t.guessedCount} كلمة • ${uiIcon("skip-forward")} ${t.skippedCount} تخطي</div>
              </div>
            `;
          })
          .join("");
      }
    }
  }

  function beginCsoloTurn() {
    const s = state.charadesSolo;
    if (!s || !charadesEngine) return;
    setCsoloHoldReveal(false);
    s.phase = "playing";
    s.timerRemaining = s.durationSeconds;
    s.timerRunning = true;
    s.timerStatus = "running";
    s.timerEndAtMs = getWirelessServerNowMs() + s.timerRemaining * 1000;
    s.skipsUsedThisTurn = 0;
    s.turnLog = [];
    s.currentCard = charadesEngine.drawNextCard(s);
    s.lastFeedback = null;

    if (!s.currentCard) {
      showToast("نفدت البطاقات المتاحة!", "warning");
      finishCsoloTurn();
      return;
    }

    stopCsoloTimer();
    state.csoloTimerInterval = setInterval(() => {
      if (!state.charadesSolo || state.charadesSolo.phase !== "playing" || !state.charadesSolo.timerRunning) return;
      state.charadesSolo.timerRemaining = Math.max(0, state.charadesSolo.timerRemaining - 1);
      if (
        state.charadesSolo.timerRemaining > 0 &&
        state.charadesSolo.timerRemaining <= 10 &&
        window.SeenJeemAudio
      ) {
        window.SeenJeemAudio.playCharadesUrgentTick(state.charadesSolo.timerRemaining);
      }
      if (state.charadesSolo.timerRemaining >= 1 && state.charadesSolo.timerRemaining <= 3) {
        triggerHaptic("tick");
      }
      renderCsoloTimerUI();
      if (state.charadesSolo.timerRemaining === 0) {
        if (window.SeenJeemAudio) window.SeenJeemAudio.playTimeUp();
        triggerHaptic("wrong");
        finishCsoloTurn();
      } else {
        broadcastLiveDisplayState({ skipWireless: true });
      }
    }, 1000);

    if (window.SeenJeemAudio) window.SeenJeemAudio.playTileOpen();
    renderCsoloView();
    persistCsoloSession();
    syncCsoloQuickRoom();
    broadcastLiveDisplayState();
  }

  function toggleCsoloPause() {
    const s = state.charadesSolo;
    if (!s || s.phase !== "playing") return;
    s.timerRunning = !s.timerRunning;
    if (s.timerRunning) hideVisibilityResumeBanner(true);
    s.timerStatus = s.timerRunning ? "running" : "paused";
    s.timerEndAtMs = s.timerRunning ? getWirelessServerNowMs() + s.timerRemaining * 1000 : null;
    renderCsoloTimerUI();
    persistCsoloSession();
    syncCsoloQuickRoom();
    broadcastLiveDisplayState();
  }

  function handleCsoloGuessed() {
    const s = state.charadesSolo;
    if (!s || s.phase !== "playing" || !s.currentCard || !charadesEngine) return;
    setCsoloHoldReveal(false);
    const team = s.teams[s.activeTeamIdx];
    const card = s.currentCard;

    team.score += 100;
    team.guessedCount += 1;
    s.turnLog.push({
      questionId: card.id,
      topic: (card.header && card.header.topic) || card.categoryName,
      answer: card.answer,
      word: card.answer,
      categoryName: card.categoryName,
      outcome: "guessed"
    });
    // تسجيل الكلمة المخمَّنة كـ «ملعوبة» في historyStore
    historyStore.markQuestionPlayed(card.id, Date.now());
    if (window.SeenJeemAudio) window.SeenJeemAudio.playScore(true);
    triggerHaptic("correct");
    s.lastFeedback = { type: "guessed", ts: Date.now() };

    s.currentCard = charadesEngine.drawNextCard(s);
    if (!s.currentCard) {
      finishCsoloTurn();
      return;
    }
    renderCsoloView();
    persistCsoloSession();
    syncCsoloQuickRoom();
    broadcastLiveDisplayState();
  }

  function handleCsoloSkip() {
    const s = state.charadesSolo;
    if (!s || s.phase !== "playing" || !s.currentCard || !charadesEngine) return;
    if (!charadesEngine.canSkipInCurrentTurn(s)) {
      showToast("استنفدت حد التخطي المسموح في هذا الدور!", "warning");
      return;
    }
    setCsoloHoldReveal(false);
    const team = s.teams[s.activeTeamIdx];
    const card = s.currentCard;

    s.skipsUsedThisTurn += 1;
    team.skippedCount += 1;
    // لا تُسجَّل الكلمة المتخطّاة كـ «ملعوبة» في historyStore ليتمكن اللاعبون من رؤيتها لاحقاً
    s.turnLog.push({
      questionId: card.id,
      topic: (card.header && card.header.topic) || card.categoryName,
      answer: card.answer,
      word: card.answer,
      categoryName: card.categoryName,
      outcome: "skip"
    });
    if (window.SeenJeemAudio) window.SeenJeemAudio.playTick(false);
    s.lastFeedback = { type: "skip", ts: Date.now() };

    s.currentCard = charadesEngine.drawNextCard(s);
    if (!s.currentCard) {
      finishCsoloTurn();
      return;
    }
    renderCsoloView();
    persistCsoloSession();
    syncCsoloQuickRoom();
    broadcastLiveDisplayState();
  }

  function handleCsoloHint() {
    const s = state.charadesSolo;
    if (!s || s.phase !== "playing" || !s.currentCard || !s.currentCard.hint || s.hintRevealedForCurrent) return;
    s.hintRevealedForCurrent = true;
    if (window.SeenJeemAudio) window.SeenJeemAudio.playHint();
    renderCsoloView();
    persistCsoloSession();
    syncCsoloQuickRoom();
    broadcastLiveDisplayState();
  }

  function finishCsoloTurn() {
    stopCsoloTimer();
    setCsoloHoldReveal(false);
    const s = state.charadesSolo;
    if (!s) return;
    s.timerRunning = false;
    s.timerStatus = "finished";
    s.timerEndAtMs = null;
    s.phase = "turn-summary";
    renderCsoloView();
    persistCsoloSession();
    syncCsoloQuickRoom();
    broadcastLiveDisplayState();
  }

  function advanceCsoloTurn() {
    const s = state.charadesSolo;
    if (!s) return;
    s.currentTurnNumber += 1;
    if (s.currentTurnNumber >= s.totalTurns) {
      s.phase = "finished";
      if (typeof window.trackEvent === "function") {
        window.trackEvent("round_complete", { game_name: "من غير كلام" });
      }
      recordCsoloToArchive();
      persistCsoloSession();
      renderCsoloView();
      syncCsoloQuickRoom();
      broadcastLiveDisplayState();
      if (window.SeenJeemAudio) window.SeenJeemAudio.playVictory();
      startVictoryConfetti("default");
    } else {
      s.activeTeamIdx = s.currentTurnNumber % s.teams.length;
      s.currentRoundForTeam = Math.floor(s.currentTurnNumber / s.teams.length) + 1;
      s.phase = "ready";
      s.timerRemaining = s.durationSeconds;
      s.skipsUsedThisTurn = 0;
      s.turnLog = [];
      if (state.csoloQuick.nextActorUid && state.csoloQuick.playersMap[state.csoloQuick.nextActorUid]) {
        state.csoloQuick.activeActorUid = state.csoloQuick.nextActorUid;
        state.csoloQuick.nextActorUid = null;
        if (window.SeenJeemQuickGamesSync) window.SeenJeemQuickGamesSync.setActiveActorUid(state.csoloQuick.activeActorUid);
      }
      renderCsoloQuickUI();
      renderCsoloView();
      persistCsoloSession();
      syncCsoloQuickRoom();
      broadcastLiveDisplayState();
    }
  }

  function recordCsoloToArchive() {
    const s = state.charadesSolo;
    if (!archiveStore || !s) return;
    const totalGuessed = s.teams.reduce((sum, t) => sum + t.guessedCount, 0);
    const maxScore = s.teams.reduce((m, t) => Math.max(m, t.score), -Infinity);
    const leaders = s.teams.filter((t) => t.score === maxScore);
    const isDraw = s.teams.length > 1 && leaders.length > 1;
    const winnerNames = leaders.map((t) => t.name);

    archiveStore.recordCompletedMatch({
      matchId: s.matchId,
      profileId: historyStore.getActiveProfileId(),
      mode: "charades",
      playedAt: Date.now(),
      teams: s.teams.map((t) => ({
        name: t.name,
        score: t.score,
        accuracy:
          t.guessedCount + t.skippedCount > 0
            ? Math.round((t.guessedCount / (t.guessedCount + t.skippedCount)) * 100)
            : 0,
        stealsCount: 0
      })),
      winnerNames,
      isDraw,
      totalQuestions: totalGuessed,
      highestSingleHit: 100,
      topCategory: "🎭 من غير كلام"
    });
  }

  function openCsoloResultCard() {
    const s = state.charadesSolo;
    if (!s) return;
    const totalG = s.teams.reduce((sum, t) => sum + t.guessedCount, 0);
    openResultCardModal({
      teams: s.teams.map((t, i) => ({ id: `team-${i}`, name: t.name, score: t.score })),
      analytics: {
        totalQuestions: totalG,
        overallAccuracy: 100,
        totalSteals: 0,
        totalDoubleWins: 0,
        teamStats: s.teams.map((t) => ({ name: t.name, correct: t.guessedCount, accuracy: 100 }))
      },
      matchEvents: [],
      profileName: `${historyStore.getActiveProfile().name} • 🎭 من غير كلام`,
      theme: state.theme,
      timestamp: Date.now()
    });
  }

  // --- 3) قاعة المشاهير وأرشيف المباريات (Hall of Fame & Match Archive) ---
  function recordClassicMatchToArchive() {
    if (!archiveStore) return;
    if (state.answeredThisRound <= 0 && (!state.matchEvents || state.matchEvents.length === 0)) return;
    if (!state.matchId) {
      state.matchId = archiveStore.generateMatchId("classic");
    }

    const an = computeMatchAnalytics();
    const leaderIndices = finalRoundEngine
      ? finalRoundEngine.getLeaderIndices(state.teams)
      : [0];
    const isDraw = leaderIndices.length !== 1;
    const winnerNames = leaderIndices
      .map((idx) => (state.teams[idx] ? state.teams[idx].name : ""))
      .filter(Boolean);

    const highestSingleHit = (state.matchEvents || []).reduce(
      (max, ev) => (!ev.isFinalRound ? Math.max(max, Number(ev.effectivePoints) || 0) : max),
      0
    );
    const topCat =
      an.categories && an.categories.length > 0
        ? an.categories.slice().sort((a, b) => b.total - a.total)[0].categoryName
        : "";

    archiveStore.recordCompletedMatch({
      matchId: state.matchId,
      profileId: historyStore.getActiveProfileId(),
      mode: "classic",
      playedAt: Date.now(),
      teams: state.teams.map((t, idx) => {
        const ts = an.teamStats[idx] || { stealsWon: 0, accuracy: 0 };
        return {
          name: t.name,
          score: Number(t.score) || 0,
          accuracy: Number(ts.accuracy) || 0,
          stealsCount: Number(ts.stealsWon) || 0
        };
      }),
      winnerNames,
      isDraw,
      totalQuestions: an.totalQuestions,
      highestSingleHit,
      topCategory: topCat
    });
  }

  function openHallOfFameModal() {
    if (!archiveStore || !dom.hallOfFameModal) return;
    renderHallOfFameModal();
    openModal(dom.hallOfFameModal);
  }

  function closeHallOfFameModal() {
    closeModal(dom.hallOfFameModal);
  }

  function openArchivedMatchResultCard(record) {
    if (!record || !Array.isArray(record.teams) || record.teams.length === 0) return;
    const modeLabels = {
      classic: "كلاسيكي",
      blitz: "⚡ جولة البرق",
      charades: "🎭 من غير كلام"
    };
    const totalAcc =
      record.teams.length > 0
        ? Math.round(
            record.teams.reduce((s, t) => s + (Number(t.accuracy) || 0), 0) / record.teams.length
          )
        : 0;
    openResultCardModal({
      teams: record.teams.map((t, i) => ({
        id: `team-${i}`,
        name: t.name,
        score: Number(t.score) || 0
      })),
      analytics: {
        totalQuestions: Number(record.totalQuestions) || 0,
        overallAccuracy: totalAcc,
        totalSteals: record.teams.reduce((s, t) => s + (Number(t.stealsCount) || 0), 0),
        totalDoubleWins: 0,
        teamStats: record.teams.map((t) => ({
          name: t.name,
          correct: 0,
          accuracy: Number(t.accuracy) || 0
        }))
      },
      matchEvents: [],
      profileName: `${historyStore.getActiveProfile().name} • ${
        modeLabels[record.mode] || "كلاسيكي"
      }`,
      theme: state.theme,
      timestamp: record.playedAt || Date.now()
    });
  }

  function renderHallOfFameModal() {
    if (!archiveStore) return;
    const profile = historyStore.getActiveProfile();
    const isBaraView = state.hofActiveView === "bara-salfa";
    const isMafiaView = state.hofActiveView === "mafia";
    const isQuizRaceView = state.hofActiveView === "quiz-race";
    const activeTabName = isQuizRaceView ? "quiz-race" : isMafiaView ? "mafia" : isBaraView ? "bara-salfa" : "seen-jeem";

    if (dom.hofViewTabs) {
      dom.hofViewTabs.querySelectorAll("[data-hof-view]").forEach((tab) => {
        const active = tab.dataset.hofView === activeTabName;
        tab.classList.toggle("active", active);
        tab.setAttribute("aria-selected", String(active));
      });
    }
    if (dom.hofSeenJeemSections) dom.hofSeenJeemSections.hidden = isBaraView || isMafiaView || isQuizRaceView;
    if (dom.hofBaraSalfaSection) dom.hofBaraSalfaSection.hidden = !isBaraView;
    if (dom.hofMafiaSection) dom.hofMafiaSection.hidden = !isMafiaView;
    if (dom.hofQuizRaceSection) dom.hofQuizRaceSection.hidden = !isQuizRaceView;

    if (isQuizRaceView) {
      const qrHof =
        typeof archiveStore.computeQuizRaceHallOfFame === "function"
          ? archiveStore.computeQuizRaceHallOfFame(profile.id)
          : { totalRaces: 0, records: {}, leaderboard: [] };
      const rec = qrHof.records || {};

      if (dom.hofProfileSubtitle) {
        dom.hofProfileSubtitle.textContent = `المجموعة النشطة: ${profile.name} • إحصائيات سباقات «تحدي الكل» المحفوظة`;
      }
      if (dom.hofQuizRaceTotalPill) {
        dom.hofQuizRaceTotalPill.textContent = `${qrHof.totalRaces} سباق`;
      }
      if (dom.btnHofClearArchive) {
        dom.btnHofClearArchive.innerHTML = `${uiIcon("trash-2")}<span>تصفير إحصائيات تحدي الكل للمجموعة</span>`;
        dom.btnHofClearArchive.disabled = qrHof.totalRaces === 0;
      }

      if (dom.hofQuizRaceRecordsGrid) {
        dom.hofQuizRaceRecordsGrid.innerHTML = `
          <div class="hof-record-card">
            <div class="hof-rec-icon">${uiIcon("trophy")}</div>
            <div class="hof-rec-val">${rec.highestScore ? rec.highestScore.score : "—"}</div>
            <div class="hof-rec-lbl">أعلى رصيد في سباق</div>
            <div class="hof-rec-sub">${rec.highestScore ? escapeHtml(rec.highestScore.name) : "لم يُسجّل سباق بعد"}</div>
          </div>
          <div class="hof-record-card">
            <div class="hof-rec-icon">${uiIcon("zap")}</div>
            <div class="hof-rec-val">${rec.fastestAnswer ? `${(rec.fastestAnswer.fastestMs / 1000).toFixed(2)}ث` : "—"}</div>
            <div class="hof-rec-lbl">أسرع إجابة صحيحة</div>
            <div class="hof-rec-sub">${rec.fastestAnswer ? escapeHtml(rec.fastestAnswer.name) : "لم يُسجّل سباق بعد"}</div>
          </div>
          <div class="hof-record-card">
            <div class="hof-rec-icon">${uiIcon("flame")}</div>
            <div class="hof-rec-val">${rec.bestStreak ? `×${rec.bestStreak.streak}` : "—"}</div>
            <div class="hof-rec-lbl">أطول سلسلة صحيحة</div>
            <div class="hof-rec-sub">${rec.bestStreak ? escapeHtml(rec.bestStreak.name) : "لم يُسجّل سباق بعد"}</div>
          </div>
        `;
      }

      if (dom.hofQuizRaceLeaderboardWrap) {
        if (!qrHof.leaderboard || qrHof.leaderboard.length === 0) {
          dom.hofQuizRaceLeaderboardWrap.innerHTML = `<div class="empty-inline-note">أكمل أول سباق «تحدي الكل» لتظهر قائمة المتصدرين والدقة وأسرع الإجابات لمجموعة «${escapeHtml(profile.name)}».</div>`;
        } else {
          dom.hofQuizRaceLeaderboardWrap.innerHTML = `
            <div class="hof-table-scroll">
              <table class="hof-leaderboard-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>اللاعب</th>
                    <th>السباقات</th>
                    <th>الانتصارات</th>
                    <th>أعلى رصيد</th>
                    <th>متوسط الدقة</th>
                  </tr>
                </thead>
                <tbody>
                  ${qrHof.leaderboard
                    .slice(0, 20)
                    .map(
                      (row, idx) => `
                    <tr class="${idx === 0 ? "is-rank-1" : ""}">
                      <td><strong>${idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : idx + 1}</strong></td>
                      <td><strong>${escapeHtml(row.displayName)}</strong></td>
                      <td>${row.races}</td>
                      <td><strong>${row.wins}</strong></td>
                      <td>${row.bestScore}</td>
                      <td>${row.avgAccuracy}%</td>
                    </tr>
                  `
                    )
                    .join("")}
                </tbody>
              </table>
            </div>
          `;
        }
      }
      return;
    }

    if (isMafiaView) {
      const mafiaHof =
        typeof archiveStore.computeMafiaHallOfFame === "function"
          ? archiveStore.computeMafiaHallOfFame(profile.id)
          : { totalSessions: 0, summary: {}, leaderboard: [] };
      const sm = mafiaHof.summary || {};

      if (dom.hofProfileSubtitle) {
        dom.hofProfileSubtitle.textContent = `المجموعة النشطة: ${profile.name} • إحصائيات جلسات «المافيا» المحفوظة`;
      }
      if (dom.hofMafiaTotalSessionsPill) {
        dom.hofMafiaTotalSessionsPill.textContent = `${mafiaHof.totalSessions} جلسة`;
      }
      if (dom.btnHofClearArchive) {
        dom.btnHofClearArchive.innerHTML = `${uiIcon("trash-2")}<span>تصفير إحصائيات المافيا للمجموعة</span>`;
        dom.btnHofClearArchive.disabled = mafiaHof.totalSessions === 0;
      }

      if (dom.hofMafiaRecordsGrid) {
        dom.hofMafiaRecordsGrid.innerHTML = `
          <div class="hof-record-card">
            <div class="hof-rec-icon">${uiIcon("mask")}</div>
            <div class="hof-rec-val">${sm.mafiaWins || 0}</div>
            <div class="hof-rec-lbl">انتصارات المافيا</div>
            <div class="hof-rec-sub">مقابل ${sm.citizenWins || 0} للمواطنين${sm.jesterWins ? ` • ${sm.jesterWins} للمهرج` : ""}</div>
          </div>
          <div class="hof-record-card">
            <div class="hof-rec-icon">${uiIcon("stethoscope")}</div>
            <div class="hof-rec-val">${sm.totalDoctorSaves || 0}</div>
            <div class="hof-rec-lbl">إنقاذات الطبيب</div>
            <div class="hof-rec-sub">عمليات حماية ليلية ناجحة</div>
          </div>
          <div class="hof-record-card">
            <div class="hof-rec-icon">${uiIcon("search")}</div>
            <div class="hof-rec-val">${sm.detectiveChecks > 0 ? `${sm.detectiveAccuracy}%` : "—"}</div>
            <div class="hof-rec-lbl">دقة كشوفات المحقق</div>
            <div class="hof-rec-sub">${sm.detectiveChecks > 0 ? `${sm.detectiveHits} كشف مافيا من ${sm.detectiveChecks}` : "لا توجد فحوصات بعد"}</div>
          </div>
        `;
      }

      if (dom.hofMafiaLeaderboardWrap) {
        if (!mafiaHof.leaderboard || mafiaHof.leaderboard.length === 0) {
          dom.hofMafiaLeaderboardWrap.innerHTML = `<div class="empty-inline-note">أكمل أول جلسة «المافيا» لتظهر إحصائيات اللاعبين ونسب الفوز كمافيا ومواطنين لمجموعة «${escapeHtml(profile.name)}».</div>`;
        } else {
          dom.hofMafiaLeaderboardWrap.innerHTML = `
            <div class="hof-table-scroll">
              <table class="hof-leaderboard-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>اللاعب</th>
                    <th>الجولات</th>
                    <th>الفوز العام</th>
                    <th>فوز كمافيا</th>
                    <th>فوز كمواطن</th>
                  </tr>
                </thead>
                <tbody>
                  ${mafiaHof.leaderboard
                    .slice(0, 20)
                    .map(
                      (row, idx) => `
                    <tr class="${idx === 0 ? "is-rank-1" : ""}">
                      <td><strong>${idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : idx + 1}</strong></td>
                      <td><strong>${escapeHtml(row.displayName)}</strong></td>
                      <td>${row.sessions}</td>
                      <td><strong>${row.winRate}%</strong> (${row.totalWins}/${row.sessions})</td>
                      <td>${row.mafiaWinRate !== null ? `${row.mafiaWinRate}% (${row.mafiaWins}/${row.mafiaGames})` : "—"}</td>
                      <td>${row.citizenWinRate !== null ? `${row.citizenWinRate}% (${row.citizenWins}/${row.citizenGames})` : "—"}</td>
                    </tr>
                  `
                    )
                    .join("")}
                </tbody>
              </table>
            </div>
          `;
        }
      }
      return;
    }

    if (isBaraView) {
      const baraHof =
        typeof archiveStore.computeBaraSalfaHallOfFame === "function"
          ? archiveStore.computeBaraSalfaHallOfFame(profile.id)
          : { totalRounds: 0, leaderboard: [], records: {} };

      if (dom.hofProfileSubtitle) {
        dom.hofProfileSubtitle.textContent = `المجموعة النشطة: ${profile.name} • إحصائيات جولات «برا السالفة» المحفوظة`;
      }
      if (dom.hofBaraTotalRoundsPill) {
        dom.hofBaraTotalRoundsPill.textContent = `${baraHof.totalRounds} جولة`;
      }
      if (dom.btnHofClearArchive) {
        dom.btnHofClearArchive.innerHTML = `${uiIcon("trash-2")}<span>تصفير إحصائيات برا السالفة للمجموعة</span>`;
        dom.btnHofClearArchive.disabled = baraHof.totalRounds === 0;
      }

      if (dom.hofBaraRecordsGrid) {
        const br = baraHof.records || {};
        dom.hofBaraRecordsGrid.innerHTML = `
          <div class="hof-record-card">
            <div class="hof-rec-icon">${uiIcon("search")}</div>
            <div class="hof-rec-val">${br.topDetective ? `${br.topDetective.rate}%` : "—"}</div>
            <div class="hof-rec-lbl">أفضل محقق</div>
            <div class="hof-rec-sub">${br.topDetective ? `${escapeHtml(br.topDetective.name)} (${br.topDetective.correctVotes} تصويت صائب)` : "لا توجد جولات بعد"}</div>
          </div>
          <div class="hof-record-card">
            <div class="hof-rec-icon">${uiIcon("detective")}</div>
            <div class="hof-rec-val">${br.topInfiltrator ? `${br.topInfiltrator.rate}%` : "—"}</div>
            <div class="hof-rec-lbl">أخطر متسلّل</div>
            <div class="hof-rec-sub">${br.topInfiltrator ? `${escapeHtml(br.topInfiltrator.name)} (${br.topInfiltrator.correctGuesses} تخمين ناجح)` : "بانتظار المتسللين"}</div>
          </div>
          <div class="hof-record-card">
            <div class="hof-rec-icon">${uiIcon("crown")}</div>
            <div class="hof-rec-val">${br.topScorer ? `${br.topScorer.score} نقطة` : "—"}</div>
            <div class="hof-rec-lbl">أعلى مجموع نقاط</div>
            <div class="hof-rec-sub">${br.topScorer ? `${escapeHtml(br.topScorer.name)} (${br.topScorer.rounds} جولة)` : "أكمل أول جولة"}</div>
          </div>
        `;
      }

      if (dom.hofBaraLeaderboardWrap) {
        if (!baraHof.leaderboard || baraHof.leaderboard.length === 0) {
          dom.hofBaraLeaderboardWrap.innerHTML = `<div class="empty-inline-note">أكمل أول جولة في «برا السالفة» ليظهر جدول المتصدرين وإحصائيات المحققين والمتسللين لمجموعة «${escapeHtml(profile.name)}».</div>`;
        } else {
          dom.hofBaraLeaderboardWrap.innerHTML = `
            <div class="hof-table-scroll">
              <table class="hof-leaderboard-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>اللاعب</th>
                    <th>الجولات</th>
                    <th>النقاط</th>
                    <th>دقة التصويت</th>
                    <th>تخمين الكلمة</th>
                  </tr>
                </thead>
                <tbody>
                  ${baraHof.leaderboard
                    .slice(0, 20)
                    .map(
                      (row, idx) => `
                    <tr class="${idx === 0 ? "is-rank-1" : ""}">
                      <td><strong>${idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : idx + 1}</strong></td>
                      <td><strong>${escapeHtml(row.displayName)}</strong></td>
                      <td>${row.rounds}</td>
                      <td><strong>${row.totalScore}</strong></td>
                      <td>${row.insiderRounds > 0 ? `${row.detectionRate}% (${row.correctVotes}/${row.insiderRounds})` : "—"}</td>
                      <td>${row.outsiderRounds > 0 ? `${row.guessRate}% (${row.correctGuesses}/${row.outsiderRounds})` : "—"}</td>
                    </tr>
                  `
                    )
                    .join("")}
                </tbody>
              </table>
            </div>
          `;
        }
      }
      return;
    }

    const hof = archiveStore.computeHallOfFame(profile.id);
    const filtered = archiveStore.getForProfile(profile.id, state.hofModeFilter);

    if (dom.hofProfileSubtitle) {
      dom.hofProfileSubtitle.textContent = `المجموعة النشطة: ${profile.name} • يتم حفظ آخر 50 مباراة تلقائياً لكل مجموعة`;
    }
    if (dom.hofTotalMatchesPill) {
      dom.hofTotalMatchesPill.textContent = `${hof.totalMatches} مباراة`;
    }
    if (dom.btnHofClearArchive) {
      dom.btnHofClearArchive.innerHTML = `${uiIcon("trash-2")}<span>تصفير أرشيف المجموعة النشطة</span>`;
      dom.btnHofClearArchive.disabled = hof.totalMatches === 0;
    }

    if (dom.hofModeFilters) {
      dom.hofModeFilters.querySelectorAll(".hof-filter-pill").forEach((pill) => {
        pill.classList.toggle("active", pill.dataset.hofMode === state.hofModeFilter);
      });
    }

    // 1) بطاقات الأرقام القياسية الأربع
    if (dom.hofRecordsGrid) {
      const r = hof.records;
      dom.hofRecordsGrid.innerHTML = `
        <div class="hof-record-card">
          <div class="hof-rec-icon">${uiIcon("gem")}</div>
          <div class="hof-rec-val">${r.highestScore ? r.highestScore.score : "—"}</div>
          <div class="hof-rec-lbl">أعلى رصيد في مباراة</div>
          <div class="hof-rec-sub">${r.highestScore ? escapeHtml(r.highestScore.teamName) : "لا توجد مباريات بعد"}</div>
        </div>
        <div class="hof-record-card">
          <div class="hof-rec-icon">${uiIcon("star")}</div>
          <div class="hof-rec-val">${r.highestSingleHit ? `+${r.highestSingleHit.points}` : "—"}</div>
          <div class="hof-rec-lbl">أكبر ضربة سؤال كلاسيكي</div>
          <div class="hof-rec-sub">${r.highestSingleHit ? escapeHtml(r.highestSingleHit.category || "مربع ذهبي / 2x") : "مضاعفة أو مربع ذهبي"}</div>
        </div>
        <div class="hof-record-card">
          <div class="hof-rec-icon">${uiIcon("crown")}</div>
          <div class="hof-rec-val">${r.mostWinsTeam ? `${r.mostWinsTeam.wins} فوز` : "—"}</div>
          <div class="hof-rec-lbl">أكثر فريق فوزاً</div>
          <div class="hof-rec-sub">${r.mostWinsTeam ? `${escapeHtml(r.mostWinsTeam.name)} (${r.mostWinsTeam.winRate}%)` : "بانتظار الأبطال"}</div>
        </div>
        <div class="hof-record-card">
          <div class="hof-rec-icon">${uiIcon("flame")}</div>
          <div class="hof-rec-val">${r.longestWinStreak ? `×${r.longestWinStreak.streak}` : "—"}</div>
          <div class="hof-rec-lbl">أطول سلسلة انتصارات</div>
          <div class="hof-rec-sub">${r.longestWinStreak ? escapeHtml(r.longestWinStreak.name) : "انتصارات متتالية"}</div>
        </div>
      `;
    }

    // 2) جدول المتصدرين التراكمي
    if (dom.hofLeaderboardWrap) {
      if (hof.leaderboard.length === 0) {
        dom.hofLeaderboardWrap.innerHTML = `<div class="empty-inline-note">أكمل أول مباراة ليظهر جدول المتصدرين التراكمي لمجموعة «${escapeHtml(profile.name)}».</div>`;
      } else {
        dom.hofLeaderboardWrap.innerHTML = `
          <div class="hof-table-scroll">
            <table class="hof-leaderboard-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>الفريق</th>
                  <th>المباريات</th>
                  <th>الفوز</th>
                  <th>النسبة</th>
                  <th>مجموع النقاط</th>
                  <th>متوسط النقاط</th>
                </tr>
              </thead>
              <tbody>
                ${hof.leaderboard
                  .slice(0, 15)
                  .map(
                    (row, idx) => `
                  <tr class="${idx === 0 ? "is-rank-1" : ""}">
                    <td><strong>${idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : idx + 1}</strong></td>
                    <td><strong>${escapeHtml(row.displayName)}</strong></td>
                    <td>${row.matches}</td>
                    <td>${row.wins}</td>
                    <td>${row.winRate}%</td>
                    <td><strong>${row.totalScore}</strong></td>
                    <td>${row.avgScore}</td>
                  </tr>
                `
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        `;
      }
    }

    // 3) أرشيف المباريات
    if (dom.hofArchiveList) {
      if (filtered.length === 0) {
        dom.hofArchiveList.innerHTML = `<div class="empty-inline-note">لا توجد مباريات محفوظة ضمن هذا التصنيف بعد.</div>`;
        return;
      }
      const modeBadges = {
        classic: `<span class="hof-mode-badge mode-classic">${uiIcon("target")}<span>كلاسيكي</span></span>`,
        blitz: `<span class="hof-mode-badge mode-blitz">${uiIcon("zap")}<span>البرق</span></span>`,
        charades: `<span class="hof-mode-badge mode-charades">${uiIcon("drama")}<span>من غير كلام</span></span>`
      };

      dom.hofArchiveList.innerHTML = "";
      filtered.forEach((rec) => {
        const card = document.createElement("article");
        card.className = "hof-archive-card";
        const winnerSet = new Set(Array.isArray(rec.winnerNames) ? rec.winnerNames : []);
        const primaryWinner = rec.winnerNames && rec.winnerNames[0] ? rec.winnerNames[0] : "";
        const scoresHtml = rec.teams
          .map(
            (t, i) =>
              `<span class="hof-team-chip team-${(i % 4) + 1}${!rec.isDraw && winnerSet.has(t.name) ? " is-winner" : ""}">${escapeHtml(t.name)}: <strong>${t.score}</strong></span>`
          )
          .join("");
        const outcomeText = rec.isDraw
          ? `${uiIcon("handshake")}<span>تعادل</span>`
          : primaryWinner
            ? `${uiIcon("trophy")}<span>الفائز: ${escapeHtml(primaryWinner)}</span>`
            : `${uiIcon("flag")}<span>مكتملة</span>`;

        card.innerHTML = `
          <div class="hof-archive-top">
            <div class="hof-archive-meta">
              ${modeBadges[rec.mode] || modeBadges.classic}
              <span class="hof-archive-date">${escapeHtml(formatTimestampArabic(rec.playedAt))}</span>
              <span class="hof-archive-winner">${outcomeText}</span>
            </div>
            <div class="hof-archive-actions">
              <button type="button" class="btn btn-gold-outline btn-xxs" data-hof-card="${escapeHtml(rec.matchId)}" title="توليد بطاقة نتيجة PNG لهذه المباراة">
                ${uiIcon("camera")}<span>بطاقة النتيجة</span>
              </button>
              <button type="button" class="btn btn-danger-outline btn-xxs" data-hof-del="${escapeHtml(rec.matchId)}" title="حذف السجل">
                ${uiIcon("trash-2")}
              </button>
            </div>
          </div>
          <div class="hof-archive-teams">${scoresHtml}</div>
          <div class="hof-archive-foot">
            <span>${uiIcon("bar-chart-3")}<span>الأسئلة: <strong>${rec.totalQuestions}</strong></span></span>
            ${rec.highestSingleHit > 0 && rec.mode === "classic" ? `<span>${uiIcon("star")}<span>أكبر ضربة: <strong>+${rec.highestSingleHit}</strong></span></span>` : ""}
            ${rec.topCategory ? `<span>${uiIcon("target")}<span>${escapeHtml(rec.topCategory)}</span></span>` : ""}
          </div>
        `;

        const cardBtn = card.querySelector("[data-hof-card]");
        if (cardBtn) {
          cardBtn.addEventListener("click", () => openArchivedMatchResultCard(rec));
        }
        const delBtn = card.querySelector("[data-hof-del]");
        if (delBtn) {
          delBtn.addEventListener("click", () => {
            archiveStore.deleteMatch(rec.matchId);
            renderHallOfFameModal();
            showToast("🗑️ تم حذف سجل المباراة من الأرشيف", "info");
          });
        }
        dom.hofArchiveList.appendChild(card);
      });
    }
  }

  /* =========================================================
     المرحلة الرابعة — الحزمة التاسعة:
     التحكم اللاسلكي عبر QR Code + جرس السرعة + الرهان السري (Firebase RTDB)
     ========================================================= */

  function setWirelessFeedback(kind, msg) {
    if (!dom.wirelessRoomFeedback) return;
    if (!msg) {
      dom.wirelessRoomFeedback.hidden = true;
      dom.wirelessRoomFeedback.textContent = "";
      return;
    }
    dom.wirelessRoomFeedback.hidden = false;
    dom.wirelessRoomFeedback.className = `wireless-feedback-box is-${kind || "info"}`;
    dom.wirelessRoomFeedback.textContent = msg;
  }

  function populateFirebaseSettingsInputs() {
    if (!firebaseCfgStore) return;
    const cfg = firebaseCfgStore.getConfig();
    if (dom.fbApiKey) dom.fbApiKey.value = cfg.apiKey || "";
    if (dom.fbAuthDomain) dom.fbAuthDomain.value = cfg.authDomain || "";
    if (dom.fbDatabaseUrl) dom.fbDatabaseUrl.value = cfg.databaseURL || "";
    if (dom.fbProjectId) dom.fbProjectId.value = cfg.projectId || "";
    if (dom.fbAppId) dom.fbAppId.value = cfg.appId || "";
  }

  function readFirebaseSettingsFromForm() {
    return {
      apiKey: dom.fbApiKey ? dom.fbApiKey.value.trim() : "",
      authDomain: dom.fbAuthDomain ? dom.fbAuthDomain.value.trim() : "",
      databaseURL: dom.fbDatabaseUrl ? dom.fbDatabaseUrl.value.trim() : "",
      projectId: dom.fbProjectId ? dom.fbProjectId.value.trim() : "",
      appId: dom.fbAppId ? dom.fbAppId.value.trim() : ""
    };
  }

  function saveFirebaseSettingsFromForm() {
    if (!isAdminAllowed() || !firebaseCfgStore) return;
    const res = firebaseCfgStore.saveOverrideConfig(readFirebaseSettingsFromForm());
    if (!res.ok) {
      setWirelessFeedback("error", `❌ ${res.error}`);
      return;
    }
    setWirelessFeedback("success", "✅ تم حفظ إعدادات الاتصال بنجاح — يمكنك الآن اختبار الاتصال أو إنشاء غرفة.");
    showToast("💾 تم حفظ إعدادات الاتصال بنجاح", "success");
  }

  async function testFirebaseConnectionFromForm() {
    if (!isAdminAllowed() || !realtimeSync) return;
    const cfg = readFirebaseSettingsFromForm();
    setWirelessFeedback("info", "⏳ جاري اختبار الاتصال بالخادم...");
    if (dom.btnFbTestConn) dom.btnFbTestConn.disabled = true;
    const res = await realtimeSync.testConnection(cfg);
    if (dom.btnFbTestConn) dom.btnFbTestConn.disabled = false;
    if (res.ok) {
      setWirelessFeedback("success", `✅ ${res.message}`);
      showToast("🔌 تم التحقق من الاتصال بنجاح!", "success");
    } else {
      setWirelessFeedback("error", `❌ ${res.error}`);
    }
  }

  function openWirelessRoomModal() {
    if (!dom.wirelessRoomModal) return;
    if (isAdminAllowed()) {
      populateFirebaseSettingsInputs();
      if (firebaseCfgStore && !firebaseCfgStore.isConfigured() && !state.wireless.active) {
        state.wireless.settingsOpen = true;
      }
    } else {
      state.wireless.settingsOpen = false;
    }
    // تنظيف تلقائي صامت للغرف السابقة الخاملة (>24 ساعة) المملوكة لهذا الجهاز فقط
    if (realtimeSync && typeof realtimeSync.cleanupStaleOwnedRooms === "function") {
      realtimeSync.cleanupStaleOwnedRooms({ silent: true }).catch(() => {});
    }
    renderWirelessRoomModal();
    openModal(dom.wirelessRoomModal);
  }

  function closeWirelessRoomModal() {
    closeModal(dom.wirelessRoomModal);
  }

  function renderWirelessDiagnosticsUI(statsOverride = null) {
    const stats =
      statsOverride ||
      (realtimeSync && typeof realtimeSync.getSessionStats === "function"
        ? realtimeSync.getSessionStats()
        : state.wireless.stats);
    state.wireless.stats = stats || state.wireless.stats;
    if (dom.wirelessDiagnosticsBar) {
      dom.wirelessDiagnosticsBar.hidden = !state.wireless.active || !isAdminAllowed();
    }
    if (!state.wireless.active || !stats || !isAdminAllowed()) return;
    if (dom.wirelessDiagKb) dom.wirelessDiagKb.textContent = `${Number(stats.kbSent || 0).toFixed(2)} KB`;
    if (dom.wirelessDiagWrites) dom.wirelessDiagWrites.textContent = String(stats.writes || 0);
    if (dom.wirelessDiagSkipped) dom.wirelessDiagSkipped.textContent = String(stats.skippedWrites || 0);
  }

  function renderWirelessRoomModal() {
    const wl = state.wireless;
    const adminAllowed = isAdminAllowed();

    if (dom.wirelessSettingsPanel) {
      dom.wirelessSettingsPanel.hidden = !wl.settingsOpen || !adminAllowed;
    }
    if (dom.btnToggleWirelessSettings) {
      dom.btnToggleWirelessSettings.hidden = !adminAllowed;
      dom.btnToggleWirelessSettings.setAttribute("aria-expanded", String(Boolean(wl.settingsOpen && adminAllowed)));
    }

    if (dom.wirelessConnBadge) {
      if (!wl.active) {
        dom.wirelessConnBadge.className = "dual-status-pill is-single";
        dom.wirelessConnBadge.textContent = "⚪ الوضع المحلي (الغرفة غير مفعّلة)";
      } else if (wl.connected) {
        dom.wirelessConnBadge.className = "dual-status-pill is-connected";
        dom.wirelessConnBadge.textContent = "🟢 الغرفة متصلة وجاهزة";
      } else {
        dom.wirelessConnBadge.className = "dual-status-pill is-single";
        dom.wirelessConnBadge.textContent = "🟡 جاري إعادة الاتصال...";
      }
    }

    if (dom.btnOpenWirelessGameLabel) {
      dom.btnOpenWirelessGameLabel.textContent = wl.active ? `📡 ${wl.roomCode}` : "لاسلكي";
    }
    if (dom.btnOpenWirelessGame) {
      dom.btnOpenWirelessGame.classList.toggle("is-live", wl.active);
    }

    if (dom.wirelessRoomCodePill) dom.wirelessRoomCodePill.hidden = !wl.active;
    if (dom.wirelessRoomCodeText) dom.wirelessRoomCodeText.textContent = wl.roomCode || "------";
    if (dom.btnCreateWirelessRoom) dom.btnCreateWirelessRoom.hidden = wl.active;
    if (dom.btnCloseWirelessRoom) dom.btnCloseWirelessRoom.hidden = !wl.active;
    if (dom.wirelessQrGrid) dom.wirelessQrGrid.hidden = !wl.active;
    if (dom.wirelessBuzzerPanel) dom.wirelessBuzzerPanel.hidden = !wl.active;
    if (dom.wirelessDevicesPanel) dom.wirelessDevicesPanel.hidden = !wl.active;

    renderWirelessDiagnosticsUI();

    if (wl.active) {
      if (dom.wirelessHostQrBox && dom.wirelessHostQrMasked) {
        dom.wirelessHostQrBox.hidden = wl.hostQrHidden;
        dom.wirelessHostQrMasked.hidden = !wl.hostQrHidden;
        if (!wl.hostQrHidden && qrGenerator && wl.remoteUrl && dom.wirelessHostQrBox.dataset.qrUrl !== wl.remoteUrl) {
          dom.wirelessHostQrBox.dataset.qrUrl = wl.remoteUrl;
          dom.wirelessHostQrBox.innerHTML = qrGenerator.toSVG(wl.remoteUrl, {
            size: 196,
            margin: 3,
            ariaLabel: "رمز QR السري لريموت المقدّم"
          });
        }
      }
      if (dom.btnToggleHostQrPrivacy) {
        dom.btnToggleHostQrPrivacy.textContent = wl.hostQrHidden ? "👁️ إظهار QR المقدّم" : "🙈 إخفاء QR المقدّم";
      }
      if (dom.linkOpenRemoteTab) dom.linkOpenRemoteTab.href = wl.remoteUrl || "#";

      if (dom.wirelessPlayerQrBox && qrGenerator && wl.playerUrl && dom.wirelessPlayerQrBox.dataset.qrUrl !== wl.playerUrl) {
        dom.wirelessPlayerQrBox.dataset.qrUrl = wl.playerUrl;
        dom.wirelessPlayerQrBox.innerHTML = qrGenerator.toSVG(wl.playerUrl, {
          size: 196,
          margin: 3,
          ariaLabel: `رمز QR لانضمام الفرق للغرفة ${wl.roomCode}`
        });
      }
      if (dom.wirelessPlayerCodeBig) dom.wirelessPlayerCodeBig.textContent = wl.roomCode || "------";
      if (dom.linkOpenPlayerTab) dom.linkOpenPlayerTab.href = wl.playerUrl || "#";
      if (dom.btnToggleTvQr) {
        dom.btnToggleTvQr.textContent = wl.showQrOnTv ? "🙈 إخفاء QR من التلفزيون" : "📺 إظهار QR على التلفزيون";
      }

      renderWirelessConnectedTeamsUI();
      renderWirelessDevicesPanel();
    }

    renderWirelessBuzzerBars();
  }

  function getActiveWirelessTeamsForDisplay() {
    if (state.teams && state.teams.length >= 2) return state.teams;
    const names = getSetupTeamNames();
    return names.map((name, idx) => ({ id: `team-${idx}`, name }));
  }

  function renderWirelessConnectedTeamsUI() {
    if (!dom.wirelessConnectedTeams) return;
    const counts = {};
    Object.values(state.wireless.playersMap || {}).forEach((p) => {
      if (p && Number.isInteger(Number(p.teamIdx))) {
        const idx = Number(p.teamIdx);
        counts[idx] = (counts[idx] || 0) + 1;
      }
    });
    const teams = getActiveWirelessTeamsForDisplay();
    dom.wirelessConnectedTeams.innerHTML = teams
      .map((t, idx) => {
        const c = counts[idx] || 0;
        const dupWarn = c > 1 ? ` <span class="wireless-dup-badge" title="أكثر من جهاز متصل بنفس الفريق">⚠️</span>` : "";
        return `<span class="wireless-team-count-chip team-${idx + 1}${c > 1 ? " has-dup" : ""}"><span class="team-badge-dot team-${idx + 1}-dot"></span>${escapeHtml(t.name)}: <strong>${c} 📱</strong>${dupWarn}</span>`;
      })
      .join("");
  }

  function renderWirelessDevicesPanel() {
    const wl = state.wireless;
    if (dom.btnWirelessToggleLock) {
      dom.btnWirelessToggleLock.className = wl.joinLocked
        ? "btn btn-amber btn-sm"
        : "btn btn-secondary btn-sm";
      dom.btnWirelessToggleLock.textContent = wl.joinLocked
        ? "🔒 الانضمام مقفل — اضغط للفتح"
        : "🔓 قفل الانضمام للغرفة";
    }
    if (dom.btnWirelessToggleCap) {
      dom.btnWirelessToggleCap.className =
        wl.maxDevicesPerTeam === 1 ? "btn btn-primary btn-sm" : "btn btn-gold-outline btn-sm";
      dom.btnWirelessToggleCap.textContent =
        wl.maxDevicesPerTeam === 1
          ? "👤 حد الأجهزة: جهاز واحد لكل فريق"
          : "👥 حد الأجهزة لكل فريق: غير محدود";
    }

    const entries = Object.entries(wl.playersMap || {})
      .map(([devId, info]) => ({
        deviceId: (info && info.deviceId) || devId,
        teamIdx: Number.isInteger(Number(info && info.teamIdx)) ? Number(info.teamIdx) : 0,
        label: (info && info.label) || "جهاز متصل",
        teamName: (info && info.teamName) || ""
      }))
      .filter((d) => Boolean(d.deviceId));

    if (dom.wirelessDevicesCountPill) {
      dom.wirelessDevicesCountPill.textContent = `${entries.length} جهاز متصل`;
    }
    if (!dom.wirelessDevicesList) return;

    const teams = getActiveWirelessTeamsForDisplay();
    const grouped = teams.map((t, idx) => ({
      idx,
      name: t.name,
      devices: entries.filter((d) => d.teamIdx === idx)
    }));

    dom.wirelessDevicesList.innerHTML = grouped
      .map((g) => {
        const hasDup = g.devices.length > 1;
        const rowsHtml =
          g.devices.length === 0
            ? `<div class="wireless-device-empty">لا توجد أجهزة متصلة بهذا الفريق حالياً</div>`
            : g.devices
                .map(
                  (d) => `
                <div class="wireless-device-row">
                  <div class="wireless-device-meta">
                    <span class="wireless-device-online-dot" aria-hidden="true"></span>
                    <strong class="wireless-device-label">${escapeHtml(d.label)}</strong>
                    <span class="wireless-device-id">${escapeHtml(d.deviceId.slice(-6))}</span>
                  </div>
                  <button
                    type="button"
                    class="btn btn-danger-outline btn-xxs"
                    data-kick-device="${escapeHtml(d.deviceId)}"
                    title="طرد هذا الجهاز من الغرفة"
                  >
                    🚫 طرد
                  </button>
                </div>
              `
                )
                .join("");

        return `
          <div class="wireless-device-team-group team-${g.idx + 1}${hasDup ? " has-dup" : ""}">
            <div class="wireless-device-team-head">
              <div class="wireless-device-team-title">
                <span class="team-badge-dot team-${g.idx + 1}-dot"></span>
                <strong>${escapeHtml(g.name)}</strong>
                <span class="wireless-device-count-badge">${g.devices.length} 📱</span>
              </div>
              ${hasDup ? `<span class="wireless-dup-warning">⚠️ أكثر من جهاز بنفس الفريق</span>` : ""}
            </div>
            <div class="wireless-device-team-rows">${rowsHtml}</div>
          </div>
        `;
      })
      .join("");

    dom.wirelessDevicesList.querySelectorAll("[data-kick-device]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const devId = btn.dataset.kickDevice;
        if (devId) kickWirelessDevice(devId);
      });
    });
  }

  async function toggleWirelessJoinLock() {
    if (!state.wireless.active || !realtimeSync) return;
    state.wireless.joinLocked = !state.wireless.joinLocked;
    await realtimeSync.updateRoomControl({ joinLocked: state.wireless.joinLocked });
    renderWirelessDevicesPanel();
    broadcastLiveDisplayState();
    showToast(
      state.wireless.joinLocked
        ? "🔒 تم قفل الانضمام للغرفة (الأجهزة المسجّلة مسبقاً تستمر بالعمل)"
        : "🔓 تم فتح الانضمام للغرفة للأجهزة الجديدة",
      "info"
    );
  }

  async function toggleWirelessMaxDevicesPerTeam(explicitVal = null) {
    if (!state.wireless.active || !realtimeSync) return;
    const nextVal =
      explicitVal === 0 || explicitVal === 1
        ? explicitVal
        : state.wireless.maxDevicesPerTeam === 1
          ? 0
          : 1;
    state.wireless.maxDevicesPerTeam = nextVal;
    await realtimeSync.updateRoomControl({ maxDevicesPerTeam: nextVal });
    renderWirelessDevicesPanel();
    broadcastLiveDisplayState();
    showToast(
      nextVal === 1
        ? "👤 تم تفعيل حد جهاز واحد فقط لكل فريق"
        : "👥 تم إلغاء حد الأجهزة (غير محدود لكل فريق)",
      "info"
    );
  }

  async function kickWirelessDevice(deviceId) {
    if (!state.wireless.active || !realtimeSync || !deviceId) return;
    const info = state.wireless.playersMap && state.wireless.playersMap[deviceId];
    const label = (info && info.label) || "الجهاز";
    const res = await realtimeSync.kickPlayer(deviceId);
    if (res && res.ok) {
      if (state.wireless.playersMap && state.wireless.playersMap[deviceId]) {
        delete state.wireless.playersMap[deviceId];
      }
      renderWirelessConnectedTeamsUI();
      renderWirelessDevicesPanel();
      showToast(`🚫 تم طرد «${label}» من الغرفة فوراً`, "warning");
    } else {
      showToast((res && res.error) || "تعذّر طرد الجهاز", "warning");
    }
  }

  function canUseAllPlayForCurrentQuestion() {
    return Boolean(
      state.currentQ &&
        !state.currentQ.isCharades &&
        !state.currentQ.isDailyDouble &&
        !state.currentQ.revealed
    );
  }

  function resetAllPlayState(clearRemote = false) {
    const prevQId = state.wireless.allPlay && state.wireless.allPlay.questionId;
    state.wireless.allPlay = {
      active: false,
      phase: "idle",
      questionId: "",
      answers: {},
      judgments: {}
    };
    if (clearRemote && realtimeSync && prevQId && typeof realtimeSync.clearAllPlayAnswers === "function") {
      realtimeSync.clearAllPlayAnswers(prevQId);
    }
    renderAllPlayHostPanel();
  }

  function buildPublicAllPlayPayload() {
    const ap = state.wireless.allPlay;
    if (!ap || !ap.active) return null;
    const submittedTeamIndices = [];
    Object.keys(ap.answers || {}).forEach((k) => {
      const idx = Number(k);
      const entry = ap.answers[k];
      if (Number.isInteger(idx) && entry && String(entry.text || "").trim()) {
        submittedTeamIndices.push(idx);
      }
    });
    const payload = {
      active: true,
      phase: ap.phase === "revealed" ? "revealed" : "open",
      questionId: ap.questionId || "",
      submittedTeamIndices
    };
    if (ap.phase === "revealed") {
      payload.revealedAnswers = state.teams.map((t, idx) => {
        const ans = ap.answers[idx];
        const j = ap.judgments[idx];
        return {
          teamIdx: idx,
          teamName: t.name,
          text: ans && ans.text ? String(ans.text) : "",
          correct: j === true ? true : j === false ? false : null
        };
      });
    }
    return payload;
  }

  function openAllPlayForCurrentQuestion() {
    if (!state.currentQ) return;
    if (state.currentQ.isCharades) {
      showToast("وضع «الكل يجاوب» غير متاح لأسئلة التمثيل «من غير كلام»", "warning");
      return;
    }
    if (state.currentQ.isDailyDouble) {
      showToast("وضع «الكل يجاوب» غير متاح للمربعات الذهبية المخفية", "warning");
      return;
    }
    const qId = String(state.currentQ.question.id || `q_${Date.now()}`);
    state.wireless.allPlay = {
      active: true,
      phase: "open",
      questionId: qId,
      answers: {},
      judgments: {}
    };
    if (realtimeSync && state.wireless.active && typeof realtimeSync.clearAllPlayAnswers === "function") {
      realtimeSync.clearAllPlayAnswers(qId);
    }
    if (!state.timerRunning) {
      if (state.timerMode === "unlimited" || state.timerRemaining <= 0) {
        state.timerMax = 45;
        state.timerRemaining = 45;
        state.timerMode = "main";
      }
      startTimerInterval();
    }
    renderAllPlayHostPanel();
    broadcastLiveDisplayState();
    showToast("📝 تم فتح وضع «الكل يجاوب» — الفرق تكتب إجاباتها الآن!", "success");
  }

  function handleIncomingAllPlayAnswers(allMap) {
    const ap = state.wireless.allPlay;
    if (!ap || !ap.active || !ap.questionId || !allMap || typeof allMap !== "object") return;
    const cleanKey = String(ap.questionId).replace(/[.#$\[\]\/]/g, "_");
    const qBucket = allMap[cleanKey] || allMap[ap.questionId];
    if (!qBucket || typeof qBucket !== "object") return;

    let changed = false;
    Object.values(qBucket).forEach((entry) => {
      if (!entry || typeof entry !== "object") return;
      const idx = Number(entry.teamIdx);
      const txt = typeof entry.text === "string" ? entry.text.trim().slice(0, 140) : "";
      if (!Number.isInteger(idx) || idx < 0 || idx >= state.teams.length || !txt) return;
      const prev = ap.answers[idx];
      if (!prev || prev.text !== txt || prev.submittedAt !== entry.submittedAt) {
        ap.answers[idx] = {
          teamIdx: idx,
          text: txt,
          submittedAt: entry.submittedAt || Date.now(),
          manual: false
        };
        changed = true;
      }
    });

    if (changed) {
      renderAllPlayHostPanel();
      broadcastLiveDisplayState();
    }
  }

  function revealAllPlayAnswers() {
    const ap = state.wireless.allPlay;
    if (!ap || !ap.active) return;
    stopTimerInterval();
    state.timerRunning = false;
    ap.phase = "revealed";
    state.teams.forEach((_t, idx) => {
      if (ap.judgments[idx] === undefined) ap.judgments[idx] = null;
    });
    if (state.currentQ && !state.currentQ.revealed) {
      revealAnswer(false);
    }
    renderAllPlayHostPanel();
    broadcastLiveDisplayState();
  }

  function setAllPlayJudgment(teamIdx, isCorrect) {
    const ap = state.wireless.allPlay;
    if (!ap || !ap.active || ap.phase !== "revealed") return;
    const idx = Number(teamIdx);
    if (!Number.isInteger(idx) || idx < 0 || idx >= state.teams.length) return;
    ap.judgments[idx] = Boolean(isCorrect);
    renderAllPlayHostPanel();
    broadcastLiveDisplayState();
  }

  function setManualAllPlayAnswer(teamIdx, text) {
    const ap = state.wireless.allPlay;
    if (!ap || !ap.active) return;
    const idx = Number(teamIdx);
    if (!Number.isInteger(idx) || idx < 0 || idx >= state.teams.length) return;
    const clean = String(text || "").trim().slice(0, 140);
    if (clean) {
      ap.answers[idx] = { teamIdx: idx, text: clean, submittedAt: Date.now(), manual: true };
    } else {
      delete ap.answers[idx];
    }
    broadcastLiveDisplayState();
  }

  function commitAllPlayAwards() {
    const ap = state.wireless.allPlay;
    const cq = state.currentQ;
    if (!ap || !ap.active || !cq) return;

    const ownerIdx = cq.activeTeamAtOpen;
    const ownerPts = computeEffectiveQuestionPoints(cq); // يشمل 2x لصاحب الدور فقط
    const otherPts = computeDiscountedBasePoints(cq); // بدون 2x لبقية الفرق
    const awards = [];
    const awardedNames = [];

    state.teams.forEach((team, idx) => {
      if (ap.judgments[idx] === true) {
        const pts = idx === ownerIdx ? ownerPts : otherPts;
        awards.push({ teamIdx: idx, points: pts });
        awardedNames.push(`${team.name} (+${pts})`);
      }
    });

    const label =
      awardedNames.length > 0
        ? `الكل يجاوب: ${awardedNames.join("، ")}`
        : "الكل يجاوب: بدون نقاط";

    if (realtimeSync && state.wireless.active && ap.questionId && typeof realtimeSync.clearAllPlayAnswers === "function") {
      realtimeSync.clearAllPlayAnswers(ap.questionId);
    }

    commitQuestionResolution({
      multiAwards: awards,
      actionType: "all-play",
      undoLabel: label,
      showBriefAnswerPreview: false
    });

    if (window.SeenJeemAudio) {
      if (awards.length > 0) window.SeenJeemAudio.playCorrect();
      else window.SeenJeemAudio.playWrong();
    }
    showToast(
      awards.length > 0 ? `✔️ تم اعتماد نقاط الكل يجاوب: ${awardedNames.join(" • ")}` : "تم إغلاق سؤال «الكل يجاوب» دون نقاط",
      awards.length > 0 ? "success" : "info"
    );
  }

  function renderAllPlayHostPanel() {
    if (!dom.allPlayHostPanel) return;
    const ap = state.wireless.allPlay;
    if (!ap || !ap.active || !state.currentQ) {
      dom.allPlayHostPanel.hidden = true;
      dom.allPlayHostPanel.innerHTML = "";
      return;
    }

    dom.allPlayHostPanel.hidden = false;
    const cq = state.currentQ;
    const ownerPts = computeEffectiveQuestionPoints(cq);
    const otherPts = computeDiscountedBasePoints(cq);
    const subCount = state.teams.filter((_t, i) => ap.answers[i] && ap.answers[i].text).length;

    if (ap.phase === "open") {
      dom.allPlayHostPanel.innerHTML = `
        <div class="allplay-panel-head">
          <strong>📝 وضع «الكل يجاوب» مفتوح (${subCount} / ${state.teams.length} أرسلوا)</strong>
          <div class="allplay-head-actions">
            <button type="button" id="btn-allplay-reveal" class="btn btn-amber btn-xs">🔒 إغلاق وكشف الإجابات</button>
            <button type="button" id="btn-allplay-cancel" class="btn btn-ghost btn-xxs">إلغاء</button>
          </div>
        </div>
        <div class="allplay-teams-list">
          ${state.teams
            .map((team, idx) => {
              const ans = ap.answers[idx];
              return `
                <div class="allplay-team-row team-${idx + 1}">
                  <div class="allplay-team-info">
                    <strong>${escapeHtml(team.name)}</strong>
                    <span class="allplay-status-pill ${ans ? "is-sent" : ""}">${ans ? "✅ تم الاستلام" : "⏳ بانتظار الإجابة"}</span>
                  </div>
                  <input
                    type="text"
                    class="text-input allplay-manual-input"
                    data-ap-manual-idx="${idx}"
                    value="${escapeHtml(ans ? ans.text : "")}"
                    placeholder="إدخال يدوي (للفريق بدون هاتف)..."
                    maxlength="140"
                    autocomplete="off"
                  />
                </div>
              `;
            })
            .join("")}
        </div>
      `;
    } else {
      dom.allPlayHostPanel.innerHTML = `
        <div class="allplay-panel-head">
          <strong>📋 تقييم إجابات «الكل يجاوب» (اختر الفرق الصحيحة ثم اعتمد النقاط)</strong>
          <button type="button" id="btn-allplay-commit" class="btn btn-steal-win btn-xs">✔️ اعتماد النقاط</button>
        </div>
        <div class="allplay-teams-list">
          ${state.teams
            .map((team, idx) => {
              const ans = ap.answers[idx];
              const j = ap.judgments[idx];
              const pts = idx === cq.activeTeamAtOpen ? ownerPts : otherPts;
              return `
                <div class="allplay-team-row is-revealed team-${idx + 1}${j === true ? " is-ok" : j === false ? " is-bad" : ""}">
                  <div class="allplay-team-info">
                    <strong>${escapeHtml(team.name)} <small>(+${pts}${idx === cq.activeTeamAtOpen && cq.doubleActive ? " ⚡2x" : ""})</small></strong>
                    <input
                      type="text"
                      class="text-input allplay-manual-input"
                      data-ap-manual-idx="${idx}"
                      value="${escapeHtml(ans ? ans.text : "")}"
                      placeholder="— لم تُرسل إجابة (يمكن كتابتها يدوياً) —"
                      maxlength="140"
                      autocomplete="off"
                    />
                  </div>
                  <div class="allplay-judge-btns">
                    <button type="button" class="btn btn-xs ${j === true ? "btn-steal-win" : "btn-secondary"}" data-ap-judge-idx="${idx}" data-ap-judge-val="1">✅ صح</button>
                    <button type="button" class="btn btn-xs ${j === false ? "btn-danger-outline active" : "btn-ghost"}" data-ap-judge-idx="${idx}" data-ap-judge-val="0">❌ خطأ</button>
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      `;
    }

    const btnRev = dom.allPlayHostPanel.querySelector("#btn-allplay-reveal");
    if (btnRev) btnRev.addEventListener("click", revealAllPlayAnswers);
    const btnCancel = dom.allPlayHostPanel.querySelector("#btn-allplay-cancel");
    if (btnCancel) {
      btnCancel.addEventListener("click", () => {
        resetAllPlayState(true);
        broadcastLiveDisplayState();
      });
    }
    const btnCommit = dom.allPlayHostPanel.querySelector("#btn-allplay-commit");
    if (btnCommit) btnCommit.addEventListener("click", commitAllPlayAwards);

    dom.allPlayHostPanel.querySelectorAll("[data-ap-manual-idx]").forEach((inp) => {
      inp.addEventListener("change", () => {
        setManualAllPlayAnswer(Number(inp.dataset.apManualIdx), inp.value);
      });
    });
    dom.allPlayHostPanel.querySelectorAll("[data-ap-judge-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        setAllPlayJudgment(Number(btn.dataset.apJudgeIdx), btn.dataset.apJudgeVal === "1");
      });
    });
  }

  function renderWirelessBuzzerBars() {
    const wl = state.wireless;
    const bz = wl.buzzer;

    if (dom.wirelessBuzzerHostBar) {
      dom.wirelessBuzzerHostBar.hidden = !wl.active;
    }
    if (dom.btnAllPlayOpen) {
      dom.btnAllPlayOpen.hidden = !canUseAllPlayForCurrentQuestion();
    }

    let summaryText = "🔒 مقفل";
    if (bz.state === "open") {
      summaryText = "🔔 مفتوح الآن للفرق — بانتظار أسرع ضغطة!";
    } else if (bz.state === "buzzed" && bz.winnerTeamName) {
      const deltaTxt =
        bz.runnerUpDeltaMs !== null && bz.runnerUpDeltaMs !== undefined
          ? ` (+${bz.runnerUpDeltaMs}ms عن الثاني)`
          : "";
      summaryText = `🏆 الأسرع: ${bz.winnerTeamName}${deltaTxt}`;
    }

    if (dom.wbStatusText) dom.wbStatusText.textContent = summaryText;
    if (dom.wirelessBuzzerStatePill) {
      dom.wirelessBuzzerStatePill.textContent =
        bz.state === "open" ? "🔔 مفتوح" : bz.state === "buzzed" ? `🏆 ${bz.winnerTeamName}` : "🔒 مقفل";
    }
    if (dom.wirelessBuzzerResultBox) {
      dom.wirelessBuzzerResultBox.textContent = summaryText;
    }
  }

  function buildWirelessHostPrivatePayload() {
    const priv = {
      dailyDoubleKeys: [],
      questionText: null,
      answerText: null,
      hintText: null,
      explanationText: null,
      blitzAnswer: null,
      csoloWord: null,
      csoloExp: null,
      finalAnswer: null,
      receivedWagers: state.wireless.receivedWagers || {},
      allPlayAnswers: state.wireless.allPlay && state.wireless.allPlay.active ? state.wireless.allPlay.answers : {},
      allPlayJudgments: state.wireless.allPlay && state.wireless.allPlay.active ? state.wireless.allPlay.judgments : {}
    };

    if (Array.isArray(state.boardCategories)) {
      state.boardCategories.forEach((bc, catIdx) => {
        ["rightColumn", "leftColumn"].forEach((colKey) => {
          (bc[colKey] || []).forEach((slot, slotIdx) => {
            if (slot && slot.isDailyDouble && !slot.played) {
              priv.dailyDoubleKeys.push(`${catIdx}:${colKey}:${slotIdx}`);
            }
          });
        });
      });
    }

    if (state.currentQ && state.currentQ.question) {
      const q = state.currentQ.question;
      priv.questionText = q.question || "";
      priv.answerText = q.answer || "";
      priv.hintText = q.hint || "";
      priv.explanationText = q.explanation || "";
    }

    if (state.blitz && state.blitz.currentQuestion) {
      priv.blitzAnswer = state.blitz.currentQuestion.answer || "";
    }

    if (state.charadesSolo && state.charadesSolo.currentCard) {
      priv.csoloWord = state.charadesSolo.currentCard.answer || "";
      priv.csoloExp = state.charadesSolo.currentCard.explanation || "";
    }

    if (state.finalRound && state.finalRound.question) {
      priv.finalAnswer = state.finalRound.question.answer || "";
    }

    if (
      window.SeenJeemAudioChallengeMode &&
      typeof window.SeenJeemAudioChallengeMode.isOpen === "function" &&
      window.SeenJeemAudioChallengeMode.isOpen() &&
      typeof window.SeenJeemAudioChallengeMode.buildHostPrivatePayload === "function"
    ) {
      priv.audioChallenge = window.SeenJeemAudioChallengeMode.buildHostPrivatePayload();
    }

    return priv;
  }

  function publishWirelessSnapshot(rawSnapshot) {
    if (!state.wireless.active || !realtimeSync || !realtimeSync.isActive()) return;
    // تطبيق تنقية Anti-Spoiler الصارمة قبل الإرسال إلى Firebase RTDB
    const cleanPublic =
      liveSync && typeof liveSync.enforceAntiSpoiler === "function"
        ? liveSync.enforceAntiSpoiler(rawSnapshot)
        : rawSnapshot;
    cleanPublic.buzzer = { ...state.wireless.buzzer };
    const hostPrivate = buildWirelessHostPrivatePayload();
    realtimeSync.publishStates(cleanPublic, hostPrivate);
  }

  async function createWirelessRoom() {
    if (!realtimeSync) return;
    if (!firebaseCfgStore || !firebaseCfgStore.isConfigured()) {
      state.wireless.settingsOpen = true;
      renderWirelessRoomModal();
      setWirelessFeedback("warning", "⚠️ خدمة اللعب عبر الهواتف غير جاهزة حالياً — تأكد من الاتصال بالإنترنت.");
      return;
    }

    setWirelessFeedback("info", "⏳ جاري إنشاء الغرفة اللاسلكية وتوليد رموز QR المحلية...");
    if (dom.btnCreateWirelessRoom) dom.btnCreateWirelessRoom.disabled = true;

    try {
      const info = await realtimeSync.createRoom({
        onCommand: (cmd) => handleRemoteHostCommand(cmd),
        onBuzzes: (allBuzzes) => handleIncomingBuzzes(allBuzzes),
        onWagers: (allWagers) => handleIncomingWagers(allWagers),
        onPlayers: (playersMap) => handleIncomingPlayers(playersMap),
        onAllPlayAnswers: (allMap) => handleIncomingAllPlayAnswers(allMap),
        onConnectionState: (isConn) => {
          state.wireless.connected = isConn;
          renderWirelessRoomModal();
        },
        onStatsUpdate: (stats) => {
          renderWirelessDiagnosticsUI(stats);
        }
      });

      state.wireless.active = true;
      state.wireless.connected = true;
      state.wireless.roomCode = info.roomCode;
      state.wireless.hostToken = info.hostToken;
      state.wireless.remoteUrl = info.remoteUrl;
      state.wireless.playerUrl = info.playerUrl;
      state.wireless.hostQrHidden = false;
      state.wireless.settingsOpen = false;
      state.wireless.joinLocked = false;
      state.wireless.maxDevicesPerTeam = 0;
      state.wireless.stats = realtimeSync.getSessionStats();
      state.wireless.buzzer = {
        state: "locked",
        roundId: "",
        winnerTeamIdx: null,
        winnerTeamName: "",
        runnerUpDeltaMs: null
      };

      setWirelessFeedback("success", `✅ تم إنشاء الغرفة ${info.roomCode} بنجاح — امسح QR المقدّم بهاتفك ثم أخفه قبل عرض الشاشة للاعبين.`);
      renderWirelessRoomModal();
      broadcastLiveDisplayState();
      showToast(`📡 الغرفة اللاسلكية ${info.roomCode} جاهزة الآن!`, "success");
    } catch (err) {
      const msg = window.AlMaidanFriendlyError
        ? window.AlMaidanFriendlyError(err, "تعذّر إنشاء الغرفة حالياً، يرجى المحاولة مرة أخرى.")
        : "تعذّر إنشاء الغرفة حالياً، يرجى المحاولة مرة أخرى.";
      setWirelessFeedback("error", `❌ ${msg}`);
    } finally {
      if (dom.btnCreateWirelessRoom) dom.btnCreateWirelessRoom.disabled = false;
    }
  }

  async function closeWirelessRoom() {
    if (!realtimeSync) return;
    await realtimeSync.closeRoom();
    state.wireless.active = false;
    state.wireless.connected = false;
    state.wireless.roomCode = "";
    state.wireless.hostToken = "";
    state.wireless.remoteUrl = "";
    state.wireless.playerUrl = "";
    state.wireless.showQrOnTv = false;
    state.wireless.joinLocked = false;
    state.wireless.maxDevicesPerTeam = 0;
    state.wireless.stats = { writes: 0, skippedWrites: 0, bytesSent: 0, kbSent: 0, mediaUploads: 0 };
    state.wireless.playersMap = {};
    state.wireless.receivedWagers = {};
    state.wireless.buzzer = {
      state: "locked",
      roundId: "",
      winnerTeamIdx: null,
      winnerTeamName: "",
      runnerUpDeltaMs: null
    };
    setWirelessFeedback("info", "تم إغلاق الغرفة وفصل الأجهزة المتصلة بنجاح.");
    renderWirelessRoomModal();
    broadcastLiveDisplayState();
    showToast("🔴 تم إغلاق وحذف الغرفة اللاسلكية", "info");
  }

  function openSpeedBuzzer() {
    if (!state.wireless.active) return;
    const roundId = `bz_${Date.now().toString(36)}`;
    state.wireless.buzzer = {
      state: "open",
      roundId,
      winnerTeamIdx: null,
      winnerTeamName: "",
      runnerUpDeltaMs: null
    };
    if (realtimeSync) realtimeSync.clearBuzzRound(roundId);
    renderWirelessBuzzerBars();
    broadcastLiveDisplayState();
    showToast("🔔 تم فتح جرس السرعة لجميع الفرق!", "info");
  }

  function lockSpeedBuzzer() {
    if (!state.wireless.active) return;
    state.wireless.buzzer.state = "locked";
    renderWirelessBuzzerBars();
    broadcastLiveDisplayState();
  }

  function resetSpeedBuzzer() {
    if (!state.wireless.active) return;
    const prevRound = state.wireless.buzzer.roundId;
    state.wireless.buzzer = {
      state: "locked",
      roundId: "",
      winnerTeamIdx: null,
      winnerTeamName: "",
      runnerUpDeltaMs: null
    };
    if (realtimeSync && prevRound) realtimeSync.clearBuzzRound(prevRound);
    renderWirelessBuzzerBars();
    broadcastLiveDisplayState();
  }

  function handleIncomingBuzzes(allBuzzes) {
    if (!state.wireless.active) return;
    const bz = state.wireless.buzzer;
    if (!bz.roundId || (bz.state !== "open" && bz.state !== "buzzed")) return;

    const roundEntries = allBuzzes && allBuzzes[bz.roundId];
    if (!roundEntries || typeof roundEntries !== "object") return;

    const sorted = Object.values(roundEntries)
      .filter((e) => e && typeof e.ts === "number")
      .sort((a, b) => a.ts - b.ts);

    if (sorted.length === 0) return;

    const first = sorted[0];
    const second = sorted[1] || null;
    const deltaMs = second ? Math.max(0, Math.round(second.ts - first.ts)) : null;
    const wasOpen = bz.state === "open";

    state.wireless.buzzer = {
      state: "buzzed",
      roundId: bz.roundId,
      winnerTeamIdx: Number(first.teamIdx),
      winnerTeamName: first.teamName || (state.teams[first.teamIdx] && state.teams[first.teamIdx].name) || "فريق",
      runnerUpDeltaMs: deltaMs
    };

    if (wasOpen) {
      if (window.SeenJeemAudio && typeof window.SeenJeemAudio.playBuzzerWin === "function") {
        window.SeenJeemAudio.playBuzzerWin();
      }
      if (
        window.SeenJeemAudioChallengeMode &&
        typeof window.SeenJeemAudioChallengeMode.isOpen === "function" &&
        window.SeenJeemAudioChallengeMode.isOpen() &&
        typeof window.SeenJeemAudioChallengeMode.onWirelessBuzz === "function"
      ) {
        window.SeenJeemAudioChallengeMode.onWirelessBuzz(state.wireless.buzzer);
      }
      showToast(`🔔 الأسرع بالجرس: ${state.wireless.buzzer.winnerTeamName}!`, "success");
    }

    renderWirelessBuzzerBars();
    broadcastLiveDisplayState();
  }

  function handleIncomingWagers(allWagers) {
    if (!state.wireless.active || !state.finalRound) return;
    const fr = state.finalRound;
    const roundKey = `r${fr.roundNumber || 1}`;
    const roundWagers = (allWagers && allWagers[roundKey]) || {};
    state.wireless.receivedWagers = roundWagers;

    let changed = false;
    Object.keys(roundWagers).forEach((teamKey) => {
      const entry = roundWagers[teamKey];
      if (!entry || !Number.isInteger(Number(entry.teamIdx))) return;
      const idx = Number(entry.teamIdx);
      if (fr.wagers && fr.wagers[idx]) {
        const clamped = Math.max(0, Math.min(fr.wagers[idx].maxWager, Math.round(Number(entry.amount) || 0)));
        if (fr.phase === "wager") {
          if (fr.wagers[idx].amount !== clamped || fr.wagers[idx].locked !== Boolean(entry.locked)) {
            fr.wagers[idx].amount = clamped;
            fr.wagers[idx].locked = Boolean(entry.locked);
            changed = true;
          }
        }
      }
    });

    if (changed) {
      renderFinalRoundModal();
      persistActiveMatch();
    } else {
      broadcastLiveDisplayState();
    }
  }

  function handleIncomingPlayers(playersMap) {
    const cleanMap = playersMap && typeof playersMap === "object" ? playersMap : {};
    state.wireless.playersMap = cleanMap;
    // اعتماد الأجهزة المنضمة أثناء فتح الغرفة كي تستمر بسلاسة بعد تفعيل القفل وعند تحديث الصفحة
    if (!state.wireless.joinLocked && realtimeSync && typeof realtimeSync.approveDevice === "function") {
      Object.keys(cleanMap).forEach((devId) => {
        if (devId) realtimeSync.approveDevice(devId);
      });
    }
    renderWirelessConnectedTeamsUI();
    renderWirelessDevicesPanel();
  }

  function handleRemoteHostCommand(cmd) {
    if (!cmd || typeof cmd.type !== "string") return;
    const p = cmd.payload && typeof cmd.payload === "object" ? cmd.payload : {};

    switch (cmd.type) {
      case "OPEN_CELL":
        if (dom.gameScreen.classList.contains("active") && !state.currentQ) {
          openQuestionModal(Number(p.catIdx), p.colKey === "leftColumn" ? "leftColumn" : "rightColumn", Number(p.slotIdx));
        }
        break;
      case "TOGGLE_DOUBLE_ARM":
        toggleArmDoublePoints(state.activeTurn);
        break;
      case "REVEAL_HINT":
        useQuestionHint();
        break;
      case "REVEAL_ANSWER":
        revealAnswer(false);
        break;
      case "AWARD_TEAM":
        if (state.currentQ && state.currentQ.isDailyDouble && typeof p.dailyDoubleSuccess === "boolean") {
          resolveDailyDouble(p.dailyDoubleSuccess);
        } else {
          awardQuestion(p.teamIdx === null || p.teamIdx === undefined ? null : Number(p.teamIdx));
        }
        break;
      case "WRONG_ANSWER":
        handleWrongAnswerClick();
        break;
      case "OPEN_STEAL":
        openStealPhase();
        break;
      case "STEAL_RESULT":
        if (p.skip) closeWithoutPointsAndReveal();
        else resolveSteal(Boolean(p.success));
        break;
      case "SWAP_QUESTION":
        swapCurrentQuestion();
        break;
      case "TOGGLE_TIMER":
        toggleTimer();
        break;
      case "RESET_TIMER":
        if (dom.btnTimerReset && !dom.btnTimerReset.disabled) dom.btnTimerReset.click();
        break;
      case "SET_DAILY_DOUBLE_WAGER":
        if (state.currentQ && state.currentQ.isDailyDouble && state.currentQ.dailyDoublePhase === "wager") {
          if (dom.ddWagerInput && Number.isFinite(Number(p.wager))) {
            dom.ddWagerInput.value = String(Math.round(Number(p.wager)));
          }
          lockDailyDoubleWager();
        }
        break;
      case "PLAY_SFX":
        if (typeof p.sfx === "string") triggerSoundboardEffect(p.sfx);
        break;
      case "TOGGLE_INTERMISSION":
        if (state.intermission && state.intermission.active) stopIntermission(false);
        else startIntermission(state.intermission ? state.intermission.message : "", 0);
        break;
      case "REFEREE_ACTION":
        if (p.setTurn && Number.isInteger(Number(p.teamIdx))) {
          setActiveTurnManually(Number(p.teamIdx));
        } else if (Number.isInteger(Number(p.teamIdx)) && Number(p.delta)) {
          adjustScore(Number(p.teamIdx), Number(p.delta), true);
        }
        break;
      case "UNDO":
        if (dom.questionModal.classList.contains("open") && state.currentQ) {
          performInModalUndo();
        } else {
          const wasWirelessOpen = dom.wirelessRoomModal && dom.wirelessRoomModal.classList.contains("open");
          if (wasWirelessOpen) closeWirelessRoomModal();
          performUndo();
          if (wasWirelessOpen) openWirelessRoomModal();
        }
        break;
      case "BUZZER_OPEN":
        openSpeedBuzzer();
        break;
      case "BUZZER_LOCK":
        lockSpeedBuzzer();
        break;
      case "BUZZER_RESET":
        resetSpeedBuzzer();
        break;
      case "ALLPLAY_OPEN":
        openAllPlayForCurrentQuestion();
        break;
      case "ALLPLAY_REVEAL":
        revealAllPlayAnswers();
        break;
      case "ALLPLAY_TOGGLE_JUDGE":
        setAllPlayJudgment(Number(p.teamIdx), Boolean(p.correct));
        break;
      case "ALLPLAY_COMMIT":
        commitAllPlayAwards();
        break;
      case "DIFF_INCREMENT":
        incrementDifference();
        break;
      case "DIFF_DECREMENT":
        decrementDifference();
        break;
      case "DIFF_RESET":
        resetDifferences();
        break;
      case "AUDIO_PLAY":
        sendAudioChallengeAction("PLAY");
        break;
      case "AUDIO_PAUSE":
        sendAudioChallengeAction("PAUSE");
        break;
      case "AUDIO_REPLAY":
        sendAudioChallengeAction("REPLAY");
        break;
      case "AUDIO_TEASER_5S":
        sendAudioChallengeAction("TEASER_5S", { seconds: 5 });
        break;
      case "AUDIO_SEEK":
        sendAudioChallengeAction("SEEK", { seconds: Number(p.seconds) || 0 });
        break;
      case "AUDIO_CHALLENGE_MODE_ACTION":
        if (
          window.SeenJeemAudioChallengeMode &&
          typeof window.SeenJeemAudioChallengeMode.handleRemoteCommand === "function"
        ) {
          window.SeenJeemAudioChallengeMode.handleRemoteCommand(p);
        }
        break;
      case "TOGGLE_JOIN_LOCK":
        toggleWirelessJoinLock();
        break;
      case "SET_MAX_DEVICES_PER_TEAM":
        toggleWirelessMaxDevicesPerTeam(p.maxDevicesPerTeam === 1 ? 1 : p.maxDevicesPerTeam === 0 ? 0 : null);
        break;
      case "KICK_PLAYER":
        if (typeof p.deviceId === "string" && p.deviceId.trim()) {
          kickWirelessDevice(p.deviceId.trim());
        }
        break;
      case "BLITZ_ACTION":
        if (p.action === "correct" || p.action === "skip" || p.action === "wrong") handleBlitzJudge(p.action);
        else if (p.action === "pause") toggleBlitzPause();
        else if (p.action === "begin") beginBlitzTurn();
        else if (p.action === "next") advanceBlitzTurn();
        break;
      case "CHARADES_ACTION":
        if (p.action === "guessed") handleCsoloGuessed();
        else if (p.action === "skip") handleCsoloSkip();
        else if (p.action === "hint") handleCsoloHint();
        else if (p.action === "pause") toggleCsoloPause();
        else if (p.action === "begin") beginCsoloTurn();
        else if (p.action === "next") advanceCsoloTurn();
        break;
      case "FINAL_ROUND_ACTION":
        if (!state.finalRound) break;
        if (p.action === "start-question") {
          state.finalRound.participantIndices.forEach((idx) => {
            if (state.finalRound.wagers[idx]) state.finalRound.wagers[idx].locked = true;
          });
          proceedToFinalQuestionPhase();
        } else if (p.action === "judge" && Number.isInteger(Number(p.teamIdx))) {
          state.finalRound.judgments[Number(p.teamIdx)] = p.correct ? "correct" : "wrong";
          renderFinalRoundModal();
          persistActiveMatch();
        } else if (p.action === "reveal") {
          resolveFinalRoundResults();
        }
        break;
      default:
        break;
    }
  }

  /* =========================================================
     ربط الأحداث وتهيئة اللعبة (Init)
     ========================================================= */
  function bindEvents() {
    if (dom.btnToggleSoundSetup) {
      dom.btnToggleSoundSetup.addEventListener("click", toggleSoundMuted);
    }

    // قسم إعداد وسائل المساعدة القابل للطي في شاشة الإعداد
    if (dom.btnToggleTacticalPanel) {
      dom.btnToggleTacticalPanel.addEventListener("click", () => toggleTacticalSetupPanel());
    }
    if (dom.toggleHintEnabled) {
      dom.toggleHintEnabled.addEventListener("click", () => {
        updateSetupSetting({ hintEnabled: !state.setupSettings.hintEnabled });
      });
    }
    if (dom.toggleDoubleEnabled) {
      dom.toggleDoubleEnabled.addEventListener("click", () => {
        const currentlyOn = state.setupSettings.doubleEnabled && state.setupSettings.doubleCount > 0;
        if (currentlyOn) {
          updateSetupSetting({ doubleEnabled: false, doubleCount: 0 });
        } else {
          const restored = Math.max(1, state.preferredDoubleCount || 1);
          updateSetupSetting({ doubleEnabled: true, doubleCount: restored });
        }
      });
    }
    if (dom.toggleSwapEnabled) {
      dom.toggleSwapEnabled.addEventListener("click", () => {
        const currentlyOn = state.setupSettings.swapEnabled && state.setupSettings.swapCount > 0;
        if (currentlyOn) {
          updateSetupSetting({ swapEnabled: false, swapCount: 0 });
        } else {
          const restored = Math.max(1, state.preferredSwapCount || 1);
          updateSetupSetting({ swapEnabled: true, swapCount: restored });
        }
      });
    }
    if (dom.toggleStealEnabled) {
      dom.toggleStealEnabled.addEventListener("click", () => {
        updateSetupSetting({ stealEnabled: !state.setupSettings.stealEnabled });
      });
    }
    if (dom.toggleProgressiveBlur) {
      dom.toggleProgressiveBlur.addEventListener("click", () => {
        updateSetupSetting({
          progressiveBlurEnabled: !(state.setupSettings.progressiveBlurEnabled !== false)
        });
      });
    }
    if (dom.toggleHiddenTwists) {
      dom.toggleHiddenTwists.addEventListener("click", () => {
        updateSetupSetting({
          hiddenTwistsEnabled: !(state.setupSettings.hiddenTwistsEnabled !== false)
        });
      });
    }
    if (dom.tacticalSetupPanel) {
      dom.tacticalSetupPanel.querySelectorAll(".tactical-opt-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const key = btn.dataset.setting;
          const rawVal = btn.dataset.value;
          if (!key) return;
          if (key === "finalRoundMode") {
            updateSetupSetting({ [key]: String(rawVal || "tie-only") });
          } else {
            const val = Number(rawVal);
            if (Number.isFinite(val)) {
              updateSetupSetting({ [key]: val });
            }
          }
        });
      });
    }
    if (dom.teamCountSelector) {
      dom.teamCountSelector.querySelectorAll(".team-count-pill").forEach((pill) => {
        pill.addEventListener("click", () => {
          const count = Number(pill.dataset.teamCount);
          if (count >= 2 && count <= 6) {
            updateSetupSetting({ teamCount: count });
            renderTeamCountSetupUI();
            if (state.dualScreen.connected) broadcastLiveDisplayState();
          }
        });
      });
    }
    if (dom.teamsInputsGrid) {
      dom.teamsInputsGrid.addEventListener("click", (e) => {
        const sw = e.target && e.target.closest ? e.target.closest(".team-color-swatch") : null;
        if (!sw) return;
        const idx = Number(sw.dataset.pickTeamIdx);
        const col = sw.dataset.pickColor;
        if (Number.isInteger(idx) && idx >= 0 && idx < 6 && col) {
          state.teamColors[idx] = col;
          renderTeamCountSetupUI();
        }
      });
    }

    // أحداث الحزمة الثامنة عشرة: خطوات الإعداد الـ 3 + أوضاع البدء السريع + الفلاتر + المسار + الاختيار العشوائي الذكي
    const wizardStepper = document.getElementById("sj-wizard-stepper");
    if (wizardStepper) {
      wizardStepper.querySelectorAll("[data-sj-step]").forEach((btn) => {
        btn.addEventListener("click", () => setSetupWizardStep(Number(btn.dataset.sjStep) || 1));
      });
    }
    const btnStep1Next = document.getElementById("btn-step1-next");
    const btnStep2Prev = document.getElementById("btn-step2-prev");
    const btnStep2Next = document.getElementById("btn-step2-next");
    const btnStep3Prev = document.getElementById("btn-step3-prev");
    const btnStep3Wireless = document.getElementById("btn-step3-open-wireless");
    const btnStep3Tv = document.getElementById("btn-step3-open-tv");
    if (btnStep1Next) btnStep1Next.addEventListener("click", () => setSetupWizardStep(2));
    if (btnStep2Prev) btnStep2Prev.addEventListener("click", () => setSetupWizardStep(1));
    if (btnStep2Next) btnStep2Next.addEventListener("click", () => setSetupWizardStep(3));
    if (btnStep3Prev) btnStep3Prev.addEventListener("click", () => setSetupWizardStep(2));
    if (btnStep3Wireless) btnStep3Wireless.addEventListener("click", openWirelessRoomModal);
    if (btnStep3Tv) btnStep3Tv.addEventListener("click", openTVDisplayWindow);

    document.querySelectorAll("#sj-presets-bar [data-preset-mode]").forEach((btn) => {
      btn.addEventListener("click", () => applySetupPreset(btn.dataset.presetMode || "classic-6"));
    });

    renderCuratedPacksStrip();
    const curatedPacksStrip = document.getElementById("sj-curated-packs-strip");
    if (curatedPacksStrip) {
      curatedPacksStrip.addEventListener("click", (ev) => {
        const targetBtn =
          ev.target && typeof ev.target.closest === "function"
            ? ev.target.closest("[data-curated-pack-id]")
            : null;
        if (!targetBtn || !curatedPacksStrip.contains(targetBtn)) return;
        const packId = targetBtn.dataset.curatedPackId || "";
        if (!packId) return;
        const action = targetBtn.dataset.curatedAction || "launch";
        applyCuratedPack(packId, { autoLaunch: action !== "customize" });
      });
    }

    const quickFiltersBar = document.getElementById("category-quick-filters");
    if (quickFiltersBar) {
      quickFiltersBar.querySelectorAll("[data-quick-filter]").forEach((chip) => {
        chip.addEventListener("click", () => {
          state.quickFilter = chip.dataset.quickFilter || "all";
          renderSetupScreen();
        });
      });
    }

    const btnBackToMainCats = document.getElementById("btn-back-to-main-cats");
    if (btnBackToMainCats) {
      btnBackToMainCats.addEventListener("click", () => {
        state.activeMainCategoryId = null;
        state.activeSubGroupTab = "all";
        state.searchQuery = "";
        state.quickFilter = "all";
        if (dom.categorySearchInput) dom.categorySearchInput.value = "";
        renderSetupScreen();
      });
    }

    const arabControlsBar = document.getElementById("arab-countries-controls");
    if (arabControlsBar) {
      arabControlsBar.querySelectorAll("[data-arab-sort]").forEach((chip) => {
        chip.addEventListener("click", () => {
          state.arabCountriesSort = chip.dataset.arabSort || "default";
          renderSetupScreen();
        });
      });
    }

    const btnToggleHideComingSoon = document.getElementById("btn-toggle-hide-coming-soon");
    if (btnToggleHideComingSoon) {
      btnToggleHideComingSoon.addEventListener("click", () => {
        state.arabHideComingSoon = !state.arabHideComingSoon;
        renderSetupScreen();
      });
    }

    const btnSmartComplete = document.getElementById("btn-smart-complete-random");
    if (btnSmartComplete) {
      btnSmartComplete.addEventListener("click", completeRemainingCategoriesRandomly);
    }
    if (dom.btnResetTacticalDefaults) {
      dom.btnResetTacticalDefaults.addEventListener("click", resetTacticalSettingsToDefaults);
    }

    // مُبدّل المجموعات
    if (dom.btnToggleNewProfile) {
      dom.btnToggleNewProfile.addEventListener("click", () => toggleNewProfileForm());
    }
    if (dom.btnCancelNewProfile) {
      dom.btnCancelNewProfile.addEventListener("click", () => toggleNewProfileForm(false));
    }
    if (dom.newProfileForm) {
      dom.newProfileForm.addEventListener("submit", (e) => {
        e.preventDefault();
        handleCreateProfile(dom.newProfileInput ? dom.newProfileInput.value : "");
      });
    }
    document.querySelectorAll(".profile-preset-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        const preset = chip.dataset.preset || "";
        if (preset) {
          handleCreateProfile(preset);
        }
      });
    });

    if (dom.btnSyncSheets) dom.btnSyncSheets.addEventListener("click", () => syncFromGoogleSheets(true));
    if (dom.btnOpenBankManager) dom.btnOpenBankManager.addEventListener("click", openBankManagerModal);
    if (dom.btnRandomCategories) dom.btnRandomCategories.addEventListener("click", selectRandomCategories);
    if (dom.btnResetHistory) dom.btnResetHistory.addEventListener("click", openResetConfirmModal);
    if (dom.btnStartGame) {
      let _startBtnBusy = false;
      dom.btnStartGame.addEventListener("click", async () => {
        if (_startBtnBusy) return;
        const launchWithFreshBank = async () => {
          _startBtnBusy = true;
          const prevLabel = dom.btnStartGameLabel ? dom.btnStartGameLabel.textContent : "";
          dom.btnStartGame.disabled = true;
          dom.btnStartGame.classList.add("is-loading");
          if (dom.btnStartGameLabel) {
            dom.btnStartGameLabel.textContent = "⏳ جاري تجهيز أسئلة الفئات...";
          }
          try {
            const tasks = [ensureCategoriesQuestionsLoaded(state.selectedCategoryIds)];
            if (
              window.AlMaidanPlatform &&
              typeof window.AlMaidanPlatform.ensureFreshBankBeforeRound === "function"
            ) {
              tasks.push(
                window.AlMaidanPlatform
                  .ensureFreshBankBeforeRound(4500)
                  .then((syncRes) => {
                    if (syncRes && syncRes.updated) {
                      rebuildMergedCategories();
                    }
                  })
                  .catch(() => null)
              );
            }
            const [loadRes] = await Promise.all(tasks);
            if (loadRes && Array.isArray(loadRes.failedIds) && loadRes.failedIds.length > 0 && loadRes.loadedIds.length === 0) {
              showToast("⚠️ تعذّر تحميل أسئلة الفئات المختارة — تحقق من الاتصال وحاول مجدداً.", "warning");
              return;
            }
            flushScheduledRebuild();
            startNewGame();
          } finally {
            _startBtnBusy = false;
            dom.btnStartGame.classList.remove("is-loading");
            if (dom.btnStartGameLabel && prevLabel) {
              dom.btnStartGameLabel.textContent = prevLabel;
            }
            updateSetupControls();
          }
        };

        if (window.AdInterstitialModal) {
          window.AdInterstitialModal.showBeforeGame({
            gameName: "التحدي الثقافي",
            onContinue: () => {
              launchWithFreshBank();
            }
          });
        } else {
          await launchWithFreshBank();
        }
      });
    }

    if (dom.categorySearchInput) {
      dom.categorySearchInput.addEventListener("input", (e) => {
        state.searchQuery = e.target.value || "";
        renderSetupScreen();
      });
    }

    if (dom.btnClearSearch) {
      dom.btnClearSearch.addEventListener("click", () => {
        state.searchQuery = "";
        if (dom.categorySearchInput) {
          dom.categorySearchInput.value = "";
          dom.categorySearchInput.focus();
        }
        renderSetupScreen();
      });
    }

    if (dom.btnHideCompleted) {
      dom.btnHideCompleted.addEventListener("click", () => {
        state.hideCompleted = !state.hideCompleted;
        renderSetupScreen();
      });
    }

    if (dom.btnClearSelections) {
      dom.btnClearSelections.addEventListener("click", clearAllSelectedCategories);
    }

    // نافذة إدارة بنك الأسئلة
    dom.btnCloseBankManager.addEventListener("click", closeBankManagerModal);
    if (dom.btnBankFooterClose) {
      dom.btnBankFooterClose.addEventListener("click", closeBankManagerModal);
    }
    if (dom.btnBankResetHistory) {
      dom.btnBankResetHistory.addEventListener("click", openResetConfirmModal);
    }
    if (dom.btnBankProfileReset) {
      dom.btnBankProfileReset.addEventListener("click", openResetConfirmModal);
    }
    if (dom.bankManagerModal) {
      dom.bankManagerModal.querySelectorAll("[data-admin-tab]").forEach((tabBtn) => {
        tabBtn.addEventListener("click", () => {
          switchBankAdminTab(tabBtn.dataset.adminTab || "overview");
        });
      });
    }
    const adminKpiReportsCard = document.getElementById("admin-kpi-reports-card");
    if (adminKpiReportsCard) {
      adminKpiReportsCard.addEventListener("click", () => switchBankAdminTab("reports"));
    }
    const btnAdminQaAddQ = document.getElementById("btn-admin-qa-add-question");
    if (btnAdminQaAddQ) {
      btnAdminQaAddQ.addEventListener("click", () => {
        if (!isAdminAllowed()) return;
        switchBankAdminTab("questions");
        if (
          window.AlMaidanLocalBankEditor &&
          typeof window.AlMaidanLocalBankEditor.openAddQuestionForm === "function"
        ) {
          window.AlMaidanLocalBankEditor.openAddQuestionForm();
        }
      });
    }
    const btnAdminQaStudio = document.getElementById("btn-admin-qa-open-studio");
    if (btnAdminQaStudio) {
      btnAdminQaStudio.addEventListener("click", () => {
        if (!isAdminAllowed()) return;
        if (
          window.AlMaidanAdminQuestionStudio &&
          typeof window.AlMaidanAdminQuestionStudio.open === "function"
        ) {
          window.AlMaidanAdminQuestionStudio.open();
        }
      });
    }
    const btnAdminQaCommStudio = document.getElementById("btn-admin-qa-open-community-studio");
    if (btnAdminQaCommStudio) {
      btnAdminQaCommStudio.addEventListener("click", () => {
        if (!isAdminAllowed()) return;
        const studioPage = window.AlMaidanQuestionsStudio || window.AlMaidanCommunityAdminPage;
        if (studioPage && typeof studioPage.open === "function") {
          studioPage.open({ tab: "official", returnToAdminDash: true });
        }
      });
    }
    const btnAdminQaSync = document.getElementById("btn-admin-qa-sync-now");
    if (btnAdminQaSync) {
      btnAdminQaSync.addEventListener("click", () => {
        if (!isAdminAllowed()) return;
        syncFromGoogleSheets(true);
        const cs = window.SeenJeemCloudSync;
        if (cs && typeof cs.isSignedIn === "function" && cs.isSignedIn() && typeof cs.syncNow === "function") {
          cs.syncNow();
        }
        if (
          window.AlMaidanAdminDashboard &&
          typeof window.AlMaidanAdminDashboard.refreshEmbedded === "function"
        ) {
          window.AlMaidanAdminDashboard.refreshEmbedded().catch(() => {});
        }
      });
    }
    if (dom.bankCategorySearch) {
      dom.bankCategorySearch.addEventListener("input", (e) => {
        state.bankSearchQuery = e.target.value || "";
        renderBankCategoriesOverview();
      });
    }
    if (dom.btnClearBankSearch) {
      dom.btnClearBankSearch.addEventListener("click", () => {
        state.bankSearchQuery = "";
        if (dom.bankCategorySearch) {
          dom.bankCategorySearch.value = "";
          dom.bankCategorySearch.focus();
        }
        renderBankCategoriesOverview();
      });
    }
    dom.bankManagerModal.addEventListener("click", (e) => {
      if (e.target === dom.bankManagerModal) {
        closeBankManagerModal();
      }
    });
    dom.btnImportJson.addEventListener("click", handleImportJson);
    dom.btnClearJsonInput.addEventListener("click", () => {
      dom.bankJsonInput.value = "";
      dom.bankImportFeedback.hidden = true;
      dom.bankJsonInput.focus();
    });
    dom.btnExportExtraJs.addEventListener("click", exportExtraQuestionsFile);
    dom.btnClearAllCustom.addEventListener("click", requestClearAllCustomCategories);

    // نافذة التأكيد العامة
    dom.btnConfirmCancel.addEventListener("click", closeConfirmDialog);
    dom.btnConfirmOk.addEventListener("click", () => {
      const action = state.pendingConfirmAction;
      closeConfirmDialog();
      if (typeof action === "function") {
        action();
      }
    });

    // نافذة استئناف المباراة المحفوظة
    if (dom.btnResumeSavedMatch) {
      dom.btnResumeSavedMatch.addEventListener("click", resumeSavedMatch);
    }
    if (dom.btnDiscardSavedMatch) {
      dom.btnDiscardSavedMatch.addEventListener("click", discardSavedMatchAndStartFresh);
    }

    // الشريط العلوي للوحة اللعب وزر التراجع
    document.querySelectorAll(".score-adjust-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const teamIdx = Number(btn.dataset.team);
        const delta = Number(btn.dataset.delta);
        adjustScore(teamIdx, delta);
      });
    });

    if (dom.btnUndoAction) {
      dom.btnUndoAction.addEventListener("click", performUndo);
    }
    dom.btnSwitchTurn.addEventListener("click", switchTurnManually);
    dom.btnEndRound.addEventListener("click", () => openWinnerModal(true));
    if (dom.btnReturnSetup) {
      dom.btnReturnSetup.addEventListener("click", () => {
        openConfirmDialog({
          title: "العودة لاختيار الفئات؟",
          message:
            "سيتم إنهاء الجولة الحالية والعودة لشاشة اختيار الفئات. الأسئلة التي لُعبت بالفعل ستبقى محفوظة في سجل المجموعة النشطة.",
          confirmText: "نعم، عُد للفئات",
          onConfirm: returnToSetupScreen
        });
      });
    }

    dom.btnToggleSound.addEventListener("click", toggleSoundMuted);
    if (dom.btnToggleFullscreen) {
      dom.btnToggleFullscreen.addEventListener("click", toggleFullscreen);
    }
    document.addEventListener("fullscreenchange", syncFullscreenButtonUI);
    document.addEventListener("webkitfullscreenchange", syncFullscreenButtonUI);

    // المؤقت القياسي ومؤقت «من غير كلام»
    dom.btnTimerToggle.addEventListener("click", toggleTimer);
    dom.btnTimerReset.addEventListener("click", () => {
      if (!state.currentQ || state.currentQ.revealed || isMemoryLockedPhase()) return;
      if (state.currentQ.phase === "steal-active") {
        startTimer(state.matchSettings.stealTimerSeconds || 15, "steal");
      } else if (state.currentQ.blitzTrapActive) {
        startTimer(BLITZ_TRAP_TIMER_SECONDS, "blitz-trap");
      } else {
        startMainQuestionTimer();
      }
      persistActiveMatch();
    });

    if (dom.btnCharadesTimerToggle) {
      dom.btnCharadesTimerToggle.addEventListener("click", toggleCharadesTimer);
    }
    if (dom.btnCharadesTimerReset) {
      dom.btnCharadesTimerReset.addEventListener("click", resetCharadesTimer);
    }
    if (dom.charadesDurationPills) {
      dom.charadesDurationPills.querySelectorAll(".charades-dur-pill").forEach((pill) => {
        pill.addEventListener("click", () => {
          setCharadesDuration(Number(pill.dataset.charadesSec));
        });
      });
    }

    // آلية اضغط مع الاستمرار لكشف الكلمة سراً (Pointer Events + Mouse/Touch Fallbacks)
    if (dom.btnHoldRevealSecret) {
      const startHold = (e) => {
        if (e.type === "mousedown" && e.button !== 0) return;
        if (e.type === "pointerdown" && e.pointerType === "mouse" && e.button !== 0) return;
        if (e.cancelable) e.preventDefault();
        showCharadesSecret();
      };
      dom.btnHoldRevealSecret.addEventListener("pointerdown", startHold);
      dom.btnHoldRevealSecret.addEventListener("pointerup", hideCharadesSecret);
      dom.btnHoldRevealSecret.addEventListener("pointerleave", hideCharadesSecret);
      dom.btnHoldRevealSecret.addEventListener("pointercancel", hideCharadesSecret);
      dom.btnHoldRevealSecret.addEventListener("mousedown", startHold);
      dom.btnHoldRevealSecret.addEventListener("mouseup", hideCharadesSecret);
      dom.btnHoldRevealSecret.addEventListener("mouseleave", hideCharadesSecret);
      dom.btnHoldRevealSecret.addEventListener("touchstart", startHold, { passive: false });
      dom.btnHoldRevealSecret.addEventListener("touchend", hideCharadesSecret);
      dom.btnHoldRevealSecret.addEventListener("touchcancel", hideCharadesSecret);
      dom.btnHoldRevealSecret.addEventListener("contextmenu", (e) => e.preventDefault());
      dom.btnHoldRevealSecret.addEventListener("selectstart", (e) => e.preventDefault());
    }
    if (dom.charadesActorStage) {
      dom.charadesActorStage.addEventListener("contextmenu", (e) => e.preventDefault());
      dom.charadesActorStage.addEventListener("selectstart", (e) => e.preventDefault());
    }
    window.addEventListener("pointerup", () => {
      if (state.charadesHoldActive) hideCharadesSecret();
    });
    window.addEventListener("mouseup", () => {
      if (state.charadesHoldActive) hideCharadesSecret();
    });
    window.addEventListener("touchend", () => {
      if (state.charadesHoldActive) hideCharadesSecret();
    });
    window.addEventListener("blur", () => {
      if (state.charadesHoldActive) hideCharadesSecret();
    });

    // عناصر الأسئلة الصورية والتفاعلية والتلميح وتبديل السؤال
    dom.btnReduceBlur.addEventListener("click", reduceBlurLevel);
    if (dom.btnInstantClearBlur) {
      dom.btnInstantClearBlur.addEventListener("click", () => {
        stopProgressiveBlurReveal({ clearImage: true, manual: true });
      });
    }
    dom.btnReduceZoom.addEventListener("click", reduceZoomLevel);
    dom.btnShowHint.addEventListener("click", useQuestionHint);
    if (dom.btnWhoAmIClue) {
      dom.btnWhoAmIClue.addEventListener("click", revealNextWhoAmIClue);
    }
    if (dom.btnSwapQuestion) {
      dom.btnSwapQuestion.addEventListener("click", () => swapCurrentQuestion());
    }
    if (dom.btnVideoPlayReveal) {
      dom.btnVideoPlayReveal.addEventListener("click", () => {
        if (state.videoScene) {
          state.videoScene.lastAction = { type: "reveal", ts: Date.now() };
          if (state.videoScene.controller) {
            state.videoScene.controller.playReveal({ fromUserGesture: true });
            if (dom.videoSceneStage) {
              dom.videoSceneStage.scrollIntoView({ behavior: "smooth", block: "nearest" });
            }
          }
        }
        if (isLiveSyncHost() && state.dualScreen.connected && typeof liveSync.broadcastVideoControl === "function") {
          liveSync.broadcastVideoControl("play-reveal", {
            questionId: state.currentQ && state.currentQ.question ? state.currentQ.question.id : ""
          });
        }
        if (isAnyTvConnected()) {
          broadcastLiveDisplayState();
        }
      });
    }
    dom.btnMemoryStart.addEventListener("click", () => startMemoryViewingPhase(false));
    dom.btnMemorySkip.addEventListener("click", finishMemoryViewingPhase);

    if (dom.btnRetryVisualImage) {
      dom.btnRetryVisualImage.addEventListener("click", (e) => {
        e.stopPropagation();
        retryCurrentQuestionImage();
      });
    }
    if (dom.btnSkipBrokenMemory) {
      dom.btnSkipBrokenMemory.addEventListener("click", (e) => {
        e.stopPropagation();
        finishMemoryViewingPhase();
      });
    }
    if (dom.btnRetryAnswerImage) {
      dom.btnRetryAnswerImage.addEventListener("click", (e) => {
        e.stopPropagation();
        if (!state.currentAnswerImgSrc) return;
        state.answerImageRetryCount++;
        loadAnswerStageImage(state.currentAnswerImgSrc, state.answerImageRetryCount);
      });
    }

    // منع سحب الصورة أو حفظها بالزر الأيمن لمنع الغش أثناء اللعب
    const preventImageCheat = (e) => {
      if (
        state.currentQ &&
        !state.currentQ.revealed &&
        (MASKED_VISUAL_TYPES.has(state.currentQ.visualType) ||
          (state.currentQ.visualType === "memory" && isMemoryLockedPhase()) ||
          Boolean(
            state.currentQ.progressiveBlur &&
            state.currentQ.progressiveBlur.active &&
            state.currentQ.progressiveBlur.clarityPct < 100
          ))
      ) {
        e.preventDefault();
      }
    };
    dom.visualImageStage.addEventListener("contextmenu", preventImageCheat);
    dom.visualImageStage.addEventListener("dragstart", preventImageCheat);
    dom.modalQuestionImage.addEventListener("contextmenu", preventImageCheat);
    dom.modalQuestionImage.addEventListener("dragstart", preventImageCheat);

    dom.visualImageStage.addEventListener("click", () => {
      if (!dom.visualImageStage.classList.contains("is-zoomable")) return;
      const src = dom.modalQuestionImage.getAttribute("src");
      if (!src) return;
      const caption = state.currentQ
        ? `${state.currentQ.category.name} — صورة السؤال`
        : "صورة السؤال";
      openLightbox([{ src, caption }], 0);
    });

    dom.modalAnswerImageWrap.addEventListener("click", () => {
      if (dom.answerImageStage && !dom.answerImageStage.classList.contains("is-zoomable")) return;
      const src = dom.modalAnswerImage.getAttribute("src");
      if (!src) return;
      const caption = state.currentQ
        ? `${state.currentQ.category.name} — صورة الإجابة`
        : "صورة الإجابة";
      openLightbox([{ src, caption }], 0);
    });

    // عارض تكبير الصور (Lightbox)
    dom.btnLightboxClose.addEventListener("click", closeLightbox);
    dom.btnLightboxPrev.addEventListener("click", (e) => {
      e.stopPropagation();
      stepLightbox(-1);
    });
    dom.btnLightboxNext.addEventListener("click", (e) => {
      e.stopPropagation();
      stepLightbox(1);
    });
    dom.imageLightbox.addEventListener("click", (e) => {
      if (e.target === dom.imageLightbox) {
        closeLightbox();
      }
    });

    // أزرار السؤال والإجابة والسرقة
    dom.btnCancelQuestion.addEventListener("click", cancelCurrentQuestion);
    dom.btnRevealAnswer.addEventListener("click", () => revealAnswer(false));
    if (dom.btnWrongAnswer) {
      dom.btnWrongAnswer.addEventListener("click", handleWrongAnswerClick);
    }
    if (dom.btnOpenSteal) {
      dom.btnOpenSteal.addEventListener("click", openStealPhase);
    }
    if (dom.btnSkipStealClose) {
      dom.btnSkipStealClose.addEventListener("click", closeWithoutPointsAndReveal);
    }
    if (dom.btnCancelStealOffer) {
      dom.btnCancelStealOffer.addEventListener("click", cancelStealOffer);
    }
    if (dom.btnStealSuccess) {
      dom.btnStealSuccess.addEventListener("click", () => resolveSteal(true));
    }
    if (dom.btnStealFail) {
      dom.btnStealFail.addEventListener("click", () => resolveSteal(false));
    }
    if (dom.btnStealPeekAnswer) {
      dom.btnStealPeekAnswer.addEventListener("click", peekAnswerDuringSteal);
    }
    if (dom.btnFinishClosingReveal) {
      dom.btnFinishClosingReveal.addEventListener("click", finishClosingRevealImmediately);
    }

    dom.btnAwardTeam1.addEventListener("click", () => awardQuestion(0));
    dom.btnAwardTeam2.addEventListener("click", () => awardQuestion(1));
    dom.btnAwardNone.addEventListener("click", () => awardQuestion(null));

    // شاشة الفائز وإحصائيات المباراة
    if (dom.btnTabAnalyticsOverview) {
      dom.btnTabAnalyticsOverview.addEventListener("click", () => switchAnalyticsTab("overview"));
    }
    if (dom.btnTabAnalyticsLog) {
      dom.btnTabAnalyticsLog.addEventListener("click", () => switchAnalyticsTab("log"));
    }
    if (dom.btnCopyMatchSummary) {
      dom.btnCopyMatchSummary.addEventListener("click", copyMatchSummaryToClipboard);
    }

    // أزرار وضع الشاشتين (TV Display) ولوحة المقدّم
    if (dom.btnOpenTvDisplay) {
      dom.btnOpenTvDisplay.addEventListener("click", openTVDisplayWindow);
    }
    if (dom.btnToggleAudioRoute) {
      dom.btnToggleAudioRoute.addEventListener("click", toggleDualAudioRoute);
    }
    if (dom.btnResyncTv) {
      dom.btnResyncTv.addEventListener("click", () => {
        broadcastLiveDisplayState();
        showToast("تمت إعادة مزامنة شاشة العرض التلفزيوني 🔄", "success");
      });
    }
    if (dom.btnCloseTv) {
      dom.btnCloseTv.addEventListener("click", () => {
        if (liveSync) liveSync.closeDisplayWindow();
        showToast("تم فصل شاشة العرض — عاد التطبيق لوضع الشاشة الواحدة", "info");
      });
    }
    if (dom.btnHostCockpitUndo) {
      dom.btnHostCockpitUndo.addEventListener("click", () => performInModalUndo());
    }
    if (dom.btnHostProjectHint) {
      dom.btnHostProjectHint.addEventListener("click", useQuestionHint);
    }
    [dom.team1Input, dom.team2Input, dom.team3Input, dom.team4Input].forEach((inp) => {
      if (!inp) return;
      inp.addEventListener("input", () => {
        saveSeenJeemSetupDraft();
        if (state.dualScreen.connected) broadcastLiveDisplayState();
      });
    });

    // أحداث الحزمة الخامسة: جولة الرهان النهائي + التحكم التحكيمي السريع
    if (dom.btnStartTiebreakerFromWinner) {
      dom.btnStartTiebreakerFromWinner.addEventListener("click", () => {
        startFinalRound("manual", 1, []);
      });
    }
    if (dom.btnFinalCancel) {
      dom.btnFinalCancel.addEventListener("click", cancelFinalRound);
    }
    if (dom.btnFinalReroll) {
      dom.btnFinalReroll.addEventListener("click", rerollFinalQuestion);
    }
    if (dom.btnFinalShowQuestion) {
      dom.btnFinalShowQuestion.addEventListener("click", proceedToFinalQuestionPhase);
    }
    if (dom.btnFinalTimerToggle) {
      dom.btnFinalTimerToggle.addEventListener("click", toggleFinalRoundTimer);
    }
    if (dom.btnFinalTimerReset) {
      dom.btnFinalTimerReset.addEventListener("click", resetFinalRoundTimer);
    }
    if (dom.btnFinalRevealResults) {
      dom.btnFinalRevealResults.addEventListener("click", resolveFinalRoundResults);
    }
    if (dom.btnFinalExtraTiebreaker) {
      dom.btnFinalExtraTiebreaker.addEventListener("click", startExtraTieBreakerRound);
    }
    if (dom.btnFinalGoWinner) {
      dom.btnFinalGoWinner.addEventListener("click", finishFinalRoundToWinner);
    }

    // قائمة التحكم التحكيمي السريع (Referee Popover)
    if (dom.btnCloseRefereePopover) {
      dom.btnCloseRefereePopover.addEventListener("click", closeRefereePopover);
    }
    if (dom.btnRefereeApplyDelta) {
      dom.btnRefereeApplyDelta.addEventListener("click", () => {
        if (state.refereePopoverTeamIdx === null || !dom.refereeCustomDeltaInput) return;
        const val = Number(dom.refereeCustomDeltaInput.value);
        if (!Number.isFinite(val) || val === 0) {
          showToast("أدخل قيمة موجبة أو سالبة صالحة (مثال: 150 أو -50)", "warning");
          return;
        }
        adjustScore(state.refereePopoverTeamIdx, val, true);
        dom.refereeCustomDeltaInput.value = "";
      });
    }
    if (dom.refereePopover) {
      dom.refereePopover.querySelectorAll(".ref-delta-chip").forEach((chip) => {
        chip.addEventListener("click", () => {
          if (state.refereePopoverTeamIdx === null) return;
          adjustScore(state.refereePopoverTeamIdx, Number(chip.dataset.refDelta), true);
        });
      });
    }
    if (dom.btnRefDoubleMinus) {
      dom.btnRefDoubleMinus.addEventListener("click", () => {
        if (state.refereePopoverTeamIdx !== null) adjustTeamPowerup(state.refereePopoverTeamIdx, "double", -1);
      });
    }
    if (dom.btnRefDoublePlus) {
      dom.btnRefDoublePlus.addEventListener("click", () => {
        if (state.refereePopoverTeamIdx !== null) adjustTeamPowerup(state.refereePopoverTeamIdx, "double", 1);
      });
    }
    if (dom.btnRefSwapMinus) {
      dom.btnRefSwapMinus.addEventListener("click", () => {
        if (state.refereePopoverTeamIdx !== null) adjustTeamPowerup(state.refereePopoverTeamIdx, "swap", -1);
      });
    }
    if (dom.btnRefSwapPlus) {
      dom.btnRefSwapPlus.addEventListener("click", () => {
        if (state.refereePopoverTeamIdx !== null) adjustTeamPowerup(state.refereePopoverTeamIdx, "swap", 1);
      });
    }
    if (dom.btnRefSetTurn) {
      dom.btnRefSetTurn.addEventListener("click", () => {
        if (state.refereePopoverTeamIdx !== null) {
          setActiveTurnManually(state.refereePopoverTeamIdx);
          closeRefereePopover();
        }
      });
    }
    document.addEventListener("click", (e) => {
      if (state.refereePopoverTeamIdx === null || !dom.refereePopover || dom.refereePopover.hidden) return;
      if (!dom.refereePopover.contains(e.target) && !e.target.closest(".btn-open-referee")) {
        closeRefereePopover();
      }
    });

    if (dom.btnQuickReplayRandom) {
      dom.btnQuickReplayRandom.addEventListener("click", startQuickReplayWithRandomCategories);
    }
    if (dom.btnRematchRound) {
      dom.btnRematchRound.addEventListener("click", async () => {
        await ensureCategoriesQuestionsLoaded(state.selectedCategoryIds).catch(() => {});
        flushScheduledRebuild();
        startNewGame();
      });
    }
    const btnWinnerHome = document.getElementById("btn-winner-home");
    if (btnWinnerHome) {
      btnWinnerHome.addEventListener("click", exitActiveGameToHomeScreen);
    }
    dom.btnNewRound.addEventListener("click", returnToSetupScreen);
    dom.btnResumeRound.addEventListener("click", () => {
      stopVictoryConfetti();
      closeModal(dom.winnerModal);
      persistActiveMatch();
    });

    // أحداث الحزمة الرابعة: PWA، Wake Lock، التشكيلة المتوازنة، مراجعة الأسئلة، النسخ الاحتياطي، ولوحة الصوت
    if (dom.btnInstallPwa) {
      dom.btnInstallPwa.addEventListener("click", async () => {
        if (pwaManager && pwaManager.canInstall()) {
          const res = await pwaManager.promptInstall();
          if (res.ok) {
            showToast("📲 تم تثبيت تطبيق «تعليلة» بنجاح! يعمل الآن حتى دون إنترنت.", "success");
          } else if (res.outcome === "unavailable" || res.outcome === "error") {
            openPwaInstallGuideModal();
          }
          return;
        }
        openPwaInstallGuideModal();
      });
    }

    if (dom.toggleWakelockEnabled) {
      dom.toggleWakelockEnabled.addEventListener("click", () => {
        if (!wakeLock) return;
        const next = wakeLock.setEnabled(!wakeLock.isEnabled());
        syncWakeLockSetupUI();
        showToast(
          next
            ? "☀️ تم تفعيل منع إطفاء الشاشة أثناء اللعب والعرض"
            : "تم إيقاف منع إطفاء الشاشة (Wake Lock)",
          "info"
        );
      });
    }

    if (dom.btnBalancedCategories) {
      dom.btnBalancedCategories.addEventListener("click", selectBalancedCategories);
    }

    // تحديد السؤال للمراجعة داخل نافذة السؤال
    if (dom.btnFlagQuestion) {
      dom.btnFlagQuestion.addEventListener("click", toggleFlagDrawer);
    }
    if (dom.btnCloseFlagDrawer) {
      dom.btnCloseFlagDrawer.addEventListener("click", closeFlagDrawer);
    }
    if (dom.flagReasonChips) {
      dom.flagReasonChips.querySelectorAll(".flag-reason-chip").forEach((chip) => {
        chip.addEventListener("click", () => {
          state.selectedFlagReason = chip.dataset.flagReason || "typo";
          syncFlagReasonChipsUI();
        });
      });
    }
    if (dom.btnSaveFlag) {
      dom.btnSaveFlag.addEventListener("click", saveCurrentQuestionFlag);
    }
    if (dom.btnRemoveFlag) {
      dom.btnRemoveFlag.addEventListener("click", removeCurrentQuestionFlag);
    }

    // قسم الأسئلة المحدّدة للمراجعة داخل إدارة البنك
    if (dom.btnCopyFlaggedReport) {
      dom.btnCopyFlaggedReport.addEventListener("click", copyFlaggedReport);
    }
    if (dom.btnExportFlaggedJson) {
      dom.btnExportFlaggedJson.addEventListener("click", exportFlaggedAsJSON);
    }
    if (dom.btnExportFlaggedCsv) {
      dom.btnExportFlaggedCsv.addEventListener("click", exportFlaggedAsCSV);
    }
    if (dom.btnClearAllFlagged) {
      dom.btnClearAllFlagged.addEventListener("click", () => {
        if (!flaggedStore || flaggedStore.getCount() === 0) return;
        openConfirmDialog({
          title: "مسح جميع الأسئلة المحدّدة للمراجعة؟",
          message: `سيتم حذف ${flaggedStore.getCount()} سؤالاً من قائمة المراجعة المحفوظة على جهازك (يمكنك تصدير القائمة قبل المسح).`,
          confirmText: "نعم، امسح القائمة",
          onConfirm: () => {
            flaggedStore.clearAll();
            renderBankFlaggedSection();
            showToast("تم مسح قائمة مراجعة الأسئلة", "info");
          }
        });
      });
    }

    // النسخ الاحتياطي والاستعادة الكاملة
    if (dom.btnExportFullBackup) {
      dom.btnExportFullBackup.addEventListener("click", handleExportFullBackup);
    }
    if (dom.inputImportBackupFile) {
      dom.inputImportBackupFile.addEventListener("change", handleBackupFileSelected);
    }
    document.querySelectorAll(".backup-mode-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        state.backupRestoreMode = pill.dataset.backupMode === "replace" ? "replace" : "merge";
        document.querySelectorAll(".backup-mode-pill").forEach((p) => {
          p.classList.toggle("active", p === pill);
        });
      });
    });
    if (dom.btnConfirmRestoreBackup) {
      dom.btnConfirmRestoreBackup.addEventListener("click", confirmRestoreBackup);
    }
    if (dom.btnCancelRestoreBackup) {
      dom.btnCancelRestoreBackup.addEventListener("click", clearPendingBackupImport);
    }

    // لوحة التحكم المتقدمة بالصوت (Audio Mixer Popover)
    if (dom.btnAudioMixerSetup) {
      dom.btnAudioMixerSetup.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleAudioMixerPopover(dom.btnAudioMixerSetup);
      });
    }
    if (dom.btnAudioMixerGame) {
      dom.btnAudioMixerGame.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleAudioMixerPopover(dom.btnAudioMixerGame);
      });
    }
    if (dom.btnCloseAudioMixer) {
      dom.btnCloseAudioMixer.addEventListener("click", closeAudioMixerPopover);
    }
    const handleVolumeSliderInput = (sliderEl) => {
      if (!window.SeenJeemAudio || !sliderEl) return;
      const pct = Number(sliderEl.value);
      window.SeenJeemAudio.setVolume(pct / 100);
      if (pct === 0) {
        window.SeenJeemAudio.setMuted(true);
      } else if (window.SeenJeemAudio.isMuted()) {
        window.SeenJeemAudio.setMuted(false);
      }
      syncSoundButtonsUI();
      broadcastAudioSettingsToDisplay();
    };

    const handleVolumeSliderRelease = () => {
      if (!window.SeenJeemAudio || window.SeenJeemAudio.isMuted()) return;
      if (typeof window.SeenJeemAudio.playVolumeTestTick === "function") {
        window.SeenJeemAudio.playVolumeTestTick();
      } else if (typeof window.SeenJeemAudio.playTestChime === "function") {
        window.SeenJeemAudio.playTestChime();
      }
    };

    [dom.audioVolumeSlider, dom.setupVolumeSlider, dom.gameVolumeSlider].forEach((sl) => {
      if (!sl) return;
      sl.addEventListener("input", () => handleVolumeSliderInput(sl));
      sl.addEventListener("change", handleVolumeSliderRelease);
    });
    if (dom.toggleSfxTimer) {
      dom.toggleSfxTimer.addEventListener("click", () => {
        if (!window.SeenJeemAudio) return;
        const cur = window.SeenJeemAudio.getCategoryPrefs();
        window.SeenJeemAudio.setCategoryPrefs({ timerTicks: !cur.timerTicks });
        syncAudioMixerUI();
        broadcastAudioSettingsToDisplay();
      });
    }
    if (dom.toggleSfxUi) {
      dom.toggleSfxUi.addEventListener("click", () => {
        if (!window.SeenJeemAudio) return;
        const cur = window.SeenJeemAudio.getCategoryPrefs();
        window.SeenJeemAudio.setCategoryPrefs({ uiEffects: !cur.uiEffects });
        syncAudioMixerUI();
        broadcastAudioSettingsToDisplay();
      });
    }
    if (dom.toggleSfxCelebrations) {
      dom.toggleSfxCelebrations.addEventListener("click", () => {
        if (!window.SeenJeemAudio) return;
        const cur = window.SeenJeemAudio.getCategoryPrefs();
        window.SeenJeemAudio.setCategoryPrefs({ celebrations: !cur.celebrations });
        syncAudioMixerUI();
        broadcastAudioSettingsToDisplay();
      });
    }
    if (dom.btnTestAudio) {
      dom.btnTestAudio.addEventListener("click", () => {
        if (!window.SeenJeemAudio) return;
        if (window.SeenJeemAudio.isMuted()) {
          window.SeenJeemAudio.setMuted(false);
          syncSoundButtonsUI();
        }
        window.SeenJeemAudio.playTestChime();
      });
    }
    if (dom.btnMixerMute) {
      dom.btnMixerMute.addEventListener("click", toggleSoundMuted);
    }
    document.addEventListener("click", (e) => {
      if (!state.audioMixerOpen || !dom.audioMixerPopover) return;
      if (
        !dom.audioMixerPopover.contains(e.target) &&
        e.target !== dom.btnAudioMixerSetup &&
        e.target !== dom.btnAudioMixerGame
      ) {
        closeAudioMixerPopover();
      }
    });

    // أحداث الحزمة السادسة: بطاقة النتيجة، لوحة المؤثرات، شاشة الاستراحة، الثيمات ومقياس التلفزيون
    document.querySelectorAll(".theme-choice-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const chosen =
          window.TaaleelahTheme && typeof window.TaaleelahTheme.normalize === "function"
            ? window.TaaleelahTheme.normalize(btn.dataset.themeChoice)
            : btn.dataset.themeChoice || "original";
        applyTheme(chosen, true);
        if (window.SeenJeemProfile) window.SeenJeemProfile.updateProfile({ preferredTheme: chosen });
        const labels = {
          original: "الأصلي",
          retro: "بيكسل أركيد (Retro)",
          majlis: "مجلس (سهرة شتوية)"
        };
        showToast(`🎨 تم تبديل المظهر إلى «${labels[chosen] || chosen}»`, "info");
      });
    });

    [dom.setupTvScaleSlider, dom.gameTvScaleSlider].forEach((sl) => {
      if (!sl) return;
      sl.addEventListener("input", () => {
        applyTvScale(Number(sl.value), true);
      });
    });
    [dom.btnResetTvScaleSetup, dom.btnResetTvScaleGame].forEach((btn) => {
      if (!btn) return;
      btn.addEventListener("click", () => {
        applyTvScale(100, true);
        showToast("تمت إعادة ضبط حجم خط شاشة التلفزيون إلى 100%", "info");
      });
    });

    if (dom.btnOpenSoundboard) {
      dom.btnOpenSoundboard.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleHostToolPopover(dom.soundboardPopover, dom.btnOpenSoundboard);
      });
    }
    if (dom.btnSoundboardInQuestion) {
      dom.btnSoundboardInQuestion.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleHostToolPopover(dom.soundboardPopover, dom.btnSoundboardInQuestion);
      });
    }
    if (dom.btnCloseSoundboard) {
      dom.btnCloseSoundboard.addEventListener("click", () => closeAllHostToolPopovers());
    }
    if (dom.soundboardPopover) {
      dom.soundboardPopover.querySelectorAll(".soundboard-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          triggerSoundboardEffect(btn.dataset.sfx);
        });
      });
    }

    if (dom.btnOpenIntermission) {
      dom.btnOpenIntermission.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleHostToolPopover(dom.intermissionPopover, dom.btnOpenIntermission);
      });
    }
    if (dom.btnIntermissionInQuestion) {
      dom.btnIntermissionInQuestion.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleHostToolPopover(dom.intermissionPopover, dom.btnIntermissionInQuestion);
      });
    }
    if (dom.btnCloseIntermissionPopover) {
      dom.btnCloseIntermissionPopover.addEventListener("click", () => closeAllHostToolPopovers());
    }
    if (dom.intermissionDurationPills) {
      dom.intermissionDurationPills.querySelectorAll(".intermission-dur-pill").forEach((pill) => {
        pill.addEventListener("click", () => {
          state.intermissionSelectedMinutes = Math.max(0, Number(pill.dataset.intermissionMin) || 0);
          dom.intermissionDurationPills.querySelectorAll(".intermission-dur-pill").forEach((p) => {
            p.classList.toggle("active", p === pill);
          });
        });
      });
    }
    if (dom.btnStartIntermission) {
      dom.btnStartIntermission.addEventListener("click", () => {
        const msg = dom.intermissionMessageInput ? dom.intermissionMessageInput.value : "";
        startIntermission(msg, state.intermissionSelectedMinutes);
      });
    }
    if (dom.btnStopIntermissionPopover) {
      dom.btnStopIntermissionPopover.addEventListener("click", () => stopIntermission(false));
    }
    if (dom.btnResumeFromIntermission) {
      dom.btnResumeFromIntermission.addEventListener("click", () => stopIntermission(false));
    }

    if (dom.btnOpenDisplayPrefs) {
      dom.btnOpenDisplayPrefs.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleHostToolPopover(dom.displayPrefsPopover, dom.btnOpenDisplayPrefs);
      });
    }
    if (dom.btnCloseDisplayPrefs) {
      dom.btnCloseDisplayPrefs.addEventListener("click", () => closeAllHostToolPopovers());
    }

    if (dom.btnOpenResultCard) {
      dom.btnOpenResultCard.addEventListener("click", () => openResultCardModal(null));
    }
    if (dom.btnCloseResultCard) {
      dom.btnCloseResultCard.addEventListener("click", closeResultCardModal);
    }

    // --- ربط أحداث الحزمة السابعة (المربعات الذهبية، البرق، من غير كلام المستقل، قاعة المشاهير) ---
    if (dom.btnDdPresetBase) dom.btnDdPresetBase.addEventListener("click", () => setDailyDoublePreset("base"));
    if (dom.btnDdPresetDouble) dom.btnDdPresetDouble.addEventListener("click", () => setDailyDoublePreset("double"));
    if (dom.btnDdPresetAllin) dom.btnDdPresetAllin.addEventListener("click", () => setDailyDoublePreset("allin"));
    if (dom.btnDdLockWager) dom.btnDdLockWager.addEventListener("click", lockDailyDoubleWager);
    if (dom.ddWagerInput) {
      dom.ddWagerInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          lockDailyDoubleWager();
        }
      });
    }
    if (dom.btnDdCorrect) dom.btnDdCorrect.addEventListener("click", () => resolveDailyDouble(true));
    if (dom.btnDdWrong) dom.btnDdWrong.addEventListener("click", () => resolveDailyDouble(false));

    // أزرار الإطلاق من شاشة الإعداد وشاشة الفائز
    if (dom.btnLaunchBlitzMode) {
      dom.btnLaunchBlitzMode.addEventListener("click", () =>
        requireAuthForAction(openBlitzModal, {
          reasonText: "سجّل دخولك بحساب Google لبدء «جولة البرق» وحفظ نتائجك."
        })
      );
    }
    if (dom.btnLaunchCharadesMode) {
      dom.btnLaunchCharadesMode.addEventListener("click", () =>
        requireAuthForAction(openCharadesSoloModal, {
          reasonText: "سجّل دخولك بحساب Google لبدء لعبة «من غير كلام»."
        })
      );
    }
    if (dom.btnOpenHallOfFame) dom.btnOpenHallOfFame.addEventListener("click", openHallOfFameModal);
    if (dom.btnWinnerOpenHallOfFame) dom.btnWinnerOpenHallOfFame.addEventListener("click", openHallOfFameModal);

    // أحداث نافذة جولة البرق السريعة (60s Blitz + Pack 17 QR & Full Display)
    const btnBlitzToggleQr = document.getElementById("btn-blitz-toggle-qr");
    const btnBlitzFullDisplay = document.getElementById("btn-blitz-full-display");
    const btnBlitzExitFull = document.getElementById("btn-blitz-exit-full-display");
    const btnBlitzStartOffline = document.getElementById("btn-blitz-start-offline");
    const blitzQrLobbyBox = document.getElementById("blitz-qr-lobby-box");
    const blitzMidgameQrBar = document.getElementById("blitz-midgame-qr-bar");

    if (btnBlitzToggleQr) {
      btnBlitzToggleQr.addEventListener("click", async () => {
        if (!state.blitzQuick.active) {
          await createBlitzQuickRoom();
          state.blitzQuick.qrDrawerVisible = true;
        } else {
          state.blitzQuick.qrDrawerVisible = !state.blitzQuick.qrDrawerVisible;
        }
        renderBlitzQuickUI();
      });
    }
    if (btnBlitzFullDisplay) {
      btnBlitzFullDisplay.addEventListener("click", () => {
        state.blitzQuick.fullDisplay = !state.blitzQuick.fullDisplay;
        renderBlitzQuickUI();
        if (state.blitz) renderBlitzView();
      });
    }
    if (btnBlitzExitFull) {
      btnBlitzExitFull.addEventListener("click", () => {
        state.blitzQuick.fullDisplay = false;
        renderBlitzQuickUI();
        if (state.blitz) renderBlitzView();
      });
    }
    if (btnBlitzStartOffline) {
      btnBlitzStartOffline.addEventListener("click", () => startBlitzSession({ offlineOnly: true }));
    }
    if (blitzQrLobbyBox) blitzQrLobbyBox.addEventListener("click", handleQuickHostBoxClick);
    if (blitzMidgameQrBar) blitzMidgameQrBar.addEventListener("click", handleQuickHostBoxClick);
    if (dom.btnCloseBlitz) dom.btnCloseBlitz.addEventListener("click", closeBlitzModal);
    if (dom.blitzTeamCountPills) {
      dom.blitzTeamCountPills.querySelectorAll("[data-blitz-teams]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.blitzConfig.teamCount = Number(btn.dataset.blitzTeams) || 1;
          renderBlitzSetupUI();
        });
      });
    }
    if (dom.blitzDurationPills) {
      dom.blitzDurationPills.querySelectorAll("[data-blitz-dur]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.blitzConfig.durationSeconds = Number(btn.dataset.blitzDur) || 60;
          renderBlitzSetupUI();
        });
      });
    }
    if (dom.blitzRoundsPills) {
      dom.blitzRoundsPills.querySelectorAll("[data-blitz-rounds]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.blitzConfig.roundsPerTeam = Number(btn.dataset.blitzRounds) || 1;
          renderBlitzSetupUI();
        });
      });
    }
    if (dom.btnBlitzStartSession) {
      dom.btnBlitzStartSession.addEventListener("click", () => {
        if (window.AdInterstitialModal) {
          window.AdInterstitialModal.showBeforeGame({
            gameName: "جولة البرق",
            onContinue: () => startBlitzSession()
          });
        } else {
          startBlitzSession();
        }
      });
    }
    if (dom.btnBlitzBeginTurn) dom.btnBlitzBeginTurn.addEventListener("click", beginBlitzTurn);
    if (dom.btnBlitzPause) dom.btnBlitzPause.addEventListener("click", toggleBlitzPause);
    const btnBlitzReport = document.getElementById("btn-blitz-report-question");
    if (btnBlitzReport) btnBlitzReport.addEventListener("click", openBlitzReportModal);
    if (dom.btnBlitzCorrect) dom.btnBlitzCorrect.addEventListener("click", () => handleBlitzJudge("correct"));
    if (dom.btnBlitzSkip) dom.btnBlitzSkip.addEventListener("click", () => handleBlitzJudge("skip"));
    if (dom.btnBlitzWrong) dom.btnBlitzWrong.addEventListener("click", () => handleBlitzJudge("wrong"));
    if (dom.btnBlitzNextTurn) dom.btnBlitzNextTurn.addEventListener("click", advanceBlitzTurn);
    if (dom.btnBlitzResultCard) dom.btnBlitzResultCard.addEventListener("click", openBlitzResultCard);
    if (dom.btnBlitzOpenHof) {
      dom.btnBlitzOpenHof.addEventListener("click", () => {
        closeBlitzModal();
        openHallOfFameModal();
      });
    }
    if (dom.btnBlitzPlayAgain) dom.btnBlitzPlayAgain.addEventListener("click", openBlitzModal);

    // أحداث نافذة طور «من غير كلام» المستقل (+ Pack 17 QR & Full Display)
    const btnCsoloToggleQr = document.getElementById("btn-csolo-toggle-qr");
    const btnCsoloFullDisplay = document.getElementById("btn-csolo-full-display");
    const btnCsoloExitFull = document.getElementById("btn-csolo-exit-full-display");
    const btnCsoloStartOffline = document.getElementById("btn-csolo-start-offline");
    const csoloQrLobbyBox = document.getElementById("csolo-qr-lobby-box");
    const csoloMidgameQrBar = document.getElementById("csolo-midgame-qr-bar");

    if (btnCsoloToggleQr) {
      btnCsoloToggleQr.addEventListener("click", async () => {
        if (!state.csoloQuick.active) {
          await createCsoloQuickRoom();
          state.csoloQuick.qrDrawerVisible = true;
        } else {
          state.csoloQuick.qrDrawerVisible = !state.csoloQuick.qrDrawerVisible;
        }
        renderCsoloQuickUI();
      });
    }
    if (btnCsoloFullDisplay) {
      btnCsoloFullDisplay.addEventListener("click", () => {
        state.csoloQuick.fullDisplay = !state.csoloQuick.fullDisplay;
        renderCsoloQuickUI();
        if (state.charadesSolo) renderCsoloView();
      });
    }
    if (btnCsoloExitFull) {
      btnCsoloExitFull.addEventListener("click", () => {
        state.csoloQuick.fullDisplay = false;
        renderCsoloQuickUI();
        if (state.charadesSolo) renderCsoloView();
      });
    }
    if (btnCsoloStartOffline) {
      btnCsoloStartOffline.addEventListener("click", () => {
        if (window.AdInterstitialModal) {
          window.AdInterstitialModal.showBeforeGame({
            gameName: "من غير كلام",
            onContinue: () => startCsoloSession({ offlineOnly: true })
          });
        } else {
          startCsoloSession({ offlineOnly: true });
        }
      });
    }
    if (csoloQrLobbyBox) csoloQrLobbyBox.addEventListener("click", handleQuickHostBoxClick);
    if (csoloMidgameQrBar) csoloMidgameQrBar.addEventListener("click", handleQuickHostBoxClick);
    if (dom.btnCloseCharadesSolo) dom.btnCloseCharadesSolo.addEventListener("click", closeCharadesSoloModal);
    if (dom.csoloTeamCountPills) {
      dom.csoloTeamCountPills.querySelectorAll("[data-csolo-teams]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.csoloConfig.teamCount = Number(btn.dataset.csoloTeams) || 2;
          renderCsoloSetupUI();
        });
      });
    }
    if (dom.csoloDurationPills) {
      dom.csoloDurationPills.querySelectorAll("[data-csolo-dur]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.csoloConfig.durationSeconds = Number(btn.dataset.csoloDur) || 90;
          renderCsoloSetupUI();
        });
      });
    }
    if (dom.csoloRoundsPills) {
      dom.csoloRoundsPills.querySelectorAll("[data-csolo-rounds]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.csoloConfig.roundsPerTeam = Number(btn.dataset.csoloRounds) || 3;
          renderCsoloSetupUI();
        });
      });
    }
    if (dom.csoloSkipPills) {
      dom.csoloSkipPills.querySelectorAll("[data-csolo-skip]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.csoloConfig.skipLimit = Number(btn.dataset.csoloSkip);
          renderCsoloSetupUI();
        });
      });
    }
    if (dom.btnCsoloStartSession) {
      dom.btnCsoloStartSession.addEventListener("click", () => {
        if (window.AdInterstitialModal) {
          window.AdInterstitialModal.showBeforeGame({
            gameName: "من غير كلام",
            onContinue: () => startCsoloSession()
          });
        } else {
          startCsoloSession();
        }
      });
    }
    if (dom.btnCsoloBeginTurn) dom.btnCsoloBeginTurn.addEventListener("click", beginCsoloTurn);
    if (dom.btnCsoloPause) dom.btnCsoloPause.addEventListener("click", toggleCsoloPause);
    if (dom.btnCsoloGuessed) dom.btnCsoloGuessed.addEventListener("click", handleCsoloGuessed);
    if (dom.btnCsoloSkip) dom.btnCsoloSkip.addEventListener("click", handleCsoloSkip);
    if (dom.btnCsoloHint) dom.btnCsoloHint.addEventListener("click", handleCsoloHint);
    if (dom.btnCsoloNextTurn) dom.btnCsoloNextTurn.addEventListener("click", advanceCsoloTurn);
    if (dom.btnCsoloResultCard) dom.btnCsoloResultCard.addEventListener("click", openCsoloResultCard);
    if (dom.btnCsoloOpenHof) {
      dom.btnCsoloOpenHof.addEventListener("click", () => {
        closeCharadesSoloModal();
        openHallOfFameModal();
      });
    }
    if (dom.btnCsoloPlayAgain) dom.btnCsoloPlayAgain.addEventListener("click", openCharadesSoloModal);

    if (dom.btnCsoloHoldReveal) {
      const startHold = (e) => {
        if (e.cancelable) e.preventDefault();
        setCsoloHoldReveal(true);
      };
      const endHold = () => setCsoloHoldReveal(false);
      dom.btnCsoloHoldReveal.addEventListener("pointerdown", startHold);
      dom.btnCsoloHoldReveal.addEventListener("pointerup", endHold);
      dom.btnCsoloHoldReveal.addEventListener("pointerleave", endHold);
      dom.btnCsoloHoldReveal.addEventListener("pointercancel", endHold);
      dom.btnCsoloHoldReveal.addEventListener("contextmenu", (e) => e.preventDefault());
    }

    // أحداث نافذة قاعة المشاهير والأرشيف
    if (dom.btnCloseHof) dom.btnCloseHof.addEventListener("click", closeHallOfFameModal);
    if (dom.btnHofFooterClose) dom.btnHofFooterClose.addEventListener("click", closeHallOfFameModal);
    if (dom.hallOfFameModal) {
      dom.hallOfFameModal.addEventListener("click", (e) => {
        if (e.target === dom.hallOfFameModal) closeHallOfFameModal();
      });
    }
    if (dom.hofViewTabs) {
      dom.hofViewTabs.querySelectorAll("[data-hof-view]").forEach((tab) => {
        tab.addEventListener("click", () => {
          const v = tab.dataset.hofView;
          state.hofActiveView =
            v === "bara-salfa"
              ? "bara-salfa"
              : v === "mafia"
                ? "mafia"
                : v === "quiz-race"
                  ? "quiz-race"
                  : "seen-jeem";
          renderHallOfFameModal();
        });
      });
    }
    if (dom.hofModeFilters) {
      dom.hofModeFilters.querySelectorAll(".hof-filter-pill").forEach((pill) => {
        pill.addEventListener("click", () => {
          state.hofModeFilter = pill.dataset.hofMode || "all";
          renderHallOfFameModal();
        });
      });
    }
    if (dom.btnHofClearArchive) {
      dom.btnHofClearArchive.addEventListener("click", () => {
        const profile = historyStore.getActiveProfile();
        if (state.hofActiveView === "quiz-race") {
          openConfirmDialog({
            title: `تصفير إحصائيات «تحدي الكل» لمجموعة «${profile.name}»؟`,
            message: "سيتم حذف جميع سباقات وإحصائيات «تحدي الكل» المحفوظة لهذه المجموعة فقط.",
            confirmText: "نعم، صفّر الإحصائيات",
            onConfirm: () => {
              if (typeof archiveStore.clearQuizRaceProfileStats === "function") {
                archiveStore.clearQuizRaceProfileStats(profile.id);
              }
              renderHallOfFameModal();
              showToast(`🗑️ تم تصفير إحصائيات «تحدي الكل» لمجموعة «${profile.name}»`, "info");
            }
          });
          return;
        }
        if (state.hofActiveView === "mafia") {
          openConfirmDialog({
            title: `تصفير إحصائيات «المافيا» لمجموعة «${profile.name}»؟`,
            message: "سيتم حذف جميع جلسات وإحصائيات «المافيا» المحفوظة لهذه المجموعة فقط.",
            confirmText: "نعم، صفّر الإحصائيات",
            onConfirm: () => {
              if (typeof archiveStore.clearMafiaProfileStats === "function") {
                archiveStore.clearMafiaProfileStats(profile.id);
              }
              renderHallOfFameModal();
              showToast(`🗑️ تم تصفير إحصائيات «المافيا» لمجموعة «${profile.name}»`, "info");
            }
          });
          return;
        }
        if (state.hofActiveView === "bara-salfa") {
          openConfirmDialog({
            title: `تصفير إحصائيات «برا السالفة» لمجموعة «${profile.name}»؟`,
            message: "سيتم حذف جميع جولات وإحصائيات «برا السالفة» المحفوظة لهذه المجموعة فقط.",
            confirmText: "نعم، صفّر الإحصائيات",
            onConfirm: () => {
              if (typeof archiveStore.clearBaraSalfaProfileStats === "function") {
                archiveStore.clearBaraSalfaProfileStats(profile.id);
              }
              renderHallOfFameModal();
              showToast(`🗑️ تم تصفير إحصائيات «برا السالفة» لمجموعة «${profile.name}»`, "info");
            }
          });
          return;
        }
        openConfirmDialog({
          title: `تصفير أرشيف مجموعة «${profile.name}»؟`,
          message:
            "سيتم حذف جميع سجلات المباريات والأرقام القياسية لهذه المجموعة فقط، دون التأثير على سجل الأسئلة الملعوبة أو المجموعات الأخرى.",
          confirmText: "نعم، صفّر الأرشيف",
          onConfirm: () => {
            archiveStore.clearProfileArchive(profile.id);
            renderHallOfFameModal();
            showToast(`🗑️ تم تصفير أرشيف مجموعة «${profile.name}»`, "info");
          }
        });
      });
    }

    if (dom.btnAllPlayOpen) {
      dom.btnAllPlayOpen.addEventListener("click", openAllPlayForCurrentQuestion);
    }
    if (dom.btnWinnerReturnTournament) {
      dom.btnWinnerReturnTournament.addEventListener("click", () => {
        closeModal(dom.winnerModal);
        stopVictoryConfetti();
        state.activeTournamentMatch = null;
        returnToSetupScreen();
        if (window.SeenJeemTournament) window.SeenJeemTournament.open();
      });
    }
    if (dom.btnBlitzReturnTournament) {
      dom.btnBlitzReturnTournament.addEventListener("click", () => {
        closeBlitzModal();
        state.activeTournamentMatch = null;
        if (window.SeenJeemTournament) window.SeenJeemTournament.open();
      });
    }

    // --- ربط أحداث الحزمة الثانية عشرة (الفروقات، صورة الإجابة، التحديات الصوتية، صانع الفئات) ---
    if (dom.btnDiffIncrement) dom.btnDiffIncrement.addEventListener("click", incrementDifference);
    if (dom.btnDiffDecrement) dom.btnDiffDecrement.addEventListener("click", decrementDifference);
    if (dom.btnDiffReset) dom.btnDiffReset.addEventListener("click", resetDifferences);

    if (dom.btnAnsViewAnswer) dom.btnAnsViewAnswer.addEventListener("click", () => setAnswerImageViewMode("answer"));
    if (dom.btnAnsViewQuestion) dom.btnAnsViewQuestion.addEventListener("click", () => setAnswerImageViewMode("question"));
    if (dom.btnAnsViewCompare) dom.btnAnsViewCompare.addEventListener("click", () => setAnswerImageViewMode("compare"));
    if (dom.answerCompareQImg) {
      dom.answerCompareQImg.addEventListener("click", () => {
        if (dom.answerCompareQImg.src) openLightbox([{ src: dom.answerCompareQImg.src, caption: "صورة السؤال" }], 0);
      });
    }
    if (dom.answerCompareAImg) {
      dom.answerCompareAImg.addEventListener("click", () => {
        if (dom.answerCompareAImg.src) openLightbox([{ src: dom.answerCompareAImg.src, caption: "صورة الإجابة" }], 0);
      });
    }

    if (dom.btnAudioChPlay) dom.btnAudioChPlay.addEventListener("click", () => sendAudioChallengeAction("PLAY"));
    if (dom.btnAudioChPause) dom.btnAudioChPause.addEventListener("click", () => sendAudioChallengeAction("PAUSE"));
    if (dom.btnAudioChReplay) dom.btnAudioChReplay.addEventListener("click", () => sendAudioChallengeAction("REPLAY"));
    if (dom.btnAudioChTeaser) dom.btnAudioChTeaser.addEventListener("click", () => sendAudioChallengeAction("TEASER_5S", { seconds: 5 }));
    if (dom.audioChSeek) {
      dom.audioChSeek.addEventListener("change", () => {
        sendAudioChallengeAction("SEEK", { seconds: Number(dom.audioChSeek.value) || 0 });
      });
    }
    if (dom.audioChVolume) {
      dom.audioChVolume.addEventListener("input", () => {
        const vol = Math.min(1, Math.max(0, (Number(dom.audioChVolume.value) || 85) / 100));
        state.audioChallenge.status.volume = vol;
        sendAudioChallengeAction("SET_VOLUME", { volume: vol });
      });
    }
    if (dom.btnAudioChRoute) {
      dom.btnAudioChRoute.addEventListener("click", () => {
        stopActiveAudioChallenge();
        state.audioChallenge.route = state.audioChallenge.route === "host" ? "display" : "host";
        renderAudioChallengeHostUI();
        broadcastLiveDisplayState();
        showToast(
          state.audioChallenge.route === "host"
            ? "💻 تم توجيه صوت التحدي الصوتي لجهاز المقدّم (معاينة محلية)"
            : "📺 تم توجيه صوت التحدي الصوتي لشاشة التلفزيون فقط (بلا صدى)",
          "info"
        );
      });
    }

    if (window.SeenJeemAudioChallenge) {
      window.SeenJeemAudioChallenge.onChange((st) => {
        if (getEffectiveAudioChallengeRoute() !== "host") return;
        const prevPlaying = Boolean(state.audioChallenge.status && state.audioChallenge.status.playing);
        state.audioChallenge.status = { ...state.audioChallenge.status, ...st };
        renderAudioChallengeHostUI();
        if (prevPlaying !== Boolean(st.playing)) {
          broadcastLiveDisplayState();
        } else if (state.dualScreen.connected) {
          broadcastLiveDisplayState({ skipWireless: true });
        }
      });
    }

    if (dom.btnOpenCustomPackBuilder && window.SeenJeemCustomPackBuilder) {
      dom.btnOpenCustomPackBuilder.addEventListener("click", () =>
        requireAuthForAction(() => window.SeenJeemCustomPackBuilder.open(), {
          reasonText: "سجّل دخولك لإنشاء وحفظ فئاتك الخاصة ومزامنتها."
        })
      );
    }
    const btnOpenCustomPackBuilderSj = document.getElementById("btn-open-custom-pack-builder-sj");
    if (btnOpenCustomPackBuilderSj && window.SeenJeemCustomPackBuilder) {
      btnOpenCustomPackBuilderSj.addEventListener("click", () =>
        requireAuthForAction(() => window.SeenJeemCustomPackBuilder.open(), {
          reasonText: "سجّل دخولك لإنشاء وحفظ فئاتك الخاصة ومزامنتها."
        })
      );
    }
    if (dom.btnBankOpenPackBuilder && window.SeenJeemCustomPackBuilder) {
      dom.btnBankOpenPackBuilder.addEventListener("click", () => {
        closeBankManagerModal();
        window.SeenJeemCustomPackBuilder.open();
      });
    }

    // --- ربط أحداث الحزمة السادسة عشرة (بوابة الألعاب + تسجيل الدخول + ملفي الشخصي + لوحة الإدارة للمالك فقط) ---
    const btnLaunchSeenJeem = document.getElementById("btn-launch-seen-jeem");
    if (btnLaunchSeenJeem) {
      btnLaunchSeenJeem.addEventListener("click", () =>
        requireAuthForAction(showSeenJeemSetup, {
          reasonText: "سجّل دخولك بحساب Google لبدء «التحدي الثقافي» ومنع تكرار الأسئلة."
        })
      );
    }
    const btnBackToHubFromSj = document.getElementById("btn-back-to-hub-from-sj");
    if (btnBackToHubFromSj) {
      btnBackToHubFromSj.addEventListener("click", () => showGameHub());
    }
    const btnHubLogoHome = document.getElementById("btn-hub-logo-home");
    if (btnHubLogoHome) {
      btnHubLogoHome.addEventListener("click", () => showGameHub());
    }
    const btnHubSettingsMenu = document.getElementById("btn-hub-settings-menu");
    const hubSettingsDropdown = document.getElementById("hub-settings-dropdown");
    if (btnHubSettingsMenu && hubSettingsDropdown) {
      const closeSettingsMenu = () => {
        hubSettingsDropdown.hidden = true;
        btnHubSettingsMenu.setAttribute("aria-expanded", "false");
      };
      btnHubSettingsMenu.addEventListener("click", (e) => {
        e.stopPropagation();
        const willOpen = hubSettingsDropdown.hidden;
        hubSettingsDropdown.hidden = !willOpen;
        btnHubSettingsMenu.setAttribute("aria-expanded", willOpen ? "true" : "false");
      });
      hubSettingsDropdown.addEventListener("click", (e) => {
        e.stopPropagation();
      });
      document.addEventListener("click", () => {
        if (!hubSettingsDropdown.hidden) closeSettingsMenu();
      });
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && !hubSettingsDropdown.hidden) closeSettingsMenu();
      });
      ["btn-audio-mixer-setup", "btn-open-admin-studio", "btn-open-admin-panel"].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.addEventListener("click", () => closeSettingsMenu());
      });
    }

    const btnInviteFriends = document.getElementById("btn-invite-friends");
    if (btnInviteFriends) {
      btnInviteFriends.addEventListener("click", async () => {
        const shareText = "يلا نلعب تعليلة الليلة! 9 ألعاب جمعات وتحدي بدون تحميل: https://meedanplay.app";
        const shareUrl = "https://meedanplay.app";
        if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
          try {
            await navigator.share({
              title: "تعليلة | منصة ألعاب الجمعات والتحدي",
              text: "يلا نلعب تعليلة الليلة! 9 ألعاب جمعات وتحدي بدون تحميل:",
              url: shareUrl
            });
            return;
          } catch (err) {
            if (err && err.name === "AbortError") return;
          }
        }
        try {
          if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
            await navigator.clipboard.writeText(shareText);
            showToast("📋 تم نسخ رسالة الدعوة! شاركها مع شلتك الآن 🌙", "success");
            return;
          }
        } catch (_e) {}
        try {
          const ta = document.createElement("textarea");
          ta.value = shareText;
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          ta.remove();
          showToast("📋 تم نسخ رسالة الدعوة! شاركها مع شلتك الآن 🌙", "success");
        } catch (_e2) {
          showToast(shareUrl, "info");
        }
      });
    }

    const btnHubCycleTheme = document.getElementById("btn-hub-cycle-theme");
    if (btnHubCycleTheme) {
      btnHubCycleTheme.addEventListener("click", () => {
        const order = ["original", "retro", "majlis"];
        const current = order.includes(state.theme) ? state.theme : "original";
        const idx = order.indexOf(current);
        const next = order[(idx + 1) % order.length];
        applyTheme(next, true);
        if (window.SeenJeemProfile) window.SeenJeemProfile.updateProfile({ preferredTheme: next });
        const labels = {
          original: "الأصلي",
          retro: "بيكسل أركيد (Retro)",
          majlis: "مجلس (سهرة شتوية)"
        };
        showToast(`🎨 تم تبديل المظهر إلى «${labels[next] || next}»`, "info");
      });
    }
    const btnOpenAdminStudio = document.getElementById("btn-open-admin-studio");
    if (btnOpenAdminStudio) {
      btnOpenAdminStudio.addEventListener("click", () => {
        if (!isAdminAllowed()) return;
        if (
          window.AlMaidanAdminQuestionStudio &&
          typeof window.AlMaidanAdminQuestionStudio.open === "function"
        ) {
          window.AlMaidanAdminQuestionStudio.open();
        }
      });
    }
    const btnOpenAdminPanel = document.getElementById("btn-open-admin-panel");
    if (btnOpenAdminPanel) {
      btnOpenAdminPanel.addEventListener("click", () => {
        if (!isAdminAllowed()) return;
        openBankManagerModal();
      });
    }
    bindAdminPlaySimulatorButtons();
    const btnAdminSyncSheets = document.getElementById("btn-admin-sync-sheets");
    if (btnAdminSyncSheets) {
      btnAdminSyncSheets.addEventListener("click", () => {
        if (!isAdminAllowed()) return;
        syncFromGoogleSheets(true);
        if (
          window.AlMaidanAdminDashboard &&
          typeof window.AlMaidanAdminDashboard.refreshEmbedded === "function"
        ) {
          window.AlMaidanAdminDashboard.refreshEmbedded().catch(() => {});
        }
      });
    }
    const btnOpenPlayerProfile = document.getElementById("btn-open-player-profile");
    if (btnOpenPlayerProfile) {
      btnOpenPlayerProfile.addEventListener("click", () =>
        requireAuthForAction(() => openProfileModal(), {
          reasonText: "سجّل دخولك لعرض ملفك الشخصي وإحصائياتك وأوسمتك."
        })
      );
    }

    // زر الحساب في الهيدر: يفتح «تسجيل الدخول» عند عدم الدخول، ويفتح «ملفي الشخصي» عند تسجيل الدخول
    if (dom.btnCloudSyncPill) {
      dom.btnCloudSyncPill.addEventListener("click", () => {
        const cs = window.SeenJeemCloudSync;
        if (cs && cs.isSignedIn()) {
          openProfileModal();
        } else {
          pendingAuthAction = null;
          openAuthLoginModal();
        }
      });
    }

    // أحداث بوابة تسجيل الدخول الإجبارية (#auth-gate-screen)
    const authGateRemember = document.getElementById("auth-gate-remember-me");
    const btnAuthGateGoogle = document.getElementById("btn-auth-gate-google");
    const btnAuthGateRedirect = document.getElementById("btn-auth-gate-redirect");

    if (authGateRemember) {
      authGateRemember.addEventListener("change", () => {
        if (window.SeenJeemCloudSync && typeof window.SeenJeemCloudSync.setRememberMe === "function") {
          window.SeenJeemCloudSync.setRememberMe(Boolean(authGateRemember.checked));
        }
      });
    }
    if (btnAuthGateGoogle) {
      btnAuthGateGoogle.addEventListener("click", async () => {
        const cs = window.SeenJeemCloudSync;
        if (!cs) return;
        const rememberMe = authGateRemember ? Boolean(authGateRemember.checked) : true;
        btnAuthGateGoogle.disabled = true;
        setAuthGateFeedback("info", "⏳ جاري فتح نافذة تسجيل الدخول بحساب Google...");
        const res = await cs.signInWithGoogle({ useRedirect: false, rememberMe });
        btnAuthGateGoogle.disabled = false;
        if (res.ok) {
          if (btnAuthGateRedirect) btnAuthGateRedirect.hidden = true;
          setAuthGateFeedback("", "");
          renderCloudSyncUI();
          showToast("✨ أهلاً بك في تعليلة! تم تسجيل الدخول بنجاح", "success");
        } else {
          if (btnAuthGateRedirect) btnAuthGateRedirect.hidden = !res.suggestRedirect;
          setAuthGateFeedback("warning", `⚠️ ${res.error || "تعذّر تسجيل الدخول حالياً."}`);
        }
      });
    }
    if (btnAuthGateRedirect) {
      btnAuthGateRedirect.addEventListener("click", () => {
        if (window.SeenJeemCloudSync) {
          const rememberMe = authGateRemember ? Boolean(authGateRemember.checked) : true;
          window.SeenJeemCloudSync.signInWithGoogle({ useRedirect: true, rememberMe });
        }
      });
    }

    // أحداث نافذة تسجيل الدخول الاحتياطية
    const authLoginModal = document.getElementById("auth-login-modal");
    const btnCloseAuthLogin = document.getElementById("btn-close-auth-login");
    const authModalRemember = document.getElementById("auth-modal-remember-me");
    const btnAuthGoogleSignin = document.getElementById("btn-auth-google-signin");
    const btnAuthGoogleRedirect = document.getElementById("btn-auth-google-redirect");

    if (btnCloseAuthLogin) {
      btnCloseAuthLogin.addEventListener("click", () => closeAuthLoginModal({ clearPending: true }));
    }
    if (authModalRemember) {
      authModalRemember.addEventListener("change", () => {
        if (window.SeenJeemCloudSync && typeof window.SeenJeemCloudSync.setRememberMe === "function") {
          window.SeenJeemCloudSync.setRememberMe(Boolean(authModalRemember.checked));
        }
      });
    }
    if (authLoginModal) {
      authLoginModal.addEventListener("click", (e) => {
        if (e.target === authLoginModal) closeAuthLoginModal({ clearPending: true });
      });
    }
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && authLoginModal && authLoginModal.classList.contains("open")) {
        closeAuthLoginModal({ clearPending: true });
      }
    });
    if (btnAuthGoogleSignin) {
      btnAuthGoogleSignin.addEventListener("click", async () => {
        const cs = window.SeenJeemCloudSync;
        if (!cs) return;
        const rememberMe = authModalRemember ? Boolean(authModalRemember.checked) : cs.getRememberMe();
        setAuthLoginFeedback("info", "⏳ جاري فتح نافذة تسجيل الدخول بحساب Google...");
        const res = await cs.signInWithGoogle({ useRedirect: false, rememberMe });
        if (res.ok) {
          if (btnAuthGoogleRedirect) btnAuthGoogleRedirect.hidden = true;
          closeAuthLoginModal({ clearPending: false });
          renderCloudSyncUI();
          showToast("✨ أهلاً بك! تم تسجيل الدخول وحفظ بياناتك بنجاح", "success");
          runPendingAuthAction();
        } else {
          if (btnAuthGoogleRedirect) btnAuthGoogleRedirect.hidden = !res.suggestRedirect;
          setAuthLoginFeedback("warning", `⚠️ ${res.error || "تعذّر تسجيل الدخول حالياً."}`);
        }
      });
    }
    if (btnAuthGoogleRedirect) {
      btnAuthGoogleRedirect.addEventListener("click", () => {
        if (window.SeenJeemCloudSync) {
          const rememberMe = authModalRemember ? Boolean(authModalRemember.checked) : window.SeenJeemCloudSync.getRememberMe();
          window.SeenJeemCloudSync.signInWithGoogle({ useRedirect: true, rememberMe });
        }
      });
    }

    // أحداث نافذة «ملفي الشخصي»
    const profileModal = document.getElementById("profile-modal");
    const btnCloseProfileModal = document.getElementById("btn-close-profile-modal");
    if (btnCloseProfileModal) btnCloseProfileModal.addEventListener("click", closeProfileModal);
    if (profileModal) {
      profileModal.addEventListener("click", (e) => {
        if (e.target === profileModal) closeProfileModal();
      });
    }

    if (window.SeenJeemProfile) {
      window.SeenJeemProfile.onChange(() => {
        renderCloudSyncUI();
      });
    }
    if (window.SeenJeemCloudSync) {
      window.SeenJeemCloudSync.onChange((st) => renderCloudSyncUI(st));
    }
    if (dom.btnCloudGoogleSignin) {
      dom.btnCloudGoogleSignin.addEventListener("click", async () => {
        const cs = window.SeenJeemCloudSync;
        if (!cs) return;
        setCloudSyncFeedback("info", "⏳ جاري فتح نافذة تسجيل الدخول بحساب Google...");
        const res = await cs.signInWithGoogle({ useRedirect: false });
        if (res.ok) {
          if (dom.btnCloudGoogleRedirect) dom.btnCloudGoogleRedirect.hidden = true;
          setCloudSyncFeedback("success", "✅ تم تسجيل الدخول وحفظ البيانات بنجاح!");
          showToast("✨ تم تسجيل الدخول وحفظ بياناتك بنجاح!", "success");
        } else {
          if (dom.btnCloudGoogleRedirect) dom.btnCloudGoogleRedirect.hidden = !res.suggestRedirect;
          setCloudSyncFeedback("warning", `⚠️ ${res.error || "تعذّر تسجيل الدخول."}`);
        }
      });
    }
    if (dom.btnCloudGoogleRedirect) {
      dom.btnCloudGoogleRedirect.addEventListener("click", () => {
        if (window.SeenJeemCloudSync) {
          window.SeenJeemCloudSync.signInWithGoogle({ useRedirect: true });
        }
      });
    }
    if (dom.btnCloudSignout) {
      dom.btnCloudSignout.addEventListener("click", async () => {
        if (!window.SeenJeemCloudSync) return;
        await window.SeenJeemCloudSync.signOut();
        setCloudSyncFeedback("info", "تم تسجيل الخروج بنجاح — جميع بياناتك محفوظة على هذا الجهاز.");
        showToast("🚪 تم تسجيل الخروج بنجاح (بياناتك محفوظة على هذا الجهاز)", "info");
      });
    }
    if (dom.btnCloudSyncNow) {
      dom.btnCloudSyncNow.addEventListener("click", async () => {
        if (!window.SeenJeemCloudSync) return;
        setCloudSyncFeedback("info", "🔄 جاري حفظ وتحديث البيانات الآن...");
        const res = await window.SeenJeemCloudSync.syncNow({ silent: false });
        if (res.ok) {
          setCloudSyncFeedback("success", "✅ تم حفظ وتحديث بياناتك بنجاح!");
          showToast("🟢 تم حفظ وتحديث بياناتك بنجاح!", "success");
        } else {
          setCloudSyncFeedback("warning", `⚠️ ${res.error || "تعذّر التحديث."}`);
        }
      });
    }
    if (dom.btnCloudPushLocal) {
      dom.btnCloudPushLocal.addEventListener("click", () => {
        openConfirmDialog({
          title: "اعتماد نسخة هذا الجهاز على السحابة؟",
          message: "سيتم استبدال النسخة المحفوظة في حسابك السحابي بنسخة هذا الجهاز الحالية.",
          confirmText: "⬆️ نعم، اعتمد نسخة هذا الجهاز",
          onConfirm: async () => {
            const res = await window.SeenJeemCloudSync.pushLocalOverride();
            setCloudSyncFeedback(
              res.ok ? "success" : "error",
              res.ok ? "✅ تم اعتماد نسخة هذا الجهاز على السحابة." : `❌ ${res.error}`
            );
          }
        });
      });
    }
    if (dom.btnCloudPullCloud) {
      dom.btnCloudPullCloud.addEventListener("click", () => {
        openConfirmDialog({
          title: "استرجاع نسخة السحابة على هذا الجهاز؟",
          message: "سيتم استبدال السجلات النصية المحلية على هذا الجهاز بنسخة حسابك السحابي (دون المساس بصور وصوتيات فئاتي الخاصة).",
          confirmText: "⬇️ نعم، استرجع نسخة السحابة",
          onConfirm: async () => {
            const res = await window.SeenJeemCloudSync.pullCloudOverride();
            setCloudSyncFeedback(
              res.ok ? "success" : "error",
              res.ok ? "✅ تم استرجاع نسخة السحابة على هذا الجهاز." : `❌ ${res.error}`
            );
          }
        });
      });
    }

    if (dom.btnSaveSheetReportCfg) {
      dom.btnSaveSheetReportCfg.addEventListener("click", () => {
        const rs = window.SeenJeemSheetReportSync;
        if (!rs) return;
        const res = rs.saveConfig({
          webhookUrl: dom.sheetReportWebhookInput ? dom.sheetReportWebhookInput.value : "",
          secret: dom.sheetReportSecretInput ? dom.sheetReportSecretInput.value : ""
        });
        if (res.ok) {
          setSheetReportFeedback("success", "✅ تم حفظ إعدادات إرسال البلاغات بنجاح.");
          renderBankFlaggedSection();
          showToast("💾 تم حفظ إعدادات إرسال البلاغات", "success");
        } else {
          setSheetReportFeedback("error", `❌ ${res.error}`);
        }
      });
    }
    if (dom.btnTestSheetReport) {
      dom.btnTestSheetReport.addEventListener("click", async () => {
        const rs = window.SeenJeemSheetReportSync;
        if (!rs) return;
        const saveRes = rs.saveConfig({
          webhookUrl: dom.sheetReportWebhookInput ? dom.sheetReportWebhookInput.value : "",
          secret: dom.sheetReportSecretInput ? dom.sheetReportSecretInput.value : ""
        });
        if (!saveRes.ok) {
          setSheetReportFeedback("error", `❌ ${saveRes.error}`);
          return;
        }
        dom.btnTestSheetReport.disabled = true;
        setSheetReportFeedback("info", "⏳ جاري إرسال اختبار اتصال...");
        const res = await rs.testConnection();
        dom.btnTestSheetReport.disabled = false;
        if (res.ok) {
          setSheetReportFeedback("success", "✅ نجح الاتصال! تم استلام الاختبار بنجاح.");
          showToast("🧪 نجح اختبار إرسال البلاغات!", "success");
        } else {
          setSheetReportFeedback("error", `❌ ${res.error}`);
        }
      });
    }
    if (dom.btnSendPendingFlags) {
      dom.btnSendPendingFlags.addEventListener("click", async () => {
        const rs = window.SeenJeemSheetReportSync;
        if (!rs) return;
        dom.btnSendPendingFlags.disabled = true;
        setSheetReportFeedback("info", "📤 جاري إرسال البلاغات المعلّقة...");
        const res = await rs.sendAllPending();
        renderBankFlaggedSection();
        if (res.total === 0) {
          setSheetReportFeedback("info", "جميع البلاغات مرسلة مسبقاً — لا توجد بلاغات معلّقة.");
        } else if (res.ok) {
          setSheetReportFeedback("success", `✅ تم إرسال جميع البلاغات المعلّقة بنجاح (${res.sent} / ${res.total}).`);
          showToast(`📤 تم إرسال ${res.sent} بلاغ بنجاح!`, "success");
        } else {
          setSheetReportFeedback("warning", `⚠️ تم إرسال ${res.sent} وفشل ${res.failed}: ${res.error || ""}`);
        }
      });
    }

    // --- ربط أحداث الحزمة التاسعة (الغرفة اللاسلكية + QR + إعدادات Firebase + جرس السرعة) ---
    if (dom.btnOpenWirelessSetup) dom.btnOpenWirelessSetup.addEventListener("click", openWirelessRoomModal);
    if (dom.btnOpenWirelessGame) dom.btnOpenWirelessGame.addEventListener("click", openWirelessRoomModal);
    if (dom.btnCloseWirelessModal) dom.btnCloseWirelessModal.addEventListener("click", closeWirelessRoomModal);
    if (dom.wirelessRoomModal) {
      dom.wirelessRoomModal.addEventListener("click", (e) => {
        if (e.target === dom.wirelessRoomModal) closeWirelessRoomModal();
      });
    }
    if (dom.btnCreateWirelessRoom) dom.btnCreateWirelessRoom.addEventListener("click", createWirelessRoom);
    if (dom.btnCloseWirelessRoom) {
      dom.btnCloseWirelessRoom.addEventListener("click", () => {
        openConfirmDialog({
          title: "إغلاق الغرفة؟",
          message: "سيتم فصل جميع الهواتف المتصلة وإنهاء الغرفة فوراً، مع استمرار المباراة على جهازك دون انقطاع.",
          confirmText: "نعم، أغلق الغرفة",
          onConfirm: () => closeWirelessRoom()
        });
      });
    }
    if (dom.btnToggleWirelessSettings) {
      dom.btnToggleWirelessSettings.addEventListener("click", () => {
        if (!isAdminAllowed()) return;
        state.wireless.settingsOpen = !state.wireless.settingsOpen;
        renderWirelessRoomModal();
      });
    }
    if (dom.btnFbParseSnippet && dom.fbPasteSnippet) {
      dom.btnFbParseSnippet.addEventListener("click", () => {
        if (!firebaseCfgStore) return;
        const parsed = firebaseCfgStore.parseConfigSnippet(dom.fbPasteSnippet.value);
        if (!parsed) {
          setWirelessFeedback("warning", "تعذّر استخراج الإعدادات من النص — تأكد من لصق بيانات الربط بشكل صحيح.");
          return;
        }
        if (dom.fbApiKey) dom.fbApiKey.value = parsed.apiKey;
        if (dom.fbAuthDomain) dom.fbAuthDomain.value = parsed.authDomain;
        if (dom.fbDatabaseUrl) dom.fbDatabaseUrl.value = parsed.databaseURL;
        if (dom.fbProjectId) dom.fbProjectId.value = parsed.projectId;
        if (dom.fbAppId) dom.fbAppId.value = parsed.appId;
        setWirelessFeedback("success", "✨ تم استخراج بيانات الربط بنجاح — اضغط «💾 حفظ الإعدادات» ثم «🔌 اختبار الاتصال».");
      });
    }
    if (dom.btnFbSaveConfig) dom.btnFbSaveConfig.addEventListener("click", saveFirebaseSettingsFromForm);
    if (dom.btnFbTestConn) dom.btnFbTestConn.addEventListener("click", testFirebaseConnectionFromForm);
    if (dom.btnFbClearConfig) {
      dom.btnFbClearConfig.addEventListener("click", () => {
        if (firebaseCfgStore) firebaseCfgStore.clearOverrideConfig();
        populateFirebaseSettingsInputs();
        setWirelessFeedback("info", "تم مسح إعدادات الربط المحفوظة على جهازك.");
      });
    }
    if (dom.btnToggleHostQrPrivacy) {
      dom.btnToggleHostQrPrivacy.addEventListener("click", () => {
        state.wireless.hostQrHidden = !state.wireless.hostQrHidden;
        renderWirelessRoomModal();
      });
    }
    if (dom.btnToggleTvQr) {
      dom.btnToggleTvQr.addEventListener("click", () => {
        state.wireless.showQrOnTv = !state.wireless.showQrOnTv;
        renderWirelessRoomModal();
        broadcastLiveDisplayState();
      });
    }
    if (dom.btnCopyRemoteUrl) {
      dom.btnCopyRemoteUrl.addEventListener("click", () => {
        if (!state.wireless.remoteUrl) return;
        navigator.clipboard?.writeText(state.wireless.remoteUrl).then(() => {
          showToast("📋 تم نسخ رابط ريموت المقدّم السري", "success");
        });
      });
    }
    if (dom.btnCopyPlayerUrl) {
      dom.btnCopyPlayerUrl.addEventListener("click", () => {
        if (!state.wireless.playerUrl) return;
        navigator.clipboard?.writeText(state.wireless.playerUrl).then(() => {
          showToast("📋 تم نسخ رابط انضمام الفرق", "success");
        });
      });
    }
    [dom.btnWbOpen, dom.btnModalWbOpen].forEach((b) => b && b.addEventListener("click", openSpeedBuzzer));
    [dom.btnWbLock, dom.btnModalWbLock].forEach((b) => b && b.addEventListener("click", lockSpeedBuzzer));
    [dom.btnWbReset, dom.btnModalWbReset].forEach((b) => b && b.addEventListener("click", resetSpeedBuzzer));
    if (dom.btnWirelessToggleLock) {
      dom.btnWirelessToggleLock.addEventListener("click", toggleWirelessJoinLock);
    }
    if (dom.btnWirelessToggleCap) {
      dom.btnWirelessToggleCap.addEventListener("click", () => toggleWirelessMaxDevicesPerTeam());
    }
    if (dom.resultCardModal) {
      dom.resultCardModal.addEventListener("click", (e) => {
        if (e.target === dom.resultCardModal) closeResultCardModal();
      });
    }
    if (dom.resultCardFormatSwitcher) {
      dom.resultCardFormatSwitcher.addEventListener("click", (e) => {
        const btn = e.target && e.target.closest ? e.target.closest("[data-card-format]") : null;
        if (!btn) return;
        const nextFormat = btn.dataset.cardFormat === "post" ? "post" : "story";
        if (nextFormat === state.resultCardFormat) return;
        state.resultCardFormat = nextFormat;
        syncResultCardFormatUi();
        renderResultCardPreview();
      });
    }
    if (dom.btnDownloadResultCard) {
      dom.btnDownloadResultCard.addEventListener("click", () => {
        const cardGen = window.SeenJeemResultCard || resultCardGen;
        if (!cardGen || !state.currentResultCardBlob) return;
        const formatSuffix = state.resultCardFormat === "post" ? "post" : "story";
        const basePrefix = state.currentResultCardPrefix || "seen-jeem-result";
        const fname = cardGen.getDefaultFilename(`${basePrefix}-${formatSuffix}`);
        cardGen.downloadBlobAsPNG(state.currentResultCardBlob, fname);
        showToast(`تم تنزيل بطاقة النتيجة (${fname})`, "success");
      });
    }
    if (dom.btnShareResultCard) {
      dom.btnShareResultCard.addEventListener("click", async () => {
        const cardGen = window.SeenJeemResultCard || resultCardGen;
        if (!cardGen || !state.currentResultCardBlob) return;
        const res = await cardGen.shareResultBlob(state.currentResultCardBlob);
        if (res.ok) {
          showToast("تمت مشاركة بطاقة النتيجة بنجاح!", "success");
        } else if (res.reason !== "aborted") {
          showToast("تعذّرت المشاركة المباشرة — يمكنك تنزيل الصورة أو نسخها", "warning");
        }
      });
    }
    if (dom.btnCopyResultCard) {
      dom.btnCopyResultCard.addEventListener("click", async () => {
        const cardGen = window.SeenJeemResultCard || resultCardGen;
        if (!cardGen || !state.currentResultCardBlob) return;
        const res = await cardGen.copyResultBlobToClipboard(state.currentResultCardBlob);
        if (res.ok) {
          showToast("تم نسخ صورة بطاقة النتيجة إلى الحافظة!", "success");
        } else {
          showToast("المتصفح لا يدعم نسخ الصور للحافظة — استخدم زر تنزيل PNG", "warning");
        }
      });
    }

    document.addEventListener("click", (e) => {
      const pops = [dom.soundboardPopover, dom.intermissionPopover, dom.displayPrefsPopover];
      const triggers = [
        dom.btnOpenSoundboard,
        dom.btnSoundboardInQuestion,
        dom.btnOpenIntermission,
        dom.btnIntermissionInQuestion,
        dom.btnOpenDisplayPrefs
      ];
      if (triggers.some((t) => t && (e.target === t || t.contains(e.target)))) return;
      if (pops.some((p) => p && !p.hidden && p.contains(e.target))) return;
      closeAllHostToolPopovers();
    });

    // تبديل الاهتزاز اللمسي في قائمة التفضيلات وإعدادات الصوت والقائمة الرئيسية
    document.querySelectorAll(".js-haptics-toggle").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!window.TaaleelahHaptics) return;
        const next = window.TaaleelahHaptics.toggle();
        syncHapticsToggleUI();
        showToast(
          next ? "📳 تم تفعيل الاهتزاز اللمسي" : "🔇 تم إيقاف الاهتزاز اللمسي",
          "info"
        );
      });
    });
    if (window.TaaleelahHaptics && typeof window.TaaleelahHaptics.onChange === "function") {
      window.TaaleelahHaptics.onChange(syncHapticsToggleUI);
    }
    syncHapticsToggleUI();

    if (dom.btnVisibilityResumeTimer) {
      dom.btnVisibilityResumeTimer.addEventListener("click", resumeVisibilityAutoPausedTimer);
    }
    if (dom.btnVisibilityResumeDismiss) {
      dom.btnVisibilityResumeDismiss.addEventListener("click", () => hideVisibilityResumeBanner(true));
    }

    // اختصارات لوحة المفاتيح وحفظ الحالة وإيقاف المؤقت التلقائي عند إخفاء التبويب أو التجميد أو الإغلاق (Android/iOS PWA)
    document.addEventListener("keydown", handleGlobalKeydown);
    document.addEventListener("visibilitychange", handleDocumentVisibilityChange);
    window.addEventListener("pagehide", handlePageLifecycleSave);
    window.addEventListener("freeze", handlePageLifecycleSave);
    window.addEventListener("beforeunload", cleanupAppResources);
  }

  function resolveInitialUrlMode() {
    let rawMode = "";
    let hasJoinParam = false;
    try {
      const pathStr = String((window.location && window.location.pathname) || "").trim().toLowerCase();
      if (pathStr === "/tv" || pathStr === "/tv/") return "tv";
      const searchStr = String((window.location && window.location.search) || window.__TAALEELAH_INITIAL_SEARCH__ || "");
      const sp = new URLSearchParams(searchStr);
      rawMode = String(sp.get("mode") || "").trim().toLowerCase();
      hasJoinParam = sp.has("join");
    } catch (_err) {}
    if (rawMode === "tv") return "tv";
    if (rawMode === "tv-join" || hasJoinParam) return "tv-join";
    if (rawMode === "mafia-player") return "mafia-player";
    if (rawMode === "ff-buzzer" || rawMode === "feud-player") return "feud-player";
    if (rawMode === "ff-host" || rawMode === "feud-host") return "feud-host";
    if (realtimeUtils && typeof realtimeUtils.getUrlMode === "function") {
      const rtMode = realtimeUtils.getUrlMode();
      if (rtMode && rtMode !== "host") return rtMode;
    }
    if (liveSync && typeof liveSync.isDisplayMode === "function" && liveSync.isDisplayMode()) {
      return "display";
    }
    return "host";
  }

  function bypassAuthGateForCompanionView() {
    const gate = document.getElementById("auth-gate-screen");
    if (gate) {
      gate.hidden = true;
      gate.setAttribute("data-state", "bypassed");
    }
    document.documentElement.classList.remove("auth-gate-locked");
  }

  function init() {
    // 0) التوجيه التلقائي للأوضاع المستقلة (/tv | ?mode=tv | ?mode=display | ?mode=remote | ?mode=player | ?mode=feud-player | ?mode=feud-host) بتوافق تام مع النشر الساكن
    const urlMode = resolveInitialUrlMode();
    if (urlMode !== "host") {
      bypassAuthGateForCompanionView();
    }
    const runCompanionBundle = (bundleName, getCtrl, initArg) => {
      const start = () => {
        const ctrl = getCtrl();
        if (ctrl && typeof ctrl.init === "function") {
          if (initArg !== undefined) ctrl.init(initArg);
          else ctrl.init();
        }
      };
      if (getCtrl()) {
        start();
        return;
      }
      if (window.TaaleelahLazyLoader && typeof window.TaaleelahLazyLoader.ensureBundle === "function") {
        window.TaaleelahLazyLoader.ensureBundle(bundleName).then(start).catch((err) => {
          console.error("Failed loading companion view:", bundleName, err);
        });
      }
    };

    const scheduleLiveAnalyticsBoot = () => {
      const startLoad = () => {
        if (window.TaaleelahLiveAnalytics) return;
        if (window.TaaleelahLazyLoader && typeof window.TaaleelahLazyLoader.loadScript === "function") {
          window.TaaleelahLazyLoader.loadScript("src/utils/liveAnalytics.js").catch(() => {});
        }
      };
      if (typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(startLoad, { timeout: 2500 });
      } else {
        setTimeout(startLoad, 1400);
      }
    };

    if (urlMode === "tv") {
      if (window.SeenJeemPWA && typeof window.SeenJeemPWA.init === "function") {
        window.SeenJeemPWA.init();
      }
      if (window.AlMaidanPlatform && typeof window.AlMaidanPlatform.startRealtimeSync === "function") {
        window.AlMaidanPlatform.startRealtimeSync();
      }
      scheduleLiveAnalyticsBoot();
      runCompanionBundle("companion:tv", () => window.TaaleelahTvView);
      return;
    }
    if (urlMode === "tv-join") {
      if (window.SeenJeemPWA && typeof window.SeenJeemPWA.init === "function") {
        window.SeenJeemPWA.init();
      }
      if (window.AlMaidanPlatform && typeof window.AlMaidanPlatform.startRealtimeSync === "function") {
        window.AlMaidanPlatform.startRealtimeSync();
      }
      scheduleLiveAnalyticsBoot();
      runCompanionBundle("companion:tv-join", () => window.TaaleelahTvJoinView, { standalone: true });
      return;
    }
    if (urlMode === "display") {
      runCompanionBundle("companion:display", () => window.SeenJeemDisplayView);
      return;
    }
    if (urlMode === "remote") {
      runCompanionBundle("companion:remote", () => window.SeenJeemRemoteHostView);
      return;
    }
    if (urlMode === "player") {
      runCompanionBundle("companion:player", () => window.SeenJeemPlayerView);
      return;
    }
    if (urlMode === "bara-player") {
      runCompanionBundle("companion:bara-player", () => window.SeenJeemBaraPlayerView);
      return;
    }
    if (urlMode === "mafia-player") {
      // توجيه روابط ?mode=mafia-player بسلاسة إلى شاشة لاعب «تعليلة TV» الموحّدة (?mode=tv-join)
      try {
        const sp = new URLSearchParams(window.location.search || "");
        const code = String(sp.get("room") || sp.get("join") || "")
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, "")
          .slice(0, 4);
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set("mode", "tv-join");
        if (code) nextUrl.searchParams.set("room", code);
        else nextUrl.searchParams.delete("room");
        window.history.replaceState({}, "", nextUrl.toString());
      } catch (_e) {}
      if (window.SeenJeemPWA && typeof window.SeenJeemPWA.init === "function") {
        window.SeenJeemPWA.init();
      }
      if (window.AlMaidanPlatform && typeof window.AlMaidanPlatform.startRealtimeSync === "function") {
        window.AlMaidanPlatform.startRealtimeSync();
      }
      scheduleLiveAnalyticsBoot();
      runCompanionBundle("companion:tv-join", () => window.TaaleelahTvJoinView, { standalone: true });
      return;
    }
    if (urlMode === "blitz-player" || urlMode === "mgk-player" || urlMode === "audio-player") {
      runCompanionBundle("companion:quick-player", () => window.SeenJeemQuickGamePlayerView, urlMode);
      return;
    }
    if (urlMode === "quiz-race-player") {
      runCompanionBundle("companion:quiz-race-player", () => window.SeenJeemQuizRacePlayerView);
      return;
    }
    if (urlMode === "feud-player") {
      runCompanionBundle("companion:feud-player", () => window.SeenJeemFamilyFeudPlayerView);
      return;
    }
    if (urlMode === "feud-host") {
      runCompanionBundle("companion:feud-host", () => window.SeenJeemFamilyFeudHostView);
      return;
    }

    // جسر خفيف يسمح لوحدات «برا السالفة» و«المافيا» و«تحدي الكل» و«تحدي الصوت» و«نظام البطولة» بالوصول المنظّم لمشاهد التلفزيون والغرفة اللاسلكية وبطاقة النتيجة
    window.SeenJeemHostBridge = {
      ensureCategoryMetaLoaded: (opts) => ensureCategoryMetaLoaded(opts),
      ensureCategoriesQuestionsLoaded: (ids, opts) => ensureCategoriesQuestionsLoaded(ids, opts),
      ensureFullBankLoaded: () => ensureFullBankLoaded(),
      checkManifestVersionAndSyncIfNeeded: (opts) => checkManifestVersionAndSyncIfNeeded(opts),
      getSheetsDiagnostics: () => (state.sheetsDiagnostics ? { ...state.sheetsDiagnostics } : null),
      getManifestVersion: () => lastLoadedManifestVersion,
      exitToHomeScreen: () => exitActiveGameToHomeScreen(),
      openTriviaSetup: () => showSeenJeemSetup(),
      openUnifiedAdminWorkspace: (tabId = "overview", focusSelector = null) =>
        openBankManagerModal(tabId, focusSelector),
      closeUnifiedAdminWorkspace: () => closeBankManagerModal(),
      broadcastTV: (opts = { skipWireless: true }) =>
        broadcastLiveDisplayState(opts && typeof opts === "object" ? opts : { skipWireless: true }),
      triggerConfetti: (kind = "victory", theme = "default") => startVictoryConfetti(kind, theme),
      showToast: (msg, type = "info") => showToast(msg, type),
      openTVDisplayWindow: () => openTVDisplayWindow(),
      openWirelessRoomModal: () => openWirelessRoomModal(),
      openSpeedBuzzer: () => openSpeedBuzzer(),
      lockSpeedBuzzer: () => lockSpeedBuzzer(),
      isDualScreenConnected: () => Boolean(state.dualScreen && state.dualScreen.connected),
      getWirelessInfo: () => ({
        active: Boolean(state.wireless && state.wireless.active),
        roomCode: (state.wireless && state.wireless.roomCode) || "",
        buzzer: state.wireless && state.wireless.buzzer ? { ...state.wireless.buzzer } : null
      }),
      getAllCategories: () => (Array.isArray(state.allCategories) ? state.allCategories : []),
      getRawOfficialCategories: () =>
        Array.isArray(state.rawOfficialCategories) ? state.rawOfficialCategories : Array.isArray(state.allCategories) ? state.allCategories : [],
      getTrueBaseOfficialCategoriesAsync: () => getTrueBaseOfficialCategoriesAsync(),
      resolveCategoryGroup: (cat) => resolveCategoryGroup(cat),
      getUnifiedBankSnapshot: () => ({
        allCategories: Array.isArray(state.allCategories) ? state.allCategories : [],
        rawOfficialCategories: Array.isArray(state.rawOfficialCategories) ? state.rawOfficialCategories : [],
        baseCategories: Array.isArray(state.baseCategories) ? state.baseCategories : [],
        extraCategories: Array.isArray(state.extraCategories) ? state.extraCategories : [],
        sheetsCategories: Array.isArray(state.sheetsCategories) ? state.sheetsCategories : [],
        sheetsSourceState: state.sheetsSourceState || "bundled"
      }),
      requireAuth: (actionFn, opts) => requireAuthForAction(actionFn, opts),
      launchQuickRound: () =>
        requireAuthForAction(
          async () => {
            if (!state.categoryMetaLoaded && !isFullBankLoaded()) {
              await ensureCategoryMetaLoaded().catch(() => {});
            }
            const eligible = (state.allCategories || []).filter(
              (cat) => cat && isCategoryPlayableInSetup(cat) && getPlayableCategoryQuestionsCount(cat) >= 6 && cat.group !== "charades"
            );
            if (eligible.length >= 4) {
              const sorted = [...eligible].sort((a, b) => getCategoryNewCount(b) - getCategoryNewCount(a));
              const pickedIds = sorted.slice(0, 4).map((c) => c.id);
              state.selectedCategoryIds = pickedIds;
              await ensureCategoriesQuestionsLoaded(pickedIds).catch(() => {});
              flushScheduledRebuild();
              startNewGame({ requiredCategories: 4 });
            } else {
              showSeenJeemSetup();
            }
          },
          { reasonText: "سجّل دخولك بحساب Google لبدء «جولة سريعة» وحفظ تقدمك." }
        ),
      openCategoryQuick: (categoryId, opts = null) => {
        const cleanId = String(categoryId || "").trim();
        const allowGuest = Boolean(opts && opts.allowGuest);
        const runOpen = async () => {
          showSeenJeemSetup({ skipDraftRestore: Boolean(cleanId) });
          if (cleanId && (!Array.isArray(state.allCategories) || !state.allCategories.some((c) => c.id === cleanId))) {
            await ensureCategoryMetaLoaded().catch(() => {});
          }
          const matchedCat =
            cleanId && Array.isArray(state.allCategories)
              ? state.allCategories.find((c) => c && c.id === cleanId)
              : null;
          if (matchedCat) {
            if (!state.selectedCategoryIds.includes(cleanId)) {
              state.selectedCategoryIds = [cleanId, ...state.selectedCategoryIds].slice(0, 6);
            }
            if (typeof setSetupWizardStep === "function") {
              setSetupWizardStep(1);
            }
            renderSetupScreen();
            const customToast = opts && opts.toastMessage;
            const catLabel = String(matchedCat.name || "").trim();
            showToast(
              customToast ||
                (catLabel
                  ? `تم تجهيز فئة «${catLabel}» — اختر باقي الفئات واضغط «ابدأ اللعبة»!`
                  : "تم تحديد الفئة الرائجة — اختر باقي الفئات واضغط «ابدأ اللعبة»!"),
              "success"
            );
            return true;
          }
          if (cleanId) {
            renderSetupScreen();
            showToast("لم نجد الفئة المطلوبة في القائمة الحالية — اختر أي فئة من «التحدي الثقافي» للبدء!", "info");
          }
          return false;
        };
        if (allowGuest) {
          return runOpen();
        }
        return requireAuthForAction(runOpen, {
          reasonText: "سجّل دخولك بحساب Google للعب الفئات الرائجة وحفظ إحصائياتك."
        });
      },
      openBaraResultCard: (sessionData) => openResultCardModal({ cardType: "bara-salfa", sessionData }),
      openMafiaResultCard: (sessionData) => openResultCardModal({ cardType: "mafia", sessionData }),
      openQuizRaceResultCard: (sessionData) => openResultCardModal({ cardType: "quiz-race", sessionData }),
      openAudioChallengeResultCard: (sessionData) => openResultCardModal({ cardType: "audio-challenge", sessionData }),
      openTournamentResultCard: (tournamentData) => openResultCardModal({ cardType: "tournament", tournamentData }),
      refreshCustomPacks: () => refreshCustomPacksFromStore(),
      onCloudDataApplied: ({ silent } = {}) => {
        applyTheme(matchStore.loadTheme(), false);
        applyTvScale(matchStore.loadTvScale(), false);
        renderSetupScreen();
        renderCloudSyncUI();
        if (dom.bankManagerModal && dom.bankManagerModal.classList.contains("open")) {
          renderBankManagerModal();
        }
        if (dom.hallOfFameModal && dom.hallOfFameModal.classList.contains("open")) {
          renderHallOfFameModal();
        }
        if (!silent) {
          showToast("✨ تم تحديث بيانات حسابك بنجاح", "success");
        }
      },
      launchTournamentMatch: async (matchInfo) => {
        if (!matchInfo || !matchInfo.matchId) return;
        state.activeTournamentMatch = matchInfo;
        const format = matchInfo.format || "classic-4";
        const nameA = (matchInfo.teamA && matchInfo.teamA.name) || matchInfo.teamAName || "الفريق الأول";
        const nameB = (matchInfo.teamB && matchInfo.teamB.name) || matchInfo.teamBName || "الفريق الثاني";
        if (format === "blitz") {
          state.blitzConfig.teamCount = 2;
          state.blitzConfig.durationSeconds = 60;
          state.blitzConfig.roundsPerTeam = 1;
          openBlitzModal();
          const inputs = dom.blitzTeamNamesInputs ? dom.blitzTeamNamesInputs.querySelectorAll("input") : [];
          if (inputs[0]) inputs[0].value = nameA;
          if (inputs[1]) inputs[1].value = nameB;
          startBlitzSession();
          return;
        }
        const reqCats = format === "classic-6" ? 6 : 4;
        updateSetupSetting({ teamCount: 2 });
        renderTeamCountSetupUI();
        if (dom.team1Input) dom.team1Input.value = nameA;
        if (dom.team2Input) dom.team2Input.value = nameB;
        if (!state.categoryMetaLoaded && !isFullBankLoaded()) {
          await ensureCategoryMetaLoaded().catch(() => {});
        }
        // اختيار تلقائي متوازن لأفضل الفئات ذات الأسئلة الجديدة
        const sortedCats = state.allCategories
          .filter((cat) => cat && isCategoryPlayableInSetup(cat) && getPlayableCategoryQuestionsCount(cat) >= 6)
          .sort((a, b) => getCategoryNewCount(b) - getCategoryNewCount(a));
        const pickedIds = sortedCats.slice(0, reqCats).map((c) => c.id);
        state.selectedCategoryIds = pickedIds;
        await ensureCategoriesQuestionsLoaded(pickedIds).catch(() => {});
        flushScheduledRebuild();
        startNewGame({ requiredCategories: reqCats, keepTournamentMatch: true });
      }
    };

    const btnLaunchBaraSalfa = document.getElementById("btn-launch-bara-salfa");
    if (btnLaunchBaraSalfa && window.SeenJeemBaraSalfa) {
      window.SeenJeemBaraSalfa.init();
      btnLaunchBaraSalfa.addEventListener("click", () =>
        requireAuthForAction(() => window.SeenJeemBaraSalfa.open(), {
          reasonText: "سجّل دخولك بحساب Google لبدء لعبة «برا السالفة»."
        })
      );
    }
    const btnLaunchMafia = document.getElementById("btn-launch-mafia");
    if (btnLaunchMafia && window.SeenJeemMafia) {
      window.SeenJeemMafia.init();
      btnLaunchMafia.addEventListener("click", () =>
        requireAuthForAction(() => window.SeenJeemMafia.open(), {
          reasonText: "سجّل دخولك بحساب Google لإنشاء غرفة «المافيا» واللعب مع أصدقائك."
        })
      );
    }
    const btnLaunchQuizRace = document.getElementById("btn-launch-quiz-race");
    if (btnLaunchQuizRace && window.SeenJeemQuizRace) {
      window.SeenJeemQuizRace.init();
      btnLaunchQuizRace.addEventListener("click", () =>
        requireAuthForAction(() => window.SeenJeemQuizRace.open(), {
          reasonText: "سجّل دخولك بحساب Google لبدء سباق «تحدي الكل»."
        })
      );
    }
    const btnLaunchFamilyFeud = document.getElementById("btn-launch-family-feud");
    if (btnLaunchFamilyFeud && window.SeenJeemFamilyFeud) {
      window.SeenJeemFamilyFeud.init();
      btnLaunchFamilyFeud.addEventListener("click", () =>
        requireAuthForAction(() => window.SeenJeemFamilyFeud.open(), {
          reasonText: "سجّل دخولك بحساب Google لبدء لعبة «تحدي الجمهور»."
        })
      );
    }
    const btnLaunchAudioChallenge = document.getElementById("btn-launch-audio-challenge");
    if (btnLaunchAudioChallenge && window.SeenJeemAudioChallengeMode) {
      window.SeenJeemAudioChallengeMode.init();
      btnLaunchAudioChallenge.addEventListener("click", () =>
        requireAuthForAction(() => window.SeenJeemAudioChallengeMode.open(), {
          reasonText: "سجّل دخولك بحساب Google لبدء لعبة «تحدي الصوت»."
        })
      );
    }
    const btnLaunchTournament = document.getElementById("btn-launch-tournament");
    if (btnLaunchTournament && window.SeenJeemTournament) {
      window.SeenJeemTournament.init();
      btnLaunchTournament.addEventListener("click", () =>
        requireAuthForAction(() => window.SeenJeemTournament.open(), {
          reasonText: "سجّل دخولك بحساب Google لإدارة «نظام البطولة»."
        })
      );
    }
    if (window.SeenJeemCustomPackBuilder) {
      window.SeenJeemCustomPackBuilder.init();
    }
    if (window.SeenJeemCustomPacksStore) {
      window.SeenJeemCustomPacksStore.init().then(() => refreshCustomPacksFromStore()).catch(() => {});
    }
    if (window.SeenJeemCloudSync) {
      window.SeenJeemCloudSync.init();
      renderCloudSyncUI();
    }

    const data = window.SEEN_JEEM_DATA;
    if (!data || !Array.isArray(data.categories)) {
      console.error("تعذر تحميل بنك الأسئلة window.SEEN_JEEM_DATA");
      showToast("خطأ في تحميل ملف بنك الأسئلة!", "warning");
      return;
    }

    // 1) تنقية المصادر المحلية عبر المنقّي الدفاعي
    const localSeenIds = new Set();
    const cleanBase = sanitizer.sanitizeCategoriesTree(data.categories, {
      allowLegacyLocalVisuals: true,
      seenQuestionIds: localSeenIds
    });
    const rawExtras = Array.isArray(window.SEEN_JEEM_EXTRA_CATEGORIES)
      ? window.SEEN_JEEM_EXTRA_CATEGORIES
      : [];
    const cleanExtras = sanitizer.sanitizeCategoriesTree(rawExtras, {
      allowLegacyLocalVisuals: true,
      seenQuestionIds: localSeenIds
    });

    state.baseCategories = cleanBase.categories;
    state.extraCategories = cleanExtras.categories;
    state.customCategories = loadCustomCategoriesFromStorage();
    state.localDiagnostics = {
      cleanedRowsCount:
        cleanBase.diagnostics.cleanedRowsCount + cleanExtras.diagnostics.cleanedRowsCount,
      duplicateCount:
        cleanBase.diagnostics.duplicateCount + cleanExtras.diagnostics.duplicateCount,
      duplicateIds: [
        ...cleanBase.diagnostics.duplicateIds,
        ...cleanExtras.diagnostics.duplicateIds
      ]
    };

    // 2) الإقلاع الفوري من الكاش المحلي المنقّى إن وُجد (IndexedDB الموحّد + fallback)
    const applyCachedSheetsBank = (cachedObj) => {
      const cachedVer = String(
        (cachedObj && (cachedObj.manifestVersion || (cachedObj.diagnostics && cachedObj.diagnostics.manifestVersion))) ||
          ""
      ).trim();
      state.sheetsCategories = cachedObj.categories;
      state.categoryMetaLoaded = true;
      state.fullBankLoaded = cachedObj.categories.every((c) => c && c._questionsLoaded !== false);
      state.sheetsDiagnostics = {
        ...(cachedObj.diagnostics && typeof cachedObj.diagnostics === "object" ? cachedObj.diagnostics : {}),
        manifestVersion: cachedVer
      };
      if (cachedVer) {
        lastLoadedManifestVersion = cachedVer;
        if (
          window.TaaleelahLiveAnalytics &&
          typeof window.TaaleelahLiveAnalytics.updateBankVersion === "function"
        ) {
          window.TaaleelahLiveAnalytics.updateBankVersion(cachedVer);
        }
      }
      state.lastSheetsSyncAt = cachedObj.syncedAt;
      state.sheetsSourceState = "cache";
    };

    const cachedSheets = sanitizer.loadCachedSheetsBank();
    if (cachedSheets && cachedSheets.categories.length > 0) {
      applyCachedSheetsBank(cachedSheets);
    } else if (typeof sanitizer.loadCachedSheetsBankAsync === "function") {
      sanitizer
        .loadCachedSheetsBankAsync()
        .then((idbCached) => {
          if (idbCached && Array.isArray(idbCached.categories) && idbCached.categories.length > 0 && state.sheetsCategories.length === 0) {
            applyCachedSheetsBank(idbCached);
            scheduleRebuildMergedCategories({ delayMs: 60, renderSetup: true });
            if (isSetupScreenVisible()) {
              checkManifestVersionAndSyncIfNeeded().catch(() => {});
            }
          }
        })
        .catch(() => {});
    }

    // 3) تهيئة قناة المزامنة الفورية وموجّه الصوت لوضع الشاشتين
    installHostAudioRouter();
    if (liveSync && liveSync.isSupported()) {
      liveSync.connect();
      liveSync.onConnectionChange((isConnected) => {
        state.dualScreen.connected = isConnected;
        renderDualScreenStatusUI();
        if (isConnected) {
          broadcastLiveDisplayState();
          showToast("🟢 شاشة العرض التلفزيوني متصلة الآن — تم تفعيل لوحة المقدّم!", "success");
        } else {
          showToast("⚪ انفصلت شاشة العرض — عاد التطبيق لوضع الشاشة الواحدة", "info");
        }
      });
      liveSync.onMessage((msg) => {
        if (msg && msg.type === "SYNC_REQUEST") {
          broadcastLiveDisplayState();
        } else if (msg && msg.type === "AUDIO_CHALLENGE_STATUS" && msg.payload) {
          if (
            window.SeenJeemAudioChallengeMode &&
            typeof window.SeenJeemAudioChallengeMode.isOpen === "function" &&
            window.SeenJeemAudioChallengeMode.isOpen() &&
            typeof window.SeenJeemAudioChallengeMode.onDisplayAudioStatus === "function"
          ) {
            window.SeenJeemAudioChallengeMode.onDisplayAudioStatus(msg.payload);
            return;
          }
          const prevPlaying = Boolean(state.audioChallenge.status && state.audioChallenge.status.playing);
          state.audioChallenge.status = { ...state.audioChallenge.status, ...msg.payload };
          renderAudioChallengeHostUI();
          if (prevPlaying !== Boolean(msg.payload.playing) && state.wireless.active) {
            broadcastLiveDisplayState();
          }
        }
      });
    }

    rebuildMergedCategories();
    bindEvents();
    if (window.TaaleelahDailyChallenge && typeof window.TaaleelahDailyChallenge.init === "function") {
      window.TaaleelahDailyChallenge.init({
        ensureCategoryMetaLoaded: (opts) => ensureCategoryMetaLoaded(opts),
        getCategoriesMeta: (opts) => ensureCategoryMetaLoaded(opts),
        ensureCategoriesQuestionsLoaded: (ids, opts) => ensureCategoriesQuestionsLoaded(ids, opts),
        loadCategoriesByIds: (ids, opts) => ensureCategoriesQuestionsLoaded(ids, opts),
        getAllCategories: () => (Array.isArray(state.allCategories) ? state.allCategories : []),
        showToast: (msg, variant = "info") => showToast(msg, variant),
        onAudio: (kind, payload) => {
          const audio = window.SeenJeemAudio;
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
        },
        onHaptics: (kind) => {
          const h = window.TaaleelahHaptics;
          if (h && typeof h[kind] === "function") {
            h[kind]();
          }
        }
      });
      const btnOpenDaily = document.getElementById("btn-open-daily-challenge");
      if (btnOpenDaily && !btnOpenDaily.dataset.dcBound) {
        btnOpenDaily.dataset.dcBound = "1";
        btnOpenDaily.addEventListener("click", () => {
          if (window.TaaleelahDailyChallenge && typeof window.TaaleelahDailyChallenge.open === "function") {
            window.TaaleelahDailyChallenge.open();
          }
        });
      }
    }
    applyTheme(state.theme, false);
    applyTvScale(state.tvScale, false);
    initPwaUI();
    syncSoundButtonsUI();
    syncWakeLockSetupUI();
    initFullscreenControls();
    renderDualScreenStatusUI();
    showGameHub();
    applyAdminVisibility();
    renderCloudSyncUI();

    if (cachedSheets && cachedSheets.categories.length > 0) {
      setSheetsStatus(
        "success",
        `⚡ تم تحميل الأسئلة المحفوظة (آخر تحديث: ${formatTimestampArabic(cachedSheets.syncedAt)})`,
        false
      );
    }

    // 3) التحقق من وجود مباراة جارية محفوظة تلقائياً لعرض نافذة الاستئناف المضمونة فوق أي شاشة
    const savedMatch = matchStore.loadSavedMatch();
    if (savedMatch) {
      const savedInitCatIds = Array.from(
        new Set([
          ...(Array.isArray(savedMatch.selectedCategoryIds) ? savedMatch.selectedCategoryIds : []),
          ...(Array.isArray(savedMatch.boardCategories)
            ? savedMatch.boardCategories.map((bc) => bc && bc.category && bc.category.id).filter(Boolean)
            : [])
        ])
      );
      ensureCategoryMetaLoaded()
        .then(() => ensureCategoriesQuestionsLoaded(savedInitCatIds))
        .catch(() => {});
      scheduleResumePromptSafely(() => openResumeMatchPrompt(savedMatch));
    } else {
      const latestModeSession =
        window.TaaleelahSessionPersistence &&
        typeof window.TaaleelahSessionPersistence.getLatestActiveSession === "function"
          ? window.TaaleelahSessionPersistence.getLatestActiveSession()
          : null;
      if (latestModeSession) {
        scheduleResumePromptSafely(() => openResumeModeSessionPrompt(latestModeSession));
      } else {
        restoreSeenJeemSetupDraft({ openViewIfWasInSetup: true });
      }
    }

    // 4) تهيئة مخزن بنك الأسئلة المحلي (IndexedDB) بشكل خفيف؛ ويُحمّل بنك الـ 23MB المجمّع عند الطلب فور دخول سين جيم أو أي طور يعتمد عليه
    if (window.AlMaidanLocalBankStore && typeof window.AlMaidanLocalBankStore.init === "function") {
      window.AlMaidanLocalBankStore
        .init()
        .then((lbsState) => {
          if (lbsState && lbsState.enabled && lbsState.hasLocalBank) {
            scheduleRebuildMergedCategories({
              delayMs: 60,
              renderSetup: true,
              refreshModals: true
            });
            setSheetsStatus(
              "success",
              `🛠️ تعمل اللعبة بالنسخة المحلية المعدّلة (${lbsState.categoriesCount} فئة • ${lbsState.questionsCount} سؤالاً)`,
              false
            );
          }
        })
        .catch(() => {});
    }

    // 5) تفعيل خدمات المنصة التجارية (كليك، الإشعارات، البلاغات، الاقتراحات، وحماية مانع الإعلانات)
    if (window.AlMaidanPlatform) {
      const refreshAllUiForBankChange = () => {
        scheduleRebuildMergedCategories({
          delayMs: 60,
          renderSetup: true,
          refreshModals: true
        });
      };
      window.AlMaidanPlatform.on("siteSettings", (st) => {
        applyRemoteSiteSettings(st);
        if (dom.bankManagerModal && dom.bankManagerModal.classList.contains("open")) {
          renderBankCategoriesOverview();
          updateAdminWorkspaceOverview();
        }
      });
      window.AlMaidanPlatform.on("liveOverrides", () => {
        refreshAllUiForBankChange();
      });
      window.AlMaidanPlatform.on("bankVersion", (info) => {
        if (!info || !info.updated) return;
        refreshAllUiForBankChange();
        // فحص خفيف لـ manifest.json للتأكد من تحديث أي كاش قديم في IndexedDB فور صدور إصدار جديد للبنك
        checkManifestVersionAndSyncIfNeeded({ force: true }).catch(() => {});
        if (info.notifyPlayer) {
          showToast("✨ تم تحديث بنك الأسئلة تلقائياً بأحدث التعديلات والإضافات!", "success");
        }
      });
      window.AlMaidanPlatform.on("disabledQuestions", () => {
        if (isSetupScreenVisible()) {
          renderSetupScreen();
        }
      });
      applyRemoteSiteSettings(window.AlMaidanPlatform.getSiteSettings());
      window.AlMaidanPlatform.startRealtimeSync();
    }
    if (window.AlMaidanNotificationsUI) {
      window.AlMaidanNotificationsUI.init();
    }
    if (window.AdBlockDetector) {
      window.AdBlockDetector.init();
    }

    const bindModalTrigger = (id, fn) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener("click", fn);
    };
    bindModalTrigger("btn-open-bug-report", () => window.AlMaidanBugReportModal && window.AlMaidanBugReportModal.open());
    bindModalTrigger("btn-footer-bug-report", () => window.AlMaidanBugReportModal && window.AlMaidanBugReportModal.open());
    bindModalTrigger("btn-floating-bug-report", () => window.AlMaidanBugReportModal && window.AlMaidanBugReportModal.open());
    bindModalTrigger("btn-open-suggest-category", () => window.AlMaidanSuggestModal && window.AlMaidanSuggestModal.open());
    bindModalTrigger("btn-footer-suggest-category", () => window.AlMaidanSuggestModal && window.AlMaidanSuggestModal.open());
    bindModalTrigger("btn-open-feud-survey", () => window.AlMaidanFeudSurveyModal && window.AlMaidanFeudSurveyModal.open());
    bindModalTrigger("btn-join-tv-room", () => {
      const openJoin = () => {
        if (window.TaaleelahTvJoinView && typeof window.TaaleelahTvJoinView.open === "function") {
          window.TaaleelahTvJoinView.open({ standalone: false });
        }
      };
      if (window.TaaleelahTvJoinView) {
        openJoin();
        return;
      }
      if (window.TaaleelahLazyLoader && typeof window.TaaleelahLazyLoader.ensureBundle === "function") {
        window.TaaleelahLazyLoader.ensureBundle("companion:tv-join").then(openJoin).catch(() => {
          showToast("تعذّر تحميل واجهة الانضمام للتلفزيون — حاول مرة أخرى", "warning");
        });
      }
    });

    const mobileNavEl = document.getElementById("mobile-bottom-nav");
    if (mobileNavEl) {
      mobileNavEl.querySelectorAll("[data-bnav]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const action = btn.dataset.bnav;
          if (action === "home") {
            showGameHub();
            syncMobileBottomNav("home");
          } else if (action === "quick") {
            if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.launchQuickRound === "function") {
              window.SeenJeemHostBridge.launchQuickRound();
            }
          } else if (action === "packs") {
            const openPacks = () => {
              syncMobileBottomNav("packs");
              if (window.SeenJeemCustomPackBuilder) window.SeenJeemCustomPackBuilder.open();
            };
            requireAuthForAction(openPacks, {
              reasonText: "سجّل دخولك لإنشاء وحفظ فئاتك الخاصة ومزامنتها."
            });
          } else if (action === "profile") {
            requireAuthForAction(
              () => {
                syncMobileBottomNav("profile");
                openProfileModal();
              },
              { reasonText: "سجّل دخولك لعرض ملفك الشخصي وإحصائياتك وأوسمتك." }
            );
          }
        });
      });
    }

    syncInGameModeClass();
    if (typeof MutationObserver === "function") {
      const watchIds = [
        "game-screen",
        "question-modal",
        "winner-modal",
        "final-round-modal",
        "blitz-modal",
        "mafia-modal",
        "bara-salfa-modal",
        "quiz-race-modal",
        "family-feud-modal",
        "audio-challenge-modal",
        "tournament-modal"
      ];
      const obs = new MutationObserver(() => syncInGameModeClass());
      watchIds.forEach((id) => {
        const targetEl = document.getElementById(id);
        if (targetEl) obs.observe(targetEl, { attributes: true, attributeFilter: ["class"] });
      });
    }

    if (window.TaaleelahTvSync) {
      if (typeof window.TaaleelahTvSync._updateCastTriggerButtons === "function") {
        window.TaaleelahTvSync._updateCastTriggerButtons();
      }
      if (isUserAuthenticated() || isCompanionOrTvMode()) {
        maybeHandlePendingTvPair();
      }
    }

    // روابط الدخول المباشر من الريلز والبايو (?daily=1 | ?spotlight=<catId> | ?cat=<catId> | ?challenge=daily|weekly)
    handleStartupDeepLinks();

    // تحميل وحدة التتبع المباشر بشكل كسول بعد اكتمال فتح الواجهة لضمان عدم التأثير على سرعة الـ Boot
    scheduleLiveAnalyticsBoot();
  }

  let _startupDeepLinksHandled = false;
  function handleStartupDeepLinks() {
    if (_startupDeepLinksHandled) return;
    _startupDeepLinksHandled = true;
    try {
      if (resolveInitialUrlMode() !== "host" || isCompanionOrTvMode()) return;
      const searchStr = String((window.location && window.location.search) || "");
      if (!searchStr || searchStr === "?") return;
      const params = new URLSearchParams(searchStr);

      const rawMode = String(params.get("mode") || "").trim().toLowerCase();
      if (
        (rawMode && rawMode !== "host") ||
        params.has("join") ||
        params.has("pairTV") ||
        params.has("pairtv")
      ) {
        return;
      }

      const cleanDeepLinkParams = (keys) => {
        try {
          if (!window.history || typeof window.history.replaceState !== "function") return;
          const url = new URL(window.location.href);
          let changed = false;
          keys.forEach((key) => {
            if (url.searchParams.has(key)) {
              url.searchParams.delete(key);
              changed = true;
            }
          });
          if (!changed) return;
          const nextSearch = url.searchParams.toString();
          const nextUrl = `${url.pathname}${nextSearch ? `?${nextSearch}` : ""}${url.hash || ""}`;
          window.history.replaceState(window.history.state, "", nextUrl);
        } catch (_cleanErr) {}
      };

      const dailyParam = String(params.get("daily") || "").trim().toLowerCase();
      const challengeParam = String(params.get("challenge") || "").trim().toLowerCase();
      const rawSpotlight = params.get("spotlight") || params.get("cat") || "";
      const cleanCatId = String(rawSpotlight)
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, "")
        .slice(0, 64);

      if (dailyParam === "1" || challengeParam === "daily") {
        cleanDeepLinkParams(["daily", "challenge"]);
        if (window.TaaleelahDailyChallenge && typeof window.TaaleelahDailyChallenge.open === "function") {
          window.TaaleelahDailyChallenge.open();
        }
        return;
      }

      if (cleanCatId) {
        cleanDeepLinkParams(["spotlight", "cat"]);
        if (window.SeenJeemHostBridge && typeof window.SeenJeemHostBridge.openCategoryQuick === "function") {
          window.SeenJeemHostBridge.openCategoryQuick(cleanCatId, {
            allowGuest: true,
            source: "deep_link"
          });
        } else {
          showSeenJeemSetup();
          showToast("تم فتح شاشة إعداد التحدي الثقافي — اختر فئاتك للبدء!", "info");
        }
        return;
      }

      if (challengeParam === "weekly") {
        cleanDeepLinkParams(["challenge"]);
        const weeklyCatId = String(
          (window.AlMaidanHeroCarousel &&
            typeof window.AlMaidanHeroCarousel.getActiveWeeklySpotlight === "function" &&
            window.AlMaidanHeroCarousel.getActiveWeeklySpotlight()?.categoryId) ||
            ""
        ).trim();
        if (
          weeklyCatId &&
          window.SeenJeemHostBridge &&
          typeof window.SeenJeemHostBridge.openCategoryQuick === "function"
        ) {
          window.SeenJeemHostBridge.openCategoryQuick(weeklyCatId, {
            allowGuest: true,
            source: "weekly_deep_link"
          });
        } else {
          showSeenJeemSetup();
          showToast("اختر فئة تحدي الأسبوع من القائمة للبدء!", "info");
        }
      }
    } catch (_deepLinkErr) {}
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
