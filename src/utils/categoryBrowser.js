/**
 * متصفّح الفئات الرئيسية والفرعية ونظام المفضلة والبحث الفوري (Category Browser — Pack 18)
 * - مستويان: شبكة بطاقات الفئات الرئيسية (Main) -> بطاقات الفئات الفرعية (Sub) مع شارات اختيار حية
 * - بحث عربي فوري بتطبيع كامل للحروف (أ/إ/آ -> ا، ة -> ه، ى -> ي) عبر جميع الفئات
 * - فلاتر سريعة: الكل | جديد لم يُلعب | بصري وصوتي | فئاتي الخاصة | المفضلة
 * - نظام المفضلة الدائم (seen-jeem-favorites-v1) مع تكامل النسخ الاحتياطي وحفظ الحساب
 * - الاختيار العشوائي الذكي («كمّلها عشوائياً») الذي يملأ الخانات المتبقية بأولوية للجديد وتنويع الفئات الرئيسية
 */
(function () {
  "use strict";

  const FAVORITES_STORAGE_KEY = "seen-jeem-favorites-v1";

  const UI_CONTROL_ICON_MAP = Object.freeze({
    favorite: { icon: "star", fallback: "" },
    new: { icon: "circle-dot", fallback: "" },
    search: { icon: "search", fallback: "" },
    lock: { icon: "lock", fallback: "" },
    check: { icon: "check", fallback: "" },
    count: { icon: "layers", fallback: "" },
    text: { icon: "file-text", fallback: "" },
    image: { icon: "image", fallback: "" },
    diff: { icon: "search", fallback: "" },
    audio: { icon: "music", fallback: "" },
    dice: { icon: "dices", fallback: "" }
  });

  function getUiIcon(iconName, fallback = "", className = "ui-icon") {
    if (
      typeof window !== "undefined" &&
      window.TaaleelahIcons &&
      typeof window.TaaleelahIcons.getIcon === "function"
    ) {
      const svg = window.TaaleelahIcons.getIcon(iconName, className);
      if (svg) return svg;
    }
    return fallback;
  }

  function getControlIcon(controlKey, className = "ui-icon") {
    const entry = UI_CONTROL_ICON_MAP[controlKey];
    if (!entry) return getUiIcon(controlKey, "", className);
    return getUiIcon(entry.icon, entry.fallback, className);
  }

  function buildContentBadge(type) {
    switch (type) {
      case "image":
        return { type: "image", icon: getControlIcon("image", "ui-icon cat-badge-icon"), label: "صور" };
      case "diff":
        return { type: "diff", icon: getControlIcon("diff", "ui-icon cat-badge-icon"), label: "فروقات" };
      case "audio":
        return { type: "audio", icon: getControlIcon("audio", "ui-icon cat-badge-icon"), label: "صوتي" };
      default:
        return { type: "text", icon: getControlIcon("text", "ui-icon cat-badge-icon"), label: "نصي" };
    }
  }

  const MAIN_CATEGORY_CATALOG = Object.freeze([
    { id: "custom-packs", label: "فئاتي الخاصة", icon: "✨", color: "#f59e0b" },
    { id: "movies-series", label: "أفلام ومسلسلات", icon: "🎬", color: "#ec4899" },
    { id: "arab-countries", label: "الدول العربية", icon: "🌍", color: "#10b981" },
    { id: "jordan", label: "الأردن", icon: "🇯🇴", color: "#ef4444" },
    { id: "islamic", label: "إسلاميات", icon: "🕌", color: "#14b8a6" },
    { id: "culture-geo", label: "ثقافة وجغرافيا وتاريخ", icon: "🌍", color: "#06b6d4" },
    { id: "science-tech", label: "علوم وتقنية وطب", icon: "🔬", color: "#8b5cf6" },
    { id: "entertainment", label: "فنون وترفيه وذكريات", icon: "🎬", color: "#ec4899" },
    { id: "football", label: "كرة القدم", icon: "⚽", color: "#16a34a" },
    { id: "sports", label: "رياضات أخرى", icon: "🏅", color: "#10b981" },
    { id: "sports-life", label: "رياضات أخرى", icon: "🏅", color: "#10b981" },
    { id: "lifestyle", label: "لايف ستايل", icon: "✨", color: "#f59e0b" },
    { id: "puzzles", label: "ألغاز وتحديات ذكاء", icon: "🧩", color: "#f59e0b" },
    { id: "visual", label: "تحديات بصرية وصور", icon: "👁️", color: "#6366f1" },
    { id: "audio_challenge", label: "تحديات صوتية", icon: "🎵", color: "#06b6d4", image: "images/games/audio-challenge.webp" },
    { id: "charades", label: "من غير كلام", icon: "🎭", color: "#f97316" },
    { id: "general-misc", label: "منوّعات عامة", icon: "📚", color: "#38bdf8" }
  ]);

  /* =========================================================
     الفرز التلقائي الذكي (Smart Mapping) لفصل المجموعات المدمجة القديمة:
     - jordan-arab  -> jordan (الأردن 🇯🇴) / islamic (إسلاميات 🕌)
     - sports-life  -> sports (الرياضة ⚽) / lifestyle (لايف ستايل ✨)
     ========================================================= */
  const ISLAMIC_CATEGORY_IDS = new Set([
    "sh2-isl",
    "sh12-prophets",
    "sh18-sahaba",
    "sh18-battles",
    "sh18-quran",
    "sh18-andalus",
    "sh18-ramadan",
    "sh18-scholars",
    "bank-islamic"
  ]);

  const JORDAN_CATEGORY_IDS = new Set([
    "sh2-jo",
    "sh8-jo-dial",
    "sh12-amman",
    "sh18-jo-gov",
    "sh18-badia",
    "sh7-arab-geo",
    "sh18-dialects",
    "sh18-leaders",
    "bank-jordan"
  ]);

  const FOOTBALL_CATEGORY_IDS = new Set([
    "sh3-fb",
    "sh17-wc",
    "sh17-ucl",
    "sh17-arab-fb",
    "sh17-fb-rec"
  ]);

  const SPORTS_CATEGORY_IDS = new Set([
    "sh6-sports",
    "sh17-combat",
    "sh17-f1",
    "sh17-fitness",
    "sports"
  ]);

  const LIFESTYLE_CATEGORY_IDS = new Set([
    "sh2-food",
    "sh2-cars",
    "sh13-coffee",
    "sh13-perfume",
    "sh17-sweets",
    "sh17-spices",
    "sh17-luxury",
    "sh17-traffic",
    "bank-cars"
  ]);

  const ISLAMIC_KEYWORDS_RE =
    /(اسلام|قران|سيره|صحاب|انبياء|نبوه|غزوات|غزوه|فقه|رمضان|حديث|تفسير|اندلس|مسلم|عبادات|زكاه|حج|خلفاء|عقيده|شريعه|islamic|quran|sahaba|prophets|ramadan|battles|scholars|andalus)/i;
  const JORDAN_KEYWORDS_RE =
    /(اردن|عمان|اربد|عقبه|بتراء|باديه|شاميه|محافظات|تراث|لهجات|وطن عربي|قاده عرب|jordan|amman|badia|jo-)/i;
  const SPORTS_KEYWORDS_RE =
    /(رياض|كره قدم|كاس العالم|دوري ابطال|اولمبياد|مصارع|ملاكم|قتال|فورمولا|رالي|لياق|كمال اجسام|انديه|منتخب|ملاعب|انتقالات|تنس|سباح|سله|sports|football|ufc|wwe|ucl|f1|fitness|-fb)/i;
  const LIFESTYLE_KEYWORDS_RE =
    /(قهو|اكل|مطابخ|طبخ|حلويات|توابل|بهار|اعشاب|سيار|موض|عطور|ساعات|مجوهرات|احجار كريمه|سفر|سياح|طيران|مرور|قياد|لايف ستايل|food|cars|coffee|perfume|sweets|spices|luxury|traffic|lifestyle)/i;

  function classifyLegacyMergedGroup(rawGroupId, cat) {
    const g = String(rawGroupId || "").trim().toLowerCase();
    const id = cat && typeof cat.id === "string" ? cat.id.trim().toLowerCase() : "";
    const text = normalizeArabicSearch(`${id} ${(cat && cat.name) || ""} ${(cat && cat.description) || ""}`);

    if (g === "jordan-arab" || normalizeArabicSearch(g) === "الاردن والعرب واسلاميات") {
      if (ISLAMIC_CATEGORY_IDS.has(id)) return "islamic";
      if (JORDAN_CATEGORY_IDS.has(id)) return "jordan";
      if (ISLAMIC_KEYWORDS_RE.test(text)) return "islamic";
      if (JORDAN_KEYWORDS_RE.test(text)) return "jordan";
      return "jordan";
    }

    if (g === "sports-life" || normalizeArabicSearch(g) === "رياضه ولايف ستايل") {
      if (FOOTBALL_CATEGORY_IDS.has(id) || id.startsWith("fb-")) return "football";
      if (SPORTS_CATEGORY_IDS.has(id)) return "sports";
      if (LIFESTYLE_CATEGORY_IDS.has(id)) return "lifestyle";
      if (SPORTS_KEYWORDS_RE.test(text)) return "sports";
      if (LIFESTYLE_KEYWORDS_RE.test(text)) return "lifestyle";
      return "lifestyle";
    }

    return rawGroupId;
  }

  const FALLBACK_MOVIES_SERIES_SUBGROUPS = Object.freeze([
    Object.freeze({ id: "egyptian-art", label: "الفن المصري", icon: "🇪🇬", color: "#f59e0b", parentMainId: "movies-series" }),
    Object.freeze({ id: "syrian-art", label: "الفن السوري", icon: "🇸🇾", color: "#e11d48", parentMainId: "movies-series" }),
    Object.freeze({ id: "foreign-cinema", label: "مسلسلات وأفلام أجنبية", icon: "🍿", color: "#8b5cf6", parentMainId: "movies-series" })
  ]);

  const MAIN_CATALOG_MAP = new Map(MAIN_CATEGORY_CATALOG.map((m) => [m.id, m]));

  const failedCoverUrls = new Set();
  const loadedCoverUrls = new Set();

  const DYNAMIC_COLORS = ["#06b6d4", "#a855f7", "#10b981", "#f59e0b", "#ec4899", "#3b82f6", "#ef4444", "#14b8a6"];

  /**
   * تطبيع النصوص العربية للبحث الفوري (أ/إ/آ -> ا، ة -> ه، ى -> ي، إزالة التشكيل)
   */
  function normalizeArabicSearch(text) {
    if (typeof text !== "string") return "";
    return text
      .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
      .replace(/[أإآ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي")
      .toLowerCase()
      .trim()
      .replace(/\s+/g, " ");
  }

  function loadFavorites() {
    try {
      const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? Array.from(new Set(parsed.filter((id) => typeof id === "string" && id.trim()).map((id) => id.trim())))
        : [];
    } catch (_err) {
      return [];
    }
  }

  function saveFavorites(ids, { notifyCloud = true } = {}) {
    const clean = Array.from(
      new Set((Array.isArray(ids) ? ids : []).filter((id) => typeof id === "string" && id.trim()).map((id) => id.trim()))
    );
    try {
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(clean));
    } catch (_err) {}
    if (notifyCloud && window.SeenJeemCloudSync && typeof window.SeenJeemCloudSync.scheduleAutoSync === "function") {
      window.SeenJeemCloudSync.scheduleAutoSync();
    }
    return clean;
  }

  function isFavorite(catId) {
    if (!catId) return false;
    return loadFavorites().includes(String(catId).trim());
  }

  function toggleFavorite(catId) {
    const cleanId = String(catId || "").trim();
    if (!cleanId) return { isFav: false, list: loadFavorites() };
    const list = loadFavorites();
    const idx = list.indexOf(cleanId);
    let isFav;
    if (idx >= 0) {
      list.splice(idx, 1);
      isFav = false;
    } else {
      list.push(cleanId);
      isFav = true;
    }
    const saved = saveFavorites(list, { notifyCloud: true });
    return { isFav, list: saved };
  }

  function importFavorites(incomingIds, mode = "merge") {
    const incoming = Array.isArray(incomingIds)
      ? incomingIds.filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim())
      : [];
    if (mode === "replace") {
      return saveFavorites(incoming, { notifyCloud: false });
    }
    const current = loadFavorites();
    return saveFavorites([...current, ...incoming], { notifyCloud: false });
  }

  /**
   * تحديد شارات نوع المحتوى داخل الفئة الفرعية (نصي، صور، فروقات، صوتي)
   */
  const IMAGE_VISUAL_TYPES = new Set(["blur", "zoom", "invert", "silhouette", "memory", "multi-image", "image"]);
  const VISUAL_CHECK_TYPES = new Set(["blur", "zoom", "memory", "multi-image", "spot-diff", "differences", "invert", "silhouette"]);
  let _catQuestionsMetricsCache = new WeakMap();
  let _catMetricsDisabledCount = -1;

  function getBrowserDisabledCount() {
    if (typeof window === "undefined" || !window.AlMaidanPlatform) return 0;
    const p = window.AlMaidanPlatform;
    if (typeof p.getDisabledQuestionsMap === "function") {
      const m = p.getDisabledQuestionsMap();
      return m && typeof m === "object" ? Object.keys(m).length : 0;
    }
    if (p.disabledQuestions && typeof p.disabledQuestions === "object") {
      return Object.keys(p.disabledQuestions).length;
    }
    return 0;
  }

  function getCategoryQuestionsMetrics(cat) {
    if (cat && cat._questionsLoaded === false) {
      const metaCount = Math.max(0, Number(cat.questionCount) || 0);
      const rawTypes = Array.isArray(cat.contentTypes) ? cat.contentTypes : [];
      const badges = [];
      if (rawTypes.includes("text")) badges.push(buildContentBadge("text"));
      if (rawTypes.includes("image")) badges.push(buildContentBadge("image"));
      if (rawTypes.includes("diff")) badges.push(buildContentBadge("diff"));
      if (rawTypes.includes("audio")) badges.push(buildContentBadge("audio"));
      if (badges.length === 0) badges.push(buildContentBadge("text"));
      const hasVisualQuestion = Boolean(
        cat.hasVisual === true ||
          rawTypes.includes("image") ||
          rawTypes.includes("diff") ||
          (typeof cat.visualType === "string" && VISUAL_CHECK_TYPES.has(cat.visualType.trim().toLowerCase()))
      );
      return {
        len: metaCount,
        validCount: metaCount,
        hasUnverified: false,
        hasVisualQuestion,
        badges,
        isMetaOnly: true
      };
    }

    const qs = cat && Array.isArray(cat.questions) ? cat.questions : null;
    if (!qs || qs.length === 0) {
      return {
        len: 0,
        validCount: 0,
        hasUnverified: false,
        hasVisualQuestion: false,
        badges: [buildContentBadge("text")]
      };
    }

    const disabledCount = getBrowserDisabledCount();
    if (disabledCount !== _catMetricsDisabledCount) {
      _catMetricsDisabledCount = disabledCount;
      _catQuestionsMetricsCache = new WeakMap();
    }

    const cached = _catQuestionsMetricsCache.get(qs);
    if (cached && cached.len === qs.length) {
      return cached;
    }

    let validCount = 0;
    let hasUnverified = false;
    let hasVisualQuestion = false;
    let hasText = false;
    let hasImage = false;
    let hasDiff = false;
    let hasAudio = false;

    const platform = typeof window !== "undefined" ? window.AlMaidanPlatform : null;
    const hasDisabledFn = Boolean(platform && typeof platform.isQuestionDisabled === "function");
    const smartImg =
      typeof window !== "undefined" &&
      window.AlMaidanSmartImage &&
      typeof window.AlMaidanSmartImage.isQuestionVisualAssetReady === "function"
        ? window.AlMaidanSmartImage
        : null;

    for (let i = 0; i < qs.length; i++) {
      const q = qs[i];
      if (!q || typeof q !== "object") continue;

      const hasQText =
        (typeof q.question === "string" && q.question.trim().length > 0) ||
        (typeof q.answer === "string" && q.answer.trim().length > 0);
      if (hasQText) {
        const isDisabled = q.disabled === true || Boolean(hasDisabledFn && q.id && platform.isQuestionDisabled(q.id));
        const assetReady = !isDisabled && (smartImg ? smartImg.isQuestionVisualAssetReady(q) : true);
        if (assetReady) {
          validCount += 1;
        } else {
          hasUnverified = true;
        }
      }

      const vt = typeof q.visualType === "string" ? q.visualType.trim().toLowerCase() : "normal";
      const audioUrl = typeof q.audioUrl === "string" && q.audioUrl.trim();
      const qImg = typeof q.questionImage === "string" && q.questionImage.trim();
      const imgs = Array.isArray(q.images) && q.images.length > 0;
      const diffCount = Number(q.differencesCount) || 0;

      if (!hasVisualQuestion) {
        if (
          VISUAL_CHECK_TYPES.has(vt) ||
          qImg ||
          q.image ||
          q.imageUrl ||
          q.answerImage ||
          imgs
        ) {
          hasVisualQuestion = true;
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

    const badges = [];
    if (hasText) badges.push(buildContentBadge("text"));
    if (hasImage) badges.push(buildContentBadge("image"));
    if (hasDiff) badges.push(buildContentBadge("diff"));
    if (hasAudio) badges.push(buildContentBadge("audio"));
    if (badges.length === 0) badges.push(buildContentBadge("text"));

    const metrics = {
      len: qs.length,
      validCount,
      hasUnverified,
      hasVisualQuestion,
      badges
    };
    _catQuestionsMetricsCache.set(qs, metrics);
    return metrics;
  }

  function getCategoryContentBadges(cat) {
    return getCategoryQuestionsMetrics(cat).badges;
  }

  function isMediaCategory(cat) {
    const badges = getCategoryContentBadges(cat);
    return badges.some((b) => b.type === "image" || b.type === "diff" || b.type === "audio");
  }

  function isCustomCategory(cat, customIdsSet) {
    if (!cat || typeof cat !== "object") return false;
    if (cat._isCustomPack || cat.source === "custom-pack" || cat.isCustom) return true;
    if (customIdsSet && typeof customIdsSet.has === "function" && customIdsSet.has(cat.id)) return true;
    return false;
  }

  const MIN_PLAYABLE_QUESTIONS = 6;

  function isQuestionPlayableWithVerifiedAssets(q) {
    if (!q || typeof q !== "object") return false;
    if (q.disabled === true) return false;
    if (
      typeof window !== "undefined" &&
      window.AlMaidanPlatform &&
      typeof window.AlMaidanPlatform.isQuestionDisabled === "function" &&
      q.id &&
      window.AlMaidanPlatform.isQuestionDisabled(q.id)
    ) {
      return false;
    }
    const hasText =
      (typeof q.question === "string" && q.question.trim().length > 0) ||
      (typeof q.answer === "string" && q.answer.trim().length > 0);
    if (!hasText) return false;
    if (
      typeof window !== "undefined" &&
      window.AlMaidanSmartImage &&
      typeof window.AlMaidanSmartImage.isQuestionVisualAssetReady === "function"
    ) {
      return window.AlMaidanSmartImage.isQuestionVisualAssetReady(q);
    }
    return true;
  }

  function hasUnverifiedVisualQuestions(cat) {
    return getCategoryQuestionsMetrics(cat).hasUnverified;
  }

  /**
   * التحقق من أن الفئة تحتوي على سؤال واحد صالح وموثّق الصور على الأقل (لمنع عرض بطاقات فارغة أو معطوبة)
   */
  function hasValidQuestions(cat) {
    return getCategoryQuestionsMetrics(cat).validCount > 0;
  }

  function getValidQuestionsCount(cat) {
    return getCategoryQuestionsMetrics(cat).validCount;
  }

  function isArabCountrySubcategory(cat) {
    if (!cat || typeof cat !== "object") return false;
    if (cat._isArabCountryShell || cat.isArabCountrySubcategory) return true;
    const themes = window.SeenJeemCategoryThemes;
    if (themes && typeof themes.isArabCountryCategoryId === "function" && themes.isArabCountryCategoryId(cat.id)) {
      return true;
    }
    return false;
  }

  function getAdminCategoryOverride(cat) {
    if (!cat || !cat.id || typeof window === "undefined") return null;
    const p = window.AlMaidanPlatform;
    if (p && typeof p.getCategoryOverride === "function") {
      return p.getCategoryOverride(cat.id);
    }
    return null;
  }

  function isCategoryHiddenByAdmin(cat) {
    if (cat && (cat.isActive === false || cat.archived === true)) return true;
    return getAdminCategoryOverride(cat) === "hidden";
  }

  function isCategoryHiddenFromPlayers(cat) {
    if (isCategoryHiddenByAdmin(cat)) return true;
    return Boolean(cat && cat._hiddenInPlayerUI === true);
  }

  function isVisualCategory(cat) {
    if (!cat || typeof cat !== "object") return false;
    const idLower = String(cat.id || "").trim().toLowerCase();
    if (
      idLower.startsWith("sh16-") ||
      idLower.startsWith("sh5-flags-") ||
      idLower === "classic-visual-mix" ||
      idLower === "visual-challenge" ||
      idLower === "multi-image-connect" ||
      idLower === "blur-images" ||
      idLower === "spot-the-difference" ||
      idLower === "extreme-zoom" ||
      idLower === "memory-images"
    ) {
      return true;
    }
    if (String(cat.group || "").trim().toLowerCase() === "visual") return true;
    const metrics = getCategoryQuestionsMetrics(cat);
    return Boolean(metrics.hasUnverified || metrics.hasVisualQuestion);
  }

  function isComingSoonCategory(cat, minQuestions = MIN_PLAYABLE_QUESTIONS) {
    if (!cat || typeof cat !== "object") return false;
    const override = getAdminCategoryOverride(cat);
    if (override === "coming_soon") return true;
    const validCount = getValidQuestionsCount(cat);
    if (isArabCountrySubcategory(cat)) {
      return validCount < minQuestions;
    }
    // أي فئة بصرية يقل عدد أسئلتها الصالحة موثّقة الصور عن الحد الأدنى (6) تتحوّل تلقائياً إلى «قريباً»
    if (isVisualCategory(cat) || hasUnverifiedVisualQuestions(cat)) {
      return validCount < minQuestions;
    }
    return false;
  }

  function resolveThemeEntry(rawNameOrId, fallbackIcon = "") {
    const themes = window.SeenJeemCategoryThemes;
    if (themes && typeof themes.resolveTheme === "function") {
      return themes.resolveTheme(rawNameOrId, { fallbackIcon });
    }
    const raw = typeof rawNameOrId === "string" ? rawNameOrId.trim() : "";
    const lower = raw.toLowerCase();
    if (MAIN_CATALOG_MAP.has(lower)) return MAIN_CATALOG_MAP.get(lower);
    const normExplicit = normalizeArabicSearch(raw);
    for (const item of MAIN_CATEGORY_CATALOG) {
      if (normalizeArabicSearch(item.label) === normExplicit) return item;
    }
    if (!raw) return MAIN_CATALOG_MAP.get("general-misc");
    const dynId = `main-${normExplicit.replace(/\s+/g, "-")}`;
    let hash = 0;
    for (let i = 0; i < raw.length; i++) hash = (hash * 31 + raw.charCodeAt(i)) >>> 0;
    return {
      id: dynId,
      label: raw,
      icon: fallbackIcon || "📂",
      color: DYNAMIC_COLORS[hash % DYNAMIC_COLORS.length],
      accent: DYNAMIC_COLORS[hash % DYNAMIC_COLORS.length],
      gradient: "",
      isCountry: false,
      order: 500
    };
  }

  /**
   * تحديد المجموعة الفرعية (التبويب) إن كانت الفئة تابعة لمجموعة مجمّعة مثل «أفلام ومسلسلات»
   */
  function resolveSubGroupInfo(cat) {
    if (!cat || typeof cat !== "object") return null;
    const themes = window.SeenJeemCategoryThemes;
    const candidates = [cat.subGroup, cat.group, cat.mainCategory, cat.section];
    for (let i = 0; i < candidates.length; i++) {
      const raw = typeof candidates[i] === "string" ? candidates[i].trim() : "";
      if (!raw) continue;
      if (themes && typeof themes.resolveSubGroup === "function") {
        const hit = themes.resolveSubGroup(raw);
        if (hit) return hit;
      } else {
        const lower = raw.toLowerCase();
        const norm = normalizeArabicSearch(raw);
        const found = FALLBACK_MOVIES_SERIES_SUBGROUPS.find(
          (sg) => sg.id === lower || normalizeArabicSearch(sg.label) === norm
        );
        if (found) return found;
      }
    }
    return null;
  }

  function getSubGroupsForMain(mainId) {
    const themes = window.SeenJeemCategoryThemes;
    if (themes && typeof themes.getSubGroupsForMain === "function") {
      return themes.getSubGroupsForMain(mainId);
    }
    return mainId === "movies-series" ? FALLBACK_MOVIES_SERIES_SUBGROUPS : [];
  }

  /**
   * تحديد الفئة الرئيسية لأي فئة فرعية عبر سجل الأعلام والألوان (categoryThemes.js)
   */
  function resolveMainCategoryInfo(cat, { resolveGroupFn, customIdsSet } = {}) {
    if (!cat || typeof cat !== "object") return resolveThemeEntry("general-misc");

    // 1) الفئات الخاصة بالمستخدم
    if (isCustomCategory(cat, customIdsSet)) {
      return resolveThemeEntry("custom-packs");
    }

    // 1.1) نقل الفئة الفرعية يدوياً من لوحة إدارة الأسئلة (Live Admin groupId override)
    if (typeof cat._adminGroupOverride === "string" && cat._adminGroupOverride.trim()) {
      const ovRaw = cat._adminGroupOverride.trim();
      const ovLower = ovRaw.toLowerCase();
      if (ovLower === "jordan-arab" && isArabCountrySubcategory(cat)) {
        return resolveThemeEntry("arab-countries");
      }
      if (["egyptian-art", "syrian-art", "foreign-cinema"].includes(ovLower)) {
        return resolveThemeEntry("movies-series");
      }
      if (ovLower === "jordan-arab" || ovLower === "sports-life") {
        return resolveThemeEntry(classifyLegacyMergedGroup(ovLower, cat), cat.mainIcon || "");
      }
      return resolveThemeEntry(ovRaw, cat.mainIcon || "");
    }

    // 1.5) مجموعة «الدول العربية» (جميع الدول العربية الـ 22 وفئاتها المرتبطة بها)
    const rawGroupLower =
      typeof cat.group === "string" && cat.group.trim()
        ? cat.group.trim().toLowerCase()
        : typeof cat.groupId === "string" && cat.groupId.trim()
          ? cat.groupId.trim().toLowerCase()
          : "";
    const rawMainLower = typeof cat.mainCategory === "string" ? cat.mainCategory.trim().toLowerCase() : "";
    if (
      isArabCountrySubcategory(cat) ||
      rawGroupLower === "arab-countries" ||
      rawMainLower === "arab-countries"
    ) {
      return resolveThemeEntry("arab-countries");
    }

    // 1.6) مجموعة «كرة القدم» الصريحة من الشيت (group = "football") — جميع الفئات الـ 25
    if (rawGroupLower === "football" || rawMainLower === "football") {
      return resolveThemeEntry("football");
    }

    // 2) المجموعات الفرعية المجمّعة (مثل الفن المصري / الفن السوري / مسلسلات وأفلام أجنبية -> أفلام ومسلسلات)
    const subGroupMeta = resolveSubGroupInfo(cat);
    if (subGroupMeta && subGroupMeta.parentMainId) {
      return resolveThemeEntry(subGroupMeta.parentMainId);
    }

    // 3) حقل mainCategory / section صريح من الشيت (مع فرز تلقائي للمجموعات المدمجة القديمة إن وُجدت)
    const rawExplicit =
      (typeof cat.mainCategory === "string" && cat.mainCategory.trim()) ||
      (typeof cat.section === "string" && cat.section.trim()) ||
      "";
    if (rawExplicit) {
      const mappedExplicit = classifyLegacyMergedGroup(rawExplicit, cat);
      return resolveThemeEntry(mappedExplicit, cat.mainIcon || "");
    }

    // 4) حقل group / groupId صريح من الشيت أو البيانات المحلية (يدعم jordan, islamic, sports, lifestyle ويفصل jordan-arab و sports-life تلقائياً)
    const rawGroup =
      (typeof cat.group === "string" && cat.group.trim()) ||
      (typeof cat.groupId === "string" && cat.groupId.trim()) ||
      "";
    if (rawGroup) {
      const mappedGroup = classifyLegacyMergedGroup(rawGroup, cat);
      return resolveThemeEntry(mappedGroup, cat.mainIcon || "");
    }

    // 5) الاعتماد على resolveCategoryGroup الحالي إن كان موجوداً
    const groupId = typeof resolveGroupFn === "function" ? resolveGroupFn(cat) : cat.group || cat.groupId;
    if (groupId) {
      const mappedFallback = classifyLegacyMergedGroup(groupId, cat);
      return resolveThemeEntry(mappedFallback);
    }

    // 6) أي فئة بدون فئة رئيسية -> منوّعات عامة
    return resolveThemeEntry("general-misc");
  }

  function resolveMainCategoryId(cat, opts = {}) {
    const info = resolveMainCategoryInfo(cat, opts);
    return info ? info.id : "general-misc";
  }

  /**
   * بناء قائمة بطاقات الفئات الرئيسية والدول العربية التي تملك محتوى فعلياً فقط (لا بطاقات فارغة!)
   */
  function buildMainCategoryGroups(allCategories, { resolveGroupFn, customIdsSet, selectedIds = [], getNewCountFn } = {}) {
    const selectedSet = new Set(Array.isArray(selectedIds) ? selectedIds : []);
    const groupMap = new Map();

    (Array.isArray(allCategories) ? allCategories : []).forEach((cat) => {
      if (!cat || !cat.id) return;
      if (isCategoryHiddenFromPlayers(cat)) return;
      const comingSoonCheck = isComingSoonCategory(cat);
      if (!comingSoonCheck && !hasValidQuestions(cat)) return;
      const meta = resolveMainCategoryInfo(cat, { resolveGroupFn, customIdsSet });
      if (!groupMap.has(meta.id)) {
        const definedSubGroups = Array.isArray(meta.subGroups) && meta.subGroups.length > 0
          ? meta.subGroups
          : getSubGroupsForMain(meta.id);
        groupMap.set(meta.id, {
          ...meta,
          color: meta.accent || meta.color || "#38bdf8",
          accent: meta.accent || meta.color || "#38bdf8",
          gradient: meta.gradient || "",
          subGroups: definedSubGroups,
          subGroupStatsMap: new Map(
            definedSubGroups.map((sg) => [
              sg.id,
              {
                ...sg,
                count: 0,
                selectedCount: 0,
                newQuestionsTotal: 0
              }
            ])
          ),
          subcategories: [],
          subCount: 0,
          readyCount: 0,
          comingSoonCount: 0,
          selectedCount: 0,
          newQuestionsTotal: 0
        });
      }
      const bucket = groupMap.get(meta.id);
      const comingSoon = isComingSoonCategory(cat);
      const newCount = comingSoon
        ? 0
        : typeof getNewCountFn === "function"
          ? getNewCountFn(cat)
          : cat._questionsLoaded === false
            ? Math.max(0, Number(cat.questionCount) || 0)
            : cat.questions
              ? cat.questions.length
              : 0;
      const isSelected = selectedSet.has(cat.id);
      bucket.subcategories.push(cat);
      bucket.subCount += 1;
      if (comingSoon) {
        bucket.comingSoonCount += 1;
      } else {
        bucket.readyCount += 1;
      }
      if (isSelected) bucket.selectedCount += 1;
      bucket.newQuestionsTotal += newCount;

      if (bucket.subGroupStatsMap && bucket.subGroupStatsMap.size > 0) {
        const sgMeta = resolveSubGroupInfo(cat);
        if (sgMeta && bucket.subGroupStatsMap.has(sgMeta.id)) {
          const sgStat = bucket.subGroupStatsMap.get(sgMeta.id);
          sgStat.count += 1;
          if (isSelected) sgStat.selectedCount += 1;
          sgStat.newQuestionsTotal += newCount;
        }
      }
    });

    const themes = window.SeenJeemCategoryThemes;
    return Array.from(groupMap.values())
      .filter((g) => g.subCount > 0)
      .map((g) => {
        const subGroupStats = g.subGroupStatsMap ? Array.from(g.subGroupStatsMap.values()) : [];
        const { subGroupStatsMap: _unused, ...cleanGroup } = g;
        return { ...cleanGroup, subGroupStats };
      })
      .sort((a, b) => {
        const ordA = Number.isFinite(Number(a.order)) ? Number(a.order) : themes ? themes.getOrderIndex(a.id) : 500;
        const ordB = Number.isFinite(Number(b.order)) ? Number(b.order) : themes ? themes.getOrderIndex(b.id) : 500;
        if (ordA !== ordB) return ordA - ordB;
        return String(a.label || "").localeCompare(String(b.label || ""), "ar");
      });
  }

  function getArabCountryOrder(cat) {
    if (!cat || !cat.id) return 999;
    const themes = window.SeenJeemCategoryThemes;
    if (themes && typeof themes.getArabCountryMeta === "function") {
      const meta = themes.getArabCountryMeta(cat.id);
      if (meta && Number.isFinite(Number(meta.order))) return Number(meta.order);
    }
    return 999;
  }

  /**
   * البحث الفوري + الفلاتر السريعة عبر الفئات الفرعية (يدعم النطاق الشامل أو التصفية داخل الفئة الرئيسية المفتوحة وتبويباتها)
   */
  function filterSubcategories(
    allCategories,
    {
      query = "",
      quickFilter = "all", // "all" | "new" | "media" | "custom" | "favorites"
      activeMainId = null,
      activeSubGroupId = "all",
      scopeToActiveMain = false,
      arabSort = "default", // "default" | "alpha" | "ready"
      hideComingSoon = false,
      favoritesList = null,
      customIdsSet = null,
      resolveGroupFn = null,
      getNewCountFn = null
    } = {}
  ) {
    const favSet = new Set(Array.isArray(favoritesList) ? favoritesList : loadFavorites());
    const themes = window.SeenJeemCategoryThemes;
    const normFn = themes && typeof themes.normalizeArabic === "function" ? themes.normalizeArabic : normalizeArabicSearch;
    const stripAlFn = themes && typeof themes.stripLeadingAl === "function" ? themes.stripLeadingAl : (s) => s;
    const normQ = normFn(query);
    const normQNoAl = stripAlFn(normQ);
    const isGlobalSearchOrFilter = !scopeToActiveMain && (Boolean(normQ) || quickFilter !== "all");
    const cleanSubGroupFilter = typeof activeSubGroupId === "string" && activeSubGroupId.trim() ? activeSubGroupId.trim().toLowerCase() : "all";
    const isInArabCountriesScope = Boolean(scopeToActiveMain && activeMainId === "arab-countries");

    const mapped = (Array.isArray(allCategories) ? allCategories : [])
      .filter((cat) => {
        if (!cat || !cat.id) return false;
        if (isCategoryHiddenFromPlayers(cat)) return false;
        const isArabCountry = isArabCountrySubcategory(cat);
        const comingSoon = isComingSoonCategory(cat);

        // استبعاد الفئات الفارغة العادية دائماً؛ أما فئات «قريباً» (الدول العربية أو الفئات البصرية قيد تجهيز الصور) فتظهر داخل مجموعتها أو عند البحث بالاسم
        if (!comingSoon && !hasValidQuestions(cat)) return false;
        if (comingSoon) {
          if (isInArabCountriesScope && hideComingSoon) return false;
          if (!scopeToActiveMain && (!normQ || quickFilter !== "all")) return false;
        }

        const mainMeta = resolveMainCategoryInfo(cat, { resolveGroupFn, customIdsSet });
        const subGroupMeta = resolveSubGroupInfo(cat);

        if ((scopeToActiveMain || !isGlobalSearchOrFilter) && activeMainId && mainMeta.id !== activeMainId) {
          return false;
        }

        if (scopeToActiveMain && activeMainId && cleanSubGroupFilter !== "all") {
          if (!subGroupMeta || subGroupMeta.id !== cleanSubGroupFilter) {
            return false;
          }
        }

        if (quickFilter === "new") {
          if (comingSoon) return false;
          const n =
            typeof getNewCountFn === "function"
              ? getNewCountFn(cat)
              : cat._questionsLoaded === false
                ? Math.max(0, Number(cat.questionCount) || 0)
                : cat.questions
                  ? cat.questions.length
                  : 0;
          if (n <= 0) return false;
        } else if (quickFilter === "media") {
          if (comingSoon || !isMediaCategory(cat)) return false;
        } else if (quickFilter === "custom") {
          if (!isCustomCategory(cat, customIdsSet)) return false;
        } else if (quickFilter === "favorites") {
          if (!favSet.has(cat.id)) return false;
        }

        if (normQ) {
          const aliasesStr = Array.isArray(mainMeta.aliases) ? mainMeta.aliases.join(" ") : "";
          const subGroupAliases = subGroupMeta && Array.isArray(subGroupMeta.aliases) ? subGroupMeta.aliases.join(" ") : "";
          const subGroupLabel = subGroupMeta && subGroupMeta.label ? subGroupMeta.label : "";
          const countryMeta =
            isArabCountry && themes && typeof themes.getArabCountryMeta === "function"
              ? themes.getArabCountryMeta(cat.id)
              : null;
          const countryAliases = countryMeta && Array.isArray(countryMeta.aliases) ? countryMeta.aliases.join(" ") : "";
          const hay = normFn(
            `${cat.id || ""} ${cat.name || ""} ${cat.description || ""} ${mainMeta.label || ""} ${aliasesStr} ${subGroupLabel} ${subGroupAliases} ${countryAliases}`
          );
          if (!hay.includes(normQ) && (!normQNoAl || !hay.includes(normQNoAl))) return false;
        }

        return true;
      })
      .map((cat) => ({
        category: cat,
        mainMeta: resolveMainCategoryInfo(cat, { resolveGroupFn, customIdsSet }),
        subGroupMeta: resolveSubGroupInfo(cat),
        isComingSoon: isComingSoonCategory(cat)
      }));

    if (isInArabCountriesScope) {
      const sortMode = arabSort === "alpha" || arabSort === "ready" ? arabSort : "default";
      const newCountOf = (cat) =>
        typeof getNewCountFn === "function" ? getNewCountFn(cat) : cat.questions ? cat.questions.length : 0;

      mapped.sort((a, b) => {
        const aIsJordan = a.category.id === "jordan";
        const bIsJordan = b.category.id === "jordan";
        // وضع الأردن دائماً في المقدمة داخل مجموعة «الدول العربية»
        if (aIsJordan !== bIsJordan) return aIsJordan ? -1 : 1;

        if (sortMode === "ready") {
          if (a.isComingSoon !== b.isComingSoon) return a.isComingSoon ? 1 : -1;
          if (!a.isComingSoon) {
            const diffNew = newCountOf(b.category) - newCountOf(a.category);
            if (diffNew !== 0) return diffNew;
          }
          return getArabCountryOrder(a.category) - getArabCountryOrder(b.category);
        }

        if (sortMode === "alpha") {
          return String(a.category.name || "").localeCompare(String(b.category.name || ""), "ar");
        }

        const ordDiff = getArabCountryOrder(a.category) - getArabCountryOrder(b.category);
        if (ordDiff !== 0) return ordDiff;
        return String(a.category.name || "").localeCompare(String(b.category.name || ""), "ar");
      });
    } else {
      const hasCustomOrder = mapped.some(
        (m) => m.category && Number.isFinite(Number(m.category.sortOrder))
      );
      if (mapped.some((m) => m.isComingSoon) || hasCustomOrder) {
        // وضع الفئات الجاهزة للعب أولاً ثم الترتيب حسب sortOrder إن وُجد
        mapped.sort((a, b) => {
          if (a.isComingSoon !== b.isComingSoon) return a.isComingSoon ? 1 : -1;
          if (hasCustomOrder) {
            const ao = Number.isFinite(Number(a.category.sortOrder)) ? Number(a.category.sortOrder) : 999999;
            const bo = Number.isFinite(Number(b.category.sortOrder)) ? Number(b.category.sortOrder) : 999999;
            if (ao !== bo) return ao - bo;
          }
          return 0;
        });
      }
    }

    return mapped;
  }

  /* =========================================================
     نظام صور الغطاء التلقائي للبطاقات (الرئيسية والفرعية) مع Fallback آمن
     ========================================================= */
  function buildLocalCoverPath(folder, id, { prefix = "" } = {}) {
    const cleanId = encodeURIComponent(String(id || "").trim());
    if (!cleanId) return "";
    const cleanPrefix = prefix ? `${prefix.replace(/^\/+|\/+$/g, "")}/` : "";
    const isFile = typeof window !== "undefined" && window.location && window.location.protocol === "file:";
    const pathname = typeof window !== "undefined" && window.location ? window.location.pathname || "/" : "/";
    const pathParts = pathname.split("/").filter(Boolean);
    const isSubpath = !isFile && pathParts.length > (pathname.endsWith(".html") ? 1 : 0);
    return isFile || isSubpath
      ? `${cleanPrefix}images/${folder}/${cleanId}.webp`
      : `/${cleanPrefix}images/${folder}/${cleanId}.webp`;
  }

  function getDefaultCardCoverSources() {
    const isFile = typeof window !== "undefined" && window.location && window.location.protocol === "file:";
    const pathname = typeof window !== "undefined" && window.location ? window.location.pathname || "/" : "/";
    const pathParts = pathname.split("/").filter(Boolean);
    const isSubpath = !isFile && pathParts.length > (pathname.endsWith(".html") ? 1 : 0);
    const base = isFile || isSubpath ? "src/assets/brand/" : "/src/assets/brand/";
    return [`${base}default-card-cover.webp`, `${base}main-cover-bg.webp`];
  }

  function isDefaultCoverSrc(src) {
    if (typeof src !== "string") return false;
    return /\/?src\/assets\/brand\/(default-card-cover|main-cover-bg)\.(webp|png)$/i.test(src.trim());
  }

  function normalizeCoverUrl(rawUrl) {
    if (typeof rawUrl !== "string") return "";
    const trimmed = rawUrl.trim();
    if (!trimmed) return "";
    if (/^(https?:|data:|blob:|file:)/i.test(trimmed)) return trimmed;
    if (trimmed.startsWith("/")) {
      const isFile = typeof window !== "undefined" && window.location && window.location.protocol === "file:";
      const pathname = typeof window !== "undefined" && window.location ? window.location.pathname || "/" : "/";
      const pathParts = pathname.split("/").filter(Boolean);
      const isSubpath = !isFile && pathParts.length > (pathname.endsWith(".html") ? 1 : 0);
      return isFile || isSubpath ? trimmed.replace(/^\/+/, "") : trimmed;
    }
    return trimmed;
  }

  const GENERATED_CATEGORY_COVERS = Object.freeze(
    new Set([
      "isl-seerah",
      "isl-sahabiyat",
      "isl-aqsa",
      "isl-mosques",
      "isl-hadith",
      "isl-caliphates",
      "whoami-islamic",
      "whoami-arab-leaders",
      "fb-arab-teams-achievements",
      "fb-nashama-achievements",
      "fb-who-am-i-pro",
      "fb-whoami-roshn",
      "fb-whoami-jordan",
      "fb-whoami-ucl",
      "fb-whoami-epl",
      "whoami-arab-football",
      "whoami-football-managers",
      "crowd-ramadan-eid",
      "crowd-gaming-anime",
      "crowd-jordan-vibes",
      "crowd-love-marriage",
      "crowd-fashion-beauty",
      "crowd-what-if",
      "whoami-laliga",
      "whoami-world-cup",
      "whoami-sports-legends",
      "whoami-iconic-cars",
      "whoami-world-food",
      "whoami-brands",
      "whoami-countries",
      "whoami-world-history",
      "whoami-amazing-animals",
      "whoami-inventions",
      "whoami-science-tech",
      "whoami-anime-cartoon",
      "whoami-arab-singers",
      "whoami-creators",
      "whoami-video-games"
    ])
  );

  function resolveGeneratedCategoryCoverPath(categoryId) {
    const cleanId = String(categoryId || "").trim();
    if (!cleanId || !GENERATED_CATEGORY_COVERS.has(cleanId)) return "";
    return `images/categories/${cleanId}.webp`;
  }

  function resolveEffectiveCategoryCover(category) {
    if (!category || typeof category !== "object") return "";
    const raw = String(category.coverPhoto || category.coverImage || category.image || "").trim();
    if (raw && !isDefaultCoverSrc(raw)) return raw;
    const generated = resolveGeneratedCategoryCoverPath(category.id);
    if (generated) return generated;
    return raw;
  }

  function isKnownMissingLocalCover(src) {
    if (typeof src !== "string") return false;
    const trimmed = src.trim();
    if (!trimmed || /^(https?:|data:|blob:|file:)/i.test(trimmed)) return false;
    const key = "/" + trimmed.split("?")[0].split("#")[0].replace(/^(\.\/|\/)+/, "");
    if (!/^\/images\/(categories|groups|games)\//i.test(key)) return false;
    const coverSet =
      typeof window !== "undefined" && window.SEEN_JEEM_VERIFIED_COVER_ASSETS instanceof Set
        ? window.SEEN_JEEM_VERIFIED_COVER_ASSETS
        : null;
    if (!coverSet || coverSet.size === 0) return false;
    return !coverSet.has(key);
  }

  function getCategoryCoverSources(category) {
    const list = [];
    if (category && typeof category === "object") {
      const customImg = normalizeCoverUrl(category.coverPhoto || category.coverImage || category.image || "");
      const hasRealCustomImg = Boolean(customImg && !isDefaultCoverSrc(customImg) && !isKnownMissingLocalCover(customImg));
      if (hasRealCustomImg) list.push(customImg);
      const localImg = buildLocalCoverPath("categories", category.id);
      if (localImg && !isKnownMissingLocalCover(localImg) && !list.includes(localImg)) list.push(localImg);
    }
    getDefaultCardCoverSources().forEach((defSrc) => {
      if (defSrc && !list.includes(defSrc)) list.push(defSrc);
    });
    return list;
  }

  function getGroupCoverSources(group) {
    const list = [];
    if (group && typeof group === "object") {
      const customImg = normalizeCoverUrl(group.image || group.coverImage || "");
      if (customImg && !isKnownMissingLocalCover(customImg)) list.push(customImg);
      const localImg = buildLocalCoverPath("groups", group.id);
      if (localImg && !isKnownMissingLocalCover(localImg) && !list.includes(localImg)) list.push(localImg);
      const fallbackImg = normalizeCoverUrl(group.coverFallback || "");
      if (fallbackImg && !isKnownMissingLocalCover(fallbackImg) && !list.includes(fallbackImg)) list.push(fallbackImg);
    }
    getDefaultCardCoverSources().forEach((defSrc) => {
      if (defSrc && !list.includes(defSrc)) list.push(defSrc);
    });
    return list;
  }

  function clearCoverCache() {
    failedCoverUrls.clear();
  }

  /**
   * إرفاق صورة غطاء كاملة (object-cover) مع تدرج لوني داكن من الأسفل وغلاف احتياطي افتراضي مضمون (main-cover-bg)
   */
  function attachCoverImage(
    cardEl,
    sources,
    { alt = "", imgClass = "cat-card-cover-img", overlayClass = "cat-card-cover-overlay", mediaContainer = null } = {}
  ) {
    if (!cardEl) return false;
    const targetContainer =
      mediaContainer && typeof mediaContainer.insertBefore === "function" ? mediaContainer : cardEl;
    const mergedSources = Array.isArray(sources) ? sources.slice() : [];
    getDefaultCardCoverSources().forEach((defSrc) => {
      if (defSrc && !mergedSources.includes(defSrc)) mergedSources.push(defSrc);
    });
    const rawCandidates = mergedSources.filter(
      (src) => typeof src === "string" && src.trim() && !failedCoverUrls.has(src) && !isKnownMissingLocalCover(src)
    );
    const candidates = [];
    rawCandidates.forEach((src) => {
      candidates.push(src);
      if (window.AlMaidanSmartImage && typeof window.AlMaidanSmartImage.buildProxyUrl === "function") {
        const px = window.AlMaidanSmartImage.buildProxyUrl(src);
        if (px && !failedCoverUrls.has(px)) candidates.push(px);
      }
    });
    if (candidates.length === 0) return false;

    const img = document.createElement("img");
    img.className = imgClass;
    img.alt = alt || "";
    img.referrerPolicy = "no-referrer";
    img.setAttribute("referrerpolicy", "no-referrer");
    img.loading = "lazy";
    img.decoding = "async";
    img.setAttribute("aria-hidden", "true");

    const overlay = document.createElement("div");
    overlay.className = overlayClass;
    overlay.setAttribute("aria-hidden", "true");

    targetContainer.insertBefore(overlay, targetContainer.firstChild);
    targetContainer.insertBefore(img, targetContainer.firstChild);

    let idx = 0;

    const markLoaded = () => {
      if (img.naturalWidth > 0) {
        const activeSrc = candidates[idx] || "";
        loadedCoverUrls.add(activeSrc);
        cardEl.classList.add("has-cover-image");
        cardEl.classList.toggle("is-default-cover", isDefaultCoverSrc(activeSrc));
      } else {
        handleError();
      }
    };

    const handleError = () => {
      if (candidates[idx]) {
        failedCoverUrls.add(candidates[idx]);
      }
      idx += 1;
      if (idx < candidates.length) {
        img.src = candidates[idx];
        return;
      }
      img.onload = null;
      img.onerror = null;
      cardEl.classList.remove("has-cover-image", "is-default-cover");
      if (img.parentNode) img.parentNode.removeChild(img);
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
    };

    img.onload = markLoaded;
    img.onerror = handleError;

    if (loadedCoverUrls.has(candidates[0])) {
      cardEl.classList.add("has-cover-image");
      cardEl.classList.toggle("is-default-cover", isDefaultCoverSrc(candidates[0]));
    }
    img.src = candidates[0];
    if (img.complete && img.naturalWidth > 0) {
      markLoaded();
    }
    return true;
  }

  /**
   * ربط الغلاف الاحتياطي التلقائي لبطاقات الألعاب الرئيسية في الواجهة عند تعذّر تحميل أي صورة
   */
  function wireHubGameCardFallbacks() {
    if (typeof document === "undefined") return;
    const defaults = getDefaultCardCoverSources();
    const fallbackUrl = defaults[0] || "src/assets/brand/default-card-cover.webp";
    document.querySelectorAll(".hub-game-card .hub-card-bg-img").forEach((imgEl) => {
      if (imgEl.dataset.fallbackWired === "1") return;
      imgEl.dataset.fallbackWired = "1";
      const applyFallback = () => {
        if (imgEl.dataset.fallbackApplied === "1") return;
        imgEl.dataset.fallbackApplied = "1";
        imgEl.src = fallbackUrl;
        const card = imgEl.closest(".hub-game-card");
        if (card) card.classList.add("is-default-cover");
      };
      imgEl.addEventListener("error", applyFallback);
      if (imgEl.complete && imgEl.naturalWidth === 0) {
        applyFallback();
      }
    });
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", wireHubGameCardFallbacks, { once: true });
    } else {
      wireHubGameCardFallbacks();
    }
  }

  function shuffle(arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  /**
   * زر «كمّلها عشوائياً»: يُكمل الخانات المتبقية فقط مع أولوية للفئات الجديدة وتنويع الفئات الرئيسية
   */
  function completeRandomSelection(
    allCategories,
    currentSelectedIds = [],
    targetCount = 6,
    { resolveGroupFn = null, customIdsSet = null, getNewCountFn = null, hasMinQuestionsFn = null } = {}
  ) {
    const target = Math.max(1, Number(targetCount) || 6);
    const all = Array.isArray(allCategories)
      ? allCategories.filter((c) => c && c.id && !isCategoryHiddenFromPlayers(c) && !isComingSoonCategory(c) && hasValidQuestions(c))
      : [];
    const existingSet = new Set(Array.isArray(currentSelectedIds) ? currentSelectedIds : []);
    const result = Array.isArray(currentSelectedIds) ? currentSelectedIds.slice(0, target) : [];
    if (result.length >= target) return { selectedIds: result, addedCount: 0, addedGroupsCount: 0 };

    const eligible =
      typeof hasMinQuestionsFn === "function" && all.filter(hasMinQuestionsFn).length >= target
        ? all.filter(hasMinQuestionsFn)
        : all;

    const usedMainIds = new Set();
    result.forEach((id) => {
      const found = all.find((c) => c.id === id);
      if (found) usedMainIds.add(resolveMainCategoryInfo(found, { resolveGroupFn, customIdsSet }).id);
    });

    const newCountOf = (cat) =>
      typeof getNewCountFn === "function" ? getNewCountFn(cat) : cat.questions ? cat.questions.length : 0;

    const remainingPool = eligible.filter((c) => !existingSet.has(c.id));
    const unplayedPool = shuffle(remainingPool.filter((c) => newCountOf(c) > 0)).sort(
      (a, b) => newCountOf(b) - newCountOf(a)
    );
    const playedPool = shuffle(remainingPool.filter((c) => newCountOf(c) <= 0));

    let addedCount = 0;
    const addedGroups = new Set();

    const tryPickFrom = (pool, requireNewMain) => {
      for (const cat of pool) {
        if (result.length >= target) break;
        if (existingSet.has(cat.id)) continue;
        const mId = resolveMainCategoryInfo(cat, { resolveGroupFn, customIdsSet }).id;
        if (requireNewMain && usedMainIds.has(mId)) continue;
        result.push(cat.id);
        existingSet.add(cat.id);
        usedMainIds.add(mId);
        addedGroups.add(mId);
        addedCount += 1;
      }
    };

    // 1) غير ملعوبة من فئات رئيسية مختلفة عن المختارة حالياً
    tryPickFrom(unplayedPool, true);
    // 2) بقية غير الملعوبة
    tryPickFrom(unplayedPool, false);
    // 3) منوّعة من الملعوبة إذا استُنفدت غير الملعوبة
    tryPickFrom(playedPool, true);
    tryPickFrom(playedPool, false);

    return { selectedIds: result, addedCount, addedGroupsCount: addedGroups.size };
  }

  /**
   * الحزم الجاهزة بضغطة واحدة (Phase G2 — 1-Tap Curated Packs)
   * 4 حزم متوازنة تستخدم معرفات MAIN_CATEGORY_CATALOG الفعلية وأيقونات SVG من TaaleelahIcons
   */
  const CURATED_PACKS = Object.freeze([
    Object.freeze({
      id: "family-night",
      title: "جمعة عائلية",
      subtitle: "أردن • إسلاميات • ثقافة ودراما",
      icon: "users",
      preferredMainIds: Object.freeze(["jordan", "islamic", "arab-countries", "lifestyle", "culture-geo", "movies-series"])
    }),
    Object.freeze({
      id: "friends-night",
      title: "سهرة شباب",
      subtitle: "كورة • أفلام • ألغاز وتحديات",
      icon: "flame",
      preferredMainIds: Object.freeze(["football", "movies-series", "entertainment", "puzzles", "visual", "sports"])
    }),
    Object.freeze({
      id: "sports-cinema",
      title: "كورة وفن",
      subtitle: "كرة قدم • رياضة • سينما ومسلسلات",
      icon: "trophy",
      preferredMainIds: Object.freeze(["football", "sports", "movies-series", "entertainment", "visual"])
    }),
    Object.freeze({
      id: "brain-masters",
      title: "تحدي الأذكياء",
      subtitle: "علوم • ألغاز • تاريخ وبصريات",
      icon: "brain",
      preferredMainIds: Object.freeze(["science-tech", "puzzles", "culture-geo", "visual", "islamic", "arab-countries"])
    })
  ]);

  /**
   * اختيار فئات متوازنة لحزمة جاهزة بضغطة واحدة:
   * - يصفّي الفئات الصالحة للعب فقط مع تفضيل hasMinQuestionsFn متى توفّر عدد كافٍ
   * - يُعطي الأولوية للفئات غير الملعوبة داخل preferredMainIds مع جولة أولى متوازنة (فئة لكل مجموعة رئيسية مفضلة)
   * - يُكمل من بقية غير الملعوبة ثم الملعوبة داخل preferredMainIds ثم completeRandomSelection كاحتياط مضمون
   */
  function selectCuratedPackCategories(
    packId,
    allCategories,
    targetCount = 6,
    { resolveGroupFn = null, customIdsSet = null, getNewCountFn = null, hasMinQuestionsFn = null } = {}
  ) {
    const cleanPackId = String(packId || "").trim().toLowerCase();
    const pack = CURATED_PACKS.find((p) => p.id === cleanPackId) || null;
    if (!pack) {
      return { pack: null, selectedIds: [], matchedPreferredCount: 0 };
    }

    const target = Math.max(1, Number(targetCount) || 6);
    const all = Array.isArray(allCategories)
      ? allCategories.filter(
          (c) => c && c.id && !isCategoryHiddenFromPlayers(c) && !isComingSoonCategory(c) && hasValidQuestions(c)
        )
      : [];

    if (all.length === 0) {
      return { pack, selectedIds: [], matchedPreferredCount: 0 };
    }

    const eligible =
      typeof hasMinQuestionsFn === "function" && all.filter(hasMinQuestionsFn).length >= target
        ? all.filter(hasMinQuestionsFn)
        : all;

    const newCountOf = (cat) =>
      typeof getNewCountFn === "function"
        ? getNewCountFn(cat)
        : cat._questionsLoaded === false
          ? Math.max(0, Number(cat.questionCount) || 0)
          : cat.questions
            ? cat.questions.length
            : 0;

    const mainIdCache = new Map();
    const getMainId = (cat) => {
      if (mainIdCache.has(cat.id)) return mainIdCache.get(cat.id);
      const mId = resolveMainCategoryInfo(cat, { resolveGroupFn, customIdsSet }).id;
      mainIdCache.set(cat.id, mId);
      return mId;
    };

    const preferredIds = Array.isArray(pack.preferredMainIds) ? pack.preferredMainIds : [];
    const preferredSet = new Set(preferredIds);

    // تجميع الفئات المرشحة ضمن المجموعات الرئيسية المفضلة مع عشوائية خفيفة بين الفئات المتساوية لتجديد كل جولة
    const unplayedByMain = new Map();
    const playedByMain = new Map();
    preferredIds.forEach((mId) => {
      unplayedByMain.set(mId, []);
      playedByMain.set(mId, []);
    });

    eligible.forEach((cat) => {
      const mId = getMainId(cat);
      if (!preferredSet.has(mId)) return;
      if (newCountOf(cat) > 0) {
        unplayedByMain.get(mId).push(cat);
      } else {
        playedByMain.get(mId).push(cat);
      }
    });

    const sortWithLightRandomness = (list) =>
      shuffle(list).sort((a, b) => newCountOf(b) - newCountOf(a));

    unplayedByMain.forEach((list, mId) => {
      unplayedByMain.set(mId, sortWithLightRandomness(list));
    });
    playedByMain.forEach((list, mId) => {
      playedByMain.set(mId, shuffle(list));
    });

    const selectedIds = [];
    const selectedSet = new Set();
    let matchedPreferredCount = 0;

    const pickCat = (cat, isPreferred) => {
      if (!cat || !cat.id || selectedSet.has(cat.id) || selectedIds.length >= target) return false;
      selectedIds.push(cat.id);
      selectedSet.add(cat.id);
      if (isPreferred) matchedPreferredCount += 1;
      return true;
    };

    // 1) الجولة الأولى المتوازنة: فئة غير ملعوبة واحدة من كل مجموعة رئيسية مفضلة قبل تكرار أي مجموعة
    const preferredOrderFirstPass = preferredIds.length > target ? shuffle(preferredIds) : preferredIds;
    for (let i = 0; i < preferredOrderFirstPass.length && selectedIds.length < target; i++) {
      const bucket = unplayedByMain.get(preferredOrderFirstPass[i]);
      if (bucket && bucket.length > 0) {
        pickCat(bucket.shift(), true);
      }
    }

    // 2) إكمال من بقية الفئات غير الملعوبة داخل preferredMainIds بتناوب متوازن بين المجموعات
    let progressed = true;
    while (selectedIds.length < target && progressed) {
      progressed = false;
      const cycleOrder = shuffle(preferredIds);
      for (let i = 0; i < cycleOrder.length && selectedIds.length < target; i++) {
        const bucket = unplayedByMain.get(cycleOrder[i]);
        if (bucket && bucket.length > 0) {
          if (pickCat(bucket.shift(), true)) progressed = true;
        }
      }
    }

    // 3) إكمال من الفئات الملعوبة داخل preferredMainIds (بتناوب متوازن) عند استنفاد غير الملعوبة
    progressed = true;
    while (selectedIds.length < target && progressed) {
      progressed = false;
      const cycleOrder = shuffle(preferredIds);
      for (let i = 0; i < cycleOrder.length && selectedIds.length < target; i++) {
        const bucket = playedByMain.get(cycleOrder[i]);
        if (bucket && bucket.length > 0) {
          if (pickCat(bucket.shift(), true)) progressed = true;
        }
      }
    }

    // 4) احتياط أخير: الاستعانة بـ completeRandomSelection حتى ترجع دائماً target فئات صالحة (أو أقصى المتاح)
    if (selectedIds.length < target) {
      const fallback = completeRandomSelection(all, selectedIds, target, {
        resolveGroupFn,
        customIdsSet,
        getNewCountFn,
        hasMinQuestionsFn
      });
      if (fallback && Array.isArray(fallback.selectedIds)) {
        fallback.selectedIds.forEach((id) => {
          if (!selectedSet.has(id) && selectedIds.length < target) {
            selectedIds.push(id);
            selectedSet.add(id);
          }
        });
      }
    }

    return { pack, selectedIds, matchedPreferredCount };
  }

  window.SeenJeemCategoryBrowser = {
    FAVORITES_STORAGE_KEY,
    MAIN_CATEGORY_CATALOG,
    CURATED_PACKS,
    MIN_PLAYABLE_QUESTIONS,
    getUiIcon,
    getControlIcon,
    normalizeArabicSearch,
    hasValidQuestions,
    getValidQuestionsCount,
    isVisualCategory,
    isCategoryHiddenFromPlayers,
    isArabCountrySubcategory,
    isComingSoonCategory,
    loadFavorites,
    saveFavorites,
    isFavorite,
    toggleFavorite,
    importFavorites,
    getCategoryContentBadges,
    isMediaCategory,
    isCustomCategory,
    resolveSubGroupInfo,
    getSubGroupsForMain,
    classifyLegacyMergedGroup,
    resolveMainCategoryInfo,
    resolveMainCategoryId,
    buildMainCategoryGroups,
    filterSubcategories,
    completeRandomSelection,
    selectCuratedPackCategories,
    GENERATED_CATEGORY_COVERS,
    isDefaultCoverSrc,
    resolveGeneratedCategoryCoverPath,
    resolveEffectiveCategoryCover,
    buildLocalCoverPath,
    getCategoryCoverSources,
    getGroupCoverSources,
    attachCoverImage,
    clearCoverCache
  };
})();
