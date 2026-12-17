/**
 * محوّلات الألعاب الـ 8 + محرك التصدير الموثوق + محرك الدمج الذكي (Smart Upsert & Merge)
 * لاستوديو إدارة محتوى تعليلة الشامل (Taaleelah Master Content Studio)
 * --------------------------------------------------------------------------------------
 * يوفّر طبقة موحّدة (Single Source of Truth) لجميع ألعاب وأوضاع منصة تعليلة:
 * 1) سين جيم / التحدي الثقافي (seen-jeem) -> taaleelah-seen-jeem.json
 * 2) تحدي الجمهور (audience-challenge) -> taaleelah-audience-challenge.json
 * 3) مين برا السالفة (out-of-loop) -> taaleelah-out-of-loop.json
 * 4) تحدي الكل / البطولة (tournament) -> taaleelah-tournament.json
 * 5) جولة البرق (lightning) -> taaleelah-lightning.json
 * 6) من غير كلام (charades) -> taaleelah-charades.json
 * 7) تحدي الصوت (audio-challenge) -> taaleelah-audio-challenge.json
 * 8) المافيا (mafia) -> taaleelah-mafia.json
 */
(function () {
  "use strict";

  const DEFAULT_COVER = "src/assets/brand/default-card-cover.webp";

  const ARAB_COUNTRY_IDS = Object.freeze([
    "jordan",
    "palestine",
    "saudi_arabia",
    "egypt",
    "syria",
    "lebanon",
    "iraq",
    "uae",
    "kuwait",
    "qatar",
    "bahrain",
    "oman",
    "yemen",
    "morocco",
    "algeria",
    "tunisia",
    "libya",
    "sudan",
    "mauritania",
    "somalia",
    "djibouti",
    "comoros"
  ]);
  const ARAB_COUNTRY_ID_SET = new Set(ARAB_COUNTRY_IDS);
  const ARAB_COUNTRY_ORDER_MAP = new Map(ARAB_COUNTRY_IDS.map((id, idx) => [id, idx + 1]));

  const BANK_CORE_GROUP_IDS = Object.freeze([
    "jordan-arab",
    "puzzles",
    "visual",
    "football",
    "culture-geo",
    "science-tech",
    "foreign-cinema",
    "entertainment",
    "egyptian-art",
    "sports-life",
    "charades",
    "syrian-art"
  ]);

  const FALLBACK_GROUP_ID = "uncategorized";

  const PLATFORM_GROUPS = Object.freeze([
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
    { id: FALLBACK_GROUP_ID, label: "غير مصنّفة / أخرى", icon: "📂", color: "#94a3b8", alwaysShow: false, isFallback: true }
  ]);

  const PLATFORM_GROUP_MAP = new Map(PLATFORM_GROUPS.map((g) => [g.id, g]));

  const GROUP_ALIASES = Object.freeze({
    arab_countries: "arab-countries",
    "arab countries": "arab-countries",
    "الدول العربية": "arab-countries",
    jordan_arab: "jordan-arab",
    "jordan arab": "jordan-arab",
    "الأردن والعالم العربي": "jordan-arab",
    "الأردن والعرب": "jordan-arab",
    "الأردن والعرب وإسلاميات": "jordan-arab",
    culture_geo: "culture-geo",
    science_tech: "science-tech",
    foreign_cinema: "foreign-cinema",
    "world-cinema": "foreign-cinema",
    egyptian_art: "egyptian-art",
    "egyptian-cinema": "egyptian-art",
    syrian_art: "syrian-art",
    "syrian-drama": "syrian-art",
    sports_life: "sports-life",
    movies_series: "movies-series",
    general_misc: "general-misc",
    other: FALLBACK_GROUP_ID,
    misc: FALLBACK_GROUP_ID,
    none: FALLBACK_GROUP_ID,
    "غير مصنفة": FALLBACK_GROUP_ID,
    "غير مصنّفة": FALLBACK_GROUP_ID,
    "غير مصنّفة / أخرى": FALLBACK_GROUP_ID
  });

  const STUDIO_GAMES = Object.freeze([
    {
      id: "seen-jeem",
      firebaseMode: "jeopardy",
      name: "التحدي الثقافي",
      shortName: "التحدي الثقافي",
      icon: "🎯",
      color: "#06b6d4",
      exportFile: "taaleelah-seen-jeem.json",
      itemLabel: "سؤال",
      itemPlural: "أسئلة",
      usesGroups: true,
      storageKind: "per-question",
      description: "البنك الشامل (ثقافي، من أنا 600، صور بصرية، فيديو يوتيوب، والدول العربية الـ 22)."
    },
    {
      id: "audience-challenge",
      firebaseMode: "family_feud",
      name: "تحدي الجمهور",
      shortName: "تحدي الجمهور",
      icon: "👨‍👩‍👧‍👦",
      color: "#f59e0b",
      exportFile: "taaleelah-audience-challenge.json",
      itemLabel: "سؤال جمهور",
      itemPlural: "أسئلة جمهور",
      usesGroups: false,
      storageKind: "feud-bucket",
      description: "الحزم الموضوعية الـ 14 وإجابات استطلاع الجمهور بالنقاط والمرادفات + الجولة السريعة."
    },
    {
      id: "out-of-loop",
      firebaseMode: "bara_salfa",
      name: "برا السالفة",
      shortName: "برا السالفة",
      icon: "🕵️",
      color: "#a855f7",
      exportFile: "taaleelah-out-of-loop.json",
      itemLabel: "كلمة",
      itemPlural: "كلمات",
      usesGroups: false,
      storageKind: "bara-bucket",
      description: "فئات الكلمات السرية الـ 12 + أزواج الكلمة المزدوجة (Undercover)."
    },
    {
      id: "tournament",
      firebaseMode: "tournament",
      name: "تحدي الكل / البطولة",
      shortName: "تحدي الكل والبطولة",
      icon: "🏁",
      color: "#3b82f6",
      exportFile: "taaleelah-tournament.json",
      itemLabel: "سؤال سباق",
      itemPlural: "أسئلة سباق",
      usesGroups: true,
      storageKind: "per-question",
      description: "أسئلة سباق الاختيار من متعدد (4 خيارات) والبطولات الجماعية بالهواتف."
    },
    {
      id: "lightning",
      firebaseMode: "blitz",
      name: "جولة البرق",
      shortName: "جولة البرق",
      icon: "⚡",
      color: "#eab308",
      exportFile: "taaleelah-lightning.json",
      itemLabel: "سؤال سريع",
      itemPlural: "أسئلة سريعة",
      usesGroups: true,
      storageKind: "per-question",
      description: "بنك الأسئلة النصية السريعة لطور الـ 60 ثانية بدون وسائط معطّلة."
    },
    {
      id: "charades",
      firebaseMode: "charades",
      name: "من غير كلام",
      shortName: "من غير كلام",
      icon: "🎭",
      color: "#f97316",
      exportFile: "taaleelah-charades.json",
      itemLabel: "تمثيل",
      itemPlural: "عناصر تمثيل",
      usesGroups: false,
      storageKind: "per-question",
      description: "فئات التمثيل الصامت بالإشارة مع عدّ كلمات تلقائي وتلميحات سرية للممثّل."
    },
    {
      id: "audio-challenge",
      firebaseMode: "audio_challenge",
      name: "تحدي الصوت",
      shortName: "تحدي الصوت",
      icon: "🎵",
      color: "#ec4899",
      exportFile: "taaleelah-audio-challenge.json",
      itemLabel: "مقطع صوتي",
      itemPlural: "مقاطع صوتية",
      usesGroups: false,
      storageKind: "per-question",
      description: "المقاطع الصوتية وتوقيت البداية والنهاية مع مشغّل معاينة مباشر."
    },
    {
      id: "mafia",
      firebaseMode: "mafia",
      name: "المافيا",
      shortName: "المافيا",
      icon: "🕵️‍♂️",
      color: "#ef4444",
      exportFile: "taaleelah-mafia.json",
      itemLabel: "عنصر",
      itemPlural: "أدوار وسيناريوهات",
      usesGroups: false,
      storageKind: "mafia-bucket",
      description: "أدوار لعبة المافيا (المافيا، الطبيب، المحقق، المهرج...) وسيناريوهات الراوي الآلي."
    }
  ]);

  const STUDIO_GAME_MAP = new Map(STUDIO_GAMES.map((g) => [g.id, g]));

  /* =========================================================
     أدوات مساعدة نقية (Helpers)
     ========================================================= */
  function normalizeArabic(raw) {
    if (typeof raw !== "string") return "";
    return raw
      .trim()
      .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي")
      .replace(/[؟?!.,،؛:"'«»()\[\]{}\-_/\\]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function sanitizeKey(raw) {
    return String(raw || "")
      .trim()
      .replace(/[.#$\[\]\/\s]+/g, "_")
      .slice(0, 120);
  }

  const ARABIC_TRANSLIT_MAP = Object.freeze({
    "ا": "a", "أ": "a", "إ": "i", "آ": "a", "ٱ": "a",
    "ب": "b", "ت": "t", "ث": "th", "ج": "j", "ح": "h", "خ": "kh",
    "د": "d", "ذ": "dh", "ر": "r", "ز": "z", "س": "s", "ش": "sh",
    "ص": "s", "ض": "d", "ط": "t", "ظ": "z", "ع": "a", "غ": "gh",
    "ف": "f", "ق": "q", "ك": "k", "ل": "l", "م": "m", "ن": "n",
    "ه": "h", "ة": "a", "و": "w", "ؤ": "w", "ي": "y", "ى": "a", "ئ": "y", "ء": ""
  });

  function transliterateArabicToAscii(raw) {
    const cleaned = String(raw || "")
      .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
      .trim();
    let out = "";
    for (let i = 0; i < cleaned.length; i++) {
      const ch = cleaned[i];
      if (ARABIC_TRANSLIT_MAP[ch] !== undefined) out += ARABIC_TRANSLIT_MAP[ch];
      else out += ch;
    }
    return out;
  }

  function suggestEnglishSlug(raw, prefix = "cat") {
    const ascii = transliterateArabicToAscii(raw)
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^[-_]+|[-_]+$/g, "")
      .slice(0, 42);
    if (ascii && ascii.length >= 2) return ascii;
    return "";
  }

  function slugifyId(raw, prefix = "cat") {
    const ascii = suggestEnglishSlug(raw, prefix);
    if (ascii && ascii.length >= 2) return ascii;
    return `${prefix}-${Date.now().toString(36)}`;
  }

  function buildStandardCategoryPaths(gameId, categoryId) {
    const gid = String(gameId || "seen-jeem").trim().toLowerCase();
    const cid = String(categoryId || "").trim();
    const safeCid = cid || "new-category";
    if (gid === "seen-jeem" || gid === "jeopardy" || gid === "blitz" || gid === "lightning" || gid === "tournament" || gid === "charades" || gid === "audio-challenge") {
      return {
        dataFile: `data/seen-jeem/categories/${safeCid}.json`,
        coverPath: `/images/categories/${safeCid}.webp`,
        assetsPath: `/assets/${safeCid}/`
      };
    }
    if (gid === "audience-challenge" || gid === "family_feud") {
      return {
        dataFile: `data/audience-challenge/categories/${safeCid}.json`,
        coverPath: `/images/categories/${safeCid}.webp`,
        assetsPath: `/assets/${safeCid}/`
      };
    }
    return {
      dataFile: `data/${gid}/categories/${safeCid}.json`,
      coverPath: `/images/categories/${safeCid}.webp`,
      assetsPath: `/assets/${safeCid}/`
    };
  }

  function buildEmptyCategoryScaffold(gameId, meta = {}) {
    const game = STUDIO_GAME_MAP.get(gameId) || STUDIO_GAMES[0];
    const cid = String(meta.id || meta.categoryId || "").trim();
    const paths = meta.paths && typeof meta.paths === "object"
      ? { ...buildStandardCategoryPaths(game.id, cid), ...meta.paths }
      : buildStandardCategoryPaths(game.id, cid);
    const isArchived = meta.archived === true;
    const isActive = isArchived ? false : meta.isActive !== false;
    const status = isArchived ? "archived" : isActive ? "published" : "draft";
    const coverRel = String(meta.coverPhoto || paths.coverPath.replace(/^\//, "")).trim();
    const groupVal = game.usesGroups ? String(meta.groupId || meta.group || "general-misc").trim() : game.firebaseMode;

    const base = {
      id: cid,
      name: String(meta.name || cid).trim(),
      icon: String(meta.icon || game.icon || "🎯").trim(),
      color: String(meta.color || game.color || "#06b6d4").trim(),
      description: String(meta.description || "").trim(),
      ...(game.usesGroups ? { group: groupVal, groupId: groupVal } : { gameMode: game.firebaseMode }),
      coverPhoto: coverRel,
      image: coverRel,
      ...(meta.visualType ? { visualType: String(meta.visualType).trim().toLowerCase() } : {}),
      status,
      isActive,
      archived: isArchived,
      paths,
      createdAt: new Date().toISOString()
    };

    if (game.id === "out-of-loop") {
      if (cid === "bs_undercover_pairs") base.pairs = [];
      else base.words = [];
    } else if (game.id === "mafia") {
      base.scenarios = [];
    } else {
      base.questions = [];
    }
    return base;
  }

  function getCustomPlatformGroups() {
    const out = [];
    const seen = new Set(PLATFORM_GROUPS.map((g) => g.id));
    try {
      const platform = window.AlMaidanPlatform;
      if (!platform || typeof platform.getAdminCategoryOverridesMap !== "function") return out;
      const ovMap = platform.getAdminCategoryOverridesMap() || {};
      Object.keys(ovMap).forEach((k) => {
        const ov = ovMap[k];
        if (!ov || typeof ov !== "object") return;
        const isGroup = ov.entityType === "group" || String(ov.gameMode || "").trim().toLowerCase() === "studio_group";
        if (!isGroup || ov.archived === true) return;
        const slug = String(ov.groupSlug || String(ov.categoryId || k).replace(/^__group__/, "")).trim().toLowerCase();
        if (!slug || seen.has(slug)) return;
        seen.add(slug);
        out.push({
          id: slug,
          label: String(ov.name || slug).trim(),
          icon: String(ov.icon || "📁").trim(),
          color: String(ov.color || "#06b6d4").trim(),
          description: String(ov.description || "").trim(),
          isActive: ov.isActive !== false,
          status: ov.isActive === false ? "draft" : "published",
          alwaysShow: true,
          isCustomGroup: true,
          overrideKey: String(ov.categoryId || `__group__${slug}`),
          paths: ov.paths || buildStandardCategoryPaths("seen-jeem", slug)
        });
      });
    } catch (_e) {}
    return out;
  }

  function getAllPlatformGroups() {
    const custom = getCustomPlatformGroups();
    if (custom.length === 0) return PLATFORM_GROUPS.slice();
    const fallbackIdx = PLATFORM_GROUPS.findIndex((g) => g.isFallback);
    if (fallbackIdx >= 0) {
      return [
        ...PLATFORM_GROUPS.slice(0, fallbackIdx),
        ...custom,
        ...PLATFORM_GROUPS.slice(fallbackIdx)
      ];
    }
    return [...PLATFORM_GROUPS, ...custom];
  }

  function getAllPlatformGroupMap() {
    return new Map(getAllPlatformGroups().map((g) => [g.id, g]));
  }

  function extractYouTubeId(rawVal) {
    if (window.AlMaidanVideoScenePlayer && typeof window.AlMaidanVideoScenePlayer.extractYouTubeId === "function") {
      return window.AlMaidanVideoScenePlayer.extractYouTubeId(rawVal);
    }
    const str = String(rawVal || "").trim();
    if (!str) return "";
    if (/^[a-zA-Z0-9_-]{11}$/.test(str)) return str;
    const m = str.match(/(?:v=|youtu\.be\/|\/embed\/|\/shorts\/|\/live\/)([a-zA-Z0-9_-]{11})/i);
    return m && m[1] ? m[1] : "";
  }

  function isArabCountryCategory(cat) {
    if (!cat || typeof cat !== "object") return false;
    const cid = String(cat.id || "").trim().toLowerCase();
    if (!cid) return false;
    if (ARAB_COUNTRY_ID_SET.has(cid)) return true;
    if (cat._isArabCountryShell || cat.isArabCountrySubcategory) return true;
    if (
      window.SeenJeemCategoryThemes &&
      typeof window.SeenJeemCategoryThemes.isArabCountryCategoryId === "function" &&
      window.SeenJeemCategoryThemes.isArabCountryCategoryId(cid)
    ) {
      return true;
    }
    return false;
  }

  function readRawGroupField(obj) {
    if (!obj || typeof obj !== "object") return "";
    const candidates = [obj._adminGroupOverride, obj.group, obj.groupId, obj.mainCategory, obj.section];
    for (let i = 0; i < candidates.length; i++) {
      const val = candidates[i];
      if (typeof val === "string" && val.trim()) return val.trim();
    }
    return "";
  }

  function normalizeKnownGroupId(rawVal) {
    const raw = String(rawVal || "").trim();
    if (!raw) return "";
    const allGroups = getAllPlatformGroups();
    const allMap = new Map(allGroups.map((g) => [g.id, g]));
    const lower = raw.toLowerCase();
    if (allMap.has(lower)) return lower;
    if (GROUP_ALIASES[lower]) return GROUP_ALIASES[lower];
    const dashed = lower.replace(/[_\s]+/g, "-");
    if (allMap.has(dashed)) return dashed;
    const normAr = normalizeArabic(raw);
    for (let i = 0; i < allGroups.length; i++) {
      if (normalizeArabic(allGroups[i].label) === normAr) return allGroups[i].id;
    }
    return "";
  }

  function resolveGroupIdForCategory(cat) {
    if (!cat || typeof cat !== "object") return FALLBACK_GROUP_ID;
    const isArab = isArabCountryCategory(cat);
    const adminOv = typeof cat._adminGroupOverride === "string" ? cat._adminGroupOverride.trim() : "";

    if (adminOv) {
      const mappedOv = normalizeKnownGroupId(adminOv);
      if (mappedOv) {
        if (isArab && mappedOv === "jordan-arab") return "arab-countries";
        return mappedOv;
      }
      return FALLBACK_GROUP_ID;
    }

    const rawExplicit = readRawGroupField(cat);
    if (isArab) {
      const mappedExplicit = normalizeKnownGroupId(rawExplicit);
      if (!mappedExplicit || mappedExplicit === "jordan-arab" || mappedExplicit === "arab-countries") {
        return "arab-countries";
      }
      return mappedExplicit;
    }

    if (rawExplicit) {
      const mapped = normalizeKnownGroupId(rawExplicit);
      return mapped || FALLBACK_GROUP_ID;
    }

    const bridge = window.SeenJeemHostBridge;
    if (bridge && typeof bridge.resolveCategoryGroup === "function") {
      const bridged = normalizeKnownGroupId(bridge.resolveCategoryGroup(cat));
      if (bridged && bridged !== "general-misc" && bridged !== "culture-geo") return bridged;
      const cidLower = String(cat.id || "").trim().toLowerCase();
      if (bridged === "culture-geo" && ["geography", "history", "general", "sh1-geo", "sh1-hist"].includes(cidLower)) {
        return "culture-geo";
      }
    }

    if (
      window.SeenJeemCategoryBrowser &&
      typeof window.SeenJeemCategoryBrowser.resolveMainCategoryInfo === "function"
    ) {
      const info = window.SeenJeemCategoryBrowser.resolveMainCategoryInfo(cat);
      const mappedInfo = info && info.id ? normalizeKnownGroupId(info.id) : "";
      if (mappedInfo && mappedInfo !== "general-misc") return mappedInfo;
    }

    return FALLBACK_GROUP_ID;
  }

  function resolveCategoryCover(cat) {
    if (!cat) return DEFAULT_COVER;
    const browser = window.SeenJeemCategoryBrowser;
    const isDefaultSrc = (u) =>
      browser && typeof browser.isDefaultCoverSrc === "function"
        ? browser.isDefaultCoverSrc(u)
        : /\/?src\/assets\/brand\/(default-card-cover|main-cover-bg)\.(webp|png)$/i.test(String(u || "").trim());

    const raw = String(cat.coverPhoto || cat.coverImage || cat.image || "").trim();
    if (raw && !isDefaultSrc(raw)) return raw;
    if (browser && typeof browser.resolveGeneratedCategoryCoverPath === "function") {
      const gen = browser.resolveGeneratedCategoryCoverPath(cat.id);
      if (gen) return gen;
    }
    if (browser && typeof browser.getCategoryCoverSources === "function") {
      const srcs = browser.getCategoryCoverSources(cat);
      if (Array.isArray(srcs) && srcs.length > 0) return srcs[0];
    }
    return DEFAULT_COVER;
  }

  function computeCategoryHealth(cat) {
    const qs = Array.isArray(cat && cat.questions) ? cat.questions : [];
    const active = qs.filter((q) => q && !q.disabled);
    let p200 = 0, p400 = 0, p600 = 0, imgCount = 0, vidCount = 0, audCount = 0, whoAmICount = 0;
    const imgTypes = new Set(["blur", "zoom", "memory", "multi-image", "spot-diff", "differences", "invert", "silhouette"]);
    active.forEach((q) => {
      const pts = Number(q.points);
      if (pts === 200) p200++;
      else if (pts === 400) p400++;
      else if (pts === 600) p600++;
      const vt = String(q.visualType || "normal").toLowerCase();
      if (vt === "who-am-i") whoAmICount++;
      if (vt === "video" || q.videoId || q.videoUrl) vidCount++;
      if (vt === "audio" || q.audioUrl) audCount++;
      if (q.questionImage || q.answerImage || (Array.isArray(q.images) && q.images.length > 0) || imgTypes.has(vt)) {
        imgCount++;
      }
    });
    const isWhoAmI =
      String((cat && cat.visualType) || "").toLowerCase() === "who-am-i" ||
      whoAmICount > 0 ||
      (active.length > 0 && p200 === 0 && p400 === 0 && p600 === active.length);
    return {
      total: qs.length,
      active: active.length,
      disabled: qs.length - active.length,
      p200,
      p400,
      p600,
      imgCount,
      vidCount,
      audCount,
      whoAmICount,
      isWhoAmI
    };
  }

  /* =========================================================
     تنزيل ملف JSON موثوق (يعمل على الموبايل والكمبيوتر بدون انقطاع)
     ========================================================= */
  function triggerJsonDownload(filename, payload) {
    const safeName = String(filename || "taaleelah-export.json").trim() || "taaleelah-export.json";
    const jsonText = typeof payload === "string" ? payload : JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });

    if (typeof window !== "undefined" && window.navigator && typeof window.navigator.msSaveOrOpenBlob === "function") {
      window.navigator.msSaveOrOpenBlob(blob, safeName);
      return { ok: true, filename: safeName, bytes: blob.size };
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = safeName;
    a.rel = "noopener";
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();

    // إبقاء الرابط ورابط Blob لفترة كافية لضمان اكتمال التحميل على الموبايل وSafari والملفات الكبيرة
    setTimeout(() => {
      try {
        if (a.parentNode) a.parentNode.removeChild(a);
      } catch (_e) {}
    }, 2000);
    setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch (_e) {}
    }, 60000);

    return { ok: true, filename: safeName, bytes: blob.size };
  }

  /* =========================================================
     1) بناء كتالوج «سين جيم» الكامل (Single Source of Truth)
     ========================================================= */
  const SHARED_JEOPARDY_MODES = new Set([
    "",
    "jeopardy",
    "seen-jeem",
    "blitz",
    "lightning",
    "charades",
    "tournament",
    "quiz_race",
    "audio_challenge"
  ]);

  function buildSeenJeemCatalog() {
    const bridge = window.SeenJeemHostBridge;
    const platform = window.AlMaidanPlatform;
    const themes = window.SeenJeemCategoryThemes;

    const rawOfficial =
      bridge && typeof bridge.getRawOfficialCategories === "function"
        ? bridge.getRawOfficialCategories()
        : [];
    const gameAllCats =
      bridge && typeof bridge.getAllCategories === "function"
        ? bridge.getAllCategories()
        : [];

    const fallbackLocalCats = [];
    if ((!Array.isArray(rawOfficial) || rawOfficial.length === 0) && (!Array.isArray(gameAllCats) || gameAllCats.length === 0)) {
      if (window.SEEN_JEEM_DATA && Array.isArray(window.SEEN_JEEM_DATA.categories)) {
        fallbackLocalCats.push(...window.SEEN_JEEM_DATA.categories);
      }
      if (Array.isArray(window.SEEN_JEEM_EXTRA_CATEGORIES)) {
        fallbackLocalCats.push(...window.SEEN_JEEM_EXTRA_CATEGORIES);
      }
      if (themes && Array.isArray(themes.ARAB_COUNTRY_SUBCATEGORIES)) {
        themes.ARAB_COUNTRY_SUBCATEGORIES.forEach((c) => {
          fallbackLocalCats.push({
            id: c.id,
            name: c.name,
            icon: c.icon,
            color: c.accent,
            description: c.description || "",
            group: "arab-countries",
            _isArabCountryShell: true,
            isArabCountrySubcategory: true,
            questions: []
          });
        });
      }
    }

    const catOvMap =
      platform && typeof platform.getAdminCategoryOverridesMap === "function"
        ? platform.getAdminCategoryOverridesMap() || {}
        : {};
    const perQMap =
      platform && typeof platform.getPerQuestionOverridesMap === "function"
        ? platform.getPerQuestionOverridesMap()
        : new Map();
    const rawQOvMap =
      platform && typeof platform.getAdminQuestionOverridesMap === "function"
        ? platform.getAdminQuestionOverridesMap() || {}
        : {};
    const hasQOv = platform && typeof platform.getAdminQuestionOverride === "function";

    const baseCatIds = new Set();
    const baseItemIds = new Set();
    const perQBySafeKey = new Map();
    const perQByTargetCat = new Map();

    perQMap.forEach((entry, origId) => {
      if (!entry || typeof entry !== "object") return;
      perQBySafeKey.set(sanitizeKey(origId), entry);
      const cid = String(entry.categoryId || "").trim();
      if (cid) {
        if (!perQByTargetCat.has(cid)) perQByTargetCat.set(cid, []);
        perQByTargetCat.get(cid).push(entry);
      }
    });

    const catList = [];
    const seenCatIds = new Set();

    const pushBaseCategory = (cat, isBaseFlag = true) => {
      if (!cat || typeof cat !== "object") return;
      const cid = String(cat.id || "").trim();
      if (!cid || seenCatIds.has(cid)) return;
      seenCatIds.add(cid);
      if (isBaseFlag) baseCatIds.add(cid);
      const qs = Array.isArray(cat.questions) ? cat.questions : [];
      qs.forEach((q, idx) => {
        if (!q || typeof q !== "object") return;
        const qid = String(q.id || `${cid}_q_${idx + 1}`).trim();
        if (qid) baseItemIds.add(qid);
      });
      catList.push({ ...cat, id: cid, _isBaseCategory: Boolean(isBaseFlag) });
    };

    (Array.isArray(rawOfficial) ? rawOfficial : []).forEach((cat) => pushBaseCategory(cat, true));
    (Array.isArray(gameAllCats) ? gameAllCats : []).forEach((cat) => {
      if (!cat || typeof cat !== "object") return;
      if (cat._isVirtualAggregate === true) return;
      if (cat.isUserCustom === true && cat.source === "custom-pack") return;
      pushBaseCategory(cat, true);
    });
    fallbackLocalCats.forEach((cat) => pushBaseCategory(cat, true));

    Object.keys(catOvMap).forEach((k) => {
      const ov = catOvMap[k];
      if (!ov || typeof ov !== "object") return;
      if (ov.entityType === "group" || String(ov.gameMode || "").trim().toLowerCase() === "studio_group") return;
      const ovMode = String(ov.gameMode || "").trim().toLowerCase();
      if (!SHARED_JEOPARDY_MODES.has(ovMode)) return;
      const cid = String(ov.categoryId || k).trim();
      if (!cid || seenCatIds.has(cid)) return;
      seenCatIds.add(cid);
      const ovGroup = readRawGroupField(ov);
      catList.push({
        id: cid,
        name: String(ov.name || cid).trim(),
        icon: String(ov.icon || "✨").trim(),
        color: String(ov.color || "#06b6d4").trim(),
        description: String(ov.description || "").trim(),
        group: ovGroup,
        groupId: ovGroup,
        gameMode: ovMode || "jeopardy",
        coverPhoto: String(ov.coverPhoto || "").trim(),
        visualType: ov.visualType || "",
        sortOrder: ov.sortOrder,
        isActive: ov.isActive !== false,
        archived: ov.archived === true,
        paths: ov.paths && typeof ov.paths === "object" ? ov.paths : buildStandardCategoryPaths("seen-jeem", cid),
        emptyScaffold: ov.emptyScaffold === true,
        _isBaseCategory: false,
        questions: []
      });
    });

    perQByTargetCat.forEach((_list, cid) => {
      if (!cid || seenCatIds.has(cid)) return;
      const cOv =
        platform && typeof platform.getAdminCategoryOverride === "function"
          ? platform.getAdminCategoryOverride(cid)
          : null;
      const ovMode = String((cOv && cOv.gameMode) || "").trim().toLowerCase();
      if (ovMode && !SHARED_JEOPARDY_MODES.has(ovMode)) return;
      seenCatIds.add(cid);
      const ovGroup = readRawGroupField(cOv || {});
      catList.push({
        id: cid,
        name: (cOv && typeof cOv.name === "string" && cOv.name.trim()) ? cOv.name.trim() : cid,
        icon: (cOv && typeof cOv.icon === "string" && cOv.icon.trim()) ? cOv.icon.trim() : "✨",
        color: (cOv && typeof cOv.color === "string" && cOv.color.trim()) ? cOv.color.trim() : "#06b6d4",
        description: (cOv && typeof cOv.description === "string") ? cOv.description.trim() : "",
        group: ovGroup,
        groupId: ovGroup,
        gameMode: ovMode || "jeopardy",
        coverPhoto: (cOv && typeof cOv.coverPhoto === "string") ? cOv.coverPhoto.trim() : "",
        visualType: (cOv && typeof cOv.visualType === "string") ? cOv.visualType.trim() : "",
        sortOrder: cOv ? cOv.sortOrder : undefined,
        isActive: cOv ? cOv.isActive !== false : true,
        archived: cOv ? cOv.archived === true : false,
        _isBaseCategory: false,
        questions: []
      });
    });

    Object.keys(rawQOvMap).forEach((k) => {
      const bucket = rawQOvMap[k];
      if (!bucket || typeof bucket !== "object" || bucket._overrideType === "question") return;
      const bMode = String(bucket.gameMode || "").trim().toLowerCase();
      if (bMode && !SHARED_JEOPARDY_MODES.has(bMode)) return;
      if (!Array.isArray(bucket.added) || bucket.added.length === 0) return;
      const cid = String(bucket.categoryId || k).trim();
      if (!cid || seenCatIds.has(cid)) return;
      seenCatIds.add(cid);
      catList.push({
        id: cid,
        name: cid,
        icon: "✨",
        color: "#06b6d4",
        description: "",
        group: "",
        coverPhoto: "",
        visualType: "",
        isActive: true,
        archived: false,
        _isBaseCategory: false,
        questions: []
      });
    });

    const allKnownCatIds = new Set(catList.map((c) => c.id));
    const globalSeenQIds = new Set();

    const mergedCats = catList.map((rawCat) => {
      const cid = rawCat.id;
      const cOv =
        platform && typeof platform.getAdminCategoryOverride === "function"
          ? platform.getAdminCategoryOverride(cid)
          : null;
      const arabMeta =
        themes && typeof themes.getArabCountryMeta === "function" && isArabCountryCategory(rawCat)
          ? themes.getArabCountryMeta(cid)
          : null;

      const cOvGroup = readRawGroupField(cOv || {});
      const rawGroupBeforeResolve = cOvGroup || readRawGroupField(rawCat) || rawCat._rawBankGroup || "";
      const resolvedGroup = resolveGroupIdForCategory({
        ...rawCat,
        _adminGroupOverride: cOvGroup || undefined
      });

      const resolvedStatus =
        window.AlMaidanPlatformUtils && typeof window.AlMaidanPlatformUtils.resolveCategoryStatus === "function"
          ? window.AlMaidanPlatformUtils.resolveCategoryStatus(cOv, rawCat)
          : (() => {
              const src = cOv || rawCat || {};
              const st = typeof src.status === "string" ? src.status.trim().toLowerCase() : "";
              if (src.archived === true || st === "archived") return { status: "archived", isActive: false, archived: true };
              if (src.isActive === false || st === "draft") return { status: "draft", isActive: false, archived: false };
              return { status: "published", isActive: true, archived: false };
            })();

      const cat = {
        ...rawCat,
        id: cid,
        name:
          (cOv && typeof cOv.name === "string" && cOv.name.trim())
            ? cOv.name.trim()
            : (typeof rawCat.name === "string" && rawCat.name.trim())
              ? rawCat.name.trim()
              : (arabMeta && arabMeta.name) || cid,
        description:
          (cOv && typeof cOv.description === "string")
            ? cOv.description.trim()
            : typeof rawCat.description === "string"
              ? rawCat.description.trim()
              : (arabMeta && arabMeta.description) || "",
        icon:
          (cOv && typeof cOv.icon === "string" && cOv.icon.trim())
            ? cOv.icon.trim()
            : (typeof rawCat.icon === "string" && rawCat.icon.trim())
              ? rawCat.icon.trim()
              : (arabMeta && arabMeta.icon) || "🎯",
        color:
          (cOv && typeof cOv.color === "string" && cOv.color.trim())
            ? cOv.color.trim()
            : (typeof rawCat.color === "string" && rawCat.color.trim())
              ? rawCat.color.trim()
              : (arabMeta && arabMeta.accent) || "#06b6d4",
        group: resolvedGroup,
        groupId: resolvedGroup,
        _rawGroup: rawGroupBeforeResolve,
        _isArabCountry: isArabCountryCategory(rawCat),
        coverPhoto:
          (cOv && typeof cOv.coverPhoto === "string" && cOv.coverPhoto.trim())
            ? cOv.coverPhoto.trim()
            : resolveCategoryCover(rawCat),
        visualType:
          (cOv && typeof cOv.visualType === "string" && cOv.visualType.trim())
            ? cOv.visualType.trim().toLowerCase()
            : typeof rawCat.visualType === "string"
              ? rawCat.visualType.trim().toLowerCase()
              : "",
        sortOrder:
          (cOv && cOv.sortOrder !== undefined && cOv.sortOrder !== null && Number.isFinite(Number(cOv.sortOrder)))
            ? Number(cOv.sortOrder)
            : rawCat.sortOrder,
        status: resolvedStatus.status,
        isActive: resolvedStatus.isActive,
        archived: resolvedStatus.archived,
        _isBaseCategory: Boolean(rawCat._isBaseCategory),
        _hasOverride: Boolean(cOv)
      };

      const qOv = hasQOv ? platform.getAdminQuestionOverride(cid) : null;
      const deletedMap = qOv && qOv.deleted && typeof qOv.deleted === "object" ? qOv.deleted : {};
      const editedMap = qOv && qOv.edited && typeof qOv.edited === "object" ? qOv.edited : {};
      const addedList = qOv && Array.isArray(qOv.added) ? qOv.added : [];
      const catPerQList = perQByTargetCat.get(cid) || [];

      const mergedQs = [];
      const baseQs = Array.isArray(rawCat.questions) ? rawCat.questions : [];

      baseQs.forEach((q, qIdx) => {
        if (!q || typeof q !== "object") return;
        const qid = String(q.id || `${cid}_q_${qIdx + 1}`).trim();
        if (!qid || globalSeenQIds.has(qid)) return;
        const sk = sanitizeKey(qid);
        const pqOv = perQMap.get(qid) || perQBySafeKey.get(sk) || null;
        if (pqOv) {
          if (pqOv.deleted === true) {
            globalSeenQIds.add(qid);
            return;
          }
          const targetCid = String(pqOv.categoryId || cid).trim();
          if (targetCid && targetCid !== cid && allKnownCatIds.has(targetCid)) return;
          globalSeenQIds.add(qid);
          mergedQs.push({
            hint: "",
            explanation: "",
            visualType: "normal",
            ...q,
            ...pqOv,
            id: qid,
            categoryId: cid,
            _isBaseQuestion: true,
            _hasOverride: true
          });
          return;
        }
        if (deletedMap[qid] || deletedMap[sk]) {
          globalSeenQIds.add(qid);
          return;
        }
        const ed = editedMap[qid] || editedMap[sk];
        globalSeenQIds.add(qid);
        mergedQs.push({
          hint: "",
          explanation: "",
          visualType: "normal",
          ...q,
          ...(ed && typeof ed === "object" ? ed : {}),
          id: qid,
          categoryId: cid,
          _isBaseQuestion: true,
          _hasOverride: Boolean(ed)
        });
      });

      addedList.forEach((aq, idx) => {
        if (!aq || typeof aq !== "object") return;
        const qid = String(aq.id || `ov_${cid}_${idx + 1}`).trim();
        const sk = sanitizeKey(qid);
        if (!qid || globalSeenQIds.has(qid) || deletedMap[qid] || deletedMap[sk]) return;
        const pqOv = perQMap.get(qid) || perQBySafeKey.get(sk) || null;
        if (pqOv && pqOv.deleted === true) {
          globalSeenQIds.add(qid);
          return;
        }
        globalSeenQIds.add(qid);
        mergedQs.push({
          hint: "",
          explanation: "",
          visualType: "normal",
          ...aq,
          ...(pqOv || {}),
          id: qid,
          categoryId: cid,
          _isBaseQuestion: false,
          _hasOverride: true
        });
      });

      catPerQList.forEach((pqOv) => {
        if (!pqOv || pqOv.deleted === true) return;
        const qid = String(pqOv.id || "").trim();
        if (!qid || globalSeenQIds.has(qid)) return;
        globalSeenQIds.add(qid);
        mergedQs.push({
          hint: "",
          explanation: "",
          visualType: "normal",
          ...pqOv,
          id: qid,
          categoryId: cid,
          _isBaseQuestion: baseItemIds.has(qid),
          _hasOverride: true
        });
      });

      cat.questions = mergedQs;
      cat._health = computeCategoryHealth(cat);
      return cat;
    });

    return {
      categories: mergedCats,
      baseCatIds,
      baseItemIds,
      sourceMeta: {
        rawOfficialCount: Array.isArray(rawOfficial) ? rawOfficial.length : 0,
        gameAllCount: Array.isArray(gameAllCats) ? gameAllCats.length : 0,
        firebaseCatOverridesCount: Object.keys(catOvMap).length,
        firebasePerQOverridesCount: perQMap.size
      }
    };
  }

  /* =========================================================
     2) محوّلات الألعاب الأخرى (تحدي الجمهور / برا السالفة / البرق / البطولة / من غير كلام / الصوت / المافيا)
     ========================================================= */
  function buildBaraSalfaCatalog() {
    const bank = window.SeenJeemBaraSalfaBank;
    const platform = window.AlMaidanPlatform;
    const hasCatOv = platform && typeof platform.getAdminCategoryOverride === "function";
    const hasQOv = platform && typeof platform.getAdminQuestionOverride === "function";
    const catOvMap =
      platform && typeof platform.getAdminCategoryOverridesMap === "function"
        ? platform.getAdminCategoryOverridesMap() || {}
        : {};

    const rawBase = bank && typeof bank.getRawOfficialCategories === "function" ? bank.getRawOfficialCategories() : [];
    const baseCatIds = new Set();
    const baseItemIds = new Set();
    const categories = [];
    const seenIds = new Set();

    const applyWordBucket = (cid, baseWords) => {
      const qOv = hasQOv ? platform.getAdminQuestionOverride(cid) : null;
      const delMap = qOv && qOv.deleted && typeof qOv.deleted === "object" ? qOv.deleted : {};
      const edMap = qOv && qOv.edited && typeof qOv.edited === "object" ? qOv.edited : {};
      const addedList = qOv && Array.isArray(qOv.added) ? qOv.added : [];
      const items = [];
      const seenNorm = new Set();

      (Array.isArray(baseWords) ? baseWords : []).forEach((w, idx) => {
        const wid = `${cid}_w_${idx}`;
        baseItemIds.add(wid);
        if (delMap[wid] || delMap[w] || delMap[sanitizeKey(w)]) return;
        const ed = edMap[wid] || edMap[w] || edMap[sanitizeKey(w)];
        const finalWord = ed && typeof ed === "object" && ed.word ? String(ed.word).trim() : String(w || "").trim();
        if (!finalWord) return;
        const nk = normalizeArabic(finalWord);
        if (nk && seenNorm.has(nk)) return;
        if (nk) seenNorm.add(nk);
        items.push({
          id: wid,
          categoryId: cid,
          word: finalWord,
          question: finalWord,
          answer: finalWord,
          _isBaseQuestion: true,
          _hasOverride: Boolean(ed)
        });
      });

      addedList.forEach((entry, idx) => {
        const wordText =
          typeof entry === "string"
            ? entry.trim()
            : entry && typeof entry === "object"
              ? String(entry.word || entry.text || entry.answer || "").trim()
              : "";
        if (!wordText) return;
        const wid = (entry && typeof entry === "object" && entry.id) ? String(entry.id).trim() : `${cid}_add_${idx + 1}`;
        if (delMap[wid] || delMap[wordText] || delMap[sanitizeKey(wordText)]) return;
        const nk = normalizeArabic(wordText);
        if (nk && seenNorm.has(nk)) return;
        if (nk) seenNorm.add(nk);
        items.push({
          id: wid,
          categoryId: cid,
          word: wordText,
          question: wordText,
          answer: wordText,
          _isBaseQuestion: false,
          _hasOverride: true
        });
      });
      return items;
    };

    rawBase.forEach((raw) => {
      if (!raw || !raw.id) return;
      const cid = String(raw.id).trim();
      seenIds.add(cid);
      baseCatIds.add(cid);
      const cOv = hasCatOv ? platform.getAdminCategoryOverride(cid) : null;
      const items = applyWordBucket(cid, raw.words || []);
      categories.push({
        id: cid,
        name: (cOv && cOv.name) || raw.name || cid,
        icon: (cOv && cOv.icon) || raw.icon || "🕵️",
        color: (cOv && cOv.color) || raw.color || "#a855f7",
        description: (cOv && cOv.description) || raw.description || `فئة كلمات «برا السالفة» (${items.length} كلمة)`,
        coverPhoto: (cOv && cOv.coverPhoto) || raw.coverPhoto || DEFAULT_COVER,
        group: "bara_salfa",
        isActive: cOv ? cOv.isActive !== false : true,
        archived: cOv ? cOv.archived === true : false,
        _isBaseCategory: true,
        _itemType: "bara-word",
        words: items.map((i) => i.word),
        questions: items
      });
    });

    // فئات جديدة مضافة من الاستوديو في Firebase
    Object.keys(catOvMap).forEach((k) => {
      const ov = catOvMap[k];
      if (!ov || typeof ov !== "object") return;
      const gm = String(ov.gameMode || "").trim().toLowerCase();
      if (gm !== "bara_salfa" && gm !== "out-of-loop") return;
      const cid = String(ov.categoryId || k).trim();
      if (!cid || seenIds.has(cid) || cid === "bs_undercover_pairs") return;
      seenIds.add(cid);
      const items = applyWordBucket(cid, []);
      categories.push({
        id: cid,
        name: String(ov.name || cid).trim(),
        icon: String(ov.icon || "🕵️").trim(),
        color: String(ov.color || "#a855f7").trim(),
        description: String(ov.description || "").trim(),
        coverPhoto: String(ov.coverPhoto || DEFAULT_COVER).trim(),
        group: "bara_salfa",
        isActive: ov.isActive !== false,
        archived: ov.archived === true,
        _isBaseCategory: false,
        _itemType: "bara-word",
        words: items.map((i) => i.word),
        questions: items
      });
    });

    // فئة أزواج الكلمة المزدوجة (Undercover Pairs)
    const rawPairs = bank && Array.isArray(bank.UNDERCOVER_PAIRS) ? bank.UNDERCOVER_PAIRS : [];
    const ucOv = hasQOv ? platform.getAdminQuestionOverride("bs_undercover_pairs") : null;
    const ucDel = ucOv && ucOv.deleted && typeof ucOv.deleted === "object" ? ucOv.deleted : {};
    const ucEd = ucOv && ucOv.edited && typeof ucOv.edited === "object" ? ucOv.edited : {};
    const ucAdd = ucOv && Array.isArray(ucOv.added) ? ucOv.added : [];
    const ucItems = [];
    const seenUc = new Set();

    rawPairs.forEach((p) => {
      if (!p || !p.id) return;
      baseItemIds.add(p.id);
      if (ucDel[p.id] || ucDel[sanitizeKey(p.id)]) return;
      const ed = ucEd[p.id] || ucEd[sanitizeKey(p.id)];
      const m = ed && typeof ed === "object" ? { ...p, ...ed, id: p.id } : p;
      seenUc.add(m.id);
      ucItems.push({
        id: m.id,
        categoryId: "bs_undercover_pairs",
        pairCategoryId: m.categoryId || "bs_food",
        wordA: String(m.wordA || "").trim(),
        wordB: String(m.wordB || "").trim(),
        question: `${m.wordA} ↔ ${m.wordB}`,
        answer: m.wordB,
        _isBaseQuestion: true,
        _hasOverride: Boolean(ed)
      });
    });

    ucAdd.forEach((p, idx) => {
      if (!p || typeof p !== "object") return;
      const pid = String(p.id || `uc_add_${idx + 1}`).trim();
      if (!pid || seenUc.has(pid) || ucDel[pid]) return;
      const wA = String(p.wordA || "").trim();
      const wB = String(p.wordB || "").trim();
      if (!wA || !wB) return;
      seenUc.add(pid);
      ucItems.push({
        id: pid,
        categoryId: "bs_undercover_pairs",
        pairCategoryId: p.pairCategoryId || p.categoryId || "bs_food",
        wordA: wA,
        wordB: wB,
        question: `${wA} ↔ ${wB}`,
        answer: wB,
        _isBaseQuestion: false,
        _hasOverride: true
      });
    });

    baseCatIds.add("bs_undercover_pairs");
    categories.push({
      id: "bs_undercover_pairs",
      name: "أزواج الكلمة المزدوجة (Undercover)",
      icon: "🎭",
      color: "#ec4899",
      description: "أزواج الكلمات المتقاربة لطور المتخفّي (كلمة الأغلبية ↔ كلمة المتخفّي).",
      coverPhoto: DEFAULT_COVER,
      group: "bara_salfa",
      isActive: true,
      archived: false,
      _isBaseCategory: true,
      _itemType: "bara-pair",
      questions: ucItems
    });

    return { categories, baseCatIds, baseItemIds };
  }

  function buildFamilyFeudCatalog() {
    const bank = window.SeenJeemFamilyFeudBank;
    const platform = window.AlMaidanPlatform;
    const hasCatOv = platform && typeof platform.getAdminCategoryOverride === "function";
    const hasQOv = platform && typeof platform.getAdminQuestionOverride === "function";
    const catOvMap =
      platform && typeof platform.getAdminCategoryOverridesMap === "function"
        ? platform.getAdminCategoryOverridesMap() || {}
        : {};

    const rawPacks =
      bank && typeof bank.getRawOfficialPacks === "function"
        ? bank.getRawOfficialPacks()
        : bank && Array.isArray(bank.FEUD_PACKS)
          ? bank.FEUD_PACKS.filter((p) => p && p.id !== "all")
          : [];

    const baseCatIds = new Set();
    const baseItemIds = new Set();
    const categories = [];
    const seenIds = new Set();

    const mergePackQuestions = (pid, baseQs) => {
      const qOv = hasQOv ? platform.getAdminQuestionOverride(pid) : null;
      const delMap = qOv && qOv.deleted && typeof qOv.deleted === "object" ? qOv.deleted : {};
      const edMap = qOv && qOv.edited && typeof qOv.edited === "object" ? qOv.edited : {};
      const addedList = qOv && Array.isArray(qOv.added) ? qOv.added : [];
      const out = [];
      const seenQ = new Set();

      (Array.isArray(baseQs) ? baseQs : []).forEach((q, idx) => {
        if (!q || typeof q !== "object") return;
        const qid = String(q.id || `ff_${pid}_${idx + 1}`).trim();
        baseItemIds.add(qid);
        const sk = sanitizeKey(qid);
        if (delMap[qid] || delMap[sk] || seenQ.has(qid)) return;
        const ed = edMap[qid] || edMap[sk];
        const m = ed && typeof ed === "object" ? { ...q, ...ed, id: qid } : q;
        seenQ.add(qid);
        out.push({
          id: qid,
          categoryId: pid,
          pack: pid,
          question: String(m.question || "").trim(),
          answers: Array.isArray(m.answers)
            ? m.answers.map((a) => ({
                text: String((a && a.text) || "").trim(),
                points: Math.max(0, Math.round(Number(a && a.points) || 0)),
                aliases: Array.isArray(a && a.aliases) ? a.aliases.map((x) => String(x || "").trim()).filter(Boolean) : []
              })).filter((a) => a.text)
            : [],
          _isBaseQuestion: true,
          _hasOverride: Boolean(ed)
        });
      });

      addedList.forEach((aq, idx) => {
        if (!aq || typeof aq !== "object") return;
        const qid = String(aq.id || `ov_ff_${pid}_${idx + 1}`).trim();
        const sk = sanitizeKey(qid);
        if (delMap[qid] || delMap[sk] || seenQ.has(qid)) return;
        seenQ.add(qid);
        out.push({
          id: qid,
          categoryId: pid,
          pack: pid,
          question: String(aq.question || "").trim(),
          answers: Array.isArray(aq.answers)
            ? aq.answers.map((a) => ({
                text: String((a && a.text) || "").trim(),
                points: Math.max(0, Math.round(Number(a && a.points) || 0)),
                aliases: Array.isArray(a && a.aliases) ? a.aliases.map((x) => String(x || "").trim()).filter(Boolean) : []
              })).filter((a) => a.text)
            : [],
          _isBaseQuestion: false,
          _hasOverride: true
        });
      });
      return out;
    };

    rawPacks.forEach((p) => {
      if (!p || !p.id || p.id === "all") return;
      const pid = String(p.id).trim();
      seenIds.add(pid);
      baseCatIds.add(pid);
      const cOv = hasCatOv ? platform.getAdminCategoryOverride(pid) : null;
      const baseQs =
        bank && typeof bank.getRawOfficialQuestionsByPack === "function"
          ? bank.getRawOfficialQuestionsByPack(pid)
          : [];
      const mergedQs = mergePackQuestions(pid, baseQs);
      categories.push({
        id: pid,
        name: (cOv && cOv.name) || p.label || p.name || pid,
        icon: (cOv && cOv.icon) || p.icon || "👨‍👩‍👧‍👦",
        color: (cOv && cOv.color) || p.color || "#f59e0b",
        description: (cOv && cOv.description) || p.description || "",
        coverPhoto: (cOv && cOv.coverPhoto) || p.coverPhoto || DEFAULT_COVER,
        group: "family_feud",
        isActive: cOv ? cOv.isActive !== false : true,
        archived: cOv ? cOv.archived === true : false,
        _isBaseCategory: true,
        _itemType: "feud-question",
        questions: mergedQs
      });
    });

    // حزم جديدة مضافة من الاستوديو الشامل في Firebase
    Object.keys(catOvMap).forEach((k) => {
      const ov = catOvMap[k];
      if (!ov || typeof ov !== "object") return;
      const gm = String(ov.gameMode || "").trim().toLowerCase();
      if (gm !== "family_feud" && gm !== "audience-challenge") return;
      const pid = String(ov.categoryId || k).trim();
      if (!pid || pid === "all" || seenIds.has(pid) || pid === "ff_fast_money") return;
      seenIds.add(pid);
      const mergedQs = mergePackQuestions(pid, []);
      categories.push({
        id: pid,
        name: String(ov.name || pid).trim(),
        icon: String(ov.icon || "👨‍👩‍👧‍👦").trim(),
        color: String(ov.color || "#f59e0b").trim(),
        description: String(ov.description || "").trim(),
        coverPhoto: String(ov.coverPhoto || DEFAULT_COVER).trim(),
        group: "family_feud",
        isActive: ov.isActive !== false,
        archived: ov.archived === true,
        _isBaseCategory: false,
        _itemType: "feud-question",
        questions: mergedQs
      });
    });

    // حزمة الجولة السريعة النهائية (Fast Money)
    const fmRaw = bank && Array.isArray(bank.FAST_MONEY_QUESTIONS) ? bank.FAST_MONEY_QUESTIONS : [];
    const fmMerged = mergePackQuestions("ff_fast_money", fmRaw);
    baseCatIds.add("ff_fast_money");
    categories.push({
      id: "ff_fast_money",
      name: "الجولة السريعة النهائية (Fast Money)",
      icon: "⚡",
      color: "#eab308",
      description: "أسئلة الجولة النهائية السريعة لجمع 200 نقطة.",
      coverPhoto: DEFAULT_COVER,
      group: "family_feud",
      isActive: true,
      archived: false,
      _isBaseCategory: true,
      _itemType: "feud-question",
      questions: fmMerged
    });

    return { categories, baseCatIds, baseItemIds };
  }

  function buildMafiaCatalog() {
    const engine = window.SeenJeemMafiaEngine;
    const roles = engine && typeof engine.getResolvedRoles === "function"
      ? engine.getResolvedRoles()
      : engine && engine.ROLE_META
        ? Object.values(engine.ROLE_META)
        : [];
    const scenarios = engine && typeof engine.getResolvedScenarios === "function"
      ? engine.getResolvedScenarios()
      : engine && Array.isArray(engine.DEFAULT_SCENARIOS)
        ? engine.DEFAULT_SCENARIOS
        : [];

    const baseRoleIds = engine && engine.ROLE_META ? Object.keys(engine.ROLE_META) : [];
    const baseScIds = engine && Array.isArray(engine.DEFAULT_SCENARIOS) ? engine.DEFAULT_SCENARIOS.map((s) => s.id) : [];

    const baseCatIds = new Set(["mafia_roles", "mafia_scenarios"]);
    const baseItemIds = new Set([...baseRoleIds, ...baseScIds]);

    const roleItems = roles.map((r) => ({
      id: r.id,
      categoryId: "mafia_roles",
      label: r.label,
      icon: r.icon || "🎭",
      team: r.team || "citizens",
      description: r.description || "",
      question: `${r.icon || "🎭"} ${r.label}`,
      answer:
        r.team === "mafia"
          ? "فريق المافيا"
          : r.team === "jester"
            ? "فريق مستقل (المهرج)"
            : r.team === "neutral"
              ? "فريق مستقل (محايد)"
              : "فريق المواطنين",
      _isBaseQuestion: baseRoleIds.includes(r.id)
    }));

    const scenarioItems = scenarios.map((s) => ({
      id: s.id,
      categoryId: "mafia_scenarios",
      phase: s.phase || "night",
      title: s.title || s.id,
      text: s.text || "",
      question: s.title || s.id,
      answer: s.text || "",
      _isBaseQuestion: baseScIds.includes(s.id)
    }));

    return {
      categories: [
        {
          id: "mafia_roles",
          name: "أدوار لعبة المافيا",
          icon: "🕵️‍♂️",
          color: "#ef4444",
          description: "تعريف الأدوار السرية (المافيا، الطبيب، المحقق، المهرج، الحارس، العمدة، المواطن) وأوصافها.",
          coverPhoto: DEFAULT_COVER,
          group: "mafia",
          isActive: true,
          archived: false,
          _isBaseCategory: true,
          _itemType: "mafia-role",
          questions: roleItems
        },
        {
          id: "mafia_scenarios",
          name: "سيناريوهات الراوي الآلي",
          icon: "🎙️",
          color: "#8b5cf6",
          description: "قصص ورسائل الليل والفجر والنقاش النهاري التي يعرضها الراوي الآلي.",
          coverPhoto: DEFAULT_COVER,
          group: "mafia",
          isActive: true,
          archived: false,
          _isBaseCategory: true,
          _itemType: "mafia-scenario",
          questions: scenarioItems
        }
      ],
      baseCatIds,
      baseItemIds
    };
  }

  function isBlitzEligibleQuestion(cat, q) {
    if (!cat || !q || typeof q !== "object") return false;
    if (String(cat.id || "").toLowerCase().startsWith("mgk-") || cat.group === "charades" || cat.group === "visual") return false;
    const vt = String(q.visualType || "normal").trim().toLowerCase();
    if (vt && vt !== "normal") return false;
    if (q.questionImage || q.audioUrl || (Array.isArray(q.images) && q.images.length > 0) || Number(q.differencesCount) > 0) return false;
    return Boolean(String(q.question || "").trim() && String(q.answer || "").trim());
  }

  function isTournamentEligibleQuestion(cat, q) {
    if (!cat || !q || typeof q !== "object") return false;
    const cid = String(cat.id || "").toLowerCase();
    if (cid.startsWith("mgk-") || cat.group === "charades" || cid.includes("diff")) return false;
    const vt = String(q.visualType || "normal").trim().toLowerCase();
    if (["differences", "spot-diff", "audio"].includes(vt) || vt.startsWith("mgk-")) return false;
    const ans = String(q.answer || "").trim();
    return Boolean(String(q.question || "").trim() && ans && ans.length <= 90);
  }

  function loadGameCatalog(gameId) {
    const game = STUDIO_GAME_MAP.get(gameId) || STUDIO_GAMES[0];
    if (game.id === "out-of-loop") {
      const built = buildBaraSalfaCatalog();
      return finalizeGameCatalog(game, built);
    }
    if (game.id === "audience-challenge") {
      const built = buildFamilyFeudCatalog();
      return finalizeGameCatalog(game, built);
    }
    if (game.id === "mafia") {
      const built = buildMafiaCatalog();
      return finalizeGameCatalog(game, built);
    }

    const full = buildSeenJeemCatalog();
    if (game.id === "seen-jeem") {
      return finalizeGameCatalog(game, full);
    }

    if (game.id === "charades") {
      const filtered = full.categories.filter(
        (c) => String(c.id || "").toLowerCase().startsWith("mgk-") || c.group === "charades" || c.gameMode === "charades"
      );
      return finalizeGameCatalog(game, { ...full, categories: filtered });
    }

    if (game.id === "audio-challenge") {
      const audioCats = [];
      full.categories.forEach((c) => {
        const cid = String(c.id || "").trim().toLowerCase();
        const cMode = String(c.gameMode || "").trim().toLowerCase();
        const cGroup = String(c.group || c.groupId || "").trim().toLowerCase();
        const isDedicatedAudioCat =
          cMode === "audio_challenge" ||
          cMode === "audio-challenge" ||
          cGroup === "audio_challenge" ||
          cGroup === "audio-challenge" ||
          String(c.visualType || "").toLowerCase() === "audio" ||
          cid.startsWith("aud-") ||
          cid.startsWith("audio-");
        const audioQs = isDedicatedAudioCat
          ? (c.questions || []).filter((q) => q && typeof q === "object" && q.disabled !== true && (String(q.question || "").trim() || String(q.answer || "").trim() || Boolean(q.audioUrl)))
          : (c.questions || []).filter((q) => q && (String(q.visualType || "").toLowerCase() === "audio" || Boolean(q.audioUrl)));
        if (audioQs.length > 0 || isDedicatedAudioCat) {
          audioCats.push({ ...c, questions: audioQs, _health: computeCategoryHealth({ ...c, questions: audioQs }) });
        }
      });
      return finalizeGameCatalog(game, { ...full, categories: audioCats });
    }

    if (game.id === "lightning") {
      const blitzCats = [];
      full.categories.forEach((c) => {
        if (String(c.id || "").toLowerCase().startsWith("mgk-") || c.group === "charades" || c.group === "visual") return;
        const qs = (c.questions || []).filter((q) => isBlitzEligibleQuestion(c, q));
        if (qs.length > 0 || c.gameMode === "blitz" || c.gameMode === "lightning") {
          blitzCats.push({ ...c, questions: qs, _health: computeCategoryHealth({ ...c, questions: qs }) });
        }
      });
      return finalizeGameCatalog(game, { ...full, categories: blitzCats });
    }

    if (game.id === "tournament") {
      const tourneyCats = [];
      full.categories.forEach((c) => {
        if (String(c.id || "").toLowerCase().startsWith("mgk-") || c.group === "charades") return;
        const qs = (c.questions || []).filter((q) => isTournamentEligibleQuestion(c, q));
        if (qs.length > 0 || c.gameMode === "tournament" || c.gameMode === "quiz_race") {
          tourneyCats.push({ ...c, questions: qs, _health: computeCategoryHealth({ ...c, questions: qs }) });
        }
      });
      return finalizeGameCatalog(game, { ...full, categories: tourneyCats });
    }

    return finalizeGameCatalog(game, full);
  }

  function finalizeGameCatalog(game, built) {
    const cats = (Array.isArray(built.categories) ? built.categories : []).map((c) => {
      if (!c || typeof c !== "object") return c;
      if (c.paths && c.paths.dataFile) return c;
      return { ...c, paths: buildStandardCategoryPaths(game.id, c.id) };
    });
    const totalItems = cats.reduce((s, c) => s + (Array.isArray(c.questions) ? c.questions.length : 0), 0);
    return {
      game,
      categories: cats,
      baseCatIds: built.baseCatIds || new Set(),
      baseItemIds: built.baseItemIds || new Set(),
      sourceMeta: built.sourceMeta || null,
      totalCategories: cats.length,
      totalItems
    };
  }

  function loadAllGamesSummary() {
    return STUDIO_GAMES.map((game) => {
      const data = loadGameCatalog(game.id);
      return {
        ...game,
        totalCategories: data.totalCategories,
        totalItems: data.totalItems
      };
    });
  }

  /* =========================================================
     3) بناء ملفات التصدير النظيفة (لكل لعبة + النسخة الشاملة الكاملة)
     ========================================================= */
  function serializeStandardQuestion(q) {
    const outQ = {
      id: q.id,
      points: Number(q.points) || 200,
      question: q.question || "",
      answer: q.answer || ""
    };
    if (q.visualType && q.visualType !== "normal") outQ.visualType = q.visualType;
    if (q.hint) outQ.hint = q.hint;
    if (q.explanation) outQ.explanation = q.explanation;
    if (Array.isArray(q.clues) && q.clues.length > 0) outQ.clues = q.clues.slice();
    if (q.cluePenalty && Number(q.cluePenalty) > 0) outQ.cluePenalty = Number(q.cluePenalty);
    if (Array.isArray(q.options) && q.options.length > 0) outQ.options = q.options.slice();
    if (q.disabled === true) outQ.disabled = true;
    if (q.questionImage) outQ.questionImage = q.questionImage;
    if (q.answerImage) outQ.answerImage = q.answerImage;
    if (Array.isArray(q.images) && q.images.length > 0) outQ.images = q.images.slice();
    if (q.blurLevel !== undefined && q.blurLevel !== null) outQ.blurLevel = Number(q.blurLevel);
    if (q.zoomLevel !== undefined && q.zoomLevel !== null) outQ.zoomLevel = Number(q.zoomLevel);
    if (q.zoomOrigin) outQ.zoomOrigin = q.zoomOrigin;
    if (q.memorySeconds !== undefined && q.memorySeconds !== null) outQ.memorySeconds = Number(q.memorySeconds);
    if (q.differencesCount !== undefined && q.differencesCount !== null) outQ.differencesCount = Number(q.differencesCount);
    if (q.showPlus === true) outQ.showPlus = true;
    if (q.videoType) outQ.videoType = q.videoType;
    if (q.videoUrl) outQ.videoUrl = q.videoUrl;
    if (q.videoId) outQ.videoId = q.videoId;
    if (q.videoMode) outQ.videoMode = q.videoMode;
    if (q.startTime !== undefined && q.startTime !== null) outQ.startTime = Number(q.startTime);
    if (q.questionEndTime !== undefined && q.questionEndTime !== null) outQ.questionEndTime = Number(q.questionEndTime);
    if (q.stopBeforeAnswer !== undefined && q.stopBeforeAnswer !== null) outQ.stopBeforeAnswer = Number(q.stopBeforeAnswer);
    if (q.endTime !== undefined && q.endTime !== null) outQ.endTime = Number(q.endTime);
    if (q.answerEndTime !== undefined && q.answerEndTime !== null) outQ.answerEndTime = Number(q.answerEndTime);
    if (q.revealEndTime !== undefined && q.revealEndTime !== null) outQ.revealEndTime = Number(q.revealEndTime);
    if (q.audioUrl) outQ.audioUrl = q.audioUrl;
    if (q.audioStart !== undefined && q.audioStart !== null) outQ.audioStart = Number(q.audioStart);
    if (q.audioEnd !== undefined && q.audioEnd !== null) outQ.audioEnd = Number(q.audioEnd);
    return outQ;
  }

  function serializeCategoryForExport(game, cat) {
    const rawStatus = typeof cat.status === "string" ? cat.status.trim().toLowerCase() : "";
    const isArchived = cat.archived === true || rawStatus === "archived";
    const isActive = isArchived ? false : cat.isActive !== false && rawStatus !== "draft";
    const status = isArchived ? "archived" : isActive ? "published" : "draft";

    const outCat = {
      id: cat.id,
      name: cat.name,
      icon: cat.icon || game.icon || "🎯",
      color: cat.color || game.color || "#06b6d4",
      description: cat.description || ""
    };
    if (game.usesGroups) {
      const grp = cat.group || cat.groupId || FALLBACK_GROUP_ID;
      outCat.group = grp;
      outCat.groupId = grp;
    }
    if (cat.coverPhoto) {
      outCat.coverPhoto = cat.coverPhoto;
      outCat.image = cat.coverPhoto;
    }
    if (cat.visualType) outCat.visualType = cat.visualType;
    if (cat.sortOrder !== undefined && Number.isFinite(Number(cat.sortOrder))) outCat.sortOrder = Number(cat.sortOrder);
    outCat.status = status;
    outCat.isActive = isActive;
    outCat.archived = isArchived;

    if (game.id === "out-of-loop") {
      if (cat.id === "bs_undercover_pairs") {
        outCat.pairs = (cat.questions || []).map((p) => ({
          id: p.id,
          categoryId: p.pairCategoryId || "bs_food",
          wordA: p.wordA,
          wordB: p.wordB
        }));
      } else {
        outCat.words = (cat.questions || []).map((w) => w.word || w.answer || "").filter(Boolean);
      }
    } else if (game.id === "audience-challenge") {
      outCat.questions = (cat.questions || []).map((q) => ({
        id: q.id,
        pack: cat.id,
        question: q.question,
        answers: (q.answers || []).map((a) => ({
          text: a.text,
          points: Number(a.points) || 0,
          ...(Array.isArray(a.aliases) && a.aliases.length > 0 ? { aliases: a.aliases.slice() } : {})
        }))
      }));
    } else if (game.id === "mafia") {
      if (cat.id === "mafia_roles") {
        outCat.roles = (cat.questions || []).map((r) => ({
          id: r.id,
          label: r.label,
          icon: r.icon,
          team: r.team,
          description: r.description
        }));
      } else {
        outCat.scenarios = (cat.questions || []).map((s) => ({
          id: s.id,
          phase: s.phase,
          title: s.title,
          text: s.text
        }));
      }
    } else {
      outCat.questions = (cat.questions || []).map(serializeStandardQuestion);
    }
    return outCat;
  }

  function buildSingleCategoryExportPayload(gameId, categoryId) {
    const data = loadGameCatalog(gameId);
    const game = data.game;
    const targetId = String(categoryId || "").trim();
    const cat = data.categories.find((c) => c && c.id === targetId);
    if (!cat) {
      throw new Error(`تعذّر العثور على الفئة المطلوبة (${targetId}) للتصدير.`);
    }
    const serialized = serializeCategoryForExport(game, cat);
    const paths = cat.paths && cat.paths.dataFile ? cat.paths : buildStandardCategoryPaths(game.id, cat.id);
    if (!serialized.paths) {
      serialized.paths = paths;
    }
    return serialized;
  }

  function buildGameExportPayload(gameId, { onlyCategoryId = "" } = {}) {
    const data = loadGameCatalog(gameId);
    const game = data.game;
    const filteredCats = data.categories.filter((c) => {
      if (onlyCategoryId) return c.id === onlyCategoryId;
      return !c.archived;
    });

    const cleanCategories = filteredCats.map((cat) => serializeCategoryForExport(game, cat));

    const itemsCount = cleanCategories.reduce((sum, c) => {
      const arr = c.questions || c.words || c.pairs || c.roles || c.scenarios || [];
      return sum + arr.length;
    }, 0);

    return {
      schemaVersion: 3,
      gameId: game.id,
      gameName: game.name,
      exportedAt: new Date().toISOString(),
      exportedBy: "Taaleelah Master Content Studio",
      categoriesCount: cleanCategories.length,
      questionsCount: itemsCount,
      categories: cleanCategories
    };
  }

  function buildMasterBackupPayload() {
    const gamesPayload = {};
    let totalCategories = 0;
    let totalItems = 0;
    STUDIO_GAMES.forEach((g) => {
      const p = buildGameExportPayload(g.id);
      gamesPayload[g.id] = p;
      totalCategories += p.categoriesCount;
      totalItems += p.questionsCount;
    });
    return {
      schemaVersion: 3,
      kind: "taaleelah-master-backup",
      exportedAt: new Date().toISOString(),
      exportedBy: "Taaleelah Master Content Studio",
      gamesCount: STUDIO_GAMES.length,
      totals: {
        seenJeemCategories: gamesPayload["seen-jeem"] ? gamesPayload["seen-jeem"].categoriesCount : 0,
        seenJeemQuestions: gamesPayload["seen-jeem"] ? gamesPayload["seen-jeem"].questionsCount : 0,
        allModesCategoriesSum: totalCategories,
        allModesItemsSum: totalItems
      },
      games: gamesPayload
    };
  }

  /* =========================================================
     4) محرك «رفع وتحديث ملف أسئلة» بالدمج الذكي (Smart Upsert & Merge)
     ========================================================= */
  function parseUploadedBankText(rawText, gameId, selectedCat = null) {
    const raw = String(rawText || "").trim();
    if (!raw) throw new Error("يرجى اختيار ملف (.json / .js) أو لصق محتوى JSON أولاً.");

    let parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch (jsonErr) {
      // محاولة استخراج JSON من ملف .js (مثل window.SEEN_JEEM_DATA = {...};)
      const firstBrace = raw.indexOf("{");
      const lastBrace = raw.lastIndexOf("}");
      const firstBracket = raw.indexOf("[");
      const lastBracket = raw.lastIndexOf("]");
      let extracted = "";
      if (firstBrace >= 0 && lastBrace > firstBrace && (firstBracket < 0 || firstBrace < firstBracket)) {
        extracted = raw.slice(firstBrace, lastBrace + 1);
      } else if (firstBracket >= 0 && lastBracket > firstBracket) {
        extracted = raw.slice(firstBracket, lastBracket + 1);
      }
      if (extracted) {
        try {
          parsed = JSON.parse(extracted);
        } catch (_e2) {
          // fallback عبر Function في سياق معزول للملفات البرمجية المحلية (.js)
          try {
            const sandboxWin = { SEEN_JEEM_CROWD_PACKS: [] };
            const fn = new Function("window", `${raw}\nreturn window;`);
            const resWin = fn(sandboxWin);
            if (resWin && resWin.SEEN_JEEM_DATA && Array.isArray(resWin.SEEN_JEEM_DATA.categories)) {
              parsed = resWin.SEEN_JEEM_DATA;
            } else if (resWin && Array.isArray(resWin.SEEN_JEEM_EXTRA_CATEGORIES)) {
              parsed = { categories: resWin.SEEN_JEEM_EXTRA_CATEGORIES };
            } else if (resWin && Array.isArray(resWin.SEEN_JEEM_CROWD_PACKS) && resWin.SEEN_JEEM_CROWD_PACKS.length > 0) {
              parsed = {
                categories: resWin.SEEN_JEEM_CROWD_PACKS.map((entry) => ({
                  ...(entry.pack || {}),
                  questions: entry.questions || []
                }))
              };
            }
          } catch (_e3) {
            throw new Error(`خطأ في قراءة بنية JSON/JS: ${jsonErr.message}`);
          }
        }
      } else {
        throw new Error(`خطأ في بنية JSON: ${jsonErr.message}`);
      }
    }

    if (!parsed) throw new Error("تعذّر استخراج بيانات صالحة من الملف.");

    // دعم ملف النسخة الشاملة الكاملة (taaleelah-master-backup.json) باستخراج اللعبة الحالية تلقائياً
    if (parsed && parsed.kind === "taaleelah-master-backup" && parsed.games && typeof parsed.games === "object") {
      if (parsed.games[gameId] && Array.isArray(parsed.games[gameId].categories)) {
        parsed = parsed.games[gameId];
      } else {
        throw new Error(`ملف النسخة الشاملة لا يحتوي على قسم للعبة (${gameId}).`);
      }
    }

    if (Array.isArray(parsed)) {
      // قد يكون مصفوفة فئات [{id, name, questions/words}] أو مصفوفة أسئلة/عناصر
      const looksLikeCategories = parsed.length > 0 && parsed.every((x) => x && typeof x === "object" && (Array.isArray(x.questions) || Array.isArray(x.words) || Array.isArray(x.pairs) || Array.isArray(x.roles) || Array.isArray(x.scenarios)));
      if (looksLikeCategories) return parsed;
      if (!selectedCat) {
        throw new Error("المصفوفة تحتوي على عناصر فقط بدون معرّف فئة — يرجى فتح فئة مستهدفة أو لفّها داخل { id, name, questions: [...] }.");
      }
      return [{ id: selectedCat.id, name: selectedCat.name, questions: parsed, words: parsed }];
    }

    if (parsed && Array.isArray(parsed.categories)) return parsed.categories;
    if (parsed && typeof parsed === "object" && (Array.isArray(parsed.questions) || Array.isArray(parsed.words) || Array.isArray(parsed.pairs) || Array.isArray(parsed.roles) || Array.isArray(parsed.scenarios))) {
      return [parsed];
    }

    throw new Error("صيغة غير مدعومة. الصيغ المدعومة: { categories: [...] } أو فئة واحدة { id, name, questions/words: [...] } أو مصفوفة عناصر.");
  }

  function standardItemSignature(q, cid) {
    const utils = window.AlMaidanPlatformUtils;
    if (utils && typeof utils.canonicalQuestionDiffSignature === "function") {
      return utils.canonicalQuestionDiffSignature(q, cid);
    }
    return JSON.stringify({
      categoryId: cid,
      points: Number(q.points) || 200,
      visualType: String(q.visualType || "normal").toLowerCase(),
      question: String(q.question || "").trim(),
      answer: String(q.answer || "").trim(),
      hint: String(q.hint || "").trim(),
      explanation: String(q.explanation || "").trim(),
      clues: Array.isArray(q.clues) ? q.clues : [],
      cluePenalty: Number(q.cluePenalty) || null,
      questionImage: String(q.questionImage || "").trim(),
      answerImage: String(q.answerImage || "").trim(),
      images: Array.isArray(q.images) ? q.images : [],
      videoId: String(q.videoId || "").trim(),
      audioUrl: String(q.audioUrl || "").trim(),
      options: Array.isArray(q.options) ? q.options : [],
      disabled: q.disabled === true
    });
  }

  function feudItemSignature(q) {
    return JSON.stringify({
      question: String(q.question || "").trim(),
      answers: (Array.isArray(q.answers) ? q.answers : []).map((a) => ({
        text: String(a.text || "").trim(),
        points: Math.round(Number(a.points) || 0),
        aliases: Array.isArray(a.aliases) ? a.aliases.map((x) => String(x || "").trim()).filter(Boolean) : []
      }))
    });
  }

  function categoryMetaDiffers(inCat, curCat, usesGroups) {
    const checks = [
      ["name", String(inCat.name || "").trim(), String(curCat.name || "").trim()],
      ["icon", String(inCat.icon || "").trim(), String(curCat.icon || "").trim()],
      ["color", String(inCat.color || "").trim().toLowerCase(), String(curCat.color || "").trim().toLowerCase()],
      ["description", String(inCat.description || "").trim(), String(curCat.description || "").trim()],
      ["coverPhoto", String(inCat.coverPhoto || "").trim(), String(curCat.coverPhoto || "").trim()]
    ];
    if (usesGroups && inCat.group) {
      checks.push(["group", normalizeKnownGroupId(inCat.group) || inCat.group, curCat.group]);
    }
    if (inCat.visualType && String(inCat.visualType).trim()) {
      checks.push(["visualType", String(inCat.visualType).trim().toLowerCase(), String(curCat.visualType || "").trim().toLowerCase()]);
    }
    if (inCat.isActive !== undefined) {
      checks.push(["isActive", Boolean(inCat.isActive), Boolean(curCat.isActive)]);
    }
    if (inCat.archived !== undefined) {
      checks.push(["archived", Boolean(inCat.archived), Boolean(curCat.archived)]);
    }
    return checks.some(([, incoming, existing]) => incoming !== "" && incoming !== existing);
  }

  function analyzeGameSmartImport(gameId, rawText, { selectedCat = null, lockToSelectedCat = false } = {}) {
    const current = loadGameCatalog(gameId);
    const game = current.game;
    let incomingCategories = parseUploadedBankText(rawText, game.id, selectedCat);

    // وضع الاستيراد المقفل لفئة واحدة محددة («رفع ملف أسئلة لهذه الفئة»):
    // يحصر الدمج داخل الفئة المستهدفة فقط دون المساس بأي فئة أخرى في المنصة
    if (lockToSelectedCat && selectedCat && selectedCat.id) {
      if (incomingCategories.length > 1) {
        const matched = incomingCategories.find(
          (c) => c && String(c.id || "").trim().toLowerCase() === String(selectedCat.id).trim().toLowerCase()
        );
        if (matched) {
          incomingCategories = [matched];
        } else {
          throw new Error(
            `الملف المرفوع يحتوي على ${incomingCategories.length} فئات ولا يطابق الفئة المستهدفة «${selectedCat.name}» (${selectedCat.id}). لرفع ملف متعدد الفئات استخدم زر الرفع العام من شاشة اللعبة.`
          );
        }
      }
      if (incomingCategories.length === 1) {
        const one = incomingCategories[0] || {};
        incomingCategories = [
          {
            ...one,
            id: selectedCat.id,
            name: selectedCat.name,
            group: selectedCat.group || one.group || one.groupId,
            groupId: selectedCat.group || one.groupId || one.group,
            status: one.status !== undefined ? one.status : selectedCat.archived ? "archived" : selectedCat.isActive === false ? "draft" : "published",
            isActive: one.isActive !== undefined ? one.isActive : selectedCat.isActive,
            archived: one.archived !== undefined ? one.archived : selectedCat.archived
          }
        ];
      }
    }

    const curCatMap = new Map(current.categories.map((c) => [c.id, c]));
    const curItemById = new Map();
    const curItemByCatAndNorm = new Map();

    current.categories.forEach((c) => {
      const normMap = new Map();
      (c.questions || []).forEach((item) => {
        if (!item) return;
        if (item.id) curItemById.set(String(item.id).trim(), { item, catId: c.id });
        const keyText =
          game.id === "out-of-loop"
            ? c.id === "bs_undercover_pairs"
              ? normalizeArabic(`${item.wordA || ""}|${item.wordB || ""}`)
              : normalizeArabic(item.word || item.answer || "")
            : game.id === "mafia"
              ? normalizeArabic(item.label || item.title || "")
              : normalizeArabic(item.question || "");
        if (keyText && !normMap.has(keyText)) normMap.set(keyText, item);
      });
      curItemByCatAndNorm.set(c.id, normMap);
    });

    const newCategories = [];
    const updatedCategories = [];
    const addedItems = [];
    const updatedItems = [];
    let skippedIdenticalCount = 0;
    const invalidRows = [];
    const uploadedCatIds = new Set();
    const uploadedItemIdsByCat = new Map();
    const batchSeenIds = new Set(curItemById.keys());
    const batchSeenNormByCat = new Map();

    incomingCategories.forEach((inCat, cIdx) => {
      if (!inCat || typeof inCat !== "object") {
        invalidRows.push(`فئة #${cIdx + 1}: بنية غير صالحة.`);
        return;
      }
      const cid = String(inCat.id || (selectedCat && selectedCat.id) || slugifyId(inCat.name || `cat-${cIdx + 1}`)).trim();
      if (!cid) {
        invalidRows.push(`فئة #${cIdx + 1}: معرّف الفئة مفقود.`);
        return;
      }
      uploadedCatIds.add(cid);
      if (!uploadedItemIdsByCat.has(cid)) uploadedItemIdsByCat.set(cid, new Set());
      if (!batchSeenNormByCat.has(cid)) batchSeenNormByCat.set(cid, new Set());

      const existingCat = curCatMap.get(cid) || null;
      // الحالة الافتراضية لأي فئة مستوردة بدون archived/status/isActive صريح هي «published» (ظاهرة ومنشورة)
      const incomingStatus =
        window.AlMaidanPlatformUtils && typeof window.AlMaidanPlatformUtils.resolveCategoryStatus === "function"
          ? window.AlMaidanPlatformUtils.resolveCategoryStatus(inCat, null)
          : (() => {
              const st = typeof inCat.status === "string" ? inCat.status.trim().toLowerCase() : "";
              if (inCat.archived === true || st === "archived") return { status: "archived", isActive: false, archived: true };
              if (inCat.isActive === false || st === "draft") return { status: "draft", isActive: false, archived: false };
              return { status: "published", isActive: true, archived: false };
            })();
      const normalizedInCat = {
        id: cid,
        name: String(inCat.name || (existingCat && existingCat.name) || cid).trim(),
        icon: String(inCat.icon || (existingCat && existingCat.icon) || game.icon || "✨").trim(),
        color: String(inCat.color || (existingCat && existingCat.color) || game.color || "#06b6d4").trim(),
        description: inCat.description !== undefined ? String(inCat.description || "").trim() : (existingCat ? existingCat.description : ""),
        group: game.usesGroups
          ? resolveGroupIdForCategory({ id: cid, group: readRawGroupField(inCat) || (existingCat ? existingCat.group : "") })
          : game.firebaseMode,
        coverPhoto: String(inCat.coverPhoto || inCat.coverImage || inCat.image || (existingCat ? existingCat.coverPhoto : "")).trim(),
        visualType: String(inCat.visualType || (existingCat ? existingCat.visualType : "")).trim().toLowerCase(),
        isActive: incomingStatus.isActive,
        archived: incomingStatus.archived,
        gameMode: game.firebaseMode
      };

      if (!existingCat) {
        newCategories.push(normalizedInCat);
      } else if (categoryMetaDiffers(normalizedInCat, existingCat, game.usesGroups)) {
        updatedCategories.push(normalizedInCat);
      }

      const curNormMap = curItemByCatAndNorm.get(cid) || new Map();
      const batchNormSet = batchSeenNormByCat.get(cid);
      const uploadedIdsSet = uploadedItemIdsByCat.get(cid);

      // استخراج العناصر حسب بنية كل لعبة
      let rawItems = [];
      if (game.id === "out-of-loop") {
        if (cid === "bs_undercover_pairs" || Array.isArray(inCat.pairs)) {
          rawItems = Array.isArray(inCat.pairs) ? inCat.pairs : Array.isArray(inCat.questions) ? inCat.questions : [];
        } else {
          rawItems = Array.isArray(inCat.words) ? inCat.words : Array.isArray(inCat.questions) ? inCat.questions : [];
        }
      } else if (game.id === "mafia") {
        rawItems = Array.isArray(inCat.roles)
          ? inCat.roles
          : Array.isArray(inCat.scenarios)
            ? inCat.scenarios
            : Array.isArray(inCat.questions)
              ? inCat.questions
              : [];
      } else {
        rawItems = Array.isArray(inCat.questions) ? inCat.questions : Array.isArray(inCat.items) ? inCat.items : [];
      }

      rawItems.forEach((rawItem, idx) => {
        if (game.id === "out-of-loop") {
          if (cid === "bs_undercover_pairs") {
            const wA = String((rawItem && rawItem.wordA) || "").trim();
            const wB = String((rawItem && rawItem.wordB) || "").trim();
            if (!wA || !wB) {
              invalidRows.push(`[${cid}] زوج #${idx + 1}: wordA أو wordB فارغ.`);
              return;
            }
            const normKey = normalizeArabic(`${wA}|${wB}`);
            let id = String((rawItem && rawItem.id) || "").trim();
            const hitById = id ? curItemById.get(id) : null;
            const hitByNorm = !hitById ? curNormMap.get(normKey) : null;
            const target = (hitById && hitById.item) || hitByNorm || null;
            if (!id) {
              id = target ? target.id : `uc_${Date.now().toString(36)}_${idx + 1}`;
            }
            uploadedIdsSet.add(id);
            const cleanPair = {
              id,
              categoryId: cid,
              pairCategoryId: String((rawItem && (rawItem.pairCategoryId || rawItem.categoryId)) || "bs_food").trim(),
              wordA: wA,
              wordB: wB
            };
            if (target) {
              if (target.wordA === cleanPair.wordA && target.wordB === cleanPair.wordB && target.pairCategoryId === cleanPair.pairCategoryId) {
                skippedIdenticalCount++;
              } else {
                updatedItems.push({ catId: cid, item: cleanPair });
              }
            } else if (!batchNormSet.has(normKey)) {
              batchNormSet.add(normKey);
              addedItems.push({ catId: cid, item: cleanPair });
            } else {
              skippedIdenticalCount++;
            }
            return;
          }

          // كلمة عادية في برا السالفة
          const wordText =
            typeof rawItem === "string"
              ? rawItem.trim()
              : rawItem && typeof rawItem === "object"
                ? String(rawItem.word || rawItem.text || rawItem.answer || "").trim()
                : "";
          if (!wordText) {
            invalidRows.push(`[${cid}] كلمة #${idx + 1}: نص الكلمة فارغ.`);
            return;
          }
          const nk = normalizeArabic(wordText);
          const id = (rawItem && typeof rawItem === "object" && rawItem.id) ? String(rawItem.id).trim() : `${cid}_add_${slugifyId(wordText, "w")}_${idx + 1}`;
          const hitById = rawItem && rawItem.id ? curItemById.get(id) : null;
          const hitByNorm = curNormMap.get(nk) || null;
          const target = (hitById && hitById.item) || hitByNorm || null;
          uploadedIdsSet.add(target ? target.id : id);
          if (target) {
            if (normalizeArabic(target.word) === nk && target.word === wordText) {
              skippedIdenticalCount++;
            } else {
              updatedItems.push({ catId: cid, item: { id: target.id, word: wordText } });
            }
          } else if (!batchNormSet.has(nk)) {
            batchNormSet.add(nk);
            addedItems.push({ catId: cid, item: { id, word: wordText } });
          } else {
            skippedIdenticalCount++;
          }
          return;
        }

        if (game.id === "audience-challenge") {
          if (!rawItem || typeof rawItem !== "object") {
            invalidRows.push(`[${cid}] سؤال #${idx + 1}: غير صالح.`);
            return;
          }
          const qText = String(rawItem.question || "").trim();
          const answers = (Array.isArray(rawItem.answers) ? rawItem.answers : [])
            .map((a) => ({
              text: String((a && a.text) || "").trim(),
              points: Math.max(0, Math.round(Number(a && a.points) || 0)),
              aliases: Array.isArray(a && a.aliases) ? a.aliases.map((x) => String(x || "").trim()).filter(Boolean) : []
            }))
            .filter((a) => a.text);
          if (!qText || answers.length < 2) {
            invalidRows.push(`[${cid}] سؤال #${idx + 1}: يجب توفير نص السؤال وإجابتين على الأقل.`);
            return;
          }
          const nk = normalizeArabic(qText);
          let qid = String(rawItem.id || "").trim();
          const hitById = qid ? curItemById.get(qid) : null;
          const hitByNorm = !hitById ? curNormMap.get(nk) : null;
          const target = (hitById && hitById.item) || hitByNorm || null;
          if (!qid) qid = target ? target.id : `ff_${slugifyId(cid, "p")}_${Date.now().toString(36)}_${idx + 1}`;
          uploadedIdsSet.add(qid);
          const cleanFeud = { id: qid, pack: cid, categoryId: cid, question: qText, answers };
          if (target) {
            if (feudItemSignature(target) === feudItemSignature(cleanFeud)) {
              skippedIdenticalCount++;
            } else {
              updatedItems.push({ catId: cid, item: { ...cleanFeud, id: target.id } });
            }
          } else if (!batchNormSet.has(nk)) {
            batchNormSet.add(nk);
            addedItems.push({ catId: cid, item: cleanFeud });
          } else {
            skippedIdenticalCount++;
          }
          return;
        }

        if (game.id === "mafia") {
          if (!rawItem || typeof rawItem !== "object") return;
          if (cid === "mafia_roles") {
            const label = String(rawItem.label || rawItem.name || "").trim();
            const desc = String(rawItem.description || "").trim();
            if (!label) {
              invalidRows.push(`[mafia_roles] دور #${idx + 1}: اسم الدور مطلوب.`);
              return;
            }
            const id = String(rawItem.id || slugifyId(label, "role")).trim();
            const cleanRole = {
              id,
              categoryId: "mafia_roles",
              label,
              icon: String(rawItem.icon || "🎭").trim(),
              team: String(rawItem.team || "citizens").trim(),
              description: desc
            };
            const hit = curItemById.get(id);
            uploadedIdsSet.add(id);
            if (hit && hit.item) {
              if (hit.item.label === cleanRole.label && hit.item.icon === cleanRole.icon && hit.item.team === cleanRole.team && hit.item.description === cleanRole.description) {
                skippedIdenticalCount++;
              } else {
                updatedItems.push({ catId: cid, item: cleanRole });
              }
            } else {
              addedItems.push({ catId: cid, item: cleanRole });
            }
          } else {
            const title = String(rawItem.title || rawItem.question || "").trim();
            const text = String(rawItem.text || rawItem.answer || "").trim();
            if (!title || !text) {
              invalidRows.push(`[mafia_scenarios] سيناريو #${idx + 1}: العنوان والنص مطلوبان.`);
              return;
            }
            const id = String(rawItem.id || `mafia_sc_${Date.now().toString(36)}_${idx + 1}`).trim();
            const cleanSc = {
              id,
              categoryId: "mafia_scenarios",
              phase: String(rawItem.phase || "night").trim(),
              title,
              text,
              ...(rawItem.eventType || rawItem.event || rawItem.outcome
                ? { eventType: String(rawItem.eventType || rawItem.event || rawItem.outcome).trim() }
                : {})
            };
            const hit = curItemById.get(id);
            uploadedIdsSet.add(id);
            if (hit && hit.item) {
              if (hit.item.title === cleanSc.title && hit.item.text === cleanSc.text && hit.item.phase === cleanSc.phase) {
                skippedIdenticalCount++;
              } else {
                updatedItems.push({ catId: cid, item: cleanSc });
              }
            } else {
              addedItems.push({ catId: cid, item: cleanSc });
            }
          }
          return;
        }

        // الألعاب المعتمدة على بنية الأسئلة الموحّدة (سين جيم / البرق / البطولة / من غير كلام / الصوت)
        if (!rawItem || typeof rawItem !== "object") {
          invalidRows.push(`[${cid}] سؤال #${idx + 1}: غير صالح.`);
          return;
        }
        const qText = String(rawItem.question || "").trim();
        const aText = String(rawItem.answer || "").trim();
        if (!qText || !aText) {
          invalidRows.push(`[${cid}] سؤال #${idx + 1}: نص السؤال أو الإجابة فارغ.`);
          return;
        }

        let vt = String(rawItem.visualType || inCat.visualType || "normal").trim().toLowerCase() || "normal";
        if (game.id === "audio-challenge" && (rawItem.audioUrl || vt === "normal")) vt = "audio";
        const rawClues = Array.isArray(rawItem.clues) ? rawItem.clues.map((s) => String(s || "").trim()).filter(Boolean) : [];
        if (rawClues.length > 0 && vt === "normal") vt = "who-am-i";
        const pts = vt === "who-am-i" ? 600 : ([200, 400, 600].includes(Number(rawItem.points)) ? Number(rawItem.points) : 200);

        const nk = normalizeArabic(qText);
        let qid = String(rawItem.id || "").trim();
        const hitById = qid ? curItemById.get(qid) : null;
        const hitByNorm = !hitById ? curNormMap.get(nk) : null;
        const target = (hitById && hitById.item) || hitByNorm || null;

        if (!qid) {
          if (target && target.id) {
            qid = target.id;
          } else {
            const pfx = slugifyId(cid, "q").slice(0, 16);
            let seq = 1;
            while (batchSeenIds.has(`${pfx}-${pts}-${seq}`)) seq++;
            qid = `${pfx}-${pts}-${seq}`;
            batchSeenIds.add(qid);
          }
        }

        const cleanQ = {
          ...rawItem,
          id: qid,
          categoryId: cid,
          points: pts,
          visualType: vt,
          question: qText,
          answer: aText,
          hint: rawItem.hint !== undefined ? String(rawItem.hint || "").trim() : (target ? String(target.hint || "") : ""),
          explanation: rawItem.explanation !== undefined ? String(rawItem.explanation || "").trim() : (target ? String(target.explanation || "") : "")
        };
        if (rawClues.length > 0) {
          cleanQ.clues = rawClues;
          cleanQ.cluePenalty = Number(rawItem.cluePenalty) > 0 ? Math.round(Number(rawItem.cluePenalty)) : 150;
        }
        if (vt === "video" || rawItem.videoUrl || rawItem.videoId) {
          const ytId = extractYouTubeId(rawItem.videoId || rawItem.videoUrl);
          if (ytId) {
            cleanQ.videoId = ytId;
            cleanQ.videoType = "youtube";
          }
        }
        if (Array.isArray(rawItem.options)) {
          cleanQ.options = rawItem.options.map((s) => String(s || "").trim()).filter(Boolean);
        }

        uploadedIdsSet.add(qid);

        if (target) {
          cleanQ.id = target.id;
          const prevSig = standardItemSignature(target, cid);
          const nextSig = standardItemSignature(cleanQ, cid);
          if (prevSig === nextSig) {
            skippedIdenticalCount++;
          } else {
            updatedItems.push({ catId: cid, item: cleanQ });
          }
        } else if (!batchNormSet.has(nk)) {
          batchNormSet.add(nk);
          addedItems.push({ catId: cid, item: cleanQ });
        } else {
          skippedIdenticalCount++;
        }
      });
    });

    // حساب ما سيُزال فقط في حال اختار الأدمن صراحةً وضع «الاستبدال الكامل»
    const replaceRemovedCategories = [];
    const replaceRemovedItems = [];
    const activeBeforeCount = current.categories.filter((c) => c && c.isActive !== false && c.archived !== true).length;
    current.categories.forEach((c) => {
      if (!uploadedCatIds.has(c.id)) {
        replaceRemovedCategories.push({
          id: c.id,
          name: c.name,
          description: c.description || "",
          icon: c.icon || "",
          color: c.color || "",
          group: c.group || "",
          coverPhoto: c.coverPhoto || ""
        });
      } else {
        const keepIds = uploadedItemIdsByCat.get(c.id) || new Set();
        (c.questions || []).forEach((it) => {
          if (it && it.id && !keepIds.has(it.id)) {
            replaceRemovedItems.push({ catId: c.id, item: { id: it.id } });
          }
        });
      }
    });

    const isSingleCategoryUpload = incomingCategories.length === 1;
    let singleCategorySummary = null;
    if (isSingleCategoryUpload) {
      const onlyInCat = incomingCategories[0] || {};
      const onlyCid = String(onlyInCat.id || (selectedCat && selectedCat.id) || slugifyId(onlyInCat.name || "cat-1")).trim();
      const existingOnly = curCatMap.get(onlyCid) || null;
      const onlyName = String(onlyInCat.name || (existingOnly && existingOnly.name) || onlyCid).trim();
      const rawOnlyItems =
        game.id === "out-of-loop"
          ? onlyCid === "bs_undercover_pairs" || Array.isArray(onlyInCat.pairs)
            ? Array.isArray(onlyInCat.pairs)
              ? onlyInCat.pairs
              : Array.isArray(onlyInCat.questions)
                ? onlyInCat.questions
                : []
            : Array.isArray(onlyInCat.words)
              ? onlyInCat.words
              : Array.isArray(onlyInCat.questions)
                ? onlyInCat.questions
                : []
          : game.id === "mafia"
            ? Array.isArray(onlyInCat.roles)
              ? onlyInCat.roles
              : Array.isArray(onlyInCat.scenarios)
                ? onlyInCat.scenarios
                : Array.isArray(onlyInCat.questions)
                  ? onlyInCat.questions
                  : []
            : Array.isArray(onlyInCat.questions)
              ? onlyInCat.questions
              : Array.isArray(onlyInCat.items)
                ? onlyInCat.items
                : [];
      const otherCategoriesCount = current.categories.filter((c) => c && c.id !== onlyCid).length;
      const onlyRawSt = typeof onlyInCat.status === "string" ? onlyInCat.status.trim().toLowerCase() : "";
      const onlyStatus =
        onlyInCat.archived === true || onlyRawSt === "archived"
          ? "archived"
          : onlyInCat.isActive === false || onlyRawSt === "draft"
            ? "draft"
            : "published";
      singleCategorySummary = {
        id: onlyCid,
        name: onlyName,
        incomingItemsCount: rawOnlyItems.length,
        existingItemsCount: existingOnly && Array.isArray(existingOnly.questions) ? existingOnly.questions.length : 0,
        otherCategoriesCount,
        isNew: !existingOnly,
        status: onlyStatus
      };
    }

    const isPartialFile = incomingCategories.length > 0 && incomingCategories.length < current.categories.length;
    const isDangerousMassArchive =
      replaceRemovedCategories.length > 0 &&
      (replaceRemovedCategories.length >= 10 ||
        replaceRemovedCategories.length >= Math.max(1, Math.ceil(Math.max(1, activeBeforeCount) * 0.5)));

    return {
      gameId: game.id,
      gameName: game.name,
      newCategories,
      updatedCategories,
      addedItems,
      updatedItems,
      skippedIdenticalCount,
      skippedIdenticalItems: [],
      invalidRows: invalidRows.slice(0, 100),
      invalidRowsCount: invalidRows.length,
      replaceRemovedCategories,
      replaceRemovedItems,
      totalIncomingCategories: incomingCategories.length,
      totalCurrentCategories: current.categories.length,
      isSingleCategoryUpload,
      recommendedMode: isSingleCategoryUpload ? "single-category-merge" : "merge",
      singleCategorySummary,
      isPartialFile,
      isDangerousMassArchive
    };
  }

  async function executeGameSmartImport(
    gameId,
    analysis,
    {
      mode = "merge",
      archiveMissingCategories = true,
      onProgress = null,
      onBeforeBumpVersion = null,
      skipHostRefresh = false
    } = {}
  ) {
    const platform = window.AlMaidanPlatform;
    const utils = window.AlMaidanPlatformUtils;
    if (!platform || typeof platform.batchSaveAdminOverrides !== "function") {
      throw new Error("خدمة المزامنة (AlMaidanPlatform) غير جاهزة.");
    }
    const game = STUDIO_GAME_MAP.get(gameId) || STUDIO_GAMES[0];
    let current = loadGameCatalog(game.id);
    const now = Date.now();
    const isSingleCategorySafe =
      mode === "single-category-merge" ||
      mode === "single-category-replace" ||
      Boolean(analysis && analysis.isSingleCategoryUpload);
    const isSingleCatReplaceItems = mode === "single-category-replace";
    const isReplace = (mode === "replace" && !isSingleCategorySafe) || isSingleCatReplaceItems;
    // في وضع «تحديث فئة واحدة فقط» يُمنع نهائياً أرشفة أو المساس بأي فئة من الفئات الأخرى
    const shouldArchiveMissing = !isSingleCategorySafe && isReplace && archiveMissingCategories !== false;

    // الاحتفاظ بأرقام الملخص النهائية فقط قبل تفريغ المصفوفات الثقيلة من الذاكرة
    const finalSummary = {
      newCategories: Array.isArray(analysis.newCategories) ? analysis.newCategories.length : 0,
      updatedCategories: Array.isArray(analysis.updatedCategories) ? analysis.updatedCategories.length : 0,
      addedItems: Array.isArray(analysis.addedItems) ? analysis.addedItems.length : 0,
      updatedItems: Array.isArray(analysis.updatedItems) ? analysis.updatedItems.length : 0,
      skippedItems: Number(
        analysis.skippedIdenticalCount !== undefined
          ? analysis.skippedIdenticalCount
          : analysis.skippedIdenticalItems && analysis.skippedIdenticalItems.length
            ? analysis.skippedIdenticalItems.length
            : 0
      )
    };

    const categoryUpdates = {};
    const questionUpdates = {};

    // 1) تحديث/إضافة الفئات (مع ضمان الحالة الافتراضية منشورة وإلغاء الأرشفة تلقائياً ما لم يُطلب العكس صراحةً)
    [...analysis.newCategories, ...analysis.updatedCategories].forEach((c) => {
      const key = sanitizeKey(c.id);
      const isArch = c.archived === true;
      categoryUpdates[key] = {
        categoryId: c.id,
        gameMode: game.firebaseMode,
        name: String(c.name || c.id).slice(0, 90),
        description: String(c.description || "").slice(0, 240),
        icon: String(c.icon || game.icon || "✨").slice(0, 8),
        color: String(c.color || game.color || "#06b6d4").slice(0, 24),
        groupId: String(c.group || game.firebaseMode || "general-misc").slice(0, 60),
        coverPhoto: String(c.coverPhoto || ""),
        ...(c.visualType ? { visualType: c.visualType } : {}),
        isActive: isArch ? false : c.isActive !== false,
        ...(isArch ? { archived: true } : {}),
        ...(!current.baseCatIds.has(c.id) ? { _isNewCategory: true } : {}),
        updatedAt: now
      };
    });

    if (shouldArchiveMissing && analysis.replaceRemovedCategories.length > 0) {
      analysis.replaceRemovedCategories.forEach((c) => {
        const key = sanitizeKey(c.id);
        categoryUpdates[key] = {
          categoryId: c.id,
          gameMode: game.firebaseMode,
          name: c.name,
          description: c.description || "",
          icon: c.icon || game.icon || "🎯",
          color: c.color || game.color || "#06b6d4",
          groupId: c.group || game.firebaseMode,
          coverPhoto: c.coverPhoto || "",
          isActive: false,
          archived: true,
          updatedAt: now
        };
      });
    }

    // 2) تحديث/إضافة العناصر حسب نظام تخزين اللعبة
    if (game.storageKind === "per-question") {
      analysis.addedItems.forEach(({ catId, item }) => {
        const key = sanitizeKey(item.id);
        questionUpdates[key] =
          utils && typeof utils.buildFirebaseSafeQuestionPayload === "function"
            ? utils.buildFirebaseSafeQuestionPayload(item, catId, "added", now)
            : { ...item, categoryId: catId, _overrideType: "question", _action: "added", updatedAt: now };
      });
      analysis.updatedItems.forEach(({ catId, item }) => {
        const key = sanitizeKey(item.id);
        questionUpdates[key] =
          utils && typeof utils.buildFirebaseSafeQuestionPayload === "function"
            ? utils.buildFirebaseSafeQuestionPayload(item, catId, "updated", now)
            : { ...item, categoryId: catId, _overrideType: "question", _action: "updated", updatedAt: now };
      });
      if (isReplace && analysis.replaceRemovedItems.length > 0) {
        analysis.replaceRemovedItems.forEach(({ catId, item }) => {
          const key = sanitizeKey(item.id);
          questionUpdates[key] = current.baseItemIds.has(item.id)
            ? { id: item.id, categoryId: catId, _overrideType: "question", _action: "deleted", deleted: true, updatedAt: now }
            : null;
        });
      }
    } else {
      // نظام Category-Bucket لألعاب (برا السالفة / تحدي الجمهور / المافيا)
      const touchedCatIds = new Set();
      analysis.addedItems.forEach((x) => touchedCatIds.add(x.catId));
      analysis.updatedItems.forEach((x) => touchedCatIds.add(x.catId));
      if (isReplace) analysis.replaceRemovedItems.forEach((x) => touchedCatIds.add(x.catId));

      touchedCatIds.forEach((cid) => {
        const prevOv =
          typeof platform.getAdminQuestionOverride === "function"
            ? platform.getAdminQuestionOverride(cid) || {}
            : {};
        const added = Array.isArray(prevOv.added) ? prevOv.added.slice() : [];
        const edited = prevOv.edited && typeof prevOv.edited === "object" ? { ...prevOv.edited } : {};
        const deleted = prevOv.deleted && typeof prevOv.deleted === "object" ? { ...prevOv.deleted } : {};

        analysis.addedItems
          .filter((x) => x.catId === cid)
          .forEach(({ item }) => {
            delete deleted[item.id];
            delete deleted[sanitizeKey(item.id)];
            const idx = added.findIndex((a) => a && a.id === item.id);
            if (idx >= 0) added[idx] = item;
            else added.push(item);
          });

        analysis.updatedItems
          .filter((x) => x.catId === cid)
          .forEach(({ item }) => {
            delete deleted[item.id];
            delete deleted[sanitizeKey(item.id)];
            if (current.baseItemIds.has(item.id)) {
              edited[sanitizeKey(item.id)] = { ...item, _origId: item.id };
            } else {
              const idx = added.findIndex((a) => a && a.id === item.id);
              if (idx >= 0) added[idx] = item;
              else added.push(item);
            }
          });

        if (isReplace) {
          analysis.replaceRemovedItems
            .filter((x) => x.catId === cid)
            .forEach(({ item }) => {
              if (current.baseItemIds.has(item.id)) {
                deleted[sanitizeKey(item.id)] = true;
              } else {
                const idx = added.findIndex((a) => a && a.id === item.id);
                if (idx >= 0) added.splice(idx, 1);
              }
            });
        }

        questionUpdates[sanitizeKey(cid)] = {
          categoryId: cid,
          gameMode: game.firebaseMode,
          added,
          edited,
          deleted,
          updatedAt: now
        };
      });
    }

    // تحرير نسخة الكتالوج المحلية قبل بدء الرفع الدفعي
    current = null;

    const releaseHeavyDiff = () => {
      try {
        if (analysis && typeof analysis === "object") {
          if (Array.isArray(analysis.newCategories)) analysis.newCategories.length = 0;
          if (Array.isArray(analysis.updatedCategories)) analysis.updatedCategories.length = 0;
          if (Array.isArray(analysis.addedItems)) analysis.addedItems.length = 0;
          if (Array.isArray(analysis.updatedItems)) analysis.updatedItems.length = 0;
          if (Array.isArray(analysis.skippedIdenticalItems)) analysis.skippedIdenticalItems.length = 0;
          if (Array.isArray(analysis.replaceRemovedCategories)) analysis.replaceRemovedCategories.length = 0;
          if (Array.isArray(analysis.replaceRemovedItems)) analysis.replaceRemovedItems.length = 0;
        }
      } catch (_e) {}
      if (typeof onBeforeBumpVersion === "function") {
        try {
          onBeforeBumpVersion();
        } catch (_e2) {}
      }
    };

    const batchRes = await platform.batchSaveAdminOverrides({
      categoryUpdates,
      questionUpdates,
      bumpVersion: true,
      skipHostRefresh,
      onBeforeBumpVersion: releaseHeavyDiff,
      onProgress
    });

    return {
      ok: true,
      mode: isSingleCategorySafe
        ? isSingleCatReplaceItems
          ? "single-category-replace"
          : "single-category-merge"
        : isReplace
          ? "replace"
          : "merge",
      bankVersion: batchRes && batchRes.bankVersion ? batchRes.bankVersion : 0,
      ...finalSummary
    };
  }

  /* =========================================================
     5) عمليات CRUD المباشرة للألعاب القائمة على Bucket (برا السالفة / تحدي الجمهور / المافيا)
     ========================================================= */
  async function saveBucketItem(gameId, cat, itemObj, { isEdit = false, baseItemIds = new Set() } = {}) {
    const platform = window.AlMaidanPlatform;
    const game = STUDIO_GAME_MAP.get(gameId) || STUDIO_GAMES[0];
    const cid = cat.id;
    const prevOv = platform.getAdminQuestionOverride(cid) || {};
    const added = Array.isArray(prevOv.added) ? prevOv.added.slice() : [];
    const edited = prevOv.edited && typeof prevOv.edited === "object" ? { ...prevOv.edited } : {};
    const deleted = prevOv.deleted && typeof prevOv.deleted === "object" ? { ...prevOv.deleted } : {};

    const itemId = String(itemObj.id || `${cid}_${Date.now().toString(36)}`).trim();
    const cleanItem = { ...itemObj, id: itemId, categoryId: cid };
    delete deleted[itemId];
    delete deleted[sanitizeKey(itemId)];

    if (isEdit && baseItemIds.has(itemId)) {
      edited[sanitizeKey(itemId)] = { ...cleanItem, _origId: itemId };
    } else {
      const idx = added.findIndex((a) => a && a.id === itemId);
      if (idx >= 0) added[idx] = cleanItem;
      else added.push(cleanItem);
    }

    await platform.saveAdminQuestionOverride(
      cid,
      { gameMode: game.firebaseMode, added, edited, deleted },
      { bumpVersion: true }
    );
    return cleanItem;
  }

  async function saveBucketBulkWords(cat, wordLines) {
    const platform = window.AlMaidanPlatform;
    const cid = cat.id;
    const prevOv = platform.getAdminQuestionOverride(cid) || {};
    const added = Array.isArray(prevOv.added) ? prevOv.added.slice() : [];
    const edited = prevOv.edited && typeof prevOv.edited === "object" ? { ...prevOv.edited } : {};
    const deleted = prevOv.deleted && typeof prevOv.deleted === "object" ? { ...prevOv.deleted } : {};

    const existingNorm = new Set((cat.questions || []).map((q) => normalizeArabic(q.word || "")));
    let count = 0;
    wordLines.forEach((rawLine, idx) => {
      const w = String(rawLine || "").trim().replace(/\s+/g, " ").slice(0, 48);
      if (!w) return;
      const nk = normalizeArabic(w);
      if (existingNorm.has(nk)) return;
      existingNorm.add(nk);
      const id = `${cid}_add_${Date.now().toString(36)}_${idx + 1}`;
      added.push({ id, word: w, categoryId: cid });
      count++;
    });

    if (count === 0) return 0;
    await platform.saveAdminQuestionOverride(
      cid,
      { gameMode: "bara_salfa", added, edited, deleted },
      { bumpVersion: true }
    );
    return count;
  }

  async function deleteBucketItem(gameId, cat, itemObj, { baseItemIds = new Set() } = {}) {
    const platform = window.AlMaidanPlatform;
    const game = STUDIO_GAME_MAP.get(gameId) || STUDIO_GAMES[0];
    const cid = cat.id;
    const prevOv = platform.getAdminQuestionOverride(cid) || {};
    const added = Array.isArray(prevOv.added) ? prevOv.added.slice() : [];
    const edited = prevOv.edited && typeof prevOv.edited === "object" ? { ...prevOv.edited } : {};
    const deleted = prevOv.deleted && typeof prevOv.deleted === "object" ? { ...prevOv.deleted } : {};

    const itemId = String(itemObj.id || "").trim();
    if (baseItemIds.has(itemId)) {
      deleted[sanitizeKey(itemId)] = true;
      delete edited[sanitizeKey(itemId)];
    } else {
      const idx = added.findIndex((a) => a && a.id === itemId);
      if (idx >= 0) added.splice(idx, 1);
      else deleted[sanitizeKey(itemId)] = true;
    }

    await platform.saveAdminQuestionOverride(
      cid,
      { gameMode: game.firebaseMode, added, edited, deleted },
      { bumpVersion: true }
    );
  }

  window.AlMaidanStudioAdapters = {
    DEFAULT_COVER,
    ARAB_COUNTRY_IDS,
    ARAB_COUNTRY_ID_SET,
    ARAB_COUNTRY_ORDER_MAP,
    BANK_CORE_GROUP_IDS,
    FALLBACK_GROUP_ID,
    PLATFORM_GROUPS,
    PLATFORM_GROUP_MAP,
    getCustomPlatformGroups,
    getAllPlatformGroups,
    getAllPlatformGroupMap,
    STUDIO_GAMES,
    STUDIO_GAME_MAP,
    normalizeArabic,
    sanitizeKey,
    suggestEnglishSlug,
    slugifyId,
    buildStandardCategoryPaths,
    buildEmptyCategoryScaffold,
    extractYouTubeId,
    isArabCountryCategory,
    readRawGroupField,
    normalizeKnownGroupId,
    resolveGroupIdForCategory,
    resolveCategoryCover,
    computeCategoryHealth,
    triggerJsonDownload,
    buildSeenJeemCatalog,
    loadGameCatalog,
    loadAllGamesSummary,
    buildSingleCategoryExportPayload,
    buildGameExportPayload,
    buildMasterBackupPayload,
    parseUploadedBankText,
    analyzeGameSmartImport,
    executeGameSmartImport,
    saveBucketItem,
    saveBucketBulkWords,
    deleteBucketItem
  };
})();
